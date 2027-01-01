import type { PathType, TerrainType } from '../types/grid';

/** Drawn surfaces: each gives a colour for a spot on the map, and repeats after a whole number of tiles. */
export type Rgb = [number, number, number];
export const hex = (h: string): Rgb => {
  const n = parseInt(h.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
};
export const lerp = (a: Rgb, b: Rgb, t: number): Rgb => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const shade = (c: Rgb, k: number): Rgb => [Math.min(255, c[0] * k), Math.min(255, c[1] * k), Math.min(255, c[2] * k)];
const clamp01 = (t: number) => Math.max(0, Math.min(1, t));
const mod = (a: number, n: number) => ((a % n) + n) % n;
const palette = (...list: string[]): Rgb[] => list.map(hex);

export function hash(x: number, y: number, s: number): number {
  let n = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(s, 2147483629);
  n = Math.imul(n ^ (n >>> 13), 1274126177);
  return ((n ^ (n >>> 16)) >>> 0) / 4294967295;
}

/** Value noise with `cells` cells over `period` tiles, where it starts again. */
export function noise(u: number, v: number, cells: number, period: number, seed: number): number {
  const x = (u / period) * cells;
  const y = (v / period) * cells;
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  const s = (t: number) => t * t * (3 - 2 * t);
  const fx = s(x - xi);
  const fy = s(y - yi);
  const at = (i: number, j: number) => hash(mod(i, cells), mod(j, cells), seed);
  const [a, b, c, d] = [at(xi, yi), at(xi + 1, yi), at(xi, yi + 1), at(xi + 1, yi + 1)];
  return a + (b - a) * fx + (c - a) * fy + (a - b - c + d) * fx * fy;
}

interface Cell {
  /** Distance to the middle of the nearest stone, and to the line between it and the next, in cells. */
  mid: number;
  edge: number;
  /** A steady random number for that stone. */
  id: number;
}

/** Stones, leaves and cracks: the plane cut up around scattered points. */
function cells(u: number, v: number, n: number, period: number, seed: number, loose = 0.8): Cell {
  const x = (u / period) * n;
  const y = (v / period) * n;
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  let near = 9;
  let next = 9;
  let id = 0;
  for (let j = -1; j <= 1; j++) {
    for (let i = -1; i <= 1; i++) {
      const cx = mod(xi + i, n);
      const cy = mod(yi + j, n);
      const px = xi + i + 0.5 + (hash(cx, cy, seed) - 0.5) * loose;
      const py = yi + j + 0.5 + (hash(cx, cy, seed + 1) - 0.5) * loose;
      const d = Math.hypot(px - x, py - y);
      if (d < near) {
        next = near;
        near = d;
        id = hash(cx, cy, seed + 2);
      } else if (d < next) next = d;
    }
  }
  return { mid: near, edge: (next - near) / 2, id };
}

const pick = (list: readonly Rgb[], id: number): Rgb => list[Math.floor(id * list.length * 0.9999)];
/** Stone with a darker joint round it and a lit top edge. */
const stone = (c: Cell, body: Rgb, joint: Rgb, gap: number): Rgb =>
  c.edge < gap ? joint : lerp(shade(body, 0.82), body, clamp01((c.edge - gap) / 0.16));

export interface Surface {
  /** Tiles until the pattern starts again. */
  period: number;
  at: (u: number, v: number) => Rgb;
}

// ---------------------------------------------------------------- Ground

const P = 6;
const soft = (u: number, v: number, seed: number): number =>
  noise(u, v, 5, P, seed) * 0.45 + noise(u, v, 15, P, seed + 1) * 0.3 + noise(u, v, 60, P, seed + 2) * 0.25;
const mottled = (dark: string, base: string, light: string, seed: number, force = 1.5) => {
  const [d, b, l] = palette(dark, base, light);
  return (u: number, v: number, push = 0): Rgb => {
    const t = clamp01((soft(u, v, seed) - 0.5) * force + 0.5 + push);
    return t < 0.5 ? lerp(d, b, t * 2) : lerp(b, l, t * 2 - 1);
  };
};
/** Small round dots, `share` of the cells having one. */
const dots = (u: number, v: number, n: number, seed: number, share: number, size: number): number | null => {
  const c = cells(u, v, n, P, seed, 0.6);
  return c.id < share && c.mid < size ? c.id / share : null;
};

const lawnBase = mottled('#4c7a25', '#5f9430', '#73a83c', 11, 0.7);
const meadowBase = mottled('#4a6f24', '#5f8a2c', '#7ba542', 21);
const cloverBase = mottled('#356526', '#468033', '#5c9a42', 31);
const prairieBase = mottled('#8d7a36', '#ab9648', '#c9b566', 41);
const redBase = mottled('#9c4a26', '#bd6234', '#d37c48', 51);
const mudBase = mottled('#3d2b1c', '#543c28', '#6b4f37', 61);
const ashBase = mottled('#29272a', '#3a373a', '#4d494c', 71);
const litterBase = mottled('#5a3d20', '#74502b', '#8a6336', 81);
const mossBase = mottled('#3d5c1f', '#557a2a', '#74993b', 91);
const needleBase = mottled('#59401f', '#74552d', '#8c6a3c', 101);
const iceBase = mottled('#a9cfe2', '#c3e1ef', '#dcf1f9', 111, 1.1);
const heathBase = mottled('#5d5a3a', '#77724a', '#92895c', 121);
const fernBase = mottled('#23451c', '#315a26', '#437233', 131);

const FLOWERS = palette('#f4f1e6', '#f2cc3d', '#e07aa8', '#b98ae0', '#e8603c');
const LEAVES = palette('#c8641f', '#d98f2b', '#a83c1e', '#e3b33c', '#8a5526', '#b9791f');
const PEBBLES = palette('#b9ad97', '#9b948a', '#cfc4ae', '#857c70', '#a9967c', '#c4b9a8');
const SCREE = palette('#8b8b88', '#767673', '#9d9c97', '#68686a', '#a8a49b');

export const GROUND_SURFACES: Partial<Record<TerrainType, Surface>> = {
  lawn: { period: P, at: (u, v) => lawnBase(u, v, Math.floor(mod(u, P) * 2) % 2 ? 0.26 : -0.26) },
  meadow: {
    period: P,
    at: (u, v) => {
      const f = dots(u, v, 42, 23, 0.3 + (noise(u, v, 6, P, 24) - 0.5) * 0.7, 0.34);
      return f === null ? meadowBase(u, v, (noise(u, v, 96, P, 25) - 0.5) * 0.4) : pick(FLOWERS, f);
    },
  },
  clover: {
    period: P,
    at: (u, v) => {
      const c = cells(u, v, 66, P, 33, 0.7);
      const f = dots(u, v, 30, 35, 0.1, 0.24);
      return f !== null ? [232, 226, 232] : shade(cloverBase(u, v), c.edge < 0.1 ? 0.76 : 0.95 + c.id * 0.16);
    },
  },
  dry_prairie: { period: P, at: (u, v) => prairieBase(u, v, (noise(u + v * 0.5, v * 1, 90, P, 42) - 0.5) * 0.7 + (noise(u, v, 30, P, 43) - 0.5) * 0.4) },
  red_sand: { period: P, at: (u, v) => redBase(u, v, Math.sin((u * 3 + v * 3 + noise(u, v, 9, P, 52) * 1.8) * Math.PI) * 0.2) },
  pebble_beach: {
    period: P,
    at: (u, v) => {
      const c = cells(u, v, 40, P, 55);
      return stone(c, shade(pick(PEBBLES, c.id), 0.94 + noise(u, v, 5, P, 56) * 0.14), [110, 99, 82], 0.07);
    },
  },
  mud: {
    period: P,
    at: (u, v) => {
      const wet = noise(u, v, 9, P, 63);
      const c = mudBase(u, v, (noise(u, v, 48, P, 64) - 0.5) * 0.4);
      return wet > 0.66 ? lerp(c, [122, 112, 98], clamp01((wet - 0.66) * 5) * 0.6) : c;
    },
  },
  cracked_clay: {
    period: P,
    at: (u, v) => {
      const c = cells(u, v, 17, P, 65);
      const body = lerp([190, 150, 108], [214, 178, 134], c.id * 0.6 + noise(u, v, 70, P, 66) * 0.4);
      return c.edge < 0.035 ? [112, 78, 50] : lerp(shade(body, 0.86), body, clamp01((c.edge - 0.035) / 0.12));
    },
  },
  scree: {
    period: P,
    at: (u, v) => {
      const c = cells(u, v, 27, P, 67, 1);
      return stone(c, shade(pick(SCREE, c.id), 0.9 + noise(u, v, 60, P, 68) * 0.2), [72, 69, 66], 0.05);
    },
  },
  volcanic_ash: {
    period: P,
    at: (u, v) => {
      const c = cells(u, v, 13, P, 72);
      const hot = noise(u, v, 6, P, 73);
      if (c.edge < 0.05 && hot > 0.56) return lerp([196, 62, 18], [255, 172, 52], clamp01((hot - 0.56) * 5) * (1 - c.edge / 0.05));
      return shade(ashBase(u, v, (noise(u, v, 80, P, 74) - 0.5) * 0.5), c.edge < 0.07 ? 0.7 : 1);
    },
  },
  leaf_litter: {
    period: P,
    at: (u, v) => {
      const c = cells(u, v, 44, P, 82, 1);
      return c.id < 0.78 && c.mid < 0.42 ? shade(pick(LEAVES, c.id / 0.78), 0.86 + noise(u, v, 8, P, 83) * 0.24) : shade(litterBase(u, v), 0.86);
    },
  },
  moss: {
    period: P,
    at: (u, v) => {
      const c = cells(u, v, 22, P, 92, 0.9);
      return mossBase(u, v, 0.28 - c.mid * 0.75 + (noise(u, v, 90, P, 93) - 0.5) * 0.3);
    },
  },
  fern_floor: {
    period: P,
    at: (u, v) => {
      // Fronds: pale ribs either side of a stalk, each plant at its own slant
      const c = cells(u, v, 18, P, 132, 0.7);
      const slant = c.id * 6.28;
      const along = u * Math.cos(slant) + v * Math.sin(slant);
      const ribs = Math.sin(along * 62) > 0.1 && c.mid < 0.5;
      return fernBase(u, v, ribs ? 0.5 - c.mid * 0.5 : -0.12);
    },
  },
  pine_needles: {
    period: P,
    at: (u, v) => {
      const a = noise(u * 1, v * 1, 84, P, 102) > 0.66;
      const c = cells(u, v, 20, P, 103);
      const cone = c.id > 0.93 && c.mid < 0.17;
      return cone ? [74, 46, 26] : needleBase(u, v, a ? 0.34 : (noise(u, v, 40, P, 104) - 0.5) * 0.4);
    },
  },
  ice: {
    period: P,
    at: (u, v) => {
      const c = cells(u, v, 7, P, 112, 1);
      const fine = cells(u, v, 19, P, 113, 1);
      const base = iceBase(u, v, Math.sin((u - v) * Math.PI * 1) * 0.12);
      if (c.edge < 0.022) return [246, 253, 255];
      return fine.edge < 0.022 && noise(u, v, 8, P, 114) > 0.55 ? lerp(base, [244, 252, 255], 0.6) : base;
    },
  },
  tundra_heath: {
    period: P,
    at: (u, v) => {
      const snow = noise(u, v, 8, P, 122) * 0.7 + noise(u, v, 34, P, 123) * 0.3;
      if (snow > 0.6) return lerp([206, 220, 228], [240, 247, 250], clamp01((snow - 0.6) * 5));
      const f = dots(u, v, 48, 124, 0.13, 0.32);
      return f !== null ? (f > 0.5 ? [148, 82, 110] : [158, 64, 46]) : heathBase(u, v, (noise(u, v, 90, P, 125) - 0.5) * 0.5);
    },
  },
};

// ---------------------------------------------------------------- Paths

/** Where a spot lies in its slab, when rows of slabs are laid `across` by `down` to the tile. */
const slab = (u: number, v: number, across: number, down: number, shift = 0) => {
  const row = Math.floor(v * down);
  const x = u * across + (mod(row, 2) ? shift : 0);
  const col = Math.floor(x);
  const fx = x - col;
  const fy = v * down - row;
  return { col, row, fx, fy, edge: Math.min(Math.min(fx, 1 - fx) / across, Math.min(fy, 1 - fy) / down) };
};
const grain = (u: number, v: number, period: number, seed: number) => 0.92 + noise(u, v, 48 * period, period, seed) * 0.16;

const BRICKS = palette('#a4513c', '#b5624a', '#964633', '#ad5a44', '#bb6d52');
const GOLD = palette('#e2b23a', '#d9a42e', '#ecc254', '#cf9a2a');
const FLAGS = palette('#a79f8f', '#b7ae9a', '#968f82', '#bfb29a', '#a49a86');
const COBBLES = palette('#8d8578', '#a0978a', '#777067', '#b0a594', '#857560');
const CLAYS = palette('#c9714a', '#d17c53', '#bd6540', '#d98a62');
const BLUES = palette('#2f6fa8', '#4b9cc9', '#f2ead6', '#e0b04a', '#2a4f80', '#7cc0d8');
const CHIPS = palette('#a8743f', '#8c5a2e', '#c29258', '#764822', '#b58349');
const RAINBOW = palette('#dc4438', '#ee8a30', '#f2cb3c', '#57ad4c', '#3c86cf', '#8655b8');
const PLAY = palette('#e65a4c', '#f4bf3a', '#4aa3dc', '#62b95a');

/** Inside a paw: one pad and four toes, pointing up the v axis. */
const paw = (x: number, y: number): boolean =>
  (x / 0.62) ** 2 + ((y - 0.25) / 0.48) ** 2 < 1 ||
  [[-0.72, -0.28], [-0.27, -0.66], [0.27, -0.66], [0.72, -0.28]].some(([a, b]) => ((x - a) / 0.21) ** 2 + ((y - b) / 0.28) ** 2 < 1);
/** A three-toed dinosaur's footprint. */
const track = (x: number, y: number): boolean => {
  if ((x / 0.34) ** 2 + ((y - 0.45) / 0.4) ** 2 < 1) return true;
  return [[-0.62, -0.42], [0, -0.95], [0.62, -0.42]].some(([a, b]) => {
    const [dx, dy] = [a, b - 0.35];
    const t = clamp01((x * dx + (y - 0.35) * dy) / (dx * dx + dy * dy));
    return Math.hypot(x - dx * t, y - 0.35 - dy * t) < 0.2 - t * 0.12;
  });
};

export const PATH_SURFACES: Partial<Record<PathType, Surface>> = {
  herringbone_path: {
    period: 1,
    at: (u, v) => {
      // Bricks of one by two, every row stepping aside by one
      const n = 8;
      const x = Math.floor(mod(u, 1) * n);
      const y = Math.floor(mod(v, 1) * n);
      const k = mod(x - y, 4);
      const flat = k < 2;
      const fx = mod(u * n, 1);
      const fy = mod(v * n, 1);
      const long = flat ? (k === 0 ? fx : 1 - fx) : k === 3 ? fy : 1 - fy;
      const side = flat ? Math.min(fy, 1 - fy) : Math.min(fx, 1 - fx);
      const ox = flat ? mod(x - k, n) : x;
      const oy = flat ? y : mod(k === 3 ? y : y - 1, n);
      if (side < 0.1 || long < 0.1) return [120, 78, 62];
      return shade(pick(BRICKS, hash(ox, oy, flat ? 5 : 6)), grain(u, v, 1, 7));
    },
  },
  yellow_brick_path: {
    period: 1,
    at: (u, v) => {
      const s = slab(u, v, 3, 6, 0.5);
      return s.edge < 0.014 ? [158, 112, 34] : shade(pick(GOLD, hash(mod(s.col, 3), mod(s.row, 6), 8)), grain(u, v, 1, 9));
    },
  },
  flagstone_path: {
    period: 3,
    at: (u, v) => {
      const c = cells(u, v, 7, 3, 12, 0.9);
      return c.edge < 0.055 ? lerp([92, 118, 52], [70, 92, 40], noise(u, v, 60, 3, 13)) : stone(c, shade(pick(FLAGS, c.id), grain(u, v, 3, 14)), [90, 110, 52], 0.05);
    },
  },
  river_stone_path: {
    period: 3,
    at: (u, v) => {
      const c = cells(u, v, 17, 3, 15, 0.55);
      const body = pick(COBBLES, c.id);
      return c.mid > 0.52 || c.edge < 0.05 ? [84, 74, 60] : lerp(shade(body, 1.14), shade(body, 0.8), c.mid / 0.52);
    },
  },
  hex_path: {
    period: 1,
    at: (u, v) => {
      // Six-sided pavers, three across and four rows to the tile
      let near = 9;
      let next = 9;
      let id = 0;
      for (let row = -1; row <= 4; row++) {
        for (let col = -1; col <= 3; col++) {
          const px = (col + (mod(row, 2) ? 0.5 : 0) + 0.25) / 3;
          const py = (row + 0.5) / 4;
          const d = Math.hypot((mod(u, 1) - px) * 1, (mod(v, 1) - py) * 1.1);
          if (d < near) {
            next = near;
            near = d;
            id = hash(mod(col, 3), mod(row, 4), 16);
          } else if (d < next) next = d;
        }
      }
      return next - near < 0.03 ? [120, 114, 104] : shade(pick(palette('#b4aa9a', '#c6bba8', '#a29a8c'), id), grain(u, v, 1, 17));
    },
  },
  terracotta_path: {
    period: 1,
    at: (u, v) => {
      const s = slab(u, v, 3, 3);
      return s.edge < 0.018 ? [226, 196, 164] : shade(pick(CLAYS, hash(mod(s.col, 3), mod(s.row, 3), 18)), grain(u, v, 1, 19));
    },
  },
  checker_path: {
    period: 1,
    at: (u, v) => {
      const s = slab(u, v, 4, 4);
      const vein = Math.abs(noise(u, v, 6, 1, 27) - 0.5) < 0.035;
      const c: Rgb = mod(s.col + s.row, 2) ? [52, 54, 60] : [236, 232, 222];
      return s.edge < 0.006 ? [128, 124, 116] : vein ? lerp(c, [150, 148, 146], 0.4) : c;
    },
  },
  marble_path: {
    period: 2,
    at: (u, v) => {
      const s = slab(u, v, 1, 1);
      const w = noise(u, v, 7, 2, 28) * 0.7 + noise(u, v, 20, 2, 29) * 0.3;
      const vein = clamp01(1 - Math.abs(w - 0.5) * 22);
      return s.edge < 0.014 ? [176, 168, 154] : lerp(lerp([240, 236, 228], [226, 220, 210], w), [166, 160, 158], vein * 0.55);
    },
  },
  mosaic_path: {
    period: 1,
    at: (u, v) => {
      const n = 12;
      const s = slab(u, v, n, n);
      if (s.edge < 0.01) return [214, 206, 190];
      const r = Math.hypot(mod(s.col, n) - 5.5, mod(s.row, n) - 5.5);
      const ring = Math.floor(r / 1.55);
      const c = BLUES[[3, 2, 1, 0, 2, 4][Math.min(5, ring)]];
      return shade(c, 0.9 + hash(mod(s.col, n), mod(s.row, n), 36) * 0.2);
    },
  },
  concrete_path: {
    period: 2,
    at: (u, v) => {
      const s = slab(u, v, 1, 1);
      const c = lerp([176, 173, 165], [194, 191, 182], noise(u, v, 9, 2, 37) * 0.6 + noise(u, v, 90, 2, 38) * 0.4);
      return s.edge < 0.016 ? [132, 129, 122] : c;
    },
  },
  woodchip_path: {
    period: 3,
    at: (u, v) => {
      const c = cells(u * 1, v * 1, 40, 3, 44, 1);
      return c.edge < 0.06 ? [88, 56, 30] : shade(pick(CHIPS, c.id), grain(u, v, 3, 45));
    },
  },
  sand_path: {
    period: 1,
    at: (u, v) => {
      // Raked into even furrows
      const t = Math.sin((u * 9 + Math.sin(v * Math.PI * 2) * 0.4) * Math.PI * 2);
      return shade([224, 196, 146], 0.95 + t * 0.055 + (noise(u, v, 60, 1, 46) - 0.5) * 0.1);
    },
  },
  shell_path: {
    period: 2,
    at: (u, v) => {
      const c = cells(u, v, 34, 2, 47, 1);
      return c.edge < 0.06 ? [196, 180, 158] : shade(pick(palette('#f4ece0', '#efdccb', '#e6d2c4', '#fbf7ef', '#ecc9bd'), c.id), 0.96);
    },
  },
  stepping_path: {
    period: 2,
    at: (u, v) => {
      const c = cells(u, v, 4, 2, 48, 0.3);
      const wobble = 0.37 + (noise(u, v, 12, 2, 49) - 0.5) * 0.12;
      if (c.mid > wobble) return shade([95, 138, 44], 0.84 + noise(u, v, 70, 2, 50) * 0.32);
      return lerp(shade([176, 170, 158], 1.06), [126, 120, 110], clamp01((c.mid - wobble + 0.1) / 0.1));
    },
  },
  log_path: {
    period: 2,
    at: (u, v) => {
      // Slices of tree trunk set in the soil
      const c = cells(u, v, 7, 2, 53, 0.35);
      if (c.mid > 0.45) return shade([98, 72, 46], 0.82 + noise(u, v, 60, 2, 54) * 0.36);
      if (c.mid > 0.38) return [92, 62, 36];
      return lerp([222, 184, 126], [178, 132, 80], Math.sin(c.mid * 62 + c.id * 6) * 0.5 + 0.5);
    },
  },
  rainbow_path: {
    period: 1,
    at: (u, v) => {
      const k = Math.floor(mod(u, 1) * 6);
      const f = mod(u * 6, 1);
      return f < 0.05 ? [250, 246, 236] : shade(RAINBOW[k], grain(u, v, 1, 57));
    },
  },
  paw_path: {
    period: 2,
    at: (u, v) => {
      const base = shade([190, 168, 134], grain(u, v, 2, 58));
      for (const [x, y] of [[0.45, 0.5], [0.95, 1.5], [1.45, 0.5], [1.95, 1.5]]) {
        const dx = (mod(u - x + 1, 2) - 1) / 0.25;
        const dy = (mod(v - y + 1, 2) - 1) / 0.25;
        if (paw(dx, dy)) return [104, 78, 52];
      }
      return base;
    },
  },
  dino_path: {
    period: 2,
    at: (u, v) => {
      const c = cells(u, v, 5, 2, 59);
      const base = shade([172, 142, 104], grain(u, v, 2, 60) * (c.edge < 0.03 ? 0.84 : 1));
      for (const [x, y] of [[0.5, 0.5], [1.4, 1.5]]) {
        const dx = (mod(u - x + 1, 2) - 1) / 0.42;
        const dy = (mod(v - y + 1, 2) - 1) / 0.42;
        if (track(dx, dy)) return track(dx + 0.07, dy + 0.07) ? [108, 82, 54] : [78, 58, 38];
      }
      return base;
    },
  },
  play_path: {
    period: 2,
    at: (u, v) => {
      const c = cells(u, v, 4, 2, 62, 0.5);
      const ground = shade([70, 152, 158], 0.94 + noise(u, v, 130, 2, 69) * 0.12);
      return c.mid < 0.26 + c.id * 0.14 ? shade(pick(PLAY, c.id), 0.96 + noise(u, v, 130, 2, 70) * 0.1) : ground;
    },
  },
  bamboo_walk: {
    period: 1,
    at: (u, v) => {
      const n = 11;
      const f = mod(v * n, 1);
      const row = mod(Math.floor(v * n), n);
      const joint = Math.abs(mod(u * 2 + hash(row, 1, 75), 1) - 0.5) > 0.47;
      return f < 0.09 ? [92, 86, 36] : shade(joint ? [150, 132, 58] : [202, 186, 98], 1.12 - Math.abs(f - 0.42) * 0.62 + hash(row, 3, 76) * 0.08);
    },
  },
  steel_walk: {
    period: 1,
    at: (u, v) => {
      const x = mod(u * 16, 1);
      const y = mod(v * 16, 1);
      const frame = Math.min(mod(u, 1), 1 - mod(u, 1), mod(v, 1), 1 - mod(v, 1)) < 0.035;
      return frame ? [150, 158, 164] : x < 0.34 || y < 0.34 ? [132, 141, 148] : [52, 66, 76];
    },
  },
  causeway_path: {
    period: 2,
    at: (u, v) => {
      const s = slab(u, v, 2, 4, 0.5);
      const c = lerp([148, 140, 126], [182, 173, 156], hash(mod(s.col, 4), mod(s.row, 8), 77));
      const green = noise(u, v, 9, 2, 78) > 0.68;
      return s.edge < 0.02 ? (green ? [84, 100, 56] : [98, 90, 78]) : shade(green ? lerp(c, [120, 136, 84], 0.35) : c, grain(u, v, 2, 79));
    },
  },
};

/** One diamond of a surface, with a pixel to spare on all sides so that no seams show. */
/** Size of the picture of one tile, with a pixel of bleed each side. */
const TILE_W = 66;
const TILE_H = 34;

/** The colours of one tile. Needs no page, so a worker can do it. */
export function surfacePixels(s: Surface, tx: number, ty: number): Uint8ClampedArray<ArrayBuffer> {
  const HW = 32;
  const HH = 16;
  const data = new Uint8ClampedArray(TILE_W * TILE_H * 4);
  const SUB = [0.2, 0.5, 0.8];
  for (let y = 0; y < TILE_H; y++) {
    for (let x = 0; x < TILE_W; x++) {
      const cu = ((x - 0.5 - HW) / HW + (y - 0.5) / HH) / 2;
      const cv = ((y - 0.5) / HH - (x - 0.5 - HW) / HW) / 2;
      if (cu < -0.022 || cv < -0.022 || cu > 1.022 || cv > 1.022) continue;
      const sum: Rgb = [0, 0, 0];
      for (const sy of SUB) {
        for (const sx of SUB) {
          const a = (x + sx - 1 - HW) / HW;
          const b = (y + sy - 1) / HH;
          const c = s.at(mod(tx + (a + b) / 2, s.period), mod(ty + (b - a) / 2, s.period));
          sum[0] += c[0];
          sum[1] += c[1];
          sum[2] += c[2];
        }
      }
      const i = (y * TILE_W + x) * 4;
      for (let k = 0; k < 3; k++) data[i + k] = Math.min(255, sum[k] / 9);
      data[i + 3] = 255;
    }
  }
  return data;
}

export function surfaceCanvas(data: Uint8ClampedArray<ArrayBuffer>): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = TILE_W;
  canvas.height = TILE_H;
  canvas.getContext('2d')!.putImageData(new ImageData(data, TILE_W, TILE_H), 0, 0);
  return canvas;
}

export interface SurfaceTile {
  key: string;
  data: Uint8ClampedArray<ArrayBuffer>;
}

/** Draws every tile of every pattern, menu pictures first. */
export function drawAllSurfaces(send: (tile: SurfaceTile) => void): void {
  const all = [
    ...Object.entries(GROUND_SURFACES).map(([id, s]) => ({ id: `ground_${id}`, s: s as Surface })),
    ...Object.entries(PATH_SURFACES).map(([id, s]) => ({ id: `path_${id}`, s: s as Surface })),
  ];
  for (const { id, s } of all) send({ key: `${id}_0_0`, data: surfacePixels(s, 0, 0) });
  for (const { id, s } of all) {
    for (let n = 1; n < s.period * s.period; n++) {
      const tx = n % s.period;
      const ty = Math.floor(n / s.period);
      send({ key: `${id}_${tx}_${ty}`, data: surfacePixels(s, tx, ty) });
    }
  }
}
