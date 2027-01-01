import type { Entry } from '../base/moreScenery';

/** Headings that tank items are listed under. */
export const REEF_GROUPS = ['Equipment', 'Coral', 'Sea plants', 'Rocks', 'Ruins and wrecks', 'Toys'] as const;
export type ReefGroup = (typeof REEF_GROUPS)[number];

type Size = readonly [number, number];
type Role = 'coral_reef' | 'marine_buoy';

const make = (group: ReefGroup, countsAs: Role, id: string, name: string, shortName: string, cost: number, footprint: Size | undefined, description: string): Entry & { group: ReefGroup } => ({
  id, name, shortName, cost, countsAs, footprint, group,
  description: countsAs === 'marine_buoy' ? `${description} Counts as a toy.` : description,
  kind: 'marine_item', biome: 'Marine', pack: 'marineMania', primaryColor: '#7f8c94', accentColor: '#d8657a',
});
const coral = (...a: [string, string, string, number, Size | undefined, string]) => make('Coral', 'coral_reef', ...a);
const weed = (...a: [string, string, string, number, Size | undefined, string]) => make('Sea plants', 'coral_reef', ...a);
const rock = (...a: [string, string, string, number, Size | undefined, string]) => make('Rocks', 'coral_reef', ...a);
const ruin = (...a: [string, string, string, number, Size | undefined, string]) => make('Ruins and wrecks', 'marine_buoy', ...a);
const toy = (...a: [string, string, string, number, Size | undefined, string]) => make('Toys', 'marine_buoy', ...a);

/** Things to furnish a tank with. */
export const REEF_SCENERY: readonly (Entry & { group: ReefGroup })[] = [
  coral('brain_coral', 'Brain Coral', 'Brain Coral', 80, undefined, 'A wrinkled green dome, hundreds of years old.'),
  coral('staghorn_coral', 'Staghorn Coral', 'Staghorn', 90, undefined, 'Branching antlers that small fish hide in.'),
  coral('sea_fan', 'Sea Fan', 'Sea Fan', 95, undefined, 'A lacy purple fan that faces the current.'),
  coral('tube_sponge', 'Tube Sponges', 'Sponges', 85, undefined, 'A cluster of bright yellow and violet chimneys.'),
  coral('mushroom_coral', 'Mushroom Coral', 'Mushroom Coral', 75, undefined, 'Flat, frilled caps in teal and red.'),
  coral('fire_coral', 'Fire Coral', 'Fire Coral', 90, undefined, 'Upright blades of orange with pale tips.'),
  coral('soft_coral', 'Soft Coral Tree', 'Soft Coral', 100, undefined, 'A puffy pink tree that sways with the water.'),
  coral('giant_brain_coral', 'Giant Brain Coral', 'Big Brain Coral', 260, [2, 2], 'As big as a car, with smaller domes around it.'),
  coral('staghorn_thicket', 'Staghorn Thicket', 'Staghorn Field', 290, [2, 2], 'A whole field of branching coral.'),
  coral('pillar_coral', 'Pillar Coral', 'Pillar Coral', 300, [2, 2], 'Tall furry columns, like an underwater castle.'),
  coral('sea_fan_wall', 'Wall of Sea Fans', 'Fan Wall', 320, [3, 1], 'A row of great fans in every color.'),
  coral('rainbow_reef', 'Rainbow Reef', 'Rainbow Reef', 720, [3, 3], 'Every kind of coral, piled up into one bright hill.'),
  coral('barrier_reef', 'Barrier Reef', 'Barrier Reef', 1450, [5, 3], 'A long living wall. The showpiece of any large tank.'),

  weed('seagrass', 'Seagrass Patch', 'Seagrass', 45, undefined, 'A soft green meadow on the sand.'),
  weed('red_algae', 'Red Seaweed', 'Red Seaweed', 55, undefined, 'Ruffled crimson leaves.'),
  weed('giant_kelp', 'Giant Kelp', 'Giant Kelp', 260, [2, 2], 'Towering fronds that reach for the surface.'),
  weed('kelp_bed', 'Kelp Bed', 'Kelp Bed', 480, [3, 2], 'Thick enough to play hide and seek in.'),

  rock('live_rock', 'Live Rock', 'Live Rock', 70, undefined, 'Pitted stone crusted with pink algae.'),
  rock('starfish_rock', 'Starfish Rock', 'Starfish Rock', 85, undefined, 'Starfish and urchins cling to it.'),
  rock('sea_stack', 'Sea Stack', 'Sea Stack', 270, [2, 2], 'A lone spire of weathered rock.'),
  rock('thermal_vent', 'Black Smoker', 'Black Smoker', 380, [2, 2], 'Chimneys from the deep sea floor, glowing inside.'),
  rock('reef_ledge', 'Reef Ledge', 'Reef Ledge', 420, [3, 2], 'Stepped shelves with coral along the edge.'),
  rock('rock_tunnel', 'Swim-Through Tunnel', 'Rock Tunnel', 560, [3, 2], 'A long arch to swim through.'),

  ruin('treasure_chest', 'Treasure Chest', 'Treasure', 180, undefined, 'Burst open, with gold spilling onto the sand.'),
  ruin('amphora_pile', 'Ancient Jars', 'Ancient Jars', 120, undefined, 'Clay jars from a lost trading ship.'),
  ruin('old_anchor', 'Old Anchor', 'Anchor', 130, undefined, 'Rusty iron on a heavy chain.'),
  ruin('stone_head', 'Giant Stone Head', 'Stone Head', 440, [2, 2], 'Half buried and very solemn.'),
  ruin('poseidon_statue', 'Statue of Poseidon', 'Poseidon', 850, [2, 2], 'The sea god with his trident, in white marble.'),
  ruin('whale_skeleton', 'Whale Skeleton', 'Whale Bones', 900, [5, 2], 'Great ribs to swim between.'),
  ruin('sunken_plane', 'Sunken Plane', 'Sunken Plane', 1100, [4, 3], 'An old propeller plane, settled on the bottom.'),
  ruin('old_submarine', 'Old Submarine', 'Submarine', 1250, [5, 2], 'A retired yellow explorer with round windows.'),
  ruin('pirate_wreck', 'Pirate Wreck', 'Pirate Wreck', 1600, [5, 3], 'A broken hull with its mast down and cannons out.'),
  ruin('lost_city', 'Lost City', 'Lost City', 1900, [4, 4], 'Domes, towers and a grand gate from a drowned city.'),

  toy('bubble_maker', 'Bubble Maker', 'Bubbles', 160, undefined, 'Sends up a curtain of bubbles to play in.'),
  toy('float_rings', 'Floating Rings', 'Rings', 120, undefined, 'Bright rings to push, toss and wear.'),
  toy('haul_out_dock', 'Floating Dock', 'Float Dock', 320, [2, 2], 'A raft to climb out on and sunbathe.'),
  toy('ice_floe', 'Floating Ice', 'Ice Floe', 340, [2, 2], 'A slab of ice for cold-water animals.'),
];

const KNOWN: Readonly<Record<string, ReefGroup>> = {
  water_filter: 'Equipment',
  show_hoop: 'Equipment',
  marine_buoy: 'Toys',
  giant_clam: 'Toys',
  kelp_forest: 'Sea plants',
  sea_arch: 'Rocks',
  sea_cave: 'Rocks',
  mermaid_statue: 'Ruins and wrecks',
  sunken_ship: 'Ruins and wrecks',
  sunken_temple: 'Ruins and wrecks',
  diving_bell: 'Ruins and wrecks',
};
const NEW = new Map(REEF_SCENERY.map((s) => [s.id as string, s.group]));

export function reefGroup(id: string): ReefGroup {
  return KNOWN[id] ?? NEW.get(id) ?? 'Coral';
}

/** Tank items that float. All others rest on the bottom. */
export const FLOATING: ReadonlySet<string> = new Set(['water_filter', 'marine_buoy', 'show_hoop', 'float_rings', 'haul_out_dock', 'ice_floe']);
