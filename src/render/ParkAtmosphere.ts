import type { TileData } from '../types/grid';

const HALF_W = 32;
const HALF_H = 16;

/** Light tint per month. Kept faint: it should read as weather, not a filter. */
const MONTH_TINT: readonly (string | null)[] = [
  'rgba(120, 160, 215, 0.13)', // Jan
  'rgba(120, 160, 215, 0.11)',
  'rgba(170, 205, 190, 0.05)',
  null,
  null,
  'rgba(255, 214, 120, 0.05)',
  'rgba(255, 206, 104, 0.08)', // Jul
  'rgba(255, 200, 96, 0.08)',
  'rgba(245, 170, 72, 0.07)',
  'rgba(232, 138, 50, 0.11)', // Oct
  'rgba(190, 140, 96, 0.1)',
  'rgba(120, 160, 215, 0.11)',
];

function tileHash(x: number, y: number): number {
  let h = (x * 374761393 + y * 668265263) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return (h ^ (h >>> 16)) >>> 0;
}

function makeCanvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return [c, c.getContext('2d')!];
}

function paintFlowerPatch(petal: string, seed: number): HTMLCanvasElement {
  const [canvas, ctx] = makeCanvas(26, 14);
  for (let i = 0; i < 6; i++) {
    const h = tileHash(seed, i);
    const x = 3 + (h % 19);
    const y = 4 + ((h >>> 8) % 7);
    ctx.fillStyle = '#36541a';
    ctx.fillRect(x, y + 1, 1, 3);
    ctx.fillStyle = petal;
    ctx.fillRect(x - 1, y, 3, 1);
    ctx.fillRect(x, y - 1, 1, 3);
    ctx.fillStyle = '#ffe48a';
    ctx.fillRect(x, y, 1, 1);
  }
  return canvas;
}

function paintTuft(): HTMLCanvasElement {
  const [canvas, ctx] = makeCanvas(14, 9);
  const blades: readonly [number, number, string][] = [
    [2, 5, '#3d5c1b'], [4, 7, '#86ad45'], [6, 8, '#6b9334'], [8, 6, '#9cc157'], [10, 5, '#4a6d20'],
  ];
  for (const [x, h, color] of blades) {
    ctx.fillStyle = color;
    ctx.fillRect(x, 9 - h, 1, h);
  }
  return canvas;
}

export class ParkAtmosphere {
  private readonly flowers = [
    paintFlowerPatch('#f4f1e4', 11),
    paintFlowerPatch('#e8c63c', 23),
    paintFlowerPatch('#c96a9a', 37),
  ];
  private readonly tuft = paintTuft();
  private readonly cloud: HTMLCanvasElement;

  constructor() {
    const [canvas, ctx] = makeCanvas(256, 128);
    for (const [x, y, r] of [[92, 62, 58], [150, 56, 52], [122, 76, 50], [188, 70, 40], [58, 72, 36]] as const) {
      const g = ctx.createRadialGradient(x, y, 0, x, y, r);
      g.addColorStop(0, 'rgba(14, 22, 30, 0.6)');
      g.addColorStop(1, 'rgba(14, 22, 30, 0)');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, 256, 128);
    }
    this.cloud = canvas;
  }

  /** Broad light and dark drifts across lawns, so open ground doesn't look like one repeated tile. */
  drawGroundVariation(ctx: CanvasRenderingContext2D, tile: TileData, pos: { x: number; y: number }): void {
    if (tile.path) return;
    if (tile.terrain !== 'grass' && tile.terrain !== 'savannah') return;
    const { x, y } = tile;
    const wave = Math.sin(x * 0.41 + y * 0.17) + Math.sin(y * 0.37 - x * 0.13 + 1.7) + Math.sin((x + y) * 0.71) * 0.5;
    const strength = Math.round(Math.max(-1, Math.min(1, wave / 2)) * 3) / 3;
    if (strength !== 0) {
      ctx.fillStyle = strength > 0 ? `rgba(226, 232, 120, ${strength * 0.13})` : `rgba(18, 44, 12, ${-strength * 0.17})`;
      ctx.beginPath();
      ctx.moveTo(pos.x, pos.y);
      ctx.lineTo(pos.x + HALF_W, pos.y + HALF_H);
      ctx.lineTo(pos.x, pos.y + HALF_H * 2);
      ctx.lineTo(pos.x - HALF_W, pos.y + HALF_H);
      ctx.closePath();
      ctx.fill();
    }

    const h = tileHash(x, y);
    const roll = h % 100;
    const dx = ((h >>> 8) % 18) - 9;
    const dy = ((h >>> 14) % 8) - 4;
    if (roll < 5 && tile.terrain === 'grass' && !tile.exhibitId) {
      ctx.drawImage(this.flowers[(h >>> 20) % this.flowers.length], pos.x + dx - 13, pos.y + HALF_H + dy - 7);
    } else if (roll < 17) {
      ctx.drawImage(this.tuft, pos.x + dx - 7, pos.y + HALF_H + dy - 6);
    }
  }

  /** Cloud shadows sliding over the park. Coordinates are world pixels. */
  drawCloudShadows(
    ctx: CanvasRenderingContext2D,
    area: { left: number; top: number; width: number; height: number },
    timeMs: number,
  ): void {
    ctx.save();
    ctx.imageSmoothingEnabled = true;
    ctx.globalAlpha = 0.34;
    const span = area.width + 900;
    for (let i = 0; i < 3; i++) {
      const travel = (timeMs * (0.011 + i * 0.003) + i * span * 0.37) % span;
      const x = area.left - 700 + travel;
      const y = area.top + area.height * (0.16 + i * 0.29);
      ctx.drawImage(this.cloud, x, y, 660 + i * 90, 300 + i * 34);
    }
    ctx.restore();
  }

  drawSeasonTint(ctx: CanvasRenderingContext2D, month: number, w: number, h: number): void {
    const tint = MONTH_TINT[month - 1];
    if (!tint) return;
    ctx.fillStyle = tint;
    ctx.fillRect(0, 0, w, h);
  }
}
