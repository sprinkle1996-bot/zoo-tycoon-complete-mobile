import { ELEV_STEP } from '../engine/IsoMath';
import type { Point2D } from '../engine/IsoMath';
import type { TileMap } from '../engine/TileMap';
import type { ExhibitInfo } from '../types/entities';
import type { TileData } from '../types/grid';
import { riseAt, roofOf } from '../world/aviary';

type Project = (mx: number, my: number, height: number) => Point2D;
export type AviaryKind = 'mesh' | 'glass';

const LOOK = {
  mesh: { frame: '#2f5a49', light: '#6f9f88', fill: 'rgba(120, 160, 140, 0.07)' },
  glass: { frame: '#6d7f88', light: '#f2f8f7', fill: 'rgba(196, 232, 244, 0.17)' },
} as const;

const nets: Partial<Record<'wall' | 'roof', CanvasPattern>> = {};
/** Wire netting as a repeating picture, which is far quicker to lay on than drawing every thread. */
function netting(ctx: CanvasRenderingContext2D, of: 'wall' | 'roof'): CanvasPattern | string {
  const known = nets[of];
  if (known) return known;
  const [w, h] = of === 'wall' ? [8, 11] : [16, 8];
  const k = 3;
  const c = document.createElement('canvas');
  c.width = w * k;
  c.height = h * k;
  const g = c.getContext('2d')!;
  g.scale(k, k);
  g.strokeStyle = of === 'wall' ? 'rgba(30, 58, 47, 0.42)' : 'rgba(30, 58, 47, 0.3)';
  g.lineWidth = of === 'wall' ? 0.6 : 0.55;
  g.beginPath();
  for (const d of [-1, 0, 1]) {
    g.moveTo(-w + d * w, -h);
    g.lineTo(w * 2 + d * w, h * 2);
    g.moveTo(w * 2 + d * w, -h);
    g.lineTo(-w + d * w, h * 2);
  }
  g.stroke();
  const made = ctx.createPattern(c, 'repeat');
  if (!made) return 'rgba(0, 0, 0, 0)';
  made.setTransform(new DOMMatrix().scale(1 / k));
  nets[of] = made;
  return made;
}

/** One stretch of aviary wall, from `from` up to the eaves. */
export function drawAviaryWall(ctx: CanvasRenderingContext2D, a: Point2D, b: Point2D, h: number, kind: AviaryKind, from: number, worn: boolean, fine: boolean): void {
  const look = LOOK[kind];
  const at = (t: number, up: number): [number, number] => [a.x + (b.x - a.x) * t, a.y + (b.y - a.y) * t - up];
  const line = (t0: number, u0: number, t1: number, u1: number) => {
    ctx.moveTo(...at(t0, u0));
    ctx.lineTo(...at(t1, u1));
  };
  ctx.fillStyle = worn ? 'rgba(214, 120, 96, 0.2)' : look.fill;
  ctx.beginPath();
  ctx.moveTo(...at(0, from));
  ctx.lineTo(...at(1, from));
  ctx.lineTo(...at(1, h));
  ctx.lineTo(...at(0, h));
  ctx.closePath();
  ctx.fill();
  if (kind === 'mesh') {
    if (fine) {
      ctx.fillStyle = netting(ctx, 'wall');
      ctx.fill();
    }
  } else {
    // A streak of light down the pane
    ctx.fillStyle = 'rgba(255, 255, 255, 0.16)';
    ctx.beginPath();
    ctx.moveTo(...at(0.2, h * 0.94));
    ctx.lineTo(...at(0.42, h * 0.94));
    ctx.lineTo(...at(0.66, from + 3));
    ctx.lineTo(...at(0.44, from + 3));
    ctx.closePath();
    ctx.fill();
  }
  const bars = kind === 'glass' ? [0.36, 0.7] : [0.5];
  for (const [color, wide] of [[look.frame, 2.3], [look.light, 0.9]] as const) {
    ctx.strokeStyle = color;
    ctx.lineWidth = wide;
    ctx.beginPath();
    line(0, 0, 0, h);
    line(1, 0, 1, h);
    line(0, h, 1, h);
    if (wide < 1 || kind === 'glass') for (const f of bars) if (h * f > from) line(0, h * f, 1, h * f);
    if (from === 0 && wide > 1) line(0, 1.5, 1, 1.5);
    ctx.stroke();
  }
}

/** The bit of see-through roof over one tile. Drawn after everything that stands on it. */
export function drawAviaryRoof(ctx: CanvasRenderingContext2D, map: TileMap, ex: ExhibitInfo, tile: TileData, project: Project, fine: boolean): void {
  const roof = roofOf(map, ex);
  const { x, y } = tile;
  const z = (cx: number, cy: number) => (ex.roofPx + riseAt(map, roof, cx, cy)) / ELEV_STEP;
  const q = [project(x, y, z(x, y)), project(x + 1, y, z(x + 1, y)), project(x + 1, y + 1, z(x + 1, y + 1)), project(x, y + 1, z(x, y + 1))];
  const [a, b, c, d] = q;
  ctx.beginPath();
  ctx.moveTo(a.x, a.y);
  for (const p of [b, c, d]) ctx.lineTo(p.x, p.y);
  ctx.closePath();
  // Seen at a slant, the far side of the dome catches more light
  const area = Math.abs((c.x - a.x) * (d.y - b.y) - (c.y - a.y) * (d.x - b.x)) / 2;
  const slant = 1 - Math.min(1, area / 1500);
  if (fine || ex.aviaryKind === 'glass') {
    ctx.fillStyle = ex.aviaryKind === 'glass' ? `rgba(208, 238, 248, ${(0.07 + slant * 0.2).toFixed(3)})` : `rgba(150, 185, 168, ${(0.03 + slant * 0.09).toFixed(3)})`;
    ctx.fill();
  }
  if (fine && ex.aviaryKind !== 'glass') {
    ctx.fillStyle = netting(ctx, 'roof');
    ctx.fill();
  }
  // Ribs: two sides of each tile, and the eaves where the roof ends
  ctx.beginPath();
  ctx.moveTo(d.x, d.y);
  ctx.lineTo(a.x, a.y);
  ctx.lineTo(b.x, b.y);
  const rim = (dx: number, dy: number) => !ex.tileKeys.has(`${x + dx},${y + dy}`);
  if (rim(1, 0)) {
    ctx.moveTo(b.x, b.y);
    ctx.lineTo(c.x, c.y);
  }
  if (rim(0, 1)) {
    ctx.moveTo(c.x, c.y);
    ctx.lineTo(d.x, d.y);
  }
  ctx.strokeStyle = ex.aviaryKind === 'glass' ? 'rgba(150, 172, 182, 0.72)' : 'rgba(58, 104, 85, 0.68)';
  ctx.lineWidth = 1.3;
  ctx.stroke();
}
