import type { AnimalBiome, AnimalConfig, AnimalPack, AnimalUnlockCondition } from '../../world/types';

/**
 * Animals beyond the original roster, one to a line. What a habitat needs comes from its kind unless a line says
 * otherwise, and animals that share a `with` group get along.
 */
interface Extra {
  terrain?: AnimalConfig['terrain'];
  /** Groups it can share an exhibit with. */
  with?: string;
  shelter?: boolean;
  foliage?: [min: number, max: number, ...kinds: string[]];
  rock?: [min: number, max: number];
  high?: number;
  tank?: [depth: number, salinity: 'fresh' | 'salt' | 'brackish', show?: true];
  flies?: true;
  /** Ancient, but born rather than hatched. */
  born?: true;
}

type Row = readonly [
  id: string, name: string, cost: number, space: number, herd: readonly [number, number], fence: 1 | 2 | 3 | 4 | 5,
  appeal: number, unlock: AnimalUnlockCondition, extra?: Extra,
];

interface Habitat { terrain: AnimalConfig['terrain']; foliage: readonly [number, number, ...string[]]; rock: readonly [number, number]; high: number }

const HABITAT: Record<AnimalBiome, Habitat> = {
  Savannah: { terrain: { savannah: 0.75, dirt: 0.15, fresh_water: 0.1 }, foliage: [0.03, 0.18, 'acacia_tree'], rock: [0.02, 0.13], high: 2 },
  Rainforest: { terrain: { rainforest: 0.72, grass: 0.13, fresh_water: 0.15 }, foliage: [0.14, 0.36, 'rainforest_palm', 'bamboo_grove'], rock: [0.03, 0.15], high: 2 },
  Highland: { terrain: { grass: 0.5, dirt: 0.38, fresh_water: 0.12 }, foliage: [0.03, 0.18, 'snow_pine', 'deciduous_oak'], rock: [0.07, 0.23], high: 5 },
  'Coniferous Forest': { terrain: { coniferous: 0.7, grass: 0.18, fresh_water: 0.12 }, foliage: [0.1, 0.3, 'snow_pine', 'deciduous_oak'], rock: [0.04, 0.17], high: 3 },
  'Deciduous Forest': { terrain: { deciduous: 0.65, grass: 0.22, fresh_water: 0.13 }, foliage: [0.1, 0.3, 'deciduous_oak'], rock: [0.04, 0.16], high: 3 },
  Tundra: { terrain: { snow: 0.72, coniferous: 0.14, fresh_water: 0.14 }, foliage: [0.02, 0.15, 'snow_pine'], rock: [0.05, 0.19], high: 3 },
  Desert: { terrain: { sand: 0.76, dirt: 0.14, fresh_water: 0.1 }, foliage: [0.01, 0.1, 'acacia_tree'], rock: [0.03, 0.15], high: 2 },
  Grassland: { terrain: { grass: 0.72, dirt: 0.16, fresh_water: 0.12 }, foliage: [0.02, 0.15, 'deciduous_oak'], rock: [0.02, 0.11], high: 2 },
  Aquatic: { terrain: { salt_water: 1 }, foliage: [0.03, 0.18, 'coral_reef'], rock: [0.03, 0.15], high: 1 },
};
/** What grew before there were oaks and acacias. */
const OLD_PLANTS = ['prehistoric_fern', 'cycad_palm', 'monkey_puzzle'];
const FRESH = { fresh_water: 1 };
/** Ground under an aviary that suits birds of the wet lowlands. */
const MARSH = { fresh_water: 0.35, grass: 0.45, sand: 0.2 };

const WORLD: Partial<Record<AnimalBiome, readonly Row[]>> = {
  Savannah: [
    ['greater_kudu', 'Greater Kudu', 900, 10, [3, 10], 2, 76, 'beginning', { with: 'plains' }],
    ['impala', 'Impala', 550, 8, [5, 18], 1, 67, 'beginning', { with: 'plains' }],
    ['waterbuck', 'Waterbuck', 700, 9, [3, 12], 2, 68, 'beginning', { with: 'plains', terrain: { savannah: 0.62, grass: 0.13, fresh_water: 0.25 } }],
    ['serval', 'Serval', 900, 8, [1, 3], 3, 79, '3_months', { shelter: true }],
    ['meerkat', 'Meerkat', 450, 5, [6, 20], 1, 84, 'beginning', { terrain: { savannah: 0.5, sand: 0.35, dirt: 0.15 }, rock: [0.06, 0.22] }],
    ['aardvark', 'Aardvark', 800, 8, [1, 3], 2, 70, '3_months', { with: 'plains', shelter: true }],
    ['crested_porcupine', 'Crested Porcupine', 500, 6, [2, 6], 1, 69, 'beginning', { shelter: true }],
    ['honey_badger', 'Honey Badger', 900, 7, [1, 3], 3, 78, '6_months', { shelter: true }],
    ['ground_pangolin', 'Ground Pangolin', 2600, 7, [1, 3], 1, 88, 'research', { shelter: true }],
    ['secretary_bird', 'Secretary Bird', 900, 8, [2, 4], 1, 77, '3_months', { with: 'plains' }],
  ],
  Rainforest: [
    ['red_river_hog', 'Red River Hog', 700, 8, [3, 10], 2, 73, 'beginning', { with: 'jungle' }],
    ['babirusa', 'Babirusa', 850, 8, [2, 6], 2, 72, '3_months', { with: 'jungle' }],
    ['pygmy_hippopotamus', 'Pygmy Hippopotamus', 2400, 10, [1, 3], 3, 88, '6_months', { terrain: { rainforest: 0.55, fresh_water: 0.35, dirt: 0.1 } }],
    ['ocelot', 'Ocelot', 1100, 8, [1, 2], 3, 82, '3_months', { shelter: true }],
    ['lar_gibbon', 'Lar Gibbon', 1200, 9, [2, 6], 3, 83, '3_months', { foliage: [0.2, 0.42, 'rainforest_palm', 'bamboo_grove'] }],
    ['two_toed_sloth', 'Two-Toed Sloth', 1100, 7, [1, 4], 2, 86, '3_months', { with: 'canopy', foliage: [0.2, 0.42, 'rainforest_palm'] }],
    ['capybara', 'Capybara', 650, 8, [4, 14], 1, 87, 'beginning', { with: 'canopy jungle', terrain: { rainforest: 0.35, grass: 0.35, fresh_water: 0.3 } }],
    ['ring_tailed_lemur', 'Ring-Tailed Lemur', 800, 7, [4, 14], 2, 86, 'beginning', { terrain: { rainforest: 0.5, deciduous: 0.25, grass: 0.15, fresh_water: 0.1 } }],
    ['giant_armadillo', 'Giant Armadillo', 950, 7, [1, 4], 1, 71, '3_months', { with: 'canopy', shelter: true }],
    ['sun_bear', 'Sun Bear', 1100, 10, [1, 3], 3, 82, '3_months', { shelter: true }],
    ['green_anaconda', 'Green Anaconda', 1300, 9, [1, 3], 3, 84, '3_months', { terrain: { rainforest: 0.5, fresh_water: 0.4, dirt: 0.1 } }],
    ['king_cobra', 'King Cobra', 1200, 7, [1, 2], 3, 83, '6_months', { shelter: true }],
    ['southern_cassowary', 'Southern Cassowary', 1300, 10, [1, 2], 3, 84, '6_months'],
  ],
  Highland: [
    ['red_panda', 'Red Panda', 1900, 8, [1, 4], 2, 95, '3_months', { terrain: { deciduous: 0.5, grass: 0.35, fresh_water: 0.15 }, foliage: [0.18, 0.4, 'bamboo_grove', 'deciduous_oak'], shelter: true }],
    ['spectacled_bear', 'Spectacled Bear', 1300, 12, [1, 3], 4, 83, '3_months', { shelter: true }],
    ['wild_yak', 'Wild Yak', 1100, 11, [3, 12], 3, 74, 'beginning', { with: 'steppe' }],
    ['alpaca', 'Alpaca', 600, 7, [4, 16], 1, 76, 'beginning', { with: 'steppe' }],
    ['japanese_macaque', 'Japanese Macaque', 900, 8, [5, 20], 3, 84, '3_months', { terrain: { snow: 0.35, deciduous: 0.35, grass: 0.1, fresh_water: 0.2 } }],
  ],
  'Coniferous Forest': [
    ['eurasian_lynx', 'Eurasian Lynx', 1000, 10, [1, 2], 3, 83, '3_months', { shelter: true }],
    ['wolverine', 'Wolverine', 900, 9, [1, 2], 3, 77, '3_months', { shelter: true }],
    ['red_deer', 'Red Deer', 700, 10, [3, 14], 2, 73, 'beginning', { with: 'wood' }],
    ['north_american_beaver', 'North American Beaver', 650, 7, [2, 8], 1, 79, 'beginning', { with: 'wood', terrain: { fresh_water: 0.42, coniferous: 0.45, dirt: 0.13 } }],
  ],
  'Deciduous Forest': [
    ['red_fox', 'Red Fox', 500, 7, [1, 5], 2, 79, 'beginning', { shelter: true }],
    ['common_raccoon', 'Common Raccoon', 350, 6, [2, 8], 2, 75, 'beginning'],
    ['koala', 'Koala', 1800, 7, [2, 6], 1, 94, '3_months', { with: 'outback', foliage: [0.2, 0.42, 'deciduous_oak'] }],
    ['common_wombat', 'Common Wombat', 800, 7, [1, 4], 1, 80, 'beginning', { with: 'outback', shelter: true }],
    ['tasmanian_devil', 'Tasmanian Devil', 1000, 7, [1, 5], 2, 83, '3_months', { shelter: true }],
    ['red_necked_wallaby', 'Red-Necked Wallaby', 550, 8, [3, 12], 2, 74, 'beginning', { with: 'outback' }],
  ],
  Grassland: [
    ['emu', 'Emu', 450, 8, [2, 10], 2, 71, 'beginning', { with: 'outback' }],
    ['greater_rhea', 'Greater Rhea', 500, 8, [3, 12], 1, 69, 'beginning', { with: 'steppe' }],
    ['dingo', 'Dingo', 600, 9, [2, 8], 3, 76, 'beginning', { terrain: { grass: 0.45, sand: 0.35, dirt: 0.1, fresh_water: 0.1 } }],
    ['coyote', 'Coyote', 550, 9, [2, 8], 3, 74, 'beginning'],
    ['aldabra_giant_tortoise', 'Aldabra Tortoise', 1500, 8, [2, 8], 1, 85, '3_months', { terrain: { grass: 0.5, sand: 0.35, fresh_water: 0.15 } }],
  ],
  Desert: [
    ['bactrian_camel', 'Bactrian Camel', 1100, 11, [2, 10], 2, 77, '3_months', { with: 'dunes' }],
    ['fennec_fox', 'Fennec Fox', 800, 6, [2, 8], 1, 89, 'beginning', { shelter: true }],
    ['caracal', 'Caracal', 950, 9, [1, 2], 3, 80, '3_months', { shelter: true }],
  ],
  Tundra: [
    ['arctic_fox', 'Arctic Fox', 700, 7, [1, 6], 2, 84, 'beginning', { shelter: true }],
    ['muskox', 'Muskox', 1100, 11, [4, 16], 3, 79, '3_months', { with: 'ice' }],
    ['african_penguin', 'African Penguin', 700, 5, [6, 24], 1, 88, 'beginning', { terrain: { sand: 0.4, salt_water: 0.4, dirt: 0.2 }, rock: [0.06, 0.2], foliage: [0, 0.06, 'acacia_tree'] }],
  ],
  Aquatic: [
    ['american_alligator', 'American Alligator', 1200, 11, [1, 6], 4, 81, '3_months', { terrain: { fresh_water: 0.55, grass: 0.25, sand: 0.2 }, foliage: [0.05, 0.2, 'rainforest_palm', 'deciduous_oak'] }],
    ['gharial', 'Gharial', 1900, 11, [1, 5], 3, 82, '6_months', { terrain: { fresh_water: 0.55, sand: 0.4, grass: 0.05 }, foliage: [0.03, 0.16, 'rainforest_palm'] }],
  ],
};

const SKY: Partial<Record<AnimalBiome, readonly Row[]>> = {
  Rainforest: [
    ['scarlet_macaw', 'Scarlet Macaw', 700, 4, [2, 14], 2, 90, 'beginning', { with: 'parrots' }],
    ['hyacinth_macaw', 'Hyacinth Macaw', 1600, 4, [2, 8], 2, 93, '3_months', { with: 'parrots' }],
    ['rainbow_lorikeet', 'Rainbow Lorikeet', 300, 3, [4, 24], 1, 84, 'beginning', { with: 'parrots' }],
    ['sulphur_crested_cockatoo', 'Sulphur-Crested Cockatoo', 600, 4, [2, 14], 2, 83, 'beginning', { with: 'parrots' }],
    ['toco_toucan', 'Toco Toucan', 800, 4, [2, 8], 1, 89, 'beginning', { with: 'parrots' }],
    ['great_hornbill', 'Great Hornbill', 1500, 6, [1, 4], 2, 88, '3_months', { with: 'parrots' }],
    ['harpy_eagle', 'Harpy Eagle', 2600, 9, [1, 2], 3, 94, '6_months'],
    ['indian_peafowl', 'Indian Peafowl', 650, 6, [2, 10], 1, 90, 'beginning', { with: 'parrots waders', terrain: { rainforest: 0.4, grass: 0.5, fresh_water: 0.1 } }],
  ],
  Grassland: [
    ['laughing_kookaburra', 'Laughing Kookaburra', 400, 4, [2, 8], 1, 79, 'beginning', { with: 'parrots' }],
    ['scarlet_ibis', 'Scarlet Ibis', 600, 4, [4, 24], 1, 85, 'beginning', { with: 'waders', terrain: MARSH }],
    ['great_white_pelican', 'Great White Pelican', 700, 6, [3, 16], 1, 82, 'beginning', { with: 'waders', terrain: { fresh_water: 0.5, grass: 0.3, sand: 0.2 } }],
  ],
  Savannah: [
    ['grey_crowned_crane', 'Grey Crowned Crane', 900, 6, [2, 10], 1, 86, '3_months', { with: 'waders', terrain: { savannah: 0.5, grass: 0.25, fresh_water: 0.25 } }],
  ],
  Highland: [
    ['andean_condor', 'Andean Condor', 2200, 10, [1, 4], 3, 89, '6_months', { rock: [0.1, 0.28] }],
    ['bald_eagle', 'Bald Eagle', 1500, 8, [1, 4], 3, 92, '3_months', { terrain: { grass: 0.35, coniferous: 0.4, fresh_water: 0.25 } }],
  ],
  Tundra: [
    ['snowy_owl', 'Snowy Owl', 1100, 6, [1, 4], 2, 91, '3_months'],
    ['atlantic_puffin', 'Atlantic Puffin', 500, 3, [6, 24], 1, 88, 'beginning', { terrain: { grass: 0.3, snow: 0.25, salt_water: 0.35, dirt: 0.1 }, rock: [0.1, 0.28] }],
  ],
};

const ANCIENT: Partial<Record<AnimalBiome, readonly Row[]>> = {
  'Coniferous Forest': [
    ['brachiosaurus', 'Brachiosaurus', 6200, 22, [1, 4], 4, 99, '6_months', { with: 'titans', foliage: [0.14, 0.34, 'monkey_puzzle', 'prehistoric_fern'] }],
    ['diplodocus', 'Diplodocus', 5400, 21, [1, 5], 4, 96, '3_months', { with: 'titans' }],
    ['parasaurolophus', 'Parasaurolophus', 3200, 14, [2, 8], 3, 90, 'beginning', { with: 'duckbills' }],
    ['utahraptor', 'Utahraptor', 4200, 14, [2, 5], 5, 96, '6_months', { shelter: true }],
    ['dilophosaurus', 'Dilophosaurus', 3400, 13, [1, 4], 5, 92, '3_months', { shelter: true }],
    ['archaeopteryx', 'Archaeopteryx', 1700, 4, [2, 12], 1, 88, 'beginning', { flies: true, with: 'gliders' }],
    ['rhamphorhynchus', 'Rhamphorhynchus', 2100, 5, [2, 12], 2, 88, 'beginning', { flies: true, with: 'wings' }],
    ['huayangosaurus', 'Huayangosaurus', 2600, 12, [1, 6], 3, 82, 'beginning', { with: 'duckbills' }],
  ],
  'Deciduous Forest': [
    ['pachycephalosaurus', 'Pachycephalosaurus', 2800, 12, [2, 7], 4, 89, 'beginning', { with: 'duckbills' }],
    ['corythosaurus', 'Corythosaurus', 3100, 14, [2, 8], 3, 86, 'beginning', { with: 'duckbills' }],
    ['maiasaura', 'Maiasaura', 2700, 13, [3, 12], 3, 84, 'beginning', { with: 'duckbills' }],
    ['therizinosaurus', 'Therizinosaurus', 5200, 16, [1, 3], 4, 97, 'research', { shelter: true }],
    ['microraptor', 'Microraptor', 1900, 4, [2, 10], 1, 89, '3_months', { flies: true, with: 'gliders' }],
    ['deinonychus', 'Deinonychus', 3300, 12, [2, 6], 5, 92, '3_months', { shelter: true }],
    ['psittacosaurus', 'Psittacosaurus', 1600, 8, [3, 12], 2, 78, 'beginning', { with: 'duckbills' }],
  ],
  Rainforest: [
    ['carnotaurus', 'Carnotaurus', 4800, 17, [1, 3], 5, 96, '6_months'],
    ['baryonyx', 'Baryonyx', 3900, 15, [1, 3], 5, 90, '3_months', { terrain: { rainforest: 0.5, fresh_water: 0.35, dirt: 0.15 } }],
    ['giganotosaurus', 'Giganotosaurus', 6800, 21, [1, 2], 5, 100, 'research'],
    ['amargasaurus', 'Amargasaurus', 4100, 17, [1, 5], 3, 92, '3_months', { with: 'titans' }],
    ['compsognathus', 'Compsognathus', 1300, 6, [4, 18], 3, 85, 'beginning'],
    ['tapejara', 'Tapejara', 3000, 7, [2, 8], 2, 93, '3_months', { flies: true, with: 'wings' }],
    ['titanoboa', 'Titanoboa', 4400, 16, [1, 2], 4, 97, '6_months', { terrain: { rainforest: 0.45, fresh_water: 0.4, dirt: 0.15 }, born: true }],
  ],
  Savannah: [
    ['ouranosaurus', 'Ouranosaurus', 3000, 13, [2, 7], 3, 86, '3_months', { with: 'duckbills' }],
    ['carcharodontosaurus', 'Carcharodontosaurus', 6000, 20, [1, 2], 5, 98, 'research'],
    ['torosaurus', 'Torosaurus', 4200, 15, [2, 6], 4, 91, '6_months', { with: 'horned' }],
    ['quetzalcoatlus', 'Quetzalcoatlus', 5600, 14, [1, 4], 3, 100, '6_months', { flies: true }],
    ['dimetrodon', 'Dimetrodon', 2400, 11, [1, 5], 3, 88, 'beginning', { terrain: { savannah: 0.45, dirt: 0.3, fresh_water: 0.25 } }],
  ],
  Desert: [
    ['protoceratops', 'Protoceratops', 1700, 9, [3, 14], 2, 82, 'beginning', { with: 'horned' }],
    ['oviraptor', 'Oviraptor', 2000, 9, [2, 7], 3, 84, 'beginning'],
    ['deinocheirus', 'Deinocheirus', 5000, 17, [1, 3], 4, 95, 'research', { terrain: { sand: 0.35, grass: 0.35, fresh_water: 0.3 } }],
    ['euoplocephalus', 'Euoplocephalus', 2900, 13, [1, 5], 4, 86, '3_months', { with: 'horned' }],
  ],
  Tundra: [
    ['pachyrhinosaurus', 'Pachyrhinosaurus', 3800, 14, [2, 9], 4, 89, '3_months', { with: 'horned' }],
    ['dire_wolf', 'Dire Wolf', 2300, 12, [2, 8], 4, 91, '3_months', { shelter: true, born: true }],
    ['cave_bear', 'Cave Bear', 2600, 14, [1, 2], 4, 88, '3_months', { shelter: true, born: true }],
    ['cave_lion', 'Cave Lion', 2800, 13, [1, 6], 4, 92, '6_months', { shelter: true, born: true }],
    ['megaloceros', 'Megaloceros', 2000, 13, [2, 9], 3, 86, 'beginning', { with: 'mammals', born: true }],
  ],
  Grassland: [
    ['glyptodon', 'Glyptodon', 1900, 12, [1, 5], 3, 84, 'beginning', { with: 'mammals', born: true }],
    ['paraceratherium', 'Paraceratherium', 4700, 21, [1, 4], 4, 95, '6_months', { with: 'mammals', born: true }],
    ['entelodon', 'Entelodon', 2100, 12, [1, 5], 4, 82, '3_months', { born: true }],
    ['terror_bird', 'Terror Bird', 2700, 12, [1, 4], 4, 91, '3_months'],
  ],
  Highland: [
    ['pteranodon', 'Pteranodon', 3800, 9, [2, 10], 2, 99, 'beginning', { flies: true, with: 'wings', rock: [0.1, 0.28], terrain: { grass: 0.4, dirt: 0.3, sand: 0.1, fresh_water: 0.2 } }],
    ['pterodactylus', 'Pterodactylus', 2000, 5, [2, 14], 2, 92, 'beginning', { flies: true, with: 'wings' }],
    ['dimorphodon', 'Dimorphodon', 2200, 5, [2, 12], 2, 89, '3_months', { flies: true, with: 'wings' }],
  ],
  Aquatic: [
    ['dodo', 'Dodo', 1500, 6, [3, 14], 1, 93, 'beginning', { terrain: { sand: 0.3, rainforest: 0.4, grass: 0.2, fresh_water: 0.1 } }],
    ['mosasaurus', 'Mosasaurus', 7200, 24, [1, 2], 5, 100, '6_months', { tank: [6, 'salt'] }],
    ['megalodon', 'Megalodon', 7000, 24, [1, 2], 5, 100, '6_months', { tank: [6, 'salt'] }],
    ['liopleurodon', 'Liopleurodon', 5400, 20, [1, 2], 5, 95, '3_months', { tank: [5, 'salt'] }],
    ['elasmosaurus', 'Elasmosaurus', 5000, 20, [1, 4], 4, 97, '3_months', { tank: [5, 'salt'], with: 'oldsea' }],
    ['ichthyosaurus', 'Ichthyosaurus', 2800, 12, [2, 8], 3, 86, 'beginning', { tank: [4, 'salt'], with: 'oldsea' }],
    ['dunkleosteus', 'Dunkleosteus', 4600, 17, [1, 2], 5, 95, '3_months', { tank: [5, 'salt'] }],
    ['helicoprion', 'Helicoprion', 3600, 14, [1, 4], 4, 90, '3_months', { tank: [4, 'salt'] }],
    ['archelon', 'Archelon', 3200, 14, [1, 5], 3, 90, 'beginning', { tank: [3, 'salt'], with: 'oldsea' }],
    ['ammonite', 'Ammonite', 1200, 5, [3, 16], 2, 79, 'beginning', { tank: [2, 'salt'], with: 'oldsea' }],
  ],
};

const SEA: readonly Row[] = [
  ['clownfish', 'Clownfish Shoal', 250, 4, [2, 12], 1, 85, 'beginning', { tank: [1, 'salt'], with: 'reef', foliage: [0.1, 0.36, 'coral_reef'] }],
  ['blue_tang', 'Blue Tang Shoal', 250, 4, [2, 12], 1, 83, 'beginning', { tank: [1, 'salt'], with: 'reef', foliage: [0.1, 0.36, 'coral_reef'] }],
  ['queen_angelfish', 'Queen Angelfish Trio', 300, 4, [1, 8], 1, 81, 'beginning', { tank: [1, 'salt'], with: 'reef', foliage: [0.1, 0.36, 'coral_reef'] }],
  ['lined_seahorse', 'Lined Seahorses', 350, 3, [2, 14], 1, 86, 'beginning', { tank: [1, 'salt'], with: 'reef', foliage: [0.12, 0.4, 'coral_reef'] }],
  ['moon_jelly', 'Moon Jelly', 200, 4, [4, 24], 1, 80, 'beginning', { tank: [2, 'salt'] }],
  ['spotted_eagle_ray', 'Spotted Eagle Ray', 900, 9, [2, 8], 2, 86, 'beginning', { tank: [2, 'salt'], with: 'reef open' }],
  ['chambered_nautilus', 'Chambered Nautilus', 700, 5, [2, 10], 1, 78, '3_months', { tank: [3, 'salt'], with: 'reef' }],
  ['common_cuttlefish', 'Common Cuttlefish', 500, 5, [2, 8], 1, 79, 'beginning', { tank: [2, 'salt'], with: 'reef' }],
  ['american_lobster', 'American Lobster', 300, 5, [2, 10], 1, 68, 'beginning', { tank: [1, 'salt'], rock: [0.08, 0.28] }],
  ['japanese_spider_crab', 'Japanese Spider Crab', 900, 7, [1, 6], 1, 84, '3_months', { tank: [3, 'salt'], rock: [0.08, 0.26] }],
  ['ocean_sunfish', 'Ocean Sunfish', 1600, 13, [1, 3], 2, 90, '3_months', { tank: [5, 'salt'], with: 'open' }],
  ['leatherback_turtle', 'Leatherback Turtle', 1300, 11, [1, 5], 2, 85, '3_months', { tank: [3, 'salt'], with: 'open reef' }],
  ['harbor_seal', 'Harbor Seal', 600, 8, [3, 14], 2, 82, 'beginning', { tank: [2, 'salt', true] }],
  ['leopard_seal', 'Leopard Seal', 1500, 11, [1, 2], 4, 85, '3_months', { tank: [3, 'salt'] }],
  ['dugong', 'Dugong', 1400, 12, [1, 5], 2, 82, '3_months', { tank: [2, 'salt'], foliage: [0.14, 0.4, 'coral_reef'] }],
  ['commersons_dolphin', 'Commerson’s Dolphin', 1100, 10, [2, 8], 3, 87, '3_months', { tank: [3, 'salt', true] }],
  ['long_finned_pilot_whale', 'Long-Finned Pilot Whale', 1800, 16, [2, 7], 4, 86, '6_months', { tank: [4, 'salt', true] }],
  ['blue_whale', 'Blue Whale', 6000, 28, [1, 2], 5, 99, '9_months', { tank: [8, 'salt'] }],
  ['basking_shark', 'Basking Shark', 1900, 18, [1, 3], 3, 84, '3_months', { tank: [5, 'salt'], with: 'open' }],
  ['thresher_shark', 'Thresher Shark', 1500, 13, [1, 4], 4, 87, '3_months', { tank: [4, 'salt'] }],
  ['leopard_shark', 'Leopard Shark', 700, 8, [2, 8], 2, 78, 'beginning', { tank: [2, 'salt'] }],
  ['nurse_shark', 'Nurse Shark', 800, 10, [1, 6], 3, 77, 'beginning', { tank: [2, 'salt'] }],
  ['coelacanth', 'Coelacanth', 3000, 11, [1, 5], 2, 91, 'research', { tank: [6, 'salt'] }],
  ['red_bellied_piranha', 'Red-Bellied Piranha Shoal', 400, 5, [2, 14], 2, 84, 'beginning', { tank: [1, 'fresh'], terrain: FRESH }],
  ['electric_eel', 'Electric Eel', 700, 6, [1, 5], 2, 80, '3_months', { tank: [2, 'fresh'], terrain: FRESH }],
  ['arapaima', 'Arapaima', 900, 10, [1, 6], 2, 78, 'beginning', { tank: [2, 'fresh'], terrain: FRESH, with: 'river' }],
  ['white_sturgeon', 'White Sturgeon', 800, 10, [1, 6], 2, 74, 'beginning', { tank: [3, 'fresh'], terrain: FRESH, with: 'river' }],
  ['amazon_river_dolphin', 'Amazon River Dolphin', 1700, 11, [1, 6], 3, 92, '3_months', { tank: [3, 'fresh', true], terrain: FRESH }],
];

/** Older residents that join a group. */
const ALREADY_HERE: Record<string, readonly string[]> = {
  plains: ['thomsons_gazelle', 'common_wildebeest', 'plains_zebra', 'giraffe', 'sable_antelope', 'gemsbok', 'ostrich'],
  jungle: ['okapi', 'bongo', 'malayan_tapir'],
  canopy: ['giant_anteater'],
  steppe: ['llama', 'markhor', 'przewalskis_wild_horse'],
  wood: ['moose'],
  outback: ['red_kangaroo'],
  dunes: ['dromedary_camel', 'gemsbok'],
  ice: ['reindeer'],
  waders: ['greater_flamingo'],
  titans: ['apatosaurus'],
  duckbills: ['camptosaurus', 'iguanodon', 'lambeosaurus', 'plateosaurus', 'gallimimus'],
  horned: ['triceratops', 'styracosaurus', 'ankylosaurus'],
  mammals: ['megatherium', 'macrauchenia', 'woolly_mammoth', 'woolly_rhinoceros'],
  oldsea: ['plesiosaurus'],
  reef: ['green_sea_turtle', 'manta_ray'],
  open: ['manta_ray', 'whale_shark', 'green_sea_turtle'],
  river: [],
};

const rows: [AnimalPack, AnimalBiome, Row][] = [
  ...Object.entries(WORLD).flatMap(([b, list]) => list.map((r): [AnimalPack, AnimalBiome, Row] => ['world', b as AnimalBiome, r])),
  ...Object.entries(SKY).flatMap(([b, list]) => list.map((r): [AnimalPack, AnimalBiome, Row] => ['sky', b as AnimalBiome, r])),
  ...Object.entries(ANCIENT).flatMap(([b, list]) => list.map((r): [AnimalPack, AnimalBiome, Row] => ['dino', r[0] === 'dodo' ? 'Rainforest' : (b as AnimalBiome), r])),
  ...SEA.map((r): [AnimalPack, AnimalBiome, Row] => ['marine', 'Aquatic', r]),
];

const groups = new Map<string, string[]>(Object.entries(ALREADY_HERE).map(([g, ids]) => [g, [...ids]]));
for (const [, , [id, , , , , , , , x]] of rows) for (const g of x?.with?.split(' ') ?? []) groups.get(g)?.push(id) ?? groups.set(g, [id]);

function build(pack: AnimalPack, biome: AnimalBiome, [id, name, cost, space, herd, fence, appeal, unlock, x = {}]: Row): AnimalConfig {
  const home = HABITAT[biome];
  const [fMin, fMax, ...kinds] = x.foliage ?? home.foliage;
  const friends = new Set((x.with?.split(' ') ?? []).flatMap((g) => groups.get(g) ?? []));
  friends.delete(id);
  return {
    id,
    name,
    pack,
    cost,
    biome,
    spacePerAnimal: space,
    herdSize: { min: herd[0], max: herd[1] },
    terrain: x.terrain ?? home.terrain,
    foliageCoverage: { min: fMin, max: fMax, preferred: pack === 'dino' && !x.tank && !x.foliage ? (biome === 'Tundra' ? ['snow_pine', 'prehistoric_fern'] : OLD_PLANTS) : kinds },
    rockCoverage: { min: (x.rock ?? home.rock)[0], max: (x.rock ?? home.rock)[1] },
    elevation: { min: 0, max: x.high ?? home.high },
    minFenceStrength: fence,
    requiresShelter: Boolean(x.shelter),
    compatibleWith: [...friends],
    attractiveness: appeal,
    unlockCondition: unlock,
    ...(x.tank ? { tank: { minDepth: x.tank[0], salinity: x.tank[1], showCapable: Boolean(x.tank[2]) } } : {}),
    ...(x.flies || pack === 'sky' ? { flies: true as const } : {}),
    ...(x.born ? { liveBorn: true as const } : {}),
  };
}

export const WILDLIFE: AnimalConfig[] = rows.map(([pack, biome, row]) => build(pack, biome, row));
