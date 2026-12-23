import type { SceneryId, SceneryKind } from '../../types/entities';

export interface SceneryConfig {
  id: SceneryId;
  name: string;
  shortName: string;
  kind: SceneryKind;
  cost: number;
  biome: string;
  primaryColor: string;
  accentColor: string;
  description: string;
}

export const BASE_SCENERY: readonly SceneryConfig[] = [
  // Foliage
  {
    id: 'acacia_tree',
    name: 'Acacia Tree',
    shortName: 'Acacia',
    kind: 'foliage',
    cost: 60,
    biome: 'Savannah',
    primaryColor: '#5c8c38',
    accentColor: '#7b5834',
    description: 'Flat-topped savannah tree loved by Lions, Gazelles, and Elephants.',
  },
  {
    id: 'bamboo_grove',
    name: 'Bamboo Grove',
    shortName: 'Bamboo',
    kind: 'foliage',
    cost: 75,
    biome: 'Highland',
    primaryColor: '#5ea844',
    accentColor: '#98d66b',
    description: 'Tall emerald bamboo stalks essential for Giant Pandas.',
  },
  {
    id: 'rainforest_palm',
    name: 'Rainforest Palm',
    shortName: 'Palm',
    kind: 'foliage',
    cost: 65,
    biome: 'Rainforest',
    primaryColor: '#2e7d3c',
    accentColor: '#50a650',
    description: 'Lush tropical canopy frond favored by Bengal Tigers.',
  },
  {
    id: 'deciduous_oak',
    name: 'Deciduous Oak',
    shortName: 'Oak',
    kind: 'foliage',
    cost: 55,
    biome: 'Deciduous',
    primaryColor: '#4f853b',
    accentColor: '#99b844',
    description: 'Shady temperate woodland tree.',
  },
  {
    id: 'snow_pine',
    name: 'Snowy Pine',
    shortName: 'Snow Pine',
    kind: 'foliage',
    cost: 65,
    biome: 'Tundra',
    primaryColor: '#366146',
    accentColor: '#e8f3fa',
    description: 'Frost-dusted conifer for Polar Bear exhibits.',
  },

  // Rocks
  {
    id: 'savannah_rock',
    name: 'Savannah Boulder',
    shortName: 'Sav. Rock',
    kind: 'rock',
    cost: 45,
    biome: 'Savannah',
    primaryColor: '#a6875c',
    accentColor: '#cbb082',
    description: 'Sun-warmed sandstone formation for lions and plains wildlife.',
  },
  {
    id: 'mossy_rock',
    name: 'Mossy Rock',
    shortName: 'Moss Rock',
    kind: 'rock',
    cost: 50,
    biome: 'Rainforest / Highland',
    primaryColor: '#7c8279',
    accentColor: '#588c47',
    description: 'Damp mossy boulders for Bengal Tigers and Giant Pandas.',
  },
  {
    id: 'glacier_rock',
    name: 'Glacier Ice Rock',
    shortName: 'Ice Rock',
    kind: 'rock',
    cost: 60,
    biome: 'Tundra',
    primaryColor: '#a6d2e8',
    accentColor: '#eef8ff',
    description: 'Crystalline glacial rock loved by Polar Bears.',
  },

  // Shelters
  {
    id: 'rock_cave',
    name: 'Rock Cave Shelter',
    shortName: 'Rock Cave',
    kind: 'shelter',
    cost: 350,
    biome: 'Savannah / Jungle',
    primaryColor: '#8d755a',
    accentColor: '#33261b',
    description: 'Natural stone den providing shade and privacy for Lions & Tigers.',
  },
  {
    id: 'icy_shelter',
    name: 'Icy Rock Shelter',
    shortName: 'Ice Den',
    kind: 'shelter',
    cost: 420,
    biome: 'Tundra',
    primaryColor: '#9cc8e0',
    accentColor: '#29495e',
    description: 'Chilled glacial cave shelter required by Polar Bears.',
  },
  {
    id: 'wood_shelter',
    name: 'Timber Barn Shelter',
    shortName: 'Wood Barn',
    kind: 'shelter',
    cost: 300,
    biome: 'All Biomes',
    primaryColor: '#9e6b3b',
    accentColor: '#52341a',
    description: 'Classic wooden zoo shelter for Gazelles, Elephants, and Pandas.',
  },
] as const;

export const SCENERY_MAP: Record<SceneryId, SceneryConfig> = Object.fromEntries(
  BASE_SCENERY.map((s) => [s.id, s]),
) as Record<SceneryId, SceneryConfig>;
