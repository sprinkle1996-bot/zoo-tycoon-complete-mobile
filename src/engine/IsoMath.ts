import type { CameraState } from '../types/game';
import type { TileCoord, TileData } from '../types/grid';

export const TILE_W = 64;
export const TILE_H = 32;
export const HALF_W = TILE_W / 2;
export const HALF_H = TILE_H / 2;
export const ELEV_STEP = 12;
export const MAX_ELEVATION = 6;

export interface Point2D {
  x: number;
  y: number;
}

export interface VisibleBounds {
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
  minSum: number;
  maxSum: number;
  minDiff: number;
  maxDiff: number;
}

/**
 * Converts grid coordinates + elevation to isometric world coordinates (diamond top-center).
 */
export function tileToWorld(x: number, y: number, elevation = 0): Point2D {
  return {
    x: (x - y) * HALF_W,
    y: (x + y) * HALF_H - elevation * ELEV_STEP,
  };
}

/**
 * Converts world coordinates to CSS screen pixels.
 */
export function worldToScreen(
  wx: number,
  wy: number,
  camera: CameraState,
  viewportW: number,
  viewportH: number,
): Point2D {
  return {
    x: (wx - camera.x) * camera.zoom + viewportW * 0.5,
    y: (wy - camera.y) * camera.zoom + viewportH * 0.5,
  };
}

/**
 * Converts CSS screen pixels to isometric world coordinates.
 */
export function screenToWorld(
  sx: number,
  sy: number,
  camera: CameraState,
  viewportW: number,
  viewportH: number,
): Point2D {
  return {
    x: (sx - viewportW * 0.5) / camera.zoom + camera.x,
    y: (sy - viewportH * 0.5) / camera.zoom + camera.y,
  };
}

/**
 * Inverse projection assuming elevation = 0.
 * Returns fractional tile coordinates.
 */
export function worldToTileFloat(wx: number, wy: number): Point2D {
  // In our convention, tileToWorld(x, y, 0) is the TOP vertex of the diamond.
  // The center of the diamond is at (wx, wy + HALF_H).
  const adjY = wy - HALF_H;
  const gx = (wx / HALF_W + adjY / HALF_H) * 0.5;
  const gy = (adjY / HALF_H - wx / HALF_W) * 0.5;
  return { x: gx + 0.5, y: gy + 0.5 };
}

/**
 * Checks whether a world point lies inside the top diamond face of tile (tx, ty) at its elevation.
 */
export function isWorldPointInTileDiamond(
  wx: number,
  wy: number,
  tx: number,
  ty: number,
  elevation: number,
): boolean {
  const top = tileToWorld(tx, ty, elevation);
  const cx = top.x;
  const cy = top.y + HALF_H;
  const dx = Math.abs(wx - cx) / HALF_W;
  const dy = Math.abs(wy - cy) / HALF_H;
  return dx + dy <= 1.001;
}

/**
 * Elevation-accurate picking: tests nearby tiles in front-to-back order (highest x+y first)
 * so tapping elevated hills or cliff tops selects the exact visually topmost tile.
 */
export function pickTileAtScreen(
  sx: number,
  sy: number,
  camera: CameraState,
  viewportW: number,
  viewportH: number,
  mapWidth: number,
  mapHeight: number,
  getTile: (x: number, y: number) => TileData | null,
): TileCoord | null {
  const world = screenToWorld(sx, sy, camera, viewportW, viewportH);

  // Test across possible elevation offsets from frontmost (highest elevation) downward.
  const base = worldToTileFloat(world.x, world.y);
  const approxX = Math.floor(base.x);
  const approxY = Math.floor(base.y);

  // Candidate window covers vertical shift up to MAX_ELEVATION * ELEV_STEP (~2.25 tiles diagonally)
  const searchRadius = 4;
  const minX = Math.max(0, approxX - searchRadius);
  const maxX = Math.min(mapWidth - 1, approxX + searchRadius + 3);
  const minY = Math.max(0, approxY - searchRadius);
  const maxY = Math.min(mapHeight - 1, approxY + searchRadius + 3);

  // Scan front-to-back (descending sum = x + y) so closer elevated tiles win cleanly
  const minSum = minX + minY;
  const maxSum = maxX + maxY;

  for (let sum = maxSum; sum >= minSum; sum--) {
    const startX = Math.max(minX, sum - maxY);
    const endX = Math.min(maxX, sum - minY);
    for (let tx = startX; tx <= endX; tx++) {
      const ty = sum - tx;
      const tile = getTile(tx, ty);
      if (!tile) continue;
      if (isWorldPointInTileDiamond(world.x, world.y, tx, ty, tile.elevation)) {
        return { x: tx, y: ty };
      }
    }
  }

  // Fallback to flat coordinate if inside bounds
  if (approxX >= 0 && approxX < mapWidth && approxY >= 0 && approxY < mapHeight) {
    return { x: approxX, y: approxY };
  }
  return null;
}

/**
 * Computes tight culled grid bounds covering the current screen viewport,
 * padded for maximum terrain elevation and tall objects.
 */
export function getVisibleTileBounds(
  camera: CameraState,
  viewportW: number,
  viewportH: number,
  mapWidth: number,
  mapHeight: number,
): VisibleBounds {
  const padX = TILE_W * 1.5;
  const padTop = TILE_H * 2;
  const padBottom = MAX_ELEVATION * ELEV_STEP + TILE_H * 3;

  const tl = screenToWorld(-padX, -padTop, camera, viewportW, viewportH);
  const tr = screenToWorld(viewportW + padX, -padTop, camera, viewportW, viewportH);
  const bl = screenToWorld(-padX, viewportH + padBottom, camera, viewportW, viewportH);
  const br = screenToWorld(viewportW + padX, viewportH + padBottom, camera, viewportW, viewportH);

  // In isometric projection:
  // (x - y) = wx / HALF_W
  // (x + y) = wy / HALF_H
  const minDiff = Math.floor(tl.x / HALF_W) - 2;
  const maxDiff = Math.ceil(tr.x / HALF_W) + 2;
  const minSum = Math.floor(tl.y / HALF_H) - 2;
  const maxSum = Math.ceil(br.y / HALF_H) + 3;

  const corners = [
    worldToTileFloat(tl.x, tl.y),
    worldToTileFloat(tr.x, tr.y),
    worldToTileFloat(bl.x, bl.y),
    worldToTileFloat(br.x, br.y),
  ];

  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  for (const c of corners) {
    if (c.x < minX) minX = c.x;
    if (c.x > maxX) maxX = c.x;
    if (c.y < minY) minY = c.y;
    if (c.y > maxY) maxY = c.y;
  }

  return {
    minX: Math.max(0, Math.floor(minX) - 2),
    maxX: Math.min(mapWidth - 1, Math.ceil(maxX) + 2),
    minY: Math.max(0, Math.floor(minY) - 2),
    maxY: Math.min(mapHeight - 1, Math.ceil(maxY) + 2),
    minSum: Math.max(0, minSum),
    maxSum: Math.min(mapWidth + mapHeight - 2, maxSum),
    minDiff,
    maxDiff,
  };
}
