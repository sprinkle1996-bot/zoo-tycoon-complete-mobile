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

/** Trees, plants, rocks and newer props. The first shelters, toys and tank props keep their hand-drawn sprites. */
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
    case 'birch_tree': {
      const b: Paint = (x, y, z) => (noise3(x * 0.9 + 4, y * 0.9, z * 1.1) > 0.66 ? rgb('#3a3632') : rgb('#eeeae0'));
      m.tube([[0, 0, 0], [0.8, 0.4, 16], [0, 0, 36]], [1.9, 1.5, 0.9], b);
      m.tube([[4, 3, 0], [5, 4, 14], [6, 5, 29]], [1.5, 1.2, 0.8], b);
      canopy(m, r, [1, 1, 33], [9, 9, 13], 40, 4, leaves('#5f8a2c', '#c4d65c'));
      return m;
    }
    case 'maple_tree': {
      const b = bark('#6b4c34');
      m.tube([[0, 0, 0], [0.4, 0, 9], [0, 0, 20]], [3.4, 2.4, 1.9], b);
      for (const a of [0.8, 2.7, 4.8]) m.limb([0, 0, 14], [Math.cos(a) * 10, Math.sin(a) * 10, 27], 1.5, 0.8, b);
      canopy(m, r, [0, 0, 34], [14, 14, 11], 50, 5.2, leaves('#8f2a16', '#f0853a'));
      return m;
    }
    case 'willow_tree': {
      const b = bark('#74593c');
      m.tube([[0, 0, 0], [-1, 0, 11], [0, 0, 24]], [3.8, 2.8, 2.2], b);
      canopy(m, r, [0, 0, 34], [13, 13, 5], 26, 5.4, leaves('#4f7a26', '#a8c653'));
      const p = leaves('#4f7a26', '#b4cf5c', 1);
      for (let i = 0; i < 26; i++) {
        const a = (i / 26) * Math.PI * 2 + r() * 0.2;
        const d = 12 + r() * 6;
        const x = Math.cos(a) * d;
        const y = Math.sin(a) * d;
        m.tube([[x * 0.9, y * 0.9, 34], [x * 1.1, y * 1.1, 24], [x * 1.12, y * 1.12, 8 + r() * 8]], [1.8, 1.7, 0.7], p);
      }
      return m;
    }
    case 'cherry_tree': {
      const b = bark('#5a3a34');
      m.tube([[0, 0, 0], [2, 0, 8], [0, 1, 17]], [2.8, 2.1, 1.6], b);
      for (const a of [0.2, 1.9, 3.4, 5]) m.limb([0, 0, 14], [Math.cos(a) * 12, Math.sin(a) * 12, 25], 1.3, 0.7, b);
      canopy(m, r, [0, 0, 29], [15, 15, 7.5], 52, 4.6, leaves('#d9789a', '#fde4ea'));
      return m;
    }
    case 'baobab_tree': {
      const b = bark('#a08468');
      m.tube([[0, 0, 0], [0, 0, 12], [0, 0, 30]], [9.5, 9, 6.4], b);
      for (let i = 0; i < 9; i++) {
        const a = (i / 9) * Math.PI * 2;
        const x = Math.cos(a);
        const y = Math.sin(a);
        m.tube([[x * 3, y * 3, 28], [x * 10, y * 10, 38], [x * 16, y * 16, 43]], [2.2, 1.3, 0.7], b);
        m.ball([x * 17, y * 17, 45], [4.6, 4.6, 2.4], leaves('#4d6b25', '#9db84d'));
        m.ball([x * 9, y * 9, 43], [3.6, 3.6, 2], leaves('#4d6b25', '#9db84d'));
      }
      return m;
    }
    case 'kapok_tree': {
      const b = bark('#8d8270');
      m.tube([[0, 0, 0], [0, 0, 26], [0, 0, 46]], [3.2, 2.7, 2], b);
      for (let i = 0; i < 5; i++) { const a = (i / 5) * Math.PI * 2 + 0.3; m.tube([[Math.cos(a) * 9, Math.sin(a) * 9, 0], [Math.cos(a) * 4.4, Math.sin(a) * 4.4, 5], [0, 0, 15]], [1, 1.4, 1.6], b); }
      for (const a of [0.4, 2.2, 3.9, 5.4]) m.limb([0, 0, 42], [Math.cos(a) * 15, Math.sin(a) * 15, 53], 1.4, 0.7, b);
      canopy(m, r, [0, 0, 55], [20, 20, 4.4], 52, 5, leaves('#1f5220', '#6fae3c'));
      m.tube([[14, 4, 52], [14.6, 4.4, 38], [14, 4, 26]], [0.6, 0.7, 0.4], leaves('#2f6b28', '#6fae3c'));
      return m;
    }
    case 'savannah_grass':
    case 'reed_bed':
    case 'giant_horsetail': {
      const tail = id === 'giant_horsetail';
      const reed = id === 'reed_bed';
      for (let i = 0; i < (tail ? 15 : 46); i++) {
        const a = r() * Math.PI * 2;
        const d = Math.sqrt(r()) * 14;
        const x = Math.cos(a) * d;
        const y = Math.sin(a) * d;
        const h = (tail ? 26 : reed ? 17 : 12) + r() * (tail ? 13 : 10);
        const lx = (r() - 0.5) * (tail ? 2 : 7);
        const ly = (r() - 0.5) * (tail ? 2 : 7);
        const p: Paint = tail
          ? (_x, _y, z) => (z % 5 < 1 ? rgb('#33331f') : rgb('#6f9a3f'))
          : (_x, _y, z) => mix(rgb(reed ? '#4d7a2c' : '#8a6d2a'), rgb(reed ? '#a3b958' : '#e3c266'), Math.min(1, z / h));
        m.tube([[x, y, 0], [x + lx * 0.4, y + ly * 0.4, h * 0.6], [x + lx, y + ly, h]], tail ? [1.4, 1.2, 0.5] : [0.7, 0.7, 0.4], p);
        if (reed && i % 3 === 0) m.tube([[x + lx, y + ly, h], [x + lx, y + ly, h + 5]], [1.3, 1.2], flat('#6b4226'));
        if (tail) for (let z = 6; z < h - 3; z += 5) for (let k = 0; k < 6; k++) { const b = (k / 6) * Math.PI * 2; m.ball([x + (lx * z) / h + Math.cos(b) * 2.6, y + (ly * z) / h + Math.sin(b) * 2.6, z + 1.6], [1.7, 0.5, 0.5], flat('#86b04a'), 0.5, b); }
      }
      return m;
    }
    case 'saguaro_cactus': {
      const p: Paint = (x, y, z) => (Math.floor((Math.atan2(y, x) + Math.PI) * 3.2) % 2 ? rgb('#4f7f43') : mix(rgb('#6f9f56'), rgb('#8ab56a'), noise3(x, y, z)));
      m.tube([[0, 0, 0], [0, 0, 20], [0, 0, 39]], [4, 4.6, 3.8], p);
      m.tube([[0, 2, 15], [0, 11, 16], [0, 13, 22], [0, 13, 32]], [2.6, 2.7, 2.7, 2.2], p);
      m.tube([[0, -2, 20], [0, -9, 21], [0, -11, 26], [0, -11, 33]], [2.3, 2.4, 2.4, 2], p);
      for (const [y, z] of [[0, 43], [13, 34.5], [-11, 35.5]] as const) m.ball([0, y, z], [2.2, 2.2, 1.2], flat('#f7e9ef'));
      return m;
    }
    case 'desert_shrub':
      canopy(m, r, [0, 0, 6], [11, 11, 4.6], 34, 2.8, leaves('#7a8358', '#c9cfa0'));
      for (let i = 0; i < 9; i++) { const a = r() * 6.3; m.limb([0, 0, 0], [Math.cos(a) * 10, Math.sin(a) * 10, 9 + r() * 5], 0.6, 0.4, bark('#8d7a5a')); }
      for (let i = 0; i < 9; i++) { const a = r() * 6.3; const d = r() * 11; m.ball([Math.cos(a) * d, Math.sin(a) * d, 11], 1, flat('#e8c14e')); }
      return m;
    case 'orchid_bush':
      fronds(m, r, [0, 0, 3], 12, 14, 0.7, '#1f5a28', '#5fa03c');
      for (let i = 0; i < 9; i++) {
        const a = r() * 6.3;
        const d = 3 + r() * 8;
        const x = Math.cos(a) * d;
        const y = Math.sin(a) * d;
        const z = 11 + r() * 8;
        m.limb([x * 0.4, y * 0.4, 3], [x, y, z], 0.5, 0.4, flat('#4d7f2c'));
        for (let k = 0; k < 5; k++) { const b = (k / 5) * 6.28; m.ball([x + 1.2, y + Math.cos(b) * 1.8, z + Math.sin(b) * 1.8], 1.4, flat(i % 3 ? '#d84aa0' : '#f6d9ee')); }
        m.ball([x + 2.4, y, z], 0.9, flat('#f6c93c'));
      }
      return m;
    case 'fir_sapling':
      m.limb([0, 0, 0], [0, 0, 6], 1.4, 1.1, bark('#5f4630'));
      for (let t = 0; t < 5; t++) {
        const w = 8.6 * (1 - t / 5.6);
        const z = 5 + t * 4.4;
        const p = leaves('#1f4a2c', '#5f9250', 1);
        for (let i = 0; i < 9; i++) { const a = (i / 9) * Math.PI * 2 + t * 0.5; m.ball([Math.cos(a) * w * 0.55, Math.sin(a) * w * 0.55, z], [w * 0.5, w * 0.28, 1.9], p, -0.35, a); }
        m.ball([0, 0, z + 1], [w * 0.45, w * 0.45, 3], p);
      }
      return m;
    case 'ginkgo_tree': {
      const b = bark('#857262');
      m.tube([[0, 0, 0], [0, 0, 18], [0, 0, 44]], [2.6, 1.9, 0.9], b);
      for (let t = 0; t < 5; t++) for (let i = 0; i < 5; i++) { const a = (i / 5) * 6.28 + t; const l = 13 - Math.abs(t - 1.6) * 2.6; const z = 16 + t * 6; m.limb([0, 0, z], [Math.cos(a) * l, Math.sin(a) * l, z + 7], 0.9, 0.5, b); for (let k = 1; k <= 3; k++) m.ball([Math.cos(a) * l * (k / 3), Math.sin(a) * l * (k / 3), z + 2 + k * 2], [3.4, 3.4, 2.5], leaves('#a88a1c', '#f3d64e')); }
      return m;
    }
    case 'red_sandstone':
      boulders(m, r, (x, y, z) => mix(rgb(Math.floor(z / 2.6 + noise3(x * 0.1, y * 0.1, 1) * 2) % 2 ? '#c06a42' : '#a04f30'), rgb('#6e3422'), noise3(x * 0.5, y * 0.5, z * 0.5) * 0.4), [[0, 0, 12, 20], [-10, 6, 8, 12], [10, 4, 7, 8]]);
      return m;
    case 'granite_spire':
    case 'ice_spire': {
      const p: Paint = id === 'ice_spire'
        ? (x, y, z) => mix(rgb('#8cc8e4'), rgb('#fbfeff'), Math.min(1, z / 30 + noise3(x * 0.4, y * 0.4, z * 0.2) * 0.5))
        : (x, y, z) => mix(rgb('#a3a8ac'), rgb('#5a6066'), noise3(x * 0.4, y * 0.4, z * 0.16) * 1.1);
      for (const [x, y, w, h, lean] of [[0, 0, 7, 38, 2], [-9, 4, 5.6, 26, -3], [8, 5, 5, 22, 3], [3, -9, 5, 17, 1], [-6, -8, 4, 12, -2]] as const) {
        m.cut([x - w, y - w, 0], [x + w, y + w, h], [[[h, h * 0.2, w * 0.92], h * x + h * 0.2 * y + h * w * 1.02], [[-h, h * 0.3, w * 0.86], -h * x + h * 0.3 * y + h * w * 1.02], [[-h * 0.2, -h, w * 0.9], -h * 0.2 * x - h * y + h * w * 1.02], [[h * 0.1, h, w * 0.9 - lean * 0.2], h * 0.1 * x + h * y + h * w * 1.02]], p);
      }
      return m;
    }
    case 'grand_barn': {
      const wall: Paint = (x, y, z) => (z % 4 < 0.7 ? rgb('#7f3429') : mix(rgb('#b04c3c'), rgb('#9a4133'), noise3((x + y) * 0.2, z, 1)));
      const roof: Paint = (x, y, z) => ((z + 100) % 3.4 < 0.8 ? rgb('#4c443c') : mix(rgb('#6f655a'), rgb('#5d544a'), noise3(x * 0.4, y * 0.4, 2)));
      m.box([-19, -20, 0], [17, 20, 26], wall);
      m.roof([-21, -23, 26], [19, 23, 44], 'x', roof);
      m.box([17, -11, 0], [17.8, 11, 21], flat('#241812'));
      for (const y of [-12, 11]) m.box([17, y, 0], [18.6, y + 1.4, 22], flat('#efe9da'));
      m.box([17, -12, 21], [18.6, 12.4, 22.6], flat('#efe9da'));
      m.box([17, -4, 29], [18.4, 4, 37], flat('#efe9da'));
      m.box([17, -3, 30], [18.8, 3, 36], flat('#241812'));
      m.ball([19, 14, 3], [4, 5, 3], (x, y, z) => mix(rgb('#d9b85a'), rgb('#a88436'), noise3(x * 2, y, z)));
      return m;
    }
    case 'thatched_hut': {
      for (const x of [-15, 15]) for (const y of [-15, 15]) m.limb([x, y, 0], [x * 0.92, y * 0.92, 24], 1.6, 1.4, bark('#8a6a45'));
      m.box([-17, -16, 0], [-15, 16, 14], (_x, y, z) => ((y + 100) % 4 < 0.8 ? rgb('#6b4a2a') : mix(rgb('#b98f58'), rgb('#9a7344'), noise3(y, z * 0.3, 1))));
      m.roof([-22, -22, 21], [22, 22, 42], 'y', (x, y, z) => mix(rgb('#a07c36'), rgb('#e0bf72'), noise3((x + y) * 1.3, z * 0.22, 5)), 20);
      m.ball([2, 4, 1.4], [10, 9, 1.8], (x, y, z) => mix(rgb('#d9b85a'), rgb('#b08c3c'), noise3(x * 1.5, y * 1.5, z)));
      return m;
    }
    case 'tire_swing': {
      const p = bark('#94683c');
      m.limb([0, -14, 0], [0, -12, 33], 1.8, 1.6, p);
      m.limb([0, 14, 0], [0, 12, 33], 1.8, 1.6, p);
      m.limb([0, -17, 33], [0, 17, 33], 1.7, 1.7, p);
      m.limb([0, 0, 33], [0, 0, 17], 0.6, 0.6, flat('#d9c79c'));
      for (let i = 0; i < 26; i++) { const a = (i / 26) * 6.283; m.ball([0, Math.cos(a) * 6, 11 + Math.sin(a) * 6], [2.6, 2.4, 2.4], flat(i % 2 ? '#2b2b2c' : '#3a3a3c')); }
      return m;
    }
    case 'scratching_post':
      m.ball([0, 0, 1], [9, 9, 2], stone('#a8916a'));
      m.limb([0, 0, 0], [1.5, 0, 34], 3.4, 2.8, (_x, _y, z) => (z > 8 && z < 25 ? (z % 2.2 < 0.7 ? rgb('#a07a40') : rgb('#dcbc7c')) : rgb('#7a5636')));
      m.limb([1, 0, 28], [6, 8, 36], 1.6, 1, bark('#7a5636'));
      return m;
    case 'salt_lick':
      m.column([0, 0, 0], 8, 9, bark('#8a6a45'), 10, 7);
      m.box([-6, -6, 9], [6, 6, 20], (x, y, z) => mix(rgb('#f3ded6'), rgb('#dba593'), noise3(x * 0.4, y * 0.4, z * 0.4)));
      m.ball([6, 3, 18], [3.4, 4, 4], flat('#f9ece6'));
      return m;
    case 'climbing_frame': {
      const p = bark('#a87444');
      for (const [x, y, h] of [[-13, -13, 40], [-13, 12, 30], [12, -12, 22], [12, 12, 34]] as const) m.limb([x, y, 0], [x, y, h], 1.7, 1.5, p);
      const deck: Paint = (_x, y) => ((y + 100) % 4 < 0.8 ? rgb('#7a5230') : rgb('#c08f58'));
      m.box([-17, -17, 32], [-3, -3, 34], deck);
      m.box([-17, 3, 22], [-3, 17, 24], deck);
      m.box([2, -17, 14], [17, -4, 16], deck);
      m.box([2, 4, 26], [17, 17, 28], deck);
      const rope = flat('#d9c08a');
      m.tube([[-13, -13, 38], [0, 0, 27], [12, 12, 33]], [0.7, 0.7, 0.7], rope);
      m.tube([[12, -12, 21], [12, 0, 17], [12, 12, 31]], [0.7, 0.7, 0.7], rope);
      m.limb([-8, 10, 0], [-8, 5, 23], 1.1, 1.1, p);
      return m;
    }
    case 'kelp_forest':
      for (let i = 0; i < 9; i++) {
        const x = (r() - 0.5) * 22;
        const y = (r() - 0.5) * 22;
        const h = 22 + r() * 18;
        const p = leaves('#4f6b26', '#b0bd4c', 0.8);
        m.tube([[x, y, 0], [x + 2, y - 2, h * 0.4], [x - 1.5, y + 2, h * 0.75], [x + 1, y, h]], [0.8, 0.8, 0.7, 0.5], p);
        for (let z = 4; z < h; z += 4) { const s = Math.floor(z / 4) % 2 ? 1 : -1; m.ball([x + s * 2.6, y + s * 1.2, z], [2.9, 0.8, 1.5], p, 0.4, s > 0 ? 0 : Math.PI); }
      }
      return m;
    case 'sunken_ship': {
      const hull: Paint = (x, y, z) => ((z + 40) % 3 < 0.6 ? rgb('#3f2c1c') : noise3(x * 0.3, y * 0.3, z * 0.3) > 0.66 ? rgb('#5f7f3a') : mix(rgb('#8a6440'), rgb('#6b4a2c'), noise3(x * 0.2, y, z)));
      m.ball([0, 0, 8], [21, 9, 9], hull, 0.18, 0);
      m.cut([-20, -8.5, 10], [-7, 8.5, 21], [], hull);
      m.box([-6, -7, 11], [14, 7, 13], hull);
      m.limb([2, 0, 10], [-1, 3, 36], 1.2, 0.8, bark('#6b4a2c'));
      m.limb([0, -8, 28], [0, 10, 31], 0.7, 0.7, bark('#6b4a2c'));
      m.limb([18, 0, 13], [27, 0, 18], 1, 0.6, bark('#6b4a2c'));
      m.ball([12, 9, 1.4], [4, 3, 2], flat('#e8c14e'));
      return m;
    }
    default:
      return null;
  }
}
