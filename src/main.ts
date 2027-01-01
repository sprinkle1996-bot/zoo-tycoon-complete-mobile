import './styles/tokens.css';
import './styles/hud.css';
import './styles/menus.css';
import './styles/retro.css';

import { callForSpecies } from './audio/animalCalls';
import { SoundManager } from './audio/SoundManager';
import { lookAround } from './audio/lookAround';
import { ALL_ANIMALS, ALL_BUILDINGS, ALL_SCENERY, ALL_STAFF } from './data/catalog';
import { CameraController } from './engine/CameraController';
import { GameStore } from './engine/GameStore';
import { saveZooSlot } from './engine/SaveManager';
import { modelSprites } from './render/ModelSprites';
import { IsoRenderer } from './renderer/IsoRenderer';
import { HudController } from './ui/HudController';
import { MenuController } from './ui/MenuController';
import { MiniMap } from './ui/MiniMap';
import { watchForUpdates } from './ui/updates';

function registerServiceWorker(): void {
  if ('serviceWorker' in navigator && import.meta.env.PROD) {
    window.addEventListener('load', () => {
      navigator.serviceWorker.register('./sw.js', { updateViaCache: 'none' }).catch(() => {
        // Gracefully ignore SW registration failures in restricted webviews
      });
    });
  }
}

function bootstrap(): void {
  const canvas = document.getElementById('game-canvas') as HTMLCanvasElement | null;
  const hudRoot = document.getElementById('hud-root');
  const menuRoot = document.getElementById('menu-root');

  if (!canvas || !hudRoot || !menuRoot) {
    throw new Error('Missing #game-canvas, #hud-root, or #menu-root mount elements');
  }

  const store = new GameStore('small_zoo');
  const renderer = new IsoRenderer(canvas);
  const sound = new SoundManager();

  // Sync persisted mute preference into HUD & menu state
  store.setMuted(sound.isMuted());

  // Wire game events to procedural Web Audio SFX
  store.onSfx((evt) => {
    if (evt === 'coin') sound.playCoin();
    else if (evt === 'hatch') sound.playHatch();
    else if (evt === 'splash') sound.playSplash();
    else if (evt === 'alert') sound.playAlert();
    else if (evt === 'victory') sound.playVictory();
  });

  const cameraController = new CameraController(canvas, store, renderer, sound);
  const miniMap = new MiniMap(store, renderer);
  new HudController(hudRoot, canvas, store, sound, renderer.getSprites());
  new MenuController(menuRoot, store, sound);

  // Park ambience, plus a call from whichever animal was just tapped
  let lastTappedAnimal: string | null = null;
  store.subscribe((state) => {
    const id = state.inspector?.kind === 'animal' ? state.inspector.animalId : null;
    if (id && id !== lastTappedAnimal) {
      const animal = store.animals.find((a) => a.id === id);
      if (animal && !animal.isEgg) sound.playAnimalCall(callForSpecies(animal.speciesId));
    }
    lastTappedAnimal = id;
  });
  window.setInterval(() => {
    const state = store.getState();
    sound.tickAmbience({
      playing: state.appView === 'PLAYING' && state.speed > 0,
      guests: store.guests.length,
      cold: store.map.getTile(2, 2)?.terrain === 'snow',
      ...lookAround(store),
    });
  }, 300);

  // Periodic background autosave every 45s while actively playing
  window.setInterval(() => {
    const state = store.getState();
    if (state.appView !== 'PLAYING') return;
    if (store.animals.length > 0 || store.buildings.length > 0 || store.exhibits.length > 0) {
      const save = () => {
        try {
          if (store.getState().appView === 'PLAYING') saveZooSlot(store, { isAutosave: true });
        } catch {
          // Ignore storage quota errors
        }
      };
      // Writing a big park takes a moment: wait until nothing is moving
      if ('requestIdleCallback' in window) window.requestIdleCallback(save, { timeout: 8000 });
      else setTimeout(save, 0);
    }
  }, 45000);

  let rafId: number | null = null;
  let lastFrameMs = performance.now();
  let fpsFrameCount = 0;
  let fpsWindowStart = lastFrameMs;

  const renderStaticBackdrop = () => {
    renderer.render(store, performance.now());
  };

  const frame = (nowMs: number) => {
    if (store.getState().appView !== 'PLAYING') {
      rafId = null;
      return;
    }

    const dtSeconds = Math.max(0, (nowMs - lastFrameMs) / 1000);
    lastFrameMs = nowMs;

    cameraController.stepInertia(dtSeconds);
    store.stepRotationAnimation(dtSeconds);
    store.stepFollowCamera(dtSeconds);
    store.stepSimulation(dtSeconds);
    const stats = renderer.render(store, nowMs);
    miniMap.render(nowMs);

    fpsFrameCount++;
    if (nowMs - fpsWindowStart >= 500) {
      const fps = Math.round((fpsFrameCount * 1000) / (nowMs - fpsWindowStart));
      store.setPerformanceTelemetry(fps, stats.visibleTiles, stats.totalTiles);
      fpsFrameCount = 0;
      fpsWindowStart = nowMs;
      fitScreen();
    }

    rafId = requestAnimationFrame(frame);
  };

  const syncLoopState = () => {
    const isPlaying = store.getState().appView === 'PLAYING';
    if (isPlaying) {
      if (rafId === null) {
        lastFrameMs = performance.now();
        fpsFrameCount = 0;
        fpsWindowStart = lastFrameMs;
        rafId = requestAnimationFrame(frame);
      }
    } else {
      if (rafId !== null) {
        cancelAnimationFrame(rafId);
        rafId = null;
      }
      cameraController.stopInertia();
      // Draw a single static isometric backdrop frame for the menu screen (zero idle battery drain)
      renderStaticBackdrop();
    }
  };

  store.subscribe(() => {
    syncLoopState();
  });

  // Folding phones can report a new window size before the page has taken it on, or not at all. So the map
  // watches its own size, and looks again shortly after any sign that the screen has changed.
  const fitScreen = () => {
    // Changing the size wipes the picture, so draw it again before it is shown
    if (renderer.resize()) renderer.render(store, performance.now());
  };
  if (typeof ResizeObserver !== 'undefined') new ResizeObserver(fitScreen).observe(canvas);
  let fitTimers: number[] = [];
  const screenChanged = () => {
    fitScreen();
    for (const t of fitTimers) window.clearTimeout(t);
    fitTimers = [120, 400, 1000].map((ms) => window.setTimeout(fitScreen, ms));
  };
  for (const type of ['resize', 'orientationchange', 'pageshow', 'focus']) window.addEventListener(type, screenChanged);
  window.visualViewport?.addEventListener('resize', screenChanged);
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) screenChanged();
  });

  // Render initial static isometric zoo backdrop behind the Home Screen
  renderStaticBackdrop();

  // The backdrop fills in as its sprites arrive, and menu pictures are drawn before anyone opens a menu
  let backdropQueued = false;
  modelSprites.onSprite = () => {
    if (backdropQueued || store.getState().appView === 'PLAYING') return;
    backdropQueued = true;
    requestAnimationFrame(() => {
      backdropQueued = false;
      if (store.getState().appView !== 'PLAYING') renderStaticBackdrop();
    });
  };
  const sprites = renderer.getSprites();
  modelSprites.prepare(() => {
    for (const s of ALL_STAFF) sprites.getStaffThumbUrl(s.role);
    for (const a of ALL_ANIMALS) sprites.getAnimalThumbUrl(a.id);
    for (const s of ALL_SCENERY) sprites.getSceneryThumbUrl(s.id);
    for (const b of ALL_BUILDINGS) sprites.getBuildingThumbUrl(b.id);
  });
  registerServiceWorker();
  watchForUpdates({
    isPlaying: () => store.getState().appView === 'PLAYING',
    atTitle: () => store.getState().appView === 'HOME',
    save: () => {
      if (store.animals.length + store.buildings.length + store.exhibits.length > 0) saveZooSlot(store, { isAutosave: true });
    },
  });
}

bootstrap();
