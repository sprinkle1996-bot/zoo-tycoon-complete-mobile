import type { BiomeId } from '../data/biomes';
import { findCrater, MAP_LAYOUT_BY_ID, naturalScenery } from '../world/mapLayouts';
import { around, covers, doorstep, plotOf, plotSize, plotTiles, type PlotRect, sceneryCovers, sceneryPlot, scenerySize } from '../world/footprints';
import { careCost, exhibitGoals, HABITATS, mainSpecies, speciesName } from '../world/exhibitCare';
import { planLandscape, type LandscapePlan } from '../world/landscaper';
import type { ShowKind } from '../world/marineShows';
import { isAviaryFence } from '../world/aviary';
import { ground } from '../world/flight';
import { type Monorail, STATION } from '../world/monorail';
import { MAX_STATION, MIN_STATION, pathToStation } from '../world/railWays';
import { adopt, bendTrack, joinStation, layTo, levelOf, newRailPlan, openEnds, packPlan, type RailPlan, removeTrack, type SavedRailPlan, settleTrack, shiftTrack, tidyTrack, unpackPlan } from '../world/track';
import { DAYS_PER_SECOND, FIRST_BIRTH_GRANTS, laysEggs } from '../world/breeding';
import { evaluateSpeciesSuitability } from './SuitabilityEngine';
import { companyFor, kindsIn } from '../world/company';
import { herdsIn, offerFor, priceFor, saleOf, staysBecause } from '../world/trade';
import { expandExhibit, planAllRound, planSide, sideOf, type ExpandPlan } from '../world/expandExhibit';
import {
  carryOut,
  fenceAt,
  fenceNeeds,
  planFix,
  planHeight,
  planSwap,
  sectionsJoined,
  sectionsRound,
  type FenceNeeds,
  type FencePlan,
  type FenceReport,
  type FenceSpot,
} from '../world/fenceUpgrade';
import { PATH_MAP } from '../data/paths';
import {
  DEFAULT_FENCE_HEIGHT,
  DEFAULT_TANK_HEIGHT,
  fenceHeightPx,
  MAX_FENCE_HEIGHT,
  MAX_TANK_HEIGHT,
} from '../world/enclosureHeights';
import { getAnimalUnlockStatus, type AnimalUnlockStatus } from '../core/ResearchSystem';
import {
  ANIMAL_CATALOG,
  BUILDING_CATALOG,
  FENCE_CATALOG,
  SCENERY_CATALOG,
  STAFF_CATALOG,
} from '../data/catalog';
import { SCENARIO_MAP, type ScenarioDefinition } from '../data/scenarios';
import { TERRAIN_MAP } from '../data/terrain';
import type {
  AnimalEntity,
  AnimalId,
  BuildingId,
  ExhibitCare,
  ExhibitInfo,
  ExpansionPack,
  Facing,
  FenceId,
  GuestEntity,
  LitterItem,
  MonthlyLedger,
  PendingPlacement,
  PlacedBuilding,
  PlacedScenery,
  SceneryId,
  StaffDuties,
  StaffEntity,
  StaffRole,
  StagedFenceEdge,
} from '../types/entities';
import type {
  ActiveTool,
  AnimalRosterTab,
  AppView,
  BiomeTemplate,
  BrushSize,
  BuildingSubTab,
  CameraState,
  ConstructionSubTab,
  DockCategory,
  EnabledPacks,
  EnclosurePreset,
  ExhibitSubTab,
  FloatingFeedback,
  GameSpeed,
  GameState,
  InspectorTarget,
  LiveCostTooltip,
  MapRotation,
  OverlapCandidate,
  ParkMessage,
  ProgramCategoryId,
  ProgramGroup,
  ResearchFundingLevel,
  ResearchProject,
  ResearchState,
  ToastMessage,
  ZooAward,
} from '../types/game';
import type { CardinalEdge, TerrainType, TileCoord, TileData } from '../types/grid';
import {
  setExhibitWallHeight,
  analyzeFenceRemovalImpact,
  autoPlaceExhibitGate,
  computeFenceRectSegments,
  detectAndEvaluateExhibits,
  estimateFenceRectCost,
  estimateFenceSegmentsCost,
  placeFenceRect,
  placeFenceSegments,
  placeGateOnTile,
  relocateOrPlaceGateOnEdge,
  repairAllExhibitFences,
  restoreExhibitPower,
  setSymmetricFence,
} from './ExhibitManager';
import {
  getViewDimensions,
  HALF_H,
  mapToViewFloat,
  normalizeAngleRad,
  pickTileAtScreen,
  tileFloatToWorldCenter,
  tileToWorld,
  viewToMapFloat,
  worldToScreen,
  worldToTileFloat,
  type CanonicalFenceEdge,
  canonicalizeFenceEdge,
  ELEV_STEP,
  pickFenceFace,
} from './IsoMath';
import { markScenarioCompleted, type ZooSaveFile } from './SaveManager';
import { SimulationEngine, sprawl, type SimCallbacks, createDefaultStaffDuties, findHomeExhibit, putInExhibit, suitsKind } from './Simulation';
import { TileMap, type MapLayoutType, type MapSnapshot } from './TileMap';

type StateListener = (state: GameState) => void;
type ToastListener = (toast: ToastMessage) => void;
export type SfxEvent = 'coin' | 'hatch' | 'splash' | 'alert' | 'victory';
type SfxListener = (event: SfxEvent) => void;

interface UndoStep {
  tiles: MapSnapshot;
  scenery: PlacedScenery[];
  buildings: PlacedBuilding[];
  rail: SavedRailPlan;
  /** Money to hand back; negative when the change paid a refund. */
  cost: number;
}

const MAX_UNDO = 12;

/** Sizes a new zoo can start with. */
export const MAP_SIZES = [
  { size: 40, name: 'Small' },
  { size: 60, name: 'Medium' },
  { size: 80, name: 'Large' },
  { size: 100, name: 'Huge' },
  { size: 150, name: 'Giant' },
  { size: 200, name: 'Colossal' },
  { size: 250, name: 'Titanic' },
] as const;
/** As far as land can be added to a zoo, and how much comes in one go. */
export const MAX_MAP_SIZE = 250;
const LAND_STEP = 20;
const LAND_PRICE = 5;

export interface LandOffer {
  side: number;
  back: number;
  width: number;
  height: number;
  cost: number;
}

export interface SandboxOptions {
  zooName: string;
  mapSize: (typeof MAP_SIZES)[number]['size'];
  biome: BiomeTemplate;
  startingCash: number;
  unlimitedCash: boolean;
  unlockAllSpecies?: boolean;
  enabledPacks: EnabledPacks;
}

const SIM_TICK_SECONDS = 1 / 20;

const STAFF_NAMES: Record<StaffRole, string[]> = {
  zookeeper: ['Keeper Alex', 'Keeper Jordan', 'Keeper Priya', 'Keeper Mateo'],
  maintenance: ['Tech Marcus', 'Tech Elena', 'Tech Devon', 'Tech Hana'],
  tour_guide: ['Guide Claire', 'Guide Tariq', 'Guide Lin', 'Guide Owen'],
  scientist: ['Dr. Grant', 'Dr. Sattler', 'Dr. Wu', 'Dr. Chen'],
  marine_specialist: ['Trainer Maya', 'Trainer Kai', 'Trainer Coral', 'Trainer Dylan'],
};

function emptyLedger(): MonthlyLedger {
  return {
    admissions: 0,
    concessions: 0,
    gifts: 0,
    sales: 0,
    animalUpkeep: 0,
    buildingUpkeep: 0,
    staffSalaries: 0,
    loanInterest: 0,
    constructionCosts: 0,
    researchCosts: 0,
  };
}

export const RESEARCH_FUNDING_COST: Record<ResearchFundingLevel, number> = {
  none: 0,
  low: 200,
  medium: 450,
  high: 900,
};

export const CONSERVATION_FUNDING_COST: Record<ResearchFundingLevel, number> = {
  none: 0,
  low: 150,
  medium: 350,
  high: 700,
};

export interface ProgramCategoryMeta {
  id: ProgramCategoryId;
  group: ProgramGroup;
  label: string;
  shortDesc: string;
}

export const RESEARCH_CATEGORIES: readonly ProgramCategoryMeta[] = [
  { id: 'fences', group: 'research', label: 'Fences', shortDesc: 'Reinforced barriers & durability' },
  { id: 'shelters_buildings', group: 'research', label: 'Shelters & Buildings', shortDesc: 'Upgraded dens & guest stalls' },
  { id: 'toys_education', group: 'research', label: 'Toys & Education', shortDesc: 'Enrichment fun & signage appeal' },
  { id: 'animal_care', group: 'research', label: 'Animal Care', shortDesc: 'Nutrition & veterinary wellness' },
  { id: 'dino_care', group: 'research', label: 'Dinosaur Care', shortDesc: 'Incubation & electric grid stability' },
  { id: 'marine_care', group: 'research', label: 'Marine Care', shortDesc: 'Tank filtration & show choreography' },
];

export const CONSERVATION_CATEGORIES: readonly ProgramCategoryMeta[] = [
  { id: 'endangered_animals', group: 'conservation', label: 'Endangered Animals', shortDesc: 'Breeding grants & rare wildlife care' },
  { id: 'foliage', group: 'conservation', label: 'Foliage', shortDesc: 'Botanical habitat restoration' },
  { id: 'scenery', group: 'conservation', label: 'Scenery', shortDesc: 'Eco-park beautification & cleanliness' },
];

export const RESEARCH_PROJECTS: readonly ResearchProject[] = [
  {
    id: 'res_fences',
    group: 'research',
    category: 'fences',
    categoryLabel: 'Fences',
    title: 'Reinforced Exhibit Fencing',
    description: 'Strengthens exhibit fencing across your park and repairs all existing barriers.',
    pointsRequired: 45,
    bonusTag: '+Fence Durability',
  },
  {
    id: 'res_shelters_buildings',
    group: 'research',
    category: 'shelters_buildings',
    categoryLabel: 'Shelters & Buildings',
    title: 'Deluxe Shelters & Concessions',
    description: 'Modernizes animal shelters and boosts guest concession hospitality across the zoo.',
    pointsRequired: 55,
    bonusTag: '+Shelter & Shop Bonus',
  },
  {
    id: 'res_toys_education',
    group: 'research',
    category: 'toys_education',
    categoryLabel: 'Toys & Education',
    title: 'Interactive Enrichment & Signage',
    description: 'Raises animal Fun satisfaction and increases park-wide guest appeal.',
    pointsRequired: 50,
    bonusTag: '+Fun & Appeal',
  },
  {
    id: 'res_animal_care',
    group: 'research',
    category: 'animal_care',
    categoryLabel: 'Animal Care',
    title: 'Advanced Veterinary Nutrition',
    description: 'Improves enclosure care routines and immediately restores +15 Health to all animals.',
    pointsRequired: 45,
    bonusTag: '+15 Animal Health',
  },
  {
    id: 'res_dino_care',
    group: 'research',
    category: 'dino_care',
    categoryLabel: 'Dinosaur Care',
    title: 'Paleo-Genetics & Grid Relays',
    description: 'Accelerates dinosaur egg incubation and restores power to all electrified fences.',
    pointsRequired: 65,
    bonusTag: '+Dino & Power Grid',
  },
  {
    id: 'res_marine_care',
    group: 'research',
    category: 'marine_care',
    categoryLabel: 'Marine Care',
    title: 'Marine Filtration & Show Training',
    description: 'Purifies all marine tanks and elevates Marine Mania show choreography ratings.',
    pointsRequired: 65,
    bonusTag: '+Marine Tank & Shows',
  },
  {
    id: 'cons_endangered_animals',
    group: 'conservation',
    category: 'endangered_animals',
    categoryLabel: 'Endangered Animals',
    title: 'Endangered Species Breeding Grant',
    description: 'Awards a $500 conservation grant every time an animal is born or hatches in your zoo.',
    pointsRequired: 55,
    bonusTag: '+$500 / Birth',
    cashGrant: 1000,
  },
  {
    id: 'cons_foliage',
    group: 'conservation',
    category: 'foliage',
    categoryLabel: 'Foliage',
    title: 'Botanical Habitat Restoration',
    description: 'Celebrates native flora preservation with a $1,200 conservation endowment.',
    pointsRequired: 50,
    bonusTag: '+$1,200 Grant',
    cashGrant: 1200,
  },
  {
    id: 'cons_scenery',
    group: 'conservation',
    category: 'scenery',
    categoryLabel: 'Scenery',
    title: 'Eco-Park Beautification Fellowship',
    description: 'Lifts guest satisfaction park-wide and awards a $1,500 scenic stewardship grant.',
    pointsRequired: 60,
    bonusTag: '+$1,500 & Joy',
    cashGrant: 1500,
  },
  // Second steps: these open up new things to build
  {
    id: 'res_guest_dining',
    group: 'research',
    category: 'shelters_buildings',
    categoryLabel: 'Shelters & Buildings',
    title: 'Fine Dining & Composting',
    description: 'Unlocks the Garden Restaurant and the Compost Yard.',
    pointsRequired: 115,
    bonusTag: '2 New Buildings',
  },
  {
    id: 'res_attractions',
    group: 'research',
    category: 'toys_education',
    categoryLabel: 'Toys & Education',
    title: 'Grand Attractions',
    description: 'Unlocks the Grand Aviary, the Nocturnal House and the Wildlife Theater.',
    pointsRequired: 120,
    bonusTag: '3 New Attractions',
  },
  {
    id: 'cons_gardens',
    group: 'conservation',
    category: 'scenery',
    categoryLabel: 'Scenery',
    title: 'Formal Gardens',
    description: 'Unlocks the Clock Tower, the Rock Garden and the Rose Arch.',
    pointsRequired: 110,
    bonusTag: '3 New Decorations',
  },
];

/** The project a category is working on, or its last one once everything is done. */
export function currentProject(category: ProgramCategoryId, unlockedIds: readonly string[]): ResearchProject | undefined {
  const all = RESEARCH_PROJECTS.filter((p) => p.category === category);
  return all.find((p) => !unlockedIds.includes(p.id)) ?? all[all.length - 1];
}

export function createDefaultAwards(): ZooAward[] {
  return [
    {
      id: 'best_new_zoo',
      title: 'Best New Zoo',
      description: 'Reach Zoo Rating 45+ with at least 3 exhibits.',
      cashGrant: 2500,
      unlocked: false,
    },
    {
      id: 'highest_animal_happiness',
      title: 'Highest Animal Happiness',
      description: 'Achieve 85+ Animal Happiness with 4+ active animals.',
      cashGrant: 3000,
      unlocked: false,
    },
    {
      id: 'cleanest_zoo',
      title: 'Cleanest Zoo Award',
      description: 'Maintain 95+ Cleanliness with at least 10 guests in the park.',
      cashGrant: 1500,
      unlocked: false,
    },
    {
      id: 'guest_favorite',
      title: 'Guest Favorite Park',
      description: 'Achieve 85+ Guest Happiness with 15+ guests.',
      cashGrant: 2500,
      unlocked: false,
    },
    {
      id: 'master_conservator',
      title: 'Master Conservator',
      description: 'Exhibit at least 6 different animal species simultaneously.',
      cashGrant: 4000,
      unlocked: false,
    },
    {
      id: 'garden_zoo',
      title: 'Zoo in Bloom',
      description: 'Collect 40 beauty points from flowers, statues, fountains and gardens.',
      cashGrant: 2000,
      unlocked: false,
    },
    {
      id: 'day_out',
      title: 'Best Day Out',
      description: 'Run 4 different attractions with guest happiness above 75.',
      cashGrant: 4000,
      unlocked: false,
    },
    {
      id: 'world_zoo',
      title: 'World-Class Zoo',
      description: 'Exhibit 15 species and reach a zoo rating of 85.',
      cashGrant: 8000,
      unlocked: false,
    },
    {
      id: 'showstopper_marine',
      title: 'Marine Showstopper',
      description: 'Run a Marine Mania Show Tank with a 70+ show rating.',
      cashGrant: 3500,
      unlocked: false,
    },
  ];
}

function createDefaultActiveCategories(): Record<ProgramCategoryId, boolean> {
  return {
    fences: true,
    shelters_buildings: true,
    toys_education: true,
    animal_care: true,
    dino_care: false,
    marine_care: false,
    endangered_animals: true,
    foliage: true,
    scenery: false,
  };
}

function createDefaultCategoryPoints(): Record<ProgramCategoryId, number> {
  return {
    fences: 0,
    shelters_buildings: 0,
    toys_education: 0,
    animal_care: 0,
    dino_care: 0,
    marine_care: 0,
    endangered_animals: 0,
    foliage: 0,
    scenery: 0,
  };
}

function computeProgramsMonthlyCost(r: ResearchState): number {
  const anyResActive = RESEARCH_CATEGORIES.some((c) => r.activeCategories[c.id]);
  const anyConsActive = CONSERVATION_CATEGORIES.some((c) => r.activeCategories[c.id]);
  const resCost = anyResActive ? (RESEARCH_FUNDING_COST[r.researchFunding] ?? 0) : 0;
  const consCost = anyConsActive ? (CONSERVATION_FUNDING_COST[r.conservationFunding] ?? 0) : 0;
  return resCost + consCost;
}

function createDefaultResearchState(): ResearchState {
  return {
    fundingLevel: 'none',
    researchFunding: 'none',
    conservationFunding: 'none',
    monthlyCost: 0,
    points: 0,
    unlockedIds: [],
    activeCategories: createDefaultActiveCategories(),
    categoryPoints: createDefaultCategoryPoints(),
  };
}

/** Hand-built scenarios use their own id as layout; newer ones point at a terrain template. */
function layoutForScenario(sc: ScenarioDefinition): MapLayoutType {
  return sc.layout ?? (sc.id as MapLayoutType);
}

const HISTORY_MONTHS = 24;

export class GameStore {
  readonly map: TileMap;
  readonly camera: CameraState;
  private sim: SimulationEngine;

  exhibits: ExhibitInfo[] = [];
  animals: AnimalEntity[] = [];
  guests: GuestEntity[] = [];
  staff: StaffEntity[] = [];
  scenery: PlacedScenery[] = [];
  buildings: PlacedBuilding[] = [];
  litter: LitterItem[] = [];
  floatingFeedback: FloatingFeedback[] = [];

  private state: GameState;
  private listeners = new Set<StateListener>();
  private toastListeners = new Set<ToastListener>();
  private sfxListeners = new Set<SfxListener>();
  private simAccumulator = 0;
  private uiRefreshAccumulator = 0;

  // Smooth continuous map rotation state (radians on isometric ground plane; 0=N, π/2=E, π=S, 3π/2=W)
  private continuousRotRad = 0;
  private rotAnimActive = false;
  private rotAnimStartRad = 0;
  private rotAnimTargetRad = 0;
  private rotAnimElapsed = 0;
  private rotAnimDuration = 0.36;
  private rotAnimEase: 'inout' | 'out' = 'inout';
  private twistActive = false;
  private lastPickScreenPt: { x: number; y: number } | null = null;
  private lastPickCycleIdx = 0;
  private exhibitsDirty = true;
  private toastSeq = 1;
  private feedbackSeq = 1;
  private bannerSeq = 1;
  private entitySeq = 1;
  private sculptTarget = 0;
  /** Direction the player turned the building to, or null to face the nearest path. */
  private chosenFacing: Facing | null = null;
  private lastBuildingTap: TileCoord | null = null;
  /** The exhibit item put down last with the tool in hand, or the one being moved. */
  private itemInHand: string | null = null;
  private railPlan: RailPlan = newRailPlan();
  private undoSteps: UndoStep[] = [];
  /** Undo step shared by the current drag. */
  private stroke: UndoStep | null = null;

  constructor(initialScenarioId: ScenarioDefinition['id'] = 'small_zoo') {
    const sc = SCENARIO_MAP[initialScenarioId];
    this.map = new TileMap(sc.mapWidth, sc.mapHeight, layoutForScenario(sc));
    this.sim = new SimulationEngine();

    const isNarrowMobile = typeof window !== 'undefined' && window.innerWidth < 600;
    const focus = tileToWorld(this.map.entranceCenter.x, this.map.entranceCenter.y - 6, 0);
    this.camera = {
      x: focus.x,
      y: focus.y,
      zoom: isNarrowMobile ? 0.78 : 1.0,
      minZoom: 0.34,
      maxZoom: 2.6,
    };

    this.state = this.createInitialState(sc, 'HOME');
    this.seedStarterParkDecorations(layoutForScenario(sc));
    this.seedMenuShowcase();
    this.recomputeExhibits();
    const view = tileToWorld(this.map.entranceCenter.x, this.map.entranceCenter.y - 5, 0);
    this.camera.x = view.x;
    this.camera.y = view.y;
  }

  /** A small finished zoo to look at behind the main menu. Starting or loading a game replaces it. */
  private seedMenuShowcase(): void {
    const { x: ex, y: ey } = this.map.entranceCenter;
    const pens: readonly {
      x: number;
      y: number;
      fence: FenceId;
      terrain: TerrainType;
      species: readonly AnimalId[];
      scenery: readonly SceneryId[];
    }[] = [
      { x: ex - 8, y: ey - 7, fence: 'wooden_post', terrain: 'savannah', species: ['thomsons_gazelle', 'african_elephant'], scenery: ['acacia_tree', 'savannah_rock'] },
      { x: ex + 3, y: ey - 7, fence: 'viewing_glass', terrain: 'grass', species: ['giant_panda', 'giant_panda'], scenery: ['bamboo_grove', 'mossy_rock'] },
      { x: ex - 8, y: ey - 18, fence: 'high_chainlink', terrain: 'savannah', species: ['african_lion', 'african_lion'], scenery: ['rock_cave', 'savannah_rock'] },
    ];
    for (const pen of pens) {
      const size = 5;
      for (let dy = 0; dy < size; dy++) {
        for (let dx = 0; dx < size; dx++) {
          const t = this.map.getTile(pen.x + dx, pen.y + dy);
          if (!t || t.isLocked || t.path) continue;
          t.terrain = pen.terrain;
          this.scenery = this.scenery.filter((s) => !sceneryCovers(s, t.x, t.y));
          this.buildings = this.buildings.filter((b) => !covers(b, t.x, t.y));
        }
      }
      for (const s of computeFenceRectSegments(pen.x, pen.y, pen.x + size - 1, pen.y + size - 1)) {
        setSymmetricFence(this.map, s.x, s.y, s.edge, { fenceId: pen.fence, health: 100 });
      }
      pen.scenery.forEach((sceneryId, i) => {
        this.scenery.push({ id: `scenery_${this.entitySeq++}`, sceneryId, x: pen.x + 1 + i * 2, y: pen.y + 1 });
      });
      pen.species.forEach((id, i) => {
        const animal = this.spawnAnimal(id, pen.x + 1.2 + i * 1.9, pen.y + 3.2, null, false, false);
        animal.isEscaped = false;
        animal.aiState = 'Walking';
      });
    }
  }

  private seedStarterParkDecorations(layout: MapLayoutType): void {
    const ex = this.map.entranceCenter.x;
    const ey = this.map.entranceCenter.y;
    const plazaY = this.map.fountainCenter?.y ?? ey - 10;

    const addTree = (x: number, y: number, sceneryId: SceneryId, allowExterior = false) => {
      const t = this.map.getTile(x, y);
      if (!t || t.path || TERRAIN_MAP[t.terrain].isWater) return;
      if (!allowExterior && t.isLocked) return;
      if (allowExterior && (!t.isExterior || t.terrain === 'concrete')) return;
      if (this.scenery.some((s) => sceneryCovers(s, x, y))) return;
      this.scenery.push({ id: `scenery_${this.entitySeq++}`, sceneryId, x, y });
    };

    const def = MAP_LAYOUT_BY_ID.get(layout);
    const [primaryTree, secondaryTree]: readonly [SceneryId, SceneryId] =
      def?.trees ??
      (layout === 'small_dino_zoo'
        ? ['monkey_puzzle', 'prehistoric_fern']
        : layout === 'beach_resort_zoo'
          ? ['rainforest_palm', 'savannah_rock']
          : ['deciduous_oak', 'acacia_tree']);

    // Decorate the unbuildable exterior border outside the concrete Zoo Perimeter Wall
    for (let y = 0; y < this.map.height; y++) {
      for (let x = 0; x < this.map.width; x++) {
        const t = this.map.getTile(x, y);
        if (!t || !t.isExterior || t.path || t.terrain === 'concrete') continue;
        // Deterministic pleasant spacing along the exterior rim
        const hash = (x * 37 + y * 91) % 11;
        if (hash === 0 || hash === 4) {
          addTree(x, y, primaryTree, true);
        } else if (hash === 8) {
          addTree(x, y, secondaryTree, true);
        }
      }
    }

    // Frame the welcoming sandstone avenue & fountain plaza with biome-appropriate park trees
    addTree(ex - 3, ey - 3, primaryTree);
    addTree(ex + 3, ey - 3, primaryTree);
    addTree(ex - 3, ey - 6, secondaryTree);
    addTree(ex + 3, ey - 6, primaryTree);
    addTree(ex - 4, plazaY - 3, primaryTree);
    addTree(ex + 4, plazaY - 3, primaryTree);
    addTree(ex - 7, plazaY + 3, secondaryTree);
    addTree(ex + 7, plazaY + 3, primaryTree);

    if (def) for (const n of naturalScenery(this.map, def)) addTree(n.x, n.y, n.sceneryId);

    // Classic paired Burger Stand & Drink Kiosk + Park Bench flanking the central fountain plaza (photo-1.png style!)
    const standTile = this.map.getTile(ex - 3, plazaY + 2);
    if (standTile && !standTile.path && !TERRAIN_MAP[standTile.terrain].isWater) {
      this.buildings.push({
        id: `bldg_${this.entitySeq++}`,
        buildingId: 'burger_stand',
        x: ex - 3,
        y: plazaY + 2,
        totalVisits: 0,
        totalRevenue: 0,
        itemPrice: BUILDING_CATALOG.burger_stand.pricePerUse,
        monthlyRevenue: 0,
      });
    }
    const drinkTile = this.map.getTile(ex - 3, plazaY + 3);
    if (drinkTile && !drinkTile.path && !TERRAIN_MAP[drinkTile.terrain].isWater) {
      this.buildings.push({
        id: `bldg_${this.entitySeq++}`,
        buildingId: 'lemonade_kiosk',
        x: ex - 3,
        y: plazaY + 3,
        totalVisits: 0,
        totalRevenue: 0,
        itemPrice: BUILDING_CATALOG.lemonade_kiosk.pricePerUse,
        monthlyRevenue: 0,
      });
    }
    const benchTile = this.map.getTile(ex + 2, plazaY + 2);
    if (benchTile && !benchTile.path && !TERRAIN_MAP[benchTile.terrain].isWater) {
      this.buildings.push({
        id: `bldg_${this.entitySeq++}`,
        buildingId: 'park_bench',
        x: ex + 2,
        y: plazaY + 2,
        totalVisits: 0,
        totalRevenue: 0,
        itemPrice: 0,
        monthlyRevenue: 0,
      });
    }
  }

  private createInitialState(
    sc: ScenarioDefinition,
    appView: AppView = 'PLAYING',
    enabledPacks: EnabledPacks = { base: true, dinoDigs: true, marineMania: true },
  ): GameState {
    const defaultPackTab: ExpansionPack =
      sc.pack === 'dinoDigs' && enabledPacks.dinoDigs
        ? 'dinoDigs'
        : sc.pack === 'marineMania' && enabledPacks.marineMania
          ? 'marineMania'
          : 'base';

    return {
      appView,
      zooName: sc.zooName
        ? sc.zooName
        : sc.id === 'small_zoo'
          ? 'Small Meadow Zoo'
          : sc.id === 'small_dino_zoo'
            ? 'Cretaceous Valley Park'
            : sc.id === 'beach_resort_zoo'
              ? 'Coral Bay Resort Zoo'
              : 'My Zoo',
      mapWidth: sc.mapWidth,
      mapHeight: sc.mapHeight,
      mapRotation: 0,
      enabledPacks: { ...enabledPacks },
      unlockAllSpecies: false,
      unlockedSecretIds: [],
      hasUnsavedChanges: false,
      currentSaveId: null,
      speed: 1,
      date: {
        year: 1,
        month: 1,
        day: 1,
        dayProgress: 0,
      },
      economy: {
        cash: sc.startingCash,
        unlimitedCash: Boolean(sc.unlimitedCash),
        admissionPrice: sc.pack === 'base' ? 20 : 25,
        monthlyIncome: 0,
        monthlyUpkeep: 0,
        loanBalance: sc.startingLoan ?? 0,
        totalSpentConstruction: 0,
        lastMonthLedger: emptyLedger(),
        currentMonthLedger: emptyLedger(),
        history: [],
      },
      metrics: {
        zooRating: 18,
        ratingBreakdown: {
          animalScore: 0,
          guestScore: 26,
          varietyScore: 0,
          cleanlinessScore: 10,
        },
        guestCount: 0,
        guestHappiness: 75,
        animalHappiness: 0,
        animalCount: 0,
        exhibitCount: 0,
        speciesCount: 0,
        baseSpeciesCount: 0,
        dinoSpeciesCount: 0,
        marineSpeciesCount: 0,
        avgDinoSuitability: 0,
        bestShowRating: 0,
        escapedCount: 0,
        staffCount: 0,
        cleanlinessRating: 100,
      },
      scenario: {
        id: sc.id,
        title: sc.title,
        pack: sc.pack,
        description: sc.description,
        monthLimit: sc.monthLimit,
        elapsedMonths: 0,
        status: 'active',
        objectives: sc.objectives.map((o) => ({
          id: o.id,
          label: o.label,
          current: 0,
          target: o.target,
          unit: o.unit,
          completed: false,
        })),
      },
      awards: createDefaultAwards(),
      research: createDefaultResearchState(),
      triggeredEasterEggs: [],
      birthGrants: [],
      animalFilterExhibitId: null,
      activeDock: null,
      constructionTab: 'terrain',
      buildingTab: 'food',
      undoCount: 0,
      exhibitTab: sc.pack === 'marineMania' && enabledPacks.marineMania ? 'tanks' : 'fences',
      animalPackTab: defaultPackTab,
      animalRosterTab:
        defaultPackTab === 'dinoDigs'
          ? 'dino'
          : defaultPackTab === 'marineMania'
            ? 'marine'
            : 'base',
      animalBiomeFilter: 'all',
      sceneryBiome: 'all',
      animalSearchQuery: '',
      adoptSex: 'M',
      enclosurePreset: 8,
      fenceHeight: DEFAULT_FENCE_HEIGHT,
      tankHeight: DEFAULT_TANK_HEIGHT,
      activeTool: { kind: 'pan' },
      pendingPlacement: null,
      confirmModal: null,
      bannerMessage: null,
      messages: [
        {
          id: 1,
          text: `Welcome to ${sc.title}! Build exhibits, adopt animals, and watch your zoo grow.`,
          tone: 'info',
          date: 'Y1·M1',
          createdAt: performance.now(),
        },
      ],
      unreadAlertCount: 0,
      unlockPopup: null,
      liveCostTooltip: null,
      showGrid: false,
      showMiniMap: true,
      isMuted: false,
      hoveredTile: null,
      inspector: null,
      followTarget: null,
      overlapCandidates: [],
      fps: 60,
      visibleTileCount: 0,
      totalTileCount: sc.mapWidth * sc.mapHeight,
    };
  }

  setAppView(view: AppView): void {
    if (this.state.appView === view) return;
    this.state.appView = view;
    if (view !== 'PLAYING') {
      this.state.pendingPlacement = null;
      this.state.confirmModal = null;
      this.state.unlockPopup = null;
      this.state.liveCostTooltip = null;
      this.state.inspector = null;
      this.state.followTarget = null;
      this.state.overlapCandidates = [];
      this.state.activeTool = { kind: 'pan' };
    }
    this.emit();
  }

  markSaved(saveId: string): void {
    this.state.currentSaveId = saveId;
    this.state.hasUnsavedChanges = false;
    this.emit();
  }

  loadScenario(scenarioId: ScenarioDefinition['id']): void {
    const sc = SCENARIO_MAP[scenarioId];
    if (!sc) return;

    this.map.resetLayout(sc.mapWidth, sc.mapHeight, layoutForScenario(sc));
    this.exhibits = [];
    this.animals = [];
    this.guests = [];
    this.staff = [];
    this.scenery = [];
    this.buildings = [];
    this.railPlan = newRailPlan();
    this.railTold = '';
    this.litter = [];
    this.floatingFeedback = [];
    this.sim = new SimulationEngine();
    this.simAccumulator = 0;
    this.uiRefreshAccumulator = 0;
    this.resetRotationState();
    this.clearUndo();

    const preservedMute = this.state.isMuted;
    const preservedGrid = this.state.showGrid;
    const preservedMiniMap = this.state.showMiniMap;
    this.state = this.createInitialState(sc, 'PLAYING', {
      base: true,
      dinoDigs: true,
      marineMania: true,
    });
    this.state.isMuted = preservedMute;
    this.state.showGrid = preservedGrid;
    this.state.showMiniMap = preservedMiniMap;

    this.seedStarterParkDecorations(layoutForScenario(sc));
    this.centerOnEntrance();
    this.recomputeExhibits();
    this.pushMessage(`Scenario started: ${sc.title}. Check Goals to track objectives.`, 'success');
    this.notify(`Loaded scenario: ${sc.title}`, 'success');
    this.emit();
  }

  startCustomSandbox(opts: SandboxOptions): void {
    const baseSc = SCENARIO_MAP.freeform;
    this.map.resetLayout(opts.mapSize, opts.mapSize, opts.biome);
    this.exhibits = [];
    this.animals = [];
    this.guests = [];
    this.staff = [];
    this.scenery = [];
    this.buildings = [];
    this.railPlan = newRailPlan();
    this.railTold = '';
    this.litter = [];
    this.floatingFeedback = [];
    this.sim = new SimulationEngine();
    this.simAccumulator = 0;
    this.uiRefreshAccumulator = 0;
    this.resetRotationState();
    this.clearUndo();

    const preservedMute = this.state.isMuted;
    const preservedGrid = this.state.showGrid;
    const preservedMiniMap = this.state.showMiniMap;
    const packs: EnabledPacks = {
      base: true,
      dinoDigs: Boolean(opts.enabledPacks.dinoDigs),
      marineMania: Boolean(opts.enabledPacks.marineMania),
    };
    const customDef: ScenarioDefinition = {
      ...baseSc,
      mapWidth: opts.mapSize,
      mapHeight: opts.mapSize,
      startingCash: opts.startingCash,
      unlimitedCash: opts.unlimitedCash,
    };

    this.state = this.createInitialState(customDef, 'PLAYING', packs);
    this.state.zooName = opts.zooName.trim() || 'My Zoo';
    this.state.unlockAllSpecies = Boolean(opts.unlockAllSpecies);
    this.state.isMuted = preservedMute;
    this.state.showGrid = preservedGrid;
    this.state.showMiniMap = preservedMiniMap;

    if (opts.biome === 'prehistoric_valley' && packs.dinoDigs) {
      this.state.animalPackTab = 'dinoDigs';
      this.state.animalRosterTab = 'dino';
    } else if (opts.biome === 'coastal_beach' && packs.marineMania) {
      this.state.animalPackTab = 'marineMania';
      this.state.animalRosterTab = 'marine';
      this.state.exhibitTab = 'tanks';
    }

    this.seedStarterParkDecorations(opts.biome);
    this.centerOnEntrance();
    this.recomputeExhibits();
    this.pushMessage(`Grand Opening of ${this.state.zooName}! Guests are arriving at the gate.`, 'success');
    this.notify(`Opened ${this.state.zooName}!`, 'success');
    this.emit();
  }

  restoreFromSave(save: ZooSaveFile, saveSlotId?: string | null): void {
    this.map.restoreFromCompactTiles(
      save.mapWidth,
      save.mapHeight,
      save.entranceCenter,
      save.tiles,
      Boolean(save.slopes),
    );
    this.map.volcano = save.volcano === undefined ? findCrater(this.map) : save.volcano;
    this.animals = save.animals.map((a, idx) => ({
      ...a,
      sex: a.sex ?? (idx % 2 === 0 ? 'M' : 'F'),
      energy: typeof a.energy === 'number' ? a.energy : 82,
      fun: typeof a.fun === 'number' ? a.fun : 80,
      aiState: a.aiState ?? (a.isEgg ? 'Incubating' : a.isEscaped ? 'Escaped' : 'Walking'),
      isPregnant: Boolean(a.isPregnant),
      pregnancyProgress: typeof a.pregnancyProgress === 'number' ? a.pregnancyProgress : 0,
    }));
    this.scenery = save.scenery.map((s) => ({ ...s }));
    this.buildings = save.buildings.map((b) => ({
      ...b,
      itemPrice: b.itemPrice ?? BUILDING_CATALOG[b.buildingId]?.pricePerUse ?? 0,
      monthlyRevenue: b.monthlyRevenue ?? 0,
    }));
    this.railPlan = unpackPlan(save.rail, this.railPlan.rev + 1);
    this.railTold = '';
    this.staff = save.staff.map((st) => {
      const assignedList = Array.isArray(st.assignedExhibitIds)
        ? [...st.assignedExhibitIds]
        : st.assignedExhibitId
          ? [st.assignedExhibitId]
          : [];
      return {
        ...st,
        assignedExhibitIds: assignedList,
        duties: st.duties
          ? { ...createDefaultStaffDuties(st.role), ...st.duties }
          : createDefaultStaffDuties(st.role),
      };
    });
    this.litter = save.litter.map((l) => ({ ...l }));
    this.floatingFeedback = [];
    this.guests = [];
    this.exhibits = [];
    this.sim = new SimulationEngine();
    this.simAccumulator = 0;
    this.uiRefreshAccumulator = 0;
    this.resetRotationState();
    this.clearUndo();

    // Ensure new IDs never collide with loaded IDs
    for (const e of [...this.animals, ...this.scenery, ...this.buildings, ...this.staff]) {
      const n = Number(/(\d+)$/.exec(e.id)?.[1] ?? 0);
      if (n < 1e9) this.entitySeq = Math.max(this.entitySeq, n + 1);
    }

    const packs: EnabledPacks = save.enabledPacks
      ? {
          base: true,
          dinoDigs: Boolean(save.enabledPacks.dinoDigs),
          marineMania: Boolean(save.enabledPacks.marineMania),
        }
      : { base: true, dinoDigs: true, marineMania: true };

    this.state.appView = 'PLAYING';
    this.state.zooName = save.zooName;
    this.state.mapWidth = save.mapWidth;
    this.state.mapHeight = save.mapHeight;
    this.state.mapRotation = 0;
    this.state.totalTileCount = save.mapWidth * save.mapHeight;
    this.state.enabledPacks = packs;
    this.state.hasUnsavedChanges = false;
    this.state.currentSaveId = saveSlotId ?? null;
    this.state.speed = 1;
    this.state.date = { ...save.date };
    this.state.economy = {
      ...save.economy,
      lastMonthLedger: { ...emptyLedger(), ...save.economy.lastMonthLedger },
      currentMonthLedger: { ...emptyLedger(), ...save.economy.currentMonthLedger },
    };
    this.state.scenario = {
      ...save.scenario,
      objectives: save.scenario.objectives.map((o) => ({ ...o })),
    };
    const defaultAwards = createDefaultAwards();
    this.state.awards = defaultAwards.map((def) => {
      const saved = save.awards?.find((a) => a.id === def.id);
      return saved ? { ...def, unlocked: Boolean(saved.unlocked), unlockedDate: saved.unlockedDate } : def;
    });
    if (save.research) {
      const legacyLevel = save.research.fundingLevel ?? 'none';
      const resLevel = save.research.researchFunding ?? legacyLevel;
      const consLevel = save.research.conservationFunding ?? 'none';
      const hydrated: ResearchState = {
        fundingLevel: resLevel,
        researchFunding: resLevel,
        conservationFunding: consLevel,
        monthlyCost: 0,
        points: typeof save.research.points === 'number' ? save.research.points : 0,
        unlockedIds: Array.isArray(save.research.unlockedIds) ? [...save.research.unlockedIds] : [],
        activeCategories: {
          ...createDefaultActiveCategories(),
          ...(save.research.activeCategories ?? {}),
        },
        categoryPoints: {
          ...createDefaultCategoryPoints(),
          ...(save.research.categoryPoints ?? {}),
        },
      };
      hydrated.monthlyCost = computeProgramsMonthlyCost(hydrated);
      this.state.research = hydrated;
    } else {
      this.state.research = createDefaultResearchState();
    }
    this.state.birthGrants = Array.isArray(save.birthGrants) ? [...save.birthGrants] : [];
    this.state.triggeredEasterEggs = Array.isArray(save.triggeredEasterEggs)
      ? [...save.triggeredEasterEggs]
      : [];
    this.state.unlockAllSpecies = Boolean(save.unlockAllSpecies);
    this.state.unlockedSecretIds = Array.isArray(save.unlockedSecretIds)
      ? [...save.unlockedSecretIds]
      : [];
    this.state.animalBiomeFilter = 'all';
    this.state.animalSearchQuery = '';
    this.state.animalFilterExhibitId = null;
    this.state.showGrid = Boolean(save.showGrid);
    this.state.activeTool = { kind: 'pan' };
    this.state.pendingPlacement = null;
    this.state.confirmModal = null;
    this.state.unlockPopup = null;
    this.state.messages = [
      {
        id: this.bannerSeq++,
        text: `Loaded "${this.state.zooName}" — welcome back, Zoo Director!`,
        tone: 'info',
        date: `Y${this.state.date.year}·M${this.state.date.month}`,
        createdAt: performance.now(),
      },
    ];
    this.state.unreadAlertCount = 0;
    this.state.inspector = null;
    this.state.followTarget = null;
    this.state.overlapCandidates = [];
    if (!packs.dinoDigs && (this.state.animalPackTab === 'dinoDigs' || this.state.animalRosterTab === 'dino')) {
      this.state.animalPackTab = 'base';
      this.state.animalRosterTab = 'base';
    }
    if (!packs.marineMania && (this.state.animalPackTab === 'marineMania' || this.state.animalRosterTab === 'marine')) {
      this.state.animalPackTab = 'base';
      this.state.animalRosterTab = 'base';
    }
    if (!packs.marineMania && this.state.exhibitTab === 'tanks') {
      this.state.exhibitTab = 'fences';
    }

    this.camera.x = save.camera.x;
    this.camera.y = save.camera.y;
    this.camera.zoom = Math.max(this.camera.minZoom, Math.min(this.camera.maxZoom, save.camera.zoom));

    this.recomputeExhibits();
    if (!save.sized) {
      this.growOldScenery();
      this.recomputeExhibits();
    }
    for (const entry of save.exhibitCare ?? []) {
      const match = this.exhibits.find((ex) => ex.tileKeys.has(entry.tileKey));
      if (match) match.care = { ...match.care, ...entry.care };
    }
    this.refreshStars();
    if (Array.isArray(save.customExhibitNames) && save.customExhibitNames.length > 0) {
      for (const entry of save.customExhibitNames) {
        const match = this.exhibits.find((ex) => ex.tileKeys.has(entry.tileKey));
        if (match && entry.name.trim()) {
          match.customName = entry.name.trim();
          match.name = entry.name.trim();
        }
      }
    }
    this.notify(`Loaded zoo: ${save.zooName}`, 'success');
    this.emit();
  }

  getState(): GameState {
    return this.state;
  }

  subscribe(listener: StateListener): () => void {
    this.listeners.add(listener);
    listener(this.state);
    return () => this.listeners.delete(listener);
  }

  onToast(listener: ToastListener): () => void {
    this.toastListeners.add(listener);
    return () => this.toastListeners.delete(listener);
  }

  onSfx(listener: SfxListener): () => void {
    this.sfxListeners.add(listener);
    return () => this.sfxListeners.delete(listener);
  }

  private emitSfx(event: SfxEvent): void {
    for (const l of this.sfxListeners) {
      l(event);
    }
  }

  private emit(): void {
    for (const listener of this.listeners) {
      listener(this.state);
    }
  }

  notify(text: string, tone: ToastMessage['tone'] = 'info'): void {
    const msg: ToastMessage = {
      id: this.toastSeq++,
      text,
      tone,
      createdAt: performance.now(),
    };
    if (text.includes('hatched')) this.emitSfx('hatch');
    else if (text.includes('Marine Show')) this.emitSfx('splash');
    else if (text.includes('Scenario Complete')) this.emitSfx('victory');
    else if (tone === 'error') this.emitSfx('alert');
    else if (text.includes('Borrowed') || text.includes('Repaid')) this.emitSfx('coin');
    for (const listener of this.toastListeners) {
      listener(msg);
    }
  }

  pushMessage(
    text: string,
    tone: ParkMessage['tone'] = 'info',
    target?: InspectorTarget,
  ): void {
    const d = this.state.date;
    const date = `Y${d.year}·M${d.month}`;
    const entry: ParkMessage = {
      id: this.bannerSeq++,
      text,
      tone,
      date,
      createdAt: performance.now(),
      target,
    };
    this.state.messages = [entry, ...this.state.messages].slice(0, 40);
    if (tone === 'alert') {
      this.state.unreadAlertCount += 1;
    }
    if (tone === 'success' || tone === 'alert') {
      this.state.bannerMessage = {
        id: entry.id,
        text,
        tone,
        createdAt: entry.createdAt,
      };
    }
  }

  clearUnreadAlerts(): void {
    if (this.state.unreadAlertCount === 0) return;
    this.state.unreadAlertCount = 0;
    this.emit();
  }

  clearMessages(): void {
    this.state.messages = [];
    this.state.unreadAlertCount = 0;
    this.state.bannerMessage = null;
    this.emit();
  }

  dismissUnlockPopup(): void {
    if (!this.state.unlockPopup) return;
    this.state.unlockPopup = null;
    this.emit();
  }

  showBanner(text: string, tone: 'success' | 'alert' = 'success', target?: InspectorTarget): void {
    this.pushMessage(text, tone, target);
    this.emit();
  }

  dismissBanner(): void {
    if (!this.state.bannerMessage) return;
    this.state.bannerMessage = null;
    this.emit();
  }

  stepFloatingFeedback(dtSeconds: number): void {
    if (this.floatingFeedback.length > 0) {
      for (let i = this.floatingFeedback.length - 1; i >= 0; i--) {
        const fb = this.floatingFeedback[i];
        fb.age += dtSeconds;
        if (fb.age >= fb.duration) {
          this.floatingFeedback.splice(i, 1);
        }
      }
    }
    if (this.state.bannerMessage && performance.now() - this.state.bannerMessage.createdAt > 5600) {
      this.state.bannerMessage = null;
      this.emit();
    }
  }

  recomputeExhibits(): void {
    this.exhibits = detectAndEvaluateExhibits(
      this.map,
      this.scenery,
      this.animals,
      this.buildings,
      this.exhibits,
    );
    this.exhibitsDirty = false;
    if (this.railPlan.mode === 'manual') {
      const gone = tidyTrack(this.map, this.railPlan, this.buildings);
      if (gone > 0) this.notify(`${gone} tile${gone === 1 ? '' : 's'} of monorail track had to go, because enclosures can't have track through them. Lay it again around them.`, 'warning');
    } else if (this.state?.appView === 'PLAYING') this.reportRail();
    this.refreshMetricsAndObjectives();
  }

  /**
   * Recomputes exhibit suitability and spawns floating green smiley faces (suitability improved)
   * or red frown faces (suitability dropped) above affected animals — classic 2003 feedback!
   */
  recomputeExhibitsWithFeedback(): void {
    const prevSuit = new Map<string, number>();
    for (const a of this.animals) {
      if (!a.isEscaped && !a.isEgg && a.exhibitId) {
        prevSuit.set(a.id, a.suitability);
      }
    }

    this.recomputeExhibits();

    let spawned = 0;
    for (const a of this.animals) {
      const before = prevSuit.get(a.id);
      if (before === undefined || !a.exhibitId) continue;
      const delta = a.suitability - before;
      if (Math.abs(delta) >= 1 && spawned < 16) {
        this.floatingFeedback.push({
          id: this.feedbackSeq++,
          x: a.x,
          y: a.y,
          kind: delta > 0 ? 'happy' : 'sad',
          age: 0,
          duration: 1.85,
        });
        spawned++;
      }
    }
  }

  stepSimulation(frameDtSeconds: number): void {
    if (this.state.appView !== 'PLAYING') return;
    const clampedDt = Math.min(frameDtSeconds, 0.1);
    this.stepFloatingFeedback(clampedDt);
    this.simAccumulator += clampedDt;

    while (this.simAccumulator >= SIM_TICK_SECONDS) {
      this.simAccumulator -= SIM_TICK_SECONDS;
      if (this.state.speed > 0 && this.state.scenario.status !== 'failed') {
        this.tickFixed(SIM_TICK_SECONDS * this.state.speed);
      }
    }
  }

  /** Time since the last fixed step, in simulation seconds, for movement that has to look smooth. */
  /** The monorail as it runs now. Track shows as soon as the second station is down, also while the game is paused. */
  rail(): Monorail {
    this.sim.rail.setup = this.railPlan;
    this.sim.rail.refresh(this.map, this.exhibits, this.buildings);
    return this.sim.rail;
  }

  /** Lets the track build itself, or hands it to the player as it stands. */
  setRailMode(mode: RailPlan['mode']): void {
    const plan = this.railPlan;
    if (plan.mode === mode) return;
    this.undoable(this.takeSnapshot(), () => {
      const line = this.rail().line;
      plan.mode = mode;
      if (mode === 'manual') {
        if (line) adopt(plan, this.buildings, line.course, line.loop);
        else plan.track.clear();
      } else {
        plan.track.clear();
        if (this.state.activeTool.kind === 'track') this.state.activeTool = { kind: 'pan' };
      }
      plan.rev++;
      this.state.hasUnsavedChanges = true;
      this.reportRail();
      this.emit();
      return true;
    });
  }

  /** Height of the automatic track, and of every station that has none of its own. */
  setRailLevel(level: number): void {
    const plan = this.railPlan;
    const to = Math.max(MIN_STATION, Math.min(MAX_STATION, level));
    if (to === plan.level) return;
    this.undoable(this.takeSnapshot(), () => {
      plan.level = to;
      // In automatic mode everything goes along
      if (plan.mode === 'auto') for (const b of this.buildings) b.railLevel = undefined;
      for (const b of this.buildings) if (b.buildingId === STATION && b.railLevel === undefined) settleTrack(plan, this.buildings, b);
      plan.rev++;
      this.state.hasUnsavedChanges = true;
      this.emit();
      return true;
    });
  }

  savedRail(): SavedRailPlan {
    return packPlan(this.railPlan);
  }

  get railSetup(): Readonly<RailPlan> {
    return this.railPlan;
  }

  /** Stations go by the order they were built in. */
  stationName(id: string): string {
    return `Station ${this.buildings.filter((b) => b.buildingId === STATION).findIndex((b) => b.id === id) + 1}`;
  }

  /** What a new station needs: a path to its door, and a place on the line. */
  private openStation(b: PlacedBuilding): void {
    const name = this.stationName(b.id);
    const paved = this.pavePathTo(b);
    const path = paved > 0 ? ' A path now leads to its door.' : '';
    const others = this.buildings.filter((x) => x.buildingId === STATION).length - 1;
    if (this.railPlan.mode === 'manual') {
      this.notify(`Built ${name}.${path}`, 'success');
      if (others > 0) {
        // Its panel offers both ways to join it on
        this.state.activeTool = { kind: 'pan' };
        this.state.activeDock = null;
        this.state.inspector = { kind: 'building', buildingId: b.id };
      }
    } else if (this.rail().stationAt(b.id)?.joined) {
      this.notify(`${name} joined the line.${path}`, 'success');
    } else this.notify(`Built ${name}.${path}${others === 0 ? ' Place another one far away, and trains start running.' : ''}`, 'success');
  }

  /** Lays what path is missing between a station and the paths that guests use. Returns how many tiles that took. */
  private pavePathTo(b: PlacedBuilding): number {
    if (this.rail().stationAt(b.id)?.stop.door) return 0;
    const plot = plotOf(b);
    const front = doorstep(plot, b.facing ?? 0);
    const way = pathToStation(this.map, b, [front[1], front[0], front[2], ...around(plot)].filter(Boolean), (x, y) => this.buildings.some((o) => covers(o, x, y)) || this.scenery.some((s) => sceneryCovers(s, x, y)));
    if (!way) return 0;
    const near = this.map.getTile(way[0].x, way[0].y)?.path ?? 'asphalt_path';
    const kind = PATH_MAP[near].bridge ? 'asphalt_path' : near;
    const missing = way.filter((c) => !this.map.getTile(c.x, c.y)?.path);
    const econ = this.state.economy;
    const price = missing.length * PATH_MAP[kind].cost;
    if (missing.length === 0 || (!econ.unlimitedCash && econ.cash < price)) return 0;
    for (const c of missing) this.map.placePath(c.x, c.y, kind);
    if (!econ.unlimitedCash) econ.cash -= price;
    econ.totalSpentConstruction += price;
    econ.currentMonthLedger.constructionCosts += price;
    this.recomputeExhibits();
    return missing.length;
  }

  connectStationPath(id: string): void {
    const b = this.buildings.find((x) => x.id === id && x.buildingId === STATION);
    if (!b) return;
    this.undoable(this.takeSnapshot(), () => {
      const n = this.pavePathTo(b);
      if (n === 0) {
        this.notify(`No paths near enough to ${this.stationName(id)}, or something is in the way. Lay one to its door from Build.`, 'warning');
        return false;
      }
      this.state.hasUnsavedChanges = true;
      this.notify(`A path now leads to ${this.stationName(id)}.`, 'success');
      this.emit();
      return true;
    });
  }

  /** Starts laying track at a station. */
  layFromStation(id: string): void {
    const b = this.buildings.find((x) => x.id === id && x.buildingId === STATION);
    if (!b) return;
    const from = layTo(this.map, this.buildings, this.railPlan, null, { x: b.x, y: b.y }).from;
    this.state.inspector = null;
    this.state.activeDock = null;
    this.state.activeTool = { kind: 'track', job: 'lay', from };
    this.emit();
  }

  /** Works a station into hand-built track by itself. */
  joinStationToLine(id: string): void {
    const b = this.buildings.find((x) => x.id === id && x.buildingId === STATION);
    if (!b || this.railPlan.mode !== 'manual') return;
    this.undoable(this.takeSnapshot(), () => {
      const res = joinStation(this.map, this.buildings, this.railPlan, b);
      if (!res.changed) {
        this.notify(res.problem ?? 'That did not work.', 'warning');
        return false;
      }
      this.state.hasUnsavedChanges = true;
      const { line } = this.rail();
      this.notify(`${this.stationName(id)} joined the line${line ? `: ${line.stops.length} stations` : ''}.`, 'success');
      this.emitSfx('victory');
      this.emit();
      return true;
    });
  }

  stationLevel(b: PlacedBuilding): number {
    return levelOf(this.railPlan, b);
  }

  setStationLevel(id: string, level: number): void {
    const b = this.buildings.find((x) => x.id === id && x.buildingId === STATION);
    const to = Math.max(MIN_STATION, Math.min(MAX_STATION, level));
    if (!b || to === this.stationLevel(b)) return;
    this.undoable(this.takeSnapshot(), () => {
      b.railLevel = to;
      settleTrack(this.railPlan, this.buildings, b);
      this.state.hasUnsavedChanges = true;
      this.emit();
      return true;
    });
  }

  clearTrack(): void {
    if (this.railPlan.track.size === 0) return;
    this.undoable(this.takeSnapshot(), () => {
      this.railPlan.track.clear();
      this.railPlan.rev++;
      this.dropRailCursor();
      this.state.hasUnsavedChanges = true;
      this.notify('All track cleared. Undo brings it back.', 'info');
      this.emit();
      return true;
    });
  }

  /** Places where hand-built track can go on. */
  trackEnds(): ReturnType<typeof openEnds> {
    return this.railPlan.mode === 'manual' ? openEnds(this.railPlan, this.buildings) : [];
  }

  dropRailCursor(): void {
    const tool = this.state.activeTool;
    if (tool.kind === 'track' && tool.from) this.state.activeTool = { ...tool, from: null };
  }

  /** Says so if stations are left off the line, once for each way things stand. */
  private railTold = '';
  private reportRail(): void {
    const stations = this.buildings.filter((b) => b.buildingId === STATION).length;
    const on = this.rail().line?.stops.length ?? 0;
    const now = this.railPlan.mode === 'auto' && stations > 1 && on < stations ? `${stations}/${on}` : '';
    if (now !== this.railTold && now) {
      const text = on === 0
        ? 'The monorail has no way between your stations without going through enclosures. Leave a gap, or move a station.'
        : `${stations - on} monorail station${stations - on === 1 ? '' : 's'} can't be reached without going through enclosures.`;
      this.pushMessage(text, 'info');
      this.notify(text, 'warning');
    }
    this.railTold = now;
  }

  /** A finger that slides along says the same thing only once in a while. */
  private trackWarned = { text: '', at: 0 };
  private warnTrack(text: string): void {
    const now = performance.now();
    if (text === this.trackWarned.text && now - this.trackWarned.at < 2500) return;
    this.trackWarned = { text, at: now };
    this.notify(text, 'warning');
  }

  private applyTrack(coord: TileCoord): boolean {
    const tool = this.state.activeTool;
    if (tool.kind !== 'track') return false;
    const plan = this.railPlan;
    if (tool.job === 'lay') {
      const before = this.rail().line?.stops.length ?? 0;
      const looped = this.rail().line?.loop ?? false;
      const res = layTo(this.map, this.buildings, plan, tool.from, coord);
      this.state.activeTool = { ...tool, from: res.from };
      if (res.problem) this.warnTrack(res.problem);
      if (res.changed) {
        this.state.hasUnsavedChanges = true;
        const after = this.rail().line?.stops.length ?? 0;
        if (after > before || (this.rail().line?.loop && !looped)) {
this.notify(this.rail().line!.loop && !looped ? 'The loop is closed. Trains go all the way round.' : `${after} stations on the line now.`, 'success');
          this.emitSfx('victory');
        }
      }
      this.emit();
      return res.changed;
    }
    let changed = false;
    if (tool.job === 'remove') changed = removeTrack(plan, [coord]);
    else {
      const by = tool.job === 'up' ? 1 : -1;
      const station = this.buildings.find((b) => b.buildingId === STATION && covers(b, coord.x, coord.y));
      if (station) {
        const to = this.stationLevel(station) + by;
        if (to < MIN_STATION || to > MAX_STATION) this.notify(by > 0 ? 'The station is as high as it goes.' : 'The station is as low as it goes.', 'warning');
        else {
          station.railLevel = to;
          settleTrack(plan, this.buildings, station);
          changed = true;
        }
      } else {
        const res = bendTrack(this.map, plan, this.buildings, coord, by);
        if (res.problem) this.warnTrack(res.problem);
        changed = res.changed;
      }
    }
    if (changed) {
      this.state.hasUnsavedChanges = true;
      this.emit();
    }
    return changed;
  }

  sinceLastStep(): number {
    return this.state.speed > 0 ? this.simAccumulator * this.state.speed : 0;
  }

  /** The next strip of land for sale round the zoo, or null when it is as large as it gets. */
  landOffer(): LandOffer | null {
    const { width, height } = this.map;
    const side = Math.max(0, Math.min(LAND_STEP / 2, Math.floor((MAX_MAP_SIZE - width) / 2)));
    const back = Math.max(0, Math.min(LAND_STEP, MAX_MAP_SIZE - height));
    if (side === 0 && back === 0) return null;
    const w = width + side * 2;
    const h = height + back;
    return { side, back, width: w, height: h, cost: (w * h - width * height) * LAND_PRICE };
  }

  askForLand(): void {
    const offer = this.landOffer();
    if (!offer) return;
    const econ = this.state.economy;
    if (!econ.unlimitedCash && econ.cash < offer.cost) {
      this.notify(`This land costs $${offer.cost.toLocaleString()}.`, 'error');
      return;
    }
    this.cancelPendingPlacement();
    this.state.confirmModal = { kind: 'buy_land', width: offer.width, height: offer.height, cost: offer.cost };
    this.emit();
  }

  private buyLand(): void {
    const offer = this.landOffer();
    const econ = this.state.economy;
    if (!offer || (!econ.unlimitedCash && econ.cash < offer.cost)) return;
    const { side: dx, back: dy } = offer;
    const rot = this.state.mapRotation;
    const middle = worldToTileFloat(this.camera.x, this.camera.y - HALF_H);
    const at = viewToMapFloat(middle.x + 0.5, middle.y + 0.5, this.map.width, this.map.height, rot);

    const wasOutside = (x: number, y: number) => x < dx + 2 || y < dy + 2 || x >= this.map.width - dx - 2;
    // The trees beyond the old wall make way
    this.scenery = this.scenery.filter((s) => !this.map.getTile(s.x, s.y)?.isExterior);
    this.map.enlarge(dx, dy);
    // Everything keeps its place on the ground, which now counts from a corner further out
    const move = (p: { x: number; y: number } | undefined | null) => {
      if (!p) return;
      p.x += dx;
      p.y += dy;
    };
    const walk = (p: { x: number; y: number; targetX: number; targetY: number }) => {
      move(p);
      p.targetX += dx;
      p.targetY += dy;
    };
    for (const a of this.animals) {
      walk(a);
      if (a.homeX !== undefined) a.homeX += dx;
      if (a.homeY !== undefined) a.homeY += dy;
    }
    for (const g of this.guests) {
      walk(g);
      move(g.plan);
    }
    for (const s of this.staff) {
      walk(s);
      s.way = undefined;
      s.wayFor = undefined;
      move(s.tour?.spot);
      if (s.entry) for (const p of [s.entry.ladder.foot, s.entry.ladder.rung, s.entry.ladder.dock]) move(p);
    }
    for (const list of [this.scenery, this.buildings, this.litter, this.floatingFeedback]) for (const p of list) move(p);
    shiftTrack(this.railPlan, dx, dy);
    // Exhibits are found again by where they were: names, care and shows carry over
    this.exhibits = this.exhibits.map((e) => {
      const tiles = e.tiles.map((c) => ({ x: c.x + dx, y: c.y + dy }));
      move(e.show);
      return { ...e, tiles, tileKeys: new Set(tiles.map((c) => `${c.x},${c.y}`)) };
    });
    this.plantNewLand(wasOutside);

    if (!econ.unlimitedCash) econ.cash -= offer.cost;
    econ.totalSpentConstruction += offer.cost;
    econ.currentMonthLedger.constructionCosts += offer.cost;
    this.state.mapWidth = this.map.width;
    this.state.mapHeight = this.map.height;
    this.state.totalTileCount = this.map.width * this.map.height;
    this.state.inspector = null;
    this.state.followTarget = null;
    this.state.overlapCandidates = [];
    this.state.hoveredTile = null;
    this.state.hasUnsavedChanges = true;
    this.clearUndo();
    this.recomputeExhibits();
    this.jumpCameraToTile(at.x + dx - 0.5, at.y + dy - 0.5);
    this.notify(`Your zoo is now ${this.map.width}×${this.map.height}. The new land is on both sides and at the back.`, 'success');
    this.emit();
  }

  /** A few trees like the ones already here, so that new land doesn't look bare. */
  private plantNewLand(isNew: (x: number, y: number) => boolean): void {
    const count = new Map<SceneryId, number>();
    for (const s of this.scenery) {
      const t = this.map.getTile(s.x, s.y);
      if (!t?.exhibitId && SCENERY_CATALOG[s.sceneryId]?.kind === 'foliage') count.set(s.sceneryId, (count.get(s.sceneryId) ?? 0) + 1);
    }
    const common = [...count].sort((a, b) => b[1] - a[1]).map(([id]) => id);
    const trees: readonly [SceneryId, SceneryId] = [common[0] ?? 'deciduous_oak', common[1] ?? common[0] ?? 'birch_tree'];
    const taken = new Set(this.scenery.flatMap((s) => plotTiles(sceneryPlot(s)).map((c) => `${c.x},${c.y}`)));
    const plant = (x: number, y: number, sceneryId: SceneryId) => {
      if (taken.has(`${x},${y}`)) return;
      taken.add(`${x},${y}`);
      this.scenery.push({ id: `scenery_${this.entitySeq++}`, sceneryId, x, y });
    };
    for (const n of naturalScenery(this.map, { trees, woods: 0.16 })) if (isNew(n.x, n.y)) plant(n.x, n.y, n.sceneryId);
    for (const t of this.map.getAllTiles()) {
      if (!t.isExterior || t.path || t.terrain === 'concrete') continue;
      const hash = (t.x * 37 + t.y * 91) % 11;
      if (hash === 0 || hash === 4 || hash === 8) plant(t.x, t.y, trees[hash === 8 ? 1 : 0]);
    }
  }

  /** Opens a show of the player's choice. */
  startShow(exhibitId: string, kind: ShowKind): boolean {
    const ex = this.exhibits.find((e) => e.id === exhibitId);
    if (!ex || !ex.hasGrandstand || ex.show || (ex.showRest ?? 0) > 0) return false;
    const date = this.state.date;
    const ok = this.sim.startShow(ex, this.map, this.animals, this.guests, this.buildings, `Y${date.year}·M${date.month}·D${date.day}`, this.simCallbacks, kind);
    if (ok && this.state.speed === 0) this.notify('The show starts as soon as the game is running.', 'info');
    this.emit();
    return ok;
  }

  private readonly simCallbacks: SimCallbacks = {
    onRevenue: (kind, amount) => {
      this.state.economy.cash += amount;
      this.state.economy.currentMonthLedger[kind] += amount;
    },
    onNotify: (text, tone) => {
      this.notify(text, tone);
      if (tone === 'error' || tone === 'warning') {
        this.pushMessage(text, 'alert');
      } else if (tone === 'success') {
        this.pushMessage(text, 'success');
      }
    },
    onBirth: (father, young, exhibit) => {
      const cfg = ANIMAL_CATALOG[father.speciesId];
      const isEgg = laysEggs(father.speciesId);
      const mother = this.animals.find((a) => a.id === father.mateId);
      const free = exhibit.tiles.filter((c) => {
        const t = this.map.getTile(c.x, c.y);
        return t && !exhibit.solid.has(`${c.x},${c.y}`) && TERRAIN_MAP[t.terrain].isWater === Boolean(cfg.requiresTank);
      });
      let first: AnimalEntity | null = null;
      for (let i = 0; i < young; i++) {
        const spot = free[Math.floor(Math.random() * free.length)];
        const baby = this.spawnAnimal(father.speciesId, spot ? spot.x + 0.5 : father.x, spot ? spot.y + 0.5 : father.y, exhibit.id, !isEgg, isEgg, Math.random() < 0.5 ? 'M' : 'F');
        baby.fatherId = father.id;
        baby.motherId = mother?.id;
        first ??= baby;
      }
      // Everybody of their kind is pleased
      for (const a of this.animals) if (a.exhibitId === exhibit.id && a.speciesId === father.speciesId) a.happiness = Math.min(100, a.happiness + 12);
      const who = mother?.name ?? `A ${cfg.name}`;
      let birthMsg = isEgg
        ? `${who} laid ${young === 1 ? 'an egg' : `${young} eggs`}! ${cfg.pack === 'dinoDigs' ? 'A Dino Scientist' : 'A zookeeper'} has to look after ${young === 1 ? 'it' : 'them'}.`
        : `${who} gave birth to ${young === 1 ? 'a baby' : `${young} babies`}!`;
      const grant = FIRST_BIRTH_GRANTS[father.speciesId];
      if (grant && !this.state.birthGrants.includes(father.speciesId)) {
        this.state.birthGrants.push(father.speciesId);
        this.state.economy.cash += grant;
        birthMsg += ` The first one born here earns a $${grant.toLocaleString()} grant!`;
      }
      if (
        this.state.research.unlockedIds.includes('cons_endangered_animals') ||
        this.state.research.unlockedIds.includes('conservation_breeding')
      ) {
        this.state.economy.cash += 500 * young;
        birthMsg += ` (+$${500 * young} Conservation Grant!)`;
      }
      const births = this.state.scenario.objectives.find((o) => o.id === 'births');
      if (births && this.state.scenario.status === 'active') births.current += young;
      if (first) this.showBanner(birthMsg, 'success', { kind: 'animal', animalId: first.id });
      this.notify(birthMsg, 'success');
      this.exhibitsDirty = true;
    },
    onExhibitsDirty: () => {
      this.exhibitsDirty = true;
    },
  };

  private tickFixed(simDt: number): void {
    if (this.exhibitsDirty) {
      this.recomputeExhibits();
    }

    const date = this.state.date;
    const dateLabel = `Y${date.year}·M${date.month}·D${date.day}`;

    this.sim.rail.setup = this.railPlan;
    this.sim.step(
      simDt,
      this.map,
      this.exhibits,
      this.animals,
      this.guests,
      this.staff,
      this.buildings,
      this.litter,
      this.state.economy.admissionPrice,
      this.state.metrics.zooRating,
      dateLabel,
      this.simCallbacks,
    );

    // Advance split Research & Conservation program categories independently
    const research = this.state.research;
    const advanceGroup = (
      group: ProgramGroup,
      funding: ResearchFundingLevel,
      cats: readonly ProgramCategoryMeta[],
    ) => {
      if (funding === 'none') return;
      const activeCats = cats.filter((c) => {
        if (!research.activeCategories[c.id]) return false;
        const proj = currentProject(c.id, research.unlockedIds);
        return Boolean(proj && !research.unlockedIds.includes(proj.id));
      });
      if (activeCats.length === 0) return;

      const totalRate = funding === 'high' ? 5.8 : funding === 'medium' ? 3.0 : 1.3;
      const perCatDelta = (simDt * totalRate) / activeCats.length;
      research.points += simDt * totalRate;

      for (const cat of activeCats) {
        research.categoryPoints[cat.id] = (research.categoryPoints[cat.id] ?? 0) + perCatDelta;
        const proj = currentProject(cat.id, research.unlockedIds);
        if (!proj) continue;
        if (
          research.categoryPoints[cat.id] >= proj.pointsRequired &&
          !research.unlockedIds.includes(proj.id)
        ) {
          research.unlockedIds.push(proj.id);
          if (proj.cashGrant && proj.cashGrant > 0) {
            this.state.economy.cash += proj.cashGrant;
          }
          if (proj.id === 'res_animal_care') {
            for (const a of this.animals) {
              a.health = Math.min(100, a.health + 15);
              a.happiness = Math.min(100, a.happiness + 8);
            }
          } else if (proj.id === 'res_fences') {
            for (const ex of this.exhibits) {
              repairAllExhibitFences(this.map, ex);
            }
            this.exhibitsDirty = true;
          } else if (proj.id === 'res_dino_care') {
            for (const ex of this.exhibits) {
              if (ex.isElectrified && !ex.isPowered) restoreExhibitPower(this.map, ex);
            }
            for (const a of this.animals) {
              if (a.isEgg) a.eggProgress = Math.min(99, a.eggProgress + 35);
            }
            this.exhibitsDirty = true;
          } else if (proj.id === 'res_marine_care') {
            for (const ex of this.exhibits) {
              if (ex.isTank) ex.waterCleanliness = 100;
            }
          } else if (proj.id === 'res_toys_education') {
            for (const a of this.animals) {
              a.fun = Math.min(100, a.fun + 20);
            }
          } else if (proj.id === 'cons_scenery') {
            for (const g of this.guests) {
              g.happiness = Math.min(100, g.happiness + 12);
            }
          }

          research.monthlyCost = computeProgramsMonthlyCost(research);
          this.emitSfx('victory');
          const prefix = group === 'conservation' ? 'Conservation' : 'Research';
          const msgText = `${prefix} Complete: ${proj.title} (${proj.bonusTag})!`;
          this.pushMessage(msgText, 'success');
          this.notify(msgText, 'success');
          this.state.unlockPopup = {
            id: proj.id,
            group: proj.group,
            categoryLabel: proj.categoryLabel,
            title: proj.title,
            description: proj.description,
            bonusTag: proj.bonusTag,
            cashGrant: proj.cashGrant,
          };
        }
      }
    };

    advanceGroup('research', research.researchFunding, RESEARCH_CATEGORIES);
    advanceGroup('conservation', research.conservationFunding, CONSERVATION_CATEGORIES);

    date.dayProgress += simDt * DAYS_PER_SECOND;
    let shouldEmit = false;

    while (date.dayProgress >= 1) {
      date.dayProgress -= 1;
      date.day += 1;
      shouldEmit = true;
      if (date.day > 30) {
        date.day = 1;
        date.month += 1;
        this.state.scenario.elapsedMonths += 1;
        if (date.month > 12) {
          date.month = 1;
          date.year += 1;
        }
        this.processMonthlyTick();
      }
    }

    this.uiRefreshAccumulator += simDt;
    if (this.uiRefreshAccumulator >= 0.85) {
      this.uiRefreshAccumulator = 0;
      this.refreshStars();
      this.refreshMetricsAndObjectives();
      shouldEmit = true;
    }

    if (shouldEmit) {
      this.emit();
    }
  }

  private processMonthlyTick(): void {
    const econ = this.state.economy;

    for (const a of this.animals) {
      if (a.isEgg) continue;
      a.ageMonths += 1;
      if (a.isBaby && a.ageMonths >= 3) {
        a.isBaby = false;
      }
    }

    let animalUpkeep = 0;
    for (const a of this.animals) {
      animalUpkeep += ANIMAL_CATALOG[a.speciesId]?.monthlyUpkeep ?? 80;
    }
    for (const ex of this.exhibits) animalUpkeep += careCost(ex.care, ex.animalIds.length);
    let buildingUpkeep = 0;
    for (const b of this.buildings) {
      buildingUpkeep += BUILDING_CATALOG[b.buildingId]?.monthlyUpkeep ?? 15;
      b.monthlyRevenue = 0;
    }
    // One compost yard handles the whole park
    const compost = this.buildings.find((b) => b.buildingId === 'compost_yard');
    if (compost) {
      const earned = this.animals.filter((a) => !a.isEgg && !a.isEscaped && !ANIMAL_CATALOG[a.speciesId]?.requiresTank).length * 7;
      if (!econ.unlimitedCash) econ.cash += earned;
      econ.currentMonthLedger.concessions += earned;
      compost.monthlyRevenue = earned;
      compost.totalRevenue += earned;
      compost.totalVisits++;
    }
    let staffSalaries = 0;
    for (const s of this.staff) {
      staffSalaries += STAFF_CATALOG[s.role].monthlySalary;
    }
    const loanInterest = Math.round(econ.loanBalance * 0.02);
    const researchCosts = this.state.research.monthlyCost;

    const totalUpkeep = animalUpkeep + buildingUpkeep + staffSalaries + loanInterest + researchCosts;
    econ.currentMonthLedger.animalUpkeep = animalUpkeep;
    econ.currentMonthLedger.buildingUpkeep = buildingUpkeep;
    econ.currentMonthLedger.staffSalaries = staffSalaries;
    econ.currentMonthLedger.loanInterest = loanInterest;
    econ.currentMonthLedger.researchCosts = researchCosts;

    if (!econ.unlimitedCash) {
      econ.cash -= totalUpkeep;
    }

    const income =
      econ.currentMonthLedger.admissions +
      econ.currentMonthLedger.concessions +
      econ.currentMonthLedger.gifts;
    econ.monthlyIncome = income;
    econ.monthlyUpkeep = totalUpkeep;
    econ.lastMonthLedger = { ...econ.currentMonthLedger };
    econ.currentMonthLedger = emptyLedger();

    this.refreshMetricsAndObjectives();

    const net = income - totalUpkeep;
    econ.history = [
      ...(econ.history ?? []),
      {
        // The calendar has already rolled over, so label the month that just closed
        year: this.state.date.month === 1 ? this.state.date.year - 1 : this.state.date.year,
        month: this.state.date.month === 1 ? 12 : this.state.date.month - 1,
        income,
        expenses: totalUpkeep,
        cash: econ.cash,
        guests: this.state.metrics.guestCount,
        rating: this.state.metrics.zooRating,
      },
    ].slice(-HISTORY_MONTHS);
    this.pushMessage(
      `Monthly report: net ${net >= 0 ? '+' : '-'}$${Math.abs(Math.round(net)).toLocaleString()} (Rating ${this.state.metrics.zooRating}%).`,
      'info',
    );
    this.reportCrowds();

    const sc = this.state.scenario;
    if (sc.status === 'active' && sc.monthLimit !== null && sc.elapsedMonths >= sc.monthLimit) {
      const allDone = sc.objectives.every((o) => o.completed);
      if (!allDone) {
        sc.status = 'failed';
        this.state.speed = 0;
        this.pushMessage(`Time is up on ${sc.title}!`, 'alert');
        this.notify(`Time is up on ${sc.title}!`, 'error');
      }
    }
  }

  private refreshMetricsAndObjectives(): void {
    const m = this.state.metrics;
    const activeAnimals = this.animals.filter((a) => !a.isEscaped && !a.isEgg);
    const exhibited = activeAnimals.filter((a) => a.exhibitId !== null);

    const allSpecies = new Set(exhibited.map((a) => a.speciesId));
    const baseSpecies = new Set(
      exhibited.filter((a) => ANIMAL_CATALOG[a.speciesId].pack === 'base').map((a) => a.speciesId),
    );
    const dinoSpecies = new Set(
      exhibited.filter((a) => ANIMAL_CATALOG[a.speciesId].pack === 'dinoDigs').map((a) => a.speciesId),
    );
    const marineSpecies = new Set(
      exhibited.filter((a) => ANIMAL_CATALOG[a.speciesId].pack === 'marineMania').map((a) => a.speciesId),
    );

    const dinoAnimals = exhibited.filter((a) => ANIMAL_CATALOG[a.speciesId].pack === 'dinoDigs');
    const avgDinoSuitability =
      dinoAnimals.length > 0
        ? Math.round(dinoAnimals.reduce((acc, a) => acc + a.suitability, 0) / dinoAnimals.length)
        : 0;

    const bestShowRating = this.exhibits.reduce((best, ex) => Math.max(best, ex.showRating), 0);

    m.animalCount = this.animals.length;
    m.exhibitCount = this.exhibits.length;
    m.speciesCount = allSpecies.size;
    m.baseSpeciesCount = baseSpecies.size;
    m.dinoSpeciesCount = dinoSpecies.size;
    m.marineSpeciesCount = marineSpecies.size;
    m.avgDinoSuitability = avgDinoSuitability;
    m.bestShowRating = bestShowRating;
    m.escapedCount = this.animals.filter((a) => a.isEscaped).length;
    m.staffCount = this.staff.length;
    m.guestCount = this.guests.length;

    m.animalHappiness =
      activeAnimals.length > 0
        ? Math.round(activeAnimals.reduce((acc, a) => acc + a.happiness, 0) / activeAnimals.length)
        : 0;

    m.guestHappiness =
      this.guests.length > 0
        ? Math.round(this.guests.reduce((acc, g) => acc + g.happiness, 0) / this.guests.length)
        : 75;

    // Zoo Rating Formula (0–100):
    // Animal Happiness (40%) + Guest Happiness (35%) + Species Variety & Appeal (15%) + Cleanliness / No Escapes (10%)
    const animalScore = activeAnimals.length > 0 ? (m.animalHappiness / 100) * 40 : 0;
    const guestScore = (m.guestHappiness / 100) * 35;

    let appealSum = 0;
    for (const sp of allSpecies) {
      appealSum += ANIMAL_CATALOG[sp]?.guestAppeal ?? 60;
    }
    const avgAppeal = allSpecies.size > 0 ? appealSum / allSpecies.size : 0;
    const showLift = bestShowRating * 0.04;
    let beauty = 0;
    const attractionKinds = new Set<string>();
    for (const b of this.buildings) {
      const cfg = BUILDING_CATALOG[b.buildingId];
      beauty += cfg?.beauty ?? 0;
      if (cfg?.serviceType === 'attraction') attractionKinds.add(b.buildingId);
    }
    beauty = Math.round(beauty);
    const attractions = attractionKinds.size;
    const parkLift = Math.min(2, beauty * 0.04) + Math.min(2, attractions * 0.5);
    const researchLift =
      (this.state.research.unlockedIds.includes('res_toys_education') ||
      this.state.research.unlockedIds.includes('guest_hospitality')
        ? 1.5
        : 0) +
      (this.state.research.unlockedIds.includes('res_shelters_buildings') ? 1.0 : 0);
    const varietyScore = Math.min(
      15,
      allSpecies.size * 2.6 +
        (avgAppeal / 100) * Math.min(4.5, allSpecies.size * 1.1) +
        showLift +
        parkLift +
        researchLift,
    );

    const litterPenalty = Math.min(60, (this.litter.length * 4) / sprawl(this.map));
    const escapePenalty = m.escapedCount * 45;
    m.cleanlinessRating = Math.max(0, Math.min(100, Math.round(100 - litterPenalty - escapePenalty)));
    const cleanlinessScore = (m.cleanlinessRating / 100) * 10;

    m.ratingBreakdown = {
      animalScore: Math.round(animalScore),
      guestScore: Math.round(guestScore),
      varietyScore: Math.round(varietyScore),
      cleanlinessScore: Math.round(cleanlinessScore),
    };

    m.zooRating = Math.max(
      0,
      Math.min(100, Math.round(animalScore + guestScore + varietyScore + cleanlinessScore)),
    );

    // Evaluate Zoo Tycoon Awards & Cash Grants
    const d = this.state.date;
    const dateStamp = `Yr ${d.year}, Mo ${d.month}`;
    for (const award of this.state.awards) {
      if (award.unlocked || this.state.appView !== 'PLAYING') continue;
      let achieved = false;
      if (award.id === 'best_new_zoo') {
        achieved = m.zooRating >= 45 && m.exhibitCount >= 3;
      } else if (award.id === 'highest_animal_happiness') {
        achieved = activeAnimals.length >= 4 && m.animalHappiness >= 85;
      } else if (award.id === 'cleanest_zoo') {
        achieved = m.guestCount >= 10 && m.cleanlinessRating >= 95;
      } else if (award.id === 'guest_favorite') {
        achieved = m.guestCount >= 15 && m.guestHappiness >= 85;
      } else if (award.id === 'master_conservator') {
        achieved = m.speciesCount >= 6;
      } else if (award.id === 'garden_zoo') {
        achieved = beauty >= 40;
      } else if (award.id === 'day_out') {
        achieved = attractions >= 4 && m.guestCount >= 10 && m.guestHappiness > 75;
      } else if (award.id === 'world_zoo') {
        achieved = m.speciesCount >= 15 && m.zooRating >= 85;
      } else if (award.id === 'showstopper_marine') {
        achieved = m.bestShowRating >= 70;
      }
      if (achieved) {
        award.unlocked = true;
        award.unlockedDate = dateStamp;
        this.state.economy.cash += award.cashGrant;
        this.emitSfx('victory');
        const msg = `Award Earned: ${award.title}! (+$${award.cashGrant.toLocaleString()} grant)`;
        this.pushMessage(msg, 'success');
        this.notify(msg, 'success');
      }
    }

    const sc = this.state.scenario;
    // Once a scenario is decided its goals stay as they were; the park itself keeps running
    // The display zoo behind the main menu must not earn anything either
    if (sc.status !== 'active' || this.state.appView !== 'PLAYING') return;
    const econ = this.state.economy;
    const speciesFrom = (...biomes: string[]) => [...allSpecies].filter((id) => biomes.includes(ANIMAL_CATALOG[id]?.biome)).length;
    for (const obj of sc.objectives) {
      if (obj.id === 'base_species') {
        obj.current = m.baseSpeciesCount;
        obj.completed = obj.current >= obj.target;
      } else if (obj.id === 'dino_species') {
        obj.current = m.dinoSpeciesCount;
        obj.completed = obj.current >= obj.target;
      } else if (obj.id === 'marine_species') {
        obj.current = m.marineSpeciesCount;
        obj.completed = obj.current >= obj.target;
      } else if (obj.id === 'total_species') {
        obj.current = m.speciesCount;
        obj.completed = obj.current >= obj.target;
      } else if (obj.id === 'dino_suitability') {
        obj.current = m.avgDinoSuitability;
        obj.completed = m.dinoSpeciesCount > 0 && obj.current >= obj.target;
      } else if (obj.id === 'zero_escapes') {
        obj.current = m.escapedCount;
        obj.completed = m.escapedCount === 0;
      } else if (obj.id === 'show_rating') {
        obj.current = m.bestShowRating;
        obj.completed = obj.current >= obj.target;
      } else if (obj.id === 'animal_happiness') {
        obj.current = m.animalHappiness;
        obj.completed = obj.current >= obj.target;
      } else if (obj.id === 'guest_happiness') {
        obj.current = m.guestHappiness;
        obj.completed = obj.current >= obj.target;
      } else if (obj.id === 'tundra_species') {
        obj.current = speciesFrom('Tundra');
        obj.completed = obj.current >= obj.target;
      } else if (obj.id === 'desert_species') {
        obj.current = speciesFrom('Desert', 'Savannah');
        obj.completed = obj.current >= obj.target;
      } else if (obj.id === 'rainforest_species') {
        obj.current = speciesFrom('Rainforest');
        obj.completed = obj.current >= obj.target;
      } else if (obj.id === 'highland_species') {
        obj.current = speciesFrom('Highland', 'Coniferous Forest', 'Tundra');
        obj.completed = obj.current >= obj.target;
      } else if (obj.id === 'beauty') {
        obj.current = beauty;
        obj.completed = obj.current >= obj.target;
      } else if (obj.id === 'attraction_count') {
        obj.current = attractions;
        obj.completed = obj.current >= obj.target;
      } else if (obj.id === 'births') {
        // Counted as each baby arrives
        obj.completed = obj.current >= obj.target;
      } else if (obj.id === 'guest_count') {
        obj.current = m.guestCount;
        obj.completed = obj.current >= obj.target;
      } else if (obj.id === 'monthly_profit') {
        obj.current = Math.round(econ.monthlyIncome - econ.monthlyUpkeep);
        obj.completed = obj.current >= obj.target;
      } else if (obj.id === 'cash_on_hand') {
        obj.current = Math.round(econ.cash);
        obj.completed = obj.current >= obj.target;
      } else if (obj.id === 'loan_free') {
        obj.current = econ.loanBalance;
        obj.completed = econ.loanBalance <= 0;
      } else if (obj.id === 'cleanliness') {
        obj.current = m.cleanlinessRating;
        obj.completed = m.exhibitCount > 0 && obj.current >= obj.target;
      } else if (obj.id === 'zoo_rating') {
        obj.current = m.zooRating;
        obj.completed = obj.current >= obj.target;
      }
    }

    if (sc.status === 'active' && sc.objectives.length > 0 && sc.objectives.every((o) => o.completed)) {
      sc.status = 'won';
      markScenarioCompleted(sc.id);
      const winMsg = `Scenario Complete: ${sc.title}!`;
      this.pushMessage(winMsg, 'success');
      this.notify(winMsg, 'success');
    }
  }

  setPerformanceTelemetry(fps: number, visibleTiles: number, totalTiles: number): void {
    this.state.fps = fps;
    this.state.visibleTileCount = visibleTiles;
    this.state.totalTileCount = totalTiles;
  }

  setSpeed(speed: GameSpeed): void {
    if (this.state.speed === speed) return;
    this.state.speed = speed;
    this.emit();
  }

  setActiveDock(dock: DockCategory | null): void {
    if (this.state.activeDock === dock) {
      this.state.activeDock = null;
    } else {
      this.state.activeDock = dock;
    }
    if (this.state.activeDock !== 'animals') {
      this.state.animalFilterExhibitId = null;
    }
    // Opening another drawer puts the last tool away, so a stray tap can't build with it
    if (dock !== null && dock !== 'bulldoze') {
      this.state.activeTool = { kind: 'pan' };
      this.state.pendingPlacement = null;
    }
    if (dock === 'bulldoze') {
      this.state.activeTool = { kind: 'bulldoze', brushSize: 1 };
      this.state.pendingPlacement = null;
    }
    this.emit();
  }

  setConstructionTab(tab: ConstructionSubTab): void {
    this.state.constructionTab = tab;
    this.state.activeDock = 'construction';
    this.emit();
  }

  setExhibitTab(tab: ExhibitSubTab): void {
    this.state.exhibitTab = tab;
    this.state.activeDock = 'exhibits';
    this.emit();
  }

  setAnimalPackTab(pack: ExpansionPack): void {
    this.state.animalPackTab = pack;
    this.state.animalRosterTab =
      pack === 'dinoDigs' ? 'dino' : pack === 'marineMania' ? 'marine' : 'base';
    this.state.activeDock = 'animals';
    this.emit();
  }

  setAnimalRosterTab(tab: AnimalRosterTab): void {
    this.state.animalRosterTab = tab;
    this.state.animalPackTab =
      tab === 'dino' ? 'dinoDigs' : tab === 'marine' ? 'marineMania' : 'base';
    this.state.activeDock = 'animals';
    this.emit();
  }

  setSceneryBiome(biome: BiomeId | 'all'): void {
    if (this.state.sceneryBiome === biome) return;
    this.state.sceneryBiome = biome;
    this.emit();
  }

  setAnimalBiomeFilter(biome: string): void {
    if (this.state.animalBiomeFilter === biome) return;
    this.state.animalBiomeFilter = biome;
    this.emit();
  }

  setAnimalSearchQuery(query: string): void {
    if (this.state.animalSearchQuery === query) return;
    this.state.animalSearchQuery = query;
    this.emit();
  }

  getAnimalUnlock(speciesId: AnimalId): AnimalUnlockStatus {
    const cfg = ANIMAL_CATALOG[speciesId];
    if (!cfg) return { unlocked: false, reason: 'Unknown species' };
    const elapsedMonths =
      (this.state.date.year - 1) * 12 + (this.state.date.month - 1);
    return getAnimalUnlockStatus(cfg.rawConfig, {
      elapsedMonths,
      research: this.state.research,
      unlockedSecretIds: this.state.unlockedSecretIds,
      unlockAllSpecies: this.state.unlockAllSpecies,
    });
  }

  setAdoptSex(sex: 'M' | 'F'): void {
    if (this.state.adoptSex === sex) return;
    this.state.adoptSex = sex;
    this.emit();
  }

  setLiveCostTooltip(tooltip: LiveCostTooltip | null): void {
    this.state.liveCostTooltip = tooltip;
  }

  estimateLiveToolTooltipForTile(coord: TileCoord): LiveCostTooltip | null {
    const tool = this.state.activeTool;
    const tile = this.map.getTile(coord.x, coord.y);
    if (!tile) return null;

    if (tool.kind === 'terrain') {
      const est = this.map.estimateTerrainCost(coord.x, coord.y, tool.terrain, tool.brushSize);
      if (est.count === 0) return null;
      return {
        x: coord.x + 0.5,
        y: coord.y + 0.5,
        text: `-$${est.cost.toLocaleString()}`,
        tone: 'cost',
      };
    }
    if (tool.kind === 'path') {
      if (tile.isLocked || tile.isExterior || (TERRAIN_MAP[tile.terrain].isWater && (!PATH_MAP[tool.path].bridge || tile.tankLevel > 0))) {
        return { x: coord.x + 0.5, y: coord.y + 0.5, text: 'Blocked', tone: 'invalid' };
      }
      if (tile.path === tool.path) return null;
      const pathCost =
        PATH_MAP[tool.path].cost;
      return { x: coord.x + 0.5, y: coord.y + 0.5, text: `-$${pathCost}`, tone: 'cost' };
    }
    if (tool.kind === 'elevation') {
      const coords = this.map.getBrushCoords(coord.x, coord.y, tool.brushSize);
      const editable = coords.filter((c) => {
        const t = this.map.getTile(c.x, c.y);
        return t && !t.isLocked;
      }).length;
      if (editable === 0) return null;
      return {
        x: coord.x + 0.5,
        y: coord.y + 0.5,
        text: `-$${(editable * 15).toLocaleString()}`,
        tone: 'cost',
      };
    }
    if (tool.kind === 'bulldoze') {
      const coords = this.map.getBrushCoords(coord.x, coord.y, tool.brushSize);
      let refund = 0;
      const counted = new Set<string>();
      let clearTiles = 0;
      for (const c of coords) {
        const t = this.map.getTile(c.x, c.y);
        if (!t || t.isLocked) continue;
        const sc = this.scenery.find((s) => sceneryCovers(s, c.x, c.y));
        if (sc && !counted.has(sc.id)) refund += Math.round((SCENERY_CATALOG[sc.sceneryId]?.cost ?? 40) * 0.4);
        const b = this.buildings.find((item) => covers(item, c.x, c.y));
        if (sc) counted.add(sc.id);
        if (b && !counted.has(b.id)) refund += Math.round((BUILDING_CATALOG[b.buildingId]?.cost ?? 100) * 0.4);
        const hasRemovableFence = (['n', 'e', 's', 'w'] as const).some(
          (e) => t.edges[e] && !t.edges[e]!.isPerimeterWall,
        );
        if (hasRemovableFence || t.path || sc || b || t.terrain !== 'grass') {
          clearTiles++;
        }
      }
      if (refund > 0) {
        return {
          x: coord.x + 0.5,
          y: coord.y + 0.5,
          text: `+$${refund.toLocaleString()}`,
          tone: 'refund',
        };
      }
      if (clearTiles > 0) {
        return {
          x: coord.x + 0.5,
          y: coord.y + 0.5,
          text: `-$${(clearTiles * 5).toLocaleString()}`,
          tone: 'refund',
        };
      }
    }
    return null;
  }

  setActiveTool(tool: ActiveTool): void {
    if (tool.kind === 'animal') {
      const unlock = this.getAnimalUnlock(tool.speciesId);
      if (!unlock.unlocked) {
        const name = ANIMAL_CATALOG[tool.speciesId]?.name ?? tool.speciesId;
        this.notify(`${name} is locked — ${unlock.reason}`, 'warning');
        return;
      }
    }
    this.state.activeTool = tool;
    this.state.pendingPlacement = null;
    this.itemInHand = tool.kind === 'scenery' ? (tool.moveId ?? null) : null;
    if (tool.kind === 'scenery') this.chosenFacing = tool.moveId ? (this.scenery.find((s) => s.id === tool.moveId)?.facing ?? 0) : null;
    this.state.liveCostTooltip = null;
    if (tool.kind !== 'pan') {
      this.state.inspector = null;
    }
    this.emit();
    this.suggestPlacement();
  }

  setBrushSize(size: BrushSize): void {
    const t = this.state.activeTool;
    if (t.kind === 'terrain' || t.kind === 'elevation' || t.kind === 'bulldoze') {
      this.state.activeTool = { ...t, brushSize: size };
      this.emit();
    }
  }

  setEnclosurePreset(preset: EnclosurePreset): void {
    this.state.enclosurePreset = preset;

    // Gently zoom out slightly on narrow mobile screens when choosing large enclosures so the full outline fits
    if (typeof preset === 'number' && preset >= 10) {
      const targetMaxZoom = preset >= 12 ? 0.56 : 0.66;
      if (this.camera.zoom > targetMaxZoom) {
        this.camera.zoom = targetMaxZoom;
      }
    }

    const p = this.state.pendingPlacement;
    if (preset === 'single' && p && p.kind === 'fence_rect') {
      this.state.pendingPlacement = null;
      this.emit();
      return;
    }

    if (preset !== 'single' && p && p.kind === 'fence_segments') {
      this.state.pendingPlacement = null;
      this.emit();
      return;
    }

    // If an enclosure preview is already staged, resize it live around its current center!
    if (p && p.kind === 'fence_rect' && p.endCoord && typeof preset === 'number') {
      const cx = Math.round((p.coord.x + p.endCoord.x) * 0.5);
      const cy = Math.round((p.coord.y + p.endCoord.y) * 0.5);
      this.stagePlacement({ x: cx, y: cy });
      return;
    }

    this.emit();
  }

  /** Height the next fence or tank wall will be built at. */
  chosenWallHeight(fenceId: FenceId): number {
    return FENCE_CATALOG[fenceId]?.isTankWall ? this.state.tankHeight : this.state.fenceHeight;
  }

  /** Changes the height for new walls, updating a preview that is already on the map. */
  setBuildHeight(isTank: boolean, level: number): void {
    if (isTank) this.state.tankHeight = Math.max(1, Math.min(MAX_TANK_HEIGHT, level));
    else this.state.fenceHeight = Math.max(1, Math.min(MAX_FENCE_HEIGHT, level));
    const p = this.state.pendingPlacement;
    if (p?.kind === 'fence_rect' && p.endCoord) {
      this.stagePlacement(p.coord, p.endCoord);
      return;
    }
    if (p?.kind === 'fence_segments' && p.segments) {
      this.state.pendingPlacement = this.buildFenceSegmentsPending(p.itemId as FenceId, [...p.segments]);
    }
    this.emit();
  }

  toggleGrid(): void {
    this.state.showGrid = !this.state.showGrid;
    this.emit();
  }

  toggleMiniMap(): void {
    this.state.showMiniMap = !this.state.showMiniMap;
    this.emit();
  }

  jumpCameraToTile(tx: number, ty: number): void {
    const cx = Math.max(0, Math.min(this.map.width - 1, tx));
    const cy = Math.max(0, Math.min(this.map.height - 1, ty));
    const v = mapToViewFloat(cx + 0.5, cy + 0.5, this.map.width, this.map.height, this.state.mapRotation);
    const world = tileFloatToWorldCenter(v.x, v.y);
    this.camera.x = world.x;
    this.camera.y = world.y;
    this.clampCamera();
  }

  private resetRotationState(): void {
    this.continuousRotRad = 0;
    this.rotAnimActive = false;
    this.rotAnimStartRad = 0;
    this.rotAnimTargetRad = 0;
    this.rotAnimElapsed = 0;
    this.twistActive = false;
  }

  getContinuousRotationRad(): number {
    return this.continuousRotRad;
  }

  /**
   * Returns the continuous ground-plane visual rotation offset in [-π/4, +π/4]
   * relative to the current discrete 90-degree quadrant `state.mapRotation`.
   */
  getVisualRotationOffset(): number {
    return normalizeAngleRad(this.continuousRotRad - this.state.mapRotation * (Math.PI * 0.5));
  }

  isRotationAnimating(): boolean {
    return this.rotAnimActive || this.twistActive || Math.abs(this.getVisualRotationOffset()) > 1e-4;
  }

  /**
   * Rebases discrete `state.mapRotation` to `newRot`, keeping the exact map tile under `pivotWorld`
   * (default: screen center `(camera.x, camera.y)`) stationary with zero jump.
   */
  private rebaseDiscreteRotation(newRot: MapRotation, pivotWorld?: { x: number; y: number }): void {
    const oldRot = this.state.mapRotation;
    if (oldRot === newRot) return;
    const px = pivotWorld ? pivotWorld.x : this.camera.x;
    const py = pivotWorld ? pivotWorld.y : this.camera.y;

    const oldViewTile = worldToTileFloat(px, py);
    const mapCoord = viewToMapFloat(
      oldViewTile.x,
      oldViewTile.y,
      this.map.width,
      this.map.height,
      oldRot,
    );

    const offsetX = this.camera.x - px;
    const offsetY = this.camera.y - py;

    this.state.mapRotation = newRot;

    const newViewTile = mapToViewFloat(
      mapCoord.x,
      mapCoord.y,
      this.map.width,
      this.map.height,
      newRot,
    );
    const newPivotWorld = tileFloatToWorldCenter(newViewTile.x, newViewTile.y);
    this.camera.x = newPivotWorld.x + offsetX;
    this.camera.y = newPivotWorld.y + offsetY;
    this.clampCamera();
  }

  private syncDiscreteRotationToContinuous(pivotWorld?: { x: number; y: number }): boolean {
    const HALF_PI = Math.PI * 0.5;
    const nearestStep = Math.round(this.continuousRotRad / HALF_PI);
    const desiredRot = ((((nearestStep % 4) + 4) % 4) as MapRotation);
    if (desiredRot !== this.state.mapRotation) {
      this.rebaseDiscreteRotation(desiredRot, pivotWorld);
      return true;
    }
    return false;
  }

  /**
   * Smoothly rotates the isometric view by 90 degrees (~360ms eased) around the exact center tile.
   * Rapid taps cleanly queue up to 2 steps ahead without snapping or jumping.
   */
  rotateMapAnimated(delta: 1 | -1): void {
    const HALF_PI = Math.PI * 0.5;
    this.twistActive = false;

    if (this.rotAnimActive) {
      const candidateTarget = this.rotAnimTargetRad + delta * HALF_PI;
      // Cap queued rotation to at most 180° ahead of current visual angle
      const diff = candidateTarget - this.continuousRotRad;
      if (Math.abs(diff) > Math.PI + 0.05) return;
      this.rotAnimStartRad = this.continuousRotRad;
      this.rotAnimTargetRad = candidateTarget;
      this.rotAnimElapsed = 0;
      this.rotAnimDuration = 0.5;
      this.rotAnimEase = 'out';
      return;
    }

    const baseSnapped = Math.round(this.continuousRotRad / HALF_PI) * HALF_PI;
    this.rotAnimStartRad = this.continuousRotRad;
    this.rotAnimTargetRad = baseSnapped + delta * HALF_PI;
    this.rotAnimElapsed = 0;
    this.rotAnimDuration = 0.62;
    this.rotAnimEase = 'inout';
    this.rotAnimActive = true;
  }

  /**
   * Instant 90-degree rotation helper (kept for programmatic/fallback use).
   */
  rotateMap(delta: 1 | -1, pivotWorld?: { x: number; y: number }): void {
    const newRot = ((((this.state.mapRotation + delta) % 4) + 4) % 4) as MapRotation;
    this.rebaseDiscreteRotation(newRot, pivotWorld);
    this.continuousRotRad = newRot * (Math.PI * 0.5);
    this.rotAnimActive = false;
    this.twistActive = false;
  }

  beginTwistRotation(): void {
    this.rotAnimActive = false;
    this.twistActive = true;
  }

  /**
   * Applies continuous two-finger twist angle (radians) directly to the isometric ground plane.
   * Returns true whenever the map crosses a 45° boundary into the next isometric quadrant.
   */
  applyTwistDelta(deltaRad: number): boolean {
    if (Math.abs(deltaRad) < 1e-6) return false;
    this.continuousRotRad += deltaRad;
    return this.syncDiscreteRotationToContinuous();
  }

  /**
   * Called when a multi-finger twist ends: smoothly eases to the nearest 90-degree isometric angle.
   */
  finishTwistRotation(): void {
    this.twistActive = false;
    const HALF_PI = Math.PI * 0.5;
    const nearest = Math.round(this.continuousRotRad / HALF_PI) * HALF_PI;
    const remaining = Math.abs(nearest - this.continuousRotRad);

    if (remaining < 0.003) {
      this.continuousRotRad = nearest;
      this.syncDiscreteRotationToContinuous();
      this.continuousRotRad = this.state.mapRotation * HALF_PI;
      this.rotAnimActive = false;
      return;
    }

    this.rotAnimStartRad = this.continuousRotRad;
    this.rotAnimTargetRad = nearest;
    this.rotAnimElapsed = 0;
    this.rotAnimDuration = Math.max(0.2, Math.min(0.36, 0.18 + (remaining / (Math.PI * 0.25)) * 0.16));
    this.rotAnimEase = 'out';
    this.rotAnimActive = true;
  }

  /**
   * Advances smooth map rotation animation each frame (~300–400ms eased).
   */
  stepRotationAnimation(dtSeconds: number): void {
    if (!this.rotAnimActive) return;
    const clampedDt = Math.min(dtSeconds, 0.06);
    this.rotAnimElapsed += clampedDt;
    const t = Math.min(1, this.rotAnimElapsed / Math.max(0.05, this.rotAnimDuration));

    const eased =
      this.rotAnimEase === 'inout'
        ? // Gathers speed and slows down gently, without a rush in the middle
          (1 - Math.cos(t * Math.PI)) / 2
        : 1 - Math.pow(1 - t, 3);

    this.continuousRotRad =
      this.rotAnimStartRad + (this.rotAnimTargetRad - this.rotAnimStartRad) * eased;
    this.syncDiscreteRotationToContinuous();

    if (t >= 1) {
      this.rotAnimActive = false;
      this.continuousRotRad = this.state.mapRotation * (Math.PI * 0.5);
    }
  }

  setMuted(muted: boolean): void {
    this.state.isMuted = muted;
    this.emit();
  }

  setHoveredTile(coord: TileCoord | null): void {
    const prev = this.state.hoveredTile;
    if (prev?.x === coord?.x && prev?.y === coord?.y) return;
    this.state.hoveredTile = coord;
  }

  setInspector(target: InspectorTarget, keepOverlaps = false): void {
    this.state.inspector = target;
    if (!target) {
      this.state.followTarget = null;
      this.state.overlapCandidates = [];
      this.lastPickScreenPt = null;
      this.lastPickCycleIdx = 0;
    } else if (!keepOverlaps) {
      this.state.overlapCandidates = [];
      this.lastPickScreenPt = null;
      this.lastPickCycleIdx = 0;
    }
    this.emit();
  }

  toggleFollowTarget(target: InspectorTarget): void {
    if (!target) {
      this.state.followTarget = null;
      this.emit();
      return;
    }
    const cur = this.state.followTarget;
    const same =
      cur &&
      cur.kind === target.kind &&
      ((cur.kind === 'animal' && target.kind === 'animal' && cur.animalId === target.animalId) ||
        (cur.kind === 'guest' && target.kind === 'guest' && cur.guestId === target.guestId) ||
        (cur.kind === 'staff' && target.kind === 'staff' && cur.staffId === target.staffId));
    this.state.followTarget = same ? null : target;
    this.emit();
  }

  clearFollowTarget(): void {
    if (!this.state.followTarget) return;
    this.state.followTarget = null;
    this.emit();
  }

  stepFollowCamera(dtSeconds: number): void {
    const target = this.state.followTarget;
    if (!target) return;

    let mx: number | null = null;
    let my: number | null = null;
    if (target.kind === 'animal') {
      const a = this.animals.find((x) => x.id === target.animalId);
      if (a) {
        mx = a.x;
        my = a.y;
      }
    } else if (target.kind === 'guest') {
      const g = this.guests.find((x) => x.id === target.guestId);
      if (g) {
        mx = g.x;
        my = g.y;
      }
    } else if (target.kind === 'staff') {
      const s = this.staff.find((x) => x.id === target.staffId);
      if (s) {
        mx = s.x;
        my = s.y;
      }
    }

    if (mx === null || my === null) {
      this.state.followTarget = null;
      return;
    }

    const v = mapToViewFloat(mx, my, this.map.width, this.map.height, this.state.mapRotation);
    const desired = tileFloatToWorldCenter(v.x, v.y);
    const alpha = 1 - Math.exp(-8.5 * Math.min(dtSeconds, 0.08));
    this.camera.x += (desired.x - this.camera.x) * alpha;
    this.camera.y += (desired.y - this.camera.y) * alpha;
    this.clampCamera();
  }

  /**
   * Mobile-first screen-space entity picker with generous touch hitboxes (>= 24px),
   * automatic overlap candidate detection, and tap-again cycling on the same spot!
   */
  pickAndInspectAtScreen(sx: number, sy: number, viewportW: number, viewportH: number): boolean {
    const rot = this.state.mapRotation;
    const visualAngle = this.getVisualRotationOffset();
    const cam = this.camera;

    interface ScoredCandidate {
      candidate: OverlapCandidate;
      score: number;
    }
    const scored: ScoredCandidate[] = [];

    const projectFloat = (mx: number, my: number, yOffsetWorld = 0): { x: number; y: number } => {
      const tile = this.map.getTile(Math.floor(mx), Math.floor(my));
      const inWater = Boolean(tile && tile.tankLevel > 0 && TERRAIN_MAP[tile.terrain].isWater);
      const elev = this.map.standingHeightAt(mx, my) + (inWater ? tile!.tankLevel * 0.55 : 0);
      const v = mapToViewFloat(mx, my, this.map.width, this.map.height, rot);
      const pos = tileToWorld(v.x - 0.5, v.y - 0.5, elev);
      return worldToScreen(pos.x, pos.y + HALF_H + yOffsetWorld, cam, viewportW, viewportH, visualAngle);
    };

    /** How far a tap is from somebody. Swimmers can be anywhere between the bed and the surface. */
    const gapTo = (who: { x: number; y: number }, up: number): number => {
      const sp = projectFloat(who.x, who.y, up);
      const level = this.map.getTile(Math.floor(who.x), Math.floor(who.y))?.tankLevel ?? 0;
      const slack = level * ELEV_STEP * 0.4 * cam.zoom;
      return Math.hypot(sp.x - sx, Math.max(0, Math.abs(sp.y - sy) - slack));
    };

    // 1. Animals (generous 30px hitbox centered on body)
    for (const a of this.animals) {
      if (a.insideOf) continue;
      const dist = gapTo(a, -10 - (a.alt ?? 0));
      if (dist <= Math.max(30, 26 * cam.zoom)) {
        scored.push({
          candidate: {
            target: { kind: 'animal', animalId: a.id },
            label: a.name,
            kindLabel: ANIMAL_CATALOG[a.speciesId]?.shortName ?? 'Animal',
          },
          score: dist - 6, // slight priority for moving animals
        });
      }
    }

    // 2. Staff (generous 28px hitbox)
    for (const s of this.staff) {
      const dist = gapTo(s, -12);
      if (dist <= Math.max(28, 24 * cam.zoom)) {
        scored.push({
          candidate: {
            target: { kind: 'staff', staffId: s.id },
            label: s.name,
            kindLabel: STAFF_CATALOG[s.role]?.shortName ?? 'Staff',
          },
          score: dist - 4,
        });
      }
    }

    // 3. Guests (generous 26px hitbox)
    for (const g of this.guests) {
      const sp = projectFloat(g.x, g.y, -10);
      const dist = Math.hypot(sp.x - sx, sp.y - sy);
      if (dist <= Math.max(26, 22 * cam.zoom)) {
        scored.push({
          candidate: {
            target: { kind: 'guest', guestId: g.id },
            label: g.name,
            kindLabel: g.ageGroup,
          },
          score: dist - 1,
        });
      }
    }

    // 4. Buildings (generous 30px hitbox)
    for (const b of this.buildings) {
      const plot = plotOf(b);
      const reach = Math.max(plot.w, plot.h);
      const sp = projectFloat(b.x + plot.w / 2, b.y + plot.h / 2, -8 * reach);
      const dist = Math.hypot(sp.x - sx, sp.y - sy);
      if (dist <= Math.max(30, 28 * cam.zoom) * (0.55 + reach * 0.45)) {
        scored.push({
          candidate: {
            target: { kind: 'building', buildingId: b.id },
            label: BUILDING_CATALOG[b.buildingId]?.shortName ?? 'Building',
            kindLabel: 'Building',
          },
          score: dist / reach - 2,
        });
      }
    }

    // 4b. Shelters, toys and care items. Plants and rocks stay out of the way of the exhibit itself
    for (const s of this.scenery) {
      const cfg = SCENERY_CATALOG[s.sceneryId];
      if (!cfg || cfg.kind === 'foliage' || cfg.kind === 'rock') continue;
      const plot = sceneryPlot(s);
      const reach = Math.max(plot.w, plot.h);
      const sp = projectFloat(s.x + plot.w / 2, s.y + plot.h / 2, -9 * reach);
      const dist = Math.hypot(sp.x - sx, sp.y - sy);
      if (dist <= Math.max(26, 26 * cam.zoom) * (0.5 + reach * 0.45)) {
        scored.push({
          candidate: { target: { kind: 'scenery', itemId: s.id }, label: cfg.shortName, kindLabel: 'Exhibit item' },
          score: dist / reach + 4,
        });
      }
    }

    // 5. Exhibit / Tile under tap
    const tileCoord = pickTileAtScreen(
      sx,
      sy,
      cam,
      viewportW,
      viewportH,
      this.map.width,
      this.map.height,
      (x, y) => this.map.getTile(x, y),
      rot,
      visualAngle,
    );
    if (tileCoord) {
      const tile = this.map.getTile(tileCoord.x, tileCoord.y);
      if (tile?.exhibitId) {
        const ex = this.exhibits.find((e) => e.id === tile.exhibitId);
        if (ex) {
          scored.push({
            candidate: {
              target: { kind: 'exhibit', exhibitId: ex.id },
              label: ex.name,
              kindLabel: ex.isTank ? 'Tank' : ex.isAviary ? 'Aviary' : 'Exhibit',
            },
            score: 26, // behind direct animal/guest hits, selectable via cycle/quick-pick
          });
        }
      }
    }

    // 6. A fence. Where two exhibits share one, each gets its own side of it
    const face = pickFenceFace(
      sx,
      sy,
      cam,
      viewportW,
      viewportH,
      this.map.width,
      this.map.height,
      (x, y) => this.map.getTile(x, y),
      (tile, edge) => this.fenceFacePx(tile, edge),
      Math.min(10, 4 + cam.zoom * 6),
      rot,
      visualAngle,
    );
    if (face) {
      const other: FenceSpot = face.edge === 'n' ? { x: face.x, y: face.y - 1, edge: 's' } : face.edge === 'w' ? { x: face.x - 1, y: face.y, edge: 'e' } : face;
      const sides: FenceSpot[] = [{ x: face.x, y: face.y, edge: face.edge }, other];
      const homeOf = (s: FenceSpot) => this.map.getTile(s.x, s.y)?.exhibitId ?? null;
      const tapped = tileCoord ? this.map.getTile(tileCoord.x, tileCoord.y)?.exhibitId : null;
      const inside = sides.filter((s) => homeOf(s)).sort((a, b) => Number(homeOf(b) === tapped) - Number(homeOf(a) === tapped));
      (inside.length > 0 ? inside : sides.slice(0, 1)).forEach((s, i) => {
        const ex = this.exhibits.find((e) => e.id === homeOf(s));
        scored.push({
          candidate: { target: { kind: 'fence', ...s }, label: ex ? ex.name : 'Fence', kindLabel: ex?.isTank ? 'Tank wall' : 'Fence' },
          score: 12 + face.dist * 2.6 + i * 3,
        });
      });
    }

    scored.sort((a, b) => a.score - b.score);
    const candidates = scored.slice(0, 4).map((s) => s.candidate);

    if (candidates.length === 0) {
      if (tileCoord) {
        this.setInspector({ kind: 'tile', coord: tileCoord });
        return true;
      }
      this.setInspector(null);
      return false;
    }

    // Overlap cycling: tapping the same spot again cycles through overlapping candidates!
    const isSameSpot =
      this.lastPickScreenPt !== null &&
      Math.hypot(this.lastPickScreenPt.x - sx, this.lastPickScreenPt.y - sy) <= 22 &&
      candidates.length > 1;

    if (isSameSpot) {
      this.lastPickCycleIdx = (this.lastPickCycleIdx + 1) % candidates.length;
    } else {
      this.lastPickCycleIdx = 0;
    }
    this.lastPickScreenPt = { x: sx, y: sy };

    // While resizing, a tap on another side picks that side
    const before = this.state.inspector;
    if (before?.kind === 'fence' && before.page) for (const c of candidates) if (c.target.kind === 'fence') c.target = { ...c.target, page: before.page };
    const picked = candidates[this.lastPickCycleIdx];
    this.state.overlapCandidates = candidates.length > 1 ? candidates : [];
    this.state.inspector = picked.target;
    // Keep follow camera off unless explicitly toggled for this entity
    if (this.state.followTarget && this.state.followTarget.kind !== picked.target.kind) {
      this.state.followTarget = null;
    }
    this.emit();
    return true;
  }

  private fenceFacePx(tile: TileData, edge: CardinalEdge): number {
    const seg = tile.edges[edge];
    if (!seg) return 0;
    const d = edge === 'n' ? [0, -1] : edge === 's' ? [0, 1] : edge === 'w' ? [-1, 0] : [1, 0];
    const level = Math.max(tile.tankLevel, this.map.getTile(tile.x + d[0], tile.y + d[1])?.tankLevel ?? 0);
    return level > 0 ? level * ELEV_STEP + 5 : isAviaryFence(seg.fenceId) ? Math.min(34, fenceHeightPx(FENCE_CATALOG[seg.fenceId as FenceId].heightPx, seg)) : fenceHeightPx(FENCE_CATALOG[seg.fenceId as FenceId]?.heightPx ?? 20, seg);
  }

  /** What is known about the fence the player has tapped, and which sections a change would touch. */
  fenceReport(): FenceReport | null {
    const at = this.state.inspector;
    if (at?.kind !== 'fence') return null;
    const seg = fenceAt(this.map, at);
    if (!seg) return null;
    const home = this.map.getTile(at.x, at.y)?.exhibitId;
    const ex = this.exhibits.find((e) => e.id === home) ?? null;
    const isTank = Boolean(seg.isTankWall);
    const all = ex ? sectionsRound(this.map, ex.tiles).filter((s) => Boolean(fenceAt(this.map, s)?.isTankWall) === isTank) : sectionsJoined(this.map, at);
    const one = canonicalizeFenceEdge(at.x, at.y, at.edge, this.map.width, this.map.height);
    return {
      seg,
      exhibit: ex,
      isTank,
      tankLevel: isTank ? Math.max(1, ex ? Math.round(ex.avgWaterDepth) : 1) : 0,
      total: all.length,
      sections: at.single ? [one] : all,
      needs: this.fenceNeedsOf(ex),
    };
  }

  fenceNeedsOf(ex: ExhibitInfo | null): FenceNeeds {
    return fenceNeeds(ex ? this.animals.filter((a) => a.exhibitId === ex.id).map((a) => a.speciesId) : []);
  }

  /** The cheapest change that makes an exhibit's fence hold its animals, or null if it does already. */
  fenceFix(ex: ExhibitInfo): FencePlan | null {
    return planFix(this.map, sectionsRound(this.map, ex.tiles), this.fenceNeedsOf(ex), ex.isTank ? Math.max(1, Math.round(ex.avgWaterDepth)) : 0, this.state.enabledPacks);
  }

  /** Opens the fence panel for an exhibit, at its weakest section. */
  inspectFenceOf(exhibitId: string): void {
    const ex = this.exhibits.find((e) => e.id === exhibitId);
    if (!ex) return;
    let best: FenceSpot | null = null;
    let least = Infinity;
    for (const { x, y } of ex.tiles) {
      for (const edge of ['s', 'e', 'n', 'w'] as const) {
        const seg = fenceAt(this.map, { x, y, edge });
        if (!seg || Boolean(seg.isTankWall) !== ex.isTank) continue;
        const cfg = FENCE_CATALOG[seg.fenceId as FenceId];
        const worth = (cfg?.isGate ? 1000 : 0) + (cfg?.strength ?? 1) * 100 + fenceHeightPx(cfg?.heightPx ?? 20, seg);
        if (worth < least) {
          least = worth;
          best = { x, y, edge };
        }
      }
    }
    if (best) this.setInspector({ kind: 'fence', ...best });
  }

  setFenceScope(single: boolean): void {
    const at = this.state.inspector;
    if (at?.kind !== 'fence') return;
    this.state.inspector = { ...at, single };
    this.emit();
  }

  setFencePage(page: 'size' | undefined): void {
    const at = this.state.inspector;
    if (at?.kind !== 'fence') return;
    this.state.inspector = { ...at, page };
    this.emit();
  }

  /** Opens the size page for an exhibit, at a side that has room beside it. */
  inspectSizeOf(exhibitId: string): void {
    const ex = this.exhibits.find((e) => e.id === exhibitId);
    if (!ex) return;
    let any: FenceSpot | null = null;
    for (const edge of ['s', 'e', 'n', 'w'] as const) {
      const spots = ex.tiles.filter((t) => fenceAt(this.map, { ...t, edge })).map((t) => ({ x: t.x, y: t.y, edge }));
      const spot = spots[Math.floor(spots.length / 2)];
      if (!spot) continue;
      any ??= spot;
      if (planSide(this, ex, spot).problem) continue;
      any = spot;
      break;
    }
    if (any) this.setInspector({ kind: 'fence', ...any, page: 'size' });
  }

  /** What growing the exhibit would take: the tapped side, or all round. */
  sizePlan(whole: boolean): { ex: ExhibitInfo; side: FenceSpot[]; plan: ExpandPlan } | null {
    const at = this.state.inspector;
    if (at?.kind !== 'fence') return null;
    const home = this.map.getTile(at.x, at.y)?.exhibitId;
    const ex = home && this.exhibits.find((e) => e.id === home);
    if (!ex) return null;
    return { ex, side: sideOf(ex, at), plan: whole ? planAllRound(this, ex) : planSide(this, ex, at) };
  }

  growExhibit(whole: boolean): boolean {
    const found = this.sizePlan(whole);
    const at = this.state.inspector;
    if (!found || at?.kind !== 'fence') return false;
    const { ex, plan } = found;
    const econ = this.state.economy;
    if (plan.problem) {
      this.notify(plan.problem, 'warning');
      return false;
    }
    if (!econ.unlimitedCash && econ.cash < plan.cost) {
      this.notify(`Not enough funds (need $${plan.cost.toLocaleString()})`, 'error');
      return false;
    }
    const key = `${ex.tiles[0].x},${ex.tiles[0].y}`;
    this.undoable(this.takeSnapshot(), () => {
      expandExhibit(this.map, ex, plan);
      if (!econ.unlimitedCash) econ.cash -= plan.cost;
      return true;
    });
    econ.totalSpentConstruction += plan.cost;
    econ.currentMonthLedger.constructionCosts += plan.cost;
    this.recomputeExhibits();
    const now = this.exhibits.find((e) => e.tileKeys.has(key));
    if (now && !now.hasGate) autoPlaceExhibitGate(this.map, now);
    this.recomputeExhibitsWithFeedback();
    // Keep hold of the same side, where it now stands
    const [dx, dy] = at.edge === 'n' ? [0, -1] : at.edge === 's' ? [0, 1] : at.edge === 'w' ? [-1, 0] : [1, 0];
    if (plan.tiles.some((t) => t.x === at.x + dx && t.y === at.y + dy)) this.state.inspector = { ...at, x: at.x + dx, y: at.y + dy };
    if (!this.fenceReport()) this.inspectSizeOf(now?.id ?? ex.id);
    this.state.overlapCandidates = [];
    this.state.hasUnsavedChanges = true;
    this.notify(`${ex.name} is ${plan.tiles.length} tiles bigger${plan.cost > 0 ? `, for $${plan.cost.toLocaleString()}` : ''}.`, 'success');
    this.emit();
    return true;
  }

  private applyFencePlan(plan: FencePlan, done: string): boolean {
    const econ = this.state.economy;
    if (plan.changes.length === 0) return false;
    if (!econ.unlimitedCash && econ.cash < plan.cost) {
      this.notify(`Not enough funds (need $${plan.cost.toLocaleString()})`, 'error');
      return false;
    }
    const safe = this.exhibits.filter((e) => e.animalIds.length > 0 && !this.fenceFix(e));
    this.undoable(this.takeSnapshot(), () => {
      carryOut(this.map, plan);
      if (!econ.unlimitedCash) econ.cash -= plan.cost;
      return true;
    });
    econ.totalSpentConstruction += plan.cost;
    econ.currentMonthLedger.constructionCosts += plan.cost;
    this.state.hasUnsavedChanges = true;
    this.recomputeExhibitsWithFeedback();
    this.notify(`${done}${plan.cost > 0 ? ` for $${plan.cost.toLocaleString()}` : ''}.`, 'success');
    // The pen next door shares some of this fence
    const inspected = this.fenceReport()?.exhibit;
    for (const was of safe) {
      const now = this.exhibits.find((e) => e.tileKeys.has(`${was.tiles[0].x},${was.tiles[0].y}`));
      if (now && now !== inspected && this.fenceFix(now)) this.notify(`${now.name} shares this fence, and it is not enough for the animals there.`, 'warning');
    }
    this.emit();
    return true;
  }

  /** Puts another kind of fence round the whole enclosure, or on the one section. */
  swapFence(id: FenceId): boolean {
    const r = this.fenceReport();
    if (!r) return false;
    const plan = planSwap(this.map, r.sections, id, r.tankLevel);
    const n = plan.changes.length;
    return this.applyFencePlan(plan, `${FENCE_CATALOG[id].shortName}: ${n} section${n === 1 ? '' : 's'} done`);
  }

  /** Does what fenceFix suggests. */
  fixFence(exhibitId: string): boolean {
    const ex = this.exhibits.find((e) => e.id === exhibitId);
    const plan = ex && this.fenceFix(ex);
    return Boolean(ex && plan && this.applyFencePlan(plan, `${ex.name} upgraded`));
  }

  /** Raises or lowers the fence by a step. */
  stepFence(delta: number): boolean {
    const r = this.fenceReport();
    if (!r || r.isTank) return false;
    return this.applyFencePlan(planHeight(this.map, r.sections, this.lowestLevel(r.sections) + delta, delta > 0), delta > 0 ? 'Fence raised' : 'Fence lowered');
  }

  lowestLevel(sections: readonly FenceSpot[]): number {
    return sections.reduce<number>((n, s) => Math.min(n, fenceAt(this.map, s)?.h ?? DEFAULT_FENCE_HEIGHT), MAX_FENCE_HEIGHT);
  }

  inspectAtTile(coord: TileCoord): void {
    const animal = this.animals.find(
      (a) => Math.hypot(a.x - (coord.x + 0.5), a.y - (coord.y + 0.5)) < 0.95,
    );
    if (animal) {
      this.setInspector({ kind: 'animal', animalId: animal.id });
      return;
    }
    const staff = this.staff.find(
      (s) => Math.hypot(s.x - (coord.x + 0.5), s.y - (coord.y + 0.5)) < 0.85,
    );
    if (staff) {
      this.setInspector({ kind: 'staff', staffId: staff.id });
      return;
    }
    const building = this.buildings.find((b) => covers(b, coord.x, coord.y));
    if (building) {
      this.setInspector({ kind: 'building', buildingId: building.id });
      return;
    }
    const guest = this.guests.find(
      (g) => Math.hypot(g.x - (coord.x + 0.5), g.y - (coord.y + 0.5)) < 0.8,
    );
    if (guest) {
      this.setInspector({ kind: 'guest', guestId: guest.id });
      return;
    }
    const tile = this.map.getTile(coord.x, coord.y);
    if (tile?.exhibitId) {
      this.setInspector({ kind: 'exhibit', exhibitId: tile.exhibitId });
      return;
    }
    this.setInspector({ kind: 'tile', coord });
  }

  /** Shifts a preset pen a few tiles, if needed, so it doesn't fence off paths, shops or another exhibit. */
  private nearestClearPlot(sx: number, sy: number, size: number): TileCoord {
    const built = new Set(this.buildings.flatMap((b) => plotTiles(plotOf(b)).map((t) => `${t.x},${t.y}`)));
    const isClear = (x0: number, y0: number): boolean => {
      for (let y = y0; y < y0 + size; y++) {
        for (let x = x0; x < x0 + size; x++) {
          const t = this.map.getTile(x, y);
          if (!t || t.isLocked || t.isExterior || t.path || t.exhibitId || built.has(`${x},${y}`)) return false;
        }
      }
      return true;
    };
    let best: TileCoord = { x: sx, y: sy };
    let bestDist = Infinity;
    const reach = 9;
    for (let dy = -reach; dy <= reach; dy++) {
      for (let dx = -reach; dx <= reach; dx++) {
        const dist = dx * dx + dy * dy;
        if (dist < bestDist && isClear(sx + dx, sy + dy)) {
          bestDist = dist;
          best = { x: sx + dx, y: sy + dy };
        }
      }
    }
    return best;
  }

  /** Lines up a spot straight away when there is an obvious one, so placing takes a single tap. */
  private suggestPlacement(): void {
    const tool = this.state.activeTool;
    if (tool.kind === 'staff') {
      const f = this.map.fountainCenter ?? this.map.entranceCenter;
      this.stagePlacement({ x: f.x, y: f.y + 1 });
      return;
    }
    if (tool.kind !== 'animal') return;
    const cfg = ANIMAL_CATALOG[tool.speciesId];
    const chosen = this.exhibits.find((e) => e.id === this.state.animalFilterExhibitId);
    const home =
      chosen ??
      this.exhibits.find((e) => e.animalIds.some((id) => this.animals.find((a) => a.id === id)?.speciesId === tool.speciesId)) ??
      this.exhibits.find((e) => e.animalIds.length === 0 && suitsKind(e, cfg) && e.isAviary === Boolean(cfg?.requiresAviary)) ??
      this.exhibits.find((e) => e.animalIds.length === 0 && suitsKind(e, cfg)) ??
      this.exhibits
        .filter((e) => suitsKind(e, cfg) && companyFor(tool.speciesId, e, this.animals).kind === 'friends')
        .map((e) => ({ e, fit: evaluateSpeciesSuitability(tool.speciesId, e, this.animals).score }))
        .sort((a, b) => b.fit - a.fit)[0]?.e;
    if (!home) return;
    const cx = home.tiles.reduce((n, t) => n + t.x, 0) / home.tiles.length;
    const cy = home.tiles.reduce((n, t) => n + t.y, 0) / home.tiles.length;
    const spots = [...home.tiles].sort((a, b) => Math.hypot(a.x - cx, a.y - cy) - Math.hypot(b.x - cx, b.y - cy));
    for (const spot of spots) {
      this.stagePlacement(spot);
      if (this.state.pendingPlacement?.valid) {
        // Aim a little below the exhibit so the open drawer doesn't cover it
        this.jumpCameraToTile(spot.x + 4, spot.y + 4);
        this.emit();
        return;
      }
    }
    this.cancelPendingPlacement();
  }

  stagePlacement(coord: TileCoord, endCoord?: TileCoord): void {
    const tool = this.state.activeTool;
    const tile = this.map.getTile(coord.x, coord.y);
    if (!tile) return;

    let pending: PendingPlacement | null = null;

    if (tool.kind === 'fence') {
      const fCfg = FENCE_CATALOG[tool.fenceId];
      if (fCfg.isGate) {
        const hasFenceEdge = (['n', 'e', 's', 'w'] as const).some(
          (e) => tile.edges[e] && !tile.edges[e]!.isPerimeterWall && !tile.edges[e]!.isGate,
        );
        pending = {
          kind: 'fence_gate',
          itemId: tool.fenceId,
          label: fCfg.isTankWall ? 'Move / Place Ladder' : 'Move / Place Exhibit Gate',
          cost: fCfg.cost,
          coord,
          valid: Boolean(hasFenceEdge),
          invalidReason: hasFenceEdge
            ? undefined
            : 'Tap directly on an exhibit fence or tank wall segment.',
        };
      } else {
        let start = coord;
        let end = endCoord;

        if (!end) {
          const preset = this.state.enclosurePreset;
          const size = typeof preset === 'number' ? preset : 6;
          const minBound = 2;
          const maxStart = Math.max(minBound, this.map.width - 2 - size);
          const maxStartY = Math.max(minBound, this.map.height - 2 - size);
          const sx = Math.max(minBound, Math.min(maxStart, coord.x - Math.floor(size / 2)));
          const sy = Math.max(minBound, Math.min(maxStartY, coord.y - Math.floor(size / 2)));
          start = this.nearestClearPlot(sx, sy, size);
          end = { x: start.x + size - 1, y: start.y + size - 1 };
        }

        const est = estimateFenceRectCost(this.map, start.x, start.y, end.x, end.y, tool.fenceId, this.chosenWallHeight(tool.fenceId));
        const w = Math.abs(end.x - start.x) + 1;
        const h = Math.abs(end.y - start.y) + 1;
        pending = {
          kind: 'fence_rect',
          itemId: tool.fenceId,
          label: `${fCfg.shortName} ${w}×${h} (${w * h} tiles + ${fCfg.isTankWall ? 'Ladder' : 'Gate'})`,
          cost: est.cost,
          coord: start,
          endCoord: end,
          valid: est.valid,
          invalidReason: est.reason,
        };
      }
    } else if (tool.kind === 'animal') {
      const cfg = ANIMAL_CATALOG[tool.speciesId];
      const isWater = TERRAIN_MAP[tile.terrain].isWater;
      const exhibit = tile.exhibitId
        ? this.exhibits.find((e) => e.id === tile.exhibitId) ?? null
        : null;

      let valid = false;
      let invalidReason: string | undefined;

      if (!exhibit || tile.isLocked) {
        invalidReason = cfg.requiresTank
          ? 'Place marine animals inside a Salt Water Tank.'
          : cfg.requiresAviary
            ? `${cfg.shortName} flies, so it needs an Aviary. Build one under Exhibits, Aviaries.`
            : 'Place animals inside a fenced Exhibit.';
      } else if (cfg.requiresTank) {
        if (!exhibit.isTank) {
          invalidReason = `${cfg.shortName} needs a Salt Water Tank with Tank Walls.`;
        } else if (!cfg.isHybrid && !isWater) {
          invalidReason = 'Tap a Salt Water tile inside the tank.';
        } else {
          valid = true;
        }
      } else if (cfg.requiresAviary && !exhibit.isAviary) {
        invalidReason = `${cfg.shortName} would fly away: it needs an Aviary, with a roof.`;
      } else if (isWater) {
        invalidReason = 'Tap dry land inside the exhibit.';
      } else {
        valid = true;
      }

      const sexGlyph = this.state.adoptSex === 'M' ? '♂' : '♀';
      pending = {
        kind: 'animal',
        itemId: cfg.id,
        label: cfg.hatchedFromEgg ? `${cfg.shortName} Egg` : `${cfg.name} (${sexGlyph})`,
        cost: cfg.cost,
        coord,
        valid,
        invalidReason,
      };
    } else if (tool.kind === 'scenery') {
      pending = this.planScenery(tool.sceneryId, coord, tool.moveId);
    } else if (tool.kind === 'building') {
      pending = this.planBuilding(tool.buildingId, coord);
    } else if (tool.kind === 'staff') {
      const cfg = STAFF_CATALOG[tool.role];
      const isWater = TERRAIN_MAP[tile.terrain].isWater;
      pending = {
        kind: 'staff',
        itemId: cfg.role,
        label: `Hire ${cfg.name}`,
        cost: cfg.hireCost,
        coord,
        valid: !isWater && !tile.isExterior,
        invalidReason: tile.isExterior
          ? 'Place staff inside the Zoo Perimeter Wall.'
          : isWater
            ? 'Place staff on dry land or walkways.'
            : undefined,
      };
    }

    this.state.pendingPlacement = pending;
    this.emit();
  }

  private canStandOnPath(id: BuildingId): boolean {
    const type = BUILDING_CATALOG[id]?.serviceType;
    return (type === 'bench' || type === 'trash' || id === 'lamp_post' || id === 'flower_arch') && !BUILDING_CATALOG[id].footprint;
  }

  /** Whether a building may be bought yet. */
  isBuildingUnlocked(id: BuildingId): boolean {
    const need = BUILDING_CATALOG[id]?.research;
    return !need || this.state.unlockAllSpecies || this.state.research.unlockedIds.includes(need);
  }

  private buildingProblem(id: BuildingId, plot: PlotRect): string | undefined {
    const onPath = this.canStandOnPath(id);
    for (const c of plotTiles(plot)) {
      const t = this.map.getTile(c.x, c.y);
      if (!t || t.isExterior || t.isLocked) return 'Stay inside the Zoo Perimeter Wall.';
      if (t.exhibitId) return 'Place this outside exhibits and tanks.';
      if (this.buildings.some((b) => covers(b, c.x, c.y)) || this.scenery.some((s) => sceneryCovers(s, c.x, c.y))) {
        return plot.w * plot.h > 1 ? 'Something is in the way.' : 'Tile is already occupied.';
      }
      if (!onPath && this.railPlan.track.has(`${c.x},${c.y}`)) return 'The monorail track runs here.';
      if (TERRAIN_MAP[t.terrain].isWater) return 'Place on dry land.';
      if (t.path && !onPath) return 'Place beside paths rather than on top.';
      // A fence may not run through the middle
      if ((c.x > plot.x && t.edges.w) || (c.y > plot.y && t.edges.n)) return 'A fence is in the way.';
    }
    return undefined;
  }

  /** Centres a building on the tapped tile. Until the player turns it, it faces the nearest path. */
  private planBuilding(id: BuildingId, tap: TileCoord): PendingPlacement {
    const cfg = BUILDING_CATALOG[id];
    const at = (facing: Facing): PlotRect => {
      const size = plotSize(id, facing);
      return { x: tap.x - Math.floor((size.w - 1) / 2), y: tap.y - Math.floor((size.h - 1) / 2), ...size };
    };
    let facing: Facing = this.chosenFacing ?? 0;
    if (this.chosenFacing === null) {
      let best = -1;
      for (const f of [0, 1, 2, 3] as const) {
        const plot = at(f);
        const steps = doorstep(plot, f);
        const paved = steps.filter((c) => this.map.getTile(c.x, c.y)?.path).length / steps.length;
        const score = paved * 2 + (this.buildingProblem(id, plot) ? 0 : 1);
        if (score > best) {
          best = score;
          facing = f;
        }
      }
    }
    const plot = at(facing);
    const invalidReason = this.buildingProblem(id, plot);
    this.lastBuildingTap = { ...tap };
    return {
      kind: 'building',
      itemId: id,
      label: cfg.name,
      cost: cfg.cost,
      coord: { x: plot.x, y: plot.y },
      facing,
      valid: !invalidReason,
      invalidReason,
    };
  }

  /** Puts the chosen exhibit item down where the player tapped, with nothing to confirm. */
  placeSceneryAt(coord: TileCoord): boolean {
    const tool = this.state.activeTool;
    if (tool.kind !== 'scenery' || !this.map.getTile(coord.x, coord.y)) return false;
    this.state.pendingPlacement = this.planScenery(tool.sceneryId, coord, tool.moveId);
    if (this.confirmPendingPlacement()) return true;
    this.cancelPendingPlacement();
    return false;
  }

  /** The item that Turn acts on while placing. Plants look the same from every side. */
  turnableItem(): PlacedScenery | null {
    const s = this.itemInHand ? this.scenery.find((x) => x.id === this.itemInHand) : undefined;
    return s && !s.small && SCENERY_CATALOG[s.sceneryId]?.kind !== 'foliage' ? s : null;
  }

  /** Turns the item just placed. Those that follow face the same way. */
  turnLastItem(): void {
    const s = this.turnableItem();
    if (!s) return;
    this.turnScenery(s.id);
    this.chosenFacing = s.facing ?? 0;
  }

  /** Quarter turn of the building or exhibit item about to be placed. */
  turnPending(): void {
    const p = this.state.pendingPlacement;
    if ((p?.kind !== 'building' && p?.kind !== 'scenery') || !this.lastBuildingTap) return;
    this.chosenFacing = (((p.facing ?? 0) + 1) % 4) as Facing;
    const tool = this.state.activeTool;
    this.state.pendingPlacement =
      p.kind === 'building'
        ? this.planBuilding(p.itemId, this.lastBuildingTap)
        : this.planScenery(p.itemId, this.lastBuildingTap, tool.kind === 'scenery' ? tool.moveId : undefined);
    this.emit();
  }

  private sceneryProblem(id: SceneryId, plot: PlotRect, ignoreId?: string): string | undefined {
    const marine = SCENERY_CATALOG[id]?.kind === 'marine_item';
    const home = this.map.getTile(plot.x, plot.y)?.exhibitId;
    for (const c of plotTiles(plot)) {
      const t = this.map.getTile(c.x, c.y);
      if (!t || t.isExterior || t.isLocked) return 'Stay inside the Zoo Perimeter Wall.';
      if (this.buildings.some((b) => covers(b, c.x, c.y)) || this.scenery.some((s) => s.id !== ignoreId && sceneryCovers(s, c.x, c.y))) {
        return plot.w * plot.h > 1 ? 'Something is in the way.' : 'Tile is already occupied.';
      }
      const wet = TERRAIN_MAP[t.terrain].isWater;
      if (marine && !wet) return 'Place this in the water of a tank.';
      if (!marine && wet) return 'Cannot place land scenery on water.';
      if (t.path) return 'Cannot place scenery on a guest path.';
      if ((c.x > plot.x && t.edges.w) || (c.y > plot.y && t.edges.n) || t.exhibitId !== home) return 'A fence is in the way.';
    }
    return undefined;
  }

  /** Finds the nearest way to fit an item over a tile, facing one way. */
  private fitScenery(id: SceneryId, tap: TileCoord, facing: Facing, ignoreId?: string): { plot: PlotRect; problem?: string } {
    const size = scenerySize({ sceneryId: id, facing });
    const middle = { x: tap.x - Math.floor((size.w - 1) / 2), y: tap.y - Math.floor((size.h - 1) / 2), ...size };
    const problem = this.sceneryProblem(id, middle, ignoreId);
    if (!problem) return { plot: middle };
    for (let dy = 0; dy < size.h; dy++) {
      for (let dx = 0; dx < size.w; dx++) {
        const plot = { x: tap.x - dx, y: tap.y - dy, ...size };
        if (!this.sceneryProblem(id, plot, ignoreId)) return { plot };
      }
    }
    return { plot: middle, problem };
  }

  private planScenery(id: SceneryId, tap: TileCoord, moveId?: string): PendingPlacement {
    const cfg = SCENERY_CATALOG[id];
    const moving = this.scenery.find((s) => s.id === moveId);
    let facing: Facing = this.chosenFacing ?? moving?.facing ?? 0;
    let fit = this.fitScenery(id, tap, facing, moveId);
    if (fit.problem && this.chosenFacing === null && cfg.footprint && cfg.footprint[0] !== cfg.footprint[1]) {
      const other = (facing === 0 ? 1 : 0) as Facing;
      const turned = this.fitScenery(id, tap, other, moveId);
      if (!turned.problem) {
        fit = turned;
        facing = other;
      }
    }
    this.lastBuildingTap = { ...tap };
    return {
      kind: 'scenery',
      itemId: id,
      label: moving ? `Move ${cfg.name}` : cfg.name,
      cost: moving ? 0 : cfg.cost,
      coord: { x: fit.plot.x, y: fit.plot.y },
      facing,
      valid: !fit.problem,
      invalidReason: fit.problem,
    };
  }

  /** Quarter turn of something that already stands. It shuffles along a little if that's what it takes. */
  turnScenery(itemId: string): void {
    const s = this.scenery.find((x) => x.id === itemId);
    if (!s || s.small) return;
    const plot = sceneryPlot(s);
    for (let i = 1; i <= 3; i++) {
      const facing = (((s.facing ?? 0) + i) % 4) as Facing;
      const size = scenerySize({ sceneryId: s.sceneryId, facing });
      const same = size.w === plot.w && size.h === plot.h;
      const fit = same ? { plot, problem: undefined } : this.fitScenery(s.sceneryId, { x: s.x, y: s.y }, facing, s.id);
      if (fit.problem) continue;
      this.undoable(this.takeSnapshot(), () => {
        s.facing = facing;
        s.x = fit.plot.x;
        s.y = fit.plot.y;
        return true;
      });
      this.state.hasUnsavedChanges = true;
      this.recomputeExhibits();
      this.emit();
      return;
    }
    this.notify('There is no room to turn it here.', 'warning');
  }

  startMoveScenery(itemId: string): void {
    const s = this.scenery.find((x) => x.id === itemId);
    if (!s) return;
    this.setActiveTool({ kind: 'scenery', sceneryId: s.sceneryId, moveId: s.id });
  }

  sellScenery(itemId: string): void {
    const i = this.scenery.findIndex((x) => x.id === itemId);
    if (i < 0) return;
    const cfg = SCENERY_CATALOG[this.scenery[i].sceneryId];
    const refund = Math.round((cfg?.cost ?? 40) * 0.4);
    const home = this.map.getTile(this.scenery[i].x, this.scenery[i].y)?.exhibitId;
    this.undoable(this.takeSnapshot(), () => {
      this.scenery.splice(i, 1);
      if (!this.state.economy.unlimitedCash) this.state.economy.cash += refund;
      return true;
    });
    if (this.state.inspector?.kind === 'scenery') this.state.inspector = home ? { kind: 'exhibit', exhibitId: home } : null;
    this.state.hasUnsavedChanges = true;
    this.recomputeExhibitsWithFeedback();
    this.notify(`Sold ${cfg?.name ?? 'item'} (+$${refund.toLocaleString()})`, 'info');
    this.emit();
  }

  /** Changes how an exhibit is run. */
  setExhibitCare(exhibitId: string, change: Partial<ExhibitCare>): void {
    const ex = this.exhibits.find((e) => e.id === exhibitId);
    if (!ex) return;
    ex.care = { ...ex.care, ...change };
    this.state.hasUnsavedChanges = true;
    this.refreshStars();
    this.emit();
  }

  private refreshStars(): void {
    for (const ex of this.exhibits) ex.stars = exhibitGoals(ex, this.animals).filter((g) => g.done).length;
  }

  /** What it would take to furnish an exhibit for a species, or for the animals already in it. */
  landscapePlan(exhibitId: string, speciesId?: string): LandscapePlan | null {
    const ex = this.exhibits.find((e) => e.id === exhibitId);
    const species = speciesId ?? (ex && mainSpecies(ex, this.animals));
    if (!ex || !species) return null;
    const alsoHere = speciesId ? [] : kindsIn(ex, this.animals).map((k) => k.id);
    return planLandscape(this.map, ex, this.scenery, species, ex.animalIds.length, this.state.enabledPacks, alsoHere);
  }

  landscapeExhibit(exhibitId: string, speciesId?: string): boolean {
    const ex = this.exhibits.find((e) => e.id === exhibitId);
    const plan = this.landscapePlan(exhibitId, speciesId);
    const econ = this.state.economy;
    if (!ex || !plan) return false;
    if (plan.items.length === 0 && plan.terrain.length === 0) {
      this.notify(`${ex.name} already has everything it needs.`, 'info');
      return false;
    }
    if (!econ.unlimitedCash && econ.cash < plan.cost) {
      this.notify(`Not enough funds (need $${plan.cost.toLocaleString()})`, 'error');
      return false;
    }
    const forWhom =
      HABITATS.find((h) => h.species === speciesId)?.name ??
      (!speciesId && kindsIn(ex, this.animals).length > 1 ? 'something for everyone' : speciesName(speciesId ?? mainSpecies(ex, this.animals) ?? ''));
    this.undoable(this.takeSnapshot(), () => {
      for (const t of plan.terrain) this.map.paintTerrain(t.x, t.y, t.terrain, 1);
      for (const it of plan.items) this.scenery.push({ id: `scenery_${this.entitySeq++}`, ...it });
      if (!econ.unlimitedCash) econ.cash -= plan.cost;
      return true;
    });
    econ.totalSpentConstruction += plan.cost;
    econ.currentMonthLedger.constructionCosts += plan.cost;
    this.state.hasUnsavedChanges = true;
    this.recomputeExhibitsWithFeedback();
    const now = this.exhibits.find((e) => e.tileKeys.has(`${ex.tiles[0].x},${ex.tiles[0].y}`));
    if (now) this.state.inspector = { kind: 'exhibit', exhibitId: now.id };
    this.notify(`Furnished ${ex.name}: ${forWhom}. Undo if you don't like it.`, 'success');
    this.emit();
    return true;
  }

  /** Gives items from older saves, which stood on one tile each, their full size wherever there is room. */
  private growOldScenery(): void {
    for (const s of this.scenery) {
      const [front, deep] = SCENERY_CATALOG[s.sceneryId]?.footprint ?? [1, 1];
      if (front * deep === 1) continue;
      let done = false;
      for (const facing of [0, 1] as const) {
        const fit = this.fitScenery(s.sceneryId, { x: s.x, y: s.y }, facing, s.id);
        if (fit.problem) continue;
        Object.assign(s, { x: fit.plot.x, y: fit.plot.y, facing });
        done = true;
        break;
      }
      if (!done) s.small = true;
    }
  }

  /** Brings the ground under a building to one height. */
  private levelPlot(plot: PlotRect): void {
    const tiles = plotTiles(plot).map((c) => this.map.getTile(c.x, c.y)).filter((t) => t !== null);
    if (tiles.length === 0) return;
    const h = Math.round(tiles.reduce((sum, t) => sum + t.elevation, 0) / tiles.length);
    if (tiles.every((t) => t.corners.every((c) => c === h))) return;
    for (const t of tiles) this.map.levelTile(t.x, t.y, h);
  }

  setBuildingTab(tab: BuildingSubTab): void {
    this.state.buildingTab = tab;
    this.emit();
  }

  /** Remembers the park as it is, so that the change about to be made can be taken back. */
  private takeSnapshot(): UndoStep {
    return {
      tiles: this.map.snapshot(this.undoSteps[this.undoSteps.length - 1]?.tiles),
      scenery: this.scenery.map((s) => ({ ...s })),
      buildings: this.buildings.map((b) => ({ ...b })),
      rail: packPlan(this.railPlan),
      cost: 0,
    };
  }

  /** Runs a change that can be undone. All changes of one stroke share a step. */
  private undoable(step: UndoStep, change: () => boolean): boolean {
    const before = this.state.economy.cash;
    const changed = change();
    if (!changed) return false;
    step.cost += before - this.state.economy.cash;
    if (this.undoSteps[this.undoSteps.length - 1] !== step) {
      this.undoSteps.push(step);
      if (this.undoSteps.length > MAX_UNDO) this.undoSteps.shift();
      this.state.undoCount = this.undoSteps.length;
      this.emit();
    }
    return true;
  }

  private clearUndo(): void {
    this.undoSteps = [];
    this.stroke = null;
    this.state.undoCount = 0;
  }

  undo(): void {
    const step = this.undoSteps.pop();
    if (!step) return;
    const now = this.takeSnapshot();
    const animals = this.animals.map((a) => ({ a, exhibitId: a.exhibitId, isEscaped: a.isEscaped, aiState: a.aiState, x: a.x, y: a.y, targetX: a.targetX, targetY: a.targetY }));
    const homes = this.exhibits;
    const put = (snap: UndoStep) => {
      this.map.restore(snap.tiles);
      this.scenery = snap.scenery.map((x) => ({ ...x }));
      this.buildings = snap.buildings.map((x) => ({ ...x }));
      this.railPlan = unpackPlan(snap.rail, this.railPlan.rev + 1);
      this.dropRailCursor();
      this.recomputeExhibits();
    };
    this.state.pendingPlacement = null;
    this.stroke = null;
    put(step);
    // Animals in ground that an exhibit gives up again step back inside
    let moved = false;
    for (const { a, exhibitId, isEscaped } of animals) {
      if (!exhibitId || isEscaped || (a.exhibitId && !a.isEscaped)) continue;
      const was = homes.find((e) => e.id === exhibitId);
      const home = this.exhibits.find((e) => e.isTank === was?.isTank && e.tiles.some((t) => was?.tileKeys.has(`${t.x},${t.y}`)));
      if (!home) continue;
      const open = home.tiles.filter((t) => !home.solid.has(`${t.x},${t.y}`));
      const spot = (open.length > 0 ? open : home.tiles).reduce((best, t) => (Math.hypot(t.x + 0.5 - a.x, t.y + 0.5 - a.y) < Math.hypot(best.x + 0.5 - a.x, best.y + 0.5 - a.y) ? t : best));
      a.x = a.targetX = spot.x + 0.5;
      a.y = a.targetY = spot.y + 0.5;
      a.exhibitId = home.id;
      a.isEscaped = false;
      moved = true;
    }
    if (moved) this.recomputeExhibits();
    if (animals.some(({ a, exhibitId, isEscaped }) => exhibitId && !isEscaped && (!a.exhibitId || a.isEscaped))) {
      for (const { a, ...was } of animals) Object.assign(a, was);
      put(now);
      this.undoSteps.push(step);
      this.notify('Animals live there now. Move them before undoing this.', 'warning');
      return;
    }
    if (!this.state.economy.unlimitedCash) this.state.economy.cash += step.cost;
    this.state.undoCount = this.undoSteps.length;
    if (this.state.inspector?.kind === 'building' || this.state.inspector?.kind === 'exhibit' || this.state.inspector?.kind === 'scenery') this.state.inspector = null;
    const held = this.state.inspector;
    if (held?.kind === 'fence' && !this.fenceReport()) {
      // The fence went back a step
      const [dx, dy] = held.edge === 'n' ? [0, 1] : held.edge === 's' ? [0, -1] : held.edge === 'w' ? [1, 0] : [-1, 0];
      this.state.inspector = { ...held, x: held.x + dx, y: held.y + dy };
      if (!this.fenceReport()) this.state.inspector = null;
    }
    this.state.hasUnsavedChanges = true;
    this.notify('Undone.', 'info');
    this.emit();
  }

  /**
   * Snaps the Move / Place Exhibit Gate tool directly to the nearest tapped fence edge.
   */
  stageGateAtEdge(edge: CanonicalFenceEdge): void {
    const tool = this.state.activeTool;
    if (tool.kind !== 'fence') return;
    const fCfg = FENCE_CATALOG[tool.fenceId];
    if (!fCfg.isGate) return;

    const tile = this.map.getTile(edge.x, edge.y);
    const seg = tile?.edges[edge.edge] ?? null;
    const valid = Boolean(seg && !seg.isPerimeterWall && !seg.isGate);
    const invalidReason = !seg
      ? 'Tap directly on an existing exhibit fence or tank wall.'
      : seg.isPerimeterWall
        ? 'Cannot place an exhibit gate in the outer Zoo Perimeter Wall.'
        : seg.isGate
          ? 'A gate is already here — tap another fence section to move it.'
          : undefined;

    this.state.pendingPlacement = {
      kind: 'fence_gate',
      itemId: tool.fenceId,
      label: fCfg.isTankWall ? 'Move / Place Ladder' : 'Move / Place Exhibit Gate',
      cost: fCfg.cost,
      coord: { x: edge.x, y: edge.y },
      edge: edge.edge,
      valid,
      invalidReason,
    };
    this.emit();
  }

  private buildFenceSegmentsPending(
    fenceId: FenceId,
    segments: StagedFenceEdge[],
  ): PendingPlacement | null {
    if (segments.length === 0) return null;
    const fCfg = FENCE_CATALOG[fenceId];
    const est = estimateFenceSegmentsCost(this.map, segments, fenceId, this.chosenWallHeight(fenceId));
    const total = segments.length;
    const label =
      est.placeCount > 0 && est.removeCount > 0
        ? `${fCfg.shortName} · +${est.placeCount} / -${est.removeCount} seg`
        : est.removeCount > 0
          ? `Remove ${est.removeCount} ${fCfg.shortName} seg${est.removeCount > 1 ? 's' : ''}`
          : `${fCfg.shortName} · ${total} seg${total > 1 ? 's' : ''}`;

    return {
      kind: 'fence_segments',
      itemId: fenceId,
      label,
      cost: est.cost,
      coord: { x: segments[0].x, y: segments[0].y },
      segments,
      valid: est.valid,
      invalidReason: est.reason,
    };
  }

  /**
   * Single-finger tap in Single/Line fence mode:
   * - Toggles a staged preview segment OFF if tapped again
   * - Stages an undamaged identical existing fence segment for removal (toggle off)
   * - Stages an empty, damaged, or different fence edge for placement/repair/upgrade
   */
  stageSingleFenceTap(edge: CanonicalFenceEdge): void {
    const tool = this.state.activeTool;
    if (tool.kind !== 'fence') return;
    const fenceId = tool.fenceId;
    const fCfg = FENCE_CATALOG[fenceId];
    if (fCfg.isGate) return;

    const curr =
      this.state.pendingPlacement?.kind === 'fence_segments' &&
      this.state.pendingPlacement.itemId === fenceId &&
      this.state.pendingPlacement.segments
        ? [...this.state.pendingPlacement.segments]
        : [];

    const existingIdx = curr.findIndex((s) => s.key === edge.key);
    if (existingIdx >= 0) {
      curr.splice(existingIdx, 1);
    } else {
      const tile = this.map.getTile(edge.x, edge.y);
      const existingSeg = tile?.edges[edge.edge] ?? null;
      if (existingSeg?.isPerimeterWall) {
        this.notify('The outer Zoo Perimeter Wall is already a permanent boundary.', 'info');
        return;
      }
      const shouldToggleRemove =
        existingSeg !== null &&
        !existingSeg.isGate &&
        existingSeg.fenceId === fenceId &&
        existingSeg.health >= 100;
      curr.push({
        x: edge.x,
        y: edge.y,
        edge: edge.edge,
        key: edge.key,
        remove: shouldToggleRemove || undefined,
      });
    }

    this.state.pendingPlacement = this.buildFenceSegmentsPending(fenceId, curr);
    this.emit();
  }

  /**
   * Live drag preview in Single/Line fence mode: combines `baseSegments` with the active straight line stroke.
   */
  stageFenceLineStroke(
    baseSegments: readonly StagedFenceEdge[],
    strokeEdges: readonly CanonicalFenceEdge[],
  ): void {
    const tool = this.state.activeTool;
    if (tool.kind !== 'fence') return;
    const fenceId = tool.fenceId;
    if (FENCE_CATALOG[fenceId].isGate) return;

    const merged = new Map<string, StagedFenceEdge>();
    for (const s of baseSegments) {
      merged.set(s.key, { ...s });
    }
    for (const e of strokeEdges) {
      merged.set(e.key, {
        x: e.x,
        y: e.y,
        edge: e.edge,
        key: e.key,
      });
    }

    this.state.pendingPlacement = this.buildFenceSegmentsPending(
      fenceId,
      Array.from(merged.values()),
    );
    this.emit();
  }

  restoreStagedFenceSegments(baseSegments: readonly StagedFenceEdge[]): void {
    const tool = this.state.activeTool;
    if (tool.kind !== 'fence') return;
    this.state.pendingPlacement = this.buildFenceSegmentsPending(
      tool.fenceId,
      baseSegments.map((s) => ({ ...s })),
    );
    this.emit();
  }

  cancelPendingPlacement(): void {
    this.state.pendingPlacement = null;
    this.emit();
  }

  private executeFenceSegmentsCommit(
    segments: readonly StagedFenceEdge[],
    fenceId: FenceId,
    cost: number,
  ): void {
    const econ = this.state.economy;
    const fCfg = FENCE_CATALOG[fenceId];
    const prevEnclosedKeys = new Set<string>();
    for (const ex of this.exhibits) {
      for (const k of ex.tileKeys) prevEnclosedKeys.add(k);
    }

    const { placed, removed } = placeFenceSegments(this.map, segments, fenceId, this.chosenWallHeight(fenceId));
    if (!econ.unlimitedCash) econ.cash -= cost;
    econ.totalSpentConstruction += cost;
    econ.currentMonthLedger.constructionCosts += cost;
    this.recomputeExhibits();

    let newlyCompletedExhibit: ExhibitInfo | null = null;
    let needsRecompute = false;
    for (const ex of this.exhibits) {
      let hasNewTile = false;
      for (const k of ex.tileKeys) {
        if (!prevEnclosedKeys.has(k)) {
          hasNewTile = true;
          break;
        }
      }
      if (hasNewTile) {
        newlyCompletedExhibit = ex;
        if (fCfg.isTankWall && ex.isTank) {
          const hasWater = ex.tiles.some((tc) => {
            const t = this.map.getTile(tc.x, tc.y);
            return t ? TERRAIN_MAP[t.terrain].isWater : false;
          });
          if (!hasWater) {
            // Trees and rocks on the site don't belong in the sea
            this.scenery = this.scenery.filter((s) => SCENERY_CATALOG[s.sceneryId]?.kind === 'marine_item' || !plotTiles(sceneryPlot(s)).some((c) => ex.tileKeys.has(`${c.x},${c.y}`)));
            const bed = Math.min(...ex.tiles.flatMap((tc) => this.map.getTile(tc.x, tc.y)?.corners ?? [0]));
            for (const tc of ex.tiles) {
              const t = this.map.getTile(tc.x, tc.y);
              if (t && !t.isLocked) {
                if (t.path) t.path = null;
                t.terrain = 'salt_water';
                t.waterDepth = this.state.tankHeight;
                this.map.levelTile(tc.x, tc.y, bed);
              }
            }
            needsRecompute = true;
          }
        }
        // Automatically place an arched Exhibit Gate / Tank Portal when a new enclosure is closed!
        if (!ex.hasGate && autoPlaceExhibitGate(this.map, ex)) {
          needsRecompute = true;
        }
      }
    }
    if (needsRecompute) {
      this.recomputeExhibits();
      if (newlyCompletedExhibit) {
        const sampleKey = newlyCompletedExhibit.tiles[0]
          ? `${newlyCompletedExhibit.tiles[0].x},${newlyCompletedExhibit.tiles[0].y}`
          : '';
        newlyCompletedExhibit =
          this.exhibits.find((e) => sampleKey && e.tileKeys.has(sampleKey)) ?? newlyCompletedExhibit;
      }
    }

    if (newlyCompletedExhibit && placed > 0) {
      this.state.confirmModal = {
        kind: 'name_exhibit',
        exhibitId: newlyCompletedExhibit.id,
        defaultName: newlyCompletedExhibit.name,
        isTank: newlyCompletedExhibit.isTank,
      };
      this.notify(
        `${newlyCompletedExhibit.isTank ? 'Marine Tank' : newlyCompletedExhibit.isAviary ? 'Aviary' : 'Exhibit'} completed (${newlyCompletedExhibit.tiles.length} tiles) with automatic ${newlyCompletedExhibit.isTank ? 'Ladder' : 'Exhibit Gate'}!`,
        'success',
      );
    } else if (placed > 0 && removed > 0) {
      this.notify(`Updated fences (+${placed} / -${removed} segments).`, 'success');
    } else if (removed > 0) {
      this.notify(`Removed ${removed} fence segment${removed > 1 ? 's' : ''}.`, 'info');
    } else {
      this.notify(`Built ${placed} ${fCfg.shortName} segment${placed > 1 ? 's' : ''}!`, 'success');
    }
  }

  /** Asks first when an animal is about to join others it can't live with. */
  private warnOfCompany(speciesId: AnimalId, coord: TileCoord, moving?: AnimalEntity): boolean {
    const ex = this.exhibits.find((e) => e.id === this.map.getTile(coord.x, coord.y)?.exhibitId);
    if (!ex || moving?.exhibitId === ex.id) return false;
    // Once the player has chosen to keep them together, more of a kind already there is no news
    if (kindsIn(ex, this.animals).some((k) => k.id === speciesId)) return false;
    const company = companyFor(speciesId, ex, this.animals, moving?.id);
    if (company.kind !== 'clash') return false;
    this.state.confirmModal = { kind: 'bad_company', speciesId, exhibitName: ex.name, why: company.text, ...(moving ? { move: { animalId: moving.id, coord: { ...coord } } } : {}) };
    this.emit();
    return true;
  }

  confirmPendingPlacement(skipSafetyCheck = false): boolean {
    const kind = this.state.pendingPlacement?.kind;
    if (!kind || kind === 'animal' || kind === 'staff') return this.commitPendingPlacement(skipSafetyCheck);
    return this.undoable(this.takeSnapshot(), () => this.commitPendingPlacement(skipSafetyCheck));
  }

  private commitPendingPlacement(skipSafetyCheck: boolean): boolean {
    const p = this.state.pendingPlacement;
    if (!p) return false;
    if (!p.valid) {
      this.notify(p.invalidReason ?? 'Cannot place here.', 'warning');
      return false;
    }

    const econ = this.state.economy;
    if (!econ.unlimitedCash && econ.cash < p.cost) {
      this.notify(`Not enough funds (need $${p.cost.toLocaleString()})`, 'error');
      return false;
    }

    if (p.kind === 'animal' && !skipSafetyCheck && this.warnOfCompany(p.itemId as AnimalId, p.coord)) return false;

    if (p.kind === 'fence_segments' && p.segments) {
      const fenceId = p.itemId as FenceId;
      const removeSegs = p.segments.filter((s) => s.remove);
      if (!skipSafetyCheck && removeSegs.length > 0) {
        const impact = analyzeFenceRemovalImpact(this.map, removeSegs, this.exhibits, this.animals);
        if (impact.mergePair) {
          this.state.confirmModal = {
            kind: 'merge_exhibits',
            exhibitAId: impact.mergePair.exhibitA.id,
            exhibitAName: impact.mergePair.exhibitA.name,
            exhibitBId: impact.mergePair.exhibitB.id,
            exhibitBName: impact.mergePair.exhibitB.name,
            pendingAction: 'segments',
            segments: p.segments.map((s) => ({ ...s })),
            fenceId,
          };
          this.emit();
          return false;
        }
        if (impact.escapeAnimalCount > 0) {
          this.state.confirmModal = {
            kind: 'escape_warning',
            exhibitNames: impact.escapeExhibits.map((e) => e.name),
            animalCount: impact.escapeAnimalCount,
            pendingAction: 'segments',
            segments: p.segments.map((s) => ({ ...s })),
            fenceId,
          };
          this.emit();
          return false;
        }
      }
      this.executeFenceSegmentsCommit(p.segments, fenceId, p.cost);
    } else if (p.kind === 'fence_rect' && p.endCoord) {
      const prevEnclosedKeys = new Set<string>();
      for (const ex of this.exhibits) {
        for (const k of ex.tileKeys) prevEnclosedKeys.add(k);
      }
      placeFenceRect(
        this.map,
        p.coord.x,
        p.coord.y,
        p.endCoord.x,
        p.endCoord.y,
        p.itemId as FenceId,
        this.chosenWallHeight(p.itemId as FenceId),
      );
      if (!econ.unlimitedCash) econ.cash -= p.cost;
      econ.totalSpentConstruction += p.cost;
      econ.currentMonthLedger.constructionCosts += p.cost;
      this.recomputeExhibits();

      const newEx = this.exhibits.find((ex) => {
        for (const k of ex.tileKeys) {
          if (!prevEnclosedKeys.has(k)) return true;
        }
        return false;
      });
      if (newEx) {
        if (!newEx.hasGate && autoPlaceExhibitGate(this.map, newEx)) {
          this.recomputeExhibits();
        }
        const refreshed =
          this.exhibits.find((e) => newEx.tiles[0] && e.tileKeys.has(`${newEx.tiles[0].x},${newEx.tiles[0].y}`)) ??
          newEx;
        this.state.confirmModal = {
          kind: 'name_exhibit',
          exhibitId: refreshed.id,
          defaultName: refreshed.name,
          isTank: refreshed.isTank,
        };
      }
      this.notify(`Built ${p.label}!`, 'success');
    } else if (p.kind === 'fence_gate') {
      const gateId = p.itemId === 'tank_portal' ? 'tank_portal' : 'exhibit_gate';
      if (p.edge) {
        const res = relocateOrPlaceGateOnEdge(
          this.map,
          p.coord.x,
          p.coord.y,
          p.edge,
          gateId,
          this.exhibits,
        );
        if (!res.ok) {
          this.notify(res.reason ?? 'Could not place gate on this edge.', 'warning');
          return false;
        }
        if (!econ.unlimitedCash) econ.cash -= p.cost;
        econ.totalSpentConstruction += p.cost;
        econ.currentMonthLedger.constructionCosts += p.cost;
        this.recomputeExhibits();
        this.notify(
          res.relocated
            ? `Moved ${gateId === 'tank_portal' ? 'Ladder' : 'Exhibit Gate'}${res.exhibitName ? ` on ${res.exhibitName}` : ''}!`
            : `Placed ${p.label}!`,
          'success',
        );
      } else {
        const ok = placeGateOnTile(this.map, p.coord.x, p.coord.y, gateId);
        if (!ok) {
          this.notify('No fence edge found on this tile.', 'warning');
          return false;
        }
        if (!econ.unlimitedCash) econ.cash -= p.cost;
        econ.totalSpentConstruction += p.cost;
        econ.currentMonthLedger.constructionCosts += p.cost;
        this.recomputeExhibits();
        this.notify(`Placed ${p.label}!`, 'success');
      }
    } else if (p.kind === 'animal') {
      const tile = this.map.getTile(p.coord.x, p.coord.y);
      const speciesId = p.itemId as AnimalId;
      const cfg = ANIMAL_CATALOG[speciesId];
      const startsAsEgg = Boolean(cfg.hatchedFromEgg);
      if (cfg.requiresTank) this.fillFor(cfg, tile?.exhibitId ?? null);
      this.spawnAnimal(
        speciesId,
        p.coord.x + 0.5,
        p.coord.y + 0.5,
        tile?.exhibitId ?? null,
        false,
        startsAsEgg,
        this.state.adoptSex,
      );
      if (!econ.unlimitedCash) econ.cash -= p.cost;
      econ.currentMonthLedger.constructionCosts += p.cost;
      this.recomputeExhibits();
      const sexLabel = this.state.adoptSex === 'M' ? 'Male' : 'Female';
      this.notify(
        startsAsEgg
          ? `Placed ${cfg.shortName} Egg! Hire a Dino Scientist to hatch it.`
          : `Adopted ${sexLabel} ${cfg.name}!`,
        'success',
      );
    } else if (p.kind === 'scenery') {
      const sceneryId = p.itemId as SceneryId;
      const facing = p.facing ?? 0;
      const cfg = SCENERY_CATALOG[sceneryId];
      const tool = this.state.activeTool;
      const moved = tool.kind === 'scenery' && tool.moveId ? this.scenery.find((s) => s.id === tool.moveId) : undefined;
      // Floors and platforms need level ground; trees and rocks take it as it comes
      if (cfg.footprint && cfg.kind !== 'foliage' && cfg.kind !== 'rock' && cfg.kind !== 'marine_item') {
        this.levelPlot({ ...p.coord, ...scenerySize({ sceneryId, facing }) });
      }
      if (moved) {
        moved.x = p.coord.x;
        moved.y = p.coord.y;
        moved.facing = facing;
        delete moved.small;
        this.state.activeTool = { kind: 'pan' };
        this.state.inspector = { kind: 'scenery', itemId: moved.id };
      } else {
        this.itemInHand = `scenery_${this.entitySeq++}`;
        this.scenery.push({ id: this.itemInHand, sceneryId, x: p.coord.x, y: p.coord.y, facing });
      }
      if (!econ.unlimitedCash) econ.cash -= p.cost;
      econ.totalSpentConstruction += p.cost;
      econ.currentMonthLedger.constructionCosts += p.cost;
      this.recomputeExhibitsWithFeedback();

      // Secret Marine Mania Easter Egg: Mermaid Statue placed inside a Saltwater Tank spawns a Mermaid!
      if (sceneryId === 'mermaid_statue' && !moved) {
        const tile = this.map.getTile(p.coord.x, p.coord.y);
        const ex = tile?.exhibitId
          ? this.exhibits.find((e) => e.id === tile.exhibitId)
          : null;
        const isSaltTank =
          Boolean(ex?.isTank) ||
          Boolean(tile && TERRAIN_MAP[tile.terrain].salinity === 'salt');
        if (isSaltTank) {
          if (!this.state.unlockedSecretIds.includes('mermaid')) {
            this.state.unlockedSecretIds.push('mermaid');
          }
          if (!this.state.triggeredEasterEggs.includes('mermaid_statue')) {
            this.state.triggeredEasterEggs.push('mermaid_statue');
          }
          this.spawnAnimal(
            'mermaid',
            p.coord.x + 0.5,
            p.coord.y + 0.5,
            ex?.id ?? null,
            false,
            false,
            'F',
          );
          this.recomputeExhibits();
          this.emitSfx('victory');
          this.pushMessage(
            'Secret Triggered: Placing a Mermaid Statue in a Saltwater Tank awakened a mythical Mermaid!',
            'success',
            ex ? { kind: 'exhibit', exhibitId: ex.id } : undefined,
          );
          this.notify('Secret Triggered: A mythical Mermaid appeared in your tank!', 'success');
        }
      }
    } else if (p.kind === 'building') {
      const bId = p.itemId as BuildingId;
      const facing = p.facing ?? 0;
      this.levelPlot({ ...p.coord, ...plotSize(bId, facing) });
      this.buildings.push({
        id: `bldg_${this.entitySeq++}`,
        buildingId: bId,
        x: p.coord.x,
        y: p.coord.y,
        facing,
        totalVisits: 0,
        totalRevenue: 0,
        itemPrice: BUILDING_CATALOG[bId]?.pricePerUse ?? 0,
        monthlyRevenue: 0,
      });
      if (!econ.unlimitedCash) econ.cash -= p.cost;
      econ.totalSpentConstruction += p.cost;
      econ.currentMonthLedger.constructionCosts += p.cost;
      this.recomputeExhibits();
      if (bId === STATION) this.openStation(this.buildings[this.buildings.length - 1]);
      else this.notify(`Built ${p.label}!`, 'success');
    } else if (p.kind === 'staff') {
      const role = p.itemId as StaffRole;
      const pool = STAFF_NAMES[role];
      const roleCount = this.staff.filter((s) => s.role === role).length;
      const baseName = pool[roleCount % pool.length];
      const name = roleCount >= pool.length ? `${baseName} ${Math.floor(roleCount / pool.length) + 1}` : baseName;
      this.staff.push({
        id: `staff_${this.entitySeq++}`,
        role,
        name,
        x: p.coord.x + 0.5,
        y: p.coord.y + 0.5,
        targetX: p.coord.x + 0.5,
        targetY: p.coord.y + 0.5,
        status: 'Ready for duty',
        actionTimer: 0.4,
        assignedExhibitId: null,
        assignedExhibitIds: [],
        duties: createDefaultStaffDuties(role),
      });
      if (!econ.unlimitedCash) econ.cash -= p.cost;
      this.refreshMetricsAndObjectives();
      this.notify(`Hired ${name}!`, 'success');
    }

    this.state.hasUnsavedChanges = true;
    this.state.pendingPlacement = null;
    this.emit();
    return true;
  }

  resolveConfirmModal(confirm: boolean, customName?: string): void {
    const modal = this.state.confirmModal;
    if (!modal) return;
    this.state.confirmModal = null;

    if (modal.kind === 'name_exhibit') {
      this.state.activeTool = { kind: 'pan' };
      this.state.activeDock = null;
      if (confirm && customName && customName.trim()) {
        this.renameExhibit(modal.exhibitId, customName.trim());
        return;
      }
      this.emit();
      return;
    }

    if (!confirm) {
      this.emit();
      return;
    }

    if (modal.kind === 'bad_company') {
      if (modal.move) this.completeRelocateAnimal(modal.move.animalId, modal.move.coord, true);
      else this.confirmPendingPlacement(true);
      return;
    }

    if (modal.kind === 'buy_land') {
      this.buyLand();
      return;
    }

    if (modal.pendingAction === 'segments' && modal.segments && modal.fenceId) {
      const est = estimateFenceSegmentsCost(this.map, modal.segments, modal.fenceId, this.chosenWallHeight(modal.fenceId));
      this.executeFenceSegmentsCommit(modal.segments, modal.fenceId, est.cost);
      this.state.pendingPlacement = null;
      this.state.hasUnsavedChanges = true;
      if (modal.kind === 'merge_exhibits') {
        this.notify(`Merged ${modal.exhibitAName} and ${modal.exhibitBName}!`, 'success');
      }
      this.emit();
    } else if (modal.pendingAction === 'bulldoze' && modal.bulldozeCoord && modal.bulldozeBrush) {
      this.executeBulldozeAt(modal.bulldozeCoord, modal.bulldozeBrush, true);
      if (modal.kind === 'merge_exhibits') {
        this.notify(`Merged ${modal.exhibitAName} and ${modal.exhibitBName}!`, 'success');
      }
    }
  }

  private spawnAnimal(
    speciesId: AnimalId,
    x: number,
    y: number,
    exhibitId: string | null,
    isBaby: boolean,
    isEgg: boolean,
    forcedSex?: 'M' | 'F',
  ): AnimalEntity {
    const id = `animal_${this.entitySeq++}`;
    const cfg = ANIMAL_CATALOG[speciesId];
    const sameSpeciesCount = this.animals.filter((a) => a.speciesId === speciesId).length;
    const name = `${cfg.name} ${sameSpeciesCount + 1}`;
    const sex: 'M' | 'F' = forcedSex ?? (sameSpeciesCount % 2 === 0 ? 'M' : 'F');
    const entity: AnimalEntity = {
      id,
      speciesId,
      name,
      sex,
      x,
      y,
      targetX: x,
      targetY: y,
      facingLeft: false,
      exhibitId,
      hunger: 92,
      thirst: 92,
      happiness: 76,
      health: 100,
      suitability: 60,
      privacy: 84,
      energy: 88,
      fun: 82,
      aiState: isEgg ? 'Incubating' : !exhibitId ? 'Escaped' : cfg.requiresTank ? 'Swimming' : 'Walking',
      ageMonths: isBaby || isEgg ? 0 : 6,
      isBaby,
      isPregnant: false,
      pregnancyProgress: 0,
      isEgg,
      eggProgress: isEgg ? 10 : 100,
      trainingLevel: cfg?.trainableForShows ? 25 : 0,
      isEscaped: !exhibitId,
      isSick: false,
      breedCooldown: 0,
      wanderTimer: 0.8,
      needsCleanCount: 0,
    };
    this.animals.push(entity);
    return entity;
  }

  renameAnimal(animalId: string, rawName: string): void {
    const a = this.animals.find((x) => x.id === animalId);
    const trimmed = rawName.trim().slice(0, 28);
    if (!a || !trimmed) return;
    a.name = trimmed;
    for (const c of this.state.overlapCandidates) {
      if (c.target.kind === 'animal' && c.target.animalId === animalId) c.label = trimmed;
    }
    this.state.hasUnsavedChanges = true;
    this.notify(`Renamed animal to "${trimmed}".`, 'info');
    this.emit();
  }

  releaseAnimalToWild(animalId: string): void {
    const idx = this.animals.findIndex((a) => a.id === animalId);
    if (idx < 0) return;
    const a = this.animals[idx];
    const cfg = ANIMAL_CATALOG[a.speciesId];
    this.animals.splice(idx, 1);
    if (this.state.inspector?.kind === 'animal' && this.state.inspector.animalId === animalId) {
      this.state.inspector = null;
      this.state.followTarget = null;
      this.state.overlapCandidates = [];
    }
    this.recomputeExhibits();
    // Conservation release boosts guest happiness slightly
    for (const g of this.guests) {
      g.happiness = Math.min(100, g.happiness + 3);
    }
    this.notify(`Released ${a.name} (${cfg.shortName}) back to the wild! Conservation boost!`, 'success');
    this.emit();
  }

  startRelocateAnimal(animalId: string): void {
    const a = this.animals.find((x) => x.id === animalId);
    if (!a) return;
    this.state.activeTool = { kind: 'relocate_animal', animalId };
    // Out of the way of the map, where the new home is picked
    this.state.inspector = null;
    this.state.pendingPlacement = null;
    this.state.followTarget = null;
    this.notify(`Tap an exhibit or tile to move ${a.name}.`, 'info');
    this.emit();
  }

  completeRelocateAnimal(animalId: string, coord: TileCoord, skipSafetyCheck = false): boolean {
    const a = this.animals.find((x) => x.id === animalId);
    const tile = this.map.getTile(coord.x, coord.y);
    if (!a || !tile) return false;
    const cfg = ANIMAL_CATALOG[a.speciesId];
    const isWater = TERRAIN_MAP[tile.terrain].isWater;
    if (cfg.requiresTank && !cfg.isHybrid && !isWater) {
      this.notify(`Move ${a.name} into a Salt Water Tank tile.`, 'warning');
      return false;
    }
    if (!cfg.requiresTank && isWater) {
      this.notify(`Move ${a.name} onto dry land.`, 'warning');
      return false;
    }
    if (cfg.requiresAviary && !this.exhibits.find((e) => e.id === tile.exhibitId)?.isAviary) {
      this.notify(`${a.name} would fly away there. Move it into an Aviary.`, 'warning');
      return false;
    }
    if (!skipSafetyCheck && this.warnOfCompany(a.speciesId, coord, a)) return false;
    a.insideOf = undefined;
    a.bedtimeIn = undefined;
    ground(a);
    a.x = coord.x + 0.5;
    a.y = coord.y + 0.5;
    a.targetX = a.x;
    a.targetY = a.y;
    a.exhibitId = tile.exhibitId;
    a.isEscaped = !tile.exhibitId && !cfg.requiresTank;
    a.aiState = a.isEgg ? 'Incubating' : a.isEscaped ? 'Escaped' : cfg.requiresTank ? 'Swimming' : 'Walking';
    this.state.activeTool = { kind: 'pan' };
    this.state.inspector = { kind: 'animal', animalId: a.id };
    this.state.hasUnsavedChanges = true;
    this.recomputeExhibits();
    const ex = tile.exhibitId ? this.exhibits.find((e) => e.id === tile.exhibitId) : null;
    this.notify(
      ex ? `Moved ${a.name} to ${ex.name}!` : `Dropped ${a.name} outside an exhibit!`,
      ex ? 'success' : 'warning',
    );
    this.emit();
    return true;
  }

  renameStaff(staffId: string, rawName: string): void {
    const s = this.staff.find((x) => x.id === staffId);
    const trimmed = rawName.trim().slice(0, 28);
    if (!s || !trimmed) return;
    s.name = trimmed;
    for (const c of this.state.overlapCandidates) {
      if (c.target.kind === 'staff' && c.target.staffId === staffId) c.label = trimmed;
    }
    this.state.hasUnsavedChanges = true;
    this.notify(`Renamed staff to "${trimmed}".`, 'info');
    this.emit();
  }

  toggleStaffDuty(staffId: string, duty: keyof StaffDuties): void {
    const s = this.staff.find((x) => x.id === staffId);
    if (!s) return;
    if (!s.duties) s.duties = createDefaultStaffDuties(s.role);
    s.duties[duty] = !s.duties[duty];
    this.state.hasUnsavedChanges = true;
    this.emit();
  }

  toggleStaffExhibitAssignment(staffId: string, exhibitId: string): void {
    const s = this.staff.find((x) => x.id === staffId);
    const ex = this.exhibits.find((e) => e.id === exhibitId);
    if (!s || !ex) return;
    if (!Array.isArray(s.assignedExhibitIds)) s.assignedExhibitIds = [];
    const idx = s.assignedExhibitIds.indexOf(exhibitId);
    if (idx >= 0) {
      s.assignedExhibitIds.splice(idx, 1);
      this.notify(`Unassigned ${s.name} from ${ex.name}.`, 'info');
    } else {
      s.assignedExhibitIds.push(exhibitId);
      this.notify(`Assigned ${s.name} to ${ex.name}!`, 'success');
    }
    s.assignedExhibitId = s.assignedExhibitIds[0] ?? null;
    this.state.hasUnsavedChanges = true;
    this.emit();
  }

  startRelocateStaff(staffId: string): void {
    const s = this.staff.find((x) => x.id === staffId);
    if (!s) return;
    this.state.activeTool = { kind: 'relocate_staff', staffId };
    this.state.pendingPlacement = null;
    this.state.followTarget = null;
    this.notify(`Tap any dry tile to drop ${s.name}.`, 'info');
    this.emit();
  }

  completeRelocateStaff(staffId: string, coord: TileCoord): boolean {
    const s = this.staff.find((x) => x.id === staffId);
    const tile = this.map.getTile(coord.x, coord.y);
    if (!s || !tile) return false;
    if (TERRAIN_MAP[tile.terrain].isWater) {
      this.notify(`Drop ${s.name} on dry land or walkways.`, 'warning');
      return false;
    }
    s.x = coord.x + 0.5;
    s.y = coord.y + 0.5;
    s.targetX = s.x;
    s.targetY = s.y;
    s.way = undefined;
    s.tour = undefined;
    s.boundFor = undefined;
    s.actionTimer = 0.2;
    this.state.activeTool = { kind: 'pan' };
    this.state.inspector = { kind: 'staff', staffId: s.id };
    this.state.hasUnsavedChanges = true;
    this.notify(`Dropped ${s.name} at new post!`, 'success');
    this.emit();
    return true;
  }

  startAssignStaffExhibit(staffId: string): void {
    const s = this.staff.find((x) => x.id === staffId);
    if (!s) return;
    this.state.activeTool = { kind: 'assign_staff_exhibit', staffId };
    this.state.pendingPlacement = null;
    this.state.followTarget = null;
    this.notify(`Tap exhibits on the map to assign or unassign ${s.name}.`, 'info');
    this.emit();
  }

  handleSpecialToolTap(coord: TileCoord): boolean {
    const tool = this.state.activeTool;
    if (tool.kind === 'relocate_animal') {
      return this.completeRelocateAnimal(tool.animalId, coord);
    }
    if (tool.kind === 'relocate_staff') {
      return this.completeRelocateStaff(tool.staffId, coord);
    }
    if (tool.kind === 'assign_staff_exhibit') {
      const tile = this.map.getTile(coord.x, coord.y);
      if (!tile?.exhibitId) {
        this.notify('Tap inside an Exhibit or Tank to toggle assignment.', 'warning');
        return false;
      }
      this.toggleStaffExhibitAssignment(tool.staffId, tile.exhibitId);
      return true;
    }
    return false;
  }

  /** What changing an existing exhibit's walls by one step costs. Lowering is free. */
  wallHeightChangeCost(ex: ExhibitInfo, delta: number): number {
    if (delta <= 0) return 0;
    let sections = 0;
    for (const tc of ex.tiles) {
      const t = this.map.getTile(tc.x, tc.y);
      if (!t) continue;
      for (const e of ['n', 'e', 's', 'w'] as const) if (t.edges[e] && !t.edges[e]!.isPerimeterWall) sections++;
    }
    return sections * (ex.isTank ? 12 : 9);
  }

  changeExhibitWallHeight(exhibitId: string, delta: number): void {
    const ex = this.exhibits.find((e) => e.id === exhibitId);
    if (!ex) return;
    const econ = this.state.economy;
    const cost = this.wallHeightChangeCost(ex, delta);
    if (!econ.unlimitedCash && econ.cash < cost) {
      this.notify(`Need $${cost.toLocaleString()} to raise these walls.`, 'error');
      return;
    }
    const current = ex.isTank ? Math.round(ex.avgWaterDepth) : ex.fenceHeight;
    if (setExhibitWallHeight(this.map, ex, current + delta) === 0) return;
    if (!econ.unlimitedCash) econ.cash -= cost;
    econ.totalSpentConstruction += cost;
    econ.currentMonthLedger.constructionCosts += cost;
    this.state.hasUnsavedChanges = true;
    this.recomputeExhibitsWithFeedback();
    this.emit();
  }

  /** The first to move into a tank decides whether it holds fresh or salt water. */
  private fillFor(cfg: (typeof ANIMAL_CATALOG)[string], exhibitId: string | null): void {
    const ex = this.exhibits.find((e) => e.id === exhibitId);
    const wish = cfg.rawConfig.tank?.salinity;
    if (!ex?.isTank || ex.animalIds.length > 0 || (wish !== 'fresh' && wish !== 'salt')) return;
    const to = wish === 'fresh' ? 'fresh_water' : 'salt_water';
    let changed = 0;
    for (const c of ex.tiles) {
      const t = this.map.getTile(c.x, c.y);
      if (!t || !TERRAIN_MAP[t.terrain].isWater || TERRAIN_MAP[t.terrain].salinity === wish) continue;
      t.terrain = to;
      changed++;
    }
    if (changed > 0) this.notify(`Filled ${ex.name} with ${wish} water for ${cfg.shortName}.`, 'info');
  }

  manualRestorePower(exhibitId: string): void {
    const ex = this.exhibits.find((e) => e.id === exhibitId);
    if (!ex || !ex.isElectrified) return;
    const cost = 150;
    if (!this.state.economy.unlimitedCash && this.state.economy.cash < cost) {
      this.notify(`Need $${cost} for emergency power reset.`, 'error');
      return;
    }
    if (restoreExhibitPower(this.map, ex)) {
      if (!this.state.economy.unlimitedCash) this.state.economy.cash -= cost;
      this.recomputeExhibits();
      this.notify(`Power restored in ${ex.name}!`, 'success');
      this.emit();
    }
  }

  renameExhibit(exhibitId: string, rawName: string): void {
    const ex = this.exhibits.find((e) => e.id === exhibitId);
    const trimmed = rawName.trim().slice(0, 32);
    if (!ex || !trimmed) return;
    ex.customName = trimmed;
    ex.name = trimmed;
    for (const c of this.state.overlapCandidates) {
      if (c.target.kind === 'exhibit' && c.target.exhibitId === exhibitId) {
        c.label = trimmed;
      }
    }
    this.state.hasUnsavedChanges = true;

    // Classic 2003 Zoo Tycoon: Complete Collection Exhibit Name Easter Eggs!
    const normalized = trimmed.toLowerCase();
    const eggs = this.state.triggeredEasterEggs;
    if (normalized === 'xanadu' && !eggs.includes('xanadu')) {
      eggs.push('xanadu');
      if (!this.state.unlockedSecretIds.includes('unicorn')) {
        this.state.unlockedSecretIds.push('unicorn');
      }
      this.state.economy.cash += 5000;
      for (const a of this.animals) {
        if (a.exhibitId === exhibitId) {
          a.happiness = 100;
          a.health = 100;
        }
      }
      this.emitSfx('victory');
      this.pushMessage(
        'Secret Unlocked ("Xanadu"): Mythical Unicorn is now available for adoption (+$5,000)!',
        'success',
        { kind: 'exhibit', exhibitId },
      );
      this.notify('Secret Unlocked ("Xanadu"): Unicorn unlocked for adoption + $5,000!', 'success');
    } else if (normalized === 'cretaceous corral' && !eggs.includes('cretaceous_corral')) {
      eggs.push('cretaceous_corral');
      if (!this.state.unlockedSecretIds.includes('triceratops')) {
        this.state.unlockedSecretIds.push('triceratops');
      }
      this.state.economy.cash += 3000;
      repairAllExhibitFences(this.map, ex);
      this.recomputeExhibits();
      this.emitSfx('victory');
      this.pushMessage(
        'Secret Unlocked ("Cretaceous Corral"): Triceratops unlocked early + $3,000!',
        'success',
        { kind: 'exhibit', exhibitId },
      );
      this.notify('Secret Unlocked ("Cretaceous Corral"): Triceratops unlocked early + $3,000!', 'success');
    } else if (normalized === 'atlantis' && !eggs.includes('atlantis')) {
      eggs.push('atlantis');
      this.state.economy.cash += 3000;
      if (ex.isTank) ex.waterCleanliness = 100;
      this.emitSfx('splash');
      this.notify('Secret Unlocked ("Atlantis"): Sunken City Marine Grant (+$3,000 & crystal-clear water)!', 'success');
    } else if (normalized === 'microsoft' && !eggs.includes('microsoft')) {
      eggs.push('microsoft');
      this.state.economy.cash += 2000;
      this.emitSfx('coin');
      this.notify('Secret Unlocked ("Microsoft"): Classic 2003 Developer Endowment (+$2,000)!', 'success');
    } else {
      this.notify(`Renamed exhibit to "${trimmed}".`, 'info');
    }
    this.emit();
  }

  callStaffToExhibit(exhibitId: string): void {
    const ex = this.exhibits.find((e) => e.id === exhibitId);
    if (!ex || ex.tiles.length === 0) return;

    const residents = this.animals.filter((a) => a.exhibitId === exhibitId);
    const hasDino =
      ex.isElectrified || residents.some((a) => ANIMAL_CATALOG[a.speciesId]?.pack === 'dinoDigs');
    const desiredRole: StaffRole = ex.isTank
      ? 'marine_specialist'
      : hasDino
        ? 'scientist'
        : 'zookeeper';

    const gate = ex.gateCoord ?? ex.tiles[0];
    const gx = gate.x + 0.5;
    const gy = gate.y + 0.5;

    let candidates = this.staff.filter((s) => s.role === desiredRole);
    if (candidates.length === 0 && desiredRole !== 'zookeeper') {
      candidates = this.staff.filter((s) => s.role === 'zookeeper');
    }

    if (candidates.length === 0) {
      const neededName = STAFF_CATALOG[desiredRole].name;
      this.notify(`No ${neededName} hired yet! Hire one from the Staff dock.`, 'warning');
      return;
    }

    const inTank = (s: StaffEntity) => this.map.getTile(Math.floor(s.x), Math.floor(s.y))?.exhibitId === exhibitId;
    const busy = candidates.find((s) => s.role === 'marine_specialist' && (inTank(s) || s.boundFor === exhibitId));
    if (busy) {
      this.notify(`${busy.name} is already looking after ${ex.name}.`, 'info');
      return;
    }
    candidates.sort((a, b) => Math.hypot(a.x - gx, a.y - gy) - Math.hypot(b.x - gx, b.y - gy));
    const chosen = candidates[0];
    if (chosen.role === 'marine_specialist') {
      // Climbs out of another tank first if need be
      chosen.calledTo = exhibitId;
    } else {
      // In by the gate
      chosen.targetX = gx;
      chosen.targetY = gy;
      chosen.boundFor = exhibitId;
    }
    chosen.actionTimer = 0.25;
    chosen.status = `Responding to ${ex.name}`;
    this.notify(`Dispatched ${chosen.name} to ${ex.name}!`, 'success');
    this.emit();
  }

  repairExhibitFences(exhibitId: string): void {
    const ex = this.exhibits.find((e) => e.id === exhibitId);
    if (!ex) return;
    const powerOut = ex.isElectrified && !ex.isPowered;
    if (ex.damagedFenceCount === 0 && !powerOut) {
      this.notify(`${ex.name} fences are already at 100% integrity.`, 'info');
      return;
    }
    const estCost = ex.damagedFenceCount * 25 + (powerOut ? 100 : 0);
    if (!this.state.economy.unlimitedCash && this.state.economy.cash < estCost) {
      this.notify(`Need $${estCost.toLocaleString()} to repair all fences.`, 'error');
      return;
    }
    const { repairedCount, restoredPower } = repairAllExhibitFences(this.map, ex);
    if (repairedCount === 0 && !restoredPower) {
      this.notify(`${ex.name} fences are already in good shape.`, 'info');
      return;
    }
    const actualCost = repairedCount * 25 + (restoredPower ? 100 : 0);
    if (!this.state.economy.unlimitedCash) {
      this.state.economy.cash -= actualCost;
    }
    this.state.economy.currentMonthLedger.constructionCosts += actualCost;
    this.state.hasUnsavedChanges = true;
    this.recomputeExhibits();
    this.emitSfx('coin');
    this.notify(
      `Repaired ${repairedCount} fence section${repairedCount === 1 ? '' : 's'}${restoredPower ? ' & restored power' : ''} in ${ex.name} ($${actualCost.toLocaleString()}).`,
      'success',
    );
    this.emit();
  }

  openCompatibleAdoptionForExhibit(exhibitId: string): void {
    const ex = this.exhibits.find((e) => e.id === exhibitId);
    if (!ex) return;
    this.state.animalFilterExhibitId = exhibitId;
    this.state.activeDock = 'animals';
    this.state.inspector = null;
    this.state.overlapCandidates = [];
    this.state.followTarget = null;
    if (ex.isTank && this.state.enabledPacks.marineMania) {
      this.state.animalPackTab = 'marineMania';
      this.state.animalRosterTab = 'marine';
    } else if (ex.isElectrified && this.state.enabledPacks.dinoDigs) {
      this.state.animalPackTab = 'dinoDigs';
      this.state.animalRosterTab = 'dino';
    } else {
      this.state.animalPackTab = 'base';
      this.state.animalRosterTab = 'base';
    }
    this.notify(ex.animalIds.length > 0 ? `These get along with everyone in ${ex.name}.` : `Choose who moves into ${ex.name}.`, 'info');
    this.emit();
  }

  /** Adopts a kind straight into an exhibit, or wherever it fits best. */
  adoptInto(speciesId: AnimalId, exhibitId: string | null): void {
    this.state.animalFilterExhibitId = exhibitId;
    this.setActiveTool({ kind: 'animal', speciesId });
  }

  clearAnimalFilter(): void {
    if (!this.state.animalFilterExhibitId) return;
    this.state.animalFilterExhibitId = null;
    this.emit();
  }

  setBuildingItemPrice(buildingId: string, price: number): void {
    const b = this.buildings.find((item) => item.id === buildingId);
    if (!b) return;
    const clamped = Math.max(1, Math.min(50, Math.round(price)));
    if (b.itemPrice === clamped) return;
    b.itemPrice = clamped;
    this.state.hasUnsavedChanges = true;
    this.emit();
  }

  setAdmissionPriceAbsolute(price: number): void {
    const clamped = Math.max(5, Math.min(50, Math.round(price)));
    if (this.state.economy.admissionPrice === clamped) return;
    this.state.economy.admissionPrice = clamped;
    this.state.hasUnsavedChanges = true;
    this.emit();
  }

  setResearchFunding(level: ResearchFundingLevel): void {
    const r = this.state.research;
    if (r.researchFunding === level) return;
    r.researchFunding = level;
    r.fundingLevel = level;
    r.monthlyCost = computeProgramsMonthlyCost(r);
    this.state.hasUnsavedChanges = true;
    this.notify(
      level === 'none'
        ? 'Research funding paused.'
        : `Research funding: ${level.toUpperCase()} ($${RESEARCH_FUNDING_COST[level].toLocaleString()}/mo).`,
      'info',
    );
    this.emit();
  }

  setConservationFunding(level: ResearchFundingLevel): void {
    const r = this.state.research;
    if (r.conservationFunding === level) return;
    r.conservationFunding = level;
    r.monthlyCost = computeProgramsMonthlyCost(r);
    this.state.hasUnsavedChanges = true;
    this.notify(
      level === 'none'
        ? 'Conservation funding paused.'
        : `Conservation funding: ${level.toUpperCase()} ($${CONSERVATION_FUNDING_COST[level].toLocaleString()}/mo).`,
      'info',
    );
    this.emit();
  }

  toggleProgramCategory(category: ProgramCategoryId): void {
    const r = this.state.research;
    r.activeCategories[category] = !r.activeCategories[category];
    r.monthlyCost = computeProgramsMonthlyCost(r);
    this.state.hasUnsavedChanges = true;
    this.emit();
  }

  jumpToAndInspect(target: NonNullable<InspectorTarget>): void {
    if (target.kind === 'animal') {
      const a = this.animals.find((x) => x.id === target.animalId);
      if (!a) return;
      this.jumpCameraToTile(Math.floor(a.x), Math.floor(a.y));
    } else if (target.kind === 'staff') {
      const s = this.staff.find((x) => x.id === target.staffId);
      if (!s) return;
      this.jumpCameraToTile(Math.floor(s.x), Math.floor(s.y));
    } else if (target.kind === 'exhibit') {
      const ex = this.exhibits.find((x) => x.id === target.exhibitId);
      if (!ex || ex.tiles.length === 0) return;
      const mid = ex.tiles[Math.floor(ex.tiles.length / 2)];
      this.jumpCameraToTile(mid.x, mid.y);
    } else if (target.kind === 'building') {
      const b = this.buildings.find((x) => x.id === target.buildingId);
      if (!b) return;
      this.jumpCameraToTile(b.x, b.y);
    } else if (target.kind === 'scenery') {
      const s = this.scenery.find((x) => x.id === target.itemId);
      if (!s) return;
      this.jumpCameraToTile(s.x, s.y);
    } else if (target.kind === 'guest') {
      const g = this.guests.find((x) => x.id === target.guestId);
      if (!g) return;
      this.jumpCameraToTile(Math.floor(g.x), Math.floor(g.y));
    } else if (target.kind === 'tile') {
      this.jumpCameraToTile(target.coord.x, target.coord.y);
    }
    this.state.activeTool = { kind: 'pan' };
    this.state.pendingPlacement = null;
    this.state.overlapCandidates = [];
    this.state.inspector = target;
    this.emit();
  }

  recaptureAnimal(animalId: string): void {
    const a = this.animals.find((item) => item.id === animalId);
    if (!a) return;
    const cfg = ANIMAL_CATALOG[a.speciesId];
    const targetEx =
      findHomeExhibit(a, this.exhibits, this.animals) ??
      this.exhibits.find((e) => suitsKind(e, cfg) && e.animalIds.length === 0);
    if (!targetEx || targetEx.tiles.length === 0) {
      this.notify(`${a.name} needs an empty exhibit, or one with other ${cfg.shortName}s.`, 'warning');
      return;
    }
    putInExhibit(a, targetEx);
    this.recomputeExhibits();
    this.notify(`${a.name} safely returned to ${targetEx.name}!`, 'success');
    this.emit();
  }

  sellAnimal(animalId: string): void {
    const a = this.animals.find((x) => x.id === animalId);
    if (!a) return;
    const sale = saleOf(a, this.exhibits.find((e) => e.id === a.exhibitId), this.animals, this.state.date);
    this.letGo([a], sale.price);
    this.state.inspector = null;
    this.state.followTarget = null;
    this.state.overlapCandidates = [];
    this.notify(`Sold ${a.name}${sale.zoo ? ` to ${sale.zoo}` : ''} (+$${sale.price.toLocaleString()})`, 'info');
    this.emit();
  }

  /** Sells animals out of a crowded exhibit to the zoo that is buying their kind this month. */
  sellToZoo(exhibitId: string, ids: readonly string[]): boolean {
    const ex = this.exhibits.find((e) => e.id === exhibitId);
    const going = this.animals.filter((a) => a.exhibitId === exhibitId && ids.includes(a.id) && !a.isEscaped && !staysBecause(a));
    if (!ex || going.length === 0) return false;
    const species = going[0].speciesId;
    if (going.some((a) => a.speciesId !== species) || !herdsIn(ex, this.animals).find((h) => h.speciesId === species)?.extra) return false;
    const offer = offerFor(species, this.state.date);
    const total = going.reduce((sum, a) => sum + priceFor(a, offer), 0);
    this.letGo(going, total);
    const who = going.length === 1 ? going[0].name : `${going.length} animals (${speciesName(species)})`;
    const text = `${who} moved from ${ex.name} to ${offer.zoo}: +$${total.toLocaleString()}`;
    this.pushMessage(text, 'info');
    this.notify(text, 'success');
    this.emit();
    return true;
  }

  private letGo(going: readonly AnimalEntity[], price: number): void {
    const gone = new Set(going.map((a) => a.id));
    this.animals = this.animals.filter((a) => !gone.has(a.id));
    const econ = this.state.economy;
    econ.cash += price;
    econ.currentMonthLedger.sales += price;
    const { activeTool, followTarget } = this.state;
    if (activeTool.kind === 'relocate_animal' && gone.has(activeTool.animalId)) this.state.activeTool = { kind: 'pan' };
    if (followTarget?.kind === 'animal' && gone.has(followTarget.animalId)) this.state.followTarget = null;
    this.state.hasUnsavedChanges = true;
    this.recomputeExhibits();
  }

  /** At the start of a month, says where it has become too crowded. */
  private reportCrowds(): void {
    const crowded = this.exhibits
      .map((ex) => ({ ex, herd: herdsIn(ex, this.animals)[0] }))
      .filter((c) => c.herd?.extra)
      .sort((a, b) => b.herd.extra - a.herd.extra);
    for (const { ex, herd } of crowded.slice(0, 1)) {
      this.pushMessage(`${ex.name} is crowded (${speciesName(herd.speciesId)}: ${herd.animals.length}, room for ${herd.room}). ${offerFor(herd.speciesId, this.state.date).zoo} is buying.`, 'info', { kind: 'exhibit', exhibitId: ex.id });
    }
  }

  fireStaff(staffId: string): void {
    const idx = this.staff.findIndex((s) => s.id === staffId);
    if (idx < 0) return;
    const removed = this.staff.splice(idx, 1)[0];
    this.state.inspector = null;
    this.state.followTarget = null;
    this.state.overlapCandidates = [];
    if (
      (this.state.activeTool.kind === 'relocate_staff' ||
        this.state.activeTool.kind === 'assign_staff_exhibit') &&
      this.state.activeTool.staffId === staffId
    ) {
      this.state.activeTool = { kind: 'pan' };
    }
    this.refreshMetricsAndObjectives();
    this.notify(`Dismissed ${removed.name}`, 'info');
    this.emit();
  }

  demolishBuilding(buildingId: string): void {
    this.undoable(this.takeSnapshot(), () => this.removeBuilding(buildingId));
  }

  private removeBuilding(buildingId: string): boolean {
    const idx = this.buildings.findIndex((b) => b.id === buildingId);
    if (idx < 0) return false;
    const b = this.buildings.splice(idx, 1)[0];
    const refund = Math.round((BUILDING_CATALOG[b.buildingId]?.cost ?? 100) * 0.4);
    this.state.economy.cash += refund;
    this.state.inspector = null;
    this.state.overlapCandidates = [];
    this.recomputeExhibits();
    this.notify(`Demolished building (+$${refund})`, 'info');
    this.emit();
    return true;
  }

  setAdmissionPrice(delta: number): void {
    const next = Math.max(5, Math.min(50, this.state.economy.admissionPrice + delta));
    this.state.economy.admissionPrice = next;
    this.emit();
  }

  /** Free play has no money goals, so the player may top up the funds at any time. */
  canAddFunds(): boolean {
    return this.state.scenario.id === 'freeform';
  }

  addFunds(amount: number): void {
    if (!this.canAddFunds() || !(amount > 0)) return;
    this.state.economy.cash += amount;
    this.state.hasUnsavedChanges = true;
    this.notify(`Added $${amount.toLocaleString()} to your funds.`, 'success');
    this.emit();
  }

  toggleUnlimitedCash(): void {
    if (!this.canAddFunds()) return;
    const econ = this.state.economy;
    econ.unlimitedCash = !econ.unlimitedCash;
    this.state.hasUnsavedChanges = true;
    this.notify(econ.unlimitedCash ? 'Money is now unlimited.' : `Money counts again. You have $${econ.cash.toLocaleString()}.`, 'success');
    this.emit();
  }

  takeLoan(): void {
    const econ = this.state.economy;
    if (econ.loanBalance >= 25000) {
      this.notify('Maximum loan limit ($25,000) reached.', 'warning');
      return;
    }
    econ.loanBalance += 5000;
    econ.cash += 5000;
    this.notify('Borrowed $5,000 Zoo Development Loan (2%/mo).', 'info');
    this.emit();
  }

  repayLoan(): void {
    const econ = this.state.economy;
    if (econ.loanBalance <= 0) return;
    const pay = Math.min(5000, econ.loanBalance);
    if (econ.cash < pay) {
      this.notify(`Need $${pay.toLocaleString()} cash to repay loan.`, 'error');
      return;
    }
    econ.cash -= pay;
    econ.loanBalance -= pay;
    this.notify(`Repaid $${pay.toLocaleString()} of loan!`, 'success');
    this.emit();
  }

  beginToolStroke(coord: TileCoord): void {
    const tile = this.map.getTile(coord.x, coord.y);
    const tool = this.state.activeTool;
    this.stroke = this.takeSnapshot();
    if (tile && tool.kind === 'elevation') {
      this.sculptTarget = this.map.sculptTarget(coord.x, coord.y, tool.action);
    }
  }

  private executeBulldozeAt(coord: TileCoord, brushSize: BrushSize, skipSafetyCheck: boolean): boolean {
    const econ = this.state.economy;
    const coords = this.map.getBrushCoords(coord.x, coord.y, brushSize);

    if (!skipSafetyCheck) {
      const edgesToRemove: { x: number; y: number; edge: CardinalEdge }[] = [];
      for (const c of coords) {
        const tile = this.map.getTile(c.x, c.y);
        if (!tile || tile.isLocked) continue;
        for (const e of ['n', 'e', 's', 'w'] as const) {
          const seg = tile.edges[e];
          if (seg && !seg.isPerimeterWall) {
            edgesToRemove.push({ x: c.x, y: c.y, edge: e });
          }
        }
      }
      if (edgesToRemove.length > 0) {
        const impact = analyzeFenceRemovalImpact(this.map, edgesToRemove, this.exhibits, this.animals);
        if (impact.mergePair) {
          this.state.confirmModal = {
            kind: 'merge_exhibits',
            exhibitAId: impact.mergePair.exhibitA.id,
            exhibitAName: impact.mergePair.exhibitA.name,
            exhibitBId: impact.mergePair.exhibitB.id,
            exhibitBName: impact.mergePair.exhibitB.name,
            pendingAction: 'bulldoze',
            bulldozeCoord: { ...coord },
            bulldozeBrush: brushSize,
          };
          this.emit();
          return false;
        }
        if (impact.escapeAnimalCount > 0) {
          this.state.confirmModal = {
            kind: 'escape_warning',
            exhibitNames: impact.escapeExhibits.map((e) => e.name),
            animalCount: impact.escapeAnimalCount,
            pendingAction: 'bulldoze',
            bulldozeCoord: { ...coord },
            bulldozeBrush: brushSize,
          };
          this.emit();
          return false;
        }
      }
    }

    let didRemoveEntity = this.railPlan.mode === 'manual' && removeTrack(this.railPlan, coords);
    let refund = 0;
    for (const c of coords) {
      const tile = this.map.getTile(c.x, c.y);
      if (!tile || tile.isLocked) continue;
      const sIdx = this.scenery.findIndex((s) => sceneryCovers(s, c.x, c.y));
      if (sIdx >= 0) {
        const removed = this.scenery.splice(sIdx, 1)[0];
        refund += Math.round((SCENERY_CATALOG[removed.sceneryId]?.cost ?? 40) * 0.4);
        didRemoveEntity = true;
      }
      const bIdx = this.buildings.findIndex((b) => covers(b, c.x, c.y));
      if (bIdx >= 0) {
        const removed = this.buildings.splice(bIdx, 1)[0];
        refund += Math.round((BUILDING_CATALOG[removed.buildingId]?.cost ?? 100) * 0.4);
        didRemoveEntity = true;
      }
    }
    const res = this.map.bulldoze(coord.x, coord.y, brushSize);
    if (res.changed || didRemoveEntity) {
      if (!econ.unlimitedCash) {
        econ.cash = Math.max(0, econ.cash - res.cost + refund);
      }
      this.state.hasUnsavedChanges = true;
      this.recomputeExhibitsWithFeedback();
      this.emit();
      return true;
    }
    return false;
  }

  applyActiveToolAt(coord: TileCoord): boolean {
    this.stroke ??= this.takeSnapshot();
    return this.undoable(this.stroke, () => this.applyTool(coord));
  }

  private applyTool(coord: TileCoord): boolean {
    const tool = this.state.activeTool;
    const econ = this.state.economy;

    if (tool.kind === 'terrain') {
      const est = this.map.estimateTerrainCost(coord.x, coord.y, tool.terrain, tool.brushSize);
      if (est.count === 0) return false;
      if (
        TERRAIN_MAP[tool.terrain].isWater &&
        this.map
          .getBrushCoords(coord.x, coord.y, tool.brushSize)
          .some((c) => this.buildings.some((b) => covers(b, c.x, c.y)) || this.scenery.some((s) => SCENERY_CATALOG[s.sceneryId]?.footprint && SCENERY_CATALOG[s.sceneryId].kind !== 'marine_item' && sceneryCovers(s, c.x, c.y)))
      ) {
        this.notify('Something is standing there.', 'warning');
        return false;
      }
      if (!econ.unlimitedCash && econ.cash < est.cost) {
        this.notify(`Not enough funds (need $${est.cost.toLocaleString()})`, 'error');
        return false;
      }
      const res = this.map.paintTerrain(coord.x, coord.y, tool.terrain, tool.brushSize);
      if (res.changed) {
        if (!econ.unlimitedCash) econ.cash -= res.cost;
        econ.totalSpentConstruction += res.cost;
        econ.currentMonthLedger.constructionCosts += res.cost;
        this.state.hasUnsavedChanges = true;
        this.recomputeExhibitsWithFeedback();
        this.emit();
      }
      return res.changed;
    }

    if (tool.kind === 'path') {
      const target = this.map.getTile(coord.x, coord.y);
      if (!target || target.path === tool.path) return false;
      const standing = this.buildings.find((b) => covers(b, coord.x, coord.y));
      if (standing && !target.path && !this.canStandOnPath(standing.buildingId)) {
        this.notify('A building stands there.', 'warning');
        return false;
      }
      const pathCost =
        PATH_MAP[tool.path].cost;
      if (!econ.unlimitedCash && econ.cash < pathCost) {
        this.notify(`Not enough funds (need $${pathCost})`, 'error');
        return false;
      }
      const res = this.map.placePath(coord.x, coord.y, tool.path);
      if (res.blockedReason) {
        this.notify(res.blockedReason, 'warning');
        return false;
      }
      if (!res.changed) return false;
      if (!econ.unlimitedCash) econ.cash = Math.max(0, econ.cash - res.cost);
      econ.totalSpentConstruction += res.cost;
      econ.currentMonthLedger.constructionCosts += res.cost;
      this.state.hasUnsavedChanges = true;
      this.emit();
      return true;
    }

    if (tool.kind === 'elevation') {
      const minNeeded = 15;
      if (!econ.unlimitedCash && econ.cash < minNeeded) {
        this.notify(`Not enough funds (need $${minNeeded})`, 'error');
        return false;
      }
      const res = this.map.sculptElevation(
        coord.x,
        coord.y,
        tool.action,
        tool.brushSize,
        this.sculptTarget,
      );
      if (res.changed) for (const b of this.buildings) this.levelPlot(plotOf(b));
      if (res.blockedReason) this.notify(res.blockedReason, 'warning');
      if (res.changed) {
        if (!econ.unlimitedCash) econ.cash = Math.max(0, econ.cash - res.cost);
        econ.totalSpentConstruction += res.cost;
        econ.currentMonthLedger.constructionCosts += res.cost;
        this.state.hasUnsavedChanges = true;
        this.recomputeExhibitsWithFeedback();
        this.emit();
      }
      return res.changed;
    }

    if (tool.kind === 'track') return this.applyTrack(coord);

    if (tool.kind === 'bulldoze') {
      return this.executeBulldozeAt(coord, tool.brushSize, false);
    }

    return false;
  }

  adjustZoom(factor: number): void {
    const next = this.camera.zoom * factor;
    this.camera.zoom = Math.max(this.camera.minZoom, Math.min(this.camera.maxZoom, next));
  }

  setZoomAbsolute(zoom: number): void {
    this.camera.zoom = Math.max(this.camera.minZoom, Math.min(this.camera.maxZoom, zoom));
    this.emit();
  }

  centerOnEntrance(): void {
    const isNarrowMobile = typeof window !== 'undefined' && window.innerWidth < 600;
    const isDino = this.state?.scenario.id === 'small_dino_zoo';
    const rot = this.state?.mapRotation ?? 0;
    const targetX = this.map.entranceCenter.x + (isDino ? 3 : 0);
    const targetY = this.map.entranceCenter.y - (isDino ? 11 : 6);
    const v = mapToViewFloat(targetX + 0.5, targetY + 0.5, this.map.width, this.map.height, rot);
    const focus = tileFloatToWorldCenter(v.x, v.y);
    this.camera.x = focus.x;
    this.camera.y = focus.y;
    this.camera.zoom = isNarrowMobile ? (isDino ? 0.68 : 0.78) : 1.0;
  }

  clampCamera(): void {
    const rot = this.state?.mapRotation ?? 0;
    const { viewW, viewH } = getViewDimensions(this.map.width, this.map.height, rot);
    const maxW = Math.max(viewW, viewH) * 34;
    const minY = -120;
    const maxY = (viewW + viewH) * 16 + 120;
    this.camera.x = Math.max(-maxW, Math.min(maxW, this.camera.x));
    this.camera.y = Math.max(minY, Math.min(maxY, this.camera.y));
  }
}
