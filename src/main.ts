import './styles/tokens.css';
import './styles/hud.css';

import { SoundManager } from './audio/SoundManager';
import { CameraController } from './engine/CameraController';
import { GameStore } from './engine/GameStore';
import { saveToLocalStorage } from './engine/SaveManager';
import { IsoRenderer } from './renderer/IsoRenderer';
import { HudController } from './ui/HudController';
import { MiniMap } from './ui/MiniMap';

function registerServiceWorker(): void {
  if ('serviceWorker' in navigator && import.meta.env.PROD) {
    window.addEventListener('load', () => {
      navigator.serviceWorker.register('./sw.js').catch(() => {
        // Gracefully ignore SW registration failures in restricted webviews
      });
    });
  }
}

function bootstrap(): void {
  const canvas = document.getElementById('game-canvas') as HTMLCanvasElement | null;
  const hudRoot = document.getElementById('hud-root');

  if (!canvas || !hudRoot) {
    throw new Error('Missing #game-canvas or #hud-root mount elements');
  }

  const store = new GameStore('small_zoo');
  const renderer = new IsoRenderer(canvas);
  const sound = new SoundManager();

  // Sync persisted mute preference into HUD state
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
  new HudController(hudRoot, canvas, store, sound);

  // Periodic background autosave every 45s once the player has started building
  window.setInterval(() => {
    if (store.animals.length > 0 || store.buildings.length > 0 || store.exhibits.length > 0) {
      try {
        saveToLocalStorage(store);
      } catch {
        // Ignore storage quota errors
      }
    }
  }, 45000);

  const handleResize = () => {
    renderer.resize();
  };
  window.addEventListener('resize', handleResize);
  window.addEventListener('orientationchange', () => {
    window.setTimeout(handleResize, 120);
  });

  let lastFrameMs = performance.now();
  let fpsFrameCount = 0;
  let fpsWindowStart = lastFrameMs;

  const frame = (nowMs: number) => {
    const dtSeconds = Math.max(0, (nowMs - lastFrameMs) / 1000);
    lastFrameMs = nowMs;

    cameraController.stepInertia(dtSeconds);
    store.stepSimulation(dtSeconds);
    const stats = renderer.render(store, nowMs);
    miniMap.render(nowMs);

    fpsFrameCount++;
    if (nowMs - fpsWindowStart >= 500) {
      const fps = Math.round((fpsFrameCount * 1000) / (nowMs - fpsWindowStart));
      store.setPerformanceTelemetry(fps, stats.visibleTiles, stats.totalTiles);
      fpsFrameCount = 0;
      fpsWindowStart = nowMs;
    }

    requestAnimationFrame(frame);
  };

  requestAnimationFrame(frame);
  registerServiceWorker();
}

bootstrap();
