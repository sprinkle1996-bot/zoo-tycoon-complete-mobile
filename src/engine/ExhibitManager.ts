import { DEFAULT_CARE, exhibitGoals, isSolid } from '../world/exhibitCare';
import { around, coverUnits, doorstep, plotTiles, sceneryPlot } from '../world/footprints';
import { ANIMAL_CATALOG, FENCE_CATALOG, SCENERY_CATALOG } from '../data/catalog';
import { kindOfGround, TERRAIN_MAP } from '../data/terrain';
import {
  DEFAULT_FENCE_HEIGHT,
  DEFAULT_TANK_HEIGHT,
  fenceHeightPx,
  MAX_FENCE_HEIGHT,
  MAX_TANK_HEIGHT,
  wallCostScale,
} from '../world/enclosureHeights';
import type {
  AnimalEntity,
  AnimalId,
  ExhibitInfo,
  FenceId,
  PlacedBuilding,
  PlacedScenery,
  StagedFenceEdge,
} from '../types/entities';
import type { CardinalEdge, FenceSegment, TileCoord, TileData } from '../types/grid';
import { PERCHES } from '../world/aviary';
import { canonicalizeFenceEdge, ELEV_STEP, type CanonicalFenceEdge } from './IsoMath';
import { evaluateSpeciesSuitability, getFenceStrength } from './SuitabilityEngine';
import type { TileMap } from './TileMap';

const EDGE_DIRS: readonly {
  edge: CardinalEdge;
  opposite: CardinalEdge;
  dx: number;
  dy: number;
}[] = [
  { edge: 'n', opposite: 's', dx: 0, dy: -1 },
  { edge: 'e', opposite: 'w', dx: 1, dy: 0 },
  { edge: 's', opposite: 'n', dx: 0, dy: 1 },
  { edge: 'w', opposite: 'e', dx: -1, dy: 0 },
];

export function setSymmetricFence(
  map: TileMap,
  x: number,
  y: number,
  edge: CardinalEdge,
  segment: FenceSegment | null,
): void {
  const tile = map.getTile(x, y);
  if (!tile) return;
  tile.edges[edge] = segment ? { ...segment } : null;

  const dir = EDGE_DIRS.find((d) => d.edge === edge)!;
  const neighbor = map.getTile(x + dir.dx, y + dir.dy);
  if (neighbor) {
    neighbor.edges[dir.opposite] = segment ? { ...segment } : null;
  }
}

export function computeFenceRectSegments(
  x1: number,
  y1: number,
  x2: number,
  y2: number,
): { x: number; y: number; edge: CardinalEdge }[] {
  const minX = Math.min(x1, x2);
  const maxX = Math.max(x1, x2);
  const minY = Math.min(y1, y2);
  const maxY = Math.max(y1, y2);

  const segments: { x: number; y: number; edge: CardinalEdge }[] = [];
  for (let x = minX; x <= maxX; x++) {
    segments.push({ x, y: minY, edge: 'n' });
    segments.push({ x, y: maxY, edge: 's' });
  }
  for (let y = minY; y <= maxY; y++) {
    segments.push({ x: minX, y, edge: 'w' });
    segments.push({ x: maxX, y, edge: 'e' });
  }
  return segments;
}

export function computeStraightFenceLine(
  startMapFloat: { x: number; y: number },
  endMapFloat: { x: number; y: number },
  startEdge: CanonicalFenceEdge,
  mapWidth: number,
  mapHeight: number,
): CanonicalFenceEdge[] {
  const dmx = endMapFloat.x - startMapFloat.x;
  const dmy = endMapFloat.y - startMapFloat.y;

  if (Math.max(Math.abs(dmx), Math.abs(dmy)) < 0.42) {
    return [startEdge];
  }

  const results: CanonicalFenceEdge[] = [];
  const seen = new Set<string>();
  const pushEdge = (x: number, y: number, edge: CardinalEdge) => {
    if (x < 0 || y < 0 || x >= mapWidth || y >= mapHeight) return;
    const c = canonicalizeFenceEdge(x, y, edge, mapWidth, mapHeight);
    if (!seen.has(c.key)) {
      seen.add(c.key);
      results.push(c);
    }
  };

  if (Math.abs(dmx) >= Math.abs(dmy)) {
    // East–West straight line along constant horizontal gridline `gridY`
    const rawGridY =
      startEdge.edge === 'n'
        ? startEdge.y
        : startEdge.edge === 's'
          ? startEdge.y + 1
          : Math.round(startMapFloat.y);
    const gridY = Math.max(1, Math.min(mapHeight - 1, rawGridY));
    const startX =
      startEdge.edge === 'n' || startEdge.edge === 's'
        ? startEdge.x
        : Math.max(0, Math.min(mapWidth - 1, Math.floor(startMapFloat.x)));
    const endX = Math.max(0, Math.min(mapWidth - 1, Math.floor(endMapFloat.x)));
    const minX = Math.min(startX, endX);
    const maxX = Math.max(startX, endX);
    for (let x = minX; x <= maxX; x++) {
      pushEdge(x, gridY, 'n');
    }
  } else {
    // North–South straight line along constant vertical gridline `gridX`
    const rawGridX =
      startEdge.edge === 'w'
        ? startEdge.x
        : startEdge.edge === 'e'
          ? startEdge.x + 1
          : Math.round(startMapFloat.x);
    const gridX = Math.max(1, Math.min(mapWidth - 1, rawGridX));
    const startY =
      startEdge.edge === 'w' || startEdge.edge === 'e'
        ? startEdge.y
        : Math.max(0, Math.min(mapHeight - 1, Math.floor(startMapFloat.y)));
    const endY = Math.max(0, Math.min(mapHeight - 1, Math.floor(endMapFloat.y)));
    const minY = Math.min(startY, endY);
    const maxY = Math.max(startY, endY);
    for (let y = minY; y <= maxY; y++) {
      pushEdge(gridX, y, 'w');
    }
  }

  return results.length > 0 ? results : [startEdge];
}

export function estimateFenceSegmentsCost(
  map: TileMap,
  segments: readonly StagedFenceEdge[],
  fenceId: FenceId,
  height: number,
): {
  cost: number;
  placeCount: number;
  removeCount: number;
  valid: boolean;
  reason?: string;
} {
  if (segments.length === 0) {
    return { cost: 0, placeCount: 0, removeCount: 0, valid: false, reason: 'Tap or drag along a tile edge.' };
  }

  const cfg = FENCE_CATALOG[fenceId];
  let cost = 0;
  let placeCount = 0;
  let removeCount = 0;

  for (const s of segments) {
    const tile = map.getTile(s.x, s.y);
    if (!tile) {
      return { cost: 0, placeCount: 0, removeCount: 0, valid: false, reason: 'Out of park bounds.' };
    }
    const dir = EDGE_DIRS.find((d) => d.edge === s.edge)!;
    const neighbor = map.getTile(s.x + dir.dx, s.y + dir.dy);
    const existing = tile.edges[s.edge];

    if (tile.isExterior && (!neighbor || neighbor.isExterior)) {
      return {
        cost: 0,
        placeCount: 0,
        removeCount: 0,
        valid: false,
        reason: 'Cannot build outside the Zoo Perimeter Wall.',
      };
    }

    if ((tile.isLocked && !tile.isExterior) || (neighbor && neighbor.isLocked && !neighbor.isExterior)) {
      return {
        cost: 0,
        placeCount: 0,
        removeCount: 0,
        valid: false,
        reason: 'Cannot fence over Zoo Entrance plaza.',
      };
    }

    if (s.remove) {
      if (existing?.isPerimeterWall) {
        return {
          cost: 0,
          placeCount: 0,
          removeCount: 0,
          valid: false,
          reason: 'Cannot remove the outer Zoo Perimeter Wall.',
        };
      }
      removeCount++;
      continue;
    }

    if (existing?.isPerimeterWall) {
      // Already enclosed by the outer Zoo Perimeter Wall (valid boundary, free!)
      continue;
    }

    placeCount++;
    const sameHeight = cfg.isTankWall || (existing?.h ?? DEFAULT_FENCE_HEIGHT) === height;
    if (!existing || existing.fenceId !== fenceId || existing.health < 100 || !sameHeight) {
      cost += Math.round(cfg.cost * wallCostScale(Boolean(cfg.isTankWall), height));
    }
  }

  return { cost, placeCount, removeCount, valid: true };
}

export function placeFenceSegments(
  map: TileMap,
  segments: readonly StagedFenceEdge[],
  fenceId: FenceId,
  height: number,
): { placed: number; removed: number } {
  const cfg = FENCE_CATALOG[fenceId];
  let placed = 0;
  let removed = 0;

  for (const s of segments) {
    const existing = map.getTile(s.x, s.y)?.edges[s.edge];
    if (existing?.isPerimeterWall) continue;

    if (s.remove) {
      setSymmetricFence(map, s.x, s.y, s.edge, null);
      removed++;
    } else {
      setSymmetricFence(map, s.x, s.y, s.edge, {
        fenceId,
        health: 100,
        isGate: Boolean(cfg.isGate),
        isPowered: Boolean(cfg.isElectrified),
        isTankWall: Boolean(cfg.isTankWall),
        ...(cfg.isTankWall ? {} : { h: height }),
      });
      placed++;
    }
  }

  return { placed, removed };
}

export function estimateFenceRectCost(
  map: TileMap,
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  fenceId: FenceId,
  height: number,
): { cost: number; segmentCount: number; valid: boolean; reason?: string } {
  const minX = Math.min(x1, x2);
  const maxX = Math.max(x1, x2);
  const minY = Math.min(y1, y2);
  const maxY = Math.max(y1, y2);

  const w = maxX - minX + 1;
  const h = maxY - minY + 1;
  if (w < 1 || h < 1) {
    return { cost: 0, segmentCount: 0, valid: false, reason: 'Select at least a 1×1 area.' };
  }

  for (let y = minY; y <= maxY; y++) {
    for (let x = minX; x <= maxX; x++) {
      const tile = map.getTile(x, y);
      if (!tile || tile.isLocked || tile.isExterior) {
        return {
          cost: 0,
          segmentCount: 0,
          valid: false,
          reason: tile?.isExterior
            ? 'Stay inside the Zoo Perimeter Wall.'
            : 'Cannot fence over Zoo Entrance or Fountain.',
        };
      }
    }
  }

  const segs = computeFenceRectSegments(minX, minY, maxX, maxY);
  const cfg = FENCE_CATALOG[fenceId];
  let newSegs = 0;
  for (const s of segs) {
    const existing = map.getTile(s.x, s.y)?.edges[s.edge];
    if (existing?.isPerimeterWall) continue; // Reuse outer Zoo Perimeter Wall for free!
    if (!existing || existing.fenceId !== fenceId) {
      newSegs++;
    }
  }
  const gateExtra = cfg.isTankWall ? FENCE_CATALOG.tank_portal.cost : FENCE_CATALOG.exhibit_gate.cost;
  return {
    cost: newSegs * Math.round(cfg.cost * wallCostScale(Boolean(cfg.isTankWall), height)) + gateExtra,
    segmentCount: segs.length,
    valid: true,
  };
}

/**
 * Places a rectangular fence or Marine Mania tank enclosure.
 * Automatically reuses the outer Zoo Perimeter Wall when built flush against it,
 * embeds an automatic Exhibit Gate / Tank Portal on a non-perimeter edge closest to paths,
 * and auto-fills Marine Tanks with Salt Water.
 */
export function placeFenceRect(
  map: TileMap,
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  fenceId: FenceId,
  height = FENCE_CATALOG[fenceId].isTankWall ? DEFAULT_TANK_HEIGHT : DEFAULT_FENCE_HEIGHT,
): number {
  const minX = Math.min(x1, x2);
  const maxX = Math.max(x1, x2);
  const minY = Math.min(y1, y2);
  const maxY = Math.max(y1, y2);

  const cfg = FENCE_CATALOG[fenceId];
  const segs = computeFenceRectSegments(minX, minY, maxX, maxY);

  let gateIndex = -1;
  let bestScore = -1e9;
  for (let i = 0; i < segs.length; i++) {
    const s = segs[i];
    const existing = map.getTile(s.x, s.y)?.edges[s.edge];
    if (existing?.isPerimeterWall) continue;
    const dir = EDGE_DIRS.find((d) => d.edge === s.edge)!;
    const outside = map.getTile(s.x + dir.dx, s.y + dir.dy);
    if (!outside || outside.isExterior) continue;
    let score = 0;
    if (outside.path) score += 100;
    if (!outside.exhibitId) score += 20;
    if (s.edge === 's' && s.x === Math.floor((minX + maxX) / 2)) score += 10;
    const distToEntrance = Math.hypot(
      s.x - map.entranceCenter.x,
      s.y - map.entranceCenter.y,
    );
    score -= distToEntrance * 0.25;
    if (score > bestScore) {
      bestScore = score;
      gateIndex = i;
    }
  }

  let placed = 0;
  for (let i = 0; i < segs.length; i++) {
    const s = segs[i];
    const existing = map.getTile(s.x, s.y)?.edges[s.edge];
    if (existing?.isPerimeterWall) continue; // Keep Zoo Perimeter Wall intact!

    const isGate = i === gateIndex;
    const targetId: FenceId = isGate
      ? cfg.isTankWall
        ? 'tank_portal'
        : 'exhibit_gate'
      : fenceId;
    setSymmetricFence(map, s.x, s.y, s.edge, {
      fenceId: targetId,
      health: 100,
      isGate,
      isPowered: Boolean(cfg.isElectrified),
      isTankWall: Boolean(cfg.isTankWall),
      ...(cfg.isTankWall ? {} : { h: height }),
    });
    placed++;
  }

  // A tank needs a level bed: it settles at the lowest ground it covers
  let bed = Infinity;
  if (cfg.isTankWall) {
    for (let y = minY; y <= maxY; y++) {
      for (let x = minX; x <= maxX; x++) {
        const t = map.getTile(x, y);
        if (t) bed = Math.min(bed, ...t.corners);
      }
    }
  }

  for (let y = minY; y <= maxY; y++) {
    for (let x = minX; x <= maxX; x++) {
      const tile = map.getTile(x, y);
      if (!tile || tile.isLocked) continue;
      if (tile.path) tile.path = null;
      if (cfg.isTankWall) {
        tile.terrain = 'salt_water';
        tile.waterDepth = height;
        map.levelTile(x, y, bed);
      }
    }
  }

  return placed;
}

/**
 * Automatically places an arched Exhibit Gate (or Tank Portal) on a newly closed enclosure
 * if it does not yet have one, choosing the non-perimeter edge closest to a guest path / entrance.
 */
export function autoPlaceExhibitGate(map: TileMap, exhibit: ExhibitInfo): boolean {
  if (exhibit.hasGate || exhibit.tiles.length === 0) return false;
  const gateId: 'exhibit_gate' | 'tank_portal' = exhibit.isTank ? 'tank_portal' : 'exhibit_gate';

  let best: { x: number; y: number; edge: CardinalEdge; seg: FenceSegment; score: number } | null =
    null;

  for (const tc of exhibit.tiles) {
    const tile = map.getTile(tc.x, tc.y);
    if (!tile) continue;
    for (const dir of EDGE_DIRS) {
      const seg = tile.edges[dir.edge];
      if (!seg || seg.isGate || seg.isPerimeterWall) continue;
      const outside = map.getTile(tc.x + dir.dx, tc.y + dir.dy);
      if (!outside || outside.isExterior || exhibit.tileKeys.has(`${outside.x},${outside.y}`)) {
        continue;
      }
      let score = 0;
      if (outside.path) score += 120;
      if (!outside.exhibitId) score += 35;
      score -= Math.hypot(tc.x - map.entranceCenter.x, tc.y - map.entranceCenter.y) * 0.4;
      if (!best || score > best.score) {
        best = { x: tc.x, y: tc.y, edge: dir.edge, seg, score };
      }
    }
  }

  if (!best) return false;
  setSymmetricFence(map, best.x, best.y, best.edge, {
    fenceId: gateId,
    health: 100,
    isGate: true,
    h: best.seg.h,
    isPowered: best.seg.isPowered,
    isTankWall: gateId === 'tank_portal' || best.seg.isTankWall,
  });
  return true;
}

/**
 * Relocates an exhibit's existing gate to `(x, y, edge)` (restoring the old gate edge with the
 * exhibit's fence style so there's never a gap), or places a new gate if the exhibit had none.
 */
export function relocateOrPlaceGateOnEdge(
  map: TileMap,
  x: number,
  y: number,
  edge: CardinalEdge,
  gateId: 'exhibit_gate' | 'tank_portal',
  exhibits: readonly ExhibitInfo[],
): { ok: boolean; relocated: boolean; exhibitName?: string; reason?: string } {
  const tile = map.getTile(x, y);
  if (!tile) return { ok: false, relocated: false, reason: 'Out of park bounds.' };
  const seg = tile.edges[edge];
  if (!seg) {
    return { ok: false, relocated: false, reason: 'Tap directly on an existing fence or tank wall.' };
  }
  if (seg.isPerimeterWall) {
    return {
      ok: false,
      relocated: false,
      reason: 'Cannot place an exhibit gate in the outer Zoo Perimeter Wall.',
    };
  }
  if (seg.isGate) {
    return { ok: false, relocated: false, reason: 'A gate is already placed on this section.' };
  }

  const dir = EDGE_DIRS.find((d) => d.edge === edge)!;
  const neighbor = map.getTile(x + dir.dx, y + dir.dy);
  const targetExhibitId = tile.exhibitId ?? neighbor?.exhibitId ?? null;
  const exhibit = targetExhibitId
    ? exhibits.find((e) => e.id === targetExhibitId) ?? null
    : null;

  let relocated = false;
  if (exhibit) {
    // Determine the exhibit's primary non-gate fence style to restore any previous gate location
    const restoreFenceId = seg.fenceId;
    const restorePowered = seg.isPowered;
    const restoreTankWall = seg.isTankWall;
    const restoreHeight = seg.h;

    for (const tc of exhibit.tiles) {
      const et = map.getTile(tc.x, tc.y);
      if (!et) continue;
      for (const d of EDGE_DIRS) {
        const es = et.edges[d.edge];
        if (es?.isGate) {
          setSymmetricFence(map, tc.x, tc.y, d.edge, {
            fenceId: restoreFenceId,
            health: 100,
            isGate: false,
            isPowered: restorePowered,
            isTankWall: restoreTankWall,
            h: restoreHeight,
          });
          relocated = true;
        }
      }
    }
  }

  setSymmetricFence(map, x, y, edge, {
    fenceId: gateId,
    health: 100,
    isGate: true,
    isPowered: seg.isPowered,
    h: seg.h,
    isTankWall: gateId === 'tank_portal' || seg.isTankWall,
  });

  return { ok: true, relocated, exhibitName: exhibit?.name };
}

export function placeGateOnTile(
  map: TileMap,
  x: number,
  y: number,
  gateId: 'exhibit_gate' | 'tank_portal' = 'exhibit_gate',
): boolean {
  const tile = map.getTile(x, y);
  if (!tile) return false;
  for (const dir of EDGE_DIRS) {
    const seg = tile.edges[dir.edge];
    if (seg && !seg.isGate && !seg.isPerimeterWall) {
      setSymmetricFence(map, x, y, dir.edge, {
        fenceId: gateId,
        health: 100,
        isGate: true,
        isPowered: seg.isPowered,
        h: seg.h,
        isTankWall: gateId === 'tank_portal' || seg.isTankWall,
      });
      return true;
    }
  }
  return false;
}

export interface FenceRemovalImpact {
  mergePair: { exhibitA: ExhibitInfo; exhibitB: ExhibitInfo } | null;
  escapeExhibits: ExhibitInfo[];
  escapeAnimalCount: number;
}

/**
 * Checks whether removing a set of fence edges would merge two adjacent shared-fence exhibits
 * or open an occupied exhibit to the park (escape risk!).
 */
export function analyzeFenceRemovalImpact(
  map: TileMap,
  edgesToRemove: readonly { x: number; y: number; edge: CardinalEdge }[],
  exhibits: readonly ExhibitInfo[],
  animals: readonly AnimalEntity[],
): FenceRemovalImpact {
  let mergePair: { exhibitA: ExhibitInfo; exhibitB: ExhibitInfo } | null = null;
  const escapeExhibitSet = new Map<string, ExhibitInfo>();

  for (const item of edgesToRemove) {
    const tile = map.getTile(item.x, item.y);
    if (!tile) continue;
    const seg = tile.edges[item.edge];
    if (!seg || seg.isPerimeterWall) continue;

    const dir = EDGE_DIRS.find((d) => d.edge === item.edge)!;
    const neighbor = map.getTile(item.x + dir.dx, item.y + dir.dy);
    const idA = tile.exhibitId;
    const idB = neighbor?.exhibitId ?? null;

    if (idA && idB && idA !== idB) {
      if (!mergePair) {
        const exA = exhibits.find((e) => e.id === idA);
        const exB = exhibits.find((e) => e.id === idB);
        if (exA && exB) {
          mergePair = { exhibitA: exA, exhibitB: exB };
        }
      }
    } else if (idA && !idB) {
      const exA = exhibits.find((e) => e.id === idA);
      if (exA && exA.animalIds.length > 0) {
        escapeExhibitSet.set(exA.id, exA);
      }
    } else if (!idA && idB) {
      const exB = exhibits.find((e) => e.id === idB);
      if (exB && exB.animalIds.length > 0) {
        escapeExhibitSet.set(exB.id, exB);
      }
    }
  }

  const escapeExhibits = Array.from(escapeExhibitSet.values());
  const escapeAnimalCount = escapeExhibits.reduce(
    (sum, ex) =>
      sum + animals.filter((a) => a.exhibitId === ex.id && !a.isEscaped && !a.isEgg).length,
    0,
  );

  return { mergePair, escapeExhibits, escapeAnimalCount };
}

/** Sets a tank's walls and water, or a fenced exhibit's fences, to a height. Returns how many wall sections changed. */
export function setExhibitWallHeight(map: TileMap, exhibit: ExhibitInfo, level: number): number {
  let sections = 0;
  if (exhibit.isTank) {
    const depth = Math.max(1, Math.min(MAX_TANK_HEIGHT, level));
    let changed = false;
    for (const tc of exhibit.tiles) {
      const t = map.getTile(tc.x, tc.y);
      if (!t) continue;
      for (const dir of EDGE_DIRS) if (t.edges[dir.edge]) sections++;
      if (!TERRAIN_MAP[t.terrain].isWater || t.waterDepth === depth) continue;
      t.waterDepth = depth;
      changed = true;
    }
    return changed ? sections : 0;
  }
  const h = Math.max(1, Math.min(MAX_FENCE_HEIGHT, level));
  for (const tc of exhibit.tiles) {
    const t = map.getTile(tc.x, tc.y);
    if (!t) continue;
    for (const dir of EDGE_DIRS) {
      const seg = t.edges[dir.edge];
      if (!seg || seg.isPerimeterWall || (seg.h ?? DEFAULT_FENCE_HEIGHT) === h) continue;
      setSymmetricFence(map, tc.x, tc.y, dir.edge, { ...seg, h });
      sections++;
    }
  }
  return sections;
}

export function restoreExhibitPower(map: TileMap, exhibit: ExhibitInfo): boolean {
  let restored = false;
  for (const tc of exhibit.tiles) {
    const t = map.getTile(tc.x, tc.y);
    if (!t) continue;
    for (const dir of EDGE_DIRS) {
      const seg = t.edges[dir.edge];
      if (seg && FENCE_CATALOG[seg.fenceId as FenceId]?.isElectrified) {
        if (!seg.isPowered || seg.health < 100) {
          setSymmetricFence(map, tc.x, tc.y, dir.edge, {
            ...seg,
            health: 100,
            isPowered: true,
          });
          restored = true;
        }
      }
    }
  }
  return restored;
}

export function repairAllExhibitFences(
  map: TileMap,
  exhibit: ExhibitInfo,
): { repairedCount: number; restoredPower: boolean } {
  let repairedCount = 0;
  let restoredPower = false;
  for (const tc of exhibit.tiles) {
    const t = map.getTile(tc.x, tc.y);
    if (!t) continue;
    for (const dir of EDGE_DIRS) {
      const seg = t.edges[dir.edge];
      if (!seg) continue;
      const isElec = Boolean(FENCE_CATALOG[seg.fenceId as FenceId]?.isElectrified);
      const needsHealth = seg.health < 100;
      const needsPower = isElec && seg.isPowered === false;
      if (needsHealth || needsPower) {
        setSymmetricFence(map, tc.x, tc.y, dir.edge, {
          ...seg,
          health: 100,
          isPowered: isElec ? true : seg.isPowered,
        });
        if (needsHealth) repairedCount++;
        if (needsPower) restoredPower = true;
      }
    }
  }
  return { repairedCount, restoredPower };
}

export function isEdgeBlockedByFence(tile: TileData, edge: CardinalEdge): boolean {
  const seg = tile.edges[edge];
  return seg !== null && seg.health > 0;
}

/** Works out where animals can walk, sleep, play, eat and drink among the things in an exhibit. */
function layOut(items: readonly PlacedScenery[], tileKeys: ReadonlySet<string>): Pick<ExhibitInfo, 'solid' | 'dens' | 'spots' | 'perches'> {
  const solid = new Set<string>();
  const dens: ExhibitInfo['dens'] = [];
  const spots: ExhibitInfo['spots'] = { toy: [], feeder: [], drinker: [] };
  const perches: ExhibitInfo['perches'] = [];
  for (const item of items) if (isSolid(item.sceneryId)) for (const t of plotTiles(sceneryPlot(item))) solid.add(`${t.x},${t.y}`);
  const open = (t: TileCoord) => tileKeys.has(`${t.x},${t.y}`) && !solid.has(`${t.x},${t.y}`);
  for (const item of items) {
    const cfg = SCENERY_CATALOG[item.sceneryId];
    const plot = sceneryPlot(item);
    const up = PERCHES[item.sceneryId];
    if (up !== undefined) perches.push({ x: plot.x + plot.w / 2, y: plot.y + plot.h / 2, up });
    if (cfg.kind === 'shelter' && item.sceneryId !== 'egg_incubator') {
      const front = doorstep(plot, item.facing ?? 0);
      const door = front[Math.floor(front.length / 2)];
      const way = open(door) ? door : ([...front, ...around(plot)].find(open) ?? null);
      // A shelter that a fence has been run through is no use to sleep in
      if (way && plotTiles(plot).every((t) => tileKeys.has(`${t.x},${t.y}`))) {
        dens.push({ id: item.id, capacity: cfg.capacity ?? 2, x: plot.x + plot.w / 2, y: plot.y + plot.h / 2, doorX: way.x + 0.5, doorY: way.y + 0.5 });
      }
      continue;
    }
    const kind = cfg.kind === 'toy' || cfg.perk === 'wallow' ? 'toy' : cfg.perk === 'feeder' || cfg.perk === 'drinker' ? cfg.perk : null;
    if (kind) spots[kind].push(...(isSolid(item.sceneryId) ? around(plot) : plotTiles(plot)).filter(open));
  }
  return { solid, dens, spots, perches };
}

export function detectAndEvaluateExhibits(
  map: TileMap,
  scenery: readonly PlacedScenery[],
  animals: readonly AnimalEntity[],
  buildings: readonly PlacedBuilding[],
  prevExhibits: readonly ExhibitInfo[] = [],
): ExhibitInfo[] {
  const w = map.width;
  const h = map.height;
  const total = w * h;
  const outside = new Uint8Array(total);
  const visited = new Uint8Array(total);
  const queue = new Int32Array(total);
  /** Which exhibit, by its place in the list, was on a tile before. */
  const before = new Int32Array(total).fill(prevExhibits.length);
  for (let i = prevExhibits.length - 1; i >= 0; i--) {
    for (const c of prevExhibits[i].tiles) if (map.inBounds(c.x, c.y)) before[c.y * w + c.x] = i;
  }

  for (const tile of map.getAllTiles()) {
    tile.exhibitId = null;
    tile.tankLevel = 0;
    tile.roofPx = undefined;
    if (tile.isExterior) {
      outside[tile.y * w + tile.x] = 1;
    }
  }

  let head = 0;
  let tail = 0;
  const enqueueOutside = (x: number, y: number) => {
    const idx = y * w + x;
    if (outside[idx]) return;
    outside[idx] = 1;
    queue[tail++] = idx;
  };

  for (let x = 0; x < w; x++) {
    enqueueOutside(x, 0);
    enqueueOutside(x, h - 1);
  }
  for (let y = 0; y < h; y++) {
    enqueueOutside(0, y);
    enqueueOutside(w - 1, y);
  }
  enqueueOutside(map.entranceCenter.x, map.entranceCenter.y);

  while (head < tail) {
    const idx = queue[head++];
    const cx = idx % w;
    const cy = (idx - cx) / w;
    const tile = map.getTile(cx, cy);
    if (!tile) continue;

    for (const dir of EDGE_DIRS) {
      if (isEdgeBlockedByFence(tile, dir.edge)) continue;
      const nx = cx + dir.dx;
      const ny = cy + dir.dy;
      if (!map.inBounds(nx, ny)) continue;
      const nIdx = ny * w + nx;
      if (!outside[nIdx]) {
        outside[nIdx] = 1;
        queue[tail++] = nIdx;
      }
    }
  }

  const sceneryByTile = new Map<string, PlacedScenery[]>();
  for (const s of scenery) {
    const key = `${s.x},${s.y}`;
    const list = sceneryByTile.get(key) ?? [];
    list.push(s);
    sceneryByTile.set(key, list);
  }

  const grandstands = buildings.filter((b) => b.buildingId === 'show_grandstand');
  const exhibits: ExhibitInfo[] = [];
  let exhibitNum = 1;

  for (let y = 1; y < h - 1; y++) {
    for (let x = 1; x < w - 1; x++) {
      const startIdx = y * w + x;
      if (outside[startIdx] || visited[startIdx]) continue;

      const tiles: TileCoord[] = [];
      const tileKeys = new Set<string>();
      const terrainCounts: ExhibitInfo['terrainCounts'] = {};
      const foliageById: ExhibitInfo['foliageById'] = {};
      const rockById: ExhibitInfo['rockById'] = {};
      const shelters: ExhibitInfo['shelters'] = [];
      let shelterCapacity = 0;
      let foliageCount = 0;
      let rockCount = 0;
      let filterCount = 0;
      let toyCount = 0;
      let hoopCount = 0;
      let incubatorCount = 0;
      const perks: ExhibitInfo['perks'] = {};
      const kinds = new Set<string>();
      const toyKinds = new Set<string>();
      const items: PlacedScenery[] = [];
      let hasGate = false;
      let gateCoord: TileCoord | null = null;
      let minFenceStrength = 5;
      let fenceHealthSum = 0;
      let fenceSegmentCount = 0;
      let damagedFenceCount = 0;
      let electricSegments = 0;
      let unpoweredSegments = 0;
      let tankWallSegments = 0;
      let aviarySegments = 0;
      let glassSegments = 0;
      let otherSegments = 0;
      let highestCorner = 0;
      let waterTileCount = 0;
      let waterDepthSum = 0;
      let elevationSum = 0;
      let lowestFencePx = Infinity;
      let lowestFenceLevel: number = MAX_FENCE_HEIGHT;
      let landTileCount = 0;

      let cHead = 0;
      let cTail = 0;
      visited[startIdx] = 1;
      queue[cTail++] = startIdx;

      while (cHead < cTail) {
        const idx = queue[cHead++];
        const cx = idx % w;
        const cy = (idx - cx) / w;
        const tile = map.getTile(cx, cy);
        if (!tile) continue;

        tiles.push({ x: cx, y: cy });
        const key = `${cx},${cy}`;
        tileKeys.add(key);
        const kind = kindOfGround(tile.terrain);
        terrainCounts[kind] = (terrainCounts[kind] ?? 0) + 1;
        elevationSum += tile.elevation;
        highestCorner = Math.max(highestCorner, ...tile.corners);

        if (TERRAIN_MAP[tile.terrain].isWater) {
          waterTileCount++;
          waterDepthSum += tile.waterDepth || 3;
        } else {
          landTileCount++;
        }

        const here = sceneryByTile.get(key);
        if (here) {
          for (const item of here) {
            const cfg = SCENERY_CATALOG[item.sceneryId];
            if (!cfg) continue;
            const as = cfg.countsAs ?? item.sceneryId;
            const cover = item.small ? 1 : coverUnits(item.sceneryId);
            items.push(item);
            if (cfg.perk) perks[cfg.perk] = (perks[cfg.perk] ?? 0) + 1;
            if (cfg.kind === 'foliage' || cfg.kind === 'rock' || as === 'coral_reef') kinds.add(item.sceneryId);
            if (cfg.kind === 'toy' || cfg.perk === 'wallow' || as === 'marine_buoy' || as === 'show_hoop') toyKinds.add(item.sceneryId);
            if (cfg.kind === 'foliage') {
              foliageCount += cover;
              foliageById[as] = (foliageById[as] ?? 0) + cover;
            } else if (cfg.kind === 'rock') {
              rockCount += cover;
              rockById[as] = (rockById[as] ?? 0) + cover;
            } else if (cfg.kind === 'shelter') {
              shelters.push(item.sceneryId);
              if (item.sceneryId === 'egg_incubator') {
                incubatorCount++;
              } else {
                shelterCapacity += cfg.capacity ?? 2;
              }
            } else if (cfg.kind === 'toy') {
              toyCount++;
            } else if (cfg.kind === 'marine_item') {
              if (as === 'water_filter') filterCount++;
              else if (as === 'marine_buoy') toyCount++;
              else if (as === 'show_hoop') hoopCount++;
              else if (as === 'coral_reef') {
                foliageCount++;
                foliageById.coral_reef = (foliageById.coral_reef ?? 0) + 1;
              }
            }
          }
        }

        for (const dir of EDGE_DIRS) {
          const seg = tile.edges[dir.edge];
          if (seg && seg.health > 0) {
            const fCfg = FENCE_CATALOG[seg.fenceId as FenceId];
            if (!seg.isPerimeterWall) {
              fenceHealthSum += seg.health;
              fenceSegmentCount++;
            }
            if (seg.isGate) {
              hasGate = true;
              if (!gateCoord) gateCoord = { x: cx, y: cy };
            } else {
              const str = seg.isPerimeterWall ? 5 : getFenceStrength(seg.fenceId);
              if (str < minFenceStrength) minFenceStrength = str;
              if (!seg.isPerimeterWall) {
                if (fCfg?.isAviary) aviarySegments++;
                else otherSegments++;
                if (seg.fenceId === 'aviary_glass') glassSegments++;
              }
              if (!seg.isPerimeterWall && !seg.isTankWall && fCfg) {
                lowestFencePx = Math.min(lowestFencePx, fenceHeightPx(fCfg.heightPx, seg));
                lowestFenceLevel = Math.min(lowestFenceLevel, seg.h ?? DEFAULT_FENCE_HEIGHT);
              }
            }
            if (fCfg?.isElectrified) {
              electricSegments++;
              if (seg.isPowered === false) unpoweredSegments++;
            }
            if (fCfg?.isTankWall || seg.isTankWall) {
              tankWallSegments++;
            }
            if (!seg.isPerimeterWall && seg.health < 75) damagedFenceCount++;
            continue;
          }
          const nx = cx + dir.dx;
          const ny = cy + dir.dy;
          if (!map.inBounds(nx, ny)) continue;
          const nIdx = ny * w + nx;
          if (!outside[nIdx] && !visited[nIdx]) {
            visited[nIdx] = 1;
            queue[cTail++] = nIdx;
          }
        }
      }

      const id = `exhibit_${exhibitNum}`;
      for (const tc of tiles) {
        const t = map.getTile(tc.x, tc.y);
        if (t) t.exhibitId = id;
      }

      // Carry forward customName, waterCleanliness & show timer if an overlapping previous exhibit existed
      let match = prevExhibits.length;
      for (const tc of tiles) match = Math.min(match, before[tc.y * w + tc.x]);
      const prevMatch: ExhibitInfo | undefined = prevExhibits[match];

      const isTank = tankWallSegments > 0 && waterTileCount > 0;
      const isHybridTank = isTank && landTileCount >= 2;
      const avgWaterDepth = waterTileCount > 0 ? waterDepthSum / waterTileCount : 0;
      if (isTank) {
        const level = Math.max(1, Math.min(MAX_TANK_HEIGHT, Math.round(avgWaterDepth)));
        for (const tc of tiles) {
          const t = map.getTile(tc.x, tc.y);
          if (t) t.tankLevel = level;
        }
      }
      const avgFenceHealth =
        fenceSegmentCount > 0 ? Math.round(fenceHealthSum / fenceSegmentCount) : 100;

      // Check if a Show Grandstand sits within 4.5 tiles (including across a boardwalk) of this tank
      const hasGrandstand =
        isTank &&
        grandstands.some((gs) =>
          tiles.some((tc) => Math.hypot(gs.x - tc.x, gs.y - tc.y) <= 4.5),
        );

      const isAviary = aviarySegments > 0 && otherSegments === 0 && !isTank;
      const roofPx = isAviary ? highestCorner * ELEV_STEP + lowestFencePx : 0;
      if (isAviary) {
        for (const tc of tiles) {
          const t = map.getTile(tc.x, tc.y);
          if (t) t.roofPx = roofPx;
        }
      }

      const defaultName = `${isTank ? 'Marine Tank' : isAviary ? 'Aviary' : 'Exhibit'} ${exhibitNum}`;
      const customName = prevMatch?.customName;

      exhibits.push({
        id,
        name: customName ?? defaultName,
        customName,
        tileKeys,
        tiles,
        hasGate,
        gateCoord,
        minFenceStrength,
        avgFenceHealth,
        lowestFencePx: Number.isFinite(lowestFencePx) ? lowestFencePx : 99,
        fenceHeight: Number.isFinite(lowestFencePx) ? lowestFenceLevel : DEFAULT_FENCE_HEIGHT,
        avgElevation: elevationSum / Math.max(1, tiles.length),
        damagedFenceCount,
        isElectrified: electricSegments > 0,
        isPowered: electricSegments > 0 && unpoweredSegments === 0,
        isTank,
        isAviary,
        aviaryKind: isAviary ? (glassSegments * 2 >= aviarySegments ? 'glass' : 'mesh') : undefined,
        roofPx,
        isHybridTank,
        avgWaterDepth,
        waterCleanliness: prevMatch ? prevMatch.waterCleanliness : 95,
        filterCount,
        toyCount,
        hoopCount,
        incubatorCount,
        hasGrandstand,
        showRating: prevMatch ? prevMatch.showRating : 0,
        showActiveTimer: prevMatch ? prevMatch.showActiveTimer : 0,
        show: prevMatch?.show,
        showRest: prevMatch?.showRest,
        terrainCounts,
        foliageCount,
        foliageById,
        rockCount,
        rockById,
        shelters,
        shelterCapacity,
        care: prevMatch ? prevMatch.care : { ...DEFAULT_CARE },
        perks,
        sceneryKinds: kinds.size,
        toyKinds: toyKinds.size,
        stars: prevMatch ? prevMatch.stars : 0,
        ...layOut(items, tileKeys),
        animalIds: [],
        suitabilityBySpecies: {},
        overallSuitability: 0,
      });

      exhibitNum++;
    }
  }

  // Assign animals & compute suitability + Show Tank Rating
  const exhibitById = new Map(exhibits.map((e) => [e.id, e]));
  const animalById = new Map(animals.map((a) => [a.id, a]));
  for (const animal of animals) {
    if (animal.isEscaped) {
      animal.exhibitId = null;
      continue;
    }
    const tile = map.getTile(Math.floor(animal.x), Math.floor(animal.y));
    animal.exhibitId = tile?.exhibitId ?? null;
    if (animal.exhibitId) {
      const ex = exhibitById.get(animal.exhibitId);
      if (ex) ex.animalIds.push(animal.id);
    }
  }

  for (const ex of exhibits) {
    const speciesPresent = new Set<AnimalId>();
    const residents: AnimalEntity[] = [];
    for (const aId of ex.animalIds) {
      const a = animalById.get(aId);
      if (a) {
        speciesPresent.add(a.speciesId);
        residents.push(a);
      }
    }

    if (speciesPresent.size > 0) {
      let sum = 0;
      for (const sp of speciesPresent) {
        const evalRes = evaluateSpeciesSuitability(sp, ex, animals);
        ex.suitabilityBySpecies[sp] = evalRes;
        sum += evalRes.score;
      }
      ex.overallSuitability = Math.round(sum / speciesPresent.size);

      for (const a of residents) {
        a.suitability = ex.suitabilityBySpecies[a.speciesId]?.score ?? 0;
      }
    }

    // Calculate live Show Tank Rating (0..100)
    const showPerformers = residents.filter(
      (a) => !a.isEgg && ANIMAL_CATALOG[a.speciesId]?.trainableForShows,
    );
    if (ex.isTank && ex.hasGrandstand && showPerformers.length > 0) {
      const avgTraining =
        showPerformers.reduce((acc, a) => acc + a.trainingLevel, 0) / showPerformers.length;
      const avgHappiness =
        showPerformers.reduce((acc, a) => acc + a.happiness, 0) / showPerformers.length;
      const marqueeBonus = showPerformers.some((a) => a.speciesId === 'orca')
        ? 14
        : showPerformers.some((a) => a.speciesId === 'bottlenose_dolphin')
          ? 10
          : 7;
      const propBonus = Math.min(20, ex.hoopCount * 10 + ex.toyCount * 6);
      const multiBonus = Math.min(8, (showPerformers.length - 1) * 4);
      ex.showRating = Math.max(
        0,
        Math.min(
          100,
          Math.round(avgTraining * 0.42 + avgHappiness * 0.28 + marqueeBonus + propBonus + multiBonus),
        ),
      );
    } else {
      ex.showRating = 0;
    }
  }

  for (const ex of exhibits) ex.stars = exhibitGoals(ex, animals).filter((g) => g.done).length;
  return exhibits;
}
