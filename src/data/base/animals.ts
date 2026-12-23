import type { BaseAnimalId, SceneryId } from '../../types/entities';
import type { TerrainType } from '../../types/grid';
import type { ExpansionPack } from '../../types/registry';

export interface BaseAnimalConfig {
  id: BaseAnimalId;
  name: string;
  shortName: string;
  pack: ExpansionPack;
  biome: string;
  cost: number;
  monthlyUpkeep: number;
  guestAppeal: number;
  /** Target terrain composition summing to ~1.0 */
  terrainMix: Partial<Record<TerrainType, number>>;
  /** Minimum fence strength required (1=low, 2=wood/glass, 3=high, 4=concrete/reinforced) */
  minFenceStrength: number;
  minSpacePerAnimal: number;
  /** Ideal foliage count per animal */
  idealFoliagePerAnimal: number;
  preferredFoliage: SceneryId[];
  /** Ideal rock count per exhibit */
  idealRocks: number;
  preferredRocks: SceneryId[];
  requiredShelters: SceneryId[];
  idealGroupMin: number;
  idealGroupMax: number;
  compatibleWith: BaseAnimalId[];
  escapeRisk: number; // 0..1
  strictSuitability?: boolean;
  primaryColor: string;
  secondaryColor: string;
  accentColor: string;
  description: string;
}

export const BASE_ANIMALS: readonly BaseAnimalConfig[] = [
  {
    id: 'african_lion',
    name: 'African Lion',
    shortName: 'Lion',
    pack: 'base',
    biome: 'Savannah',
    cost: 1200,
    monthlyUpkeep: 140,
    guestAppeal: 84,
    terrainMix: { savannah: 0.8, dirt: 0.1, fresh_water: 0.1 },
    minFenceStrength: 3,
    minSpacePerAnimal: 10,
    idealFoliagePerAnimal: 1,
    preferredFoliage: ['acacia_tree'],
    idealRocks: 2,
    preferredRocks: ['savannah_rock'],
    requiredShelters: ['rock_cave'],
    idealGroupMin: 2,
    idealGroupMax: 5,
    compatibleWith: [],
    escapeRisk: 0.65,
    primaryColor: '#d9a44a',
    secondaryColor: '#7a451a',
    accentColor: '#f3d48c',
    description: 'King of the savannah; thrives in social prides with a rock cave shelter.',
  },
  {
    id: 'thomsons_gazelle',
    name: "Thomson's Gazelle",
    shortName: 'Gazelle',
    pack: 'base',
    biome: 'Savannah',
    cost: 550,
    monthlyUpkeep: 65,
    guestAppeal: 58,
    terrainMix: { savannah: 0.9, fresh_water: 0.1 },
    minFenceStrength: 1,
    minSpacePerAnimal: 8,
    idealFoliagePerAnimal: 1,
    preferredFoliage: ['acacia_tree'],
    idealRocks: 1,
    preferredRocks: ['savannah_rock'],
    requiredShelters: ['wood_shelter'],
    idealGroupMin: 3,
    idealGroupMax: 8,
    compatibleWith: ['african_elephant'],
    escapeRisk: 0.15,
    primaryColor: '#c99352',
    secondaryColor: '#f5efe2',
    accentColor: '#3a291a',
    description: 'Graceful herd grazer compatible with African Elephants.',
  },
  {
    id: 'african_elephant',
    name: 'African Elephant',
    shortName: 'Elephant',
    pack: 'base',
    biome: 'Savannah',
    cost: 2200,
    monthlyUpkeep: 210,
    guestAppeal: 94,
    terrainMix: { savannah: 0.75, dirt: 0.15, fresh_water: 0.1 },
    minFenceStrength: 4,
    minSpacePerAnimal: 16,
    idealFoliagePerAnimal: 2,
    preferredFoliage: ['acacia_tree'],
    idealRocks: 1,
    preferredRocks: ['savannah_rock'],
    requiredShelters: ['wood_shelter'],
    idealGroupMin: 2,
    idealGroupMax: 5,
    compatibleWith: ['thomsons_gazelle'],
    escapeRisk: 0.5,
    primaryColor: '#8d9299',
    secondaryColor: '#676c73',
    accentColor: '#f2ead8',
    description: 'Massive crowd favorite needing wide savannah space and strong concrete fencing.',
  },
  {
    id: 'bengal_tiger',
    name: 'Bengal Tiger',
    shortName: 'Tiger',
    pack: 'base',
    biome: 'Rainforest',
    cost: 1600,
    monthlyUpkeep: 160,
    guestAppeal: 90,
    terrainMix: { rainforest: 0.7, fresh_water: 0.2, grass: 0.1 },
    minFenceStrength: 3,
    minSpacePerAnimal: 12,
    idealFoliagePerAnimal: 3,
    preferredFoliage: ['rainforest_palm', 'bamboo_grove'],
    idealRocks: 2,
    preferredRocks: ['mossy_rock'],
    requiredShelters: ['rock_cave'],
    idealGroupMin: 1,
    idealGroupMax: 2,
    compatibleWith: [],
    escapeRisk: 0.75,
    primaryColor: '#e27c28',
    secondaryColor: '#251a12',
    accentColor: '#fbf2e2',
    description: 'Solitary or paired apex predator craving dense rainforest cover and pools.',
  },
  {
    id: 'polar_bear',
    name: 'Polar Bear',
    shortName: 'Polar Bear',
    pack: 'base',
    biome: 'Tundra / Snow',
    cost: 1850,
    monthlyUpkeep: 185,
    guestAppeal: 92,
    terrainMix: { snow: 0.6, fresh_water: 0.3, concrete: 0.1 },
    minFenceStrength: 3,
    minSpacePerAnimal: 13,
    idealFoliagePerAnimal: 1,
    preferredFoliage: ['snow_pine'],
    idealRocks: 2,
    preferredRocks: ['glacier_rock'],
    requiredShelters: ['icy_shelter'],
    idealGroupMin: 1,
    idealGroupMax: 3,
    compatibleWith: [],
    escapeRisk: 0.55,
    primaryColor: '#f1f6fa',
    secondaryColor: '#c9d9e6',
    accentColor: '#2b333b',
    description: 'Arctic swimmer requiring snowpack, deep freshwater pools, and an icy rock shelter.',
  },
  {
    id: 'giant_panda',
    name: 'Giant Panda',
    shortName: 'Panda',
    pack: 'base',
    biome: 'Highland / Deciduous',
    cost: 2600,
    monthlyUpkeep: 220,
    guestAppeal: 98,
    terrainMix: { deciduous: 0.6, grass: 0.3, fresh_water: 0.1 },
    minFenceStrength: 2,
    minSpacePerAnimal: 11,
    idealFoliagePerAnimal: 4,
    preferredFoliage: ['bamboo_grove', 'deciduous_oak'],
    idealRocks: 2,
    preferredRocks: ['mossy_rock'],
    requiredShelters: ['wood_shelter', 'rock_cave'],
    idealGroupMin: 1,
    idealGroupMax: 3,
    compatibleWith: [],
    escapeRisk: 0.1,
    strictSuitability: true,
    primaryColor: '#fafaf7',
    secondaryColor: '#1f2326',
    accentColor: '#5fa84e',
    description: 'Beloved star attraction with a strict suitability curve and heavy bamboo needs.',
  },
] as const;

export const BASE_ANIMAL_MAP: Record<BaseAnimalId, BaseAnimalConfig> = Object.fromEntries(
  BASE_ANIMALS.map((a) => [a.id, a]),
) as Record<BaseAnimalId, BaseAnimalConfig>;
