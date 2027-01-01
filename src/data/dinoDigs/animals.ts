import type { AnimalId, DinoAnimalId, SceneryId } from '../../types/entities';
import type { TerrainType } from '../../types/grid';

export interface UnifiedAnimalConfig {
  id: AnimalId;
  name: string;
  shortName: string;
  pack: 'base' | 'dinoDigs' | 'marineMania';
  biome: string;
  cost: number;
  monthlyUpkeep: number;
  guestAppeal: number;
  terrainMix: Partial<Record<TerrainType, number>>;
  minFenceStrength: number;
  requiresElectricFence?: boolean;
  requiresTank?: boolean;
  /** Flies, so it needs an enclosure with a roof. */
  requiresAviary?: boolean;
  isHybrid?: boolean;
  minWaterDepth?: number;
  strictWaterCleanliness?: boolean;
  hatchedFromEgg?: boolean;
  trainableForShows?: boolean;
  minSpacePerAnimal: number;
  idealFoliagePerAnimal: number;
  preferredFoliage: SceneryId[];
  idealRocks: number;
  preferredRocks: SceneryId[];
  requiredShelters: SceneryId[];
  idealGroupMin: number;
  idealGroupMax: number;
  compatibleWith: AnimalId[];
  escapeRisk: number;
  strictSuitability?: boolean;
  primaryColor: string;
  secondaryColor: string;
  accentColor: string;
  description: string;
}

export const DINO_ANIMALS: readonly (UnifiedAnimalConfig & { id: DinoAnimalId })[] = [
  {
    id: 'tyrannosaurus_rex',
    name: 'Tyrannosaurus rex',
    shortName: 'T. rex',
    pack: 'dinoDigs',
    biome: 'Rainforest / Coniferous',
    cost: 4200,
    monthlyUpkeep: 340,
    guestAppeal: 100,
    terrainMix: { rainforest: 0.55, coniferous: 0.35, fresh_water: 0.1 },
    minFenceStrength: 5,
    requiresElectricFence: true,
    hatchedFromEgg: true,
    minSpacePerAnimal: 16,
    idealFoliagePerAnimal: 2,
    preferredFoliage: ['monkey_puzzle', 'prehistoric_fern'],
    idealRocks: 2,
    preferredRocks: ['volcanic_rock'],
    requiredShelters: ['dino_shelter'],
    idealGroupMin: 1,
    idealGroupMax: 2,
    compatibleWith: [],
    escapeRisk: 0.92,
    primaryColor: '#5c7c3e',
    secondaryColor: '#364d24',
    accentColor: '#e7d586',
    description:
      'Apex Cretaceous predator hatched from an egg by a Scientist. Needs Electrified Reinforced fencing!',
  },
  {
    id: 'triceratops',
    name: 'Triceratops',
    shortName: 'Triceratops',
    pack: 'dinoDigs',
    biome: 'Savannah / Deciduous',
    cost: 2600,
    monthlyUpkeep: 210,
    guestAppeal: 88,
    terrainMix: { savannah: 0.5, deciduous: 0.4, fresh_water: 0.1 },
    minFenceStrength: 4,
    requiresElectricFence: true,
    hatchedFromEgg: true,
    minSpacePerAnimal: 13,
    idealFoliagePerAnimal: 3,
    preferredFoliage: ['prehistoric_fern', 'cycad_palm'],
    idealRocks: 2,
    preferredRocks: ['volcanic_rock', 'savannah_rock'],
    requiredShelters: ['dino_shelter'],
    idealGroupMin: 2,
    idealGroupMax: 5,
    compatibleWith: [],
    escapeRisk: 0.45,
    primaryColor: '#8f7d52',
    secondaryColor: '#665736',
    accentColor: '#efe4c4',
    description:
      'Three-horned Cretaceous herbivore; thrives in herds surrounded by prehistoric ferns and cycads.',
  },
  {
    id: 'velociraptor',
    name: 'Velociraptor',
    shortName: 'Raptor',
    pack: 'dinoDigs',
    biome: 'Rainforest',
    cost: 3100,
    monthlyUpkeep: 240,
    guestAppeal: 95,
    terrainMix: { rainforest: 0.75, dirt: 0.15, fresh_water: 0.1 },
    minFenceStrength: 5,
    requiresElectricFence: true,
    hatchedFromEgg: true,
    minSpacePerAnimal: 11,
    idealFoliagePerAnimal: 3,
    preferredFoliage: ['prehistoric_fern', 'cycad_palm'],
    idealRocks: 2,
    preferredRocks: ['volcanic_rock'],
    requiredShelters: ['dino_shelter'],
    idealGroupMin: 2,
    idealGroupMax: 6,
    compatibleWith: [],
    escapeRisk: 0.95,
    primaryColor: '#b56e35',
    secondaryColor: '#5c3114',
    accentColor: '#f2c179',
    description:
      'Agile pack hunter with extreme escape risk — requires tall Electrified Reinforced fences!',
  },
  {
    id: 'woolly_mammoth',
    name: 'Woolly Mammoth',
    shortName: 'Mammoth',
    pack: 'dinoDigs',
    biome: 'Snow / Coniferous',
    cost: 2900,
    monthlyUpkeep: 230,
    guestAppeal: 92,
    terrainMix: { snow: 0.55, coniferous: 0.35, fresh_water: 0.1 },
    minFenceStrength: 4,
    hatchedFromEgg: false,
    minSpacePerAnimal: 15,
    idealFoliagePerAnimal: 2,
    preferredFoliage: ['snow_pine', 'monkey_puzzle'],
    idealRocks: 2,
    preferredRocks: ['glacier_rock'],
    requiredShelters: ['icy_shelter', 'dino_shelter'],
    idealGroupMin: 2,
    idealGroupMax: 5,
    compatibleWith: [],
    escapeRisk: 0.4,
    primaryColor: '#7a5234',
    secondaryColor: '#4c301c',
    accentColor: '#f5ecd4',
    description:
      'Ice Age giant needing concrete or electrified fencing, glacial rocks, and snowy pines.',
  },
] as const;
