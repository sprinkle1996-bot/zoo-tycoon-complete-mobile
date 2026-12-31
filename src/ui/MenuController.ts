import type { SoundManager } from '../audio/SoundManager';
import { isScenarioUnlocked, SCENARIOS } from '../data/scenarios';
import type { GameStore, SandboxOptions } from '../engine/GameStore';
import {
  deleteZooSlot,
  getCompletedScenarios,
  getLatestSavedZoo,
  listSavedZoos,
  loadZooSlot,
  parseSaveJson,
  saveImportedZoo,
} from '../engine/SaveManager';
import type { BiomeTemplate, GameState } from '../types/game';
import { ICONS } from './Icons';

interface BiomeCardSpec {
  id: BiomeTemplate;
  name: string;
  subtitle: string;
  tag: string;
  swatchGradient: string;
}

const BIOME_TEMPLATES: readonly BiomeCardSpec[] = [
  {
    id: 'grassy_plains',
    name: 'Grassy Plains',
    subtitle: 'Classic flat emerald meadow with central fountain avenue.',
    tag: 'Classic',
    swatchGradient: 'linear-gradient(135deg, #689f38 0%, #4b7d26 55%, #37611b 100%)',
  },
  {
    id: 'savannah_flats',
    name: 'Savannah Flats',
    subtitle: 'Sunlit savannah & warm dirt plains with an oasis watering hole.',
    tag: 'Safari',
    swatchGradient: 'linear-gradient(135deg, #d7b65b 0%, #b38938 62%, #3a8da8 100%)',
  },
  {
    id: 'coastal_beach',
    name: 'Coastal Beach',
    subtitle: 'Golden sand shoreline & deep saltwater cove, ready for Marine Mania.',
    tag: 'Marine Mania',
    swatchGradient: 'linear-gradient(135deg, #e7d195 0%, #c8b074 45%, #1d6f96 100%)',
  },
  {
    id: 'prehistoric_valley',
    name: 'Prehistoric Valley',
    subtitle: 'Lush coniferous & rainforest ridges with a stream for Dinosaur Digs.',
    tag: 'Dinosaur Digs',
    swatchGradient: 'linear-gradient(135deg, #2d5d34 0%, #1d4a32 58%, #3c7852 100%)',
  },
  {
    id: 'arctic_tundra',
    name: 'Arctic Tundra',
    subtitle: 'Crisp snow plains, glacial pools, and frost-dusted pine ridges.',
    tag: 'Ice Age',
    swatchGradient: 'linear-gradient(135deg, #eef6fa 0%, #c1dae8 58%, #38799e 100%)',
  },
];

const CASH_PRESETS = [15000, 50000, 100000, 250000, 500000] as const;

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function formatSavedTimestamp(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return 'Recently';
  return d.toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
}

export class MenuController {
  private root: HTMLElement;
  private store: GameStore;
  private sound: SoundManager;
  private importInput: HTMLInputElement;
  private pendingDeleteId: string | null = null;

  private draft: SandboxOptions = {
    zooName: 'My Zoo',
    mapSize: 60,
    biome: 'grassy_plains',
    startingCash: 50000,
    unlimitedCash: false,
    unlockAllSpecies: false,
    enabledPacks: {
      base: true,
      dinoDigs: true,
      marineMania: true,
    },
  };

  constructor(root: HTMLElement, store: GameStore, sound: SoundManager) {
    this.root = root;
    this.store = store;
    this.sound = sound;

    this.importInput = document.createElement('input');
    this.importInput.type = 'file';
    this.importInput.accept = '.json,application/json';
    this.importInput.className = 'sr-only';
    this.importInput.id = 'menu-import-input';
    document.body.appendChild(this.importInput);
    this.importInput.addEventListener('change', this.onImportFile);

    this.root.addEventListener('click', this.onClick);
    this.root.addEventListener('input', this.onInput);

    this.store.subscribe((state) => {
      if (state.appView !== 'PLAYING') {
        const activeId = document.activeElement?.id;
        if (activeId === 'ff-zoo-name' || activeId === 'ff-cash-slider') return;
      }
      this.render(state);
    });
  }

  private onImportFile = (): void => {
    const file = this.importInput.files?.[0];
    this.importInput.value = '';
    if (!file) return;
    file
      .text()
      .then((text) => {
        const parsed = parseSaveJson(text);
        const entry = saveImportedZoo(parsed);
        this.sound.playPlace();
        this.store.restoreFromSave(parsed, entry.id);
      })
      .catch(() => {
        this.store.notify('Could not import file — please choose a valid Zoo Tycoon .json save.', 'error');
      });
  };

  private onInput = (e: Event): void => {
    const target = e.target as HTMLInputElement;
    if (!target) return;

    if (target.id === 'ff-zoo-name') {
      this.draft.zooName = target.value;
      return;
    }

    if (target.id === 'ff-cash-slider') {
      const val = Number(target.value);
      this.draft.startingCash = val;
      this.draft.unlimitedCash = false;

      // Update live display and pill active state without destroying slider drag focus
      const valueEl = document.getElementById('ff-cash-readout');
      if (valueEl) valueEl.textContent = `$${val.toLocaleString()}`;
      this.root.querySelectorAll<HTMLElement>('[data-action="ff-cash"]').forEach((btn) => {
        btn.classList.toggle('active', Number(btn.dataset.val) === val);
      });
      const unlimToggle = document.getElementById('ff-unlimited-toggle');
      if (unlimToggle) {
        unlimToggle.classList.remove('on');
        unlimToggle.setAttribute('aria-checked', 'false');
      }
    }
  };

  private onClick = (e: MouseEvent): void => {
    const target = (e.target as HTMLElement).closest<HTMLElement>('[data-action]');
    if (!target) return;
    const action = target.dataset.action;
    if (!action) return;

    this.sound.playClick();

    switch (action) {
      case 'go-home':
        this.pendingDeleteId = null;
        this.store.setAppView('HOME');
        break;
      case 'go-freeform':
        this.store.setAppView('FREEFORM_SETUP');
        break;
      case 'go-scenarios':
        this.store.setAppView('SCENARIO_SELECT');
        break;
      case 'go-load':
        this.pendingDeleteId = null;
        this.store.setAppView('LOAD_ZOO');
        break;
      case 'continue-last': {
        const latest = getLatestSavedZoo();
        if (!latest) {
          this.store.notify('No recent zoo save found.', 'warning');
          this.render(this.store.getState());
          break;
        }
        const payload = loadZooSlot(latest.id);
        if (!payload) {
          this.store.notify('Saved zoo data could not be loaded.', 'error');
          break;
        }
        this.sound.playPlace();
        this.store.restoreFromSave(payload, latest.id);
        break;
      }
      case 'menu-toggle-mute': {
        const nextMuted = !this.store.getState().isMuted;
        this.sound.setMuted(nextMuted);
        this.store.setMuted(nextMuted);
        break;
      }
      case 'ff-size':
        this.draft.mapSize = Number(target.dataset.val) as 40 | 60 | 80;
        this.render(this.store.getState());
        break;
      case 'ff-biome':
        this.draft.biome = target.dataset.val as BiomeTemplate;
        this.render(this.store.getState());
        break;
      case 'ff-cash':
        this.draft.unlimitedCash = false;
        this.draft.startingCash = Number(target.dataset.val);
        this.render(this.store.getState());
        break;
      case 'ff-toggle-unlimited':
        this.draft.unlimitedCash = !this.draft.unlimitedCash;
        this.render(this.store.getState());
        break;
      case 'ff-toggle-unlock-all':
        this.draft.unlockAllSpecies = !this.draft.unlockAllSpecies;
        this.render(this.store.getState());
        break;
      case 'ff-toggle-pack': {
        const pack = target.dataset.pack as 'dinoDigs' | 'marineMania';
        this.draft.enabledPacks[pack] = !this.draft.enabledPacks[pack];
        this.render(this.store.getState());
        break;
      }
      case 'ff-start': {
        const nameInput = document.getElementById('ff-zoo-name') as HTMLInputElement | null;
        if (nameInput) {
          this.draft.zooName = nameInput.value;
        }
        this.sound.playPlace();
        this.store.startCustomSandbox({
          ...this.draft,
          enabledPacks: { ...this.draft.enabledPacks },
        });
        break;
      }
      case 'launch-scenario': {
        const scenarioId = target.dataset.scenario as GameState['scenario']['id'];
        const def = SCENARIOS.find((s) => s.id === scenarioId);
        if (!def || !isScenarioUnlocked(def, new Set(getCompletedScenarios()))) break;
        this.sound.playPlace();
        this.store.loadScenario(scenarioId);
        break;
      }
      case 'load-slot': {
        const id = target.dataset.id;
        if (!id) return;
        const payload = loadZooSlot(id);
        if (!payload) {
          this.store.notify('Could not read save slot.', 'error');
          this.render(this.store.getState());
          break;
        }
        this.sound.playPlace();
        this.store.restoreFromSave(payload, id);
        break;
      }
      case 'ask-delete-slot': {
        const id = target.dataset.id ?? null;
        this.pendingDeleteId = this.pendingDeleteId === id ? null : id;
        this.render(this.store.getState());
        break;
      }
      case 'confirm-delete-slot': {
        const id = target.dataset.id;
        if (!id) return;
        deleteZooSlot(id);
        this.pendingDeleteId = null;
        this.store.notify('Deleted saved zoo.', 'info');
        this.render(this.store.getState());
        break;
      }
      case 'cancel-delete-slot':
        this.pendingDeleteId = null;
        this.render(this.store.getState());
        break;
      case 'menu-import-json':
        this.importInput.click();
        break;
    }
  };

  private render(state: GameState): void {
    if (state.appView === 'PLAYING') {
      this.root.classList.remove('active');
      this.root.innerHTML = '';
      return;
    }

    this.root.classList.add('active');

    if (state.appView === 'HOME') {
      this.root.innerHTML = this.renderHome(state);
    } else if (state.appView === 'FREEFORM_SETUP') {
      this.root.innerHTML = this.renderFreeformSetup();
    } else if (state.appView === 'SCENARIO_SELECT') {
      this.root.innerHTML = this.renderScenarioSelect();
    } else if (state.appView === 'LOAD_ZOO') {
      this.root.innerHTML = this.renderLoadZoo();
    }
  }

  private renderHome(state: GameState): string {
    const latest = getLatestSavedZoo();
    const savesCount = listSavedZoos().length;
    const completedCount = getCompletedScenarios().length;

    const continueBtn = latest
      ? `
        <button type="button" id="menu-btn-continue" class="zt-plaque-btn primary" data-action="continue-last">
          <span class="zt-plaque-icon">${ICONS.play}</span>
          <span class="zt-plaque-copy">
            <strong>Continue Last Zoo</strong>
            <span>${escapeHtml(latest.zooName)} · ${latest.dateText} · ${latest.unlimitedCash ? '∞ Cash' : `$${latest.cash.toLocaleString()}`}</span>
          </span>
        </button>
      `
      : '';

    return `
      <main class="zt-menu-screen zt-home-screen" aria-label="Zoo Tycoon Main Menu">
        <div class="zt-home-topbar">
          <span class="zt-edition-pill">2003 Complete Collection</span>
          <button
            type="button"
            id="menu-btn-mute"
            class="zt-menu-icon-btn ${state.isMuted ? 'muted' : ''}"
            data-action="menu-toggle-mute"
            aria-label="${state.isMuted ? 'Unmute Audio' : 'Mute Audio'}"
          >
            ${state.isMuted ? ICONS.soundOff : ICONS.soundOn}
          </button>
        </div>

        <div class="zt-home-center">
          <div class="zt-title-crest">
            <div class="zt-title-emblem">
              <span class="zt-crest-line"></span>
              <span class="zt-crest-paw">${ICONS.animals}</span>
              <span class="zt-crest-line"></span>
            </div>
            <h2 class="zt-game-logo">ZOO TYCOON</h2>
            <div class="zt-logo-ribbon">COMPLETE COLLECTION</div>
            <div class="zt-pack-strip" aria-label="Included Expansions">
              <span class="zt-pack-chip base">Base Game</span>
              <span class="zt-pack-chip dino">Dinosaur Digs</span>
              <span class="zt-pack-chip marine">Marine Mania</span>
            </div>
          </div>

          <nav class="zt-home-actions" aria-label="Main Menu Options">
            ${continueBtn}
            <button type="button" id="menu-btn-freeform" class="zt-plaque-btn ${latest ? '' : 'primary'}" data-action="go-freeform">
              <span class="zt-plaque-icon">${ICONS.compass}</span>
              <span class="zt-plaque-copy">
                <strong>Play Freeform Game</strong>
                <span>Custom map size, biome, starting cash &amp; packs</span>
              </span>
            </button>
            <button type="button" id="menu-btn-scenario" class="zt-plaque-btn" data-action="go-scenarios">
              <span class="zt-plaque-icon">${ICONS.trophy}</span>
              <span class="zt-plaque-copy">
                <strong>Play Scenario</strong>
                <span>${completedCount} of ${SCENARIOS.length - 1} completed</span>
              </span>
            </button>
            <button type="button" id="menu-btn-load" class="zt-plaque-btn" data-action="go-load">
              <span class="zt-plaque-icon">${ICONS.folder}</span>
              <span class="zt-plaque-copy">
                <strong>Load Saved Zoo</strong>
                <span>${savesCount > 0 ? `${savesCount} saved park${savesCount === 1 ? '' : 's'} + JSON import` : 'Browse saves or import .json backup'}</span>
              </span>
            </button>
          </nav>
        </div>

        <footer class="zt-home-footer">
          <span>Mobile Browser Edition · 100% Offline PWA</span>
        </footer>
      </main>
    `;
  }

  private renderFreeformSetup(): string {
    const d = this.draft;
    const cashDisplay = d.unlimitedCash ? 'Unlimited (∞)' : `$${d.startingCash.toLocaleString()}`;

    return `
      <section class="zt-menu-screen zt-sub-screen" aria-label="Freeform Game Setup">
        <header class="zt-menu-header">
          <button type="button" class="zt-menu-back-icon" data-action="go-home" aria-label="Back to Main Menu">
            ${ICONS.back}
          </button>
          <div class="zt-menu-head-titles">
            <h2>Freeform Game Setup</h2>
            <p>Customize your sandbox park before opening the gates</p>
          </div>
        </header>

        <div class="zt-menu-scroll" id="freeform-scroll">
          <div class="zt-setup-grid">
            <div class="zt-setup-panel">
              <label class="zt-setup-label" for="ff-zoo-name">Zoo Name</label>
              <input
                type="text"
                id="ff-zoo-name"
                class="zt-menu-input"
                maxlength="36"
                placeholder="My Zoo"
                value="${escapeHtml(d.zooName)}"
              />
            </div>

            <div class="zt-setup-panel">
              <span class="zt-setup-label">Map Size</span>
              <div class="zt-segmented" role="radiogroup" aria-label="Map Size">
                ${(
                  [
                    { size: 40, name: 'Small', dim: '40×40' },
                    { size: 60, name: 'Medium', dim: '60×60' },
                    { size: 80, name: 'Large', dim: '80×80' },
                  ] as const
                )
                  .map(
                    (opt) => `
                  <button
                    type="button"
                    id="ff-size-${opt.size}"
                    class="zt-seg-btn ${d.mapSize === opt.size ? 'active' : ''}"
                    data-action="ff-size"
                    data-val="${opt.size}"
                    aria-checked="${d.mapSize === opt.size}"
                    role="radio"
                  >
                    <strong>${opt.name}</strong>
                    <span>${opt.dim}</span>
                  </button>
                `,
                  )
                  .join('')}
              </div>
            </div>

            <div class="zt-setup-panel zt-span-full">
              <span class="zt-setup-label">Map Type / Biome Template</span>
              <div class="zt-biome-grid" role="radiogroup" aria-label="Biome Template">
                ${BIOME_TEMPLATES.map(
                  (b) => `
                  <button
                    type="button"
                    id="ff-biome-${b.id}"
                    class="zt-biome-card ${d.biome === b.id ? 'active' : ''}"
                    data-action="ff-biome"
                    data-val="${b.id}"
                    aria-checked="${d.biome === b.id}"
                    role="radio"
                  >
                    <div class="zt-biome-swatch" style="background:${b.swatchGradient};">
                      <span class="zt-biome-tag">${b.tag}</span>
                      ${d.biome === b.id ? `<span class="zt-biome-check">${ICONS.check}</span>` : ''}
                    </div>
                    <div class="zt-biome-body">
                      <strong>${b.name}</strong>
                      <span>${b.subtitle}</span>
                    </div>
                  </button>
                `,
                ).join('')}
              </div>
            </div>

            <div class="zt-setup-panel">
              <div class="zt-setup-label-row">
                <span class="zt-setup-label">Starting Cash</span>
                <span class="zt-cash-readout" id="ff-cash-readout">${cashDisplay}</span>
              </div>

              <div class="zt-cash-pills">
                ${CASH_PRESETS.map(
                  (amt) => `
                  <button
                    type="button"
                    id="ff-cash-${amt}"
                    class="zt-cash-pill ${!d.unlimitedCash && d.startingCash === amt ? 'active' : ''}"
                    data-action="ff-cash"
                    data-val="${amt}"
                  >
                    $${(amt / 1000).toLocaleString()}k
                  </button>
                `,
                ).join('')}
              </div>

              <div class="zt-slider-wrap">
                <input
                  type="range"
                  id="ff-cash-slider"
                  class="zt-range-slider"
                  min="15000"
                  max="500000"
                  step="5000"
                  value="${d.startingCash}"
                  aria-label="Starting Cash Slider"
                />
                <div class="zt-slider-bounds">
                  <span>$15,000</span>
                  <span>$500,000</span>
                </div>
              </div>

              <div class="zt-toggle-row">
                <div class="zt-toggle-copy">
                  <strong>Unlimited Money</strong>
                  <span>Build freely with infinite zoo funds</span>
                </div>
                <button
                  type="button"
                  id="ff-unlimited-toggle"
                  role="switch"
                  aria-checked="${d.unlimitedCash}"
                  class="zt-switch ${d.unlimitedCash ? 'on' : ''}"
                  data-action="ff-toggle-unlimited"
                >
                  <span class="zt-switch-knob"></span>
                </button>
              </div>

              <div class="zt-toggle-row">
                <div class="zt-toggle-copy">
                  <strong>Start with All Species Unlocked</strong>
                  <span>Adopt all 118+ Base, Bonus, Dinosaur &amp; Marine species immediately</span>
                </div>
                <button
                  type="button"
                  id="ff-unlock-all-toggle"
                  role="switch"
                  aria-checked="${Boolean(d.unlockAllSpecies)}"
                  class="zt-switch ${d.unlockAllSpecies ? 'on' : ''}"
                  data-action="ff-toggle-unlock-all"
                >
                  <span class="zt-switch-knob"></span>
                </button>
              </div>
            </div>

            <div class="zt-setup-panel">
              <span class="zt-setup-label">Included Packs</span>
              <div class="zt-packs-list">
                <div class="zt-toggle-row locked">
                  <div class="zt-toggle-copy">
                    <strong>Base Game + Bonus <span class="zt-lock-pill">${ICONS.lock} Core</span></strong>
                    <span>45 Base + 19 Endangered/Bonus + 2 Secret species (Unicorn &amp; Mermaid)</span>
                  </div>
                  <span class="zt-switch on locked" aria-label="Base Game Locked On">
                    <span class="zt-switch-knob"></span>
                  </span>
                </div>

                <div class="zt-toggle-row">
                  <div class="zt-toggle-copy">
                    <strong>Dinosaur Digs (27 Species)</strong>
                    <span>T. rex, Spinosaurus, Apatosaurus, Triceratops, Mammoth, DRT Scientists &amp; Electric Fences</span>
                  </div>
                  <button
                    type="button"
                    id="ff-pack-dinoDigs"
                    role="switch"
                    aria-checked="${d.enabledPacks.dinoDigs}"
                    class="zt-switch ${d.enabledPacks.dinoDigs ? 'on' : ''}"
                    data-action="ff-toggle-pack"
                    data-pack="dinoDigs"
                  >
                    <span class="zt-switch-knob"></span>
                  </button>
                </div>

                <div class="zt-toggle-row">
                  <div class="zt-toggle-copy">
                    <strong>Marine Mania (27 Species)</strong>
                    <span>Dolphin, Orca, Whale Shark, Giant Squid, Narwhal, Show Tanks &amp; Marine Specialists</span>
                  </div>
                  <button
                    type="button"
                    id="ff-pack-marineMania"
                    role="switch"
                    aria-checked="${d.enabledPacks.marineMania}"
                    class="zt-switch ${d.enabledPacks.marineMania ? 'on' : ''}"
                    data-action="ff-toggle-pack"
                    data-pack="marineMania"
                  >
                    <span class="zt-switch-knob"></span>
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>

        <footer class="zt-menu-sticky-bar">
          <button type="button" id="ff-btn-back" class="zt-menu-cta secondary" data-action="go-home">
            ${ICONS.back}
            <span>Back</span>
          </button>
          <button type="button" id="ff-btn-start" class="zt-menu-cta primary" data-action="ff-start">
            ${ICONS.play}
            <span>Start Zoo</span>
          </button>
        </footer>
      </section>
    `;
  }

  private renderScenarioSelect(): string {
    const completed = new Set(getCompletedScenarios());
    const classicScenarios = SCENARIOS.filter((s) => s.id !== 'freeform');

    return `
      <section class="zt-menu-screen zt-sub-screen" aria-label="Scenario Selection">
        <header class="zt-menu-header">
          <button type="button" class="zt-menu-back-icon" data-action="go-home" aria-label="Back to Main Menu">
            ${ICONS.back}
          </button>
          <div class="zt-menu-head-titles">
            <h2>Select a Scenario</h2>
            <p>${completed.size} of ${classicScenarios.length} scenarios completed</p>
          </div>
        </header>

        <div class="zt-menu-scroll" id="scenario-scroll">
          <div class="zt-scenario-list">
            ${classicScenarios
              .map((sc) => {
                const isDone = completed.has(sc.id);
                const unlocked = isScenarioUnlocked(sc, completed);
                const need = (sc.unlockAfter ?? 0) - completed.size;
                const diffClass = sc.difficulty.toLowerCase();
                const packLabel =
                  sc.pack === 'dinoDigs'
                    ? 'Dinosaur Digs'
                    : sc.pack === 'marineMania'
                      ? 'Marine Mania'
                      : 'Base Game';
                const packClass =
                  sc.pack === 'dinoDigs' ? 'dino' : sc.pack === 'marineMania' ? 'marine' : 'base';

                return `
                  <button
                    type="button"
                    id="menu-scenario-${sc.id}"
                    class="zt-scen-card ${isDone ? 'completed' : ''} ${unlocked ? '' : 'locked'}"
                    ${unlocked ? '' : 'aria-disabled="true"'}
                    data-action="launch-scenario"
                    data-scenario="${sc.id}"
                  >
                    ${
                      isDone
                        ? `<span class="zt-completed-ribbon">${ICONS.check} Completed</span>`
                        : ''
                    }
                    <div class="zt-scen-badges">
                      <span class="zt-diff-badge ${diffClass}">${sc.difficulty}</span>
                      <span class="zt-pack-chip ${packClass}">${packLabel}</span>
                    </div>

                    <h3 class="zt-scen-title">${sc.title}</h3>
                    <p class="zt-scen-desc">${sc.description}</p>

                    <div class="zt-scen-stats">
                      <span class="zt-scen-stat"><strong>$${sc.startingCash.toLocaleString()}</strong> Cash${sc.startingLoan ? `, $${sc.startingLoan.toLocaleString()} owed` : ''}</span>
                      <span class="zt-scen-stat"><strong>${sc.monthLimit ?? '∞'} Months</strong> Limit</span>
                      <span class="zt-scen-stat"><strong>${sc.mapWidth}×${sc.mapHeight}</strong> Map</span>
                    </div>

                    <div class="zt-scen-objectives">
                      <div class="zt-scen-obj-title">Win Objectives</div>
                      <ul>
                        ${sc.objectives.map((o) => `<li>${o.label}</li>`).join('')}
                      </ul>
                    </div>

                    <div class="zt-scen-launch-hint">
                      <span>${unlocked ? 'Tap to Play Scenario' : `Complete ${need} more scenario${need === 1 ? '' : 's'} to unlock`}</span>
                      ${unlocked ? ICONS.play : ICONS.lock}
                    </div>
                  </button>
                `;
              })
              .join('')}
          </div>
        </div>

        <footer class="zt-menu-sticky-bar single">
          <button type="button" id="scen-btn-back" class="zt-menu-cta secondary" data-action="go-home">
            ${ICONS.back}
            <span>Back to Main Menu</span>
          </button>
        </footer>
      </section>
    `;
  }

  private renderLoadZoo(): string {
    const saves = listSavedZoos();

    const listHtml =
      saves.length === 0
        ? `
          <div class="zt-empty-saves">
            <div class="zt-empty-icon">${ICONS.folder}</div>
            <h3>No Saved Zoos Yet</h3>
            <p>Start a Freeform park or Scenario and save from the in-game Menu, or import a <code>.json</code> zoo backup below.</p>
          </div>
        `
        : `
          <div class="zt-saves-list">
            ${saves
              .map((entry) => {
                const confirming = this.pendingDeleteId === entry.id;
                return `
                  <article class="zt-save-slot-card" id="save-slot-${entry.id}">
                    <div class="zt-save-slot-top">
                      <div class="zt-save-slot-title-wrap">
                        <h3>${escapeHtml(entry.zooName)}</h3>
                        <div class="zt-save-slot-badges">
                          <span class="zt-mode-badge">${escapeHtml(entry.modeLabel)}</span>
                          ${entry.isAutosave ? '<span class="zt-auto-badge">Autosave</span>' : ''}
                          <span class="zt-dim-badge">${entry.mapWidth}×${entry.mapHeight}</span>
                        </div>
                      </div>
                      <span class="zt-save-time">${formatSavedTimestamp(entry.savedAt)}</span>
                    </div>

                    <div class="zt-save-slot-meta">
                      <span><strong>Date:</strong> ${escapeHtml(entry.dateText)}</span>
                      <span><strong>Cash:</strong> ${entry.unlimitedCash ? '∞' : `$${entry.cash.toLocaleString()}`}</span>
                      <span><strong>Rating:</strong> ${entry.zooRating}%</span>
                    </div>

                    <div class="zt-save-slot-actions">
                      ${
                        confirming
                          ? `
                            <span class="zt-del-confirm-text">Delete this save?</span>
                            <button type="button" class="zt-slot-btn danger" data-action="confirm-delete-slot" data-id="${entry.id}">Confirm Delete</button>
                            <button type="button" class="zt-slot-btn neutral" data-action="cancel-delete-slot">Cancel</button>
                          `
                          : `
                            <button type="button" class="zt-slot-btn primary" data-action="load-slot" data-id="${entry.id}">
                              ${ICONS.play}
                              <span>Load</span>
                            </button>
                            <button type="button" class="zt-slot-btn danger-outline" data-action="ask-delete-slot" data-id="${entry.id}">
                              ${ICONS.bulldoze}
                              <span>Delete</span>
                            </button>
                          `
                      }
                    </div>
                  </article>
                `;
              })
              .join('')}
          </div>
        `;

    return `
      <section class="zt-menu-screen zt-sub-screen" aria-label="Load Saved Zoo">
        <header class="zt-menu-header">
          <button type="button" class="zt-menu-back-icon" data-action="go-home" aria-label="Back to Main Menu">
            ${ICONS.back}
          </button>
          <div class="zt-menu-head-titles">
            <h2>Load Saved Zoo</h2>
            <p>${saves.length} saved park${saves.length === 1 ? '' : 's'} in browser storage</p>
          </div>
        </header>

        <div class="zt-menu-scroll" id="load-scroll">
          <div class="zt-import-banner">
            <div class="zt-import-copy">
              <strong>Restore from File</strong>
              <span>Import any exported Zoo Tycoon <code>.json</code> save file from your device.</span>
            </div>
            <button type="button" id="menu-btn-import" class="zt-slot-btn gold" data-action="menu-import-json">
              ${ICONS.upload}
              <span>Import Save (.json)</span>
            </button>
          </div>

          ${listHtml}
        </div>

        <footer class="zt-menu-sticky-bar single">
          <button type="button" id="load-btn-back" class="zt-menu-cta secondary" data-action="go-home">
            ${ICONS.back}
            <span>Back to Main Menu</span>
          </button>
        </footer>
      </section>
    `;
  }
}
