import { posing } from './posing';
import { BUILDING_CATALOG } from '../data/catalog';
import type { BuildingId } from '../types/entities';
import { buildAnimalModel } from './animalModels';
import { flat, mix, Model, noise3, rgb, type Paint, type RGB, type Vec3 } from './model3d';

/**
 * Every guest building and decoration, built from a few solids. The front looks along +x and the
 * width runs along y. One tile is TILE units square.
 */
export const TILE = 45.25;

const n2 = (a: number, b: number) => noise3(a, b, 3.5);
const shadeOf = (c: RGB, k: number): RGB => [c[0] * k, c[1] * k, c[2] * k];

const plaster = (hex: string): Paint => {
  const c = rgb(hex);
  return (x, y, z) => shadeOf(c, 0.95 + noise3(x * 0.35 + 9, y * 0.35 + 9, z * 0.35) * 0.1);
};
/** Upright boards. */
const boards = (hex: string, w = 4): Paint => {
  const c = rgb(hex);
  return (x, y, z) => {
    const u = x + y + 400;
    const k = Math.floor(u / w);
    return shadeOf(c, u - k * w < 0.7 ? 0.68 : 0.9 + (((k * 7) % 5) / 5) * 0.16 + noise3(k, z * 0.4, 2) * 0.06);
  };
};
/** Boards lying flat, one above the other. */
const siding = (hex: string, w = 4): Paint => {
  const c = rgb(hex);
  return (x, y, z) => {
    const k = Math.floor(z / w);
    return shadeOf(c, z - k * w < 0.7 ? 0.72 : 0.94 + noise3(k * 3, (x + y) * 0.12, 1) * 0.12);
  };
};
const bricks = (hex: string, mortar = '#cdbfa8'): Paint => {
  const c = rgb(hex);
  const m = rgb(mortar);
  return (x, y, z) => {
    const row = Math.floor(z / 3);
    const u = x + y + (row % 2) * 3 + 400;
    const k = Math.floor(u / 6);
    if (z - row * 3 < 0.55 || u - k * 6 < 0.55) return mix(c, m, 0.55);
    return shadeOf(c, 0.88 + (((k * 13 + row * 7) % 9) / 9) * 0.24);
  };
};
const shingles = (hex: string, w = 4): Paint => {
  const c = rgb(hex);
  return (x, y, z) => {
    const row = Math.floor(z / 2.6 + 100);
    const u = x + y + (row % 2) * (w / 2) + 400;
    const k = Math.floor(u / w);
    return shadeOf(c, (z / 2.6 + 100 - row < 0.24 ? 0.72 : 0.92) + (((k * 11 + row * 5) % 7) / 7) * 0.16);
  };
};
const thatch = (hex: string): Paint => {
  const c = rgb(hex);
  return (x, y, z) => shadeOf(c, 0.7 + noise3((x + y) * 1.3, z * 0.25, 7) * 0.5 + (Math.floor(z / 5) % 2) * 0.05);
};
const striped = (a: string, b: string, w = 5): Paint => {
  const p = rgb(a);
  const q = rgb(b);
  return (_x, y) => (Math.floor((y + 500) / w) % 2 ? p : q);
};
const glass = (hex: string): Paint => {
  const c = rgb(hex);
  const w: RGB = [240, 250, 252];
  return (x, y, z) => mix(c, w, ((x - y + z * 1.6 + 400) % 17 < 4 ? 0.45 : 0.08) + n2(x * 0.1, z * 0.1) * 0.1);
};
const leafy = (dark: string, light: string): Paint => {
  const a = rgb(dark);
  const b = rgb(light);
  return (x, y, z) => mix(a, b, Math.max(0, Math.min(1, (noise3(x * 0.8 + 20, y * 0.8 + 20, z * 0.8) - 0.25) * 1.8)));
};
const carved = (hex: string): Paint => {
  const c = rgb(hex);
  return (x, y, z) => shadeOf(c, 0.84 + noise3(x * 0.6 + 4, y * 0.6 + 4, z * 0.6) * 0.28);
};
const paving = (hex: string): Paint => {
  const c = rgb(hex);
  return (x, y) => shadeOf(c, (x + 400) % 11 < 0.8 || (y + 400) % 11 < 0.8 ? 0.82 : 0.96 + n2(x * 0.5, y * 0.5) * 0.08);
};
const waterPaint: Paint = (x, y) => mix(rgb('#2f93bb'), rgb('#9fe2f0'), n2(x * 0.22, y * 0.5) > 0.6 ? 0.7 : 0.15);

const WOOD = '#8a5f38';
const PANE = flat('#6fb2c9');
const FRAME = flat('#f1ead8');

function win(m: Model, face: 'x' | '-x' | 'y' | '-y', at: number, u: number, z: number, w: number, h: number, pane: Paint = PANE, frame: Paint = FRAME): void {
  const s = face.startsWith('-') ? -1 : 1;
  const put = (grow: number, out: number, paint: Paint) => {
    const a = Math.min(at, at + s * out);
    const b = Math.max(at, at + s * out);
    const lo: Vec3 = face.endsWith('x') ? [a, u - w / 2 - grow, z - grow] : [u - w / 2 - grow, a, z - grow];
    const hi: Vec3 = face.endsWith('x') ? [b, u + w / 2 + grow, z + h + grow] : [u + w / 2 + grow, b, z + h + grow];
    m.box(lo, hi, paint);
  };
  put(1, 0.5, frame);
  put(0, 0.9, pane);
}

const door = (m: Model, face: 'x' | '-x' | 'y' | '-y', at: number, u: number, w = 11, h = 21, colour = '#6b4427') =>
  win(m, face, at, u, 1.5, w, h, boards(colour, 3), flat('#4a3220'));

function slab(m: Model, hx: number, hy: number, hex = '#b9b09a'): void {
  m.box([-hx, -hy, 0], [hx, hy, 1.5], paving(hex));
}

/** Round sign or lamp facing the front. */
const disc = (m: Model, x: number, y: number, z: number, r: number, paint: Paint) => m.ball([x, y, z], [1.2, r, r], paint);

function flowers(m: Model, x0: number, x1: number, y0: number, y1: number, z: number, colours: readonly string[], n: number, size = 1.5): void {
  for (let i = 0; i < n; i++) {
    const x = x0 + ((i * 0.618) % 1) * (x1 - x0);
    const y = y0 + ((i * 0.377 + 0.2) % 1) * (y1 - y0);
    m.ball([x, y, z + ((i * 7) % 3) * 0.6], size, flat(colours[i % colours.length]));
  }
}

function person(m: Model, x: number, y: number, z: number, shirt: string, hat = '#f0ece0'): void {
  m.ball([x, y, z + 5], [2.6, 3.4, 5.5], flat(shirt));
  m.ball([x, y, z + 13], 2.9, flat('#e2b18a'));
  m.ball([x - 0.4, y, z + 15], [3.1, 3.1, 1.8], flat(hat));
}

/** One-tile kiosk: counter at the front, awning, and whatever sits on the roof. */
function stall(m: Model, wall: Paint, a: string, b: string, inside = '#4a382a', shirt = '#ffffff'): void {
  slab(m, 21, 21);
  m.box([-15, -16, 1.5], [-13, 16, 34], wall);
  m.box([-15, -16, 1.5], [8, -14, 34], wall);
  m.box([-15, 14, 1.5], [8, 16, 34], wall);
  m.box([-13, -14, 1.5], [-12, 14, 33], flat(inside));
  m.box([5, -16, 1.5], [9, 16, 14], wall);
  m.box([3, -17, 14], [11, 17, 15.6], flat('#e9dcc0'));
  m.box([7, -16, 28], [9, 16, 34], wall);
  person(m, -3, 3, 11, shirt);
  m.box([-16, -17, 34], [9, 17, 36], flat('#efe6d0'));
  m.slope(8, 21, -18, 18, 34, 25, 1.6, striped(a, b, 4.5));
}

/** Rectangular building with a ridged roof, windows all round and a front door. */
function house(m: Model, hx: number, hy: number, h: number, wall: Paint, roof: Paint, rise: number, axis: 'x' | 'y', hip = 0, opts: { back?: number; front?: number; windows?: boolean; over?: number } = {}): void {
  const x0 = opts.back ?? -hx;
  const x1 = opts.front ?? hx;
  const over = opts.over ?? 3;
  m.box([x0, -hy, 1.5], [x1, hy, h], wall);
  m.box([x0 - 0.6, -hy - 0.6, 1.5], [x1 + 0.6, hy + 0.6, 5], flat('#8d8676'));
  m.roof([x0 - over, -hy - over, h], [x1 + over, hy + over, h + rise], axis, roof, hip);
  m.box([x0 - over, -hy - over, h - 1.4], [x1 + over, hy + over, h], flat('#e6dcc4'));
  if (opts.windows === false) return;
  const row = (face: 'x' | '-x' | 'y' | '-y', at: number, from: number, to: number) => {
    const count = Math.max(1, Math.floor((to - from) / 17));
    for (let i = 0; i < count; i++) win(m, face, at, from + ((i + 0.5) * (to - from)) / count, h * 0.42, 8, h * 0.34);
  };
  row('y', hy, x0 + 2, x1 - 2);
  row('-y', -hy, x0 + 2, x1 - 2);
  row('-x', x0, -hy + 2, hy - 2);
}

const statueOf = (m: Model, species: string, paint: Paint, scale: number, z: number, x = 0, y = 0) =>
  m.add(buildAnimalModel(species, 'walk', -1), [x, y, z], scale, paint);

function plinth(m: Model, r: number, h: number, hex = '#c3bba8'): void {
  m.box([-r - 2, -r - 2, 0], [r + 2, r + 2, 2.5], carved(hex));
  m.box([-r, -r, 2.5], [r, r, h - 2], carved(hex));
  m.box([-r - 1, -r - 1, h - 2], [r + 1, r + 1, h], carved('#d8d1bf'));
}

function parasol(m: Model, x: number, y: number, z: number, r: number, a: string, b: string): void {
  m.column([x, y, 0], 0.8, z + 6, flat('#e9e2d0'), 6);
  const p = rgb(a);
  const q = rgb(b);
  m.column([x, y, z], r, r * 0.55, (px, py) => (Math.floor(((Math.atan2(py - y, px - x) + Math.PI) / (Math.PI * 2)) * 8 + 0.001) % 2 ? p : q), 8, 0.5);
}

const BUILDERS: Record<string, (m: Model) => void> = {
  burger_stand: (m) => {
    stall(m, plaster('#f0dfb8'), '#cc4435', '#fbf4e4', '#5a3a26', '#cc4435');
    m.ball([-2, 0, 39.5], [8, 8, 3], flat('#c98a45'));
    m.box([-9, -8, 41], [5, 8, 42.4], flat('#6da544'));
    m.ball([-2, 0, 43.4], [8.4, 8.4, 2.2], flat('#6b3d22'));
    m.box([-9, -8, 44.6], [5, 8, 45.6], flat('#f0b93a'));
    m.ball([-2, 0, 46], [8.2, 8.2, 5.4], (x, y, z) => (z > 48 && noise3(x * 0.9, y * 0.9, z) > 0.68 ? rgb('#fff2cf') : rgb('#d99a4e')));
  },
  lemonade_kiosk: (m) => {
    stall(m, boards('#f4ecd4', 5), '#e8b430', '#fdf7e6', '#5b6a48', '#e8b430');
    m.column([-2, 0, 36], 6, 13, (_x, _y, z) => (z > 45 ? rgb('#fdf6dc') : rgb('#f4d64f')), 12, 7.4);
    m.ball([2.5, 5.5, 50], [2, 5, 5], flat('#f6e05a'));
    m.limb([-3, -2, 44], [-5, -5, 57], 0.9, 0.9, flat('#d9504a'));
  },
  gift_shop: (m) => {
    slab(m, 21, 21);
    house(m, 16, 17, 30, plaster('#ead9b6'), shingles('#2f7044'), 15, 'y', 0, { front: 14 });
    door(m, 'x', 14, 9, 9, 20, '#2f6a42');
    win(m, 'x', 14, -5, 7, 14, 14, glass('#8cc7d8'));
    m.ball([16, -8, 10], [1.4, 2.4, 3], flat('#d9a44a'));
    m.ball([16, -3, 10], [1.4, 2.4, 3], flat('#222222'));
    m.slope(14, 21, -17, 5, 27, 22, 1.4, striped('#2f7044', '#fbf4e4', 4));
    m.box([15, 6, 24], [16.4, 13, 30], flat('#e8c14e'));
  },
  restroom: (m) => {
    slab(m, 21, 21);
    house(m, 15, 17, 27, bricks('#c8b79c', '#e8dfcc'), shingles('#3f7499'), 13, 'y', 8, { front: 14, windows: false });
    door(m, 'x', 14, 9, 8, 19, '#3a6d92');
    door(m, 'x', 14, -9, 8, 19, '#a8506a');
    disc(m, 15, 9, 24.5, 2.6, flat('#f4f1e6'));
    disc(m, 15, -9, 24.5, 2.6, flat('#f4f1e6'));
    win(m, 'y', 17, 0, 15, 14, 6);
    win(m, '-y', -17, 0, 15, 14, 6);
  },
  park_bench: (m) => {
    for (const y of [-13, 13]) m.box([-5, y - 1, 0], [6, y + 1, 9], flat('#3d4146'));
    for (const x of [-4, -0.5, 3]) m.box([x, -16, 9], [x + 2.6, 16, 10.6], boards('#a8743f', 40));
    for (const z of [13, 17]) m.box([-6.5, -16, z], [-5, 16, z + 2.6], boards('#a8743f', 40));
    for (const y of [-13, 13]) m.box([-6.5, y - 1, 9], [-5.2, y + 1, 20], flat('#3d4146'));
  },
  trash_can: (m) => {
    m.column([0, 0, 0], 6.5, 15, boards('#4a7a50', 2.6), 12, 7.2);
    m.column([0, 0, 15], 8, 2, flat('#2f4f35'), 12);
    m.ball([0, 0, 17], [6.6, 6.6, 5], flat('#3a6241'));
    m.box([4, -3.4, 17], [7, 3.4, 20], flat('#16201a'));
  },
  donation_box: (m) => {
    m.box([-2, -2, 0], [2, 2, 15], flat('#6b4a2c'));
    m.box([-6, -8, 15], [6, 8, 27], glass('#a9d6dc'));
    m.box([-5, -7, 15.5], [5, 7, 20], (x, y) => (n2(x, y) > 0.5 ? rgb('#e6c04a') : rgb('#7fae66')));
    m.roof([-8, -10, 27], [8, 10, 33], 'y', shingles('#c9493b'));
    m.ball([7, 0, 30], [1, 2.6, 2.4], flat('#fff4d8'));
  },
  show_grandstand: (m) => {
    slab(m, 21, 22, '#c4c9cc');
    for (let i = 0; i < 4; i++) {
      m.box([-18 + i * 8, -20, 1.5], [-10 + i * 8, 20, 27 - i * 7], plaster('#d9dfe2'));
      m.box([-18 + i * 8, -19, 27 - i * 7], [-14 + i * 8, 19, 28.5 - i * 7], flat(i % 2 ? '#e8b83c' : '#2f7fae'));
    }
    for (const y of [-19, 19]) m.column([-17, y, 27], 1, 22, flat('#5e6a72'), 6);
    m.slope(-21, 6, -22, 22, 50, 45, 1.8, striped('#2f7fae', '#f6f3ea', 6));
    for (const y of [-19, 19]) m.limb([-17, y, 40], [3, y, 45], 0.8, 0.8, flat('#5e6a72'));
  },

  hotdog_cart: (m) => {
    m.box([-8, -14, 7], [8, 14, 21], (_x, _y, z) => (z > 17 ? rgb('#f2c744') : rgb('#cf4636')));
    m.box([-9, -15, 21], [9, 15, 22.5], flat('#d9dcdc'));
    for (const s of [-10, 10]) m.ball([9, s, 6], [1.4, 6, 6], (_x, y, z) => (Math.hypot(y - s, z - 6) > 4.6 ? rgb('#26221e') : rgb('#c9b27a')));
    for (const s of [-10, 10]) m.ball([-9, s, 6], [1.4, 6, 6], flat('#26221e'));
    parasol(m, -2, 0, 40, 19, '#cf4636', '#f8e9b8');
    m.ball([4, 0, 25], [3, 9, 2.6], flat('#d9a45c'));
    m.ball([4.4, 0, 26.6], [2, 10.4, 1.9], flat('#a8432e'));
    person(m, -13, 2, 6, '#ffffff', '#cf4636');
  },
  popcorn_cart: (m) => {
    m.box([-8, -11, 8], [8, 11, 18], striped('#c93d3d', '#fbf5e6', 3.6));
    m.box([-7, -10, 18], [7, 10, 34], glass('#dfeef0'));
    for (let i = 0; i < 16; i++) m.ball([7 - (i % 3) * 3, -8 + ((i * 5) % 17), 20 + (i % 4) * 1.8], 2.3, flat(i % 3 ? '#fff3c4' : '#f6dc85'));
    m.box([-9, -12, 34], [9, 12, 36], flat('#b7902e'));
    m.roof([-9, -12, 36], [9, 12, 45], 'y', striped('#c93d3d', '#fbf5e6', 3.6), 8);
    m.ball([0, 0, 46], 2, flat('#e8c14e'));
    for (const s of [-1, 1]) m.ball([9, s * 7, 6.5], [1.2, 6.5, 6.5], (_x, y, z) => (Math.hypot(y - s * 7, z - 6.5) > 5.2 || Math.abs(y - s * 7) < 0.6 || Math.abs(z - 6.5) < 0.6 ? rgb('#b7902e') : rgb('#5a2020')));
  },
  ice_cream_parlor: (m) => {
    stall(m, plaster('#f6d7e2'), '#7fc4c0', '#fdf8ee', '#8a5a6a', '#7fc4c0');
    m.column([-2, 0, 36], 2, 14, (x, y, z) => ((Math.floor(z / 2.6) + Math.floor((x + y + 60) / 2.6)) % 2 ? rgb('#d9a35a') : rgb('#b87f3c')), 10, 6);
    m.ball([-2, 0, 52], 6.6, flat('#f7a9bf'));
    m.ball([-2, 0, 58], 5.4, flat('#fbf0d0'));
    m.ball([-2, 0, 64], 1.8, flat('#c92f3f'));
  },
  pizza_oven: (m) => {
    slab(m, 21, 21);
    m.box([-16, -17, 1.5], [10, 17, 22], bricks('#b3694a'));
    m.ball([-4, 0, 22], [14, 16, 17], (x, y, z) => mix(rgb('#d9b48c'), rgb('#a87d58'), noise3(x * 0.5, y * 0.5, z * 0.5)));
    m.column([-13, 0, 26], 3.6, 26, bricks('#8a4a34'), 8);
    m.box([9, -8, 14], [11, 8, 23], flat('#2a1a12'));
    m.ball([10.6, 0, 16], [1, 5, 3.6], flat('#f0872c'));
    m.ball([10.8, 0, 15.4], [1, 3, 2.4], flat('#f9d34c'));
    m.box([9, -17, 12], [14, 17, 13.6], flat('#d8c9a8'));
    m.ball([12, 11, 14.6], [4, 5, 1], (x, y) => (n2(x * 0.9, y * 0.9) > 0.62 ? rgb('#c4392c') : rgb('#f0c75a')));
    m.slope(9, 20, -18, 18, 36, 28, 1.6, striped('#3d7d47', '#fbf4e4', 5));
    for (const y of [-17, 17]) m.box([18, y - 0.8, 1.5], [19.5, y + 0.8, 29], flat(WOOD));
  },
  coffee_bar: (m) => {
    stall(m, boards('#75503a', 4), '#4b382b', '#e6d3b0', '#2f2018', '#3d6b4f');
    m.column([-2, 0, 36], 6, 11, flat('#f6f1e4'), 12, 8);
    m.ball([-2, 0, 46.4], [7, 7, 1.4], flat('#5a3822'));
    m.tube([[-2, 8, 44], [-2, 13, 43], [-2, 8, 38.5]], [1.3, 1.3, 1.3], flat('#f6f1e4'));
    for (const k of [-2.5, 2.5]) m.tube([[-2, k, 50], [-2, k + 2, 54], [-2, k - 1, 59]], [0.8, 1, 0.5], flat('#f4f6f6'));
  },
  jungle_cafe: (m) => {
    slab(m, 43, 43, '#b48a5a');
    house(m, 0, 38, 32, boards('#b98a55', 5), thatch('#c7a55c'), 30, 'y', 26, { back: -38, front: 4, over: 6 });
    door(m, 'x', 4, 16, 12, 23);
    win(m, 'x', 4, -13, 12, 24, 13, flat('#3a2a1c'));
    m.box([4, -28, 10], [8, 2, 12], flat('#d9b377'));
    m.slope(4, 14, -30, 4, 30, 25, 1.4, striped('#6f8f3f', '#f6efd6', 5));
    for (const [y, c] of [[-22, '#6f8f3f'], [12, '#d8743a']] as const) {
      parasol(m, 28, y, 28, 14, c, '#fbf4e4');
      m.column([28, y, 11], 7, 1.6, flat('#e9dcc0'), 10);
      for (const k of [-10, 10]) m.column([28, y + k, 1.5], 3, 6.5, flat(WOOD), 8);
    }
    m.ball([36, 34, 7], [6, 6, 8], leafy('#2f5a1d', '#86b23c'));
    m.ball([36, -38, 7], [5, 5, 7], leafy('#2f5a1d', '#86b23c'));
  },
  grand_restaurant: (m) => {
    slab(m, 43, 65, '#c9bfa6');
    house(m, 0, 60, 34, plaster('#f1e6cf'), shingles('#93493a', 5), 24, 'y', 22, { back: -40, front: 8 });
    // Entrance wing with its own gable
    m.box([8, -14, 1.5], [22, 14, 36], plaster('#f1e6cf'));
    m.roof([4, -17, 36], [25, 17, 54], 'x', shingles('#93493a', 5));
    door(m, 'x', 22, 0, 14, 24, '#7a3c2c');
    for (const y of [-42, -26, 26, 42]) win(m, 'x', 8, y, 9, 11, 17, glass('#9fd0d8'));
    m.box([22, -10, 27], [23, 10, 33], flat('#e6c25a'));
    m.box([-30, 40, 34], [-20, 50, 66], bricks('#a8563f'));
    for (const y of [-48, -30, 30, 48]) {
      m.column([31, y, 10], 6.4, 1.5, flat('#fdfaf0'), 10);
      m.column([31, y, 1.5], 1.2, 9, flat('#5a5348'), 6);
      for (const k of [-8.5, 8.5]) m.column([31, y + k, 1.5], 2.8, 6, flat('#7a4b30'), 8);
    }
    for (const y of [-39, 39]) parasol(m, 31, y, 27, 15, '#93493a', '#fbf4e4');
    for (const y of [-62, -18, 18, 62]) m.ball([39, y, 6], [4.4, 4.4, 6.4], leafy('#2f5a1d', '#7fae3a'));
  },
  toy_store: (m) => {
    slab(m, 21, 43);
    house(m, 0, 39, 32, plaster('#6d95c4'), shingles('#dcae40', 4), 18, 'y', 12, { back: -17, front: 13 });
    door(m, 'x', 13, 0, 12, 23, '#c4433a');
    for (const y of [-22, 22]) win(m, 'x', 13, y, 6, 21, 17, glass('#cfe9ee'));
    for (const [y, c] of [[-27, '#b87d3f'], [-18, '#f2f2ec'], [18, '#d9a44a'], [27, '#7d8287']] as const) {
      m.ball([15, y, 10], [2, 3.4, 4], flat(c));
      m.ball([15.4, y, 15], [1.8, 2.8, 2.6], flat(c));
    }
    m.slope(13, 21, -40, 40, 29, 24, 1.4, striped('#c4433a', '#fdf7e6', 5));
    // A bear the size of the roof
    m.ball([4, 0, 48], [9, 10, 11], flat('#b87d3f'));
    m.ball([7, 0, 62], [8, 9, 8], flat('#c58b4b'));
    m.pair((s) => m.ball([6, s * 7.4, 69], 3, flat('#b87d3f')));
    m.ball([14.5, 0, 60], [2.6, 3.6, 3], flat('#ecd2a4'));
    m.pair((s) => m.ball([14, s * 3.4, 65], 1, flat('#1d1612')));
    m.ball([16.8, 0, 61.4], 1.2, flat('#1d1612'));
  },
  balloon_stand: (m) => {
    m.box([-7, -11, 0], [7, 11, 16], striped('#cf4d6a', '#fdf3e2', 4));
    m.box([-8, -12, 16], [8, 12, 17.6], flat('#e9dcc0'));
    const cs = ['#d9483b', '#3f86c0', '#f0c23e', '#56a552', '#b45aa8', '#ef8a3a', '#6cc4cc'];
    for (let i = 0; i < 13; i++) {
      const a = i * 2.4;
      const r = 4 + (i % 4) * 3;
      const p: Vec3 = [Math.cos(a) * r - 2, Math.sin(a) * r, 40 + ((i * 5) % 14)];
      m.limb([-2, 0, 18], p, 0.35, 0.35, flat('#efe8d8'));
      m.ball(p, [4, 4, 4.8], flat(cs[i % cs.length]));
    }
    person(m, -12, 4, 5, '#cf4d6a');
  },
  photo_booth: (m) => {
    slab(m, 20, 20);
    m.box([-12, -15, 1.5], [6, 15, 36], boards('#3f7f86', 5));
    m.box([-13, -16, 36], [8, 16, 39], flat('#e9e3d2'));
    m.box([6, 1, 6], [7, 13, 30], flat('#a83a3a'));
    m.box([6, -13, 8], [6.8, -2, 28], flat('#f2e6c4'));
    m.add(buildAnimalModel('african_lion', 'walk', -1), [8, -8, 8], 0.34);
    m.ball([0, 0, 43], [6, 5, 5], flat('#2c3138'));
    m.ball([6, 0, 43], [2, 3.6, 3.6], flat('#9fd0e0'));
    m.box([-4, -5, 47], [2, 5, 49], flat('#2c3138'));
  },
  large_restroom: (m) => {
    slab(m, 21, 43);
    house(m, 0, 39, 28, bricks('#cdbda2', '#ece4d2'), shingles('#4b7f98', 5), 16, 'y', 12, { back: -17, front: 12, windows: false });
    m.box([12, -9, 1.5], [17, 9, 28], plaster('#efe9da'));
    m.roof([9, -11, 28], [20, 11, 38], 'x', shingles('#4b7f98', 5));
    disc(m, 17.6, 0, 22, 5, flat('#2f6d92'));
    m.ball([18.6, -1.8, 22], [0.8, 1, 3], flat('#ffffff'));
    m.ball([18.6, 1.8, 22], [0.8, 1, 3], flat('#ffffff'));
    door(m, 'x', 12, 22, 9, 20, '#3a6d92');
    door(m, 'x', 12, -22, 9, 20, '#a8506a');
    for (const y of [-34, 34]) m.ball([17, y, 5], [4, 5, 6], leafy('#2f5a1d', '#86b23c'));
    for (const x of [-10, 3]) for (const f of ['y', '-y'] as const) win(m, f, f === 'y' ? 39 : -39, x, 15, 7, 7);
  },
  picnic_table: (m) => {
    m.box([-5, -13, 10], [5, 13, 11.6], boards('#b07e4c', 30));
    for (const x of [-11, 9]) m.box([x, -13, 5.6], [x + 3.4, 13, 7], boards('#a06f40', 30));
    for (const y of [-9, 9]) {
      m.box([-1, y - 0.8, 0], [1, y + 0.8, 10], flat(WOOD));
      m.box([-10, y - 0.8, 4], [11, y + 0.8, 5.6], flat(WOOD));
      m.box([-10, y - 0.8, 0], [-8, y + 0.8, 5], flat(WOOD));
      m.box([9, y - 0.8, 0], [11, y + 0.8, 5], flat(WOOD));
    }
    parasol(m, 0, 0, 31, 17, '#cc4f43', '#fbf4e4');
    m.ball([2, 6, 12.6], [2.4, 2.4, 1.4], flat('#d9b04a'));
  },
  compost_yard: (m) => {
    slab(m, 43, 43, '#a4917a');
    const bay = boards('#7b5a39', 5);
    m.box([-40, -40, 1.5], [-37, 12, 20], bay);
    for (const y of [-40, -15, 10]) m.box([-40, y, 1.5], [0, y + 2.4, 18], bay);
    const soil = (d: string, l: string): Paint => (x, y, z) => mix(rgb(d), rgb(l), noise3(x * 0.6, y * 0.6, z * 0.6));
    m.ball([-20, -26, 3], [17, 11, 15], soil('#4c3b22', '#7c6a3c'));
    m.ball([-20, -1, 3], [17, 11, 12], soil('#35291a', '#5b472b'));
    house(m, 0, 12, 24, siding('#8a6a44', 5), shingles('#4f6b34'), 12, 'x', 0, { back: -38, front: -8, over: 3 });
    for (let i = 0; i < 6; i++) m.ball([14 + (i % 3) * 9, -30 + Math.floor(i / 3) * 9, 5], [4.4, 5, 3.8], flat(i % 2 ? '#d9c79c' : '#cbb78a'));
    m.ball([24, 18, 9], [9, 6, 5], flat('#5f8a4a'));
    m.ball([34, 18, 5], [1.4, 5, 5], flat('#26221e'));
    m.pair((s) => m.limb([18, 18 + s * 5, 9], [4, 18 + s * 5, 12], 0.9, 0.9, flat(WOOD)));
  },

  reptile_house: (m) => {
    slab(m, 43, 65, '#c9b98f');
    m.box([-40, -60, 1.5], [14, 60, 32], plaster('#d2b178'));
    m.box([-41, -61, 32], [15, 61, 35], flat('#efe2c2'));
    m.box([-30, -50, 35], [4, 50, 44], glass('#8fcfc0'));
    m.roof([-30, -50, 44], [4, 50, 56], 'y', glass('#a9e0cf'));
    for (let y = -50; y <= 50; y += 12.5) m.box([-30.4, y - 0.7, 35], [4.4, y + 0.7, 44], flat('#4c6b5a'));
    m.box([14, -18, 1.5], [22, 18, 40], plaster('#c39a5c'));
    door(m, 'x', 22, 0, 18, 24, '#3b5a2c');
    // A python around the entrance
    const scales: Paint = (x, y, z) => (noise3(x * 0.4, y * 0.4, z * 0.4) > 0.5 ? rgb('#5f8a32') : rgb('#c9b04a'));
    m.tube([[24, 20, 2], [25, 15, 16], [24, 13, 32], [23, 4, 42], [24, -8, 44], [26, -14, 38]], [3, 3.2, 3.2, 3.2, 3, 3.4], scales);
    m.ball([29, -16, 36], [4.6, 3.4, 2.8], scales);
    m.ball([32, -14.4, 37.4], 0.8, flat('#1d1612'));
    for (const y of [-44, -31, 31, 44]) win(m, 'x', 14, y, 10, 9, 14, glass('#3f6a48'));
    for (const y of [-54, 54]) m.ball([30, y, 8], [7, 7, 9], leafy('#3a5a1d', '#9ab24c'));
    for (const y of [-38, 38]) m.column([31, y, 0], 3, 17, flat('#5f8a4a'), 8);
  },
  insect_house: (m) => {
    slab(m, 43, 43, '#b7a27c');
    m.column([-6, 0, 1.5], 32, 27, boards('#8c6f4c', 5), 8);
    m.column([-6, 0, 28.5], 36, 20, shingles('#c4722f', 5), 8, 7);
    door(m, 'x', 26, 0, 13, 22, '#4a3220');
    // Ladybird on the roof
    const red: Paint = (x, y, z) => (Math.abs(y) < 0.9 || noise3(x * 0.28 + 3, y * 0.28 + 3, z * 0.28) > 0.64 ? rgb('#1b1614') : rgb('#d2382c'));
    m.ball([-6, 0, 49], [13, 11, 9], red);
    m.ball([6.5, 0, 49], [5, 6, 5], flat('#1b1614'));
    m.pair((s) => {
      m.limb([10, s * 2, 52], [15, s * 5, 58], 0.7, 0.7, flat('#1b1614'));
      m.ball([15, s * 5, 58], 1.3, flat('#1b1614'));
      m.ball([10.6, s * 2.6, 50.6], 1.2, flat('#f4f1e6'));
    });
    for (const [x, y] of [[34, 26], [34, -26], [-36, 34]] as const) m.ball([x, y, 6], [7, 7, 8], leafy('#2f5a1d', '#86b23c'));
    for (const y of [-19, 19]) win(m, 'x', 19, y, 11, 8, 11);
  },
  butterfly_garden: (m) => {
    slab(m, 43, 43, '#c9c3ae');
    m.box([-34, -36, 1.5], [16, 36, 6], plaster('#efe9da'));
    const g = glass('#bfe6d6');
    const ribs: Paint = (x, y, z) => ((y + 400) % 12 < 1.3 || (x + 400) % 12 < 1.3 ? rgb('#f6f4ea') : g(x, y, z));
    m.box([-34, -36, 6], [16, 36, 26], ribs);
    m.roof([-35, -37, 26], [17, 37, 46], 'y', ribs, 14);
    m.box([16, -10, 1.5], [25, 10, 25], ribs);
    m.roof([14, -12, 25], [27, 12, 34], 'x', ribs);
    door(m, 'x', 25, 0, 10, 20, '#5f8f7f');
    for (const [y, c, d] of [[-24, '#e0762e', '#2b1d14'], [24, '#4f8fd0', '#1e2a3c']] as const) {
      m.pair((s) => {
        m.ball([32, y + s * 5, 22], [1.4, 5, 6], (_x, py, z) => (Math.hypot(py - y - s * 5, z - 22) > 4.4 ? rgb(d) : rgb(c)));
        m.ball([32, y + s * 3.6, 15], [1.4, 3.6, 4], flat(c));
      });
      m.limb([32.6, y, 12], [32.6, y, 26], 1.1, 1.1, flat(d));
      m.limb([32, y, 0], [32, y, 12], 0.7, 0.7, flat('#5f7f3a'));
    }
    flowers(m, 22, 40, -40, -13, 4, ['#e85a7a', '#f2c744', '#ffffff', '#9a5ac0'], 26, 2);
    flowers(m, 22, 40, 13, 40, 4, ['#f2873a', '#f2c744', '#ffffff', '#d9483b'], 26, 2);
  },
  grand_aviary: (m) => {
    slab(m, 65, 65, '#b9b59c');
    m.ball([-4, 0, 2], [52, 54, 3], leafy('#3f6b2a', '#8fb84a'));
    // Planting and birds inside, seen through the netting
    m.limb([-14, 6, 0], [-14, 6, 40], 2.4, 1.6, flat('#7a5a3a'));
    m.ball([-14, 6, 45], [15, 15, 10], leafy('#2f6b28', '#8cc046'));
    m.limb([10, -22, 0], [10, -22, 26], 2, 1.4, flat('#7a5a3a'));
    m.ball([10, -22, 30], [11, 11, 8], leafy('#2f5a1d', '#86b23c'));
    for (const [x, y, z, c] of [[16, 10, 34, '#d9382c'], [4, 26, 44, '#3f86c0'], [26, -10, 24, '#f0c23e'], [-2, -30, 50, '#4aa552'], [22, 26, 22, '#e8743a']] as const) {
      m.ball([x, y, z], [4, 2.4, 2.4], flat(c));
      m.ball([x, y, z + 1], [1.6, 6, 1], flat(c));
    }
    // Dome ribs
    const iron = flat('#5d7278');
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      const pts: Vec3[] = [];
      for (let k = 0; k <= 7; k++) {
        const t = (k / 7) * (Math.PI / 2);
        pts.push([-4 + Math.cos(a) * Math.cos(t) * 54, Math.sin(a) * Math.cos(t) * 56, 6 + Math.sin(t) * 72]);
      }
      m.tube(pts, pts.map(() => 1), iron);
    }
    for (const t of [0.05, 0.42, 0.8, 1.15]) {
      const pts: Vec3[] = [];
      for (let k = 0; k <= 30; k++) {
        const a = (k / 30) * Math.PI * 2;
        pts.push([-4 + Math.cos(a) * Math.cos(t) * 54, Math.sin(a) * Math.cos(t) * 56, 6 + Math.sin(t) * 72]);
      }
      m.tube(pts, pts.map(() => 0.9), iron);
    }
    m.ball([-4, 0, 80], [4, 4, 5], flat('#c9a23c'));
    m.box([44, -14, 1.5], [60, 14, 30], plaster('#e3dcc6'));
    m.roof([42, -17, 30], [62, 17, 44], 'x', shingles('#4e6b58'));
    door(m, 'x', 60, 0, 14, 23, '#3f5a48');
    for (const y of [-54, 54]) m.ball([52, y, 6], [8, 8, 8], leafy('#2f5a1d', '#86b23c'));
  },
  nocturnal_house: (m) => {
    slab(m, 43, 43, '#6f6f7c');
    const rock: Paint = (x, y, z) => mix(rgb('#6a6a80'), rgb('#3a3a50'), noise3(x * 0.14, y * 0.14, z * 0.14) * 1.2);
    m.ball([-10, 0, 4], [27, 30, 38], rock);
    m.ball([-18, 20, 2], [16, 16, 26], rock);
    m.ball([-16, -20, 2], [17, 15, 22], rock);
    m.ball([16, 0, 8], [13, 17, 24], rock);
    m.box([26, -8, 1.5], [30, 8, 23], flat('#14142a'));
    m.ball([29, 0, 21], [2.6, 9, 6], flat('#14142a'));
    // Glowing eyes and a bat over the door
    for (const y of [-3.4, 3.4]) m.ball([31, y, 16], 1.5, flat('#ffe46a'));
    m.ball([28, 0, 38], [2.4, 3, 4], flat('#1d1a26'));
    m.pair((s) => {
      m.ball([27.4, s * 8, 40], [1.2, 7, 3], flat('#2b2638'), 0, 0);
      m.ball([27, s * 14, 38], [1.1, 4, 3.4], flat('#2b2638'));
      m.ball([28.6, s * 1.6, 43], 1.2, flat('#1d1a26'));
    });
    m.ball([-8, 0, 47], [3, 6, 6], flat('#f3e9a8'));
    for (const y of [-34, 34]) {
      m.column([34, y, 0], 1, 20, flat('#2d2f45'), 6);
      m.ball([34, y, 22], 3.2, flat('#8fc0ff'));
    }
  },
  petting_farm: (m) => {
    slab(m, 43, 65, '#c2a878');
    m.box([-41, -62, 1.5], [40, 16, 2.4], (x, y) => mix(rgb('#8fae4e'), rgb('#6f9238'), n2(x * 0.3, y * 0.3)));
    house(m, 0, 20, 32, siding('#b5473a', 5), shingles('#6d6258', 5), 22, 'x', 0, { back: -36, front: 10, over: 4, windows: false });
    // Barn sits to one side: shift by drawing the door and loft
    m.box([10, -8, 1.5], [11, 8, 24], boards('#c65a4a', 4));
    for (const y of [-8.6, 8]) m.box([10, y, 1.5], [11.6, y + 1, 25], FRAME);
    m.box([10, -8.6, 24], [11.6, 9, 25.6], FRAME);
    win(m, 'x', 10, 0, 34, 8, 8, flat('#2a1c14'));
    const rail = flat('#efe9da');
    const fence = (x0: number, y0: number, x1: number, y1: number) => {
      for (const z of [6, 11]) m.box([Math.min(x0, x1) - 0.6, Math.min(y0, y1) - 0.6, z], [Math.max(x0, x1) + 0.6, Math.max(y0, y1) + 0.6, z + 1.8], rail);
      const len = Math.hypot(x1 - x0, y1 - y0);
      for (let d = 0; d <= len + 0.1; d += len / Math.max(1, Math.round(len / 13))) {
        const x = x0 + ((x1 - x0) * d) / len;
        const y = y0 + ((y1 - y0) * d) / len;
        m.box([x - 1, y - 1, 0], [x + 1, y + 1, 14.5], rail);
      }
    };
    fence(40, -62, 40, -8);
    fence(-40, -62, 40, -62);
    fence(-40, -62, -40, -26);
    fence(40, 12, 40, 62);
    fence(-40, 62, 40, 62);
    fence(-40, 26, -40, 62);
    const wool: Paint = (x, y, z) => shadeOf(rgb('#f1ecdf'), 0.86 + noise3(x, y, z) * 0.2);
    for (const [x, y] of [[18, -40], [-14, -48], [8, 44]] as const) {
      m.ball([x, y, 10], [7, 4.6, 5], wool);
      m.ball([x + 7.4, y, 13], [2.8, 2.2, 2.4], flat('#4a3f38'));
      for (const [a, b] of [[4, 2.4], [4, -2.4], [-4, 2.4], [-4, -2.4]]) m.limb([x + a, y + b, 0], [x + a, y + b, 7], 1, 1, flat('#4a3f38'));
    }
    m.add(buildAnimalModel('ibex', 'walk', -1), [24, 40, 2], 0.62);
    m.add(buildAnimalModel('ibex', 'graze', -1), [-20, 46, 2], 0.62);
    m.ball([-26, -34, 6], [7, 9, 6], thatch('#dcb95a'));
    person(m, 26, -24, 8, '#5b7fb0', '#dcb95a');
  },
  carousel: (m) => {
    m.column([0, 0, 0], 40, 5, striped('#c5483f', '#f4e7c4', 6), 16);
    m.column([0, 0, 5], 38, 1, paving('#d9b980'), 16);
    m.column([0, 0, 6], 8, 38, (x, y, z) => ((Math.floor((Math.atan2(y, x) + Math.PI) * 2.55) + Math.floor(z / 10)) % 2 ? rgb('#e8c65a') : rgb('#fbf4e4')), 10);
    const mounts: readonly [string, number][] = [['plains_zebra', 0.44], ['african_lion', 0.46], ['giraffe', 0.3], ['bengal_tiger', 0.46], ['ibex', 0.46], ['american_bison', 0.36]];
    mounts.forEach(([id, k], i) => {
      const a = (i / mounts.length) * Math.PI * 2 + 0.3;
      const x = Math.cos(a) * 26;
      const y = Math.sin(a) * 26;
      const lift = 10 + (i % 2) * 4;
      m.limb([x, y, 6], [x, y, 44], 0.8, 0.8, flat('#e8c65a'));
      // Facing round the circle
      const body = buildAnimalModel(id, 'walk', -1);
      const t = a + Math.PI / 2;
      for (const p of body.prims) {
        const cx = p.c[0] * k;
        const cy = p.c[1] * k;
        m.prims.push({ ...p, c: [x + cx * Math.cos(t) - cy * Math.sin(t), y + cx * Math.sin(t) + cy * Math.cos(t), lift + p.c[2] * k], r: [p.r[0] * k, p.r[1] * k, p.r[2] * k], yaw: p.yaw + t, paint: (px, py, pz) => { const dx = px - x; const dy = py - y; return p.paint((dx * Math.cos(t) + dy * Math.sin(t)) / k, (-dx * Math.sin(t) + dy * Math.cos(t)) / k, (pz - lift) / k); } });
      }
    });
    const wedge: Paint = (x, y) => (Math.floor(((Math.atan2(y, x) + Math.PI) / (Math.PI * 2)) * 16 + 0.001) % 2 ? rgb('#c5483f') : rgb('#fbf0d2'));
    m.column([0, 0, 44], 42, 4, (x, y) => (Math.floor(((Math.atan2(y, x) + Math.PI) / (Math.PI * 2)) * 32) % 2 ? rgb('#e8c65a') : rgb('#3f7f9c')), 16);
    m.column([0, 0, 48], 42, 22, wedge, 16, 5);
    m.ball([0, 0, 72], 4, flat('#e8c65a'));
    m.limb([0, 0, 74], [0, 0, 84], 0.7, 0.7, flat('#e8c65a'));
    m.box([-0.4, 0, 79], [0.4, 9, 84], flat('#3f7f9c'));
  },
  lookout_tower: (m) => {
    const p = flat('#8a5f38');
    for (const a of [-1, 1]) for (const b of [-1, 1]) m.limb([a * 15, b * 15, 0], [a * 10, b * 10, 66], 1.8, 1.6, p);
    for (const z of [18, 38]) {
      const r = 15 - (z / 66) * 5;
      m.box([-r, -r - 1, z], [r, -r + 1, z + 2], p);
      m.box([-r, r - 1, z], [r, r + 1, z + 2], p);
      m.box([-r - 1, -r, z], [-r + 1, r, z + 2], p);
      m.box([r - 1, -r, z], [r + 1, r, z + 2], p);
    }
    m.limb([14, 14, 2], [12, -12, 36], 1, 1, p);
    m.limb([14, -14, 2], [12, 12, 36], 1, 1, p);
    for (let i = 0; i < 9; i++) m.box([12 - i * 0.4, -5, 4 + i * 7], [16 - i * 0.4, 5, 5.4 + i * 7], flat('#b98a55'));
    m.box([-16, -16, 64], [16, 16, 67], boards('#a9794a', 4));
    for (const s of [-15.5, 14.5]) {
      m.box([-16, s, 67], [16, s + 1, 76], boards('#b98a55', 3));
      m.box([s, -16, 67], [s + 1, 16, 76], boards('#b98a55', 3));
    }
    for (const a of [-14, 14]) for (const b of [-14, 14]) m.box([a - 1, b - 1, 67], [a + 1, b + 1, 92], p);
    m.roof([-20, -20, 92], [20, 20, 110], 'y', thatch('#8a9a4a'), 18);
    person(m, 4, 5, 72, '#c8453a', '#e6d6a2');
  },
  wildlife_theater: (m) => {
    slab(m, 65, 65, '#c4bba4');
    // Tiers wrap round a stage at the back
    for (let i = 0; i < 5; i++) {
      m.box([4 + i * 11, -58, 1.5], [15 + i * 11, 58, 6 + i * 6], plaster('#cbbfa6'));
      m.box([7 + i * 11, -56, 6 + i * 6], [12 + i * 11, 56, 8 + i * 6], flat(i % 2 ? '#b9654b' : '#d8a24a'));
    }
    for (let i = 0; i < 22; i++) {
      const row = i % 5;
      person(m, 9 + row * 11, -50 + ((i * 23) % 101), 6 + row * 6, ['#c8453a', '#2f6fae', '#e0a834', '#4a944a', '#a8528f'][i % 5], ['#f0ece0', '#34221a', '#8a5a2e'][i % 3]);
    }
    m.box([-60, -50, 1.5], [-18, 50, 9], boards('#a9794a', 6));
    m.box([-60, -52, 9], [-54, 52, 46], (_x, y, z) => mix(rgb('#8fc7dc'), rgb('#5f8f4a'), z < 20 + Math.sin(y * 0.09) * 7 ? 1 : 0));
    for (const y of [-54, 50]) m.box([-62, y, 1.5], [-14, y + 4, 52], bricks('#b9654b'));
    m.slope(-64, -8, -57, 57, 62, 52, 3, striped('#365a70', '#e9e3d2', 9));
    m.limb([-36, -18, 9], [-36, -18, 24], 1.2, 1.2, flat(WOOD));
    m.limb([-36, -26, 24], [-36, -10, 24], 1.2, 1.2, flat(WOOD));
    m.ball([-36, -20, 29], [2.4, 2.4, 4], flat('#d9382c'));
    m.ball([-36, -13, 29], [2.4, 2.4, 4], flat('#3f86c0'));
    person(m, -32, 14, 14, '#c2a66b', '#7a5c2e');
    m.ball([-28, 20, 32], [4, 9, 1.6], flat('#d8c49a'));
  },
  fossil_hall: (m) => {
    slab(m, 43, 65, '#c9bfa6');
    m.box([-40, -60, 1.5], [12, 60, 40], plaster('#dccdb0'));
    m.box([-41, -61, 40], [13, 61, 44], flat('#efe6cf'));
    m.roof([-40, -60, 44], [12, 60, 56], 'y', shingles('#6d5a48', 5), 14);
    // Temple front
    m.box([12, -30, 1.5], [30, 30, 5], carved('#d9cbb0'));
    for (const y of [-26, -13, 13, 26]) m.column([26, y, 5], 3, 33, carved('#efe6cf'), 10, 2.6);
    m.box([10, -31, 38], [31, 31, 43], carved('#efe6cf'));
    m.roof([10, -32, 43], [32, 32, 57], 'x', carved('#e3d6b8'));
    door(m, 'x', 12, 0, 16, 28, '#5a3a24');
    m.ball([32.6, 0, 47], [1.2, 6, 3.4], flat('#8a7450'));
    for (const y of [-46, 46]) win(m, 'x', 12, y, 11, 13, 19, glass('#7fa9b8'));
    statueOf(m, 'triceratops', carved('#a89b80'), 0.42, 0, 36, -48);
  },
  touch_pool: (m) => {
    slab(m, 43, 43, '#cfc0a0');
    m.column([-4, 0, 0], 34, 9, carved('#b7a078'), 14);
    m.column([-4, 0, 9], 30, 0.6, waterPaint, 14);
    for (let i = 0; i < 15; i++) {
      const a = (i / 15) * Math.PI * 2;
      m.ball([-4 + Math.cos(a) * 33, Math.sin(a) * 33, 9], [5.4, 5.4, 4 + (i % 3)], carved(i % 2 ? '#a08b68' : '#8c7a5c'));
    }
    for (const [x, y, c] of [[8, 8, '#e0633a'], [-14, 14, '#d94a6a'], [2, -16, '#f0b03a']] as const) {
      for (let k = 0; k < 5; k++) { const a = (k / 5) * Math.PI * 2; m.limb([x, y, 10], [x + Math.cos(a) * 5, y + Math.sin(a) * 5, 9.8], 1.6, 0.7, flat(c)); }
    }
    m.ball([-8, -4, 10], [6, 8, 1.2], flat('#6b7f8c'));
    m.limb([-13, -4, 10], [-22, -7, 9.8], 0.8, 0.4, flat('#6b7f8c'));
    for (const y of [-36, 36]) for (const x of [-34, 26]) m.column([x, y, 0], 1.4, 38, flat('#e9e3d2'), 6);
    m.slope(-40, 32, -42, 42, 46, 38, 1.8, striped('#2f9cc0', '#f6f3ea', 7));
    person(m, 32, 12, 6, '#2f9cc0', '#e8c14e');
    m.ball([33, -14, 4], [3, 3, 4], flat('#e8743a'));
  },

  flower_bed: (m) => {
    m.box([-19, -19, 0], [19, 19, 3], carved('#b7ad96'));
    m.box([-17, -17, 3], [17, 17, 4], flat('#5a3f28'));
    for (let i = 0; i < 26; i++) m.ball([-14 + ((i * 11) % 29), -14 + ((i * 17) % 29), 5], [3.4, 3.4, 2.4], leafy('#2f5a1d', '#86b23c'));
    flowers(m, -15, 15, -15, 15, 7.4, ['#e23f5a', '#f6c93c', '#ffffff', '#b05ad0', '#f2873a'], 46, 1.9);
  },
  tulip_bed: (m) => {
    m.box([-19, -19, 0], [19, 19, 3], carved('#b7ad96'));
    m.box([-17, -17, 3], [17, 17, 4], flat('#5a3f28'));
    ['#d9332f', '#f6c93c', '#fbf6ea', '#d9332f', '#8a4ab0'].forEach((c, r) => {
      for (let i = 0; i < 8; i++) {
        const x = -14 + r * 7;
        const y = -14 + i * 4;
        m.limb([x, y, 4], [x, y, 10], 0.7, 0.7, flat('#5f8f36'));
        m.ball([x + 1.4, y, 7], [2, 0.8, 2.6], flat('#4d7f2c'));
        m.ball([x, y, 11.6], [1.6, 1.6, 2.2], flat(c));
      }
    });
  },
  hedge_block: (m) => {
    m.box([-14, -21, 0], [14, 21, 1.5], flat('#6b5236'));
    const p = leafy('#264f1c', '#6fa03a');
    m.box([-12, -20, 1.5], [12, 20, 20], p);
    for (let i = 0; i < 40; i++) m.ball([-11 + ((i * 7) % 23), -19 + ((i * 13) % 39), 20], [3, 3, 1.6], p);
  },
  lamp_post: (m) => {
    const iron = flat('#2f3a38');
    m.column([0, 0, 0], 4, 4, iron, 8, 3);
    m.column([0, 0, 4], 1.3, 44, iron, 8);
    m.limb([0, -6, 46], [0, 6, 46], 0.9, 0.9, iron);
    for (const y of [-6, 6]) {
      m.column([0, y, 47], 2.4, 7, flat('#fff0b8'), 6, 3.2);
      m.column([0, y, 54], 4, 3, iron, 6, 0.8);
    }
    m.ball([0, 0, 50], 1.8, flat('#c9a23c'));
    m.ball([1.4, 0, 30], [3.4, 4.6, 3.4], leafy('#2f5a1d', '#86b23c'));
    flowers(m, 1, 5, -4, 4, 31, ['#e23f5a', '#ffffff', '#f6c93c'], 9, 1.2);
  },
  flag_pole: (m) => {
    m.column([0, 0, 0], 7, 4, carved('#c3bba8'), 10, 6);
    m.column([0, 0, 4], 1, 74, flat('#e9e6dc'), 8);
    m.ball([0, 0, 79], 2, flat('#e8c14e'));
    if (posing.still) {
    for (let k = 0; k < 26; k++) {
      const y = 1 + k;
      const x = Math.sin(k * 0.42) * 2.2;
      for (let r = 0; r < 6; r++) m.ball([x, y, 58 + r * 3], [0.7, 1, 1.7], flat(r === 2 || r === 3 ? '#fbf4e4' : '#2f8a56'));
    }
    m.ball([1.4, 14, 65.4], [1, 4.4, 4.4], flat('#e8b83c'));
    m.ball([2.2, 14, 64.6], [0.8, 2.2, 1.8], flat('#5a3a24'));
    for (const dy of [-2.6, 0, 2.6]) m.ball([2.2, 14 + dy, 67.6], 0.9, flat('#5a3a24'));
    }
    flowers(m, -6, 6, -6, 6, 5, ['#e23f5a', '#ffffff', '#3f86c0'], 14, 1.6);
  },
  topiary_elephant: (m) => {
    m.box([-18, -14, 0], [18, 14, 3], carved('#b7ad96'));
    m.add(buildAnimalModel('african_elephant', 'walk', -1), [-2, 0, 3], 0.62, leafy('#264f1c', '#7fb13f'));
    flowers(m, -16, 16, -12, 12, 4, ['#ffffff', '#f6c93c', '#e85a7a'], 22, 1.4);
  },
  statue_lion: (m) => {
    plinth(m, 15, 16);
    statueOf(m, 'african_lion', carved('#d9d2bf'), 0.92, 16);
  },
  statue_gorilla: (m) => {
    plinth(m, 14, 12, '#8d8676');
    statueOf(m, 'lowland_gorilla', carved('#9a7440'), 1.05, 12);
  },
  small_fountain: (m) => {
    m.column([0, 0, 0], 20, 7, carved('#cbbf9f'), 12);
    m.column([0, 0, 7], 17.4, 0.6, waterPaint, 12);
    m.column([0, 0, 7], 3, 16, carved('#d9cfb4'), 8, 2.2);
    m.column([0, 0, 21], 4, 4, carved('#d9cfb4'), 12, 11);
    m.column([0, 0, 25], 9.4, 0.5, waterPaint, 12);
    m.column([0, 0, 25], 1.8, 10, carved('#d9cfb4'), 8);
    m.column([0, 0, 34], 2, 3, carved('#d9cfb4'), 10, 6);
    if (posing.still) for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      const w = flat('#c4ecf6');
      m.tube([[Math.cos(a) * 9.6, Math.sin(a) * 9.6, 24], [Math.cos(a) * 12.4, Math.sin(a) * 12.4, 18], [Math.cos(a) * 13.6, Math.sin(a) * 13.6, 8]], [0.7, 0.8, 0.9], w);
      m.tube([[Math.cos(a) * 1, Math.sin(a) * 1, 40], [Math.cos(a) * 5, Math.sin(a) * 5, 41], [Math.cos(a) * 7, Math.sin(a) * 7, 27]], [0.7, 0.7, 0.8], w);
    }
    m.limb([0, 0, 36], [0, 0, 46], 1.3, 0.6, flat('#e6f8fc'));
  },
  koi_pond: (m) => {
    m.ball([0, 0, 0], [42, 42, 3], (x, y) => mix(rgb('#7fa844'), rgb('#5d8a34'), n2(x * 0.3, y * 0.3)));
    m.ball([0, 0, 2], [32, 36, 1.8], waterPaint);
    for (let i = 0; i < 20; i++) {
      const a = (i / 20) * Math.PI * 2;
      m.ball([Math.cos(a) * 33, Math.sin(a) * 37, 3], [4 + (i % 3), 4 + ((i * 2) % 3), 3.4], carved(i % 2 ? '#9a9688' : '#7f7c70'));
    }
    for (const [x, y, c, t] of [[10, 20, '#f0762c', 0.4], [-14, 16, '#fbf6ea', 2], [-10, -22, '#e8442c', 1], [16, -20, '#f6c93c', 2.6]] as const) m.ball([x, y, 4], [5, 1.8, 1], flat(c), 0, t);
    for (const [x, y] of [[-20, 4], [20, 4], [-4, 28], [4, -30]] as const) {
      m.ball([x, y, 4.2], [4, 4, 0.7], flat('#5f9a3f'));
      m.ball([x + 1, y, 5.6], [1.8, 1.8, 1.4], flat('#f7b6cc'));
    }
    const red = flat('#b8402f');
    for (const s of [-6, 6]) {
      const pts: Vec3[] = [];
      for (let k = 0; k <= 10; k++) pts.push([-38 + k * 7.6, s, 3 + Math.sin((k / 10) * Math.PI) * 13]);
      m.tube(pts, pts.map(() => 1.2), red);
      m.tube(pts.map(([x, y, z]) => [x, y, z + 8] as Vec3), pts.map(() => 1), red);
      for (const k of [1, 3, 5, 7, 9]) m.limb(pts[k], [pts[k][0], s, pts[k][2] + 8], 0.9, 0.9, red);
    }
    for (let k = 0; k < 16; k++) { const x = -36 + k * 4.8; m.ball([x, 0, 3 + Math.sin(((x + 38) / 76) * Math.PI) * 13], [2.8, 6, 0.9], flat(k % 2 ? '#c98a55' : '#b87a48')); }
  },
  gazebo: (m) => {
    m.column([0, 0, 0], 32, 5, carved('#cfc6b0'), 8);
    m.column([0, 0, 5], 30, 1, boards('#b98a55', 5), 8);
    m.box([26, -8, 0], [38, 8, 3], carved('#cfc6b0'));
    const white = flat('#f6f2e6');
    for (let i = 0; i < 8; i++) {
      const a = ((i + 0.5) / 8) * Math.PI * 2;
      const b = ((i + 1.5) / 8) * Math.PI * 2;
      const p: Vec3 = [Math.cos(a) * 29, Math.sin(a) * 29, 6];
      const q: Vec3 = [Math.cos(b) * 29, Math.sin(b) * 29, 6];
      m.limb(p, [p[0], p[1], 38], 1.4, 1.4, white);
      if (i === 7) continue;
      m.limb([p[0], p[1], 16], [q[0], q[1], 16], 0.9, 0.9, white);
      for (let k = 1; k < 5; k++) { const x = p[0] + ((q[0] - p[0]) * k) / 5; const y = p[1] + ((q[1] - p[1]) * k) / 5; m.limb([x, y, 6], [x, y, 16], 0.6, 0.6, white); }
    }
    m.box([-20, -14, 6], [-14, 14, 12], boards('#b98a55', 4));
    m.column([0, 0, 38], 34, 2.5, white, 8);
    m.column([0, 0, 40.5], 33, 20, shingles('#3f7a68', 5), 8, 6);
    m.column([0, 0, 60], 5, 6, white, 8);
    m.column([0, 0, 66], 7, 8, shingles('#3f7a68', 4), 8, 1);
    m.ball([0, 0, 75], 1.8, flat('#e8c14e'));
  },
  clock_tower: (m) => {
    slab(m, 18, 18);
    m.box([-13, -13, 1.5], [13, 13, 9], carved('#b7ad96'));
    m.box([-10, -10, 9], [10, 10, 64], bricks('#b1654c'));
    for (const z of [30, 62]) m.box([-11.4, -11.4, z], [11.4, 11.4, z + 3], flat('#efe6cf'));
    m.box([-12, -12, 65], [12, 12, 88], plaster('#efe6cf'));
    for (const [x, y] of [[12, 0], [-12, 0], [0, 12], [0, -12]] as const) {
      m.ball([x, y, 76.5], x ? [1, 9, 9] : [9, 1, 9], flat('#4a3a2c'));
      m.ball([x * 1.06, y * 1.06, 76.5], x ? [0.9, 7.8, 7.8] : [7.8, 0.9, 7.8], flat('#fbf8ee'));
      m.limb([x * 1.14, y * 1.14, 76.5], [x * 1.14, y * 1.14, 82.5], 0.6, 0.5, flat('#1d1612'));
      m.limb([x * 1.14, y * 1.14, 76.5], [x ? x * 1.14 : 4, x ? 4 : y * 1.14, 75], 0.7, 0.6, flat('#1d1612'));
    }
    m.box([-14, -14, 88], [14, 14, 90.5], flat('#efe6cf'));
    m.roof([-14, -14, 90.5], [14, 14, 116], 'y', shingles('#3f6f7a', 4), 13.5);
    m.limb([0, 0, 115], [0, 0, 124], 0.8, 0.5, flat('#c9a23c'));
    door(m, 'x', 13, 0, 8, 16, '#5a3a24');
    win(m, 'x', 10, 0, 40, 5, 12);
    win(m, 'y', 10, 0, 40, 5, 12);
    win(m, '-y', -10, 0, 40, 5, 12);
  },
  rock_garden: (m) => {
    m.box([-20, -20, 0], [20, 20, 2], boards('#6b5236', 40));
    m.box([-18, -18, 2], [18, 18, 3], (x, y) => (Math.min(Math.hypot(x + 6, y - 4), Math.hypot(x - 9, y + 9)) % 3 < 0.9 ? rgb('#cfc8b6') : rgb('#e9e4d6')));
    m.ball([-6, 4, 6], [6, 5, 10], carved('#7d8078'));
    m.ball([-10, 9, 4], [4, 4, 5], carved('#8f9188'));
    m.ball([9, -9, 4], [6, 4.4, 5], carved('#74776f'));
    m.ball([-6, 4, 3], [9, 8, 1.4], leafy('#3f6b2a', '#8fb84a'));
    m.ball([9, -9, 3], [8.4, 6.6, 1.4], leafy('#3f6b2a', '#8fb84a'));
    m.limb([10, 11, 3], [8, 12, 13], 1.2, 0.8, flat('#6b4a2c'));
    m.ball([7, 12, 16], [6, 7, 3.4], leafy('#7a1f1f', '#d0503a'));
  },
  flower_arch: (m) => {
    const iron = flat('#e9e3d2');
    for (const x of [-6, 6]) {
      const pts: Vec3[] = [[x, -17, 0], [x, -17, 26]];
      for (let k = 0; k <= 8; k++) { const a = Math.PI - (k / 8) * Math.PI; pts.push([x, Math.cos(a) * 17, 26 + Math.sin(a) * 17]); }
      pts.push([x, 17, 0]);
      m.tube(pts, pts.map(() => 1), iron);
    }
    const p = leafy('#2f5a1d', '#7fae3a');
    for (let i = 0; i < 54; i++) {
      const t = i / 53;
      const len = t * 105;
      const pos: Vec3 = len < 26 ? [0, -17, len] : len > 79 ? [0, 17, 105 - len] : [0, -Math.cos(((len - 26) / 53) * Math.PI) * 17, 26 + Math.sin(((len - 26) / 53) * Math.PI) * 17];
      const x = -6 + ((i * 5) % 13);
      m.ball([x, pos[1], pos[2]], 3.4, p);
      m.ball([x + 2.4, pos[1] * 1.12, pos[2] + 2], 1.8, flat(['#e23f5a', '#f79ab4', '#ffffff'][i % 3]));
    }
  },
  dino_skeleton: (m) => {
    m.box([-13, -41, 0], [13, 41, 7], carved('#8d7f68'));
    m.box([-12, -40, 7], [12, 40, 8], flat('#c9b68c'));
    const bone = (x: number, y: number, z: number): RGB => shadeOf(rgb('#ece2c6'), 0.86 + noise3(x * 0.6, y * 0.6, z * 0.6) * 0.2);
    // Spine from tail to skull runs along the width
    m.tube([[0, -38, 22], [0, -22, 30], [0, -4, 36], [0, 10, 42], [0, 20, 52]], [0.8, 1.6, 2.2, 2, 1.6], bone);
    for (let i = 0; i < 8; i++) {
      const y = -9 + i * 2.8;
      m.pair((s) => m.tube([[0, y, 36 + i * 0.7], [s * 8, y, 31 + i * 0.6], [s * 3, y + 1, 21 + i]], [0.9, 0.8, 0.6], bone));
      m.ball([0, y, 39 + i * 0.7], [0.8, 0.9, 2.2], bone);
    }
    m.pair((s) => {
      m.tube([[s * 3, -8, 34], [s * 5, -2, 24], [s * 5, -8, 15], [s * 5, -3, 8.6]], [2.4, 1.7, 1.4, 1.2], bone);
      m.limb([s * 5, -4, 9], [s * 5, 3, 8.8], 1.2, 0.7, bone);
      m.tube([[s * 3, 13, 40], [s * 4, 17, 35], [s * 4, 20, 37]], [1, 0.8, 0.6], bone);
    });
    m.ball([0, 27, 56], [4.6, 8.4, 5], bone);
    m.ball([0, 29, 49.6], [3.6, 7.4, 1.6], bone);
    m.pair((s) => m.ball([s * 4, 25, 57.6], [1.4, 2, 2], flat('#3a2c1c')));
    for (let i = 0; i < 5; i++) m.pair((s) => m.limb([s * 3.4, 23 + i * 2.6, 53], [s * 3.2, 23 + i * 2.6, 50.8], 0.7, 0.2, flat('#fffdf2')));
    m.limb([0, 2, 8], [0, 2, 34], 0.7, 0.7, flat('#4a4a4a'));
  },
  statue_dolphin: (m) => {
    m.column([0, 0, 0], 18, 6, carved('#c3bba8'), 12);
    m.ball([0, 0, 7], [15, 15, 5], (x, y, z) => mix(rgb('#2f93bb'), rgb('#e6f8fc'), noise3(x * 0.4, y * 0.4, z * 0.4) > 0.56 ? 0.8 : 0.1));
    const bronze = carved('#5f8f86');
    for (const [y, s, z] of [[-5, 1, 0], [6, -1, -5]] as const) {
      m.tube([[-s * 9, y, 13 + z], [-s * 7, y, 24 + z], [s * 1, y, 32 + z], [s * 10, y, 29 + z]], [1.4, 3.6, 4.4, 2.6], bronze);
      m.limb([s * 10, y, 29 + z], [s * 15, y, 26 + z], 1.8, 0.9, bronze);
      m.ball([-s * 2, y, 37 + z], [2.4, 0.9, 3.4], bronze);
      m.ball([-s * 9, y, 11 + z], [1.6, 5.4, 1.2], bronze);
    }
  },
};

export function footprintOf(id: BuildingId): readonly [number, number] {
  return BUILDING_CATALOG[id]?.footprint ?? [1, 1];
}

/** Small capitals for signs, five rows of three to five dots each. */
const LETTERS: Readonly<Record<string, readonly string[]>> = {
  M: ['#...#', '##.##', '#.#.#', '#...#', '#...#'],
  O: ['###', '#.#', '#.#', '#.#', '###'],
  N: ['#..#', '##.#', '#.##', '#..#', '#..#'],
  R: ['###', '#.#', '##.', '#.#', '#.#'],
  A: ['###', '#.#', '###', '#.#', '#.#'],
  I: ['#', '#', '#', '#', '#'],
  L: ['#..', '#..', '#..', '#..', '###'],
};
const SIGN = [0, 1, 2, 3, 4].map((row) => [...'MONORAIL'].map((c) => LETTERS[c][row]).join('.'));

/** Which pieces of a station to make: what is behind trains and people, and what is in front of them. */
type StationPart = 'all' | 'base' | 'frame' | 'glass';

/**
 * A monorail station: a glazed hall and an escalator up to a long platform, with an arched canopy over the platform and
 * the track. `up` is how much higher or lower than usual the platform is, `front` whether the viewer sees its front.
 */
function station(m: Model, up: number, part: StationPart, front: boolean): void {
  const white = plaster('#f1efe8');
  const trim = flat('#1d7a86');
  const steel = flat('#f8f7f2');
  const pane = glass('#a9d9e6');
  const deck = 71 + up;
  const has = (p: StationPart) => part === 'all' || part === p;

  /** The sign, white on the colour of the trim. It reads the right way round on both sides. */
  const sign = (dir: 1 | -1, mid: number): Paint => (_x, y, z) => {
    const col = Math.floor(((y - mid) * dir) / 2 + SIGN[0].length / 2);
    const row = Math.floor((deck + 0.5 - z) / 2);
    return SIGN[row]?.[col] === '#' ? rgb('#ffffff') : rgb('#17646f');
  };

  // The canopy's round arch: its centre and radius, in a slice across the track
  const R = 48.6;
  const zc = deck + 3;
  const edge = Math.asin(43 / R);
  const arc = (a: number): [number, number] => [Math.sin(a) * R, zc + Math.cos(a) * R];

  /** Posts and railings stand in front of the people on the side towards the viewer, and behind them on the other. */
  const side = (x: 1 | -1) => {
    for (const y of [-64, -21.4, 21.4, 64]) m.limb([x * 41.6, y, x > 0 && y < -33 ? 1 : deck - 8], [x * 42.6, y, arc(edge)[1]], 1.5, 1.2, steel);
  };
  const railing = (x: 1 | -1, glassy: boolean) => {
    const [y0, y1] = x > 0 ? [-33, 65] : [-65, 65];
    if (glassy) m.box([x * 40.6 - 0.3, y0, deck + 1], [x * 40.6 + 0.3, y1, deck + 11], pane);
    else {
      m.limb([x * 40.6, y0, deck + 11.6], [x * 40.6, y1, deck + 11.6], 0.9, 0.9, trim);
      for (let y = y0; y <= y1; y += (y1 - y0) / 6) m.limb([x * 40.6, y, deck], [x * 40.6, y, deck + 11.6], 0.7, 0.7, steel);
    }
  };

  if (has('base')) {
    slab(m, 43, 65, '#cfcac0');
    // Pillars under the track and the platform
    for (const y of [-48, 0, 48]) {
      m.column([-21.6, y, 0], 5.6, deck - 12, white, 10, 4.2);
      m.box([-41, y - 3.4, deck - 14], [-3, y + 3.4, deck - 8], white);
    }
    for (const y of [-27, 58]) m.column([33, y, 0], 3.4, deck - 9, white, 10);
    // The glazed hall, with its doors in the middle
    const top = deck - 9;
    m.box([-2, -24, 1.5], [28, 54, top], glass('#8ec7d8'));
    for (let y = -24; y <= 54.1; y += 9.75) m.box([27.6, y - 0.7, 1.5], [29, y + 0.7, top], steel);
    for (let x = -2; x <= 28.1; x += 10) for (const y of [-24.6, 53.8]) m.box([x - 0.7, y, 1.5], [x + 0.7, y + 0.8, top], steel);
    for (let z = 20; z < top - 6; z += 19) m.box([27.6, -24, z - 0.6], [28.8, 54, z + 0.6], steel);
    m.box([-2.4, -24.4, 1.5], [28.8, 54.4, 4], flat('#8f9698'));
    const door = Math.min(30, top - 3);
    m.box([28.4, 4, 1.5], [30, 26, door], trim);
    m.box([29.4, 5.6, 1.5], [30.6, 14.4, door - 2], glass('#cdeef5'));
    m.box([29.4, 15.6, 1.5], [30.6, 24.4, door - 2], glass('#cdeef5'));
    // Escalator at one end
    const n = 14;
    const z0 = 4;
    for (let i = 0; i < n; i++) {
      const x = 42 - i * 3.35;
      const z = z0 + ((deck - z0) * i) / (n - 1);
      m.box([x - 3.4, -60, Math.max(0.5, z - 9)], [x, -37, z], flat(i % 2 ? '#4b5156' : '#5d646a'));
      m.box([x - 3.4, -52, z], [x, -50.6, z + 0.5], flat('#f2c83c'));
    }
    for (const y of [-61, -36]) {
      m.limb([42, y, z0 + 8], [-1, y, deck + 9], 1.5, 1.5, flat('#20262a'));
      m.limb([42, y, z0 + 3], [-1, y, deck + 4], 2.6, 2.6, steel);
    }
    // Platform, and a walkway along the far side of the track
    m.box([-9, -33, deck - 9], [41, 66, deck - 0.5], white);
    m.box([-9, -66, deck - 9], [-3, -33, deck - 0.5], white);
    m.box([-43, -66, deck - 9], [-35, 66, deck - 0.5], white);
    m.box([-9, -33, deck - 0.5], [41, 66, deck], (x, y) => (((Math.floor(x / 8 + 50) + Math.floor(y / 8 + 50)) % 2) ? rgb('#e9e4d8') : rgb('#dcd5c6')));
    m.box([-43, -66, deck - 0.5], [-35, 66, deck], flat('#d5d0c4'));
    m.box([-9.2, -66, deck - 0.4], [-5.6, 66, deck + 0.3], flat('#f2c83c'));
    m.box([41, -33, deck - 11], [42.4, 66, deck + 1], sign(1, 16.5));
    m.box([-44.2, -66, deck - 11], [-43, 66, deck + 1], sign(-1, 0));
    // Seats, a map of the zoo and something green
    for (const y of [-14, 46]) {
      m.box([29, y - 9, deck + 3.5], [35, y + 9, deck + 5], flat('#2c8d99'));
      m.box([34, y - 9, deck + 5], [35.4, y + 9, deck + 10.5], flat('#2c8d99'));
      for (const d of [-7, 7]) m.box([31, y + d - 0.6, deck], [33, y + d + 0.6, deck + 3.5], steel);
    }
    m.box([33, 9, deck + 6], [34, 23, deck + 19], (_x, y, z) => mix(rgb('#5f9a3f'), rgb('#e9dfb8'), noise3(y * 0.3, z * 0.3, 4) > 0.5 ? 1 : 0.1));
    m.column([32, 60, deck], 3.6, 5, flat('#1d7a86'), 8);
    m.ball([32, 60, deck + 9], [5, 5, 5], leafy('#3a6a24', '#8fc04a'));
    if (part === 'base') {
      side(front ? -1 : 1);
      railing(front ? -1 : 1, false);
      railing(front ? -1 : 1, true);
    }
  }

  if (has('frame')) {
    const ribs = [-64.5, -43, -21.5, 0, 21.5, 43, 64.5];
    const n = 12;
    for (const y of ribs) {
      const end = Math.abs(y) > 60;
      for (let i = 0; i < n; i++) {
        const [x0, za] = arc(-edge + (edge * 2 * i) / n);
        const [x1, zb] = arc(-edge + (edge * 2 * (i + 1)) / n);
        m.limb([x0, y, za], [x1, y, zb], end ? 2.5 : 1.3, end ? 2.5 : 1.3, end ? steel : flat('#ffffff'));
      }
    }
    for (const s of [-1, 1]) {
      m.limb([s * 43, -65, arc(edge)[1]], [s * 43, 65, arc(edge)[1]], 2.1, 2.1, trim);
      const [x, z] = arc(s * edge * 0.55);
      m.limb([x, -64, z], [x, 64, z], 0.8, 0.8, steel);
    }
    // A solid ridge down the middle
    plate(m, arc, -0.2, 0.2, R, zc, 1.6, -66, 66, (x) => (Math.abs(x) < 2.2 ? rgb('#1d7a86') : rgb('#f4f2ea')));
    if (part === 'all') { side(1); side(-1); railing(1, false); railing(-1, false); }
    else { side(front ? 1 : -1); railing(front ? 1 : -1, false); }
  }

  if (has('glass')) {
    for (const s of [-1, 1]) for (let i = 0; i < 4; i++) {
      const a0 = 0.2 + ((edge - 0.2) * i) / 4;
      const a1 = 0.2 + ((edge - 0.2) * (i + 1)) / 4;
      plate(m, arc, s > 0 ? a0 : -a1, s > 0 ? a1 : -a0, R, zc, 0.8, -64, 64, pane);
    }
    if (part === 'all') railing(1, true);
    else railing(front ? 1 : -1, true);
  }
}

/** A strip of the canopy between two angles. */
function plate(m: Model, arc: (a: number) => [number, number], a0: number, a1: number, R: number, zc: number, thick: number, y0: number, y1: number, paint: Paint): void {
  const mid = (a0 + a1) / 2;
  const [xa, za] = arc(a0);
  const [xb, zb] = arc(a1);
  const n: [number, number, number] = [Math.sin(mid), 0, Math.cos(mid)];
  const d = R * Math.cos((a1 - a0) / 2) + zc * Math.cos(mid);
  const top = a0 < 0 && a1 > 0 ? zc + R : Math.max(za, zb);
  m.cut([xa, y0, Math.min(za, zb) - thick * 2], [xb, y1, top + 0.5], [[n, d], [[-n[0], 0, -n[2]], thick - d]], paint);
}

/** Model units in a pixel of height. */
const UNITS = 71 / 61;

/**
 * Name of the picture of one layer of a station, `px` pixels above the usual height. Trains and people go between the
 * layers, so that the canopy is over them.
 */
export const stationLayer = (px: number, front: boolean, part: 'base' | 'frame' | 'glass'): string => `monorail_station@${px}@${front ? 1 : 0}@${part}`;

export function buildBuildingModel(id: BuildingId): Model {
  const m = new Model();
  const [kind, px, front, part] = id.split('@');
  if (kind === 'monorail_station') {
    station(m, Number(px ?? 0) * UNITS, (part as StationPart | undefined) ?? 'all', front !== '0');
    return m;
  }
  const build = BUILDERS[kind];
  if (build) build(m);
  else m.box([-14, -14, 0], [14, 14, 24], plaster('#cfc6b0'));
  return m;
}
