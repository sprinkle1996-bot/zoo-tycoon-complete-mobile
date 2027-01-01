import { ALL_ANIMALS, ANIMAL_CATALOG } from '../data/catalog';
import type { AnimalEntity, AnimalId, ExhibitInfo, ExpansionPack } from '../types/entities';
import { evaluateSpeciesSuitability } from '../engine/SuitabilityEngine';
import { clashesAmong, getAlong, groundShared, whyApart, whyFriends } from './neighbours';
import type { AnimalConfig } from './types';

const raw = (id: string): AnimalConfig | undefined => ANIMAL_CATALOG[id]?.rawConfig;

/** The kinds living in an exhibit, those with most animals first. */
export function kindsIn(ex: Pick<ExhibitInfo, 'id'>, animals: readonly AnimalEntity[], exceptId?: string): AnimalConfig[] {
  const count = new Map<string, number>();
  for (const a of animals) if (a.exhibitId === ex.id && !a.isEscaped && a.id !== exceptId) count.set(a.speciesId, (count.get(a.speciesId) ?? 0) + 1);
  return [...count].sort((a, b) => b[1] - a[1]).flatMap(([id]) => raw(id) ?? []);
}

/** How a newcomer would be received. */
export interface Company {
  kind: 'empty' | 'same' | 'friends' | 'clash';
  /** One sentence for the player */
  text: string;
}

const names = (kinds: readonly { name: string }[], most = 2): string => {
  const shown = kinds.slice(0, most).map((k) => k.name);
  const rest = kinds.length - shown.length;
  if (rest > 0) return `${shown.join(', ')} and ${rest} more`;
  return shown.length > 1 ? `${shown.slice(0, -1).join(', ')} and ${shown[shown.length - 1]}` : (shown[0] ?? '');
};

export function companyFor(id: AnimalId, ex: ExhibitInfo, animals: readonly AnimalEntity[], exceptId?: string): Company {
  const me = raw(id);
  const here = kindsIn(ex, animals, exceptId);
  if (!me || here.length === 0) return { kind: 'empty', text: 'Nobody lives here yet.' };
  const foe = here.find((k) => !getAlong(me, k));
  if (foe) return { kind: 'clash', text: whyApart(me, foe) };
  const others = here.filter((k) => k.id !== id);
  if (others.length === 0) return { kind: 'same', text: 'Joins others of its own kind.' };
  return { kind: 'friends', text: `Gets along with the ${names(others)}.` };
}

/** Pairs in an exhibit that should be parted. */
export const clashesIn = (ex: Pick<ExhibitInfo, 'id'>, animals: readonly AnimalEntity[]) => clashesAmong(kindsIn(ex, animals));

/** Kinds an animal can share a home with, those that want the same ground first. */
export function friendsOf(id: AnimalId, packs: Readonly<Record<ExpansionPack, boolean>>): { id: AnimalId; ground: number; why: string }[] {
  const me = raw(id);
  if (!me) return [];
  return me.compatibleWith
    .filter((f) => ANIMAL_CATALOG[f] && packs[ANIMAL_CATALOG[f].pack])
    .map((f) => ({ id: f, ground: groundShared(me, raw(f)!), why: whyFriends(me, raw(f)!) }))
    .sort((a, b) => b.ground - a.ground);
}

export interface Candidate {
  id: AnimalId;
  /** How well this very exhibit would suit it, 0 to 100 */
  fit: number;
}

/** New kinds that get along with everyone in an exhibit, those it suits best first. */
export function newcomersFor(ex: ExhibitInfo, animals: readonly AnimalEntity[], packs: Readonly<Record<ExpansionPack, boolean>>): Candidate[] {
  const here = kindsIn(ex, animals);
  if (here.length === 0) return [];
  return ALL_ANIMALS.filter(
    (a) =>
      packs[a.pack] &&
      a.unlockCondition !== 'secret' &&
      ex.isTank === Boolean(a.requiresTank) &&
      (!a.requiresAviary || ex.isAviary) &&
      here.every((k) => k.id !== a.id && getAlong(a.rawConfig, k)),
  )
    .map((a) => ({ id: a.id, fit: evaluateSpeciesSuitability(a.id, ex, animals).score }))
    .sort((a, b) => b.fit - a.fit);
}
