import type { LiveShow } from '../world/marineShows';
import type { TankEntry } from '../world/tankLadder';
import type { ScenePerk } from '../data/base/scenery';
import type { PathType, TerrainType, TileCoord } from './grid';

export type ExpansionPack = 'base' | 'dinoDigs' | 'marineMania';

export type FenceId =
  | 'low_chainlink'
  | 'high_chainlink'
  | 'wooden_post'
  | 'concrete_wall'
  | 'viewing_glass'
  | 'aviary_mesh'
  | 'aviary_glass'
  | 'exhibit_gate'
  | 'electric_medium'
  | 'electric_reinforced'
  | 'tank_plexiglass'
  | 'tank_concrete'
  | 'tank_portal';

export type SceneryKind = 'foliage' | 'rock' | 'shelter' | 'toy' | 'care' | 'marine_item';

export type SceneryId = string;
export type BuildingId = string;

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
  /** North-west corner of the tiles it stands on. */
  x: number;
  y: number;
  /** Which way the front looks: 0 south, 1 east, 2 north, 3 west. */
  facing?: Facing;
  /** From an older save, where there was no room for its full size: squeezed onto one tile. */
  small?: true;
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
  /** Which way the front looks: 0 south, 1 east, 2 north, 3 west. */
  facing?: Facing;
  /** Height of a monorail station, where the player has chosen one. */
  railLevel?: number;
}

export type Facing = 0 | 1 | 2 | 3;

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
  /** 0..100: grows while it is unhappy enough to want out. At 100 it tries the fence. */
  restless?: number;
  /** Seconds its exhibit has stood open. */
  looseFor?: number;
  /** Seconds a flying animal has been without a roof. */
  roofless?: number;
  /** Where it was before it got out. */
  homeX?: number;
  homeY?: number;
  isSick: boolean;
  /** Rest before the next litter, in seconds. Counts for males. */
  breedCooldown: number;
  /** Seconds to the next look at mates and young, and looks left to mourn a lost mate. */
  breedCheck?: number;
  mourning?: number;
  mateId?: string;
  fatherId?: string;
  motherId?: string;
  /** An egg that staff have seen to. Without that, or an incubator, it never hatches. */
  tended?: boolean;
  wanderTimer: number;
  /** Shelter it is on its way to for the night, and the one it is asleep in. */
  bedtimeIn?: string;
  insideOf?: string;
  /** Height above the ground of an animal that flies, in world pixels, and the height it is making for. */
  alt?: number;
  soar?: number;
  /** Turns left before it comes down. Undefined while it isn't flying. */
  aloft?: number;
  /** Height of the place it lands on. */
  roost?: number;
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
  /** Where they have set out for: an attraction, or a good spot at an exhibit to spend some time. */
  plan?: { x: number; y: number; steps: number; exhibitId?: string; stay?: number };
  /** Stations they mean to take the monorail from and to, and whether they have thought about it for this outing. */
  ride?: { from: string; to: string };
  weighed?: string;
  /** On a platform, or in a train once it has a number. */
  rail?: { at: string; to: string; train?: number; since: number };
  /** Exhibits they have spent time at. */
  been?: string[];
  /** Tour guide they are following. */
  guideId?: string;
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
  /** Corners still to walk to on the way to the target, and what that way was worked out for. */
  way?: { x: number; y: number }[];
  wayFor?: { x: number; y: number; stamp: number };
  /** The target can't be reached on foot. */
  stranded?: boolean;
  /** A guide's tour: exhibits still to visit, and where to stand at the next one. */
  tour?: { stops: string[]; spot: { x: number; y: number }; led: number; talk?: number; next?: string };
  /** Rounds done on the present dive. */
  dives?: number;
  /** Climbing into or out of a tank. */
  entry?: TankEntry;
  /** Loose animal they are after. */
  chasing?: string;
  /** Exhibit a keeper, scientist or specialist is looking after or going to, and the one left last. */
  boundFor?: string;
  doneAt?: string;
  /** Tank the player sent them to. */
  calledTo?: string;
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

/** Running costs and house rules of an exhibit. Numbers are levels, 0..2. */
export interface ExhibitCare {
  diet: 0 | 1 | 2;
  enrichment: 0 | 1 | 2;
  breeding: 0 | 1 | 2;
  talks: boolean;
}

/** A shelter animals can go into. */
export interface ExhibitDen {
  id: string;
  capacity: number;
  /** Middle of the shelter. */
  x: number;
  y: number;
  /** Middle of the tile in front of the way in. */
  doorX: number;
  doorY: number;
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
  /** Walls of aviary panels all round, and so a roof on top. */
  isAviary: boolean;
  aviaryKind?: 'mesh' | 'glass';
  /** Height of the eaves, in world pixels above sea level. */
  roofPx: number;
  /** Places to sit up high, for those that fly. */
  perches: { x: number; y: number; up: number }[];
  isHybridTank: boolean;
  avgWaterDepth: number;
  waterCleanliness: number; // 0..100
  filterCount: number;
  toyCount: number;
  hoopCount: number;
  incubatorCount: number;
  hasGrandstand: boolean;
  showRating: number; // 0..100
  /** Seconds the current show still has to go. */
  showActiveTimer: number;
  show?: LiveShow;
  /** Seconds until the animals are ready for another. */
  showRest?: number;
  terrainCounts: Partial<Record<TerrainType, number>>;
  foliageCount: number;
  foliageById: Partial<Record<SceneryId, number>>;
  rockCount: number;
  rockById: Partial<Record<SceneryId, number>>;
  shelters: SceneryId[];
  shelterCapacity: number;
  care: ExhibitCare;
  /** Care items present, by what they do. */
  perks: Partial<Record<ScenePerk, number>>;
  /** Different kinds of plants, rocks and reef. */
  sceneryKinds: number;
  toyKinds: number;
  /** 0..5, see exhibitGoals. */
  stars: number;
  /** Tiles animals walk round. */
  solid: Set<string>;
  dens: ExhibitDen[];
  /** Where animals go to play, eat and drink. */
  spots: { toy: TileCoord[]; feeder: TileCoord[]; drinker: TileCoord[] };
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
  facing?: Facing;
  segments?: StagedFenceEdge[];
  valid: boolean;
  invalidReason?: string;
}

export interface MonthlyLedger {
  admissions: number;
  concessions: number;
  gifts: number;
  /** Animals sold. */
  sales: number;
  animalUpkeep: number;
  buildingUpkeep: number;
  staffSalaries: number;
  loanInterest: number;
  constructionCosts: number;
  researchCosts: number;
}

export type PathOrTerrain = PathType | TerrainType;
