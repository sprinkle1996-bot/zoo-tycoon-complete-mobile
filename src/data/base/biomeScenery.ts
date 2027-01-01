import { bigRock, bigTree, care, plant, type Entry } from './moreScenery';

type Size = readonly [number, number];

const shelter = (id: string, name: string, shortName: string, cost: number, biome: string, footprint: Size, capacity: number, description: string, pack: Entry['pack'] = 'base'): Entry => ({
  id, name, shortName, cost, biome, footprint, capacity, description: `${description} (Capacity: ${capacity} animals)`, pack,
  kind: 'shelter', primaryColor: '#a5835a', accentColor: '#6b4a2c',
});

const toy = (id: string, name: string, shortName: string, cost: number, biome: string, footprint: Size | undefined, description: string, pack: Entry['pack'] = 'base', low?: true): Entry => ({
  id, name, shortName, cost, biome, footprint, description, pack, low,
  kind: 'toy', primaryColor: '#b78a54', accentColor: '#6b4a2a',
});

const reef = (id: string, name: string, shortName: string, cost: number, countsAs: 'coral_reef' | 'marine_buoy', footprint: Size | undefined, description: string): Entry => ({
  id, name, shortName, cost, countsAs, footprint, description,
  kind: 'marine_item', biome: 'Marine', pack: 'marineMania', primaryColor: '#7f8c94', accentColor: '#d8657a',
});

/** Items that give each biome its own plants, rocks, shelters, toys and care, several of them large. */
export const BIOME_SCENERY: readonly Entry[] = [
  // Savannah
  plant('fever_tree', 'Fever Tree', 'Fever Tree', 75, 'Savannah / Wetland', 'acacia_tree', 'Yellow-green bark and a light, airy crown.'),
  bigRock('pride_kopje', 'Great Kopje', 'Kopje', 620, 'Savannah', 'savannah_rock', [3, 3], 'An island of boulders in a sea of grass. The best lookout in the zoo.'),
  shelter('savannah_boma', 'Savannah Boma', 'Boma', 980, 'Savannah', [3, 3], 9, 'A great round house under a cone of thatch'),
  toy('fallen_acacia', 'Leaning Dead Tree', 'Dead Tree', 210, 'Savannah / Desert', [3, 1], 'Sun-bleached branches for cats to lounge on.'),
  care('waterhole', 'Waterhole', 'Waterhole', 380, 'drinker', '#3f9ec4', 'A wide pool where everyone meets to drink.', [3, 2], 'Savannah / Grassland'),

  // Rainforest
  { ...plant('giant_banyan', 'Giant Banyan', 'Giant Banyan', 620, 'Rainforest', 'rainforest_palm', 'One tree that looks like a whole forest, with dozens of hanging roots.'), footprint: [3, 3] },
  plant('banana_plant', 'Banana Plant', 'Banana', 60, 'Rainforest', 'rainforest_palm', 'Huge paddle leaves and a bunch of fruit.'),
  plant('tree_fern', 'Tree Fern', 'Tree Fern', 70, 'Rainforest / Highland', 'rainforest_palm', 'A feathery parasol for damp, shady corners.'),
  shelter('jungle_temple', 'Jungle Temple Ruin', 'Temple Ruin', 1250, 'Rainforest', [3, 3], 10, 'Mossy steps, vines and a cool dark hall'),
  toy('rope_bridge', 'Rope Bridge', 'Rope Bridge', 320, 'Rainforest', [3, 1], 'Swaying planks strung between two towers.'),
  toy('treehouse', 'Treehouse', 'Treehouse', 460, 'Rainforest / Woodland', [2, 2], 'A cabin in the branches with a ramp up to it.'),

  // Woodland
  bigTree('great_maple', 'Great Red Maple', 'Big Maple', 270, 'Woodland', 'deciduous_oak', 'A blaze of red that can be seen from the gate.'),
  plant('bramble_thicket', 'Bramble Thicket', 'Brambles', 35, 'Woodland', 'deciduous_oak', 'Dense cover, with blackberries.'),
  bigRock('mossy_boulders', 'Woodland Boulders', 'Boulders', 230, 'Woodland / Wetland', 'mossy_rock', [2, 2], 'Round stones under a blanket of moss.'),
  shelter('hollow_oak', 'Hollow Oak Den', 'Hollow Oak', 480, 'Woodland', [2, 2], 4, 'A doorway in the trunk of an enormous old tree'),
  toy('fallen_oak', 'Fallen Oak', 'Fallen Oak', 240, 'Woodland', [3, 1], 'A long mossy trunk to balance along.'),
  toy('great_stump', 'Giant Stump', 'Giant Stump', 190, 'Woodland / Coniferous', [2, 2], 'Steps cut round the side and mushrooms at the foot.'),

  // Coniferous
  plant('scots_pine', 'Scots Pine', 'Scots Pine', 70, 'Coniferous / Highland', 'snow_pine', 'Orange bark and blue-green clouds of needles.'),
  bigTree('douglas_fir', 'Giant Douglas Fir', 'Big Fir', 310, 'Coniferous', 'snow_pine', 'A deep green tower of a tree.'),
  bigRock('granite_dome', 'Granite Dome', 'Granite Dome', 400, 'Coniferous / Grassland', 'savannah_rock', [3, 2], 'A smooth grey whaleback polished by ice.'),
  bigRock('salmon_falls', 'Salmon Falls', 'Salmon Falls', 560, 'Coniferous', 'savannah_rock', [3, 2], 'Three steps of rushing water. Animals can drink here.', 'base', 'drinker'),
  shelter('log_cabin', 'Log Cabin', 'Log Cabin', 760, 'Coniferous / Woodland', [3, 2], 7, 'Stout logs, a stone chimney and a wide door'),
  toy('log_pile', 'Log Pile', 'Log Pile', 150, 'Coniferous / Woodland', [2, 1], 'For clambering, clawing and marking.'),

  // Highland
  bigTree('great_cherry', 'Great Cherry Blossom', 'Big Cherry', 290, 'Highland', 'bamboo_grove', 'A pink cloud on a twisted trunk.'),
  plant('golden_larch', 'Golden Larch', 'Larch', 75, 'Highland / Coniferous', 'snow_pine', 'A conifer that turns gold.'),
  plant('rhododendron', 'Rhododendron', 'Rhododendron', 50, 'Highland', 'bamboo_grove', 'Mountain slopes in full flower.'),
  bigRock('mountain_peak', 'Mountain Peak', 'Mountain', 900, 'Highland', 'mossy_rock', [3, 3], 'A snow-capped summit for goats, sheep and snow leopards.'),
  shelter('mountain_cave', 'Mountain Cave', 'Mtn Cave', 820, 'Highland / Coniferous', [3, 2], 8, 'A deep cave under grey crags'),
  toy('cliff_steps', 'Climbing Ledges', 'Ledges', 380, 'Highland', [3, 2], 'Stone shelves, each higher than the last.'),

  // Tundra
  plant('arctic_heath', 'Arctic Heath', 'Arctic Heath', 35, 'Tundra', 'snow_pine', 'Red cushions poking through the snow.'),
  plant('frosted_birch', 'Frosted Birch', 'Frost Birch', 70, 'Tundra', 'snow_pine', 'Every twig white with frost.'),
  { ...bigRock('snow_drift', 'Snow Drift', 'Snow Drift', 50, 'Tundra', 'glacier_rock', [1, 1], 'A heap of soft snow.'), footprint: undefined },
  bigRock('glacier_wall', 'Glacier Wall', 'Glacier', 540, 'Tundra', 'glacier_rock', [3, 2], 'A cliff of blue ice, cracked from top to bottom.'),
  shelter('ice_cave', 'Great Igloo', 'Great Igloo', 1050, 'Tundra', [3, 3], 10, 'Snow blocks outside, surprisingly snug inside'),
  toy('ice_slide', 'Ice Slide', 'Ice Slide', 340, 'Tundra', [3, 2], 'Up the steps, down on the belly. Penguins queue for it.'),
  care('plunge_pool', 'Plunge Pool', 'Plunge Pool', 420, 'wallow', '#7fc4de', 'Ice-cold water for a dip. Health recovers faster, and it’s fun.', [3, 2], 'Tundra'),

  // Desert
  plant('date_palm', 'Date Palm', 'Date Palm', 80, 'Desert', 'acacia_tree', 'Heavy bunches of dates under grey-green fronds.'),
  plant('joshua_tree', 'Joshua Tree', 'Joshua Tree', 70, 'Desert', 'acacia_tree', 'Crooked arms tipped with spikes.'),
  plant('prickly_pear', 'Prickly Pear', 'Prickly Pear', 40, 'Desert', 'acacia_tree', 'Flat pads with bright pink fruit.'),
  bigTree('giant_saguaro', 'Giant Saguaro', 'Big Cactus', 240, 'Desert', 'acacia_tree', 'Two hundred years old and still growing arms.'),
  bigRock('desert_mesa', 'Desert Mesa', 'Mesa', 680, 'Desert', 'savannah_rock', [3, 3], 'A flat-topped tower in bands of red and orange.'),
  shelter('adobe_house', 'Adobe House', 'Adobe House', 690, 'Desert', [3, 2], 7, 'Thick clay walls that stay cool all day'),
  toy('dust_bath', 'Dust Bath', 'Dust Bath', 120, 'Desert / Savannah / Grassland', [2, 2], 'Fine sand to roll in.', 'base', true),
  care('oasis', 'Oasis', 'Oasis', 640, 'drinker', '#3fa9c4', 'A spring-fed pool ringed with date palms.', [3, 3], 'Desert'),

  // Grassland
  plant('prairie_grass', 'Prairie Grass', 'Prairie Grass', 30, 'Grassland', 'deciduous_oak', 'Tall bluestem that ripples in the wind.'),
  plant('wildflowers', 'Wildflower Patch', 'Wildflowers', 35, 'Grassland / Woodland', 'deciduous_oak', 'Poppies, daisies and cornflowers.'),
  bigTree('cottonwood', 'Great Cottonwood', 'Cottonwood', 250, 'Grassland / Wetland', 'deciduous_oak', 'The one big tree for miles around.'),
  bigRock('glacial_erratic', 'Lone Boulder', 'Lone Boulder', 220, 'Grassland', 'savannah_rock', [2, 2], 'Left behind by the ice. Ideal for an itchy flank.'),
  shelter('sod_house', 'Sod House', 'Sod House', 430, 'Grassland', [2, 2], 5, 'Built into a grassy bank'),
  toy('hay_bales', 'Hay Bales', 'Hay Bales', 110, 'Grassland', [2, 1], 'Climb them, butt them, eat them.'),
  care('wind_pump', 'Wind Pump', 'Wind Pump', 260, 'drinker', '#9aa4aa', 'Turns in the breeze and keeps its trough full.', undefined, 'Grassland / Desert'),

  // Wetland
  bigTree('mangrove', 'Mangrove', 'Mangrove', 280, 'Wetland / Rainforest', 'rainforest_palm', 'Stands on a tangle of stilts.'),
  bigTree('bald_cypress', 'Swamp Cypress', 'Cypress', 290, 'Wetland', 'deciduous_oak', 'A flared trunk hung with grey moss.'),
  plant('papyrus', 'Papyrus', 'Papyrus', 40, 'Wetland', 'rainforest_palm', 'Green fireworks on tall stems.'),
  shelter('beaver_lodge', 'Beaver Lodge', 'Lodge', 360, 'Wetland / Coniferous', [2, 2], 4, 'A dome of sticks and mud'),
  toy('driftwood', 'Driftwood', 'Driftwood', 120, 'Wetland / Tundra', [2, 1], 'Silvery, smooth and good to drag about.'),
  care('lily_pond', 'Lily Pond', 'Lily Pond', 260, 'drinker', '#3f8a7a', 'Still water, lily pads and pink flowers.', [2, 2], 'Wetland / Rainforest'),

  // Prehistoric
  bigTree('giant_tree_fern', 'Giant Tree Fern', 'Big Fern', 290, 'Prehistoric', 'prehistoric_fern', 'A fern as tall as a house.', 'dinoDigs'),
  bigRock('volcano', 'Smoking Volcano', 'Volcano', 980, 'Prehistoric', 'volcanic_rock', [3, 3], 'Glowing lava, real smoke, no danger at all.', 'dinoDigs'),
  { ...bigRock('amber_rock', 'Amber Crystals', 'Amber', 130, 'Prehistoric', 'volcanic_rock', [1, 1], 'Golden resin. Look closely for insects.', 'dinoDigs'), footprint: undefined },
  shelter('great_dino_cave', 'Great Dinosaur Cavern', 'Dino Cavern', 1900, 'Prehistoric', [4, 3], 12, 'The biggest den there is, with room for the biggest animals', 'dinoDigs'),
  toy('rib_cage', 'Giant Skeleton', 'Skeleton', 420, 'Prehistoric', [3, 2], 'Ribs tall enough to walk through.', 'dinoDigs'),
  toy('egg_nest', 'Giant Nest', 'Giant Nest', 260, 'Prehistoric', [2, 2], 'Model eggs to guard, roll and sit on.', 'dinoDigs'),
  care('hot_spring', 'Hot Spring', 'Hot Spring', 320, 'wallow', '#5fc0b4', 'Warm, steaming and good for old bones. Health recovers faster.', [2, 2], 'Prehistoric', 'dinoDigs'),

  // Marine
  reef('anemone_garden', 'Anemone Garden', 'Anemones', 110, 'coral_reef', undefined, 'Waving arms in pink and lime.'),
  reef('table_coral', 'Table Coral', 'Table Coral', 280, 'coral_reef', [2, 2], 'Wide shelves of coral on slender stems.'),
  reef('sea_cave', 'Sea Cave', 'Sea Cave', 420, 'coral_reef', [3, 2], 'A dark cave for shy swimmers.'),
  reef('giant_clam', 'Giant Clam', 'Giant Clam', 150, 'marine_buoy', undefined, 'It holds a pearl. Counts as a toy.'),
  reef('diving_bell', 'Old Diving Bell', 'Diving Bell', 220, 'marine_buoy', undefined, 'Brass and portholes. Counts as a toy.'),
  reef('sunken_temple', 'Sunken Temple', 'Sunken Temple', 780, 'marine_buoy', [3, 3], 'Columns to weave between. Counts as a toy.'),

  // Anywhere
  shelter('animal_house', 'Animal House', 'Animal House', 2200, 'All Biomes', [4, 3], 16, 'A modern house with skylights, for the largest herds'),
  toy('mega_gym', 'Mega Jungle Gym', 'Mega Gym', 520, 'All Biomes', [3, 3], 'Towers, ramps, nets and a tire swing at full elephant scale.'),
  care('feed_barn', 'Feed Barn', 'Feed Barn', 560, 'feeder', '#a35a3c', 'Hay by the ton. Animals get hungry half as fast.', [3, 2]),
  care('misting_arch', 'Misting Arch', 'Mist Arch', 260, 'shade', '#8fd0ea', 'A cool, fine spray. Animals rest faster and mind the crowds less.', [2, 1]),
  care('vet_clinic', 'Vet Clinic', 'Vet Clinic', 720, 'clinic', '#dfe6d6', 'A proper treatment room. Sick animals recover here and there’s half the mess.', [2, 2]),
];
