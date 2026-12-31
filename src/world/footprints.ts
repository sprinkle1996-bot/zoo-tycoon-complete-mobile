import { BUILDING_CATALOG } from '../data/catalog';
import type { BuildingId, Facing, PlacedBuilding } from '../types/entities';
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
