import { BUILDING_CATALOG } from '../data/catalog';
import type { TileMap } from '../engine/TileMap';
import type { PlacedBuilding } from '../types/entities';
import type { TileCoord } from '../types/grid';
import { plotOf, plotTiles } from './footprints';

/** What the automatic track, hand-built track and trains all need to know about the ground. */
export const STATION = 'monorail_station';

/** Heights go in steps of a hill's height. Level 1 runs along the ground. */
export const MIN_LEVEL = 1;
export const MAX_LEVEL = 8;
export const MIN_STATION = 3;
export const MAX_STATION = 7;
export const USUAL_LEVEL = 4;
/** Height of the top of the beam over the ground, in world pixels. */
export const beamPx = (level: number): number => level * 12 - 2;
/** People stand a little above the beam. */
export const platformPx = (level: number): number => beamPx(level) + 3;

export const DIRS = [[1, 0], [0, 1], [-1, 0], [0, -1]] as const;
export const key = (x: number, y: number): string => `${x},${y}`;
export const headingOf = (a: TileCoord, b: TileCoord): number => DIRS.findIndex(([dx, dy]) => dx === Math.sign(b.x - a.x) && dy === Math.sign(b.y - a.y));

/** No track goes here, whatever the detour. */
export const BLOCKED = Infinity;

/** Benches, bins and lamps: the train passes over their heads. */
const isLow = (b: PlacedBuilding): boolean => {
  const type = BUILDING_CATALOG[b.buildingId]?.serviceType;
  return type === 'bench' || type === 'trash' || type === 'donation';
};

/** Buildings by the tiles they stand on. */
export function builtOn(buildings: readonly PlacedBuilding[]): Map<string, PlacedBuilding> {
  const on = new Map<string, PlacedBuilding>();
  for (const b of buildings) for (const c of plotTiles(plotOf(b))) on.set(key(c.x, c.y), b);
  return on;
}

/** Lowest the track can be here: trains clear people on paths, and roofs. */
export function lowestAt(map: TileMap, x: number, y: number, on: ReadonlyMap<string, PlacedBuilding>): number {
  const b = on.get(key(x, y));
  if (b && !isLow(b)) return 6;
  return b || map.getTile(x, y)?.path ? 4 : MIN_LEVEL;
}

/**
 * What a step of track on each tile costs. Enclosures, tanks and aviaries are out of bounds, and so is everything
 * outside the zoo's wall. Beside an enclosure the track keeps its distance if it can.
 */
export function tileCosts(map: TileMap, buildings: readonly PlacedBuilding[]): Float32Array {
  const { width: w, height: h } = map;
  const cost = new Float32Array(w * h);
  const all = map.getAllTiles();
  for (const t of all) cost[t.y * w + t.x] = t.exhibitId || t.isExterior ? BLOCKED : 1 + (t.isLocked ? 6 : 0) + (t.path ? 0.35 : 0);
  for (const t of all) {
    if (!t.exhibitId) continue;
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
      const x = t.x + dx;
      const y = t.y + dy;
      if (x < 0 || y < 0 || x >= w || y >= h) continue;
      const i = y * w + x;
      if (cost[i] < 1.8) cost[i] += 0.8;
    }
  }
  for (const b of buildings) {
    for (const c of plotTiles(plotOf(b))) if (map.inBounds(c.x, c.y)) cost[c.y * w + c.x] += b.buildingId === STATION ? BLOCKED : isLow(b) ? 0.5 : 12;
  }
  return cost;
}

/** The three tiles of a station the track runs over, and the way along them. */
export function berth(b: PlacedBuilding): TileCoord[] {
  const r = plotOf(b);
  const f = b.facing ?? 0;
  if (f === 0 || f === 2) return [0, 1, 2].map((i) => ({ x: r.x + i, y: f === 0 ? r.y : r.y + 1 }));
  return [0, 1, 2].map((i) => ({ x: f === 1 ? r.x : r.x + 1, y: r.y + i }));
}

/**
 * Cheapest way for the track from one tile to another, with few bends. `heading` is how it comes to the first tile and
 * `arriving` how it has to come to the last; null where that doesn't matter. Empty if there is no way.
 */
export function findWay(map: TileMap, cost: Float32Array, from: TileCoord, heading: number | null, to: TileCoord, arriving: number | null): TileCoord[] {
  const near = search(map, cost, from, heading, to, arriving, 14);
  return near.length > 0 ? near : search(map, cost, from, heading, to, arriving, Math.max(map.width, map.height));
}

function search(map: TileMap, cost: Float32Array, from: TileCoord, heading: number | null, to: TileCoord, arriving: number | null, margin: number): TileCoord[] {
  const x0 = Math.max(1, Math.min(from.x, to.x) - margin);
  const y0 = Math.max(1, Math.min(from.y, to.y) - margin);
  const w = Math.min(map.width - 2, Math.max(from.x, to.x) + margin) - x0 + 1;
  const h = Math.min(map.height - 2, Math.max(from.y, to.y) + margin) - y0 + 1;
  const n = w * h * 4;
  const best = new Float32Array(n).fill(Infinity);
  const back = new Int32Array(n).fill(-1);
  const heap: [number, number][] = [];
  const push = (c: number, i: number) => {
    heap.push([c, i]);
    for (let k = heap.length - 1; k > 0;) {
      const p = (k - 1) >> 1;
      if (heap[p][0] <= heap[k][0]) break;
      [heap[p], heap[k]] = [heap[k], heap[p]];
      k = p;
    }
  };
  const pop = (): [number, number] => {
    const top = heap[0];
    const last = heap.pop()!;
    if (heap.length > 0) {
      heap[0] = last;
      for (let k = 0; ;) {
        const l = k * 2 + 1;
        const m = l + 1 < heap.length && heap[l + 1][0] < heap[l][0] ? l + 1 : l;
        if (m >= heap.length || heap[m][0] >= heap[k][0]) break;
        [heap[m], heap[k]] = [heap[k], heap[m]];
        k = m;
      }
    }
    return top;
  };
  const at = (x: number, y: number, d: number) => ((y - y0) * w + (x - x0)) * 4 + d;
  const guess = (x: number, y: number) => Math.abs(x - to.x) + Math.abs(y - to.y);
  for (let d = 0; d < 4; d++) {
    if (heading !== null && d !== heading) continue;
    const start = at(from.x, from.y, d);
    best[start] = 0;
    push(guess(from.x, from.y), start);
  }
  let end = -1;
  while (heap.length > 0) {
    const [, i] = pop();
    const d = i % 4;
    const cell = (i - d) / 4;
    const x = (cell % w) + x0;
    const y = Math.floor(cell / w) + y0;
    if (x === to.x && y === to.y && (arriving === null || d === arriving)) {
      end = i;
      break;
    }
    const sofar = best[i];
    for (let nd = 0; nd < 4; nd++) {
      if (nd === (d + 2) % 4) continue;
      const nx = x + DIRS[nd][0];
      const ny = y + DIRS[nd][1];
      if (nx < x0 || ny < y0 || nx >= x0 + w || ny >= y0 + h) continue;
      const c = sofar + cost[ny * map.width + nx] + (nd === d ? 0 : 1.7);
      const j = at(nx, ny, nd);
      if (c >= best[j]) continue;
      best[j] = c;
      back[j] = i;
      push(c + guess(nx, ny), j);
    }
  }
  const way: TileCoord[] = [];
  for (let i = end; i >= 0; i = back[i]) {
    const cell = (i - (i % 4)) / 4;
    way.push({ x: (cell % w) + x0, y: Math.floor(cell / w) + y0 });
  }
  return way.reverse();
}
