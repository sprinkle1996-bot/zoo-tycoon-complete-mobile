import type { SoundManager } from '../audio/SoundManager';
import type { IsoRenderer } from '../renderer/IsoRenderer';
import type { StagedFenceEdge } from '../types/entities';
import type { TileCoord } from '../types/grid';
import { computeStraightFenceLine } from './ExhibitManager';
import type { GameStore } from './GameStore';
import {
  ELEV_STEP,
  mapToViewFloat,
  tileToWorld,
  normalizeAngleRad,
  pickNearestFenceEdge,
  pickTileAtScreen,
  screenToWorld,
  tileFloatToWorldCenter,
  viewToMapFloat,
  worldToTileFloat,
  type CanonicalFenceEdge,
} from './IsoMath';
import { STATION } from '../world/monorail';
import { beamPx, berth, platformPx } from '../world/railWays';

interface TrackedPointer {
  id: number;
  x: number;
  y: number;
  startX: number;
  startY: number;
  button: number;
}

const TAP_THRESHOLD_PX = 9;
const TWIST_DEADZONE_RAD = 0.08; // ~4.6 deg deadzone so pure pinch-zoom or 2-finger pan never jitters rotation
const MIN_TWIST_RADIUS_PX = 16;

function isTapPlacementTool(kind: string): boolean {
  return kind === 'animal' || kind === 'scenery' || kind === 'building' || kind === 'staff';
}

/**
 * Mobile-first unified Pointer Events controller:
 * - Silky 1-finger panning with smooth momentum/inertia across Pan mode, tap-to-place tools,
 *   AND pre-sized enclosure tools (6x6, 8x8, 10x10, 12x12, 14x14): drag to pan, single tap to place!
 * - Single / Line fence mode: tap to toggle a snapped edge, 1-finger drag to draw a straight 1-tile fence line,
 *   while 2-finger drag/pinch/twist remains active to pan, zoom, and smoothly rotate!
 * - Continuous drag-to-paint for Terrain, Paths, Elevation, Bulldoze, and Custom Drag Fences.
 * - Multi-finger (2+) pinch-zoom, pan, and smooth continuous twist-to-rotate (easing to nearest 90° on release)
 *   work seamlessly in EVERY tool mode.
 */
export class CameraController {
  private canvas: HTMLCanvasElement;
  private store: GameStore;
  private renderer: IsoRenderer;
  private sound: SoundManager;

  private pointers = new Map<number, TrackedPointer>();
  private mode: 'idle' | 'pan' | 'paint' | 'fence_drag' | 'fence_line' | 'pinch' = 'idle';
  private movedBeyondTap = false;
  private lastPaintedKey: string | null = null;
  /** Track touched in this stroke, and how far above the ground the finger follows it. */
  private stroked = new Set<string>();
  private lift = 0;
  private fenceAnchorTile: TileCoord | null = null;

  // Single / Line fence stroke state
  private fenceLineStartEdge: CanonicalFenceEdge | null = null;
  private fenceLineStartMapFloat: { x: number; y: number } | null = null;
  private fenceLineBaseSegments: StagedFenceEdge[] = [];
  private fenceLineLastKey = '';

  // Multi-touch pinch + pan + continuous twist state
  private pinchStartRadius = 0;
  private pinchStartZoom = 1;
  private pinchLastMidX = 0;
  private pinchLastMidY = 0;
  private pinchPrevAngles = new Map<number, number>();
  private twistRawAccum = 0;
  private twistEngaged = false;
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
    this.twistRawAccum = 0;
    this.twistEngaged = false;
    this.fenceLineStartEdge = null;
    this.fenceLineStartMapFloat = null;
    this.fenceLineBaseSegments = [];
    this.fenceLineLastKey = '';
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
        this.store.rotateMapAnimated(-1);
        this.sound.playClick();
      }
      if (e.code === 'KeyE') {
        this.store.rotateMapAnimated(1);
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
      this.store.getVisualRotationOffset(),
    );
  }

  /** Tile of the track or station under a finger. They are high up, so it isn't the ground that is touched. */
  private pickTrack(sx: number, sy: number): TileCoord | null {
    const { map, camera } = this.store;
    const { width, height } = this.renderer.getViewportSize();
    const rot = this.store.getState().mapRotation;
    let best: TileCoord | null = null;
    let least = Infinity;
    const near = (c: TileCoord, px: number, reach: number) => {
      const v = mapToViewFloat(c.x + 0.5, c.y + 0.5, map.width, map.height, rot);
      const p = tileToWorld(v.x, v.y, px / ELEV_STEP);
      const d = Math.hypot((p.x - camera.x) * camera.zoom + width / 2 - sx, ((p.y - camera.y) * camera.zoom + height / 2 - sy) * 1.5) / reach;
      if (d >= 1 || d >= least) return;
      least = d;
      best = { x: c.x, y: c.y };
    };
    const ground = (c: TileCoord) => Math.max(...(map.getTile(c.x, c.y)?.corners ?? [0])) * ELEV_STEP;
    const size = Math.max(16, 22 * camera.zoom);
    for (const p of this.store.railSetup.track.values()) near(p, ground(p) + beamPx(p.level), size);
    for (const b of this.store.buildings) {
      if (b.buildingId !== STATION) continue;
      const px = platformPx(this.store.stationLevel(b));
      for (const c of berth(b)) for (const h of [px + 8, px * 0.5]) near(c, ground(c) + h, size * 1.3);
    }
    return best;
  }

  /** What a tap with the track tool means: the track itself if that was touched, otherwise the ground. */
  private aimTrack(sx: number, sy: number): TileCoord | null {
    return this.pickTrack(sx, sy) ?? this.pickTile(sx, sy);
  }

  private pickFenceEdge(sx: number, sy: number): CanonicalFenceEdge | null {
    const { width, height } = this.renderer.getViewportSize();
    return pickNearestFenceEdge(
      sx,
      sy,
      this.store.camera,
      width,
      height,
      this.store.map.width,
      this.store.map.height,
      (x, y) => this.store.map.getTile(x, y),
      this.store.getState().mapRotation,
      this.store.getVisualRotationOffset(),
    );
  }

  private screenToMapFloat(sx: number, sy: number): { x: number; y: number } {
    const { width, height } = this.renderer.getViewportSize();
    const world = screenToWorld(
      sx,
      sy,
      this.store.camera,
      width,
      height,
      this.store.getVisualRotationOffset(),
    );
    const viewTile = worldToTileFloat(world.x, world.y);
    return viewToMapFloat(
      viewTile.x,
      viewTile.y,
      this.store.map.width,
      this.store.map.height,
      this.store.getState().mapRotation,
    );
  }

  private isSingleLineFenceTool(): boolean {
    const st = this.store.getState();
    const tool = st.activeTool;
    if (tool.kind !== 'fence') return false;
    if (tool.fenceId === 'exhibit_gate' || tool.fenceId === 'tank_portal') return false;
    return st.enclosurePreset === 'single';
  }

  private usesTapToStageWithPanDrag(): boolean {
    const st = this.store.getState();
    const tool = st.activeTool;
    if (isTapPlacementTool(tool.kind)) return true;
    if (
      tool.kind === 'relocate_animal' ||
      tool.kind === 'relocate_staff' ||
      tool.kind === 'assign_staff_exhibit'
    ) {
      return true;
    }
    if (tool.kind === 'fence') {
      if (tool.fenceId === 'exhibit_gate' || tool.fenceId === 'tank_portal') return true;
      // Pre-sized enclosures (6x6..14x14) let 1-finger drag PAN smoothly and single tap stage!
      // Both 'drag' box mode and 'single' line mode use 1-finger drag to draw (with 2-finger pan/zoom).
      return typeof st.enclosurePreset === 'number';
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
      this.store.clearFollowTarget();
      // If a 2nd finger landed mid-fence-line stroke, cleanly restore staged segments before switching to 2-finger nav
      if (this.mode === 'fence_line') {
        this.store.restoreStagedFenceSegments(this.fenceLineBaseSegments);
        this.fenceLineStartEdge = null;
        this.fenceLineStartMapFloat = null;
        this.fenceLineBaseSegments = [];
        this.fenceLineLastKey = '';
      }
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
    this.fenceLineStartEdge = null;
    this.fenceLineStartMapFloat = null;
    this.fenceLineBaseSegments = [];
    this.fenceLineLastKey = '';

    const tool = this.store.getState().activeTool;
    const forcePan = e.button === 1 || e.button === 2 || this.spacePressed;

    if (tool.kind === 'pan' || forcePan || this.usesTapToStageWithPanDrag()) {
      // 1-finger drag pans effortlessly; clean tap inspects (Pan mode) or stages placement!
      this.mode = 'pan';
      return;
    }

    if (this.isSingleLineFenceTool() && tool.kind === 'fence') {
      // Single / Line fence mode: 1-finger tap toggles snapped edge, 1-finger drag draws straight 1-tile fence line!
      this.mode = 'fence_line';
      const edge = this.pickFenceEdge(pt.x, pt.y);
      if (edge) {
        this.fenceLineStartEdge = edge;
        this.fenceLineStartMapFloat = this.screenToMapFloat(pt.x, pt.y);
        const currPending = this.store.getState().pendingPlacement;
        this.fenceLineBaseSegments =
          currPending?.kind === 'fence_segments' &&
          currPending.itemId === tool.fenceId &&
          currPending.segments
            ? currPending.segments.map((s) => ({ ...s }))
            : [];
      }
      return;
    }

    if (tool.kind === 'track') {
      const c = this.aimTrack(pt.x, pt.y);
      // Laying goes by taps, or by dragging on from an open end. Other drags move the map
      const grab = c && this.store.trackEnds().some((e) => Math.abs(e.x - c.x) + Math.abs(e.y - c.y) <= 1);
      const onTrack = c && this.store.railSetup.track.has(`${c.x},${c.y}`);
      this.stroked.clear();
      if (!c || (tool.job === 'lay' ? !grab : !onTrack)) {
        this.mode = 'pan';
        return;
      }
      this.mode = 'paint';
      // Started on the beam itself, the finger keeps to the height of the beam
      const level = this.store.trackEnds().find((e) => e.x === c.x && e.y === c.y)?.level;
      this.lift = level && this.pickTrack(pt.x, pt.y) ? beamPx(level) : 0;
      this.store.beginToolStroke(c);
      this.paintIfNew(c);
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
      this.store.setLiveCostTooltip(this.store.estimateLiveToolTooltipForTile(tile));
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
        this.store.setLiveCostTooltip(tile ? this.store.estimateLiveToolTooltipForTile(tile) : null);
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
      if (this.mode === 'pan') {
        this.store.clearFollowTarget();
      }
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

    if (this.mode === 'fence_line' && this.fenceLineStartEdge && this.fenceLineStartMapFloat) {
      if (!this.movedBeyondTap) return;
      const endMapFloat = this.screenToMapFloat(pt.x, pt.y);
      const lineEdges = computeStraightFenceLine(
        this.fenceLineStartMapFloat,
        endMapFloat,
        this.fenceLineStartEdge,
        this.store.map.width,
        this.store.map.height,
      );
      const strokeKey = lineEdges.map((edge) => edge.key).join('|');
      if (strokeKey !== this.fenceLineLastKey) {
        this.fenceLineLastKey = strokeKey;
        this.store.stageFenceLineStroke(this.fenceLineBaseSegments, lineEdges);
      }
      return;
    }

    if (this.mode === 'fence_drag' && this.fenceAnchorTile) {
      const tile = this.pickTile(pt.x, pt.y);
      if (tile && this.movedBeyondTap) {
        this.store.stagePlacement(this.fenceAnchorTile, tile);
      }
      return;
    }

    if (this.mode === 'paint' && this.store.getState().activeTool.kind === 'track') {
      if (!this.movedBeyondTap) return;
      const tool = this.store.getState().activeTool;
      const c = tool.kind === 'track' && tool.job === 'lay' ? this.pickTile(pt.x, pt.y + this.lift * this.store.camera.zoom) : this.pickTrack(pt.x, pt.y);
      if (c) this.paintIfNew(c);
      return;
    }

    if (this.mode === 'paint') {
      const tile = this.pickTile(pt.x, pt.y);
      this.store.setHoveredTile(tile);
      if (tile) {
        this.store.setLiveCostTooltip(this.store.estimateLiveToolTooltipForTile(tile));
        this.paintIfNew(tile);
      } else {
        this.store.setLiveCostTooltip(null);
      }
    }
  };

  private onPointerUp = (e: PointerEvent): void => {
    const tracked = this.pointers.get(e.pointerId);
    const wasCleanPanTap =
      this.mode === 'pan' && !this.movedBeyondTap && this.pointers.size === 1 && tracked;
    const wasFenceLineEnd = this.mode === 'fence_line' && this.pointers.size === 1 && tracked;

    this.pointers.delete(e.pointerId);

    if (wasFenceLineEnd) {
      this.velX = 0;
      this.velY = 0;
      if (!this.movedBeyondTap) {
        const edge = this.fenceLineStartEdge ?? this.pickFenceEdge(tracked.x, tracked.y);
        if (edge) {
          this.store.stageSingleFenceTap(edge);
          this.sound.playClick();
        }
      } else if (this.fenceLineLastKey) {
        this.sound.playClick();
      }
      this.fenceLineStartEdge = null;
      this.fenceLineStartMapFloat = null;
      this.fenceLineBaseSegments = [];
      this.fenceLineLastKey = '';
    } else if (wasCleanPanTap) {
      // Cancel residual inertia on taps
      this.velX = 0;
      this.velY = 0;
      const tool = this.store.getState().activeTool;

      if (
        tool.kind === 'relocate_animal' ||
        tool.kind === 'relocate_staff' ||
        tool.kind === 'assign_staff_exhibit'
      ) {
        const tile = this.pickTile(tracked.x, tracked.y);
        if (tile && this.store.handleSpecialToolTap(tile)) {
          this.sound.playPlace();
        }
      } else if (
        tool.kind === 'fence' &&
        (tool.fenceId === 'exhibit_gate' || tool.fenceId === 'tank_portal')
      ) {
        const edge = this.pickFenceEdge(tracked.x, tracked.y);
        if (edge) {
          this.store.stageGateAtEdge(edge);
          this.sound.playClick();
        } else {
          const tile = this.pickTile(tracked.x, tracked.y);
          if (tile) {
            this.store.stagePlacement(tile);
            this.sound.playClick();
          }
        }
      } else if (tool.kind === 'track') {
        const c = this.aimTrack(tracked.x, tracked.y);
        if (c) {
          this.stroked.clear();
          this.lastPaintedKey = null;
          this.store.beginToolStroke(c);
          this.paintIfNew(c);
        }
      } else if (tool.kind === 'scenery') {
        const tile = this.pickTile(tracked.x, tracked.y);
        if (tile) {
          if (this.store.placeSceneryAt(tile)) this.sound.playPlace();
          else this.sound.playClick();
        }
      } else if (this.usesTapToStageWithPanDrag()) {
        const tile = this.pickTile(tracked.x, tracked.y);
        if (tile) {
          this.store.stagePlacement(tile);
          this.sound.playClick();
        }
      } else if (tool.kind === 'pan') {
        const { width, height } = this.renderer.getViewportSize();
        if (this.store.pickAndInspectAtScreen(tracked.x, tracked.y, width, height)) {
          this.sound.playClick();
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
      // Multi-finger gesture ended: smoothly settle map rotation to nearest 90° angle!
      this.store.finishTwistRotation();
      this.mode = 'pan';
      this.movedBeyondTap = true;
      this.velX = 0;
      this.velY = 0;
      this.pinchPrevAngles.clear();
      this.twistRawAccum = 0;
      this.twistEngaged = false;
    } else if (this.pointers.size === 0) {
      if (this.mode === 'pinch') {
        this.store.finishTwistRotation();
      }
      this.mode = 'idle';
      this.lastPaintedKey = null;
      this.fenceAnchorTile = null;
      this.fenceLineStartEdge = null;
      this.fenceLineStartMapFloat = null;
      this.fenceLineBaseSegments = [];
      this.fenceLineLastKey = '';
      this.pinchPrevAngles.clear();
      this.twistRawAccum = 0;
      this.twistEngaged = false;
      if (e.pointerType !== 'mouse') {
        this.store.setHoveredTile(null);
        this.store.setLiveCostTooltip(null);
      }
    }
  };

  private onPointerLeave = (e: PointerEvent): void => {
    if (e.pointerType === 'mouse' && this.pointers.size === 0) {
      this.store.setHoveredTile(null);
      this.store.setLiveCostTooltip(null);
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
    const visualAngle = this.store.getVisualRotationOffset();

    const worldBefore = screenToWorld(pt.x, pt.y, cam, width, height, visualAngle);
    const zoomFactor = e.deltaY < 0 ? 1.12 : 1 / 1.12;
    cam.zoom = Math.max(cam.minZoom, Math.min(cam.maxZoom, cam.zoom * zoomFactor));

    const worldAfter = screenToWorld(pt.x, pt.y, cam, width, height, visualAngle);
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
      this.twistRawAccum = 0;
      this.twistEngaged = false;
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
    this.store.beginTwistRotation();
    this.reanchorMultiTouch(true);
  }

  private updatePinch(): void {
    if (this.pointers.size < 2) return;
    const { width, height } = this.renderer.getViewportSize();
    const cam = this.store.camera;
    const map = this.store.map;
    const { midX, midY, avgRadius, angles } = this.getMultiTouchMetrics();

    // 1. Capture exact map coordinate currently under the previous finger centroid
    const oldVisualAngle = this.store.getVisualRotationOffset();
    const oldRot = this.store.getState().mapRotation;
    const worldBefore = screenToWorld(
      this.pinchLastMidX,
      this.pinchLastMidY,
      cam,
      width,
      height,
      oldVisualAngle,
    );
    const viewBefore = worldToTileFloat(worldBefore.x, worldBefore.y);
    const mapAnchor = viewToMapFloat(viewBefore.x, viewBefore.y, map.width, map.height, oldRot);

    // 2. Apply pinch-zoom smoothly
    const ratio = avgRadius / Math.max(8, this.pinchStartRadius);
    cam.zoom = Math.max(cam.minZoom, Math.min(cam.maxZoom, this.pinchStartZoom * ratio));

    // 3. Apply continuous multi-finger twist directly to ground-plane rotation
    let deltaSum = 0;
    let deltaCount = 0;
    for (const [id, angle] of angles) {
      const prevAngle = this.pinchPrevAngles.get(id);
      if (prevAngle !== undefined) {
        deltaSum += normalizeAngleRad(angle - prevAngle);
        deltaCount += 1;
      }
    }
    this.pinchPrevAngles = angles;

    if (deltaCount > 0 && avgRadius >= MIN_TWIST_RADIUS_PX) {
      const stepDelta = deltaSum / deltaCount;
      if (!this.twistEngaged) {
        this.twistRawAccum += stepDelta;
        if (Math.abs(this.twistRawAccum) >= TWIST_DEADZONE_RAD) {
          this.twistEngaged = true;
          const excess =
            this.twistRawAccum - Math.sign(this.twistRawAccum) * TWIST_DEADZONE_RAD;
          if (this.store.applyTwistDelta(excess)) {
            this.sound.playClick();
          }
        }
      } else if (this.store.applyTwistDelta(stepDelta)) {
        this.sound.playClick();
      }
    }

    // 4. Re-pin the exact map coordinate `mapAnchor` right under the new finger centroid `(midX, midY)`
    const newRot = this.store.getState().mapRotation;
    const newVisualAngle = this.store.getVisualRotationOffset();
    const newViewAnchor = mapToViewFloat(mapAnchor.x, mapAnchor.y, map.width, map.height, newRot);
    const worldAnchorNow = tileFloatToWorldCenter(newViewAnchor.x, newViewAnchor.y);
    const worldUnderMid = screenToWorld(midX, midY, cam, width, height, newVisualAngle);

    cam.x += worldAnchorNow.x - worldUnderMid.x;
    cam.y += worldAnchorNow.y - worldUnderMid.y;
    this.store.clampCamera();

    this.pinchLastMidX = midX;
    this.pinchLastMidY = midY;
  }

  private paintIfNew(coord: TileCoord): void {
    const key = `${coord.x},${coord.y}`;
    if (this.lastPaintedKey === key) return;
    this.lastPaintedKey = key;

    const tool = this.store.getState().activeTool;
    if (tool.kind === 'track') {
      // Once for each stroke, however the finger wobbles
      if (this.stroked.has(key)) return;
      this.stroked.add(key);
      if (this.store.applyActiveToolAt(coord)) this.sound.playPaint('path');
      return;
    }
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
