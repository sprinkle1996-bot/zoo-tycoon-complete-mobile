import { ANIMAL_CATALOG, FENCE_CATALOG } from '../data/catalog';
import { calculateSuitability } from '../world/ExhibitSolver';
import type {
  AnimalEntity,
  AnimalId,
  ExhibitInfo,
  FenceId,
  SuitabilityBreakdown,
} from '../types/entities';

export function evaluateSpeciesSuitability(
  speciesId: AnimalId,
  exhibit: ExhibitInfo,
  allAnimals: readonly AnimalEntity[],
): SuitabilityBreakdown {
  const cfg = ANIMAL_CATALOG[speciesId];
  if (!cfg) {
    return {
      score: 50,
      terrainScore: 18,
      foliageScore: 8,
      rockScore: 4,
      shelterScore: 6,
      spaceScore: 8,
      fenceScore: 3,
      socialScore: 3,
      tips: ['Unknown species configuration.'],
    };
  }

  const exhibitAnimals = allAnimals.filter(
    (a) => a.exhibitId === exhibit.id && !a.isEscaped,
  );

  const solved = calculateSuitability(exhibit, cfg.rawConfig, {
    animalsInExhibit: exhibitAnimals,
    // Pits count as level ground, and tanks have no hills to judge
    avgElevation: exhibit.isTank ? undefined : Math.max(0, exhibit.avgElevation),
  });

  // Map 35 / 25 / 20 / 10 / 10 solver breakdown into existing SuitabilityBreakdown fields
  const terrainScore = solved.terrainScore;
  const spaceScore = Math.round(solved.spaceHerdScore * 0.72);
  const socialScore = Math.max(0, solved.spaceHerdScore - spaceScore);
  const foliageScore = Math.round(solved.foliageRockScore * 0.65);
  const rockScore = Math.max(0, solved.foliageRockScore - foliageScore);
  const shelterScore = solved.shelterElevationScore;
  const fenceScore = solved.cleanlinessFenceScore;

  return {
    score: solved.score,
    terrainScore,
    foliageScore,
    rockScore,
    shelterScore,
    spaceScore,
    fenceScore,
    socialScore,
    tips: solved.issues.slice(0, 6),
  };
}

export function evaluateSpeciesRampageRisk(
  speciesId: AnimalId,
  exhibit: ExhibitInfo,
  allAnimals: readonly AnimalEntity[],
): { rampageRisk: boolean; reason?: string } {
  const cfg = ANIMAL_CATALOG[speciesId];
  if (!cfg) return { rampageRisk: false };
  const exhibitAnimals = allAnimals.filter(
    (a) => a.exhibitId === exhibit.id && !a.isEscaped,
  );
  const solved = calculateSuitability(exhibit, cfg.rawConfig, {
    animalsInExhibit: exhibitAnimals,
    // Pits count as level ground, and tanks have no hills to judge
    avgElevation: exhibit.isTank ? undefined : Math.max(0, exhibit.avgElevation),
  });
  return {
    rampageRisk: solved.rampageRisk,
    reason: solved.rampageReason,
  };
}

export function getFenceStrength(fenceId: string): number {
  const cfg = FENCE_CATALOG[fenceId as FenceId];
  return cfg ? cfg.strength : 1;
}
