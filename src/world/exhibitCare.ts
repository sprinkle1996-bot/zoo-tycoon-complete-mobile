import { ANIMAL_CATALOG, SCENERY_CATALOG } from '../data/catalog';
import type { ScenePerk } from '../data/base/scenery';
import type { AnimalEntity, ExhibitCare, ExhibitInfo } from '../types/entities';

/** How an exhibit is run. Chosen by the player and paid for monthly. */
export const DEFAULT_CARE: ExhibitCare = { diet: 0, enrichment: 0, breeding: 1, talks: false };

export interface CareLevel {
  name: string;
  note: string;
  /** What the animals get out of it. */
  hunger: number;
  fun: number;
  mood: number;
  healing: number;
}

export const DIETS: readonly CareLevel[] = [
  { name: 'Basic', note: 'Standard feed, no extra cost', hunger: 1, fun: 0, mood: 0, healing: 1 },
  { name: 'Fresh', note: 'Get hungry slower, heal faster', hunger: 0.8, fun: 0, mood: 2, healing: 2 },
  { name: 'Gourmet', note: 'Much less hungry, happier, heal fastest', hunger: 0.6, fun: 0, mood: 5, healing: 3 },
];
const DIET_COST = [0, 12, 30] as const;

export const ENRICHMENT: readonly CareLevel[] = [
  { name: 'None', note: 'They amuse themselves', hunger: 1, fun: 0, mood: 0, healing: 1 },
  { name: 'Weekly', note: 'New smells and puzzles keep boredom away', hunger: 1, fun: 0.45, mood: 1.5, healing: 1 },
  { name: 'Daily', note: 'Never bored, and visibly happier', hunger: 1, fun: 1.1, mood: 3.5, healing: 1 },
];
const ENRICHMENT_COST = [0, 60, 160] as const;

export const BREEDING = [
  { name: 'Off', note: 'No babies' },
  { name: 'Natural', note: 'A contented pair has babies now and then' },
  { name: 'Encourage', note: 'Quiet nest boxes: twice the chance of babies' },
] as const;
const BREEDING_COST = [0, 0, 90] as const;
const TALK_COST = 110;

/** What the exhibit's programme costs each month. */
export function careCost(care: ExhibitCare, animalCount: number): number {
  return DIET_COST[care.diet] * animalCount + ENRICHMENT_COST[care.enrichment] + BREEDING_COST[care.breeding] + (care.talks ? TALK_COST : 0);
}

export const PERK_INFO: Readonly<Record<ScenePerk, { name: string; effect: string }>> = {
  feeder: { name: 'Feeding station', effect: 'Get hungry half as fast' },
  drinker: { name: 'Drinking water', effect: 'Always something to drink' },
  shade: { name: 'Shade', effect: 'Rest faster, mind crowds less' },
  wallow: { name: 'Mud wallow', effect: 'Health recovers faster' },
  clinic: { name: 'Keeper’s station', effect: 'Sick animals recover, half the mess' },
  sign: { name: 'Exhibit sign', effect: 'Guests enjoy it more and give more' },
};

export interface ExhibitGoal {
  title: string;
  /** What is still missing, or what was done. */
  detail: string;
  done: boolean;
}

/** Five things that make a great exhibit, worth a star each. */
export function exhibitGoals(ex: ExhibitInfo, animals: readonly AnimalEntity[]): ExhibitGoal[] {
  const residents = animals.filter((a) => a.exhibitId === ex.id && !a.isEgg);
  const mood = residents.length > 0 ? Math.round(residents.reduce((sum, a) => sum + a.happiness, 0) / residents.length) : 0;
  const tank = ex.isTank;
  const comforts = (['feeder', 'drinker', 'shade', 'wallow', 'clinic'] as const).filter((p) => ex.perks[p]);
  const roomy = ex.shelterCapacity >= residents.length && ex.shelterCapacity > 0;
  return [
    {
      title: 'The right home',
      done: residents.length > 0 && ex.overallSuitability >= 80,
      detail: residents.length === 0 ? 'Adopt an animal' : `${Math.round(ex.overallSuitability)}% suitable${ex.overallSuitability >= 80 ? '' : ', aim for 80%'}`,
    },
    tank
      ? { title: 'Clear water', done: ex.filterCount > 0 && ex.waterCleanliness >= 75, detail: ex.filterCount > 0 ? `Water ${Math.round(ex.waterCleanliness)}% clean` : 'Add a water filter' }
      : {
          title: 'Creature comforts',
          done: roomy && comforts.length >= 1,
          detail: !roomy
            ? `Shelter for ${ex.shelterCapacity} of ${Math.max(1, residents.length)}`
            : comforts.length > 0
              ? comforts.map((p) => PERK_INFO[p].name).join(', ')
              : 'Add a feeder, water, shade or wallow',
        },
    {
      title: tank ? 'Reef life' : 'Natural look',
      done: ex.sceneryKinds >= (tank ? 2 : 4),
      detail: `${ex.sceneryKinds} of ${tank ? 2 : 4} kinds of ${tank ? 'reef decoration' : 'plants and rocks'}`,
    },
    {
      title: 'Never a dull day',
      done: ex.toyKinds >= 2 || (ex.toyKinds >= 1 && ex.care.enrichment > 0),
      detail: ex.toyKinds >= 2 ? `${ex.toyKinds} kinds of toy` : ex.toyKinds === 1 ? 'Add another kind of toy, or a play programme' : 'Add toys',
    },
    {
      title: 'Worth the walk',
      done: residents.length > 0 && mood >= 75 && (ex.care.talks || Boolean(ex.perks.sign)),
      detail: mood < 75 ? `Animals are ${mood}% happy, aim for 75%` : ex.care.talks || ex.perks.sign ? 'Guests learn something here' : 'Add a sign or keeper talks',
    },
  ];
}

/** Multiplier on how much guests enjoy a first look. Two stars is an ordinary exhibit. */
export const starThrill = (ex: ExhibitInfo): number =>
  (0.88 + ex.stars * 0.06) * (ex.perks.sign ? 1.08 : 1) * (ex.care.talks ? 1.15 : 1);

/** Multiplier on donations. */
export const starGiving = (ex: ExhibitInfo): number =>
  (0.8 + ex.stars * 0.1) * (ex.perks.sign ? 1.15 : 1) * (ex.care.talks ? 1.2 : 1);

/** Shared look and feel for an exhibit that has no animals yet: whose needs to follow. */
export const HABITATS: readonly { name: string; species: string; pack: 'base' | 'dinoDigs' }[] = [
  { name: 'Savannah', species: 'african_lion', pack: 'base' },
  { name: 'Rainforest', species: 'bengal_tiger', pack: 'base' },
  { name: 'Woodland', species: 'black_bear', pack: 'base' },
  { name: 'Coniferous', species: 'grizzly_bear', pack: 'base' },
  { name: 'Highland', species: 'giant_panda', pack: 'base' },
  { name: 'Desert', species: 'dromedary_camel', pack: 'base' },
  { name: 'Grassland', species: 'american_bison', pack: 'base' },
  { name: 'Tundra', species: 'polar_bear', pack: 'base' },
  { name: 'Prehistoric', species: 'triceratops', pack: 'dinoDigs' },
];

/** The species whose needs an exhibit is judged by: the one with most animals in it. */
export function mainSpecies(ex: ExhibitInfo, animals: readonly AnimalEntity[]): string | null {
  const count = new Map<string, number>();
  for (const a of animals) if (a.exhibitId === ex.id) count.set(a.speciesId, (count.get(a.speciesId) ?? 0) + 1);
  return [...count].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;
}

/** Whether an item is something animals walk round rather than through. */
export function isSolid(sceneryId: string): boolean {
  const cfg = SCENERY_CATALOG[sceneryId];
  if (!cfg) return false;
  if (cfg.low || cfg.perk === 'shade') return false;
  const [w, d] = cfg.footprint ?? [1, 1];
  return w * d > 1 || cfg.kind === 'rock' || cfg.kind === 'shelter' || cfg.kind === 'care';
}

export const speciesName = (id: string): string => ANIMAL_CATALOG[id]?.shortName ?? id;
