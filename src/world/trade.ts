import { ANIMAL_CATALOG } from '../data/catalog';
import type { AnimalEntity, AnimalId, ExhibitInfo } from '../types/entities';
import type { GameDate } from '../types/game';
import { breedingOf } from './breeding';
import { SHARED_GROUND } from './neighbours';

/** Made-up zoos that take animals off your hands. */
const ZOOS = ['Stonebrook Zoo', 'Larkspur Wildlife Park', 'Pinewater Zoo', 'Copper Mesa Zoo', 'Willowmere Gardens', 'Northgate Zoo', 'Thistledown Park'];
const AQUARIUMS = ['Bluewater Aquarium', 'Saltmarsh Sea Park', 'Lantern Bay Aquarium', 'Coldharbor Ocean Hall'];
const LOST_WORLDS = ['Amber Ridge Park', 'Bonebed Valley', 'Fernfall Lost World'];

/** What any dealer gives for an animal, at any time. */
const DEALER_RATE = 0.5;

/** How many of a kind live well in an exhibit: as many as like to be together, if there is ground for them. */
export function roomFor(id: AnimalId, ex: Pick<ExhibitInfo, 'tiles'>, takenByOthers = 0): { room: number; herd: number } {
  const cfg = ANIMAL_CATALOG[id];
  const herd = Math.max(1, cfg?.idealGroupMax ?? 4);
  return { herd, room: Math.max(1, Math.min(herd, Math.floor((ex.tiles.length - takenByOthers) / Math.max(1, cfg?.minSpacePerAnimal ?? 4)))) };
}

export interface Herd {
  speciesId: AnimalId;
  animals: AnimalEntity[];
  /** How many are comfortable here, and how many like to be together at most. */
  room: number;
  herd: number;
  extra: number;
}

/** Everyone in an exhibit by kind, the most crowded first. */
export function herdsIn(ex: ExhibitInfo, animals: readonly AnimalEntity[]): Herd[] {
  const kinds = new Map<AnimalId, AnimalEntity[]>();
  for (const a of animals) {
    if (a.exhibitId !== ex.id || a.isEscaped) continue;
    const list = kinds.get(a.speciesId);
    if (list) list.push(a);
    else kinds.set(a.speciesId, [a]);
  }
  const need = (id: AnimalId, n: number) => n * (ANIMAL_CATALOG[id]?.minSpacePerAnimal ?? 4) * SHARED_GROUND;
  const all = [...kinds].reduce((sum, [id, list]) => sum + need(id, list.length), 0);
  return [...kinds]
    .map(([speciesId, list]) => {
      const { room, herd } = roomFor(speciesId, ex, all - need(speciesId, list.length));
      return { speciesId, animals: list, room, herd, extra: Math.max(0, list.length - room) };
    })
    .sort((a, b) => b.extra - a.extra || b.animals.length - a.animals.length);
}

export interface Offer {
  zoo: string;
  /** Share of the adoption price they pay for a grown animal. */
  rate: number;
}

/** Who is buying a kind this month, and for how much. It stays the same until the month is over. */
export function offerFor(id: AnimalId, date: Pick<GameDate, 'year' | 'month'>): Offer {
  let h = date.year * 12 + date.month;
  for (const c of id) h = (Math.imul(h, 31) + c.charCodeAt(0)) >>> 0;
  h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d) >>> 0;
  h = (h ^ (h >>> 13)) >>> 0;
  const cfg = ANIMAL_CATALOG[id];
  const buyers = cfg?.requiresTank ? AQUARIUMS : cfg?.pack === 'dinoDigs' ? LOST_WORLDS : ZOOS;
  return { zoo: buyers[h % buyers.length], rate: 0.6 + ((h >>> 8) % 31) / 100 };
}

/** Why an animal has to stay for now, or nothing if it can go. */
export function staysBecause(a: AnimalEntity): string | null {
  if (a.isEgg) return 'Still an egg';
  if (a.isSick) return 'Too sick to travel';
  return null;
}

const toFive = (n: number) => Math.max(5, Math.round(n / 5) * 5);
export const priceFor = (a: AnimalEntity, offer: Offer): number => toFive((ANIMAL_CATALOG[a.speciesId]?.cost ?? 400) * offer.rate * (a.isBaby ? 0.6 : 1));
export const dealerPrice = (a: AnimalEntity): number => Math.round((ANIMAL_CATALOG[a.speciesId]?.cost ?? 400) * DEALER_RATE);

/** What selling one animal brings now: another zoo's price out of a crowded exhibit, otherwise the dealer's. */
export function saleOf(a: AnimalEntity, ex: ExhibitInfo | undefined, animals: readonly AnimalEntity[], date: GameDate): { price: number; zoo?: string } {
  const herd = ex && !staysBecause(a) ? herdsIn(ex, animals).find((h) => h.speciesId === a.speciesId) : undefined;
  if (!herd?.extra) return { price: dealerPrice(a) };
  const offer = offerFor(a.speciesId, date);
  return { price: priceFor(a, offer), zoo: offer.zoo };
}

/**
 * Who could best be spared. Males and females stay in balance, couples and trained animals stay together, and those
 * born here go first, as they can't pair up with their parents.
 */
export function pickExtras(herd: Herd): string[] {
  const left = herd.animals.filter((a) => !staysBecause(a));
  const faithful = breedingOf(herd.speciesId)[4];
  const ids = new Set(herd.animals.map((a) => a.id));
  const keep = (a: AnimalEntity, more: 'M' | 'F' | null): number =>
    (more && a.sex !== more ? 100 : 0) +
    (a.mateId && ids.has(a.mateId) ? (faithful ? 60 : 25) : 0) +
    (a.trainingLevel > 20 ? 40 : 0) +
    (a.isBaby ? 15 : 0) -
    (a.fatherId || a.motherId ? 10 : 0) -
    Math.min(9, a.ageMonths / 24);
  const out: string[] = [];
  while (out.length < herd.extra && left.length > 0) {
    const grown = left.filter((a) => !a.isBaby);
    const males = grown.filter((a) => a.sex === 'M').length;
    const females = grown.length - males;
    const more = males === females ? null : males > females ? 'M' : 'F';
    let best = 0;
    for (let i = 1; i < left.length; i++) if (keep(left[i], more) < keep(left[best], more)) best = i;
    out.push(left.splice(best, 1)[0].id);
  }
  return out;
}
