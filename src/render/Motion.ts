import { ELEV_STEP, type Point2D } from '../engine/IsoMath';
import type { Facing } from '../types/entities';

type Project = (mx: number, my: number, height: number) => Point2D;

/** Model units in a tile, and pixels of height in a model unit. */
const TILE = 43.3;
const PX = 61 / 71;
const TAU = Math.PI * 2;

const frac = (v: number) => v - Math.floor(v);
/** A fixed random number for each n. */
const rnd = (n: number) => frac(Math.sin(n * 127.1 + 11.7) * 43758.5453);
const clamp = (v: number) => Math.max(0, Math.min(1, v));

const puffs = new Map<string, HTMLCanvasElement>();
/** A soft round cloud of one colour. */
function puffOf(rgb: string): HTMLCanvasElement {
  let c = puffs.get(rgb);
  if (!c) {
    c = document.createElement('canvas');
    c.width = c.height = 48;
    const g = c.getContext('2d')!;
    const fade = g.createRadialGradient(24, 24, 2, 24, 24, 24);
    fade.addColorStop(0, `rgba(${rgb}, 1)`);
    fade.addColorStop(0.45, `rgba(${rgb}, 0.72)`);
    fade.addColorStop(1, `rgba(${rgb}, 0)`);
    g.fillStyle = fade;
    g.fillRect(0, 0, 48, 48);
    puffs.set(rgb, c);
  }
  return c;
}

/** Draws at places given in the units of a model: x to its front, y along it, z up. */
class Pen {
  readonly ctx: CanvasRenderingContext2D;
  readonly seed: number;
  readonly k: number;
  private readonly place: (x: number, y: number, z: number) => Point2D;
  constructor(ctx: CanvasRenderingContext2D, project: Project, spot: MovingThing) {
    this.ctx = ctx;
    this.k = spot.scale;
    this.seed = rnd(spot.x * 3.1 + spot.y * 7.7) * 100;
    const [fx, fy] = ([[0, 1], [1, 0], [0, -1], [-1, 0]] as const)[spot.facing];
    const s = spot.scale / TILE;
    this.place = (x, y, z) => project(spot.x + (fx * x + fy * y) * s, spot.y + (fy * x - fx * y) * s, spot.ground + (z * spot.scale * PX) / ELEV_STEP);
  }

  /** Whether its front can be seen from here. */
  get fromFront(): boolean {
    return this.place(20, 0, 0).y > this.place(0, 0, 0).y;
  }

  at(x: number, y: number, z: number): Point2D {
    return this.place(x, y, z);
  }

  puff(p: Point2D, r: number, rgb: string, alpha: number): void {
    if (alpha <= 0.01) return;
    this.ctx.globalAlpha = Math.min(1, alpha);
    this.ctx.drawImage(puffOf(rgb), p.x - r, p.y - r, r * 2, r * 2);
    this.ctx.globalAlpha = 1;
  }

  dot(p: Point2D, r: number, color: string, alpha = 1): void {
    this.ctx.globalAlpha = alpha;
    this.ctx.fillStyle = color;
    this.ctx.beginPath();
    this.ctx.arc(p.x, p.y, r, 0, TAU);
    this.ctx.fill();
    this.ctx.globalAlpha = 1;
  }

  line(a: Point2D, b: Point2D, width: number, color: string, alpha = 1): void {
    this.ctx.globalAlpha = alpha;
    this.ctx.strokeStyle = color;
    this.ctx.lineWidth = width;
    this.ctx.beginPath();
    this.ctx.moveTo(a.x, a.y);
    this.ctx.lineTo(b.x, b.y);
    this.ctx.stroke();
    this.ctx.globalAlpha = 1;
  }

  /** A widening ring on still water. */
  ring(p: Point2D, r: number, alpha: number): void {
    this.ctx.globalAlpha = alpha;
    this.ctx.strokeStyle = '#eefaff';
    this.ctx.lineWidth = 1;
    this.ctx.beginPath();
    this.ctx.ellipse(p.x, p.y, r, r * 0.5, 0, 0, TAU);
    this.ctx.stroke();
    this.ctx.globalAlpha = 1;
  }

  glow(p: Point2D, r: number, rgb: string, alpha: number): void {
    this.ctx.globalCompositeOperation = 'lighter';
    this.puff(p, r, rgb, alpha);
    this.ctx.globalCompositeOperation = 'source-over';
  }
}

/** Rising cloud: puffs grow, drift with the wind and thin out. */
function plume(pen: Pen, t: number, o: { x: number; y: number; z: number; rise: number; n: number; every: number; r0: number; r1: number; wind: number; dark: string; light: string; alpha: number }): void {
  for (let i = 0; i < o.n; i++) {
    const turn = t / o.every + i / o.n + pen.seed;
    const u = frac(turn);
    const id = Math.floor(turn) * 7 + i;
    const p = pen.at(o.x, o.y, o.z);
    const sway = Math.sin(u * 5 + rnd(id) * 6) * 5 * u;
    pen.puff(
      { x: p.x + o.wind * u * u + sway + (rnd(id + 3) - 0.5) * 6, y: p.y - o.rise * u },
      o.r0 + (o.r1 - o.r0) * Math.sqrt(u),
      u < 0.35 + rnd(id + 5) * 0.25 ? o.dark : o.light,
      o.alpha * clamp(u * 7) * (1 - u) ** 1.2,
    );
  }
}

/** Glowing bits thrown out of a crater, which fall back down. */
function embers(pen: Pen, age: number, n: number, from: number, power: number, spread: number): void {
  const p = pen.at(0, 0, from);
  for (let i = 0; i < n; i++) {
    const s = age - rnd(i + 31) * 2.4;
    const life = 1.1 + rnd(i + 57) * 0.7;
    if (s < 0 || s > life) continue;
    const vx = (rnd(i + 3) - 0.5) * spread;
    const vy = power * (0.55 + rnd(i + 17) * 0.45);
    const where = (q: number) => ({ x: p.x + vx * q, y: p.y - vy * q + 62 * q * q });
    const hot = 1 - s / life;
    pen.line(where(Math.max(0, s - 0.07)), where(s), 1.4 + hot * 1.8, hot > 0.6 ? '#fff0a0' : hot > 0.3 ? '#ffab3a' : '#e0481c', clamp(hot * 3));
  }
}

/** Seconds between eruptions, and how long one lasts. */
const ERUPTS = 15;
const LASTS = 3.6;

function volcano(pen: Pen, t: number): void {
  const k = pen.k;
  const age = frac(t / ERUPTS + pen.seed) * ERUPTS;
  const fire = age < LASTS ? Math.sin((age / LASTS) * Math.PI) ** 0.6 : 0;
  const top = pen.at(0, 0, 45);
  const beat = 0.5 + 0.5 * Math.sin(t * 2.3 + pen.seed);
  // Lava simmers in the crater
  pen.glow(top, (17 + beat * 2 + fire * 12) * k, '255, 130, 40', 0.42 + beat * 0.15 + fire * 0.4);
  for (let i = 0; i < 5; i++) {
    const u = frac(t * 0.55 + rnd(i) * 9);
    const a = rnd(i + Math.floor(t * 0.55 + rnd(i) * 9) * 5) * TAU;
    pen.dot(pen.at(Math.cos(a) * 7, Math.sin(a) * 7, 47), (0.8 + u * 2.4) * k, '#ffe58a', 0.85 * (1 - u));
  }
  // and runs down the front
  const bed = [[11, 3, 44], [26, 8, 23], [39, 10, 2]] as const;
  const along = (u: number) => {
    const i = u < 0.5 ? 0 : 1;
    const v = u * 2 - i;
    const [a, b] = [bed[i], bed[i + 1]];
    return pen.at(a[0] + (b[0] - a[0]) * v, a[1] + (b[1] - a[1]) * v, a[2] + (b[2] - a[2]) * v + 2.5);
  };
  for (let i = 0; i < 13 && pen.fromFront; i++) {
    const u = frac(t * 0.085 + i / 13);
    const p = along(u);
    pen.glow(p, (5.4 + (i % 3)) * k, '255, 150, 40', 0.5 * (1 - u * 0.6) + fire * 0.25);
    pen.dot(p, (1.3 + (i % 3) * 0.45) * k, i % 2 ? '#ffd95e' : '#fff2b0', 0.9 * (1 - u * 0.7));
  }
  plume(pen, t, { x: 0, y: 0, z: 48, rise: 92 * k, n: 11, every: 7.5, r0: 6 * k, r1: 25 * k, wind: 46 * k, dark: fire > 0.2 ? '92, 78, 74' : '132, 124, 120', light: '205, 200, 196', alpha: 0.78 });
  if (age < LASTS + 2) {
    embers(pen, age, 34, 47, 105 + k * 18, 92 * k);
    plume(pen, age, { x: 0, y: 0, z: 48, rise: 120 * k, n: 7, every: LASTS + 2, r0: 9 * k, r1: 34 * k, wind: 30 * k, dark: '70, 58, 56', light: '120, 110, 106', alpha: 0.8 * clamp((LASTS + 2 - age) / 1.6) * clamp(age * 2) });
  } else {
    // A spit of lava now and then in between
    embers(pen, frac(t / 3.1) * 3.1, 4, 47, 62, 34 * k);
  }
  pen.glow(top, 46 * k, '255, 110, 30', fire * 0.3);
}

const steam = (z: number, r: number, rise: number, n = 7) => (pen: Pen, t: number) => {
  for (const [x, y] of [[-8, 8], [9, -9]]) plume(pen, t + x, { x, y, z, rise, n, every: 5.2, r0: r * 0.5, r1: r * 1.5, wind: 16, dark: '244, 250, 250', light: '255, 255, 255', alpha: 0.42 });
};

const ripples = (rx: number, ry: number, z: number, n = 4) => (pen: Pen, t: number) => {
  for (let i = 0; i < n; i++) {
    const turn = t * 0.34 + i / n + pen.seed;
    const u = frac(turn);
    const id = Math.floor(turn) * 5 + i;
    const a = rnd(id) * TAU;
    const d = Math.sqrt(rnd(id + 9)) * 0.62;
    pen.ring(pen.at(Math.cos(a) * rx * d, Math.sin(a) * ry * d, z), (1.5 + u * 10) * pen.k, 0.75 * (1 - u));
  }
};

/** Water coming down a face: streaks between two heights, and spray where it lands. */
function fall(pen: Pen, t: number, o: { x: number; lean: number; half: number; top: number; foot: number; n: number; speed: number }): void {
  if (!pen.fromFront) return;
  const wide = pen.k;
  for (let i = 0; i < o.n; i++) {
    const y = ((i + 0.5) / o.n - 0.5) * 2 * o.half;
    const u = frac(t * o.speed * (0.85 + rnd(i) * 0.3) + rnd(i + 40));
    const z = (v: number) => o.top + (o.foot - o.top) * clamp(v);
    const spot = (v: number) => pen.at(o.x + (o.top - z(v)) * o.lean, y, z(v));
    pen.line(spot(u), spot(u + 0.2), (1.4 + rnd(i + 7) * 1.6) * wide, '#ffffff', 0.75);
    pen.line(spot(frac(u + 0.5)), spot(frac(u + 0.5) + 0.13), 1.2 * wide, '#a9dff2', 0.8);
  }
  const base = o.x + (o.top - o.foot) * o.lean + 3;
  for (let i = 0; i < 9; i++) {
    const turn = t * 1.15 + rnd(i) * 7;
    const u = frac(turn);
    const y = (rnd(i + Math.floor(turn) * 3) - 0.5) * 2 * o.half;
    const p = pen.at(base, y, o.foot);
    pen.puff({ x: p.x, y: p.y - u * 9 * wide }, (3 + u * 6) * wide, '255, 255, 255', 0.55 * (1 - u));
  }
}

function windPump(pen: Pen, t: number): void {
  const a0 = t * 1.9 + pen.seed + Math.sin(t * 0.4) * 0.5;
  const hub = [5, 0, 88] as const;
  const { ctx } = pen;
  for (let i = 0; i < 12; i++) {
    const a = a0 + (i / 12) * TAU;
    const spot = (r: number, da: number) => pen.at(hub[0], hub[1] + Math.cos(a + da) * r, hub[2] + Math.sin(a + da) * r);
    ctx.fillStyle = i % 2 ? '#e6edf0' : '#b3bec6';
    ctx.strokeStyle = 'rgba(60, 70, 78, 0.5)';
    ctx.lineWidth = 0.5;
    ctx.beginPath();
    for (const p of [spot(5, -0.1), spot(21, -0.13), spot(21, 0.16), spot(5, 0.1)]) ctx.lineTo(p.x, p.y);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  }
  pen.dot(pen.at(6, 0, 88), 2.3, '#c8453a');
}

function mist(pen: Pen, t: number): void {
  for (let i = 0; i < 34; i++) {
    const turn = t * (0.34 + rnd(i) * 0.16) + rnd(i + 60);
    const u = frac(turn);
    const id = i + Math.floor(turn) * 3;
    const p = pen.at((rnd(id) - 0.5) * 24, (rnd(id + 5) - 0.5) * 60, 60 - u * 56);
    pen.dot({ x: p.x + Math.sin(t + i) * 2, y: p.y }, 0.9, i % 2 ? '#dff4fc' : '#ffffff', 0.85 * Math.sin(u * Math.PI));
  }
  for (let i = 0; i < 6; i++) {
    const u = frac(t * 0.2 + i / 6);
    pen.puff(pen.at((rnd(i) - 0.5) * 18, (rnd(i + 2) - 0.5) * 50, 52 - u * 42), 11 + u * 7, '235, 248, 255', 0.3 * Math.sin(u * Math.PI));
  }
}

function salmon(pen: Pen, t: number): void {
  for (const [x, top, foot, n] of [[-11.4, 50, 31, 15], [12.6, 31, 14, 15], [32.6, 14, 3, 13]] as const) fall(pen, t + x, { x, lean: 0, half: 25, top, foot, n, speed: 1.5 });
  if (!pen.fromFront) return;
  // A salmon leaps up a step every few seconds
  const every = 3.4;
  const turn = t / every + pen.seed;
  const u = frac(turn) * 3.2;
  if (u > 1) return;
  const step = Math.floor(turn) % 2;
  const y = (rnd(Math.floor(turn)) - 0.5) * 32;
  const where = (v: number) => pen.at((step ? 18 : 40) - 24 * v, y, (step ? 30 : 13) + (step ? 20 : 17) * v + Math.sin(v * Math.PI) * 24);
  const a = where(u);
  const b = where(u + 0.06);
  const { ctx } = pen;
  ctx.save();
  ctx.translate(a.x, a.y);
  ctx.rotate(Math.atan2(b.y - a.y, b.x - a.x));
  ctx.fillStyle = '#d8604c';
  ctx.beginPath();
  ctx.ellipse(0, 0, 6.4, 2.5, 0, 0, TAU);
  ctx.moveTo(-5, 0);
  ctx.lineTo(-9.6, -3);
  ctx.lineTo(-9.6, 3);
  ctx.fill();
  ctx.fillStyle = '#f4cdb6';
  ctx.beginPath();
  ctx.ellipse(0.4, 1, 4.8, 1.1, 0, 0, TAU);
  ctx.fill();
  ctx.restore();
}

function smoker(pen: Pen, t: number): void {
  for (const [x, y, h, w] of [[-6, 2, 50, 11], [18, -14, 36, 9], [12, 20, 28, 8]] as const) {
    pen.glow(pen.at(x, y, h), w * 1.1, '255, 140, 50', 0.45 + 0.2 * Math.sin(t * 2.6 + x));
    plume(pen, t + x, { x, y, z: h + 2, rise: 46, n: 7, every: 4.4, r0: w * 0.45, r1: w * 1.35, wind: 9, dark: '58, 64, 70', light: '112, 124, 132', alpha: 0.75 });
  }
}

function bubbles(pen: Pen, t: number): void {
  const { ctx } = pen;
  for (let i = 0; i < 22; i++) {
    const turn = t * (0.3 + rnd(i) * 0.14) + rnd(i + 20);
    const u = frac(turn);
    const p = pen.at((rnd(i + 4) - 0.5) * 8 + Math.sin(u * 9 + i) * 3 * u, (rnd(i + 8) - 0.5) * (8 + 26 * u), 12 + u * 52);
    ctx.globalAlpha = 0.9 * clamp((1 - u) * 5);
    ctx.strokeStyle = '#e6fbff';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.arc(p.x, p.y, 1.2 + rnd(i + 2) * 2.2 + u, 0, TAU);
    ctx.stroke();
  }
  ctx.globalAlpha = 1;
}

function fountain(pen: Pen, t: number): void {
  const jet = 46 + Math.sin(t * 3.1) * 1.6;
  for (let i = 0; i < 6; i++) {
    const u = frac(t * 1.5 + i / 6);
    pen.dot(pen.at(0, 0, 36 + (jet - 36) * u), 1.7 - u * 0.7, '#f2fcff', 0.9);
  }
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * TAU;
    for (let j = 0; j < 3; j++) {
      const u = frac(t * 1.05 + j / 3 + rnd(i) * 0.6);
      const r = 1 + u * 6.5;
      pen.dot(pen.at(Math.cos(a) * r, Math.sin(a) * r, 42 + u * 5 - u * u * 20), 0.95, '#dff6fd', 0.95);
      const v = frac(t * 1.2 + j / 3 + rnd(i + 30));
      const q = 9.6 + v * 4.6;
      pen.dot(pen.at(Math.cos(a) * q, Math.sin(a) * q, 25 - v * v * 17), 1.05, '#c9eef9', 0.95);
    }
  }
  ripples(15, 15, 7.8, 3)(pen, t);
}

function flag(pen: Pen, t: number): void {
  const { ctx } = pen;
  const wave = (y: number) => Math.sin(y * 0.34 - t * 5.2) * 3 * clamp(y / 9);
  const dip = (y: number) => Math.sin(y * 0.2 - t * 2.6) * 0.9 * (y / 27);
  const band = (y0: number, y1: number, z0: number, z1: number, color: string) => {
    ctx.fillStyle = color;
    ctx.beginPath();
    for (const [y, z] of [[y0, z0], [y1, z0], [y1, z1], [y0, z1]]) {
      const p = pen.at(wave(y), y, z + dip(y));
      ctx.lineTo(p.x, p.y);
    }
    ctx.closePath();
    ctx.fill();
  };
  for (let y = 1; y < 27; y += 2) {
    // The side turned away from the sun is darker
    const lit = wave(y + 2) - wave(y) > 0;
    band(y, y + 2.15, 56.5, 74.5, lit ? '#36995f' : '#27774a');
    band(y, y + 2.15, 62.5, 68.5, lit ? '#fffaf0' : '#e6dfcd');
  }
  const mark = pen.at(wave(14) + 0.4, 14, 65.5 + dip(14));
  pen.dot(mark, 3.9, '#e8b83c');
  pen.dot({ x: mark.x, y: mark.y + 0.9 }, 1.7, '#5a3a24');
  for (const d of [-1.9, 0, 1.9]) pen.dot({ x: mark.x + d, y: mark.y - 1.7 }, 0.75, '#5a3a24');
}

function carousel(pen: Pen, t: number): void {
  for (let i = 0; i < 16; i++) {
    const a = (i / 16) * TAU;
    const on = Math.floor(t * 3 + i) % 3 === 0;
    const p = pen.at(Math.cos(a) * 42.5, Math.sin(a) * 42.5, 46);
    if (p.y < pen.at(0, 0, 46).y - 3) continue;
    if (on) pen.glow(p, 6, '255, 220, 120', 0.8);
    pen.dot(p, 1.5, on ? '#fffbe0' : '#c99a3c');
  }
}

const MOVES: Readonly<Record<string, (pen: Pen, t: number) => void>> = {
  volcano,
  hot_spring: (pen, t) => { ripples(36, 36, 3, 5)(pen, t * 1.6); steam(5, 15, 58)(pen, t); },
  waterfall_cliff: (pen, t) => {
    fall(pen, t, { x: 7.2, lean: 0.1, half: 13, top: 79, foot: 4, n: 16, speed: 0.85 });
    if (pen.fromFront) ripples(8, 24, 3, 3)(pen, t);
  },
  salmon_falls: salmon,
  misting_arch: mist,
  wind_pump: windPump,
  waterhole: ripples(36, 54, 3.2),
  oasis: ripples(44, 46, 3.2),
  plunge_pool: ripples(36, 54, 3.2),
  lily_pond: ripples(34, 34, 3.2, 3),
  thermal_vent: smoker,
  bubble_maker: bubbles,
  small_fountain: fountain,
  koi_pond: ripples(28, 32, 4, 4),
  flag_pole: flag,
  carousel,
};
export const isMoving = (id: string): boolean => id in MOVES;

export interface MovingThing {
  id: string;
  /** Middle of its plot, and the height of the ground in steps. */
  x: number;
  y: number;
  ground: number;
  facing: Facing;
  scale: number;
}

/** Draws what moves on an item: smoke, lava, falling water, wheels and flags. */
export function drawMotion(ctx: CanvasRenderingContext2D, project: Project, thing: MovingThing, timeMs: number): void {
  const move = MOVES[thing.id];
  if (!move) return;
  const smooth = ctx.imageSmoothingEnabled;
  ctx.imageSmoothingEnabled = true;
  ctx.lineCap = 'round';
  move(new Pen(ctx, project, thing), timeMs / 1000);
  ctx.lineCap = 'butt';
  ctx.imageSmoothingEnabled = smooth;
}

/** The mountain on the Old Volcano map: it steams, smokes, and grumbles now and then. */
export function drawCrater(ctx: CanvasRenderingContext2D, project: Project, at: Point2D, ground: number, timeMs: number): void {
  const t = timeMs / 1000;
  const pen = new Pen(ctx, project, { id: 'crater', x: at.x, y: at.y, ground, facing: 0, scale: 2.4 });
  const smooth = ctx.imageSmoothingEnabled;
  ctx.imageSmoothingEnabled = true;
  ctx.lineCap = 'round';
  const age = frac(t / 26) * 26;
  const fire = age < 4 ? Math.sin((age / 4) * Math.PI) : 0;
  pen.glow(pen.at(0, 0, 0), 70 + fire * 30, '255, 120, 40', 0.4 + 0.1 * Math.sin(t * 1.7) + fire * 0.45);
  for (const [x, y] of [[-22, 14], [18, -16], [4, 24]]) plume(pen, t + x, { x, y, z: 0, rise: 190, n: 11, every: 9, r0: 20, r1: 62, wind: 84, dark: '124, 116, 112', light: '214, 210, 206', alpha: 0.72 });
  if (age < 6) embers(pen, age, 40, 4, 175, 170);
  ctx.lineCap = 'butt';
  ctx.imageSmoothingEnabled = smooth;
}

/** Only the glowing cracks of a tile of volcanic ash, to lay over it brighter and darker. */
export function glowOf(tile: HTMLCanvasElement): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = tile.width;
  c.height = tile.height;
  const g = c.getContext('2d')!;
  g.drawImage(tile, 0, 0);
  const img = g.getImageData(0, 0, c.width, c.height);
  const d = img.data;
  for (let i = 0; i < d.length; i += 4) {
    const hot = clamp((d[i] - d[i + 2] * 1.6 - 40) / 90);
    d[i] = 255;
    d[i + 1] = 120 + hot * 100;
    d[i + 2] = 40 + hot * 50;
    d[i + 3] = d[i + 3] * hot;
  }
  g.putImageData(img, 0, 0);
  return c;
}

/** A spark that floats up from hot ground. */
export function drawCinder(ctx: CanvasRenderingContext2D, p: Point2D, seed: number, timeMs: number): void {
  const turn = timeMs / 2600 + rnd(seed) * 9;
  const u = frac(turn);
  const id = seed + Math.floor(turn) * 13;
  if (rnd(id) > 0.3) return;
  ctx.globalAlpha = Math.sin(u * Math.PI);
  ctx.fillStyle = u < 0.5 ? '#ffd768' : '#ff8a34';
  ctx.beginPath();
  ctx.arc(p.x + (rnd(id + 1) - 0.5) * 30 + Math.sin(u * 7) * 4, p.y - u * 30, 1.3, 0, TAU);
  ctx.fill();
  ctx.globalAlpha = 1;
}
