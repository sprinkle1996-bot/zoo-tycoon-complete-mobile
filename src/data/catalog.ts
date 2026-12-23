import { BASE_ANIMALS } from './base/animals';
import { BASE_BUILDINGS, BASE_STAFF, type BuildingConfig, type StaffConfig } from './base/buildings';
import { BASE_FENCES, type FenceConfig } from './base/fences';
import { BASE_SCENERY, type SceneryConfig } from './base/scenery';
import { DINO_ANIMALS, type UnifiedAnimalConfig } from './dinoDigs/animals';
import { DINO_FENCES, DINO_SCENERY, DINO_STAFF } from './dinoDigs/items';
import { MARINE_ANIMALS } from './marineMania/animals';
import { MARINE_BUILDINGS, MARINE_FENCES, MARINE_SCENERY, MARINE_STAFF } from './marineMania/items';
import type { AnimalId, BuildingId, FenceId, SceneryId, StaffRole } from '../types/entities';

export interface UnifiedFenceConfig extends FenceConfig {
  pack: 'base' | 'dinoDigs' | 'marineMania';
  isElectrified?: boolean;
  isTankWall?: boolean;
}

export interface UnifiedSceneryConfig extends SceneryConfig {
  pack: 'base' | 'dinoDigs' | 'marineMania';
}

export interface UnifiedBuildingConfig extends BuildingConfig {
  pack: 'base' | 'dinoDigs' | 'marineMania';
}

export interface UnifiedStaffConfig extends StaffConfig {
  pack: 'base' | 'dinoDigs' | 'marineMania';
}

export const ALL_ANIMALS: readonly UnifiedAnimalConfig[] = [
  ...BASE_ANIMALS.map((a) => ({ ...a })),
  ...DINO_ANIMALS,
  ...MARINE_ANIMALS,
];

export const ANIMAL_CATALOG: Record<AnimalId, UnifiedAnimalConfig> = Object.fromEntries(
  ALL_ANIMALS.map((a) => [a.id, a]),
) as Record<AnimalId, UnifiedAnimalConfig>;

export const ALL_FENCES: readonly UnifiedFenceConfig[] = [
  ...BASE_FENCES.map((f) => ({ ...f, pack: 'base' as const })),
  ...DINO_FENCES,
  ...MARINE_FENCES,
];

export const FENCE_CATALOG: Record<FenceId, UnifiedFenceConfig> = Object.fromEntries(
  ALL_FENCES.map((f) => [f.id, f]),
) as Record<FenceId, UnifiedFenceConfig>;

export const ALL_SCENERY: readonly UnifiedSceneryConfig[] = [
  ...BASE_SCENERY.map((s) => ({ ...s, pack: 'base' as const })),
  ...DINO_SCENERY,
  ...MARINE_SCENERY,
];

export const SCENERY_CATALOG: Record<SceneryId, UnifiedSceneryConfig> = Object.fromEntries(
  ALL_SCENERY.map((s) => [s.id, s]),
) as Record<SceneryId, UnifiedSceneryConfig>;

export const ALL_BUILDINGS: readonly UnifiedBuildingConfig[] = [
  ...BASE_BUILDINGS.map((b) => ({ ...b, pack: 'base' as const })),
  ...MARINE_BUILDINGS,
];

export const BUILDING_CATALOG: Record<BuildingId, UnifiedBuildingConfig> = Object.fromEntries(
  ALL_BUILDINGS.map((b) => [b.id, b]),
) as Record<BuildingId, UnifiedBuildingConfig>;

export const ALL_STAFF: readonly UnifiedStaffConfig[] = [
  ...BASE_STAFF.map((s) => ({ ...s, pack: 'base' as const })),
  ...DINO_STAFF,
  ...MARINE_STAFF,
];

export const STAFF_CATALOG: Record<StaffRole, UnifiedStaffConfig> = Object.fromEntries(
  ALL_STAFF.map((s) => [s.role, s]),
) as Record<StaffRole, UnifiedStaffConfig>;
