import { flat, mix, Model, noise3, rgb, type Paint, type Vec3 } from './model3d';

/** How much bigger the model will be drawn: larger trees get more, finer leaves. */
export let detail = 1;
export function setDetail(k: number): void {
  detail = k;
}

export function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Clumped leaf colour: lit tufts over a darker interior. */
export const leaves = (dark: string, light: string, grain = 0.75): Paint => {
  const a = rgb(dark);
  const b = rgb(light);
  return (x, y, z) => mix(a, b, Math.max(0, Math.min(1, (noise3(x * grain + 20, y * grain + 20, z * grain + 20) - 0.25) * 1.7)));
};
export const bark = (hex: string): Paint => (x, y, z) => mix(rgb(hex), [30, 20, 12], noise3(x * 1.4 + 5, y * 1.4 + 5, z * 0.4) * 0.45);
export const stone = (hex: string, moss?: string): Paint => (x, y, z) => {
  const c = mix(rgb(hex), [40, 36, 34], noise3(x * 0.4 + 11, y * 0.4 + 11, z * 0.4 + 11) * 0.5);
  return moss && noise3(x * 0.3 + 31, y * 0.3 + 31, 4) + Math.min(z, 30) * 0.004 > 0.68 ? mix(c, rgb(moss), 0.75) : c;
};

export function canopy(m: Model, r: () => number, c: Vec3, spread: Vec3, count: number, size: number, paint: Paint): void {
  const n = Math.round(count * Math.min(3.4, detail));
  for (let i = 0; i < n; i++) {
    const a = r() * Math.PI * 2;
    const u = Math.sqrt(r());
    const v = r() * 2 - 1;
    const s = (size / detail ** 0.42) * (0.75 + r() * 0.5);
    m.ball([c[0] + Math.cos(a) * u * spread[0], c[1] + Math.sin(a) * u * spread[1], c[2] + v * spread[2] * Math.sqrt(1 - u * u * 0.8)], [s, s, s * 0.82], paint);
  }
}

export function boulders(m: Model, r: () => number, paint: Paint, list: readonly (readonly [number, number, number, number])[]): void {
  for (const [x, y, w, h] of list) {
    m.ball([x, y, h * 0.3], [w, w * 0.8, h * 0.72], paint, (r() - 0.5) * 0.5, r() * 3);
    m.ball([x + w * 0.35, y - w * 0.2, h * 0.2], [w * 0.62, w * 0.6, h * 0.45], paint, (r() - 0.5) * 0.6, r() * 3);
  }
}

export function fronds(m: Model, r: () => number, top: Vec3, count: number, len: number, droop: number, dark: string, light: string): void {
  const p = leaves(dark, light, 0.9);
  for (let i = 0; i < count; i++) {
    const a = (i / count) * Math.PI * 2 + r() * 0.35;
    const l = len * (0.82 + r() * 0.36);
    const lift = 0.35 + r() * 0.35;
    const steps = Math.round(9 * Math.max(1, Math.min(3, detail * 1.25)));
    for (let k = 1; k <= steps; k++) {
      const t = k / steps;
      const w = Math.sin(t * Math.PI * 0.92 + 0.12) * len * 0.12;
      m.ball([top[0] + Math.cos(a) * l * t, top[1] + Math.sin(a) * l * t, top[2] + l * (lift * t - droop * t * t)], [len * 0.085, Math.max(0.5, w), 0.8], p, 0, a);
    }
  }
}

/** Angular crags: blocks with their corners sliced off. */
export function crags(m: Model, r: () => number, paint: Paint, list: readonly (readonly [number, number, number, number])[]): void {
  for (const [x, y, w, h] of list) {
    const planes: [Vec3, number][] = [];
    const turn = r() * 6.283;
    for (let i = 0; i < 7; i++) {
      const a = turn + (i / 7) * 6.283;
      const n: Vec3 = [Math.cos(a), Math.sin(a), 0.14 + r() * 0.2];
      planes.push([n, n[0] * x + n[1] * y + w * (0.86 + r() * 0.2) + n[2] * h * 0.3]);
    }
    for (let i = 0; i < 3; i++) {
      const a = turn + 0.4 + (i / 3) * 6.283;
      const n: Vec3 = [Math.cos(a) * 0.6, Math.sin(a) * 0.6, 0.8];
      planes.push([n, n[0] * x + n[1] * y + 0.8 * h * (0.84 + r() * 0.12)]);
    }
    m.cut([x - w * 1.2, y - w * 1.2, 0], [x + w * 1.2, y + w * 1.2, h], planes, paint);
  }
}

/** Straw bedding. */
export const straw: Paint = (x, y, z) => mix(rgb('#d9b85a'), rgb('#a88436'), noise3(x * 1.2, y * 0.9, z));
/** Boards with dark gaps between them. */
export const planks = (light: string, dark: string, width: number, along: 'x' | 'y' = 'y'): Paint => {
  const a = rgb(light);
  const b = rgb(dark);
  return (x, y, z) => (((along === 'y' ? y : x) + 300) % width < 0.9 ? b : mix(a, b, noise3(x * 0.3, y * 0.3, z * 0.12) * 0.55));
};
export const shingles = (light: string, dark: string): Paint => {
  const a = rgb(light);
  const b = rgb(dark);
  return (x, y, z) => ((z + 100) % 4 < 0.9 ? b : mix(a, b, noise3(x * 0.35, y * 0.35, Math.floor(z / 4)) * 0.6));
};

/** Round timber lying across the plot. */
export function logY(m: Model, y0: number, y1: number, x: number, z: number, radius: number, paint: Paint): void {
  const planes: [Vec3, number][] = [];
  for (let i = 0; i < 14; i++) {
    const a = (i / 14) * Math.PI * 2;
    planes.push([[Math.cos(a), 0, Math.sin(a)], radius + Math.cos(a) * x + Math.sin(a) * z]);
  }
  m.cut([x - radius, y0, Math.max(0, z - radius)], [x + radius, y1, z + radius], planes, paint);
}

/** Rocky den: a heap of boulders with a dark way in at the front. Two tiles across at k = 1. */
export function den(m: Model, r: () => number, paint: Paint, k: number): void {
  const b = (x: number, y: number, z: number, rx: number, ry: number, rz: number, p = paint) =>
    m.ball([x * k, y * k, z * k], [rx * k, ry * k, rz * k], p, (r() - 0.5) * 0.3, (r() - 0.5) * 0.5);
  b(-8, 0, 12, 33, 38, 34);
  b(-20, -20, 14, 20, 20, 24);
  b(-18, 22, 10, 22, 19, 26);
  b(8, -28, 8, 18, 14, 22);
  b(8, 28, 6, 18, 14, 20);
  b(-6, -4, 32, 20, 24, 17);
  m.ball([27 * k, 0, 9 * k], [6 * k, 15 * k, 21 * k], flat('#17100b'));
  for (let i = 0; i <= 10; i++) {
    const a = (i / 10) * Math.PI;
    b(30, Math.cos(a) * 19, 5 + Math.sin(a) * 28, 7, 6, 6.5);
  }
  b(36, -24, 3, 7, 7, 7);
  b(35, 25, 2, 8, 7, 6);
}
