import type { PathType, TerrainType } from './grid';

export type ExpansionPack = 'base' | 'dinoDigs' | 'marineMania';

export interface TerrainConfig {
  id: TerrainType;
  name: string;
  shortName: string;
  cost: number;
  category: 'grass' | 'earth' | 'forest' | 'cold' | 'water' | 'urban';
  /** The classic ground it is to animals. They like a meadow as much as plain grass. */
  countsAs?: TerrainType;
  isWater: boolean;
  salinity: 'none' | 'fresh' | 'salt';
  walkableForGuests: boolean;
  baseColor: string;
  lightColor: string;
  darkColor: string;
  accentColor: string;
  cliffLeft: string;
  cliffRight: string;
  description: string;
  favoredBy: string;
}

export interface PathConfig {
  id: PathType;
  name: string;
  shortName: string;
  cost: number;
  appealBonus: number;
  group: 'stone' | 'natural' | 'fun' | 'bridge';
  /** Crosses open water, with these colours for posts, beam and handrail. */
  bridge?: { post: string; beam: string; rail: string };
  baseColor: string;
  edgeColor: string;
  accentColor: string;
  description: string;
}

/** Forward-compatible interfaces for Phase 2 & Phase 3 data-driven registries */
export interface AnimalConfig {
  id: string;
  name: string;
  pack: ExpansionPack;
  cost: number;
  monthlyUpkeep: number;
  biome: string;
  terrainPreferences: Partial<Record<TerrainType, number>>;
  minSpacePerAnimal: number;
  minWaterDepth?: number;
  isAquatic?: boolean;
  isHybrid?: boolean;
  hatchedFromEgg?: boolean;
  trainableForShows?: boolean;
  escapeRisk: number;
  guestAppeal: number;
  compatibleWith: string[];
  description: string;
}

export interface ScenarioConfig {
  id: string;
  title: string;
  pack: 'freeform' | ExpansionPack;
  difficulty: 'Beginner' | 'Intermediate' | 'Advanced' | 'Sandbox';
  mapWidth: number;
  mapHeight: number;
  startingCash: number;
  monthLimit: number | null;
  description: string;
}
