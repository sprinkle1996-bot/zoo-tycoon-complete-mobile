import type { SoundManager } from '../audio/SoundManager';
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
import { PATH_LIST, PATH_MAP } from '../data/paths';
import { SCENARIOS } from '../data/scenarios';
import { TERRAIN_LIST, TERRAIN_MAP } from '../data/terrain';
import type { GameStore } from '../engine/GameStore';
import {
  downloadZooJson,
  getSavedZooSummary,
  loadFromLocalStorage,
  parseSaveJson,
  saveZooSlot,
} from '../engine/SaveManager';
import type { SpriteCache } from '../renderer/SpriteCache';
import type {
  AnimalId,
  BuildingId,
  ExpansionPack,
  FenceId,
  SceneryId,
  StaffDuties,
  StaffRole,
} from '../types/entities';
import type {
  BrushSize,
  DockCategory,
  ElevationAction,
  EnclosurePreset,
  ExhibitSubTab,
  GameSpeed,
  GameState,
  InspectorTarget,
} from '../types/game';
import { CLASSIC_DOCK_ICONS, CLASSIC_STAT_ICONS } from './ClassicIcons';
import { ICONS } from './Icons';

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function inspectorTargetKey(target: InspectorTarget): string {
  if (!target) return '';
  if (target.kind === 'animal') return `animal:${target.animalId}`;
  if (target.kind === 'guest') return `guest:${target.guestId}`;
  if (target.kind === 'staff') return `staff:${target.staffId}`;
  if (target.kind === 'exhibit') return `exhibit:${target.exhibitId}`;
  if (target.kind === 'building') return `building:${target.buildingId}`;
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
  | 'status'
  | 'advisor'
  | 'info'
  | 'needs'
  | 'thoughts'
  | 'bag'
  | 'task'
  | 'duties'
  | 'zones';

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

export class HudController {
  private root: HTMLElement;
  private canvas: HTMLCanvasElement;
  private store: GameStore;
  private sound: SoundManager;
  private sprites: SpriteCache;
  private showObjectivesModal = false;
  private showPauseModal = false;
  private confirmExitUnsaved = false;
  private speedBeforePause: GameSpeed | null = null;
  private modalTab: 'goals' | 'save' = 'goals';
  private dismissedResultModal = false;
  private inspectorTab: InspectorTabId = 'status';
  private inspectorExpanded = false;
  private editingEntityName = false;
  private lastInspectorKey = '';
  private sheetDragStartY: number | null = null;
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

    this.root.addEventListener('click', this.onClick);
    this.root.addEventListener('input', this.onInput);
    this.root.addEventListener('keydown', this.onKeyDown);
    this.root.addEventListener('pointerdown', this.onSheetPointerDown);
    this.root.addEventListener('pointerup', this.onSheetPointerUp);
    this.store.subscribe((state) => {
      const activeId = document.activeElement?.id;
      if (activeId === 'pause-zoom-slider' || activeId === 'inspector-name-input') return;
      this.render(state);
    });
  }

  private onKeyDown = (e: KeyboardEvent): void => {
    const el = e.target as HTMLInputElement;
    if (el && el.id === 'inspector-name-input') {
      if (e.key === 'Enter') {
        e.preventDefault();
        this.commitEntityRename(el.dataset.entityKind ?? '', el.dataset.entityId ?? '', el.value);
      } else if (e.key === 'Escape') {
        e.preventDefault();
        this.editingEntityName = false;
        this.render(this.store.getState());
      }
    }
  };

  private commitEntityRename(kind: string, id: string, value: string): void {
    this.editingEntityName = false;
    if (kind === 'animal') this.store.renameAnimal(id, value);
    else if (kind === 'staff') this.store.renameStaff(id, value);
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

  private onInput = (e: Event): void => {
    const el = e.target as HTMLInputElement;
    if (el && el.id === 'pause-zoom-slider') {
      const zoom = Number(el.value) / 100;
      this.store.setZoomAbsolute(zoom);
      const readout = document.getElementById('pause-zoom-readout');
      if (readout) readout.textContent = `${Math.round(this.store.camera.zoom * 100)}%`;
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

  private render(state: GameState): void {
    if (state.appView !== 'PLAYING') {
      this.canvas.classList.remove('tool-active');
      this.showPauseModal = false;
      this.confirmExitUnsaved = false;
      this.showObjectivesModal = false;
      this.speedBeforePause = null;
      this.editingEntityName = false;
      this.inspectorExpanded = false;
      this.lastInspectorKey = '';
      this.root.innerHTML = '';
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
      else this.inspectorTab = 'status';
    }

    this.canvas.classList.toggle('tool-active', state.activeTool.kind !== 'pan');
    const autoShowModal = state.scenario.status !== 'active' && !this.dismissedResultModal;

    this.root.innerHTML = `
      ${this.renderTopBar(state)}
      ${this.renderMapControls(state)}
      <div class="zt-bottom-zone">
        ${this.renderOverlapPicker(state)}
        ${this.renderInspector(state)}
        ${this.renderActiveToolOrConfirmPill(state)}
        ${this.renderBottomDock(state)}
      </div>
      ${this.showPauseModal ? this.renderPauseModal(state) : this.showObjectivesModal || autoShowModal ? this.renderObjectivesModal(state) : ''}
    `;
  }

  private renderTopBar(state: GameState): string {
    const compactMobile = typeof window !== 'undefined' && window.innerWidth <= 440;
    const cash = state.economy.cash;
    const cashText = state.economy.unlimitedCash
      ? '∞'
      : compactMobile
        ? Math.abs(cash) >= 100000
          ? `${Math.round(cash / 1000)}k`
          : cash.toLocaleString()
        : `$${cash.toLocaleString()}`;
    const limitSuffix = state.scenario.monthLimit ? `/${state.scenario.monthLimit}` : '';
    const dateText = `Y${state.date.year}·M${state.date.month}${limitSuffix}`;

    return `
      <header class="zt-topbar" aria-label="Zoo Status Bar">
        <div class="zt-stats-group">
          <div class="zt-stat-pill cash" id="hud-cash" title="Zoo Cash">
            <span class="icon-gold">${CLASSIC_STAT_ICONS.coin}</span>
            <span>${cashText}</span>
          </div>
          <div class="zt-stat-pill" id="hud-rating" title="Zoo Rating">
            <span class="icon-gold">${ICONS.star}</span>
            <span>${state.metrics.zooRating}%</span>
          </div>
          <div class="zt-stat-pill" id="hud-guests" title="Guests in Zoo">
            <span class="icon-mint">${ICONS.guests}</span>
            <span>${state.metrics.guestCount}</span>
          </div>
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

          <button
            type="button"
            id="btn-mute"
            class="zt-top-btn ${state.isMuted ? 'muted' : ''}"
            data-action="toggle-mute"
            aria-label="${state.isMuted ? 'Unmute Audio' : 'Mute Audio'}"
          >
            ${state.isMuted ? ICONS.soundOff : ICONS.soundOn}
          </button>

          <div class="zt-speed-cluster" role="group" aria-label="Simulation Speed">
            <span class="zt-date-label" id="hud-date">${dateText}</span>
            <button type="button" id="btn-speed-0" class="zt-speed-btn ${state.speed === 0 ? 'active' : ''}" data-action="set-speed" data-speed="0" aria-label="Pause">${ICONS.pause}</button>
            <button type="button" id="btn-speed-1" class="zt-speed-btn ${state.speed === 1 ? 'active' : ''}" data-action="set-speed" data-speed="1" aria-label="Normal Speed 1x">1x</button>
            <button type="button" id="btn-speed-2" class="zt-speed-btn ${state.speed === 2 ? 'active' : ''}" data-action="set-speed" data-speed="2" aria-label="Fast Speed 2x">2x</button>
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
        <button type="button" id="btn-rotate-ccw" class="zt-map-btn" data-action="rotate-ccw" aria-label="Rotate Map Left" title="Rotate Map Left (Q)">${ICONS.rotateLeft}</button>
        <button type="button" id="btn-rotate-cw" class="zt-map-btn" data-action="rotate-cw" aria-label="Rotate Map Right" title="Rotate Map Right (E)">${ICONS.rotateRight}</button>
        <button type="button" id="btn-minimap-toggle" class="zt-map-btn ${state.showMiniMap ? 'active' : ''}" data-action="toggle-minimap" aria-label="Toggle Mini-Map" title="Toggle Mini-Map">${ICONS.map}</button>
        <button type="button" id="btn-grid-toggle" class="zt-map-btn ${state.showGrid ? 'active' : ''}" data-action="toggle-grid" aria-label="Toggle Grid" title="Toggle Grid">${ICONS.grid}</button>
        <button type="button" id="btn-center-home" class="zt-map-btn" data-action="center-home" aria-label="Center on Zoo Entrance" title="Center on Zoo Entrance">${ICONS.home}</button>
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

  private renderActiveToolOrConfirmPill(state: GameState): string {
    if (state.pendingPlacement) {
      const p = state.pendingPlacement;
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
                <button type="button" id="btn-cancel-place" class="zt-cancel-btn" data-action="cancel-placement">Cancel</button>
              </div>
            </div>
            ${liveResizeRow}
          </div>
        </div>
      `;
    }

    const tool = state.activeTool;
    if (tool.kind === 'pan') return '';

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
        tool.action === 'raise'
          ? 'Raise Terrain'
          : tool.action === 'lower'
            ? 'Lower Terrain'
            : 'Flatten';
      hint = '$15/tile';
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
        hint = 'Drag to pan · Tap fence edge';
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
      label = cfg.hatchedFromEgg ? `Place ${cfg.shortName} Egg` : `Adopt ${cfg.shortName}`;
      hint = cfg.requiresTank ? 'Drag pan · Tap inside Tank' : 'Drag pan · Tap in Exhibit';
    } else if (tool.kind === 'scenery') {
      const cfg = SCENERY_CATALOG[tool.sceneryId];
      label = cfg.shortName;
      hint = cfg.kind === 'marine_item' ? 'Drag pan · Tap in Tank' : 'Drag pan · Tap tile';
    } else if (tool.kind === 'building') {
      const cfg = BUILDING_CATALOG[tool.buildingId];
      label = cfg.shortName;
      hint = cfg.id === 'show_grandstand' ? 'Drag pan · Tap near Tank' : 'Drag pan · Tap by path';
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
          ${([1, 2, 3] as const)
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
      ? this.renderEnclosurePresetButtons(state.enclosurePreset, true, 'pill-preset')
      : '';

    return `
      <div class="zt-active-pill-wrap">
        <div class="zt-active-pill" id="active-tool-pill">
          <span class="zt-active-pill-label">
            ${label}
            <span class="zt-active-pill-cost">${hint}</span>
          </span>
          ${brushHtml}
          <button type="button" id="btn-tool-done" class="zt-done-btn" data-action="set-pan">
            ${ICONS.pan}
            <span>Pan</span>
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
            'Dinosaur Egg incubating! Hire a Dino Scientist or place an Egg Incubator nearby to hatch it rapidly.',
          ]
        : a.isEscaped
          ? ['This creature escaped! Repair/upgrade the fence and tap Recapture or Pick Up / Move.']
          : breakdown?.tips ?? ['Place inside an enclosed Exhibit so Zookeepers can evaluate suitability.'];

      const portraitUrl = this.sprites.getAnimalThumbUrl(a.speciesId);
      const following = this.isFollowing(state, ins);
      const tab =
        this.inspectorTab === 'advisor' || this.inspectorTab === 'info'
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

      const compatibleNames = cfg.compatibleWith
        .filter((sid) => sid !== a.speciesId)
        .map((sid) => ANIMAL_CATALOG[sid]?.shortName)
        .filter(Boolean);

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
            <div class="zt-advisor-list" id="animal-advisor-list">
              ${tips
                .map(
                  (t) =>
                    `<div class="zt-advisor-item ${t.includes('loves this habitat') ? 'good' : ''}">${escapeHtml(t)}</div>`,
                )
                .join('')}
            </div>
            ${
              exhibit
                ? `<div class="zt-inspector-actions"><button type="button" class="zt-action-btn secondary" data-action="inspect-exhibit" data-id="${exhibit.id}">Open ${escapeHtml(exhibit.name)} (${exhibit.overallSuitability}%)</button></div>`
                : ''
            }
          `
          : tab === 'info'
            ? `
              <div class="zt-inspector-meta">
                <span class="zt-badge">${cfg.biome}</span>
                <span class="zt-badge">Upkeep $${cfg.monthlyUpkeep}/mo</span>
                <span class="zt-badge">Appeal ${cfg.guestAppeal}</span>
                ${
                  a.isEgg
                    ? `<span class="zt-badge">Egg ${Math.round(a.eggProgress)}%</span>`
                    : a.isPregnant
                      ? `<span class="zt-badge" style="background:#dff5e1;color:#1b6327;">Expecting (${Math.round(a.pregnancyProgress)}%)</span>`
                      : `<span class="zt-badge">${a.isBaby ? 'Too young to breed' : 'Ready to breed'}</span>`
                }
              </div>
              <div class="zt-inspector-tip">
                <strong>Compatible Species:</strong> ${compatibleNames.length > 0 ? compatibleNames.join(', ') : 'Same species only'}
              </div>
              <div class="zt-inspector-actions">
                ${a.isEscaped ? `<button type="button" class="zt-action-btn" data-action="recapture-animal" data-id="${a.id}">Recapture</button>` : ''}
                <button type="button" id="btn-move-animal" class="zt-action-btn secondary" data-action="relocate-animal" data-id="${a.id}">${ICONS.move} Pick Up / Move</button>
                <button type="button" id="btn-release-wild" class="zt-action-btn secondary" data-action="release-animal" data-id="${a.id}">Release to Wild</button>
                <button type="button" id="btn-sell-animal" class="zt-action-btn danger" data-action="sell-animal" data-id="${a.id}">Sell (+$${Math.round(cfg.cost * 0.5)})</button>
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
                      ${meterBar('Privacy', a.privacy, 'suitability')}
                      ${meterBar('Energy', a.energy, 'star')}
                      ${cfg.trainableForShows ? meterBar('Show Training', a.trainingLevel, 'star') : ''}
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
      const primary = entries[0]?.[1];
      const tips = primary
        ? primary.tips.join(' ')
        : ex.isTank
          ? 'Salt Water Tank ready! Install a Water Filter, adjust depth (3+ Dolphin, 4+ Great White, 5+ Orca), and add a Show Grandstand beside it.'
          : 'Empty enclosed exhibit! Paint matching biome terrain, add foliage & shelter, then adopt animals or place dinosaur eggs inside.';

      return `
        <section class="${sheetCls}" id="entity-inspector" aria-label="Exhibit Inspector">
          ${handleHtml}
          <div class="zt-inspector-head">
            <div class="zt-inspector-title">
              <span>${escapeHtml(ex.name)}</span>
              ${
                entries.length > 0
                  ? `<span class="zt-badge">Suitability ${ex.overallSuitability}%</span>`
                  : `<span class="zt-badge">Empty</span>`
              }
            </div>
            <button type="button" class="zt-inspector-close" data-action="close-inspector" aria-label="Close Inspector">${ICONS.close}</button>
          </div>
          <div class="zt-sheet-body">
            <div class="zt-inspector-meta">
              <span class="zt-badge">${ex.tiles.length} tiles</span>
              <span class="zt-badge">${ex.animalIds.length} residents</span>
              ${ex.isElectrified ? `<span class="zt-badge" style="background:${ex.isPowered ? '#e5f5e8' : '#fde8e5'};color:${ex.isPowered ? '#1d6630' : '#a82a20'};">${ex.isPowered ? '⚡ Power ON' : '⚡ POWER OUT!'}</span>` : ''}
              ${ex.isTank ? `<span class="zt-badge">Depth ${Math.round(ex.avgWaterDepth)}</span><span class="zt-badge">Clean ${Math.round(ex.waterCleanliness)}%</span>` : ''}
              ${ex.hasGrandstand ? `<span class="zt-badge" style="background:#dff0fa;color:#14567a;">Show Rating ${ex.showRating}%</span>` : ''}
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
            <div class="zt-inspector-tip"><strong>Advisor:</strong> ${escapeHtml(tips)}</div>
            <div class="zt-inspector-actions">
              ${
                ex.isTank
                  ? `<button type="button" id="btn-tank-deeper" class="zt-action-btn" data-action="tank-depth-up" data-id="${ex.id}">Deepen +1 ($120)</button>
                     <button type="button" id="btn-tank-shallower" class="zt-action-btn secondary" data-action="tank-depth-down" data-id="${ex.id}">Shallower -1</button>`
                  : ''
              }
              ${
                ex.isElectrified && !ex.isPowered
                  ? `<button type="button" id="btn-restore-power" class="zt-action-btn danger" data-action="restore-power" data-id="${ex.id}">⚡ Restore Power ($150)</button>`
                  : ''
              }
            </div>
          </div>
        </section>
      `;
    }

    if (ins.kind === 'building') {
      const b = this.store.buildings.find((item) => item.id === ins.buildingId);
      if (!b) return '';
      const cfg = BUILDING_CATALOG[b.buildingId];
      const bldgUrl = this.sprites.getBuildingThumbUrl(b.buildingId);
      return `
        <section class="${sheetCls}" id="entity-inspector" aria-label="Building Inspector">
          ${handleHtml}
          <div class="zt-inspector-head">
            <div class="zt-inspector-title">
              <span class="zt-portrait-medallion"><img src="${bldgUrl}" alt="${cfg.name}" /></span>
              <span>${cfg.name}</span>
            </div>
            <button type="button" class="zt-inspector-close" data-action="close-inspector" aria-label="Close Inspector">${ICONS.close}</button>
          </div>
          <div class="zt-sheet-body">
            <div class="zt-inspector-meta">
              <span class="zt-badge">Visits: ${b.totalVisits}</span>
              <span class="zt-badge">Revenue: $${b.totalRevenue}</span>
              <span class="zt-badge">Upkeep: $${cfg.monthlyUpkeep}/mo</span>
            </div>
            <div class="zt-inspector-tip">${cfg.description}</div>
            <div class="zt-inspector-actions">
              <button type="button" class="zt-action-btn danger" data-action="demolish-building" data-id="${b.id}">Demolish (+$${Math.round(cfg.cost * 0.4)})</button>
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
            <span class="zt-badge">Elev ${tile.elevation}</span>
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

  private renderDockDrawer(state: GameState): string {
    const dock = state.activeDock;
    if (!dock) return '';

    if (dock === 'construction') {
      const sub = state.constructionTab;
      let content = '';
      if (sub === 'terrain') {
        content = `
          <div class="zt-palette-strip" role="listbox" aria-label="Terrain Brushes">
            ${TERRAIN_LIST.map((t) => {
              const active =
                state.activeTool.kind === 'terrain' && state.activeTool.terrain === t.id;
              const thumb = this.sprites.getTerrainThumbUrl(t.id);
              return `
                <button type="button" id="terrain-${t.id}" class="zt-swatch-card ${active ? 'active' : ''}" data-action="select-terrain" data-terrain="${t.id}">
                  <span class="zt-sprite-frame tile"><img src="${thumb}" alt="" class="zt-sprite-thumb" /></span>
                  <span class="zt-swatch-name">${t.shortName}</span>
                  <span class="zt-swatch-cost">$${t.cost}</span>
                </button>
              `;
            }).join('')}
          </div>
        `;
      } else if (sub === 'paths') {
        content = `
          <div class="zt-palette-strip" role="listbox" aria-label="Path Styles">
            ${PATH_LIST.map((p) => {
              const active = state.activeTool.kind === 'path' && state.activeTool.path === p.id;
              const thumb = this.sprites.getPathThumbUrl(p.id);
              return `
                <button type="button" id="path-${p.id}" class="zt-swatch-card ${active ? 'active' : ''}" data-action="select-path" data-path="${p.id}">
                  <span class="zt-sprite-frame tile"><img src="${thumb}" alt="" class="zt-sprite-thumb" /></span>
                  <span class="zt-swatch-name">${p.shortName}</span>
                  <span class="zt-swatch-cost">$${p.cost}</span>
                </button>
              `;
            }).join('')}
          </div>
        `;
      } else {
        const elevActions: { id: ElevationAction; name: string; icon: string }[] = [
          { id: 'raise', name: 'Raise Hill', icon: ICONS.raise },
          { id: 'lower', name: 'Lower Land', icon: ICONS.lower },
          { id: 'flatten', name: 'Flatten', icon: ICONS.flatten },
        ];
        content = `
          <div class="zt-palette-strip" role="listbox" aria-label="Elevation Tools">
            ${elevActions
              .map((a) => {
                const active =
                  state.activeTool.kind === 'elevation' && state.activeTool.action === a.id;
                return `
                  <button type="button" id="elev-${a.id}" class="zt-swatch-card ${active ? 'active' : ''}" data-action="select-elevation" data-elev="${a.id}">
                    <span class="zt-swatch-icon">${a.icon}</span>
                    <span class="zt-swatch-name">${a.name}</span>
                    <span class="zt-swatch-cost">$15</span>
                  </button>
                `;
              })
              .join('')}
          </div>
        `;
      }

      return `
        <div class="zt-drawer" id="dock-drawer">
          <div class="zt-drawer-header">
            <div class="zt-subtabs" role="tablist">
              <button type="button" id="subtab-terrain" class="zt-subtab ${sub === 'terrain' ? 'active' : ''}" data-action="set-construction-tab" data-tab="terrain">Terrain (12)</button>
              <button type="button" id="subtab-paths" class="zt-subtab ${sub === 'paths' ? 'active' : ''}" data-action="set-construction-tab" data-tab="paths">Paths (4)</button>
              <button type="button" id="subtab-elevation" class="zt-subtab ${sub === 'elevation' ? 'active' : ''}" data-action="set-construction-tab" data-tab="elevation">Elevation</button>
            </div>
            <button type="button" class="zt-drawer-collapse" data-action="collapse-dock" aria-label="Collapse Drawer">${ICONS.chevronDown}</button>
          </div>
          ${content}
        </div>
      `;
    }

    if (dock === 'animals') {
      const packs = state.enabledPacks;
      const pack: ExpansionPack =
        state.animalPackTab === 'dinoDigs' && !packs.dinoDigs
          ? 'base'
          : state.animalPackTab === 'marineMania' && !packs.marineMania
            ? 'base'
            : state.animalPackTab;
      const list = ALL_ANIMALS.filter((a) => a.pack === pack && packs[a.pack]);
      return `
        <div class="zt-drawer" id="dock-drawer">
          <div class="zt-drawer-header">
            <div class="zt-subtabs" role="tablist">
              <button type="button" id="anipack-base" class="zt-subtab ${pack === 'base' ? 'active' : ''}" data-action="set-animal-pack" data-pack="base">Base (6)</button>
              ${
                packs.dinoDigs
                  ? `<button type="button" id="anipack-dinoDigs" class="zt-subtab ${pack === 'dinoDigs' ? 'active' : ''}" data-action="set-animal-pack" data-pack="dinoDigs">Dino Digs (4)</button>`
                  : ''
              }
              ${
                packs.marineMania
                  ? `<button type="button" id="anipack-marineMania" class="zt-subtab ${pack === 'marineMania' ? 'active' : ''}" data-action="set-animal-pack" data-pack="marineMania">Marine (4)</button>`
                  : ''
              }
            </div>
            <button type="button" class="zt-drawer-collapse" data-action="collapse-dock" aria-label="Collapse Drawer">${ICONS.chevronDown}</button>
          </div>
          <div class="zt-palette-strip" role="listbox" aria-label="Adoptable Species">
            ${list
              .map((a) => {
                const active =
                  state.activeTool.kind === 'animal' && state.activeTool.speciesId === a.id;
                const tag = a.hatchedFromEgg
                  ? 'Egg · Elec.'
                  : a.requiresTank
                    ? `Depth ${a.minWaterDepth}+${a.trainableForShows ? ' · Show' : ''}`
                    : a.biome.split('/')[0].trim();
                const thumb = this.sprites.getAnimalThumbUrl(a.id);
                return `
                  <button type="button" id="animal-${a.id}" class="zt-swatch-card ${active ? 'active' : ''}" data-action="select-animal" data-animal="${a.id}">
                    <span class="zt-sprite-frame"><img src="${thumb}" alt="" class="zt-sprite-thumb" /></span>
                    <span class="zt-swatch-name">${a.shortName}</span>
                    <span class="zt-swatch-sub">${tag}</span>
                    <span class="zt-swatch-cost">$${a.cost.toLocaleString()}</span>
                  </button>
                `;
              })
              .join('')}
          </div>
        </div>
      `;
    }

    if (dock === 'exhibits') {
      const packs = state.enabledPacks;
      const sub: ExhibitSubTab =
        state.exhibitTab === 'tanks' && !packs.marineMania ? 'fences' : state.exhibitTab;
      const presetBar =
        sub === 'fences' || sub === 'tanks'
          ? `
            <div class="zt-drawer-presets">
              <span class="zt-preset-caption">Size:</span>
              ${this.renderEnclosurePresetButtons(state.enclosurePreset, true, 'drawer-preset')}
            </div>
          `
          : '';
      let content = '';
      if (sub === 'fences') {
        const landFences = ALL_FENCES.filter((f) => !f.isTankWall && packs[f.pack]);
        content = `
          ${presetBar}
          <div class="zt-palette-strip" role="listbox" aria-label="Land & Electrified Fences">
            ${landFences
              .map((f) => {
                const active = state.activeTool.kind === 'fence' && state.activeTool.fenceId === f.id;
                const thumb = this.sprites.getFenceThumbUrl(f.id);
                return `
                  <button type="button" id="fence-${f.id}" class="zt-swatch-card ${active ? 'active' : ''}" data-action="select-fence" data-fence="${f.id}">
                    <span class="zt-sprite-frame"><img src="${thumb}" alt="" class="zt-sprite-thumb" /></span>
                    <span class="zt-swatch-name">${f.shortName}</span>
                    <span class="zt-swatch-cost">$${f.cost}</span>
                  </button>
                `;
              })
              .join('')}
          </div>
        `;
      } else if (sub === 'tanks') {
        const tankWalls = ALL_FENCES.filter((f) => f.isTankWall && packs[f.pack]);
        const marineItems = ALL_SCENERY.filter((s) => s.kind === 'marine_item' && packs[s.pack]);
        content = `
          ${presetBar}
          <div class="zt-palette-strip" role="listbox" aria-label="Marine Mania Tanks & Props">
            ${tankWalls
              .map((f) => {
                const active = state.activeTool.kind === 'fence' && state.activeTool.fenceId === f.id;
                const thumb = this.sprites.getFenceThumbUrl(f.id);
                return `
                  <button type="button" id="fence-${f.id}" class="zt-swatch-card ${active ? 'active' : ''}" data-action="select-fence" data-fence="${f.id}">
                    <span class="zt-sprite-frame"><img src="${thumb}" alt="" class="zt-sprite-thumb" /></span>
                    <span class="zt-swatch-name">${f.shortName}</span>
                    <span class="zt-swatch-cost">$${f.cost}</span>
                  </button>
                `;
              })
              .join('')}
            ${marineItems
              .map((s) => {
                const active =
                  state.activeTool.kind === 'scenery' && state.activeTool.sceneryId === s.id;
                const thumb = this.sprites.getSceneryThumbUrl(s.id);
                return `
                  <button type="button" id="scenery-${s.id}" class="zt-swatch-card ${active ? 'active' : ''}" data-action="select-scenery" data-scenery="${s.id}">
                    <span class="zt-sprite-frame"><img src="${thumb}" alt="" class="zt-sprite-thumb" /></span>
                    <span class="zt-swatch-name">${s.shortName}</span>
                    <span class="zt-swatch-cost">$${s.cost}</span>
                  </button>
                `;
              })
              .join('')}
          </div>
        `;
      } else {
        const kind = sub === 'foliage' ? 'foliage' : sub === 'rocks' ? 'rock' : 'shelter';
        const items = ALL_SCENERY.filter((s) => s.kind === kind && packs[s.pack]);
        content = `
          <div class="zt-palette-strip" role="listbox" aria-label="Exhibit Scenery">
            ${items
              .map((s) => {
                const active =
                  state.activeTool.kind === 'scenery' && state.activeTool.sceneryId === s.id;
                const thumb = this.sprites.getSceneryThumbUrl(s.id);
                return `
                  <button type="button" id="scenery-${s.id}" class="zt-swatch-card ${active ? 'active' : ''}" data-action="select-scenery" data-scenery="${s.id}">
                    <span class="zt-sprite-frame"><img src="${thumb}" alt="" class="zt-sprite-thumb" /></span>
                    <span class="zt-swatch-name">${s.shortName}</span>
                    <span class="zt-swatch-cost">$${s.cost}</span>
                  </button>
                `;
              })
              .join('')}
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
              <button type="button" id="exsub-foliage" class="zt-subtab ${sub === 'foliage' ? 'active' : ''}" data-action="set-exhibit-tab" data-tab="foliage">Foliage</button>
              <button type="button" id="exsub-rocks" class="zt-subtab ${sub === 'rocks' ? 'active' : ''}" data-action="set-exhibit-tab" data-tab="rocks">Rocks</button>
              <button type="button" id="exsub-shelters" class="zt-subtab ${sub === 'shelters' ? 'active' : ''}" data-action="set-exhibit-tab" data-tab="shelters">Shelters</button>
            </div>
            <button type="button" class="zt-drawer-collapse" data-action="collapse-dock" aria-label="Collapse Drawer">${ICONS.chevronDown}</button>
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
            <button type="button" class="zt-drawer-collapse" data-action="collapse-dock" aria-label="Collapse Drawer">${ICONS.chevronDown}</button>
          </div>
          <div class="zt-palette-strip" role="listbox" aria-label="Zoo Staff">
            ${staffList
              .map((s) => {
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
              })
              .join('')}
          </div>
        </div>
      `;
    }

    if (dock === 'buildings') {
      const buildingList = ALL_BUILDINGS.filter((b) => state.enabledPacks[b.pack]);
      return `
        <div class="zt-drawer" id="dock-drawer">
          <div class="zt-drawer-header">
            <strong style="font-family:var(--zt-font-display);font-size:15px;color:var(--zt-text-gold);">
              Guest Amenities${state.enabledPacks.marineMania ? ' &amp; Show Grandstands' : ''}
            </strong>
            <button type="button" class="zt-drawer-collapse" data-action="collapse-dock" aria-label="Collapse Drawer">${ICONS.chevronDown}</button>
          </div>
          <div class="zt-palette-strip" role="listbox" aria-label="Guest Buildings">
            ${buildingList
              .map((b) => {
                const active =
                  state.activeTool.kind === 'building' && state.activeTool.buildingId === b.id;
                const thumb = this.sprites.getBuildingThumbUrl(b.id);
                return `
                  <button type="button" id="bldg-${b.id}" class="zt-swatch-card ${active ? 'active' : ''}" data-action="select-building" data-building="${b.id}">
                    <span class="zt-sprite-frame"><img src="${thumb}" alt="" class="zt-sprite-thumb" /></span>
                    <span class="zt-swatch-name">${b.shortName}</span>
                    <span class="zt-swatch-cost">$${b.cost}</span>
                  </button>
                `;
              })
              .join('')}
          </div>
        </div>
      `;
    }

    if (dock === 'finances') {
      const e = state.economy;
      const m = state.metrics;
      return `
        <div class="zt-drawer" id="dock-drawer">
          <div class="zt-drawer-header">
            <strong style="font-family:var(--zt-font-display);font-size:15px;color:var(--zt-forest-900);">
              Zoo Finances & Park Metrics
            </strong>
            <button type="button" class="zt-drawer-collapse" data-action="collapse-dock" aria-label="Collapse Drawer">${ICONS.chevronDown}</button>
          </div>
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
              <div class="zt-info-k">Map Grid / Culled</div>
              <div class="zt-info-v">${state.mapWidth}×${state.mapHeight} (${state.visibleTileCount} drawn)</div>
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

          <div class="zt-pause-section">
            <h3>Settings (Audio &amp; Zoom)</h3>
            <div class="zt-pause-row">
              <span>Retro Sound Effects</span>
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
              const pct = isZeroRule
                ? o.completed
                  ? 100
                  : 0
                : Math.min(100, Math.round((o.current / Math.max(1, o.target)) * 100));
              const unit = o.unit ?? '';
              const rightText = isZeroRule
                ? `${o.current} active`
                : `${o.current}${unit} / ${o.target}${unit}`;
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
          ${SCENARIOS.filter((item) => item.id !== 'freeform')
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

    this.sound.playClick();

    switch (action) {
      case 'toggle-pause-menu': {
        if (this.showPauseModal) {
          this.closePauseModal(true);
        } else {
          this.showObjectivesModal = false;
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
        this.confirmExitUnsaved = false;
        this.speedBeforePause = null;
        this.store.setAppView('HOME');
        break;
      case 'toggle-objectives':
        this.showPauseModal = false;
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
        this.dismissedResultModal = false;
        this.store.restoreFromSave(saved);
        this.sound.playPlace();
        break;
      }
      case 'export-json': {
        const filename = downloadZooJson(this.store);
        this.store.notify(`Exported ${filename}`, 'success');
        this.sound.playCoin();
        break;
      }
      case 'import-json':
        this.fileInput.click();
        break;
      case 'load-scenario': {
        const id = target.dataset.scenario as GameState['scenario']['id'];
        this.showObjectivesModal = false;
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
        this.store.setSpeed(Number(target.dataset.speed) as 0 | 1 | 2);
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
      case 'select-dock':
        this.store.setActiveDock(target.dataset.dock as DockCategory);
        break;
      case 'collapse-dock':
        this.store.setActiveDock(null);
        break;
      case 'set-construction-tab':
        this.store.setConstructionTab(target.dataset.tab as 'terrain' | 'paths' | 'elevation');
        break;
      case 'set-exhibit-tab':
        this.store.setExhibitTab(target.dataset.tab as ExhibitSubTab);
        break;
      case 'set-animal-pack':
        this.store.setAnimalPackTab(target.dataset.pack as ExpansionPack);
        break;
      case 'select-terrain': {
        const terrain = target.dataset.terrain as keyof typeof TERRAIN_MAP;
        const curr = this.store.getState().activeTool;
        const brushSize: BrushSize =
          curr.kind === 'terrain' || curr.kind === 'elevation' || curr.kind === 'bulldoze'
            ? curr.brushSize
            : 1;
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
            : 1;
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
      case 'select-building':
        this.store.setActiveTool({
          kind: 'building',
          buildingId: target.dataset.building as BuildingId,
        });
        break;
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
      case 'set-brush':
        this.store.setBrushSize(Number(target.dataset.size) as BrushSize);
        break;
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
      case 'inspect-exhibit':
        this.store.setInspector({ kind: 'exhibit', exhibitId: target.dataset.id! });
        break;
      case 'tank-depth-up':
        this.store.adjustExhibitTankDepth(target.dataset.id!, 1);
        break;
      case 'tank-depth-down':
        this.store.adjustExhibitTankDepth(target.dataset.id!, -1);
        break;
      case 'restore-power':
        this.store.manualRestorePower(target.dataset.id!);
        break;
      case 'recapture-animal':
        this.store.recaptureAnimal(target.dataset.id!);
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
      case 'take-loan':
        this.store.takeLoan();
        break;
      case 'repay-loan':
        this.store.repayLoan();
        break;
    }
  };
}
