import type { SoundManager } from '../audio/SoundManager';
import type { IsoRenderer } from '../renderer/IsoRenderer';
import type { TileCoord } from '../types/grid';
import type { GameStore } from './GameStore';
import { pickTileAtScreen, screenToWorld } from './IsoMath';

interface TrackedPointer {
  id: number;
  x: number;
  y: number;
  startX: number;
  startY: number;
  button: number;
}

const TAP_THRESHOLD_PX = 8;

function isTapPlacementTool(kind: string): boolean {
  return kind === 'animal' || kind === 'scenery' || kind === 'building' || kind === 'staff';
}

export class CameraController {
  private canvas: HTMLCanvasElement;
  private store: GameStore;
  private renderer: IsoRenderer;
  private sound: SoundManager;

  private pointers = new Map<number, TrackedPointer>();
  private mode: 'idle' | 'pan' | 'paint' | 'fence_drag' | 'place_drag' | 'pinch' = 'idle';
  private movedBeyondTap = false;
  private lastPaintedKey: string | null = null;
  private fenceAnchorTile: TileCoord | null = null;
  private pinchStartDist = 0;
  private pinchStartZoom = 1;
  private pinchLastMidX = 0;
  private pinchLastMidY = 0;
  private spacePressed = false;

  constructor(
    canvas: HTMLCanvasElement,
    store: GameStore,
    renderer: IsoRenderer,
    sound: SoundManager,
  ) {
    this.canvas = canvas;
    this.store = store;
    this.renderer = renderer;
    this.sound = sound;
    this.bindEvents();
  }

  private bindEvents(): void {
    this.canvas.addEventListener('pointerdown', this.onPointerDown);
    this.canvas.addEventListener('pointermove', this.onPointerMove);
    this.canvas.addEventListener('pointerup', this.onPointerUp);
    this.canvas.addEventListener('pointercancel', this.onPointerUp);
    this.canvas.addEventListener('pointerleave', this.onPointerLeave);
    this.canvas.addEventListener('wheel', this.onWheel, { passive: false });
    this.canvas.addEventListener('contextmenu', (e) => e.preventDefault());

    window.addEventListener('keydown', (e) => {
      if (e.code === 'Space') this.spacePressed = true;
      if (e.code === 'Escape') {
        if (this.store.getState().pendingPlacement) {
          this.store.cancelPendingPlacement();
        } else {
          this.store.setActiveTool({ kind: 'pan' });
          this.store.setInspector(null);
        }
      }
      if (e.code === 'Enter' && this.store.getState().pendingPlacement) {
        if (this.store.confirmPendingPlacement()) {
          this.sound.playPlace();
        }
      }
    });
    window.addEventListener('keyup', (e) => {
      if (e.code === 'Space') this.spacePressed = false;
    });
  }

  private getCanvasPoint(e: PointerEvent | WheelEvent): { x: number; y: number } {
    const rect = this.canvas.getBoundingClientRect();
    return {
      x: e.clientX - rect.left,
      y: e.clientY - rect.top,
    };
  }

  private pickTile(sx: number, sy: number): TileCoord | null {
    const { width, height } = this.renderer.getViewportSize();
    return pickTileAtScreen(
      sx,
      sy,
      this.store.camera,
      width,
      height,
      this.store.map.width,
      this.store.map.height,
      (x, y) => this.store.map.getTile(x, y),
    );
  }

  private onPointerDown = (e: PointerEvent): void => {
    const pt = this.getCanvasPoint(e);
    try {
      this.canvas.setPointerCapture(e.pointerId);
    } catch {
      // Ignore synthetic events
    }

    this.pointers.set(e.pointerId, {
      id: e.pointerId,
      x: pt.x,
      y: pt.y,
      startX: pt.x,
      startY: pt.y,
      button: e.button,
    });

    if (this.pointers.size >= 2) {
      this.beginPinch();
      return;
    }

    this.movedBeyondTap = false;
    this.lastPaintedKey = null;
    this.fenceAnchorTile = null;

    const tool = this.store.getState().activeTool;
    const forcePan = e.button === 1 || e.button === 2 || this.spacePressed;

    if (tool.kind === 'pan' || forcePan) {
      this.mode = 'pan';
      return;
    }

    const tile = this.pickTile(pt.x, pt.y);
    this.store.setHoveredTile(tile);

    if (tool.kind === 'fence') {
      if (tool.fenceId === 'exhibit_gate' || tool.fenceId === 'tank_portal') {
        this.mode = 'place_drag';
        if (tile) this.store.stagePlacement(tile);
      } else {
        this.mode = 'fence_drag';
        if (tile) {
          this.fenceAnchorTile = tile;
          this.store.stagePlacement(tile);
        }
      }
      return;
    }

    if (isTapPlacementTool(tool.kind)) {
      this.mode = 'place_drag';
      if (tile) {
        this.store.stagePlacement(tile);
        this.sound.playClick();
      }
      return;
    }

    // Continuous brush tools: terrain, path, elevation, bulldoze
    this.mode = 'paint';
    if (tile) {
      this.store.beginToolStroke(tile);
      this.paintIfNew(tile);
    }
  };

  private onPointerMove = (e: PointerEvent): void => {
    const pt = this.getCanvasPoint(e);
    const tracked = this.pointers.get(e.pointerId);

    if (!tracked) {
      if (e.pointerType === 'mouse') {
        const tile = this.pickTile(pt.x, pt.y);
        this.store.setHoveredTile(tile);
      }
      return;
    }

    const prevX = tracked.x;
    const prevY = tracked.y;
    tracked.x = pt.x;
    tracked.y = pt.y;

    if (
      !this.movedBeyondTap &&
      Math.hypot(pt.x - tracked.startX, pt.y - tracked.startY) > TAP_THRESHOLD_PX
    ) {
      this.movedBeyondTap = true;
    }

    if (this.mode === 'pinch' && this.pointers.size >= 2) {
      this.updatePinch();
      return;
    }

    if (this.mode === 'pan') {
      const dx = pt.x - prevX;
      const dy = pt.y - prevY;
      this.store.camera.x -= dx / this.store.camera.zoom;
      this.store.camera.y -= dy / this.store.camera.zoom;
      this.store.clampCamera();
      return;
    }

    if (this.mode === 'fence_drag' && this.fenceAnchorTile) {
      const tile = this.pickTile(pt.x, pt.y);
      if (tile && this.movedBeyondTap) {
        this.store.stagePlacement(this.fenceAnchorTile, tile);
      }
      return;
    }

    if (this.mode === 'place_drag') {
      const tile = this.pickTile(pt.x, pt.y);
      if (tile) {
        this.store.stagePlacement(tile);
      }
      return;
    }

    if (this.mode === 'paint') {
      const tile = this.pickTile(pt.x, pt.y);
      this.store.setHoveredTile(tile);
      if (tile) {
        this.paintIfNew(tile);
      }
    }
  };

  private onPointerUp = (e: PointerEvent): void => {
    const tracked = this.pointers.get(e.pointerId);
    const wasPanTap =
      this.mode === 'pan' && !this.movedBeyondTap && this.pointers.size === 1 && tracked;

    this.pointers.delete(e.pointerId);

    if (wasPanTap) {
      const tile = this.pickTile(tracked.x, tracked.y);
      if (tile) {
        this.store.inspectAtTile(tile);
        this.sound.playClick();
      } else {
        this.store.setInspector(null);
      }
    }

    if (this.pointers.size === 1 && this.mode === 'pinch') {
      this.mode = 'pan';
      this.movedBeyondTap = true;
    } else if (this.pointers.size === 0) {
      this.mode = 'idle';
      this.lastPaintedKey = null;
      this.fenceAnchorTile = null;
      if (e.pointerType !== 'mouse') {
        this.store.setHoveredTile(null);
      }
    }
  };

  private onPointerLeave = (e: PointerEvent): void => {
    if (e.pointerType === 'mouse' && this.pointers.size === 0) {
      this.store.setHoveredTile(null);
    }
  };

  private onWheel = (e: WheelEvent): void => {
    e.preventDefault();
    const pt = this.getCanvasPoint(e);
    const { width, height } = this.renderer.getViewportSize();
    const cam = this.store.camera;

    const worldBefore = screenToWorld(pt.x, pt.y, cam, width, height);
    const zoomFactor = e.deltaY < 0 ? 1.12 : 1 / 1.12;
    cam.zoom = Math.max(cam.minZoom, Math.min(cam.maxZoom, cam.zoom * zoomFactor));

    const worldAfter = screenToWorld(pt.x, pt.y, cam, width, height);
    cam.x += worldBefore.x - worldAfter.x;
    cam.y += worldBefore.y - worldAfter.y;
    this.store.clampCamera();
  };

  private beginPinch(): void {
    const pair = Array.from(this.pointers.values()).slice(0, 2);
    if (pair.length < 2) return;
    const [p1, p2] = pair;
    this.mode = 'pinch';
    this.movedBeyondTap = true;
    this.lastPaintedKey = null;
    this.fenceAnchorTile = null;
    this.pinchStartDist = Math.max(12, Math.hypot(p2.x - p1.x, p2.y - p1.y));
    this.pinchStartZoom = this.store.camera.zoom;
    this.pinchLastMidX = (p1.x + p2.x) * 0.5;
    this.pinchLastMidY = (p1.y + p2.y) * 0.5;
  }

  private updatePinch(): void {
    const pair = Array.from(this.pointers.values()).slice(0, 2);
    if (pair.length < 2) return;
    const [p1, p2] = pair;
    const { width, height } = this.renderer.getViewportSize();
    const cam = this.store.camera;

    const midX = (p1.x + p2.x) * 0.5;
    const midY = (p1.y + p2.y) * 0.5;
    const dist = Math.max(12, Math.hypot(p2.x - p1.x, p2.y - p1.y));

    const worldBefore = screenToWorld(this.pinchLastMidX, this.pinchLastMidY, cam, width, height);

    const ratio = dist / this.pinchStartDist;
    cam.zoom = Math.max(cam.minZoom, Math.min(cam.maxZoom, this.pinchStartZoom * ratio));

    const worldAfter = screenToWorld(midX, midY, cam, width, height);
    cam.x += worldBefore.x - worldAfter.x;
    cam.y += worldBefore.y - worldAfter.y;
    this.store.clampCamera();

    this.pinchLastMidX = midX;
    this.pinchLastMidY = midY;
  }

  private paintIfNew(coord: TileCoord): void {
    const key = `${coord.x},${coord.y}`;
    if (this.lastPaintedKey === key) return;
    this.lastPaintedKey = key;

    const tool = this.store.getState().activeTool;
    const changed = this.store.applyActiveToolAt(coord);
    if (
      changed &&
      (tool.kind === 'terrain' ||
        tool.kind === 'path' ||
        tool.kind === 'elevation' ||
        tool.kind === 'bulldoze')
    ) {
      this.sound.playPaint(tool.kind);
    }
  }
}
