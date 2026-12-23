import { ANIMAL_CATALOG, FENCE_CATALOG, SCENERY_CATALOG } from '../data/catalog';
import { TERRAIN_MAP } from '../data/terrain';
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
import { canonicalizeFenceEdge, type CanonicalFenceEdge } from './IsoMath';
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
    if (tile.isLocked || neighbor?.isLocked) {
      return {
        cost: 0,
        placeCount: 0,
        removeCount: 0,
        valid: false,
        reason: 'Cannot fence over Zoo Entrance plaza.',
      };
    }

    if (s.remove) {
      removeCount++;
      continue;
    }

    placeCount++;
    const existing = tile.edges[s.edge];
    if (!existing || existing.fenceId !== fenceId || existing.health < 100) {
      cost += cfg.cost;
    }
  }

  return { cost, placeCount, removeCount, valid: true };
}

export function placeFenceSegments(
  map: TileMap,
  segments: readonly StagedFenceEdge[],
  fenceId: FenceId,
): { placed: number; removed: number } {
  const cfg = FENCE_CATALOG[fenceId];
  let placed = 0;
  let removed = 0;

  for (const s of segments) {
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
  if (minX <= 0 || minY <= 0 || maxX >= map.width - 1 || maxY >= map.height - 1) {
    return {
      cost: 0,
      segmentCount: 0,
      valid: false,
      reason: 'Leave a 1-tile margin from park edge.',
    };
  }

  for (let y = minY; y <= maxY; y++) {
    for (let x = minX; x <= maxX; x++) {
      const tile = map.getTile(x, y);
      if (!tile || tile.isLocked) {
        return {
          cost: 0,
          segmentCount: 0,
          valid: false,
          reason: 'Cannot fence over Zoo Entrance plaza.',
        };
      }
    }
  }

  const segs = computeFenceRectSegments(minX, minY, maxX, maxY);
  const cfg = FENCE_CATALOG[fenceId];
  let newSegs = 0;
  for (const s of segs) {
    const t = map.getTile(s.x, s.y);
    if (t && t.edges[s.edge]?.fenceId !== fenceId) {
      newSegs++;
    }
  }
  const gateExtra = cfg.isTankWall ? FENCE_CATALOG.tank_portal.cost : FENCE_CATALOG.exhibit_gate.cost;
  return {
    cost: newSegs * cfg.cost + gateExtra,
    segmentCount: segs.length,
    valid: true,
  };
}

/**
 * Places a rectangular fence or Marine Mania tank enclosure.
 * Tank walls auto-fill interior with Salt Water at depth 4 and embed a Tank Portal.
 * Electrified fences start powered (isPowered: true).
 */
export function placeFenceRect(
  map: TileMap,
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  fenceId: FenceId,
): number {
  const minX = Math.min(x1, x2);
  const maxX = Math.max(x1, x2);
  const minY = Math.min(y1, y2);
  const maxY = Math.max(y1, y2);

  const cfg = FENCE_CATALOG[fenceId];
  const segs = computeFenceRectSegments(minX, minY, maxX, maxY);

  let gateIndex = -1;
  let bestScore = -1;
  for (let i = 0; i < segs.length; i++) {
    const s = segs[i];
    const dir = EDGE_DIRS.find((d) => d.edge === s.edge)!;
    const outside = map.getTile(s.x + dir.dx, s.y + dir.dy);
    let score = 0;
    if (outside?.path) score += 100;
    if (s.edge === 's' && s.x === Math.floor((minX + maxX) / 2)) score += 10;
    if (score > bestScore) {
      bestScore = score;
      gateIndex = i;
    }
  }
  if (gateIndex < 0) gateIndex = 0;

  let placed = 0;
  for (let i = 0; i < segs.length; i++) {
    const s = segs[i];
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
    });
    placed++;
  }

  for (let y = minY; y <= maxY; y++) {
    for (let x = minX; x <= maxX; x++) {
      const tile = map.getTile(x, y);
      if (!tile || tile.isLocked) continue;
      if (tile.path) tile.path = null;
      if (cfg.isTankWall) {
        tile.terrain = 'salt_water';
        tile.waterDepth = Math.max(tile.waterDepth, 4);
      }
    }
  }

  return placed;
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
    if (seg && !seg.isGate) {
      setSymmetricFence(map, x, y, dir.edge, {
        fenceId: gateId,
        health: 100,
        isGate: true,
        isPowered: seg.isPowered,
        isTankWall: gateId === 'tank_portal' || seg.isTankWall,
      });
      return true;
    }
  }
  return false;
}

export function adjustTankWaterDepth(map: TileMap, exhibit: ExhibitInfo, delta: number): boolean {
  let changed = false;
  for (const tc of exhibit.tiles) {
    const t = map.getTile(tc.x, tc.y);
    if (!t || !TERRAIN_MAP[t.terrain].isWater) continue;
    const next = Math.max(1, Math.min(6, (t.waterDepth || 3) + delta));
    if (next !== t.waterDepth) {
      t.waterDepth = next;
      changed = true;
    }
  }
  return changed;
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

  for (const tile of map.getAllTiles()) {
    tile.exhibitId = null;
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
      let foliageCount = 0;
      let rockCount = 0;
      let filterCount = 0;
      let toyCount = 0;
      let hoopCount = 0;
      let incubatorCount = 0;
      let hasGate = false;
      let gateCoord: TileCoord | null = null;
      let minFenceStrength = 5;
      let fenceHealthSum = 0;
      let fenceSegmentCount = 0;
      let damagedFenceCount = 0;
      let electricSegments = 0;
      let unpoweredSegments = 0;
      let tankWallSegments = 0;
      let waterTileCount = 0;
      let waterDepthSum = 0;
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
        terrainCounts[tile.terrain] = (terrainCounts[tile.terrain] ?? 0) + 1;

        if (TERRAIN_MAP[tile.terrain].isWater) {
          waterTileCount++;
          waterDepthSum += tile.waterDepth || 3;
        } else {
          landTileCount++;
        }

        const items = sceneryByTile.get(key);
        if (items) {
          for (const item of items) {
            const cfg = SCENERY_CATALOG[item.sceneryId];
            if (cfg.kind === 'foliage') {
              foliageCount++;
              foliageById[item.sceneryId] = (foliageById[item.sceneryId] ?? 0) + 1;
            } else if (cfg.kind === 'rock') {
              rockCount++;
              rockById[item.sceneryId] = (rockById[item.sceneryId] ?? 0) + 1;
            } else if (cfg.kind === 'shelter') {
              shelters.push(item.sceneryId);
              if (item.sceneryId === 'egg_incubator') incubatorCount++;
            } else if (cfg.kind === 'marine_item') {
              if (item.sceneryId === 'water_filter') filterCount++;
              else if (item.sceneryId === 'marine_buoy') toyCount++;
              else if (item.sceneryId === 'show_hoop') hoopCount++;
              else if (item.sceneryId === 'coral_reef') {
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
            fenceHealthSum += seg.health;
            fenceSegmentCount++;
            if (seg.isGate) {
              hasGate = true;
              if (!gateCoord) gateCoord = { x: cx, y: cy };
            } else {
              const str = getFenceStrength(seg.fenceId);
              if (str < minFenceStrength) minFenceStrength = str;
            }
            if (fCfg?.isElectrified) {
              electricSegments++;
              if (seg.isPowered === false) unpoweredSegments++;
            }
            if (fCfg?.isTankWall || seg.isTankWall) {
              tankWallSegments++;
            }
            if (seg.health < 75) damagedFenceCount++;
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
      const prevMatch = prevExhibits.find((pe) =>
        tiles.some((tc) => pe.tileKeys.has(`${tc.x},${tc.y}`)),
      );

      const isTank = tankWallSegments > 0 && waterTileCount > 0;
      const isHybridTank = isTank && landTileCount >= 2;
      const avgWaterDepth = waterTileCount > 0 ? waterDepthSum / waterTileCount : 0;
      const avgFenceHealth =
        fenceSegmentCount > 0 ? Math.round(fenceHealthSum / fenceSegmentCount) : 100;

      // Check if a Show Grandstand sits within 4.5 tiles (including across a boardwalk) of this tank
      const hasGrandstand =
        isTank &&
        grandstands.some((gs) =>
          tiles.some((tc) => Math.hypot(gs.x - tc.x, gs.y - tc.y) <= 4.5),
        );

      const defaultName = isTank ? `Marine Tank #${exhibitNum}` : `Exhibit #${exhibitNum}`;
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
        damagedFenceCount,
        isElectrified: electricSegments > 0,
        isPowered: electricSegments > 0 && unpoweredSegments === 0,
        isTank,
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
        terrainCounts,
        foliageCount,
        foliageById,
        rockCount,
        rockById,
        shelters,
        animalIds: [],
        suitabilityBySpecies: {},
        overallSuitability: 0,
      });

      exhibitNum++;
    }
  }

  // Assign animals & compute suitability + Show Tank Rating
  for (const animal of animals) {
    if (animal.isEscaped) {
      animal.exhibitId = null;
      continue;
    }
    const tile = map.getTile(Math.floor(animal.x), Math.floor(animal.y));
    animal.exhibitId = tile?.exhibitId ?? null;
    if (animal.exhibitId) {
      const ex = exhibits.find((e) => e.id === animal.exhibitId);
      if (ex) ex.animalIds.push(animal.id);
    }
  }

  for (const ex of exhibits) {
    const speciesPresent = new Set<AnimalId>();
    const residents: AnimalEntity[] = [];
    for (const aId of ex.animalIds) {
      const a = animals.find((item) => item.id === aId);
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

  return exhibits;
}
