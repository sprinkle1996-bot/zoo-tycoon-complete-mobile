import { BREEDING_VALUES, type BreedingRow } from '../data/breeding';
import { ANIMAL_CATALOG } from '../data/catalog';
import type { AnimalEntity, AnimalId, ExhibitInfo } from '../types/entities';

/** Days that go by in a second at normal speed. */
export const DAYS_PER_SECOND = 0.55;
/** The original counts in ticks of a second, and its days last twelve of them. */
const TICKS_PER_DAY = 12;
export const ticksToSeconds = (ticks: number): number => ticks / TICKS_PER_DAY / DAYS_PER_SECOND;
/** Animals look into having young every ten ticks. */
const CHECK_SECONDS = ticksToSeconds(10);
/** Checks that a faithful animal mourns before it takes another mate. */
const MOURNING = 3;

/** Kinds the 2001 game didn't have. Rare and costly ones are choosier and take longer, flocks have two young at a time. */
const worked = new Map<AnimalId, BreedingRow>();
function workOut(id: AnimalId): BreedingRow {
  const cfg = ANIMAL_CATALOG[id];
  if (!cfg) return [2, 1800, 1, 95, 0, 10, 70];
  const herd = cfg.idealGroupMax;
  const slow = cfg.minSpacePerAnimal >= 13;
  return [cfg.cost >= 4500 ? 1 : 2, slow || cfg.requiresAviary || herd >= 20 ? 3240 : 1800, herd >= 10 ? 2 : 1, slow ? 96 : herd >= 10 ? 91 : 95, cfg.requiresAviary && herd <= 8 ? 1 : 0, Math.max(3, herd), cfg.guestAppeal >= 95 ? 80 : 70];
}
export function breedingOf(id: AnimalId): BreedingRow {
  const known = BREEDING_VALUES[id] ?? worked.get(id);
  if (known) return known;
  const row = workOut(id);
  worked.set(id, row);
  return row;
}

/** Reptiles that lay eggs, besides the dinosaurs. Their eggs are a zookeeper's job. */
const REPTILES: ReadonlySet<string> = new Set(['komodo_dragon', 'saltwater_crocodile', 'american_alligator', 'gharial', 'king_cobra', 'aldabra_giant_tortoise']);
export const laysEggs = (id: AnimalId): boolean => Boolean(ANIMAL_CATALOG[id]?.hatchedFromEgg) || REPTILES.has(id);

/** What the world pays for the first one ever born in the zoo. */
export const FIRST_BIRTH_GRANTS: Readonly<Partial<Record<AnimalId, number>>> = {
  okapi: 10000,
  snow_leopard: 10000,
  lowland_gorilla: 10000,
  white_bengal_tiger: 10000,
  black_leopard: 10000,
  great_white_shark: 25000,
  giant_panda: 50000,
  ground_pangolin: 10000,
  gharial: 10000,
  hyacinth_macaw: 10000,
  coelacanth: 25000,
  blue_whale: 50000,
};

/**
 * The original asks for 90 to 99 on a meter that fills up when an animal wants for nothing. Here the meter is an
 * average of all needs and settles lower, so the same order of fussiness is laid over 72 to 80.
 */
const moodNeeded = (row: BreedingRow, encouraged: boolean): number => 72 + (row[3] - 90) * 0.9 - (encouraged ? 6 : 0);

const isAdult = (a: AnimalEntity) => !a.isBaby && !a.isEgg && !a.isEscaped;
const related = (a: AnimalEntity, b: AnimalEntity) => a.fatherId === b.id || a.motherId === b.id || b.fatherId === a.id || b.motherId === a.id;

/** Too many of a kind, or too little ground for them: nobody is in the mood. */
function isCrowded(id: AnimalId, ex: ExhibitInfo, count: number): boolean {
  const room = Math.floor(ex.tiles.length / Math.max(4, ANIMAL_CATALOG[id]?.minSpacePerAnimal ?? 4));
  return count > Math.max(2, breedingOf(id)[5]) || count > Math.max(2, room);
}

const kinHere = (a: AnimalEntity, animals: readonly AnimalEntity[]) => animals.filter((b) => b.exhibitId === a.exhibitId && b.speciesId === a.speciesId && !b.isEscaped);

function takeMate(a: AnimalEntity, here: readonly AnimalEntity[]): AnimalEntity | null {
  const free = here.filter((b) => b !== a && isAdult(b) && b.sex !== a.sex && !b.mateId && !related(a, b));
  const mate = free[Math.floor(Math.random() * free.length)];
  if (!mate) return null;
  a.mateId = mate.id;
  mate.mateId = a.id;
  return mate;
}

function contentEnough(a: AnimalEntity, ex: ExhibitInfo): boolean {
  const row = breedingOf(a.speciesId);
  return a.happiness >= moodNeeded(row, ex.care.breeding === 2) && a.suitability >= Math.min(80, row[6]) - (ex.care.breeding === 2 ? 8 : 0);
}

/**
 * The mate and birth checks of one animal. Returns the number of young when a litter arrives.
 * As in the original there is no pregnancy to watch: a contented male with a mate has a small chance of young at every
 * check, and after a litter he rests for months.
 */
export function breed(a: AnimalEntity, ex: ExhibitInfo, animals: readonly AnimalEntity[], dt: number): number {
  a.breedCooldown = Math.max(0, a.breedCooldown - dt);
  a.breedCheck = (a.breedCheck ?? Math.random() * CHECK_SECONDS) - dt;
  if (a.breedCheck > 0) return 0;
  a.breedCheck += CHECK_SECONDS;
  if (!isAdult(a)) return 0;

  const [chance, interval, young, , faithful] = breedingOf(a.speciesId);
  const here = kinHere(a, animals);
  let mate = a.mateId ? here.find((b) => b.id === a.mateId) : undefined;
  if (a.mateId && !mate) {
    // Gone for good, or moved elsewhere
    a.mateId = undefined;
    if (faithful) {
      a.mourning = MOURNING;
      a.happiness = Math.max(0, a.happiness - 15);
    }
  }
  if (a.mourning) {
    a.mourning--;
    return 0;
  }
  mate ??= takeMate(a, here) ?? undefined;
  if (!mate || a.sex !== 'M' || a.breedCooldown > 0 || ex.care.breeding === 0) return 0;
  if (!contentEnough(a, ex) || isCrowded(a.speciesId, ex, here.length)) return 0;
  if (Math.random() * 100 >= chance * (ex.care.breeding === 2 ? 2 : 1)) return 0;
  a.breedCooldown = ticksToSeconds(interval);
  return young;
}

/** Where an animal stands with having young, in a few words. */
export function breedingNote(a: AnimalEntity, ex: ExhibitInfo | null, animals: readonly AnimalEntity[]): string {
  if (a.isBaby) return 'Too young to have babies';
  if (!ex) return 'Needs an exhibit first';
  if (ex.care.breeding === 0) return 'Breeding is off here';
  const here = kinHere(a, animals);
  const mate = here.find((b) => b.id === a.mateId);
  if (!mate) return here.some((b) => b.sex !== a.sex && isAdult(b) && !related(a, b)) ? 'Looking for a mate' : `Needs a ${a.sex === 'M' ? 'female' : 'male'} for a mate`;
  const father = a.sex === 'M' ? a : mate;
  const pair = `Mate: ${mate.name}`;
  if (isCrowded(a.speciesId, ex, here.length)) return `${pair} · too crowded for young`;
  if (father.breedCooldown > 0) {
    const months = Math.ceil((father.breedCooldown * DAYS_PER_SECOND) / 30);
    return `${pair} · next litter in ${months} month${months === 1 ? '' : 's'} at the soonest`;
  }
  return contentEnough(father, ex) ? `${pair} · young any time now` : `${pair} · not happy enough for young`;
}
