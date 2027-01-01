import type { SceneryConfig } from './base/scenery';

export type BiomeId =
  | 'Savannah'
  | 'Rainforest'
  | 'Woodland'
  | 'Coniferous'
  | 'Highland'
  | 'Tundra'
  | 'Desert'
  | 'Grassland'
  | 'Wetland'
  | 'Prehistoric'
  | 'Marine';

export interface BiomeInfo {
  id: BiomeId;
  /** Ground it is usually laid on, for a colour swatch. */
  color: string;
  pack: 'base' | 'dinoDigs' | 'marineMania';
}

/** Every exhibit item belongs to one or more of these, or to all of them. */
export const BIOMES: readonly BiomeInfo[] = [
  { id: 'Savannah', color: '#d2a94e', pack: 'base' },
  { id: 'Rainforest', color: '#2f7a35', pack: 'base' },
  { id: 'Woodland', color: '#7fa63a', pack: 'base' },
  { id: 'Coniferous', color: '#3d6b50', pack: 'base' },
  { id: 'Highland', color: '#8b929a', pack: 'base' },
  { id: 'Tundra', color: '#dceef6', pack: 'base' },
  { id: 'Desert', color: '#e2b878', pack: 'base' },
  { id: 'Grassland', color: '#a9c552', pack: 'base' },
  { id: 'Wetland', color: '#4f8f86', pack: 'base' },
  { id: 'Prehistoric', color: '#8a5a3c', pack: 'dinoDigs' },
  { id: 'Marine', color: '#2f8fc0', pack: 'marineMania' },
];

/** Biomes an item belongs to, main one first. Empty for items that suit them all. */
export function biomesOf(item: Pick<SceneryConfig, 'biome'>): BiomeId[] {
  return item.biome === 'All Biomes' ? [] : (item.biome.split(' / ') as BiomeId[]);
}

/** Which of these an animal comes from. */
export function biomeOfAnimal(animal: { pack: string; biome: string; requiresTank?: boolean }): BiomeId {
  if (animal.requiresTank) return 'Marine';
  if (animal.pack === 'dinoDigs') return 'Prehistoric';
  const b = animal.biome;
  if (/Deciduous|Woodland/.test(b)) return 'Woodland';
  if (/Coniferous/.test(b)) return 'Coniferous';
  if (/Tundra|Snow/.test(b)) return 'Tundra';
  if (/Aquatic|Wetland/.test(b)) return 'Wetland';
  return BIOMES.find((x) => b.includes(x.id))?.id ?? 'Savannah';
}
