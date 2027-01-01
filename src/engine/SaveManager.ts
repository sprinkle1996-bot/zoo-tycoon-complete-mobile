import { packTiles, unpackTiles, type PackedTiles } from '../world/tilePack';
import type {
  AnimalEntity,
  LitterItem,
  PlacedBuilding,
  PlacedScenery,
  StaffEntity,
} from '../types/entities';
import type {
  CameraState,
  EconomyStats,
  EnabledPacks,
  GameDate,
  ScenarioProgress,
} from '../types/game';
import type { Corners, FenceSegment, PathType, TerrainType, TileCoord } from '../types/grid';
import type { GameStore } from './GameStore';

export const SAVE_STORAGE_KEY = 'ztcc_saved_zoo_v1';
export const SAVE_META_KEY = 'ztcc_saved_meta_v1';

const SAVES_INDEX_KEY = 'ztcc_saves_index_v2';
const SAVE_SLOT_PREFIX = 'ztcc_save_slot_';
const COMPLETED_SCENARIOS_KEY = 'ztcc_completed_scenarios_v1';

export interface CompactTileRecord {
  t: TerrainType;
  el?: number;
  c?: Corners;
  p?: PathType;
  wd?: number;
  en?: boolean;
  lk?: boolean;
  ex?: boolean;
  n?: FenceSegment;
  e?: FenceSegment;
  s?: FenceSegment;
  w?: FenceSegment;
}

export interface ZooSaveFile {
  version: 1;
  /** Set once a save stores corner heights. Older saves have stepped terrain, which is smoothed on loading. */
  slopes?: true;
  /** Set once a save stores scenery at its full size. Items in older saves stood on one tile each. */
  sized?: true;
  savedAt: string;
  zooName: string;
  mapWidth: number;
  mapHeight: number;
  entranceCenter: TileCoord;
  /** Crater of a smoking mountain. Left out in older saves, null where there is none. */
  volcano?: TileCoord | null;
  date: GameDate;
  economy: EconomyStats;
  scenario: ScenarioProgress;
  enabledPacks?: EnabledPacks;
  zooRating?: number;
  awards?: import('../types/game').ZooAward[];
  research?: import('../types/game').ResearchState;
  triggeredEasterEggs?: string[];
  birthGrants?: string[];
  unlockAllSpecies?: boolean;
  unlockedSecretIds?: string[];
  customExhibitNames?: { tileKey: string; name: string }[];
  exhibitCare?: { tileKey: string; care: import('../types/entities').ExhibitCare }[];
  camera: Pick<CameraState, 'x' | 'y' | 'zoom'>;
  showGrid: boolean;
  tiles: CompactTileRecord[];
  animals: AnimalEntity[];
  scenery: PlacedScenery[];
  buildings: PlacedBuilding[];
  /** The monorail's track. Older saves let it build itself. */
  rail?: import('../world/track').SavedRailPlan;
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

export interface SavedZooEntry {
  id: string;
  savedAt: string;
  zooName: string;
  modeLabel: string;
  scenarioId: ScenarioProgress['id'];
  dateText: string;
  cash: number;
  unlimitedCash: boolean;
  zooRating: number;
  animalCount: number;
  mapWidth: number;
  mapHeight: number;
  isAutosave?: boolean;
}

function formatGameDate(date: GameDate): string {
  return `Year ${date.year}, Month ${date.month}`;
}

/** What goes into storage or a file: the same save with its tiles packed. */
export function toText(save: ZooSaveFile): string {
  return JSON.stringify({ ...save, tiles: undefined, packed: packTiles(save.tiles) });
}

export function serializeZoo(store: GameStore): ZooSaveFile {
  const state = store.getState();
  const tiles: CompactTileRecord[] = store.map.getAllTiles().map((tile) => {
    const rec: CompactTileRecord = { t: tile.terrain };
    if (!store.map.isLevel(tile)) rec.c = [...tile.corners];
    else if (tile.elevation !== 0) rec.el = tile.elevation;
    if (tile.path) rec.p = tile.path;
    if (tile.waterDepth !== 0) rec.wd = tile.waterDepth;
    if (tile.isEntrance) rec.en = true;
    if (tile.isLocked) rec.lk = true;
    if (tile.isExterior) rec.ex = true;
    if (tile.edges.n) rec.n = { ...tile.edges.n };
    if (tile.edges.e) rec.e = { ...tile.edges.e };
    if (tile.edges.s) rec.s = { ...tile.edges.s };
    if (tile.edges.w) rec.w = { ...tile.edges.w };
    return rec;
  });

  const customExhibitNames: { tileKey: string; name: string }[] = [];
  for (const ex of store.exhibits) {
    if (ex.customName && ex.tiles.length > 0) {
      customExhibitNames.push({
        tileKey: `${ex.tiles[0].x},${ex.tiles[0].y}`,
        name: ex.customName,
      });
    }
  }

  return {
    version: 1,
    slopes: true,
    sized: true,
    savedAt: new Date().toISOString(),
    zooName: state.zooName,
    mapWidth: store.map.width,
    mapHeight: store.map.height,
    entranceCenter: { ...store.map.entranceCenter },
    volcano: store.map.volcano && { ...store.map.volcano },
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
    enabledPacks: { ...state.enabledPacks },
    zooRating: state.metrics.zooRating,
    awards: state.awards.map((a) => ({ ...a })),
    research: {
      ...state.research,
      unlockedIds: [...state.research.unlockedIds],
      activeCategories: { ...state.research.activeCategories },
      categoryPoints: { ...state.research.categoryPoints },
    },
    triggeredEasterEggs: [...state.triggeredEasterEggs],
    birthGrants: [...state.birthGrants],
    unlockAllSpecies: state.unlockAllSpecies,
    unlockedSecretIds: [...state.unlockedSecretIds],
    customExhibitNames,
    exhibitCare: store.exhibits
      .filter((ex) => ex.tiles.length > 0)
      .map((ex) => ({ tileKey: `${ex.tiles[0].x},${ex.tiles[0].y}`, care: { ...ex.care } })),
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
    rail: store.savedRail(),
    staff: store.staff.map((st) => ({ ...st })),
    litter: store.litter.map((l) => ({ ...l })),
  };
}

function makeEntryFromSave(id: string, payload: ZooSaveFile, isAutosave = false): SavedZooEntry {
  const modeLabel = payload.scenario.id === 'freeform' ? 'Freeform' : payload.scenario.title;
  return {
    id,
    savedAt: payload.savedAt,
    zooName: payload.zooName,
    modeLabel,
    scenarioId: payload.scenario.id,
    dateText: formatGameDate(payload.date),
    cash: payload.economy.cash,
    unlimitedCash: payload.economy.unlimitedCash,
    zooRating: typeof payload.zooRating === 'number' ? payload.zooRating : 20,
    animalCount: payload.animals.length,
    mapWidth: payload.mapWidth,
    mapHeight: payload.mapHeight,
    isAutosave,
  };
}

function readSavesIndex(): SavedZooEntry[] {
  try {
    const raw = localStorage.getItem(SAVES_INDEX_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed as SavedZooEntry[];
  } catch {
    return [];
  }
}

function writeSavesIndex(entries: SavedZooEntry[]): void {
  localStorage.setItem(SAVES_INDEX_KEY, JSON.stringify(entries));
}

function migrateLegacySaveIfNeeded(): void {
  try {
    const legacyRaw = localStorage.getItem(SAVE_STORAGE_KEY);
    if (!legacyRaw) return;
    const existing = readSavesIndex();
    if (existing.length === 0) {
      const payload = parseSaveJson(legacyRaw);
      const id = 'legacy_slot_1';
      localStorage.setItem(`${SAVE_SLOT_PREFIX}${id}`, legacyRaw);
      writeSavesIndex([makeEntryFromSave(id, payload, false)]);
    }
    // Remove legacy key after one-time migration so deleting the migrated slot does not resurrect it
    localStorage.removeItem(SAVE_STORAGE_KEY);
  } catch {
    try {
      localStorage.removeItem(SAVE_STORAGE_KEY);
    } catch {
      // Ignore
    }
  }
}

export function listSavedZoos(): SavedZooEntry[] {
  migrateLegacySaveIfNeeded();
  const entries = readSavesIndex().filter((entry) => {
    try {
      return localStorage.getItem(`${SAVE_SLOT_PREFIX}${entry.id}`) !== null;
    } catch {
      return false;
    }
  });
  return entries.sort((a, b) => Date.parse(b.savedAt) - Date.parse(a.savedAt));
}

export function getLatestSavedZoo(): SavedZooEntry | null {
  const list = listSavedZoos();
  return list.length > 0 ? list[0] : null;
}

export function saveZooSlot(
  store: GameStore,
  options: { isAutosave?: boolean; forceNewSlot?: boolean } = {},
): SavedZooEntry {
  migrateLegacySaveIfNeeded();
  const payload = serializeZoo(store);
  const state = store.getState();

  let slotId: string;
  if (options.isAutosave) {
    slotId = 'autosave';
  } else if (!options.forceNewSlot && state.currentSaveId && state.currentSaveId !== 'autosave') {
    slotId = state.currentSaveId;
  } else {
    slotId = `zoo_${Date.now()}_${Math.floor(Math.random() * 1000)}`;
  }

  const serialized = toText(payload);
  localStorage.setItem(`${SAVE_SLOT_PREFIX}${slotId}`, serialized);

  const entry = makeEntryFromSave(slotId, payload, Boolean(options.isAutosave));
  const list = readSavesIndex().filter((item) => item.id !== slotId);
  list.unshift(entry);
  writeSavesIndex(list);

  // Also keep legacy single-slot summary updated for compatibility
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
  try {
    localStorage.setItem(SAVE_META_KEY, JSON.stringify(summary));
  } catch {
    // Ignore optional legacy meta mirror failure
  }

  if (!options.isAutosave) {
    store.markSaved(slotId);
  }
  return entry;
}

export function loadZooSlot(id: string): ZooSaveFile | null {
  try {
    const raw = localStorage.getItem(`${SAVE_SLOT_PREFIX}${id}`);
    if (!raw) return null;
    return parseSaveJson(raw);
  } catch {
    return null;
  }
}

export function deleteZooSlot(id: string): void {
  try {
    localStorage.removeItem(`${SAVE_SLOT_PREFIX}${id}`);
    if (id === 'legacy_slot_1') {
      localStorage.removeItem(SAVE_STORAGE_KEY);
    }
    const next = readSavesIndex().filter((item) => item.id !== id);
    writeSavesIndex(next);
    if (next.length === 0) {
      localStorage.removeItem(SAVE_META_KEY);
    }
  } catch {
    // Ignore storage removal errors
  }
}

export function saveImportedZoo(payload: ZooSaveFile): SavedZooEntry {
  migrateLegacySaveIfNeeded();
  const slotId = `import_${Date.now()}_${Math.floor(Math.random() * 1000)}`;
  const normalized: ZooSaveFile = {
    ...payload,
    savedAt: payload.savedAt || new Date().toISOString(),
  };
  localStorage.setItem(`${SAVE_SLOT_PREFIX}${slotId}`, toText(normalized));
  const entry = makeEntryFromSave(slotId, normalized, false);
  const list = readSavesIndex();
  list.unshift(entry);
  writeSavesIndex(list);
  return entry;
}

export function getCompletedScenarios(): string[] {
  try {
    const raw = localStorage.getItem(COMPLETED_SCENARIOS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed.filter((s) => typeof s === 'string') as string[]) : [];
  } catch {
    return [];
  }
}

export function markScenarioCompleted(scenarioId: string): void {
  if (scenarioId === 'freeform') return;
  try {
    const current = new Set(getCompletedScenarios());
    current.add(scenarioId);
    localStorage.setItem(COMPLETED_SCENARIOS_KEY, JSON.stringify([...current]));
  } catch {
    // Ignore storage errors
  }
}

export function saveToLocalStorage(store: GameStore): SavedZooSummary {
  const entry = saveZooSlot(store, { isAutosave: false });
  return {
    savedAt: entry.savedAt,
    zooName: entry.zooName,
    scenarioTitle: entry.modeLabel,
    cash: entry.cash,
    unlimitedCash: entry.unlimitedCash,
    animalCount: entry.animalCount,
    mapWidth: entry.mapWidth,
    mapHeight: entry.mapHeight,
  };
}

export function getSavedZooSummary(): SavedZooSummary | null {
  const latest = getLatestSavedZoo();
  if (!latest) return null;
  return {
    savedAt: latest.savedAt,
    zooName: latest.zooName,
    scenarioTitle: latest.modeLabel,
    cash: latest.cash,
    unlimitedCash: latest.unlimitedCash,
    animalCount: latest.animalCount,
    mapWidth: latest.mapWidth,
    mapHeight: latest.mapHeight,
  };
}

export function loadFromLocalStorage(): ZooSaveFile | null {
  const latest = getLatestSavedZoo();
  if (!latest) return null;
  return loadZooSlot(latest.id);
}

export function parseSaveJson(rawJson: string): ZooSaveFile {
  const data = JSON.parse(rawJson) as Partial<ZooSaveFile> & { packed?: PackedTiles };
  if (data?.packed && Array.isArray(data.packed.runs) && Array.isArray(data.packed.kinds)) {
    data.tiles = unpackTiles(data.packed, Number(data.mapWidth) * Number(data.mapHeight));
    delete data.packed;
  }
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

/**
 * Hands the zoo over as a file. Phones get the share sheet, because a home screen app often ignores
 * download links; everything else gets an ordinary download. Resolves to null if the player backs out.
 */
export async function exportZooJson(store: GameStore): Promise<string | null> {
  const payload = serializeZoo(store);
  const slug = payload.zooName
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
  const filename = `${slug || 'zoo-tycoon-save'}.json`;
  const blob = new Blob([toText(payload)], { type: 'application/json' });
  const file = new File([blob], filename, { type: 'application/json' });
  if (window.matchMedia('(pointer: coarse)').matches && navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file] });
      return filename;
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') return null;
      // Sharing isn't available after all: fall through to a download
    }
  }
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
