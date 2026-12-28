import { edgeNeighborDelta, viewEdgeToMapEdge } from '../engine/IsoMath';
import type { TileMap } from '../engine/TileMap';
import type { MapRotation } from '../types/game';
import type { TileData } from '../types/grid';

export type FenceIntegrityState = 'intact' | 'worn' | 'broken';

export interface TileSlopeInfo {
  dropSouth: number; // visible front-left slope drop (view 's')
  dropEast: number; // visible front-right slope drop (view 'e')
  riseNorth: number; // higher terrain behind on view 'n'
  riseWest: number; // higher terrain behind on view 'w'
  hasSlopes: boolean;
}

export interface TankBubbleSample {
  offsetX: number;
  offsetY: number;
  radius: number;
  alpha: number;
}

/**
 * Classifies fence durability (0..100) into the 3 classic visual integrity states:
 * - 'intact': health >= 70
 * - 'worn':   25 <= health < 70 (visible cracks, rust, leaning posts)
 * - 'broken': health < 25 (snapped rails, breached section)
 */
export function getFenceIntegrityState(health: number): FenceIntegrityState {
  if (health >= 70) return 'intact';
  if (health >= 25) return 'worn';
  return 'broken';
}

/**
 * Strict isometric depth sorting key: zIndex = (vx + vy) * 10 + subLayer.
 * SubLayers:
 *  0 = ground / water / slope
 *  1 = back fences (N/W)
 *  2 = litter & waste clutter
 *  3 = scenery / buildings
 *  5 = characters (animals, guests, staff) sorted by exact (vx + vy)
 *  8 = front fences (S/E)
 */
export function computeIsoZIndex(vx: number, vy: number, subLayer: number): number {
  return (vx + vy) * 10 + subLayer;
}

/**
 * Gentle, staggered sine-wave wind sway shear factor for living trees & foliage.
 */
export function computeFoliageSway(tileX: number, tileY: number, timeMs: number): number {
  const phase = tileX * 0.65 + tileY * 0.43;
  const gust = Math.sin(timeMs * 0.0018 + phase) * 0.042;
  const flutter = Math.sin(timeMs * 0.0041 + phase * 1.9) * 0.012;
  return gust + flutter;
}

/**
 * Computes directional elevation slope drops relative to the active camera rotation.
 */
export function computeTileSlopeInfo(
  tile: TileData,
  map: TileMap,
  rot: MapRotation,
): TileSlopeInfo {
  const nDir = edgeNeighborDelta(viewEdgeToMapEdge('n', rot));
  const eDir = edgeNeighborDelta(viewEdgeToMapEdge('e', rot));
  const sDir = edgeNeighborDelta(viewEdgeToMapEdge('s', rot));
  const wDir = edgeNeighborDelta(viewEdgeToMapEdge('w', rot));

  const nElev = map.getTile(tile.x + nDir.x, tile.y + nDir.y)?.elevation ?? tile.elevation;
  const eElev = map.getTile(tile.x + eDir.x, tile.y + eDir.y)?.elevation ?? 0;
  const sElev = map.getTile(tile.x + sDir.x, tile.y + sDir.y)?.elevation ?? 0;
  const wElev = map.getTile(tile.x + wDir.x, tile.y + wDir.y)?.elevation ?? tile.elevation;

  const dropSouth = Math.max(0, tile.elevation - sElev);
  const dropEast = Math.max(0, tile.elevation - eElev);
  const riseNorth = Math.max(0, nElev - tile.elevation);
  const riseWest = Math.max(0, wElev - tile.elevation);

  return {
    dropSouth,
    dropEast,
    riseNorth,
    riseWest,
    hasSlopes: dropSouth > 0 || dropEast > 0 || riseNorth > 0 || riseWest > 0,
  };
}

/**
 * Deterministic rising underwater bubble samples for Marine Mania tank tiles.
 */
export function sampleTankBubbles(
  tileX: number,
  tileY: number,
  waterDepth: number,
  timeMs: number,
): TankBubbleSample[] {
  // Only render bubbles on ~1 in 3 tank tiles so water looks crisp and mobile GPU stays fast
  const seed = (tileX * 73 + tileY * 131) & 255;
  if (seed % 3 !== 0) return [];

  const count = waterDepth >= 4 ? 2 : 1;
  const out: TankBubbleSample[] = [];
  for (let i = 0; i < count; i++) {
    const p = ((timeMs * 0.00055 + (seed + i * 53) * 0.017) % 1);
    const sway = Math.sin(p * Math.PI * 3 + seed) * 2.4;
    out.push({
      offsetX: ((seed % 18) - 9) + sway + i * 5,
      offsetY: 18 - p * (10 + waterDepth * 1.4),
      radius: 1.1 + ((seed + i) % 2) * 0.65,
      alpha: Math.sin(p * Math.PI) * 0.65,
    });
  }
  return out;
}
