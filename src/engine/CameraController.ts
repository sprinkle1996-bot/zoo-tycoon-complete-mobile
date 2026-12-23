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

const TAP_THRESHOLD_PX = 9;
const ROTATE_TWIST_THRESHOLD_RAD = 0.42; // ~24 degrees of multi-finger twist per 90-degree map step
const MIN_TWIST_RADIUS_PX = 16;

function normalizeAngleDelta(delta: number): number {
  let d = delta;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return d;
}

function isTapPlacementTool(kind: string): boolean {
  return kind === 'animal' || kind === 'scenery' || kind === 'building' || kind === 'staff';
}

/**
 * Mobile-first unified Pointer Events controller:
 * - Silky 1-finger panning with smooth momentum/inertia across Pan mode, tap-to-place tools,
 *   AND pre-sized enclosure tools (6x6, 8x8, 10x10, 12x12, 14x14): drag to pan, single tap to place!
 * - Continuous drag-to-paint for Terrain, Paths, Elevation, Bulldoze, and Custom Drag Fences.
 * - Multi-finger (2+) pinch-zoom, pan, and twist-to-rotate work seamlessly in EVERY tool mode.
 */
export class CameraController {
  private canvas: HTMLCanvasElement;
  private store: GameStore;
  private renderer: IsoRenderer;
  private sound: SoundManager;

  private pointers = new Map<number, TrackedPointer>();
  private mode: 'idle' | 'pan' | 'paint' | 'fence_drag' | 'pinch' = 'idle';
  private movedBeyondTap = false;
  private lastPaintedKey: string | null = null;
  private fenceAnchorTile: TileCoord | null = null;
  private pinchStartRadius = 0;
  private pinchStartZoom = 1;
  private pinchLastMidX = 0;
  private pinchLastMidY = 0;
  private pinchPrevAngles = new Map<number, number>();
  private pinchAccumAngle = 0;
  private spacePressed = false;

  // Smooth inertial glide velocity in world units/sec
  private velX = 0;
  private velY = 0;
  private lastMoveTimeMs = 0;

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

  /**
   * Called each animation frame to apply smooth iOS/Android-style camera panning inertia.
   */
  stepInertia(dtSeconds: number): void {
    if (this.pointers.size > 0) return;
    if (Math.abs(this.velX) < 1 && Math.abs(this.velY) < 1) {
      this.velX = 0;
      this.velY = 0;
      return;
    }
    this.store.camera.x += this.velX * dtSeconds;
    this.store.camera.y += this.velY * dtSeconds;
    this.store.clampCamera();

    const damping = Math.pow(0.06, dtSeconds);
    this.velX *= damping;
    this.velY *= damping;
  }

  stopInertia(): void {
    this.velX = 0;
    this.velY = 0;
    this.pointers.clear();
    this.pinchPrevAngles.clear();
    this.pinchAccumAngle = 0;
    this.mode = 'idle';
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
      if (this.store.getState().appView !== 'PLAYING') return;
      const activeTag = document.activeElement?.tagName;
      if (activeTag === 'INPUT' || activeTag === 'TEXTAREA' || activeTag === 'SELECT') return;
      if (e.code === 'Space') this.spacePressed = true;
      if (e.code === 'KeyQ') {
        this.store.rotateMap(-1);
        this.sound.playClick();
      }
      if (e.code === 'KeyE') {
        this.store.rotateMap(1);
        this.sound.playClick();
      }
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
      this.store.getState().mapRotation,
    );
  }

  private usesTapToStageWithPanDrag(): boolean {
    const st = this.store.getState();
    const tool = st.activeTool;
    if (isTapPlacementTool(tool.kind)) return true;
    if (tool.kind === 'fence') {
      if (tool.fenceId === 'exhibit_gate' || tool.fenceId === 'tank_portal') return true;
      // Pre-sized enclosures (6x6, 8x8, 10x10, 12x12, 14x14) let 1-finger drag PAN smoothly
      // and a single tap drop the pre-sized enclosure preview right where you tap!
      return st.enclosurePreset !== 'drag';
    }
    return false;
  }

  private onPointerDown = (e: PointerEvent): void => {
    if (this.store.getState().appView !== 'PLAYING') return;
    const pt = this.getCanvasPoint(e);
    try {
      this.canvas.setPointerCapture(e.pointerId);
    } catch {
      // Ignore synthetic events
    }

    // Stop any ongoing momentum glide as soon as a finger touches down
    this.velX = 0;
    this.velY = 0;
    this.lastMoveTimeMs = performance.now();

    this.pointers.set(e.pointerId, {
      id: e.pointerId,
      x: pt.x,
      y: pt.y,
      startX: pt.x,
      startY: pt.y,
      button: e.button,
    });

    if (this.pointers.size >= 2) {
      if (this.mode === 'pinch') {
        this.reanchorMultiTouch(false);
      } else {
        this.beginPinch();
      }
      return;
    }

    this.movedBeyondTap = false;
    this.lastPaintedKey = null;
    this.fenceAnchorTile = null;

    const tool = this.store.getState().activeTool;
    const forcePan = e.button === 1 || e.button === 2 || this.spacePressed;

    if (tool.kind === 'pan' || forcePan || this.usesTapToStageWithPanDrag()) {
      // 1-finger drag pans effortlessly; clean tap inspects (Pan mode) or stages placement!
      this.mode = 'pan';
      return;
    }

    const tile = this.pickTile(pt.x, pt.y);
    this.store.setHoveredTile(tile);

    if (tool.kind === 'fence') {
      // Custom 'drag' enclosure box mode
      this.mode = 'fence_drag';
      if (tile) {
        this.fenceAnchorTile = tile;
        this.store.stagePlacement(tile);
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
      const worldDx = -dx / this.store.camera.zoom;
      const worldDy = -dy / this.store.camera.zoom;
      this.store.camera.x += worldDx;
      this.store.camera.y += worldDy;
      this.store.clampCamera();

      const now = performance.now();
      const dt = Math.max(0.008, (now - this.lastMoveTimeMs) / 1000);
      this.lastMoveTimeMs = now;
      // Exponentially smoothed velocity for buttery release glide
      const instVx = worldDx / dt;
      const instVy = worldDy / dt;
      this.velX = this.velX * 0.45 + instVx * 0.55;
      this.velY = this.velY * 0.45 + instVy * 0.55;
      return;
    }

    if (this.mode === 'fence_drag' && this.fenceAnchorTile) {
      const tile = this.pickTile(pt.x, pt.y);
      if (tile && this.movedBeyondTap) {
        this.store.stagePlacement(this.fenceAnchorTile, tile);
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
    const wasCleanTap =
      this.mode === 'pan' && !this.movedBeyondTap && this.pointers.size === 1 && tracked;

    this.pointers.delete(e.pointerId);

    if (wasCleanTap) {
      // Cancel residual inertia on taps
      this.velX = 0;
      this.velY = 0;
      const tile = this.pickTile(tracked.x, tracked.y);
      const tool = this.store.getState().activeTool;

      if (this.usesTapToStageWithPanDrag()) {
        if (tile) {
          this.store.stagePlacement(tile);
          this.sound.playClick();
        }
      } else if (tool.kind === 'pan') {
        if (tile) {
          this.store.inspectAtTile(tile);
          this.sound.playClick();
        } else {
          this.store.setInspector(null);
        }
      }
    } else if (performance.now() - this.lastMoveTimeMs > 70) {
      // Finger paused before lifting — don't glide unexpectedly
      this.velX = 0;
      this.velY = 0;
    }

    if (this.pointers.size >= 2 && this.mode === 'pinch') {
      this.reanchorMultiTouch(false);
    } else if (this.pointers.size === 1 && this.mode === 'pinch') {
      this.mode = 'pan';
      this.movedBeyondTap = true;
      this.velX = 0;
      this.velY = 0;
      this.pinchPrevAngles.clear();
      this.pinchAccumAngle = 0;
    } else if (this.pointers.size === 0) {
      this.mode = 'idle';
      this.lastPaintedKey = null;
      this.fenceAnchorTile = null;
      this.pinchPrevAngles.clear();
      this.pinchAccumAngle = 0;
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
    if (this.store.getState().appView !== 'PLAYING') return;
    e.preventDefault();
    this.velX = 0;
    this.velY = 0;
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

  private getMultiTouchMetrics(): {
    midX: number;
    midY: number;
    avgRadius: number;
    angles: Map<number, number>;
  } {
    const active = Array.from(this.pointers.values());
    let sumX = 0;
    let sumY = 0;
    for (const p of active) {
      sumX += p.x;
      sumY += p.y;
    }
    const count = Math.max(1, active.length);
    const midX = sumX / count;
    const midY = sumY / count;

    let sumRadius = 0;
    const angles = new Map<number, number>();
    for (const p of active) {
      const dx = p.x - midX;
      const dy = p.y - midY;
      const r = Math.hypot(dx, dy);
      sumRadius += r;
      if (r >= MIN_TWIST_RADIUS_PX) {
        angles.set(p.id, Math.atan2(dy, dx));
      }
    }
    return {
      midX,
      midY,
      avgRadius: Math.max(8, sumRadius / count),
      angles,
    };
  }

  private reanchorMultiTouch(resetTwist: boolean): void {
    if (this.pointers.size < 2) return;
    const { midX, midY, avgRadius, angles } = this.getMultiTouchMetrics();
    this.pinchStartRadius = avgRadius;
    this.pinchStartZoom = this.store.camera.zoom;
    this.pinchLastMidX = midX;
    this.pinchLastMidY = midY;
    this.pinchPrevAngles = angles;
    if (resetTwist) {
      this.pinchAccumAngle = 0;
    }
  }

  private beginPinch(): void {
    if (this.pointers.size < 2) return;
    this.mode = 'pinch';
    this.movedBeyondTap = true;
    this.lastPaintedKey = null;
    this.fenceAnchorTile = null;
    this.velX = 0;
    this.velY = 0;
    this.reanchorMultiTouch(true);
  }

  private updatePinch(): void {
    if (this.pointers.size < 2) return;
    const { width, height } = this.renderer.getViewportSize();
    const cam = this.store.camera;
    const { midX, midY, avgRadius, angles } = this.getMultiTouchMetrics();

    // 1. Pinch-zoom & two-finger pan anchored under the finger centroid
    const worldBefore = screenToWorld(this.pinchLastMidX, this.pinchLastMidY, cam, width, height);

    const ratio = avgRadius / Math.max(8, this.pinchStartRadius);
    cam.zoom = Math.max(cam.minZoom, Math.min(cam.maxZoom, this.pinchStartZoom * ratio));

    const worldAfter = screenToWorld(midX, midY, cam, width, height);
    cam.x += worldBefore.x - worldAfter.x;
    cam.y += worldBefore.y - worldAfter.y;
    this.store.clampCamera();

    this.pinchLastMidX = midX;
    this.pinchLastMidY = midY;

    // 2. Multi-finger twist-to-rotate around the centroid
    let deltaSum = 0;
    let deltaCount = 0;
    for (const [id, angle] of angles) {
      const prevAngle = this.pinchPrevAngles.get(id);
      if (prevAngle !== undefined) {
        deltaSum += normalizeAngleDelta(angle - prevAngle);
        deltaCount += 1;
      }
    }
    this.pinchPrevAngles = angles;

    if (deltaCount > 0 && avgRadius >= MIN_TWIST_RADIUS_PX) {
      this.pinchAccumAngle += deltaSum / deltaCount;

      if (Math.abs(this.pinchAccumAngle) >= ROTATE_TWIST_THRESHOLD_RAD) {
        const dir: 1 | -1 = this.pinchAccumAngle > 0 ? 1 : -1;
        const pivotWorld = screenToWorld(midX, midY, cam, width, height);
        this.store.rotateMap(dir, pivotWorld);
        this.sound.playClick();
        // Re-anchor zoom/pan cleanly around the rotated view without jumping
        this.reanchorMultiTouch(true);
      }
    }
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
