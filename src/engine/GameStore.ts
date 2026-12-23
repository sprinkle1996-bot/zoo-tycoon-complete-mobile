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
  ExhibitInfo,
  ExpansionPack,
  FenceId,
  GuestEntity,
  LitterItem,
  MonthlyLedger,
  PendingPlacement,
  PlacedBuilding,
  PlacedScenery,
  SceneryId,
  StaffEntity,
  StaffRole,
} from '../types/entities';
import type {
  ActiveTool,
  AppView,
  BiomeTemplate,
  CameraState,
  ConstructionSubTab,
  DockCategory,
  EnabledPacks,
  EnclosurePreset,
  ExhibitSubTab,
  GameSpeed,
  GameState,
  InspectorTarget,
  MapRotation,
  ToastMessage,
} from '../types/game';
import type { TileCoord } from '../types/grid';
import {
  adjustTankWaterDepth,
  detectAndEvaluateExhibits,
  estimateFenceRectCost,
  placeFenceRect,
  placeGateOnTile,
  restoreExhibitPower,
} from './ExhibitManager';
import {
  getViewDimensions,
  mapToViewFloat,
  tileFloatToWorldCenter,
  tileToWorld,
  viewToMapFloat,
  worldToTileFloat,
} from './IsoMath';
import { markScenarioCompleted, type ZooSaveFile } from './SaveManager';
import { SimulationEngine } from './Simulation';
import { TileMap, type MapLayoutType } from './TileMap';

type StateListener = (state: GameState) => void;
type ToastListener = (toast: ToastMessage) => void;
export type SfxEvent = 'coin' | 'hatch' | 'splash' | 'alert' | 'victory';
type SfxListener = (event: SfxEvent) => void;

export interface SandboxOptions {
  zooName: string;
  mapSize: 40 | 60 | 80;
  biome: BiomeTemplate;
  startingCash: number;
  unlimitedCash: boolean;
  enabledPacks: EnabledPacks;
}

const SIM_TICK_SECONDS = 1 / 20;
const DAYS_PER_SECOND_1X = 0.55;

const ANIMAL_NAMES = [
  'Simba',
  'Nala',
  'Kibo',
  'Raja',
  'Bao',
  'Rexy',
  'Topsy',
  'Blue',
  'Manny',
  'Flipper',
  'Shamu',
  'Bruce',
  'Splash',
  'Nanook',
];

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
    animalUpkeep: 0,
    staffSalaries: 0,
    loanInterest: 0,
  };
}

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

  private state: GameState;
  private listeners = new Set<StateListener>();
  private toastListeners = new Set<ToastListener>();
  private sfxListeners = new Set<SfxListener>();
  private simAccumulator = 0;
  private uiRefreshAccumulator = 0;
  private exhibitsDirty = true;
  private toastSeq = 1;
  private entitySeq = 1;
  private flattenReferenceElevation = 0;

  constructor(initialScenarioId: ScenarioDefinition['id'] = 'small_zoo') {
    const sc = SCENARIO_MAP[initialScenarioId];
    this.map = new TileMap(sc.mapWidth, sc.mapHeight, sc.id);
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
    this.seedStarterParkDecorations(sc.id);
    this.recomputeExhibits();
  }

  private seedStarterParkDecorations(layout: MapLayoutType): void {
    const ex = this.map.entranceCenter.x;
    const ey = this.map.entranceCenter.y;
    const plazaY = this.map.fountainCenter?.y ?? ey - 10;

    const addTree = (x: number, y: number, sceneryId: SceneryId) => {
      const t = this.map.getTile(x, y);
      if (!t || t.path || t.isLocked || TERRAIN_MAP[t.terrain].isWater) return;
      if (this.scenery.some((s) => s.x === x && s.y === y)) return;
      this.scenery.push({ id: `scenery_${this.entitySeq++}`, sceneryId, x, y });
    };

    const primaryTree: SceneryId =
      layout === 'small_dino_zoo' || layout === 'prehistoric_valley'
        ? 'monkey_puzzle'
        : layout === 'beach_resort_zoo' || layout === 'coastal_beach'
          ? 'rainforest_palm'
          : layout === 'savannah_flats'
            ? 'acacia_tree'
            : layout === 'arctic_tundra'
              ? 'snow_pine'
              : 'deciduous_oak';
    const secondaryTree: SceneryId =
      layout === 'small_dino_zoo' || layout === 'prehistoric_valley'
        ? 'prehistoric_fern'
        : layout === 'arctic_tundra'
          ? 'glacier_rock'
          : 'acacia_tree';

    // Frame the welcoming sandstone avenue & fountain plaza with biome-appropriate park trees
    addTree(ex - 3, ey - 3, primaryTree);
    addTree(ex + 3, ey - 3, primaryTree);
    addTree(ex - 3, ey - 6, secondaryTree);
    addTree(ex + 3, ey - 6, primaryTree);
    addTree(ex - 4, plazaY - 3, primaryTree);
    addTree(ex + 4, plazaY - 3, primaryTree);
    addTree(ex - 7, plazaY + 3, secondaryTree);
    addTree(ex + 7, plazaY + 3, primaryTree);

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
      zooName:
        sc.id === 'small_zoo'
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
        loanBalance: 0,
        totalSpentConstruction: 0,
        lastMonthLedger: emptyLedger(),
        currentMonthLedger: emptyLedger(),
      },
      metrics: {
        zooRating: 18,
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
      activeDock: 'exhibits',
      constructionTab: 'terrain',
      exhibitTab: sc.pack === 'marineMania' && enabledPacks.marineMania ? 'tanks' : 'fences',
      animalPackTab: defaultPackTab,
      enclosurePreset: 8,
      activeTool: { kind: 'pan' },
      pendingPlacement: null,
      showGrid: false,
      showMiniMap: true,
      isMuted: false,
      hoveredTile: null,
      inspector: null,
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
      this.state.inspector = null;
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

    this.map.resetLayout(sc.mapWidth, sc.mapHeight, sc.id);
    this.exhibits = [];
    this.animals = [];
    this.guests = [];
    this.staff = [];
    this.scenery = [];
    this.buildings = [];
    this.litter = [];
    this.sim = new SimulationEngine();
    this.simAccumulator = 0;
    this.uiRefreshAccumulator = 0;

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

    this.seedStarterParkDecorations(sc.id);
    this.centerOnEntrance();
    this.recomputeExhibits();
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
    this.litter = [];
    this.sim = new SimulationEngine();
    this.simAccumulator = 0;
    this.uiRefreshAccumulator = 0;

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
    this.state.isMuted = preservedMute;
    this.state.showGrid = preservedGrid;
    this.state.showMiniMap = preservedMiniMap;

    if (opts.biome === 'prehistoric_valley' && packs.dinoDigs) {
      this.state.animalPackTab = 'dinoDigs';
    } else if (opts.biome === 'coastal_beach' && packs.marineMania) {
      this.state.animalPackTab = 'marineMania';
      this.state.exhibitTab = 'tanks';
    }

    this.seedStarterParkDecorations(opts.biome);
    this.centerOnEntrance();
    this.recomputeExhibits();
    this.notify(`Opened ${this.state.zooName}!`, 'success');
    this.emit();
  }

  restoreFromSave(save: ZooSaveFile, saveSlotId?: string | null): void {
    this.map.restoreFromCompactTiles(
      save.mapWidth,
      save.mapHeight,
      save.entranceCenter,
      save.tiles,
    );
    this.animals = save.animals.map((a) => ({ ...a }));
    this.scenery = save.scenery.map((s) => ({ ...s }));
    this.buildings = save.buildings.map((b) => ({ ...b }));
    this.staff = save.staff.map((st) => ({ ...st }));
    this.litter = save.litter.map((l) => ({ ...l }));
    this.guests = [];
    this.exhibits = [];
    this.sim = new SimulationEngine();
    this.simAccumulator = 0;
    this.uiRefreshAccumulator = 0;

    // Ensure new IDs never collide with loaded IDs
    this.entitySeq = Math.max(
      this.entitySeq,
      this.animals.length + this.scenery.length + this.buildings.length + this.staff.length + 100,
    );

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
      lastMonthLedger: { ...save.economy.lastMonthLedger },
      currentMonthLedger: { ...save.economy.currentMonthLedger },
    };
    this.state.scenario = {
      ...save.scenario,
      objectives: save.scenario.objectives.map((o) => ({ ...o })),
    };
    this.state.showGrid = Boolean(save.showGrid);
    this.state.activeTool = { kind: 'pan' };
    this.state.pendingPlacement = null;
    this.state.inspector = null;
    if (!packs.dinoDigs && this.state.animalPackTab === 'dinoDigs') {
      this.state.animalPackTab = 'base';
    }
    if (!packs.marineMania && this.state.animalPackTab === 'marineMania') {
      this.state.animalPackTab = 'base';
    }
    if (!packs.marineMania && this.state.exhibitTab === 'tanks') {
      this.state.exhibitTab = 'fences';
    }

    this.camera.x = save.camera.x;
    this.camera.y = save.camera.y;
    this.camera.zoom = Math.max(this.camera.minZoom, Math.min(this.camera.maxZoom, save.camera.zoom));

    this.recomputeExhibits();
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

  recomputeExhibits(): void {
    this.exhibits = detectAndEvaluateExhibits(
      this.map,
      this.scenery,
      this.animals,
      this.buildings,
      this.exhibits,
    );
    this.exhibitsDirty = false;
    this.refreshMetricsAndObjectives();
  }

  stepSimulation(frameDtSeconds: number): void {
    if (this.state.appView !== 'PLAYING') return;
    const clampedDt = Math.min(frameDtSeconds, 0.1);
    this.simAccumulator += clampedDt;

    while (this.simAccumulator >= SIM_TICK_SECONDS) {
      this.simAccumulator -= SIM_TICK_SECONDS;
      if (this.state.speed > 0 && this.state.scenario.status === 'active') {
        this.tickFixed(SIM_TICK_SECONDS * this.state.speed);
      }
    }
  }

  private tickFixed(simDt: number): void {
    if (this.exhibitsDirty) {
      this.recomputeExhibits();
    }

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
      {
        onRevenue: (kind, amount) => {
          this.state.economy.cash += amount;
          this.state.economy.currentMonthLedger[kind] += amount;
        },
        onNotify: (text, tone) => this.notify(text, tone),
        onBirth: (speciesId, x, y, exhibitId) => {
          this.spawnAnimal(speciesId, x, y, exhibitId, true, false);
          this.notify(`A baby ${ANIMAL_CATALOG[speciesId].name} was born!`, 'success');
          this.exhibitsDirty = true;
        },
        onExhibitsDirty: () => {
          this.exhibitsDirty = true;
        },
      },
    );

    const date = this.state.date;
    date.dayProgress += simDt * DAYS_PER_SECOND_1X;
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
    let buildingUpkeep = 0;
    for (const b of this.buildings) {
      buildingUpkeep += BUILDING_CATALOG[b.buildingId]?.monthlyUpkeep ?? 15;
    }
    let staffSalaries = 0;
    for (const s of this.staff) {
      staffSalaries += STAFF_CATALOG[s.role].monthlySalary;
    }
    const loanInterest = Math.round(econ.loanBalance * 0.02);

    const totalUpkeep = animalUpkeep + buildingUpkeep + staffSalaries + loanInterest;
    econ.currentMonthLedger.animalUpkeep = animalUpkeep + buildingUpkeep;
    econ.currentMonthLedger.staffSalaries = staffSalaries;
    econ.currentMonthLedger.loanInterest = loanInterest;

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

    const sc = this.state.scenario;
    if (sc.status === 'active' && sc.monthLimit !== null && sc.elapsedMonths >= sc.monthLimit) {
      const allDone = sc.objectives.every((o) => o.completed);
      if (!allDone) {
        sc.status = 'failed';
        this.state.speed = 0;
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

    const speciesScore = Math.min(36, allSpecies.size * 8.5);
    const animalScore = activeAnimals.length > 0 ? m.animalHappiness * 0.26 : 0;
    const guestScore = m.guestHappiness * 0.22;
    const showBonus = Math.min(12, Math.round(bestShowRating * 0.14));
    const tourGuideBonus = Math.min(8, this.staff.filter((s) => s.role === 'tour_guide').length * 4);
    const amenityBonus = Math.min(
      8,
      new Set(this.buildings.map((b) => BUILDING_CATALOG[b.buildingId].serviceType)).size * 2,
    );
    const escapePenalty = m.escapedCount * 22;
    const litterPenalty = Math.min(10, Math.floor(this.litter.length / 4));

    m.zooRating = Math.max(
      0,
      Math.min(
        100,
        Math.round(
          10 +
            speciesScore +
            animalScore +
            guestScore +
            showBonus +
            tourGuideBonus +
            amenityBonus -
            escapePenalty -
            litterPenalty,
        ),
      ),
    );

    const sc = this.state.scenario;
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
      } else if (obj.id === 'zoo_rating') {
        obj.current = m.zooRating;
        obj.completed = obj.current >= obj.target;
      }
    }

    if (sc.status === 'active' && sc.objectives.length > 0 && sc.objectives.every((o) => o.completed)) {
      sc.status = 'won';
      markScenarioCompleted(sc.id);
      this.notify(`Scenario Complete: ${sc.title}!`, 'success');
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
    this.state.activeDock = 'animals';
    this.emit();
  }

  setActiveTool(tool: ActiveTool): void {
    this.state.activeTool = tool;
    this.state.pendingPlacement = null;
    if (tool.kind !== 'pan') {
      this.state.inspector = null;
    }
    this.emit();
  }

  setBrushSize(size: 1 | 2 | 3): void {
    const t = this.state.activeTool;
    if (t.kind === 'terrain' || t.kind === 'elevation' || t.kind === 'bulldoze') {
      this.state.activeTool = { ...t, brushSize: size };
      this.emit();
    }
  }

  setEnclosurePreset(preset: EnclosurePreset): void {
    this.state.enclosurePreset = preset;

    // Gently zoom out slightly on narrow mobile screens when choosing large enclosures so the full outline fits
    if (preset !== 'drag' && preset >= 10) {
      const targetMaxZoom = preset >= 12 ? 0.56 : 0.66;
      if (this.camera.zoom > targetMaxZoom) {
        this.camera.zoom = targetMaxZoom;
      }
    }

    // If an enclosure preview is already staged, resize it live around its current center!
    const p = this.state.pendingPlacement;
    if (p && p.kind === 'fence_rect' && p.endCoord && preset !== 'drag') {
      const cx = Math.round((p.coord.x + p.endCoord.x) * 0.5);
      const cy = Math.round((p.coord.y + p.endCoord.y) * 0.5);
      this.stagePlacement({ x: cx, y: cy });
      return;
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

  /**
   * Rotates the isometric map view in classic 90-degree increments (CW = +1, CCW = -1),
   * anchoring the exact map tile currently under `pivotWorld` (or screen center) so the view never jumps!
   */
  rotateMap(delta: 1 | -1, pivotWorld?: { x: number; y: number }): void {
    const oldRot = this.state.mapRotation;
    const newRot = (((oldRot + delta) % 4) + 4) % 4 as MapRotation;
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

  setMuted(muted: boolean): void {
    this.state.isMuted = muted;
    this.emit();
  }

  setHoveredTile(coord: TileCoord | null): void {
    const prev = this.state.hoveredTile;
    if (prev?.x === coord?.x && prev?.y === coord?.y) return;
    this.state.hoveredTile = coord;
  }

  setInspector(target: InspectorTarget): void {
    this.state.inspector = target;
    this.emit();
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
    const building = this.buildings.find((b) => b.x === coord.x && b.y === coord.y);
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

  stagePlacement(coord: TileCoord, endCoord?: TileCoord): void {
    const tool = this.state.activeTool;
    const tile = this.map.getTile(coord.x, coord.y);
    if (!tile) return;

    let pending: PendingPlacement | null = null;

    if (tool.kind === 'fence') {
      const fCfg = FENCE_CATALOG[tool.fenceId];
      if (fCfg.isGate) {
        const hasFenceEdge = tile.edges.n || tile.edges.e || tile.edges.s || tile.edges.w;
        pending = {
          kind: 'fence_gate',
          itemId: tool.fenceId,
          label: fCfg.name,
          cost: fCfg.cost,
          coord,
          valid: Boolean(hasFenceEdge),
          invalidReason: hasFenceEdge ? undefined : 'Tap a tile along an existing fence or tank wall.',
        };
      } else {
        let start = coord;
        let end = endCoord;

        if (!end) {
          const preset = this.state.enclosurePreset;
          const size = preset === 'drag' ? 6 : preset;
          const maxStart = Math.max(1, this.map.width - 1 - size);
          const maxStartY = Math.max(1, this.map.height - 1 - size);
          const sx = Math.max(1, Math.min(maxStart, coord.x - Math.floor(size / 2)));
          const sy = Math.max(1, Math.min(maxStartY, coord.y - Math.floor(size / 2)));
          start = { x: sx, y: sy };
          end = { x: sx + size - 1, y: sy + size - 1 };
        }

        const est = estimateFenceRectCost(this.map, start.x, start.y, end.x, end.y, tool.fenceId);
        const w = Math.abs(end.x - start.x) + 1;
        const h = Math.abs(end.y - start.y) + 1;
        pending = {
          kind: 'fence_rect',
          itemId: tool.fenceId,
          label: `${fCfg.shortName} ${w}×${h} (${w * h} tiles + ${fCfg.isTankWall ? 'Portal' : 'Gate'})`,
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
          : 'Place animals inside a fenced Exhibit.';
      } else if (cfg.requiresTank) {
        if (!exhibit.isTank) {
          invalidReason = `${cfg.shortName} needs a Salt Water Tank with Tank Walls.`;
        } else if (!cfg.isHybrid && !isWater) {
          invalidReason = 'Tap a Salt Water tile inside the tank.';
        } else {
          valid = true;
        }
      } else if (isWater) {
        invalidReason = 'Tap dry land inside the exhibit.';
      } else {
        valid = true;
      }

      pending = {
        kind: 'animal',
        itemId: cfg.id,
        label: cfg.hatchedFromEgg ? `${cfg.shortName} Egg` : cfg.name,
        cost: cfg.cost,
        coord,
        valid,
        invalidReason,
      };
    } else if (tool.kind === 'scenery') {
      const cfg = SCENERY_CATALOG[tool.sceneryId];
      const occupied =
        this.scenery.some((s) => s.x === coord.x && s.y === coord.y) ||
        this.buildings.some((b) => b.x === coord.x && b.y === coord.y);
      const isWater = TERRAIN_MAP[tile.terrain].isWater;
      const isMarineItem = cfg.kind === 'marine_item';
      const valid =
        !occupied &&
        !tile.isLocked &&
        !tile.path &&
        (isMarineItem ? isWater : !isWater);
      pending = {
        kind: 'scenery',
        itemId: cfg.id,
        label: cfg.name,
        cost: cfg.cost,
        coord,
        valid,
        invalidReason: occupied
          ? 'Tile is already occupied.'
          : isMarineItem && !isWater
            ? 'Place marine filters, buoys & hoops inside a Water Tank.'
            : !isMarineItem && isWater
              ? 'Cannot place land scenery on water.'
              : tile.path
                ? 'Cannot place scenery on a guest path.'
                : undefined,
      };
    } else if (tool.kind === 'building') {
      const cfg = BUILDING_CATALOG[tool.buildingId];
      const occupied =
        this.buildings.some((b) => b.x === coord.x && b.y === coord.y) ||
        this.scenery.some((s) => s.x === coord.x && s.y === coord.y);
      const isWater = TERRAIN_MAP[tile.terrain].isWater;
      const inExhibit = Boolean(tile.exhibitId);
      const allowOnPath = cfg.serviceType === 'bench' || cfg.serviceType === 'trash';
      const valid =
        !occupied &&
        !isWater &&
        !tile.isLocked &&
        !inExhibit &&
        (allowOnPath ? true : !tile.path);
      pending = {
        kind: 'building',
        itemId: cfg.id,
        label: cfg.name,
        cost: cfg.cost,
        coord,
        valid,
        invalidReason: inExhibit
          ? 'Place guest amenities outside exhibits & tanks.'
          : occupied
            ? 'Tile is already occupied.'
            : isWater
              ? 'Place on dry land beside a path or tank.'
              : !allowOnPath && tile.path
                ? 'Place beside paths rather than on top.'
                : undefined,
      };
    } else if (tool.kind === 'staff') {
      const cfg = STAFF_CATALOG[tool.role];
      const isWater = TERRAIN_MAP[tile.terrain].isWater;
      pending = {
        kind: 'staff',
        itemId: cfg.role,
        label: `Hire ${cfg.name}`,
        cost: cfg.hireCost,
        coord,
        valid: !isWater,
        invalidReason: isWater ? 'Place staff on dry land or walkways.' : undefined,
      };
    }

    this.state.pendingPlacement = pending;
    this.emit();
  }

  cancelPendingPlacement(): void {
    this.state.pendingPlacement = null;
    this.emit();
  }

  confirmPendingPlacement(): boolean {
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

    if (p.kind === 'fence_rect' && p.endCoord) {
      placeFenceRect(
        this.map,
        p.coord.x,
        p.coord.y,
        p.endCoord.x,
        p.endCoord.y,
        p.itemId as FenceId,
      );
      if (!econ.unlimitedCash) econ.cash -= p.cost;
      econ.totalSpentConstruction += p.cost;
      this.recomputeExhibits();
      this.notify(`Built ${p.label}!`, 'success');
    } else if (p.kind === 'fence_gate') {
      const gateId = p.itemId === 'tank_portal' ? 'tank_portal' : 'exhibit_gate';
      const ok = placeGateOnTile(this.map, p.coord.x, p.coord.y, gateId);
      if (!ok) {
        this.notify('No fence edge found on this tile.', 'warning');
        return false;
      }
      if (!econ.unlimitedCash) econ.cash -= p.cost;
      econ.totalSpentConstruction += p.cost;
      this.recomputeExhibits();
      this.notify(`Placed ${p.label}!`, 'success');
    } else if (p.kind === 'animal') {
      const tile = this.map.getTile(p.coord.x, p.coord.y);
      const speciesId = p.itemId as AnimalId;
      const cfg = ANIMAL_CATALOG[speciesId];
      const startsAsEgg = Boolean(cfg.hatchedFromEgg);
      this.spawnAnimal(speciesId, p.coord.x + 0.5, p.coord.y + 0.5, tile?.exhibitId ?? null, false, startsAsEgg);
      if (!econ.unlimitedCash) econ.cash -= p.cost;
      this.recomputeExhibits();
      this.notify(
        startsAsEgg
          ? `Placed ${cfg.shortName} Egg! Hire a Dino Scientist to hatch it.`
          : `Adopted ${cfg.name}!`,
        'success',
      );
    } else if (p.kind === 'scenery') {
      this.scenery.push({
        id: `scenery_${this.entitySeq++}`,
        sceneryId: p.itemId as SceneryId,
        x: p.coord.x,
        y: p.coord.y,
      });
      if (!econ.unlimitedCash) econ.cash -= p.cost;
      econ.totalSpentConstruction += p.cost;
      this.recomputeExhibits();
    } else if (p.kind === 'building') {
      this.buildings.push({
        id: `bldg_${this.entitySeq++}`,
        buildingId: p.itemId as BuildingId,
        x: p.coord.x,
        y: p.coord.y,
        totalVisits: 0,
        totalRevenue: 0,
      });
      if (!econ.unlimitedCash) econ.cash -= p.cost;
      econ.totalSpentConstruction += p.cost;
      this.recomputeExhibits();
      this.notify(`Built ${p.label}!`, 'success');
    } else if (p.kind === 'staff') {
      const role = p.itemId as StaffRole;
      const pool = STAFF_NAMES[role];
      const name = pool[this.staff.length % pool.length];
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

  private spawnAnimal(
    speciesId: AnimalId,
    x: number,
    y: number,
    exhibitId: string | null,
    isBaby: boolean,
    isEgg: boolean,
  ): void {
    const id = `animal_${this.entitySeq++}`;
    const name = `${ANIMAL_NAMES[this.entitySeq % ANIMAL_NAMES.length]}${isBaby ? ' Jr.' : ''}`;
    this.animals.push({
      id,
      speciesId,
      name,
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
      privacy: 80,
      ageMonths: isBaby || isEgg ? 0 : 6,
      isBaby,
      isEgg,
      eggProgress: isEgg ? 10 : 100,
      trainingLevel: ANIMAL_CATALOG[speciesId]?.trainableForShows ? 25 : 0,
      isEscaped: !exhibitId,
      isSick: false,
      breedCooldown: 30,
      wanderTimer: 0.8,
      needsCleanCount: 0,
    });
  }

  adjustExhibitTankDepth(exhibitId: string, delta: number): void {
    const ex = this.exhibits.find((e) => e.id === exhibitId);
    if (!ex || !ex.isTank) return;
    const cost = 120;
    if (!this.state.economy.unlimitedCash && this.state.economy.cash < cost) {
      this.notify(`Need $${cost} to adjust tank depth.`, 'error');
      return;
    }
    const changed = adjustTankWaterDepth(this.map, ex, delta);
    if (changed) {
      if (!this.state.economy.unlimitedCash) this.state.economy.cash -= cost;
      this.recomputeExhibits();
      const updated = this.exhibits.find((e) => e.id === exhibitId);
      this.notify(
        `${ex.name} depth set to ${Math.round(updated?.avgWaterDepth ?? 4)}`,
        'success',
      );
      this.emit();
    }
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

  recaptureAnimal(animalId: string): void {
    const a = this.animals.find((item) => item.id === animalId);
    if (!a) return;
    const cfg = ANIMAL_CATALOG[a.speciesId];
    const targetEx =
      this.exhibits.find((e) => (cfg.requiresTank ? e.isTank : !e.isTank)) ?? this.exhibits[0];
    if (!targetEx || targetEx.tiles.length === 0) {
      this.notify('Build a closed exhibit first to house this animal!', 'warning');
      return;
    }
    const tc = targetEx.tiles[Math.floor(targetEx.tiles.length / 2)];
    a.x = tc.x + 0.5;
    a.y = tc.y + 0.5;
    a.targetX = a.x;
    a.targetY = a.y;
    a.isEscaped = false;
    a.exhibitId = targetEx.id;
    this.recomputeExhibits();
    this.notify(`${a.name} safely returned to ${targetEx.name}!`, 'success');
    this.emit();
  }

  sellAnimal(animalId: string): void {
    const idx = this.animals.findIndex((a) => a.id === animalId);
    if (idx < 0) return;
    const a = this.animals[idx];
    const refund = Math.round((ANIMAL_CATALOG[a.speciesId]?.cost ?? 400) * 0.5);
    this.animals.splice(idx, 1);
    this.state.economy.cash += refund;
    this.state.inspector = null;
    this.recomputeExhibits();
    this.notify(`Released ${a.name} (+$${refund.toLocaleString()} grant)`, 'info');
    this.emit();
  }

  fireStaff(staffId: string): void {
    const idx = this.staff.findIndex((s) => s.id === staffId);
    if (idx < 0) return;
    const removed = this.staff.splice(idx, 1)[0];
    this.state.inspector = null;
    this.refreshMetricsAndObjectives();
    this.notify(`Dismissed ${removed.name}`, 'info');
    this.emit();
  }

  demolishBuilding(buildingId: string): void {
    const idx = this.buildings.findIndex((b) => b.id === buildingId);
    if (idx < 0) return;
    const b = this.buildings.splice(idx, 1)[0];
    const refund = Math.round((BUILDING_CATALOG[b.buildingId]?.cost ?? 100) * 0.4);
    this.state.economy.cash += refund;
    this.state.inspector = null;
    this.recomputeExhibits();
    this.notify(`Demolished building (+$${refund})`, 'info');
    this.emit();
  }

  setAdmissionPrice(delta: number): void {
    const next = Math.max(5, Math.min(50, this.state.economy.admissionPrice + delta));
    this.state.economy.admissionPrice = next;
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
    if (tile) {
      this.flattenReferenceElevation = tile.elevation;
    }
  }

  applyActiveToolAt(coord: TileCoord): boolean {
    const tool = this.state.activeTool;
    const econ = this.state.economy;

    if (tool.kind === 'terrain') {
      const est = this.map.estimateTerrainCost(coord.x, coord.y, tool.terrain, tool.brushSize);
      if (est.count === 0) return false;
      if (!econ.unlimitedCash && econ.cash < est.cost) {
        this.notify(`Not enough funds (need $${est.cost.toLocaleString()})`, 'error');
        return false;
      }
      const res = this.map.paintTerrain(coord.x, coord.y, tool.terrain, tool.brushSize);
      if (res.changed) {
        if (!econ.unlimitedCash) econ.cash -= res.cost;
        econ.totalSpentConstruction += res.cost;
        this.state.hasUnsavedChanges = true;
        this.recomputeExhibits();
        this.emit();
      }
      return res.changed;
    }

    if (tool.kind === 'path') {
      const target = this.map.getTile(coord.x, coord.y);
      if (!target || target.path === tool.path) return false;
      const pathCost =
        tool.path === 'dirt_path'
          ? 10
          : tool.path === 'asphalt_path'
            ? 15
            : tool.path === 'brick_path'
              ? 25
              : 30;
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
        this.flattenReferenceElevation,
      );
      if (res.changed) {
        if (!econ.unlimitedCash) econ.cash = Math.max(0, econ.cash - res.cost);
        econ.totalSpentConstruction += res.cost;
        this.state.hasUnsavedChanges = true;
        this.emit();
      }
      return res.changed;
    }

    if (tool.kind === 'bulldoze') {
      let didRemoveEntity = false;
      const coords = this.map.getBrushCoords(coord.x, coord.y, tool.brushSize);
      for (const c of coords) {
        const sIdx = this.scenery.findIndex((s) => s.x === c.x && s.y === c.y);
        if (sIdx >= 0) {
          this.scenery.splice(sIdx, 1);
          didRemoveEntity = true;
        }
        const bIdx = this.buildings.findIndex((b) => b.x === c.x && b.y === c.y);
        if (bIdx >= 0) {
          this.buildings.splice(bIdx, 1);
          didRemoveEntity = true;
        }
      }
      const res = this.map.bulldoze(coord.x, coord.y, tool.brushSize);
      if (res.changed || didRemoveEntity) {
        if (!econ.unlimitedCash) econ.cash = Math.max(0, econ.cash - res.cost);
        this.state.hasUnsavedChanges = true;
        this.recomputeExhibits();
        this.emit();
        return true;
      }
      return false;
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
