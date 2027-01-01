import { AVIARY_SCENERY } from '../data/base/aviaryItems';
import { suitsKind } from '../engine/Simulation';
import type { TileCoord } from '../types/grid';
import { clashesIn, companyFor, friendsOf, kindsIn, newcomersFor } from '../world/company';
import { clashesAmong, communitiesOf, SHARED_GROUND } from '../world/neighbours';
import { evaluateSpeciesSuitability } from '../engine/SuitabilityEngine';
import { STATION } from '../world/monorail';
import { MAX_STATION, MIN_STATION } from '../world/railWays';
import {
  fenceHeightInfo,
  fenceHeightPx,
  MAX_FENCE_HEIGHT,
  MAX_TANK_HEIGHT,
} from '../world/enclosureHeights';
import type { SoundManager } from '../audio/SoundManager';
import { PIECES } from '../audio/Soundtrack';
import { getShowStarRating } from '../core/StaffSystem';
import {
  ALL_ANIMALS,
  ALL_BUILDINGS,
  ALL_FENCES,
  ALL_SCENERY,
  ALL_STAFF,
  ANIMAL_CATALOG,
  BUILDING_CATALOG,
  FENCE_CATALOG,
  SCENERY_CATALOG,
  STAFF_CATALOG,
} from '../data/catalog';
import { PATH_GROUPS, PATH_LIST, PATH_MAP } from '../data/paths';
import { isScenarioUnlocked, SCENARIOS } from '../data/scenarios';
import { kindOfGround, TERRAIN_GROUPS, TERRAIN_LIST, TERRAIN_MAP } from '../data/terrain';
import {
  CONSERVATION_CATEGORIES,
  CONSERVATION_FUNDING_COST,
  RESEARCH_CATEGORIES,
  RESEARCH_FUNDING_COST,
  RESEARCH_PROJECTS,
  currentProject,
  type GameStore,
} from '../engine/GameStore';
import {
  getCompletedScenarios,
  exportZooJson,
  getSavedZooSummary,
  loadFromLocalStorage,
  parseSaveJson,
  saveZooSlot,
} from '../engine/SaveManager';
import type { SpriteCache } from '../renderer/SpriteCache';
import type { AnimalId, BuildingId, ExhibitInfo, ExpansionPack, FenceId, SceneryId, StaffDuties, StaffRole } from '../types/entities';
import type {
  AnimalRosterTab,
  BrushSize,
  BuildingSubTab,
  DockCategory,
  ElevationAction,
  EnclosurePreset,
  ExhibitSubTab,
  GameSpeed,
  GameState,
  InspectorTarget,
  MonthlyHistoryEntry,
  ProgramCategoryId,
  ProgramGroup,
  ResearchFundingLevel,
  TrackJob,
} from '../types/game';
import { CLASSIC_DOCK_ICONS, CLASSIC_STAT_ICONS, ZOOKEEPER_PORTRAIT_SVG } from './ClassicIcons';
import { BIOMES, biomeOfAnimal, biomesOf, type BiomeId } from '../data/biomes';
import { BREEDING, careCost, DIETS, ENRICHMENT, exhibitGoals, HABITATS, mainSpecies, PERK_INFO, speciesName } from '../world/exhibitCare';
import { breedingNote } from '../world/breeding';
import { herdsIn, offerFor, pickExtras, priceFor, saleOf, staysBecause, type Herd } from '../world/trade';
import { SHOWS, showsFor, type ShowKind } from '../world/marineShows';
import { REEF_GROUPS, reefGroup } from '../data/marineMania/reefScenery';
import { ICONS, speedArrows } from './Icons';
import { followKeyboard } from './keyboard';
import { fenceShortfall, planHeight, planSwap, type FenceNeeds, type FencePlan } from '../world/fenceUpgrade';
import { morphInto } from './morph';
import { SEARCH_IDEAS, searchMenus, WALKING_BIRDS, type MenuKind } from './menuSearch';

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

const PERK_SHORT = { feeder: 'Food', drinker: 'Water', shade: 'Rest', wallow: 'Health', clinic: 'First aid', sign: 'Guests' } as const;

/** One line on what an item is good for. */
function itemEffect(cfg: (typeof SCENERY_CATALOG)[string]): string {
  if (cfg.perk) return PERK_INFO[cfg.perk].effect;
  if (cfg.capacity) return `Sleeps ${cfg.capacity}`;
  if (cfg.kind === 'toy') return 'Keeps boredom away';
  if (cfg.id === 'water_filter') return 'Cleans the water';
  if (cfg.id === 'egg_incubator') return 'Hatches eggs faster';
  return cfg.biome;
}

const onRosterTab = (a: (typeof ALL_ANIMALS)[number], tab: string): boolean => (tab === 'sky' ? Boolean(a.requiresAviary) || WALKING_BIRDS.has(a.id) : a.sourcePack === tab);

const SCENERY_KINDS = [
  { kind: 'foliage', label: 'Plants' },
  { kind: 'rock', label: 'Rocks' },
  { kind: 'shelter', label: 'Shelters' },
  { kind: 'toy', label: 'Toys' },
  { kind: 'care', label: 'Care' },
  { kind: 'marine_item', label: 'Reef' },
] as const;

function inspectorTargetKey(target: InspectorTarget): string {
  if (!target) return '';
  if (target.kind === 'animal') return `animal:${target.animalId}`;
  if (target.kind === 'guest') return `guest:${target.guestId}`;
  if (target.kind === 'staff') return `staff:${target.staffId}`;
  if (target.kind === 'exhibit') return `exhibit:${target.exhibitId}`;
  if (target.kind === 'building') return `building:${target.buildingId}`;
  if (target.kind === 'scenery') return `scenery:${target.itemId}`;
  if (target.kind === 'fence') return `fence:${target.x},${target.y},${target.edge}`;
  return `tile:${target.coord.x},${target.coord.y}`;
}

const DOCK_ITEMS: readonly { id: DockCategory; label: string; icon: string }[] = [
  { id: 'construction', label: 'Build', icon: CLASSIC_DOCK_ICONS.construction },
  { id: 'animals', label: 'Animals', icon: CLASSIC_DOCK_ICONS.animals },
  { id: 'exhibits', label: 'Exhibits', icon: CLASSIC_DOCK_ICONS.exhibits },
  { id: 'staff', label: 'Staff', icon: CLASSIC_DOCK_ICONS.staff },
  { id: 'buildings', label: 'Guest', icon: CLASSIC_DOCK_ICONS.buildings },
  { id: 'finances', label: 'Finances', icon: CLASSIC_DOCK_ICONS.finances },
  { id: 'bulldoze', label: 'Clear', icon: CLASSIC_DOCK_ICONS.bulldoze },
];

type StatIconKey = keyof typeof CLASSIC_STAT_ICONS;
type InspectorTabId =
  | 'friends'
  | 'herd'
  | 'items'
  | 'care'
  | 'status'
  | 'advisor'
  | 'info'
  | 'needs'
  | 'thoughts'
  | 'bag'
  | 'task'
  | 'duties'
  | 'zones'
  | 'overview'
  | 'breakdown'
  | 'actions';

type OverviewTabId = 'finances' | 'awards' | 'research' | 'directory';
type DirectorySubTabId = 'animals' | 'staff' | 'exhibits' | 'buildings' | 'guests';
type AnimalSortKey = 'happiness' | 'suitability' | 'name';

function getShopPriceFeedback(price: number, basePrice: number): { label: string; tone: string } {
  const ratio = price / Math.max(1, basePrice);
  if (ratio <= 0.85) return { label: 'Great Value', tone: 'good' };
  if (ratio <= 1.15) return { label: 'Fair Price', tone: 'good' };
  if (ratio <= 1.55) return { label: 'Pricey', tone: 'warn' };
  return { label: 'Too Expensive!', tone: 'danger' };
}

function getAdmissionFeedback(price: number, zooRating: number): { label: string; tone: string } {
  const fair = Math.max(12, Math.round(12 + zooRating * 0.32));
  if (price <= fair - 5) return { label: 'Great bargain! Guests love this price.', tone: 'good' };
  if (price <= fair + 4) return { label: `Fair value for a ${zooRating}% Zoo Rating.`, tone: 'good' };
  if (price <= fair + 12) return { label: 'A bit pricey — some guests may hesitate.', tone: 'warn' };
  return { label: 'Too steep! Guests think admission is overpriced.', tone: 'danger' };
}

const MONTH_NAMES = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** Bars for income and running costs, with bank balance drawn over them on its own scale. */
function renderFinanceHistory(history: readonly MonthlyHistoryEntry[]): string {
  if (history.length === 0) {
    return `<p class="zt-modal-desc">Your first month is still open. Past months appear here once it closes.</p>`;
  }
  const W = 320;
  const H = 130;
  const base = 108;
  const plot = 94;
  const shown = history.slice(-12);
  const slot = (W - 16) / Math.max(6, shown.length);
  const barW = Math.min(11, slot * 0.36);
  const peak = Math.max(1, ...shown.flatMap((h) => [h.income, h.expenses]));
  const cashMax = Math.max(1, ...shown.map((h) => h.cash));
  const cashMin = Math.min(0, ...shown.map((h) => h.cash));
  const money = (n: number) => `${n < 0 ? '-' : ''}$${Math.abs(Math.round(n)).toLocaleString()}`;

  const bars = shown
    .map((h, i) => {
      const cx = 8 + slot * (i + 0.5);
      const inc = (Math.max(0, h.income) / peak) * plot;
      const exp = (Math.max(0, h.expenses) / peak) * plot;
      return `<g><title>${MONTH_NAMES[h.month - 1]}, year ${h.year}: in ${money(h.income)}, out ${money(h.expenses)}, bank ${money(h.cash)}</title>
        <rect x="${(cx - barW - 0.5).toFixed(1)}" y="${(base - inc).toFixed(1)}" width="${barW.toFixed(1)}" height="${inc.toFixed(1)}" fill="#5c8a2a"/>
        <rect x="${(cx + 0.5).toFixed(1)}" y="${(base - exp).toFixed(1)}" width="${barW.toFixed(1)}" height="${exp.toFixed(1)}" fill="#b4472f"/>
        <text x="${cx.toFixed(1)}" y="122" text-anchor="middle" font-size="9" fill="#4a3517">${MONTH_NAMES[h.month - 1]}</text></g>`;
    })
    .join('');
  const line = shown
    .map((h, i) => {
      const y = base - ((h.cash - cashMin) / (cashMax - cashMin)) * plot;
      return `${(8 + slot * (i + 0.5)).toFixed(1)},${y.toFixed(1)}`;
    })
    .join(' ');
  const last = shown[shown.length - 1];
  return `
    <div class="zt-history">
      <svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Monthly income, running costs and bank balance">
        <line x1="8" x2="${W - 8}" y1="${base}" y2="${base}" stroke="#8a6d3c"/>
        ${bars}
        <polyline points="${line}" fill="none" stroke="#274f7d" stroke-width="2"/>
      </svg>
      <div class="zt-history-key">
        <span><i style="background:#5c8a2a"></i>Income ${money(last.income)}</span>
        <span><i style="background:#b4472f"></i>Running costs ${money(last.expenses)}</span>
        <span><i style="background:#274f7d"></i>Bank ${money(last.cash)} (own scale)</span>
      </div>
    </div>
  `;
}

function meterBar(label: string, value: number, iconKey?: StatIconKey): string {
  const pct = Math.max(0, Math.min(100, Math.round(value)));
  const cls = pct < 35 ? 'danger' : pct < 65 ? 'warn' : '';
  const iconHtml = iconKey ? `<span class="zt-meter-icon">${CLASSIC_STAT_ICONS[iconKey]}</span>` : '';
  return `
    <div class="zt-meter-row">
      <div class="zt-meter-head">
        <span class="zt-meter-label">${iconHtml}<span>${label}</span></span>
        <span>${pct}%</span>
      </div>
      <div class="zt-meter-bar"><div class="zt-meter-fill ${cls}" style="width:${pct}%"></div></div>
    </div>
  `;
}

const BUILDING_TABS: readonly { id: BuildingSubTab; label: string }[] = [
  { id: 'food', label: 'Food & Drink' },
  { id: 'services', label: 'Shops & Services' },
  { id: 'attractions', label: 'Attractions' },
  { id: 'transport', label: 'Monorail' },
  { id: 'decor', label: 'Decorations' },
];

const ELEVATION_TOOLS: readonly { id: ElevationAction; name: string; icon: string; hint: string }[] = [
  { id: 'raise', name: 'Raise Hill', icon: ICONS.raise, hint: 'Tap or drag · slopes form by themselves' },
  { id: 'lower', name: 'Dig Valley', icon: ICONS.lower, hint: 'Tap or drag · goes below ground too' },
  { id: 'cliff_up', name: 'Raise Cliff', icon: ICONS.cliffUp, hint: 'Lifts a block with sheer sides' },
  { id: 'cliff_down', name: 'Dig Pit', icon: ICONS.cliffDown, hint: 'Sinks a block with sheer sides' },
  { id: 'flatten', name: 'Flatten', icon: ICONS.flatten, hint: 'Matches the first tile you touch' },
];

export class HudController {
  private root: HTMLElement;
  private canvas: HTMLCanvasElement;
  private store: GameStore;
  private sound: SoundManager;
  private sprites: SpriteCache;
  private showObjectivesModal = false;
  private showPauseModal = false;
  private showOverviewModal = false;
  private showMessageList = false;
  private mapToolsOpen = false;
  private guideHidden = false;
  /** The drawer that search was opened from, while it is open. */
  private searchDock: DockCategory | null = null;
  private searchQuery = '';
  private searchShown = '';
  /** Animals ticked for sale, by exhibit and kind, where the player has changed the suggestion. */
  private salePicks = new Map<string, Set<string>>();
  private pressing = false;
  private renderQueued = false;
  private chosenTabs = '';
  private lastHtml = '';
  private overviewTab: OverviewTabId = 'finances';
  private programSubTab: ProgramGroup = 'research';
  private directorySubTab: DirectorySubTabId = 'animals';
  private animalSortBy: AnimalSortKey = 'happiness';
  private confirmExitUnsaved = false;
  private speedBeforePause: GameSpeed | null = null;
  private modalTab: 'goals' | 'save' = 'goals';
  private dismissedResultModal = false;
  private inspectorTab: InspectorTabId = 'status';
  /** Page to start on when the next exhibit panel opens. */
  private openOnTab: InspectorTabId | null = null;
  private inspectorExpanded = false;
  private editingEntityName = false;
  private lastInspectorKey = '';
  private lastConfirmModalKey = '';
  private lastBrushSize: BrushSize = 1;
  private sheetDragStartY: number | null = null;
  private suppressSliderRender = false;
  private toastContainer: HTMLElement;
  private fileInput: HTMLInputElement;

  constructor(
    root: HTMLElement,
    canvas: HTMLCanvasElement,
    store: GameStore,
    sound: SoundManager,
    sprites: SpriteCache,
  ) {
    this.root = root;
    this.canvas = canvas;
    this.store = store;
    this.sound = sound;
    this.sprites = sprites;

    this.toastContainer = document.createElement('div');
    this.toastContainer.className = 'zt-toast-stack';
    document.body.appendChild(this.toastContainer);

    this.fileInput = document.createElement('input');
    this.fileInput.type = 'file';
    this.fileInput.accept = '.json,application/json';
    this.fileInput.className = 'sr-only';
    this.fileInput.id = 'zoo-import-input';
    document.body.appendChild(this.fileInput);
    this.fileInput.addEventListener('change', this.onImportFile);

    this.store.onToast((toast) => {
      const el = document.createElement('div');
      el.className = `zt-toast ${toast.tone}`;
      el.textContent = toast.text;
      this.toastContainer.appendChild(el);
      window.setTimeout(() => {
        el.remove();
      }, 2800);
    });

    followKeyboard(this.root);
    this.root.addEventListener('click', this.onClick);
    this.root.addEventListener('input', this.onInput);
    this.sound.soundtrack.onChange = () => {
      if (document.getElementById('music-volume')) this.render(this.store.getState());
    };
    this.root.addEventListener('keydown', this.onKeyDown);
    this.root.addEventListener('pointerdown', this.onSheetPointerDown);
    this.root.addEventListener('pointerup', this.onSheetPointerUp);
    // Rebuilding the HUD between finger-down and finger-up would swallow the tap, so hold redraws until it lands
    this.root.addEventListener('pointerdown', () => {
      this.pressing = true;
    });
    const release = () => {
      if (!this.pressing) return;
      window.setTimeout(() => {
        this.pressing = false;
        if (this.renderQueued) this.render(this.store.getState());
      }, 0);
    };
    window.addEventListener('pointerup', release, true);
    window.addEventListener('pointercancel', release, true);
    this.store.subscribe((state) => {
      if (this.suppressSliderRender) return;
      const activeId = document.activeElement?.id;
      if (
        activeId === 'pause-zoom-slider' ||
        activeId === 'inspector-name-input' ||
        activeId === 'confirm-exhibit-name-input' ||
        activeId === 'shop-price-slider' ||
        activeId === 'admission-price-slider' ||
        activeId === 'animal-search-input'
      ) {
        return;
      }
      if (this.pressing && state.appView === 'PLAYING') {
        this.renderQueued = true;
        return;
      }
      this.render(state);
    });
  }

  private onKeyDown = (e: KeyboardEvent): void => {
    const el = e.target as HTMLInputElement;
    if (el?.id === 'menu-search-input' || el?.id === 'animal-search-input') {
      if (e.key === 'Enter') el.blur();
      else if (e.key === 'Escape' && el.id === 'menu-search-input') {
        this.searchDock = null;
        el.blur();
        this.render(this.store.getState());
      }
      return;
    }
    if (el && el.id === 'inspector-name-input') {
      if (e.key === 'Enter') {
        e.preventDefault();
        this.commitEntityRename(el.dataset.entityKind ?? '', el.dataset.entityId ?? '', el.value);
      } else if (e.key === 'Escape') {
        e.preventDefault();
        this.editingEntityName = false;
        this.render(this.store.getState());
      }
    } else if (el && el.id === 'confirm-exhibit-name-input') {
      if (e.key === 'Enter') {
        e.preventDefault();
        this.store.resolveConfirmModal(true, el.value);
      } else if (e.key === 'Escape') {
        e.preventDefault();
        this.store.resolveConfirmModal(false);
      }
    }
  };

  private commitEntityRename(kind: string, id: string, value: string): void {
    this.editingEntityName = false;
    if (kind === 'animal') this.store.renameAnimal(id, value);
    else if (kind === 'staff') this.store.renameStaff(id, value);
    else if (kind === 'exhibit') this.store.renameExhibit(id, value);
    else this.render(this.store.getState());
  }

  private onSheetPointerDown = (e: PointerEvent): void => {
    const handle = (e.target as HTMLElement).closest('.zt-sheet-handle-row');
    if (!handle) {
      this.sheetDragStartY = null;
      return;
    }
    this.sheetDragStartY = e.clientY;
  };

  private onSheetPointerUp = (e: PointerEvent): void => {
    if (this.sheetDragStartY === null) return;
    const dy = e.clientY - this.sheetDragStartY;
    this.sheetDragStartY = null;
    if (dy > 44) {
      if (this.inspectorExpanded) {
        this.inspectorExpanded = false;
        this.render(this.store.getState());
      } else {
        this.store.setInspector(null);
      }
      this.sound.playClick();
    } else if (dy < -36) {
      this.inspectorExpanded = true;
      this.render(this.store.getState());
      this.sound.playClick();
    }
  };

  private renderMusicSection(state: GameState): string {
    const on = this.sound.isMusicOn();
    const now = on && !state.isMuted ? this.sound.soundtrack.current() : null;
    const volume = Math.round(this.sound.soundtrack.getVolume() * 100);
    const status = state.isMuted ? 'ok' : this.sound.status();
    const trouble = status === 'stuck' ? 'Your phone is holding the sound back. Close the game completely, then open it again.'
      : status === 'waiting' ? 'Tap anywhere to start the sound.' : '';
    return `
      <div class="zt-pause-section">
        <h3>Music</h3>
        <div class="zt-pause-row">
          <span>${now ? `Playing: ${PIECES.find((p) => p.id === now)!.title}` : !on ? 'Music is off' : state.isMuted ? 'All sound is muted' : this.sound.soundtrack.failed ? 'That piece needs a connection the first time' : 'Follows what you look at'}</span>
          <div class="zt-zoom-controls-inline">
            <button type="button" id="btn-next-piece" class="zt-mini-btn secondary" data-action="next-piece">Next</button>
            <button type="button" id="btn-pause-music" class="zt-mini-btn ${on ? '' : 'secondary'}" data-action="toggle-music">${on ? 'On' : 'Off'}</button>
          </div>
        </div>
        <input type="range" id="music-volume" class="zt-range-slider" min="0" max="100" step="5" value="${volume}" aria-label="Music volume" />
        ${trouble ? `<div class="zt-sound-trouble">${trouble}</div>` : ''}
        ${this.sound.canChooseSilentMode() ? `
        <div class="zt-pause-row">
          <span>Play in silent mode</span>
          <button type="button" id="btn-silent-mode" class="zt-mini-btn ${this.sound.playsInSilentMode() ? '' : 'secondary'}" data-action="toggle-silent-mode">${this.sound.playsInSilentMode() ? 'On' : 'Off'}</button>
        </div>` : ''}
        <div class="zt-piece-list">
          ${PIECES.map((p) => `
            <button type="button" class="zt-piece ${p.id === now ? 'on' : ''}" data-action="play-piece" data-id="${p.id}" aria-pressed="${p.id === now}">
              <strong>${p.title}</strong><span>${p.about}</span>
            </button>`).join('')}
        </div>
      </div>`;
  }

  private onInput = (e: Event): void => {
    const el = e.target as HTMLInputElement;
    if (!el) return;
    if (el.id === 'menu-search-input') {
      this.searchQuery = el.value;
      this.render(this.store.getState());
      return;
    }
    if (el.id === 'animal-search-input') {
      this.suppressSliderRender = true;
      this.store.setAnimalSearchQuery(el.value);
      this.suppressSliderRender = false;
      const strip = document.getElementById('animal-palette-strip');
      if (strip) {
        strip.innerHTML = this.renderAnimalCardsHtml(this.store.getState());
      }
      const clearBtn = document.getElementById('btn-clear-animal-search');
      if (clearBtn) {
        clearBtn.style.display = el.value.trim() ? 'inline-flex' : 'none';
      }
      return;
    }
    if (el.id === 'music-volume') {
      this.sound.soundtrack.setVolume(Number(el.value) / 100);
      return;
    }
    if (el.id === 'pause-zoom-slider') {
      const zoom = Number(el.value) / 100;
      this.suppressSliderRender = true;
      this.store.setZoomAbsolute(zoom);
      this.suppressSliderRender = false;
      const readout = document.getElementById('pause-zoom-readout');
      if (readout) readout.textContent = `${Math.round(this.store.camera.zoom * 100)}%`;
    } else if (el.id === 'shop-price-slider') {
      const bId = el.dataset.id;
      const val = Number(el.value);
      const base = Number(el.dataset.basePrice || 6);
      this.suppressSliderRender = true;
      if (bId) this.store.setBuildingItemPrice(bId, val);
      this.suppressSliderRender = false;
      const readout = document.getElementById('shop-price-readout');
      if (readout) readout.textContent = `$${val}`;
      const badge = document.getElementById('shop-price-fairness');
      if (badge) {
        const fb = getShopPriceFeedback(val, base);
        badge.textContent = fb.label;
        badge.className = `zt-fairness-pill ${fb.tone}`;
      }
    } else if (el.id === 'admission-price-slider') {
      const val = Number(el.value);
      this.suppressSliderRender = true;
      this.store.setAdmissionPriceAbsolute(val);
      this.suppressSliderRender = false;
      const readout = document.getElementById('admission-price-readout');
      if (readout) readout.textContent = `$${val}`;
      const feedback = document.getElementById('admission-value-feedback');
      if (feedback) {
        const fb = getAdmissionFeedback(val, this.store.getState().metrics.zooRating);
        feedback.textContent = fb.label;
        feedback.className = `zt-fairness-note ${fb.tone}`;
      }
    }
  };

  private onImportFile = (): void => {
    const file = this.fileInput.files?.[0];
    this.fileInput.value = '';
    if (!file) return;
    file
      .text()
      .then((text) => {
        const parsed = parseSaveJson(text);
        this.showObjectivesModal = false;
        this.showPauseModal = false;
        this.showOverviewModal = false;
        this.confirmExitUnsaved = false;
        this.dismissedResultModal = false;
        this.store.restoreFromSave(parsed);
        this.sound.playPlace();
      })
      .catch(() => {
        this.store.notify('Could not import file — please choose a valid Zoo JSON save.', 'error');
      });
  };

  private closePauseModal(restoreSpeed = true): void {
    this.showPauseModal = false;
    this.confirmExitUnsaved = false;
    if (restoreSpeed && this.speedBeforePause !== null) {
      const prev = this.speedBeforePause;
      this.speedBeforePause = null;
      this.store.setSpeed(prev);
      return;
    }
    this.speedBeforePause = null;
    this.render(this.store.getState());
  }

  /** Brings the screen up to date with new markup, touching only what changed. */
  private paint(html: string): void {
    if (html === this.lastHtml) return;
    morphInto(this.root, html);
    this.lastHtml = html;
    const strip = document.getElementById('menu-search-strip');
    if (strip && this.searchShown !== this.searchQuery) strip.scrollLeft = 0;
    this.searchShown = this.searchQuery;
    // Bring a newly chosen tab or biome into view in its scrolling row
    const chosen = this.root.querySelectorAll<HTMLElement>('#scenery-biomes .active, #dock-drawer .zt-subtab.active');
    const now = [...chosen].map((el) => el.id).join();
    if (now !== this.chosenTabs) {
      this.chosenTabs = now;
      for (const el of chosen) {
        const row = el.parentElement!;
        row.scrollLeft = el.offsetLeft - row.offsetLeft - (row.clientWidth - el.offsetWidth) / 2;
      }
    }
  }

  private render(state: GameState): void {
    this.renderQueued = false;
    if (state.appView !== 'PLAYING') {
      this.canvas.classList.remove('tool-active');
      this.showPauseModal = false;
      this.showOverviewModal = false;
      this.showMessageList = false;
      this.confirmExitUnsaved = false;
      this.showObjectivesModal = false;
      this.speedBeforePause = null;
      this.editingEntityName = false;
      this.inspectorExpanded = false;
      this.lastInspectorKey = '';
      this.root.innerHTML = '';
      this.lastHtml = '';
      return;
    }

    const nextKey = inspectorTargetKey(state.inspector);
    if (nextKey !== this.lastInspectorKey) {
      this.lastInspectorKey = nextKey;
      this.editingEntityName = false;
      this.inspectorExpanded = false;
      if (state.inspector?.kind === 'animal') this.inspectorTab = 'status';
      else if (state.inspector?.kind === 'guest') this.inspectorTab = 'needs';
      else if (state.inspector?.kind === 'staff') this.inspectorTab = 'task';
      else if (state.inspector?.kind === 'exhibit') this.inspectorTab = this.openOnTab ?? 'overview';
      else this.inspectorTab = 'status';
      this.openOnTab = null;
    }

    if (this.searchDock && state.activeDock !== this.searchDock) this.searchDock = null;
    this.canvas.classList.toggle('tool-active', state.activeTool.kind !== 'pan');
    const autoShowModal = state.scenario.status !== 'active' && !this.dismissedResultModal;

    const modalHtml = state.confirmModal
      ? this.renderConfirmModal(state)
      : state.unlockPopup
        ? this.renderUnlockPopup(state)
        : this.showPauseModal
          ? this.renderPauseModal(state)
          : this.showOverviewModal
            ? this.renderOverviewModal(state)
            : this.showObjectivesModal || autoShowModal
              ? this.renderObjectivesModal(state)
              : '';

    this.paint(`
      ${this.renderTopBar(state)}
      ${this.renderMessageTicker(state)}
      ${this.renderMapControls(state)}
      <div class="zt-bottom-zone">
        ${this.renderOverlapPicker(state)}
        ${this.renderInspector(state)}
        ${this.renderActiveToolOrConfirmPill(state)}
        ${this.renderGuide(state)}
        ${this.renderBottomDock(state)}
      </div>
      ${modalHtml}
    `);

    const nextConfirmKey =
      state.confirmModal?.kind === 'name_exhibit'
        ? `name:${state.confirmModal.exhibitId}`
        : state.confirmModal?.kind ?? '';
    if (nextConfirmKey !== this.lastConfirmModalKey) {
      this.lastConfirmModalKey = nextConfirmKey;
      if (state.confirmModal?.kind === 'name_exhibit') {
        window.setTimeout(() => {
          const inp = document.getElementById('confirm-exhibit-name-input') as HTMLInputElement | null;
          inp?.focus();
          inp?.select();
        }, 0);
      }
    }
  }

  private renderParchmentAdvisorCard(tips: readonly string[], heading = 'Zookeeper Recommendations'): string {
    return `
      <div class="zt-parchment-advisor" id="zookeeper-parchment-card">
        <div class="zt-parchment-portrait" aria-hidden="true">
          ${ZOOKEEPER_PORTRAIT_SVG}
        </div>
        <div class="zt-parchment-content">
          <div class="zt-parchment-heading">${escapeHtml(heading)}</div>
          <ul class="zt-parchment-list">
            ${tips
              .map(
                (t) =>
                  `<li class="${t.includes('loves this habitat') ? 'good' : ''}">${escapeHtml(t)}</li>`,
              )
              .join('')}
          </ul>
        </div>
      </div>
    `;
  }

  private renderMessageTicker(state: GameState): string {
    const latest = state.messages[0] ?? null;
    const activeBanner = state.bannerMessage;
    const displayText = activeBanner?.text ?? latest?.text ?? 'Zoo Park News — Tap for message log';
    const displayTone = activeBanner?.tone ?? latest?.tone ?? 'info';
    const count = state.messages.length;
    const alertBadge =
      state.unreadAlertCount > 0
        ? `<span class="zt-ticker-alert-pip">${state.unreadAlertCount}</span>`
        : '';

    const listHtml = this.showMessageList
      ? `
        <section class="zt-message-list-panel" id="zt-message-list-panel" aria-label="Zoo Message Log">
          <div class="zt-message-list-head">
            <span class="zt-pill-header">Park Messages (${count})</span>
            <div class="zt-message-list-actions">
              ${count > 0 ? `<button type="button" id="btn-clear-messages" class="zt-mini-btn secondary" data-action="clear-messages">Clear</button>` : ''}
              <button type="button" id="btn-close-messages" class="zt-mini-btn" data-action="close-message-list">Close</button>
            </div>
          </div>
          <div class="zt-message-list-scroll">
            ${
              count > 0
                ? state.messages
                    .map((msg) => {
                      const canJump = Boolean(msg.target && msg.target.kind !== 'tile');
                      const jumpKind = msg.target?.kind ?? '';
                      const jumpId =
                        msg.target?.kind === 'animal'
                          ? msg.target.animalId
                          : msg.target?.kind === 'exhibit'
                            ? msg.target.exhibitId
                            : msg.target?.kind === 'staff'
                              ? msg.target.staffId
                              : '';
                      return `
                        <div class="zt-msg-item ${msg.tone}">
                          <span class="zt-msg-dot ${msg.tone}"></span>
                          <span class="zt-msg-body">
                            <span class="zt-msg-text">${escapeHtml(msg.text)}</span>
                            <span class="zt-msg-meta">${escapeHtml(msg.date)}</span>
                          </span>
                          ${
                            canJump
                              ? `<button type="button" class="zt-msg-jump-btn" data-action="jump-message-target" data-kind="${jumpKind}" data-id="${jumpId}">View</button>`
                              : ''
                          }
                        </div>
                      `;
                    })
                    .join('')
                : `<div class="zt-msg-empty">No park messages yet. Births, research unlocks, and alerts appear here.</div>`
            }
          </div>
        </section>
      `
      : '';

    return `
      <div class="zt-ticker-wrap">
        <div class="zt-ticker-row">
        ${this.renderCalendar(state)}
        <button
          type="button"
          id="zt-message-ticker"
          class="zt-message-ticker ${displayTone} ${this.showMessageList ? 'open' : ''}"
          data-action="toggle-message-list"
          aria-expanded="${this.showMessageList ? 'true' : 'false'}"
          aria-label="Park Message Ticker"
        >
          <span class="zt-ticker-dot ${displayTone}"></span>
          <span class="zt-ticker-text">${escapeHtml(displayText)}</span>
          <span class="zt-ticker-right">
            ${alertBadge}
            <span class="zt-ticker-count">${count}</span>
            <span class="zt-ticker-caret">${this.showMessageList ? '▴' : '▾'}</span>
          </span>
        </button>
        </div>
        ${listHtml}
      </div>
    `;
  }

  private renderUnlockPopup(state: GameState): string {
    const u = state.unlockPopup;
    if (!u) return '';
    const isCons = u.group === 'conservation';
    return `
      <div class="zt-modal-backdrop" data-action="dismiss-unlock-backdrop">
        <div class="zt-modal zt-unlock-modal ${isCons ? 'conservation' : 'research'}" id="unlock-popup-modal" role="dialog" aria-modal="true" aria-label="Program Unlock Announcement">
          <div class="zt-modal-head">
            <span class="zt-pill-header">${isCons ? 'Conservation Milestone' : 'Research Breakthrough'}</span>
            <button type="button" class="zt-inspector-close" data-action="dismiss-unlock-popup" aria-label="Close Unlock Popup">${ICONS.close}</button>
          </div>
          <div class="zt-parchment-unlock-card">
            <div class="zt-unlock-category">${escapeHtml(u.categoryLabel)}</div>
            <h3>${escapeHtml(u.title)}</h3>
            <p>${escapeHtml(u.description)}</p>
            <div class="zt-unlock-badge-row">
              <span class="zt-unlock-pill">${escapeHtml(u.bonusTag)}</span>
              ${u.cashGrant ? `<span class="zt-unlock-pill grant">+$${u.cashGrant.toLocaleString()} Grant</span>` : ''}
            </div>
          </div>
          <div class="zt-btn-row" style="margin-top:12px;">
            <button type="button" id="btn-dismiss-unlock" class="zt-action-btn" data-action="dismiss-unlock-popup">Awesome!</button>
          </div>
        </div>
      </div>
    `;
  }

  private renderConfirmModal(state: GameState): string {
    const m = state.confirmModal;
    if (!m) return '';

    if (m.kind === 'name_exhibit') {
      const gateNote = m.isTank
        ? 'A ladder and dock were added automatically. Give your new marine tank a name:'
        : 'An arched Exhibit Gate was placed automatically. Name your new exhibit (try "Xanadu"!):';
      return `
        <div class="zt-modal-backdrop" data-action="close-confirm-backdrop">
          <div class="zt-modal zt-confirm-modal" id="confirm-modal" role="dialog" aria-modal="true" aria-label="Name New Exhibit">
            <div class="zt-modal-head">
              <h2>${m.isTank ? 'New Marine Tank!' : this.store.exhibits.find((e) => e.id === m.exhibitId)?.isAviary ? 'New Aviary!' : 'New Exhibit Completed!'}</h2>
              <button type="button" class="zt-inspector-close" data-action="confirm-modal-cancel" aria-label="Keep Default Name">${ICONS.close}</button>
            </div>
            <p class="zt-modal-desc">${gateNote}</p>
            <div class="zt-form-group">
              <label class="zt-form-label" for="confirm-exhibit-name-input">Exhibit Name</label>
              <input
                type="text"
                id="confirm-exhibit-name-input"
                class="zt-text-input"
                value="${escapeHtml(m.defaultName)}"
                maxlength="32"
                autocomplete="off"
              />
            </div>
            <div class="zt-btn-row">
              <button type="button" id="btn-confirm-modal-ok" class="zt-action-btn" data-action="confirm-modal-ok">Save Name</button>
              <button type="button" id="btn-confirm-modal-cancel" class="zt-action-btn secondary" data-action="confirm-modal-cancel">Keep Default</button>
            </div>
          </div>
        </div>
      `;
    }

    if (m.kind === 'bad_company') {
      const cfg = ANIMAL_CATALOG[m.speciesId];
      return `
        <div class="zt-modal-backdrop" data-action="close-confirm-backdrop">
          <div class="zt-modal zt-confirm-modal danger" id="confirm-modal" role="dialog" aria-modal="true" aria-label="They would not get along">
            <div class="zt-modal-head">
              <h2>They would not get along</h2>
              <button type="button" class="zt-inspector-close" data-action="confirm-modal-cancel" aria-label="Cancel">${ICONS.close}</button>
            </div>
            <div class="zt-status-banner failed">${escapeHtml(m.why)}</div>
            <p class="zt-modal-desc">In ${escapeHtml(m.exhibitName)}, all of them would be stressed and unhappy. The ${escapeHtml(cfg?.name ?? 'animal')} needs a home of its own${cfg && cfg.compatibleWith.length > 0 ? ', or one marked “Gets along”' : ''}.</p>
            <div class="zt-btn-row">
              <button type="button" id="btn-confirm-modal-cancel" class="zt-action-btn" data-action="confirm-modal-cancel">Choose another home</button>
              <button type="button" id="btn-confirm-modal-ok" class="zt-action-btn danger" data-action="confirm-modal-ok">Put it here anyway</button>
            </div>
          </div>
        </div>
      `;
    }

    if (m.kind === 'merge_exhibits') {
      const both = [m.exhibitAId, m.exhibitBId].flatMap((id) => kindsIn({ id }, this.store.animals));
      const trouble = clashesAmong(both)[0];
      return `
        <div class="zt-modal-backdrop" data-action="close-confirm-backdrop">
          <div class="zt-modal zt-confirm-modal" id="confirm-modal" role="dialog" aria-modal="true" aria-label="Merge Exhibits">
            <div class="zt-modal-head">
              <h2>Merge Exhibits?</h2>
              <button type="button" class="zt-inspector-close" data-action="confirm-modal-cancel" aria-label="Cancel">${ICONS.close}</button>
            </div>
            <p class="zt-modal-desc">
              Merge <strong>${escapeHtml(m.exhibitAName)}</strong> with <strong>${escapeHtml(m.exhibitBName)}</strong>?
              Removing this shared fence will combine both enclosures into a single exhibit.
            </p>
            ${trouble ? `<div class="zt-company-line bad"><b>✕</b><span>${escapeHtml(trouble.why)}</span></div>` : ''}
            <div class="zt-btn-row">
              <button type="button" id="btn-confirm-modal-ok" class="zt-action-btn" data-action="confirm-modal-ok">Merge Exhibits</button>
              <button type="button" id="btn-confirm-modal-cancel" class="zt-action-btn secondary" data-action="confirm-modal-cancel">Cancel</button>
            </div>
          </div>
        </div>
      `;
    }

    if (m.kind === 'buy_land') {
      return `
        <div class="zt-modal-backdrop" data-action="close-confirm-backdrop">
          <div class="zt-modal zt-confirm-modal" id="confirm-modal" role="dialog" aria-modal="true" aria-label="Buy land">
            <div class="zt-modal-head">
              <h2>Buy land</h2>
              <button type="button" class="zt-inspector-close" data-action="confirm-modal-cancel" aria-label="Cancel">${ICONS.close}</button>
            </div>
            <p class="zt-modal-desc">Your zoo grows from ${this.store.map.width}×${this.store.map.height} to <strong>${m.width}×${m.height}</strong> tiles${state.economy.unlimitedCash ? '' : ` for <strong>$${m.cost.toLocaleString()}</strong>`}. Everything you have built stays as it is. This can't be undone.</p>
            <div class="zt-btn-row">
              <button type="button" id="btn-confirm-modal-ok" class="zt-action-btn" data-action="confirm-modal-ok">Buy land</button>
              <button type="button" id="btn-confirm-modal-cancel" class="zt-action-btn secondary" data-action="confirm-modal-cancel">Not now</button>
            </div>
          </div>
        </div>
      `;
    }

    return `
      <div class="zt-modal-backdrop" data-action="close-confirm-backdrop">
        <div class="zt-modal zt-confirm-modal danger" id="confirm-modal" role="dialog" aria-modal="true" aria-label="Escape Warning">
          <div class="zt-modal-head">
            <h2>Escape Warning!</h2>
            <button type="button" class="zt-inspector-close" data-action="confirm-modal-cancel" aria-label="Cancel">${ICONS.close}</button>
          </div>
          <div class="zt-status-banner failed">
            Breaching ${escapeHtml(m.exhibitNames.join(', '))} will allow ${m.animalCount} animal${m.animalCount === 1 ? '' : 's'} to escape!
          </div>
          <p class="zt-modal-desc">
            Are you sure you want to remove this fence segment while animals are inside?
          </p>
          <div class="zt-btn-row">
            <button type="button" id="btn-confirm-modal-ok" class="zt-action-btn danger" data-action="confirm-modal-ok">Remove Anyway</button>
            <button type="button" id="btn-confirm-modal-cancel" class="zt-action-btn secondary" data-action="confirm-modal-cancel">Keep Fence</button>
          </div>
        </div>
      </div>
    `;
  }

  /** The single most useful thing to do next, or null when the zoo is in good shape. */
  private nextStep(state: GameState): { text: string; button: string; step: string; id?: string } | null {
    const { exhibits, animals, staff, buildings } = this.store;
    if (exhibits.length === 0) return { text: 'Fence in a home for your first animals.', button: 'Fences', step: 'fences' };
    if (animals.length === 0) return { text: 'Your exhibit is ready. Choose who moves in.', button: 'Animals', step: 'animals' };
    if (!staff.some((s) => s.role !== 'maintenance' && s.role !== 'tour_guide')) {
      return { text: 'Animals need feeding. Hire a zookeeper.', button: 'Staff', step: 'staff' };
    }
    if (!buildings.some((b) => b.buildingId === 'restroom')) {
      return { text: 'Guests will need a restroom near the path.', button: 'Buildings', step: 'buildings' };
    }
    if (state.metrics.guestCount >= 15 && !staff.some((s) => s.role === 'maintenance')) {
      return { text: 'Litter is piling up. Hire a maintenance worker.', button: 'Staff', step: 'staff' };
    }
    const stations = buildings.filter((b) => b.buildingId === STATION);
    const cut = stations.length > 1 && stations.find((b) => this.stationTrouble(b.id));
    if (cut) {
      const path = this.stationTrouble(cut.id)!.kind === 'path';
      return { text: `Monorail ${this.store.stationName(cut.id)} ${path ? 'has no path to its door' : 'is not on the line'}, so guests can't ride from there.`, button: path ? 'Fix it' : 'See why', step: 'station', id: cut.id };
    }
    const quarrel = exhibits.find((e) => clashesIn(e, animals).length > 0);
    if (quarrel) return { text: `${quarrel.name}: ${clashesIn(quarrel, animals)[0].why}`, button: 'Part them', step: 'herd', id: quarrel.id };
    const crowded = exhibits.find((e) => herdsIn(e, animals)[0]?.extra >= 2);
    if (crowded) return { text: `${crowded.name} is too crowded. Other zoos would take some.`, button: 'Sell extras', step: 'herd', id: crowded.id };
    const poor = exhibits.filter((e) => e.animalIds.length > 0).sort((a, b) => a.overallSuitability - b.overallSuitability)[0];
    if (poor && poor.overallSuitability < 60) {
      return { text: `${poor.name} doesn't suit its animals yet.`, button: 'See why', step: 'exhibit', id: poor.id };
    }
    return null;
  }

  private renderGuide(state: GameState): string {
    if (this.guideHidden || state.activeDock || state.inspector || state.pendingPlacement || state.activeTool.kind !== 'pan') return '';
    const next = this.nextStep(state);
    if (!next) return '';
    return `
      <div class="zt-guide" id="zt-guide" role="status">
        <span class="zt-guide-text">${escapeHtml(next.text)}</span>
        <button type="button" id="btn-guide-go" class="zt-guide-go" data-action="guide-go" data-step="${next.step}" data-id="${next.id ?? ''}">${next.button}</button>
        <button type="button" id="btn-guide-hide" class="zt-guide-hide" data-action="guide-hide" aria-label="Hide suggestions">${ICONS.close}</button>
      </div>
    `;
  }

  private renderCalendar(state: GameState): string {
    const { year, month, day } = state.date;
    const sc = state.scenario;
    const left = sc.monthLimit !== null && sc.status === 'active' ? sc.monthLimit - sc.elapsedMonths : null;
    return `
      <div class="zt-calendar ${left !== null && left <= 2 ? 'late' : ''}" id="hud-calendar">
        <span>${MONTH_NAMES[month - 1]} ${day}, Yr ${year}</span>
        ${left !== null ? `<small>${left} month${left === 1 ? '' : 's'} left</small>` : ''}
        <div class="zt-calendar-bar"><i style="width:${Math.round((day / 30) * 100)}%"></i></div>
      </div>
    `;
  }

  /** Topping up the funds, in free play only. */
  private renderFunding(state: GameState, idPrefix: string): string {
    if (!this.store.canAddFunds()) return '';
    const free = state.economy.unlimitedCash;
    return `
      <div class="zt-overview-card zt-funding" id="${idPrefix}-funding">
        <div class="zt-price-control-head"><span><strong>Add funds</strong></span><span class="zt-badge">Free play</span></div>
        ${
          free
            ? ''
            : `<div class="zt-funding-row">${[10000, 50000, 250000, 1000000]
                .map((n) => `<button type="button" id="${idPrefix}-fund-${n}" class="zt-action-btn" data-action="add-funds" data-amount="${n}">+$${n >= 1000000 ? `${n / 1000000}M` : `${n / 1000}k`}</button>`)
                .join('')}</div>`
        }
        <div class="zt-toggle-row">
          <div class="zt-toggle-copy"><strong>Unlimited money</strong><span>Build freely. Switch it off at any time</span></div>
          <button type="button" id="${idPrefix}-unlimited" role="switch" aria-checked="${free}" aria-label="Unlimited money" class="zt-switch ${free ? 'on' : ''}" data-action="toggle-unlimited-cash"><span class="zt-switch-knob"></span></button>
        </div>
      </div>
    `;
  }

  private renderTopBar(state: GameState): string {
    const compactMobile = typeof window !== 'undefined' && window.innerWidth <= 440;
    const cash = state.economy.cash;
    const cashText = state.economy.unlimitedCash
      ? '∞'
      : compactMobile
        ? Math.abs(cash) >= 1000000
          ? `${(cash / 1000000).toFixed(1)}M`
          : Math.abs(cash) >= 100000
          ? `${Math.round(cash / 1000)}k`
          : cash.toLocaleString()
        : `$${cash.toLocaleString()}`;

    return `
      <header class="zt-topbar" aria-label="Zoo Status Bar">
        <div class="zt-stats-group">
          <button type="button" class="zt-stat-pill cash clickable ${this.showOverviewModal && this.overviewTab === 'finances' ? 'active' : ''}" id="hud-cash" data-action="open-overview" data-tab="finances" title="Open Zoo Finances">
            <span class="icon-gold">${CLASSIC_STAT_ICONS.coin}</span>
            <span>${cashText}</span>
          </button>
          <button type="button" class="zt-stat-pill clickable ${this.showOverviewModal && this.overviewTab === 'awards' ? 'active' : ''}" id="hud-rating" data-action="open-overview" data-tab="awards" title="Open Zoo Rating & Awards">
            <span class="icon-gold">${ICONS.star}</span>
            <span>${state.metrics.zooRating}%</span>
          </button>
          <button type="button" class="zt-stat-pill clickable ${this.showOverviewModal && this.overviewTab === 'directory' ? 'active' : ''}" id="hud-guests" data-action="open-overview" data-tab="directory" title="Open Zoo Directory">
            <span class="icon-mint">${ICONS.guests}</span>
            <span>${state.metrics.guestCount}</span>
          </button>
        </div>

        <div class="zt-top-actions">
          <button
            type="button"
            id="btn-objectives"
            class="zt-top-btn ${this.showObjectivesModal ? 'active' : ''}"
            data-action="toggle-objectives"
            aria-label="Scenario Objectives"
            title="Scenario Objectives"
          >
            ${CLASSIC_STAT_ICONS.trophy}
            <span class="btn-text">Goals</span>
          </button>

          <div class="zt-speed-cluster" role="group" aria-label="Simulation Speed">
            <button type="button" id="btn-speed-0" class="zt-speed-btn ${state.speed === 0 ? 'active' : ''}" data-action="set-speed" data-speed="0" aria-label="Pause">${ICONS.pause}</button>
            <button type="button" id="btn-speed-1" class="zt-speed-btn ${state.speed === 1 ? 'active' : ''}" data-action="set-speed" data-speed="1" aria-label="Normal Speed">${speedArrows(1)}</button>
            <button type="button" id="btn-speed-2" class="zt-speed-btn ${state.speed === 2 ? 'active' : ''}" data-action="set-speed" data-speed="2" aria-label="Fast Speed">${speedArrows(2)}</button>
            <button type="button" id="btn-speed-4" class="zt-speed-btn ${state.speed === 4 ? 'active' : ''}" data-action="set-speed" data-speed="4" aria-label="Fastest Speed">${speedArrows(3)}</button>
          </div>

          <button
            type="button"
            id="btn-pause-menu"
            class="zt-top-btn ${this.showPauseModal ? 'active' : ''}"
            data-action="toggle-pause-menu"
            aria-label="Menu and Settings"
            title="Menu & Settings"
          >
            ${ICONS.settings}
          </button>
        </div>
      </header>
    `;
  }

  private renderMapControls(state: GameState): string {
    return `
      <aside class="zt-map-controls" aria-label="Map Controls">
        <button type="button" id="btn-zoom-in" class="zt-map-btn" data-action="zoom-in" aria-label="Zoom In" title="Zoom In">${ICONS.plus}</button>
        <button type="button" id="btn-zoom-out" class="zt-map-btn" data-action="zoom-out" aria-label="Zoom Out" title="Zoom Out">${ICONS.minus}</button>
        <button type="button" id="btn-map-tools" class="zt-map-btn ${this.mapToolsOpen ? 'active' : ''}" data-action="toggle-map-tools" aria-expanded="${this.mapToolsOpen}" aria-label="More View Tools" title="More View Tools">${this.mapToolsOpen ? ICONS.close : ICONS.compass}</button>
        ${state.undoCount > 0 && (state.activeDock || state.activeTool.kind !== 'pan' || state.inspector?.kind === 'fence') ? `<button type="button" id="btn-undo" class="zt-map-btn" data-action="undo" aria-label="Undo last building step" title="Undo">${ICONS.undo}</button>` : ''}
        ${this.mapToolsOpen ? `
        <button type="button" id="btn-rotate-ccw" class="zt-map-btn" data-action="rotate-ccw" aria-label="Rotate Map Left" title="Rotate Map Left (Q)">${ICONS.rotateLeft}</button>
        <button type="button" id="btn-rotate-cw" class="zt-map-btn" data-action="rotate-cw" aria-label="Rotate Map Right" title="Rotate Map Right (E)">${ICONS.rotateRight}</button>
        <button type="button" id="btn-minimap-toggle" class="zt-map-btn ${state.showMiniMap ? 'active' : ''}" data-action="toggle-minimap" aria-label="Toggle Mini-Map" title="Toggle Mini-Map">${ICONS.map}</button>
        <button type="button" id="btn-grid-toggle" class="zt-map-btn ${state.showGrid ? 'active' : ''}" data-action="toggle-grid" aria-label="Toggle Grid" title="Toggle Grid">${ICONS.grid}</button>
        <button type="button" id="btn-center-home" class="zt-map-btn" data-action="center-home" aria-label="Center on Zoo Entrance" title="Center on Zoo Entrance">${ICONS.home}</button>` : ''}
      </aside>
    `;
  }

  private renderEnclosurePresetButtons(
    current: EnclosurePreset,
    includeModes = true,
    idPrefix = 'preset',
  ): string {
    const presets: readonly EnclosurePreset[] = includeModes
      ? ['single', 6, 8, 10, 12, 14, 'drag']
      : [6, 8, 10, 12, 14];
    return `
      <div class="zt-preset-group" role="group" aria-label="Fence Mode & Size">
        ${presets
          .map((sz) => {
            const label = sz === 'single' ? 'Single' : sz === 'drag' ? 'Drag' : `${sz}×${sz}`;
            const active = current === sz;
            return `<button type="button" id="${idPrefix}-${sz}" class="zt-preset-btn ${active ? 'active' : ''}" data-action="set-enclosure-preset" data-preset="${sz}">${label}</button>`;
          })
          .join('')}
      </div>
    `;
  }

  /** Height − Tall + for walls that are about to be built. */
  private renderHeightStepper(state: GameState, fenceId: FenceId, idPrefix: string): string {
    const cfg = FENCE_CATALOG[fenceId];
    if (!cfg || cfg.isGate) return '';
    const isTank = Boolean(cfg.isTankWall);
    const level = isTank ? state.tankHeight : state.fenceHeight;
    const max = isTank ? MAX_TANK_HEIGHT : MAX_FENCE_HEIGHT;
    let note: string;
    if (isTank) {
      const marine = ALL_ANIMALS.filter((a) => a.requiresTank);
      const fits = marine.filter((a) => (a.minWaterDepth ?? 1) <= level).length;
      note = `Deep enough for ${fits} of ${marine.length} marine species`;
    } else {
      note = cfg.isAviary ? 'The dome on top adds a little more' : this.fenceHeightNote(fenceHeightPx(cfg.heightPx, { h: level }));
    }
    return this.renderStepperRow({
      idPrefix,
      caption: isTank ? 'Tank height' : 'Fence height',
      value: isTank ? `${level}` : fenceHeightInfo(level).name,
      note,
      down: level > 1 ? `data-action="build-height" data-tank="${isTank ? 1 : 0}" data-level="${level - 1}"` : null,
      up: level < max ? `data-action="build-height" data-tank="${isTank ? 1 : 0}" data-level="${level + 1}"` : null,
    });
  }

  private fenceHeightNote(px: number): string {
    if (px < 14) return 'Unhappy goats, wolves and antelope can clear this';
    if (px < 18) return 'Unhappy kangaroos and cats can clear this';
    if (px < 22) return 'Unhappy big cats and apes can climb this';
    if (px < 25) return 'Holds everything but raptors';
    return 'Holds every climber and jumper';
  }

  private renderStepperRow(o: {
    idPrefix: string;
    caption: string;
    value: string;
    note: string;
    down: string | null;
    up: string | null;
    upNote?: string;
  }): string {
    return `
      <div class="zt-height-row">
        <div class="zt-height-text">
          <strong>${o.caption}</strong>
          <span>${o.note}</span>
        </div>
        <div class="zt-height-stepper" role="group" aria-label="${o.caption}">
          <button type="button" id="${o.idPrefix}-down" ${o.down ?? 'disabled'} aria-label="Lower">−</button>
          <output>${o.value}${o.upNote ? `<small>${o.upNote}</small>` : ''}</output>
          <button type="button" id="${o.idPrefix}-up" ${o.up ?? 'disabled'} aria-label="Higher">+</button>
        </div>
      </div>
    `;
  }

  private renderBiomePills(chosen: BiomeId | 'all', withAll: boolean): string {
    const packs = this.store.getState().enabledPacks;
    const shown = BIOMES.filter((b) => packs[b.pack] && (!withAll || b.id !== 'Marine'));
    return `
      <div class="zt-biome-pills zt-biome-row" id="scenery-biomes" role="group" aria-label="Biome">
        ${withAll ? `<button type="button" id="sbiome-all" class="zt-biome-pill ${chosen === 'all' ? 'active' : ''}" data-action="set-scenery-biome" data-biome="all">All</button>` : ''}
        ${shown
          .map((b) => `<button type="button" id="sbiome-${b.id}" class="zt-biome-pill ${chosen === b.id ? 'active' : ''}" data-action="set-scenery-biome" data-biome="${b.id}"><i style="background:${b.color}"></i>${b.id}</button>`)
          .join('')}
      </div>
    `;
  }

  /** A heading and its cards, small items first. */
  /** Tank items under their headings, small ones first. */
  private reefGroups(items: readonly (typeof ALL_SCENERY)[number][]): { label: string; items: (typeof ALL_SCENERY)[number][] }[] {
    const area = (s: (typeof ALL_SCENERY)[number]) => (s.footprint ? s.footprint[0] * s.footprint[1] : 1);
    return REEF_GROUPS.map((label) => ({ label, items: items.filter((s) => reefGroup(s.id) === label).sort((a, b) => area(a) - area(b) || a.cost - b.cost) }));
  }

  private renderSceneryGroup(label: string, items: (typeof ALL_SCENERY)[number][]): string {
    if (items.length === 0) return '';
    const size = (s: (typeof items)[number]) => (s.footprint ? s.footprint[0] * s.footprint[1] : 1);
    const cards = [...items]
      .sort((a, b) => size(a) - size(b) || a.cost - b.cost)
      .map((s) => this.sceneryCard(s))
      .join('');
    return `<div class="zt-strip-label" role="presentation"><span>${label}</span><b>${items.length}</b></div>${cards}`;
  }

  private renderExhibitStars(ex: ExhibitInfo): string {
    const goals = exhibitGoals(ex, this.store.animals);
    const got = goals.filter((g) => g.done).length;
    return `
      <div class="zt-star-card" id="exhibit-stars">
        <div class="zt-star-head">
          <strong>${got >= 5 ? 'A world-class exhibit' : got >= 3 ? 'A fine exhibit' : got >= 1 ? 'Off to a good start' : 'Room to grow'}</strong>
          <span class="zt-star-row" aria-label="${got} of 5 stars">${goals.map((_, i) => `<i class="${i < got ? 'on' : ''}">★</i>`).join('')}</span>
        </div>
        <ul>
          ${goals.map((g) => `<li class="${g.done ? 'done' : ''}"><b>${g.done ? '✓' : '○'}</b><span>${g.title}</span><em>${escapeHtml(g.detail)}</em></li>`).join('')}
        </ul>
        <p>More stars, more excited guests and bigger donations.</p>
      </div>
    `;
  }

  private renderExhibitItems(ex: ExhibitInfo): string {
    const here = this.store.scenery.filter((s) => ex.tileKeys.has(`${s.x},${s.y}`));
    const fixed = here.filter((s) => !['foliage', 'rock'].includes(SCENERY_CATALOG[s.sceneryId]?.kind ?? 'foliage'));
    const green = new Map<string, number>();
    for (const s of here) if (!fixed.includes(s)) green.set(s.sceneryId, (green.get(s.sceneryId) ?? 0) + 1);
    const species = mainSpecies(ex, this.store.animals);
    const home = species ? biomeOfAnimal(ANIMAL_CATALOG[species]) : null;
    const plan = species ? this.store.landscapePlan(ex.id) : null;
    const packs = this.store.getState().enabledPacks;
    const furnish = species
      ? plan && (plan.items.length > 0 || plan.terrain.length > 0)
        ? `
          <button type="button" id="btn-furnish" class="zt-action-btn" data-action="furnish" data-id="${ex.id}">
            Furnish for ${kindsIn(ex, this.store.animals).length > 1 ? 'everyone' : escapeHtml(speciesName(species))} ($${plan.cost.toLocaleString()})
          </button>
          <p class="zt-care-note">Lays the right ground and adds what's missing: ${plan.items.length} item${plan.items.length === 1 ? '' : 's'}, ${plan.terrain.length} tiles. Nothing of yours is removed.</p>
        `
        : `<p class="zt-care-note">${kindsIn(ex, this.store.animals).length > 1 ? 'Everything they need' : `Everything ${escapeHtml(speciesName(species))} needs`} is here.</p>`
      : ex.isTank
        ? ''
        : `
          <p class="zt-care-note">Empty for now. Pick a habitat to lay it out in one go:</p>
          <div class="zt-habitat-row">
            ${HABITATS.filter((h) => packs[h.pack])
              .map((h) => {
                const cost = this.store.landscapePlan(ex.id, h.species)?.cost ?? 0;
                return `<button type="button" id="furnish-${h.species}" class="zt-mini-btn secondary" data-action="furnish" data-id="${ex.id}" data-species="${h.species}">${h.name}<small>$${cost.toLocaleString()}</small></button>`;
              })
              .join('')}
          </div>
        `;
    return `
      ${furnish}
      <div class="zt-item-list">
        ${
          fixed.length > 0
            ? fixed
                .map((s) => {
                  const cfg = SCENERY_CATALOG[s.sceneryId];
                  return `
                    <div class="zt-item-row" id="row-${s.id}">
                      <button type="button" class="zt-item-name" data-action="inspect-item" data-id="${s.id}">
                        <img src="${this.sprites.getSceneryThumbUrl(s.sceneryId)}" alt="" />
                        <span>${escapeHtml(cfg.shortName)}<small>${itemEffect(cfg)}</small></span>
                      </button>
                      ${s.small ? '' : `<button type="button" id="turn-${s.id}" class="zt-item-btn" data-action="turn-item" data-id="${s.id}" aria-label="Turn ${escapeHtml(cfg.shortName)}">${ICONS.rotateRight}</button>`}
                      <button type="button" class="zt-item-btn" data-action="move-item" data-id="${s.id}">Move</button>
                    </div>
                  `;
                })
                .join('')
            : '<p class="zt-care-note">No shelters, toys or care items yet.</p>'
        }
      </div>
      ${
        green.size > 0
          ? `<p class="zt-care-note"><strong>Plants and rocks:</strong> ${[...green].map(([id, n]) => `${n} ${escapeHtml(SCENERY_CATALOG[id]?.shortName ?? id)}`).join(', ')}</p>`
          : ''
      }
      <div class="zt-habitat-row">
        ${(ex.isTank
          ? ([['tanks', '+ Tank props']] as const)
          : ([...(ex.isAviary ? ([['aviaries', '+ Perches and nests']] as const) : []), ['biomes', home ? `All ${home} items` : 'Items by biome'], ['shelters', '+ Shelter'], ['toys', '+ Toy'], ['care', '+ Care'], ['foliage', '+ Plants'], ['rocks', '+ Rocks']] as const)
        )
          .map(([tab, label]) => `<button type="button" id="add-${tab}" class="zt-mini-btn secondary" data-action="add-to-exhibit" data-tab="${tab}"${home ? ` data-biome="${home}"` : ''}>${label}</button>`)
          .join('')}
      </div>
    `;
  }

  private renderExhibitCare(ex: ExhibitInfo): string {
    const row = (key: 'diet' | 'enrichment' | 'breeding', title: string, levels: readonly { name: string; note: string }[]) => `
      <div class="zt-care-row">
        <div class="zt-height-text"><strong>${title}</strong><span>${levels[ex.care[key]].note}</span></div>
        <div class="zt-care-seg" role="group" aria-label="${title}">
          ${levels.map((l, i) => `<button type="button" id="care-${key}-${i}" class="zt-seg-btn ${ex.care[key] === i ? 'active' : ''}" data-action="set-care" data-id="${ex.id}" data-key="${key}" data-level="${i}">${l.name}</button>`).join('')}
        </div>
      </div>
    `;
    const n = ex.animalIds.length;
    const perks = (Object.keys(PERK_INFO) as (keyof typeof PERK_INFO)[]).filter((p) => ex.perks[p]);
    return `
      <div class="zt-care-total">Programme for ${n} animal${n === 1 ? '' : 's'} <strong>$${careCost(ex.care, n).toLocaleString()} a month</strong></div>
      ${row('diet', 'Diet', DIETS)}
      ${row('enrichment', 'Play programme', ENRICHMENT)}
      ${row('breeding', 'Breeding', BREEDING)}
      <div class="zt-care-row">
        <div class="zt-height-text"><strong>Keeper talks</strong><span>Guests enjoy the visit more and give more ($110 a month)</span></div>
        <div class="zt-care-seg"><button type="button" id="care-talks" class="zt-seg-btn ${ex.care.talks ? 'active' : ''}" data-action="toggle-talks" data-id="${ex.id}" aria-pressed="${ex.care.talks}">${ex.care.talks ? 'On' : 'Off'}</button></div>
      </div>
      ${
        perks.length > 0
          ? `<ul class="zt-perk-list">${perks.map((p) => `<li><strong>${PERK_INFO[p].name}:</strong> ${PERK_INFO[p].effect}</li>`).join('')}</ul>`
          : ex.isTank
            ? ''
            : '<p class="zt-care-note">Feeders, troughs, shade, wallows, keeper huts and signs are under Exhibits, Care.</p>'
      }
    `;
  }

  /** Panel for a shelter, toy, care item or tank prop. */
  private renderItemInspector(itemId: string, sheetCls: string, handleHtml: string): string {
    const s = this.store.scenery.find((x) => x.id === itemId);
    const cfg = s && SCENERY_CATALOG[s.sceneryId];
    if (!s || !cfg) return '';
    const ex = this.store.exhibits.find((e) => e.tileKeys.has(`${s.x},${s.y}`));
    const inside = this.store.animals.filter((a) => a.insideOf === s.id);
    return `
      <section class="${sheetCls}" id="entity-inspector" aria-label="Exhibit Item">
        ${handleHtml}
        <div class="zt-inspector-head">
          <div class="zt-inspector-title">
            <span class="zt-portrait-medallion"><img src="${this.sprites.getSceneryThumbUrl(s.sceneryId)}" alt="" /></span>
            <div class="zt-inspector-name-block">
              <span class="zt-inspector-name-text">${escapeHtml(cfg.name)}</span>
              <span class="zt-inspector-sub">${itemEffect(cfg)}${ex ? ` · ${escapeHtml(ex.name)}` : ''}</span>
            </div>
          </div>
          <button type="button" class="zt-inspector-close" data-action="close-inspector" aria-label="Close Inspector">${ICONS.close}</button>
        </div>
        <div class="zt-sheet-body">
          <div class="zt-inspector-tip">${escapeHtml(cfg.description)}</div>
          ${
            cfg.kind === 'shelter' && cfg.capacity
              ? inside.length > 0
                ? `<div class="zt-habitat-row"><span class="zt-care-note">Asleep inside:</span>${inside.map((a) => `<button type="button" class="zt-mini-btn secondary" data-action="inspect-animal" data-id="${a.id}">${escapeHtml(a.name)}</button>`).join('')}</div>`
                : '<p class="zt-care-note">Nobody is in there right now. Tired animals go in to sleep.</p>'
              : ''
          }
          ${s.small ? '<p class="zt-care-note">Squeezed in, from before items had their full size. Move it to a bigger spot to let it grow.</p>' : ''}
          <div class="zt-inspector-actions">
            ${s.small ? '' : `<button type="button" id="btn-turn-item" class="zt-action-btn" data-action="turn-item" data-id="${s.id}">Turn</button>`}
            <button type="button" id="btn-move-item" class="zt-action-btn" data-action="move-item" data-id="${s.id}">Move</button>
            ${ex ? `<button type="button" id="btn-item-exhibit" class="zt-action-btn secondary" data-action="inspect-exhibit" data-id="${ex.id}">Open exhibit</button>` : ''}
            <button type="button" id="btn-sell-item" class="zt-action-btn danger" data-action="sell-item" data-id="${s.id}">Sell (+$${Math.round(cfg.cost * 0.4)})</button>
          </div>
        </div>
      </section>
    `;
  }

  /** What the animals behind a fence still lack, in a sentence, or that all is well. */
  private fenceVerdict(ex: ExhibitInfo, needs: FenceNeeds, fix: FencePlan | null): { good: boolean; text: string } {
    if (ex.animalIds.length === 0) return { good: true, text: 'Nobody lives here yet, so any fence will do.' };
    const faults: string[] = [];
    if (ex.minFenceStrength < needs.strength) faults.push(`${needs.strongest} needs strength ${needs.strength}, and the weakest section is ${ex.minFenceStrength}.`);
    if (needs.electric && !ex.isElectrified) faults.push(`${needs.electric} needs an electric fence.`);
    else if (needs.electric && !ex.isPowered) faults.push('The power is out.');
    if (needs.roof && !ex.isAviary) faults.push(`${needs.roof} flies, and there is no roof. Put aviary walls all round.`);
    if (!ex.isTank && !ex.isAviary && ex.lowestFencePx < needs.px) faults.push(`${needs.jumper === needs.strongest && faults.length > 0 ? 'It' : needs.jumper} could ${faults.length > 0 ? 'also ' : ''}get over this height.`);
    if (ex.damagedFenceCount > 0) faults.push(`${ex.damagedFenceCount} section${ex.damagedFenceCount === 1 ? ' is' : 's are'} damaged.`);
    if (faults.length === 0 && fix) faults.push('Some sections are not up to the job.');
    return faults.length > 0 ? { good: false, text: faults.join(' ') } : { good: true, text: 'Strong and tall enough for everyone in here.' };
  }

  private fixLabel(fix: FencePlan): string {
    const what = fix.replaced > 0 ? `Upgrade to ${FENCE_CATALOG[fix.fenceId].shortName}` : 'Make it taller';
    return `${what} ($${fix.cost.toLocaleString()})`;
  }

  private fenceButtons(ex: ExhibitInfo, fix: FencePlan | null): string {
    const repair = ex.damagedFenceCount * 25 + (ex.isElectrified && !ex.isPowered ? 100 : 0);
    return `
      ${fix ? `<button type="button" id="btn-fix-fence" class="zt-action-btn" data-action="fix-fence" data-id="${ex.id}">${this.fixLabel(fix)}</button>` : ''}
      ${repair > 0 ? `<button type="button" id="btn-repair-fence" class="zt-action-btn ${fix ? 'secondary' : ''}" data-action="repair-exhibit-fences" data-id="${ex.id}">Repair ($${repair.toLocaleString()})</button>` : ''}
    `;
  }

  /** The fence, in the exhibit's own panel. */
  private renderFenceRow(ex: ExhibitInfo): { good: boolean; html: string } {
    const needs = this.store.fenceNeedsOf(ex);
    const verdict = this.fenceVerdict(ex, needs, this.store.fenceFix(ex));
    const html = `
      <div class="zt-height-row">
        <div class="zt-height-text"><strong>${ex.isTank ? 'Tank walls' : 'Fence'}</strong><span class="${verdict.good ? '' : 'zt-fence-bad'}">${escapeHtml(verdict.text)}</span></div>
        <button type="button" id="btn-open-fence" class="zt-action-btn zt-fence-open ${verdict.good ? 'secondary' : ''}" data-action="inspect-fence" data-id="${ex.id}">Upgrade</button>
      </div>
    `;
    return { good: verdict.good, html };
  }

  /** What is on at a tank, and what could be. */
  private renderShows(ex: ExhibitInfo): string {
    if (!ex.isTank) return '';
    const kinds = showsFor(this.store.animals.filter((a) => a.exhibitId === ex.id && !a.isEgg));
    if (kinds.length === 0) return '';
    if (!ex.hasGrandstand) return '<p class="zt-care-note">These animals can put on a show. Place a Grandstand beside the tank to start.</p>';
    const resting = (ex.showRest ?? 0) > 0;
    const head = ex.show ? `Now showing: ${SHOWS[ex.show.kind].title}` : resting ? 'The animals are catching their breath' : 'Start a show';
    return `
      <div class="zt-show-card" id="tank-shows">
        <div class="zt-star-head"><strong>${head}</strong><span>Rating ${ex.showRating}%</span></div>
        ${
          ex.show
            ? `<p>${SHOWS[ex.show.kind].note}</p>`
            : kinds
                .map((k) => `<button type="button" id="show-${k}" class="zt-item-name" data-action="start-show" data-id="${ex.id}" data-kind="${k}" ${resting ? 'disabled' : ''}><span>${SHOWS[k].title}<small>${SHOWS[k].note}</small></span></button>`)
                .join('')
        }
      </div>
    `;
  }

  private renderCompanyRow(ex: ExhibitInfo): string {
    const kinds = kindsIn(ex, this.store.animals);
    if (kinds.length === 0) return '';
    const clash = clashesIn(ex, this.store.animals)[0];
    if (!clash && kinds.length === 1 && kinds[0].compatibleWith.length === 0) return '';
    const text = clash ? clash.why : kinds.length > 1 ? `${kinds.map((k) => ANIMAL_CATALOG[k.id].shortName).join(', ')}: they all get along` : 'Others could move in here too';
    return `
      <div class="zt-height-row" id="company-row">
        <div class="zt-height-text"><strong>${clash ? 'Bad company' : 'Neighbours'}</strong><span class="${clash ? 'zt-fence-bad' : ''}">${escapeHtml(text)}</span></div>
        <button type="button" id="btn-open-neighbours" class="zt-action-btn zt-fence-open ${clash ? '' : 'secondary'}" data-action="see-neighbours">${clash ? 'Fix' : 'See who'}</button>
      </div>
    `;
  }

  private renderCrowdRow(ex: ExhibitInfo): string {
    const herd = herdsIn(ex, this.store.animals)[0];
    if (!herd?.extra) return '';
    return `
      <div class="zt-height-row" id="crowd-row">
        <div class="zt-height-text"><strong>Too many animals</strong><span class="zt-fence-bad">${escapeHtml(speciesName(herd.speciesId))}: ${herd.animals.length} here, room for ${herd.room}</span></div>
        <button type="button" id="btn-open-herd" class="zt-action-btn zt-fence-open" data-action="set-inspector-tab" data-tab="herd">Sell extras</button>
      </div>
    `;
  }

  /** Ticked animals of a herd: the player's choice, or those that can best be spared. */
  private salePick(ex: ExhibitInfo, herd: Herd): Set<string> {
    return this.salePicks.get(`${ex.id}:${herd.speciesId}`) ?? new Set(pickExtras(herd));
  }

  /** Who lives here, and for a herd that has grown too big, which other zoo would like some of them. */
  private renderHerds(state: GameState, ex: ExhibitInfo): string {
    const herds = herdsIn(ex, this.store.animals);
    if (herds.length === 0) return '<p class="zt-care-note">Nobody lives here yet.</p>';
    return herds
      .map((herd) => {
        const cfg = ANIMAL_CATALOG[herd.speciesId];
        const offer = herd.extra ? offerFor(herd.speciesId, state.date) : null;
        const picks = offer ? this.salePick(ex, herd) : new Set<string>();
        const going = herd.animals.filter((a) => picks.has(a.id) && !staysBecause(a));
        const total = offer ? going.reduce((sum, a) => sum + priceFor(a, offer), 0) : 0;
        const why =
          herd.room < herd.herd ? 'A bigger exhibit would help too.' : `They like groups of up to ${herd.herd}.`;
        const rows = [...herd.animals]
          .sort((a, b) => Number(picks.has(b.id)) - Number(picks.has(a.id)) || Number(a.isBaby || a.isEgg) - Number(b.isBaby || b.isEgg) || a.name.localeCompare(b.name))
          .map((a) => {
            const stays = staysBecause(a);
            const mate = a.mateId ? herd.animals.find((b) => b.id === a.mateId) : undefined;
            const about = [a.sex === 'M' ? '♂ Male' : '♀ Female', a.isEgg ? 'egg' : a.isBaby ? 'young' : 'adult', mate ? `paired with ${escapeHtml(mate.name)}` : ''].filter(Boolean).join(' · ');
            const on = picks.has(a.id) && !stays;
            return `
              <div class="zt-item-row" id="herd-${a.id}">
                <button type="button" id="herd-see-${a.id}" class="zt-item-name" data-action="inspect-animal" data-id="${a.id}"><span>${escapeHtml(a.name)}<small>${about}${stays && offer ? ` · ${stays}` : ''}</small></span></button>
                ${
                  offer
                    ? `<button type="button" id="herd-pick-${a.id}" class="zt-item-btn zt-sale-tick ${on ? 'on' : ''}" data-action="pick-for-sale" data-id="${a.id}" data-exhibit="${ex.id}" ${stays ? 'disabled' : ''} role="checkbox" aria-checked="${on}" aria-label="Sell ${escapeHtml(a.name)}"><i>${on ? '✓' : ''}</i>${stays ? '–' : `$${priceFor(a, offer).toLocaleString()}`}</button>`
                    : ''
                }
              </div>
            `;
          })
          .join('');
        return `
          <section class="zt-herd" id="herd-of-${herd.speciesId}">
            <div class="zt-herd-head">
              <img src="${this.sprites.getAnimalThumbUrl(herd.speciesId)}" alt="" />
              <div><strong>${escapeHtml(cfg.name)}</strong><span class="${offer ? 'zt-fence-bad' : ''}">${herd.animals.length} here, room for ${herd.room}${offer ? ` · ${herd.extra} too many` : ''}</span></div>
            </div>
            ${
              offer
                ? `<button type="button" id="btn-sell-herd-${herd.speciesId}" class="zt-action-btn zt-sell-herd" data-action="sell-to-zoo" data-exhibit="${ex.id}" data-species="${herd.speciesId}" data-ids="${going.map((a) => a.id).join(',')}" ${going.length ? '' : 'disabled'}>${going.length ? `Sell ${going.length} to ${offer.zoo} · +$${total.toLocaleString()}` : 'Tick who should go'}</button>
                  <p class="zt-care-note"><b>${offer.zoo}</b> is buying this month. Those ticked can best be spared; tap a price to change that. ${why}</p>`
                : ''
            }
            <div class="zt-item-list">${rows}</div>
          </section>
        `;
      })
      .join('') + (herds.some((h) => h.extra) ? '' : '<p class="zt-care-note">There is room for everyone. When a herd outgrows its exhibit, other zoos make an offer here.</p>');
  }

  /** How an exhibit's size suits the animals in it. */
  private roomNote(ex: ExhibitInfo): { good: boolean; text: string } {
    const herds = new Map<string, number>();
    for (const a of this.store.animals) if (a.exhibitId === ex.id) herds.set(a.speciesId, (herds.get(a.speciesId) ?? 0) + 1);
    let most = 0;
    let who = '';
    const space = (id: string) => (herds.get(id) ?? 0) * (ANIMAL_CATALOG[id]?.minSpacePerAnimal ?? 0);
    const all = [...herds.keys()].reduce((sum, id) => sum + space(id), 0);
    for (const [id, n] of herds) {
      const need = Math.ceil(space(id) + (all - space(id)) * SHARED_GROUND);
      if (need <= most) continue;
      most = need;
      who = herds.size > 1 ? 'Everyone in here' : `${n} ${ANIMAL_CATALOG[id]?.name ?? 'animal'}${n === 1 ? '' : 's'}`;
    }
    if (herds.size === 0) return { good: true, text: `${ex.tiles.length} tiles, nobody in yet.` };
    return ex.tiles.length >= most
      ? { good: true, text: `${ex.tiles.length} tiles, room enough for everyone in here.` }
      : { good: false, text: `${ex.tiles.length} tiles. ${who} would like ${most}.` };
  }

  private renderSizePage(ex: ExhibitInfo): string {
    const side = this.store.sizePlan(false)?.plan;
    const all = this.store.sizePlan(true)?.plan;
    if (!side || !all) return '';
    const room = this.roomNote(ex);
    const wall = ex.isTank ? 'wall' : 'fence';
    const price = (p: { cost: number; tiles: readonly unknown[] }) => `+${p.tiles.length} tiles · $${p.cost.toLocaleString()}`;
    const partly = !all.problem && all.stuck > 0 ? all.stuck === 1 ? `one side will stay put. ${all.why}` : `${all.stuck} of ${all.sides} sides are blocked and will stay put.` : '';
    return `
      <div class="zt-fence-verdict ${room.good ? '' : 'bad'}" id="size-verdict"><b>${room.good ? '✓' : '!'}</b><span>${escapeHtml(room.text)}</span></div>
      <p class="zt-care-note">The glowing side moves out. Tap another side of the ${wall} to pick that one.</p>
      <div class="zt-size-buttons">
        <button type="button" id="btn-grow-side" class="zt-action-btn" data-action="grow-exhibit" data-whole="0" ${side.problem ? 'disabled' : ''}>Move this side out<small>${side.problem ? 'Blocked' : price(side)}</small></button>
        <button type="button" id="btn-grow-all" class="zt-action-btn secondary" data-action="grow-exhibit" data-whole="1" ${all.problem ? 'disabled' : ''}>Grow all round<small>${all.problem ? 'Blocked' : price(all)}</small></button>
      </div>
      ${side.problem ? `<p class="zt-care-note zt-fence-bad" id="size-problem">This side: ${escapeHtml(side.problem)}</p>` : ''}
      ${partly ? `<p class="zt-care-note">All round: ${escapeHtml(partly)}</p>` : ''}
      <p class="zt-care-note">Each tap adds one row. The ${wall}${ex.isTank ? ' and water carry' : ', gate and ground carry'} on as they are.</p>
    `;
  }

  private renderFenceInspector(single: boolean, sizing: boolean, sheetCls: string, handleHtml: string): string {
    const r = this.store.fenceReport();
    if (!r) return '';
    const state = this.store.getState();
    const ex = r.exhibit;
    const cfg = FENCE_CATALOG[r.seg.fenceId as FenceId];
    const fix = ex ? this.store.fenceFix(ex) : null;
    const verdict = ex ? this.fenceVerdict(ex, r.needs, fix) : null;
    const level = this.store.lowestLevel(r.sections);
    const gateOnly = single && Boolean(r.seg.isGate);
    const wall = r.isTank ? 'tank' : 'fence';
    const plural = (k: number) => `${k} section${k === 1 ? '' : 's'}`;
    const choices = ALL_FENCES.filter((f) => !f.isGate && Boolean(f.isTankWall) === r.isTank && state.enabledPacks[f.pack]).sort((a, b) => a.strength - b.strength || a.cost - b.cost);
    const cards = choices
      .map((f) => {
        const plan = planSwap(this.store.map, r.sections, f.id, r.tankLevel);
        const here = plan.changes.length === 0;
        const fault = fenceShortfall(f.id, level, r.needs, r.isTank);
        return `
          <button type="button" id="swap-${f.id}" class="zt-swatch-card zt-fence-card ${here ? 'active' : ''}" data-action="swap-fence" data-fence="${f.id}" ${here ? 'disabled' : ''}>
            <span class="zt-sprite-frame"><img src="${this.sprites.getFenceThumbUrl(f.id)}" alt="" class="zt-sprite-thumb" /></span>
            <span class="zt-swatch-name">${f.shortName}</span>
            <span class="zt-swatch-sub">Strength ${f.strength}</span>
            ${ex && ex.animalIds.length > 0 ? `<span class="zt-fence-tag ${fault ? 'bad' : ''}">${fault || 'Good'}</span>` : ''}
            <span class="zt-swatch-cost">${here ? 'In place' : plan.cost > 0 ? `$${plan.cost.toLocaleString()}` : 'Free'}</span>
          </button>
        `;
      })
      .join('');
    const raise = level < MAX_FENCE_HEIGHT ? planHeight(this.store.map, r.sections, level + 1, true).cost : 0;
    return `
      <section class="${sheetCls}" id="entity-inspector" aria-label="Fence">
        ${handleHtml}
        <div class="zt-inspector-head">
          <div class="zt-inspector-title">
            <span class="zt-portrait-medallion"><img src="${this.sprites.getFenceThumbUrl(r.seg.fenceId as FenceId)}" alt="" /></span>
            <div class="zt-inspector-name-block">
              <span class="zt-inspector-name-text">${escapeHtml(cfg?.name ?? 'Fence')}</span>
              <span class="zt-inspector-sub">${ex ? `${escapeHtml(ex.name)} · ` : ''}${plural(r.total)} · Condition ${Math.round(ex ? ex.avgFenceHealth : r.seg.health)}%</span>
            </div>
          </div>
          <button type="button" class="zt-inspector-close" data-action="close-inspector" aria-label="Close Inspector">${ICONS.close}</button>
        </div>
        ${
          ex
            ? `<div class="zt-inspector-tabs" role="tablist">
                <button type="button" id="fence-tab-fence" class="zt-inspector-tab ${sizing ? '' : 'active'}" data-action="fence-page" data-page="fence">${r.isTank ? 'Walls' : 'Fence'}</button>
                <button type="button" id="fence-tab-size" class="zt-inspector-tab ${sizing ? 'active' : ''}" data-action="fence-page" data-page="size">Make bigger</button>
              </div>`
            : ''
        }
        <div class="zt-sheet-body">
          ${ex && sizing ? this.renderSizePage(ex) : `
          ${verdict ? `<div class="zt-fence-verdict ${verdict.good ? '' : 'bad'}" id="fence-verdict"><b>${verdict.good ? '✓' : '!'}</b><span>${escapeHtml(verdict.text)}</span></div>` : ''}
          ${ex && (fix || ex.damagedFenceCount > 0 || (ex.isElectrified && !ex.isPowered)) ? `<div class="zt-inspector-actions">${this.fenceButtons(ex, fix)}</div>` : ''}
          ${ex && r.isTank ? this.renderExhibitHeightStepper(ex, Math.max(0, ...this.store.animals.filter((a) => a.exhibitId === ex.id).map((a) => ANIMAL_CATALOG[a.speciesId]?.minWaterDepth ?? 0)) || undefined, 'tank-height') : ''}
          <div class="zt-care-seg" role="group" aria-label="What to change">
            <button type="button" id="fence-scope-all" class="zt-seg-btn ${single ? '' : 'active'}" data-action="fence-scope" data-single="0">${ex ? (r.isTank ? 'Whole tank' : 'Whole enclosure') : 'Whole fence'}</button>
            <button type="button" id="fence-scope-one" class="zt-seg-btn ${single ? 'active' : ''}" data-action="fence-scope" data-single="1">This section</button>
          </div>
          ${
            gateOnly
              ? `<p class="zt-care-note">${r.isTank ? 'Specialists climb in here. The ladder fits every kind of glass' : 'This is the gate keepers use. It fits every fence'}, so there is nothing to swap here.</p>`
              : `<div class="zt-palette-strip zt-fence-strip" id="fence-choices" role="group" aria-label="Kinds of ${wall}">${cards}</div>
                 <p class="zt-care-note">Tap one to put it up ${single ? 'on this section' : (ex ? 'all the way round' : 'along the whole fence')}. Half the value of the old ${r.isTank ? 'walls' : 'fence'} comes off the price.</p>`
          }
          ${
            r.isTank
              ? ''
              : this.renderStepperRow({
                  idPrefix: 'fence-height',
                  caption: 'Height',
                  value: fenceHeightInfo(level).name,
                  note: ex?.isAviary ? 'Taller gives more room to fly and for trees to grow' : this.fenceHeightNote(fenceHeightPx(cfg?.heightPx ?? 20, { h: level })),
                  down: level > 1 ? 'data-action="step-fence" data-delta="-1"' : null,
                  up: level < MAX_FENCE_HEIGHT ? 'data-action="step-fence" data-delta="1"' : null,
                  upNote: level < MAX_FENCE_HEIGHT ? `+1: $${raise.toLocaleString()}` : 'Highest',
                })
          }
          ${ex ? `<div class="zt-inspector-actions"><button type="button" id="btn-fence-exhibit" class="zt-action-btn secondary" data-action="inspect-exhibit" data-id="${ex.id}">Open ${r.isTank ? 'tank' : 'exhibit'}</button></div>` : ''}
          `}
        </div>
      </section>
    `;
  }

  /** The same control for an exhibit that already stands. */
  private renderExhibitHeightStepper(ex: ExhibitInfo, minDepth: number | undefined, idPrefix = 'exhibit-height'): string {
    const level = ex.isTank ? Math.round(ex.avgWaterDepth) : ex.fenceHeight;
    const max = ex.isTank ? MAX_TANK_HEIGHT : MAX_FENCE_HEIGHT;
    const cost = this.store.wallHeightChangeCost(ex, 1);
    return this.renderStepperRow({
      idPrefix,
      caption: ex.isTank ? 'Tank height' : 'Fence height',
      value: ex.isTank ? `${level}` : fenceHeightInfo(level).name,
      note: ex.isTank
        ? minDepth
          ? `Goes up to ${MAX_TANK_HEIGHT}. These animals need ${minDepth} or more`
          : `Goes up to ${MAX_TANK_HEIGHT}. Taller means deeper water`
        : ex.isAviary
          ? 'Taller gives more room to fly and for trees to grow'
          : this.fenceHeightNote(ex.lowestFencePx),
      down: level > 1 ? `data-action="exhibit-height" data-id="${ex.id}" data-delta="-1"` : null,
      up: level < max ? `data-action="exhibit-height" data-id="${ex.id}" data-delta="1"` : null,
      upNote: level < max ? `+1: $${cost.toLocaleString()}` : 'Highest',
    });
  }

  /** The track builder's own bar. */
  private renderTrackPill(tool: Extract<GameState['activeTool'], { kind: 'track' }>): string {
    const jobs = [
      { id: 'lay', label: 'Lay', icon: ICONS.edit },
      { id: 'up', label: 'Raise', icon: ICONS.raise },
      { id: 'down', label: 'Lower', icon: ICONS.lower },
      { id: 'remove', label: 'Remove', icon: ICONS.close },
    ] as const;
    const stations = this.store.buildings.filter((b) => b.buildingId === STATION).length;
    const hint =
      tool.job === 'lay'
        ? tool.from
          ? 'Tap where the track should go, the next station, or the line to join it there. You can also drag from the arrow.'
          : stations === 0
            ? 'Place a station first.'
            : 'Tap a station or a glowing end to start from.'
        : tool.job === 'remove'
          ? 'Tap or drag along track to take it away.'
          : `Tap or drag along track or a station to ${tool.job === 'up' ? 'raise' : 'lower'} it. Slopes form by themselves.`;
    return `
      <div class="zt-active-pill-wrap">
        <div class="zt-active-pill zt-track-pill" id="track-pill">
          <div class="zt-care-seg" role="group" aria-label="Track tools">
            ${jobs.map((j) => `<button type="button" id="track-${j.id}" class="zt-seg-btn ${tool.job === j.id ? 'active' : ''}" data-action="track-job" data-job="${j.id}">${j.icon}<span>${j.label}</span></button>`).join('')}
          </div>
          <div class="zt-track-foot">
            <span id="track-hint">${hint}</span>
            ${tool.from ? '<button type="button" id="btn-track-restart" class="zt-seg-btn" data-action="track-restart">Start elsewhere</button>' : ''}
            <button type="button" id="btn-tool-done" class="zt-done-btn" data-action="set-pan"><span>Done</span></button>
          </div>
        </div>
      </div>
    `;
  }

  /** How the others in an enclosure would take to a newcomer. */
  private renderCompanyLine(id: AnimalId, at: TileCoord): string {
    const ex = this.store.exhibits.find((e) => e.tileKeys.has(`${at.x},${at.y}`));
    const company = ex && companyFor(id, ex, this.store.animals);
    if (!company || company.kind === 'empty' || company.kind === 'same') return '';
    const clash = company.kind === 'clash';
    return `<div class="zt-company-line ${clash ? 'bad' : ''}" id="company-line"><b>${clash ? '✕' : '✓'}</b><span>${escapeHtml(company.text)}</span></div>`;
  }

  private friendCard(id: AnimalId, note: string, tone: 'good' | 'fair' | 'poor', exhibitId: string | null, title = ''): string {
    const cfg = ANIMAL_CATALOG[id];
    const open = this.store.getAnimalUnlock(id).unlocked;
    return `
      <button type="button" class="zt-friend ${open ? '' : 'locked'}" id="friend-${id}" data-action="adopt-into" data-animal="${id}" data-id="${exhibitId ?? ''}" ${title ? `title="${escapeHtml(title)}"` : ''}>
        <img src="${this.sprites.getAnimalThumbUrl(id)}" alt="" />
        <strong>${escapeHtml(cfg.shortName)}</strong>
        <span class="${tone}">${open ? note : 'Locked'}</span>
      </button>`;
  }

  /** Who an animal can share its home with. */
  private renderFriends(state: GameState, id: AnimalId, ex: ExhibitInfo | null): string {
    const cfg = ANIMAL_CATALOG[id];
    const friends = friendsOf(id, state.enabledPacks);
    const clash = ex ? clashesIn(ex, this.store.animals).find((c) => c.a.id === id || c.b.id === id) : undefined;
    const warning = clash ? `<div class="zt-company-line bad"><b>✕</b><span>${escapeHtml(clash.why)} Give them separate homes.</span></div>` : '';
    if (friends.length === 0) {
      return `${warning}<div class="zt-company-line"><b>!</b><span>The ${escapeHtml(cfg.name)} lives only with its own kind. Anyone else would end up hurt or stressed.</span></div>`;
    }
    const here = ex ? new Set(kindsIn(ex, this.store.animals).map((k) => k.id)) : new Set<string>();
    const groups = communitiesOf(id);
    const about = groups.length > 0 ? groups.map((g) => `<p class="zt-care-note"><b>${g.name}.</b> ${g.why}</p>`).join('') : '<p class="zt-care-note">They live side by side without trouble.</p>';
    return `
      ${warning}
      ${about}
      <div class="zt-friend-grid">
        ${friends
          .map((f) =>
            here.has(f.id)
              ? this.friendCard(f.id, 'Lives here', 'good', ex?.id ?? null, f.why)
              : this.friendCard(f.id, f.ground >= 0.65 ? 'Same ground' : f.ground >= 0.35 ? 'Similar ground' : 'Needs own patch', f.ground >= 0.65 ? 'good' : f.ground >= 0.35 ? 'fair' : 'poor', null, f.why),
          )
          .join('')}
      </div>
      <p class="zt-care-note">Tap one to adopt it. In a shared home, each kind needs a patch of its own ground.</p>`;
  }

  /** Who could move in with the animals of an exhibit, and who there should be parted. */
  private renderNeighbours(state: GameState, ex: ExhibitInfo): string {
    const kinds = kindsIn(ex, this.store.animals);
    if (kinds.length === 0) return '';
    const clashes = clashesIn(ex, this.store.animals);
    const verdict =
      clashes.length > 0
        ? clashes.slice(0, 3).map((c) => `<div class="zt-company-line bad"><b>✕</b><span>${escapeHtml(c.why)}</span></div>`).join('') +
          `<div class="zt-btn-row">${[...new Set(clashes.slice(0, 1).flatMap((c) => [c.a.id, c.b.id]))]
            .map((id) => {
              const herd = this.store.animals.filter((a) => a.exhibitId === ex.id && a.speciesId === id && !a.isEscaped);
              return `<button type="button" id="move-out-${id}" class="zt-action-btn" data-action="relocate-animal" data-id="${herd[0]?.id ?? ''}">Move a ${escapeHtml(ANIMAL_CATALOG[id].shortName)}${herd.length > 1 ? ` (${herd.length} here)` : ''}</button>`;
            })
            .join('')}</div>`
        : kinds.length > 1
          ? '<div class="zt-company-line"><b>✓</b><span>Everyone here gets along.</span></div>'
          : '';
    const list = clashes.length > 0 ? [] : newcomersFor(ex, this.store.animals, state.enabledPacks);
    const shown = list.slice(0, 8);
    const invite =
      clashes.length > 0
        ? ''
        : list.length === 0
          ? `<div class="zt-company-line"><b>!</b><span>${kinds.length > 1 ? 'Nobody else gets along with all of them.' : `The ${escapeHtml(kinds[0].name)} lives only with its own kind.`}</span></div>`
          : `<h4 class="zt-friend-title">Good neighbours</h4>
             <div class="zt-friend-grid">${shown.map((c) => this.friendCard(c.id, `${c.fit}% fit`, c.fit >= 70 ? 'good' : c.fit >= 50 ? 'fair' : 'poor', ex.id)).join('')}</div>
             ${shown[0].fit < 70 ? '<p class="zt-care-note">“Fit” is for this exhibit as it is now. Once someone moves in, Furnish on the Items page adds what they need.</p>' : ''}
             ${list.length > shown.length ? `<button type="button" id="btn-all-neighbours" class="zt-action-btn secondary" data-action="adopt-compatible" data-id="${ex.id}">See all ${list.length}</button>` : ''}`;
    return `<section class="zt-neighbours" id="neighbours">${verdict}${invite}</section>`;
  }

  private renderActiveToolOrConfirmPill(state: GameState): string {
    if (state.pendingPlacement) {
      const p = state.pendingPlacement;
      const heightRow =
        p.kind === 'fence_rect' || p.kind === 'fence_segments'
          ? this.renderHeightStepper(state, p.itemId as FenceId, 'confirm-height')
          : '';
      const liveResizeRow =
        p.kind === 'fence_rect'
          ? this.renderEnclosurePresetButtons(state.enclosurePreset, false, 'live-preset')
          : p.kind === 'fence_segments'
            ? `<div class="zt-active-pill-hint">Tap/drag more edges to add, tap preview to remove, or 2-finger pan/zoom</div>`
            : '';
      const confirmLabel =
        p.cost > 0 ? `Confirm $${p.cost.toLocaleString()}` : 'Confirm';
      return `
        <div class="zt-active-pill-wrap">
          <div class="zt-active-pill zt-confirm-stack" id="placement-confirm-bar">
            <div class="zt-confirm-top">
              <span class="zt-active-pill-label">
                ${p.label}
                ${
                  p.valid
                    ? `<span class="zt-active-pill-cost">${p.cost > 0 ? `$${p.cost.toLocaleString()}` : 'Free'}</span>`
                    : `<span class="zt-invalid-note">${p.invalidReason ?? 'Invalid spot'}</span>`
                }
              </span>
              <div class="zt-confirm-btns">
                <button
                  type="button"
                  id="btn-confirm-place"
                  class="zt-confirm-btn"
                  data-action="confirm-placement"
                  ${p.valid ? '' : 'disabled'}
                >${confirmLabel}</button>
                ${p.kind === 'building' ? `<button type="button" id="btn-turn-building" class="zt-cancel-btn zt-turn-btn" data-action="turn-building" aria-label="Turn">${ICONS.rotateRight}<span>Turn</span></button>` : ''}
                <button type="button" id="btn-cancel-place" class="zt-cancel-btn" data-action="cancel-placement">Cancel</button>
              </div>
            </div>
            ${liveResizeRow}
            ${heightRow}
            ${p.kind === 'animal' && p.valid ? this.renderCompanyLine(p.itemId as AnimalId, p.coord) : ''}
          </div>
        </div>
      `;
    }

    const tool = state.activeTool;
    if (tool.kind === 'pan') return '';
    if (tool.kind === 'track') return this.renderTrackPill(tool);

    let label = '';
    let hint = '';
    let hasBrush = false;
    let showEnclosurePresets = false;
    let currentBrush: BrushSize = 1;

    if (tool.kind === 'terrain') {
      const cfg = TERRAIN_MAP[tool.terrain];
      label = `Paint ${cfg.shortName}`;
      hint = `$${cfg.cost}/tile`;
      hasBrush = true;
      currentBrush = tool.brushSize;
    } else if (tool.kind === 'path') {
      const cfg = PATH_MAP[tool.path];
      label = `Place ${cfg.name}`;
      hint = `$${cfg.cost}/tile`;
    } else if (tool.kind === 'elevation') {
      label =
        ELEVATION_TOOLS.find((t) => t.id === tool.action)?.name ?? '';
      hint = ELEVATION_TOOLS.find((t) => t.id === tool.action)?.hint ?? '';
      hasBrush = true;
      currentBrush = tool.brushSize;
    } else if (tool.kind === 'bulldoze') {
      label = 'Bulldoze / Clear';
      hint = '$5/tile';
      hasBrush = true;
      currentBrush = tool.brushSize;
    } else if (tool.kind === 'fence') {
      const cfg = FENCE_CATALOG[tool.fenceId];
      label = cfg.shortName;
      if (cfg.isGate) {
        hint = 'Tap any fence edge to move/place gate';
      } else {
        showEnclosurePresets = true;
        const p = state.enclosurePreset;
        hint =
          p === 'single'
            ? 'Tap edge or drag line · 2-finger pan'
            : p === 'drag'
              ? 'Drag corner-to-corner · 2-finger pan'
              : `Drag to pan · Tap for ${p}×${p}`;
      }
    } else if (tool.kind === 'animal') {
      const cfg = ANIMAL_CATALOG[tool.speciesId];
      const sexMark = state.adoptSex === 'M' ? '♂' : '♀';
      label = cfg.hatchedFromEgg
        ? `Place ${cfg.shortName} Egg`
        : `Adopt ${cfg.shortName} (${sexMark})`;
      const friends = friendsOf(tool.speciesId, state.enabledPacks);
      hint = friends.length > 0
        ? `Tap a home. Lives with ${friends.slice(0, 2).map((f) => ANIMAL_CATALOG[f.id].shortName).join(', ')}${friends.length > 2 ? ` +${friends.length - 2}` : ''}`
        : 'Tap a home of its own. Lives only with its own kind';
    } else if (tool.kind === 'scenery') {
      const cfg = SCENERY_CATALOG[tool.sceneryId];
      label = cfg.shortName;
      hint = `$${cfg.cost.toLocaleString()} · Tap ${cfg.kind === 'marine_item' ? 'in a tank' : 'to place'}`;
      if (tool.moveId) {
        label = `Move ${cfg.shortName}`;
        hint = 'Tap its new spot';
      }
    } else if (tool.kind === 'building') {
      const cfg = BUILDING_CATALOG[tool.buildingId];
      label = cfg.shortName;
      hint = cfg.id === 'show_grandstand' ? 'Drag pan · Tap near Tank' : cfg.serviceType === 'decor' ? 'Drag pan · Tap to place' : cfg.serviceType === 'transport' ? 'Tap by a path · Track builds itself' : 'Drag pan · Tap by path';
    } else if (tool.kind === 'staff') {
      const cfg = STAFF_CATALOG[tool.role];
      label = `Hire ${cfg.shortName}`;
      hint = 'Drag pan · Tap to place';
    } else if (tool.kind === 'relocate_animal') {
      const a = this.store.animals.find((x) => x.id === tool.animalId);
      label = `Move ${a?.name ?? 'Animal'}`;
      hint = 'Drag pan · Tap destination exhibit';
    } else if (tool.kind === 'relocate_staff') {
      const s = this.store.staff.find((x) => x.id === tool.staffId);
      label = `Move ${s?.name ?? 'Staff'}`;
      hint = 'Drag pan · Tap dry tile to drop';
    } else if (tool.kind === 'assign_staff_exhibit') {
      const s = this.store.staff.find((x) => x.id === tool.staffId);
      label = `Assign ${s?.name ?? 'Staff'}`;
      hint = 'Tap Exhibits/Tanks on map to toggle';
    }

    const brushHtml = hasBrush
      ? `
        <div class="zt-brush-group" role="group" aria-label="Brush Size">
          ${([1, 2, 3, 5] as const)
            .map(
              (sz) => `
            <button type="button" class="zt-brush-btn ${currentBrush === sz ? 'active' : ''}" data-action="set-brush" data-size="${sz}">${sz}×${sz}</button>
          `,
            )
            .join('')}
        </div>
      `
      : '';

    const presetRowHtml = showEnclosurePresets
      ? this.renderEnclosurePresetButtons(state.enclosurePreset, true, 'pill-preset') +
        this.renderHeightStepper(state, (tool as { fenceId: FenceId }).fenceId, 'pill-height')
      : '';

    return `
      <div class="zt-active-pill-wrap">
        <div class="zt-active-pill ${tool.kind === 'scenery' ? 'one-line' : ''}" id="active-tool-pill">
          <span class="zt-active-pill-label">
            ${label}
            <span class="zt-active-pill-cost">${hint}</span>
          </span>
          ${brushHtml}
          ${tool.kind === 'scenery' && this.store.turnableItem() ? `<button type="button" id="btn-turn-last" class="zt-cancel-btn zt-turn-btn" data-action="turn-last-item" aria-label="Turn the item just placed">${ICONS.rotateRight}<span>Turn</span></button>` : ''}
          <button type="button" id="btn-tool-done" class="zt-done-btn" data-action="set-pan">
            ${tool.kind === 'scenery' ? `<span>${tool.moveId ? 'Cancel' : 'Done'}</span>` : `${ICONS.pan}<span>Pan</span>`}
          </button>
          ${presetRowHtml}
        </div>
      </div>
    `;
  }

  private renderOverlapPicker(state: GameState): string {
    if (!state.inspector || state.overlapCandidates.length <= 1) return '';
    const activeKey = inspectorTargetKey(state.inspector);
    return `
      <div class="zt-overlap-bar" id="overlap-picker" aria-label="Overlapping Entities">
        <span class="zt-overlap-caption">Nearby:</span>
        ${state.overlapCandidates
          .map((c, idx) => {
            const isActive = inspectorTargetKey(c.target) === activeKey;
            return `<button type="button" class="zt-overlap-chip ${isActive ? 'active' : ''}" data-action="pick-overlap" data-idx="${idx}">${escapeHtml(c.label)} · ${escapeHtml(c.kindLabel)}</button>`;
          })
          .join('')}
      </div>
    `;
  }

  private isFollowing(state: GameState, target: InspectorTarget): boolean {
    if (!state.followTarget || !target) return false;
    return inspectorTargetKey(state.followTarget) === inspectorTargetKey(target);
  }

  private renderInspector(state: GameState): string {
    const ins = state.inspector;
    if (!ins) return '';
    const sheetCls = `zt-inspector zt-sheet${this.inspectorExpanded ? ' expanded' : ''}`;
    const handleHtml = `<div class="zt-sheet-handle-row" data-action="toggle-sheet-expand" title="Tap to expand or swipe down to close"><span class="zt-sheet-handle"></span></div>`;

    if (ins.kind === 'animal') {
      const a = this.store.animals.find((item) => item.id === ins.animalId);
      if (!a) return '';
      const cfg = ANIMAL_CATALOG[a.speciesId];
      const exhibit = a.exhibitId
        ? this.store.exhibits.find((e) => e.id === a.exhibitId)
        : null;
      const breakdown = exhibit?.suitabilityBySpecies[a.speciesId];
      const tips = a.isEgg
        ? [
            cfg.pack === 'dinoDigs'
              ? 'An egg only hatches once a Dino Scientist has looked after it, or next to an Egg Incubator.'
              : 'This egg only hatches once a zookeeper has looked after it.',
          ]
        : a.isEscaped
          ? ['This animal got out! Staff will bring it home, or tap Recapture. Then see to its mood and the fence.']
          : [
              ...((a.restless ?? 0) >= 40
                ? [`Restless (${Math.round(a.restless ?? 0)}%): cheer it up or strengthen the fence before it reaches 100% and tries to get out.`]
                : []),
              ...(breakdown?.tips ?? ['Place inside an enclosed Exhibit so Zookeepers can evaluate suitability.']),
            ];

      const portraitUrl = this.sprites.getAnimalThumbUrl(a.speciesId);
      const following = this.isFollowing(state, ins);
      const tab =
        this.inspectorTab === 'advisor' || this.inspectorTab === 'info' || this.inspectorTab === 'friends'
          ? this.inspectorTab
          : 'status';
      const sexBadge = a.sex === 'M' ? '♂ Male' : '♀ Female';
      const ageLabel = a.isEgg ? 'Egg' : a.isBaby ? `Young (${a.ageMonths}m)` : `Adult (${a.ageMonths}m)`;
      const aiTone =
        a.aiState === 'Escaped' || a.aiState === 'Angry'
          ? 'danger'
          : a.aiState === 'Sleeping' || a.aiState === 'Incubating'
            ? 'warn'
            : '';

      const sale = saleOf(a, exhibit ?? undefined, this.store.animals, state.date);
      const titleHtml = this.editingEntityName
        ? `
          <span class="zt-rename-form">
            <input type="text" id="inspector-name-input" class="zt-rename-input" value="${escapeHtml(a.name)}" maxlength="28" data-entity-kind="animal" data-entity-id="${a.id}" />
            <button type="button" id="btn-save-name" class="zt-rename-save" data-action="save-edit-name" data-kind="animal" data-id="${a.id}">Save</button>
          </span>
        `
        : `
          <span class="zt-inspector-name-row">
            <span class="zt-inspector-name-text">${escapeHtml(a.name)}</span>
            <button type="button" id="btn-edit-name" class="zt-inline-edit-btn" data-action="start-edit-name" aria-label="Rename Animal" title="Rename">${ICONS.edit}</button>
          </span>
        `;

      const bodyHtml =
        tab === 'advisor'
          ? `
            <div id="animal-advisor-list">
              ${this.renderParchmentAdvisorCard(tips, 'Zookeeper Recommendations')}
            </div>
            ${
              exhibit
                ? `<div class="zt-inspector-actions"><button type="button" class="zt-action-btn secondary" data-action="inspect-exhibit" data-id="${exhibit.id}">Open ${escapeHtml(exhibit.name)} (${exhibit.overallSuitability}%)</button></div>`
                : ''
            }
          `
          : tab === 'friends'
            ? this.renderFriends(state, a.speciesId, exhibit ?? null)
          : tab === 'info'
            ? `
              <div class="zt-inspector-meta">
                <span class="zt-badge">${cfg.biome}</span>
                <span class="zt-badge">Upkeep $${cfg.monthlyUpkeep}/mo</span>
                <span class="zt-badge">Appeal ${cfg.guestAppeal}</span>
                ${
                  a.isEgg
                    ? `<span class="zt-badge">Egg ${Math.round(a.eggProgress)}%</span>`
                    : ''
                }
              </div>
              ${a.isEgg || a.isEscaped ? '' : `<div class="zt-inspector-tip" id="breeding-note"><strong>Family:</strong> ${escapeHtml(breedingNote(a, exhibit ?? null, this.store.animals))}</div>`}
              <div class="zt-inspector-actions">
                ${a.isEscaped ? `<button type="button" class="zt-action-btn" data-action="recapture-animal" data-id="${a.id}">Recapture</button>` : ''}
                <button type="button" id="btn-move-animal" class="zt-action-btn secondary" data-action="relocate-animal" data-id="${a.id}">${ICONS.move} Pick Up / Move</button>
                <button type="button" id="btn-release-wild" class="zt-action-btn secondary" data-action="release-animal" data-id="${a.id}">Release to Wild</button>
                <button type="button" id="btn-sell-animal" class="zt-action-btn danger" data-action="sell-animal" data-id="${a.id}">${sale.zoo ? `Sell to ${sale.zoo}` : 'Sell'} (+$${sale.price.toLocaleString()})</button>
              </div>
            `
            : `
              <div class="zt-inspector-meta">
                <span class="zt-ai-pill ${aiTone}">${a.aiState}</span>
                <span class="zt-badge">${sexBadge}</span>
                <span class="zt-badge">${ageLabel}</span>
                ${a.isSick ? `<span class="zt-badge" style="background:#fff2d6;color:#995c00;">Sick</span>` : ''}
                ${a.isPregnant ? `<span class="zt-badge" style="background:#dff5e1;color:#1b6327;">Pregnant ${Math.round(a.pregnancyProgress)}%</span>` : ''}
              </div>
              ${
                a.isEgg
                  ? `<div class="zt-meter-grid">${meterBar('Egg Incubation', a.eggProgress, 'star')}${meterBar('Suitability', a.suitability, 'suitability')}</div>`
                  : `<div class="zt-meter-grid">
                      ${meterBar('Happiness', a.happiness, 'happiness')}
                      ${meterBar('Suitability', a.suitability, 'suitability')}
                      ${meterBar('Hunger', a.hunger, 'hunger')}
                      ${meterBar('Thirst', a.thirst, 'thirst')}
                      ${meterBar('Health', a.health, 'health')}
                      ${meterBar('Fun', a.fun ?? 80, 'happiness')}
                      ${meterBar('Privacy', a.privacy, 'suitability')}
                      ${meterBar('Energy', a.energy, 'star')}
                      ${
                        cfg.trainableForShows
                          ? meterBar(
                              `Show Training (${'★'.repeat(getShowStarRating(a.trainingLevel))}${'☆'.repeat(5 - getShowStarRating(a.trainingLevel))})`,
                              a.trainingLevel,
                              'star',
                            )
                          : ''
                      }
                    </div>`
              }
            `;

      return `
        <section class="${sheetCls}" id="entity-inspector" aria-label="Animal Inspector">
          ${handleHtml}
          <div class="zt-inspector-head">
            <div class="zt-inspector-title">
              <span class="zt-portrait-medallion"><img src="${portraitUrl}" alt="${cfg.name}" /></span>
              <div class="zt-inspector-name-block">
                ${titleHtml}
                <span class="zt-inspector-sub">${cfg.name} · ${exhibit ? escapeHtml(exhibit.name) : 'Unenclosed'}</span>
              </div>
            </div>
            <div class="zt-inspector-head-actions">
              <button type="button" id="btn-follow-entity" class="zt-icon-pill-btn ${following ? 'active' : ''}" data-action="toggle-follow" aria-label="Follow Camera" title="Follow Camera">${ICONS.target}</button>
              <button type="button" class="zt-inspector-close" data-action="close-inspector" aria-label="Close Inspector">${ICONS.close}</button>
            </div>
          </div>
          <div class="zt-inspector-tabs" role="tablist">
            <button type="button" class="zt-inspector-tab ${tab === 'status' ? 'active' : ''}" data-action="set-inspector-tab" data-tab="status">Status</button>
            <button type="button" class="zt-inspector-tab ${tab === 'advisor' ? 'active' : ''}" data-action="set-inspector-tab" data-tab="advisor">Advisor (${tips.length})</button>
            <button type="button" id="antab-friends" class="zt-inspector-tab ${tab === 'friends' ? 'active' : ''}" data-action="set-inspector-tab" data-tab="friends">Friends</button>
            <button type="button" class="zt-inspector-tab ${tab === 'info' ? 'active' : ''}" data-action="set-inspector-tab" data-tab="info">Actions</button>
          </div>
          <div class="zt-sheet-body">${bodyHtml}</div>
        </section>
      `;
    }

    if (ins.kind === 'guest') {
      const g = this.store.guests.find((item) => item.id === ins.guestId);
      if (!g) return '';
      const following = this.isFollowing(state, ins);
      const favName = ANIMAL_CATALOG[g.favoriteAnimal]?.shortName ?? 'Lion';
      const tab =
        this.inspectorTab === 'thoughts' || this.inspectorTab === 'bag'
          ? this.inspectorTab
          : 'needs';

      const invCounts = new Map<string, number>();
      for (const item of g.inventory) {
        invCounts.set(item, (invCounts.get(item) ?? 0) + 1);
      }

      const bodyHtml =
        tab === 'thoughts'
          ? `
            <div class="zt-thought-list" id="guest-thoughts-list">
              ${
                g.thoughts.length > 0
                  ? g.thoughts
                      .map(
                        (th) => `
                          <div class="zt-thought-row">
                            <span class="zt-thought-text">
                              <span class="zt-thought-dot ${th.tone}"></span>
                              <span>“${escapeHtml(th.text)}”</span>
                            </span>
                            <span class="zt-thought-date">${escapeHtml(th.date)}</span>
                          </div>
                        `,
                      )
                      .join('')
                  : `<div class="zt-inspector-tip">“${escapeHtml(g.thought)}”</div>`
              }
            </div>
          `
          : tab === 'bag'
            ? `
              <div class="zt-inspector-meta">
                <span class="zt-badge">Cash Left: $${g.cash}</span>
                <span class="zt-badge">Spent in Zoo: $${g.moneySpent}</span>
                <span class="zt-badge">Species Seen: ${g.seenSpecies.length}</span>
              </div>
              <div class="zt-inspector-tip">
                <strong>Items Bought:</strong> ${
                  invCounts.size > 0
                    ? Array.from(invCounts.entries())
                        .map(([k, n]) => (n > 1 ? `${k} ×${n}` : k))
                        .join(', ')
                    : 'No purchases yet'
                }
              </div>
              <div class="zt-inspector-tip">
                <strong>Exhibits Visited:</strong> ${
                  g.visitedExhibits.length > 0 ? g.visitedExhibits.map(escapeHtml).join(', ') : 'Exploring park paths'
                }
              </div>
            `
            : `
              <div class="zt-meter-grid">
                ${meterBar('Happiness', g.happiness, 'happiness')}
                ${meterBar('Hunger', g.hunger, 'hunger')}
                ${meterBar('Thirst', g.thirst, 'thirst')}
                ${meterBar('Bathroom', g.restroom, 'restroom')}
                ${meterBar('Energy', g.energy, 'star')}
                ${meterBar('Fun', g.fun, 'happiness')}
              </div>
              <div class="zt-inspector-tip"><strong>Latest Thought:</strong> “${escapeHtml(g.thought)}”</div>
            `;

      return `
        <section class="${sheetCls}" id="entity-inspector" aria-label="Guest Inspector">
          ${handleHtml}
          <div class="zt-inspector-head">
            <div class="zt-inspector-title">
              <span class="zt-guest-avatar" style="background:${g.shirtColor};">${g.ageGroup === 'Child' ? 'C' : 'A'}</span>
              <div class="zt-inspector-name-block">
                <span class="zt-inspector-name-text">${escapeHtml(g.name)}</span>
                <span class="zt-inspector-sub">${g.ageGroup} · $${g.cash} · Fav: ${favName}</span>
              </div>
            </div>
            <div class="zt-inspector-head-actions">
              <button type="button" id="btn-follow-entity" class="zt-icon-pill-btn ${following ? 'active' : ''}" data-action="toggle-follow" aria-label="Follow Guest" title="Follow Camera">${ICONS.target}</button>
              <button type="button" class="zt-inspector-close" data-action="close-inspector" aria-label="Close Inspector">${ICONS.close}</button>
            </div>
          </div>
          <div class="zt-inspector-tabs" role="tablist">
            <button type="button" class="zt-inspector-tab ${tab === 'needs' ? 'active' : ''}" data-action="set-inspector-tab" data-tab="needs">Needs</button>
            <button type="button" class="zt-inspector-tab ${tab === 'thoughts' ? 'active' : ''}" data-action="set-inspector-tab" data-tab="thoughts">Thoughts (${g.thoughts.length})</button>
            <button type="button" class="zt-inspector-tab ${tab === 'bag' ? 'active' : ''}" data-action="set-inspector-tab" data-tab="bag">Bag &amp; History</button>
          </div>
          <div class="zt-sheet-body">${bodyHtml}</div>
        </section>
      `;
    }

    if (ins.kind === 'staff') {
      const st = this.store.staff.find((item) => item.id === ins.staffId);
      if (!st) return '';
      const cfg = STAFF_CATALOG[st.role];
      const staffUrl = this.sprites.getStaffThumbUrl(st.role);
      const following = this.isFollowing(state, ins);
      const tab =
        this.inspectorTab === 'duties' || this.inspectorTab === 'zones'
          ? this.inspectorTab
          : 'task';

      const roleDuties: Array<{ key: keyof StaffDuties; label: string }> =
        st.role === 'maintenance'
          ? [
              { key: 'sweepTrash', label: 'Sweep Path Trash' },
              { key: 'repairFences', label: 'Repair Damaged Fences' },
              { key: 'emptyBins', label: 'Empty Trash Bins' },
            ]
          : st.role === 'zookeeper'
            ? [
                { key: 'feedAnimals', label: 'Feed & Water Animals' },
                { key: 'cleanExhibits', label: 'Clean Animal Waste' },
                { key: 'healAnimals', label: 'Heal Sick Animals' },
              ]
            : st.role === 'scientist'
              ? [
                  { key: 'hatchEggs', label: 'Incubate & Hatch Dino Eggs' },
                  { key: 'feedAnimals', label: 'Feed Dinosaurs' },
                  { key: 'healAnimals', label: 'Heal Dinosaurs' },
                  { key: 'cleanExhibits', label: 'Clean Dino Exhibits' },
                  { key: 'repairFences', label: 'Restore Electric Power' },
                ]
              : st.role === 'marine_specialist'
                ? [
                    { key: 'feedAnimals', label: 'Feed Marine Animals' },
                    { key: 'cleanExhibits', label: 'Clean Tank Water' },
                    { key: 'trainAnimals', label: 'Train Marine Show Stars' },
                    { key: 'healAnimals', label: 'Heal Marine Animals' },
                  ]
                : [{ key: 'leadTours', label: 'Lead Guided Park Tours' }];

      const titleHtml = this.editingEntityName
        ? `
          <span class="zt-rename-form">
            <input type="text" id="inspector-name-input" class="zt-rename-input" value="${escapeHtml(st.name)}" maxlength="28" data-entity-kind="staff" data-entity-id="${st.id}" />
            <button type="button" id="btn-save-name" class="zt-rename-save" data-action="save-edit-name" data-kind="staff" data-id="${st.id}">Save</button>
          </span>
        `
        : `
          <span class="zt-inspector-name-row">
            <span class="zt-inspector-name-text">${escapeHtml(st.name)}</span>
            <button type="button" id="btn-edit-name" class="zt-inline-edit-btn" data-action="start-edit-name" aria-label="Rename Staff" title="Rename">${ICONS.edit}</button>
          </span>
        `;

      const assignableExhibits = this.store.exhibits.filter((e) =>
        st.role === 'marine_specialist' ? e.isTank : st.role === 'zookeeper' ? !e.isTank : true,
      );

      const bodyHtml =
        tab === 'duties'
          ? `
            <div class="zt-duty-list" id="staff-duties-list">
              ${roleDuties
                .map((d) => {
                  const isOn = Boolean(st.duties?.[d.key]);
                  return `
                    <button type="button" class="zt-duty-row ${isOn ? 'on' : ''}" data-action="toggle-staff-duty" data-id="${st.id}" data-duty="${d.key}">
                      <span>${d.label}</span>
                      <span class="zt-duty-pill">${isOn ? 'ON' : 'OFF'}</span>
                    </button>
                  `;
                })
                .join('')}
            </div>
          `
          : tab === 'zones'
            ? `
              <div class="zt-inspector-tip">
                ${
                  st.assignedExhibitIds.length === 0
                    ? '<strong>Assignment:</strong> All compatible exhibits (tap below or on map to bind specific exhibits).'
                    : `<strong>Assigned (${st.assignedExhibitIds.length}):</strong> Only tends selected exhibits.`
                }
              </div>
              <div class="zt-zone-grid">
                ${
                  assignableExhibits.length > 0
                    ? assignableExhibits
                        .map((ex) => {
                          const assigned = st.assignedExhibitIds.includes(ex.id);
                          return `<button type="button" class="zt-zone-chip ${assigned ? 'assigned' : ''}" data-action="toggle-staff-exhibit" data-staff-id="${st.id}" data-exhibit-id="${ex.id}">${assigned ? '✓ ' : ''}${escapeHtml(ex.name)}</button>`;
                        })
                        .join('')
                    : `<span class="zt-badge">No enclosed exhibits built yet</span>`
                }
              </div>
              <div class="zt-inspector-actions">
                <button type="button" id="btn-assign-on-map" class="zt-action-btn secondary" data-action="start-assign-exhibit" data-id="${st.id}">Tap Exhibits on Map</button>
              </div>
            `
            : `
              <div class="zt-inspector-meta">
                <span class="zt-ai-pill">${escapeHtml(st.status)}</span>
                <span class="zt-badge">Salary $${cfg.monthlySalary}/mo</span>
                <span class="zt-badge">${st.assignedExhibitIds.length > 0 ? `${st.assignedExhibitIds.length} assigned` : 'All zones'}</span>
              </div>
              <div class="zt-inspector-tip">${cfg.description}</div>
              <div class="zt-inspector-actions">
                <button type="button" id="btn-move-staff" class="zt-action-btn secondary" data-action="relocate-staff" data-id="${st.id}">${ICONS.move} Pick Up / Drop</button>
                <button type="button" id="btn-fire-staff" class="zt-action-btn danger" data-action="fire-staff" data-id="${st.id}">Fire Staff</button>
              </div>
            `;

      return `
        <section class="${sheetCls}" id="entity-inspector" aria-label="Staff Inspector">
          ${handleHtml}
          <div class="zt-inspector-head">
            <div class="zt-inspector-title">
              <span class="zt-portrait-medallion"><img src="${staffUrl}" alt="${cfg.name}" /></span>
              <div class="zt-inspector-name-block">
                ${titleHtml}
                <span class="zt-inspector-sub">${cfg.name} · $${cfg.monthlySalary}/mo</span>
              </div>
            </div>
            <div class="zt-inspector-head-actions">
              <button type="button" id="btn-follow-entity" class="zt-icon-pill-btn ${following ? 'active' : ''}" data-action="toggle-follow" aria-label="Follow Staff" title="Follow Camera">${ICONS.target}</button>
              <button type="button" class="zt-inspector-close" data-action="close-inspector" aria-label="Close Inspector">${ICONS.close}</button>
            </div>
          </div>
          <div class="zt-inspector-tabs" role="tablist">
            <button type="button" class="zt-inspector-tab ${tab === 'task' ? 'active' : ''}" data-action="set-inspector-tab" data-tab="task">Task</button>
            <button type="button" class="zt-inspector-tab ${tab === 'duties' ? 'active' : ''}" data-action="set-inspector-tab" data-tab="duties">Duties</button>
            <button type="button" class="zt-inspector-tab ${tab === 'zones' ? 'active' : ''}" data-action="set-inspector-tab" data-tab="zones">Exhibits (${st.assignedExhibitIds.length || 'All'})</button>
          </div>
          <div class="zt-sheet-body">${bodyHtml}</div>
        </section>
      `;
    }

    if (ins.kind === 'exhibit') {
      const ex = this.store.exhibits.find((e) => e.id === ins.exhibitId);
      if (!ex) return '';
      const entries = Object.entries(ex.suitabilityBySpecies);
      const primarySpeciesId = entries[0]?.[0] as AnimalId | undefined;
      const primaryCfg = primarySpeciesId ? ANIMAL_CATALOG[primarySpeciesId] : null;
      const primary = entries[0]?.[1];
      const tips = primary
        ? primary.tips
        : ex.isTank
          ? [
              'Salt Water Tank ready! Install a Water Filter, set the tank height (3+ Dolphin, 4+ Great White, 5+ Orca), and add a Show Grandstand beside it.',
            ]
          : [
              'Empty enclosed exhibit! Paint matching biome terrain, add foliage & shelter, then adopt animals or place dinosaur eggs inside.',
            ];

      const tab =
        this.inspectorTab === 'breakdown' || this.inspectorTab === 'items' || this.inspectorTab === 'care' || this.inspectorTab === 'herd'
          ? this.inspectorTab
          : 'overview';

      const titleHtml = this.editingEntityName
        ? `
          <span class="zt-rename-form">
            <input type="text" id="inspector-name-input" class="zt-rename-input" value="${escapeHtml(ex.name)}" maxlength="32" data-entity-kind="exhibit" data-entity-id="${ex.id}" placeholder="Name (try Xanadu...)" />
            <button type="button" id="btn-save-name" class="zt-rename-save" data-action="save-edit-name" data-kind="exhibit" data-id="${ex.id}">Save</button>
          </span>
        `
        : `
          <span class="zt-inspector-name-row">
            <span class="zt-inspector-name-text">${escapeHtml(ex.name)}</span>
            <button type="button" id="btn-edit-name" class="zt-inline-edit-btn" data-action="start-edit-name" aria-label="Rename Exhibit" title="Rename Exhibit">${ICONS.edit}</button>
          </span>
        `;

      const residents = this.store.animals.filter((a) => a.exhibitId === ex.id);
      const hasDino =
        ex.isElectrified || residents.some((a) => ANIMAL_CATALOG[a.speciesId]?.pack === 'dinoDigs');
      const callStaffLabel = ex.isTank
        ? 'Call Marine Specialist'
        : hasDino
          ? 'Call Dino Scientist'
          : 'Call Zookeeper';
      const repairCost =
        ex.damagedFenceCount * 25 + (ex.isElectrified && !ex.isPowered ? 100 : 0);

      let bodyHtml = '';
      if (tab === 'breakdown') {
        const terrainCounts = new Map<string, number>();
        for (const tc of ex.tiles) {
          const t = this.store.map.getTile(tc.x, tc.y);
          if (!t) continue;
          const kind = kindOfGround(t.terrain);
          terrainCounts.set(kind, (terrainCounts.get(kind) ?? 0) + 1);
        }
        const totalArea = Math.max(1, ex.tiles.length);
        const allTerrains = new Set<string>(terrainCounts.keys());
        if (primaryCfg) {
          for (const key of Object.keys(primaryCfg.terrainMix)) {
            allTerrains.add(key);
          }
        }
        const terrainRows = Array.from(allTerrains)
          .map((tId) => {
            const actualPct = Math.round(((terrainCounts.get(tId) ?? 0) / totalArea) * 100);
            const idealVal = primaryCfg?.terrainMix[tId as keyof typeof TERRAIN_MAP];
            const idealPct = idealVal !== undefined ? Math.round(idealVal * 100) : 0;
            const tInfo = TERRAIN_MAP[tId as keyof typeof TERRAIN_MAP];
            const diff = Math.abs(actualPct - idealPct);
            const tone = !primaryCfg ? '' : diff <= 12 ? 'good' : diff <= 28 ? 'warn' : 'danger';
            return {
              tId,
              name: tInfo?.shortName ?? tId,
              color: tInfo?.baseColor ?? '#6d984c',
              actualPct,
              idealPct,
              tone,
            };
          })
          .sort((a, b) => b.idealPct - a.idealPct || b.actualPct - a.actualPct);

        const reqShelterId = primaryCfg?.requiredShelters?.[0];
        const shelterStatus =
          ex.shelters.length > 0
            ? `${ex.shelters.length} Shelter${ex.shelters.length > 1 ? 's' : ''} Present`
            : reqShelterId
              ? `Missing (${SCENERY_CATALOG[reqShelterId]?.shortName ?? 'Shelter'})`
              : 'None placed';

        bodyHtml = `
          <div class="zt-breakdown-section" id="exhibit-breakdown-panel">
            <div class="zt-breakdown-title">Terrain Mix ${primaryCfg ? `vs. ${primaryCfg.shortName} Ideal` : '(Actual %)'}</div>
            <div class="zt-terrain-compare-list">
              ${terrainRows
                .map(
                  (r) => `
                  <div class="zt-terrain-compare-row">
                    <span class="zt-terrain-compare-name">
                      <span class="zt-swatch-dot" style="background:${r.color};"></span>
                      <span>${escapeHtml(r.name)}</span>
                    </span>
                    <span class="zt-terrain-compare-vals">
                      <strong class="${r.tone}">${r.actualPct}%</strong>
                      ${primaryCfg ? `<span class="zt-terrain-ideal">Ideal ${r.idealPct}%</span>` : ''}
                    </span>
                  </div>
                `,
                )
                .join('')}
            </div>
          </div>

          <div class="zt-breakdown-grid">
            <div class="zt-breakdown-card">
              <span>Foliage</span>
              <strong>${Math.round((ex.foliageCount / Math.max(1, ex.tiles.length)) * 100)}% of ground</strong>
            </div>
            <div class="zt-breakdown-card">
              <span>Rocks</span>
              <strong>${Math.round((ex.rockCount / Math.max(1, ex.tiles.length)) * 100)}% of ground</strong>
            </div>
            <div class="zt-breakdown-card">
              <span>Shelter</span>
              <strong>${escapeHtml(shelterStatus)}</strong>
            </div>
            <div class="zt-breakdown-card">
              <span>Shelter Capacity</span>
              <strong class="${ex.animalIds.length > 0 && ex.animalIds.length > ex.shelterCapacity ? 'danger' : ex.shelterCapacity > 0 ? 'good' : 'warn'}">
                ${ex.animalIds.length} / ${ex.shelterCapacity}
              </strong>
            </div>
            <div class="zt-breakdown-card">
              <span>Enrichment Toys</span>
              <strong class="${ex.toyCount > 0 ? 'good' : ''}">${ex.toyCount} toy${ex.toyCount === 1 ? '' : 's'}</strong>
            </div>
            <div class="zt-breakdown-card">
              <span>Fence Integrity</span>
              <strong class="${ex.avgFenceHealth < 65 ? 'danger' : ex.avgFenceHealth < 90 ? 'warn' : 'good'}">
                ${ex.avgFenceHealth}%${ex.damagedFenceCount > 0 ? ` (${ex.damagedFenceCount} dmg)` : ''}
              </strong>
            </div>
            ${
              ex.isElectrified
                ? `
                  <div class="zt-breakdown-card">
                    <span>Electric Grid</span>
                    <strong class="${ex.isPowered ? 'good' : 'danger'}">${ex.isPowered ? '⚡ Online' : '⚡ POWER OUT'}</strong>
                  </div>
                `
                : ''
            }
            ${
              ex.isTank
                ? `
                  <div class="zt-breakdown-card">
                    <span>Water Clarity</span>
                    <strong class="${ex.waterCleanliness < 60 ? 'danger' : 'good'}">${Math.round(ex.waterCleanliness)}%</strong>
                  </div>
                  <div class="zt-breakdown-card">
                    <span>Water Filter</span>
                    <strong class="${ex.filterCount > 0 ? 'good' : 'warn'}">${ex.filterCount > 0 ? `Installed (${ex.filterCount})` : 'Missing'}</strong>
                  </div>
                  <div class="zt-breakdown-card">
                    <span>Tank Height</span>
                    <strong>${Math.round(ex.avgWaterDepth)}${primaryCfg?.minWaterDepth ? ` (min ${primaryCfg.minWaterDepth})` : ''}</strong>
                  </div>
                `
                : ''
            }
          </div>
        `;
      } else if (tab === 'herd') {
        bodyHtml = clashesIn(ex, this.store.animals).length > 0 ? this.renderNeighbours(state, ex) + this.renderHerds(state, ex) : this.renderHerds(state, ex) + this.renderNeighbours(state, ex);
      } else if (tab === 'items') {
        bodyHtml = this.renderExhibitItems(ex);
      } else if (tab === 'care') {
        bodyHtml = `
          ${this.renderExhibitCare(ex)}
          <div class="zt-inspector-actions">
            <button type="button" id="btn-call-exhibit-staff" class="zt-action-btn" data-action="call-exhibit-staff" data-id="${ex.id}">${callStaffLabel}</button>
            <button type="button" id="btn-repair-exhibit-fences" class="zt-action-btn ${repairCost > 0 ? '' : 'secondary'}" data-action="repair-exhibit-fences" data-id="${ex.id}">
              ${repairCost > 0 ? `Repair Fences ($${repairCost.toLocaleString()})` : 'Fences 100% OK'}
            </button>
            <button type="button" id="btn-adopt-compatible" class="zt-action-btn secondary" data-action="adopt-compatible" data-id="${ex.id}">${entries.length > 0 ? 'Add neighbours' : 'Choose animals'}</button>
            ${
              ex.isElectrified && !ex.isPowered
                ? `<button type="button" id="btn-restore-power" class="zt-action-btn danger" data-action="restore-power" data-id="${ex.id}">⚡ Restore Power ($150)</button>`
                : ''
            }
          </div>
        `;
      } else {
        const fenceRow = this.renderFenceRow(ex);
        const room = this.roomNote(ex);
        bodyHtml = `
          <div class="zt-inspector-meta">
            <span class="zt-badge">${ex.tiles.length} tiles</span>
            <span class="zt-badge">${ex.animalIds.length} residents</span>
            <span class="zt-badge">Fence ${ex.avgFenceHealth}%</span>
            ${ex.isElectrified ? `<span class="zt-badge" style="background:${ex.isPowered ? '#e5f5e8' : '#fde8e5'};color:${ex.isPowered ? '#1d6630' : '#a82a20'};">${ex.isPowered ? '⚡ Power ON' : '⚡ POWER OUT!'}</span>` : ''}
            ${ex.isTank ? `<span class="zt-badge">Clean ${Math.round(ex.waterCleanliness)}%</span>` : ''}
            ${ex.hasGrandstand ? `<span class="zt-badge" style="background:#dff0fa;color:#14567a;">Show Rating ${ex.showRating}%</span>` : ''}
          </div>
          ${fenceRow.good ? '' : fenceRow.html}
          ${this.renderCompanyRow(ex)}
          ${this.renderCrowdRow(ex)}
          ${ex.isTank ? this.renderExhibitHeightStepper(ex, primaryCfg?.minWaterDepth) : ''}
          ${this.renderShows(ex)}
          ${this.renderExhibitStars(ex)}
          ${ex.isTank ? '' : this.renderExhibitHeightStepper(ex, primaryCfg?.minWaterDepth)}
          ${fenceRow.good ? fenceRow.html : ''}
          <div class="zt-height-row">
            <div class="zt-height-text"><strong>Size</strong><span class="${room.good ? '' : 'zt-fence-bad'}">${escapeHtml(room.text)}</span></div>
            <button type="button" id="btn-open-size" class="zt-action-btn zt-fence-open ${room.good ? 'secondary' : ''}" data-action="inspect-size" data-id="${ex.id}">Expand</button>
          </div>
          ${
            primary
              ? `
            <div class="zt-meter-grid">
              ${meterBar(ex.isTank ? 'Water & Depth' : 'Terrain Mix', (primary.terrainScore / 38) * 100, ex.isTank ? 'thirst' : 'suitability')}
              ${meterBar('Space', (primary.spaceScore / 16) * 100, 'happiness')}
              ${meterBar(ex.isTank ? 'Toys & Coral' : 'Foliage', (primary.foliageScore / 14) * 100, 'suitability')}
              ${meterBar(ex.isTank ? 'Filter & Clean' : 'Shelter & Rocks', ((primary.shelterScore + primary.rockScore) / 20) * 100, ex.isTank ? 'health' : 'star')}
            </div>
          `
              : ''
          }
          ${this.renderParchmentAdvisorCard(tips.slice(0, 3), 'Zookeeper Recommendations')}
        `;
      }

      return `
        <section class="${sheetCls}" id="entity-inspector" aria-label="Exhibit Inspector">
          ${handleHtml}
          <div class="zt-inspector-head">
            <div class="zt-inspector-title">
              <div class="zt-inspector-name-block">
                ${titleHtml}
                <span class="zt-inspector-sub">${ex.isTank ? 'Marine Tank' : ex.isAviary ? 'Aviary' : ex.isElectrified ? 'Electrified Exhibit' : 'Land Exhibit'} · ${ex.tiles.length} tiles · ${entries.length > 0 ? `Suitability ${ex.overallSuitability}%` : 'Empty'}</span>
              </div>
            </div>
            <button type="button" class="zt-inspector-close" data-action="close-inspector" aria-label="Close Inspector">${ICONS.close}</button>
          </div>
          <div class="zt-inspector-tabs" role="tablist">
            <button type="button" class="zt-inspector-tab ${tab === 'overview' ? 'active' : ''}" data-action="set-inspector-tab" data-tab="overview">Overview</button>
            <button type="button" id="extab-herd" class="zt-inspector-tab ${tab === 'herd' ? 'active' : ''}" data-action="set-inspector-tab" data-tab="herd">Animals</button>
            <button type="button" id="extab-items" class="zt-inspector-tab ${tab === 'items' ? 'active' : ''}" data-action="set-inspector-tab" data-tab="items">Items</button>
            <button type="button" id="extab-care" class="zt-inspector-tab ${tab === 'care' ? 'active' : ''}" data-action="set-inspector-tab" data-tab="care">Care</button>
            <button type="button" class="zt-inspector-tab ${tab === 'breakdown' ? 'active' : ''}" data-action="set-inspector-tab" data-tab="breakdown">Details</button>
          </div>
          <div class="zt-sheet-body">${bodyHtml}</div>
        </section>
      `;
    }

    if (ins.kind === 'scenery') return this.renderItemInspector(ins.itemId, sheetCls, handleHtml);
    if (ins.kind === 'fence') return this.renderFenceInspector(Boolean(ins.single), ins.page === 'size', sheetCls, handleHtml);

    if (ins.kind === 'building') {
      const b = this.store.buildings.find((item) => item.id === ins.buildingId);
      if (!b) return '';
      const cfg = BUILDING_CATALOG[b.buildingId];
      const bldgUrl = this.sprites.getBuildingThumbUrl(b.buildingId);
      const isCommercial = cfg.pricePerUse > 0;
      const currentPrice = b.itemPrice ?? cfg.pricePerUse;
      const monthRev = b.monthlyRevenue ?? 0;
      const netMonthly = monthRev - cfg.monthlyUpkeep;
      const priceFb = getShopPriceFeedback(currentPrice, cfg.pricePerUse);

      return `
        <section class="${sheetCls}" id="entity-inspector" aria-label="Building Inspector">
          ${handleHtml}
          <div class="zt-inspector-head">
            <div class="zt-inspector-title">
              <span class="zt-portrait-medallion"><img src="${bldgUrl}" alt="${cfg.name}" /></span>
              <div class="zt-inspector-name-block">
                <span class="zt-inspector-name-text">${b.buildingId === STATION ? `Monorail ${this.store.stationName(b.id)}` : cfg.name}</span>
                <span class="zt-inspector-sub">Upkeep $${cfg.monthlyUpkeep}/mo · ${isCommercial ? `${b.buildingId === STATION ? 'Ticket' : 'Retail'} $${currentPrice}` : 'Free Guest Amenity'}</span>
              </div>
            </div>
            <button type="button" class="zt-inspector-close" data-action="close-inspector" aria-label="Close Inspector">${ICONS.close}</button>
          </div>
          <div class="zt-sheet-body">
            ${b.buildingId === STATION ? this.renderStationPanel(b) : ''}
            ${
              isCommercial
                ? `
                  <div class="zt-price-control-card" id="shop-price-card">
                    <div class="zt-price-control-head">
                      <span>${b.buildingId === STATION ? 'Ticket' : 'Item'} Price: <strong id="shop-price-readout">$${currentPrice}</strong> <small>(Default $${cfg.pricePerUse})</small></span>
                      <span id="shop-price-fairness" class="zt-fairness-pill ${priceFb.tone}">${priceFb.label}</span>
                    </div>
                    <input
                      type="range"
                      id="shop-price-slider"
                      class="zt-range-slider"
                      min="1"
                      max="50"
                      step="1"
                      value="${currentPrice}"
                      data-id="${b.id}"
                      data-base-price="${cfg.pricePerUse}"
                      aria-label="Shop Item Price"
                    />
                  </div>
                  <div class="zt-shop-stats-grid">
                    <div class="zt-breakdown-card">
                      <span>Guests Served</span>
                      <strong>${b.totalVisits}</strong>
                    </div>
                    <div class="zt-breakdown-card">
                      <span>Monthly Rev.</span>
                      <strong>$${monthRev.toLocaleString()}</strong>
                    </div>
                    <div class="zt-breakdown-card">
                      <span>Monthly Upkeep</span>
                      <strong>$${cfg.monthlyUpkeep.toLocaleString()}</strong>
                    </div>
                    <div class="zt-breakdown-card">
                      <span>Net Monthly</span>
                      <strong class="${netMonthly >= 0 ? 'good' : 'danger'}">${netMonthly >= 0 ? '+' : '-'}$${Math.abs(netMonthly).toLocaleString()}</strong>
                    </div>
                  </div>
                  <div class="zt-inspector-meta">
                    <span class="zt-badge">Lifetime Revenue: $${b.totalRevenue.toLocaleString()}</span>
                  </div>
                `
                : b.buildingId === 'donation_box'
                  ? `
                    <div class="zt-shop-stats-grid">
                      <div class="zt-breakdown-card">
                        <span>Donors</span>
                        <strong>${b.totalVisits}</strong>
                      </div>
                      <div class="zt-breakdown-card">
                        <span>Monthly Donations</span>
                        <strong class="good">$${monthRev.toLocaleString()}</strong>
                      </div>
                      <div class="zt-breakdown-card">
                        <span>Total Collected</span>
                        <strong class="good">$${b.totalRevenue.toLocaleString()}</strong>
                      </div>
                      <div class="zt-breakdown-card">
                        <span>Monthly Upkeep</span>
                        <strong>$${cfg.monthlyUpkeep.toLocaleString()}</strong>
                      </div>
                    </div>
                    <div class="zt-inspector-tip">Place beside exhibits with &gt;80% suitability — happy guests drop $5–$50 (boosted 1.5× near Tour Guides!).</div>
                  `
                  : `
                    <div class="zt-inspector-meta">
                      <span class="zt-badge">Guests Served: ${b.totalVisits}</span>
                      <span class="zt-badge">Upkeep: $${cfg.monthlyUpkeep}/mo</span>
                    </div>
                    <div class="zt-inspector-tip">${cfg.description}</div>
                  `
            }
            <div class="zt-inspector-actions">
              <button type="button" id="btn-demolish-building" class="zt-action-btn danger" data-action="demolish-building" data-id="${b.id}">Sell / Demolish (+$${Math.round(cfg.cost * 0.4)})</button>
            </div>
          </div>
        </section>
      `;
    }

    const tile = this.store.map.getTile(ins.coord.x, ins.coord.y);
    if (!tile) return '';
    const tCfg = TERRAIN_MAP[tile.terrain];
    const pCfg = tile.path ? PATH_MAP[tile.path] : null;
    const zoneLabel = tile.isEntrance
      ? 'Zoo Entrance Gate'
      : tile.isLocked
        ? 'Entrance Plaza (Locked)'
        : tCfg.isWater
          ? `${tCfg.salinity === 'salt' ? 'Salt Water' : 'Fresh Water'} (Depth ${tile.waterDepth || 2})`
          : 'Buildable Parkland';

    return `
      <section class="${sheetCls}" id="tile-inspector" aria-label="Tile Inspector">
        ${handleHtml}
        <div class="zt-inspector-head">
          <div class="zt-inspector-title">
            <span class="zt-swatch-diamond" style="background:${tCfg.baseColor}"></span>
            <span>${tCfg.name}</span>
          </div>
          <button type="button" class="zt-inspector-close" data-action="close-inspector" aria-label="Close Inspector">${ICONS.close}</button>
        </div>
        <div class="zt-sheet-body">
          <div class="zt-inspector-meta">
            <span class="zt-badge">Tile (${tile.x}, ${tile.y})</span>
            <span class="zt-badge">Height ${Math.round(tile.elevation * 10) / 10}</span>
            <span class="zt-badge">${zoneLabel}</span>
            ${pCfg ? `<span class="zt-badge">${pCfg.name}</span>` : ''}
          </div>
          <div class="zt-inspector-tip">
            <strong>Advisor:</strong> ${tCfg.description} Favored by: ${tCfg.favoredBy}.
          </div>
        </div>
      </section>
    `;
  }

  /** How the line stands, in a sentence or two. */
  private railNote(): string {
    const { line, trains } = this.store.rail();
    const manual = this.store.railSetup.mode === 'manual';
    const stations = this.store.buildings.filter((b) => b.buildingId === STATION).length;
    if (stations === 0) return `Place two or more stations beside your paths, far apart. ${manual ? 'Then join them with track.' : 'The track between them builds itself, and keeps out of enclosures.'}`;
    if (stations === 1) return `One station stands. Place another far away, ${manual ? 'and join them with track.' : 'and the track and train appear.'}`;
    if (!line) return manual ? 'No two stations are joined yet. Tap Edit track, then a station, then the next one.' : 'There is no way between your stations without going through enclosures. Leave a gap, move a station, or build the track yourself.';
    const off = stations - line.stops.length;
    const cut = line.stops.filter((s) => !s.door).length;
    return `${line.stops.length} stations on ${Math.round(line.length)} tiles of track, with ${trains.length} train${trains.length === 1 ? '' : 's'}${line.loop ? ' going round' : ' going back and forth'}.${off > 0 ? ` ${off} ${off === 1 ? 'station is' : 'stations are'} ${manual ? 'not on it yet: tap one to join it.' : 'out of reach behind enclosures.'}` : ''}${cut > 0 ? ` ${cut} station${cut === 1 ? ' has' : 's have'} no path to ${cut === 1 ? 'its' : 'their'} door.` : ''}`;
  }

  /** Who builds the track, and how high it is. */
  private renderRailSetup(): string {
    const plan = this.store.railSetup;
    const manual = plan.mode === 'manual';
    return `
      <div class="zt-rail-setup" id="rail-setup">
        <div class="zt-care-seg" role="group" aria-label="Who builds the track">
          <button type="button" id="rail-auto" class="zt-seg-btn ${manual ? '' : 'active'}" data-action="rail-mode" data-mode="auto">Automatic track</button>
          <button type="button" id="rail-manual" class="zt-seg-btn ${manual ? 'active' : ''}" data-action="rail-mode" data-mode="manual">Build it myself</button>
        </div>
        ${
          manual
            ? `<div class="zt-rail-row">
                <button type="button" id="btn-edit-track" class="zt-action-btn" data-action="edit-track">Edit track</button>
                <button type="button" id="btn-clear-track" class="zt-action-btn secondary" data-action="clear-track" ${plan.track.size ? '' : 'disabled'}>Clear all track</button>
              </div>`
            : this.renderStepperRow({
                idPrefix: 'rail-level',
                caption: 'Track height',
                value: `${plan.level}`,
                note: 'Stations go up and down with it',
                down: plan.level > MIN_STATION ? `data-action="rail-level" data-level="${plan.level - 1}"` : null,
                up: plan.level < MAX_STATION ? `data-action="rail-level" data-level="${plan.level + 1}"` : null,
              })
        }
        <p class="zt-care-note">${this.railNote()}</p>
      </div>
    `;
  }

  /** What keeps guests from using a station, if anything does. */
  private stationTrouble(id: string): { text: string; kind: 'line' | 'path' } | null {
    const on = this.store.rail().stationAt(id);
    const alone = this.store.buildings.filter((b) => b.buildingId === STATION).length < 2;
    if (!on?.stop.door) return { text: 'No path from the entrance to its door', kind: 'path' };
    if (!on.joined) return { text: alone ? 'Place a second station to start trains' : 'Not on the line yet', kind: 'line' };
    return null;
  }

  private renderStationPanel(b: (typeof this.store.buildings)[number]): string {
    const level = this.store.stationLevel(b);
    const manual = this.store.railSetup.mode === 'manual';
    const on = this.store.rail().stationAt(b.id);
    const alone = this.store.buildings.filter((x) => x.buildingId === STATION).length < 2;
    const here = this.store.guests.filter((g) => g.rail?.at === b.id && g.rail.train === undefined).length;
    const row = (good: boolean, text: string, buttons = '') =>
      `<div class="zt-fence-verdict ${good ? '' : 'bad'}"><b>${good ? '✓' : '!'}</b><span>${text}</span></div>${buttons ? `<div class="zt-rail-row">${buttons}</div>` : ''}`;
    const line = on?.joined
      ? row(true, this.railNote())
      : alone
        ? row(false, 'This is the only station. Place another one far away, and trains start running.')
        : manual
          ? row(
              false,
              'Not on the line yet.',
              `<button type="button" id="btn-join-station" class="zt-action-btn" data-action="join-station" data-id="${b.id}">Join it for me</button>
               <button type="button" id="btn-lay-from-station" class="zt-action-btn secondary" data-action="lay-from-station" data-id="${b.id}">Lay track myself</button>`,
            )
          : row(false, "The track can't get here without going through enclosures. Leave a gap, move the station, or build the track yourself.");
    const path = on?.stop.door
      ? ''
      : row(false, 'Guests have no path from the entrance to its door, so nobody can get on here.', `<button type="button" id="btn-station-path" class="zt-action-btn" data-action="station-path" data-id="${b.id}">Lay a path</button>`);
    return `
      ${path}
      ${line}
      <p class="zt-care-note" id="rail-note"><b>${b.totalVisits.toLocaleString()}</b> ${b.totalVisits === 1 ? 'guest has' : 'guests have'} taken the train from here. ${here} waiting now.</p>
      ${this.renderStepperRow({
        idPrefix: 'station-level',
        caption: 'Station height',
        value: `${level}`,
        note: 'The track beside it slopes to match',
        down: level > MIN_STATION ? `data-action="station-level" data-id="${b.id}" data-level="${level - 1}"` : null,
        up: level < MAX_STATION ? `data-action="station-level" data-id="${b.id}" data-level="${level + 1}"` : null,
      })}
      <div class="zt-rail-row">
        <button type="button" id="btn-add-station" class="zt-action-btn secondary" data-action="add-station">Add a station</button>
        <button type="button" id="btn-rail-options" class="zt-action-btn secondary" data-action="rail-options">Track options</button>
      </div>
    `;
  }

  /** Every station there is, to go and look at. */
  private stationCards(): string {
    const list = this.store.buildings.filter((b) => b.buildingId === STATION);
    if (list.length === 0) return '';
    return `<div class="zt-strip-label" role="presentation"><span>Yours</span><b>${list.length}</b></div>${list
      .map((b) => {
        const bad = this.stationTrouble(b.id);
        return `
          <button type="button" id="station-${b.id}" class="zt-swatch-card zt-station-card ${bad ? 'bad' : ''}" data-action="goto-station" data-id="${b.id}">
            <span class="zt-swatch-name">${this.store.stationName(b.id)}</span>
            <span class="zt-swatch-sub">${bad ? (bad.kind === 'path' ? 'No path to it' : 'Not on the line') : 'On the line'}</span>
            <span class="zt-swatch-cost">${b.totalVisits.toLocaleString()} rides</span>
          </button>
        `;
      })
      .join('')}`;
  }

  private renderBottomDock(state: GameState): string {
    const drawerHtml = state.activeDock ? this.renderDockDrawer(state) : '';
    return `
      <footer class="zt-dock-shell" aria-label="Zoo Construction Dock">
        ${drawerHtml}
        <nav class="zt-dock-bar" aria-label="Tool Categories">
          ${DOCK_ITEMS.map((item) => {
            const isActive =
              state.activeDock === item.id ||
              (item.id === 'bulldoze' && state.activeTool.kind === 'bulldoze');
            return `
              <button
                type="button"
                id="dock-${item.id}"
                class="zt-dock-btn ${item.id === 'bulldoze' ? 'bulldoze' : ''} ${isActive ? 'active' : ''}"
                data-action="select-dock"
                data-dock="${item.id}"
                aria-label="${item.label}"
              >
                ${item.icon}
                <span class="zt-dock-label">${item.label}</span>
              </button>
            `;
          }).join('')}
        </nav>
      </footer>
    `;
  }

  private searchButton(): string {
    return `<button type="button" id="btn-menu-search" class="zt-drawer-search" data-action="open-menu-search" aria-label="Search all menus">${ICONS.search}<span>Search</span></button>`;
  }

  private drawerButtons(): string {
    return `<div class="zt-drawer-header-right">${this.searchButton()}<button type="button" class="zt-drawer-collapse" data-action="collapse-dock" aria-label="Collapse Drawer">${ICONS.chevronDown}</button></div>`;
  }

  private menuCard(state: GameState, kind: MenuKind, id: string): string {
    switch (kind) {
      case 'animal':
        return this.animalCard(state, ANIMAL_CATALOG[id as AnimalId]);
      case 'terrain':
        return this.terrainCard(state, TERRAIN_MAP[id as keyof typeof TERRAIN_MAP]);
      case 'path':
        return this.pathCard(state, PATH_MAP[id as keyof typeof PATH_MAP]);
      case 'elevation':
        return this.elevationCard(state, ELEVATION_TOOLS.find((t) => t.id === id)!);
      case 'fence':
        return this.fenceCard(state, FENCE_CATALOG[id as FenceId]);
      case 'scenery':
        return this.sceneryCard(SCENERY_CATALOG[id as SceneryId]);
      case 'staff':
        return this.staffCard(state, STAFF_CATALOG[id as StaffRole]);
      case 'building':
        return this.buildingCard(state, BUILDING_CATALOG[id as BuildingId]);
      case 'land':
        return `
          <button type="button" id="search-land" class="zt-swatch-card" data-action="set-construction-tab" data-tab="land">
            <span class="zt-swatch-icon">${ICONS.raise}</span>
            <span class="zt-swatch-name">Buy Land</span>
            <span class="zt-swatch-sub">Opens page</span>
          </button>
        `;
    }
  }

  /** One box that finds anything on the build menus, whichever tab it is kept on. */
  private renderSearchDrawer(state: GameState): string {
    const q = this.searchQuery.trim();
    const found = searchMenus(q, state.enabledPacks);
    const body = !q
      ? `<div class="zt-search-ideas" id="menu-search-ideas">
          <p class="zt-biome-note">Type a name or a kind, or try one of these:</p>
          <div class="zt-biome-pills">${SEARCH_IDEAS.map((w) => `<button type="button" id="idea-${w.replace(' ', '-')}" class="zt-biome-pill" data-action="menu-search-for" data-word="${w}">${w}</button>`).join('')}</div>
        </div>`
      : found.count === 0
        ? `<div class="zt-phase-banner" id="menu-search-none">Nothing matches “${escapeHtml(q)}”. Try a shorter word, or a kind such as tree, fence or bird.</div>`
        : `${found.guessed ? `<p class="zt-biome-note" id="menu-search-guess">Nothing matches “${escapeHtml(q)}”. Did you mean:</p>` : ''}
          <div class="zt-palette-strip" id="menu-search-strip" role="listbox" aria-label="Search results">
            ${found.groups
              .map(
                (g, i) =>
                  `<div class="zt-strip-label" id="found-${i}" role="presentation"><span>${g.label.replace('&', '&amp;')}</span><b>${g.items.length}</b></div>${g.items.map((item) => this.menuCard(state, item.kind, item.id)).join('')}`,
              )
              .join('')}
          </div>`;
    return `
      <div class="zt-drawer zt-search-drawer" id="dock-drawer">
        <div class="zt-drawer-header" id="menu-search-bar">
          <div class="zt-menu-search">
            ${ICONS.search}
            <input type="search" id="menu-search-input" placeholder="Search all menus" value="${escapeHtml(this.searchQuery)}" maxlength="40"
              autocomplete="off" autocorrect="off" autocapitalize="off" spellcheck="false" enterkeyhint="search" aria-label="Search all menus" />
            <span class="sr-only" role="status">${q ? `${found.count} found` : ''}</span>
            ${this.searchQuery ? `<button type="button" id="btn-menu-search-clear" class="zt-menu-search-clear" data-action="clear-menu-search" aria-label="Clear search">${ICONS.close}</button>` : ''}
          </div>
          <button type="button" id="btn-menu-search-cancel" class="zt-subtab" data-action="close-menu-search">Cancel</button>
        </div>
        ${body}
      </div>
    `;
  }

  private openSearch(query: string): void {
    this.searchDock = this.store.getState().activeDock;
    this.searchQuery = query;
    this.render(this.store.getState());
    // Phones only bring the keyboard up if this happens during the tap itself
    document.getElementById('menu-search-input')?.focus();
  }

  private renderDockDrawer(state: GameState): string {
    const dock = state.activeDock;
    if (!dock) return '';
    if (this.searchDock) return this.renderSearchDrawer(state);

    if (dock === 'construction') {
      const sub = state.constructionTab;
      const activeBrush: BrushSize =
        state.activeTool.kind === 'terrain' ||
        state.activeTool.kind === 'elevation' ||
        state.activeTool.kind === 'bulldoze'
          ? state.activeTool.brushSize
          : this.lastBrushSize;
      const brushBar =
        sub === 'terrain' || sub === 'elevation'
          ? `
            <div class="zt-drawer-presets zt-drawer-brush-bar">
              <span class="zt-preset-caption">Brush:</span>
              <div class="zt-brush-group" role="group" aria-label="Terrain Brush Size">
                ${([1, 2, 3, 5] as const)
                  .map(
                    (sz) =>
                      `<button type="button" id="drawer-brush-${sz}" class="zt-brush-btn ${activeBrush === sz ? 'active' : ''}" data-action="set-brush" data-size="${sz}">${sz}×${sz}</button>`,
                  )
                  .join('')}
              </div>
            </div>
          `
          : '';
      let content = '';
      if (sub === 'terrain') {
        content = `
          ${brushBar}
          <div class="zt-palette-strip" role="listbox" aria-label="Terrain Brushes">
            ${TERRAIN_GROUPS.map((g) => {
              const list = TERRAIN_LIST.filter((t) => t.category === g.id);
              return `<div class="zt-strip-label" role="presentation"><span>${g.label}</span><b>${list.length}</b></div>${list.map((t) => this.terrainCard(state, t)).join('')}`;
            }).join('')}
          </div>
        `;
      } else if (sub === 'paths') {
        content = `
          <div class="zt-palette-strip" role="listbox" aria-label="Path Styles">
            ${PATH_GROUPS.map((g) => {
              const list = PATH_LIST.filter((p) => p.group === g.id);
              return `<div class="zt-strip-label" role="presentation"><span>${g.label}</span><b>${list.length}</b></div>${list.map((p) => this.pathCard(state, p)).join('')}`;
            }).join('')}
          </div>
        `;
      } else if (sub === 'land') {
        const offer = this.store.landOffer();
        content = `
          <div class="zt-land-card" id="land-card">
            <div><strong>Your zoo: ${this.store.map.width}×${this.store.map.height} tiles</strong>
            <p>${offer ? `Add ${offer.side} tiles on both sides and ${offer.back} at the back. That makes it ${offer.width}×${offer.height}.` : 'This is as large as a zoo can get.'}</p></div>
            ${offer ? `<button type="button" id="btn-buy-land" class="zt-action-btn" data-action="buy-land">Buy land${state.economy.unlimitedCash ? '' : ` · $${offer.cost.toLocaleString()}`}</button>` : ''}
          </div>
        `;
      } else {
        content = `
          ${brushBar}
          <div class="zt-palette-strip" role="listbox" aria-label="Elevation Tools">
            ${ELEVATION_TOOLS.map((a) => this.elevationCard(state, a)).join('')}
          </div>
        `;
      }

      return `
        <div class="zt-drawer" id="dock-drawer">
          <div class="zt-drawer-header">
            <div class="zt-subtabs" role="tablist">
              <button type="button" id="subtab-terrain" class="zt-subtab ${sub === 'terrain' ? 'active' : ''}" data-action="set-construction-tab" data-tab="terrain">Terrain (${TERRAIN_LIST.length})</button>
              <button type="button" id="subtab-paths" class="zt-subtab ${sub === 'paths' ? 'active' : ''}" data-action="set-construction-tab" data-tab="paths">Paths (${PATH_LIST.length})</button>
              <button type="button" id="subtab-elevation" class="zt-subtab ${sub === 'elevation' ? 'active' : ''}" data-action="set-construction-tab" data-tab="elevation">Elevation</button>
              <button type="button" id="subtab-land" class="zt-subtab ${sub === 'land' ? 'active' : ''}" data-action="set-construction-tab" data-tab="land">Land</button>
            </div>
            ${this.drawerButtons()}
          </div>
          ${content}
        </div>
      `;
    }

    if (dock === 'animals') {
      const packs = state.enabledPacks;
      const filterEx = state.animalFilterExhibitId
        ? this.store.exhibits.find((e) => e.id === state.animalFilterExhibitId) ?? null
        : null;
      const tab: AnimalRosterTab =
        state.animalRosterTab === 'dino' && !packs.dinoDigs
          ? 'base'
          : state.animalRosterTab === 'marine' && !packs.marineMania
            ? 'base'
            : state.animalRosterTab;

      const baseCount = ALL_ANIMALS.filter((a) => a.sourcePack === 'base').length;
      const worldCount = ALL_ANIMALS.filter((a) => a.sourcePack === 'world').length;
      const skyCount = ALL_ANIMALS.filter((a) => packs[a.pack] && onRosterTab(a, 'sky')).length;
      const bonusCount = ALL_ANIMALS.filter((a) => a.sourcePack === 'bonus').length;
      const dinoCount = ALL_ANIMALS.filter((a) => a.sourcePack === 'dino').length;
      const marineCount = ALL_ANIMALS.filter((a) => a.sourcePack === 'marine').length;
      const secretCount = ALL_ANIMALS.filter((a) => a.sourcePack === 'secret').length;

      const biomes: Array<{ id: string; label: string }> = [
        { id: 'all', label: 'All Biomes' },
        { id: 'Savannah', label: 'Savannah' },
        { id: 'Rainforest', label: 'Rainforest' },
        { id: 'Highland', label: 'Highland' },
        { id: 'Coniferous', label: 'Coniferous' },
        { id: 'Deciduous', label: 'Deciduous' },
        { id: 'Tundra', label: 'Tundra' },
        { id: 'Desert', label: 'Desert' },
        { id: 'Grassland', label: 'Grassland' },
        { id: 'Aquatic', label: 'Aquatic' },
        { id: 'Marine', label: 'Marine Tank' },
        { id: 'Aviary', label: 'Aviary' },
      ];

      const filterBanner = filterEx
        ? `
          <div class="zt-filter-banner" id="animal-filter-banner">
            <span>${filterEx.animalIds.length > 0 ? 'Gets along with everyone in' : 'Moving into'} <strong>${escapeHtml(filterEx.name)}</strong></span>
            <button type="button" id="btn-clear-animal-filter" class="zt-mini-btn secondary" data-action="clear-animal-filter">Show All</button>
          </div>
        `
        : '';

      const cardsHtml = this.renderAnimalCardsHtml(state);

      return `
        <div class="zt-drawer zt-animal-drawer" id="dock-drawer">
          <div class="zt-drawer-header">
            <div class="zt-subtabs zt-roster-tabs" role="tablist" aria-label="Species Packs">
              <button type="button" id="anipack-base" class="zt-subtab ${!filterEx && tab === 'base' ? 'active' : ''}" data-action="set-animal-roster-tab" data-tab="base">Classic (${baseCount})</button>
              <button type="button" id="anipack-world" class="zt-subtab ${!filterEx && tab === 'world' ? 'active' : ''}" data-action="set-animal-roster-tab" data-tab="world">World (${worldCount})</button>
              <button type="button" id="anipack-sky" class="zt-subtab ${!filterEx && tab === 'sky' ? 'active' : ''}" data-action="set-animal-roster-tab" data-tab="sky">Birds &amp; Flyers (${skyCount})</button>
              <button type="button" id="anipack-bonus" class="zt-subtab ${!filterEx && tab === 'bonus' ? 'active' : ''}" data-action="set-animal-roster-tab" data-tab="bonus">Bonus (${bonusCount})</button>
              ${
                packs.dinoDigs
                  ? `<button type="button" id="anipack-dinoDigs" class="zt-subtab ${!filterEx && tab === 'dino' ? 'active' : ''}" data-action="set-animal-roster-tab" data-tab="dino">Prehistoric (${dinoCount})</button>`
                  : ''
              }
              ${
                packs.marineMania
                  ? `<button type="button" id="anipack-marineMania" class="zt-subtab ${!filterEx && tab === 'marine' ? 'active' : ''}" data-action="set-animal-roster-tab" data-tab="marine">Marine (${marineCount})</button>`
                  : ''
              }
              <button type="button" id="anipack-secret" class="zt-subtab ${!filterEx && tab === 'secret' ? 'active' : ''}" data-action="set-animal-roster-tab" data-tab="secret">Secrets (${secretCount})</button>
            </div>
            <div class="zt-drawer-header-right">
              <div class="zt-sex-toggle" role="group" aria-label="Adopt Sex">
                <button type="button" id="btn-adopt-male" class="zt-sex-btn male ${state.adoptSex === 'M' ? 'active' : ''}" data-action="set-adopt-sex" data-sex="M" title="Adopt Male">♂</button>
                <button type="button" id="btn-adopt-female" class="zt-sex-btn female ${state.adoptSex === 'F' ? 'active' : ''}" data-action="set-adopt-sex" data-sex="F" title="Adopt Female">♀</button>
              </div>
              ${this.searchButton()}
              <button type="button" class="zt-drawer-collapse" data-action="collapse-dock" aria-label="Collapse Drawer">${ICONS.chevronDown}</button>
            </div>
          </div>
          <div class="zt-animal-filter-bar">
            <div class="zt-search-wrap">
              <input
                type="search"
                id="animal-search-input"
                class="zt-animal-search-input"
                placeholder="Search animals"
                value="${escapeHtml(state.animalSearchQuery)}"
                autocomplete="off"
                spellcheck="false"
                aria-label="Search species"
              />
              <button
                type="button"
                id="btn-clear-animal-search"
                class="zt-search-clear"
                data-action="clear-animal-search"
                aria-label="Clear search"
                style="display:${state.animalSearchQuery.trim() ? 'inline-flex' : 'none'};"
              >×</button>
            </div>
            <div class="zt-biome-pills" role="group" aria-label="Filter by Biome">
              ${biomes
                .map(
                  (b) => `
                <button
                  type="button"
                  id="biome-pill-${b.id.toLowerCase()}"
                  class="zt-biome-pill ${state.animalBiomeFilter === b.id ? 'active' : ''}"
                  data-action="set-animal-biome"
                  data-biome="${b.id}"
                >${b.label}</button>
              `,
                )
                .join('')}
            </div>
          </div>
          ${filterBanner}
          <div class="zt-palette-strip" id="animal-palette-strip" role="listbox" aria-label="Adoptable Species">
            ${cardsHtml}
          </div>
        </div>
      `;
    }

    if (dock === 'exhibits') {
      const packs = state.enabledPacks;
      const sub: ExhibitSubTab =
        state.exhibitTab === 'tanks' && !packs.marineMania ? 'fences' : state.exhibitTab;
      const presetBar =
        sub === 'fences' || sub === 'tanks' || sub === 'aviaries'
          ? `
            <div class="zt-drawer-presets">
              <span class="zt-preset-caption">Size:</span>
              ${this.renderEnclosurePresetButtons(state.enclosurePreset, true, 'drawer-preset')}
            </div>
          `
          : '';
      let content = '';
      if (sub === 'fences') {
        const landFences = ALL_FENCES.filter((f) => !f.isTankWall && !f.isAviary && packs[f.pack]);
        content = `
          ${presetBar}
          <div class="zt-palette-strip" role="listbox" aria-label="Land & Electrified Fences">
            ${landFences.map((f) => this.fenceCard(state, f)).join('')}
          </div>
        `;
      } else if (sub === 'tanks') {
        const tankWalls = ALL_FENCES.filter((f) => f.isTankWall && packs[f.pack]);
        const marineItems = ALL_SCENERY.filter((s) => s.kind === 'marine_item' && packs[s.pack]);
        content = `
          ${presetBar}
          <div class="zt-palette-strip" role="listbox" aria-label="Marine Mania Tanks & Props">
            ${tankWalls.map((f) => this.fenceCard(state, f)).join('')}
            ${this.reefGroups(marineItems).map((g) => this.renderSceneryGroup(g.label, g.items)).join('')}
          </div>
        `;
      } else if (sub === 'aviaries') {
        const walls = ALL_FENCES.filter((f) => f.isAviary && packs[f.pack]);
        content = `
          ${presetBar}
          <p class="zt-biome-note">Birds and pterosaurs live in here. Pick a wall, tap the map, and the see-through roof goes on by itself.</p>
          <div class="zt-palette-strip" role="listbox" aria-label="Aviaries and things to put in them">
            ${walls.map((f) => this.fenceCard(state, f)).join('')}
            ${this.renderSceneryGroup('Perches, nests and feeders', [...AVIARY_SCENERY])}
          </div>
        `;
      } else if (sub === 'biomes') {
        const biome = state.sceneryBiome === 'all' ? 'Savannah' : state.sceneryBiome;
        const residents = ALL_ANIMALS.filter((a) => packs[a.pack] && biomeOfAnimal(a) === biome);
        const here = ALL_SCENERY.filter((s) => packs[s.pack] && biomesOf(s).includes(biome));
        const groups = biome === 'Marine' ? this.reefGroups(here) : SCENERY_KINDS.map(({ kind, label }) => ({ label: label as string, items: here.filter((s) => s.kind === kind) }));
        groups.push({ label: 'Any biome', items: biome === 'Marine' ? [] : ALL_SCENERY.filter((s) => packs[s.pack] && biomesOf(s).length === 0) });
        content = `
          ${this.renderBiomePills(biome, false)}
          <p class="zt-biome-note">Home to ${residents.length} species: ${residents.slice(0, 5).map((a) => escapeHtml(a.shortName)).join(', ')}${residents.length > 5 ? ' and more' : ''}</p>
          <div class="zt-palette-strip" id="scenery-strip-biome-${biome}" role="listbox" aria-label="Items for ${biome}">
            ${groups.map((g) => this.renderSceneryGroup(g.label, g.items)).join('')}
          </div>
        `;
      } else {
        const kind =
          sub === 'foliage'
            ? 'foliage'
            : sub === 'rocks'
              ? 'rock'
              : sub === 'toys'
                ? 'toy'
                : sub === 'care'
                  ? 'care'
                  : 'shelter';
        const items = ALL_SCENERY.filter((s) => s.kind === kind && packs[s.pack]);
        const chosen = state.sceneryBiome === 'Marine' ? 'all' : state.sceneryBiome;
        const groups =
          chosen === 'all'
            ? BIOMES.map((b) => ({ label: b.id as string, items: items.filter((s) => biomesOf(s)[0] === b.id) }))
            : [{ label: chosen as string, items: items.filter((s) => biomesOf(s).includes(chosen)) }];
        groups.push({ label: 'Any biome', items: items.filter((s) => biomesOf(s).length === 0) });
        content = `
          ${this.renderBiomePills(chosen, true)}
          <div class="zt-palette-strip" id="scenery-strip-${sub}-${chosen}" role="listbox" aria-label="Exhibit Scenery">
            ${groups.map((g) => this.renderSceneryGroup(g.label, g.items)).join('')}
          </div>
        `;
      }

      return `
        <div class="zt-drawer" id="dock-drawer">
          <div class="zt-drawer-header">
            <div class="zt-subtabs" role="tablist">
              <button type="button" id="exsub-fences" class="zt-subtab ${sub === 'fences' ? 'active' : ''}" data-action="set-exhibit-tab" data-tab="fences">Fences</button>
              ${
                packs.marineMania
                  ? `<button type="button" id="exsub-tanks" class="zt-subtab ${sub === 'tanks' ? 'active' : ''}" data-action="set-exhibit-tab" data-tab="tanks">Marine Tanks</button>`
                  : ''
              }
              <button type="button" id="exsub-aviaries" class="zt-subtab ${sub === 'aviaries' ? 'active' : ''}" data-action="set-exhibit-tab" data-tab="aviaries">Aviaries</button>
              <button type="button" id="exsub-biomes" class="zt-subtab ${sub === 'biomes' ? 'active' : ''}" data-action="set-exhibit-tab" data-tab="biomes">By Biome</button>
              <button type="button" id="exsub-foliage" class="zt-subtab ${sub === 'foliage' ? 'active' : ''}" data-action="set-exhibit-tab" data-tab="foliage">Foliage</button>
              <button type="button" id="exsub-rocks" class="zt-subtab ${sub === 'rocks' ? 'active' : ''}" data-action="set-exhibit-tab" data-tab="rocks">Rocks</button>
              <button type="button" id="exsub-shelters" class="zt-subtab ${sub === 'shelters' ? 'active' : ''}" data-action="set-exhibit-tab" data-tab="shelters">Shelters</button>
              <button type="button" id="exsub-toys" class="zt-subtab ${sub === 'toys' ? 'active' : ''}" data-action="set-exhibit-tab" data-tab="toys">Toys</button>
              <button type="button" id="exsub-care" class="zt-subtab ${sub === 'care' ? 'active' : ''}" data-action="set-exhibit-tab" data-tab="care">Care</button>
            </div>
            ${this.drawerButtons()}
          </div>
          ${content}
        </div>
      `;
    }

    if (dock === 'staff') {
      const staffList = ALL_STAFF.filter((s) => state.enabledPacks[s.pack]);
      return `
        <div class="zt-drawer" id="dock-drawer">
          <div class="zt-drawer-header">
            <strong style="font-family:var(--zt-font-display);font-size:15px;color:var(--zt-text-gold);">
              Zoo Staff (${state.metrics.staffCount} active)
            </strong>
            ${this.drawerButtons()}
          </div>
          <div class="zt-palette-strip" role="listbox" aria-label="Zoo Staff">
            ${staffList.map((s) => this.staffCard(state, s)).join('')}
          </div>
        </div>
      `;
    }

    if (dock === 'buildings') {
      const tab = state.buildingTab;
      const buildingList = ALL_BUILDINGS.filter((b) => state.enabledPacks[b.pack] && (b.category ?? 'services') === tab);
      return `
        <div class="zt-drawer" id="dock-drawer">
          <div class="zt-drawer-header">
            <div class="zt-subtabs" role="tablist">
              ${BUILDING_TABS.map(
                (t) =>
                  `<button type="button" id="bldtab-${t.id}" class="zt-subtab ${tab === t.id ? 'active' : ''}" data-action="set-building-tab" data-tab="${t.id}">${t.label}</button>`,
              ).join('')}
            </div>
            ${this.drawerButtons()}
          </div>
          ${tab === 'transport' ? this.renderRailSetup() : ''}
          <div class="zt-palette-strip" role="listbox" aria-label="Guest Buildings">
            ${buildingList.map((b) => this.buildingCard(state, b)).join('')}${tab === 'transport' ? this.stationCards() : ''}
          </div>
        </div>
      `;
    }

    if (dock === 'finances') {
      const e = state.economy;
      const m = state.metrics;
      const earnedAwards = state.awards.filter((a) => a.unlocked).length;
      return `
        <div class="zt-drawer" id="dock-drawer">
          <div class="zt-drawer-header">
            <strong style="font-family:var(--zt-font-display);font-size:15px;color:var(--zt-text-gold);">
              Zoo Finances &amp; Management
            </strong>
            <button type="button" class="zt-drawer-collapse" data-action="collapse-dock" aria-label="Collapse Drawer">${ICONS.chevronDown}</button>
          </div>
          <div class="zt-overview-launch-row">
            <button type="button" id="btn-open-overview-finances" class="zt-action-btn" data-action="open-overview" data-tab="finances">P&amp;L &amp; Loans</button>
            <button type="button" id="btn-open-overview-awards" class="zt-action-btn secondary" data-action="open-overview" data-tab="awards">Awards (${earnedAwards}/${state.awards.length})</button>
            <button type="button" id="btn-open-overview-research" class="zt-action-btn secondary" data-action="open-overview" data-tab="research">Research</button>
            <button type="button" id="btn-open-overview-directory" class="zt-action-btn secondary" data-action="open-overview" data-tab="directory">Directory</button>
          </div>
          ${this.renderFunding(state, 'dock')}
          <div class="zt-info-grid">
            <div class="zt-info-tile">
              <div class="zt-info-k">Admission Ticket</div>
              <div class="zt-finance-row">
                <button type="button" class="zt-mini-btn secondary" data-action="admission-down">-$5</button>
                <strong style="font-size:14px;">$${e.admissionPrice}</strong>
                <button type="button" class="zt-mini-btn secondary" data-action="admission-up">+$5</button>
              </div>
            </div>
            <div class="zt-info-tile">
              <div class="zt-info-k">Bank Loan ($${e.loanBalance.toLocaleString()})</div>
              <div class="zt-finance-row">
                <button type="button" class="zt-mini-btn" data-action="take-loan">+$5k</button>
                <button type="button" class="zt-mini-btn secondary" data-action="repay-loan">Repay</button>
              </div>
            </div>
            <div class="zt-info-tile">
              <div class="zt-info-k">Happiness / Best Show</div>
              <div class="zt-info-v">${m.animalHappiness}% · ${m.guestHappiness}% · Show ${m.bestShowRating}%</div>
            </div>
            <div class="zt-info-tile">
              <div class="zt-info-k">Research Funding</div>
              <div class="zt-info-v">${state.research.fundingLevel.toUpperCase()} ($${state.research.monthlyCost}/mo)</div>
            </div>
          </div>
        </div>
      `;
    }

    return `
      <div class="zt-drawer" id="dock-drawer">
        <div class="zt-drawer-header">
          <strong style="font-family:var(--zt-font-display);font-size:15px;color:var(--zt-danger);">
            Bulldoze & Clear Tool Active
          </strong>
          <button type="button" class="zt-drawer-collapse" data-action="collapse-dock" aria-label="Collapse Drawer">${ICONS.chevronDown}</button>
        </div>
        <div class="zt-phase-banner">
          Drag over fences, tank walls, scenery, shops, paths, or hills to clear them ($5/tile). Entrance plaza tiles are protected.
        </div>
      </div>
    `;
  }

  private renderOverviewModal(state: GameState): string {
    const e = state.economy;
    const m = state.metrics;
    let bodyHtml = '';

    if (this.overviewTab === 'finances') {
      const cur = e.currentMonthLedger;
      const prev = e.lastMonthLedger;
      const curInc = cur.admissions + cur.concessions + cur.gifts + cur.sales;
      const prevInc = prev.admissions + prev.concessions + prev.gifts + prev.sales;

      const curAnimUpkeep = this.store.animals.reduce(
        (acc, a) => acc + (ANIMAL_CATALOG[a.speciesId]?.monthlyUpkeep ?? 80),
        0,
      );
      const curBldgUpkeep = this.store.buildings.reduce(
        (acc, b) => acc + (BUILDING_CATALOG[b.buildingId]?.monthlyUpkeep ?? 15),
        0,
      );
      const curStaffUpkeep = this.store.staff.reduce(
        (acc, s) => acc + STAFF_CATALOG[s.role].monthlySalary,
        0,
      );
      const curLoanInt = Math.round(e.loanBalance * 0.02);
      const curResCost = state.research.monthlyCost;
      const curExp =
        curAnimUpkeep + curBldgUpkeep + curStaffUpkeep + curLoanInt + curResCost + cur.constructionCosts;
      const prevExp =
        prev.animalUpkeep +
        prev.buildingUpkeep +
        prev.staffSalaries +
        prev.loanInterest +
        prev.researchCosts +
        prev.constructionCosts;

      const curNet = curInc - curExp;
      const prevNet = prevInc - prevExp;
      const admFb = getAdmissionFeedback(e.admissionPrice, m.zooRating);

      const fmt = (n: number) => `$${Math.round(n).toLocaleString()}`;
      const fmtSigned = (n: number) => `${n >= 0 ? '+' : '-'}$${Math.abs(Math.round(n)).toLocaleString()}`;

      bodyHtml = `
        ${this.renderFunding(state, 'page')}
        <div class="zt-overview-card">
          <div class="zt-price-control-head">
            <span>Zoo Admission Price: <strong id="admission-price-readout">$${e.admissionPrice}</strong></span>
            <span class="zt-badge">Rating ${m.zooRating}%</span>
          </div>
          <input
            type="range"
            id="admission-price-slider"
            class="zt-range-slider"
            min="5"
            max="50"
            step="1"
            value="${e.admissionPrice}"
            aria-label="Zoo Admission Price"
          />
          <div id="admission-value-feedback" class="zt-fairness-note ${admFb.tone}">${admFb.label}</div>
        </div>

        <div class="zt-overview-card">
          <div class="zt-overview-card-title">Past Months</div>
          ${renderFinanceHistory(e.history ?? [])}
        </div>

        <div class="zt-overview-card">
          <div class="zt-overview-card-title">Monthly Profit &amp; Loss (P&amp;L)</div>
          <table class="zt-pnl-table" aria-label="Monthly Financial Statement">
            <thead>
              <tr>
                <th>Line Item</th>
                <th>This Month</th>
                <th>Last Month</th>
              </tr>
            </thead>
            <tbody>
              <tr><td>Admissions</td><td class="pos">${fmt(cur.admissions)}</td><td class="pos">${fmt(prev.admissions)}</td></tr>
              <tr><td>Food &amp; Drinks</td><td class="pos">${fmt(cur.concessions)}</td><td class="pos">${fmt(prev.concessions)}</td></tr>
              <tr><td>Souvenirs &amp; Gifts</td><td class="pos">${fmt(cur.gifts)}</td><td class="pos">${fmt(prev.gifts)}</td></tr>
              <tr><td>Animals Sold</td><td class="pos">${fmt(cur.sales)}</td><td class="pos">${fmt(prev.sales)}</td></tr>
              <tr class="subtotal"><td>Total Income</td><td class="pos">${fmt(curInc)}</td><td class="pos">${fmt(prevInc)}</td></tr>
              <tr><td>Animal Upkeep (est.)</td><td class="neg">-${fmt(curAnimUpkeep)}</td><td class="neg">-${fmt(prev.animalUpkeep)}</td></tr>
              <tr><td>Building Upkeep (est.)</td><td class="neg">-${fmt(curBldgUpkeep)}</td><td class="neg">-${fmt(prev.buildingUpkeep)}</td></tr>
              <tr><td>Staff Salaries (est.)</td><td class="neg">-${fmt(curStaffUpkeep)}</td><td class="neg">-${fmt(prev.staffSalaries)}</td></tr>
              <tr><td>Research &amp; Conservation</td><td class="neg">-${fmt(curResCost)}</td><td class="neg">-${fmt(prev.researchCosts)}</td></tr>
              <tr><td>Loan Interest (2%/mo)</td><td class="neg">-${fmt(curLoanInt)}</td><td class="neg">-${fmt(prev.loanInterest)}</td></tr>
              <tr><td>Construction &amp; Adoptions</td><td class="neg">-${fmt(cur.constructionCosts)}</td><td class="neg">-${fmt(prev.constructionCosts)}</td></tr>
              <tr class="net">
                <td>Net Profit / Loss</td>
                <td class="${curNet >= 0 ? 'pos' : 'neg'}">${fmtSigned(curNet)}</td>
                <td class="${prevNet >= 0 ? 'pos' : 'neg'}">${fmtSigned(prevNet)}</td>
              </tr>
            </tbody>
          </table>
        </div>

        <div class="zt-overview-card">
          <div class="zt-price-control-head">
            <span>Bank Loans Balance: <strong>$${e.loanBalance.toLocaleString()}</strong></span>
            <span class="zt-badge">Max $25,000 · 2%/mo</span>
          </div>
          <div class="zt-btn-row" style="margin-top:8px;">
            <button type="button" id="btn-overview-borrow" class="zt-action-btn" data-action="take-loan" ${e.loanBalance >= 25000 ? 'disabled' : ''}>Borrow +$5,000</button>
            <button type="button" id="btn-overview-repay" class="zt-action-btn secondary" data-action="repay-loan" ${e.loanBalance <= 0 ? 'disabled' : ''}>Repay $5,000</button>
          </div>
        </div>
      `;
    } else if (this.overviewTab === 'awards') {
      const rb = m.ratingBreakdown;
      const factorBar = (label: string, score: number, max: number, weightLabel: string) => {
        const pct = Math.max(0, Math.min(100, Math.round((score / max) * 100)));
        const cls = pct < 35 ? 'danger' : pct < 65 ? 'warn' : '';
        return `
          <div class="zt-meter-row">
            <div class="zt-meter-head">
              <span>${label} <small>(${weightLabel})</small></span>
              <span><strong>${score}</strong> / ${max}</span>
            </div>
            <div class="zt-meter-bar"><div class="zt-meter-fill ${cls}" style="width:${pct}%"></div></div>
          </div>
        `;
      };
      const unlockedCount = state.awards.filter((a) => a.unlocked).length;

      bodyHtml = `
        <div class="zt-overview-card">
          <div class="zt-rating-hero">
            <div class="zt-rating-circle">
              <strong>${m.zooRating}</strong>
              <span>/ 100</span>
            </div>
            <div class="zt-rating-hero-copy">
              <div class="zt-overview-card-title" style="margin-bottom:2px;">Live Zoo Rating Formula</div>
              <p>Higher Zoo Rating organically increases guest spawn rate at the main entrance and raises fair admission prices.</p>
            </div>
          </div>
          <div class="zt-rating-bars">
            ${factorBar('Animal Happiness', rb.animalScore, 40, '40%')}
            ${factorBar('Guest Happiness', rb.guestScore, 35, '35%')}
            ${factorBar('Species Variety & Appeal', rb.varietyScore, 15, '15%')}
            ${factorBar('Cleanliness & Safety', rb.cleanlinessScore, 10, '10%')}
          </div>
        </div>

        <div class="zt-overview-card">
          <div class="zt-overview-card-title">Zoo Tycoon Awards &amp; Grants (${unlockedCount}/${state.awards.length})</div>
          <div class="zt-award-list">
            ${state.awards
              .map(
                (aw) => `
                  <div class="zt-award-row ${aw.unlocked ? 'unlocked' : ''}">
                    <div class="zt-award-top">
                      <strong>${aw.unlocked ? '🏆 ' : '🔒 '}${escapeHtml(aw.title)}</strong>
                      <span class="zt-award-grant">${aw.unlocked ? `Earned ${aw.unlockedDate ?? ''}` : `+$${aw.cashGrant.toLocaleString()}`}</span>
                    </div>
                    <div class="zt-award-desc">${escapeHtml(aw.description)}</div>
                  </div>
                `,
              )
              .join('')}
          </div>
        </div>
      `;
    } else if (this.overviewTab === 'research') {
      const r = state.research;
      const isCons = this.programSubTab === 'conservation';
      const activeCats = isCons ? CONSERVATION_CATEGORIES : RESEARCH_CATEGORIES;
      const currentFunding = isCons ? r.conservationFunding : r.researchFunding;
      const costTable = isCons ? CONSERVATION_FUNDING_COST : RESEARCH_FUNDING_COST;
      const fundingAction = isCons ? 'set-conservation-funding' : 'set-research-funding';

      const resUnlockedCount = RESEARCH_PROJECTS.filter(
        (p) => p.group === 'research' && r.unlockedIds.includes(p.id),
      ).length;
      const consUnlockedCount = RESEARCH_PROJECTS.filter(
        (p) => p.group === 'conservation' && r.unlockedIds.includes(p.id),
      ).length;

      const levels: Array<{ id: ResearchFundingLevel; label: string; sub: string }> = [
        { id: 'none', label: 'None', sub: '$0/mo' },
        { id: 'low', label: 'Low', sub: `$${costTable.low}/mo` },
        { id: 'medium', label: 'Medium', sub: `$${costTable.medium}/mo` },
        { id: 'high', label: 'High', sub: `$${costTable.high}/mo` },
      ];

      bodyHtml = `
        <div class="zt-program-split-tabs" role="tablist" aria-label="Research or Conservation Programs">
          <button
            type="button"
            id="prog-tab-research"
            class="zt-dir-subtab ${!isCons ? 'active' : ''}"
            data-action="set-program-tab"
            data-group="research"
          >
            Research (${resUnlockedCount}/${RESEARCH_PROJECTS.filter((p) => p.group === 'research').length})
          </button>
          <button
            type="button"
            id="prog-tab-conservation"
            class="zt-dir-subtab ${isCons ? 'active' : ''}"
            data-action="set-program-tab"
            data-group="conservation"
          >
            Conservation (${consUnlockedCount}/${RESEARCH_PROJECTS.filter((p) => p.group === 'conservation').length})
          </button>
        </div>

        <div class="zt-overview-card">
          <div class="zt-overview-card-head">
            <span class="zt-pill-header">${isCons ? 'Conservation Funding' : 'Research Funding'}</span>
            <span class="zt-badge">Total: $${r.monthlyCost.toLocaleString()}/mo</span>
          </div>
          <div class="zt-funding-grid" role="group" aria-label="${isCons ? 'Conservation' : 'Research'} Funding Level">
            ${levels
              .map(
                (lv) => `
                  <button
                    type="button"
                    id="btn-${isCons ? 'cons' : 'res'}-funding-${lv.id}"
                    class="zt-funding-btn ${currentFunding === lv.id ? 'active' : ''}"
                    data-action="${fundingAction}"
                    data-level="${lv.id}"
                  >
                    <strong>${lv.label}</strong>
                    <span>${lv.sub}</span>
                  </button>
                `,
              )
              .join('')}
          </div>
        </div>

        <div class="zt-overview-card">
          <div class="zt-overview-card-head">
            <span class="zt-pill-header">${isCons ? 'Conservation Programs' : 'Research Programs'}</span>
            <span class="zt-program-hint">Tap to toggle ON / OFF</span>
          </div>
          <div class="zt-program-toggle-list" id="program-toggle-list">
            ${activeCats
              .map((cat) => {
                const proj = currentProject(cat.id, r.unlockedIds);
                const done = Boolean(proj && r.unlockedIds.includes(proj.id));
                const isOn = Boolean(r.activeCategories[cat.id]);
                const pts = r.categoryPoints[cat.id] ?? 0;
                const req = proj?.pointsRequired ?? 50;
                const pct = done ? 100 : Math.min(100, Math.round((pts / Math.max(1, req)) * 100));
                return `
                  <button
                    type="button"
                    id="prog-toggle-${cat.id}"
                    class="zt-program-row ${done ? 'unlocked' : isOn ? 'on' : ''}"
                    data-action="toggle-program-category"
                    data-category="${cat.id}"
                  >
                    <div class="zt-program-row-top">
                      <span class="zt-program-name">
                        <strong>${done ? '✓ ' : ''}${escapeHtml(cat.label)}</strong>
                        <small>${escapeHtml(proj?.title ?? cat.shortDesc)}</small>
                      </span>
                      <span class="zt-duty-pill ${done ? 'done' : ''}">
                        ${done ? (proj?.bonusTag ?? 'DONE') : isOn ? 'ON' : 'OFF'}
                      </span>
                    </div>
                    <div class="zt-program-row-desc">${escapeHtml(proj?.description ?? cat.shortDesc)}</div>
                    <div class="zt-program-progress-row">
                      <div class="zt-meter-bar" style="flex:1;"><div class="zt-meter-fill" style="width:${pct}%"></div></div>
                      <span class="zt-program-pct">${done ? '100%' : `${pct}%`}</span>
                    </div>
                  </button>
                `;
              })
              .join('')}
          </div>
        </div>
      `;
    } else {
      let dirContent = '';
      if (this.directorySubTab === 'animals') {
        const sorted = [...this.store.animals].sort((a, b) => {
          if (this.animalSortBy === 'happiness') return a.happiness - b.happiness;
          if (this.animalSortBy === 'suitability') return a.suitability - b.suitability;
          return a.name.localeCompare(b.name);
        });
        dirContent = `
          <div class="zt-dir-sort-row">
            <span>Sort:</span>
            <button type="button" id="sort-ani-happiness" class="zt-mini-btn ${this.animalSortBy === 'happiness' ? '' : 'secondary'}" data-action="set-animal-sort" data-sort="happiness">Lowest Joy</button>
            <button type="button" id="sort-ani-suitability" class="zt-mini-btn ${this.animalSortBy === 'suitability' ? '' : 'secondary'}" data-action="set-animal-sort" data-sort="suitability">Lowest Suit.</button>
            <button type="button" id="sort-ani-name" class="zt-mini-btn ${this.animalSortBy === 'name' ? '' : 'secondary'}" data-action="set-animal-sort" data-sort="name">Name</button>
          </div>
          <div class="zt-dir-list">
            ${
              sorted.length > 0
                ? sorted
                    .map((a) => {
                      const cfg = ANIMAL_CATALOG[a.speciesId];
                      const thumb = this.sprites.getAnimalThumbUrl(a.speciesId);
                      const joyCls = a.happiness < 45 ? 'danger' : a.happiness < 70 ? 'warn' : 'good';
                      return `
                        <button type="button" class="zt-dir-row" data-action="directory-jump" data-kind="animal" data-id="${a.id}">
                          <span class="zt-dir-thumb"><img src="${thumb}" alt="" /></span>
                          <span class="zt-dir-main">
                            <strong>${escapeHtml(a.name)}</strong>
                            <span>${cfg.shortName} · ${a.aiState}</span>
                          </span>
                          <span class="zt-dir-metrics">
                            <span class="zt-dir-pill ${joyCls}">Joy ${Math.round(a.happiness)}%</span>
                            <span class="zt-dir-pill">Suit ${Math.round(a.suitability)}%</span>
                          </span>
                        </button>
                      `;
                    })
                    .join('')
                : `<div class="zt-dir-empty">No animals adopted yet. Build an exhibit and adopt from the Animals dock!</div>`
            }
          </div>
        `;
      } else if (this.directorySubTab === 'buildings') {
        const earning = [...this.store.buildings]
          .filter((b) => BUILDING_CATALOG[b.buildingId]?.serviceType !== 'decor')
          .sort((p, q) => (q.monthlyRevenue ?? 0) - (p.monthlyRevenue ?? 0));
        dirContent = `
          <div class="zt-dir-list">
            ${
              earning.length > 0
                ? earning
                    .map((b) => {
                      const cfg = BUILDING_CATALOG[b.buildingId];
                      const net = (b.monthlyRevenue ?? 0) - cfg.monthlyUpkeep;
                      const sells = cfg.pricePerUse > 0 || b.buildingId === 'donation_box' || b.buildingId === 'compost_yard';
                      return `
                        <button type="button" class="zt-dir-row" data-action="directory-jump" data-kind="building" data-id="${b.id}">
                          <span class="zt-dir-thumb"><img src="${this.sprites.getBuildingThumbUrl(b.buildingId)}" alt="" /></span>
                          <span class="zt-dir-main">
                            <strong>${cfg.name}</strong>
                            <span>${b.totalVisits.toLocaleString()} visits${cfg.pricePerUse > 0 ? ` · $${b.itemPrice ?? cfg.pricePerUse}` : ''}</span>
                          </span>
                          <span class="zt-dir-metrics">
                            <span class="zt-dir-pill ${sells && net >= 0 ? 'good' : ''}">${sells ? `$${(b.monthlyRevenue ?? 0).toLocaleString()} this month · costs $${cfg.monthlyUpkeep}` : `$${cfg.monthlyUpkeep}/mo upkeep`}</span>
                          </span>
                        </button>
                      `;
                    })
                    .join('')
                : `<div class="zt-dir-empty">No shops or attractions yet. Find them under Guest in the dock.</div>`
            }
          </div>
        `;
      } else if (this.directorySubTab === 'guests') {
        // What the crowd is thinking, most common first
        const said = new Map<string, { count: number; tone: string; guestId: string }>();
        for (const gst of this.store.guests) {
          const last = gst.thoughts[0]?.text === gst.thought ? gst.thoughts[0] : gst.thoughts.find((t) => t.text === gst.thought);
          if (!gst.thought) continue;
          const entry = said.get(gst.thought) ?? { count: 0, tone: last?.tone ?? 'neutral', guestId: gst.id };
          entry.count++;
          said.set(gst.thought, entry);
        }
        const rows = [...said].sort((p, q) => q[1].count - p[1].count).slice(0, 24);
        dirContent = `
          <div class="zt-dir-list">
            ${
              rows.length > 0
                ? rows
                    .map(
                      ([text, e]) => `
                        <button type="button" class="zt-dir-row" data-action="directory-jump" data-kind="guest" data-id="${e.guestId}">
                          <span class="zt-dir-main"><strong>${escapeHtml(text)}</strong></span>
                          <span class="zt-dir-metrics"><span class="zt-dir-pill ${e.tone === 'good' ? 'good' : e.tone === 'bad' ? 'danger' : ''}">${e.count} guest${e.count === 1 ? '' : 's'}</span></span>
                        </button>
                      `,
                    )
                    .join('')
                : `<div class="zt-dir-empty">Nobody is in the park yet.</div>`
            }
          </div>
        `;
      } else if (this.directorySubTab === 'staff') {
        dirContent = `
          <div class="zt-dir-list">
            ${
              this.store.staff.length > 0
                ? this.store.staff
                    .map((st) => {
                      const cfg = STAFF_CATALOG[st.role];
                      const thumb = this.sprites.getStaffThumbUrl(st.role);
                      return `
                        <button type="button" class="zt-dir-row" data-action="directory-jump" data-kind="staff" data-id="${st.id}">
                          <span class="zt-dir-thumb"><img src="${thumb}" alt="" /></span>
                          <span class="zt-dir-main">
                            <strong>${escapeHtml(st.name)}</strong>
                            <span>${cfg.shortName} · ${escapeHtml(st.status)}</span>
                          </span>
                          <span class="zt-dir-metrics">
                            <span class="zt-dir-pill">$${cfg.monthlySalary}/m</span>
                            <span class="zt-dir-pill">${st.assignedExhibitIds.length > 0 ? `${st.assignedExhibitIds.length} ex.` : 'All'}</span>
                          </span>
                        </button>
                      `;
                    })
                    .join('')
                : `<div class="zt-dir-empty">No staff hired yet. Hire Zookeepers, Maintenance, Scientists, or Trainers from the Staff dock.</div>`
            }
          </div>
        `;
      } else {
        dirContent = `
          <div class="zt-dir-list">
            ${
              this.store.exhibits.length > 0
                ? this.store.exhibits
                    .map((ex) => {
                      const suitCls =
                        ex.animalIds.length === 0
                          ? ''
                          : ex.overallSuitability < 50
                            ? 'danger'
                            : ex.overallSuitability < 75
                              ? 'warn'
                              : 'good';
                      const typeTag = ex.isTank
                        ? 'Marine Tank'
                        : ex.isElectrified
                          ? ex.isPowered
                            ? 'Electric · ON'
                            : 'Electric · OUT'
                          : 'Land Exhibit';
                      return `
                        <button type="button" class="zt-dir-row" data-action="directory-jump" data-kind="exhibit" data-id="${ex.id}">
                          <span class="zt-dir-main">
                            <strong>${escapeHtml(ex.name)}</strong>
                            <span>${typeTag} · ${ex.tiles.length} tiles · ${ex.animalIds.length} animals</span>
                          </span>
                          <span class="zt-dir-metrics">
                            <span class="zt-dir-pill ${suitCls}">${ex.animalIds.length > 0 ? `Suit ${ex.overallSuitability}%` : 'Empty'}</span>
                            <span class="zt-dir-pill ${ex.avgFenceHealth < 70 ? 'danger' : ''}">Fence ${ex.avgFenceHealth}%</span>
                          </span>
                        </button>
                      `;
                    })
                    .join('')
                : `<div class="zt-dir-empty">No closed exhibits or marine tanks built yet.</div>`
            }
          </div>
        `;
      }

      bodyHtml = `
        <div class="zt-dir-subtabs" role="tablist">
          <button type="button" id="dir-tab-animals" class="zt-dir-subtab ${this.directorySubTab === 'animals' ? 'active' : ''}" data-action="set-directory-tab" data-subtab="animals">Animals (${this.store.animals.length})</button>
          <button type="button" id="dir-tab-staff" class="zt-dir-subtab ${this.directorySubTab === 'staff' ? 'active' : ''}" data-action="set-directory-tab" data-subtab="staff">Staff (${this.store.staff.length})</button>
          <button type="button" id="dir-tab-exhibits" class="zt-dir-subtab ${this.directorySubTab === 'exhibits' ? 'active' : ''}" data-action="set-directory-tab" data-subtab="exhibits">Exhibits (${this.store.exhibits.length})</button>
          <button type="button" id="dir-tab-buildings" class="zt-dir-subtab ${this.directorySubTab === 'buildings' ? 'active' : ''}" data-action="set-directory-tab" data-subtab="buildings">Buildings (${this.store.buildings.filter((b) => BUILDING_CATALOG[b.buildingId]?.serviceType !== 'decor').length})</button>
          <button type="button" id="dir-tab-guests" class="zt-dir-subtab ${this.directorySubTab === 'guests' ? 'active' : ''}" data-action="set-directory-tab" data-subtab="guests">Guests (${this.store.guests.length})</button>
        </div>
        ${dirContent}
      `;
    }

    return `
      <div class="zt-modal-backdrop" data-action="close-overview-backdrop">
        <div class="zt-modal zt-overview-modal" id="zoo-overview-modal" role="dialog" aria-modal="true" aria-label="Zoo Management Overview">
          <div class="zt-modal-head">
            <h2>${escapeHtml(state.zooName)} · Overview</h2>
            <button type="button" id="btn-close-overview" class="zt-inspector-close" data-action="close-overview" aria-label="Close Overview">${ICONS.close}</button>
          </div>
          <div class="zt-modal-tabs zt-overview-tabs" role="tablist">
            <button type="button" id="ov-tab-finances" class="zt-modal-tab ${this.overviewTab === 'finances' ? 'active' : ''}" data-action="set-overview-tab" data-tab="finances">Finances</button>
            <button type="button" id="ov-tab-awards" class="zt-modal-tab ${this.overviewTab === 'awards' ? 'active' : ''}" data-action="set-overview-tab" data-tab="awards">Rating</button>
            <button type="button" id="ov-tab-research" class="zt-modal-tab ${this.overviewTab === 'research' ? 'active' : ''}" data-action="set-overview-tab" data-tab="research">Research</button>
            <button type="button" id="ov-tab-directory" class="zt-modal-tab ${this.overviewTab === 'directory' ? 'active' : ''}" data-action="set-overview-tab" data-tab="directory">Directory</button>
          </div>
          <div class="zt-overview-body">
            ${bodyHtml}
          </div>
        </div>
      </div>
    `;
  }

  private renderPauseModal(state: GameState): string {
    const zoomPct = Math.round(this.store.camera.zoom * 100);
    const minPct = Math.round(this.store.camera.minZoom * 100);
    const maxPct = Math.round(this.store.camera.maxZoom * 100);

    const exitBlock = this.confirmExitUnsaved
      ? `
        <div class="zt-unsaved-box" id="pause-unsaved-confirm">
          <p><strong>Unsaved Changes</strong> — Save "${state.zooName}" before returning to the Main Menu?</p>
          <div class="zt-btn-row">
            <button type="button" id="btn-exit-save" class="zt-action-btn" data-action="pause-save-and-exit">Save &amp; Exit</button>
            <button type="button" id="btn-exit-discard" class="zt-action-btn danger" data-action="pause-discard-exit">Exit Without Saving</button>
          </div>
          <button type="button" id="btn-exit-cancel" class="zt-action-btn secondary" data-action="pause-cancel-exit">Cancel</button>
        </div>
      `
      : `
        <div class="zt-btn-row">
          <button type="button" id="btn-pause-exit" class="zt-action-btn danger" data-action="pause-request-exit">
            ${ICONS.exit}
            <span>Exit to Main Menu</span>
          </button>
        </div>
      `;

    return `
      <div class="zt-modal-backdrop" data-action="close-pause-backdrop">
        <div class="zt-modal" id="pause-modal" role="dialog" aria-modal="true" aria-label="Game Menu">
          <div class="zt-modal-head">
            <h2>${state.zooName}</h2>
            <button type="button" class="zt-inspector-close" data-action="close-pause" aria-label="Resume Game">${ICONS.close}</button>
          </div>

          <div class="zt-pause-section">
            <div class="zt-pause-row">
              <h3>Save Zoo</h3>
              <span style="font-size:11px;color:${state.hasUnsavedChanges ? '#ffd459' : '#a7f24b'};">
                ${state.hasUnsavedChanges ? 'Unsaved changes' : 'All changes saved'}
              </span>
            </div>
            <div class="zt-btn-row">
              <button type="button" id="btn-pause-save" class="zt-action-btn" data-action="pause-save-zoo">
                ${ICONS.save}
                <span>Save Zoo</span>
              </button>
              <button type="button" id="btn-pause-export" class="zt-action-btn secondary" data-action="export-json">
                <span>Export .json</span>
              </button>
            </div>
          </div>

          ${this.renderMusicSection(state)}

          <div class="zt-pause-section">
            <h3>Settings (Audio &amp; Zoom)</h3>
            <div class="zt-pause-row">
              <span>All Sound</span>
              <button
                type="button"
                id="btn-pause-audio"
                class="zt-mini-btn ${state.isMuted ? 'secondary' : ''}"
                data-action="toggle-mute"
              >
                ${state.isMuted ? 'Muted' : 'Audio ON'}
              </button>
            </div>
            <div class="zt-pause-row">
              <span>Camera Zoom (<strong id="pause-zoom-readout">${zoomPct}%</strong>)</span>
              <div class="zt-zoom-controls-inline">
                <button type="button" id="btn-pause-zoom-out" class="zt-mini-btn secondary" data-action="pause-zoom-out">-</button>
                <button type="button" id="btn-pause-zoom-in" class="zt-mini-btn secondary" data-action="pause-zoom-in">+</button>
                <button type="button" id="btn-pause-zoom-reset" class="zt-mini-btn secondary" data-action="pause-zoom-reset">Reset</button>
              </div>
            </div>
            <input
              type="range"
              id="pause-zoom-slider"
              class="zt-range-slider"
              min="${minPct}"
              max="${maxPct}"
              step="5"
              value="${zoomPct}"
              aria-label="Camera Zoom Slider"
            />
            <div class="zt-pause-row">
              <span>Map Overlays</span>
              <div class="zt-zoom-controls-inline">
                <button type="button" class="zt-mini-btn ${state.showMiniMap ? '' : 'secondary'}" data-action="toggle-minimap">Mini-Map</button>
                <button type="button" class="zt-mini-btn ${state.showGrid ? '' : 'secondary'}" data-action="toggle-grid">Tile Grid</button>
              </div>
            </div>
          </div>

          <div class="zt-btn-row" style="margin-bottom:10px;">
            <button type="button" id="btn-pause-resume" class="zt-action-btn" data-action="close-pause">Resume Zoo</button>
          </div>

          ${exitBlock}
        </div>
      </div>
    `;
  }

  private renderObjectivesModal(state: GameState): string {
    const sc = state.scenario;
    const completedScenarios = new Set(getCompletedScenarios());
    const statusBanner =
      sc.status === 'won'
        ? `<div class="zt-status-banner won">Victory! You completed ${sc.title} and earned the Zoo Director Award!</div>`
        : sc.status === 'failed'
          ? `<div class="zt-status-banner failed">Time's up on ${sc.title}! Retry or return to the Main Menu below.</div>`
          : '';

    let bodyHtml = '';

    if (this.modalTab === 'goals') {
      bodyHtml = `
        ${statusBanner}
        <p class="zt-modal-desc">
          ${sc.description}
          ${sc.monthLimit ? ` <strong>Month ${sc.elapsedMonths + 1} of ${sc.monthLimit}.</strong>` : ''}
        </p>
        <div class="zt-obj-list">
          ${sc.objectives
            .map((o) => {
              const isZeroRule = o.id === 'zero_escapes';
              const pct = isZeroRule || o.id === 'loan_free'
                ? o.completed
                  ? 100
                  : 0
                : Math.max(0, Math.min(100, Math.round((o.current / Math.max(1, o.target)) * 100)));
              const fmtVal = (n: number) =>
                o.unit === '$' ? `${n < 0 ? '-' : ''}$${Math.abs(n).toLocaleString()}` : `${n}${o.unit ?? ''}`;
              const rightText = isZeroRule
                ? `${o.current} active`
                : o.id === 'loan_free'
                  ? `${fmtVal(o.current)} owed`
                  : `${fmtVal(o.current)} / ${fmtVal(o.target)}`;
              return `
                <div class="zt-obj-row ${o.completed ? 'done' : ''}">
                  <div class="zt-obj-top">
                    <span>${o.completed ? '✓ ' : ''}${o.label}</span>
                    <span>${rightText}</span>
                  </div>
                  <div class="zt-progress-track">
                    <div class="zt-progress-fill" style="width:${pct}%"></div>
                  </div>
                </div>
              `;
            })
            .join('')}
        </div>

        <div class="zt-scenario-switcher">
          ${SCENARIOS.filter((item) => item.id !== 'freeform' && isScenarioUnlocked(item, completedScenarios))
            .map((item) => {
              const isCurrent = item.id === sc.id;
              return `
                <button
                  type="button"
                  id="scenario-${item.id}"
                  class="zt-scenario-card ${isCurrent ? 'active' : ''}"
                  data-action="load-scenario"
                  data-scenario="${item.id}"
                >
                  <strong>${item.title}</strong>
                  <span>${item.difficulty} · ${item.mapWidth}×${item.mapHeight} · $${(item.startingCash / 1000).toFixed(0)}k</span>
                </button>
              `;
            })
            .join('')}
        </div>

        ${
          sc.status !== 'active'
            ? `
              <div class="zt-btn-row" style="margin-top:12px;">
                ${sc.status === 'won' ? `<button type="button" id="btn-keep-playing" class="zt-action-btn" data-action="close-objectives">Keep Playing</button>` : ''}
                <button type="button" class="zt-action-btn secondary" data-action="open-main-menu-direct">Main Menu</button>
              </div>
            `
            : ''
        }
      `;
    } else {
      const saved = getSavedZooSummary();
      const savedDesc = saved
        ? `<strong>${saved.zooName}</strong> (${saved.scenarioTitle})<br/>${saved.mapWidth}×${saved.mapHeight} · ${saved.unlimitedCash ? '∞ Cash' : `$${saved.cash.toLocaleString()}`} · ${saved.animalCount} animals<br/>Saved ${new Date(saved.savedAt).toLocaleString()}`
        : 'No browser save stored yet. Tap Save Zoo Now to store your current park in localStorage.';

      bodyHtml = `
        <div class="zt-save-card">
          <h3>Browser Storage (localStorage)</h3>
          <p class="zt-save-meta" id="saved-zoo-summary">${savedDesc}</p>
          <div class="zt-btn-row">
            <button type="button" id="btn-save-local" class="zt-action-btn" data-action="save-local">Save Zoo Now</button>
            <button type="button" id="btn-load-local" class="zt-action-btn secondary" data-action="load-local" ${saved ? '' : 'disabled'}>Load Latest</button>
          </div>
        </div>

        <div class="zt-save-card">
          <h3>Portable JSON Backup</h3>
          <p class="zt-save-meta">
            Export your entire zoo as a <code>.json</code> file to transfer between mobile Safari, Android Chrome, and desktop, or import a saved file anytime.
          </p>
          <div class="zt-btn-row">
            <button type="button" id="btn-export-json" class="zt-action-btn" data-action="export-json">Export .json</button>
            <button type="button" id="btn-import-json" class="zt-action-btn secondary" data-action="import-json">Import .json</button>
          </div>
        </div>
      `;
    }

    return `
      <div class="zt-modal-backdrop" data-action="close-objectives-backdrop">
        <div class="zt-modal" role="dialog" aria-modal="true" aria-label="Park Hub">
          <div class="zt-modal-head">
            <h2>${this.modalTab === 'goals' ? sc.title : 'Save & Load Zoo'}</h2>
            <button type="button" class="zt-inspector-close" data-action="close-objectives" aria-label="Close Menu">${ICONS.close}</button>
          </div>

          <div class="zt-modal-tabs" role="tablist">
            <button type="button" id="modal-tab-goals" class="zt-modal-tab ${this.modalTab === 'goals' ? 'active' : ''}" data-action="set-modal-tab" data-tab="goals">Goals</button>
            <button type="button" id="modal-tab-save" class="zt-modal-tab ${this.modalTab === 'save' ? 'active' : ''}" data-action="set-modal-tab" data-tab="save">Save / Load</button>
          </div>

          ${bodyHtml}
        </div>
      </div>
    `;
  }

  private onClick = (e: MouseEvent): void => {
    const target = (e.target as HTMLElement).closest<HTMLElement>('[data-action]');
    if (!target) return;

    const action = target.dataset.action;
    if (!action) return;
    // Picking something puts the keyboard away
    if (action.startsWith('select-') && document.activeElement instanceof HTMLInputElement) document.activeElement.blur();

    if (action === 'close-objectives-backdrop') {
      if (e.target === target) {
        this.showObjectivesModal = false;
        this.dismissedResultModal = true;
        this.render(this.store.getState());
      }
      return;
    }

    if (action === 'close-pause-backdrop') {
      if (e.target === target) {
        this.closePauseModal(true);
      }
      return;
    }

    if (action === 'close-overview-backdrop') {
      if (e.target === target) {
        this.showOverviewModal = false;
        this.render(this.store.getState());
      }
      return;
    }

    if (action === 'close-confirm-backdrop') {
      if (e.target === target) {
        this.store.resolveConfirmModal(false);
      }
      return;
    }

    if (action === 'dismiss-unlock-backdrop') {
      if (e.target === target) {
        this.store.dismissUnlockPopup();
      }
      return;
    }

    this.sound.playClick();

    switch (action) {
      case 'dismiss-unlock-popup':
        this.store.dismissUnlockPopup();
        break;
      case 'toggle-message-list':
        this.showMessageList = !this.showMessageList;
        if (this.showMessageList) {
          this.store.clearUnreadAlerts();
        }
        this.render(this.store.getState());
        break;
      case 'close-message-list':
        this.showMessageList = false;
        this.render(this.store.getState());
        break;
      case 'clear-messages':
        this.showMessageList = false;
        this.store.clearMessages();
        break;
      case 'jump-message-target': {
        const kind = target.dataset.kind;
        const id = target.dataset.id;
        this.showMessageList = false;
        if (kind === 'animal' && id) {
          this.store.jumpToAndInspect({ kind: 'animal', animalId: id });
        } else if (kind === 'exhibit' && id) {
          this.store.jumpToAndInspect({ kind: 'exhibit', exhibitId: id });
        } else if (kind === 'staff' && id) {
          this.store.jumpToAndInspect({ kind: 'staff', staffId: id });
        } else {
          this.render(this.store.getState());
        }
        break;
      }
      case 'dismiss-banner':
        this.store.dismissBanner();
        break;
      case 'confirm-modal-ok': {
        const inp = document.getElementById('confirm-exhibit-name-input') as HTMLInputElement | null;
        this.store.resolveConfirmModal(true, inp?.value);
        this.sound.playPlace();
        break;
      }
      case 'confirm-modal-cancel':
        this.store.resolveConfirmModal(false);
        break;
      case 'set-adopt-sex':
        this.store.setAdoptSex(target.dataset.sex === 'F' ? 'F' : 'M');
        break;
      case 'open-overview': {
        const nextTab = (target.dataset.tab as OverviewTabId) || 'finances';
        this.showPauseModal = false;
        this.showObjectivesModal = false;
        this.showMessageList = false;
        if (this.showOverviewModal && this.overviewTab === nextTab) {
          this.showOverviewModal = false;
        } else {
          this.overviewTab = nextTab;
          this.showOverviewModal = true;
        }
        this.render(this.store.getState());
        break;
      }
      case 'close-overview':
        this.showOverviewModal = false;
        this.render(this.store.getState());
        break;
      case 'set-overview-tab':
        this.overviewTab = (target.dataset.tab as OverviewTabId) || 'finances';
        this.render(this.store.getState());
        break;
      case 'set-program-tab':
        this.programSubTab = target.dataset.group === 'conservation' ? 'conservation' : 'research';
        this.render(this.store.getState());
        break;
      case 'set-directory-tab':
        this.directorySubTab = (target.dataset.subtab as DirectorySubTabId) || 'animals';
        this.render(this.store.getState());
        break;
      case 'set-animal-sort':
        this.animalSortBy = (target.dataset.sort as AnimalSortKey) || 'happiness';
        this.render(this.store.getState());
        break;
      case 'set-research-funding':
        this.store.setResearchFunding(target.dataset.level as ResearchFundingLevel);
        break;
      case 'set-conservation-funding':
        this.store.setConservationFunding(target.dataset.level as ResearchFundingLevel);
        break;
      case 'toggle-program-category':
        this.store.toggleProgramCategory(target.dataset.category as ProgramCategoryId);
        break;
      case 'directory-jump': {
        const kind = target.dataset.kind;
        const id = target.dataset.id;
        this.showOverviewModal = false;
        if (kind === 'animal' && id) {
          this.store.jumpToAndInspect({ kind: 'animal', animalId: id });
        } else if (kind === 'staff' && id) {
          this.store.jumpToAndInspect({ kind: 'staff', staffId: id });
        } else if (kind === 'exhibit' && id) {
          this.store.jumpToAndInspect({ kind: 'exhibit', exhibitId: id });
        } else if (kind === 'building' && id) {
          this.store.jumpToAndInspect({ kind: 'building', buildingId: id });
        } else if (kind === 'guest' && id) {
          this.store.jumpToAndInspect({ kind: 'guest', guestId: id });
        } else {
          this.render(this.store.getState());
        }
        break;
      }
      case 'toggle-pause-menu': {
        if (this.showPauseModal) {
          this.closePauseModal(true);
        } else {
          this.showObjectivesModal = false;
          this.showOverviewModal = false;
          this.confirmExitUnsaved = false;
          this.showPauseModal = true;
          const currSpeed = this.store.getState().speed;
          if (currSpeed > 0) {
            this.speedBeforePause = currSpeed;
            this.store.setSpeed(0);
          } else {
            this.speedBeforePause = null;
            this.render(this.store.getState());
          }
        }
        break;
      }
      case 'close-pause':
        this.closePauseModal(true);
        break;
      case 'pause-save-zoo':
        try {
          const entry = saveZooSlot(this.store, { isAutosave: false });
          this.confirmExitUnsaved = false;
          this.store.notify(`Saved "${entry.zooName}"!`, 'success');
          this.sound.playPlace();
          this.render(this.store.getState());
        } catch {
          this.store.notify('Browser storage full — try Export .json instead.', 'error');
        }
        break;
      case 'pause-zoom-in':
        this.store.setZoomAbsolute(this.store.camera.zoom * 1.2);
        break;
      case 'pause-zoom-out':
        this.store.setZoomAbsolute(this.store.camera.zoom / 1.2);
        break;
      case 'pause-zoom-reset':
        this.store.centerOnEntrance();
        this.render(this.store.getState());
        break;
      case 'pause-request-exit':
        if (this.store.getState().hasUnsavedChanges) {
          this.confirmExitUnsaved = true;
          this.render(this.store.getState());
        } else {
          this.showPauseModal = false;
          this.confirmExitUnsaved = false;
          this.speedBeforePause = null;
          this.store.setAppView('HOME');
        }
        break;
      case 'pause-cancel-exit':
        this.confirmExitUnsaved = false;
        this.render(this.store.getState());
        break;
      case 'pause-save-and-exit':
        try {
          const entry = saveZooSlot(this.store, { isAutosave: false });
          this.store.notify(`Saved "${entry.zooName}"!`, 'success');
        } catch {
          this.store.notify('Could not save to browser storage.', 'error');
        }
        this.showPauseModal = false;
        this.confirmExitUnsaved = false;
        this.speedBeforePause = null;
        this.store.setAppView('HOME');
        break;
      case 'pause-discard-exit':
      case 'open-main-menu-direct':
        this.showPauseModal = false;
        this.showObjectivesModal = false;
        this.showOverviewModal = false;
        this.confirmExitUnsaved = false;
        this.speedBeforePause = null;
        this.store.setAppView('HOME');
        break;
      case 'toggle-objectives':
        this.showPauseModal = false;
        this.showOverviewModal = false;
        this.showObjectivesModal = !this.showObjectivesModal;
        this.render(this.store.getState());
        break;
      case 'close-objectives':
        this.showObjectivesModal = false;
        this.dismissedResultModal = true;
        this.render(this.store.getState());
        break;
      case 'set-modal-tab':
        this.modalTab = target.dataset.tab as 'goals' | 'save';
        this.render(this.store.getState());
        break;
      case 'save-local':
        try {
          const entry = saveZooSlot(this.store, { isAutosave: false });
          this.store.notify(`Saved "${entry.zooName}" to browser storage!`, 'success');
          this.sound.playPlace();
          this.render(this.store.getState());
        } catch {
          this.store.notify('Browser storage full — try Export .json instead.', 'error');
        }
        break;
      case 'load-local': {
        const saved = loadFromLocalStorage();
        if (!saved) {
          this.store.notify('No saved zoo found in browser storage.', 'warning');
          break;
        }
        this.showObjectivesModal = false;
        this.showOverviewModal = false;
        this.dismissedResultModal = false;
        this.store.restoreFromSave(saved);
        this.sound.playPlace();
        break;
      }
      case 'export-json': {
        void exportZooJson(this.store).then((filename) => {
          if (filename) this.store.notify(`Exported ${filename}`, 'success');
        });
        this.sound.playCoin();
        break;
      }
      case 'import-json':
        this.fileInput.click();
        break;
      case 'load-scenario': {
        const id = target.dataset.scenario as GameState['scenario']['id'];
        this.showObjectivesModal = false;
        this.showOverviewModal = false;
        this.dismissedResultModal = false;
        this.store.loadScenario(id);
        break;
      }
      case 'toggle-mute': {
        const nextMuted = !this.store.getState().isMuted;
        this.sound.setMuted(nextMuted);
        this.store.setMuted(nextMuted);
        break;
      }
      case 'set-speed':
        this.store.setSpeed(Number(target.dataset.speed) as GameSpeed);
        break;
      case 'guide-hide':
        this.guideHidden = true;
        this.render(this.store.getState());
        break;
      case 'guide-go': {
        const step = target.dataset.step;
        if (step === 'fences') this.store.setExhibitTab('fences');
        else if (step === 'herd') {
          this.openOnTab = 'herd';
          this.store.setInspector({ kind: 'exhibit', exhibitId: target.dataset.id ?? '' });
        } else if (step === 'station') this.store.jumpToAndInspect({ kind: 'building', buildingId: target.dataset.id ?? '' });
        else if (step === 'exhibit') this.store.setInspector({ kind: 'exhibit', exhibitId: target.dataset.id ?? '' });
        else this.store.setActiveDock(step as DockCategory);
        break;
      }
      case 'toggle-map-tools':
        this.mapToolsOpen = !this.mapToolsOpen;
        this.render(this.store.getState());
        break;
      case 'play-piece':
      case 'next-piece':
        if (this.store.getState().isMuted) {
          this.sound.setMuted(false);
          this.store.setMuted(false);
        }
        this.sound.playPiece(action === 'play-piece' ? target.dataset.id : undefined);
        this.render(this.store.getState());
        break;
      case 'toggle-silent-mode':
        this.sound.setPlaysInSilentMode(!this.sound.playsInSilentMode());
        this.render(this.store.getState());
        break;
      case 'toggle-music':
        this.sound.setMusicOn(!this.sound.isMusicOn());
        this.render(this.store.getState());
        break;
      case 'zoom-in':
        this.store.adjustZoom(1.22);
        break;
      case 'zoom-out':
        this.store.adjustZoom(1 / 1.22);
        break;
      case 'rotate-ccw':
        this.store.rotateMapAnimated(-1);
        break;
      case 'rotate-cw':
        this.store.rotateMapAnimated(1);
        break;
      case 'toggle-grid':
        this.store.toggleGrid();
        break;
      case 'toggle-minimap':
        this.store.toggleMiniMap();
        break;
      case 'set-enclosure-preset': {
        const raw = target.dataset.preset;
        const preset: EnclosurePreset =
          raw === 'single'
            ? 'single'
            : raw === 'drag'
              ? 'drag'
              : (Number(raw) as 6 | 8 | 10 | 12 | 14);
        this.store.setEnclosurePreset(preset);
        break;
      }
      case 'center-home':
        this.store.centerOnEntrance();
        break;
      case 'open-menu-search':
        this.openSearch('');
        break;
      case 'search-everywhere':
        this.openSearch(this.store.getState().animalSearchQuery);
        break;
      case 'menu-search-for':
        this.searchQuery = target.dataset.word ?? '';
        (document.activeElement as HTMLElement | null)?.blur();
        this.render(this.store.getState());
        break;
      case 'clear-menu-search': {
        this.searchQuery = '';
        const box = document.getElementById('menu-search-input') as HTMLInputElement | null;
        if (box) box.value = '';
        this.render(this.store.getState());
        box?.focus();
        break;
      }
      case 'close-menu-search':
        this.searchDock = null;
        this.render(this.store.getState());
        break;
      case 'select-dock':
        this.searchDock = null;
        this.store.setActiveDock(target.dataset.dock as DockCategory);
        break;
      case 'collapse-dock':
        this.store.setActiveDock(null);
        break;
      case 'set-construction-tab':
        this.searchDock = null;
        this.store.setConstructionTab(target.dataset.tab as 'terrain' | 'paths' | 'elevation');
        break;
      case 'set-building-tab':
        this.store.setBuildingTab(target.dataset.tab as BuildingSubTab);
        break;
      case 'turn-building':
        this.store.turnPending();
        break;
      case 'undo':
        this.store.undo();
        break;
      case 'turn-last-item':
        this.store.turnLastItem();
        break;
      case 'turn-item':
        this.store.turnScenery(target.dataset.id!);
        break;
      case 'move-item':
        this.store.startMoveScenery(target.dataset.id!);
        break;
      case 'sell-item':
        this.store.sellScenery(target.dataset.id!);
        break;
      case 'inspect-item':
        this.store.setInspector({ kind: 'scenery', itemId: target.dataset.id! });
        break;
      case 'inspect-animal':
        this.store.setInspector({ kind: 'animal', animalId: target.dataset.id! });
        break;
      case 'set-scenery-biome':
        this.store.setSceneryBiome(target.dataset.biome as BiomeId | 'all');
        break;
      case 'add-to-exhibit':
        this.store.setInspector(null);
        this.store.setSceneryBiome((target.dataset.biome as BiomeId | undefined) ?? 'all');
        this.store.setExhibitTab(target.dataset.tab as ExhibitSubTab);
        break;
      case 'furnish':
        if (this.store.landscapeExhibit(target.dataset.id!, target.dataset.species || undefined)) this.sound.playPlace();
        break;
      case 'set-care': {
        const key = target.dataset.key as 'diet' | 'enrichment' | 'breeding';
        this.store.setExhibitCare(target.dataset.id!, { [key]: Number(target.dataset.level) as 0 | 1 | 2 });
        break;
      }
      case 'toggle-talks': {
        const ex = this.store.exhibits.find((e) => e.id === target.dataset.id);
        if (ex) this.store.setExhibitCare(ex.id, { talks: !ex.care.talks });
        break;
      }
      case 'set-exhibit-tab':
        this.store.setExhibitTab(target.dataset.tab as ExhibitSubTab);
        break;
      case 'set-animal-pack':
        this.store.clearAnimalFilter();
        this.store.setAnimalPackTab(target.dataset.pack as ExpansionPack);
        break;
      case 'set-animal-roster-tab':
        this.store.clearAnimalFilter();
        this.store.setAnimalRosterTab(target.dataset.tab as AnimalRosterTab);
        break;
      case 'set-animal-biome':
        this.store.setAnimalBiomeFilter(target.dataset.biome ?? 'all');
        break;
      case 'clear-animal-search':
        this.store.setAnimalSearchQuery('');
        break;
      case 'clear-animal-filter':
        this.store.clearAnimalFilter();
        break;
      case 'select-terrain': {
        const terrain = target.dataset.terrain as keyof typeof TERRAIN_MAP;
        const curr = this.store.getState().activeTool;
        const brushSize: BrushSize =
          curr.kind === 'terrain' || curr.kind === 'elevation' || curr.kind === 'bulldoze'
            ? curr.brushSize
            : this.lastBrushSize;
        this.lastBrushSize = brushSize;
        this.store.setActiveTool({ kind: 'terrain', terrain, brushSize });
        break;
      }
      case 'select-path':
        this.store.setActiveTool({ kind: 'path', path: target.dataset.path as keyof typeof PATH_MAP });
        break;
      case 'select-elevation': {
        const elev = target.dataset.elev as ElevationAction;
        const curr = this.store.getState().activeTool;
        const brushSize: BrushSize =
          curr.kind === 'terrain' || curr.kind === 'elevation' || curr.kind === 'bulldoze'
            ? curr.brushSize
            : this.lastBrushSize;
        this.lastBrushSize = brushSize;
        this.store.setActiveTool({ kind: 'elevation', action: elev, brushSize });
        break;
      }
      case 'select-fence':
        this.store.setActiveTool({ kind: 'fence', fenceId: target.dataset.fence as FenceId });
        break;
      case 'select-animal':
        this.store.setActiveTool({ kind: 'animal', speciesId: target.dataset.animal as AnimalId });
        break;
      case 'select-scenery':
        this.store.setActiveTool({
          kind: 'scenery',
          sceneryId: target.dataset.scenery as SceneryId,
        });
        break;
      case 'select-building': {
        const need = BUILDING_CATALOG[target.dataset.building!]?.research;
        if (!this.store.isBuildingUnlocked(target.dataset.building!)) {
          const project = RESEARCH_PROJECTS.find((r) => r.id === need);
          this.store.notify(`Fund ${project?.group === 'conservation' ? 'conservation' : 'research'} to finish "${project?.title}" first (Finances, then Research).`, 'info');
          break;
        }
        this.store.setActiveTool({
          kind: 'building',
          buildingId: target.dataset.building as BuildingId,
        });
        break;
      }
      case 'select-staff':
        this.store.setActiveTool({ kind: 'staff', role: target.dataset.role as StaffRole });
        break;
      case 'confirm-placement':
        if (this.store.confirmPendingPlacement()) {
          this.sound.playPlace();
        }
        break;
      case 'cancel-placement':
        this.store.cancelPendingPlacement();
        break;
      case 'set-brush': {
        const sz = Number(target.dataset.size) as BrushSize;
        this.lastBrushSize = sz;
        const st = this.store.getState();
        if (
          st.activeTool.kind === 'terrain' ||
          st.activeTool.kind === 'elevation' ||
          st.activeTool.kind === 'bulldoze'
        ) {
          this.store.setBrushSize(sz);
        } else if (st.activeDock === 'construction' && st.constructionTab === 'terrain') {
          this.store.setActiveTool({ kind: 'terrain', terrain: 'grass', brushSize: sz });
        } else if (st.activeDock === 'construction' && st.constructionTab === 'elevation') {
          this.store.setActiveTool({ kind: 'elevation', action: 'raise', brushSize: sz });
        } else {
          this.render(st);
        }
        break;
      }
      case 'set-pan':
        this.store.setActiveTool({ kind: 'pan' });
        break;
      case 'close-inspector':
        this.store.setInspector(null);
        break;
      case 'pick-overlap': {
        const idx = Number(target.dataset.idx);
        const cand = this.store.getState().overlapCandidates[idx];
        if (cand) {
          this.store.setInspector(cand.target, true);
        }
        break;
      }
      case 'toggle-sheet-expand':
        this.inspectorExpanded = !this.inspectorExpanded;
        this.render(this.store.getState());
        break;
      case 'set-inspector-tab':
        this.inspectorTab = target.dataset.tab as InspectorTabId;
        this.render(this.store.getState());
        break;
      case 'toggle-follow':
        this.store.toggleFollowTarget(this.store.getState().inspector);
        break;
      case 'start-edit-name':
        this.editingEntityName = true;
        this.render(this.store.getState());
        window.setTimeout(() => {
          const inp = document.getElementById('inspector-name-input') as HTMLInputElement | null;
          inp?.focus();
          inp?.select();
        }, 0);
        break;
      case 'save-edit-name': {
        const inp = document.getElementById('inspector-name-input') as HTMLInputElement | null;
        if (inp) {
          this.commitEntityRename(target.dataset.kind ?? '', target.dataset.id ?? '', inp.value);
        } else {
          this.editingEntityName = false;
          this.render(this.store.getState());
        }
        break;
      }
      case 'relocate-animal':
        this.store.startRelocateAnimal(target.dataset.id!);
        break;
      case 'release-animal':
        this.store.releaseAnimalToWild(target.dataset.id!);
        break;
      case 'relocate-staff':
        this.store.startRelocateStaff(target.dataset.id!);
        break;
      case 'toggle-staff-duty':
        this.store.toggleStaffDuty(target.dataset.id!, target.dataset.duty as keyof StaffDuties);
        break;
      case 'toggle-staff-exhibit':
        this.store.toggleStaffExhibitAssignment(
          target.dataset.staffId!,
          target.dataset.exhibitId!,
        );
        break;
      case 'start-assign-exhibit':
        this.store.startAssignStaffExhibit(target.dataset.id!);
        break;
      case 'inspect-fence':
        this.store.inspectFenceOf(target.dataset.id!);
        break;
      case 'buy-land':
        this.store.askForLand();
        break;
      case 'start-show':
        this.store.startShow(target.dataset.id!, target.dataset.kind as ShowKind);
        break;
      case 'inspect-size':
        this.store.inspectSizeOf(target.dataset.id!);
        break;
      case 'fence-page':
        this.store.setFencePage(target.dataset.page === 'size' ? 'size' : undefined);
        break;
      case 'grow-exhibit':
        if (this.store.growExhibit(target.dataset.whole === '1')) this.sound.playPlace();
        break;
      case 'fence-scope':
        this.store.setFenceScope(target.dataset.single === '1');
        break;
      case 'swap-fence':
        if (this.store.swapFence(target.dataset.fence as FenceId)) this.sound.playPlace();
        break;
      case 'fix-fence':
        if (this.store.fixFence(target.dataset.id!)) this.sound.playPlace();
        break;
      case 'step-fence':
        if (this.store.stepFence(Number(target.dataset.delta))) this.sound.playPlace();
        break;
      case 'inspect-exhibit':
        this.store.setInspector({ kind: 'exhibit', exhibitId: target.dataset.id! });
        break;
      case 'call-exhibit-staff':
        this.store.callStaffToExhibit(target.dataset.id!);
        break;
      case 'repair-exhibit-fences':
        this.store.repairExhibitFences(target.dataset.id!);
        break;
      case 'see-neighbours':
        this.inspectorTab = 'herd';
        this.render(this.store.getState());
        // The tap's own redraw has to land first
        window.setTimeout(() => document.getElementById('neighbours')?.scrollIntoView({ block: 'start' }), 60);
        break;
      case 'adopt-into':
        this.store.adoptInto(target.dataset.animal as AnimalId, target.dataset.id || null);
        break;
      case 'adopt-compatible':
        this.store.openCompatibleAdoptionForExhibit(target.dataset.id!);
        break;
      case 'exhibit-height':
        this.store.changeExhibitWallHeight(target.dataset.id!, Number(target.dataset.delta));
        break;
      case 'build-height':
        this.store.setBuildHeight(target.dataset.tank === '1', Number(target.dataset.level));
        break;
      case 'restore-power':
        this.store.manualRestorePower(target.dataset.id!);
        break;
      case 'recapture-animal':
        this.store.recaptureAnimal(target.dataset.id!);
        break;
      case 'rail-mode':
        this.store.setRailMode(target.dataset.mode === 'manual' ? 'manual' : 'auto');
        break;
      case 'rail-level':
        this.store.setRailLevel(Number(target.dataset.level));
        break;
      case 'station-level':
        this.store.setStationLevel(target.dataset.id!, Number(target.dataset.level));
        break;
      case 'rail-options':
        this.searchDock = null;
        this.store.setInspector(null);
        if (this.store.getState().activeDock !== 'buildings') this.store.setActiveDock('buildings');
        this.store.setBuildingTab('transport');
        break;
      case 'goto-station':
        this.searchDock = null;
        this.store.setActiveDock(null);
        this.store.jumpToAndInspect({ kind: 'building', buildingId: target.dataset.id! });
        break;
      case 'join-station':
        this.store.joinStationToLine(target.dataset.id!);
        break;
      case 'station-path':
        this.store.connectStationPath(target.dataset.id!);
        break;
      case 'lay-from-station':
        this.store.layFromStation(target.dataset.id!);
        break;
      case 'add-station':
        this.store.setInspector(null);
        this.store.setActiveTool({ kind: 'building', buildingId: STATION });
        break;
      case 'edit-track':
        this.store.setActiveDock(null);
        this.store.setActiveTool({ kind: 'track', job: 'lay', from: null });
        break;
      case 'clear-track':
        this.store.clearTrack();
        break;
      case 'track-job':
        this.store.setActiveTool({ kind: 'track', job: target.dataset.job as TrackJob, from: null });
        break;
      case 'track-restart':
        this.store.setActiveTool({ kind: 'track', job: 'lay', from: null });
        break;
      case 'pick-for-sale': {
        const ex = this.store.exhibits.find((e) => e.id === target.dataset.exhibit);
        const id = target.dataset.id!;
        const herd = ex && herdsIn(ex, this.store.animals).find((h) => h.animals.some((a) => a.id === id));
        if (!ex || !herd) break;
        const picks = new Set(this.salePick(ex, herd));
        if (!picks.delete(id)) picks.add(id);
        this.salePicks.set(`${ex.id}:${herd.speciesId}`, picks);
        this.render(this.store.getState());
        break;
      }
      case 'sell-to-zoo':
        if (this.store.sellToZoo(target.dataset.exhibit!, (target.dataset.ids ?? '').split(','))) {
          this.salePicks.delete(`${target.dataset.exhibit}:${target.dataset.species}`);
          this.sound.playPlace();
          this.render(this.store.getState());
        }
        break;
      case 'sell-animal':
        this.store.sellAnimal(target.dataset.id!);
        break;
      case 'fire-staff':
        this.store.fireStaff(target.dataset.id!);
        break;
      case 'demolish-building':
        this.store.demolishBuilding(target.dataset.id!);
        break;
      case 'admission-down':
        this.store.setAdmissionPrice(-5);
        break;
      case 'admission-up':
        this.store.setAdmissionPrice(5);
        break;
      case 'add-funds':
        this.store.addFunds(Number(target.dataset.amount));
        this.sound.playPlace();
        break;
      case 'toggle-unlimited-cash':
        this.store.toggleUnlimitedCash();
        break;
      case 'take-loan':
        this.store.takeLoan();
        break;
      case 'repay-loan':
        this.store.repayLoan();
        break;
    }
  };

  private terrainCard(state: GameState, t: (typeof TERRAIN_LIST)[number]): string {
    const active =
      state.activeTool.kind === 'terrain' && state.activeTool.terrain === t.id;
    const thumb = this.sprites.getTerrainThumbUrl(t.id);
    return `
      <button type="button" id="terrain-${t.id}" class="zt-swatch-card ${active ? 'active' : ''}" data-action="select-terrain" data-terrain="${t.id}">
        <span class="zt-sprite-frame tile"><img src="${thumb}" alt="" class="zt-sprite-thumb" /></span>
        <span class="zt-swatch-name">${t.shortName}</span>
        ${t.countsAs ? `<span class="zt-swatch-sub">Like ${TERRAIN_MAP[t.countsAs].shortName.replace('H2O', 'water')}</span>` : ''}
        <span class="zt-swatch-cost">$${t.cost}</span>
      </button>
    `;
  }

  private pathCard(state: GameState, p: (typeof PATH_LIST)[number]): string {
    const active = state.activeTool.kind === 'path' && state.activeTool.path === p.id;
    const thumb = this.sprites.getPathThumbUrl(p.id);
    return `
      <button type="button" id="path-${p.id}" class="zt-swatch-card ${active ? 'active' : ''}" data-action="select-path" data-path="${p.id}">
        <span class="zt-sprite-frame tile"><img src="${thumb}" alt="" class="zt-sprite-thumb" /></span>
        <span class="zt-swatch-name">${p.shortName}</span>
        <span class="zt-swatch-cost">$${p.cost}</span>
      </button>
    `;
  }

  private elevationCard(state: GameState, a: (typeof ELEVATION_TOOLS)[number]): string {
    const active =
      state.activeTool.kind === 'elevation' && state.activeTool.action === a.id;
    return `
      <button type="button" id="elev-${a.id}" class="zt-swatch-card ${active ? 'active' : ''}" data-action="select-elevation" data-elev="${a.id}">
        <span class="zt-swatch-icon">${a.icon}</span>
        <span class="zt-swatch-name">${a.name}</span>
        <span class="zt-swatch-cost">$15</span>
      </button>
    `;
  }

  private fenceCard(state: GameState, f: (typeof ALL_FENCES)[number]): string {
    const active = state.activeTool.kind === 'fence' && state.activeTool.fenceId === f.id;
    const thumb = this.sprites.getFenceThumbUrl(f.id);
    return `
      <button type="button" id="fence-${f.id}" class="zt-swatch-card ${active ? 'active' : ''}" data-action="select-fence" data-fence="${f.id}">
        <span class="zt-sprite-frame"><img src="${thumb}" alt="" class="zt-sprite-thumb" /></span>
        <span class="zt-swatch-name">${f.shortName}</span>
        ${f.isGate || f.isAviary ? `<span class="zt-swatch-sub">${f.isGate ? 'Move / Place' : `Strength ${f.strength}`}</span>` : ''}
        <span class="zt-swatch-cost">$${f.cost}</span>
      </button>
    `;
  }

  private staffCard(state: GameState, s: (typeof ALL_STAFF)[number]): string {
    const active = state.activeTool.kind === 'staff' && state.activeTool.role === s.role;
    const hired = this.store.staff.filter((m) => m.role === s.role).length;
    const thumb = this.sprites.getStaffThumbUrl(s.role);
    return `
      <button type="button" id="staff-${s.role}" class="zt-swatch-card ${active ? 'active' : ''}" data-action="select-staff" data-role="${s.role}">
        <span class="zt-sprite-frame">
          <img src="${thumb}" alt="" class="zt-sprite-thumb" />
          ${hired > 0 ? `<span class="zt-count-pip">${hired}</span>` : ''}
        </span>
        <span class="zt-swatch-name">${s.shortName}</span>
        <span class="zt-swatch-cost">$${s.hireCost} ($${s.monthlySalary}/m)</span>
      </button>
    `;
  }

  private buildingCard(state: GameState, b: (typeof ALL_BUILDINGS)[number]): string {
    const active =
      state.activeTool.kind === 'building' && state.activeTool.buildingId === b.id;
    const thumb = this.sprites.getBuildingThumbUrl(b.id);
    const open = this.store.isBuildingUnlocked(b.id);
    const size = b.footprint ? `${b.footprint[0]}×${b.footprint[1]}` : '';
    const note = !open ? 'Needs research' : b.category === 'decor' && b.beauty ? `Beauty +${b.beauty}${size ? ` · ${size}` : ''}` : size;
    return `
      <button type="button" id="bldg-${b.id}" class="zt-swatch-card ${active ? 'active' : ''} ${open ? '' : 'locked'}" ${open ? '' : 'aria-disabled="true"'} data-action="select-building" data-building="${b.id}">
        <span class="zt-sprite-frame"><img src="${thumb}" alt="" class="zt-sprite-thumb" /></span>
        <span class="zt-swatch-name">${b.shortName}</span>
        ${note ? `<span class="zt-swatch-sub">${note}</span>` : ''}
        <span class="zt-swatch-cost">${open ? '' : `${ICONS.lock} `}$${b.cost.toLocaleString()}</span>
      </button>
    `;
  }

  private sceneryCard(s: (typeof ALL_SCENERY)[number]): string {
    const tool = this.store.getState().activeTool;
    const active = tool.kind === 'scenery' && tool.sceneryId === s.id;
    const sub = s.kind === 'shelter' ? `Sleeps ${s.capacity ?? 2}` : s.perk ? PERK_SHORT[s.perk] : s.kind === 'toy' ? 'Fun +' : '';
    return `
      <button type="button" id="scenery-${s.id}" class="zt-swatch-card ${active ? 'active' : ''}" data-action="select-scenery" data-scenery="${s.id}">
        <span class="zt-sprite-frame"><img src="${this.sprites.getSceneryThumbUrl(s.id)}" alt="" class="zt-sprite-thumb" /></span>
        <span class="zt-swatch-name">${s.shortName}</span>
        ${sub ? `<span class="zt-swatch-sub">${sub}</span>` : ''}
        ${s.footprint ? `<span class="zt-size-corner">${s.footprint[0]}×${s.footprint[1]}</span>` : ''}
        <span class="zt-swatch-cost">$${s.cost}</span>
      </button>
    `;
  }

  private animalCard(state: GameState, a: (typeof ALL_ANIMALS)[number], fit?: number): string {
    const friends = a.compatibleWith.filter((id) => state.enabledPacks[ANIMAL_CATALOG[id]?.pack ?? 'base']).length;
    const active =
      state.activeTool.kind === 'animal' && state.activeTool.speciesId === a.id;
    const unlock = this.store.getAnimalUnlock(a.id);
    const lockShort =
      a.unlockCondition === 'secret'
        ? 'Secret'
        : a.unlockCondition === 'research'
          ? 'Research'
          : a.unlockCondition === '3_months'
            ? 'M4'
            : a.unlockCondition === '6_months'
              ? 'M7'
              : a.unlockCondition === '9_months'
                ? 'M10'
                : 'Yr 2';
    const biomeLabel = a.requiresTank
      ? `${a.rawConfig.tank?.salinity === 'fresh' ? 'Fresh' : 'Salt'} D${a.minWaterDepth}+`
      : a.biome.split('/')[0].trim();
    const primaryTerrainKey = (Object.keys(a.terrainMix)[0] ??
      (a.requiresTank ? 'salt_water' : 'grass')) as keyof typeof TERRAIN_MAP;
    const biomeColor = TERRAIN_MAP[primaryTerrainKey]?.baseColor ?? '#6d984c';
    const favFolId = a.preferredFoliage[0];
    const favFolCfg = favFolId ? SCENERY_CATALOG[favFolId] : null;
    const favFolUrl = favFolId ? this.sprites.getSceneryThumbUrl(favFolId) : '';
    const thumb = this.sprites.getAnimalThumbUrl(a.id);
    return `
      <button
        type="button"
        id="animal-${a.id}"
        class="zt-swatch-card zt-animal-card ${active ? 'active' : ''} ${unlock.unlocked ? '' : 'locked'}"
        data-action="select-animal"
        data-animal="${a.id}"
        title="${escapeHtml(unlock.unlocked ? a.name : `${a.name} — ${unlock.reason}`)}"
      >
        ${
          !unlock.unlocked
            ? `<span class="zt-lock-corner">${ICONS.lock} ${lockShort}</span>`
            : a.requiresAviary
              ? '<span class="zt-show-corner zt-fly-corner">Aviary</span>'
              : a.trainableForShows
              ? `<span class="zt-show-corner">★ Show</span>`
              : ''
        }
        <span class="zt-sprite-frame"><img src="${thumb}" alt="" class="zt-sprite-thumb" /></span>
        <span class="zt-swatch-name">${a.shortName}</span>
        <span class="zt-animal-prefs">
          <span class="zt-pref-chip" title="Preferred Biome: ${a.biome}">
            <span class="zt-pref-dot" style="background:${biomeColor};"></span>
            <span>${biomeLabel}</span>
          </span>
          ${
            favFolCfg
              ? `<span class="zt-pref-chip" title="Favorite Foliage: ${favFolCfg.name}">
                   <img src="${favFolUrl}" alt="" class="zt-pref-foliage-img" />
                   <span>${favFolCfg.shortName}</span>
                 </span>`
              : ''
          }
        </span>
        <span class="zt-friend-note ${fit === undefined ? '' : fit >= 70 ? 'good' : fit >= 50 ? 'fair' : 'poor'}">${fit !== undefined ? `${fit}% fit` : friends > 0 ? `${friends} friend${friends === 1 ? '' : 's'}` : 'Own kind only'}</span>
        <span class="zt-swatch-cost">$${a.cost.toLocaleString()}</span>
      </button>
    `;
  }

  private renderAnimalCardsHtml(state: GameState): string {
    const packs = state.enabledPacks;
    const filterEx = state.animalFilterExhibitId
      ? this.store.exhibits.find((e) => e.id === state.animalFilterExhibitId) ?? null
      : null;
    const tab: AnimalRosterTab =
      state.animalRosterTab === 'dino' && !packs.dinoDigs
        ? 'base'
        : state.animalRosterTab === 'marine' && !packs.marineMania
          ? 'base'
          : state.animalRosterTab;
    const q = state.animalSearchQuery.trim().toLowerCase();
    const biomeFilter = state.animalBiomeFilter;

    let list = ALL_ANIMALS.filter((a) => packs[a.pack]);

    if (filterEx) {
      const residents = this.store.animals.filter((a) => a.exhibitId === filterEx.id);
      const residentSpecies = new Set(residents.map((r) => r.speciesId));
      list = list.filter((a) => {
        if (!suitsKind(filterEx, a)) return false;
        // An aviary is for those that fly, until the player puts others in
        if (filterEx.isAviary && residentSpecies.size === 0 && !a.requiresAviary) return false;
        if (residentSpecies.size === 0) return true;
        for (const rs of residentSpecies) {
          const rsCfg = ANIMAL_CATALOG[rs];
          if (rs !== a.id && !rsCfg.compatibleWith.includes(a.id)) {
            return false;
          }
        }
        return true;
      });
    } else if (!q) {
      list = list.filter((a) => onRosterTab(a, tab));
    }

    if (biomeFilter !== 'all') {
      const bf = biomeFilter.toLowerCase();
      list = list.filter((a) => {
        if (bf === 'marine') return Boolean(a.requiresTank);
        if (bf === 'aviary') return Boolean(a.requiresAviary);
        return (
          a.biome.toLowerCase().includes(bf) ||
          a.rawConfig.biome.toLowerCase().includes(bf)
        );
      });
    }

    if (q) {
      const rank = new Map(searchMenus(q, packs, 'animal').groups.flatMap((g) => g.items).map((item, i) => [item.id, i]));
      list = list.filter((a) => rank.has(a.id)).sort((a, b) => rank.get(a.id)! - rank.get(b.id)!);
    }

    if (list.length === 0) {
      return `<div class="zt-phase-banner">No species match "${escapeHtml(q || biomeFilter)}"${filterEx ? ` in ${escapeHtml(filterEx.name)}` : ''}. ${q ? '<button type="button" class="zt-mini-btn" data-action="search-everywhere">Search all menus</button>' : ''}</div>`;
    }

    // What can be adopted now comes first
    const open = new Map(list.map((a) => [a.id, this.store.getAnimalUnlock(a.id).unlocked]));
    const sky = !filterEx && !q && tab === 'sky';
    list = [...list].sort((a, b) => Number(open.get(b.id)) - Number(open.get(a.id)) || (sky ? Number(Boolean(b.requiresAviary)) - Number(Boolean(a.requiresAviary)) : 0));

    if (filterEx && filterEx.animalIds.length > 0 && !q) {
      const fit = new Map(list.map((a) => [a.id, evaluateSpeciesSuitability(a.id, filterEx, this.store.animals).score]));
      list.sort((a, b) => Number(open.get(b.id)) - Number(open.get(a.id)) || fit.get(b.id)! - fit.get(a.id)!);
      return list.map((a) => this.animalCard(state, a, fit.get(a.id))).join('');
    }

    return list.map((a) => this.animalCard(state, a)).join('');
  }
}
