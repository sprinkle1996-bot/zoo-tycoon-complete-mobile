import { drawAllSurfaces } from './groundPatterns';
import { rasterModel } from './model3d';
import { buildModel, type SpriteJob } from './spriteJobs';

/** Draws sprites away from the main thread, so opening a menu or panning the map never waits for one. */
const port = self as unknown as {
  onmessage: ((e: MessageEvent<{ key: string; job: SpriteJob } | 'ground'>) => void) | null;
  postMessage(message: unknown, transfer: Transferable[]): void;
};

port.onmessage = (e) => {
  if (e.data === 'ground') {
    drawAllSurfaces((tile) => port.postMessage(tile, [tile.data.buffer]));
    port.postMessage('done', []);
    return;
  }
  const { key, job } = e.data;
  const raster = rasterModel(buildModel(job), job.heading, job.scale);
  port.postMessage({ key, raster }, [raster.data.buffer]);
};
