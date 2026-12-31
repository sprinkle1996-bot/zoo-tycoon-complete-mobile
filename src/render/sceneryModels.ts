import type { SceneryId } from '../types/entities';
import { flat, mix, Model, noise3, rgb, type Paint, type Vec3 } from './model3d';

function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Clumped leaf colour: lit tufts over a darker interior. */
const leaves = (dark: string, light: string, grain = 0.75): Paint => {
  const a = rgb(dark);
  const b = rgb(light);
  return (x, y, z) => mix(a, b, Math.max(0, Math.min(1, (noise3(x * grain + 20, y * grain + 20, z * grain + 20) - 0.25) * 1.7)));
};
const bark = (hex: string): Paint => (x, y, z) => mix(rgb(hex), [30, 20, 12], noise3(x * 1.4 + 5, y * 1.4 + 5, z * 0.4) * 0.45);
const stone = (hex: string, moss?: string): Paint => (x, y, z) => {
  const c = mix(rgb(hex), [40, 36, 34], noise3(x * 0.4 + 11, y * 0.4 + 11, z * 0.4 + 11) * 0.5);
  return moss && noise3(x * 0.3 + 31, y * 0.3 + 31, 4) + z * 0.012 > 0.66 ? mix(c, rgb(moss), 0.75) : c;
};

function canopy(m: Model, r: () => number, c: Vec3, spread: Vec3, count: number, size: number, paint: Paint): void {
  for (let i = 0; i < count; i++) {
    const a = r() * Math.PI * 2;
    const u = Math.sqrt(r());
    const v = r() * 2 - 1;
    const s = size * (0.75 + r() * 0.5);
    m.ball([c[0] + Math.cos(a) * u * spread[0], c[1] + Math.sin(a) * u * spread[1], c[2] + v * spread[2] * Math.sqrt(1 - u * u * 0.8)], [s, s, s * 0.82], paint);
  }
}

function boulders(m: Model, r: () => number, paint: Paint, list: readonly (readonly [number, number, number, number])[]): void {
  for (const [x, y, w, h] of list) {
    m.ball([x, y, h * 0.3], [w, w * 0.8, h * 0.72], paint, (r() - 0.5) * 0.5, r() * 3);
    m.ball([x + w * 0.35, y - w * 0.2, h * 0.2], [w * 0.62, w * 0.6, h * 0.45], paint, (r() - 0.5) * 0.6, r() * 3);
  }
}

function fronds(m: Model, r: () => number, top: Vec3, count: number, len: number, droop: number, dark: string, light: string): void {
  const p = leaves(dark, light, 0.9);
  for (let i = 0; i < count; i++) {
    const a = (i / count) * Math.PI * 2 + r() * 0.35;
    const l = len * (0.82 + r() * 0.36);
    const lift = 0.35 + r() * 0.35;
    for (let k = 1; k <= 9; k++) {
      const t = k / 9;
      const w = Math.sin(t * Math.PI * 0.92 + 0.12) * len * 0.12;
      m.ball([top[0] + Math.cos(a) * l * t, top[1] + Math.sin(a) * l * t, top[2] + l * (lift * t - droop * t * t)], [len * 0.085, Math.max(0.5, w), 0.8], p, 0, a);
    }
  }
}

/** Trees, plants and rocks. Shelters, toys and tank props keep their hand-drawn sprites. */
export function buildSceneryModel(id: SceneryId): Model | null {
  const m = new Model();
  const r = rng([...id].reduce((h, c) => (Math.imul(h, 31) + c.charCodeAt(0)) | 0, 7));
  switch (id) {
    case 'deciduous_oak': {
      const b = bark('#7b5838');
      m.tube([[0, 0, 0], [0.6, 0, 9], [0, 0, 20]], [3.6, 2.5, 2], b);
      for (const a of [0.3, 2.2, 4.1]) m.limb([0, 0, 15], [Math.cos(a) * 9, Math.sin(a) * 9, 27], 1.6, 0.9, b);
      canopy(m, r, [0, 0, 34], [13, 13, 10], 46, 5.6, leaves('#2f5a1d', '#86b23c'));
      return m;
    }
    case 'acacia_tree': {
      const b = bark('#8a6a45');
      m.tube([[0, 0, 0], [1.5, 0, 10], [0, 0, 19]], [2.6, 1.8, 1.5], b);
      for (const a of [0.2, 1.7, 3.3, 4.9]) m.limb([0, 0, 17], [Math.cos(a) * 13, Math.sin(a) * 13, 32], 1.3, 0.6, b);
      canopy(m, r, [0, 0, 35], [20, 20, 2.6], 52, 4.6, leaves('#4d6b25', '#a9b94d'));
      return m;
    }
    case 'bamboo_grove': {
      const p = leaves('#4a7d26', '#a8cf55', 0.9);
      for (let i = 0; i < 11; i++) {
        const x = (r() - 0.5) * 20;
        const y = (r() - 0.5) * 18;
        const h = 28 + r() * 17;
        const lx = (r() - 0.5) * 7;
        const cane: Paint = (_x, _y, z) => (z % 5 < 0.9 ? rgb('#5f7d2c') : rgb('#a6bd4c'));
        m.limb([x, y, 0], [x + lx, y, h], 0.95, 0.7, cane);
        for (let k = 0; k < 7; k++) { const t = 0.42 + r() * 0.58; m.ball([x + lx * t + (r() - 0.5) * 7, y + (r() - 0.5) * 6, h * t], [2.9, 1.3, 0.8], p, (r() - 0.5) * 0.9, r() * 6); }
      }
      return m;
    }
    case 'rainforest_palm': {
      m.tube([[0, 0, 0], [2.5, 0, 14], [1, 0, 31]], [2.3, 1.6, 1.4], (_x, _y, z) => (z % 3.4 < 0.8 ? rgb('#6d5031') : rgb('#a07c50')));
      fronds(m, r, [1, 0, 32], 11, 20, 0.95, '#2f6b28', '#8cc046');
      m.pair((s) => m.ball([2.6, s * 1.8, 30.5], 1.7, flat('#8a5a2d')));
      return m;
    }
    case 'snow_pine': {
      m.limb([0, 0, 0], [0, 0, 12], 2.1, 1.6, bark('#5f4630'));
      for (let t = 0; t < 7; t++) {
        const z = 10 + t * 6;
        const w = 15 * (1 - t / 7.6);
        const n = Math.round(13 - t * 1.4);
        const p: Paint = (x, y, zz) => (noise3(x * 0.5 + 8, y * 0.5 + 8, zz * 0.2) + (zz - z) * 0.09 > 0.62 ? rgb('#eef4f7') : mix(rgb('#1f4a35'), rgb('#4e8157'), noise3(x, y, zz)));
        for (let i = 0; i < n; i++) { const a = (i / n) * Math.PI * 2 + t * 0.4; m.ball([Math.cos(a) * w * 0.55, Math.sin(a) * w * 0.55, z], [w * 0.5, w * 0.24, 2.5], p, -0.32, a); }
        m.ball([0, 0, z + 1], [w * 0.5, w * 0.5, 4], p);
      }
      return m;
    }
    case 'monkey_puzzle': {
      m.limb([0, 0, 0], [0, 0, 40], 2.2, 1.2, bark('#6a5a48'));
      const p = leaves('#234f2b', '#5d9147', 1.1);
      for (let t = 0; t < 6; t++) for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2 + t * 0.5;
        const l = 15 - Math.abs(t - 2.4) * 2.2;
        m.tube([[0, 0, 19 + t * 5], [Math.cos(a) * l * 0.6, Math.sin(a) * l * 0.6, 18 + t * 5], [Math.cos(a) * l, Math.sin(a) * l, 23 + t * 5]], [1, 1.8, 1.2], p);
      }
      return m;
    }
    case 'prehistoric_fern': {
      m.limb([0, 0, 0], [0, 0, 7], 2.2, 1.8, bark('#5a4128'));
      fronds(m, r, [0, 0, 6], 14, 17, 0.72, '#2c6a2b', '#93cc4e');
      fronds(m, r, [0, 0, 8], 7, 11, 0.4, '#3d7d31', '#a9d95c');
      return m;
    }
    case 'cycad_palm': {
      m.limb([0, 0, 0], [0, 0, 14], 4.2, 3.5, (x, y, z) => (noise3(x * 1.3, y * 1.3, z * 1.3) > 0.52 ? rgb('#5a3f25') : rgb('#96703f')));
      fronds(m, r, [0, 0, 15], 15, 18, 0.62, '#3a6a24', '#9dbb42');
      m.ball([0, 0, 17], [2.2, 2.2, 3.4], flat('#d0933a'));
      return m;
    }
    case 'savannah_rock':
      boulders(m, r, stone('#b9925f'), [[0, 0, 11, 17], [-11, 4, 7, 9], [9, 6, 6, 7]]);
      return m;
    case 'mossy_rock':
      boulders(m, r, stone('#83857f', '#5d8a35'), [[0, 0, 12, 15], [-9, 6, 8, 11], [11, 3, 6, 7]]);
      return m;
    case 'glacier_rock':
      boulders(m, r, (x, y, z) => mix(rgb('#a9d3e6'), rgb('#f7fcff'), Math.min(1, z / 16 + noise3(x * 0.4, y * 0.4, 2) * 0.5)), [[0, 0, 10, 24], [-9, 4, 7, 14], [9, 4, 6, 10]]);
      return m;
    case 'volcanic_rock':
      boulders(m, r, (x, y, z) => (Math.abs(noise3(x * 0.3 + 3, y * 0.3 + 3, z * 0.3) - 0.5) < 0.028 ? rgb('#e06a24') : mix(rgb('#4c4442'), rgb('#1f1b1c'), noise3(x * 0.6, y * 0.6, z * 0.6))), [[0, 0, 12, 19], [-10, 5, 7, 10], [10, 5, 6, 8]]);
      return m;
    default:
      return null;
  }
}
