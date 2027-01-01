import { care, type Entry } from './moreScenery';

/** Things for aviaries. Birds fly up to the perches; see PERCHES for how high they sit. */
export const AVIARY_SCENERY: readonly Entry[] = [
  { id: 'perch_tree', name: 'Perching Tree', shortName: 'Perch Tree', kind: 'toy', cost: 140, biome: 'All Biomes', pack: 'base', primaryColor: '#8a7358', accentColor: '#5f4c38', description: 'A bare old tree to land on and watch the guests from.' },
  { id: 'rope_perches', name: 'Rope Swing Perches', shortName: 'Rope Perch', kind: 'toy', cost: 110, biome: 'All Biomes', pack: 'base', primaryColor: '#c9a468', accentColor: '#7a5636', description: 'Swinging rings and ropes for parrots and small gliders.' },
  { id: 'nest_box', name: 'Nest Boxes', shortName: 'Nest Boxes', kind: 'shelter', cost: 180, biome: 'All Biomes', capacity: 6, pack: 'base', primaryColor: '#a9794a', accentColor: '#5a3c22', description: 'Six snug boxes on a pole (Capacity: 6 birds).' },
  { id: 'giant_nest', footprint: [2, 2], name: 'Giant Nest', shortName: 'Giant Nest', kind: 'shelter', cost: 420, biome: 'All Biomes', capacity: 6, pack: 'base', primaryColor: '#8d6f46', accentColor: '#5a4428', description: 'A platform of branches for eagles and pterosaurs (Capacity: 6 animals).' },
  { id: 'roost_cliff', footprint: [2, 2], name: 'Roosting Cliff', shortName: 'Roost Cliff', kind: 'rock', cost: 360, biome: 'All Biomes', countsAs: 'savannah_rock', pack: 'base', primaryColor: '#9a8f80', accentColor: '#63594c', description: 'Ledges high up, for condors, puffins and pterosaurs.' },
  care('seed_feeder', 'Hanging Feeder', 'Bird Feeder', 90, 'feeder', '#a5673c', 'Seeds, fruit and nuts. Birds get hungry half as fast.'),
  care('bird_bath', 'Bird Bath', 'Bird Bath', 80, 'drinker', '#b9b4a8', 'For a drink and a splash.'),
];
