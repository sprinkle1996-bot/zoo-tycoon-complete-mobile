import { posing } from './posing';
import type { SceneryId } from '../types/entities';
import { flat, mix, Model, noise3, rgb, type Paint, type Vec3 } from './model3d';
import { buildPersonModel, type PersonLook } from './personModels';
import { boulders, crags, logY, planks, stone } from './sceneryParts';

type R = () => number;
const KEEPER: PersonLook = { height: 33, skin: '#d9a078', shirt: '#2f9fb8', pants: '#1f4f66', hair: '#5b3a22', hairStyle: 'short', hat: 'cap', hatColor: '#f2b92e', shoes: '#f4f4ee' };
const FROGMAN: PersonLook = { height: 33, skin: '#c98d62', shirt: '#22303c', pants: '#22303c', hair: '#22303c', hairStyle: 'short', hat: 'hood', hatColor: '#22303c', shoes: '#ff6f9c', backpack: '#ff6f9c' };
const person = (look: PersonLook) => buildPersonModel(look, -1);
const TAU = Math.PI * 2;

const reefRock: Paint = (x, y, z) => (noise3(x * 0.17, y * 0.17, z * 0.17) > 0.68 ? rgb('#d77f9a') : stone('#8f8a96', '#5a8f86')(x, y, z));
/** Winding grooves. */
const wrinkles = (light: string, dark: string): Paint => (x, y, z) => {
  const n = noise3(x * 0.2, y * 0.2, z * 0.2) * 7 + noise3(x * 0.55, y * 0.55, z * 0.55);
  return n % 1 < 0.42 ? rgb(dark) : mix(rgb(light), rgb('#ffffff'), Math.max(0, z / 160));
};
const rust: Paint = (x, y, z) => mix(rgb('#8a5a3a'), rgb('#4f5a58'), noise3(x * 0.22, y * 0.22, z * 0.22));
const marble: Paint = (x, y, z) => (noise3(x * 0.12, y * 0.12, z * 0.12) > 0.68 ? rgb('#6fa593') : mix(rgb('#ecebdd'), rgb('#b3beb2'), noise3(x * 0.3, y * 0.3, z * 0.3)));
const courses = (light: string, dark: string, size: number): Paint => (x, y, z) => {
  if ((z + 300) % size < 0.9) return rgb(dark);
  return noise3(x * 0.11, y * 0.11, z * 0.1) > 0.68 ? rgb('#6fa593') : mix(rgb(light), rgb(dark), noise3(x * 0.16, y * 0.16, z * 0.16) * 0.6);
};

/** Paint for something turned, moved and scaled is worked out where it ends up, so parts are built in place. */
type Pair = readonly [string, string];
type At = readonly [number, number, number?];

function branchCoral(m: Model, r: R, [x, y, z = 0]: At, n: number, h: number, color: string, tip: string, wide = 0.7): void {
  for (let i = 0; i < n; i++) {
    const a = r() * TAU;
    const lean = (0.25 + r() * 0.75) * h * wide;
    const k: Vec3 = [x + Math.cos(a) * lean * 0.45, y + Math.sin(a) * lean * 0.45, z + h * (0.4 + r() * 0.15)];
    const e: Vec3 = [x + Math.cos(a) * lean, y + Math.sin(a) * lean, z + h * (0.72 + r() * 0.3)];
    m.tube([[x, y, z], k, e], [h * 0.085, h * 0.07, h * 0.05], flat(color));
    const b = a + (r() < 0.5 ? 0.8 : -0.8);
    const f: Vec3 = [k[0] + Math.cos(b) * h * 0.26, k[1] + Math.sin(b) * h * 0.26, k[2] + h * 0.3];
    m.limb(k, f, h * 0.06, h * 0.045, flat(color));
    m.ball(e, h * 0.055, flat(tip));
    m.ball(f, h * 0.05, flat(tip));
  }
}

/** Flat lacy fan, standing across x. */
function fan(m: Model, r: R, [x, y, z = 0]: At, h: number, color: string, dark: string): void {
  m.limb([x, y, z], [x, y, z + h * 0.3], h * 0.05, h * 0.035, flat(dark));
  const n = 9;
  for (let i = 0; i < n; i++) {
    const a = ((i / (n - 1)) * 2 - 1) * 1.15;
    const len = h * (0.72 - Math.abs(a) * 0.1);
    const e: Vec3 = [x, y + Math.sin(a) * len, z + h * 0.28 + Math.cos(a) * len];
    m.limb([x, y, z + h * 0.28], e, h * 0.03, h * 0.02, flat(dark));
    for (let k = 0.34; k < 1.01; k += 0.15) {
      const s = h * (0.045 + k * 0.03);
      m.ball([x, y + Math.sin(a) * len * k, z + h * 0.28 + Math.cos(a) * len * k], [h * 0.02, s * 1.15, s], flat(r() < 0.3 ? dark : color));
    }
  }
}

function brain(m: Model, [x, y, z = 0]: At, size: number, light: string, dark: string): void {
  m.ball([x, y, z + size * 0.28], [size, size, size * 0.78], wrinkles(light, dark));
}

function sponges(m: Model, r: R, [x, y, z = 0]: At, n: number, h: number, color: string, inside: string): void {
  for (let i = 0; i < n; i++) {
    const a = (i / n) * TAU + r() * 0.5;
    const d = h * (0.12 + r() * 0.22);
    const top: Vec3 = [x + Math.cos(a) * d * 1.7, y + Math.sin(a) * d * 1.7, z + h * (0.6 + r() * 0.4)];
    m.limb([x + Math.cos(a) * d * 0.8, y + Math.sin(a) * d * 0.8, z], top, h * 0.09, h * 0.13, flat(color));
    m.ball([top[0], top[1], top[2] + h * 0.1], [h * 0.09, h * 0.09, h * 0.045], flat(inside));
  }
}

function softTree(m: Model, r: R, [x, y, z = 0]: At, h: number, color: string, pale: string): void {
  m.tube([[x, y, z], [x + 1, y - 1, z + h * 0.45], [x, y, z + h * 0.8]], [h * 0.09, h * 0.07, h * 0.04], flat(pale));
  for (let i = 0; i < 15; i++) {
    const a = r() * TAU;
    const k = 0.35 + r() * 0.65;
    const d = h * 0.36 * (1.15 - k * 0.6);
    const p: Vec3 = [x + Math.cos(a) * d, y + Math.sin(a) * d, z + h * k];
    m.limb([x, y, z + h * k * 0.8], p, h * 0.03, h * 0.025, flat(pale));
    m.ball(p, h * (0.085 + r() * 0.04), (u, v, w) => (noise3(u, v, w) > 0.55 ? rgb(pale) : rgb(color)));
  }
}

function kelp(m: Model, r: R, [x, y, z = 0]: At, h: number, color: string, dark: string): void {
  const a = r() * TAU;
  const points: Vec3[] = [0, 1, 2, 3, 4].map((i) => [x + Math.cos(a + i) * i * 1.4, y + Math.sin(a + i) * i * 1.4, z + (h * i) / 4]);
  m.tube(points, [1.3, 1.2, 1.1, 1, 0.7], flat(dark));
  for (let k = 0.1; k < 1; k += 6.5 / h) {
    const i = Math.min(3, Math.floor(k * 4));
    const t = k * 4 - i;
    const p = [0, 1, 2].map((j) => points[i][j] * (1 - t) + points[i + 1][j] * t) as unknown as Vec3;
    const b = r() * TAU;
    m.ball([p[0] + Math.cos(b) * 4.5, p[1] + Math.sin(b) * 4.5, p[2] + 2], [5.4, 1.5, 2.2], flat(r() < 0.4 ? dark : color), -0.5, b);
  }
}

function star(m: Model, [x, y, z = 0]: At, size: number, color: string, turn = 0): void {
  for (let i = 0; i < 5; i++) { const a = (i / 5) * TAU + turn; m.limb([x, y, z], [x + Math.cos(a) * size, y + Math.sin(a) * size, z - size * 0.15], size * 0.3, size * 0.16, flat(color)); }
}

function bubbles(m: Model, r: R, [x, y, z = 0]: At, n: number, h: number, spread: number): void {
  for (let i = 0; i < n; i++) { const k = i / n; m.ball([x + (r() - 0.5) * spread * (0.4 + k), y + (r() - 0.5) * spread * (0.4 + k), z + h * k + r() * 3], 1 + r() * 1.7, flat(r() < 0.5 ? '#e8fbff' : '#bdeef8')); }
}

/** A mound with a mixture of corals over it. Spots are x, y and the height of the rock there. */
function mixedReef(m: Model, r: R, spots: readonly (readonly [number, number, number])[], size: number): void {
  const branch: readonly Pair[] = [['#f2803c', '#ffe0b0'], ['#e0559a', '#ffd6ea'], ['#5f8fe0', '#d6e6ff'], ['#f0c23c', '#fff3c0']];
  spots.forEach(([x, y, z], i) => {
    const s = size * (0.85 + r() * 0.35);
    const at: At = [x, y, z - 2];
    switch (i % 7) {
      case 0: branchCoral(m, r, at, 8, s * 1.15, ...branch[(i / 7) % 4 | 0]); break;
      case 1: brain(m, at, s * 0.62, '#9fc95a', '#5f8f3c'); break;
      case 2: fan(m, r, at, s * 1.25, '#b46fe0', '#6f3fa0'); break;
      case 3: sponges(m, r, at, 5, s, '#f2c53c', '#8a5f1c'); break;
      case 4: softTree(m, r, at, s * 1.25, '#f07fae', '#ffd0e0'); break;
      case 5: m.limb([x, y, z - 2], [x, y, z + s * 0.55], s * 0.14, s * 0.1, flat('#2f7f7a')); m.ball([x, y, z + s * 0.58], [s * 0.72, s * 0.72, s * 0.1], (u, v) => (noise3(u * 0.5, v * 0.5, 2) > 0.55 ? rgb('#3fb8a8') : rgb('#9fe8da'))); break;
      default: branchCoral(m, r, at, 7, s, ...branch[((i / 7) | 0) % 4 === 1 ? 2 : 1]); break;
    }
  });
}

/** Ragged hull planks from y0 to y1, `half` wide and `h` high amidships. */
function hull(m: Model, r: R, y0: number, y1: number, half: number, h: number, paint: Paint, gaps: (t: number, row: number, side: 1 | -1) => boolean): void {
  const rows = 6;
  const steps = 16;
  const shape = (t: number) => Math.pow(Math.sin(Math.min(1, t * 1.25 + 0.16) * Math.PI * 0.5), 0.8) * (t > 0.86 ? 1 - (t - 0.86) * 2.4 : 1);
  for (const side of [1, -1] as const) for (let row = 0; row < rows; row++) {
    const k = (row + 0.5) / rows;
    const out = half * Math.pow(k, 0.45);
    for (let i = 0; i < steps; i++) {
      const t0 = i / steps;
      const t1 = (i + 1.04) / steps;
      if (gaps(t0, row, side)) continue;
      const sheer = (t: number) => Math.pow(Math.abs(t - 0.5) * 2, 2) * h * 0.24;
      m.limb([side * out * shape(t0), y0 + (y1 - y0) * t0, 3 + k * h + sheer(t0)], [side * out * shape(t1), y0 + (y1 - y0) * t1, 3 + k * h + sheer(t1)], h / rows * 0.6, h / rows * 0.6, paint);
    }
  }
  for (let i = 1; i < 8; i++) {
    const t = i / 8;
    const y = y0 + (y1 - y0) * t;
    const w = half * shape(t);
    for (const side of [1, -1]) m.tube([[0, y, 3], [side * w * 0.75, y, h * 0.35], [side * w * 0.95, y, h * (0.95 + r() * 0.25)]], [2.2, 2, 1.6], flat('#4a3423'));
  }
  m.limb([0, y0, 3], [0, y1, 3], 3, 3, flat('#4a3423'));
}

export function drawReefItem(id: SceneryId, m: Model, r: R): Model | null {
  switch (id as string) {
    // ---------------------------------------------------------------- coral
    case 'brain_coral':
      brain(m, [0, 0], 17, '#a5cf5f', '#5f8f3c');
      brain(m, [10, -13], 8, '#e0b35a', '#9a6a2c');
      return m;
    case 'staghorn_coral':
      boulders(m, r, reefRock, [[0, 0, 11, 7]]);
      branchCoral(m, r, [0, 0, 4], 13, 31, '#f28a3c', '#ffe6bc');
      return m;
    case 'sea_fan':
      boulders(m, r, reefRock, [[0, 0, 10, 7]]);
      fan(m, r, [2, -2, 3], 38, '#b26fe0', '#6c3c9c');
      fan(m, r, [-6, 9, 2], 24, '#e06fb8', '#a03c7c');
      return m;
    case 'tube_sponge':
      boulders(m, r, reefRock, [[0, 0, 12, 7]]);
      sponges(m, r, [-3, 4, 3], 6, 34, '#f2c53c', '#8a5f1c');
      sponges(m, r, [8, -9, 2], 4, 21, '#a67fe8', '#533a8f');
      return m;
    case 'mushroom_coral':
      boulders(m, r, reefRock, [[0, 0, 14, 8]]);
      for (const [x, y, h, w, c, d] of [[-4, 5, 19, 13, '#3fb8a8', '#1f6f6a'], [9, -6, 12, 11, '#e0605a', '#8f2f3a'], [-8, -10, 9, 9, '#f0a04a', '#9a5a1c'], [9, 11, 7, 8, '#7f8fe8', '#3f4a9c']] as const) {
        m.limb([x, y, 2], [x, y, h], 3, 2.4, flat(d));
        m.ball([x, y, h], [w, w, 2.6], (u, v) => (((Math.atan2(v - y, u - x) + 4) * 4.5) % 1 < 0.3 ? rgb(d) : rgb(c)));
      }
      return m;
    case 'fire_coral':
      boulders(m, r, reefRock, [[0, 0, 13, 7]]);
      for (let i = 0; i < 11; i++) { const a = r() * TAU; const d = r() * 11; const h = 13 + r() * 17; const x = Math.cos(a) * d; const y = Math.sin(a) * d; m.ball([x, y, 4 + h * 0.5], [2, 5.6, h * 0.55], (_u, _v, z) => mix(rgb('#d9652a'), rgb('#ffe2a0'), Math.max(0, (z - h * 0.55) / (h * 0.5))), 0, r() * 3); }
      return m;
    case 'soft_coral':
      boulders(m, r, reefRock, [[0, 0, 11, 6]]);
      softTree(m, r, [0, 0, 3], 40, '#ef6fa6', '#ffd3e4');
      softTree(m, r, [10, -11, 1], 20, '#9f7fe8', '#e2d6ff');
      return m;
    case 'giant_brain_coral':
      brain(m, [-6, 4], 34, '#a9d163', '#5c8c3a');
      brain(m, [24, -26], 16, '#e0b35a', '#96682c');
      brain(m, [26, 24], 12, '#74c7a5', '#33796a');
      branchCoral(m, r, [-28, -30], 9, 24, '#e0559a', '#ffd6ea');
      return m;
    case 'staghorn_thicket': {
      boulders(m, r, reefRock, [[0, 0, 26, 9], [-20, 20, 15, 8], [20, -20, 15, 8]]);
      const c: readonly Pair[] = [['#f28a3c', '#ffe6bc'], ['#f0c84a', '#fff4c8'], ['#5f8fe0', '#d9e8ff']];
      for (let i = 0; i < 9; i++) branchCoral(m, r, [-26 + (i % 3) * 26 + (r() - 0.5) * 8, -26 + Math.floor(i / 3) * 26 + (r() - 0.5) * 8, 4], 8, 28 + r() * 9, ...c[(i * 2 + Math.floor(i / 3)) % 3]);
      return m;
    }
    case 'pillar_coral': {
      boulders(m, r, reefRock, [[0, 0, 32, 11]]);
      const fuzz: Paint = (x, y, z) => (noise3(x * 1.3, y * 1.3, z * 1.3) > 0.52 ? rgb('#e2c98f') : rgb('#a98a52'));
      for (const [x, y, h, w] of [[-10, 2, 58, 8], [6, -14, 46, 7.5], [10, 12, 52, 7], [-16, -20, 34, 7], [-18, 22, 40, 7], [24, -4, 30, 6.5], [22, 26, 22, 6], [4, 30, 30, 6], [20, -28, 22, 6]] as const) { m.limb([x, y, 4], [x, y, h], w, w * 0.86, fuzz); }
      return m;
    }
    case 'sea_fan_wall': {
      boulders(m, r, reefRock, [[0, -44, 15, 9], [2, -16, 16, 10], [0, 14, 16, 10], [1, 44, 15, 9]]);
      const c: readonly Pair[] = [['#b26fe0', '#6c3c9c'], ['#f2803c', '#a8481c'], ['#e05a9a', '#98285f'], ['#f0c23c', '#a07a14'], ['#4fb8d8', '#1f6f92']];
      [-50, -26, 0, 25, 50].forEach((y, i) => fan(m, r, [i % 2 ? 5 : -3, y, 5], 40 + (i % 3) * 7, ...c[i]));
      return m;
    }
    case 'rainbow_reef':
      boulders(m, r, reefRock, [[0, 0, 46, 24], [-28, 26, 28, 18], [26, -28, 28, 16], [32, 26, 22, 12], [-30, -30, 24, 14]]);
      mixedReef(m, r, [[0, 0, 23], [30, 4, 15], [-4, 34, 17], [8, -30, 17], [-32, 0, 15], [44, -22, 6], [34, 34, 9], [-24, -40, 9], [-30, 42, 10], [46, 14, 6], [14, 52, 6], [-6, -54, 5], [30, -48, 7], [-50, 20, 5], [-52, -18, 5], [20, 20, 19], [-18, 16, 20], [18, -12, 20]], 27);
      return m;
    case 'barrier_reef': {
      const mound: [number, number, number, number][] = [];
      for (let i = 0; i < 9; i++) mound.push([Math.sin(i * 1.7) * 9, -92 + i * 23, 36 + (i % 3) * 5, 22 + (i % 2) * 7]);
      for (let i = 0; i < 9; i++) mound.push([i % 2 ? 38 : -36, -90 + i * 22.5, 20 + (i % 3) * 3, 11]);
      boulders(m, r, reefRock, mound);
      const spots: [number, number, number][] = [];
      for (let i = 0; i < 34; i++) { const row = i % 4; spots.push([[-44, -14, 16, 46][row] + (r() - 0.5) * 9, -98 + ((i * 6.1) % 198) + (r() - 0.5) * 7, [8, 23, 23, 7][row]]); }
      mixedReef(m, r, spots, 28);
      return m;
    }

    // ---------------------------------------------------------------- sea plants
    case 'seagrass':
      for (let i = 0; i < 64; i++) { const a = r() * TAU; const d = Math.sqrt(r()) * 20; const x = Math.cos(a) * d; const y = Math.sin(a) * d; const h = 11 + r() * 13; m.tube([[x, y, 0], [x + 1, y + 2, h * 0.6], [x + 3, y + 5, h]], [1, 0.9, 0.5], flat(['#4f9a4a', '#74bb58', '#3b8050'][i % 3])); }
      return m;
    case 'red_algae':
      boulders(m, r, reefRock, [[0, 0, 11, 6]]);
      for (let i = 0; i < 22; i++) { const a = r() * TAU; const d = r() * 11; const h = 11 + r() * 16; const x = Math.cos(a) * d; const y = Math.sin(a) * d; m.ball([x + Math.cos(a) * h * 0.3, y + Math.sin(a) * h * 0.3, h * 0.66], [1.5, 4.6, h * 0.42], flat(['#a8283c', '#cf4a56', '#7f1f3a'][i % 3]), 0.35, a); }
      return m;
    case 'giant_kelp':
      boulders(m, r, reefRock, [[0, 0, 22, 9], [-18, 20, 12, 8], [20, -18, 12, 7]]);
      for (let i = 0; i < 11; i++) { const a = (i / 11) * TAU; const d = 8 + (i % 3) * 11; kelp(m, r, [Math.cos(a) * d, Math.sin(a) * d, 3], 48 + r() * 16, '#a0a83c', '#5f7a2a'); }
      return m;
    case 'kelp_bed':
      boulders(m, r, reefRock, [[0, -40, 18, 9], [6, 6, 22, 9], [-8, 44, 18, 8]]);
      for (let i = 0; i < 21; i++) kelp(m, r, [-28 + (i % 3) * 28 + (r() - 0.5) * 14, -56 + Math.floor(i / 3) * 19 + (r() - 0.5) * 10, 2], 38 + r() * 20, i % 2 ? '#8fa03a' : '#a8a840', '#5a762c');
      return m;

    // ---------------------------------------------------------------- rocks
    case 'live_rock':
      boulders(m, r, reefRock, [[0, 0, 17, 21], [11, -11, 10, 11], [-9, 13, 10, 13]]);
      for (let i = 0; i < 9; i++) m.ball([9 + r() * 5, (r() - 0.5) * 22, 5 + r() * 13], 2.4, flat('#4c4754'));
      return m;
    case 'starfish_rock':
      boulders(m, r, stone('#8f9298', '#5f8f86'), [[0, 0, 18, 17], [13, 11, 9, 7]]);
      star(m, [11, -3, 13.5], 7, '#f0683c', 0.3);
      star(m, [1, 11, 15.5], 6, '#8a5fd0', 1);
      star(m, [19, -14, 2], 6.5, '#f2b43c', 0.7);
      for (const [x, y, z] of [[-3, -8, 17], [14, 13, 8]] as const) { m.ball([x, y, z], 2.8, flat('#2c2238')); for (let i = 0; i < 20; i++) { const a = r() * TAU; const b = r() * 1.4; m.limb([x, y, z], [x + Math.cos(a) * Math.cos(b) * 7, y + Math.sin(a) * Math.cos(b) * 7, z + Math.sin(b) * 7], 0.6, 0.3, flat('#4a3560')); } }
      return m;
    case 'sea_stack':
      crags(m, r, reefRock, [[0, 0, 24, 60], [20, -18, 15, 30], [-18, 20, 15, 38], [18, 20, 13, 20]]);
      fan(m, r, [28, 2, 2], 22, '#b26fe0', '#6c3c9c');
      branchCoral(m, r, [26, 30, 2], 7, 17, '#f28a3c', '#ffe6bc');
      branchCoral(m, r, [4, -33, 2], 7, 18, '#e0559a', '#ffd6ea');
      return m;
    case 'thermal_vent': {
      const crust: Paint = (x, y, z) => (noise3(x * 0.24, y * 0.24, z * 0.24) > 0.64 ? rgb('#b8742c') : mix(rgb('#3a3638'), rgb('#6a5f58'), noise3(x * 0.4, y * 0.4, z * 0.4)));
      boulders(m, r, crust, [[0, 0, 30, 11], [-20, 18, 16, 9]]);
      for (const [x, y, h, w] of [[-8, 2, 46, 11], [16, -14, 32, 9], [10, 20, 25, 8]] as const) {
        m.limb([x, y, 3], [x + 2, y, h], w, w * 0.62, crust);
        m.ball([x + 2, y, h + w * 0.42], [w * 0.5, w * 0.5, 2.4], flat('#ff8a3c'));
        m.ball([x + 2, y, h + w * 0.55], [w * 0.3, w * 0.3, 2], flat('#ffe08a'));
        if (posing.still) for (let i = 0; i < 7; i++) m.ball([x + 2 + (r() - 0.5) * i * 2, y + (r() - 0.5) * i * 2, h + 7 + i * 3.6], 2 + i * 0.5, flat(i % 2 ? '#5f6a70' : '#848f94'));
      }
      for (let i = 0; i < 16; i++) { const a = r() * 1.9 - 0.9; const d = 26 + r() * 9; const x = Math.cos(a) * d; const y = Math.sin(a) * d; const h = 7 + r() * 8; m.limb([x, y, 0], [x + 1, y, h], 1.1, 1.1, flat('#f2ece0')); m.ball([x + 1, y, h + 1], 1.9, flat('#e0403c')); }
      return m;
    }
    case 'reef_ledge': {
      const shelf: Paint = (x, y, z) => (z % 9 < 1.3 ? rgb('#5f5a66') : reefRock(x, y, z));
      crags(m, r, shelf, [[-24, -40, 22, 46], [-26, 0, 24, 50], [-24, 40, 22, 42]]);
      for (const [x, z, w] of [[-4, 34, 20], [12, 20, 22], [26, 8, 20]] as const) for (let i = 0; i < 6; i++) m.ball([x + (r() - 0.5) * 6, -52 + i * 21, z], [w, 14, 5], shelf, 0, r());
      mixedReef(m, r, [[10, -46, 37], [26, -20, 23], [8, 14, 37], [28, 30, 23], [38, -48, 11], [12, 50, 37], [40, 4, 11]], 19);
      return m;
    }
    case 'rock_tunnel': {
      for (let i = 0; i < 6; i++) {
        const y = -50 + i * 20;
        const k = 0.94 + Math.sin(i * 1.9) * 0.07;
        m.tube([[30 * k, y, 0], [29 * k, y, 22], [15 * k, y, 41 * k], [-9 * k, y, 45 * k], [-27 * k, y, 30], [-32 * k, y, 0]], [12, 11.5, 11, 11.5, 12, 13], reefRock);
      }
      mixedReef(m, r, [[4, -32, 53], [-6, 2, 55], [6, 34, 53], [40, -34, 2], [40, 34, 2]], 15);
      return m;
    }

    // ---------------------------------------------------------------- ruins and wrecks
    case 'treasure_chest': {
      const wood = planks('#a5713c', '#5f3a1c', 5, 'x');
      const gold: Paint = (x, y, z) => (noise3(x, y, z) > 0.5 ? rgb('#ffd94a') : rgb('#d99a1c'));
      m.box([-9, -14, 0], [7, 14, 12], wood);
      for (const y of [-12, 0, 12]) m.box([-9.6, y - 1.5, 0], [7.6, y + 1.5, 12.6], flat('#c9a24a'));
      m.ball([-1, 0, 12], [6.5, 12, 4.6], gold);
      m.cut([-16, -14, 11], [-5, 14, 28], [[[0.86, 0, -0.5], -11]], wood);
      for (const y of [-12, 12]) m.limb([-9, y, 12], [-14, y, 26], 1.5, 1.5, flat('#c9a24a'));
      for (let i = 0; i < 24; i++) { const a = (r() - 0.5) * 2.6; const d = 9 + r() * 12; m.ball([Math.cos(a) * d, Math.sin(a) * d, 0.9], [1.9, 1.9, 0.8], gold); }
      for (const [x, y, c] of [[12, -4, '#e0304a'], [14, 7, '#3fc86a'], [1, -5, '#4a8fe8']] as const) m.ball([x, y, x < 5 ? 17 : 2], 1.9, flat(c));
      return m;
    }
    case 'amphora_pile': {
      const clay: Paint = (x, y, z) => (noise3(x * 0.3, y * 0.3, z * 0.3) > 0.66 ? rgb('#6f9a88') : mix(rgb('#cf8250'), rgb('#9a5632'), noise3(x * 0.5, y * 0.5, z * 0.5)));
      for (const [x, y, k] of [[-6, -9, 1], [-7, 9, 0.9]] as const) {
        m.ball([x, y, 11 * k], [7 * k, 7 * k, 11 * k], clay);
        m.limb([x, y, 19 * k], [x, y, 27 * k], 2.7 * k, 2.7 * k, clay);
        m.ball([x, y, 28 * k], [4.2 * k, 4.2 * k, 1.5], clay);
        for (const s of [-1, 1]) m.tube([[x, y + s * 2.5, 26 * k], [x, y + s * 7.5, 24 * k], [x, y + s * 6.4, 16 * k]], [1, 1, 1], clay);
      }
      m.ball([11, 2, 6], [6.4, 11, 6.4], clay, 0, 0.3);
      m.limb([8, 11, 6], [6, 19, 6], 2.6, 2.6, clay);
      m.ball([5.8, 20, 6], [3.6, 1.5, 3.8], clay);
      return m;
    }
    case 'old_anchor': {
      m.limb([-4, 0, 3], [4, 0, 41], 2.5, 2.2, rust);
      m.tube([[9, -18, 15], [4, -14, 6], [-3, 0, 3], [4, 14, 6], [9, 18, 15]], [1.7, 2.6, 3.1, 2.6, 1.7], rust);
      for (const s of [-1, 1]) m.ball([9, s * 18, 15], [2, 4, 4.6], rust);
      m.limb([3, -12, 35], [3, 12, 35], 1.8, 1.8, rust);
      for (let i = 0; i < 12; i++) { const a = (i / 12) * TAU; m.ball([5, Math.cos(a) * 4, 45 + Math.sin(a) * 4], 1.3, rust); }
      for (let i = 0; i < 11; i++) { const k = i / 10; m.ball([5 + k * 13, 4 + Math.sin(k * 6) * 9, Math.max(1.3, 42 - k * 58)], [2.1, i % 2 ? 1.2 : 2.1, 1.3], flat('#5f5a56')); }
      boulders(m, r, reefRock, [[-8, 6, 9, 6]]);
      return m;
    }
    case 'stone_head': {
      const p = stone('#8f938c', '#5f8f76');
      m.ball([0, 0, 27], [21, 20, 31], p);
      m.ball([10, 0, 41], [13, 18, 6.5], p);
      m.tube([[18, 0, 42], [24, 0, 30], [25, 0, 24]], [4, 4.8, 5.6], p);
      for (const s of [-1, 1]) { m.ball([18, s * 8, 33], [3.4, 4.8, 3.6], flat('#3f443f')); m.ball([-1, s * 20, 29], [6, 3.4, 11], p); m.ball([13, s * 11, 21], [7, 6, 7], p); }
      m.ball([19, 0, 15], [4.4, 9.6, 2.5], p);
      m.ball([18.6, 0, 11], [4.4, 8.4, 2.4], p);
      m.ball([15, 0, 4], [7, 9, 6], p);
      boulders(m, r, stone('#d8c490'), [[20, 0, 20, 5], [-16, 18, 16, 6], [-10, -22, 16, 6]]);
      seagrassTuft(m, r, [26, 24]);
      return m;
    }
    case 'poseidon_statue': {
      m.box([-22, -22, 0], [22, 22, 8], courses('#e4e3d4', '#98a89c', 8));
      m.column([0, 0, 8], 16, 8, marble, 16, 15);
      m.tube([[0, -5, 16], [1, -5, 27], [0, -4, 37]], [4.4, 4.8, 5.4], marble);
      m.tube([[0, 5, 16], [3, 6, 27], [0, 4, 37]], [4.4, 4.8, 5.4], marble);
      m.ball([0, 0, 29], [8.4, 10.4, 11], marble);
      m.tube([[0, 0, 36], [0, 0, 46], [0, 0, 54]], [7.6, 9, 8.6], marble);
      m.ball([0, 0, 64], [5.2, 5, 6.2], marble);
      m.ball([4, 0, 58.4], [4.6, 4.4, 6.4], marble);
      m.ball([-2, 0, 66], [5.6, 6, 5.4], marble);
      for (let i = 0; i < 7; i++) { const a = (i / 7) * TAU; m.limb([Math.cos(a) * 4, Math.sin(a) * 4, 68], [Math.cos(a) * 6, Math.sin(a) * 6, 73], 1.3, 0.7, flat('#e0b84a')); }
      m.tube([[0, 9, 54], [5, 15, 48], [10, 16, 55]], [3.3, 2.8, 2.3], marble);
      m.tube([[0, -9, 54], [0, -15, 45], [5, -13, 37]], [3.3, 2.8, 2.3], marble);
      m.limb([10, 17, 9], [10, 17, 76], 1.3, 1.3, flat('#d9a93a'));
      m.limb([10, 11, 76], [10, 23, 76], 1.3, 1.3, flat('#d9a93a'));
      for (const y of [11, 17, 23]) m.limb([10, y, 76], [10, y, y === 17 ? 89 : 86], 1.3, 0.6, flat('#d9a93a'));
      branchCoral(m, r, [26, -22], 7, 17, '#e0559a', '#ffd6ea');
      return m;
    }
    case 'whale_skeleton': {
      const bone: Paint = (x, y, z) => mix(rgb('#f4efdf'), rgb('#c2b99c'), noise3(x * 0.25, y * 0.25, z * 0.25));
      // Head toward -y
      m.tube([[0, -58, 17], [0, -82, 12], [0, -106, 5]], [11, 7, 2.6], bone);
      m.ball([0, -56, 19], [15, 13, 11], bone);
      for (const s of [-1, 1]) { m.tube([[s * 14, -52, 11], [s * 15, -80, 5], [s * 3, -107, 3]], [3, 3, 2], bone); m.ball([s * 13, -58, 19], [3.4, 4, 4], flat('#3f4a4c')); }
      for (let i = 0; i < 19; i++) { const y = -42 + i * 7.8; const s = 5.4 - i * 0.17; const z = 27 - Math.pow(Math.max(0, i - 7) / 11, 2) * 21; m.ball([0, y, z], [s, 3.3, s], bone); m.limb([0, y, z], [0, y + 1.5, z + s + 6 - i * 0.24], 1.3, 0.9, bone); }
      for (let i = 0; i < 9; i++) { const y = -36 + i * 9.6; const w = [19, 24, 27, 28, 28, 26, 23, 19, 14][i]; for (const s of [-1, 1]) m.tube([[s * 3, y, 27], [s * w * 0.8, y + 2, 33], [s * w, y + 4, 18], [s * w * 0.62, y + 6, 2]], [1.8, 2, 1.9, 1.2], bone); }
      for (const s of [-1, 1]) { m.tube([[s * 17, -36, 15], [s * 30, -24, 7], [s * 37, -8, 2]], [3, 2.6, 1.4], bone); m.limb([0, 101, 5], [s * 21, 109, 4], 2.2, 1, bone); }
      boulders(m, r, stone('#d8c490'), [[10, -84, 15, 5], [-12, 60, 17, 5]]);
      return m;
    }
    case 'sunken_plane': {
      const skin: Paint = (x, y, z) => (noise3(x * 0.13, y * 0.13, z * 0.13) > 0.68 ? rgb('#5f8f80') : (y + 300) % 17 < 0.9 ? rgb('#6a7478') : mix(rgb('#c4ccce'), rgb('#8d979a'), noise3(x * 0.3, y * 0.3, z * 0.3)));
      const wing: Paint = (x, y, z) => (Math.abs(x) > 50 ? rgb('#e0a93a') : skin(x, y, z));
      // Nose toward -y, one wing tip missing
      m.tube([[0, -66, 20], [0, -46, 21], [0, 0, 20], [0, 46, 17], [0, 82, 14]], [10, 13.5, 13.5, 8.5, 4], skin);
      m.ball([0, -14, 31], [7.5, 15, 7.5], (_x, y) => ((y + 300) % 7 < 1.1 ? rgb('#6a7478') : rgb('#7fc6d8')));
      for (const [s, n] of [[1, 10], [-1, 6]] as const) for (let i = 0; i < n; i++) m.ball([s * (11 + i * 5.2), -19 + i * 0.7, 18 + (s < 0 ? -i * 1.5 : i * 0.5)], [5.6, 15 - i * 0.55, 2.7], wing);
      m.box([-60, -26, 0], [-46, 2, 3], skin);
      for (const s of [-1, 1]) for (let i = 0; i < 4; i++) m.ball([s * (4 + i * 4.8), 78 + i * 0.8, 16], [4.4, 8 - i * 0.8, 1.7], skin);
      for (let i = 0; i < 5; i++) m.ball([0, 79 + i, 19 + i * 4], [1.7, 8.4 - i * 1.1, 3.4], i === 3 ? flat('#c8453a') : skin);
      m.ball([0, -75, 20], [5, 6.6, 5], flat('#c8453a'));
      for (const a of [0.6, 2.7, 4.8]) m.ball([Math.cos(a) * 11, -74, 20 + Math.sin(a) * 11], [Math.abs(Math.cos(a)) * 9 + 2, 1.2, Math.abs(Math.sin(a)) * 9 + 2], flat('#3f4548'));
      boulders(m, r, stone('#d8c490'), [[10, -52, 21, 7], [-13, 36, 19, 6], [20, 16, 15, 5]]);
      branchCoral(m, r, [34, 42], 8, 21, '#f28a3c', '#ffe6bc');
      fan(m, r, [-30, 52, 0], 25, '#b26fe0', '#6c3c9c');
      brain(m, [44, -52], 10, '#a5cf5f', '#5f8f3c');
      return m;
    }
    case 'old_submarine': {
      const paint: Paint = (x, y, z) => (noise3(x * 0.12, y * 0.12, z * 0.12) > 0.7 ? rgb('#7f8f5a') : z < 12 ? rgb('#8f3a2c') : (y + 300) % 23 < 1.1 ? rgb('#b07f1c') : mix(rgb('#f4c33a'), rgb('#cf9a24'), noise3(x * 0.3, y * 0.3, z * 0.3)));
      m.tube([[0, -82, 22], [0, -62, 23], [0, 44, 23], [0, 70, 23], [0, 96, 23]], [14, 20, 20, 14, 4], paint);
      m.ball([0, -86, 22], [13, 13, 13], flat('#8fdcec'));
      m.ball([0, -82, 22], [15.5, 8, 15.5], flat('#b07f1c'));
      for (let y = -12; y <= 16; y += 4) m.ball([0, y, 46], [8, 10, 10], paint);
      m.tube([[0, 4, 53], [0, 4, 67], [0, -4, 69]], [1.7, 1.7, 2], flat('#5f6a70'));
      for (const s of [-1, 1]) for (const y of [-46, -22, 2, 26]) { m.ball([s * 18.6, y, 27], [3, 7, 7], flat('#8a6414')); m.ball([s * 20, y, 27], [2.8, 4.8, 4.8], flat('#a6ecf6')); }
      for (const s of [-1, 1]) { m.ball([s * 14, 84, 23], [11, 7, 1.7], paint); m.ball([0, 84, 23 + s * 13], [1.7, 7, 10], paint); m.ball([s * 20, -40, 14], [9, 11, 2], paint); }
      for (const a of [0.5, 2.1, 3.64, 5.24]) m.ball([Math.cos(a) * 9, 103, 23 + Math.sin(a) * 9], [Math.abs(Math.cos(a)) * 7 + 2, 1.5, Math.abs(Math.sin(a)) * 7 + 2], flat('#c9a24a'));
      boulders(m, r, stone('#d8c490'), [[10, -50, 22, 8], [-10, 20, 24, 8], [12, 56, 17, 6]]);
      sponges(m, r, [34, 42], 4, 17, '#a67fe8', '#533a8f');
      return m;
    }
    case 'pirate_wreck': {
      const wood: Paint = (x, y, z) => (noise3(x * 0.14, y * 0.14, z * 0.14) > 0.7 ? rgb('#5f8a5a') : mix(rgb('#8a5f3a'), rgb('#533520'), noise3(x * 0.5, y * 0.12, z * 0.6)));
      hull(m, r, -104, 96, 42, 40, wood, (t, row, side) => (side === 1 ? t > 0.42 && t < 0.66 && row > 1 + Math.abs(t - 0.54) * 18 : t > 0.5 && t < 0.58 && row > 3) || (row === 5 && Math.sin(t * 40 + side) > 0.55));
      m.box([-30, -62, 27], [30, -4, 30], planks('#9a6e42', '#4f331d', 6, 'x'));
      m.box([-34, 52, 30], [34, 92, 34], planks('#9a6e42', '#4f331d', 6, 'x'));
      // Stern cabin
      m.box([-32, 64, 34], [32, 92, 56], wood);
      for (const x of [-18, 0, 18]) m.box([x - 5, 91.5, 41], [x + 5, 92.8, 51], flat('#e8c45a'));
      for (const y of [71, 84]) m.box([31.5, y - 4, 41], [32.8, y + 4, 50], flat('#e8c45a'));
      m.box([-34, 61, 56], [34, 94, 59], flat('#4f331d'));
      // Broken masts and a torn sail
      m.limb([0, -38, 22], [3, -38, 86], 3.4, 2.4, flat('#6b4a2c'));
      m.limb([-26, -38, 76], [30, -38, 78], 1.9, 1.9, flat('#6b4a2c'));
      for (let i = 0; i < 9; i++) m.ball([-21 + i * 5.8, -40, 64 - (i % 3) * 2], [3.5, 1.3, 13 - (i % 2) * 5], flat(i % 4 === 2 ? '#a9a290' : '#d8d2bd'));
      m.limb([8, 20, 30], [58, 42, 3], 3.2, 2.2, flat('#6b4a2c'));
      m.tube([[0, -100, 38], [0, -116, 48]], [2.6, 1.4], flat('#6b4a2c'));
      for (const y of [-52, -30, -8]) { m.limb([33, y, 23], [47, y, 22], 3.2, 2.6, flat('#34383c')); m.ball([47.5, y, 22], [0.9, 1.7, 1.7], flat('#101214')); }
      const gold: Paint = (x, y, z) => (noise3(x, y, z) > 0.5 ? rgb('#ffd94a') : rgb('#d99a1c'));
      for (let i = 0; i < 26; i++) m.ball([43 + r() * 17, 2 + (r() - 0.5) * 34, 1], [2, 2, 1], gold);
      boulders(m, r, stone('#d8c490'), [[16, -72, 28, 8], [-18, 10, 30, 8], [14, 66, 26, 7]]);
      branchCoral(m, r, [54, -66], 9, 25, '#e0559a', '#ffd6ea');
      fan(m, r, [54, 72, 0], 30, '#f2803c', '#a8481c');
      brain(m, [56, -32], 9, '#a5cf5f', '#5f8f3c');
      return m;
    }
    case 'lost_city': {
      const wall = courses('#e0dcc6', '#93a094', 8);
      const dome: Paint = (x, y, z) => (noise3(x * 0.12, y * 0.12, z * 0.12) > 0.66 ? rgb('#e6c25a') : mix(rgb('#4fb0a4'), rgb('#2f7f86'), noise3(x * 0.4, y * 0.4, z * 0.4)));
      const tower = (x: number, y: number, w: number, h: number) => { m.column([x, y, 5], w, h, wall, 16, w * 0.92); m.column([x, y, 5 + h], w * 1.15, 4, marble, 16, w * 1.15); m.ball([x, y, 9 + h], [w, w, w * 1.05], dome); m.limb([x, y, 9 + h + w], [x, y, 16 + h + w], 1, 0.4, flat('#e6c25a')); for (const a of [-0.6, 0.6]) m.ball([x + Math.cos(a) * w * 0.97, y + Math.sin(a) * w * 0.97, h * 0.72], [1.7, 1.9, 4.6], flat('#2f4f58')); };
      m.box([-86, -86, 0], [86, 86, 5], wall);
      tower(-38, 0, 28, 27);
      tower(-58, -58, 13, 46);
      tower(-58, 58, 13, 36);
      tower(56, -60, 11, 27);
      // Gate
      for (const y of [-15, 15]) m.column([58, y, 5], 5.4, 35, marble, 14, 4.8);
      m.box([50, -23, 40], [66, 23, 46], marble);
      m.cut([50, -23, 46], [66, 23, 58], [[[0, 0.5, 1], 58], [[0, -0.5, 1], 58]], marble);
      // Broken colonnade and steps
      for (const [x, y, h] of [[22, -56, 29], [-4, -66, 29], [22, 56, 15], [-4, 66, 29], [56, 60, 21], [38, 62, 9]] as const) m.column([x, y, 5], 4.6, h, marble, 12, 4.2);
      m.box([-9, -71, 34], [27, -51, 38], marble);
      for (let i = 0; i < 3; i++) m.box([-12 + i * 7, -18, 5], [0 + i * 7, 18, 14 - i * 3], marble);
      logY(m, 28, 54, 44, 10, 4.4, marble);
      m.ball([74, 42, 9], [8, 10, 6], marble);
      mixedReef(m, r, [[78, -36, 4], [20, -80, 4], [-82, 20, 4], [78, 72, 4], [6, 42, 6], [-76, -84, 3], [30, 30, 5]], 20);
      return m;
    }

    // ---------------------------------------------------------------- props for shows, never sold
    case 'show_boat':
    case 'show_crane': {
      const white: Paint = (_x, _y, z) => (z > 8 ? rgb('#d8432f') : z > 6.4 ? rgb('#1f4f66') : rgb('#f6f4ec'));
      for (let i = 0; i <= 12; i++) {
        const y = -34 + i * 5.6;
        const w = 15 * Math.pow(Math.sin(Math.min(1, 0.2 + i * 0.13) * Math.PI * 0.5), 0.8);
        for (const s of [-1, 1]) m.ball([s * w, y, 5.5], [3.4, 4.6, 6], white);
        m.ball([0, y, 2.5], [w, 4.4, 2.6], flat('#c89c62'));
      }
      for (const x of [-7, 0, 7]) m.ball([x, 35, 6], [6, 2.6, 6], white);
      m.box([-12, 8, 6], [12, 15, 9], planks('#b98a52', '#7d562e', 4, 'x'));
      if (id === ('show_boat' as SceneryId)) {
        m.add(person(KEEPER), [0, -6, 4], 1);
        m.limb([4.5, -10.5, 23], [12, -14, 33], 1.5, 1.2, flat('#d9a078'));
        m.ball([14, -15, 35], [1.4, 4.4, 1.9], flat('#9fb4c4'));
        for (const y of [20, 27]) { m.limb([2, y, 4], [2, y, 12], 4, 4.8, flat('#dfe6ea')); for (let k = 0; k < 5; k++) m.ball([(r() - 0.5) * 7 + 2, y + (r() - 0.5) * 6, 13.5], [1.2, 3, 1.2], flat('#8fa6b8')); }
      } else {
        for (const s of [-1, 1]) m.limb([s * 9, -4, 6], [2, 0, 46], 1.8, 1.5, flat('#f2b92e'));
        m.limb([-2, 0, 46], [40, 0, 50], 2, 1.6, flat('#f2b92e'));
        m.ball([40, 0, 49], 3, flat('#4d5f6c'));
        m.add(person(KEEPER), [-3, 20, 4], 1);
        m.limb([0, -16, 6], [0, -12, 14], 5.5, 5.5, flat('#5f6a70'));
      }
      return m;
    }
    case 'show_bell': {
      const brass: Paint = (x, y, z) => (z % 17 < 1.7 || (Math.atan2(y, x) * 5 + 40) % 5.24 < 0.3 ? rgb('#8a5f24') : mix(rgb('#f0c062'), rgb('#c08a34'), noise3(x * 0.2, y * 0.2, z * 0.2)));
      m.column([0, 0, 7], 23, 20, brass, 20, 22);
      m.ball([0, 0, 27], [22.5, 22.5, 21], brass);
      for (const a of [0, 1.57, -1.57]) {
        const [cx, cy] = [Math.cos(a), Math.sin(a)];
        const wide = Math.abs(cx) > 0.5;
        m.ball([cx * 21, cy * 21, 24], [wide ? 3 : 11.5, wide ? 11.5 : 3, 11.5], flat('#6f4a1a'));
        m.ball([cx * 22.4, cy * 22.4, 24], [wide ? 2.4 : 9.4, wide ? 9.4 : 2.4, 9.4], (_x, _y, z) => mix(rgb('#ffe9a0'), rgb('#8fe6f6'), Math.max(0, (z - 20) / 14)));
        // Faces at the window
        for (const k of wide ? [-3.6, 3.8] : [0]) { const p: Vec3 = wide ? [cx * 24.2, k, 22.5] : [k, cy * 24.2, 22.5]; m.ball(p, [1.6, 2.5, 2.9], flat(k > 0 ? '#8e5a3a' : '#e6b48c')); m.ball([p[0], p[1], p[2] + 2.4], [1.5, 2.6, 1.5], flat(k > 0 ? '#1d1612' : '#8a5a2e')); m.ball([p[0], p[1], p[2] - 4.2], [1.5, 3.4, 2.2], flat(k > 0 ? '#e0782f' : '#2f9fb8')); }
      }
      for (let i = 0; i < 8; i++) { const a = (i / 8) * TAU; m.ball([Math.cos(a) * 20, Math.sin(a) * 20, 4], [5, 5, 3.6], flat('#4d565c')); }
      m.tube([[0, -5, 46], [0, -5, 53], [0, 5, 53], [0, 5, 46]], [1.8, 1.8, 1.8, 1.8], flat('#8a5f24'));
      return m;
    }
    case 'show_cage': {
      const steel = flat('#aebac2');
      m.box([-19, -19, 0], [19, 19, 2], flat('#5f6a72'));
      m.add(person(FROGMAN), [0, 0, 2], 1.12);
      for (const z of [2, 24, 46]) for (const [a, b] of [[[-19, -19], [19, -19]], [[19, -19], [19, 19]], [[19, 19], [-19, 19]], [[-19, 19], [-19, -19]]] as const) m.limb([a[0], a[1], z], [b[0], b[1], z], 1.3, 1.3, steel);
      for (let i = 0; i < 6; i++) { const k = -19 + i * 7.6; for (const [x, y] of [[k, -19], [k, 19], [-19, k], [19, k]] as const) m.limb([x, y, 0], [x, y, 46], 0.85, 0.85, steel); }
      for (const s of [-1, 1]) m.limb([s * 19, s * 19, 46], [0, 0, 56], 0.9, 0.9, steel);
      for (const s of [-1, 1]) m.limb([0, s * 21, 40], [0, s * 21, 46], 4.6, 4.6, flat('#f2b92e'));
      return m;
    }
    case 'show_stand': {
      m.column([0, 0, 0], 21, 6, flat('#f4f4ee'), 20, 21);
      m.column([0, 0, 1.5], 21.8, 2.4, flat('#d8432f'), 20, 21.8);
      m.column([0, 0, 6], 19, 1, planks('#d9b077', '#9a7040', 5, 'x'), 20, 19);
      m.add(person(KEEPER), [0, 0, 7], 1);
      m.limb([1, -5.5, 30], [5, -10, 43], 1.5, 1.2, flat('#2f9fb8'));
      m.ball([5.4, -10.5, 44.5], 1.5, flat('#d9a078'));
      m.limb([-13, 10, 7], [-13, 10, 14], 4, 4.6, flat('#dfe6ea'));
      return m;
    }

    // ---------------------------------------------------------------- toys
    case 'bubble_maker':
      boulders(m, r, reefRock, [[0, 0, 15, 7]]);
      m.column([0, 0, 4], 7, 7, flat('#4a5f6c'), 14, 6);
      m.ball([0, 0, 11], [4.4, 4.4, 1.4], flat('#a8f0ff'));
      if (posing.still) bubbles(m, r, [0, 0, 12], 40, 42, 19);
      return m;
    case 'float_rings':
      for (const [x, y, c, d, lift] of [[-7, -7, '#f0503c', '#ffffff', 2.6], [8, 2, '#ffd23c', '#3f8fd8', 2.6], [-6, 12, '#4fc86a', '#ffffff', 2.6]] as const) for (let i = 0; i < 26; i++) { const a = (i / 26) * TAU; m.ball([x + Math.cos(a) * 8, y + Math.sin(a) * 8, lift], 2.5, flat(Math.floor(i / 3.3) % 2 ? c : d)); }
      return m;
    case 'haul_out_dock': {
      for (const x of [-26, 0, 26]) m.limb([x, -34, 2], [x, 34, 2], 6, 6, flat('#3f7fb0'));
      m.box([-36, -38, 6], [36, 38, 11], planks('#d9b077', '#8a6236', 8, 'x'));
      m.cut([30, -15, -3], [52, 15, 11], [[[0.5, 0, 1], 29]], planks('#c89c62', '#7d562e', 6, 'x'));
      for (const [x, y] of [[-34, -36], [-34, 36], [34, -36], [34, 36]] as const) { m.limb([x, y, 9], [x, y, 19], 2.4, 2.4, flat('#f2f2ea')); m.ball([x, y, 19], 2.9, flat('#e0503c')); }
      m.ball([-14, 15, 16], 6, (x, y, z) => (Math.floor((Math.atan2(y - 15, x + 14) + 4) * 1.6) % 2 ? rgb('#e0503c') : z > 20 ? rgb('#3f8fd8') : rgb('#fbfbf4')));
      return m;
    }
    case 'ice_floe': {
      const ice: Paint = (x, y, z) => mix(rgb('#8fcbe6'), rgb('#ffffff'), Math.min(1, Math.max(0, z / 26) + noise3(x * 0.12, y * 0.12, z * 0.2) * 0.75));
      for (const [x, y, w, d] of [[0, 0, 34, 30], [-14, 14, 24, 25], [16, -14, 24, 23], [12, 20, 20, 16]] as const) m.ball([x, y, 1], [w, d, 9], ice);
      for (const [x, y, s, h] of [[-18, -8, 13, 30], [-8, -20, 10, 21], [-22, 12, 10, 20]] as const) crags(m, r, ice, [[x, y, s, h]]);
      return m;
    }
    default:
      return null;
  }
}

function seagrassTuft(m: Model, r: R, [x, y]: At): void {
  for (let i = 0; i < 12; i++) { const a = r() * TAU; const h = 8 + r() * 9; m.limb([x + Math.cos(a) * 4, y + Math.sin(a) * 4, 0], [x + Math.cos(a) * 7, y + Math.sin(a) * 7, h], 0.9, 0.5, flat(i % 2 ? '#4f9a4a' : '#74bb58')); }
}
