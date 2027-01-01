import type { ExhibitInfo, FenceId } from '../types/entities';
import type { TileMap } from '../engine/TileMap';
import { FENCE_CATALOG } from '../data/catalog';
import { ELEV_STEP } from '../engine/IsoMath';

/** Room a dome adds in the middle, and how many tiles it takes to get there. */
const FLARE = 4;
const DOME = (reach: number) => 12 + reach * 11;

export const isAviaryFence = (id: string | undefined): boolean => Boolean(id && FENCE_CATALOG[id as FenceId]?.isAviary);

interface Roof { rise: Map<number, number>; top: number }
const roofs = new WeakMap<ExhibitInfo, Roof>();

const corner = (map: TileMap, x: number, y: number) => y * (map.width + 1) + x;

/** How far the roof bulges above the walls over each corner of the ground inside. Zero along the walls. */
export function roofOf(map: TileMap, ex: ExhibitInfo): Roof {
  const known = roofs.get(ex);
  if (known) return known;
  const far = new Map<number, number>();
  const queue: [number, number][] = [];
  const inside = (x: number, y: number) => ex.tileKeys.has(`${x},${y}`);
  for (const t of ex.tiles) {
    for (const [x, y] of [[t.x, t.y], [t.x + 1, t.y], [t.x + 1, t.y + 1], [t.x, t.y + 1]]) {
      const k = corner(map, x, y);
      if (far.has(k)) continue;
      const open = inside(x, y) && inside(x - 1, y) && inside(x, y - 1) && inside(x - 1, y - 1);
      far.set(k, open ? Infinity : 0);
      if (!open) queue.push([x, y]);
    }
  }
  const edge = queue.slice();
  for (const t of ex.tiles) {
    const k = corner(map, t.x, t.y);
    if (far.get(k) !== Infinity) continue;
    let d = FLARE;
    for (const [ex2, ey] of edge) {
      const gap = Math.hypot(ex2 - t.x, ey - t.y);
      if (gap < d) d = gap;
    }
    far.set(k, d);
  }
  const reach = Math.min(FLARE, Math.max(0, ...[...far.values()].filter(Number.isFinite)));
  const rise = new Map<number, number>();
  for (const [k, d] of far) {
    const u = reach > 0 ? Math.min(1, d / reach) : 0;
    rise.set(k, Number.isFinite(d) ? DOME(reach) * (1 - (1 - u) * (1 - u)) : 0);
  }
  const roof = { rise, top: reach > 0 ? DOME(reach) : 0 };
  roofs.set(ex, roof);
  return roof;
}

export const riseAt = (map: TileMap, roof: Roof, x: number, y: number): number => roof.rise.get(corner(map, x, y)) ?? 0;

/** Height of the walls above the ground in their middle, in world pixels. */
export const wallPx = (ex: ExhibitInfo): number => Math.max(0, ex.roofPx - ex.avgElevation * ELEV_STEP);

/** Where birds like to sit, and how high that is. */
export const PERCHES: Readonly<Record<string, number>> = {
  perch_tree: 45, rope_perches: 31, roost_cliff: 52, giant_nest: 34, nest_box: 36, seed_feeder: 24,
};
