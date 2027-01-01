import type { AnimalConfig } from './types';

/** Animals that share the same ground peacefully in the wild, all of them with all the others. */
export interface Community {
  name: string;
  why: string;
  ids: readonly string[];
}

const list = (ids: string): string[] => ids.trim().split(/\s+/);

export const COMMUNITIES: readonly Community[] = [
  {
    name: 'African plains',
    why: 'These herds graze side by side, and warn each other of danger.',
    ids: list(`thomsons_gazelle common_wildebeest plains_zebra giraffe sable_antelope gemsbok ostrich african_buffalo african_elephant
      african_warthog greater_kudu impala waterbuck aardvark secretary_bird crested_porcupine`),
  },
  {
    name: 'African burrowers',
    why: 'One digs and the others move in. They take turns in the same burrows, some by day and some by night.',
    ids: list('aardvark african_warthog crested_porcupine ground_pangolin meerkat'),
  },
  {
    name: 'African river bank',
    why: 'Waders and grazers share the water’s edge while the hippos doze.',
    ids: list('hippopotamus greater_flamingo waterbuck'),
  },
  {
    name: 'Congo forest',
    why: 'They use the same forest trails and clearings, and let each other pass.',
    ids: list('okapi bongo red_river_hog mandrill lowland_gorilla'),
  },
  {
    name: 'Asian forest floor',
    why: 'Plant-eaters that share the same wallows and river banks.',
    ids: list('asian_elephant malayan_tapir javan_rhinoceros'),
  },
  {
    name: 'Asian treetops',
    why: 'The apes live overhead, and the tapirs pick up the fruit they drop.',
    ids: list('orangutan lar_gibbon malayan_tapir'),
  },
  {
    name: 'South American forest',
    why: 'Slow, gentle animals that eat quite different things.',
    ids: list('giant_anteater two_toed_sloth capybara giant_armadillo'),
  },
  {
    name: 'South American grassland',
    why: 'They share open pasture, and many eyes spot trouble sooner.',
    ids: list('greater_rhea llama alpaca capybara giant_anteater giant_armadillo'),
  },
  {
    name: 'High mountains',
    why: 'Sure-footed grazers that share the same slopes.',
    ids: list('ibex markhor american_bighorn_sheep wild_yak llama alpaca'),
  },
  {
    name: 'Mongolian steppe',
    why: 'Hardy herds that cross the same cold steppe.',
    ids: list('przewalskis_wild_horse bactrian_camel wild_yak'),
  },
  {
    name: 'North American range',
    why: 'They graze the same ranges from summer to winter.',
    ids: list('american_bison american_bighorn_sheep red_deer moose'),
  },
  {
    name: 'Northern forest',
    why: 'Browsers and beavers live around the same woodland ponds.',
    ids: list('moose red_deer north_american_beaver reindeer'),
  },
  { name: 'Bamboo forest', why: 'Both eat bamboo, one from the ground and one from the branches.', ids: list('giant_panda red_panda') },
  { name: 'Japanese mountains', why: 'They share the same snowy woods in Japan.', ids: list('japanese_serow japanese_macaque') },
  {
    name: 'Australian outback',
    why: 'They feed on the same grass and leaves without quarrelling.',
    ids: list('red_kangaroo red_necked_wallaby emu common_wombat koala'),
  },
  { name: 'Desert', why: 'They walk the same dunes from one well to the next.', ids: list('dromedary_camel bactrian_camel gemsbok') },
  { name: 'Arctic tundra', why: 'Two calm herds that winter on the same lichen.', ids: list('reindeer muskox') },
  {
    name: 'Indian Ocean islands',
    why: 'Islanders with few enemies, and so with good manners.',
    ids: list('aldabra_giant_tortoise dodo ring_tailed_lemur'),
  },
  { name: 'Island lagoon', why: 'Giant tortoises and flamingos share the lagoons of Aldabra.', ids: list('aldabra_giant_tortoise greater_flamingo') },
  {
    name: 'Parrots and toucans',
    why: 'Bright, noisy fruit-eaters that feed in mixed flocks.',
    ids: list('scarlet_macaw hyacinth_macaw rainbow_lorikeet sulphur_crested_cockatoo toco_toucan great_hornbill indian_peafowl laughing_kookaburra'),
  },
  {
    name: 'Amazon treetops',
    why: 'The sloth hangs still while the birds come and go.',
    ids: list('scarlet_macaw hyacinth_macaw toco_toucan two_toed_sloth'),
  },
  {
    name: 'Wading birds',
    why: 'Each has a different bill, and so a different dinner.',
    ids: list('scarlet_ibis great_white_pelican grey_crowned_crane indian_peafowl greater_flamingo'),
  },
  {
    name: 'Plant-eating dinosaurs',
    why: 'Long necks fed high and short ones low, so there was food for all.',
    ids: list(`apatosaurus brachiosaurus diplodocus amargasaurus camptosaurus iguanodon lambeosaurus plateosaurus gallimimus parasaurolophus
      huayangosaurus pachycephalosaurus corythosaurus maiasaura psittacosaurus ouranosaurus triceratops styracosaurus ankylosaurus torosaurus
      protoceratops euoplocephalus pachyrhinosaurus stegosaurus kentrosaurus`),
  },
  { name: 'Gobi river plain', why: 'Plant-eaters found in the same ancient river bed.', ids: list('gallimimus deinocheirus therizinosaurus') },
  {
    name: 'Great beasts',
    why: 'Giant grazers and browsers that grew up in the same cool grasslands.',
    ids: list('megatherium macrauchenia woolly_mammoth woolly_rhinoceros megaloceros glyptodon paraceratherium'),
  },
  {
    name: 'Mammoth steppe',
    why: 'They wandered the frozen steppe together in the Ice Age.',
    ids: list('woolly_mammoth woolly_rhinoceros megaloceros muskox reindeer'),
  },
  { name: 'Small gliders', why: 'Little climbers that keep to their own branches.', ids: list('archaeopteryx microraptor') },
  {
    name: 'Flying reptiles',
    why: 'They nested on the same cliffs in noisy crowds.',
    ids: list('rhamphorhynchus tapejara pteranodon pterodactylus dimorphodon'),
  },
  {
    name: 'Ancient sea',
    why: 'Swimmers of the same warm sea, each after something different.',
    ids: list('plesiosaurus elasmosaurus ichthyosaurus archelon ammonite'),
  },
  {
    name: 'Coral reef',
    why: 'Neighbours on the same reef, each with its own corner.',
    ids: list(`clownfish blue_tang queen_angelfish lined_seahorse spotted_eagle_ray chambered_nautilus common_cuttlefish leatherback_turtle
      green_sea_turtle manta_ray`),
  },
  {
    name: 'Open ocean',
    why: 'Gentle giants that drift with the same currents.',
    ids: list('ocean_sunfish leatherback_turtle basking_shark manta_ray whale_shark green_sea_turtle spotted_eagle_ray'),
  },
  { name: 'Resting sharks', why: 'Calm sharks that doze on the same sandy floor.', ids: list('leopard_shark nurse_shark') },
  { name: 'Travelling pods', why: 'These pods are often seen swimming together.', ids: list('bottlenose_dolphin long_finned_pilot_whale') },
  { name: 'Ice whales', why: 'They follow the same cracks in the Arctic ice.', ids: list('beluga narwhal bowhead_whale') },
  { name: 'Great whales', why: 'Giants that feed on krill in the same waters.', ids: list('humpback_whale blue_whale bowhead_whale') },
  { name: 'Seagrass meadows', why: 'They graze the same meadows under the sea.', ids: list('west_indian_manatee dugong green_sea_turtle') },
  { name: 'Rocky shore', why: 'They haul out on the same beaches to doze in the sun.', ids: list('california_sea_lion harbor_seal elephant_seal') },
  { name: 'Big rivers', why: 'Large, slow river fish that ignore each other.', ids: list('arapaima white_sturgeon') },
  { name: 'Tigers', why: 'They are the same kind of tiger in a different coat.', ids: list('bengal_tiger white_bengal_tiger') },
  { name: 'Leopards', why: 'They are the same kind of cat in a different coat.', ids: list('leopard black_leopard') },
];

/** Pairs the old lists called friends, though one of them hurts the other in the wild. */
const FALSE_FRIENDS: readonly [string, string][] = [
  ['giant_pacific_octopus', 'green_moray_eel'],
  ['bottlenose_dolphin', 'harbor_porpoise'],
];

/** Those that eat other animals, or pick fights with them. */
const HUNTERS = new Set(list(`
  african_lion cheetah leopard black_leopard spotted_hyena african_wild_dog olive_baboon bengal_tiger white_bengal_tiger siberian_tiger
  clouded_leopard jaguar chimpanzee snow_leopard gray_wolf grizzly_bear black_bear arctic_wolf polar_bear magnet_polar_bear saltwater_crocodile
  komodo_dragon asian_black_bear mountain_lion mexican_gray_wolf yeti bigfoot serval honey_badger ocelot sun_bear green_anaconda king_cobra
  spectacled_bear eurasian_lynx wolverine red_fox common_raccoon tasmanian_devil dingo coyote fennec_fox caracal arctic_fox american_alligator
  gharial harpy_eagle andean_condor bald_eagle snowy_owl
  spinosaurus velociraptor allosaurus herrerasaurus coelophysis tyrannosaurus_rex smilodon deinosuchus utahraptor dilophosaurus deinonychus
  carnotaurus baryonyx giganotosaurus compsognathus titanoboa carcharodontosaurus quetzalcoatlus dimetrodon oviraptor dire_wolf cave_bear
  cave_lion entelodon terror_bird mosasaurus megalodon liopleurodon dunkleosteus helicoprion
  great_white_shark hammerhead_shark tiger_shark shortfin_mako_shark thresher_shark orca giant_squid giant_pacific_octopus green_moray_eel
  sperm_whale leopard_seal barracuda atlantic_swordfish bluefin_tuna common_sawfish electric_eel red_bellied_piranha amazon_river_dolphin
  bottlenose_dolphin commersons_dolphin long_finned_pilot_whale leopard_shark nurse_shark lions_mane_jelly
`));

/** Plant-eaters and others that won't have company, and why. */
const LONERS: Record<string, string> = {
  black_rhinoceros: 'is short-tempered and charges at company',
  hippopotamus: 'guards its water fiercely',
  southern_cassowary: 'kicks at anything that comes near',
  pygmy_hippopotamus: 'is shy and wants to be alone',
  babirusa: 'fights over every root it digs up',
  african_penguin: 'pecks at strangers near its burrow',
  emperor_penguin: 'needs its own huddle on the ice',
  atlantic_puffin: 'guards its burrow against other birds',
  unicorn: 'trusts very few others',
};

const pair = (a: string, b: string) => (a < b ? `${a}|${b}` : `${b}|${a}`);
const NOT_FRIENDS = new Set(FALSE_FRIENDS.map(([a, b]) => pair(a, b)));

/** Makes every friendship go both ways, and everyone in a community friends with all the rest of it. */
export function befriend(animals: readonly AnimalConfig[]): void {
  const friends = new Map(animals.map((a) => [a.id, new Set<string>()]));
  const meet = (a: string, b: string) => {
    if (a === b || NOT_FRIENDS.has(pair(a, b)) || !friends.has(a) || !friends.has(b)) return;
    friends.get(a)!.add(b);
    friends.get(b)!.add(a);
  };
  for (const a of animals) for (const b of a.compatibleWith) meet(a.id, b);
  for (const c of COMMUNITIES) for (const a of c.ids) for (const b of c.ids) meet(a, b);
  for (const a of animals) a.compatibleWith = [...friends.get(a.id)!];
}

type Kind = Pick<AnimalConfig, 'id' | 'name' | 'terrain' | 'tank' | 'flies' | 'spacePerAnimal' | 'compatibleWith'>;

export const getAlong = (a: Kind, b: Kind): boolean => a.id === b.id || a.compatibleWith.includes(b.id);

/** What two friends have in common. */
export function whyFriends(a: Kind, b: Kind): string {
  const c = COMMUNITIES.find((x) => x.ids.includes(a.id) && x.ids.includes(b.id));
  return c ? c.why : 'They live side by side without trouble.';
}

/** The communities an animal belongs to. */
export const communitiesOf = (id: string): Community[] => COMMUNITIES.filter((c) => c.ids.includes(id));

/** Why two kinds can't share a home, in one sentence. */
export function whyApart(a: Kind, b: Kind): string {
  if (Boolean(a.tank) !== Boolean(b.tank)) {
    const [wet, dry] = a.tank ? [a, b] : [b, a];
    return `The ${wet.name} needs a tank, and the ${dry.name} needs dry land.`;
  }
  const ha = HUNTERS.has(a.id);
  const hb = HUNTERS.has(b.id);
  if (ha && hb) return `The ${a.name} and the ${b.name} would fight.`;
  if (ha || hb) {
    const [hunter, other] = ha ? [a, b] : [b, a];
    return other.spacePerAnimal > hunter.spacePerAnimal * 1.4
      ? `The ${hunter.name} would keep the ${other.name} on edge.`
      : `The ${hunter.name} would hunt the ${other.name}.`;
  }
  for (const x of [a, b]) if (LONERS[x.id]) return `The ${x.name} ${LONERS[x.id]}.`;
  return `The ${a.name} and the ${b.name} never meet in the wild, and would not settle.`;
}

/** How alike the ground is that two kinds want, 0 to 1. */
export function groundShared(a: Kind, b: Kind): number {
  let n = 0;
  for (const [t, share] of Object.entries(a.terrain)) n += Math.min(share ?? 0, (b.terrain as Record<string, number>)[t] ?? 0);
  return n;
}

export interface Clash<T extends Kind = Kind> {
  a: T;
  b: T;
  why: string;
}

/** Every pair in an exhibit that can't live together. */
export function clashesAmong<T extends Kind>(kinds: readonly T[]): Clash<T>[] {
  const out: Clash<T>[] = [];
  for (let i = 0; i < kinds.length; i++) {
    for (let j = i + 1; j < kinds.length; j++) {
      if (!getAlong(kinds[i], kinds[j])) out.push({ a: kinds[i], b: kinds[j], why: whyApart(kinds[i], kinds[j]) });
    }
  }
  return out;
}

/** Ground each animal of another, friendly kind takes up, as a share of what it would want for itself: they use it at different times. */
export const SHARED_GROUND = 0.25;
