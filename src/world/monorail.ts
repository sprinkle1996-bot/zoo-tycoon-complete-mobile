import { BUILDING_CATALOG } from '../data/catalog';
import { TERRAIN_MAP } from '../data/terrain';
import { ELEV_STEP } from '../engine/IsoMath';
import type { TileMap } from '../engine/TileMap';
import type { ExhibitInfo, GuestEntity, PlacedBuilding } from '../types/entities';
import type { TileCoord } from '../types/grid';
import { around, doorstep, plotOf, plotTiles } from './footprints';

/**
 * The monorail. Players only place stations; the track finds its own way between them, high above paths, fences
 * and water. Two stations get a shuttle, three or more a loop.
 */
export const STATION = 'monorail_station';
/** Height of the top of the beam and of the platforms over the ground, in world pixels. */
export const BEAM_PX = 58;
export const PLATFORM_PX = 61;
export const SEATS = 24;
const TOP_SPEED = 3.6;
const PULL = 1.5;
const DWELL = 3.4;
export const CARS = 3;
export const CAR_GAP = 1.02;
/** Steepest the track gets, in pixels for each tile. */
const GRADE = 9;

const DIRS = [[1, 0], [0, 1], [-1, 0], [0, -1]] as const;

export interface RailPoint { x: number; y: number; /** World pixels above sea level. */ z: number; /** Distance from the start. */ s: number }
export interface RailStop {
  station: PlacedBuilding;
  /** Where along the track trains halt. */
  s: number;
  /** Path tile people get on and off at, if there is one. */
  door: TileCoord | null;
}
export interface RailLine {
  points: RailPoint[];
  length: number;
  loop: boolean;
  stops: RailStop[];
  /** Pieces of track over each tile, as runs of points. */
  pieces: Map<string, [from: number, to: number][]>;
  pylons: Map<string, RailPoint>;
  /** Ground it runs over outside the stations, and how that was when it was laid. */
  over: TileCoord[];
  lie: string;
}
export interface Train {
  s: number;
  v: number;
  dir: 1 | -1;
  /** Stop it stands at, and for how much longer. */
  at: number | null;
  wait: number;
  riders: number;
}

const key = (x: number, y: number) => `${x},${y}`;

/** The three tiles of a station the track runs over, and the way along them. */
function berth(b: PlacedBuilding): TileCoord[] {
  const r = plotOf(b);
  const f = b.facing ?? 0;
  if (f === 0 || f === 2) return [0, 1, 2].map((i) => ({ x: r.x + i, y: f === 0 ? r.y : r.y + 1 }));
  return [0, 1, 2].map((i) => ({ x: f === 1 ? r.x : r.x + 1, y: r.y + i }));
}

/** Where people can stand on the platform. */
export function platformSpot(b: PlacedBuilding, seed: number): { x: number; y: number } {
  const r = plotOf(b);
  const f = b.facing ?? 0;
  // Clear of the stairs, which come up at one end
  const along = (f === 0 || f === 3 ? 0.9 : 0.35) + ((seed * 0.618) % 1) * 1.75;
  const deep = 0.3 + ((seed * 0.377) % 1) * 0.42;
  if (f === 0) return { x: r.x + along, y: r.y + 1 + deep };
  if (f === 2) return { x: r.x + along, y: r.y + 1 - deep };
  return { x: f === 1 ? r.x + 1 + deep : r.x + 1 - deep, y: r.y + along };
}

function doorOf(map: TileMap, b: PlacedBuilding): TileCoord | null {
  const plot = plotOf(b);
  const paved = (c: TileCoord) => { const t = map.getTile(c.x, c.y); return Boolean(t?.path && !t.exhibitId); };
  const front = doorstep(plot, b.facing ?? 0);
  const beside = [front[1], front[0], front[2], ...around(plot)].find((c) => c && paved(c));
  if (beside) return beside;
  // A path a step or two away will do
  for (let r = 2; r <= 3; r++) {
    for (let y = plot.y - r; y < plot.y + plot.h + r; y++) for (let x = plot.x - r; x < plot.x + plot.w + r; x++) if (paved({ x, y })) return { x, y };
  }
  return null;
}

const gapOf = (a: TileCoord, b: TileCoord) => Math.abs(a.x - b.x) + Math.abs(a.y - b.y);

/** Round trip past all stations that is short, trying everything for a few of them. */
function roundTrip(spots: readonly TileCoord[]): number[] {
  const n = spots.length;
  const order = [0];
  for (let i = 1; i < n; i++) {
    let best = 0;
    let least = Infinity;
    for (let k = 0; k < order.length; k++) {
      const a = spots[order[k]];
      const b = spots[order[(k + 1) % order.length]];
      const more = gapOf(a, spots[i]) + gapOf(spots[i], b) - gapOf(a, b);
      if (more < least) {
        least = more;
        best = k;
      }
    }
    order.splice(best + 1, 0, i);
  }
  for (let turns = 0, better = true; better && turns < 12; turns++) {
    better = false;
    for (let i = 1; i < n - 1; i++) {
      for (let j = i + 1; j < n; j++) {
        const [a, b, c, d] = [order[i - 1], order[i], order[j], order[(j + 1) % n]].map((k) => spots[k]);
        if (gapOf(a, c) + gapOf(b, d) >= gapOf(a, b) + gapOf(c, d)) continue;
        order.splice(i, j - i + 1, ...order.slice(i, j + 1).reverse());
        better = true;
      }
    }
  }
  return order;
}

/** Cheapest way for the track from one tile to another. It keeps clear of roofs, tall tanks and buildings, and of itself. */
function findWay(map: TileMap, cost: Float32Array, from: TileCoord, heading: number, to: TileCoord, arriving: number): TileCoord[] {
  const margin = 14;
  const x0 = Math.max(1, Math.min(from.x, to.x) - margin);
  const y0 = Math.max(1, Math.min(from.y, to.y) - margin);
  const w = Math.min(map.width - 2, Math.max(from.x, to.x) + margin) - x0 + 1;
  const h = Math.min(map.height - 2, Math.max(from.y, to.y) + margin) - y0 + 1;
  const n = w * h * 4;
  const best = new Float32Array(n).fill(Infinity);
  const back = new Int32Array(n).fill(-1);
  const heap: [number, number][] = [];
  const push = (c: number, i: number) => {
    heap.push([c, i]);
    for (let k = heap.length - 1; k > 0;) {
      const p = (k - 1) >> 1;
      if (heap[p][0] <= heap[k][0]) break;
      [heap[p], heap[k]] = [heap[k], heap[p]];
      k = p;
    }
  };
  const pop = (): [number, number] => {
    const top = heap[0];
    const last = heap.pop()!;
    if (heap.length > 0) {
      heap[0] = last;
      for (let k = 0; ;) {
        const l = k * 2 + 1;
        const m = l + 1 < heap.length && heap[l + 1][0] < heap[l][0] ? l + 1 : l;
        if (m >= heap.length || heap[m][0] >= heap[k][0]) break;
        [heap[m], heap[k]] = [heap[k], heap[m]];
        k = m;
      }
    }
    return top;
  };
  const at = (x: number, y: number, d: number) => ((y - y0) * w + (x - x0)) * 4 + d;
  const guess = (x: number, y: number) => Math.abs(x - to.x) + Math.abs(y - to.y);
  const start = at(from.x, from.y, heading);
  best[start] = 0;
  push(guess(from.x, from.y), start);
  let end = -1;
  while (heap.length > 0) {
    const [, i] = pop();
    const d = i % 4;
    const cell = (i - d) / 4;
    const x = (cell % w) + x0;
    const y = Math.floor(cell / w) + y0;
    if (x === to.x && y === to.y && d === arriving) {
      end = i;
      break;
    }
    const sofar = best[i];
    for (let nd = 0; nd < 4; nd++) {
      if (nd === (d + 2) % 4) continue;
      const nx = x + DIRS[nd][0];
      const ny = y + DIRS[nd][1];
      if (nx < x0 || ny < y0 || nx >= x0 + w || ny >= y0 + h) continue;
      const c = sofar + cost[ny * map.width + nx] + (nd === d ? 0 : 1.7);
      const j = at(nx, ny, nd);
      if (c >= best[j]) continue;
      best[j] = c;
      back[j] = i;
      push(c + guess(nx, ny), j);
    }
  }
  const way: TileCoord[] = [];
  for (let i = end; i >= 0; i = back[i]) {
    const cell = (i - (i % 4)) / 4;
    way.push({ x: (cell % w) + x0, y: Math.floor(cell / w) + y0 });
  }
  return way.reverse();
}

function tileCosts(map: TileMap, buildings: readonly PlacedBuilding[]): Float32Array {
  const cost = new Float32Array(map.width * map.height);
  for (const t of map.getAllTiles()) {
    const tank = t.tankLevel > 0 ? (t.tankLevel * ELEV_STEP > BEAM_PX - 14 ? 90 : 2) : 0;
    cost[t.y * map.width + t.x] = t.isExterior ? 400 : 1 + (t.roofPx ? 90 : 0) + tank + (t.isLocked ? 6 : 0) + (t.exhibitId ? 0.5 : 0) + (t.path ? 0.35 : 0);
  }
  for (const b of buildings) {
    const cfg = BUILDING_CATALOG[b.buildingId];
    const low = cfg?.serviceType === 'bench' || cfg?.serviceType === 'trash' || cfg?.serviceType === 'donation';
    for (const c of plotTiles(plotOf(b))) if (map.inBounds(c.x, c.y)) cost[c.y * map.width + c.x] += b.buildingId === STATION ? 120 : low ? 0.5 : 12;
  }
  return cost;
}

/** Everything under the track that could be in its way. */
function lieOf(map: TileMap, over: readonly TileCoord[], buildings: readonly PlacedBuilding[]): string {
  const built = new Set(buildings.flatMap((b) => plotTiles(plotOf(b)).map((c) => key(c.x, c.y))));
  return over
    .map((c) => {
      const t = map.getTile(c.x, c.y);
      return t ? `${Math.max(...t.corners)}${t.roofPx ? 'r' : ''}${t.tankLevel * ELEV_STEP > BEAM_PX - 14 ? 't' : ''}${built.has(key(c.x, c.y)) ? 'b' : ''}` : '-';
    })
    .join();
}

const headingOf = (a: TileCoord, b: TileCoord) => DIRS.findIndex(([dx, dy]) => dx === Math.sign(b.x - a.x) && dy === Math.sign(b.y - a.y));

export function layLine(map: TileMap, buildings: readonly PlacedBuilding[]): RailLine | null {
  const stations = buildings.filter((b) => b.buildingId === STATION);
  if (stations.length < 2) return null;
  const berths = stations.map(berth);
  const middle = berths.map((b) => b[1]);
  const loop = stations.length > 2;
  const order = loop ? roundTrip(middle) : [0, 1];
  const n = order.length;
  const run = (k: number, flip: number) => (flip ? [...berths[order[k]]].reverse() : berths[order[k]]);
  const cost = tileCosts(map, buildings);
  /** An end that something stands right in front of is a poor way out. */
  const shut = (p: TileCoord, q: TileCoord) => {
    const [x, y] = [q.x * 2 - p.x, q.y * 2 - p.y];
    return !map.inBounds(x, y) || cost[y * map.width + x] > 10 ? 24 : 0;
  };
  const link = (k: number, fa: number, fb: number): number => {
    const a = run(k, fa);
    const b = run((k + 1) % n, fb);
    const away = (p: TileCoord, q: TileCoord, goal: TileCoord) => ((q.x - p.x) * (goal.x - q.x) + (q.y - p.y) * (goal.y - q.y) < 0 ? 7 : 0);
    return gapOf(a[2], b[0]) + away(a[1], a[2], b[0]) + away(b[1], b[0], a[2]) + shut(a[1], a[2]) + shut(b[1], b[0]);
  };
  // Which way through each station makes the shortest line
  let flips: number[] = [];
  let least = Infinity;
  for (const first of [0, 1]) {
    let paths: { c: number; f: number[] }[] = [0, 1].map((f) => ({ c: f === first ? 0 : Infinity, f: [f] }));
    for (let k = 1; k < n; k++) {
      paths = [0, 1].map((f) => {
        const from = [0, 1].map((g) => paths[g].c + link(k - 1, g, f));
        const g = from[0] <= from[1] ? 0 : 1;
        return { c: from[g], f: [...paths[g].f, f] };
      });
    }
    for (const p of paths) {
      const total = p.c + (loop ? link(n - 1, p.f[n - 1], first) : 0);
      if (total < least) {
        least = total;
        flips = p.f;
      }
    }
  }

  const nodes: (TileCoord & { stop?: number })[] = [];
  const marks: number[] = [];
  for (let k = 0; k < n; k++) {
    const here = run(k, flips[k]);
    here.forEach((c, i) => {
      if (i === 1) marks[k] = nodes.length;
      nodes.push({ ...c, stop: k });
    });
    if (!loop && k === n - 1) break;
    const next = run((k + 1) % n, flips[(k + 1) % n]);
    const freed: [number, number][] = [];
    // The stations at both ends of this stretch may be entered, at their ends only
    for (const c of [here[2], next[0]]) {
      const i = c.y * map.width + c.x;
      freed.push([i, cost[i]]);
      cost[i] = 1;
    }
    const way = findWay(map, cost, here[2], headingOf(here[1], here[2]), next[0], headingOf(next[0], next[1]));
    for (const [i, c] of freed) cost[i] = c;
    if (way.length < 2) return null;
    for (const c of way.slice(1, -1)) {
      nodes.push(c);
      // Later stretches rather not run on top of this one
      cost[c.y * map.width + c.x] += 30;
    }
  }

  // Level at the stations, and no steeper than a train can take in between
  const m = nodes.length;
  const ground = nodes.map((c) => {
    const t = map.getTile(c.x, c.y)!;
    return Math.max(...t.corners) * ELEV_STEP;
  });
  const z = ground.map((g) => g + BEAM_PX);
  for (let round = 0; round < (loop ? 2 : 1); round++) {
    for (let i = 0; i < m; i++) if (loop || i > 0) z[i] = Math.max(z[i], z[(i - 1 + m) % m] - GRADE);
    for (let i = m - 1; i >= 0; i--) if (loop || i < m - 1) z[i] = Math.max(z[i], z[(i + 1) % m] - GRADE);
  }
  for (let i = 0; i < m; i++) if (nodes[i].stop !== undefined) z[i] = ground[i] + BEAM_PX;
  for (let round = 0; round < 2; round++) {
    for (let i = 0; i < m; i++) if (nodes[i].stop === undefined && (loop || i > 0)) z[i] = Math.min(z[i], z[(i - 1 + m) % m] + GRADE * 1.6);
    for (let i = m - 1; i >= 0; i--) if (nodes[i].stop === undefined && (loop || i < m - 1)) z[i] = Math.min(z[i], z[(i + 1) % m] + GRADE * 1.6);
  }

  const line: RailLine = { points: [], length: 0, loop, stops: [], pieces: new Map(), pylons: new Map(), over: nodes.filter((c) => c.stop === undefined).map(({ x, y }) => ({ x, y })), lie: '' };
  line.lie = lieOf(map, line.over, buildings);
  const pts = line.points;
  const add = (x: number, y: number, h: number) => {
    const last = pts[pts.length - 1];
    const gap = last ? Math.hypot(x - last.x, y - last.y) : 0;
    if (last && gap < 1e-4) return;
    pts.push({ x, y, z: h, s: (last?.s ?? 0) + gap });
  };
  const between = (i: number, j: number) => ({ x: (nodes[i].x + nodes[j].x) / 2 + 0.5, y: (nodes[i].y + nodes[j].y) / 2 + 0.5, z: (z[i] + z[j]) / 2 });
  let since = 0;
  for (let i = 0; i < m; i++) {
    const c = nodes[i];
    const mid = { x: c.x + 0.5, y: c.y + 0.5, z: z[i] };
    const before = loop || i > 0 ? between((i - 1 + m) % m, i) : { ...mid };
    const after = loop || i < m - 1 ? between(i, (i + 1) % m) : { ...mid };
    // The ends of a shuttle line stick out a little
    if (!loop && i === 0) { before.x -= (after.x - mid.x) * 1; before.y -= (after.y - mid.y) * 1; }
    if (!loop && i === m - 1) { after.x += mid.x - before.x; after.y += mid.y - before.y; }
    const first = Math.max(0, pts.length - 1);
    add(before.x, before.y, before.z);
    const straight = Math.abs(before.x + after.x - 2 * mid.x) + Math.abs(before.y + after.y - 2 * mid.y) < 1e-6;
    if (marks.includes(i)) {
      add(mid.x, mid.y, mid.z);
      const k = marks.indexOf(i);
      line.stops.push({ station: stations[order[k]], s: pts[pts.length - 1].s, door: doorOf(map, stations[order[k]]) });
    } else if (straight) add(mid.x, mid.y, mid.z);
    else for (let q = 1; q < 7; q++) {
      const u = q / 7;
      const [p0, p1, p2] = [(1 - u) * (1 - u), 2 * u * (1 - u), u * u];
      add(before.x * p0 + mid.x * p1 + after.x * p2, before.y * p0 + mid.y * p1 + after.y * p2, before.z * p0 + mid.z * p1 + after.z * p2);
    }
    add(after.x, after.y, after.z);
    const k = key(c.x, c.y);
    line.pieces.set(k, [...(line.pieces.get(k) ?? []), [first, pts.length - 1]]);
    since++;
    const t = map.getTile(c.x, c.y);
    const open = t && !t.path && !t.roofPx && t.tankLevel === 0 && !TERRAIN_MAP[t.terrain].isWater && !buildings.some((b) => b.buildingId !== STATION && plotTiles(plotOf(b)).some((q) => q.x === c.x && q.y === c.y));
    if (c.stop === undefined && since >= 3 && (open || since >= 6) && !t?.roofPx) {
      since = 0;
      line.pylons.set(k, { ...mid, s: 0 });
    }
  }
  line.length = pts[pts.length - 1].s;
  return line;
}

export function pointAt(line: RailLine, s: number): RailPoint {
  const pts = line.points;
  const u = line.loop ? ((s % line.length) + line.length) % line.length : Math.max(0, Math.min(line.length, s));
  let lo = 0;
  let hi = pts.length - 1;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (pts[mid].s <= u) lo = mid;
    else hi = mid;
  }
  const a = pts[lo];
  const b = pts[hi];
  const t = (u - a.s) / (b.s - a.s || 1);
  return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t, z: a.z + (b.z - a.z) * t, s: u };
}

export class Monorail {
  line: RailLine | null = null;
  trains: Train[] = [];
  private exhibitsFor: readonly ExhibitInfo[] | null = null;
  private stamp = '';
  private walked = -1;

  /** Lays the track again if stations or what is in the way have changed. */
  refresh(map: TileMap, exhibits: readonly ExhibitInfo[], buildings: readonly PlacedBuilding[], ground = this.walked): void {
    let stamp = `${map.width}`;
    for (const b of buildings) if (b.buildingId === STATION) stamp += `|${b.id},${b.x},${b.y},${b.facing ?? 0}`;
    const calm = exhibits === this.exhibitsFor && ground === this.walked;
    if (calm && stamp === this.stamp) return;
    const moved = stamp !== this.stamp;
    this.exhibitsFor = exhibits;
    this.walked = ground;
    this.stamp = stamp;
    if (!stamp.includes('|')) {
      this.line = null;
      this.trains = [];
      return;
    }
    if (!moved) {
      // The track stays where it is unless something has come in its way
      if (!this.line) return;
      if (this.line.lie === lieOf(map, this.line.over, buildings)) {
        for (const s of this.line.stops) s.door = doorOf(map, s.station);
        return;
      }
    }
    this.line = layLine(map, buildings);
    const { line } = this;
    if (!line) {
      this.trains = [];
      return;
    }
    const count = line.loop ? Math.max(1, Math.min(line.stops.length, 5, Math.round(line.length / 42))) : 1;
    this.trains = Array.from({ length: count }, (_, i) => {
      const at = Math.floor((i * line.stops.length) / count);
      return { s: line.stops[at].s, v: 0, dir: 1, at, wait: 1.5, riders: this.trains[i]?.riders ?? 0 };
    });
  }

  stopOf(stationId: string): number {
    return this.line ? this.line.stops.findIndex((s) => s.station.id === stationId) : -1;
  }

  /** How far a ride is along the track, in tiles. */
  rideLength(from: number, to: number): number {
    const { line } = this;
    if (!line) return Infinity;
    const d = line.stops[to].s - line.stops[from].s;
    return line.loop ? (d + line.length) % line.length : Math.abs(d);
  }

  /** Quickest way by train, counted in steps on foot, against walking there. */
  plan(near: (door: TileCoord) => number, far: (door: TileCoord) => number, walk: number): { from: string; to: string } | null {
    const { line } = this;
    if (!line) return null;
    let best: { from: string; to: string } | null = null;
    let least = walk * 0.8;
    line.stops.forEach((a, i) => {
      if (!a.door) return;
      const there = near(a.door);
      if (there < 0 || there >= least) return;
      line.stops.forEach((b, j) => {
        if (i === j || !b.door) return;
        const onward = far(b.door);
        if (onward < 0) return;
        const total = there + onward + this.rideLength(i, j) * 0.42 + 7;
        if (total < least) {
          least = total;
          best = { from: a.station.id, to: b.station.id };
        }
      });
    });
    return best;
  }

  step(dt: number, guests: readonly GuestEntity[], fare: (g: GuestEntity, station: PlacedBuilding) => boolean, off: (g: GuestEntity, station: PlacedBuilding, door: TileCoord) => void): void {
    const { line } = this;
    if (!line) return;
    const n = line.stops.length;
    const due: GuestEntity[][] = this.trains.map(() => []);
    const waiting: GuestEntity[] = [];
    for (const g of guests) {
      if (!g.rail) continue;
      if (g.rail.train === undefined) waiting.push(g);
      else due[g.rail.train]?.push(g);
    }
    this.trains.forEach((t, i) => {
      const aboard = due[i];
      if (t.at !== null) {
        t.v = 0;
        const stop = line.stops[t.at];
        for (const g of aboard.splice(0)) {
          if (g.rail!.to === stop.station.id && stop.door) off(g, stop.station, stop.door);
          else aboard.push(g);
        }
        for (const g of waiting) {
          if (aboard.length >= SEATS) break;
          if (g.rail?.at !== stop.station.id || g.rail.train !== undefined) continue;
          if (!fare(g, stop.station)) continue;
          g.rail.train = i;
          aboard.push(g);
        }
        t.wait -= dt;
        if (t.wait <= 0 && !this.blocked(i)) {
          if (!line.loop) t.dir = t.at === 0 ? 1 : -1;
          t.at = null;
        }
      }
      if (t.at === null) {
        // Towards the next stop, slowing down in time
        let gap = Infinity;
        let next = 0;
        for (let k = 0; k < n; k++) {
          let d = (line.stops[k].s - t.s) * t.dir;
          if (line.loop) d = ((d % line.length) + line.length) % line.length;
          if (d > 0.02 && d < gap) {
            gap = d;
            next = k;
          }
        }
        const ahead = this.clear(i);
        const limit = Math.min(TOP_SPEED, Math.sqrt(2 * PULL * Math.max(0, Math.min(gap, ahead))) + 0.12);
        t.v = Math.min(limit, t.v + PULL * dt);
        const go = Math.min(gap, t.v * dt);
        t.s += go * t.dir;
        if (line.loop) t.s = ((t.s % line.length) + line.length) % line.length;
        if (gap - go < 0.03) {
          t.s = line.stops[next].s;
          t.at = next;
          t.wait = DWELL;
          t.v = 0;
        }
      }
      t.riders = aboard.length;
      const p = pointAt(line, t.s);
      for (const g of aboard) {
        g.x = g.targetX = p.x;
        g.y = g.targetY = p.y;
      }
    });
  }

  /** Free track in front of a train. */
  private clear(i: number): number {
    const { line, trains } = this;
    if (!line?.loop || trains.length < 2) return Infinity;
    let gap = Infinity;
    trains.forEach((o, k) => {
      if (k !== i) gap = Math.min(gap, (o.s - trains[i].s + line.length) % line.length);
    });
    return gap - CARS * CAR_GAP - 1.5;
  }

  /** Somebody still stands at the next stop. */
  private blocked(i: number): boolean {
    return this.clear(i) < 1;
  }
}
