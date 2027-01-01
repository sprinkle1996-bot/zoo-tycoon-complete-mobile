import type { BiomeId } from '../data/biomes';
import type {
  AnimalId,
  BuildingId,
  ExpansionPack,
  FenceId,
  MonthlyLedger,
  PendingPlacement,
  SceneryId,
  StaffRole,
  StagedFenceEdge,
} from './entities';
import type { CardinalEdge, PathType, TerrainType, TileCoord } from './grid';

/** Simulation multiplier: paused, normal, fast, fastest. */
export type GameSpeed = 0 | 1 | 2 | 4;

export type AppView =
  | 'HOME'
  | 'FREEFORM_SETUP'
  | 'SCENARIO_SELECT'
  | 'LOAD_ZOO'
  | 'PLAYING';

export type BiomeTemplate =
  | 'grassy_plains'
  | 'open_field'
  | 'rolling_hills'
  | 'savannah_flats'
  | 'red_canyon'
  | 'coastal_beach'
  | 'lagoon_islands'
  | 'jungle_river'
  | 'marshland'
  | 'great_lake'
  | 'mountain_pass'
  | 'prehistoric_valley'
  | 'old_volcano'
  | 'arctic_tundra'
  | 'ice_fjord';

export interface EnabledPacks {
  base: true;
  dinoDigs: boolean;
  marineMania: boolean;
}

export type DockCategory =
  | 'construction'
  | 'animals'
  | 'exhibits'
  | 'staff'
  | 'buildings'
  | 'finances'
  | 'bulldoze';

export type ConstructionSubTab = 'terrain' | 'paths' | 'elevation' | 'land';
export type BuildingSubTab = 'food' | 'services' | 'attractions' | 'transport' | 'decor';
export type ExhibitSubTab = 'fences' | 'tanks' | 'aviaries' | 'biomes' | 'foliage' | 'rocks' | 'shelters' | 'toys' | 'care';

export type BrushSize = 1 | 2 | 3 | 5;
export type ElevationAction = 'raise' | 'lower' | 'cliff_up' | 'cliff_down' | 'flatten';
export type EnclosurePreset = 'single' | 'drag' | 6 | 8 | 10 | 12 | 14;

export interface FloatingFeedback {
  id: number;
  x: number;
  y: number;
  kind: 'happy' | 'sad';
  age: number;
  duration: number;
}

export interface LiveCostTooltip {
  x: number;
  y: number;
  text: string;
  tone: 'cost' | 'refund' | 'invalid';
}

export type ConfirmModalState =
  | {
      /** An animal is about to move in with others it can't live with */
      kind: 'bad_company';
      speciesId: string;
      exhibitName: string;
      why: string;
      move?: { animalId: string; coord: TileCoord };
    }
  | {
      kind: 'buy_land';
      width: number;
      height: number;
      cost: number;
    }
  | {
      kind: 'name_exhibit';
      exhibitId: string;
      defaultName: string;
      isTank: boolean;
    }
  | {
      kind: 'merge_exhibits';
      exhibitAId: string;
      exhibitAName: string;
      exhibitBId: string;
      exhibitBName: string;
      pendingAction: 'segments' | 'bulldoze';
      segments?: StagedFenceEdge[];
      fenceId?: FenceId;
      bulldozeCoord?: TileCoord;
      bulldozeBrush?: BrushSize;
    }
  | {
      kind: 'escape_warning';
      exhibitNames: string[];
      animalCount: number;
      pendingAction: 'segments' | 'bulldoze';
      segments?: StagedFenceEdge[];
      fenceId?: FenceId;
      bulldozeCoord?: TileCoord;
      bulldozeBrush?: BrushSize;
    };

export interface TopBannerMessage {
  id: number;
  text: string;
  tone: 'success' | 'alert';
  createdAt: number;
}

/** What a tap does to hand-built monorail track. */
export type TrackJob = 'lay' | 'up' | 'down' | 'remove';

export type ActiveTool =
  | { kind: 'pan' }
  | { kind: 'terrain'; terrain: TerrainType; brushSize: BrushSize }
  | { kind: 'path'; path: PathType }
  | { kind: 'elevation'; action: ElevationAction; brushSize: BrushSize }
  | { kind: 'fence'; fenceId: FenceId }
  | { kind: 'animal'; speciesId: AnimalId }
  | { kind: 'scenery'; sceneryId: SceneryId; /** Item being moved, rather than a new one. */ moveId?: string }
  | { kind: 'building'; buildingId: BuildingId }
  | { kind: 'staff'; role: StaffRole }
  | { kind: 'track'; job: TrackJob; /** Where the next stretch of track goes on from. */ from: TileCoord | null }
  | { kind: 'bulldoze'; brushSize: BrushSize }
  | { kind: 'relocate_animal'; animalId: string }
  | { kind: 'relocate_staff'; staffId: string }
  | { kind: 'assign_staff_exhibit'; staffId: string };

export interface CameraState {
  x: number;
  y: number;
  zoom: number;
  minZoom: number;
  maxZoom: number;
}

export interface GameDate {
  year: number;
  month: number; // 1..12
  day: number; // 1..30
  dayProgress: number; // 0..1
}

export interface EconomyStats {
  cash: number;
  unlimitedCash: boolean;
  admissionPrice: number;
  monthlyIncome: number;
  monthlyUpkeep: number;
  loanBalance: number;
  totalSpentConstruction: number;
  lastMonthLedger: MonthlyLedger;
  currentMonthLedger: MonthlyLedger;
  /** Closed months, oldest first (max 24). Missing on saves made before this field existed. */
  history?: MonthlyHistoryEntry[];
}

export interface MonthlyHistoryEntry {
  year: number;
  month: number;
  income: number;
  expenses: number;
  cash: number;
  guests: number;
  rating: number;
}

export interface ZooRatingBreakdown {
  animalScore: number; // 0..40 (40%)
  guestScore: number; // 0..35 (35%)
  varietyScore: number; // 0..15 (15%)
  cleanlinessScore: number; // 0..10 (10%)
}

export interface ZooMetrics {
  zooRating: number; // 0..100
  ratingBreakdown: ZooRatingBreakdown;
  guestCount: number;
  guestHappiness: number; // 0..100
  animalHappiness: number; // 0..100
  animalCount: number;
  exhibitCount: number;
  speciesCount: number;
  baseSpeciesCount: number;
  dinoSpeciesCount: number;
  marineSpeciesCount: number;
  avgDinoSuitability: number;
  bestShowRating: number;
  escapedCount: number;
  staffCount: number;
  cleanlinessRating: number; // 0..100
}

export interface ScenarioObjective {
  id: string;
  label: string;
  current: number;
  target: number;
  unit?: string;
  completed: boolean;
}

export type ScenarioId =
  | 'freeform'
  | 'small_zoo'
  | 'small_dino_zoo'
  | 'beach_resort_zoo'
  | 'maple_hollow'
  | 'dust_creek'
  | 'frostbite_point'
  | 'ember_ridge'
  | 'harbor_lights'
  | 'hillcrest_gardens'
  | 'red_mesa'
  | 'river_camp'
  | 'high_pass'
  | 'lagoon_resort'
  | 'sleeping_giant'
  | 'lakeside_jubilee'
  | 'in_the_black';

export interface ScenarioProgress {
  id: ScenarioId;
  title: string;
  pack: 'freeform' | 'base' | 'dinoDigs' | 'marineMania';
  description: string;
  monthLimit: number | null;
  elapsedMonths: number;
  status: 'active' | 'won' | 'failed';
  objectives: ScenarioObjective[];
}

export type InspectorTarget =
  | { kind: 'tile'; coord: TileCoord }
  | { kind: 'animal'; animalId: string }
  | { kind: 'exhibit'; exhibitId: string }
  | { kind: 'guest'; guestId: string }
  | { kind: 'staff'; staffId: string }
  | { kind: 'building'; buildingId: string }
  | { kind: 'scenery'; itemId: string }
  /** One side of a tile. `single` means changes are for that section only, not the whole fence. */
  | { kind: 'fence'; x: number; y: number; edge: CardinalEdge; single?: boolean; page?: 'size' }
  | null;

export interface OverlapCandidate {
  target: NonNullable<InspectorTarget>;
  label: string;
  kindLabel: string;
}

export interface ToastMessage {
  id: number;
  text: string;
  tone: 'info' | 'success' | 'warning' | 'error';
  createdAt: number;
}

export type ResearchFundingLevel = 'none' | 'low' | 'medium' | 'high';

export type ResearchCategoryId =
  | 'fences'
  | 'shelters_buildings'
  | 'toys_education'
  | 'animal_care'
  | 'dino_care'
  | 'marine_care';

export type ConservationCategoryId = 'endangered_animals' | 'foliage' | 'scenery';

export type ProgramCategoryId = ResearchCategoryId | ConservationCategoryId;
export type ProgramGroup = 'research' | 'conservation';

export interface ZooAward {
  id: string;
  title: string;
  description: string;
  cashGrant: number;
  unlocked: boolean;
  unlockedDate?: string;
}

export interface ResearchProject {
  id: string;
  group: ProgramGroup;
  category: ProgramCategoryId;
  categoryLabel: string;
  title: string;
  description: string;
  pointsRequired: number;
  bonusTag: string;
  cashGrant?: number;
}

export interface ResearchState {
  fundingLevel: ResearchFundingLevel;
  researchFunding: ResearchFundingLevel;
  conservationFunding: ResearchFundingLevel;
  monthlyCost: number;
  points: number;
  unlockedIds: string[];
  activeCategories: Record<ProgramCategoryId, boolean>;
  categoryPoints: Record<ProgramCategoryId, number>;
}

export interface ParkMessage {
  id: number;
  text: string;
  tone: 'success' | 'alert' | 'info';
  date: string;
  createdAt: number;
  target?: InspectorTarget;
}

export interface ProgramUnlockPopup {
  id: string;
  group: ProgramGroup;
  categoryLabel: string;
  title: string;
  description: string;
  bonusTag: string;
  cashGrant?: number;
}

export type MapRotation = 0 | 1 | 2 | 3;
export type AnimalRosterTab = 'base' | 'bonus' | 'world' | 'sky' | 'dino' | 'marine' | 'secret';

export interface GameState {
  appView: AppView;
  zooName: string;
  mapWidth: number;
  mapHeight: number;
  mapRotation: MapRotation;
  enabledPacks: EnabledPacks;
  unlockAllSpecies: boolean;
  unlockedSecretIds: string[];
  hasUnsavedChanges: boolean;
  currentSaveId: string | null;
  speed: GameSpeed;
  date: GameDate;
  economy: EconomyStats;
  metrics: ZooMetrics;
  scenario: ScenarioProgress;
  awards: ZooAward[];
  research: ResearchState;
  triggeredEasterEggs: string[];
  /** Species whose first birth here has been rewarded. */
  birthGrants: string[];
  animalFilterExhibitId: string | null;
  activeDock: DockCategory | null;
  constructionTab: ConstructionSubTab;
  exhibitTab: ExhibitSubTab;
  buildingTab: BuildingSubTab;
  /** How many building steps can be taken back. */
  undoCount: number;
  animalPackTab: ExpansionPack;
  animalRosterTab: AnimalRosterTab;
  animalBiomeFilter: string;
  /** Biome the exhibit item menus are narrowed to, or 'all'. */
  sceneryBiome: BiomeId | 'all';
  animalSearchQuery: string;
  adoptSex: 'M' | 'F';
  enclosurePreset: EnclosurePreset;
  /** Height for the next fence, 1..4. */
  fenceHeight: number;
  /** Height and water depth for the next marine tank, 1..6. */
  tankHeight: number;
  activeTool: ActiveTool;
  pendingPlacement: PendingPlacement | null;
  confirmModal: ConfirmModalState | null;
  bannerMessage: TopBannerMessage | null;
  messages: ParkMessage[];
  unreadAlertCount: number;
  unlockPopup: ProgramUnlockPopup | null;
  liveCostTooltip: LiveCostTooltip | null;
  showGrid: boolean;
  showMiniMap: boolean;
  isMuted: boolean;
  hoveredTile: TileCoord | null;
  inspector: InspectorTarget;
  followTarget: InspectorTarget;
  overlapCandidates: OverlapCandidate[];
  fps: number;
  visibleTileCount: number;
  totalTileCount: number;
}
