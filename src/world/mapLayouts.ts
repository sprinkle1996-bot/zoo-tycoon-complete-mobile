import { TERRAIN_MAP } from '../data/terrain';
import type { TileMap } from '../engine/TileMap';
import type { SceneryId } from '../types/entities';
import type { BiomeTemplate } from '../types/game';
import type { PathType, TerrainType, TileData } from '../types/grid';

/** Everything a landscape needs to shape itself. Heights are in terrain levels; slopes are smoothed afterwards. */
export interface LandCtx {
  map: TileMap;
  w: number;
  h: number;
  /** Middle of the entrance avenue, and the row of the central plaza. */
  ex: number;
  plazaY: number;
  path: PathType;
  /** The tile if it may be shaped, otherwise null (paths, entrance, border). */
  open(x: number, y: number): TileData | null;
  /** Smooth random field, 0..1, with features about `scale` tiles across. */
  noise(x: number, y: number, scale: number, seed: number): number;
  /** 0 beside the avenue, the plaza and the outer wall, 1 out in the grounds. */
  wild(x: number, y: number, keepClear?: number): number;
  water(x: number, y: number, kind: 'fresh_water' | 'salt_water', depth: number): void;
  /** Moves a tile up or down as a block once the slopes are done, which leaves cliffs around it. */
  lift(x: number, y: number, by: number): void;
}

export interface MapLayoutDef {
  id: BiomeTemplate;
  name: string;
  subtitle: string;
  tag: string;
  base: TerrainType;
  /** Path style of the stubs leading off the plaza. */
  path: PathType;
  trees: readonly [SceneryId, SceneryId];
  /** Share of wooded tiles that start with a tree. */
  woods?: number;
  shape(c: LandCtx): void;
}

function each(c: LandCtx, fn: (t: TileData, x: number, y: number) => void): void {
  for (let y = 0; y < c.h; y++) {
    for (let x = 0; x < c.w; x++) {
      const t = c.open(x, y);
      if (t) fn(t, x, y);
    }
  }
}

/** Stepped height from a 0..1 field: nothing below `from`, then one level per 1/gain. */
const steps = (n: number, from: number, gain: number, max: number) =>
  Math.max(0, Math.min(max, Math.round((n - from) * gain)));

export const MAP_LAYOUTS: readonly MapLayoutDef[] = [
  {
    id: 'grassy_plains',
    name: 'Grassy Plains',
    subtitle: 'An open meadow with low hills beyond the fountain. The easiest place to start.',
    tag: 'Easy',
    base: 'grass',
    path: 'cobble_path',
    trees: ['deciduous_oak', 'acacia_tree'],
    shape: (c) =>
      each(c, (t, x, y) => {
        t.elevation = steps(c.noise(x, y, 11, 3) * c.wild(x, y, 15), 0.46, 7, 2);
      }),
  },
  {
    id: 'open_field',
    name: 'Open Field',
    subtitle: 'Perfectly flat and completely empty. Shape every hill yourself.',
    tag: 'Blank',
    base: 'grass',
    path: 'cobble_path',
    trees: ['deciduous_oak', 'birch_tree'],
    shape: () => {},
  },
  {
    id: 'rolling_hills',
    name: 'Rolling Hills',
    subtitle: 'Green hills and wooded hollows with ponds tucked between them.',
    tag: 'Hilly',
    base: 'grass',
    path: 'cobble_path',
    trees: ['deciduous_oak', 'birch_tree'],
    woods: 0.2,
    shape: (c) =>
      each(c, (t, x, y) => {
        const wild = c.wild(x, y, 8);
        const n = c.noise(x, y, 13, 21);
        if (n < 0.27 && wild > 0.6) {
          c.water(x, y, 'fresh_water', 2);
          return;
        }
        t.elevation = steps(n * wild, 0.42, 11, 4);
        if (c.noise(x, y, 10, 40) > 0.6) t.terrain = 'deciduous';
      }),
  },
  {
    id: 'savannah_flats',
    name: 'Savannah Flats',
    subtitle: 'Sunlit savannah and dusty plains with rocky rises and a watering hole.',
    tag: 'Safari',
    base: 'savannah',
    path: 'dirt_path',
    trees: ['acacia_tree', 'baobab_tree'],
    shape: (c) => {
      each(c, (t, x, y) => {
        if (c.w > 100 ? c.noise(x, y, 13, 70) > 0.63 : Math.sin(x * 0.22 + y * 0.14) + Math.cos(y * 0.26) > 0.85) t.terrain = 'dirt';
        t.elevation = steps(c.noise(x, y, 9, 12) * c.wild(x, y, 15), 0.52, 10, 3);
      });
      pool(c, c.ex + Math.round(c.w * 0.16), Math.max(8, c.plazaY - 8), 6, 4.2, 'fresh_water', 2, 'dirt');
    },
  },
  {
    id: 'red_canyon',
    name: 'Red Canyon',
    subtitle: 'Flat-topped mesas over a dry plain, cut by a gorge with a stream at the bottom.',
    tag: 'Cliffs',
    base: 'sand',
    path: 'dirt_path',
    trees: ['saguaro_cactus', 'desert_shrub'],
    woods: 0.05,
    shape: (c) => {
      const gorge = (y: number) => c.ex + c.w * 0.25 + Math.sin(y * 0.17) * 4 + Math.sin(y * 0.41) * 1.5;
      each(c, (t, x, y) => {
        const wild = c.wild(x, y, 9);
        const off = Math.abs(x - gorge(y));
        if (off < 4.2 && x > c.ex + 8 && y < c.h - 9 && y > 4) {
          c.lift(x, y, off < 2.8 ? -3 : -1);
          if (off < 1) c.water(x, y, 'fresh_water', 2);
          else t.terrain = 'dirt';
          return;
        }
        if (off < 6.5) return;
        const n = c.noise(x, y, 11, 77) * wild;
        if (n > 0.55) {
          t.terrain = 'dirt';
          c.lift(x, y, n > 0.66 ? 5 : 3);
        } else if (c.noise(x, y, 8, 5) > 0.62) t.terrain = 'savannah';
      });
    },
  },
  {
    id: 'coastal_beach',
    name: 'Coastal Beach',
    subtitle: 'Golden sand and dunes along a deep saltwater cove.',
    tag: 'Seaside',
    base: 'sand',
    path: 'cobble_path',
    trees: ['rainforest_palm', 'savannah_rock'],
    shape: (c) => {
      const water = Math.round(c.h * 0.25);
      each(c, (t, x, y) => {
        const shore = y + (c.w - 1 - x) * 0.35 + Math.sin(x * 0.22) * 2.5;
        if (shore < water) {
          c.water(x, y, 'salt_water', shore < water * 0.6 ? 5 : 3);
          return;
        }
        if (shore >= c.h * 0.44 && y > c.h - 20 && x < c.ex - 6) t.terrain = 'grass';
        if (shore > water + 5) t.elevation = steps(c.noise(x, y, 7, 31) * c.wild(x, y, 15), 0.52, 8, 2);
      });
    },
  },
  {
    id: 'lagoon_islands',
    name: 'Lagoon Islands',
    subtitle: 'Palm islands around a turquoise lagoon, joined by sandbars and boardwalks.',
    tag: 'Water',
    base: 'grass',
    path: 'boardwalk',
    trees: ['rainforest_palm', 'orchid_bush'],
    woods: 0.16,
    shape: (c) => {
      each(c, (t, x, y) => {
        const wild = c.wild(x, y, 6);
        const n = c.noise(x, y, 14, 64) * 0.75 + c.noise(x, y, 6, 65) * 0.25;
        const edge = Math.min(x - 2, c.w - 3 - x, y - 2) / 5;
        const land = n + (1 - wild) * 0.5 - Math.max(0, 1 - edge) * 0.28;
        if (land < 0.52) c.water(x, y, 'salt_water', land < 0.42 ? 4 : 2);
        else if (land < 0.575) t.terrain = 'sand';
        else {
          t.terrain = c.noise(x, y, 8, 9) > 0.5 ? 'rainforest' : 'grass';
          t.elevation = steps(land * wild, 0.62, 16, 3);
        }
      });
      bridge(c, c.ex - 3, c.plazaY, -1, 0, Math.round(c.w * 0.36));
      bridge(c, c.ex + 3, c.plazaY, 1, 0, Math.round(c.w * 0.36));
      bridge(c, c.ex, c.plazaY - 3, 0, -1, Math.round(c.h * 0.42));
    },
  },
  {
    id: 'jungle_river',
    name: 'Jungle River',
    subtitle: 'A wide brown river winding through rainforest, with bridges to the far bank.',
    tag: 'Rainforest',
    base: 'rainforest',
    path: 'dirt_path',
    trees: ['rainforest_palm', 'kapok_tree'],
    woods: 0.2,
    shape: (c) => {
      const mid = c.plazaY - Math.round(c.h * 0.17);
      const river = (x: number) => mid + Math.sin(x * 0.15) * 3.4 + Math.sin(x * 0.37 + 1) * 1.2;
      each(c, (t, x, y) => {
        const off = Math.abs(y - river(x));
        if (off < 2) {
          c.water(x, y, 'fresh_water', 3);
          return;
        }
        if (off < 3.1) {
          t.terrain = 'dirt';
          return;
        }
        if (c.noise(x, y, 7, 14) > 0.6) t.terrain = 'grass';
        const inland = Math.min(1, (off - 3) / 5);
        t.elevation = steps(c.noise(x, y, 10, 50) * c.wild(x, y, 8) * inland, 0.42, 12, y < mid ? 5 : 3);
      });
      bridge(c, c.ex, c.plazaY - 3, 0, -1, Math.round(c.h * 0.3));
      bridge(c, c.ex - Math.round(c.w * 0.26), mid + 7, 0, -1, 13);
    },
  },
  {
    id: 'marshland',
    name: 'Marshland',
    subtitle: 'Reedy pools and grassy hummocks. Bring boardwalk.',
    tag: 'Wetland',
    base: 'grass',
    path: 'boardwalk',
    trees: ['willow_tree', 'reed_bed'],
    woods: 0.22,
    shape: (c) =>
      each(c, (t, x, y) => {
        const wild = c.wild(x, y, 7);
        const n = c.noise(x, y, 6, 90);
        if (n < 0.4 && wild > 0.5) c.water(x, y, 'fresh_water', n < 0.3 ? 3 : 1);
        else if (n < 0.45) t.terrain = 'dirt';
        else {
          if (c.noise(x, y, 9, 91) > 0.58) t.terrain = 'deciduous';
          t.elevation = steps(n * wild, 0.6, 12, 2);
        }
      }),
  },
  {
    id: 'great_lake',
    name: 'Great Lake',
    subtitle: 'A broad lake with an island in the middle, ringed by wooded hills.',
    tag: 'Lakeside',
    base: 'grass',
    path: 'slate_path',
    trees: ['maple_tree', 'birch_tree'],
    woods: 0.18,
    shape: (c) => {
      const cy = c.plazaY - Math.round(c.h * 0.29);
      const rx = c.w * 0.3;
      const ry = c.h * 0.17;
      each(c, (t, x, y) => {
        const d = Math.hypot((x - c.ex) / rx, (y - cy) / ry) + (c.noise(x, y, 6, 8) - 0.5) * 0.24;
        if (d < 1 && d > 0.42) {
          c.water(x, y, 'fresh_water', d < 0.8 ? 4 : 2);
          return;
        }
        if (d < 0.42) {
          t.terrain = 'deciduous';
          t.elevation = steps(1 - d, 0.62, 8, 2);
          return;
        }
        if (d < 1.12) {
          t.terrain = 'sand';
          return;
        }
        if (c.noise(x, y, 9, 33) > 0.54) t.terrain = 'deciduous';
        t.elevation = steps(c.noise(x, y, 11, 34) * c.wild(x, y, 9) * Math.min(1, (d - 1.1) * 3), 0.42, 11, 4);
      });
      bridge(c, c.ex, c.plazaY - 3, 0, -1, Math.max(4, Math.round(c.plazaY - 3 - cy)));
    },
  },
  {
    id: 'mountain_pass',
    name: 'Mountain Pass',
    subtitle: 'Snow-capped peaks either side of a green valley and a cold clear tarn.',
    tag: 'Highland',
    base: 'grass',
    path: 'gravel_path',
    trees: ['snow_pine', 'birch_tree'],
    woods: 0.18,
    shape: (c) => {
      const peaks: readonly (readonly [number, number, number, number])[] = [
        [c.ex - c.w * 0.27, c.h * 0.24, c.w * 0.21, 8],
        [c.ex + c.w * 0.27, c.h * 0.2, c.w * 0.2, 8],
        [c.ex + c.w * 0.31, c.h * 0.58, c.w * 0.14, 5],
        [c.ex - c.w * 0.33, c.h * 0.62, c.w * 0.13, 4],
      ];
      each(c, (t, x, y) => {
        let height = 0;
        for (const [px, py, r, top] of peaks) {
          const d = Math.hypot(x - px, y - py) / r + (c.noise(x, y, 6, 70) - 0.5) * 0.4;
          height = Math.max(height, Math.round((1 - d) * top * 1.15));
        }
        height = Math.min(8, Math.round(height * Math.min(1, c.wild(x, y, 7) * 1.4)));
        t.elevation = height;
        // Rock bands: the mountain climbs in steps as well as slopes
        const crag = height + (c.noise(x, y, 5, 73) - 0.5) * 1.6;
        if (crag >= 3) c.lift(x, y, crag >= 5.4 ? 4 : 2);
        if (height >= 5) t.terrain = 'snow';
        else if (height >= 2) t.terrain = 'coniferous';
        else if (c.noise(x, y, 8, 71) > 0.62) t.terrain = 'deciduous';
      });
      pool(c, c.ex, Math.round(c.h * 0.24), 5, 4, 'fresh_water', 3, 'dirt');
    },
  },
  {
    id: 'prehistoric_valley',
    name: 'Prehistoric Valley',
    subtitle: 'Fern forest and rainforest ridges with a stream. Made for giants.',
    tag: 'Dinosaurs',
    base: 'coniferous',
    path: 'dirt_path',
    trees: ['monkey_puzzle', 'prehistoric_fern'],
    shape: (c) => {
      const base = Math.max(8, Math.floor(c.h * 0.28));
      each(c, (t, x, y) => {
        // Waves are fine on a small map. On a large one they'd show as a pattern
        const wave = c.w > 100 ? (c.noise(x, y, 15, 71) - 0.5) * 3.4 : Math.sin(x * 0.24) + Math.cos(y * 0.22);
        t.terrain = wave > 0.35 ? 'rainforest' : wave < -0.75 ? 'deciduous' : 'coniferous';
        const off = y - Math.round(base + Math.sin(x * 0.25) * 2.5);
        if (x >= 4 && x < c.w - 4 && (off === 0 || off === 1)) {
          c.water(x, y, 'fresh_water', 2);
          return;
        }
        const bank = Math.min(1, Math.abs(off - 0.5) / 5);
        t.elevation = steps(c.noise(x, y, 9, 44) * c.wild(x, y, 15) * bank, 0.45, 10, 3);
      });
    },
  },
  {
    id: 'old_volcano',
    name: 'Old Volcano',
    subtitle: 'A sleeping volcano with a sunken crater above the fern forest.',
    tag: 'Volcano',
    base: 'coniferous',
    path: 'dirt_path',
    trees: ['cycad_palm', 'prehistoric_fern'],
    woods: 0.16,
    shape: (c) => {
      const cx = c.ex + c.w * 0.04;
      const cy = c.h * 0.27;
      c.map.volcano = craterOf(c.map);
      const rim = 4.5 + c.w * 0.02 + Math.max(0, c.w - 100) * 0.03;
      each(c, (t, x, y) => {
        const d = Math.hypot(x - cx, y - cy) + (c.noise(x, y, 5, 60) - 0.5) * 2.4;
        const wild = Math.min(1, c.wild(x, y, 6) * 1.5);
        if (d < rim) {
          t.elevation = 8;
          t.terrain = 'dirt';
          c.lift(x, y, 2);
          if (d < rim - 1.4) {
            c.lift(x, y, -6);
            if (d < (c.w > 100 ? rim * 0.42 : 1.9)) c.water(x, y, 'fresh_water', 2);
          }
          return;
        }
        const cone = Math.max(0, Math.round((8 - (d - rim) * (c.w > 100 ? 0.45 : 0.72)) * wild));
        t.elevation = Math.max(cone, steps(c.noise(x, y, 10, 61) * c.wild(x, y, 9), 0.5, 9, 2));
        if (cone >= 5) t.terrain = 'dirt';
        else if (cone >= 3) t.terrain = 'savannah';
        else if (c.noise(x, y, 8, 62) > 0.52) t.terrain = 'rainforest';
      });
    },
  },
  {
    id: 'arctic_tundra',
    name: 'Arctic Tundra',
    subtitle: 'Snow plains, frozen ridges, pine pockets and a glacial lake.',
    tag: 'Snow',
    base: 'snow',
    path: 'cobble_path',
    trees: ['snow_pine', 'glacier_rock'],
    shape: (c) => {
      each(c, (t, x, y) => {
        const wave = c.w > 100 ? (c.noise(x, y, 16, 72) - 0.5) * 4 : Math.sin(x * 0.19) + Math.cos(y * 0.21);
        if (wave < -0.95 && y < c.plazaY - 6) t.terrain = 'coniferous';
        t.elevation = steps(c.noise(x, y, 9, 25) * c.wild(x, y, 15), 0.46, 11, 4);
      });
      pool(c, c.ex - Math.round(c.w * 0.17), Math.max(9, c.plazaY - 9), 4.6, 3.8, 'fresh_water', 3, 'snow');
    },
  },
  {
    id: 'ice_fjord',
    name: 'Ice Fjord',
    subtitle: 'Arms of the sea cut between white cliffs. Cold-water country.',
    tag: 'Fjord',
    base: 'snow',
    path: 'slate_path',
    trees: ['snow_pine', 'glacier_rock'],
    woods: 0.08,
    shape: (c) => {
      const arms: readonly (readonly [number, number, number])[] = [
        [c.ex - c.w * 0.25, c.h * 0.6, 3.6],
        [c.ex + c.w * 0.12, c.h * 0.36, 3],
        [c.ex + c.w * 0.32, c.h * 0.56, 3.3],
      ];
      each(c, (t, x, y) => {
        let sea = 9;
        for (const [ax, end, width] of arms) {
          const mid = ax + Math.sin(y * 0.2 + ax) * 2.4;
          const taper = y < end ? 1 : 1 - (y - end) / 4;
          sea = Math.min(sea, Math.abs(x - mid) - width * Math.max(0, taper) * (0.75 + c.noise(x, y, 5, 80) * 0.5));
        }
        if (sea < 0 && c.wild(x, y, 5) > 0.1) {
          c.lift(x, y, -2);
          c.water(x, y, 'salt_water', sea < -1.4 ? 5 : 3);
          return;
        }
        t.elevation = steps(c.noise(x, y, 9, 81) * c.wild(x, y, 8) * Math.min(1, sea / 4), 0.44, 12, 5);
        if (c.noise(x, y, 8, 82) > 0.64) t.terrain = 'coniferous';
      });
    },
  },
];

export const MAP_LAYOUT_BY_ID = new Map<string, MapLayoutDef>(MAP_LAYOUTS.map((l) => [l.id, l]));

function pool(
  c: LandCtx,
  cx: number,
  cy: number,
  rx: number,
  ry: number,
  kind: 'fresh_water' | 'salt_water',
  depth: number,
  shore: TerrainType,
): void {
  for (let y = Math.floor(cy - ry - 2); y <= cy + ry + 2; y++) {
    for (let x = Math.floor(cx - rx - 2); x <= cx + rx + 2; x++) {
      const t = c.open(x, y);
      if (!t) continue;
      const d = Math.hypot((x - cx) / rx, (y - cy) / ry);
      if (d <= 0.92) c.water(x, y, kind, depth);
      else if (d <= 1.25) {
        t.terrain = shore;
        t.elevation = 0;
      }
    }
  }
}

/** A walkway in a straight line: boardwalk over water, the map's own path style on land. */
function bridge(c: LandCtx, x0: number, y0: number, dx: number, dy: number, length: number): void {
  for (let i = 0; i < length; i++) {
    const t = c.open(x0 + dx * i, y0 + dy * i);
    if (!t) continue;
    t.elevation = 0;
    t.path = TERRAIN_MAP[t.terrain].isWater ? 'boardwalk' : c.path;
    // Keep the ground beside it level enough to walk off
    for (const s of [-1, 1]) {
      const side = c.open(x0 + dx * i + dy * s, y0 + dy * i + dx * s);
      if (side) side.elevation = Math.min(side.elevation, 1);
    }
  }
}

function valueNoise(x: number, y: number, seed: number): number {
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  const s = (t: number) => t * t * (3 - 2 * t);
  const at = (a: number, b: number) => {
    let n = Math.imul(a, 374761393) ^ Math.imul(b, 668265263) ^ Math.imul(seed, 1440662683);
    n = Math.imul(n ^ (n >>> 13), 1274126177);
    return ((n ^ (n >>> 16)) >>> 0) / 4294967295;
  };
  const fx = s(x - xi);
  const fy = s(y - yi);
  const top = at(xi, yi) + (at(xi + 1, yi) - at(xi, yi)) * fx;
  const low = at(xi, yi + 1) + (at(xi + 1, yi + 1) - at(xi, yi + 1)) * fx;
  return top + (low - top) * fy;
}

/** Shapes a map. Returns the block moves to make once slopes have been smoothed. */
/** Where the crater of the Old Volcano map is when it is made. */
const craterOf = (map: TileMap) => ({ x: Math.round(map.entranceCenter.x + map.width * 0.04), y: Math.round(map.height * 0.27) });

/** Finds the crater in saves from before it smoked: water low inside a high rim, where that map has it. */
export function findCrater(map: TileMap): { x: number; y: number } | null {
  const c = craterOf(map);
  const mid = map.getTile(c.x, c.y);
  if (!mid || !TERRAIN_MAP[mid.terrain].isWater) return null;
  let high = 0;
  for (let i = 0; i < 8; i++) {
    let top = 0;
    for (let d = 3; d < 16; d++) top = Math.max(top, map.getTile(Math.round(c.x + Math.cos(i * 0.785) * d), Math.round(c.y + Math.sin(i * 0.785) * d))?.elevation ?? 0);
    if (top >= mid.elevation + 4) high++;
  }
  return high >= 6 ? c : null;
}

export function applyLayout(map: TileMap, def: MapLayoutDef): { x: number; y: number; by: number }[] {
  const w = map.width;
  const h = map.height;
  const ex = map.entranceCenter.x;
  const plazaY = map.fountainCenter?.y ?? map.entranceCenter.y - 12;
  const lifts: { x: number; y: number; by: number }[] = [];
  const open = (x: number, y: number): TileData | null => {
    const t = map.getTile(x, y);
    return t && !t.isLocked && !t.path ? t : null;
  };
  def.shape({
    map,
    w,
    h,
    ex,
    plazaY,
    path: def.path,
    open,
    noise: (x, y, scale, seed) => {
      const a = valueNoise(x / scale, y / scale, seed) * 0.68 + valueNoise((x / scale) * 2.1 + 7, (y / scale) * 2.1 + 3, seed + 1) * 0.32;
      // Two octaves bunch up around the middle; spread them back out
      return Math.max(0, Math.min(1, (a - 0.5) * 1.35 + 0.5));
    },
    wild: (x, y, keepClear = 7) => {
      const toAvenue = y > plazaY ? Math.abs(x - ex) : Math.hypot(x - ex, y - plazaY);
      const inner = (toAvenue - keepClear * 0.6) / (keepClear * 0.6);
      const outer = Math.min(x - 2, y - 2, w - 3 - x, h - 3 - y) / 4;
      return Math.max(0, Math.min(1, inner, outer + 0.1));
    },
    water: (x, y, kind, depth) => {
      const t = open(x, y);
      if (!t) return;
      t.terrain = kind;
      t.waterDepth = depth;
      t.elevation = 0;
    },
    lift: (x, y, by) => lifts.push({ x, y, by }),
  });
  return lifts;
}

/** Cut through the noise below which about this share of points lies. */
const woodShare = (share: number): number => 0.5 + (Math.min(1, Math.max(0, share)) - 0.5) * 0.62;

/** Trees and rocks that are on the land when a park opens. */
export function naturalScenery(map: TileMap, def: Pick<MapLayoutDef, 'trees' | 'woods'>): { sceneryId: SceneryId; x: number; y: number }[] {
  if (!def.woods) return [];
  const out: { sceneryId: SceneryId; x: number; y: number }[] = [];
  const f = map.fountainCenter ?? map.entranceCenter;
  const limit = Math.round((map.width * map.height) / 45);
  // On very large maps woods are thinned out evenly instead of ending where the limit is reached
  const large = map.width * map.height > 10000;
  for (let y = 3; y < map.height - 6 && (large || out.length < limit); y++) {
    for (let x = 3; x < map.width - 3; x++) {
      const t = map.getTile(x, y);
      if (!t || t.isLocked || t.path || TERRAIN_MAP[t.terrain].isWater) continue;
      if (Math.abs(x - f.x) < 9 && y > f.y - 10) continue;
      const clump = valueNoise(x / 5, y / 5, 501);
      if (clump < 0.5 || valueNoise(x * 7.3, y * 5.1, 77) > def.woods * (clump > 0.7 ? 1.7 : 1)) continue;
      const cold = t.terrain === 'snow';
      out.push({ sceneryId: cold ? 'snow_pine' : def.trees[valueNoise(x * 3.7, y * 9.1, 12) > 0.6 ? 1 : 0], x, y });
    }
  }
  if (out.length <= limit || !large) return out;
  return out.filter((t) => valueNoise(t.x * 5.3 + 11, t.y * 6.1 + 5, 909) * 0.6 + valueNoise(t.x * 11.7, t.y * 13.3, 910) * 0.4 < woodShare(limit / out.length));
}
