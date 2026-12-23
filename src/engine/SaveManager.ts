import type {
  AnimalEntity,
  LitterItem,
  PlacedBuilding,
  PlacedScenery,
  StaffEntity,
} from '../types/entities';
import type { CameraState, EconomyStats, GameDate, ScenarioProgress } from '../types/game';
import type { FenceSegment, PathType, TerrainType, TileCoord } from '../types/grid';
import type { GameStore } from './GameStore';

export const SAVE_STORAGE_KEY = 'ztcc_saved_zoo_v1';
export const SAVE_META_KEY = 'ztcc_saved_meta_v1';

export interface CompactTileRecord {
  t: TerrainType;
  el?: number;
  p?: PathType;
  wd?: number;
  en?: boolean;
  lk?: boolean;
  n?: FenceSegment;
  e?: FenceSegment;
  s?: FenceSegment;
  w?: FenceSegment;
}

export interface ZooSaveFile {
  version: 1;
  savedAt: string;
  zooName: string;
  mapWidth: number;
  mapHeight: number;
  entranceCenter: TileCoord;
  date: GameDate;
  economy: EconomyStats;
  scenario: ScenarioProgress;
  camera: Pick<CameraState, 'x' | 'y' | 'zoom'>;
  showGrid: boolean;
  tiles: CompactTileRecord[];
  animals: AnimalEntity[];
  scenery: PlacedScenery[];
  buildings: PlacedBuilding[];
  staff: StaffEntity[];
  litter: LitterItem[];
}

export interface SavedZooSummary {
  savedAt: string;
  zooName: string;
  scenarioTitle: string;
  cash: number;
  unlimitedCash: boolean;
  animalCount: number;
  mapWidth: number;
  mapHeight: number;
}

export function serializeZoo(store: GameStore): ZooSaveFile {
  const state = store.getState();
  const tiles: CompactTileRecord[] = store.map.getAllTiles().map((tile) => {
    const rec: CompactTileRecord = { t: tile.terrain };
    if (tile.elevation !== 0) rec.el = tile.elevation;
    if (tile.path) rec.p = tile.path;
    if (tile.waterDepth !== 0) rec.wd = tile.waterDepth;
    if (tile.isEntrance) rec.en = true;
    if (tile.isLocked) rec.lk = true;
    if (tile.edges.n) rec.n = { ...tile.edges.n };
    if (tile.edges.e) rec.e = { ...tile.edges.e };
    if (tile.edges.s) rec.s = { ...tile.edges.s };
    if (tile.edges.w) rec.w = { ...tile.edges.w };
    return rec;
  });

  return {
    version: 1,
    savedAt: new Date().toISOString(),
    zooName: state.zooName,
    mapWidth: store.map.width,
    mapHeight: store.map.height,
    entranceCenter: { ...store.map.entranceCenter },
    date: { ...state.date },
    economy: {
      ...state.economy,
      lastMonthLedger: { ...state.economy.lastMonthLedger },
      currentMonthLedger: { ...state.economy.currentMonthLedger },
    },
    scenario: {
      ...state.scenario,
      objectives: state.scenario.objectives.map((o) => ({ ...o })),
    },
    camera: {
      x: store.camera.x,
      y: store.camera.y,
      zoom: store.camera.zoom,
    },
    showGrid: state.showGrid,
    tiles,
    animals: store.animals.map((a) => ({ ...a })),
    scenery: store.scenery.map((s) => ({ ...s })),
    buildings: store.buildings.map((b) => ({ ...b })),
    staff: store.staff.map((st) => ({ ...st })),
    litter: store.litter.map((l) => ({ ...l })),
  };
}

export function saveToLocalStorage(store: GameStore): SavedZooSummary {
  const payload = serializeZoo(store);
  const summary: SavedZooSummary = {
    savedAt: payload.savedAt,
    zooName: payload.zooName,
    scenarioTitle: payload.scenario.title,
    cash: payload.economy.cash,
    unlimitedCash: payload.economy.unlimitedCash,
    animalCount: payload.animals.length,
    mapWidth: payload.mapWidth,
    mapHeight: payload.mapHeight,
  };

  localStorage.setItem(SAVE_STORAGE_KEY, JSON.stringify(payload));
  localStorage.setItem(SAVE_META_KEY, JSON.stringify(summary));
  return summary;
}

export function getSavedZooSummary(): SavedZooSummary | null {
  try {
    const raw = localStorage.getItem(SAVE_META_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as SavedZooSummary;
    if (!parsed || typeof parsed.zooName !== 'string') return null;
    return parsed;
  } catch {
    return null;
  }
}

export function loadFromLocalStorage(): ZooSaveFile | null {
  try {
    const raw = localStorage.getItem(SAVE_STORAGE_KEY);
    if (!raw) return null;
    return parseSaveJson(raw);
  } catch {
    return null;
  }
}

export function parseSaveJson(rawJson: string): ZooSaveFile {
  const data = JSON.parse(rawJson) as Partial<ZooSaveFile>;
  if (
    !data ||
    data.version !== 1 ||
    typeof data.mapWidth !== 'number' ||
    typeof data.mapHeight !== 'number' ||
    !Array.isArray(data.tiles) ||
    data.tiles.length !== data.mapWidth * data.mapHeight
  ) {
    throw new Error('Invalid or incompatible Zoo Tycoon save file.');
  }
  return data as ZooSaveFile;
}

export function downloadZooJson(store: GameStore): string {
  const payload = serializeZoo(store);
  const slug = payload.zooName
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
  const filename = `${slug || 'zoo-tycoon-save'}.json`;
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  return filename;
}
