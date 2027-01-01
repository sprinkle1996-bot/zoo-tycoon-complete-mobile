import type { GameStore } from '../engine/GameStore';
import { ANIMAL_CATALOG } from '../data/catalog';
import { viewToMapFloat, worldToTileFloat } from '../engine/IsoMath';
import { sceneFor, type Scene } from './Soundtrack';

/** How near the middle of the screen an animal has to be to set the music, in tiles */
const NEAR = 13;

/** Which animals are in the middle of the screen, and which kinds live in this zoo. */
export function lookAround(store: GameStore): { scene: Scene; here: ReadonlySet<Scene> } {
  const here = new Set<Scene>();
  if (store.getState().appView !== 'PLAYING') return { scene: 'menu', here };
  const v = worldToTileFloat(store.camera.x, store.camera.y);
  const mid = viewToMapFloat(v.x, v.y, store.map.width, store.map.height, store.getState().mapRotation);
  let scene: Scene = 'park';
  let best = NEAR * NEAR;
  for (const a of store.animals) {
    const cfg = ANIMAL_CATALOG[a.speciesId];
    if (!cfg) continue;
    const s = sceneFor(cfg.biome, cfg.pack);
    here.add(s);
    const d = (a.x - mid.x) ** 2 + (a.y - mid.y) ** 2;
    if (d < best) {
      best = d;
      scene = s;
    }
  }
  return { scene, here };
}
