import type { TerrainType } from '../types/grid';
import type { TerrainConfig } from '../types/registry';

/** The ground repeats every PERIOD tiles, so neighbouring tiles continue one another's pattern. */
export const PERIOD = 6;
const HALF_W = 32;
const HALF_H = 16;
const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];

function hash(x: number, y: number, s: number): number {
  let n = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(s, 2147483629);
  n = Math.imul(n ^ (n >>> 13), 1274126177);
  return ((n ^ (n >>> 16)) >>> 0) / 4294967295;
}

/** Value noise that wraps every `cells` cells across the repeat distance. */
function wrapNoise(u: number, v: number, cells: number, seed: number): number {
  const x = (u / PERIOD) * cells;
  const y = (v / PERIOD) * cells;
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  const s = (t: number) => t * t * (3 - 2 * t);
  const fx = s(x - xi);
  const fy = s(y - yi);
  const w = (n: number) => ((n % cells) + cells) % cells;
  const a = hash(w(xi), w(yi), seed);
  const b = hash(w(xi + 1), w(yi), seed);
  const c = hash(w(xi), w(yi + 1), seed);
  const d = hash(w(xi + 1), w(yi + 1), seed);
  return a + (b - a) * fx + (c - a) * fy + (a - b - c + d) * fx * fy;
}

type Rgb = [number, number, number];
const hex = (h: string): Rgb => {
  const n = parseInt(h.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
};
const lerp = (a: Rgb, b: Rgb, t: number): Rgb => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];

/** Per-terrain detail drawn over the shared mottling. */
function detail(id: TerrainType, u: number, v: number): number {
  if (id === 'sand') return Math.sin((u * 4 + v * 2 + wrapNoise(u, v, 12, 5) * 1.4) * Math.PI) * 0.16;
  if (id === 'snow') return wrapNoise(u, v, 18, 6) * 0.3 - 0.1;
  const fine = wrapNoise(u, v, 96, 7) - 0.5;
  return fine * 0.55;
}

export function renderGroundTile(cfg: TerrainConfig, tx: number, ty: number): HTMLCanvasElement {
  const W = HALF_W * 2 + 2;
  const H = HALF_H * 2 + 2;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d')!;
  const img = ctx.createImageData(W, H);
  const dark = hex(cfg.darkColor);
  const base = hex(cfg.baseColor);
  const light = hex(cfg.lightColor);
  const accent = hex(cfg.accentColor);
  const seed = cfg.id.length * 17 + cfg.id.charCodeAt(0);

  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const sx = x + 0.5 - 1 - HALF_W;
      const sy = y + 0.5 - 1;
      const lu = (sx / HALF_W + sy / HALF_H) / 2;
      const lv = (sy / HALF_H - sx / HALF_W) / 2;
      // Half a pixel of bleed hides seams between tiles
      if (lu < -0.022 || lv < -0.022 || lu > 1.022 || lv > 1.022) continue;
      const u = tx + lu;
      const v = ty + lv;
      let t = wrapNoise(u, v, 5, seed) * 0.42 + wrapNoise(u, v, 14, seed + 1) * 0.33 + wrapNoise(u, v, 40, seed + 2) * 0.25;
      t = (t - 0.5) * 1.7 + 0.5 + detail(cfg.id, u, v);
      const levels = 6;
      t = Math.round(t * levels + (BAYER[(y & 3) * 4 + (x & 3)] / 16 - 0.5) * 0.9) / levels;
      t = Math.max(0, Math.min(1, t));
      let c = t < 0.5 ? lerp(dark, base, t * 2) : lerp(base, light, (t - 0.5) * 2);
      const speck = hash(Math.floor(((u % PERIOD) + PERIOD) * 40), Math.floor(((v % PERIOD) + PERIOD) * 40), seed);
      if (speck > 0.965) c = lerp(c, accent, 0.65);
      else if (speck < 0.02) c = lerp(c, dark, 0.55);
      const i = (y * W + x) * 4;
      img.data[i] = c[0];
      img.data[i + 1] = c[1];
      img.data[i + 2] = c[2];
      img.data[i + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  return canvas;
}
