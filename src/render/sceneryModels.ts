import { SCENERY_CATALOG } from '../data/catalog';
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
  return moss && noise3(x * 0.3 + 31, y * 0.3 + 31, 4) + Math.min(z, 30) * 0.004 > 0.68 ? mix(c, rgb(moss), 0.75) : c;
};

function canopy(m: Model, r: () => number, c: Vec3, spread: Vec3, count: number, size: number, paint: Paint): void {
  const n = Math.round(count * Math.min(3.4, detail));
  for (let i = 0; i < n; i++) {
    const a = r() * Math.PI * 2;
    const u = Math.sqrt(r());
    const v = r() * 2 - 1;
    const s = (size / detail ** 0.42) * (0.75 + r() * 0.5);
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
    const steps = Math.round(9 * Math.max(1, Math.min(3, detail * 1.25)));
    for (let k = 1; k <= steps; k++) {
      const t = k / steps;
      const w = Math.sin(t * Math.PI * 0.92 + 0.12) * len * 0.12;
      m.ball([top[0] + Math.cos(a) * l * t, top[1] + Math.sin(a) * l * t, top[2] + l * (lift * t - droop * t * t)], [len * 0.085, Math.max(0.5, w), 0.8], p, 0, a);
    }
  }
}

/** Angular crags: blocks with their corners sliced off. */
function crags(m: Model, r: () => number, paint: Paint, list: readonly (readonly [number, number, number, number])[]): void {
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
const straw: Paint = (x, y, z) => mix(rgb('#d9b85a'), rgb('#a88436'), noise3(x * 1.2, y * 0.9, z));
/** Boards with dark gaps between them. */
const planks = (light: string, dark: string, width: number, along: 'x' | 'y' = 'y'): Paint => {
  const a = rgb(light);
  const b = rgb(dark);
  return (x, y, z) => (((along === 'y' ? y : x) + 300) % width < 0.9 ? b : mix(a, b, noise3(x * 0.3, y * 0.3, z * 0.12) * 0.55));
};
const shingles = (light: string, dark: string): Paint => {
  const a = rgb(light);
  const b = rgb(dark);
  return (x, y, z) => ((z + 100) % 4 < 0.9 ? b : mix(a, b, noise3(x * 0.35, y * 0.35, Math.floor(z / 4)) * 0.6));
};

/** Round timber lying across the plot. */
function logY(m: Model, y0: number, y1: number, x: number, z: number, radius: number, paint: Paint): void {
  const planes: [Vec3, number][] = [];
  for (let i = 0; i < 14; i++) {
    const a = (i / 14) * Math.PI * 2;
    planes.push([[Math.cos(a), 0, Math.sin(a)], radius + Math.cos(a) * x + Math.sin(a) * z]);
  }
  m.cut([x - radius, y0, Math.max(0, z - radius)], [x + radius, y1, z + radius], planes, paint);
}

/** Rocky den: a heap of boulders with a dark way in at the front. Two tiles across at k = 1. */
function den(m: Model, r: () => number, paint: Paint, k: number): void {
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

/** Models that are another one drawn bigger: source, size, and whether the pattern grows as well. */
const SIZES: Readonly<Record<string, readonly [SceneryId, number, boolean?]>> = {
  deciduous_oak: ['deciduous_oak', 2.05],
  acacia_tree: ['acacia_tree', 2.1],
  bamboo_grove: ['bamboo_grove', 1.75],
  rainforest_palm: ['rainforest_palm', 2.3],
  snow_pine: ['snow_pine', 2.05, true],
  monkey_puzzle: ['monkey_puzzle', 2.1],
  prehistoric_fern: ['prehistoric_fern', 1.6],
  cycad_palm: ['cycad_palm', 1.9],
  birch_tree: ['birch_tree', 2],
  maple_tree: ['maple_tree', 2],
  willow_tree: ['willow_tree', 2],
  cherry_tree: ['cherry_tree', 1.9],
  baobab_tree: ['baobab_tree', 2],
  kapok_tree: ['kapok_tree', 1.8],
  ginkgo_tree: ['ginkgo_tree', 2],
  savannah_grass: ['savannah_grass', 1.45],
  reed_bed: ['reed_bed', 1.4],
  giant_horsetail: ['giant_horsetail', 1.6],
  saguaro_cactus: ['saguaro_cactus', 1.7],
  desert_shrub: ['desert_shrub', 1.7],
  orchid_bush: ['orchid_bush', 1.6],
  fir_sapling: ['fir_sapling', 1.8],
  savannah_rock: ['savannah_rock', 1.5],
  mossy_rock: ['mossy_rock', 1.5],
  glacier_rock: ['glacier_rock', 1.6, true],
  volcanic_rock: ['volcanic_rock', 1.5],
  red_sandstone: ['red_sandstone', 1.5, true],
  granite_spire: ['granite_spire', 1.8],
  ice_spire: ['ice_spire', 1.8, true],
  ancient_oak: ['deciduous_oak', 3.4],
  umbrella_acacia: ['acacia_tree', 3.3],
  giant_kapok: ['kapok_tree', 3],
  redwood: ['snow_pine', 3.6, true],
  old_baobab: ['baobab_tree', 3.4],
  bamboo_thicket: ['bamboo_grove', 2.9],
  palm_cluster: ['rainforest_palm', 2.9],
  giant_araucaria: ['monkey_puzzle', 3.5],
  thatched_hut: ['thatched_hut', 1.95, true],
  tire_swing: ['tire_swing', 1.45],
  scratching_post: ['scratching_post', 1.6, true],
  salt_lick: ['salt_lick', 1.35],
  climbing_frame: ['climbing_frame', 2.35, true],
  kelp_forest: ['kelp_forest', 1.6],
  sunken_ship: ['sunken_ship', 2.4, true],
};

export function sceneryFootprint(id: SceneryId): readonly [number, number] {
  return SCENERY_CATALOG[id]?.footprint ?? [1, 1];
}

/** How much bigger the model will be drawn: larger trees get more, finer leaves. */
let detail = 1;

export function buildSceneryModel(id: SceneryId): Model {
  const [source, k, paintToo] = SIZES[id] ?? [id, 1];
  detail = k;
  const m = new Model();
  const seed = [...id].reduce((h, c) => (Math.imul(h, 31) + c.charCodeAt(0)) | 0, 7);
  return drawScenery(source, m, rng(seed)).grow(k, paintToo);
}

function drawScenery(id: SceneryId, m: Model, r: () => number): Model {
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
      for (let i = 0; i < (detail > 2 ? 24 : 12); i++) {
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
    case 'rock_cave':
      den(m, r, stone('#a98f6c', '#8a9a4a'), 1);
      canopy(m, r, [-24, 26, 24], [8, 8, 3], 9, 4, leaves('#5d6b28', '#b5b95a'));
      return m;
    case 'icy_shelter': {
      const ice: Paint = (x, y, z) => mix(rgb('#9ccbe2'), rgb('#fbfeff'), Math.min(1, z / 34 + noise3(x * 0.2, y * 0.2, z * 0.2) * 0.55));
      den(m, r, ice, 1);
      for (let i = -3; i <= 3; i++) m.limb([32, i * 5, 34 - Math.abs(i) * 3], [33, i * 5, 26 - Math.abs(i) * 3 - r() * 4], 1.5, 0.5, flat('#eaf7fd'));
      return m;
    }
    case 'dino_shelter': {
      den(m, r, stone('#7d6a55', '#5d7a35'), 1.55);
      const bone = flat('#e9dfc4');
      m.pair((s) => m.tube([[58, s * 38, 0], [60, s * 36, 34], [54, s * 20, 58], [50, s * 4, 63]], [4.4, 4, 3, 1.6], bone));
      for (const [x, y, z] of [[-30, 34, 48], [-6, -40, 50], [-44, -14, 46]] as const) fronds(m, r, [x, y, z], 9, 20, 0.7, '#2c6a2b', '#93cc4e');
      return m;
    }
    case 'burrow_mound': {
      const turf: Paint = (x, y, z) => (z < 5 + noise3(x * 0.3, y * 0.3, 2) * 6 ? mix(rgb('#8a6540'), rgb('#6b4a2c'), noise3(x * 0.5, y * 0.5, z * 0.5)) : mix(rgb('#5b8a30'), rgb('#9cc04c'), noise3(x * 0.6, y * 0.6, z * 0.6)));
      m.ball([-3, 0, 3], [19, 21, 20], turf);
      m.ball([-7, 7, 9], [11, 11, 15], turf);
      m.ball([12, 0, 5], [5.5, 9, 9.5], flat('#1d130c'));
      for (let i = 0; i < 9; i++) { const a = (i / 8) * Math.PI; m.ball([14.5, Math.cos(a) * 10.5, 2.5 + Math.sin(a) * 12], [3.2, 3.2, 3], stone('#9a8f80')); }
      return m;
    }
    case 'wood_shelter': {
      const wall = planks('#a8754a', '#6f4a2c', 5);
      m.box([-20, -42, 0], [-17, 42, 42], wall);
      for (const y of [-42, 39]) m.box([-20, y, 0], [15, y + 3, 40], wall);
      m.box([-17, -1.5, 0], [6, 1.5, 38], wall);
      m.box([-17, -39, 0], [-16, 39, 40], flat('#3a281a'));
      for (const y of [-42, -1.5, 39]) m.box([15, y, 0], [18, y + 3, 50], flat('#7a5434'));
      m.slope(-24, 23, -46, 46, 43, 55, 3.2, shingles('#7b8a58', '#5c6b40'));
      m.ball([-4, 22, 2], [11, 13, 4], straw);
      m.ball([-3, -22, 2], [11, 12, 3.4], straw);
      return m;
    }
    case 'grand_barn': {
      const wall = planks('#b04c3c', '#7f3429', 6);
      const roof = shingles('#6f655a', '#4c443c');
      m.box([-42, -62, 0], [34, 62, 44], wall);
      m.roof([-46, -67, 44], [39, 67, 78], 'y', roof);
      m.box([20, -25, 0], [40, 25, 48], wall);
      m.roof([-4, -29, 48], [44, 29, 76], 'x', roof);
      m.box([40, -17, 0], [40.8, 17, 40], flat('#241812'));
      const trim = flat('#efe9da');
      for (const y of [-19, 17]) m.box([40, y, 0], [42, y + 2, 42], trim);
      m.box([40, -19, 40], [42, 19, 42.5], trim);
      m.box([40, -6, 50], [41.6, 6, 61], trim);
      m.box([40, -4.6, 51.4], [42, 4.6, 59.6], flat('#241812'));
      for (const y of [-52, 34]) { m.box([34, y, 12], [35.4, y + 18, 32], trim); m.box([34, y + 2, 14], [35.8, y + 16, 30], flat('#3a2a20')); }
      m.box([-8, -4, 74], [2, 4, 86], trim);
      m.roof([-10, -6, 86], [4, 6, 93], 'x', roof);
      m.ball([44, 24, 4], [6, 8, 5], straw);
      return m;
    }
    case 'stone_lodge': {
      const block: Paint = (x, y, z) => ((z + 200) % 9 < 1 || (y + x + 200 + (Math.floor(z / 9) % 2) * 9) % 18 < 1 ? rgb('#7d7466') : mix(rgb('#c0b49c'), rgb('#978b74'), noise3((x + y) * 0.12, z * 0.12, 3)));
      m.box([-62, -62, 0], [44, 62, 58], block);
      m.box([-64, -64, 58], [46, 64, 64], flat('#8a7a5e'));
      m.box([-58, -58, 64], [40, 58, 67], leaves('#4d7a2c', '#94b84c', 0.4));
      for (const y of [-34, 34]) {
        m.box([44, y - 17, 0], [44.8, y + 17, 48], flat('#1c140e'));
        m.box([44, y - 21, 0], [48, y - 17, 52], flat('#7a5434'));
        m.box([44, y + 17, 0], [48, y + 21, 52], flat('#7a5434'));
        m.box([44, y - 22, 48], [49, y + 22, 53], flat('#8a6040'));
      }
      m.slope(44, 63, -60, 60, 62, 53, 3, shingles('#a07c46', '#7a5a30'));
      for (const y of [-58, -1.5, 55]) m.box([57, y, 0], [60, y + 3, 54], flat('#6b4a2c'));
      for (const [x, y] of [[-30, -30], [-30, 30], [16, 0]] as const) { m.box([x - 9, y - 9, 66], [x + 9, y + 9, 72], flat('#e8e2d0')); m.box([x - 7, y - 7, 72], [x + 7, y + 7, 73], flat('#8fc4dc')); }
      m.ball([52, 0, 3], [9, 11, 4.5], straw);
      return m;
    }
    case 'bamboo_pavilion': {
      const cane: Paint = (_x, _y, z) => (z % 9 < 1 ? rgb('#7d7a34') : rgb('#cbbd62'));
      for (const x of [-34, 32]) for (const y of [-34, 34]) m.column([x, y, 0], 2.6, 46, cane, 8);
      m.box([-38, -38, 0], [38, 38, 3], planks('#b98f58', '#8a6538', 5));
      m.box([-36, -36, 3], [-34, 36, 36], (x, y, z) => ((y + 100) % 4 < 0.8 ? rgb('#7d7a34') : mix(rgb('#cbbd62'), rgb('#a99a48'), noise3(x, y, z * 0.2))));
      const tile = shingles('#4f8a72', '#33604f');
      m.roof([-46, -46, 44], [46, 46, 62], 'y', tile, 46);
      m.box([-14, -20, 56], [14, 20, 65], cane);
      m.roof([-24, -31, 64], [24, 31, 80], 'y', tile, 24);
      m.ball([0, 0, 81], [2.4, 6, 2.4], flat('#d9b23c'));
      m.ball([-6, 4, 4], [15, 16, 3], straw);
      return m;
    }
    case 'lion_rock': {
      const p = stone('#c39b66');
      boulders(m, r, p, [[-16, 4, 25, 34], [-2, -22, 19, 24], [2, 26, 17, 20], [-30, -18, 13, 20]]);
      m.cut([-34, -22, 24], [40, 20, 44], [[[0.32, 0, 1], 38], [[-0.3, 0, -1], -25], [[0.5, 1, 0], 26], [[0.5, -1, 0], 28], [[-0.6, 1, 0.2], 40]], p);
      m.cut([-32, -14, 36], [6, 16, 54], [[[0.4, 0, 1], 45], [[0.4, 1, 0], 14], [[0.3, -1, 0], 14]], p);
      return m;
    }
    case 'sunken_log': {
      const wood: Paint = (x, y, z) => (noise3(x * 0.22, y * 0.1, z * 0.22) + z * 0.012 > 0.8 ? rgb('#6f9a38') : mix(rgb('#8f6238'), rgb('#4f331d'), noise3(x * 0.8, y * 0.14, z * 0.8)));
      logY(m, -38, 36, 0, 13, 15, wood);
      m.ball([0, 36.5, 13], [11, 1.2, 11], flat('#1d120a'));
      m.ball([0, -38.5, 13], [11, 1.2, 11], flat('#1d120a'));
      m.limb([4, -6, 24], [9, -12, 36], 3.6, 2, wood);
      m.limb([-4, 16, 24], [-7, 24, 33], 2.8, 1.6, wood);
      fronds(m, r, [14, 26, 2], 7, 11, 0.6, '#3d7d31', '#a9d95c');
      return m;
    }
    case 'enrichment_ball': {
      const p: Paint = (x, y, z) => { const k = Math.floor((Math.atan2(y, x) + Math.PI) * 0.955 + 0.25); return Math.abs(z - 13) > 10.6 ? rgb('#fff5dc') : [rgb('#e65239'), rgb('#f5d24c'), rgb('#3f8fd0')][k % 3]; };
      m.ball([2, 1, 13], 13, p);
      m.ball([-13, 13, 5], 5, flat('#59b04c'));
      return m;
    }
    case 'jungle_gym': {
      const post = bark('#a87444');
      const deck = planks('#c8965c', '#8a5c32', 5, 'x');
      for (const [x, y, h] of [[-36, -36, 78], [-36, 2, 78], [2, -36, 78], [2, 2, 78], [-36, 38, 44], [2, 38, 44]] as const) m.limb([x, y, 0], [x, y, h], 2.6, 2.4, post);
      m.box([-40, -40, 44], [6, 6, 47], deck);
      m.box([-40, 2, 26], [6, 42, 29], deck);
      m.roof([-42, -42, 74], [8, 8, 92], 'y', shingles('#4f8a4a', '#35602f'));
      m.slope(4, 42, -34, -4, 46, 1, 2.6, deck);
      const rope = flat('#dcc794');
      for (let i = 0; i <= 5; i++) { m.limb([6, 6 + i * 6.6, 27], [32, 6 + i * 6.6, 1], 0.7, 0.7, rope); m.limb([6 + i * 5.2, 6, 27 - i * 5.2], [6 + i * 5.2, 39, 27 - i * 5.2], 0.7, 0.7, rope); }
      for (let i = 0; i < 26; i++) { const a = (i / 26) * 6.283; m.ball([-17 + Math.cos(a) * 7.5, 22, 12 + Math.sin(a) * 7.5], 2.7, flat(i % 2 ? '#2b2b2c' : '#3e3e40')); }
      m.limb([-17, 22, 27], [-17, 22, 19], 0.7, 0.7, rope);
      return m;
    }
    case 'sunning_deck': {
      const post = bark('#7a5636');
      const deck = planks('#d0a26a', '#94683c', 5);
      for (const [x, y, h] of [[-32, -34, 40], [-32, 6, 40], [0, -34, 40], [0, 6, 40], [-14, 36, 22], [30, 36, 22], [30, -4, 22]] as const) m.limb([x, y, 0], [x, y, h], 3, 2.7, post);
      m.box([-38, -40, 38], [6, 12, 41], deck);
      m.box([-18, 6, 20], [36, 42, 23], deck);
      m.limb([36, -22, 0], [4, -16, 39], 4, 3.4, bark('#8a6a45'));
      m.box([-34, -36, 41], [-20, 8, 43], straw);
      m.limb([-32, -34, 40], [-32, -34, 66], 2.7, 2.4, post);
      m.limb([-32, 10, 40], [-32, 10, 66], 2.7, 2.4, post);
      m.slope(-40, 2, -40, 15, 72, 62, 2, (x, y, z) => mix(rgb('#a07c36'), rgb('#e0bf72'), noise3((x + y) * 0.9, z * 0.22, 5)));
      return m;
    }
    case 'termite_mound': {
      const p: Paint = (x, y, z) => (noise3(x * 0.5, y * 0.5, z * 0.4) > 0.74 ? rgb('#4a2a18') : mix(rgb('#b5673a'), rgb('#8a4a28'), noise3(x * 0.3, y * 0.3, z * 0.12)));
      m.tube([[0, 0, 0], [1, 0, 26], [-2, 2, 56]], [14, 9, 3.4], p);
      m.tube([[10, 6, 0], [11, 7, 18], [12, 8, 34]], [9, 6, 2.6], p);
      m.tube([[-8, 10, 0], [-10, 11, 16], [-9, 12, 25]], [8, 5, 2.4], p);
      m.tube([[3, -12, 0], [5, -13, 12], [4, -14, 21]], [8, 5, 2.4], p);
      return m;
    }
    case 'savannah_outcrop':
      crags(m, r, stone('#c49b66'), [[-8, 0, 25, 60], [-25, 20, 14, 36], [14, 16, 19, 38], [-18, -24, 15, 42]]);
      boulders(m, r, stone('#bb935f'), [[24, -20, 14, 20], [28, 26, 9, 12], [4, -32, 9, 11]]);
      for (const [x, y] of [[32, 0], [6, 36], [-36, 0]] as const) for (let i = 0; i < 9; i++) { const a = r() * 6.3; m.limb([x, y, 0], [x + Math.cos(a) * 6, y + Math.sin(a) * 6, 12 + r() * 6], 0.8, 0.4, flat(i % 2 ? '#d9b85a' : '#b08c3c')); }
      return m;
    case 'mossy_crag':
      crags(m, r, stone('#8f928c', '#5d8a35'), [[-8, 2, 24, 70], [-24, -20, 16, 48], [12, 18, 18, 44], [16, -14, 15, 32]]);
      boulders(m, r, stone('#878a84', '#5d8a35'), [[-22, 27, 12, 20], [30, 22, 9, 13], [28, -28, 10, 13]]);
      for (const [x, y, z] of [[4, -30, 6], [34, 6, 4], [-10, 8, 60]] as const) fronds(m, r, [x, y, z], 8, 13, 0.7, '#2f6b28', '#8cc046');
      return m;
    case 'iceberg_block': {
      const p: Paint = (x, y, z) => mix(rgb('#7fbfe0'), rgb('#fbfeff'), Math.min(1, z / 46 + noise3(x * 0.14, y * 0.14, z * 0.12) * 0.5));
      m.cut([-38, -36, 0], [14, 20, 74], [[[1, 0.3, 0.7], 42], [[-1, 0.4, 0.5], 58], [[0.2, 1, 0.6], 40], [[0.1, -1, 0.55], 52]], p);
      m.cut([-10, -14, 0], [38, 38, 46], [[[1, 0.2, 0.8], 52], [[-1, 0.5, 0.8], 46], [[0.3, 1, 0.6], 52], [[0.2, -1, 0.7], 40]], p);
      m.cut([4, -38, 0], [38, -4, 28], [[[1, -0.4, 0.8], 52], [[0, -1, 0.8], 46], [[-0.6, 1, 0.8], 14]], p);
      return m;
    }
    case 'volcanic_vent': {
      const p: Paint = (x, y, z) => (Math.abs(noise3(x * 0.11 + 3, y * 0.11 + 3, z * 0.11) - 0.5) < 0.03 ? rgb('#f07a28') : mix(rgb('#544a47'), rgb('#231d1e'), noise3(x * 0.3, y * 0.3, z * 0.3)));
      m.column([0, 0, 0], 40, 44, p, 11, 14);
      for (let i = 0; i < 11; i++) { const a = (i / 11) * 6.283; m.ball([Math.cos(a) * 14, Math.sin(a) * 14, 44], [6, 6, 5 + r() * 3], p); }
      m.ball([0, 0, 43], [12, 12, 4], (x, y) => mix(rgb('#ffd24a'), rgb('#e8541e'), noise3(x * 0.4, y * 0.4, 1)));
      m.tube([[13, 4, 42], [26, 8, 22], [38, 10, 2]], [3, 2.8, 4], flat('#f08a2c'));
      for (const [x, y, z, s] of [[-2, 2, 58, 7], [-7, 6, 70, 9], [-13, 9, 85, 11]] as const) m.ball([x, y, z], [s, s, s * 0.7], flat('#c9c4c0'));
      return m;
    }
    case 'canyon_arch': {
      const p: Paint = (x, y, z) => mix(rgb(Math.floor(z / 6 + noise3(x * 0.05, y * 0.05, 1) * 2) % 2 ? '#c87246' : '#a85634'), rgb('#6e3422'), noise3(x * 0.25, y * 0.25, z * 0.25) * 0.4);
      m.tube([[0, -50, 0], [0, -46, 40], [-2, -28, 66], [0, 4, 74], [2, 34, 62], [0, 50, 30], [0, 54, 0]], [19, 15, 13, 11, 13, 16, 20], p);
      boulders(m, r, p, [[14, -46, 17, 22], [-16, 46, 18, 26], [22, 44, 13, 14], [-24, -36, 14, 16]]);
      return m;
    }
    case 'waterfall_cliff': {
      const p = stone('#8b8d86', '#5d8a35');
      m.cut([-42, -64, 0], [4, 62, 78], [[[1, 0, 0.18], 15], [[0.2, 1, 0.3], 72], [[0.2, -1, 0.3], 74], [[-1, 0, 0.3], 58]], p);
      crags(m, r, p, [[-10, -40, 24, 94], [-12, 40, 24, 88], [6, -54, 14, 50], [6, 52, 14, 56]]);
      boulders(m, r, p, [[24, -50, 13, 20], [22, 52, 13, 20]]);
      const fall: Paint = (x, y, z) => mix(rgb('#8fd0ea'), rgb('#ffffff'), noise3(y * 0.9, z * 0.09, x * 0.1) * 1.25);
      m.cut([2, -15, 2], [15, 15, 80], [[[1, 0, 0.1], 14]], fall);
      m.box([-22, -15, 78], [10, 15, 81], fall);
      m.ball([26, 0, 0], [19, 38, 3], (x, y) => mix(rgb('#3f9ec4'), rgb('#a5e0f2'), noise3(x * 0.3, y * 0.3, 2)));
      for (let i = 0; i < 12; i++) m.ball([16 + r() * 5, (r() - 0.5) * 32, 3 + r() * 5], 3 + r() * 2.4, flat('#ffffff'));
      for (let i = 0; i < 15; i++) { const a = -1.6 + (i / 14) * 3.2; m.ball([26 + Math.cos(a) * 19, Math.sin(a) * 40, 2], [5, 5, 4 + r() * 3], p); }
      for (const [x, y, z] of [[0, -28, 66], [2, 27, 60], [24, 56, 8], [-14, -14, 80]] as const) fronds(m, r, [x, y, z], 8, 15, 0.8, '#2f6b28', '#8cc046');
      return m;
    }
    case 'feeding_station': {
      const post = bark('#7a5636');
      for (const y of [-36, 36]) { m.limb([-12, y, 0], [-12, y, 46], 2.4, 2.2, post); m.limb([10, y, 0], [10, y, 44], 2.4, 2.2, post); }
      m.roof([-20, -43, 42], [20, 43, 58], 'y', shingles('#a35a3c', '#76402a'));
      m.box([-9, -34, 8], [9, 34, 11], planks('#b98f58', '#8a6538', 5));
      for (const x of [-9, 7]) m.box([x, -34, 11], [x + 2, 34, 18], planks('#b98f58', '#8a6538', 5));
      m.ball([0, -16, 15], [7, 16, 7], straw);
      m.ball([0, 14, 14], [6, 12, 5], leaves('#4d7a26', '#a8cf55', 0.9));
      for (let i = 0; i < 9; i++) m.ball([(r() - 0.5) * 9, 24 + r() * 8, 18 + r() * 2], 2.6, flat(['#d9452f', '#f0a02c', '#e6d24a'][i % 3]));
      return m;
    }
    case 'water_trough': {
      const p = stone('#a5a196');
      m.box([-11, -20, 0], [11, 20, 13], p);
      m.box([-8, -17, 12.6], [8, 17, 13.6], (x, y) => mix(rgb('#3f9ec4'), rgb('#a5e0f2'), noise3(x * 0.4, y * 0.4, 2)));
      m.limb([-9, 0, 0], [-9, 0, 27], 2, 1.8, flat('#5c6a72'));
      m.tube([[-9, 0, 26], [-5, 0, 29], [0, 0, 24]], [1.7, 1.7, 1.5], flat('#5c6a72'));
      m.limb([0, 0, 23], [0, 0, 14], 0.9, 0.9, flat('#cdeffa'));
      return m;
    }
    case 'shade_sail': {
      const pole = flat('#8f7a5c');
      const top = [[-38, -38, 60], [-38, 38, 48], [38, 38, 58], [38, -38, 46]] as const;
      for (const [x, y, z] of top) m.limb([x, y, 0], [x, y, z + 3], 2.3, 2, pole);
      const cloth: Paint = (x, y) => (Math.abs((x + y) % 26) < 13 ? rgb('#e8b04a') : rgb('#f6e3b0'));
      const n = 15;
      for (let i = 0; i <= n; i++) for (let j = 0; j <= n; j++) {
        const u = i / n;
        const v = j / n;
        const z = 60 * (1 - u) * (1 - v) + 48 * (1 - u) * v + 58 * u * v + 46 * u * (1 - v) - 9 * Math.sin(u * Math.PI) * Math.sin(v * Math.PI);
        const pinch = 1 - 0.13 * (Math.sin(u * Math.PI) + Math.sin(v * Math.PI) - 1) * 0.6;
        m.ball([(u * 76 - 38) * pinch, (v * 76 - 38) * pinch, z], [3.9, 3.9, 1.1], cloth);
      }
      m.ball([0, 0, 1], [20, 22, 2.4], straw);
      return m;
    }
    case 'mud_wallow': {
      const mud: Paint = (x, y) => mix(rgb('#7a5636'), rgb('#a27a50'), noise3(x * 0.16, y * 0.16, 1));
      m.ball([0, 0, -3], [42, 42, 6], mud);
      m.ball([2, -2, 0.4], [31, 32, 3], (x, y) => mix(rgb('#5a3d26'), rgb('#94704c'), noise3(x * 0.2 + 4, y * 0.2, 3)));
      for (let i = 0; i < 24; i++) { const a = (i / 24) * 6.283; m.ball([Math.cos(a) * 36, Math.sin(a) * 37, 2], [6.5, 6.5, 3.4 + r() * 3], mud); }
      logY(m, -8, 26, -27, 5, 5.5, bark('#8a6a45'));
      for (let i = 0; i < 12; i++) { const x = 30 + r() * 7; const y = -28 + r() * 12; m.limb([x, y, 1], [x + (r() - 0.5) * 6, y + (r() - 0.5) * 6, 17 + r() * 9], 0.9, 0.5, flat(i % 2 ? '#7d9a40' : '#a3b958')); }
      return m;
    }
    case 'keeper_station': {
      m.box([-18, -19, 0], [10, 19, 38], planks('#dfe6d6', '#a9b59c', 6));
      m.slope(-22, 18, -22, 22, 46, 39, 3, shingles('#4b8a5a', '#33633f'));
      m.box([10, -14, 0], [10.8, 1, 30], flat('#3f7a4c'));
      m.box([10, 5, 16], [11, 16, 28], flat('#8fc4dc'));
      const red = flat('#d23c34');
      m.box([10.4, -10, 31.5], [11.4, -4, 33.5], red);
      m.box([10.4, -8, 29.5], [11.6, -6, 35.5], red);
      m.box([13, 4, 0], [20, 18, 9], flat('#c08f58'));
      m.limb([15, -17, 0], [11, -17, 27], 0.9, 0.9, flat('#8a6a45'));
      m.box([14, -20, 0], [18, -14, 3], flat('#d9b85a'));
      return m;
    }
    case 'exhibit_sign': {
      const post = bark('#7a5636');
      for (const y of [-15, 15]) m.limb([-2, y, 0], [-2, y, 40], 2.2, 2, post);
      m.box([-1, -20, 17], [2, 20, 37], (_x, y, z) => (Math.abs(y) > 18 || z > 35 || z < 19 ? rgb('#d9b23c') : rgb('#2f6b3f')));
      m.ball([2.4, -10, 27], [0.8, 5, 5], flat('#f4ead0'));
      m.ball([2.6, -10, 33], [0.8, 3, 2.4], flat('#f4ead0'));
      for (const z of [31.5, 27.5, 23.5]) m.box([2, -2, z], [2.6, 15 - (z % 2) * 5, z + 1.5], flat('#f4ead0'));
      m.roof([-6, -23, 38], [6, 23, 46], 'y', shingles('#8a5a34', '#5f3c22'));
      canopy(m, r, [4, 0, 3], [5, 17, 2], 16, 3, leaves('#3d7d31', '#9ccc50'));
      for (let i = 0; i < 9; i++) m.ball([9 + r() * 2, (i - 4) * 4.2, 6 + r() * 2], 1.5, flat(['#e8604c', '#f6d04a', '#f4f0ff'][i % 3]));
      return m;
    }
    case 'egg_incubator': {
      m.box([-19, -19, 0], [17, 19, 11], flat('#b7c3cc'));
      m.box([17, -14, 2], [18, 14, 9], flat('#33414c'));
      for (let i = 0; i < 4; i++) m.box([18, -11 + i * 6, 4], [18.6, -8 + i * 6, 7], flat(['#59d06a', '#f5b338', '#59d06a', '#e65239'][i]));
      m.ball([-1, 0, 12], [15, 16, 4], straw);
      for (const [x, y, s] of [[-5, -6, 1], [3, 5, 1.1], [5, -5, 0.85], [-7, 7, 0.9]] as const) m.ball([x, y, 18], [5 * s, 5 * s, 7.4 * s], (u, v, z) => (noise3(u * 0.7, v * 0.7, z * 0.7) > 0.64 ? rgb('#8a7a4a') : rgb('#efe6c8')));
      const steel = flat('#dfe7ec');
      for (const x of [-17, 15]) for (const y of [-17, 17]) m.limb([x, y, 11], [x, y, 42], 1.1, 1.1, steel);
      m.box([-19, -19, 41], [17, 19, 44], steel);
      m.box([-9, -9, 37], [7, 9, 41], flat('#f5a02c'));
      return m;
    }
    case 'water_filter': {
      m.box([-15, -18, -3], [13, 18, 12], (x, y, z) => mix(rgb('#5e9fbe'), rgb('#3f7f9f'), noise3(x * 0.2, y * 0.2, z * 0.2)));
      m.column([-4, -7, 12], 8, 15, flat('#dfeaf0'), 14);
      m.column([-4, 10, 12], 5.5, 10, flat('#dfeaf0'), 12);
      m.box([13, -12, 1], [14, 12, 8], (_x, y) => ((y + 50) % 3 < 1.2 ? rgb('#20323c') : rgb('#8fb6c6')));
      m.tube([[4, 12, 10], [10, 13, 18], [18, 13, 12], [20, 13, 0]], [2.3, 2.3, 2.3, 2.3], flat('#f0b23c'));
      return m;
    }
    case 'marine_buoy':
      m.ball([-6, -5, 3], [12, 12, 8], (x, y) => (Math.floor(((Math.atan2(y + 5, x + 6) + Math.PI) / Math.PI) * 4) % 2 ? rgb('#e85b48') : rgb('#fff5e0')));
      m.column([-6, -5, 8], 4.5, 18, flat('#e85b48'), 12, 1.6);
      m.ball([-6, -5, 27], 2.6, flat('#f6d04a'));
      m.ball([12, 11, 6], 8.5, (x, y) => ([rgb('#3f8fd0'), rgb('#fff5e0'), rgb('#f6d04a')][Math.floor((Math.atan2(y - 11, x - 12) + Math.PI) * 0.955) % 3] ?? rgb('#3f8fd0')));
      return m;
    case 'show_hoop':
      for (const y of [-22, 22]) { m.limb([0, y, -4], [0, y, 40], 2.2, 1.9, flat('#3096c9')); m.ball([0, y, 1], [7, 7, 4], flat('#fff5e0')); }
      for (let i = 0; i < 60; i++) { const a = (i / 60) * 6.283; m.ball([0, Math.cos(a) * 20, 48 + Math.sin(a) * 20], 2.5, flat(Math.floor(i / 6) % 2 ? '#f2b838' : '#e65239')); }
      return m;
    case 'coral_reef': {
      boulders(m, r, stone('#8f8a96'), [[0, 0, 15, 12], [-10, 10, 9, 8]]);
      const reds = ['#eb6f5c', '#f2a04a', '#e05a9a', '#8f6fd0'];
      for (let i = 0; i < 15; i++) {
        const a = r() * 6.3;
        const d = r() * 14;
        const x = Math.cos(a) * d;
        const y = Math.sin(a) * d;
        const h = 14 + r() * 17;
        const c = flat(reds[i % 4]);
        m.tube([[x, y, 4], [x + (r() - 0.5) * 7, y + (r() - 0.5) * 7, h * 0.7], [x + (r() - 0.5) * 12, y + (r() - 0.5) * 12, h]], [2.3, 1.8, 1.4], c);
        if (i % 3 === 0) m.ball([x * 1.2, y * 1.2, 7], [6, 6, 4.4], (u, v, z) => (noise3(u, v, z) > 0.5 ? rgb('#47b08e') : rgb('#7fd6b4')));
      }
      return m;
    }
    case 'mermaid_statue': {
      const jade = stone('#7fd1c0');
      boulders(m, r, stone('#8f9a96', '#4f9a7f'), [[0, 0, 16, 17], [-8, 8, 9, 11]]);
      m.tube([[0, 2, 34], [6, 0, 22], [14, -8, 16], [13, -19, 10], [6, -24, 14]], [5.2, 5.4, 4, 2.4, 1.4], jade);
      m.ball([5, -26, 18], [2, 6, 3.6], jade, 0.3);
      m.tube([[0, 2, 33], [-1, 2, 42], [0, 2, 47]], [4.6, 5, 3.4], jade);
      m.ball([0.6, 2, 54], [4.4, 4, 5], jade);
      m.tube([[-3, 2, 57], [-6, 2, 48], [-6, 2, 36]], [4.4, 4.2, 2.4], jade);
      m.tube([[0, 7, 45], [7, 11, 40], [11, 7, 46]], [1.9, 1.7, 1.4], jade);
      m.tube([[0, -3, 45], [2, -9, 38], [5, -10, 30]], [1.9, 1.7, 1.4], jade);
      return m;
    }
    case 'sea_arch': {
      const p: Paint = (x, y, z) => (noise3(x * 0.16, y * 0.16, z * 0.16) > 0.68 ? rgb('#d8657a') : stone('#7f8c94', '#4f8f6f')(x, y, z));
      m.tube([[0, -32, 0], [0, -28, 22], [0, -10, 38], [0, 14, 38], [0, 30, 20], [0, 34, 0]], [13, 11, 9, 9, 11, 14], p);
      boulders(m, r, p, [[16, -26, 11, 13], [-14, 28, 13, 15]]);
      return m;
    }
    default:
      m.box([-10, -10, 0], [10, 10, 14], flat('#b98f58'));
      return m;
  }
}
