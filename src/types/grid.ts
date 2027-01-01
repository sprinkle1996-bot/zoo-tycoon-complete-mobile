export const TERRAIN_TYPES = [
  'grass',
  'savannah',
  'sand',
  'dirt',
  'rainforest',
  'deciduous',
  'coniferous',
  'snow',
  'fresh_water',
  'salt_water',
  'asphalt',
  'concrete',
  'lawn',
  'meadow',
  'clover',
  'dry_prairie',
  'red_sand',
  'pebble_beach',
  'mud',
  'cracked_clay',
  'scree',
  'volcanic_ash',
  'moss',
  'fern_floor',
  'leaf_litter',
  'pine_needles',
  'ice',
  'tundra_heath',
  'swamp_water',
  'glacier_water',
  'lagoon_water',
] as const;

export type TerrainType = (typeof TERRAIN_TYPES)[number];

export const PATH_TYPES = [
  'dirt_path',
  'asphalt_path',
  'brick_path',
  'cobble_path',
  'gravel_path',
  'slate_path',
  'boardwalk',
  'herringbone_path',
  'yellow_brick_path',
  'flagstone_path',
  'river_stone_path',
  'hex_path',
  'terracotta_path',
  'checker_path',
  'marble_path',
  'mosaic_path',
  'concrete_path',
  'woodchip_path',
  'sand_path',
  'shell_path',
  'stepping_path',
  'log_path',
  'rainbow_path',
  'paw_path',
  'dino_path',
  'play_path',
  'bamboo_walk',
  'steel_walk',
  'causeway_path',
] as const;

export type PathType = (typeof PATH_TYPES)[number];

export type CardinalEdge = 'n' | 'e' | 's' | 'w';

export interface FenceSegment {
  fenceId: string;
  health: number; // 0..100
  isGate?: boolean;
  isPowered?: boolean; // Dinosaur Digs electrified fences
  isTankWall?: boolean; // Marine Mania tank walls
  h?: number; // Chosen fence height, 1..4 (2 = standard). Tank walls follow the tank's depth instead.
  isPerimeterWall?: boolean; // Outer Zoo Perimeter Wall (indestructible, valid exhibit boundary)
}

export interface TileEdges {
  n: FenceSegment | null;
  e: FenceSegment | null;
  s: FenceSegment | null;
  w: FenceSegment | null;
}

/** Ground height at the tile's corners: (x,y), (x+1,y), (x+1,y+1), (x,y+1). */
export type Corners = [number, number, number, number];

export interface TileData {
  x: number;
  y: number;
  terrain: TerrainType;
  corners: Corners;
  elevation: number; // Average of the corners; set through TileMap, never directly
  path: PathType | null;
  waterDepth: number; // 0 for land/shallow, 1..6 for Marine Mania tanks
  edges: TileEdges;
  exhibitId: string | null;
  tankLevel: number; // Wall height of the marine tank this tile is part of, 0 elsewhere
  roofPx?: number; // Height of the eaves above sea level if it lies in an aviary
  isEntrance: boolean;
  isLocked: boolean; // Entrance / border tiles that cannot be bulldozed
  isExterior?: boolean; // Decorative unbuildable exterior border outside the Zoo Perimeter Wall
  variant: number; // Deterministic 0..3 texture variant
}

export interface TileCoord {
  x: number;
  y: number;
}
