import { ELEV_STEP, type Point2D } from '../engine/IsoMath';
import type { TileMap } from '../engine/TileMap';
import type { PlacedBuilding } from '../types/entities';
import { plotOf, plotTiles } from '../world/footprints';
import { CAR_GAP, CARS, type Monorail, pointAt, type RailLine, SEATS } from '../world/monorail';
import { beamPx } from '../world/railWays';

type Project = (mx: number, my: number, height: number) => Point2D;

const LIVERY = ['#d8432f', '#2f74c0', '#2f9a62', '#e39a24', '#8a52ad'];
const HEADS = ['#f0c9a4', '#8f5c3a', '#e0ad80', '#5d3a26', '#d09a6c'];
const BEAM = 0.11;

const shade = (hex: string, k: number): string => {
  const n = parseInt(hex.slice(1), 16);
  const c = (v: number) => Math.max(0, Math.min(255, Math.round(v * k)));
  return `rgb(${c((n >> 16) & 255)}, ${c((n >> 8) & 255)}, ${c(n & 255)})`;
};

const poly = (ctx: CanvasRenderingContext2D, pts: readonly Point2D[], fill: string): void => {
  ctx.fillStyle = fill;
  ctx.beginPath();
  pts.forEach((p, i) => (i === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)));
  ctx.closePath();
  ctx.fill();
};
/** Twice the area, positive when it runs clockwise on the screen. */
const facing = (p: readonly Point2D[]): number => (p[1].x - p[0].x) * (p[2].y - p[0].y) - (p[1].y - p[0].y) * (p[2].x - p[0].x);

/** Somebody on a platform, drawn in among the trains. */
export interface Bystander { x: number; y: number; stationId: string; draw: () => void }

interface Car { x: number; y: number; z: number; dx: number; dy: number; rise: number; color: string; end: 1 | -1 | 0; riders: number; seed: number }

/** Draws the track and trains, tile by tile, so that trees in front of them stay in front. */
export class RailArt {
  private lines: readonly RailLine[] = [];
  private items = new Map<string, { depth: number; draw: (ctx: CanvasRenderingContext2D) => void }[]>();
  /** Track on the near side of a station, which has to wait until the whole building is in. */
  private deferred = new Set<string>();
  private project: Project = () => ({ x: 0, y: 0 });

  prepare(map: TileMap, rail: Monorail, project: Project, ahead: number, people: readonly Bystander[], canopies: readonly { station: PlacedBuilding; draw: () => void }[]): void {
    this.lines = rail.lines;
    this.project = project;
    this.items.clear();
    this.deferred.clear();
    const { line } = rail;
    const put = (tile: string, x: number, y: number, draw: (ctx: CanvasRenderingContext2D) => void) => {
      const list = this.items.get(tile) ?? [];
      list.push({ depth: project(x, y, 0).y, draw });
      this.items.set(tile, list);
    };
    // At a station everything waits for its last tile, so that the building is in behind them
    const lastTile = new Map<string, string>();
    for (const { station, draw } of canopies) {
      const last = plotTiles(plotOf(station)).reduce((m, t) => (project(t.x + 0.5, t.y + 0.5, 0).y >= project(m.x + 0.5, m.y + 0.5, 0).y ? t : m));
      this.items.set(`${last.x},${last.y}`, [{ depth: Infinity, draw }]);
    }
    for (const own of this.lines) for (const stop of own.stops) {
      const tiles = plotTiles(plotOf(stop.station));
      const last = tiles.reduce((m, t) => (project(t.x + 0.5, t.y + 0.5, 0).y >= project(m.x + 0.5, m.y + 0.5, 0).y ? t : m));
      for (const t of tiles) lastTile.set(`${t.x},${t.y}`, `${last.x},${last.y}`);
      lastTile.set(stop.station.id, `${last.x},${last.y}`);
      const track = tiles.filter((t) => own.pieces.has(`${t.x},${t.y}`));
      const deep = (list: typeof tiles) => list.reduce((n, t) => n + project(t.x + 0.5, t.y + 0.5, 0).y, 0) / Math.max(1, list.length);
      if (track.length === 0 || deep(track) < deep(tiles)) continue;
      for (const t of track) {
        this.deferred.add(`${t.x},${t.y}`);
        // Behind anybody on the platform and every train
        const list = this.items.get(`${last.x},${last.y}`) ?? [];
        list.push({ depth: -Infinity, draw: (ctx) => this.drawBeam(ctx, own, `${t.x},${t.y}`) });
        this.items.set(`${last.x},${last.y}`, list);
      }
    }
    for (const p of people) {
      const tile = lastTile.get(p.stationId);
      if (tile) put(tile, p.x, p.y, p.draw);
    }
    if (!line) return;
    rail.trains.forEach((t, k) => {
      const s = t.s + t.dir * t.v * ahead;
      for (let i = 0; i < CARS; i++) {
        const mid = s + (i - (CARS - 1) / 2) * CAR_GAP;
        const a = pointAt(line, mid - 0.3);
        const b = pointAt(line, mid + 0.3);
        const gap = Math.hypot(b.x - a.x, b.y - a.y) || 1;
        const car: Car = {
          x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, z: (a.z + b.z) / 2,
          dx: (b.x - a.x) / gap, dy: (b.y - a.y) / gap, rise: (b.z - a.z) / gap,
          color: LIVERY[k % LIVERY.length], end: i === 0 ? -1 : i === CARS - 1 ? 1 : 0,
          riders: Math.min(SEATS / CARS, Math.ceil((t.riders * (i === 1 ? 1.2 : 0.9)) / CARS)), seed: k * 7 + i * 3,
        };
        // It belongs to the tile furthest to the front of those it is over
        let best = '';
        let front = -Infinity;
        for (const u of [-0.45, 0, 0.45]) {
          const x = Math.floor(car.x + car.dx * u);
          const y = Math.floor(car.y + car.dy * u);
          const depth = project(x + 0.5, y + 0.5, 0).y;
          if (map.inBounds(x, y) && depth > front + 0.01) {
            front = depth;
            best = `${x},${y}`;
          }
        }
        put(lastTile.get(`${Math.floor(car.x)},${Math.floor(car.y)}`) ?? best, car.x, car.y, (ctx) => this.drawCar(ctx, car));
      }
    });
    // Within a tile, those further back come first
    for (const list of this.items.values()) list.sort((p, q) => p.depth - q.depth);
  }

  private at(x: number, y: number, px: number): Point2D {
    return this.project(x, y, px / ELEV_STEP);
  }

  /** What stands on the ground: a pylon, and the track's shadow. */
  drawUnder(ctx: CanvasRenderingContext2D, tileKey: string, groundPx: number): void {
    for (const line of this.lines) this.drawFoot(ctx, line, tileKey, groundPx);
  }

  private drawFoot(ctx: CanvasRenderingContext2D, line: RailLine, tileKey: string, groundPx: number): void {
    const runs = line.pieces.get(tileKey);
    if (!runs) return;
    for (const [from, to] of runs) {
      const left: Point2D[] = [];
      const right: Point2D[] = [];
      for (let i = from; i <= to; i++) {
        const [nx, ny] = this.across(line, i);
        const p = line.points[i];
        left.push(this.at(p.x + nx * 0.14 + 0.24, p.y + ny * 0.14, groundPx));
        right.push(this.at(p.x - nx * 0.14 + 0.24, p.y - ny * 0.14, groundPx));
      }
      poly(ctx, [...left, ...right.reverse()], 'rgba(10, 20, 8, 0.15)');
    }
    const post = line.pylons.get(tileKey);
    if (!post) return;
    const foot = this.at(post.x, post.y, groundPx);
    const top = this.at(post.x, post.y, post.z - 7);
    ctx.fillStyle = 'rgba(10, 20, 8, 0.25)';
    ctx.beginPath();
    ctx.ellipse(foot.x + 5, foot.y + 1, 11, 5, 0, 0, Math.PI * 2);
    ctx.fill();
    for (const [w0, w1, c] of [[4.4, 3.2, '#8d897f'], [3.2, 2.2, '#c3bfb4'], [0.4, 0.2, '#e4e1d8']] as const) {
      const off = c === '#e4e1d8' ? -1.2 : c === '#c3bfb4' ? -0.8 : 0;
      poly(ctx, [{ x: foot.x - w0 + off, y: foot.y + 1 }, { x: foot.x + w0 * 0.9 + off, y: foot.y + 1 }, { x: top.x + w1 * 0.9 + off, y: top.y }, { x: top.x - w1 + off, y: top.y }], c);
    }
    ctx.fillStyle = '#9c988d';
    ctx.beginPath();
    ctx.ellipse(foot.x, foot.y + 1, 6.5, 3.2, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  /** Unit vector across the track at a point. */
  private across(line: RailLine, i: number): [number, number] {
    const a = line.points[Math.max(0, i - 1)];
    const b = line.points[Math.min(line.points.length - 1, i + 1)];
    const d = Math.hypot(b.x - a.x, b.y - a.y) || 1;
    return [-(b.y - a.y) / d, (b.x - a.x) / d];
  }

  drawOver(ctx: CanvasRenderingContext2D, tileKey: string): void {
    if (!this.deferred.has(tileKey)) for (const line of this.lines) this.drawBeam(ctx, line, tileKey);
    for (const item of this.items.get(tileKey) ?? []) item.draw(ctx);
  }

  /** Rings where hand-built track can go on. The one in use glows green, with an arrow over it. */
  drawEnds(ctx: CanvasRenderingContext2D, map: TileMap, ends: readonly { x: number; y: number; level: number; station: boolean }[], from: { x: number; y: number } | null, timeMs: number): void {
    const beat = 0.5 + 0.5 * Math.sin(timeMs * 0.006);
    for (const e of ends) {
      const tile = map.getTile(e.x, e.y);
      if (!tile) continue;
      const mine = from?.x === e.x && from.y === e.y;
      const p = this.at(e.x + 0.5, e.y + 0.5, Math.max(...tile.corners) * ELEV_STEP + beamPx(e.level));
      const r = (mine ? 11 : 8) + beat * 2.5;
      ctx.beginPath();
      ctx.ellipse(p.x, p.y, r, r * 0.55, 0, 0, Math.PI * 2);
      ctx.fillStyle = mine ? 'rgba(96, 226, 92, 0.55)' : 'rgba(255, 214, 74, 0.45)';
      ctx.fill();
      ctx.lineWidth = 2.4;
      ctx.strokeStyle = mine ? '#e6ffd8' : '#fff1b8';
      ctx.stroke();
      if (!mine) continue;
      const y = p.y - 16 - beat * 5;
      poly(ctx, [{ x: p.x - 8, y: y - 9 }, { x: p.x + 8, y: y - 9 }, { x: p.x, y: y + 2 }], '#eaffdc');
      poly(ctx, [{ x: p.x - 5.5, y: y - 7.5 }, { x: p.x + 5.5, y: y - 7.5 }, { x: p.x, y: y - 0.5 }], '#3f9b34');
    }
  }

  private drawBeam(ctx: CanvasRenderingContext2D, line: RailLine, tileKey: string): void {
    for (const [from, to] of line.pieces.get(tileKey) ?? []) {
      const sides: Point2D[][] = [[], [], [], []];
      for (let i = from; i <= to; i++) {
        const [nx, ny] = this.across(line, i);
        const p = line.points[i];
        sides[0].push(this.at(p.x + nx * BEAM, p.y + ny * BEAM, p.z));
        sides[1].push(this.at(p.x - nx * BEAM, p.y - ny * BEAM, p.z));
        sides[2].push(this.at(p.x + nx * BEAM * 0.8, p.y + ny * BEAM * 0.8, p.z - 7.5));
        sides[3].push(this.at(p.x - nx * BEAM * 0.8, p.y - ny * BEAM * 0.8, p.z - 7.5));
      }
      // Only the side towards the viewer shows
      for (let i = 0; i < to - from; i++) {
        const near = sides[0][i].y + sides[0][i + 1].y > sides[1][i].y + sides[1][i + 1].y ? 0 : 1;
        poly(ctx, [sides[near][i], sides[near][i + 1], sides[near + 2][i + 1], sides[near + 2][i]], sides[near][i + 1].x === sides[near][i].x ? '#9d998e' : (sides[near][i + 1].y - sides[near][i].y) / (sides[near][i + 1].x - sides[near][i].x) > 0 ? '#aaa69a' : '#8d897f');
      }
      poly(ctx, [...sides[0], ...[...sides[1]].reverse()], '#dcd9cf');
      ctx.strokeStyle = 'rgba(70, 66, 58, 0.55)';
      ctx.lineWidth = 0.8;
      for (const edge of [sides[0], sides[1]]) {
        ctx.beginPath();
        edge.forEach((p, i) => (i === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)));
        ctx.stroke();
      }
    }
  }

  private drawCar(ctx: CanvasRenderingContext2D, c: Car): void {
    // Cross-section from the skirt beside the beam up to the roof: [half width in tiles, height in pixels]
    const shape = [[0.2, -5], [0.25, 3], [0.262, 9], [0.25, 20], [0.19, 26.5], [0.07, 28.5]] as const;
    const paint = [shade(c.color, 0.62), c.color, '#243a4a', '#f4f1e7', '#fffdf6'];
    const long = 0.475;
    const at = (u: number, side: number, h: number) => this.at(c.x + c.dx * u - c.dy * side, c.y + c.dy * u + c.dx * side, c.z + h + c.rise * u);
    /** Rings along the car; a nose narrows to its tip. */
    const rings: { u: number; k: number; drop: number }[] = [{ u: -long, k: 1, drop: 0 }, { u: long, k: 1, drop: 0 }];
    if (c.end !== 0) {
      const tip = c.end * (long + 0.2);
      const ring = { u: tip, k: 0.55, drop: 0.62 };
      const half = { u: c.end * (long + 0.1), k: 0.86, drop: 0.9 };
      if (c.end > 0) rings.push(half, ring);
      else rings.unshift(ring, half);
    }
    const point = (r: { u: number; k: number; drop: number }, i: number, side: 1 | -1) => at(r.u, side * shape[i][0] * r.k, shape[i][1] < 0 ? shape[i][1] * r.k : shape[i][1] * (r.drop || 1));
    const quads: { p: Point2D[]; i: number; side: 1 | -1; wall: boolean; j: number }[] = [];
    for (let j = 0; j < rings.length - 1; j++) {
      for (const side of [1, -1] as const) {
        for (let i = 0; i < shape.length - 1; i++) {
          const p = [point(rings[j], i, side), point(rings[j + 1], i, side), point(rings[j + 1], i + 1, side), point(rings[j], i + 1, side)];
          if (facing(p) * side >= 0) continue;
          quads.push({ p, i, side, wall: rings[j].k === 1 && rings[j + 1].k === 1, j });
        }
      }
    }
    // Ends
    const caps = [rings[0], rings[rings.length - 1]].map((r, k) => {
      const ringPts = [...shape.map((_, i) => point(r, i, 1)), ...shape.map((_, i) => point(r, shape.length - 1 - i, -1))];
      return { ringPts, seen: at(r.u + (k === 0 ? -0.1 : 0.1), 0, 8).y > at(r.u, 0, 8).y, blunt: r.k === 1 };
    });
    for (const cap of caps) if (!cap.seen) poly(ctx, cap.ringPts, shade(c.color, 0.5));
    // The roof goes in first, all across, so that nothing shows through between its two halves
    for (let j = 0; j < rings.length - 1; j++) {
      poly(ctx, [point(rings[j], 3, 1), point(rings[j + 1], 3, 1), point(rings[j + 1], 3, -1), point(rings[j], 3, -1)], '#e9e5d8');
      poly(ctx, [point(rings[j], 4, 1), point(rings[j + 1], 4, 1), point(rings[j + 1], 4, -1), point(rings[j], 4, -1)], '#f6f3ea');
    }
    for (const q of quads) {
      const lit = q.p[1].y > q.p[0].y === q.p[1].x > q.p[0].x ? 1 : 0.84;
      const base = paint[q.i];
      poly(ctx, q.p, base.startsWith('#') ? shade(base, q.i >= 3 ? Math.min(1, lit + 0.06) : lit) : base);
      if (q.i === 2 && q.wall) {
        const spot = (u: number, v: number): Point2D => {
          const [a, b, d, e] = q.p;
          const lo = { x: a.x + (b.x - a.x) * u, y: a.y + (b.y - a.y) * u };
          const hi = { x: e.x + (d.x - e.x) * u, y: e.y + (d.y - e.y) * u };
          return { x: lo.x + (hi.x - lo.x) * v, y: lo.y + (hi.y - lo.y) * v };
        };
        for (let w = 0; w < 4; w++) {
          const u0 = 0.05 + w * 0.235;
          poly(ctx, [spot(u0, 0.1), spot(u0 + 0.2, 0.1), spot(u0 + 0.2, 0.88), spot(u0, 0.88)], '#7fb4cc');
          if (((w * 5 + c.seed) % 8) < c.riders) {
            const head = spot(u0 + 0.1, 0.42);
            ctx.fillStyle = HEADS[(w + c.seed) % HEADS.length];
            ctx.beginPath();
            ctx.arc(head.x, head.y, 2.3, 0, Math.PI * 2);
            ctx.fill();
            poly(ctx, [spot(u0 + 0.03, 0.1), spot(u0 + 0.17, 0.1), spot(u0 + 0.15, 0.25), spot(u0 + 0.05, 0.25)], LIVERY[(w * 2 + c.seed) % LIVERY.length]);
          }
          poly(ctx, [spot(u0, 0.88), spot(u0 + 0.06, 0.88), spot(u0 + 0.13, 0.1), spot(u0 + 0.07, 0.1)], 'rgba(255, 255, 255, 0.28)');
        }
        // A stripe under the windows
        const [a, b] = [spot(0, -0.1), spot(1, -0.1)];
        ctx.strokeStyle = '#fff6df';
        ctx.lineWidth = 1.3;
        ctx.beginPath();
        ctx.moveTo(a.x, a.y);
        ctx.lineTo(b.x, b.y);
        ctx.stroke();
      }
    }
    for (const [k, cap] of caps.entries()) {
      if (!cap.seen) continue;
      poly(ctx, cap.ringPts, cap.blunt ? shade('#4a5158', 1) : shade(c.color, 0.95));
      if (cap.blunt) continue;
      const u = rings[k === 0 ? 0 : rings.length - 1].u;
      poly(ctx, [at(u, 0.1, 8), at(u, -0.1, 8), at(u, -0.08, 14), at(u, 0.08, 14)], '#22384a');
      for (const side of [0.1, -0.1]) {
        const p = at(u, side, 3);
        ctx.fillStyle = '#fff3b8';
        ctx.beginPath();
        ctx.arc(p.x, p.y, 1.4, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    for (let j = 0; j < rings.length - 1; j++) poly(ctx, [point(rings[j], 5, 1), point(rings[j + 1], 5, 1), point(rings[j + 1], 5, -1), point(rings[j], 5, -1)], '#ffffff');
  }
}
