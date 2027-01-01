import { posing } from './posing';
import type { SceneryId } from '../types/entities';
import { flat, mix, Model, noise3, rgb, type Paint, type Vec3 } from './model3d';
import { bark, boulders, canopy, crags, den, fronds, leaves, logY, planks, setDetail, shingles, stone, straw } from './sceneryParts';

/** Items modelled small and drawn bigger, like those in sceneryModels: source, size, whether the pattern grows too. */
export const BIOME_SIZES: Readonly<Record<string, readonly [SceneryId, number, boolean?]>> = {
  fever_tree: ['fever_tree', 2.1],
  banana_plant: ['banana_plant', 1.9],
  tree_fern: ['tree_fern', 1.9],
  giant_tree_fern: ['tree_fern', 3.5],
  bramble_thicket: ['bramble_thicket', 1.7],
  scots_pine: ['scots_pine', 2],
  douglas_fir: ['douglas_fir', 3.5],
  golden_larch: ['golden_larch', 2],
  rhododendron: ['rhododendron', 1.7],
  arctic_heath: ['arctic_heath', 1.6],
  frosted_birch: ['frosted_birch', 2],
  date_palm: ['date_palm', 2.1],
  joshua_tree: ['joshua_tree', 2],
  prickly_pear: ['prickly_pear', 1.7],
  prairie_grass: ['prairie_grass', 1.45],
  wildflowers: ['wildflowers', 1.45],
  cottonwood: ['cottonwood', 3.2],
  mangrove: ['mangrove', 2.9],
  bald_cypress: ['bald_cypress', 3.2],
  papyrus: ['papyrus', 1.6],
  poseidon_statue: ['poseidon_statue', 0.82],
};

const TAU = Math.PI * 2;
const DARK = flat('#17100b');

const water = (deep: string, pale: string): Paint => (x, y) => mix(rgb(deep), rgb(pale), noise3(x * 0.16, y * 0.3, 2));
const foam: Paint = (x, y, z) => mix(rgb('#8fd0ea'), rgb('#ffffff'), noise3(y * 0.9, z * 0.09, x * 0.1) * 1.25);
const ice: Paint = (x, y, z) => mix(rgb('#86c0de'), rgb('#fbfeff'), Math.min(1, z / 60 + noise3(x * 0.16, y * 0.16, z * 0.13) * 0.6));
const snow: Paint = (x, y, z) => mix(rgb('#cfe0ec'), rgb('#ffffff'), noise3(x * 0.25, y * 0.25, z * 0.25) + 0.25);
const turf: Paint = (x, y, z) => mix(rgb('#5b8a30'), rgb('#9cc04c'), noise3(x * 0.6, y * 0.6, z * 0.6));
/** Courses of cut blocks. */
const blocks = (light: string, dark: string, size: number, moss = false): Paint => (x, y, z) => {
  const row = Math.floor((z + 300) / size);
  if ((z + 300) % size < 0.9 || (x + y + 600 + (row % 2) * size) % (size * 2) < 0.9) return rgb(dark);
  const c = mix(rgb(light), rgb(dark), noise3((x + y) * 0.14, z * 0.14, 3) * 0.7);
  return moss && noise3(x * 0.12, y * 0.12, z * 0.1) > 0.6 ? mix(c, rgb('#5d8a35'), 0.7) : c;
};

/** Tufts of grass stems round a point. */
function tufts(m: Model, r: () => number, at: readonly (readonly [number, number])[], n: number, h: number, a: string, b: string): void {
  for (const [x, y] of at) for (let i = 0; i < n; i++) {
    const t = r() * TAU;
    m.limb([x + (r() - 0.5) * 5, y + (r() - 0.5) * 5, 0], [x + Math.cos(t) * 6, y + Math.sin(t) * 6, h * (0.7 + r() * 0.5)], 0.9, 0.45, flat(i % 2 ? a : b));
  }
}

/** Oval pool, with a rim of stones, sand or ice. */
function pool(m: Model, r: () => number, rx: number, ry: number, bed: Paint, surface: Paint, rim: Paint, size: number): void {
  m.ball([0, 0, -2], [rx, ry, 5], bed);
  m.ball([0, 0, 0.6], [rx * 0.86, ry * 0.86, 3], surface);
  const n = Math.round((rx + ry) / size * 1.9);
  for (let i = 0; i < n; i++) {
    const a = (i / n) * TAU;
    const s = size * (0.8 + r() * 0.5);
    m.ball([Math.cos(a) * rx * 0.92, Math.sin(a) * ry * 0.94, 1.6], [s, s, s * (0.45 + r() * 0.35)], rim, 0, a);
  }
}

/** Another model inside this one. Only rounded parts come along, so it suits trees. */
function plantIn(m: Model, r: () => number, id: SceneryId, at: Vec3, k: number): void {
  setDetail(k);
  m.add(drawBiomeItem(id, new Model(), r), at, k);
}

/** Tiers of drooping branches. */
function conifer(m: Model, tiers: number, width: number, step: number, dark: string, light: string, trunk: string): void {
  m.limb([0, 0, 0], [0, 0, 12], 2.1, 1.6, bark(trunk));
  const p = leaves(dark, light, 0.9);
  for (let t = 0; t < tiers; t++) {
    const z = 9 + t * step;
    const w = width * (1 - t / (tiers + 0.5));
    const n = Math.max(5, Math.round(14 - t * 1.1));
    for (let i = 0; i < n; i++) { const a = (i / n) * TAU + t * 0.43; m.ball([Math.cos(a) * w * 0.55, Math.sin(a) * w * 0.55, z], [w * 0.5, w * 0.22, 2.2], p, -0.34, a); }
    m.ball([0, 0, z + 1], [w * 0.45, w * 0.45, 3.6], p);
  }
}

/** Row of logs with their ends showing, lying across the front. */
function logWall(m: Model, x0: number, x1: number, y0: number, y1: number, h: number, paint: Paint): void {
  for (let z = 4; z < h; z += 7) {
    logY(m, y0 - 4, y1 + 4, x0, z, 4, paint);
    logY(m, y0 - 4, y1 + 4, x1, z, 4, paint);
  }
  m.box([x0, y0, 0], [x1, y1, h], (x, y, z) => (z % 7 < 1 ? rgb('#4f331d') : paint(x, y, z)));
}

export function drawBiomeItem(id: SceneryId, m: Model, r: () => number): Model {
  switch (id) {
    // ---------------------------------------------------------------- plants
    case 'fever_tree': {
      const b = bark('#bcb850');
      m.tube([[0, 0, 0], [1, 0.4, 10], [0, 0, 20]], [2.4, 1.8, 1.5], b);
      for (const a of [0.4, 1.9, 3.5, 5.2]) m.tube([[0, 0, 16], [Math.cos(a) * 6, Math.sin(a) * 6, 27], [Math.cos(a) * 13, Math.sin(a) * 13, 36]], [1.3, 1, 0.6], b);
      for (const [x, y, z] of [[10, 4, 37], [-8, 9, 39], [-9, -8, 36], [7, -10, 40], [0, 0, 43]] as const) canopy(m, r, [x, y, z], [8, 8, 3], 11, 3.8, leaves('#6c8a2c', '#cdd765'));
      return m;
    }
    case 'giant_banyan': {
      setDetail(3.4);
      const b = bark('#8a7560');
      m.tube([[0, 0, 0], [1, 0, 30], [0, 0, 78]], [17, 11, 9], b);
      for (let i = 0; i < 9; i++) { const a = (i / 9) * TAU; m.tube([[Math.cos(a) * 30, Math.sin(a) * 30, 0], [Math.cos(a) * 17, Math.sin(a) * 17, 8], [Math.cos(a) * 7, Math.sin(a) * 7, 34]], [2.5, 4, 5], b); }
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * TAU + 0.25;
        const d = 40 + r() * 12;
        m.tube([[0, 0, 62], [Math.cos(a) * d * 0.5, Math.sin(a) * d * 0.5, 84], [Math.cos(a) * d, Math.sin(a) * d, 98]], [6, 4.6, 3], b);
        for (const k of [0.62, 0.98]) m.tube([[Math.cos(a) * d * k, Math.sin(a) * d * k, 94], [Math.cos(a) * d * k * 1.02, Math.sin(a) * d * k * 1.02, 44], [Math.cos(a + 0.06) * d * k, Math.sin(a + 0.06) * d * k, 0]], [1.7, 1.5, 2.4], b);
      }
      canopy(m, r, [0, 0, 112], [57, 57, 18], 62, 18, leaves('#1f5220', '#74b040', 0.5));
      return m;
    }
    case 'banana_plant': {
      const stem: Paint = (x, y, z) => mix(rgb('#8a9a4a'), rgb('#6a5a34'), noise3(x, y, z * 0.3));
      for (const [x, y, h, n, l] of [[0, 0, 20, 9, 18], [8, 7, 11, 6, 11]] as const) {
        m.tube([[x, y, 0], [x, y, h]], [2.6, 1.7], stem);
        for (let i = 0; i < n; i++) {
          const a = (i / n) * TAU + r() * 0.3;
          const len = l * (0.85 + r() * 0.3);
          const up = 0.55 + r() * 0.5;
          const p: Paint = (u, v, w) => mix(rgb('#3f8a2c'), rgb('#a5d552'), noise3(u * 0.5, v * 0.5, w * 0.5) * 0.9 + 0.1);
          for (let k = 1; k <= 16; k++) { const t = k / 16; m.ball([x + Math.cos(a) * len * t, y + Math.sin(a) * len * t, h + len * (up * t - 0.95 * t * t)], [1.5, Math.sin(t * 2.8 + 0.2) * 3.3 + 0.3, 0.6], p, 0, a); }
        }
      }
      for (let i = 0; i < 9; i++) m.ball([3.4 + (i % 3) * 0.9, (i % 2) * 1.6 - 0.8, 17 - i * 0.8], [1, 0.8, 1.9], flat('#f2d23c'));
      return m;
    }
    case 'tree_fern':
      m.tube([[0, 0, 0], [0.8, 0, 13], [0, 0, 27]], [2.3, 1.7, 1.9], (x, y, z) => (noise3(x * 1.4, y * 1.4, z * 1.1) > 0.5 ? rgb('#3c2a1c') : rgb('#6f5236')));
      fronds(m, r, [0, 0, 28], 15, 18, 0.8, '#2c6a2b', '#8cca48');
      fronds(m, r, [0, 0, 29], 7, 11, 0.35, '#3d7d31', '#b2dd62');
      return m;
    case 'bramble_thicket': {
      canopy(m, r, [0, 0, 6], [12, 12, 5], 34, 3.6, leaves('#2c5426', '#7da447'));
      for (let i = 0; i < 9; i++) { const a = r() * TAU; m.tube([[Math.cos(a) * 5, Math.sin(a) * 5, 8], [Math.cos(a) * 11, Math.sin(a) * 11, 14], [Math.cos(a) * 15, Math.sin(a) * 15, 5]], [0.5, 0.5, 0.4], flat('#7a4a3c')); }
      for (let i = 0; i < 26; i++) { const a = r() * TAU; const d = 6 + r() * 8; m.ball([Math.cos(a) * d, Math.sin(a) * d, 9 + r() * 4], 0.95, flat(i % 3 ? '#2a1830' : '#c23a44')); }
      return m;
    }
    case 'scots_pine': {
      const b: Paint = (x, y, z) => mix(rgb(z > 15 ? '#c47a44' : '#7a5a44'), [40, 24, 18], noise3(x * 1.4, y * 1.4, z * 0.5) * 0.45);
      m.tube([[0, 0, 0], [1, 0.6, 18], [0, 0, 41]], [2.6, 1.8, 1.1], b);
      for (const [x, y, z, w] of [[9, 3, 34, 7], [-8, 6, 38, 7], [-3, -10, 33, 6], [5, -6, 43, 6], [0, 3, 48, 7.5]] as const) {
        m.limb([0, 0, z - 9], [x, y, z - 1], 0.9, 0.6, b);
        canopy(m, r, [x, y, z], [w, w, 2.4], 12, 3.3, leaves('#26503f', '#6f9c70'));
      }
      return m;
    }
    case 'douglas_fir':
      conifer(m, 9, 14.5, 5, '#173f27', '#4c8248', '#6b4a34');
      return m;
    case 'golden_larch':
      conifer(m, 8, 12.5, 5, '#a8761c', '#f5cf52', '#6b4f38');
      return m;
    case 'rhododendron': {
      canopy(m, r, [0, 0, 8], [12, 12, 6], 38, 3.8, leaves('#244f2c', '#5f9445'));
      for (let i = 0; i < 34; i++) { const a = r() * TAU; const d = Math.sqrt(r()) * 13; m.ball([Math.cos(a) * d, Math.sin(a) * d, 15 - d * 0.42 + r() * 2], 1.9, flat(['#e0559a', '#f08cc0', '#c23a84'][i % 3])); }
      return m;
    }
    case 'arctic_heath':
      for (const [x, y, w] of [[0, 0, 9], [-9, 6, 6], [8, 7, 6.5], [7, -8, 6], [-6, -9, 5.5]] as const) {
        canopy(m, r, [x, y, 2.5], [w * 0.7, w * 0.7, 2], 12, 3, leaves(x > 0 ? '#8a2f2a' : '#6b7a34', x > 0 ? '#e0684a' : '#c9b64e'));
        m.ball([x - w * 0.6, y + w * 0.3, 0.6], [w * 0.7, w * 0.6, 2.6], snow);
      }
      for (let i = 0; i < 16; i++) { const a = r() * TAU; const d = r() * 11; m.ball([Math.cos(a) * d, Math.sin(a) * d, 5 + r() * 2], 1.1, flat('#f6f2ee')); }
      return m;
    case 'frosted_birch': {
      const b: Paint = (x, y, z) => (noise3(x * 0.9 + 4, y * 0.9, z * 1.1) > 0.68 ? rgb('#5a5a60') : rgb('#f2f3f5'));
      m.tube([[0, 0, 0], [0.8, 0.4, 16], [0, 0, 38]], [1.9, 1.5, 0.8], b);
      for (let i = 0; i < 9; i++) { const a = (i / 9) * TAU * 2.2; const z = 15 + i * 2.4; m.limb([0.4, 0.2, z], [Math.cos(a) * 11, Math.sin(a) * 11, z + 11], 0.8, 0.4, b); }
      canopy(m, r, [0, 0, 34], [11, 11, 11], 42, 3, leaves('#a5bccb', '#ffffff'));
      m.ball([0, 0, 0], [9, 9, 2.6], snow);
      return m;
    }
    case 'date_palm': {
      m.tube([[0, 0, 0], [1, 0, 16], [0, 0, 33]], [2.7, 2.1, 2.2], (x, y, z) => ((z + Math.atan2(y, x) * 1.1 + 20) % 3.4 < 1.1 ? rgb('#5f4630') : rgb('#a5835c')));
      fronds(m, r, [0, 0, 34], 16, 17, 0.72, '#5b7a4a', '#b4c684');
      fronds(m, r, [0, 0, 35], 8, 12, 0.2, '#64854e', '#c2d290');
      for (let k = 0; k < 4; k++) { const a = k * 1.6 + 0.4; for (let i = 0; i < 8; i++) m.ball([Math.cos(a) * (4 + r() * 1.6), Math.sin(a) * (4 + r() * 1.6), 31 - i * 0.9], 1.15, flat(i % 2 ? '#c8742c' : '#9a4a1e')); }
      return m;
    }
    case 'joshua_tree': {
      const b = bark('#8a7358');
      const spikes = (x: number, y: number, z: number, s: number) => {
        for (let i = 0; i < 26; i++) { const a = r() * TAU; const e = r() * 1.5; m.limb([x, y, z], [x + Math.cos(a) * Math.cos(e) * s, y + Math.sin(a) * Math.cos(e) * s, z + Math.sin(e) * s], 0.8, 0.25, flat(i % 2 ? '#7d9a58' : '#a9bd74')); }
      };
      m.tube([[0, 0, 0], [0.6, 0, 9], [0, 0, 17]], [2.8, 2.2, 2], b);
      for (const [x, y, z, x2, y2, z2] of [[8, 3, 25, 11, 2, 34], [-7, 6, 24, -12, 8, 30], [-3, -8, 27, -2, -12, 37], [4, -3, 31, 3, -1, 42]] as const) {
        m.tube([[0, 0, 16], [x, y, z], [x2, y2, z2]], [1.9, 1.6, 1.4], b);
        spikes(x2, y2, z2, 6.4);
      }
      spikes(8, 3, 25, 4);
      return m;
    }
    case 'prickly_pear': {
      const pad: Paint = (x, y, z) => ((x * 2.2 + 90) % 2.6 < 0.5 && (z * 2.2 + 90) % 2.6 < 0.9 ? rgb('#e9e4b4') : mix(rgb('#4f8448'), rgb('#9abf68'), noise3(x * 0.4, y * 0.4, z * 0.4)));
      for (const [x, y, z, s, yaw] of [[0, 0, 5, 5, 0.3], [-5, 5, 4.4, 4.4, 1.2], [5, -6, 4.2, 4.2, -0.5], [1, 2, 13, 4.6, 0.9], [-4, 7, 11.5, 3.8, 0.2], [5, -5, 11, 3.8, 1.1], [3, 5, 19, 3.6, 0], [-2, -1, 20, 3.6, 1.4], [8, -9, 15, 3, 0.4]] as const) {
        m.ball([x, y, z], [1.4, s, s * 1.15], pad, 0, yaw);
        if (z > 10) for (let i = -1; i <= 1; i++) m.ball([x - Math.sin(yaw) * i * 2.2, y + Math.cos(yaw) * i * 2.2, z + s * 1.1], [0.9, 0.9, 1.4], flat(i ? '#e0447a' : '#f5c542'));
      }
      return m;
    }
    case 'prairie_grass':
    case 'wildflowers': {
      const bloom = id === 'wildflowers';
      for (let i = 0; i < (bloom ? 52 : 64); i++) {
        const a = r() * TAU;
        const d = Math.sqrt(r()) * 14;
        const x = Math.cos(a) * d;
        const y = Math.sin(a) * d;
        const h = bloom ? 7 + r() * 6 : 12 + r() * 9;
        const tip: Vec3 = [x + (r() - 0.3) * 4, y + (r() - 0.5) * 4, h];
        m.limb([x, y, 0], tip, 0.6, 0.35, flat(['#7fa63a', '#a5bf52', bloom ? '#5f8f34' : '#c9a24e'][i % 3]));
        if (bloom && i % 2 === 0) m.ball(tip, [1.7, 1.7, 1.1], flat(['#e0402c', '#f6f2ea', '#4f7fe0', '#f5cf3c', '#d86ab8'][(i / 2) % 5]));
        else if (!bloom && i % 2 === 0) m.ball(tip, [0.9, 0.9, 2.3], flat('#c58a52'));
      }
      return m;
    }
    case 'cottonwood': {
      const b = bark('#8a8070');
      m.tube([[0, 0, 0], [0.5, 0, 10], [0, 0, 24]], [3.6, 2.6, 2], b);
      for (const a of [0.5, 2.4, 4.4]) m.limb([0, 0, 15], [Math.cos(a) * 8, Math.sin(a) * 8, 29], 1.5, 0.8, b);
      canopy(m, r, [0, 0, 33], [12.5, 12.5, 14], 54, 5, leaves('#55802c', '#bfd465'));
      for (let i = 0; i < 26; i++) { const a = r() * TAU; m.ball([Math.cos(a) * 12, Math.sin(a) * 12, 26 + r() * 18], 0.7, flat('#ffffff')); }
      return m;
    }
    case 'mangrove': {
      const b = bark('#8a6a50');
      m.tube([[0, 0, 13], [0.6, 0.4, 20], [0, 0, 28]], [2.6, 2, 1.6], b);
      for (let i = 0; i < 13; i++) { const a = (i / 13) * TAU; const d = 9 + r() * 6; m.tube([[0, 0, 15 + r() * 4], [Math.cos(a) * d * 0.7, Math.sin(a) * d * 0.7, 11], [Math.cos(a) * d, Math.sin(a) * d, 0]], [1, 0.8, 0.7], b); }
      for (const a of [0.3, 2.3, 4.2]) m.limb([0, 0, 22], [Math.cos(a) * 9, Math.sin(a) * 9, 31], 1.1, 0.7, b);
      canopy(m, r, [0, 0, 34], [15.5, 15.5, 6], 50, 4.6, leaves('#2c6430', '#8cb848'));
      return m;
    }
    case 'bald_cypress': {
      const b = bark('#94785e');
      m.tube([[0, 0, 0], [0, 0, 8], [0, 0, 26], [0, 0, 46]], [6.4, 3.2, 2.2, 1.1], b);
      for (let i = 0; i < 7; i++) { const a = (i / 7) * TAU; m.tube([[Math.cos(a) * 9, Math.sin(a) * 9, 0], [Math.cos(a) * 4, Math.sin(a) * 4, 5]], [1.1, 2], b); m.limb([Math.cos(a + 0.4) * 13, Math.sin(a + 0.4) * 13, 0], [Math.cos(a + 0.4) * 13, Math.sin(a + 0.4) * 13, 3.6], 1.1, 0.6, b); }
      const p = leaves('#4a6f38', '#a3ba66');
      for (let t = 0; t < 6; t++) for (let i = 0; i < 6; i++) {
        const a = (i / 6) * TAU + t * 0.5;
        const l = 13 - t * 1.6;
        const z = 22 + t * 5;
        m.limb([0, 0, z], [Math.cos(a) * l, Math.sin(a) * l, z + 2], 0.8, 0.5, b);
        canopy(m, r, [Math.cos(a) * l * 0.8, Math.sin(a) * l * 0.8, z + 3], [3.4, 3.4, 1.4], 3, 3, p);
        if ((i + t) % 2 === 0) m.limb([Math.cos(a) * l, Math.sin(a) * l, z + 1], [Math.cos(a) * l, Math.sin(a) * l, z - 6 - r() * 4], 0.9, 0.3, flat('#a9b09c'));
      }
      return m;
    }
    case 'papyrus':
      for (let i = 0; i < 17; i++) {
        const a = r() * TAU;
        const d = Math.sqrt(r()) * 9;
        const h = 17 + r() * 11;
        const top: Vec3 = [Math.cos(a) * d * 1.5, Math.sin(a) * d * 1.5, h];
        m.limb([Math.cos(a) * d, Math.sin(a) * d, 0], top, 0.7, 0.5, flat('#6f9c3e'));
        for (let k = 0; k < 11; k++) { const t = (k / 11) * TAU; m.limb(top, [top[0] + Math.cos(t) * 4.2, top[1] + Math.sin(t) * 4.2, h + 2.4 - (k % 3)], 0.4, 0.3, flat(k % 2 ? '#8fbf48' : '#c4dc74')); }
      }
      return m;

    // ---------------------------------------------------------------- rocks
    case 'pride_kopje':
      crags(m, r, stone('#c49b66'), [[-22, -12, 34, 92], [-30, 32, 26, 62], [14, 20, 28, 58], [12, -36, 24, 50], [42, -4, 18, 30]]);
      boulders(m, r, stone('#bb935f'), [[46, 32, 17, 24], [46, -38, 14, 20], [-16, 56, 12, 20], [4, 2, 16, 74], [-50, -40, 13, 22]]);
      tufts(m, r, [[56, 14], [56, -20], [26, 56], [-4, -60], [30, -58]], 9, 15, '#d9b85a', '#b08c3c');
      return m;
    case 'mossy_boulders':
      boulders(m, r, stone('#8a8d86', '#6a9a38'), [[-10, -6, 27, 46], [18, 20, 19, 30], [20, -22, 15, 22], [-24, 26, 16, 24]]);
      for (const [x, y] of [[36, 0], [2, 36], [-32, -30]] as const) fronds(m, r, [x, y, 3], 9, 13, 0.7, '#2f6b28', '#8cc046');
      return m;
    case 'granite_dome': {
      const p: Paint = (x, y, z) => (Math.abs(noise3(x * 0.06, y * 0.06, z * 0.16) - 0.5) < 0.014 ? rgb('#5a5c62') : mix(rgb('#c2bfba'), rgb('#85868c'), noise3(x * 0.5, y * 0.5, z * 0.5) * 0.5 + noise3(x * 0.06, y * 0.06, z * 0.08) * 0.6));
      m.ball([-6, -10, 0], [36, 50, 56], p);
      m.ball([6, 34, 0], [30, 30, 36], p);
      boulders(m, r, p, [[32, -44, 11, 16], [34, 14, 9, 12]]);
      tufts(m, r, [[38, -16], [34, 44]], 8, 12, '#6f9c3e', '#a5bf52');
      return m;
    }
    case 'salmon_falls': {
      const p = stone('#8f8a80', '#5d7a3a');
      const pal = water('#3f8fb4', '#a5e0f2');
      for (const [x0, x1, h] of [[-42, -14, 50], [-14, 10, 31], [10, 30, 14]] as const) {
        crags(m, r, p, [[x0 + 12, -46, 19, h + 12], [x0 + 12, 46, 19, h + 10]]);
        m.box([x0, -36, 0], [x1, 36, h - 3], p);
        m.box([x0, -28, h - 3], [x1 + 2, 28, h], pal);
        m.box([x1, -26, Math.max(0, h - 20)], [x1 + 2.6, 26, h], foam);
      }
      m.ball([32, 0, 0], [13, 42, 3.4], pal);
      for (let i = 0; i < 16; i++) m.ball([32 + r() * 4, (r() - 0.5) * 48, 3 + r() * 3], 2.6 + r() * 2, flat('#ffffff'));
      for (const [y, x, z] of [[-10, 14, 24], [12, -10, 44]] as const) { m.ball([x + 2, y, z], [6.5, 2, 2.6], (_x, _y, zz) => (zz > z ? rgb('#8a5a50') : rgb('#f08a72')), -0.7); m.ball([x - 4, y, z - 5], [1, 0.6, 3], flat('#8a5a50')); }
      return m;
    }
    case 'mountain_peak': {
      const p: Paint = (x, y, z) => (z > 74 + noise3(x * 0.09, y * 0.09, 2) * 46 ? snow(x, y, z) : mix(rgb('#a0a4aa'), rgb('#565b64'), noise3(x * 0.12, y * 0.12, z * 0.07) * 0.9 + (noise3(x * 0.5, y * 0.5, z * 0.5) - 0.5) * 0.4));
      m.cut([-60, -56, 0], [46, 52, 152], [[[0.86, 0.1, 0.5], 62], [[-0.8, 0.3, 0.52], 84], [[0.2, 0.86, 0.46], 66], [[0.1, -0.86, 0.5], 76], [[0.62, 0.62, 0.48], 68], [[0.6, -0.6, 0.52], 78], [[-0.5, -0.7, 0.5], 84]], p);
      m.cut([-20, -4, 0], [62, 64, 88], [[[0.84, 0, 0.54], 66], [[-0.7, 0.2, 0.68], 46], [[0.1, 0.84, 0.54], 66], [[0, -0.8, 0.6], 34], [[0.6, 0.6, 0.53], 70]], p);
      m.cut([0, -62, 0], [62, 0, 62], [[[0.84, 0, 0.54], 62], [[-0.7, 0, 0.7], 22], [[0.1, 0.8, 0.6], 18], [[0, -0.84, 0.54], 62], [[0.6, -0.6, 0.53], 66]], p);
      boulders(m, r, stone('#8a8f94', '#6a8a48'), [[56, 4, 9, 12], [50, 58, 9, 11], [56, -52, 8, 10]]);
      return m;
    }
    case 'glacier_wall':
      for (const [y, w, h, x] of [[-54, 15, 72, -6], [-30, 16, 88, -12], [-4, 16, 80, -4], [22, 15, 94, -12], [48, 18, 68, -6]] as const)
        m.cut([x - 32, y - w, 0], [x + 32, y + w, h], [[[1, 0.16, 0.2], x + 26 + h * 0.13], [[0.5, 0.1, 0.86], x * 0.5 + 0.86 * h + 6], [[-0.3, 0.9, 0.24], y * 0.9 - x * 0.3 + w + h * 0.16], [[-0.3, -0.9, 0.24], -y * 0.9 - x * 0.3 + w + h * 0.16]], ice);
      crags(m, r, ice, [[32, -40, 11, 30], [34, 4, 9, 22], [32, 40, 12, 34]]);
      m.ball([14, 0, 0], [30, 64, 6], snow);
      return m;
    case 'snow_drift':
      m.ball([-3, -3, 0], [18, 17, 15], snow);
      m.ball([6, 9, 0], [14, 13, 10], snow);
      m.ball([9, -9, 0], [11, 12, 7], snow);
      return m;
    case 'desert_mesa': {
      const p: Paint = (x, y, z) => mix(rgb(['#c8693c', '#e09a5c', '#a84e30', '#d98450'][Math.floor((z + noise3(x * 0.04, y * 0.04, 1) * 9) / 8) % 4]), rgb('#6e3422'), noise3(x * 0.3, y * 0.3, z * 0.12) * 0.45);
      m.column([-8, -6, 0], 54, 26, p, 11, 42);
      m.column([-10, -8, 26], 39, 72, p, 9, 35);
      m.column([38, 40, 0], 22, 16, p, 8, 15);
      m.column([38, 40, 16], 11, 48, p, 7, 8);
      m.column([38, 40, 62], 13, 7, p, 7, 11);
      boulders(m, r, p, [[50, -6, 10, 14], [40, -46, 12, 16], [2, 56, 9, 12]]);
      return m;
    }
    case 'glacial_erratic':
      crags(m, r, (x, y, z) => (noise3(x * 0.2, y * 0.2, z * 0.2) > 0.7 ? rgb('#c0c48a') : stone('#a3a19c')(x, y, z)), [[-3, 0, 34, 60]]);
      boulders(m, r, stone('#98968f'), [[30, 22, 9, 12], [32, -20, 7, 9]]);
      tufts(m, r, [[34, 4], [10, 36], [-30, 28], [8, -36]], 10, 15, '#a5bf52', '#c9a24e');
      return m;
    case 'amber_rock':
      boulders(m, r, stone('#4c4442'), [[-3, 0, 17, 22], [12, 9, 8, 10]]);
      for (const [x, y, h, lx, ly] of [[2, -2, 46, 4, -3], [-7, 7, 36, -7, 6], [9, 6, 32, 8, 5], [-3, -11, 28, -2, -7]] as const)
        m.limb([x, y, 8], [x + lx, y + ly, h], 5, 1.6, (u, v, z) => (noise3(u * 0.7, v * 0.7, z * 0.7) > 0.74 ? rgb('#5a3210') : mix(rgb('#d9801c'), rgb('#ffdf7a'), noise3(u * 0.3, v * 0.3, z * 0.16) + 0.1)));
      return m;

    // ---------------------------------------------------------------- shelters
    case 'savannah_boma': {
      const mud: Paint = (x, y, z) => { const a = Math.atan2(y, x) + Math.PI; return z > 30 && z < 38 ? ((a * 9) % 1 < 0.5 ? rgb('#7f3a24') : rgb('#f1e2bd')) : mix(rgb('#c88f58'), rgb('#96623a'), noise3(x * 0.14, y * 0.14, z * 0.1)); };
      const thatch: Paint = (x, y, z) => ((z + 100) % 12 < 1.4 ? rgb('#7d5c28') : mix(rgb('#a07c36'), rgb('#e6c87c'), noise3(Math.atan2(y, x) * 26, z * 0.14, 5)));
      m.column([-4, 0, 0], 50, 46, mud, 20);
      m.column([-4, 0, 42], 64, 60, thatch, 20, 6);
      m.column([-4, 0, 100], 9, 12, thatch, 12, 3);
      m.box([38, -17, 0], [46.8, 17, 41], DARK);
      for (const y of [-20, 17]) m.box([40, y, 0], [49, y + 3.4, 44], flat('#6b4a2c'));
      for (const y of [-52, -27, 27, 52]) m.limb([Math.sqrt(60 * 60 - y * y) - 4, y, 0], [Math.sqrt(60 * 60 - y * y) - 4, y, 48], 2.3, 2, bark('#7a5636'));
      m.ball([56, 0, 1], [9, 15, 3], straw);
      return m;
    }
    case 'jungle_temple': {
      const p = blocks('#a8a68e', '#5f6450', 8, true);
      m.box([-64, -64, 0], [50, 64, 20], p);
      m.box([-58, -50, 20], [34, 50, 54], p);
      m.box([-52, -38, 54], [18, 38, 74], p);
      m.box([-44, -24, 74], [2, 24, 92], p);
      m.box([-46, -27, 92], [4, 27, 97], p);
      for (let i = 0; i < 5; i++) m.box([50, -20, 0], [64 - i * 2.8, 20, 4 * (i + 1)], p);
      m.box([33, -17, 20], [34.8, 17, 50], DARK);
      for (const y of [-26, 20]) { m.box([34, y, 20], [42, y + 6, 54], p); m.box([33, y - 2, 52], [44, y + 8, 58], p); }
      m.box([33, -28, 50], [42, 28, 55], p);
      for (const [x, y, h] of [[42, -54, 48], [42, 54, 30], [-56, 54, 44]] as const) { m.column([x, y, 18], 6.5, h - 18 + 10, p, 10); m.box([x - 8, y - 8, h + 8], [x + 8, y + 8, h + 13], p); }
      const vine = leaves('#2f6b28', '#7fb844');
      for (const [x, y, z, l] of [[36, 36, 54, 30], [35, 44, 54, 24], [20, -33, 74, 18], [51, 40, 20, 16], [51, -40, 20, 14], [4, 15, 96, 20]] as const) m.tube([[x, y, z], [x + 1.5, y + 1, z - l * 0.5], [x + 1, y - 1, z - l]], [3, 2.4, 1], vine);
      for (const [x, y, z] of [[-20, 46, 54], [-34, -30, 74], [10, 58, 20], [-56, -56, 20]] as const) { setDetail(1); fronds(m, r, [x, y, z], 9, 16, 0.8, '#2f6b28', '#8cc046'); }
      return m;
    }
    case 'hollow_oak': {
      const b = bark('#7b5c3e');
      m.tube([[-6, 0, 0], [-7, 0, 22], [-8, 2, 52]], [34, 27, 23], b);
      for (let i = 0; i < 8; i++) { const a = (i / 8) * TAU + 0.4; if (Math.cos(a) > 0.92) continue; m.tube([[-6 + Math.cos(a) * 41, Math.sin(a) * 41, 0], [-6 + Math.cos(a) * 26, Math.sin(a) * 26, 12]], [4, 9], b); }
      m.ball([21, 0, 12], [6, 13, 21], DARK);
      for (let i = 0; i <= 12; i++) { const a = (i / 12) * Math.PI; m.ball([23, Math.cos(a) * 15, 8 + Math.sin(a) * 27], [4, 3.6, 3.6], b); }
      for (const [x, y, z] of [[10, 26, 82], [-34, 20, 84], [-26, -26, 86], [12, -22, 78]] as const) m.limb([-8, 2, 54], [x, y, z], 9, 4, b);
      setDetail(2.4);
      canopy(m, r, [-8, 0, 98], [36, 36, 17], 46, 13, leaves('#3a6624', '#98bf48', 0.5));
      return m;
    }
    case 'log_cabin': {
      const log: Paint = (x, y, z) => mix(rgb('#b57d48'), rgb('#754a28'), noise3(x * 0.5, y * 0.12, z * 0.6));
      logWall(m, -36, 26, -58, 58, 42, log);
      m.roof([-44, -66, 42], [36, 66, 78], 'y', shingles('#5f7048', '#414f32'));
      for (const y of [-62, 59]) m.cut([-36, y, 42], [26, y + 3, 74], [[[0.72, 0, 0.7], 50], [[-0.72, 0, 0.7], 57]], planks('#a06c3e', '#6b4526', 5, 'x'));
      m.box([30, -18, 0], [31, 18, 38], DARK);
      for (const y of [-21, 18]) m.box([30, y, 0], [33, y + 3, 41], flat('#5a3a20'));
      m.box([30, -21, 38], [33, 21, 41], flat('#5a3a20'));
      for (const y of [-48, 32]) { m.box([30, y, 16], [31.6, y + 16, 32], flat('#5a3a20')); m.box([31, y + 2, 18], [32, y + 14, 30], flat('#f2cf78')); }
      m.box([-24, 40, 40], [-8, 56, 92], blocks('#a39d92', '#625d55', 6));
      m.ball([40, 46, 4], [6, 10, 5], straw);
      return m;
    }
    case 'mountain_cave': {
      const rock = stone('#8f949a', '#6a8a48');
      const p: Paint = (x, y, z) => (z > 58 + noise3(x * 0.12, y * 0.12, 2) * 22 ? snow(x, y, z) : rock(x, y, z));
      crags(m, r, p, [[-18, -46, 24, 78], [-22, 46, 24, 70], [-26, 2, 26, 98], [14, -56, 13, 40], [12, 56, 13, 46]]);
      den(m, r, p, 1.08);
      return m;
    }
    case 'ice_cave': {
      const brick: Paint = (x, y, z) => { const row = Math.floor(z / 10); const a = (Math.atan2(y, x + 8) + Math.PI) * 5 + (row % 2) * 0.5; return z % 10 < 1 || a % 1 < 0.06 ? rgb('#8fbdd6') : mix(rgb('#dcecf5'), rgb('#ffffff'), noise3(x * 0.14, y * 0.14, z * 0.14)); };
      m.ball([-8, 0, 0], [54, 58, 76], brick);
      m.cut([30, -26, 0], [60, 26, 50], [0, 1, 2, 3, 4, 5, 6].map((i) => { const a = (i / 6) * Math.PI; return [[0, Math.cos(a), Math.sin(a)] as Vec3, 24 + Math.sin(a) * 20] as const; }), brick);
      m.ball([60, 0, 11], [1.4, 16, 25], flat('#1f3444'));
      for (const [x, y, w] of [[50, 40, 14], [48, -42, 16], [-40, 50, 14]] as const) m.ball([x, y, 0], [w, w, w * 0.6], snow);
      return m;
    }
    case 'adobe_house': {
      const clay: Paint = (x, y, z) => mix(rgb('#dca06a'), rgb('#b87646'), noise3(x * 0.08, y * 0.08, z * 0.08));
      m.box([-42, -62, 0], [30, 30, 46], clay);
      m.box([-42, 30, 0], [22, 62, 34], clay);
      m.box([-42, -50, 46], [8, 4, 74], clay);
      for (const [x1, y0, y1, z] of [[30, -62, 30, 46], [22, 30, 62, 34], [8, -50, 4, 74]] as const) { m.box([x1 - 3, y0, z], [x1, y1, z + 4], clay); for (let y = y0 + 7; y < y1 - 3; y += 11) m.limb([x1 - 2, y, z - 6], [x1 + 6, y, z - 6], 1.8, 1.8, flat('#6b4526')); }
      m.box([30, -34, 0], [30.8, 2, 36], DARK);
      m.box([30, -37, 36], [33, 5, 39.5], flat('#6b4526'));
      for (const [x, y, z] of [[30, 14, 20], [8, -26, 54], [22, 44, 14]] as const) { m.box([x, y - 5, z], [x + 0.8, y + 5, z + 11], flat('#2f8f94')); }
      m.limb([36, 22, 0], [32, 22, 50], 1.3, 1.3, flat('#7a5434'));
      m.limb([36, 30, 0], [32, 30, 50], 1.3, 1.3, flat('#7a5434'));
      for (let z = 7; z < 48; z += 8) m.limb([36 - z * 0.08, 22, z], [36 - z * 0.08, 30, z], 0.9, 0.9, flat('#7a5434'));
      m.ball([38, -50, 8], [7, 7, 8.5], flat('#a8502c'));
      m.ball([38, -50, 16], [4, 4, 1.6], DARK);
      return m;
    }
    case 'sod_house': {
      m.ball([-10, 0, 0], [34, 43, 46], turf);
      m.ball([-20, 20, 0], [24, 23, 40], turf);
      m.box([-6, -30, 0], [23, 30, 32], planks('#a8754a', '#6f4a2c', 6));
      m.slope(-14, 30, -35, 35, 44, 34, 5, turf);
      m.box([23, -15, 0], [23.8, 15, 29], DARK);
      for (const y of [-18, 15]) m.box([23, y, 0], [26, y + 3, 33], flat('#6b4526'));
      for (let i = 0; i < 20; i++) m.ball([-30 + r() * 34, (r() - 0.5) * 50, 41 + r() * 3], 1.5, flat(['#f6f2ea', '#f5cf3c', '#e0402c'][i % 3]));
      tufts(m, r, [[30, 30], [30, -30]], 8, 11, '#7fa63a', '#a5bf52');
      return m;
    }
    case 'beaver_lodge': {
      m.ball([-4, 0, 0], [37, 40, 36], (x, y, z) => mix(rgb('#6a4a30'), rgb('#4a3222'), noise3(x * 0.3, y * 0.3, z * 0.3)));
      for (let i = 0; i < 95; i++) {
        const a = r() * TAU;
        const e = r() * 1.25;
        const x = -4 + Math.cos(a) * Math.cos(e) * 37;
        const y = Math.sin(a) * Math.cos(e) * 40;
        const z = Math.sin(e) * 36;
        const t = r() * TAU;
        m.limb([x - Math.cos(t) * 9, y - Math.sin(t) * 9, Math.max(1, z - 3)], [x + Math.cos(t) * 9, y + Math.sin(t) * 9, z + 3], 1.5, 1.1, flat(['#b98f5c', '#8a6a45', '#d6b88a', '#6f5236'][i % 4]));
      }
      m.ball([33, 0, 5], [5, 12, 13], DARK);
      tufts(m, r, [[30, 30], [26, -32]], 9, 18, '#7d9a40', '#a3b958');
      return m;
    }
    case 'great_dino_cave': {
      const p = stone('#7d6a55', '#5d7a35');
      crags(m, r, p, [[-26, -64, 26, 92], [-26, 62, 27, 84], [-38, 0, 28, 112], [22, -74, 15, 48], [20, 76, 14, 52]]);
      den(m, r, p, 1.62);
      const bone = flat('#e9dfc4');
      m.pair((s) => m.tube([[62, s * 42, 0], [64, s * 40, 38], [58, s * 22, 64], [54, s * 4, 70]], [5, 4.6, 3.4, 1.8], bone));
      for (const [x, y, z] of [[-34, 2, 108], [-20, -62, 88], [-20, 60, 80], [26, -76, 46]] as const) fronds(m, r, [x, y, z], 9, 22, 0.7, '#2c6a2b', '#93cc4e');
      return m;
    }
    case 'animal_house': {
      const wall = planks('#e9dcc0', '#c2ad86', 9);
      m.box([-62, -86, 0], [40, 86, 50], wall);
      m.box([-63, -87, 0], [41, 87, 9], stone('#8f8a80'));
      m.roof([-68, -92, 50], [48, 92, 80], 'y', shingles('#4b8a5a', '#33633f'), 30);
      for (const y of [-58, -19, 20]) m.cut([4, y, 52], [42, y + 38, 84], [[[0.459, 0, 0.888], 68], [[-0.459, 0, -0.888], -60]], (_x, yy, z) => ((yy + 200) % 12 < 1.2 || z % 9 < 1 ? rgb('#eef4f2') : rgb('#8fc8e0')));
      for (const y of [-52, 0, 52]) {
        m.box([41, y - 17, 0], [42, y + 17, 42], DARK);
        for (const s of [-20, 17]) m.box([41, y + s, 0], [44.5, y + s + 3, 45], flat('#4f7a58'));
        m.box([41, y - 20, 42], [44.5, y + 20, 46], flat('#4f7a58'));
      }
      for (const y of [-26, 26]) { m.column([46, y, 0], 2.6, 47, flat('#f4ecd8'), 10); m.ball([48, y, 30], 3, flat('#ffd978')); }
      m.ball([54, 0, 2], [8, 20, 3.4], straw);
      return m;
    }

    // ---------------------------------------------------------------- toys
    case 'fallen_acacia': {
      const b = bark('#c4ad8c');
      m.tube([[0, 58, 0], [0, 34, 22], [-2, -4, 42], [0, -44, 54]], [9, 7.5, 6, 3.6], b);
      for (const [y, z, x2, y2, z2] of [[30, 24, 15, 20, 50], [6, 37, -14, -12, 66], [-14, 45, 14, -38, 72], [-30, 50, -10, -52, 76], [-2, 40, 12, 6, 62]] as const) m.tube([[0, y, z], [x2 * 0.7, (y + y2) / 2, (z + z2) / 2], [x2, y2, z2]], [3.4, 2.5, 1.1], b);
      m.limb([-2, -10, 0], [-2, -8, 40], 3.4, 3, b);
      for (let i = 0; i < 6; i++) { const a = i * 1.05; m.limb([0, 58, 5], [Math.cos(a) * 14, 60 + Math.sin(a) * 6, 2 + r() * 10], 2.6, 1, b); }
      return m;
    }
    case 'rope_bridge': {
      const post = bark('#8a6038');
      const rope = flat('#dcc794');
      const sag = (y: number) => 34 + (y / 46) ** 2 * 14;
      m.pair((s) => {
        for (const x of [-13, 13]) m.limb([x, s * 46, 0], [x, s * 46, 74], 3, 2.7, post);
        m.box([-16, s > 0 ? 42 : -64, 44], [16, s > 0 ? 64 : -42, 48], planks('#c8965c', '#8a5c32', 5));
        for (const x of [-13, 13]) m.limb([x, s * 62, 0], [x, s * 62, 46], 2.6, 2.4, post);
        m.roof([-19, s > 0 ? 38 : -66, 72], [19, s > 0 ? 66 : -38, 86], 'y', leaves('#7d6a2c', '#d9b85a', 0.5));
      });
      for (let y = -42; y <= 42; y += 6) m.box([-12, y - 2.2, sag(y) - 1], [12, y + 2.2, sag(y) + 1.4], flat(y % 12 ? '#b98a52' : '#d0a26a'));
      for (const x of [-12, 12]) for (let y = -44; y < 44; y += 6) { m.limb([x, y, sag(y) + 20], [x, y + 6, sag(y + 6) + 20], 0.9, 0.9, rope); m.limb([x, y, sag(y)], [x, y, sag(y) + 20], 0.5, 0.5, rope); }
      return m;
    }
    case 'treehouse': {
      const b = bark('#7b5838');
      const deck = planks('#c8965c', '#8a5c32', 5);
      m.tube([[-10, 0, 0], [-9, 1, 40], [-12, 0, 92]], [11, 8, 5], b);
      m.box([-36, -34, 44], [24, 34, 48], deck);
      m.box([-30, -26, 48], [6, 26, 74], planks('#b5824c', '#7a5230', 5));
      m.roof([-36, -32, 72], [12, 32, 94], 'y', shingles('#7b8a58', '#5c6b40'));
      m.box([6, -9, 48], [6.8, 9, 68], DARK);
      for (const [x, y] of [[20, -30], [20, 30], [-32, -30], [-32, 30]] as const) m.limb([x, y, 0], [x, y, 46], 2.6, 2.4, b);
      m.slope(20, 45, -30, -12, 47, 3, 2.6, deck);
      for (const y of [-33, 33]) for (let x = -32; x <= 22; x += 9) m.limb([x, y, 48], [x, y, 58], 0.9, 0.9, flat('#dcc794'));
      setDetail(2);
      for (const [x, y, z] of [[-14, 16, 104], [-22, -14, 106], [0, 0, 112], [-38, 4, 92]] as const) canopy(m, r, [x, y, z], [20, 20, 10], 14, 11, leaves('#2f5a1d', '#86b23c', 0.5));
      return m;
    }
    case 'great_stump': {
      const b = bark('#7b5c3e');
      m.column([-6, 0, 0], 33, 46, b, 16, 27);
      m.ball([-6, 0, 45], [27, 27, 2.6], (x, y) => (Math.hypot(x + 6, y) % 5 < 1.2 ? rgb('#a8794a') : rgb('#e0bd85')));
      for (let i = 0; i < 9; i++) { const a = (i / 9) * TAU; m.tube([[-6 + Math.cos(a) * 41, Math.sin(a) * 41, 0], [-6 + Math.cos(a) * 29, Math.sin(a) * 29, 12]], [3.4, 8], b); }
      for (const [a, z] of [[-0.9, 11], [-0.3, 22], [0.35, 33]] as const) m.ball([-6 + Math.cos(a) * 32, Math.sin(a) * 32, z], [12, 12, 3.2], flat('#cfa36c'));
      for (const [x, y, h] of [[30, 26, 11], [36, 19, 7], [25, 33, 8]] as const) { m.limb([x, y, 0], [x, y, h], 1.8, 1.5, flat('#f2e8d2')); m.ball([x, y, h], [6, 6, 4], (u, v, w) => (noise3(u * 0.7, v * 0.7, w * 0.7) > 0.68 ? rgb('#fff6ea') : rgb('#d23c2c'))); }
      return m;
    }
    case 'fallen_oak': {
      const wood: Paint = (x, y, z) => (noise3(x * 0.16, y * 0.08, 2) + z * 0.012 > 0.82 ? rgb('#6f9a38') : mix(rgb('#8f6a44'), rgb('#4f351f'), noise3(x * 0.8, y * 0.14, z * 0.8)));
      logY(m, -58, 44, 0, 15, 16, wood);
      m.ball([0, -58.5, 15], [12, 1.4, 12], DARK);
      for (let i = 0; i < 10; i++) { const a = (i / 10) * TAU; m.limb([0, 44, 15], [Math.cos(a) * 20, 52 + r() * 10, Math.max(2, 17 + Math.sin(a) * 24)], 4.4, 1.3, wood); }
      m.tube([[4, -16, 28], [8, -24, 44], [16, -30, 52]], [4.4, 3.2, 1.6], wood);
      m.tube([[-4, 14, 28], [-10, 20, 42]], [3.8, 1.8], wood);
      fronds(m, r, [16, 24, 2], 8, 12, 0.6, '#3d7d31', '#a9d95c');
      for (const y of [-34, -28, -38]) m.ball([15, y, 20 + (y % 5)], [5, 4, 1.6], flat('#e0a24a'));
      return m;
    }
    case 'log_pile': {
      const wood: Paint = (x, y, z) => mix(rgb('#a87a4c'), rgb('#6b4526'), noise3(x * 0.8, y * 0.14, z * 0.8));
      for (const [x, z] of [[-13, 8], [1, 8], [14, 8], [-6, 20], [8, 20], [1, 32]] as const) {
        const e = r() * 5;
        logY(m, -38 + e, 36 + e, x, z, 7.4, wood);
        for (const y of [36.4 + e, -38.4 + e]) m.ball([x, y, z], [6.2, 0.9, 6.2], (u, _v, w) => (Math.hypot(u - x, w - z) % 2.6 < 0.8 ? rgb('#b08250') : rgb('#e6c48e')));
      }
      return m;
    }
    case 'cliff_steps': {
      const p = stone('#9a9ea4', '#6a8a48');
      for (const [y, w, h, x] of [[-50, 16, 20, 4], [-26, 17, 38, -4], [2, 18, 58, -8], [30, 17, 78, -14], [52, 14, 50, -6]] as const) {
        m.cut([x - 30, y - w, 0], [x + 30, y + w, h], [[[1, 0.1, 0.1], x + 26 + h * 0.08], [[0.1, 1, 0.12], y + w + x * 0.1 + h * 0.04], [[0.1, -1, 0.12], w - y + x * 0.1 + h * 0.04], [[-1, 0, 0.2], 28 - x + h * 0.1]], p);
        m.cut([x - 12, y - w - 4, h - 5], [x + 34, y + w + 4, h], [[[1, 0.3, 0], x + 30 + y * 0.3], [[1, -0.3, 0], x + 30 - y * 0.3]], p);
      }
      boulders(m, r, p, [[36, -24, 9, 13], [36, 40, 8, 11]]);
      return m;
    }
    case 'ice_slide': {
      m.cut([-40, -62, 0], [6, -18, 70], [[[0.16, 0, 1], 68], [[-1, 0, 0.16], 46]], ice);
      for (let i = 0; i < 6; i++) m.box([6, -58, 0], [40 - i * 5.6, -24, 10 * (i + 1)], (x, y, z) => (z % 10 > 8.6 ? rgb('#ffffff') : ice(x, y, z)));
      const run = (y: number) => Math.max(4, 64 - (y + 18) * 0.9 + Math.sin((y + 18) * 0.11) * 4);
      for (let y = -20; y < 62; y += 2) { const z = run(y); m.box([-36, y, 0], [0, y + 2.2, z], ice); for (const x of [-38, 0]) m.box([x, y, 0], [x + 4, y + 2.2, z + 6], snow); }
      m.ball([-18, 60, 0], [20, 7, 5], snow);
      for (const [x, y] of [[26, 20], [18, 44]] as const) m.ball([x, y, 0], [16, 14, 9], snow);
      for (const y of [-60, -22]) m.limb([-36, y, 68], [-36, y, 84], 1.3, 1.3, flat('#d2452f'));
      m.limb([-36, -60, 83], [-36, -22, 83], 1.1, 1.1, flat('#d2452f'));
      return m;
    }
    case 'dust_bath': {
      const sand: Paint = (x, y) => mix(rgb('#d9b27a'), rgb('#f3dcae'), noise3(x * 0.14, y * 0.3, 1));
      m.ball([0, 0, -2], [42, 42, 5], sand);
      m.ball([-4, 4, 0.4], [29, 27, 3.4], (x, y) => (Math.hypot(x + 4, y - 4) % 7 < 1.1 ? rgb('#c79c62') : rgb('#eccf98')));
      for (let i = 0; i < 20; i++) { const a = (i / 20) * TAU; m.ball([Math.cos(a) * 37, Math.sin(a) * 37, 1.6], [6, 6, 2.6 + r() * 2.4], i % 4 ? sand : stone('#b9925f')); }
      return m;
    }
    case 'hay_bales': {
      const bale = (x0: number, y0: number, z0: number, l: number) => { m.box([x0, y0, z0], [x0 + 19, y0 + l, z0 + 16], straw); for (const t of [0.28, 0.72]) m.box([x0 - 0.4, y0 + l * t, z0], [x0 + 19.4, y0 + l * t + 1.2, z0 + 16.4], flat('#a5562c')); };
      bale(-20, -42, 0, 29); bale(0, -40, 0, 29); bale(-20, -11, 0, 29); bale(0, -9, 0, 28);
      bale(-12, -30, 16, 29); bale(-12, -1, 16, 20);
      bale(-9, -24, 32, 27);
      logY(m, 20, 40, 0, 15, 15, straw);
      m.ball([0, 40.4, 15], [13.6, 1, 13.6], (x, _y, z) => (Math.hypot(x, z - 15) % 3.6 < 1 ? rgb('#a88436') : rgb('#e6c87c')));
      return m;
    }
    case 'driftwood': {
      const b = bark('#c9c0b0');
      m.tube([[6, 40, 4], [2, 16, 9], [-4, -12, 11], [-2, -40, 6]], [3, 5.6, 6.4, 3], b);
      for (const [y, x2, y2, z2] of [[18, 15, 30, 25], [2, -15, 12, 30], [-16, 12, -28, 29], [-26, -12, -40, 22], [-6, 14, 2, 20]] as const) m.tube([[-1, y, 10], [x2 * 0.6, (y + y2) / 2, 16], [x2, y2, z2]], [3, 2.2, 0.9], b);
      boulders(m, r, stone('#a3a19c'), [[15, -14, 5, 7], [-14, 32, 5, 6]]);
      return m;
    }
    case 'rib_cage': {
      const bone: Paint = (x, y, z) => mix(rgb('#f2e8cc'), rgb('#bda77c'), noise3(x * 0.2, y * 0.2, z * 0.2) * 0.8);
      const spine = (y: number) => 72 - ((y - 4) / 60) ** 2 * 40;
      for (let y = -64; y <= 60; y += 5) { m.ball([0, y, spine(y)], [4.4, 3, 4.4], bone); m.limb([0, y, spine(y)], [0, y + 1.5, spine(y) + 9], 1.5, 0.8, bone); }
      for (let i = 0; i < 7; i++) { const y = -36 + i * 12.5; const w = 34 - Math.abs(i - 3) * 2.8; m.pair((s) => m.tube([[0, y, spine(y)], [s * w * 0.72, y + 1, spine(y) * 0.86], [s * w, y + 2, 32], [s * w * 0.8, y + 3, 0]], [3, 3, 2.7, 1.9], bone)); }
      m.ball([0, 58, 20], [11, 13, 10], bone);
      m.ball([0, 68, 13], [7.5, 8, 6], bone);
      m.limb([0, 50, 44], [0, 58, 24], 4, 4, bone);
      m.pair((s) => m.ball([s * 8.4, 60, 23], [3.2, 3.6, 3.4], DARK));
      for (let i = -2; i <= 2; i++) m.limb([i * 2.6, 73, 10], [i * 2.6, 74, 4], 1.1, 0.5, flat('#ffffff'));
      return m;
    }
    case 'egg_nest': {
      for (let i = 0; i < 120; i++) {
        const a = r() * TAU;
        const d = 29 + r() * 11;
        const t = a + Math.PI / 2 + (r() - 0.5) * 0.9;
        const z = 2 + r() * 15;
        m.limb([Math.cos(a) * d - Math.cos(t) * 9, Math.sin(a) * d - Math.sin(t) * 9, z], [Math.cos(a) * d + Math.cos(t) * 9, Math.sin(a) * d + Math.sin(t) * 9, z + (r() - 0.5) * 7], 1.5, 1.1, flat(['#8a6a45', '#b98f5c', '#6f5236', '#a5823f'][i % 4]));
      }
      m.ball([0, 0, 1], [32, 32, 6], straw);
      for (const [x, y, s, c] of [[-8, -9, 1, '#efe6c8'], [9, -3, 1.1, '#cfe0c4'], [-5, 11, 1.06, '#e8d0b0'], [13, 14, 0.85, '#efe6c8']] as const) m.ball([x, y, 15 * s], [9 * s, 9 * s, 13.5 * s], (u, v, z) => (noise3(u * 0.36, v * 0.36, z * 0.36) > 0.64 ? rgb('#8a7248') : rgb(c)), 0.16, x);
      return m;
    }

    // ---------------------------------------------------------------- care
    case 'waterhole':
      pool(m, r, 42, 64, (x, y) => mix(rgb('#9a7448'), rgb('#c79c62'), noise3(x * 0.1, y * 0.1, 1)), water('#3a8cb0', '#9cdcec'), (x, y, z) => mix(rgb('#b58a56'), rgb('#8a6238'), noise3(x * 0.2, y * 0.2, z * 0.2)), 7.5);
      boulders(m, r, stone('#b9925f'), [[-34, -46, 12, 22], [-30, 48, 10, 17], [-40, -26, 8, 12]]);
      tufts(m, r, [[-38, 22], [-40, -4], [32, 50], [34, -48], [-22, 60]], 11, 22, '#a9a04a', '#d9b85a');
      return m;
    case 'oasis':
      pool(m, r, 52, 54, (x, y) => mix(rgb('#dcb57c'), rgb('#f0d6a2'), noise3(x * 0.1, y * 0.1, 1)), water('#2f9cb8', '#a8ecf0'), (x, y, z) => mix(rgb('#e6c48c'), rgb('#c79c62'), noise3(x * 0.2, y * 0.2, z * 0.2)), 8);
      for (const [x, y, k] of [[-46, -34, 2.5], [-50, 26, 2.1], [-16, 56, 2.3]] as const) plantIn(m, r, 'date_palm', [x, y, 0], k);
      tufts(m, r, [[-48, -4], [-30, -54], [44, 44], [48, -40], [-34, 46]], 11, 18, '#7fa63a', '#b4cf5c');
      boulders(m, r, stone('#d09a64'), [[50, 22, 10, 14], [20, -56, 10, 15]]);
      return m;
    case 'plunge_pool':
      pool(m, r, 42, 64, ice, water('#2f84b4', '#bfeaf8'), snow, 8);
      for (const [x, y, s] of [[-8, -26, 11], [12, 20, 9], [-18, 30, 7]] as const) m.cut([x - s, y - s, 1], [x + s, y + s, 5], [[[0.7, 0.7, 0], (x + y) * 0.7 + s], [[-0.7, 0.7, 0], (y - x) * 0.7 + s], [[0.8, -0.6, 0], x * 0.8 - y * 0.6 + s]], snow);
      return m;
    case 'lily_pond':
      pool(m, r, 42, 42, flat('#4a5a34'), water('#2f6f6a', '#7fc4ac'), stone('#8a8d86', '#6a9a38'), 6.5);
      for (let i = 0; i < 15; i++) { const a = r() * TAU; const d = Math.sqrt(r()) * 29; const x = Math.cos(a) * d; const y = Math.sin(a) * d; m.ball([x, y, 3.8], [5.5, 5.5, 0.8], flat(i % 2 ? '#4f9440' : '#78b84e')); if (i % 3 === 0) { for (let k = 0; k < 6; k++) m.ball([x + Math.cos(k * 1.05) * 2, y + Math.sin(k * 1.05) * 2, 6], [1.7, 1.2, 2], flat('#f59ac4'), 0, k * 1.05); m.ball([x, y, 6.6], 1.4, flat('#f9dc5a')); } }
      tufts(m, r, [[-32, 20], [-34, -14]], 12, 30, '#5f8a3a', '#8fb04c');
      for (let i = 0; i < 6; i++) m.ball([-34 + r() * 8, 16 - r() * 32, 26 + r() * 6], [1.5, 1.5, 4], flat('#6b4226'));
      return m;
    case 'hot_spring':
      pool(m, r, 42, 42, flat('#c98a4a'), (x, y) => { const d = Math.hypot(x, y) + noise3(x * 0.2, y * 0.2, 1) * 8; return d > 33 ? rgb('#f0a23c') : d > 27 ? rgb('#f4dc6a') : mix(rgb('#3fb8b4'), rgb('#9cecdc'), noise3(x * 0.2, y * 0.2, 2)); }, stone('#a08a78'), 7);
      if (posing.still) for (const [x, y, z, s] of [[-6, 6, 15, 6], [8, -8, 22, 5], [-2, 0, 32, 7], [5, 7, 43, 6]] as const) m.ball([x, y, z], [s, s, s * 0.6], flat('#eef4f4'));
      return m;
    case 'feed_barn': {
      const wall = planks('#c9a25f', '#8f6c38', 6);
      m.box([-42, -62, 0], [-38, 62, 46], wall);
      for (const y of [-62, -2, 58]) m.box([-40, y, 0], [22, y + 4, 46], wall);
      for (const y of [-60, 0, 60]) m.limb([26, y, 0], [26, y, 50], 2.8, 2.6, bark('#7a5636'));
      m.roof([-48, -68, 46], [34, 68, 78], 'y', shingles('#a35a3c', '#76402a'));
      for (const [y, h] of [[-54, 30], [-30, 38], [8, 34], [32, 26]] as const) m.box([-36, y, 0], [2, y + 22, h], straw);
      m.box([14, -56, 0], [32, 56, 12], planks('#b98f58', '#8a6538', 6));
      for (let i = 0; i < 9; i++) m.ball([23, -48 + i * 12, 12], [8, 8, 6], i % 3 === 1 ? leaves('#4d7a26', '#a8cf55', 0.9) : straw);
      for (let i = 0; i < 14; i++) m.ball([20 + r() * 8, 24 + r() * 26, 17 + r() * 3], 3, flat(['#d9452f', '#f0a02c', '#e6d24a'][i % 3]));
      return m;
    }
    case 'misting_arch': {
      const pipe = flat('#5f9ab8');
      for (const x of [-9, 9]) m.tube([[x, -38, 0], [x, -38, 46], [x, -22, 62], [x, 0, 67], [x, 22, 62], [x, 38, 46], [x, 38, 0]], [2.2, 2.2, 2.2, 2.2, 2.2, 2.2, 2.2], pipe);
      for (const y of [-38, -22, 0, 22, 38]) m.limb([-9, y, y === 0 ? 67 : Math.abs(y) === 22 ? 62 : 46], [9, y, y === 0 ? 67 : Math.abs(y) === 22 ? 62 : 46], 1.4, 1.4, pipe);
      if (posing.still) for (let i = 0; i < 90; i++) m.ball([(r() - 0.5) * 26, (r() - 0.5) * 64, 8 + r() * 50], 0.8 + r() * 0.7, flat(i % 2 ? '#dff4fc' : '#ffffff'));
      m.ball([0, 0, 0], [18, 34, 1.6], water('#6fb8d4', '#c4ecf8'));
      return m;
    }
    case 'vet_clinic': {
      const red = flat('#d23c34');
      m.box([-38, -38, 0], [24, 38, 44], planks('#eef0e6', '#c9cdbd', 8));
      m.roof([-43, -43, 44], [30, 43, 68], 'y', shingles('#4b8a5a', '#33633f'));
      m.box([24, -14, 0], [25, 8, 34], flat('#3f7a4c'));
      for (const y of [-34, 16]) { m.box([24, y, 14], [25, y + 16, 32], flat('#ffffff')); m.box([25, y + 2, 16], [25.6, y + 14, 30], flat('#8fc4dc')); }
      m.slope(24, 37, -20, 14, 42, 36, 2.6, flat('#d9534a'));
      m.box([24, -12, 46], [33, 12, 64], flat('#ffffff'));
      m.box([33, -2.6, 48], [34, 2.6, 62], red);
      m.box([33, -7, 52.4], [34, 7, 57.6], red);
      m.box([28, 22, 0], [40, 38, 10], flat('#c08f58'));
      return m;
    }
    case 'wind_pump': {
      const steel = flat('#8f9aa0');
      for (const [x, y] of [[-11, -11], [-11, 11], [9, -11], [9, 11]] as const) m.limb([x, y, 0], [-1 + x * 0.12, y * 0.12, 84], 1.3, 1, steel);
      for (const z of [20, 42, 62]) { const k = 1 - (z / 84) * 0.88; m.limb([9 * k, -11 * k, z], [9 * k, 11 * k, z], 0.8, 0.8, steel); m.limb([-11 * k, 11 * k, z], [9 * k, 11 * k, z], 0.8, 0.8, steel); }
      if (posing.still) for (let i = 0; i < 12; i++) { const a = (i / 12) * TAU; for (let k = 5; k < 21; k += 1.6) m.ball([4, Math.cos(a) * k, 88 + Math.sin(a) * k], [0.9, 1.1 + k * 0.1, 1.1 + k * 0.1], flat(i % 2 ? '#dfe6ea' : '#b9c3ca')); }
      m.ball([5, 0, 88], 2.6, flat('#c8453a'));
      m.limb([0, 0, 88], [-20, 0, 89], 1, 0.9, steel);
      m.box([-28, -0.8, 83], [-18, 0.8, 97], flat('#c8453a'));
      m.box([8, -19, 0], [21, 19, 10], flat('#8a949a'));
      m.box([10, -17, 9.6], [19, 17, 10.6], water('#3f9ec4', '#a5e0f2'));
      return m;
    }

    // ---------------------------------------------------------------- reef
    case 'anemone_garden':
      boulders(m, r, stone('#8f8a96'), [[0, 0, 15, 10]]);
      for (const [x, y, h, c, tip] of [[-6, -4, 9, '#e0559a', '#ffd0e6'], [8, 6, 8, '#8fc43c', '#e6f7a8'], [5, -10, 7, '#f08a3c', '#ffe0b0'], [-8, 9, 8, '#8f6fd0', '#dccbff']] as const) {
        m.limb([x, y, 0], [x, y, h], 5, 5, flat(c));
        for (let i = 0; i < 22; i++) { const a = r() * TAU; const d = 2 + r() * 7; const t: Vec3 = [x + Math.cos(a) * d, y + Math.sin(a) * d, h + 12 - d * 0.5 + r() * 3]; m.limb([x + Math.cos(a) * 3, y + Math.sin(a) * 3, h], t, 1.3, 1, flat(c)); m.ball(t, 1.5, flat(tip)); }
      }
      return m;
    case 'table_coral':
      boulders(m, r, stone('#8f8a96'), [[-8, 6, 20, 16], [18, -18, 12, 10]]);
      for (const [x, y, z, w, c, d] of [[-8, 4, 42, 32, '#e0825a', '#a84a3c'], [14, -16, 30, 22, '#9a7fd6', '#5f4a9c'], [20, 22, 22, 17, '#5fbf9c', '#2f7f6a']] as const) {
        m.limb([x, y, 4], [x, y, z], 5, 3.4, flat(d));
        m.ball([x, y, z], [w, w, 3.4], (u, v) => (noise3(u * 0.5, v * 0.5, 2) > 0.56 ? rgb(c) : mix(rgb(c), rgb('#ffffff'), 0.28)));
        for (let i = 0; i < 22; i++) { const a = r() * TAU; const k = Math.sqrt(r()) * w * 0.9; m.ball([x + Math.cos(a) * k, y + Math.sin(a) * k, z + 3.6], [1.5, 1.5, 2.6], flat(c)); }
      }
      return m;
    case 'sea_cave': {
      const p: Paint = (x, y, z) => (noise3(x * 0.16, y * 0.16, z * 0.16) > 0.7 ? rgb('#d8657a') : stone('#6f7f8c', '#3f8a74')(x, y, z));
      crags(m, r, p, [[-16, -46, 20, 42], [-18, 46, 20, 46]]);
      den(m, r, p, 0.96);
      for (const [x, y] of [[32, 40], [34, -42]] as const) for (let i = 0; i < 5; i++) m.tube([[x, y, 0], [x + (r() - 0.5) * 7, y + (r() - 0.5) * 7, 12], [x + (r() - 0.5) * 14, y + (r() - 0.5) * 14, 20 + r() * 8]], [2, 1.7, 1.1], flat(i % 2 ? '#f2a04a' : '#e05a9a'));
      return m;
    }
    case 'giant_clam': {
      const shell: Paint = (x, y, z) => (((Math.atan2(y, x + 14) + 4) * 7) % 1 < 0.2 ? rgb('#8f8676') : mix(rgb('#e6dcc4'), rgb('#b8a98c'), noise3(x * 0.3, y * 0.3, z * 0.3)));
      m.ball([0, 0, 6], [18, 21, 8], shell);
      m.ball([-5, 0, 21], [18, 21, 6], shell, -0.55);
      m.ball([2, 0, 10.5], [14.5, 17.5, 4], (x, y) => mix(rgb('#3f5fc0'), rgb('#8fe0e0'), noise3(x * 0.3, y * 0.3, 2)));
      m.ball([5, 0, 16], 4.4, flat('#fdf6ee'));
      return m;
    }
    case 'diving_bell': {
      const brass: Paint = (x, y, z) => (z % 15 < 1.8 ? rgb('#8a5f24') : mix(rgb('#dca84a'), rgb('#4f9a7f'), Math.max(0, noise3(x * 0.16, y * 0.16, z * 0.16) * 2 - 0.9)));
      m.column([0, 0, 6], 16, 24, brass, 18, 15);
      m.ball([0, 0, 30], [15, 15, 15], brass);
      for (const a of [0, 1.57, -1.57]) { m.ball([Math.cos(a) * 15.4, Math.sin(a) * 15.4, 27], [Math.abs(Math.cos(a)) > 0.5 ? 2 : 6, Math.abs(Math.cos(a)) > 0.5 ? 6 : 2, 6], flat('#8a5f24')); m.ball([Math.cos(a) * 16.6, Math.sin(a) * 16.6, 27], [Math.abs(Math.cos(a)) > 0.5 ? 1.5 : 4, Math.abs(Math.cos(a)) > 0.5 ? 4 : 1.5, 4], flat('#9fe0f0')); }
      m.tube([[0, -3, 44], [0, -3, 49], [0, 3, 49], [0, 3, 44]], [1.5, 1.5, 1.5, 1.5], flat('#8a5f24'));
      for (const y of [-12, 12]) m.ball([8, y, 3], [4, 4, 4], flat('#6b6f74'));
      return m;
    }
    case 'sunken_temple': {
      const p = blocks('#cfd2c0', '#7f9a90', 9);
      const marble: Paint = (x, y, z) => (noise3(x * 0.12, y * 0.12, z * 0.12) > 0.66 ? rgb('#5f9a84') : mix(rgb('#e6e6d6'), rgb('#aab8ac'), noise3(x * 0.3, y * 0.3, z * 0.3)));
      m.box([-62, -62, 0], [62, 62, 5], p);
      m.box([-54, -54, 5], [54, 54, 9], p);
      for (const [x, y, h] of [[44, -44, 40], [44, -15, 40], [44, 15, 22], [44, 44, 40], [-44, -44, 40], [-44, -15, 40], [-44, 15, 40], [-44, 44, 30], [0, -44, 40], [0, 44, 16]] as const) { m.column([x, y, 9], 5.6, h, marble, 14, 4.8); if (h === 40) m.box([x - 7.5, y - 7.5, 49], [x + 7.5, y + 7.5, 53], marble); }
      m.box([-52, -52, 53], [-36, 24, 60], p);
      m.box([-52, -52, 53], [52, -36, 60], p);
      m.cut([-52, -52, 60], [52, -37, 76], [[[0.3, 0, 1], 75], [[-0.3, 0, 1], 75]], p);
      logY(m, 18, 50, 20, 14, 5, marble);
      m.ball([-6, 2, 16], [9, 9, 12], marble);
      m.ball([-6, 2, 31], [5.4, 5, 6.4], marble);
      return m;
    }

    default:
      m.box([-10, -10, 0], [10, 10, 14], flat('#b98f58'));
      return m;
  }
}
