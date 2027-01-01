import { ALL_ANIMALS as COMPLETE_ANIMALS } from './animals';
import { BASE_BUILDINGS, BASE_STAFF, type BuildingConfig, type StaffConfig } from './base/buildings';
import { AMENITIES } from './base/amenities';
import { AVIARY_SCENERY } from './base/aviaryItems';
import { BIOME_SCENERY } from './base/biomeScenery';
import { REEF_SCENERY } from './marineMania/reefScenery';
import { MORE_SCENERY } from './base/moreScenery';
import { BASE_FENCES, type FenceConfig } from './base/fences';
import { BASE_SCENERY, type SceneryConfig } from './base/scenery';
import { type UnifiedAnimalConfig as BaseUnifiedAnimalConfig } from './dinoDigs/animals';
import { DINO_FENCES, DINO_SCENERY, DINO_STAFF } from './dinoDigs/items';
import { MARINE_BUILDINGS, MARINE_FENCES, MARINE_SCENERY, MARINE_STAFF } from './marineMania/items';
import type { AnimalId, BuildingId, FenceId, SceneryId, StaffRole } from '../types/entities';
import type { AnimalConfig, AnimalPack } from '../world/types';

export interface UnifiedAnimalConfig extends BaseUnifiedAnimalConfig {
  sourcePack: AnimalPack;
  unlockCondition: AnimalConfig['unlockCondition'];
  rawConfig: AnimalConfig;
}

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

const PREHISTORIC_MAMMALS_AND_TURTLES = new Set([
  'megatherium',
  'macrauchenia',
  'meiolania',
  'smilodon',
  'woolly_mammoth',
  'woolly_rhinoceros',
  'loch_ness_monster',
]);

/** What is left of a long first name. */
const SHORTER: Readonly<Record<string, string>> = {
  'Red-Necked': '', 'Japanese Spider': 'Spider ', 'Amazon River': 'River ', 'Spotted Eagle': 'Eagle ', 'Queen': '', 'Pygmy': 'Pygmy ',
};

function makeShortName(name: string): string {
  const cleaned = name
    .replace(/\s*\([^)]*\)/g, '')
    .replace(/^African /, '')
    .replace(/^American /, '')
    .replace(/^Common /, '')
    .replace(/^Greater /, '')
    .replace(/^Southern /, '')
    .replace(/^West Indian /, '')
    .replace(/^Atlantic /, '')
    .replace(/^Pacific /, '')
    .replace(/^Shortfin /, '')
    .replace(/^Przewalski's /, '')
    .replace(/^Thomson's /, '')
    .replace(/^(Crested|Ground|Two-Toed|Ring-Tailed|Red-Necked|Sulphur-Crested|North American|Eurasian|Long-Finned|Red-Bellied|Japanese Spider|Grey|Great White(?= Pelican)|Southern|Laughing|Amazon River|Chambered|Queen|Spotted Eagle(?= Ray)|Pygmy) /, (m) => SHORTER[m.trim()] ?? '')
    .replace(/ (Shoal|Trio)$/, '')
    .replace(/^Tyrannosaurus rex$/, 'T. rex')
    .replace(/^Loch Ness Monster$/, 'Nessie');
  return cleaned.length > 14 ? `${cleaned.slice(0, 13)}…` : cleaned;
}

function pickPaletteForAnimal(a: AnimalConfig): {
  primaryColor: string;
  secondaryColor: string;
  accentColor: string;
} {
  const id = a.id;
  if (id.includes('white_bengal') || id.includes('polar') || id.includes('yeti') || id.includes('beluga') || id.includes('unicorn') || id.includes('arctic_wolf')) {
    return { primaryColor: '#eff4f7', secondaryColor: '#c9d7e0', accentColor: '#8ba4b8' };
  }
  if (id.includes('black_leopard') || id.includes('black_bear') || id.includes('gorilla') || id.includes('chimp') || id.includes('orca')) {
    return { primaryColor: '#2c3138', secondaryColor: '#191d22', accentColor: '#e8edf2' };
  }
  if (id.includes('panda')) {
    return { primaryColor: '#f5f5f0', secondaryColor: '#1d2024', accentColor: '#3a4047' };
  }
  if (id.includes('tiger') || id.includes('orangutan') || id.includes('flamingo') || id.includes('jelly') || id.includes('kangaroo')) {
    return {
      primaryColor: id.includes('flamingo') ? '#f2859c' : id.includes('jelly') ? '#eb8f42' : '#d9782b',
      secondaryColor: id.includes('flamingo') ? '#c44b6b' : '#2b2016',
      accentColor: '#f7dec1',
    };
  }
  if (id.includes('lion') || id.includes('cheetah') || id.includes('giraffe') || id.includes('camel') || id.includes('gazelle') || id.includes('smilodon')) {
    return { primaryColor: '#d9a44a', secondaryColor: '#7a451a', accentColor: '#f3d48c' };
  }
  if (id.includes('zebra') || id.includes('okapi') || id.includes('tapir')) {
    return { primaryColor: '#e8e4da', secondaryColor: '#262422', accentColor: '#7a5234' };
  }
  if (id.includes('elephant') || id.includes('rhino') || id.includes('hippo') || id.includes('shark') || id.includes('dolphin') || id.includes('whale') || id.includes('narwhal') || id.includes('porpoise') || id.includes('swordfish') || id.includes('tuna') || id.includes('manta') || id.includes('sawfish') || id.includes('barracuda') || id.includes('manatee')) {
    const isMarine = Boolean(a.tank);
    return isMarine
      ? { primaryColor: '#5c8aa8', secondaryColor: '#325269', accentColor: '#d9eef7' }
      : { primaryColor: '#7d8287', secondaryColor: '#53575c', accentColor: '#e8e3d5' };
  }
  if (id.includes('mermaid')) {
    return { primaryColor: '#35b8a4', secondaryColor: '#f0c49a', accentColor: '#f2c94c' };
  }
  if (id.includes('octopus') || id.includes('squid')) {
    return { primaryColor: '#c94f3d', secondaryColor: '#87291c', accentColor: '#f5b39d' };
  }
  if (id.includes('croc') || id.includes('turtle') || id.includes('moray') || id.includes('komodo') || id.includes('deinosuchus') || id.includes('loch_ness')) {
    return { primaryColor: '#4c7539', secondaryColor: '#2d4a21', accentColor: '#a6c470' };
  }
  if (a.pack === 'dino') {
    if (id.includes('rex') || id.includes('spino') || id.includes('allo') || id.includes('raptor')) {
      return { primaryColor: '#6d7a36', secondaryColor: '#3b421c', accentColor: '#c79c4c' };
    }
    if (id.includes('mammoth') || id.includes('woolly') || id.includes('megatherium')) {
      return { primaryColor: '#754c2c', secondaryColor: '#4a2d17', accentColor: '#ebe0c5' };
    }
    if (id.includes('plesio')) {
      return { primaryColor: '#3f7d8c', secondaryColor: '#234c57', accentColor: '#a8dde8' };
    }
    return { primaryColor: '#8a7347', secondaryColor: '#544326', accentColor: '#d4be8a' };
  }
  if (a.biome === 'Tundra') {
    return { primaryColor: '#8d9aa6', secondaryColor: '#424c57', accentColor: '#f0f5fa' };
  }
  return { primaryColor: '#9c7246', secondaryColor: '#593d20', accentColor: '#dec399' };
}

function pickPreferredRocks(a: AnimalConfig): SceneryId[] {
  if (a.pack === 'dino' && !a.tank && a.biome !== 'Tundra') return ['volcanic_rock', 'mossy_rock'];
  if (a.biome === 'Tundra') return ['glacier_rock'];
  if (a.biome === 'Rainforest' || a.biome === 'Highland' || a.biome === 'Deciduous Forest') {
    return ['mossy_rock'];
  }
  return ['savannah_rock'];
}

function pickRequiredShelters(a: AnimalConfig): SceneryId[] {
  if (!a.requiresShelter) return [];
  if (a.pack === 'dino') return ['dino_shelter', 'rock_cave'];
  if (a.biome === 'Tundra') return ['icy_shelter', 'rock_cave'];
  if (a.biome === 'Savannah' && a.minFenceStrength >= 3) return ['rock_cave', 'wood_shelter'];
  return ['wood_shelter', 'rock_cave'];
}

function toUnifiedAnimal(a: AnimalConfig): UnifiedAnimalConfig {
  const palette = pickPaletteForAnimal(a);
  const mappedPack: 'base' | 'dinoDigs' | 'marineMania' =
    a.pack === 'dino'
      ? 'dinoDigs'
      : a.pack === 'marine' || a.id === 'mermaid'
        ? 'marineMania'
        : 'base';
  const isEggDino = a.pack === 'dino' && !a.tank && !a.liveBorn && !PREHISTORIC_MAMMALS_AND_TURTLES.has(a.id);
  const preferredFoliage = (
    a.foliageCoverage.preferred.length > 0
      ? a.foliageCoverage.preferred
      : a.tank
        ? ['coral_reef']
        : ['acacia_tree']
  ) as SceneryId[];
  const idealFoliagePerAnimal = Math.max(
    1,
    Math.round(((a.foliageCoverage.min + a.foliageCoverage.max) * 0.5) * a.spacePerAnimal),
  );
  const idealRocks = Math.max(
    1,
    Math.round(((a.rockCoverage.min + a.rockCoverage.max) * 0.5) * a.spacePerAnimal),
  );
  const isHybrid = Boolean(a.tank && ((a.terrain.sand ?? 0) > 0 || (a.terrain.snow ?? 0) > 0));

  return {
    id: a.id,
    name: a.name,
    shortName: makeShortName(a.name),
    pack: mappedPack,
    sourcePack: a.pack,
    unlockCondition: a.unlockCondition,
    rawConfig: a,
    biome: a.biome,
    cost: a.cost,
    monthlyUpkeep: Math.max(45, Math.round(a.cost * 0.095)),
    guestAppeal: a.attractiveness,
    terrainMix: a.terrain,
    minFenceStrength: a.minFenceStrength,
    minSpacePerAnimal: a.spacePerAnimal,
    idealFoliagePerAnimal,
    preferredFoliage,
    idealRocks,
    preferredRocks: pickPreferredRocks(a),
    requiredShelters: pickRequiredShelters(a),
    idealGroupMin: a.herdSize.min,
    idealGroupMax: a.herdSize.max,
    compatibleWith: a.compatibleWith,
    escapeRisk: a.minFenceStrength >= 5 ? 0.9 : a.minFenceStrength === 4 ? 0.65 : a.minFenceStrength === 3 ? 0.45 : 0.15,
    strictSuitability: a.id === 'giant_panda' || a.pack === 'secret' || a.cost >= 4000,
    hatchedFromEgg: isEggDino,
    requiresElectricFence: a.pack === 'dino' && !a.tank && !a.flies && a.minFenceStrength >= 5,
    requiresTank: Boolean(a.tank),
    requiresAviary: Boolean(a.flies),
    minWaterDepth: a.tank?.minDepth,
    trainableForShows: Boolean(a.tank?.showCapable),
    isHybrid,
    strictWaterCleanliness: a.id === 'great_white_shark' || a.id === 'giant_squid' || a.id === 'mermaid',
    primaryColor: palette.primaryColor,
    secondaryColor: palette.secondaryColor,
    accentColor: palette.accentColor,
    description: `${a.biome} species (${a.herdSize.min}–${a.herdSize.max} herd, Lvl ${a.minFenceStrength}+ barrier${a.flies ? ', Aviary' : ''}${a.tank ? `, Depth ${a.tank.minDepth}+ ${a.tank.salinity} tank${a.tank.showCapable ? ', Show Star' : ''}` : ''}).`,
  };
}

export const ALL_ANIMALS: readonly UnifiedAnimalConfig[] = COMPLETE_ANIMALS.map(toUnifiedAnimal);

export const ANIMAL_CATALOG: Record<AnimalId, UnifiedAnimalConfig> = Object.fromEntries(
  ALL_ANIMALS.map((a) => [a.id, a]),
);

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
  ...MORE_SCENERY,
  ...BIOME_SCENERY,
  ...REEF_SCENERY,
  ...AVIARY_SCENERY,
];

export const SCENERY_CATALOG: Record<SceneryId, UnifiedSceneryConfig> = Object.fromEntries(
  ALL_SCENERY.map((s) => [s.id, s]),
) as Record<SceneryId, UnifiedSceneryConfig>;

export const ALL_BUILDINGS: readonly UnifiedBuildingConfig[] = [
  ...BASE_BUILDINGS.map((b) => ({ ...b, pack: 'base' as const })),
  ...MARINE_BUILDINGS,
  ...AMENITIES,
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
