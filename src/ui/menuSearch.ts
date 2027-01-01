import { biomeOfAnimal, biomesOf } from '../data/biomes';
import { ALL_ANIMALS, ALL_BUILDINGS, ALL_FENCES, ALL_SCENERY, ALL_STAFF } from '../data/catalog';
import { PATH_GROUPS, PATH_LIST } from '../data/paths';
import { TERRAIN_GROUPS, TERRAIN_LIST } from '../data/terrain';
import type { ExpansionPack } from '../types/registry';

export type MenuKind = 'animal' | 'terrain' | 'path' | 'elevation' | 'land' | 'fence' | 'scenery' | 'staff' | 'building';

/** Headings for the results, in the order used when two fit equally well. */
const GROUPS = [
  'Animals', 'Ground', 'Paths', 'Hills & land', 'Fences', 'Tank walls', 'Aviary walls', 'Plants', 'Rocks', 'Shelters', 'Toys', 'Care',
  'Tank items', 'Staff', 'Food & drink', 'Services', 'Attractions', 'Monorail', 'Decorations',
] as const;
type GroupLabel = (typeof GROUPS)[number];

interface Entry {
  kind: MenuKind;
  id: string;
  pack: ExpansionPack;
  group: GroupLabel;
  name: string;
  /** Words of the name, then words for what it is, then words of its description. */
  words: readonly [string[], string[], string[]];
}

export interface MenuResults {
  groups: { label: string; items: { kind: MenuKind; id: string }[] }[];
  count: number;
  /** Nothing matched as typed, so these are the closest names. */
  guessed: boolean;
}

/** Other words people use, by part of an item's id. */
const ALSO: readonly [RegExp, string][] = [
  [/restroom/, 'toilet bathroom washroom loo wc'],
  [/trash|compost/, 'rubbish garbage litter bin'],
  [/bench|picnic/, 'seat chair sit'],
  [/monorail/, 'train railway station transport track rail'],
  [/gate/, 'door entrance'],
  [/glass/, 'window'],
  [/ladder/, 'dock stairs'],
  [/rex/, 'trex t-rex'],
  [/pteranodon|pterodactyl|quetzalcoatlus|rhamphorhynchus|dimorphodon|dsungaripterus|tapejara/, 'pterodactyl pterosaur flying reptile'],
  [/orca/, 'killer whale'],
  [/oak|_pine$|birch|maple|willow|cherry|baobab|kapok|fir_|_fir|ginkgo|redwood|araucaria|monkey_puzzle|palm|banyan|larch|banana|cottonwood|mangrove|cypress|umbrella_acacia/, 'tree'],
  [/zookeeper/, 'keeper feeder'],
  [/maintenance/, 'cleaner janitor mechanic repair'],
  [/scientist/, 'dinosaur keeper egg'],
  [/marine_specialist/, 'diver scuba biologist'],
];

/** Families people search for that few animals have in their name. */
const FAMILIES: readonly [RegExp, string][] = [
  [/lion$|tiger$|leopard$|jaguar|cheetah|serval|ocelot|lynx|caracal|smilodon/, 'big cat'],
  [/wolf|dog|fox|dingo|coyote/, 'dog'],
  [/chimpanzee|gorilla|orangutan|gibbon/, 'ape monkey primate'],
  [/baboon|mandrill|macaque|lemur/, 'monkey primate'],
  [/crocodile|alligator|gharial|deinosuchus/, 'crocodile reptile'],
  [/komodo|tortoise|turtle|anaconda|cobra|titanoboa|meiolania|archelon/, 'reptile'],
  [/anaconda|cobra|titanoboa/, 'snake'],
  [/moose|reindeer|megaloceros/, 'deer'],
  [/gazelle|wildebeest|okapi|gemsbok|blackbuck|bongo|kudu|impala|waterbuck/, 'antelope'],
  [/kangaroo|wallaby|koala|wombat|tasmanian/, 'marsupial australia'],
  [/mammoth/, 'elephant'],
  [/panda/, 'bear'],
  [/shark|megalodon|helicoprion|swordfish|tuna|barracuda|sawfish|dunkleosteus|clownfish|blue_tang|angelfish|seahorse|sunfish|coelacanth|piranha|_eel|arapaima|sturgeon/, 'fish'],
  [/beluga|narwhal|porpoise/, 'whale'],
  [/harbor_seal|leopard_seal|sea_lion|walrus/, 'seal'],
  [/mermaid|loch_ness|yeti|bigfoot|unicorn|magnet_polar/, 'mythical secret'],
];
/** Birds that keep to the ground, and so live in ordinary exhibits. */
export const WALKING_BIRDS: ReadonlySet<string> = new Set(['greater_flamingo', 'ostrich', 'emperor_penguin', 'african_penguin', 'emu', 'greater_rhea', 'southern_cassowary', 'secretary_bird', 'dodo', 'terror_bird']);
const PERKS: Record<string, string> = { feeder: 'food feed', drinker: 'water drink', shade: 'shade rest cool', wallow: 'health bath', clinic: 'medical first aid', sign: 'information guests' };

const SCENERY_GROUP: Record<string, [GroupLabel, string]> = {
  foliage: ['Plants', 'plant foliage'],
  rock: ['Rocks', 'rock stone'],
  shelter: ['Shelters', 'shelter house home sleep'],
  toy: ['Toys', 'toy play enrichment fun'],
  care: ['Care', 'care'],
  marine_item: ['Tank items', 'tank reef marine sea underwater'],
};
const BUILDING_GROUP: Record<string, [GroupLabel, string]> = {
  food: ['Food & drink', 'food drink snack eat restaurant'],
  services: ['Services', 'shop service store'],
  attractions: ['Attractions', 'attraction ride'],
  transport: ['Monorail', 'transport'],
  decor: ['Decorations', 'decoration decor beauty'],
};

const clean = (text: string): string =>
  text
    .normalize('NFD')
    .replace(/[\u0300-\u036f'’]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
const split = (text: string): string[] => [...new Set(clean(text).split(' ').filter(Boolean))];

function entry(kind: MenuKind, id: string, pack: ExpansionPack, group: GroupLabel, names: string[], about: string, description = ''): Entry {
  const also = ALSO.filter(([part]) => part.test(id)).map(([, words]) => words);
  return { kind, id, pack, group, name: clean(names[0]), words: [split(names.join(' ')), split([about, ...also].join(' ')), split(description)] };
}

let index: Entry[] | null = null;
function allEntries(): Entry[] {
  const label = (list: readonly { id: string; label: string }[], id: string) => list.find((g) => g.id === id)?.label ?? '';
  return (index ??= [
    ...ALL_ANIMALS.map((a) =>
      entry('animal', a.id, a.pack, 'Animals', [a.name, a.shortName], [
        'animal', a.biome, biomeOfAnimal(a), a.requiresTank ? 'sea marine tank swim' : '', a.requiresAviary ? 'aviary fly flying' : '',
        a.pack === 'dinoDigs' ? 'prehistoric extinct' : '', a.pack === 'dinoDigs' && a.hatchedFromEgg && !/_bird|dodo/.test(a.id) ? 'dinosaur' : '',
        WALKING_BIRDS.has(a.id) || (a.requiresAviary && a.pack !== 'dinoDigs') ? 'bird' : '',
        ...FAMILIES.filter(([part]) => part.test(a.id)).map(([, words]) => words), a.trainableForShows ? 'show' : '',
      ].join(' '), a.description)),
    ...TERRAIN_LIST.map((t) => entry('terrain', t.id, 'base', 'Ground', [t.name, t.shortName], `ground terrain floor ${label(TERRAIN_GROUPS, t.category)}`, t.description)),
    ...PATH_LIST.map((p) => entry('path', p.id, 'base', 'Paths', [p.name, p.shortName], `path walkway road ${label(PATH_GROUPS, p.group)}`, p.description)),
    entry('elevation', 'raise', 'base', 'Hills & land', ['Raise Hill'], 'mountain slope height up elevation terrain'),
    entry('elevation', 'lower', 'base', 'Hills & land', ['Dig Valley'], 'hole slope height down lower elevation terrain'),
    entry('elevation', 'cliff_up', 'base', 'Hills & land', ['Raise Cliff'], 'wall height up elevation terrain'),
    entry('elevation', 'cliff_down', 'base', 'Hills & land', ['Dig Pit'], 'hole moat height down lower elevation terrain'),
    entry('elevation', 'flatten', 'base', 'Hills & land', ['Flatten'], 'level flat smooth hill elevation terrain'),
    entry('land', 'land', 'base', 'Hills & land', ['Buy Land'], 'bigger expand larger zoo map size'),
    ...ALL_FENCES.map((f) =>
      entry('fence', f.id, f.pack, f.isTankWall ? 'Tank walls' : f.isAviary ? 'Aviary walls' : 'Fences', [f.name, f.shortName],
        f.isTankWall ? 'tank wall marine aquarium' : f.isAviary ? 'aviary wall fence bird cage roof' : 'fence wall enclosure exhibit', f.description)),
    ...ALL_SCENERY.map((s) => {
      const [group, about] = SCENERY_GROUP[s.kind];
      return entry('scenery', s.id, s.pack, group, [s.name, s.shortName], `${about} ${s.biome} ${biomesOf(s).join(' ')} ${s.perk ? PERKS[s.perk] : ''}`, s.description);
    }),
    ...ALL_STAFF.map((s) => entry('staff', s.role, s.pack, 'Staff', [s.name, s.shortName], 'staff hire worker', s.description)),
    ...ALL_BUILDINGS.map((b) => {
      const [group, about] = BUILDING_GROUP[b.category ?? 'services'];
      return entry('building', b.id, b.pack, group, [b.name, b.shortName], `${about} building ${b.serviceType}`, b.description);
    }),
  ]);
}

/** A word as typed, and as it would be if it stood for just one. */
function forms(word: string): string[] {
  const out = [word];
  if (word.length > 3 && word.endsWith('ies')) out.push(`${word.slice(0, -3)}y`);
  if (word.length > 3 && /(s|x|z|ch|sh)es$/.test(word)) out.push(word.slice(0, -2));
  if (word.length > 3 && word.endsWith('s') && !word.endsWith('ss')) out.push(word.slice(0, -1));
  if (word.length > 4 && word.endsWith('ves')) out.push(`${word.slice(0, -3)}f`);
  return out;
}

const MISS = 1000;
/** From here up, only the description matched. */
const LOOSE = 100;

/** How well one typed word fits an entry. Lower is better. */
function fit(typed: string, e: Entry): number {
  let best = MISS;
  for (const t of forms(typed)) {
    for (const w of e.words[0]) {
      if (w === t) return 0;
      if (w.startsWith(t)) best = Math.min(best, 1);
      else if (t.length >= 3 && w.includes(t)) best = Math.min(best, 4);
    }
    if (best > 2 && e.words[1].some((w) => w === t)) best = 2;
    if (best > 3 && t.length >= 2 && e.words[1].some((w) => w.startsWith(t))) best = 3;
    if (best > LOOSE && t.length >= 4 && e.words[2].some((w) => w.startsWith(t))) best = LOOSE;
  }
  return best;
}

/** Letters to add, drop, change or swap to turn one word into the other. */
function distance(a: string, b: string): number {
  let before: number[] = [];
  let last = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const row = [i];
    for (let j = 1; j <= b.length; j++) {
      row[j] = Math.min(last[j] + 1, row[j - 1] + 1, last[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) row[j] = Math.min(row[j], before[j - 2] + 1);
    }
    before = last;
    last = row;
  }
  return last[b.length];
}

/** As `fit`, for a word that is probably misspelled. */
function roughFit(typed: string, e: Entry): number {
  const exact = fit(typed, e);
  if (exact < LOOSE || typed.length < 4) return exact < LOOSE ? exact : MISS;
  const allowed = typed.length > 6 ? 2 : 1;
  let best = MISS;
  for (const t of forms(typed)) {
    for (const [from, words] of [e.words[0], e.words[1]].entries()) {
      for (const w of words) {
        if (w.length < 4 || Math.abs(w.length - t.length) > allowed) continue;
        const d = distance(t, w);
        if (d <= allowed) best = Math.min(best, d * 10 + from);
      }
    }
  }
  return best;
}

/** The whole query against one entry: every word has to fit. Null if one doesn't. */
function score(typed: string[], e: Entry, one: typeof fit): number | null {
  let sum = 0;
  for (const t of typed) {
    const s = one(t, e);
    if (s >= MISS) return null;
    sum += s;
  }
  return sum;
}

export function searchMenus(query: string, packs: Record<ExpansionPack, boolean>, only?: MenuKind): MenuResults {
  const typed = clean(query).split(' ').filter(Boolean);
  const none: MenuResults = { groups: [], count: 0, guessed: false };
  if (typed.length === 0) return none;
  const pool = allEntries().filter((e) => packs[e.pack] && (!only || e.kind === only));
  const whole = typed.join(' ');
  const look = (one: typeof fit) =>
    pool.flatMap((e) => {
      const s = score(typed, e, one);
      return s === null ? [] : [{ e, s: s - (e.name === whole ? 2 : e.name.startsWith(whole) ? 1 : 0) }];
    });

  let found = look(fit);
  // A word in a description only counts when nothing is called that
  if (found.some((f) => f.s < LOOSE)) found = found.filter((f) => f.s < LOOSE);
  const guessed = found.length === 0;
  if (guessed) {
    found = look(roughFit);
    const best = Math.min(...found.map((f) => f.s));
    found = found.filter((f) => f.s < best + 10);
  }
  found.sort((a, b) => a.s - b.s);
  // Best match first, though a whole family of them goes ahead of one or two lucky names
  const rank = (items: typeof found) => items[0].s - (items.filter((f) => f.s <= 2).length >= 5 ? 4 : 0);
  const groups = GROUPS.map((label) => ({ label, items: found.filter((f) => f.e.group === label) }))
    .filter((g) => g.items.length > 0)
    .sort((a, b) => rank(a.items) - rank(b.items));
  return {
    groups: groups.map((g) => ({ label: g.label, items: g.items.map(({ e }) => ({ kind: e.kind, id: e.id })) })),
    count: found.length,
    guessed: guessed && found.length > 0,
  };
}

/** A few things to try, so an empty search box isn't a dead end. */
export const SEARCH_IDEAS: readonly string[] = ['Bench', 'Big cat', 'Tree', 'Bridge', 'Shark', 'Savannah', 'Food', 'Coral', 'Dinosaur'];
