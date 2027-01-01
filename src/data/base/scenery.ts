import type { SceneryId, SceneryKind } from '../../types/entities';

export type ScenePerk = 'feeder' | 'drinker' | 'shade' | 'wallow' | 'clinic' | 'sign';

export interface SceneryConfig {
  id: SceneryId;
  name: string;
  shortName: string;
  kind: SceneryKind;
  cost: number;
  /** One or more names from BIOMES, main one first, or 'All Biomes'. */
  biome: string;
  primaryColor: string;
  accentColor: string;
  /** Numeric shelter capacity (how many animals this shelter comfortably houses) */
  capacity?: number;
  /** Tiles across the front and from front to back. One tile if left out. */
  footprint?: readonly [number, number];
  /** Lies flat on the ground: animals walk over it. */
  low?: boolean;
  /** What a care item does for the animals around it. */
  perk?: ScenePerk;
  /** Item whose place it takes when animals judge their home. */
  countsAs?: SceneryId;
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
    biome: 'Savannah / Desert',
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
    biome: 'Highland / Rainforest',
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
    biome: 'Woodland / Grassland',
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
    biome: 'Coniferous / Tundra / Highland',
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
    biome: 'Savannah / Desert / Grassland / Coniferous',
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
    biome: 'Woodland / Rainforest / Highland / Wetland',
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

  // Shelters (with classic numeric capacity)
  {
    id: 'rock_cave',
    footprint: [2, 2],
    name: 'Rock Cave Shelter',
    shortName: 'Rock Cave',
    kind: 'shelter',
    cost: 350,
    biome: 'Savannah / Rainforest / Highland',
    primaryColor: '#8d755a',
    accentColor: '#33261b',
    capacity: 4,
    description: 'Natural stone den providing shade and privacy (Capacity: 4 animals).',
  },
  {
    id: 'icy_shelter',
    footprint: [2, 2],
    name: 'Icy Rock Shelter',
    shortName: 'Ice Den',
    kind: 'shelter',
    cost: 420,
    biome: 'Tundra',
    primaryColor: '#9cc8e0',
    accentColor: '#29495e',
    capacity: 4,
    description: 'Chilled glacial cave shelter required by Polar Bears (Capacity: 4 animals).',
  },
  {
    id: 'wood_shelter',
    footprint: [2, 1],
    name: 'Wood Shelter',
    shortName: 'Wood Barn',
    kind: 'shelter',
    cost: 300,
    biome: 'All Biomes',
    primaryColor: '#9e6b3b',
    accentColor: '#52341a',
    capacity: 2,
    description: 'Classic wooden zoo shelter for Gazelles, Elephants, and Pandas (Capacity: 2 animals).',
  },

  // Enrichment Toys (satisfy Animal Fun needs & boost Happiness!)
  {
    id: 'lion_rock',
    footprint: [2, 2],
    name: 'Lion Pride Rock',
    shortName: 'Lion Rock',
    kind: 'toy',
    cost: 180,
    biome: 'Savannah',
    primaryColor: '#b58d59',
    accentColor: '#e0bf84',
    description: 'Sun-warmed perch rock for big cats & savannah animals to lounge and play.',
  },
  {
    id: 'sunken_log',
    footprint: [2, 1],
    name: 'Sunken Hollow Log',
    shortName: 'Hollow Log',
    kind: 'toy',
    cost: 140,
    biome: 'Woodland / Rainforest / Wetland',
    primaryColor: '#754e2b',
    accentColor: '#4c7d36',
    description: 'Moss-draped hollow log for tigers, bears, pandas, and dinosaurs to explore.',
  },
  {
    id: 'enrichment_ball',
    name: 'Zoo Toy Ball',
    shortName: 'Toy Ball',
    kind: 'toy',
    cost: 90,
    biome: 'All Biomes',
    primaryColor: '#e65239',
    accentColor: '#f5d24c',
    description: 'Heavy-duty play ball that keeps animals active and satisfies Fun needs.',
  },
  {
    id: 'jungle_gym',
    footprint: [2, 2],
    name: 'Timber Jungle Gym',
    shortName: 'Jungle Gym',
    kind: 'toy',
    cost: 260,
    biome: 'All Biomes',
    primaryColor: '#9c6633',
    accentColor: '#d9ae62',
    description: 'Multi-level wooden climbing frame offering high enrichment Fun for exhibits.',
  },
] as const;

export const SCENERY_MAP: Record<SceneryId, SceneryConfig> = Object.fromEntries(
  BASE_SCENERY.map((s) => [s.id, s]),
) as Record<SceneryId, SceneryConfig>;
