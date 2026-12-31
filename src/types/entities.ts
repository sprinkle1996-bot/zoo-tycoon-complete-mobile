import type { PathType, TerrainType, TileCoord } from './grid';

export type ExpansionPack = 'base' | 'dinoDigs' | 'marineMania';

export type FenceId =
  | 'low_chainlink'
  | 'high_chainlink'
  | 'wooden_post'
  | 'concrete_wall'
  | 'viewing_glass'
  | 'exhibit_gate'
  | 'electric_medium'
  | 'electric_reinforced'
  | 'tank_plexiglass'
  | 'tank_concrete'
  | 'tank_portal';

export type SceneryKind = 'foliage' | 'rock' | 'shelter' | 'toy' | 'marine_item';

export type SceneryId =
  | 'acacia_tree'
  | 'bamboo_grove'
  | 'rainforest_palm'
  | 'deciduous_oak'
  | 'snow_pine'
  | 'savannah_rock'
  | 'mossy_rock'
  | 'glacier_rock'
  | 'rock_cave'
  | 'icy_shelter'
  | 'wood_shelter'
  // Enrichment Toys
  | 'lion_rock'
  | 'sunken_log'
  | 'enrichment_ball'
  | 'jungle_gym'
  // Dinosaur Digs
  | 'prehistoric_fern'
  | 'cycad_palm'
  | 'monkey_puzzle'
  | 'volcanic_rock'
  | 'dino_shelter'
  | 'egg_incubator'
  // Marine Mania
  | 'water_filter'
  | 'marine_buoy'
  | 'show_hoop'
  | 'coral_reef'
  | 'mermaid_statue';

export type BuildingId =
  | 'burger_stand'
  | 'lemonade_kiosk'
  | 'gift_shop'
  | 'restroom'
  | 'park_bench'
  | 'trash_can'
  | 'donation_box'
  | 'show_grandstand';

export type StaffRole =
  | 'zookeeper'
  | 'maintenance'
  | 'tour_guide'
  | 'scientist'
  | 'marine_specialist';

export type BaseAnimalId = string;
export type DinoAnimalId = string;
export type MarineAnimalId = string;
export type AnimalId = string;

export interface PlacedScenery {
  id: string;
  sceneryId: SceneryId;
  x: number;
  y: number;
}

export interface PlacedBuilding {
  id: string;
  buildingId: BuildingId;
  x: number;
  y: number;
  totalVisits: number;
  totalRevenue: number;
  itemPrice?: number;
  monthlyRevenue?: number;
}

export type AnimalSex = 'M' | 'F';

export type AnimalAIState =
  | 'Walking'
  | 'Swimming'
  | 'Eating'
  | 'Drinking'
  | 'Playing'
  | 'Sleeping'
  | 'Angry'
  | 'Escaped'
  | 'Incubating';

export type CharacterEmote =
  | 'happy'
  | 'neutral'
  | 'sad'
  | 'hungry'
  | 'thirsty'
  | 'bathroom'
  | 'escape'
  | 'sick'
  | 'zzz';

export type CharacterFacing4 = 'NE' | 'NW' | 'SE' | 'SW';

export interface AnimalEntity {
  id: string;
  speciesId: AnimalId;
  name: string;
  sex: AnimalSex;
  x: number;
  y: number;
  targetX: number;
  targetY: number;
  facingLeft: boolean;
  facingDir?: CharacterFacing4;
  emote?: CharacterEmote | null;
  emoteTimer?: number;
  exhibitId: string | null;
  hunger: number; // 0..100
  thirst: number; // 0..100
  happiness: number; // 0..100
  health: number; // 0..100
  suitability: number; // 0..100
  privacy: number; // 0..100
  energy: number; // 0..100
  fun: number; // 0..100 (Enrichment / Toys need)
  aiState: AnimalAIState;
  ageMonths: number;
  isBaby: boolean;
  isPregnant: boolean;
  pregnancyProgress: number; // 0..100
  isEgg: boolean; // Dinosaur Digs egg awaiting Scientist hatching
  eggProgress: number; // 0..100
  trainingLevel: number; // 0..100 for Marine Mania show animals
  isEscaped: boolean;
  isSick: boolean;
  breedCooldown: number;
  wanderTimer: number;
  needsCleanCount: number;
}

export interface GuestThought {
  text: string;
  date: string;
  tone: 'good' | 'neutral' | 'bad';
}

export interface GuestEntity {
  id: string;
  name: string;
  ageGroup: 'Adult' | 'Child';
  gender?: 'M' | 'F';
  favoriteAnimal: AnimalId;
  x: number;
  y: number;
  targetX: number;
  targetY: number;
  facingDir?: CharacterFacing4;
  shirtColor: string;
  pantsColor?: string;
  hairColor?: string;
  hatColor: string;
  emote?: CharacterEmote | null;
  emoteTimer?: number;
  hunger: number;
  thirst: number;
  restroom: number;
  energy: number;
  fun: number;
  happiness: number;
  cash: number;
  moneySpent: number;
  inventory: string[];
  visitedExhibits: string[];
  thought: string;
  thoughts: GuestThought[];
  timeInPark: number;
  leaving: boolean;
  seenSpecies: string[];
  moveTimer: number;
  decisionTimer: number;
  /** Set on family members: the guest they walk with. */
  leaderId?: string;
}

export interface StaffDuties {
  feedAnimals: boolean;
  cleanExhibits: boolean;
  healAnimals: boolean;
  sweepTrash: boolean;
  repairFences: boolean;
  emptyBins: boolean;
  hatchEggs: boolean;
  trainAnimals: boolean;
  leadTours: boolean;
}

export interface StaffEntity {
  id: string;
  role: StaffRole;
  name: string;
  x: number;
  y: number;
  targetX: number;
  targetY: number;
  facingDir?: CharacterFacing4;
  status: string;
  actionTimer: number;
  assignedExhibitId: string | null;
  assignedExhibitIds: string[];
  duties: StaffDuties;
}

export interface LitterItem {
  id: string;
  x: number;
  y: number;
  isAnimalWaste: boolean;
}

export interface SuitabilityBreakdown {
  score: number;
  terrainScore: number;
  foliageScore: number;
  rockScore: number;
  shelterScore: number;
  spaceScore: number;
  fenceScore: number;
  socialScore: number;
  tips: string[];
}

export interface ExhibitInfo {
  id: string;
  name: string;
  customName?: string;
  tileKeys: Set<string>;
  tiles: TileCoord[];
  hasGate: boolean;
  gateCoord: TileCoord | null;
  minFenceStrength: number;
  avgFenceHealth: number; // 0..100
  /** Lowest fence section, in world pixels: what a climber or jumper has to clear. */
  lowestFencePx: number;
  /** Chosen height of the lowest section, 1..4. */
  fenceHeight: number;
  avgElevation: number;
  damagedFenceCount: number;
  isElectrified: boolean;
  isPowered: boolean;
  isTank: boolean;
  isHybridTank: boolean;
  avgWaterDepth: number;
  waterCleanliness: number; // 0..100
  filterCount: number;
  toyCount: number;
  hoopCount: number;
  incubatorCount: number;
  hasGrandstand: boolean;
  showRating: number; // 0..100
  showActiveTimer: number;
  terrainCounts: Partial<Record<TerrainType, number>>;
  foliageCount: number;
  foliageById: Partial<Record<SceneryId, number>>;
  rockCount: number;
  rockById: Partial<Record<SceneryId, number>>;
  shelters: SceneryId[];
  shelterCapacity: number;
  animalIds: string[];
  suitabilityBySpecies: Record<string, SuitabilityBreakdown>;
  overallSuitability: number;
}

export interface StagedFenceEdge {
  x: number;
  y: number;
  edge: 'n' | 'e' | 's' | 'w';
  key: string;
  remove?: boolean;
}

export interface PendingPlacement {
  kind: 'animal' | 'scenery' | 'building' | 'staff' | 'fence_rect' | 'fence_gate' | 'fence_segments';
  itemId: string;
  label: string;
  cost: number;
  coord: TileCoord;
  edge?: 'n' | 'e' | 's' | 'w';
  endCoord?: TileCoord;
  segments?: StagedFenceEdge[];
  valid: boolean;
  invalidReason?: string;
}

export interface MonthlyLedger {
  admissions: number;
  concessions: number;
  gifts: number;
  animalUpkeep: number;
  buildingUpkeep: number;
  staffSalaries: number;
  loanInterest: number;
  constructionCosts: number;
  researchCosts: number;
}

export type PathOrTerrain = PathType | TerrainType;
