import { ANIMAL_CATALOG, FENCE_CATALOG, SCENERY_CATALOG } from '../data/catalog';
import { TERRAIN_MAP } from '../data/terrain';
import type {
  AnimalEntity,
  AnimalId,
  ExhibitInfo,
  FenceId,
  SuitabilityBreakdown,
} from '../types/entities';
import type { TerrainType } from '../types/grid';

export function evaluateSpeciesSuitability(
  speciesId: AnimalId,
  exhibit: ExhibitInfo,
  allAnimals: readonly AnimalEntity[],
): SuitabilityBreakdown {
  const cfg = ANIMAL_CATALOG[speciesId];
  const tips: string[] = [];

  const totalTiles = Math.max(1, exhibit.tiles.length);
  const exhibitAnimals = allAnimals.filter(
    (a) => a.exhibitId === exhibit.id && !a.isEscaped,
  );
  const sameSpeciesCount = exhibitAnimals.filter((a) => a.speciesId === speciesId).length;
  const countForCalc = Math.max(1, sameSpeciesCount);

  // 1. Terrain / Tank Mix Score (0..38)
  let terrainOverlap = 0;
  let dominantMissingTerrain: { name: string; deficit: number; pctNow: number; pctGoal: number } | null =
    null;
  for (const [terrainKey, idealRatio] of Object.entries(cfg.terrainMix) as [
    TerrainType,
    number,
  ][]) {
    const actualCount = exhibit.terrainCounts[terrainKey] ?? 0;
    const actualRatio = actualCount / totalTiles;
    terrainOverlap += Math.min(actualRatio, idealRatio);

    const deficit = idealRatio - actualRatio;
    if (deficit > 0.14) {
      const tName = TERRAIN_MAP[terrainKey].name;
      const pctNow = Math.round(actualRatio * 100);
      const pctGoal = Math.round(idealRatio * 100);
      if (!dominantMissingTerrain || deficit > dominantMissingTerrain.deficit) {
        dominantMissingTerrain = { name: tName, deficit, pctNow, pctGoal };
      }
      tips.push(`Add more ${tName} terrain (${pctNow}% now, wants ~${pctGoal}%).`);
    }
  }

  // Classic 2003 diagnostic: flag unwanted excess terrain ("Too much Grass terrain; add more Savannah")
  for (const [terrainKey, count] of Object.entries(exhibit.terrainCounts) as [
    TerrainType,
    number,
  ][]) {
    if (!count) continue;
    const actualRatio = count / totalTiles;
    const idealRatio = cfg.terrainMix[terrainKey] ?? 0;
    if (actualRatio - idealRatio >= 0.22) {
      const excessName = TERRAIN_MAP[terrainKey].name;
      if (dominantMissingTerrain) {
        tips.unshift(
          `Too much ${excessName} terrain; add more ${dominantMissingTerrain.name}.`,
        );
      } else {
        tips.push(`Too much ${excessName} terrain (${Math.round(actualRatio * 100)}%).`);
      }
      break;
    }
  }

  let terrainScore = Math.round(Math.min(1, terrainOverlap) * 38);

  // Marine Mania: Tank depth & water cleanliness checks
  if (cfg.requiresTank) {
    if (!exhibit.isTank) {
      terrainScore = Math.round(terrainScore * 0.3);
      tips.push(`${cfg.shortName} requires a Salt Water Tank with Tank Walls!`);
    } else if (cfg.minWaterDepth && exhibit.avgWaterDepth < cfg.minWaterDepth) {
      terrainScore = Math.max(8, terrainScore - 14);
      tips.push(
        `Deepen tank to Depth ${cfg.minWaterDepth}+ for ${cfg.shortName} (currently ${exhibit.avgWaterDepth.toFixed(0)}).`,
      );
    }

    if (cfg.isHybrid && !exhibit.isHybridTank) {
      terrainScore = Math.max(10, terrainScore - 10);
      tips.push('Paint some Sand tiles inside the tank so Sea Lions have a dry haul-out beach.');
    }
  }

  // 2. Space per animal (0..16)
  const requiredTiles = countForCalc * cfg.minSpacePerAnimal;
  const spaceRatio = Math.min(1, totalTiles / Math.max(1, requiredTiles));
  const spaceScore = Math.round(spaceRatio * 16);
  if (totalTiles < requiredTiles) {
    tips.push(`Exhibit is too crowded (${totalTiles} tiles, needs ${requiredTiles}+ for ${countForCalc}).`);
  }

  // 3. Foliage / Coral Enrichment Score (0..14)
  let foliageScore = 14;
  if (cfg.requiresTank) {
    const marineEnrich = (exhibit.foliageById.coral_reef ?? 0) + exhibit.toyCount + exhibit.hoopCount;
    const idealEnrich = Math.max(1, countForCalc);
    foliageScore = Math.round(Math.min(1, marineEnrich / idealEnrich) * 14);
    if (marineEnrich < idealEnrich) {
      tips.push('Not enough tank enrichment — add Coral Reef, Buoy Toys, or Show Hoops.');
    }
  } else {
    let preferredFoliageCount = 0;
    for (const fid of cfg.preferredFoliage) {
      preferredFoliageCount += exhibit.foliageById[fid] ?? 0;
    }
    const idealFoliage = Math.max(1, cfg.idealFoliagePerAnimal * countForCalc);
    const otherFoliage = Math.max(0, exhibit.foliageCount - preferredFoliageCount);
    const effectiveFoliage = preferredFoliageCount + otherFoliage * 0.4;
    const foliageRatio = Math.min(1, effectiveFoliage / idealFoliage);
    foliageScore = Math.round(foliageRatio * 14);
    const maxFoliage = Math.max(idealFoliage * 3, Math.floor(totalTiles * 0.42));
    if (exhibit.foliageCount > maxFoliage) {
      const excess = exhibit.foliageCount - maxFoliage;
      foliageScore = Math.max(2, foliageScore - Math.min(8, excess * 2));
      tips.push(`Too many trees/foliage (${exhibit.foliageCount}) — clear some plants for open roaming room.`);
    } else if (foliageRatio < 0.85) {
      const wantedName = SCENERY_CATALOG[cfg.preferredFoliage[0]].name;
      tips.push(`Not enough foliage — plant more ${wantedName} (${preferredFoliageCount}/${idealFoliage}).`);
    }
    if (exhibit.toyCount > 0) {
      foliageScore = Math.min(14, foliageScore + 2);
    } else if (exhibitAnimals.length > 0) {
      tips.push('Place an Enrichment Toy (Ball, Lion Rock, Hollow Log, or Jungle Gym) for extra Fun.');
    }
  }

  // 4. Shelter / Water Filter Score (0..12)
  let shelterScore = 0;
  if (cfg.requiresTank) {
    const hasFilter = exhibit.filterCount > 0;
    const cleanBonus = exhibit.waterCleanliness >= 75 ? 6 : exhibit.waterCleanliness >= 50 ? 3 : 0;
    shelterScore = (hasFilter ? 6 : 0) + cleanBonus;
    if (!hasFilter) {
      tips.push('Needs a Tank Water Filter to keep seawater sparkling clean.');
    } else if (exhibit.waterCleanliness < 70) {
      tips.push('Tank water is murky — assign a Marine Specialist or add another Water Filter.');
    }
  } else {
    const hasRequiredShelter = cfg.requiredShelters.some((s) => exhibit.shelters.includes(s));
    const hasAnyShelter = exhibit.shelters.length > 0;
    const totalResidents = Math.max(1, exhibitAnimals.length);
    const overCapacity = hasAnyShelter && exhibit.shelterCapacity < totalResidents;
    shelterScore = hasRequiredShelter ? 12 : hasAnyShelter ? 6 : 0;
    if (overCapacity) {
      shelterScore = Math.max(3, shelterScore - 4);
      tips.push(
        `Shelter capacity exceeded (${totalResidents}/${exhibit.shelterCapacity}) — add more shelters!`,
      );
    } else if (!hasRequiredShelter) {
      const wantedShelter = SCENERY_CATALOG[cfg.requiredShelters[0]].name;
      tips.push(`Needs a ${wantedShelter} shelter for shade and privacy.`);
    }
  }

  // 5. Rocks / Tank Cleanliness Bonus (0..8)
  let rockScore = 8;
  if (cfg.requiresTank) {
    rockScore = Math.round((exhibit.waterCleanliness / 100) * 8);
    if (cfg.strictWaterCleanliness && exhibit.waterCleanliness < 75) {
      rockScore = Math.max(0, rockScore - 4);
      tips.push(`${cfg.shortName} demands spotless water cleanliness (75%+).`);
    }
  } else {
    let preferredRockCount = 0;
    for (const rid of cfg.preferredRocks) {
      preferredRockCount += exhibit.rockById[rid] ?? 0;
    }
    const otherRocks = Math.max(0, exhibit.rockCount - preferredRockCount);
    const rockRatio = Math.min(
      1,
      (preferredRockCount + otherRocks * 0.45) / Math.max(1, cfg.idealRocks),
    );
    rockScore = Math.round(rockRatio * 8);
    if (rockRatio < 0.8) {
      const wantedRock = SCENERY_CATALOG[cfg.preferredRocks[0]].name;
      tips.push(`Add ${wantedRock} formations (${exhibit.rockCount}/${cfg.idealRocks}).`);
    }
  }

  // 6. Fence Strength, Electrification & Gate Score (0..6)
  let fenceScore = 6;
  if (!exhibit.hasGate) {
    fenceScore -= 2;
    tips.push(
      cfg.requiresTank
        ? 'Add a Tank Portal so Marine Specialists can feed and train.'
        : 'Add an Exhibit Gate so Zookeepers can enter and care for animals.',
    );
  }
  if (exhibit.minFenceStrength < cfg.minFenceStrength) {
    fenceScore -= 4;
    const minNeededName =
      cfg.minFenceStrength >= 5
        ? FENCE_CATALOG.electric_reinforced.name
        : cfg.minFenceStrength === 4
          ? cfg.requiresElectricFence
            ? FENCE_CATALOG.electric_medium.name
            : FENCE_CATALOG.concrete_wall.name
          : cfg.minFenceStrength === 3
            ? FENCE_CATALOG.high_chainlink.name
            : FENCE_CATALOG.wooden_post.name;
    tips.push(`Fence is too weak for ${cfg.shortName} — upgrade to ${minNeededName}.`);
  }
  if (cfg.requiresElectricFence && (!exhibit.isElectrified || !exhibit.isPowered)) {
    fenceScore = 0;
    tips.push(
      !exhibit.isElectrified
        ? `${cfg.shortName} requires an Electrified Fence!`
        : 'Fence power is OUT! High escape danger — restore power immediately!',
    );
  }
  if (exhibit.damagedFenceCount > 0) {
    fenceScore = Math.max(0, fenceScore - 2);
    tips.push('Fence is damaged — Maintenance Worker needed to repair.');
  }
  fenceScore = Math.max(0, fenceScore);

  // 7. Social Group & Compatibility Score (0..6)
  let socialScore = 6;
  const otherSpecies = new Set(
    exhibitAnimals.map((a) => a.speciesId).filter((s) => s !== speciesId),
  );
  let hasIncompatible = false;
  for (const other of otherSpecies) {
    if (!cfg.compatibleWith.includes(other)) {
      hasIncompatible = true;
    }
  }

  if (hasIncompatible) {
    socialScore = 0;
    tips.push(`${cfg.shortName} is stressed by incompatible species in this exhibit!`);
  } else if (sameSpeciesCount > 0 && sameSpeciesCount < cfg.idealGroupMin) {
    socialScore = 3;
    tips.push(`${cfg.shortName} is lonely — prefers a group of ${cfg.idealGroupMin}+.`);
  } else if (sameSpeciesCount > cfg.idealGroupMax) {
    socialScore = 2;
    tips.push(`Exhibit is too crowded with ${cfg.shortName}s (ideal max ${cfg.idealGroupMax}).`);
  }

  let rawScore =
    terrainScore +
    spaceScore +
    foliageScore +
    shelterScore +
    rockScore +
    fenceScore +
    socialScore;

  if (hasIncompatible) {
    rawScore = Math.max(10, rawScore - 22);
  }
  if (cfg.strictSuitability && (foliageScore < 10 || terrainScore < 26)) {
    rawScore = Math.round(rawScore * 0.86);
  }

  const score = Math.max(0, Math.min(100, Math.round(rawScore)));

  if (tips.length === 0) {
    tips.push(`${cfg.name} loves this habitat! Ideal conditions for happy guests.`);
  }

  return {
    score,
    terrainScore,
    foliageScore,
    rockScore,
    shelterScore,
    spaceScore,
    fenceScore,
    socialScore,
    tips: tips.slice(0, 6),
  };
}

export function getFenceStrength(fenceId: string): number {
  const cfg = FENCE_CATALOG[fenceId as FenceId];
  return cfg ? cfg.strength : 1;
}
