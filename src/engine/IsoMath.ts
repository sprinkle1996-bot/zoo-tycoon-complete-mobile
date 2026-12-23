import type { CameraState, MapRotation } from '../types/game';
import type { CardinalEdge, TileCoord, TileData } from '../types/grid';

export const TILE_W = 64;
export const TILE_H = 32;
export const HALF_W = TILE_W / 2;
export const HALF_H = TILE_H / 2;
export const ELEV_STEP = 12;
export const MAX_ELEVATION = 6;

const EDGE_ORDER: readonly CardinalEdge[] = ['n', 'e', 's', 'w'];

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

export function getViewDimensions(
  mapWidth: number,
  mapHeight: number,
  rotation: MapRotation,
): { viewW: number; viewH: number } {
  return rotation % 2 === 0
    ? { viewW: mapWidth, viewH: mapHeight }
    : { viewW: mapHeight, viewH: mapWidth };
}

/**
 * Maps integer tile coordinates (mx, my) into rotated view-space grid coordinates (vx, vy).
 */
export function mapToViewTile(
  mx: number,
  my: number,
  mapWidth: number,
  mapHeight: number,
  rotation: MapRotation,
): TileCoord {
  if (rotation === 1) return { x: mapHeight - 1 - my, y: mx };
  if (rotation === 2) return { x: mapWidth - 1 - mx, y: mapHeight - 1 - my };
  if (rotation === 3) return { x: my, y: mapWidth - 1 - mx };
  return { x: mx, y: my };
}

/**
 * Maps rotated view-space integer tile coordinates (vx, vy) back into map coordinates (mx, my).
 */
export function viewToMapTile(
  vx: number,
  vy: number,
  mapWidth: number,
  mapHeight: number,
  rotation: MapRotation,
): TileCoord {
  if (rotation === 1) return { x: vy, y: mapHeight - 1 - vx };
  if (rotation === 2) return { x: mapWidth - 1 - vx, y: mapHeight - 1 - vy };
  if (rotation === 3) return { x: mapWidth - 1 - vy, y: vx };
  return { x: vx, y: vy };
}

/**
 * Maps fractional entity coordinates (mx, my) in [0..W] x [0..H] into rotated view space.
 */
export function mapToViewFloat(
  mx: number,
  my: number,
  mapWidth: number,
  mapHeight: number,
  rotation: MapRotation,
): Point2D {
  if (rotation === 1) return { x: mapHeight - my, y: mx };
  if (rotation === 2) return { x: mapWidth - mx, y: mapHeight - my };
  if (rotation === 3) return { x: my, y: mapWidth - mx };
  return { x: mx, y: my };
}

/**
 * Maps fractional rotated view-space coordinates back into map space [0..W] x [0..H].
 */
export function viewToMapFloat(
  vx: number,
  vy: number,
  mapWidth: number,
  mapHeight: number,
  rotation: MapRotation,
): Point2D {
  if (rotation === 1) return { x: vy, y: mapHeight - vx };
  if (rotation === 2) return { x: mapWidth - vx, y: mapHeight - vy };
  if (rotation === 3) return { x: mapWidth - vy, y: vx };
  return { x: vx, y: vy };
}

/**
 * Returns which map-space edge sits visually at screen-space `viewEdge` under `rotation`.
 */
export function viewEdgeToMapEdge(viewEdge: CardinalEdge, rotation: MapRotation): CardinalEdge {
  const idx = EDGE_ORDER.indexOf(viewEdge);
  return EDGE_ORDER[(idx - rotation + 4) % 4];
}

/**
 * Returns which screen-space edge a map-space `mapEdge` visually occupies under `rotation`.
 */
export function mapEdgeToViewEdge(mapEdge: CardinalEdge, rotation: MapRotation): CardinalEdge {
  const idx = EDGE_ORDER.indexOf(mapEdge);
  return EDGE_ORDER[(idx + rotation) % 4];
}

export function edgeNeighborDelta(edge: CardinalEdge): TileCoord {
  if (edge === 'n') return { x: 0, y: -1 };
  if (edge === 'e') return { x: 1, y: 0 };
  if (edge === 's') return { x: 0, y: 1 };
  return { x: -1, y: 0 };
}

export function normalizeAngleRad(angle: number): number {
  let a = angle;
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

/**
 * Converts view-space grid coordinates + elevation to isometric world coordinates (diamond top-center).
 */
export function tileToWorld(vx: number, vy: number, elevation = 0): Point2D {
  return {
    x: (vx - vy) * HALF_W,
    y: (vx + vy) * HALF_H - elevation * ELEV_STEP,
  };
}

/**
 * Converts world coordinates to CSS screen pixels, supporting smooth continuous ground-plane rotation `visualAngle`.
 */
export function worldToScreen(
  wx: number,
  wy: number,
  camera: CameraState,
  viewportW: number,
  viewportH: number,
  visualAngle = 0,
): Point2D {
  const zx = (wx - camera.x) * camera.zoom;
  const zy = (wy - camera.y) * camera.zoom;
  if (Math.abs(visualAngle) < 1e-6) {
    return {
      x: zx + viewportW * 0.5,
      y: zy + viewportH * 0.5,
    };
  }
  const cos = Math.cos(visualAngle);
  const sin = Math.sin(visualAngle);
  const gx = zx;
  const gy = zy * 2;
  const rx = gx * cos - gy * sin;
  const ry = (gx * sin + gy * cos) * 0.5;
  return {
    x: rx + viewportW * 0.5,
    y: ry + viewportH * 0.5,
  };
}

/**
 * Converts CSS screen pixels to isometric world coordinates, inverting continuous ground-plane rotation `visualAngle`.
 */
export function screenToWorld(
  sx: number,
  sy: number,
  camera: CameraState,
  viewportW: number,
  viewportH: number,
  visualAngle = 0,
): Point2D {
  const dx = sx - viewportW * 0.5;
  const dy = sy - viewportH * 0.5;
  if (Math.abs(visualAngle) < 1e-6) {
    return {
      x: dx / camera.zoom + camera.x,
      y: dy / camera.zoom + camera.y,
    };
  }
  const cos = Math.cos(-visualAngle);
  const sin = Math.sin(-visualAngle);
  const gx = dx;
  const gy = dy * 2;
  const ux = gx * cos - gy * sin;
  const uy = (gx * sin + gy * cos) * 0.5;
  return {
    x: ux / camera.zoom + camera.x,
    y: uy / camera.zoom + camera.y,
  };
}

/**
 * Inverse projection assuming elevation = 0.
 * Returns fractional view-space tile coordinates.
 */
export function worldToTileFloat(wx: number, wy: number): Point2D {
  // In our convention, tileToWorld(vx, vy, 0) is the TOP vertex of the diamond.
  // The center of the diamond is at (wx, wy + HALF_H).
  const adjY = wy - HALF_H;
  const gx = (wx / HALF_W + adjY / HALF_H) * 0.5;
  const gy = (adjY / HALF_H - wx / HALF_W) * 0.5;
  return { x: gx + 0.5, y: gy + 0.5 };
}

/**
 * Exact inverse of worldToTileFloat at elevation 0: returns world point for fractional view tile (fx, fy).
 */
export function tileFloatToWorldCenter(fx: number, fy: number): Point2D {
  const top = tileToWorld(fx - 0.5, fy - 0.5, 0);
  return { x: top.x, y: top.y + HALF_H };
}

/**
 * Checks whether a world point lies inside the top diamond face of view-space tile (vx, vy) at its elevation.
 */
export function isWorldPointInTileDiamond(
  wx: number,
  wy: number,
  vx: number,
  vy: number,
  elevation: number,
): boolean {
  const top = tileToWorld(vx, vy, elevation);
  const cx = top.x;
  const cy = top.y + HALF_H;
  const dx = Math.abs(wx - cx) / HALF_W;
  const dy = Math.abs(wy - cy) / HALF_H;
  return dx + dy <= 1.001;
}

/**
 * Elevation- and rotation-accurate picking: tests nearby view-space tiles in front-to-back order
 * (highest vx+vy first) and returns the matching map-space TileCoord.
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
  rotation: MapRotation = 0,
  visualAngle = 0,
): TileCoord | null {
  const world = screenToWorld(sx, sy, camera, viewportW, viewportH, visualAngle);
  const { viewW, viewH } = getViewDimensions(mapWidth, mapHeight, rotation);

  const base = worldToTileFloat(world.x, world.y);
  const approxVX = Math.floor(base.x);
  const approxVY = Math.floor(base.y);

  const searchRadius = 4;
  const minVX = Math.max(0, approxVX - searchRadius);
  const maxVX = Math.min(viewW - 1, approxVX + searchRadius + 3);
  const minVY = Math.max(0, approxVY - searchRadius);
  const maxVY = Math.min(viewH - 1, approxVY + searchRadius + 3);

  const minSum = minVX + minVY;
  const maxSum = maxVX + maxVY;

  for (let sum = maxSum; sum >= minSum; sum--) {
    const startVX = Math.max(minVX, sum - maxVY);
    const endVX = Math.min(maxVX, sum - minVY);
    for (let vx = startVX; vx <= endVX; vx++) {
      const vy = sum - vx;
      const mapped = viewToMapTile(vx, vy, mapWidth, mapHeight, rotation);
      const tile = getTile(mapped.x, mapped.y);
      if (!tile) continue;
      if (isWorldPointInTileDiamond(world.x, world.y, vx, vy, tile.elevation)) {
        return mapped;
      }
    }
  }

  if (approxVX >= 0 && approxVX < viewW && approxVY >= 0 && approxVY < viewH) {
    return viewToMapTile(approxVX, approxVY, mapWidth, mapHeight, rotation);
  }
  return null;
}

export interface CanonicalFenceEdge {
  x: number;
  y: number;
  edge: CardinalEdge;
  key: string;
}

/**
 * Canonicalizes any tile edge so shared borders between adjacent tiles always map to the same
 * `(x, y, edge)` and unique `key` (preferring 'n' over south neighbor's 's', and 'w' over east neighbor's 'e').
 */
export function canonicalizeFenceEdge(
  x: number,
  y: number,
  edge: CardinalEdge,
  mapWidth: number,
  mapHeight: number,
): CanonicalFenceEdge {
  let cx = x;
  let cy = y;
  let cEdge = edge;
  if (edge === 's' && y + 1 < mapHeight) {
    cy = y + 1;
    cEdge = 'n';
  } else if (edge === 'e' && x + 1 < mapWidth) {
    cx = x + 1;
    cEdge = 'w';
  }
  return { x: cx, y: cy, edge: cEdge, key: `${cx},${cy},${cEdge}` };
}

function distPointToSegmentSq(
  px: number,
  py: number,
  ax: number,
  ay: number,
  bx: number,
  by: number,
): number {
  const vx = bx - ax;
  const vy = by - ay;
  const lenSq = vx * vx + vy * vy;
  if (lenSq < 1e-6) return (px - ax) * (px - ax) + (py - ay) * (py - ay);
  const t = Math.max(0, Math.min(1, ((px - ax) * vx + (py - ay) * vy) / lenSq));
  const projX = ax + t * vx;
  const projY = ay + t * vy;
  return (px - projX) * (px - projX) + (py - projY) * (py - projY);
}

/**
 * Finger-friendly isometric edge snapper: tests all tile edges near the tap/pointer
 * in screen pixels and snaps to the closest edge within a generous mobile hitbox.
 */
export function pickNearestFenceEdge(
  sx: number,
  sy: number,
  camera: CameraState,
  viewportW: number,
  viewportH: number,
  mapWidth: number,
  mapHeight: number,
  getTile: (x: number, y: number) => TileData | null,
  rotation: MapRotation = 0,
  visualAngle = 0,
): CanonicalFenceEdge | null {
  const world = screenToWorld(sx, sy, camera, viewportW, viewportH, visualAngle);
  const { viewW, viewH } = getViewDimensions(mapWidth, mapHeight, rotation);
  const base = worldToTileFloat(world.x, world.y);
  const approxVX = Math.floor(base.x);
  const approxVY = Math.floor(base.y);

  const minVX = Math.max(0, approxVX - 2);
  const maxVX = Math.min(viewW - 1, approxVX + 2);
  const minVY = Math.max(0, approxVY - 2);
  const maxVY = Math.min(viewH - 1, approxVY + 2);

  // Generous mobile touch snap radius (scales smoothly with zoom, minimum 42px)
  const maxSnapDistPx = Math.max(42, TILE_W * camera.zoom * 0.95);
  let bestDistSq = maxSnapDistPx * maxSnapDistPx;
  let best: CanonicalFenceEdge | null = null;

  const viewEdges: readonly CardinalEdge[] = ['n', 'e', 's', 'w'];

  for (let vy = minVY; vy <= maxVY; vy++) {
    for (let vx = minVX; vx <= maxVX; vx++) {
      const mapped = viewToMapTile(vx, vy, mapWidth, mapHeight, rotation);
      const tile = getTile(mapped.x, mapped.y);
      if (!tile) continue;

      const pos = tileToWorld(vx, vy, tile.elevation);
      const top = worldToScreen(pos.x, pos.y, camera, viewportW, viewportH, visualAngle);
      const right = worldToScreen(pos.x + HALF_W, pos.y + HALF_H, camera, viewportW, viewportH, visualAngle);
      const bottom = worldToScreen(pos.x, pos.y + TILE_H, camera, viewportW, viewportH, visualAngle);
      const left = worldToScreen(pos.x - HALF_W, pos.y + HALF_H, camera, viewportW, viewportH, visualAngle);

      const segs: readonly [Point2D, Point2D][] = [
        [top, right], // view 'n'
        [right, bottom], // view 'e'
        [bottom, left], // view 's'
        [left, top], // view 'w'
      ];

      for (let i = 0; i < 4; i++) {
        const [a, b] = segs[i];
        const dSq = distPointToSegmentSq(sx, sy, a.x, a.y, b.x, b.y);
        if (dSq < bestDistSq) {
          bestDistSq = dSq;
          const mapEdge = viewEdgeToMapEdge(viewEdges[i], rotation);
          best = canonicalizeFenceEdge(mapped.x, mapped.y, mapEdge, mapWidth, mapHeight);
        }
      }
    }
  }

  return best;
}

/**
 * Computes tight culled view-space grid bounds covering the current screen viewport,
 * padded for maximum terrain elevation, tall objects, and continuous smooth rotation.
 */
export function getVisibleTileBounds(
  camera: CameraState,
  viewportW: number,
  viewportH: number,
  viewW: number,
  viewH: number,
  visualAngle = 0,
): VisibleBounds {
  const padX = TILE_W * 1.6;
  const padTop = TILE_H * 2.2;
  const padBottom = MAX_ELEVATION * ELEV_STEP + TILE_H * 3.2;

  const tl = screenToWorld(-padX, -padTop, camera, viewportW, viewportH, visualAngle);
  const tr = screenToWorld(viewportW + padX, -padTop, camera, viewportW, viewportH, visualAngle);
  const bl = screenToWorld(-padX, viewportH + padBottom, camera, viewportW, viewportH, visualAngle);
  const br = screenToWorld(viewportW + padX, viewportH + padBottom, camera, viewportW, viewportH, visualAngle);

  const worldCorners = [tl, tr, bl, br];
  let minWX = Infinity;
  let maxWX = -Infinity;
  let minWY = Infinity;
  let maxWY = -Infinity;
  for (const w of worldCorners) {
    if (w.x < minWX) minWX = w.x;
    if (w.x > maxWX) maxWX = w.x;
    if (w.y < minWY) minWY = w.y;
    if (w.y > maxWY) maxWY = w.y;
  }

  const minDiff = Math.floor(minWX / HALF_W) - 2;
  const maxDiff = Math.ceil(maxWX / HALF_W) + 2;
  const minSum = Math.floor(minWY / HALF_H) - 2;
  const maxSum = Math.ceil(maxWY / HALF_H) + 3;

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
    maxX: Math.min(viewW - 1, Math.ceil(maxX) + 2),
    minY: Math.max(0, Math.floor(minY) - 2),
    maxY: Math.min(viewH - 1, Math.ceil(maxY) + 2),
    minSum: Math.max(0, minSum),
    maxSum: Math.min(viewW + viewH - 2, maxSum),
    minDiff,
    maxDiff,
  };
}
