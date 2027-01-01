import type { SceneryConfig } from './scenery';

export type Entry = SceneryConfig & { pack: 'base' | 'dinoDigs' | 'marineMania' };

export const plant = (id: string, name: string, shortName: string, cost: number, biome: string, countsAs: string, description: string, pack: Entry['pack'] = 'base'): Entry => ({
  id, name, shortName, cost, biome, countsAs, description, pack,
  kind: 'foliage', primaryColor: '#5c8c38', accentColor: '#7b5834',
});

export const bigTree = (...[id, name, shortName, cost, biome, countsAs, description, pack]: Parameters<typeof plant>): Entry => ({
  ...plant(id, name, shortName, cost, biome, countsAs, description, pack),
  footprint: [2, 2],
});

export const bigRock = (id: string, name: string, shortName: string, cost: number, biome: string, countsAs: string, footprint: readonly [number, number], description: string, pack: Entry['pack'] = 'base', perk?: Entry['perk']): Entry => ({
  id, name, shortName, cost, biome, countsAs, footprint, description, pack, perk,
  kind: 'rock', primaryColor: '#8a8f94', accentColor: '#5a6066',
});

export const care = (id: string, name: string, shortName: string, cost: number, perk: NonNullable<Entry['perk']>, primaryColor: string, description: string, footprint?: readonly [number, number], biome = 'All Biomes', pack: Entry['pack'] = 'base'): Entry => ({
  id, name, shortName, cost, perk, primaryColor, description, footprint, biome, pack,
  kind: 'care', low: perk === 'wallow' || undefined, accentColor: '#7a5636',
});

/** Extra plants, rocks, toys and shelters. `countsAs` names the original item that animals treat it as. */
export const MORE_SCENERY: readonly Entry[] = [
  plant('birch_tree', 'Silver Birch', 'Birch', 60, 'Woodland / Coniferous', 'deciduous_oak', 'Slim white trunks for woodland animals.'),
  plant('maple_tree', 'Red Maple', 'Maple', 75, 'Woodland', 'deciduous_oak', 'Autumn colour all year round.'),
  plant('willow_tree', 'Weeping Willow', 'Willow', 80, 'Wetland', 'deciduous_oak', 'Trailing branches for the water’s edge.'),
  plant('cherry_tree', 'Cherry Blossom', 'Cherry', 95, 'Highland', 'bamboo_grove', 'Pink blossom that suits highland animals.'),
  plant('baobab_tree', 'Baobab', 'Baobab', 140, 'Savannah', 'acacia_tree', 'A huge swollen trunk with a tiny crown.'),
  plant('savannah_grass', 'Tall Savannah Grass', 'Tall Grass', 30, 'Savannah / Grassland', 'acacia_tree', 'Golden tussocks to hide in.'),
  plant('saguaro_cactus', 'Saguaro Cactus', 'Cactus', 55, 'Desert', 'acacia_tree', 'Arms up. Desert animals feel at home.'),
  plant('desert_shrub', 'Desert Shrub', 'Desert Shrub', 35, 'Desert', 'acacia_tree', 'Dry, silvery and tough.'),
  plant('kapok_tree', 'Kapok Tree', 'Kapok', 130, 'Rainforest', 'rainforest_palm', 'A rainforest giant with buttress roots.'),
  plant('orchid_bush', 'Orchid Bush', 'Orchids', 50, 'Rainforest', 'rainforest_palm', 'Glossy leaves and magenta flowers.'),
  plant('reed_bed', 'Reed Bed', 'Reeds', 35, 'Wetland', 'deciduous_oak', 'Bulrushes for marshy corners.'),
  plant('fir_sapling', 'Young Fir', 'Young Fir', 40, 'Coniferous / Highland', 'snow_pine', 'Small enough to crowd close together.'),
  plant('ginkgo_tree', 'Ginkgo', 'Ginkgo', 95, 'Prehistoric', 'monkey_puzzle', 'Yellow fans, unchanged since the Jurassic.', 'dinoDigs'),
  plant('giant_horsetail', 'Giant Horsetail', 'Horsetail', 60, 'Prehistoric', 'prehistoric_fern', 'Striped stems from the coal swamps.', 'dinoDigs'),
  {
    id: 'red_sandstone', name: 'Red Sandstone', shortName: 'Sandstone', kind: 'rock', cost: 85, biome: 'Desert', pack: 'base',
    countsAs: 'savannah_rock', primaryColor: '#b5623c', accentColor: '#7c3f28', description: 'Layered red slabs from canyon country.',
  },
  {
    id: 'granite_spire', name: 'Granite Spires', shortName: 'Granite', kind: 'rock', cost: 110, biome: 'Highland', pack: 'base',
    countsAs: 'mossy_rock', primaryColor: '#8a8f94', accentColor: '#5a6066', description: 'Tall grey crags for climbers.',
  },
  {
    id: 'ice_spire', name: 'Ice Spires', shortName: 'Ice Spires', kind: 'rock', cost: 110, biome: 'Tundra', pack: 'base',
    countsAs: 'glacier_rock', primaryColor: '#bfe3f2', accentColor: '#7fb6d2', description: 'Blue-white needles of ice.',
  },
  {
    id: 'grand_barn', footprint: [3, 2], name: 'Grand Barn', shortName: 'Big Barn', kind: 'shelter', cost: 780, biome: 'All Biomes', capacity: 8, pack: 'base',
    primaryColor: '#a5483a', accentColor: '#e9e2cf', description: 'Room for a whole herd (Capacity: 8 animals).',
  },
  {
    id: 'thatched_hut', footprint: [2, 2], name: 'Thatched Shelter', shortName: 'Thatch Hut', kind: 'shelter', cost: 440, biome: 'Savannah', capacity: 5, pack: 'base',
    primaryColor: '#c9a35c', accentColor: '#7a5a30', description: 'Shade on poles under a thick straw roof (Capacity: 5 animals).',
  },
  {
    id: 'tire_swing', name: 'Tire Swing', shortName: 'Tire Swing', kind: 'toy', cost: 130, biome: 'All Biomes', pack: 'base',
    primaryColor: '#3a3a3a', accentColor: '#9a6b3e', description: 'Apes, cats and bears never tire of it.',
  },
  {
    id: 'scratching_post', name: 'Scratching Post', shortName: 'Scratch Post', kind: 'toy', cost: 90, biome: 'All Biomes', pack: 'base',
    primaryColor: '#b78a54', accentColor: '#6b4a2a', description: 'Rope-wrapped trunk for claws and itchy backs.',
  },
  {
    id: 'salt_lick', name: 'Salt Lick', shortName: 'Salt Lick', kind: 'toy', cost: 70, biome: 'Grassland', pack: 'base',
    primaryColor: '#e9d3cb', accentColor: '#9b6f5a', description: 'A pink block grazers queue up for.',
  },
  {
    id: 'climbing_frame', footprint: [2, 2], name: 'Climbing Tower', shortName: 'Climb Tower', kind: 'toy', cost: 260, biome: 'Rainforest', pack: 'base',
    primaryColor: '#a87444', accentColor: '#d8b06a', description: 'Platforms and ropes for animals that like to look down on you.',
  },
  {
    id: 'kelp_forest', name: 'Kelp Forest', shortName: 'Kelp', kind: 'marine_item', cost: 90, biome: 'Marine', pack: 'marineMania',
    countsAs: 'coral_reef', primaryColor: '#5f8a3a', accentColor: '#9bb04a', description: 'Tall swaying fronds. As good as coral to a sea creature.',
  },
  {
    id: 'sunken_ship', footprint: [2, 2], name: 'Sunken Galleon', shortName: 'Shipwreck', kind: 'marine_item', cost: 360, biome: 'Marine', pack: 'marineMania',
    countsAs: 'marine_buoy', primaryColor: '#7a5a3a', accentColor: '#c9a24a', description: 'A wreck to explore. Counts as a toy.',
  },

  // Big trees: two tiles each way, and tall enough to look up at
  bigTree('ancient_oak', 'Ancient Oak', 'Big Oak', 260, 'Woodland', 'deciduous_oak', 'Centuries old, with shade for a whole herd.'),
  bigTree('umbrella_acacia', 'Great Umbrella Acacia', 'Big Acacia', 280, 'Savannah', 'acacia_tree', 'Even giraffes look small under it.'),
  bigTree('old_baobab', 'Ancient Baobab', 'Big Baobab', 320, 'Savannah', 'acacia_tree', 'A trunk as wide as an elephant is long.'),
  bigTree('giant_kapok', 'Giant Kapok', 'Big Kapok', 320, 'Rainforest', 'rainforest_palm', 'The tallest tree in the rainforest.'),
  bigTree('palm_cluster', 'Royal Palm', 'Big Palm', 230, 'Rainforest', 'rainforest_palm', 'A towering palm for a tropical skyline.'),
  bigTree('redwood', 'Snowy Giant Spruce', 'Big Spruce', 300, 'Coniferous / Tundra', 'snow_pine', 'A frosted giant for bears, wolves and tigers.'),
  bigTree('bamboo_thicket', 'Bamboo Forest', 'Big Bamboo', 260, 'Highland', 'bamboo_grove', 'Thick canes over twice the height of a panda.'),
  bigTree('giant_araucaria', 'Giant Araucaria', 'Big Araucaria', 330, 'Prehistoric', 'monkey_puzzle', 'Tall enough to feed an Apatosaurus.', 'dinoDigs'),

  // Big rocks
  bigRock('savannah_outcrop', 'Savannah Outcrop', 'Outcrop', 240, 'Savannah', 'savannah_rock', [2, 2], 'A weathered heap of boulders as tall as a giraffe’s shoulder.'),
  bigRock('mossy_crag', 'Mossy Crag', 'Moss Crag', 260, 'Highland / Rainforest', 'mossy_rock', [2, 2], 'A damp grey crag with ferns in the cracks.'),
  bigRock('iceberg_block', 'Iceberg', 'Iceberg', 280, 'Tundra', 'glacier_rock', [2, 2], 'Great blocks of blue ice.'),
  bigRock('canyon_arch', 'Canyon Arch', 'Canyon Arch', 420, 'Desert', 'savannah_rock', [3, 2], 'A natural bridge of red sandstone.'),
  bigRock('waterfall_cliff', 'Waterfall Cliff', 'Waterfall', 650, 'Rainforest / Highland', 'mossy_rock', [3, 2], 'A mossy cliff with falling water. Animals can drink here.', 'base', 'drinker'),
  bigRock('volcanic_vent', 'Lava Vent', 'Lava Vent', 380, 'Prehistoric', 'volcanic_rock', [2, 2], 'It glows and smokes, but it’s quite safe.', 'dinoDigs'),

  // More shelters
  {
    id: 'stone_lodge', footprint: [3, 3], name: 'Great Stone Lodge', shortName: 'Stone Lodge', kind: 'shelter', cost: 1450, biome: 'All Biomes', capacity: 12, pack: 'base',
    primaryColor: '#b0a48c', accentColor: '#6b4a2c', description: 'Two elephant-sized doors and room for 12 animals.',
  },
  {
    id: 'bamboo_pavilion', footprint: [2, 2], name: 'Bamboo Pavilion', shortName: 'Pavilion', kind: 'shelter', cost: 520, biome: 'Highland', capacity: 5, pack: 'base',
    primaryColor: '#4f8a72', accentColor: '#cbbd62', description: 'A two-tiered roof on bamboo posts (Capacity: 5 animals).',
  },
  {
    id: 'burrow_mound', name: 'Burrow', shortName: 'Burrow', kind: 'shelter', cost: 160, biome: 'All Biomes', capacity: 2, pack: 'base',
    primaryColor: '#7a9a3c', accentColor: '#6b4a2c', description: 'A grassy mound with a hole in it. Fits where nothing else will (Capacity: 2 animals).',
  },

  // More toys
  {
    id: 'sunning_deck', footprint: [2, 2], name: 'Sunning Deck', shortName: 'Sun Deck', kind: 'toy', cost: 290, biome: 'All Biomes', pack: 'base',
    primaryColor: '#d0a26a', accentColor: '#7a5636', description: 'Two platforms and a ramp for animals that like the high seat.',
  },
  {
    id: 'termite_mound', name: 'Termite Mound', shortName: 'Termites', kind: 'toy', cost: 110, biome: 'Savannah', pack: 'base',
    primaryColor: '#b5673a', accentColor: '#4a2a18', description: 'Filled with snacks. Anteaters and apes will work at it for hours.',
  },

  // Care
  care('feeding_station', 'Feeding Station', 'Feeder', 220, 'feeder', '#a35a3c', 'Hay, greens and fruit under a roof. Animals get hungry half as fast.', [2, 1]),
  care('water_trough', 'Water Trough', 'Water', 90, 'drinker', '#a5a196', 'Fresh water without digging a pond.'),
  care('shade_sail', 'Shade Sail', 'Shade Sail', 240, 'shade', '#e8b04a', 'A cool spot. Animals rest faster and mind the crowds less.', [2, 2]),
  care('mud_wallow', 'Mud Wallow', 'Mud Wallow', 180, 'wallow', '#7a5636', 'A good roll keeps skin healthy. Health recovers faster, and it’s fun.', [2, 2]),
  care('keeper_station', 'Keeper’s Station', 'Keeper Hut', 340, 'clinic', '#4b8a5a', 'First aid and a broom. Sick animals recover here and there’s half the mess.'),
  care('exhibit_sign', 'Exhibit Sign', 'Sign', 120, 'sign', '#2f6b3f', 'Tells guests what they’re looking at. They enjoy it more and give more.'),
  {
    id: 'sea_arch', footprint: [2, 2], name: 'Sea Arch', shortName: 'Sea Arch', kind: 'marine_item', cost: 260, biome: 'Marine', pack: 'marineMania',
    countsAs: 'coral_reef', primaryColor: '#7f8c94', accentColor: '#d8657a', description: 'A coral-covered arch to swim through.',
  },
];
