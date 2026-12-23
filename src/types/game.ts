import type {
  AnimalId,
  BuildingId,
  ExpansionPack,
  FenceId,
  MonthlyLedger,
  PendingPlacement,
  SceneryId,
  StaffRole,
} from './entities';
import type { PathType, TerrainType, TileCoord } from './grid';

export type GameSpeed = 0 | 1 | 2;

export type AppView =
  | 'HOME'
  | 'FREEFORM_SETUP'
  | 'SCENARIO_SELECT'
  | 'LOAD_ZOO'
  | 'PLAYING';

export type BiomeTemplate =
  | 'grassy_plains'
  | 'savannah_flats'
  | 'coastal_beach'
  | 'prehistoric_valley'
  | 'arctic_tundra';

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

export type ConstructionSubTab = 'terrain' | 'paths' | 'elevation';
export type ExhibitSubTab = 'fences' | 'tanks' | 'foliage' | 'rocks' | 'shelters';

export type BrushSize = 1 | 2 | 3;
export type ElevationAction = 'raise' | 'lower' | 'flatten';
export type EnclosurePreset = 'single' | 'drag' | 6 | 8 | 10 | 12 | 14;

export type ActiveTool =
  | { kind: 'pan' }
  | { kind: 'terrain'; terrain: TerrainType; brushSize: BrushSize }
  | { kind: 'path'; path: PathType }
  | { kind: 'elevation'; action: ElevationAction; brushSize: BrushSize }
  | { kind: 'fence'; fenceId: FenceId }
  | { kind: 'animal'; speciesId: AnimalId }
  | { kind: 'scenery'; sceneryId: SceneryId }
  | { kind: 'building'; buildingId: BuildingId }
  | { kind: 'staff'; role: StaffRole }
  | { kind: 'bulldoze'; brushSize: BrushSize };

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
}

export interface ZooMetrics {
  zooRating: number; // 0..100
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
}

export interface ScenarioObjective {
  id: string;
  label: string;
  current: number;
  target: number;
  unit?: string;
  completed: boolean;
}

export interface ScenarioProgress {
  id: 'freeform' | 'small_zoo' | 'small_dino_zoo' | 'beach_resort_zoo';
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
  | null;

export interface ToastMessage {
  id: number;
  text: string;
  tone: 'info' | 'success' | 'warning' | 'error';
  createdAt: number;
}

export type MapRotation = 0 | 1 | 2 | 3;

export interface GameState {
  appView: AppView;
  zooName: string;
  mapWidth: number;
  mapHeight: number;
  mapRotation: MapRotation;
  enabledPacks: EnabledPacks;
  hasUnsavedChanges: boolean;
  currentSaveId: string | null;
  speed: GameSpeed;
  date: GameDate;
  economy: EconomyStats;
  metrics: ZooMetrics;
  scenario: ScenarioProgress;
  activeDock: DockCategory | null;
  constructionTab: ConstructionSubTab;
  exhibitTab: ExhibitSubTab;
  animalPackTab: ExpansionPack;
  enclosurePreset: EnclosurePreset;
  activeTool: ActiveTool;
  pendingPlacement: PendingPlacement | null;
  showGrid: boolean;
  showMiniMap: boolean;
  isMuted: boolean;
  hoveredTile: TileCoord | null;
  inspector: InspectorTarget;
  fps: number;
  visibleTileCount: number;
  totalTileCount: number;
}
