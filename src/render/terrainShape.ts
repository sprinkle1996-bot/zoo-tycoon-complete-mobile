import { ELEV_STEP, HALF_H, HALF_W, TILE_H, viewCorners, type Point2D } from '../engine/IsoMath';
import type { TileMap } from '../engine/TileMap';
import type { MapRotation } from '../types/game';
import type { Corners, TileData } from '../types/grid';
import type { TerrainConfig } from '../types/registry';

/** Draws ground that isn't flat: tiles warped over their corner heights, and the rock faces between levels. */

// Same light as the character sprites: from the upper left, slightly towards the viewer
const LIGHT = { x: -0.1, y: 0.61, z: 0.79 };
/** How much a one-level slope leans, for shading only. Steeper than drawn, so gentle hills still read. */
const LEAN = 0.85;
const MAX_WARPED = 1500;

/** Brightness of a surface rising by dx along the screen's lower-right axis and dy along its lower-left. */
export function slopeLight(dx: number, dy: number): number {
  const nx = -dx * LEAN;
  const ny = -dy * LEAN;
  const len = Math.hypot(nx, ny, 1);
  return (nx * LIGHT.x + ny * LIGHT.y + LIGHT.z) / len / LIGHT.z;
}

function shadeStyle(light: number): string {
  if (light <= 1) return `rgba(14, 20, 34, ${Math.min(0.55, (1 - light) * 0.85).toFixed(3)})`;
  return `rgba(255, 246, 190, ${Math.min(0.36, (light - 1) * 0.95).toFixed(3)})`;
}

const EVEN: Corners = [1, 1, 1, 1];
const NO_GROUND: Corners = [0, 0, 0, 0];

/** What cornerLights returns for a tile whose surroundings are all at its own height. */
export const LEVEL_LIGHTS: Corners = [1, 1, 1, 1];

type Tri = readonly [number, number, number];

export class TerrainShaper {
  /** Tiles used lately, and those from before that: old ones go without the ones in use going too. */
  private warped = new Map<string, HTMLCanvasElement>();
  private warpedOld = new Map<string, HTMLCanvasElement>();
  /** Seen from far off, fewer shades of light will do, and so far fewer pictures. */
  coarse = false;
  private rock = new Map<string, HTMLCanvasElement>();
  private lights: (Corners | undefined)[] = [];
  private lightsVersion = -1;
  private lightsMap: TileMap | null = null;
  private lightsRot: MapRotation = 0;

  /** Brightness at a tile's corners as seen on screen, shared with the neighbours it runs into smoothly. */
  cornerLights(map: TileMap, tile: TileData, rot: MapRotation): Readonly<Corners> {
    if (map.heightVersion !== this.lightsVersion || map !== this.lightsMap || rot !== this.lightsRot) {
      this.lightsVersion = map.heightVersion;
      this.lightsMap = map;
      this.lightsRot = rot;
      this.lights = [];
    }
    const index = tile.y * map.width + tile.x;
    const hit = this.lights[index];
    if (hit) return hit;

    // Most of a map is level: those tiles all share one object, which also marks them as needing no cliffs
    const c0 = tile.corners[0];
    let level = true;
    for (let y = tile.y - 1; level && y <= tile.y + 1; y++) {
      for (let x = tile.x - 1; level && x <= tile.x + 1; x++) {
        const t = map.getTile(x, y);
        const c = t?.corners ?? NO_GROUND;
        level = c[0] === c0 && c[1] === c0 && c[2] === c0 && c[3] === c0;
      }
    }
    if (level) {
      this.lights[index] = LEVEL_LIGHTS;
      return LEVEL_LIGHTS;
    }

    const out: Corners = [1, 1, 1, 1];
    for (let c = 0; c < 4; c++) {
      const h = tile.corners[c];
      const vx = tile.x + (c === 1 || c === 2 ? 1 : 0);
      const vy = tile.y + (c >= 2 ? 1 : 0);
      let dx = 0;
      let dy = 0;
      let n = 0;
      for (let k = 0; k < 4; k++) {
        const t = map.getTile(vx - (k === 1 || k === 2 ? 1 : 0), vy - (k >= 2 ? 1 : 0));
        if (!t || t.corners[k] !== h) continue;
        const q = t.corners;
        dx += k < 2 ? q[1] - q[0] : q[2] - q[3];
        dy += k === 0 || k === 3 ? q[3] - q[0] : q[2] - q[1];
        n++;
      }
      if (n === 0 || (dx === 0 && dy === 0)) continue;
      // Turn the map's axes to match the screen
      let sx = dx / n;
      let sy = dy / n;
      for (let r = 0; r < rot; r++) [sx, sy] = [-sy, sx];
      out[c] = Math.round(slopeLight(sx, sy) * 25) / 25;
    }
    const view = viewCorners(out, rot);
    this.lights[index] = view;
    return view;
  }

  /**
   * Draws a 66x34 tile sprite over uneven ground. `view` holds the corner heights as seen on screen
   * and (x, y) is where the tile's top corner would be at height 0.
   */
  drawSurface(
    ctx: CanvasRenderingContext2D,
    sprite: HTMLCanvasElement,
    key: string,
    view: Readonly<Corners>,
    x: number,
    y: number,
    lights: Readonly<Corners> = EVEN,
    tint?: string,
  ): void {
    const low = Math.min(view[0], view[1], view[2], view[3]);
    const rel = view.map((h) => h - low);
    const rise = Math.max(...rel) * ELEV_STEP;
    if (!tint && rise === 0 && lights[0] === 1 && lights[1] === 1 && lights[2] === 1 && lights[3] === 1) {
      ctx.drawImage(sprite, x - HALF_W - 1, y - low * ELEV_STEP - 1);
      return;
    }
    if (this.coarse) lights = lights.map((l) => Math.round(l * 7) / 7) as Corners;
    const cacheKey = `${key}|${rel.join(',')}|${lights.join(',')}|${tint ?? ''}`;
    let canvas = this.warped.get(cacheKey);
    if (!canvas) {
      canvas = this.warpedOld.get(cacheKey) ?? this.warp(sprite, rel, rise, lights, tint);
      if (this.warped.size > MAX_WARPED) {
        this.warpedOld = this.warped;
        this.warped = new Map();
      }
      this.warped.set(cacheKey, canvas);
    }
    ctx.drawImage(canvas, x - HALF_W - 1, y - low * ELEV_STEP - 1 - rise);
  }

  private warp(
    sprite: HTMLCanvasElement,
    rel: readonly number[],
    rise: number,
    lights: Readonly<Corners>,
    tint: string | undefined,
  ): HTMLCanvasElement {
    const canvas = document.createElement('canvas');
    canvas.width = HALF_W * 2 + 2;
    canvas.height = TILE_H + 2 + Math.ceil(rise);
    const ctx = canvas.getContext('2d')!;
    ctx.imageSmoothingEnabled = false;
    const src: Point2D[] = [
      { x: HALF_W + 1, y: 1 },
      { x: HALF_W * 2 + 1, y: HALF_H + 1 },
      { x: HALF_W + 1, y: TILE_H + 1 },
      { x: 1, y: HALF_H + 1 },
    ];
    const dst = src.map((p, i) => ({ x: p.x, y: p.y + rise - rel[i] * ELEV_STEP }));

    // Fold along the diagonal whose ends are level, so a single raised corner makes a clean hip
    const tris: Tri[] = Math.abs(rel[0] - rel[2]) <= Math.abs(rel[1] - rel[3]) ? [[0, 1, 2], [0, 2, 3]] : [[1, 2, 3], [1, 3, 0]];
    for (const [a, b, c] of tris) {
      const cx = (dst[a].x + dst[b].x + dst[c].x) / 3;
      const cy = (dst[a].y + dst[b].y + dst[c].y) / 3;
      ctx.save();
      ctx.beginPath();
      for (const i of [a, b, c]) {
        // Grown a little so the halves, and neighbouring tiles, meet without a seam
        const dx = dst[i].x - cx;
        const dy = dst[i].y - cy;
        const len = Math.hypot(dx, dy) || 1;
        ctx.lineTo(dst[i].x + (dx / len) * 1.3, dst[i].y + (dy / len) * 1.3);
      }
      ctx.closePath();
      ctx.clip();

      const ux = src[b].x - src[a].x;
      const uy = src[b].y - src[a].y;
      const vx = src[c].x - src[a].x;
      const vy = src[c].y - src[a].y;
      const det = ux * vy - uy * vx;
      const px = dst[b].x - dst[a].x;
      const py = dst[b].y - dst[a].y;
      const qx = dst[c].x - dst[a].x;
      const qy = dst[c].y - dst[a].y;
      const m11 = (px * vy - qx * uy) / det;
      const m12 = (py * vy - qy * uy) / det;
      const m21 = (qx * ux - px * vx) / det;
      const m22 = (qy * ux - py * vx) / det;
      ctx.setTransform(m11, m12, m21, m22, dst[a].x - m11 * src[a].x - m21 * src[a].y, dst[a].y - m12 * src[a].x - m22 * src[a].y);
      ctx.drawImage(sprite, 0, 0);
      ctx.setTransform(1, 0, 0, 1, 0, 0);

      if (tint) {
        ctx.globalCompositeOperation = 'source-atop';
        ctx.fillStyle = tint;
        ctx.fillRect(0, 0, canvas.width, canvas.height);
      }
      // Light varies evenly between the corners, so a hill reads as one rounded shape
      const la = lights[a];
      const lb = lights[b];
      const lc = lights[c];
      if (la !== 1 || lb !== 1 || lc !== 1) {
        const det2 = px * qy - py * qx;
        const gx = ((lb - la) * qy - (lc - la) * py) / det2;
        const gy = ((lc - la) * px - (lb - la) * qx) / det2;
        const g2 = gx * gx + gy * gy;
        ctx.globalCompositeOperation = 'source-atop';
        if (g2 < 1e-9) {
          ctx.fillStyle = shadeStyle(la);
        } else {
          const lo = Math.min(la, lb, lc);
          const hi = Math.max(la, lb, lc);
          const at = (l: number) => [dst[a].x + (gx * (l - la)) / g2, dst[a].y + (gy * (l - la)) / g2] as const;
          const [x0, y0] = at(lo);
          const [x1, y1] = at(hi);
          const grad = ctx.createLinearGradient(x0, y0, x1, y1);
          grad.addColorStop(0, shadeStyle(lo));
          if (lo < 1 && hi > 1) {
            const mid = (1 - lo) / (hi - lo);
            grad.addColorStop(mid, 'rgba(14, 20, 34, 0)');
            grad.addColorStop(mid, 'rgba(255, 246, 190, 0)');
          }
          grad.addColorStop(1, shadeStyle(hi));
          ctx.fillStyle = grad;
        }
        ctx.fillRect(0, 0, canvas.width, canvas.height);
      }
      ctx.restore();
    }
    return canvas;
  }

  /**
   * Rock face under one front edge of a tile. `a` and `b` are the top edge from left to right on screen,
   * and dropA / dropB how many levels the ground falls away at each end.
   */
  drawCliff(
    ctx: CanvasRenderingContext2D,
    a: Point2D,
    b: Point2D,
    dropA: number,
    dropB: number,
    side: 'left' | 'right',
    cfg: TerrainConfig,
    seed: number,
  ): void {
    const da = Math.max(0, dropA) * ELEV_STEP;
    const db = Math.max(0, dropB) * ELEV_STEP;
    if (da <= 0 && db <= 0) return;
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(a.x - 0.4, a.y - 0.5);
    ctx.lineTo(b.x + 0.4, b.y - 0.5);
    ctx.lineTo(b.x + 0.4, b.y + db + 0.8);
    ctx.lineTo(a.x - 0.4, a.y + da + 0.8);
    ctx.closePath();
    ctx.clip();

    // Courses are laid from the bottom up at fixed heights, so they line up along a whole cliff
    const skew = side === 'left' ? HALF_H : -HALF_H;
    const foot = Math.max(a.y + da, b.y + db - skew);
    const top = Math.min(a.y, b.y - skew);
    for (let y = foot - ELEV_STEP, i = 0; y > top - ELEV_STEP - 1; y -= ELEV_STEP, i++) {
      const course = this.rockCourse(side, cfg, (seed + i * 3) % 4);
      ctx.drawImage(course, a.x - 1, Math.min(y, y + skew) - 1);
    }

    // Turf hanging over the lip
    ctx.fillStyle = side === 'left' ? cfg.baseColor : cfg.darkColor;
    for (let k = 0; k < 16; k++) {
      const t = k / 16;
      const len = 1.4 + (((seed * 7 + k * 13) % 11) / 11) * 3.2;
      ctx.fillRect(a.x + (b.x - a.x) * t, a.y + (b.y - a.y) * t - 1, 2.2, len + 1);
    }
    ctx.restore();
  }

  private rockCourse(side: 'left' | 'right', cfg: TerrainConfig, variant: number): HTMLCanvasElement {
    const key = `${side}|${cfg.cliffLeft}|${cfg.cliffRight}|${variant}`;
    const hit = this.rock.get(key);
    if (hit) return hit;
    const W = HALF_W + 2;
    const H = HALF_H + ELEV_STEP + 2;
    const canvas = document.createElement('canvas');
    canvas.width = W;
    canvas.height = H;
    const ctx = canvas.getContext('2d')!;
    const img = ctx.createImageData(W, H);
    const parse = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
    const lit = parse(cfg.cliffLeft);
    const dim = parse(cfg.cliffRight);
    const rand = (x: number, y: number) => {
      let n = Math.imul(x + variant * 57, 374761393) ^ Math.imul(y + 11, 668265263);
      n = Math.imul(n ^ (n >>> 13), 1274126177);
      return ((n ^ (n >>> 16)) >>> 0) / 4294967295;
    };
    // Irregular boulders: every pixel belongs to its nearest seed, with a crack where two meet
    const seeds: { x: number; y: number; tone: number }[] = [];
    for (let gx = -1; gx < 5; gx++) {
      for (let gy = -1; gy < 3; gy++) {
        seeds.push({
          x: (gx + 0.15 + rand(gx, gy + 60) * 0.7) * 8.5,
          y: (gy + 0.15 + rand(gx + 9, gy + 80) * 0.7) * 6.5,
          tone: rand(gx + 30, gy + 30) - 0.5,
        });
      }
    }
    for (let x = 0; x < W; x++) {
      const shift = side === 'left' ? (x / W) * HALF_H : (1 - x / W) * HALF_H;
      for (let y = 0; y < H; y++) {
        const v = y - shift;
        if (v < 0 || v > ELEV_STEP + 2) continue;
        let d1 = 1e9;
        let d2 = 1e9;
        let near = seeds[0];
        for (const s of seeds) {
          const d = Math.hypot((x - s.x) * 0.72, v - s.y);
          if (d < d1) {
            d2 = d1;
            d1 = d;
            near = s;
          } else if (d < d2) d2 = d;
        }
        const lean = (near.y - v) * 0.05 + (near.x - x) * 0.022;
        let t = (side === 'left' ? 0.3 : 0.86) + near.tone * 0.34 - lean + (rand(x, y) - 0.5) * 0.16;
        if (d2 - d1 < 0.75) t += 0.4;
        t = Math.round(Math.max(-0.3, Math.min(1.6, t)) * 8) / 8;
        const i = (y * W + x) * 4;
        for (let c = 0; c < 3; c++) {
          const base = lit[c] + (dim[c] - lit[c]) * Math.min(1, t);
          img.data[i + c] = Math.max(0, Math.min(255, t > 1 ? base * (1 - (t - 1) * 0.6) : t < 0 ? base * (1 - t * 0.5) : base));
        }
        img.data[i + 3] = 255;
      }
    }
    ctx.putImageData(img, 0, 0);
    this.rock.set(key, canvas);
    return canvas;
  }
}
