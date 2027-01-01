import type { RailLine } from '../world/monorail';
import { TERRAIN_MAP } from '../data/terrain';
import type { GameStore } from '../engine/GameStore';
import {
  getViewDimensions,
  HALF_H,
  HALF_W,
  mapToViewFloat,
  screenToWorld,
  viewToMapFloat,
  worldToTileFloat,
} from '../engine/IsoMath';
import type { MapRotation } from '../types/game';
import type { IsoRenderer } from '../renderer/IsoRenderer';

const COMPASS_LABELS = ['N', 'E', 'S', 'W'] as const;

/**
 * Classic 2003 Zoo Tycoon isometric Mini-Map widget with live compass orientation.
 * Tap or drag anywhere on the mini-map to jump the camera across the park instantly!
 */
function trace(line: RailLine | null, draw: (x: number, y: number, first: boolean) => void): boolean {
  line?.points.forEach((p, i) => draw(p.x, p.y, i === 0));
  return Boolean(line?.loop);
}

export class MiniMap {
  private container: HTMLDivElement;
  private canvas: HTMLCanvasElement;
  private badge: HTMLSpanElement;
  private ctx: CanvasRenderingContext2D;
  private store: GameStore;
  private renderer: IsoRenderer;
  private dragging = false;
  private lastDrawMs = 0;
  private base: HTMLCanvasElement | null = null;
  private baseKey = '';
  private baseAt = 0;

  private readonly cssW = 118;
  private readonly cssH = 72;

  constructor(store: GameStore, renderer: IsoRenderer) {
    this.store = store;
    this.renderer = renderer;

    this.container = document.createElement('div');
    this.container.className = 'zt-minimap-shell';
    this.container.id = 'zt-minimap';
    this.container.setAttribute('aria-label', 'Zoo Mini-Map — Tap or drag to jump');

    this.canvas = document.createElement('canvas');
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.canvas.width = Math.round(this.cssW * dpr);
    this.canvas.height = Math.round(this.cssH * dpr);
    this.canvas.style.width = `${this.cssW}px`;
    this.canvas.style.height = `${this.cssH}px`;
    this.canvas.className = 'zt-minimap-canvas';

    this.ctx = this.canvas.getContext('2d')!;
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    this.badge = document.createElement('span');
    this.badge.className = 'zt-minimap-label';
    this.badge.id = 'zt-minimap-compass';
    this.badge.textContent = 'MAP · N';

    this.container.appendChild(this.canvas);
    this.container.appendChild(this.badge);
    document.body.appendChild(this.container);

    this.canvas.addEventListener('pointerdown', this.onPointerDown);
    this.canvas.addEventListener('pointermove', this.onPointerMove);
    this.canvas.addEventListener('pointerup', this.onPointerUp);
    this.canvas.addEventListener('pointercancel', this.onPointerUp);

    this.store.subscribe((state) => {
      this.container.style.display =
        state.appView === 'PLAYING' && state.showMiniMap ? 'block' : 'none';
      this.badge.textContent = `MAP · ${COMPASS_LABELS[state.mapRotation]}`;
      // Force immediate redraw after rotation changes
      this.lastDrawMs = 0;
    });
  }

  private mapCoordsFromPointer(e: PointerEvent): { tx: number; ty: number } {
    const rect = this.canvas.getBoundingClientRect();
    const px = e.clientX - rect.left;
    const py = e.clientY - rect.top;

    const mapW = this.store.map.width;
    const mapH = this.store.map.height;
    const rot = this.store.getState().mapRotation;
    const { viewW, viewH } = getViewDimensions(mapW, mapH, rot);
    const cx = this.cssW * 0.5;
    const topPad = 6;
    const usableH = this.cssH - topPad * 2;
    const usableW = this.cssW - 12;

    const u = ((px - cx) / (usableW * 0.5)) * (viewW * 0.5);
    const v = ((py - topPad) / usableH) * (viewW + viewH - 2);
    const vx = (v + u) * 0.5;
    const vy = (v - u) * 0.5;

    const mapped = viewToMapFloat(vx + 0.5, vy + 0.5, mapW, mapH, rot);
    return { tx: mapped.x - 0.5, ty: mapped.y - 0.5 };
  }

  private jumpFromEvent(e: PointerEvent): void {
    const { tx, ty } = this.mapCoordsFromPointer(e);
    this.store.jumpCameraToTile(tx, ty);
  }

  private onPointerDown = (e: PointerEvent): void => {
    e.stopPropagation();
    this.dragging = true;
    try {
      this.canvas.setPointerCapture(e.pointerId);
    } catch {
      // Ignore synthetic events
    }
    this.jumpFromEvent(e);
  };

  private onPointerMove = (e: PointerEvent): void => {
    if (!this.dragging) return;
    e.stopPropagation();
    this.jumpFromEvent(e);
  };

  private onPointerUp = (e: PointerEvent): void => {
    this.dragging = false;
    try {
      this.canvas.releasePointerCapture(e.pointerId);
    } catch {
      // Ignore
    }
  };

  private viewToMini(vx: number, vy: number, viewW: number, viewH: number): { x: number; y: number } {
    const cx = this.cssW * 0.5;
    const topPad = 6;
    const usableH = this.cssH - topPad * 2;
    const usableW = this.cssW - 12;

    const x = cx + ((vx - vy) / viewW) * (usableW * 0.5);
    const y = topPad + ((vx + vy) / (viewW + viewH)) * usableH;
    return { x, y };
  }

  /** The ground itself changes rarely, so it is drawn once in a while and copied in between. */
  private land(nowMs: number, rot: MapRotation, viewW: number, viewH: number): HTMLCanvasElement {
    const map = this.store.map;
    const key = `${rot}|${map.width}|${map.height}`;
    const old = this.base;
    if (old && this.baseKey === key && nowMs - this.baseAt < 1500 && nowMs >= this.baseAt) return old;
    this.baseKey = key;
    this.baseAt = nowMs;
    const base = old ?? document.createElement('canvas');
    this.base = base;
    base.width = this.canvas.width;
    base.height = this.canvas.height;
    const ctx = base.getContext('2d')!;
    ctx.scale(base.width / this.cssW, base.height / this.cssH);
    const step = map.width >= 50 ? 2 : 1;
    const dotSize = step === 2 ? 2.4 : 1.8;

    for (let y = 0; y < map.height; y += step) {
      for (let x = 0; x < map.width; x += step) {
        const tile = map.getTile(x, y);
        if (!tile) continue;
        const v = mapToViewFloat(x + 0.5, y + 0.5, map.width, map.height, rot);
        const pt = this.viewToMini(v.x - 0.5, v.y - 0.5, viewW, viewH);
        if (tile.path) {
          ctx.fillStyle = '#cfc7b2';
        } else if (tile.exhibitId) {
          ctx.fillStyle = TERRAIN_MAP[tile.terrain].isWater ? '#3cbbe8' : '#d8b44c';
        } else {
          ctx.fillStyle = TERRAIN_MAP[tile.terrain].baseColor;
        }
        ctx.fillRect(pt.x - dotSize * 0.5, pt.y - dotSize * 0.5, dotSize, dotSize);
      }
    }
    const line = new Path2D();
    const loop = trace(this.store.rail().line, (x, y, first) => {
      const v = mapToViewFloat(x, y, map.width, map.height, rot);
      const pt = this.viewToMini(v.x - 0.5, v.y - 0.5, viewW, viewH);
      if (first) line.moveTo(pt.x, pt.y);
      else line.lineTo(pt.x, pt.y);
    });
    if (loop) line.closePath();
    ctx.lineJoin = 'round';
    ctx.strokeStyle = 'rgba(40, 12, 8, 0.7)';
    ctx.lineWidth = 2.6;
    ctx.stroke(line);
    ctx.strokeStyle = '#ff6a4d';
    ctx.lineWidth = 1.3;
    ctx.stroke(line);
    return base;
  }

  render(nowMs: number): void {
    const state = this.store.getState();
    if (state.appView !== 'PLAYING' || !state.showMiniMap) return;
    const rotating = this.store.isRotationAnimating();
    if (!this.dragging && !rotating && nowMs - this.lastDrawMs < 100) return;
    this.lastDrawMs = nowMs;

    const ctx = this.ctx;
    const map = this.store.map;
    const rot = state.mapRotation;
    const visualAngle = this.store.getVisualRotationOffset();
    const continuousAngle = this.store.getContinuousRotationRad();
    const { viewW, viewH } = getViewDimensions(map.width, map.height, rot);

    const compassText = `MAP · ${COMPASS_LABELS[rot]}`;
    if (this.badge.textContent !== compassText) {
      this.badge.textContent = compassText;
    }

    ctx.clearRect(0, 0, this.cssW, this.cssH);

    // Classic dark-emerald radar well
    ctx.fillStyle = '#0d1d11';
    ctx.fillRect(0, 0, this.cssW, this.cssH);

    ctx.save();
    if (Math.abs(visualAngle) > 1e-4) {
      const mcx = this.cssW * 0.5;
      const mcy = this.cssH * 0.5;
      ctx.translate(mcx, mcy);
      ctx.scale(1, 0.5);
      ctx.rotate(visualAngle);
      ctx.scale(1, 2);
      ctx.translate(-mcx, -mcy);
    }

    ctx.drawImage(this.land(nowMs, rot, viewW, viewH), 0, 0, this.cssW, this.cssH);

    // Highlight animals as bright gold dots
    ctx.fillStyle = '#ffef78';
    for (const a of this.store.animals) {
      const v = mapToViewFloat(a.x, a.y, map.width, map.height, rot);
      const pt = this.viewToMini(v.x - 0.5, v.y - 0.5, viewW, viewH);
      ctx.fillRect(pt.x - 1.2, pt.y - 1.2, 2.5, 2.5);
    }

    // Draw live camera viewport rectangle on the mini-map
    const { width: vw, height: vh } = this.renderer.getViewportSize();
    const cam = this.store.camera;
    const tl = screenToWorld(0, 0, cam, vw, vh, 0);
    const br = screenToWorld(vw, vh, cam, vw, vh, 0);

    const centerViewTile = worldToTileFloat(cam.x, cam.y - HALF_H);
    const cPt = this.viewToMini(centerViewTile.x, centerViewTile.y, viewW, viewH);
    const worldSpanX = (br.x - tl.x) / (HALF_W * viewW);
    const worldSpanY = (br.y - tl.y) / (HALF_H * (viewW + viewH));
    const rectW = Math.max(12, Math.min(this.cssW - 6, worldSpanX * (this.cssW - 12)));
    const rectH = Math.max(8, Math.min(this.cssH - 6, worldSpanY * (this.cssH - 12)));

    ctx.strokeStyle = '#fff5b8';
    ctx.lineWidth = 1.4;
    ctx.strokeRect(cPt.x - rectW * 0.5, cPt.y - rectH * 0.5, rectW, rectH);
    ctx.restore();

    // Smooth rotating brass compass needle in top-right corner showing live North direction
    const compX = this.cssW - 13;
    const compY = 13;
    ctx.save();
    ctx.translate(compX, compY);
    ctx.fillStyle = 'rgba(13, 29, 17, 0.84)';
    ctx.strokeStyle = 'rgba(214, 178, 86, 0.85)';
    ctx.lineWidth = 1.1;
    ctx.beginPath();
    ctx.arc(0, 0, 9.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Rotate needle smoothly with continuousAngle (0 = North pointing up-right at -45°? Up = 0 for clear cardinal N!)
    ctx.rotate(continuousAngle);
    // Red-gold North pointer
    ctx.fillStyle = '#f25c49';
    ctx.beginPath();
    ctx.moveTo(0, -7);
    ctx.lineTo(2.6, 0);
    ctx.lineTo(-2.6, 0);
    ctx.closePath();
    ctx.fill();
    // Ivory South tail
    ctx.fillStyle = '#d9cfb8';
    ctx.beginPath();
    ctx.moveTo(0, 7);
    ctx.lineTo(2.2, 0);
    ctx.lineTo(-2.2, 0);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#f5dc82';
    ctx.beginPath();
    ctx.arc(0, 0, 1.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
}
