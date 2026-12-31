import { TERRAIN_MAP } from '../data/terrain';
import { BRIDGE_LIFT, TileMap, type MapLayoutType } from '../engine/TileMap';
import { slopeLight } from '../render/terrainShape';

const cache = new Map<string, string>();
const W = 256;
const H = 150;

function draw(layout: MapLayoutType, size: number): string {
  const map = new TileMap(size, size, layout);
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d')!;
  const u = (W - 8) / (size * 2);
  const rise = u * 0.95;
  const top = 26;
  const hex = (c: string, k: number) => {
    const n = parseInt(c.slice(1), 16);
    const f = (v: number) => Math.max(0, Math.min(255, Math.round(v * k)));
    return `rgb(${f((n >> 16) & 255)}, ${f((n >> 8) & 255)}, ${f(n & 255)})`;
  };
  for (let sum = 0; sum <= size * 2 - 2; sum++) {
    for (let x = Math.max(0, sum - size + 1); x <= Math.min(size - 1, sum); x++) {
      const y = sum - x;
      const t = map.getTile(x, y);
      if (!t) continue;
      const cfg = TERRAIN_MAP[t.terrain];
      const [a, b, c, d] = t.corners;
      const light = cfg.isWater ? 1 : slopeLight((b - a + c - d) / 2, (d - a + c - b) / 2);
      const px = W / 2 + (x - y) * u;
      const lift = (t.elevation + (t.path && cfg.isWater ? BRIDGE_LIFT : 0)) * rise;
      const py = top + (x + y) * u * 0.5 - lift;
      // Earth below the surface shows wherever the ground in front is lower
      const step = Math.max(map.stepBetween(x, y, x, y + 1), map.stepBetween(x, y, x + 1, y));
      const rim = x === size - 1 || y === size - 1;
      ctx.fillStyle = step >= 1 || rim ? hex(cfg.cliffLeft, 0.95) : hex(t.path ? '#d6cbb2' : cfg.baseColor, light * 0.93);
      ctx.fillRect(px - u, py + u * 0.5, u * 2, u * 0.6 + 4 * rise);
      ctx.fillStyle = hex(t.path ? '#d6cbb2' : cfg.baseColor, t.isExterior ? 0.72 : light);
      ctx.beginPath();
      ctx.moveTo(px, py - 0.4);
      ctx.lineTo(px + u + 0.4, py + u * 0.5);
      ctx.lineTo(px, py + u + 0.4);
      ctx.lineTo(px - u - 0.4, py + u * 0.5);
      ctx.fill();
    }
  }
  return canvas.toDataURL('image/png');
}

/** Picture of a map if it is ready, otherwise an empty string: fillMapPreviews draws it shortly after. */
export function cachedMapPreview(layout: string): string {
  return cache.get(layout) ?? '';
}

let queued = false;

/** Draws missing previews one per frame, so the menu opens at once. */
export function fillMapPreviews(root: HTMLElement): void {
  if (queued) return;
  const next = root.querySelector<HTMLImageElement>('img[data-map]:not([src])');
  if (!next) return;
  queued = true;
  requestAnimationFrame(() => {
    queued = false;
    const layout = next.dataset.map!;
    if (!cache.has(layout)) cache.set(layout, draw(layout as MapLayoutType, 60));
    root.querySelectorAll<HTMLImageElement>('img[data-map]').forEach((img) => {
      if (img.dataset.map === layout) img.src = cache.get(layout)!;
    });
    fillMapPreviews(root);
  });
}
