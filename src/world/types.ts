import type { TerrainType } from '../types/grid';

export type AnimalPack = 'base' | 'bonus' | 'dino' | 'marine' | 'secret' | 'world' | 'sky';

export type AnimalUnlockCondition =
  | 'beginning'
  | '3_months'
  | '6_months'
  | '9_months'
  | '12_months'
  | 'research'
  | 'secret';

export type AnimalBiome =
  | 'Savannah'
  | 'Rainforest'
  | 'Highland'
  | 'Coniferous Forest'
  | 'Deciduous Forest'
  | 'Tundra'
  | 'Desert'
  | 'Grassland'
  | 'Aquatic';

export interface AnimalTankConfig {
  minDepth: number;
  salinity: 'fresh' | 'salt' | 'brackish';
  showCapable: boolean;
}

export interface AnimalConfig {
  id: string;
  name: string;
  pack: AnimalPack;
  cost: number;
  biome: AnimalBiome;
  spacePerAnimal: number;
  herdSize: {
    min: number;
    max: number;
  };
  terrain: Partial<Record<TerrainType, number>>;
  foliageCoverage: {
    min: number;
    max: number;
    preferred: string[];
  };
  rockCoverage: {
    min: number;
    max: number;
  };
  elevation: {
    min: number;
    max: number;
  };
  minFenceStrength: 1 | 2 | 3 | 4 | 5;
  requiresShelter: boolean;
  compatibleWith: string[];
  attractiveness: number;
  unlockCondition: AnimalUnlockCondition;
  tank?: AnimalTankConfig;
  /** Takes to the air: only an aviary with a roof holds it. */
  flies?: true;
  /** Prehistoric, but doesn't hatch from an egg. */
  liveBorn?: true;
}
