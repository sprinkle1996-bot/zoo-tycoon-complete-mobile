import { ELEV_STEP, HALF_H, HALF_W, mapToViewFloat, mapToViewTile } from '../engine/IsoMath';
import type { TileMap } from '../engine/TileMap';
import type { MapRotation } from '../types/game';
import type { TileData } from '../types/grid';

/** Tiles along each side of a patch. */
const SIZE = 8;
const MAX_PATCHES = 44;
/** Zoomed out, patches are small pictures, and many more of them show at once. */
const patchLimit = (density: number): number => Math.round(Math.min(220, Math.max(MAX_PATCHES, (MAX_PATCHES * 4) / Math.max(0.3, density * density))));
/** Spare pixels round a patch, for soft edges and flowers. */
const PAD = 12;
/** How far a patch reaches under its neighbours, in world pixels, so that no gap shows between them. */
const LAP = 2;

interface Patch {
  canvas: HTMLCanvasElement;
  rot: MapRotation;
  density: number;
  hash: number;
  /** Height all its tiles share. */
  height: number;
  /** Which of its tiles it holds. */
  has: Uint8Array;
  /** World position of the canvas corner in its own rotation, at height 0. */
  left: number;
  top: number;
  usedAt: number;
}

export type GroundPainter = (ctx: CanvasRenderingContext2D, tile: TileData, vx: number, vy: number, rot: MapRotation) => void;
/** Where a point of the map, at a height, appears in the picture. */
export type Projector = (mx: number, my: number, height: number) => { x: number; y: number };

/**
 * Keeps level ground as ready-made patches, so that a frame only has to lay down a dozen pictures instead of
 * drawing hundreds of tiles. Because a patch is a flat sheet it can also be turned to any angle.
 */
export class GroundCache {
  private patches = new Map<string, Patch>();
  private safe = new Uint8Array(0);
  private safeVersion = -1;
  private safeMap: TileMap | null = null;
  private frame = 0;

  /** Ground that can be drawn before everything else: level, with nothing lower close by to spill over it. */
  private isSafe(map: TileMap, tile: TileData): boolean {
    if (map !== this.safeMap || map.heightVersion !== this.safeVersion) {
      this.safeMap = map;
      this.safeVersion = map.heightVersion;
      this.safe = new Uint8Array(map.width * map.height);
      this.patches.clear();
    }
    if (tile.tankLevel > 0) return false;
    const i = tile.y * map.width + tile.x;
    if (this.safe[i] === 0) {
      const h = tile.corners[0];
      let ok = true;
      for (let dy = -3; ok && dy <= 3; dy++) {
        for (let dx = -3; ok && dx <= 3; dx++) {
          const t = map.getTile(tile.x + dx, tile.y + dy);
          if (!t) continue;
          const c = t.corners;
          const near = dx * dx <= 1 && dy * dy <= 1;
          ok = near ? c[0] === h && c[1] === h && c[2] === h && c[3] === h : Math.min(c[0], c[1], c[2], c[3]) >= h;
        }
      }
      this.safe[i] = ok ? 1 : 2;
    }
    return this.safe[i] === 1;
  }

  /**
   * Draws all ready patches among the given tiles and returns a test for tiles that still need drawing.
   * At most `budget` patches are made or brought up to date per frame.
   */
  draw(
    ctx: CanvasRenderingContext2D,
    map: TileMap,
    tiles: readonly { tile: TileData }[],
    rot: MapRotation,
    density: number,
    /** Copy pixels straight across: right when they fall on pixels, and quicker when they don't. */
    crisp: boolean,
    budget: number,
    project: Projector,
    paint: GroundPainter,
  ): (tile: TileData) => boolean {
    this.frame++;
    const wanted = new Map<string, { cx: number; cy: number; height: number }>();
    for (const { tile } of tiles) {
      if (!this.isSafe(map, tile)) continue;
      const cx = Math.floor(tile.x / SIZE);
      const cy = Math.floor(tile.y / SIZE);
      const key = `${cx},${cy},${tile.corners[0]}`;
      if (!wanted.has(key)) wanted.set(key, { cx, cy, height: tile.corners[0] });
    }
    let left = density < 1 ? budget * 3 : budget;
    const limit = patchLimit(density);
    let n = 0;
    for (const [key, w] of wanted) {
      let patch = this.patches.get(key);
      // Look for changes in a quarter of the patches each frame
      const check = patch && (n++ + this.frame) % 4 === 0;
      const stale = !patch || patch.rot !== rot || patch.density !== density || (check && patch.hash !== this.hashOf(map, w.cx, w.cy, w.height));
      if (stale && left > 0) {
        left--;
        patch = this.make(map, w.cx, w.cy, w.height, rot, density, paint, patch);
        this.patches.set(key, patch);
      }
      if (!patch) continue;
      patch.usedAt = this.frame;
      const { cx, cy } = w;
      const x0 = cx * SIZE;
      const y0 = cy * SIZE;
      // Three corners of the sheet say how to lay it
      const at = (mx: number, my: number) => {
        const v = mapToViewFloat(mx, my, map.width, map.height, patch!.rot);
        return { x: (v.x - v.y) * HALF_W - patch!.left, y: (v.x + v.y) * HALF_H - patch!.top };
      };
      const [a, b, c] = [at(x0, y0), at(x0 + SIZE, y0), at(x0, y0 + SIZE)];
      const [p, q, r] = [project(x0, y0, w.height), project(x0 + SIZE, y0, w.height), project(x0, y0 + SIZE, w.height)];
      const det = (b.x - a.x) * (c.y - a.y) - (c.x - a.x) * (b.y - a.y);
      const m11 = ((q.x - p.x) * (c.y - a.y) - (r.x - p.x) * (b.y - a.y)) / det;
      const m21 = ((r.x - p.x) * (b.x - a.x) - (q.x - p.x) * (c.x - a.x)) / det;
      const m12 = ((q.y - p.y) * (c.y - a.y) - (r.y - p.y) * (b.y - a.y)) / det;
      const m22 = ((r.y - p.y) * (b.x - a.x) - (q.y - p.y) * (c.x - a.x)) / det;
      ctx.save();
      ctx.imageSmoothingEnabled = !crisp;
      ctx.transform(m11, m12, m21, m22, p.x - m11 * a.x - m21 * a.y, p.y - m12 * a.x - m22 * a.y);
      ctx.drawImage(patch.canvas, 0, 0, patch.canvas.width / patch.density, patch.canvas.height / patch.density);
      ctx.restore();
    }
    if (this.patches.size > limit) {
      const old = [...this.patches].sort((a, b) => a[1].usedAt - b[1].usedAt);
      for (const [key, patch] of old) {
        if (this.patches.size <= limit || patch.usedAt === this.frame) break;
        this.patches.delete(key);
      }
    }
    return (tile) => {
      if (this.safe[tile.y * map.width + tile.x] !== 1) return false;
      const patch = this.patches.get(`${Math.floor(tile.x / SIZE)},${Math.floor(tile.y / SIZE)},${tile.corners[0]}`);
      return Boolean(patch && patch.has[(tile.y % SIZE) * SIZE + (tile.x % SIZE)]);
    };
  }

  /** Changes whenever anything that shows in the patch does, including at its edges. */
  private hashOf(map: TileMap, cx: number, cy: number, height: number): number {
    let h = 17 + height;
    for (let y = cy * SIZE - 1; y <= cy * SIZE + SIZE; y++) {
      for (let x = cx * SIZE - 1; x <= cx * SIZE + SIZE; x++) {
        const t = map.getTile(x, y);
        if (!t) continue;
        const s = t.path ? `${t.terrain}${t.path}` : t.terrain;
        h = Math.imul(h ^ (s.length * 131 + s.charCodeAt(0) * 7 + s.charCodeAt(s.length - 1) + s.charCodeAt(s.length >> 1) * 53), 16777619);
        h = Math.imul(h ^ ((t.tankLevel > 0 ? 1 : 0) + (t.exhibitId ? 2 : 0) + t.waterDepth * 4), 2246822519);
      }
    }
    return h;
  }

  private make(map: TileMap, cx: number, cy: number, height: number, rot: MapRotation, density: number, paint: GroundPainter, old: Patch | undefined): Patch {
    const tiles: { tile: TileData; vx: number; vy: number }[] = [];
    const rim: { tile: TileData; vx: number; vy: number }[] = [];
    const has = new Uint8Array(SIZE * SIZE);
    for (let y = cy * SIZE - 1; y <= cy * SIZE + SIZE; y++) {
      for (let x = cx * SIZE - 1; x <= cx * SIZE + SIZE; x++) {
        const tile = map.getTile(x, y);
        if (!tile || tile.corners[0] !== height || !this.isSafe(map, tile)) continue;
        const v = mapToViewTile(x, y, map.width, map.height, rot);
        if (Math.floor(x / SIZE) !== cx || Math.floor(y / SIZE) !== cy) {
          rim.push({ tile, vx: v.x, vy: v.y });
          continue;
        }
        tiles.push({ tile, vx: v.x, vy: v.y });
        has[(y % SIZE) * SIZE + (x % SIZE)] = 1;
      }
    }
    tiles.sort((a, b) => a.vx + a.vy - b.vx - b.vy);
    const p = mapToViewFloat(cx * SIZE, cy * SIZE, map.width, map.height, rot);
    const q = mapToViewFloat(cx * SIZE + SIZE, cy * SIZE + SIZE, map.width, map.height, rot);
    const vx0 = Math.min(p.x, q.x);
    const vy0 = Math.min(p.y, q.y);
    const left = (vx0 - vy0) * HALF_W - SIZE * HALF_W - PAD;
    const top = (vx0 + vy0) * HALF_H - PAD;
    const w = Math.ceil((SIZE * HALF_W * 2 + PAD * 2) * density);
    const h = Math.ceil((SIZE * HALF_H * 2 + PAD * 2) * density);
    const canvas = old && old.canvas.width === w && old.canvas.height === h ? old.canvas : document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d')!;
    ctx.imageSmoothingEnabled = false;
    ctx.scale(density, density);
    ctx.translate(-left, -top + height * ELEV_STEP);
    // A thin strip of the tiles all round first
    const midX = (vx0 - vy0) * HALF_W;
    const midY = (vx0 + vy0) * HALF_H + SIZE * HALF_H - height * ELEV_STEP;
    const reachX = SIZE * HALF_W + LAP * 2;
    const reachY = SIZE * HALF_H + LAP;
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(midX, midY - reachY);
    ctx.lineTo(midX + reachX, midY);
    ctx.lineTo(midX, midY + reachY);
    ctx.lineTo(midX - reachX, midY);
    ctx.closePath();
    ctx.clip();
    for (const t of rim) paint(ctx, t.tile, t.vx, t.vy, rot);
    ctx.restore();
    for (const t of tiles) paint(ctx, t.tile, t.vx, t.vy, rot);
    return { canvas, rot, density, hash: this.hashOf(map, cx, cy, height), height, has, left, top, usedAt: this.frame };
  }
}

/** Turns points about the middle of the screen while the map is between two of its four directions. */
export class Turntable {
  readonly angle: number;
  private readonly cos: number;
  private readonly sin: number;
  private readonly map: TileMap;
  private readonly rot: MapRotation;
  private readonly cx: number;
  private readonly cy: number;

  constructor(map: TileMap, rot: MapRotation, angle: number, cx: number, cy: number) {
    this.angle = angle;
    this.map = map;
    this.rot = rot;
    this.cx = cx;
    this.cy = cy;
    this.cos = Math.cos(angle);
    this.sin = Math.sin(angle);
  }

  /** Point on the ground plane, given and returned in world pixels. */
  spin(x: number, y: number): { x: number; y: number } {
    const dx = x - this.cx;
    const dy = (y - this.cy) * 2;
    return { x: this.cx + dx * this.cos - dy * this.sin, y: this.cy + (dx * this.sin + dy * this.cos) / 2 };
  }

  /** Point of the map, at a height. */
  readonly project: Projector = (mx, my, height) => {
    const v = mapToViewFloat(mx, my, this.map.width, this.map.height, this.rot);
    const p = this.spin((v.x - v.y) * HALF_W, (v.x + v.y) * HALF_H);
    return { x: p.x, y: p.y - height * ELEV_STEP };
  };

  /** Moves something upright, whose foot is over (x, y) on the ground plane, to its turned place. */
  carry(ctx: CanvasRenderingContext2D, x: number, y: number): void {
    const p = this.spin(x, y);
    ctx.translate(p.x - x, p.y - y);
  }

  /** Lays something flat that was drawn at a height. */
  lay(ctx: CanvasRenderingContext2D, height: number): void {
    const { cos, sin, cx, cy } = this;
    const up = height * ELEV_STEP;
    ctx.translate(cx, cy - up);
    ctx.transform(cos, sin / 2, -sin * 2, cos, 0, 0);
    ctx.translate(-cx, -cy + up);
  }

  /** Swings an upright face standing on the line from a to b. `ua` and `ub` are the heights, in pixels, of its foot. */
  swing(ctx: CanvasRenderingContext2D, a: { x: number; y: number }, b: { x: number; y: number }, ua: number, ub: number): void {
    const p = this.spin(a.x, a.y + ua);
    const q = this.spin(b.x, b.y + ub);
    const w = b.x - a.x;
    const k = (q.x - p.x) / w;
    const m = (q.y - ub - (p.y - ua) - (b.y - a.y)) / w;
    ctx.transform(k, m, 0, 1, p.x - k * a.x, p.y - ua - a.y - m * a.x);
  }

  /** Lays a sloping tile by three of its corners. `flat` holds the same corners at height 0. */
  drape(ctx: CanvasRenderingContext2D, quad: readonly { x: number; y: number }[], flat: readonly { x: number; y: number }[]): void {
    const to = (i: number) => {
      const p = this.spin(flat[i].x, flat[i].y);
      return { x: p.x, y: p.y - (flat[i].y - quad[i].y) };
    };
    const [a, b, c] = [quad[0], quad[1], quad[3]];
    const [p, q, r] = [to(0), to(1), to(3)];
    const det = (b.x - a.x) * (c.y - a.y) - (c.x - a.x) * (b.y - a.y);
    if (Math.abs(det) < 1) return;
    const m11 = ((q.x - p.x) * (c.y - a.y) - (r.x - p.x) * (b.y - a.y)) / det;
    const m21 = ((r.x - p.x) * (b.x - a.x) - (q.x - p.x) * (c.x - a.x)) / det;
    const m12 = ((q.y - p.y) * (c.y - a.y) - (r.y - p.y) * (b.y - a.y)) / det;
    const m22 = ((r.y - p.y) * (b.x - a.x) - (q.y - p.y) * (c.x - a.x)) / det;
    ctx.transform(m11, m12, m21, m22, p.x - m11 * a.x - m21 * a.y, p.y - m12 * a.x - m22 * a.y);
  }
}
