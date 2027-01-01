import type { AnimalConfig } from '../../world/types';
import baseJson from './base.json';
import bonusJson from './bonus.json';
import dinoJson from './dino.json';
import marineJson from './marine.json';
import { WILDLIFE } from './wildlife';

const BASE_LIST = baseJson as AnimalConfig[];
const BONUS_AND_SECRET_LIST = bonusJson as AnimalConfig[];
const DINO_LIST = dinoJson as AnimalConfig[];
const MARINE_LIST = marineJson as AnimalConfig[];

export const ALL_ANIMALS: AnimalConfig[] = [
  ...BASE_LIST,
  ...BONUS_AND_SECRET_LIST,
  ...DINO_LIST,
  ...MARINE_LIST,
  ...WILDLIFE,
];

export const ANIMALS_BY_PACK: Record<AnimalConfig['pack'], AnimalConfig[]> = {
  base: ALL_ANIMALS.filter((a) => a.pack === 'base'),
  bonus: ALL_ANIMALS.filter((a) => a.pack === 'bonus'),
  dino: ALL_ANIMALS.filter((a) => a.pack === 'dino'),
  marine: ALL_ANIMALS.filter((a) => a.pack === 'marine'),
  secret: ALL_ANIMALS.filter((a) => a.pack === 'secret'),
  world: ALL_ANIMALS.filter((a) => a.pack === 'world'),
  sky: ALL_ANIMALS.filter((a) => a.pack === 'sky'),
};

const ANIMAL_BY_ID = new Map<string, AnimalConfig>();
for (const animal of ALL_ANIMALS) {
  if (ANIMAL_BY_ID.has(animal.id)) {
    throw new Error(`Duplicate animal id in Complete Collection roster: ${animal.id}`);
  }
  ANIMAL_BY_ID.set(animal.id, animal);
}

// Friendship goes both ways
for (const animal of WILDLIFE) {
  for (const id of animal.compatibleWith) {
    const friend = ANIMAL_BY_ID.get(id);
    if (friend && !friend.compatibleWith.includes(animal.id)) friend.compatibleWith.push(animal.id);
  }
}

export function getAnimalById(id: string): AnimalConfig | undefined {
  return ANIMAL_BY_ID.get(id);
}
