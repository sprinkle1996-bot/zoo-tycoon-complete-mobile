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
import type { IsoRenderer } from '../renderer/IsoRenderer';

const COMPASS_LABELS = ['N', 'E', 'S', 'W'] as const;

/**
 * Classic 2003 Zoo Tycoon isometric Mini-Map widget with live compass orientation.
 * Tap or drag anywhere on the mini-map to jump the camera across the park instantly!
 */
export class MiniMap {
  private container: HTMLDivElement;
  private canvas: HTMLCanvasElement;
  private badge: HTMLSpanElement;
  private ctx: CanvasRenderingContext2D;
  private store: GameStore;
  private renderer: IsoRenderer;
  private dragging = false;
  private lastDrawMs = 0;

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

  render(nowMs: number): void {
    const state = this.store.getState();
    if (state.appView !== 'PLAYING' || !state.showMiniMap) return;
    if (!this.dragging && nowMs - this.lastDrawMs < 100) return;
    this.lastDrawMs = nowMs;

    const ctx = this.ctx;
    const map = this.store.map;
    const rot = state.mapRotation;
    const { viewW, viewH } = getViewDimensions(map.width, map.height, rot);

    ctx.clearRect(0, 0, this.cssW, this.cssH);

    // Classic dark-emerald radar well
    ctx.fillStyle = '#0d1d11';
    ctx.fillRect(0, 0, this.cssW, this.cssH);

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
    const tl = screenToWorld(0, 0, cam, vw, vh);
    const br = screenToWorld(vw, vh, cam, vw, vh);

    const centerViewTile = worldToTileFloat(cam.x, cam.y - HALF_H);
    const cPt = this.viewToMini(centerViewTile.x, centerViewTile.y, viewW, viewH);
    const worldSpanX = (br.x - tl.x) / (HALF_W * viewW);
    const worldSpanY = (br.y - tl.y) / (HALF_H * (viewW + viewH));
    const rectW = Math.max(12, Math.min(this.cssW - 6, worldSpanX * (this.cssW - 12)));
    const rectH = Math.max(8, Math.min(this.cssH - 6, worldSpanY * (this.cssH - 12)));

    ctx.strokeStyle = '#fff5b8';
    ctx.lineWidth = 1.4;
    ctx.strokeRect(cPt.x - rectW * 0.5, cPt.y - rectH * 0.5, rectW, rectH);
  }
}
