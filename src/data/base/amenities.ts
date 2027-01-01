import type { BuildingConfig } from './buildings';

type Pack = 'base' | 'dinoDigs' | 'marineMania';
type Entry = BuildingConfig & { pack: Pack };

/** Shared by every decoration: no service, only looks. */
const decor = (
  id: string,
  name: string,
  shortName: string,
  cost: number,
  beauty: number,
  description: string,
  extra: Partial<Entry> = {},
): Entry => ({
  id,
  name,
  shortName,
  cost,
  beauty,
  description,
  pack: 'base',
  category: 'decor',
  monthlyUpkeep: Math.max(1, Math.round(cost * 0.015)),
  serviceType: 'decor',
  pricePerUse: 0,
  needRestore: 0,
  primaryColor: '#8ea36a',
  roofColor: '#5f7a3c',
  ...extra,
});

/** Everything guests can use or admire beyond the first stalls and benches. */
export const AMENITIES: readonly Entry[] = [
  // Food and drink
  {
    id: 'hotdog_cart', name: 'Hot Dog Cart', shortName: 'Hot Dogs', pack: 'base', category: 'food',
    cost: 300, monthlyUpkeep: 32, serviceType: 'food', pricePerUse: 7, needRestore: 45, item: 'Hot Dog',
    primaryColor: '#d94f3a', roofColor: '#f2c744',
    description: 'A cheap, quick bite. Fills guests up less than a sit-down meal.',
  },
  {
    id: 'popcorn_cart', name: 'Popcorn Wagon', shortName: 'Popcorn', pack: 'base', category: 'food',
    cost: 280, monthlyUpkeep: 28, serviceType: 'food', pricePerUse: 5, needRestore: 32, fun: 6, item: 'Popcorn',
    primaryColor: '#c93d3d', roofColor: '#f7f1e0',
    description: 'A light snack children love. Leaves them a little thirsty.', thirstCost: 10,
  },
  {
    id: 'ice_cream_parlor', name: 'Ice Cream Parlor', shortName: 'Ice Cream', pack: 'base', category: 'food',
    cost: 480, monthlyUpkeep: 42, serviceType: 'food', pricePerUse: 8, needRestore: 34, fun: 14, item: 'Ice Cream Cone',
    primaryColor: '#f6d7e2', roofColor: '#7fc4c0',
    description: 'More of a treat than a meal: small on hunger, big on smiles.',
  },
  {
    id: 'pizza_oven', name: 'Stone Oven Pizza', shortName: 'Pizza', pack: 'base', category: 'food',
    cost: 620, monthlyUpkeep: 58, serviceType: 'food', pricePerUse: 13, needRestore: 80, item: 'Pizza Slice',
    primaryColor: '#e8cfa4', roofColor: '#9c4a32',
    description: 'Hot slices from a brick oven. Keeps guests going for a long time.',
  },
  {
    id: 'coffee_bar', name: 'Coffee Bar', shortName: 'Coffee', pack: 'base', category: 'food',
    cost: 420, monthlyUpkeep: 40, serviceType: 'drink', pricePerUse: 6, needRestore: 50, energy: 30, item: 'Coffee',
    primaryColor: '#7a5236', roofColor: '#3f2c20',
    description: 'Quenches thirst and puts a spring back in tired feet.',
  },
  {
    id: 'jungle_cafe', name: 'Treetop Café', shortName: 'Café', pack: 'base', category: 'food', footprint: [2, 2],
    cost: 1600, monthlyUpkeep: 120, serviceType: 'food', pricePerUse: 16, needRestore: 85, drink: 70, energy: 40, item: 'Café Lunch',
    primaryColor: '#b98a55', roofColor: '#6f8f3f', beauty: 2,
    description: 'Lunch, a drink and a chair under a thatched roof.',
  },
  {
    id: 'grand_restaurant', name: 'Garden Restaurant', shortName: 'Restaurant', pack: 'base', category: 'food', footprint: [3, 2],
    cost: 3200, monthlyUpkeep: 230, serviceType: 'food', pricePerUse: 24, needRestore: 100, drink: 100, energy: 70, toilet: 100, fun: 8, item: 'Three-Course Meal',
    primaryColor: '#efe3cb', roofColor: '#8a4334', beauty: 3, research: 'res_guest_dining',
    description: 'A full meal with drinks, seats and a washroom: one stop for every need.',
  },

  // Shops and services
  {
    id: 'toy_store', name: 'Plush Palace', shortName: 'Toy Store', pack: 'base', category: 'services', footprint: [2, 1],
    cost: 1250, monthlyUpkeep: 95, serviceType: 'gift', pricePerUse: 26, needRestore: 0, fun: 18, item: 'Giant Plush',
    primaryColor: '#5c86b8', roofColor: '#d7a93c', beauty: 1,
    description: 'Big soft animals at big prices. Happy families cannot resist.',
  },
  {
    id: 'balloon_stand', name: 'Balloon Stand', shortName: 'Balloons', pack: 'base', category: 'services',
    cost: 220, monthlyUpkeep: 20, serviceType: 'gift', pricePerUse: 6, needRestore: 0, fun: 10, item: 'Animal Balloon',
    primaryColor: '#e5d3ac', roofColor: '#cf4d6a',
    description: 'A cheap souvenir, so more guests will buy one.',
  },
  {
    id: 'photo_booth', name: 'Photo Booth', shortName: 'Photos', pack: 'base', category: 'services',
    cost: 520, monthlyUpkeep: 25, serviceType: 'gift', pricePerUse: 9, needRestore: 0, fun: 12, item: 'Zoo Photo',
    primaryColor: '#3f7f86', roofColor: '#e9e3d2',
    description: 'Put your face in the lion. Works best near popular exhibits.',
  },
  {
    id: 'large_restroom', name: 'Family Restrooms', shortName: 'Family WC', pack: 'base', category: 'services', footprint: [2, 1],
    cost: 720, monthlyUpkeep: 55, serviceType: 'restroom', pricePerUse: 0, needRestore: 100, energy: 10,
    primaryColor: '#dbe4e6', roofColor: '#4b7f98',
    description: 'Roomier, brighter and nicer to visit than the small block.',
  },
  {
    id: 'picnic_table', name: 'Picnic Table', shortName: 'Picnic', pack: 'base', category: 'services',
    cost: 110, monthlyUpkeep: 6, serviceType: 'bench', pricePerUse: 0, needRestore: 80, drink: 12,
    primaryColor: '#a9764a', roofColor: '#cc4f43',
    description: 'A table under a parasol. Rests tired feet better than a bench.',
  },
  {
    id: 'compost_yard', name: 'Compost Yard', shortName: 'Compost', pack: 'base', category: 'services', footprint: [2, 2],
    cost: 900, monthlyUpkeep: 30, serviceType: 'compost', pricePerUse: 0, needRestore: 0,
    primaryColor: '#7b5a39', roofColor: '#4f6b34', research: 'res_guest_dining',
    description: 'Turns droppings into garden compost and sells it: $7 a month for each land animal. One is enough.',
  },

  // Getting about
  {
    id: 'monorail_station', name: 'Monorail Station', shortName: 'Monorail Station', pack: 'base', category: 'transport', footprint: [3, 2],
    cost: 2400, monthlyUpkeep: 130, serviceType: 'transport', pricePerUse: 4, needRestore: 0, beauty: 1,
    primaryColor: '#d8432f', roofColor: '#f4f1e7',
    description: 'Place two or more beside paths. The track builds itself between them, high above everything, and trains start running.',
  },

  // Attractions
  {
    id: 'reptile_house', name: 'Reptile House', shortName: 'Reptiles', pack: 'base', category: 'attractions', footprint: [3, 2],
    cost: 3400, monthlyUpkeep: 110, serviceType: 'attraction', pricePerUse: 14, needRestore: 0, fun: 40,
    primaryColor: '#c9a66b', roofColor: '#5f7d3a', thought: 'The snakes in the Reptile House were amazing!',
    description: 'Heated glass halls of snakes, lizards and tortoises. Each guest tours it once.',
  },
  {
    id: 'insect_house', name: 'Insect House', shortName: 'Insects', pack: 'base', category: 'attractions', footprint: [2, 2],
    cost: 1900, monthlyUpkeep: 60, serviceType: 'attraction', pricePerUse: 9, needRestore: 0, fun: 28,
    primaryColor: '#8c6f4c', roofColor: '#c4722f', thought: 'I held a stick insect!',
    description: 'Leafcutter ants, giant beetles and one very large spider.',
  },
  {
    id: 'butterfly_garden', name: 'Butterfly Garden', shortName: 'Butterflies', pack: 'base', category: 'attractions', footprint: [2, 2],
    cost: 2300, monthlyUpkeep: 70, serviceType: 'attraction', pricePerUse: 11, needRestore: 0, fun: 32, energy: 15, beauty: 3,
    primaryColor: '#cfe7dc', roofColor: '#8fc6b2', thought: 'A butterfly landed on my hand!',
    description: 'A warm greenhouse full of flowers and wings. Lovely to look at, too.',
  },
  {
    id: 'grand_aviary', name: 'Grand Aviary', shortName: 'Aviary', pack: 'base', category: 'attractions', footprint: [3, 3],
    cost: 5200, monthlyUpkeep: 150, serviceType: 'attraction', pricePerUse: 18, needRestore: 0, fun: 52, beauty: 4,
    primaryColor: '#7d8f98', roofColor: '#4e6b58', research: 'res_attractions', thought: 'So many birds, all around us!',
    description: 'A walk-through dome with parrots overhead and a stream below.',
  },
  {
    id: 'nocturnal_house', name: 'Nocturnal House', shortName: 'Nocturnal', pack: 'base', category: 'attractions', footprint: [2, 2],
    cost: 2600, monthlyUpkeep: 80, serviceType: 'attraction', pricePerUse: 13, needRestore: 0, fun: 36,
    primaryColor: '#4a4a66', roofColor: '#2d2f45', research: 'res_attractions', thought: 'Bats! Right over my head!',
    description: 'Day is night inside: bats, bushbabies and owls under blue lamps.',
  },
  {
    id: 'petting_farm', name: 'Petting Farm', shortName: 'Petting Farm', pack: 'base', category: 'attractions', footprint: [3, 2],
    cost: 2400, monthlyUpkeep: 85, serviceType: 'attraction', pricePerUse: 11, needRestore: 0, fun: 34,
    primaryColor: '#b5473a', roofColor: '#e8e0cc', thought: 'I fed a goat and it ate my map!',
    description: 'A red barn, a paddock and patient goats. Children adore it.', childBonus: 14,
  },
  {
    id: 'carousel', name: 'Animal Carousel', shortName: 'Carousel', pack: 'base', category: 'attractions', footprint: [2, 2],
    cost: 2900, monthlyUpkeep: 70, serviceType: 'attraction', pricePerUse: 7, needRestore: 0, fun: 30, beauty: 3,
    primaryColor: '#e9d7a8', roofColor: '#c5483f', thought: 'I rode the zebra on the carousel!',
    description: 'Painted zebras, lions and swans, round and round.', childBonus: 16,
  },
  {
    id: 'lookout_tower', name: 'Lookout Tower', shortName: 'Lookout', pack: 'base', category: 'attractions',
    cost: 1700, monthlyUpkeep: 25, serviceType: 'attraction', pricePerUse: 6, needRestore: 0, fun: 26, beauty: 1,
    primaryColor: '#9a6d42', roofColor: '#5d7b3c', thought: 'You can see the whole zoo from up there!',
    description: 'A timber tower with a view. On a hilltop it earns happier visitors.', hilltop: true,
  },
  {
    id: 'wildlife_theater', name: 'Wildlife Theater', shortName: 'Theater', pack: 'base', category: 'attractions', footprint: [3, 3],
    cost: 4600, monthlyUpkeep: 135, serviceType: 'attraction', pricePerUse: 16, needRestore: 0, fun: 46, energy: 50,
    primaryColor: '#b9654b', roofColor: '#365a70', research: 'res_attractions', thought: 'The owl flew right over the audience!',
    description: 'Free-flying birds and clever parrots on stage. Guests sit down, too.',
  },
  {
    id: 'fossil_hall', name: 'Fossil Hall', shortName: 'Fossils', pack: 'dinoDigs', category: 'attractions', footprint: [3, 2],
    cost: 3800, monthlyUpkeep: 115, serviceType: 'attraction', pricePerUse: 15, needRestore: 0, fun: 44,
    primaryColor: '#d9cbb0', roofColor: '#6d5a48', thought: 'That skeleton was bigger than our house!',
    description: 'A museum of bones, eggs and amber, with a skeleton in the lobby.',
  },
  {
    id: 'touch_pool', name: 'Touch Pool', shortName: 'Touch Pool', pack: 'marineMania', category: 'attractions', footprint: [2, 2],
    cost: 1800, monthlyUpkeep: 65, serviceType: 'attraction', pricePerUse: 9, needRestore: 0, fun: 30, beauty: 2,
    primaryColor: '#cdb98f', roofColor: '#2f9cc0', thought: 'The stingray felt like wet velvet!',
    description: 'Starfish, rays and rock-pool crabs you can stroke.', childBonus: 10,
  },

  // Decorations
  decor('flower_bed', 'Flower Bed', 'Flowers', 60, 1, 'A bright patch of mixed blooms.'),
  decor('tulip_bed', 'Tulip Rows', 'Tulips', 75, 1, 'Red, yellow and white in neat lines.'),
  decor('hedge_block', 'Clipped Hedge', 'Hedge', 45, 0.6, 'Line them up to edge a path.'),
  decor('lamp_post', 'Lamp Post', 'Lamp', 90, 0.8, 'Old-fashioned iron lamp.'),
  decor('flag_pole', 'Zoo Flag', 'Flag', 80, 0.8, 'Flies the colours of your zoo.'),
  decor('topiary_elephant', 'Elephant Topiary', 'Topiary', 240, 2, 'A hedge with a trunk.'),
  decor('statue_lion', 'Lion Statue', 'Lion Statue', 420, 2.5, 'Carved stone lion on a plinth.'),
  decor('statue_gorilla', 'Bronze Gorilla', 'Gorilla', 480, 2.5, 'Everyone wants a photo beside him.'),
  decor('small_fountain', 'Tiered Fountain', 'Fountain', 520, 3, 'Splashing water cools the plaza.', { cooling: true }),
  decor('koi_pond', 'Koi Pond', 'Koi Pond', 850, 4, 'Lilies, koi and a little arched bridge.', { footprint: [2, 2], cooling: true }),
  decor('gazebo', 'Garden Gazebo', 'Gazebo', 900, 3.5, 'A shady seat with a view.', { footprint: [2, 2], serviceType: 'bench', needRestore: 90 }),
  decor('clock_tower', 'Clock Tower', 'Clock', 1400, 5, 'A landmark for lost families.', { research: 'cons_gardens' }),
  decor('rock_garden', 'Rock Garden', 'Rock Garden', 180, 1.5, 'Raked gravel, moss and three good stones.', { research: 'cons_gardens' }),
  decor('flower_arch', 'Rose Arch', 'Rose Arch', 260, 2, 'Climbing roses over an iron arch.', { research: 'cons_gardens' }),
  decor('dino_skeleton', 'Dinosaur Skeleton', 'Skeleton', 760, 4, 'Bones on a stand, teeth and all.', { footprint: [2, 1], pack: 'dinoDigs' }),
  decor('statue_dolphin', 'Leaping Dolphins', 'Dolphins', 460, 2.5, 'Two bronze dolphins over a wave.', { pack: 'marineMania' }),
];
