import type { SceneryConfig } from './scenery';

type Entry = SceneryConfig & { pack: 'base' | 'dinoDigs' | 'marineMania' };

const plant = (id: string, name: string, shortName: string, cost: number, biome: string, countsAs: string, description: string, pack: Entry['pack'] = 'base'): Entry => ({
  id, name, shortName, cost, biome, countsAs, description, pack,
  kind: 'foliage', primaryColor: '#5c8c38', accentColor: '#7b5834',
});

/** Extra plants, rocks, toys and shelters. `countsAs` names the original item that animals treat it as. */
export const MORE_SCENERY: readonly Entry[] = [
  plant('birch_tree', 'Silver Birch', 'Birch', 60, 'Woodland', 'deciduous_oak', 'Slim white trunks for woodland animals.'),
  plant('maple_tree', 'Red Maple', 'Maple', 75, 'Woodland', 'deciduous_oak', 'Autumn colour all year round.'),
  plant('willow_tree', 'Weeping Willow', 'Willow', 80, 'Wetland', 'deciduous_oak', 'Trailing branches for the water’s edge.'),
  plant('cherry_tree', 'Cherry Blossom', 'Cherry', 95, 'Highland', 'bamboo_grove', 'Pink blossom that suits highland animals.'),
  plant('baobab_tree', 'Baobab', 'Baobab', 140, 'Savannah', 'acacia_tree', 'A huge swollen trunk with a tiny crown.'),
  plant('savannah_grass', 'Tall Savannah Grass', 'Tall Grass', 30, 'Savannah', 'acacia_tree', 'Golden tussocks to hide in.'),
  plant('saguaro_cactus', 'Saguaro Cactus', 'Cactus', 55, 'Desert', 'acacia_tree', 'Arms up. Desert animals feel at home.'),
  plant('desert_shrub', 'Desert Shrub', 'Desert Shrub', 35, 'Desert', 'acacia_tree', 'Dry, silvery and tough.'),
  plant('kapok_tree', 'Kapok Tree', 'Kapok', 130, 'Rainforest', 'rainforest_palm', 'A rainforest giant with buttress roots.'),
  plant('orchid_bush', 'Orchid Bush', 'Orchids', 50, 'Rainforest', 'rainforest_palm', 'Glossy leaves and magenta flowers.'),
  plant('reed_bed', 'Reed Bed', 'Reeds', 35, 'Wetland', 'deciduous_oak', 'Bulrushes for marshy corners.'),
  plant('fir_sapling', 'Young Fir', 'Young Fir', 40, 'Coniferous', 'snow_pine', 'Small enough to crowd close together.'),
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
    id: 'grand_barn', name: 'Grand Barn', shortName: 'Big Barn', kind: 'shelter', cost: 780, biome: 'All Biomes', capacity: 8, pack: 'base',
    primaryColor: '#a5483a', accentColor: '#e9e2cf', description: 'Room for a whole herd (Capacity: 8 animals).',
  },
  {
    id: 'thatched_hut', name: 'Thatched Shelter', shortName: 'Thatch Hut', kind: 'shelter', cost: 440, biome: 'Savannah', capacity: 5, pack: 'base',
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
    id: 'climbing_frame', name: 'Climbing Tower', shortName: 'Climb Tower', kind: 'toy', cost: 260, biome: 'Rainforest', pack: 'base',
    primaryColor: '#a87444', accentColor: '#d8b06a', description: 'Platforms and ropes for animals that like to look down on you.',
  },
  {
    id: 'kelp_forest', name: 'Kelp Forest', shortName: 'Kelp', kind: 'marine_item', cost: 90, biome: 'Marine Tank', pack: 'marineMania',
    countsAs: 'coral_reef', primaryColor: '#5f8a3a', accentColor: '#9bb04a', description: 'Tall swaying fronds. As good as coral to a sea creature.',
  },
  {
    id: 'sunken_ship', name: 'Sunken Galleon', shortName: 'Shipwreck', kind: 'marine_item', cost: 360, biome: 'Marine Tank', pack: 'marineMania',
    countsAs: 'marine_buoy', primaryColor: '#7a5a3a', accentColor: '#c9a24a', description: 'A wreck to explore. Counts as a toy.',
  },
];
