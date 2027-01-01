import { fenceHeightNeeded } from './enclosureHeights';
import { getAnimalById } from '../data/animals/index';
import { TERRAIN_MAP } from '../data/terrain';
import type { TileMap } from '../engine/TileMap';
import type { AnimalEntity, ExhibitInfo } from '../types/entities';
import type { CardinalEdge, TerrainType, TileCoord } from '../types/grid';
import { getAlong, SHARED_GROUND, whyApart } from './neighbours';
import type { AnimalConfig } from './types';

export interface SuitabilitySolverResult {
  score: number; // 0..100
  terrainScore: number; // 0..35
  spaceHerdScore: number; // 0..25
  foliageRockScore: number; // 0..20
  shelterElevationScore: number; // 0..10
  cleanlinessFenceScore: number; // 0..10
  rampageRisk: boolean;
  rampageReason?: string;
  issues: string[];
}

export interface FloodFilledEnclosure {
  tiles: TileCoord[];
  tileKeys: Set<string>;
}

const OPPOSITE: Record<CardinalEdge, CardinalEdge> = { n: 's', e: 'w', s: 'n', w: 'e' };
const DIRS: readonly { edge: CardinalEdge; dx: number; dy: number }[] = [
  { edge: 'n', dx: 0, dy: -1 },
  { edge: 'e', dx: 1, dy: 0 },
  { edge: 's', dx: 0, dy: 1 },
  { edge: 'w', dx: -1, dy: 0 },
];

/**
 * Flood-fills enclosed fence/tank perimeters across a TileMap (excluding exterior border tiles).
 */
export function detectEnclosedExhibits(map: TileMap): FloodFilledEnclosure[] {
  const visited = new Uint8Array(map.width * map.height);
  const enclosures: FloodFilledEnclosure[] = [];

  for (let y = 0; y < map.height; y++) {
    for (let x = 0; x < map.width; x++) {
      const startIdx = y * map.width + x;
      if (visited[startIdx]) continue;
      const startTile = map.getTile(x, y);
      if (!startTile || startTile.isExterior) {
        visited[startIdx] = 1;
        continue;
      }

      const queue: TileCoord[] = [{ x, y }];
      visited[startIdx] = 1;
      const comp: TileCoord[] = [];
      let touchesOutside = false;

      while (queue.length > 0) {
        const cur = queue.shift()!;
        const t = map.getTile(cur.x, cur.y);
        if (!t) continue;
        if (t.isEntrance || t.isExterior) touchesOutside = true;
        comp.push(cur);

        for (const d of DIRS) {
          const nx = cur.x + d.dx;
          const ny = cur.y + d.dy;
          if (!map.inBounds(nx, ny)) {
            if (!t.edges[d.edge]) touchesOutside = true;
            continue;
          }
          const nb = map.getTile(nx, ny)!;
          const blocked = Boolean(t.edges[d.edge] || nb.edges[OPPOSITE[d.edge]]);
          if (blocked) continue;
          if (nb.isExterior) {
            touchesOutside = true;
            continue;
          }
          const nIdx = ny * map.width + nx;
          if (!visited[nIdx]) {
            visited[nIdx] = 1;
            queue.push({ x: nx, y: ny });
          }
        }
      }

      if (!touchesOutside && comp.length >= 1) {
        enclosures.push({
          tiles: comp,
          tileKeys: new Set(comp.map((c) => `${c.x},${c.y}`)),
        });
      }
    }
  }

  return enclosures;
}

const HIGH_RISK_LAND_IDS = new Set([
  'african_elephant',
  'asian_elephant',
  'black_rhinoceros',
  'javan_rhinoceros',
  'african_lion',
  'bengal_tiger',
  'white_bengal_tiger',
  'siberian_tiger',
  'jaguar',
  'leopard',
  'black_leopard',
  'clouded_leopard',
  'snow_leopard',
  'polar_bear',
  'magnet_polar_bear',
  'grizzly_bear',
  'saltwater_crocodile',
  'komodo_dragon',
  'yeti',
  'bigfoot',
]);

/**
 * Evaluates a 0–100 Complete Collection exhibit suitability score with exact factor weights:
 * - Terrain Match (35%)
 * - Space & Herd Size (25%)
 * - Foliage & Rocks (20%)
 * - Shelter & Elevation (10%)
 * - Cleanliness & Fence Integrity (10%)
 * Plus Rampage / Escape checks for Dinosaurs (<50% suitability) and strong predators/elephants behind weak fences.
 */
export function calculateSuitability(
  exhibit: ExhibitInfo,
  animalConfig: AnimalConfig,
  options?: {
    animalsInExhibit?: readonly AnimalEntity[];
    avgElevation?: number;
    wasteCount?: number;
  },
): SuitabilitySolverResult {
  const issues: string[] = [];
  const totalTiles = Math.max(1, exhibit.tiles.length);
  const allInExhibit = options?.animalsInExhibit ?? [];
  const sameSpeciesCount = Math.max(
    1,
    allInExhibit.filter((a) => a.speciesId === animalConfig.id && !a.isEscaped).length,
  );
  const totalResidents = Math.max(1, allInExhibit.filter((a) => !a.isEscaped).length);

  // Who else lives here
  const others = new Map<string, { cfg: AnimalConfig; count: number }>();
  for (const a of allInExhibit) {
    if (a.isEscaped || a.speciesId === animalConfig.id) continue;
    const known = others.get(a.speciesId);
    const cfg = known?.cfg ?? getAnimalById(a.speciesId);
    if (cfg) others.set(a.speciesId, { cfg, count: (known?.count ?? 0) + 1 });
  }
  const foe = [...others.values()].find((o) => !getAlong(animalConfig, o.cfg))?.cfg;
  const friends = foe ? [] : [...others.values()].map((o) => o.cfg);
  // Friends share a patchwork: each needs a patch of its own ground, not the whole exhibit
  const patch = friends.length === 0 ? 1 : Math.max(0.3, 1 / (friends.length + 1));

  // 1. Terrain Match (35 pts)
  let overlap = 0;
  let mainMissing: { name: string; deficit: number } | null = null;
  for (const [tKey, wanted] of Object.entries(animalConfig.terrain) as [TerrainType, number][]) {
    const idealRatio = wanted * patch;
    if (idealRatio <= 0) continue;
    const actualRatio = (exhibit.terrainCounts[tKey] ?? 0) / totalTiles;
    overlap += Math.min(actualRatio, wanted);
    const deficit = idealRatio - actualRatio;
    if (deficit > 0.14) {
      const name = TERRAIN_MAP[tKey]?.name ?? tKey;
      if (!mainMissing || deficit > mainMissing.deficit) {
        mainMissing = { name, deficit };
      }
      issues.push(
        `Add more ${name} terrain (${Math.round(actualRatio * 100)}% now, wants ~${Math.round(idealRatio * 100)}%).`,
      );
    }
  }

  let excessPenalty = 0;
  for (const [tKey, count] of Object.entries(exhibit.terrainCounts) as [TerrainType, number][]) {
    if (!count) continue;
    const actualRatio = count / totalTiles;
    const idealRatio = Math.max(animalConfig.terrain[tKey] ?? 0, ...friends.map((f) => f.terrain[tKey] ?? 0));
    if (actualRatio - idealRatio >= 0.22) {
      excessPenalty = Math.min(8, excessPenalty + Math.round((actualRatio - idealRatio) * 14));
      const excessName = TERRAIN_MAP[tKey]?.name ?? tKey;
      issues.unshift(
        mainMissing
          ? `Too much ${excessName} terrain; add more ${mainMissing.name}.`
          : `Too much ${excessName} terrain (${Math.round(actualRatio * 100)}%).`,
      );
      break;
    }
  }

  let terrainScore = Math.max(0, Math.round(Math.min(1, patch === 1 ? overlap : overlap / (patch * 0.93)) * 35) - excessPenalty);

  if (animalConfig.tank) {
    if (!exhibit.isTank) {
      terrainScore = Math.round(terrainScore * 0.25);
      issues.push(`${animalConfig.name} requires a Tank enclosed with Tank Walls!`);
    } else if (exhibit.avgWaterDepth < animalConfig.tank.minDepth) {
      terrainScore = Math.max(4, terrainScore - 12);
      issues.push(
        `Raise the tank walls to height ${animalConfig.tank.minDepth} or more (now ${Math.round(exhibit.avgWaterDepth)}).`,
      );
    }
    const wantsSand = (animalConfig.terrain.sand ?? 0) > 0 || (animalConfig.terrain.snow ?? 0) > 0;
    if (wantsSand && !exhibit.isHybridTank) {
      terrainScore = Math.max(6, terrainScore - 8);
      issues.push('Add dry Sand/Snow haul-out tiles inside the tank for resting.');
    }
  }

  // 2. Space & Herd Size (25 pts: 15 Space + 10 Herd/Compatibility)
  const company = [...others.values()].reduce((n, o) => n + o.count * o.cfg.spacePerAnimal, 0) * SHARED_GROUND;
  const requiredSpace = Math.ceil(sameSpeciesCount * animalConfig.spacePerAnimal + company);
  const spacePts = Math.round(Math.min(1, totalTiles / Math.max(1, requiredSpace)) * 15);
  if (totalTiles < requiredSpace) {
    issues.push(
      `Exhibit is too crowded (${totalTiles} tiles, needs ${requiredSpace}+ for ${others.size > 0 ? 'everyone in it' : sameSpeciesCount}).`,
    );
  }

  let herdPts = 10;
  const incompatible = Boolean(foe);
  if (foe) {
    herdPts = 0;
    issues.unshift(`${whyApart(animalConfig, foe)} Give them separate homes.`);
  } else if (allInExhibit.length > 0 && sameSpeciesCount < animalConfig.herdSize.min) {
    herdPts = 5;
    issues.push(
      `${animalConfig.name} is lonely — prefers a herd of ${animalConfig.herdSize.min}–${animalConfig.herdSize.max}.`,
    );
  } else if (sameSpeciesCount > animalConfig.herdSize.max) {
    herdPts = 4;
    issues.push(
      `Too many ${animalConfig.name}s together (ideal max ${animalConfig.herdSize.max}).`,
    );
  }
  const spaceHerdScore = spacePts + herdPts;

  // 3. Foliage & Rocks (20 pts: 13 Foliage + 7 Rocks)
  let foliagePts = 13;
  const folCov = exhibit.foliageCount / totalTiles;
  // In company, whatever suits a friend is fine too
  const range = (pick: (a: AnimalConfig) => { min: number; max: number }) => ({
    min: Math.min(...[animalConfig, ...friends].map((a) => pick(a).min)),
    max: Math.max(...[animalConfig, ...friends].map((a) => pick(a).max)),
  });
  const foliageRange = range((a) => a.foliageCoverage);
  const rockRange = range((a) => a.rockCoverage);
  const folById = exhibit.foliageById as Partial<Record<string, number>>;
  const prefCount = animalConfig.foliageCoverage.preferred.reduce(
    (sum, fid) => sum + (folById[fid] ?? 0),
    0,
  );
  if (animalConfig.tank) {
    const marineEnrich = (exhibit.foliageById.coral_reef ?? 0) + exhibit.toyCount + exhibit.hoopCount;
    const target = Math.max(1, sameSpeciesCount);
    foliagePts = Math.round(Math.min(1, marineEnrich / target) * 13);
    if (marineEnrich < target) {
      issues.push('Add Coral Reef, Buoy Toys, or Show Hoops for tank enrichment.');
    }
  } else {
    if (folCov < foliageRange.min) {
      const ratio = folCov / Math.max(0.01, foliageRange.min);
      foliagePts = Math.round(ratio * 10);
      issues.push(`Not enough foliage — plant more ${animalConfig.biome} trees/plants.`);
    } else if (folCov > foliageRange.max) {
      const over = folCov - foliageRange.max;
      foliagePts = Math.max(2, 13 - Math.round(over * 35));
      issues.push(`Too many trees/foliage (${exhibit.foliageCount}) — clear some for roaming space.`);
    } else if (animalConfig.foliageCoverage.preferred.length > 0 && prefCount === 0 && exhibit.foliageCount > 0) {
      foliagePts = 10;
      issues.push('Use biome-matched preferred foliage for top suitability.');
    }
    if (exhibit.toyCount > 0) {
      foliagePts = Math.min(13, foliagePts + 2);
    } else if (allInExhibit.length > 0) {
      issues.push('Add an Enrichment Toy (Ball, Lion Rock, Hollow Log, or Jungle Gym) for Fun.');
    }
  }

  let rockPts = 7;
  const rockCov = exhibit.rockCount / totalTiles;
  if (animalConfig.tank) {
    rockPts = Math.round((exhibit.waterCleanliness / 100) * 7);
    if (exhibit.waterCleanliness < 70) {
      issues.push('Tank water is murky — add a Tank Water Filter or assign a Marine Specialist.');
    }
  } else {
    if (rockCov < rockRange.min) {
      rockPts = Math.round((rockCov / Math.max(0.01, rockRange.min)) * 5);
      issues.push('Add biome rocks/boulders to satisfy rock coverage.');
    } else if (rockCov > rockRange.max) {
      rockPts = Math.max(2, 7 - Math.round((rockCov - rockRange.max) * 28));
      issues.push('Too many rocks crowding the exhibit floor.');
    }
  }
  const foliageRockScore = foliagePts + rockPts;

  // 4. Shelter & Elevation (10 pts: 7 Shelter + 3 Elevation)
  let shelterPts = 7;
  if (animalConfig.tank) {
    shelterPts = exhibit.filterCount > 0 ? 7 : 2;
    if (exhibit.filterCount === 0) {
      issues.push('Needs a Tank Water Filter to keep water oxygenated and clean.');
    }
  } else if (animalConfig.requiresShelter) {
    const hasShelter = exhibit.shelters.length > 0;
    const overCap = hasShelter && exhibit.shelterCapacity < totalResidents;
    if (!hasShelter) {
      shelterPts = 0;
      issues.push(`Needs an accessible Shelter for ${animalConfig.name}.`);
    } else if (overCap) {
      shelterPts = 3;
      issues.push(
        `Shelter capacity exceeded (${totalResidents}/${exhibit.shelterCapacity}) — add more shelters!`,
      );
    }
  }

  let elevPts = 3;
  if (options?.avgElevation !== undefined) {
    if (options.avgElevation < animalConfig.elevation.min) {
      elevPts = 1;
      issues.push(`Raise terrain hills (wants elevation ${animalConfig.elevation.min}+).`);
    } else if (options.avgElevation > animalConfig.elevation.max) {
      elevPts = 1;
      issues.push(`Flatten terrain (prefers elevation ≤ ${animalConfig.elevation.max}).`);
    }
  }
  const shelterElevationScore = shelterPts + elevPts;

  // 5. Cleanliness & Fence Integrity (10 pts)
  let cleanFencePts = 10;
  const wasteCount = options?.wasteCount ?? 0;
  if (wasteCount > 0) {
    cleanFencePts -= Math.min(4, wasteCount * 2);
    issues.push('Uncleaned animal waste detected — assign a Zookeeper or Scientist.');
  }
  if (!exhibit.hasGate) {
    cleanFencePts -= 2;
    issues.push(
      animalConfig.tank
        ? 'Add a Ladder so Marine Specialists can tend the tank.'
        : 'Add an Exhibit Gate so staff can enter.',
    );
  }
  const fenceTooWeak = exhibit.minFenceStrength < animalConfig.minFenceStrength;
  if (animalConfig.flies && !exhibit.isAviary) {
    cleanFencePts = 0;
    issues.unshift(`${animalConfig.name} flies: it needs aviary walls all round, which bring a roof.`);
  }
  if (!exhibit.isTank && !exhibit.isAviary && exhibit.lowestFencePx < fenceHeightNeeded(animalConfig.id)) {
    issues.unshift(`Raise the fence: ${animalConfig.name} can get over it.`);
  }
  if (fenceTooWeak) {
    cleanFencePts -= 4;
    issues.push(
      `Fence is too weak (Lvl ${exhibit.minFenceStrength}, requires Lvl ${animalConfig.minFenceStrength}+)!`,
    );
  }
  if (exhibit.damagedFenceCount > 0) {
    cleanFencePts -= 2;
    issues.push('Damaged fence detected — Maintenance Worker repair needed!');
  }
  if (animalConfig.pack === 'dino' && !animalConfig.tank && animalConfig.minFenceStrength >= 5) {
    if (!exhibit.isElectrified || !exhibit.isPowered) {
      cleanFencePts = 0;
      issues.push(
        !exhibit.isElectrified
          ? `${animalConfig.name} requires a Lvl 5 Electrified Fence!`
          : 'Electrified fence power is OUT — immediate escape danger!',
      );
    }
  }
  const cleanlinessFenceScore = Math.max(0, cleanFencePts);

  let score =
    terrainScore +
    spaceHerdScore +
    foliageRockScore +
    shelterElevationScore +
    cleanlinessFenceScore;
  if (incompatible) score = Math.max(10, score - 18);
  // Good company cheers everyone up
  else if (friends.length > 0) score += 4;
  score = Math.max(0, Math.min(100, Math.round(score)));

  // Rampage / Escape Rule
  let rampageRisk = false;
  let rampageReason: string | undefined;
  if (animalConfig.pack === 'dino' && score < 50) {
    rampageRisk = true;
    rampageReason = `${animalConfig.name} is furious (Suitability ${score}% < 50%) — rampage risk!`;
  } else if (fenceTooWeak && (animalConfig.pack === 'dino' || HIGH_RISK_LAND_IDS.has(animalConfig.id))) {
    rampageRisk = true;
    rampageReason = `${animalConfig.name} can smash through Lvl ${exhibit.minFenceStrength} fencing!`;
  }

  if (issues.length === 0) {
    issues.push(`${animalConfig.name} loves this habitat!`);
  }

  return {
    score,
    terrainScore,
    spaceHerdScore,
    foliageRockScore,
    shelterElevationScore,
    cleanlinessFenceScore,
    rampageRisk,
    rampageReason,
    issues,
  };
}
