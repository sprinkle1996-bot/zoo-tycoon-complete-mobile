import { BUILDING_CATALOG, SCENERY_CATALOG } from '../data/catalog';
import type { BuildingId, Facing, PlacedBuilding, PlacedScenery, SceneryId } from '../types/entities';
import type { TileCoord } from '../types/grid';

/** Tiles a building covers. (x, y) is its north-west corner. */
export interface PlotRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

type Placed = Pick<PlacedBuilding, 'buildingId' | 'x' | 'y' | 'facing'>;

export function plotSize(id: BuildingId, facing: Facing = 0): { w: number; h: number } {
  const [front, deep] = BUILDING_CATALOG[id]?.footprint ?? [1, 1];
  return facing % 2 === 0 ? { w: front, h: deep } : { w: deep, h: front };
}

export function plotOf(b: Placed): PlotRect {
  return { x: b.x, y: b.y, ...plotSize(b.buildingId, b.facing ?? 0) };
}

export function plotTiles(r: PlotRect): TileCoord[] {
  const out: TileCoord[] = [];
  for (let y = r.y; y < r.y + r.h; y++) for (let x = r.x; x < r.x + r.w; x++) out.push({ x, y });
  return out;
}

export function covers(b: Placed, x: number, y: number): boolean {
  const r = plotOf(b);
  return x >= r.x && x < r.x + r.w && y >= r.y && y < r.y + r.h;
}

/** Distance from a point to the middle of the nearest tile the building stands on. */
export function distanceTo(b: Placed, px: number, py: number): number {
  const r = plotOf(b);
  const nx = Math.max(r.x + 0.5, Math.min(r.x + r.w - 0.5, px));
  const ny = Math.max(r.y + 0.5, Math.min(r.y + r.h - 0.5, py));
  return Math.hypot(px - nx, py - ny);
}

export function scenerySize(s: Pick<PlacedScenery, 'sceneryId' | 'facing' | 'small'>): { w: number; h: number } {
  if (s.small) return { w: 1, h: 1 };
  const [front, deep] = SCENERY_CATALOG[s.sceneryId]?.footprint ?? [1, 1];
  return (s.facing ?? 0) % 2 === 0 ? { w: front, h: deep } : { w: deep, h: front };
}

export function sceneryPlot(s: Omit<PlacedScenery, 'id'>): PlotRect {
  return { x: s.x, y: s.y, ...scenerySize(s) };
}

export function sceneryCovers(s: PlacedScenery, x: number, y: number): boolean {
  if (x < s.x || y < s.y) return false;
  const { w, h } = scenerySize(s);
  return x < s.x + w && y < s.y + h;
}

/** How much of the ground a plant or rock is counted as covering. Big ones count for more, but not for every tile. */
export function coverUnits(id: SceneryId): number {
  const [w, d] = SCENERY_CATALOG[id]?.footprint ?? [1, 1];
  return Math.max(1, Math.floor((w * d) / 2));
}

/** Tiles all the way round a plot. */
export function around(r: PlotRect): TileCoord[] {
  return ([0, 1, 2, 3] as const).flatMap((f) => doorstep(r, f));
}

/** Tiles just outside the front wall. */
export function doorstep(r: PlotRect, facing: Facing): TileCoord[] {
  const out: TileCoord[] = [];
  if (facing === 0 || facing === 2) {
    for (let i = 0; i < r.w; i++) out.push({ x: r.x + i, y: facing === 0 ? r.y + r.h : r.y - 1 });
  } else {
    for (let i = 0; i < r.h; i++) out.push({ x: facing === 1 ? r.x + r.w : r.x - 1, y: r.y + i });
  }
  return out;
}

/** The tile guests head for. */
export function frontDoor(b: Placed): TileCoord {
  const steps = doorstep(plotOf(b), b.facing ?? 0);
  return steps[Math.floor(steps.length / 2)];
}
