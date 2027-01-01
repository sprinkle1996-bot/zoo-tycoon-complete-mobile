import { TERRAIN_MAP } from '../data/terrain';
import { ELEV_STEP } from '../engine/IsoMath';
import type { TileMap } from '../engine/TileMap';
import type { ExhibitInfo, GuestEntity, PlacedBuilding } from '../types/entities';
import type { TileCoord } from '../types/grid';
import { around, doorstep, plotOf } from './footprints';
import { beamPx, berth, BLOCKED, builtOn, DIRS, findWay, footpaths, headingOf, key, lowestAt, STATION, tileCosts } from './railWays';
import { chainsOf, levelOf, newRailPlan, type RailPlan } from './track';

export { STATION } from './railWays';

/**
 * The monorail. Players place stations, and either let the track find its own way between them or build it
 * themselves. It never goes through an enclosure. Two stations get a shuttle, three or more a loop.
 */
export const SEATS = 24;
const TOP_SPEED = 3.6;
const PULL = 1.5;
const DWELL = 3.4;
/** Seconds from the door to the platform. */
export const CLIMB = 1.6;
export const CARS = 3;
export const CAR_GAP = 1.02;
/** Slope the track likes to keep to, in pixels for each tile. */
const GRADE = 12;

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
  /** The tiles it runs over in order, as it was planned. */
  course: Node[];
}
interface Node extends TileCoord { level: number; /** Station whose platform this is, by its place in the line. */ stop?: number; middle?: boolean }
export interface Train {
  s: number;
  v: number;
  dir: 1 | -1;
  /** Stop it stands at, and for how much longer. */
  at: number | null;
  wait: number;
  riders: number;
  /** People who may still pass its doors at this moment, and how long it has been held for the last ones. */
  flow?: number;
  held?: number;
}

/** Where people can stand on the platform. */
export function platformSpot(b: PlacedBuilding, seed: number): { x: number; y: number } {
  const r = plotOf(b);
  const f = b.facing ?? 0;
  // Clear of the escalator, which comes up at one end
  const along = (f === 0 || f === 3 ? 0.9 : 0.25) + ((seed * 0.618) % 1) * 1.85;
  const deep = 0.3 + ((seed * 0.377) % 1) * 0.42;
  if (f === 0) return { x: r.x + along, y: r.y + 1 + deep };
  if (f === 2) return { x: r.x + along, y: r.y + 1 - deep };
  return { x: f === 1 ? r.x + 1 + deep : r.x + 1 - deep, y: r.y + along };
}

/** Path where people get on and off. Only paths that lead to the entrance will do. */
function doorOf(map: TileMap, b: PlacedBuilding, walked: ReadonlySet<string>): TileCoord | null {
  const plot = plotOf(b);
  const paved = (c: TileCoord) => map.inBounds(c.x, c.y) && walked.has(key(c.x, c.y));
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

/** Everything under the track that could be in its way. */
function lieOf(map: TileMap, over: readonly TileCoord[], buildings: readonly PlacedBuilding[]): string {
  const on = builtOn(buildings);
  return over
    .map((c) => {
      const t = map.getTile(c.x, c.y);
      return t ? `${Math.max(...t.corners)}${t.exhibitId ? 'x' : ''}${lowestAt(map, c.x, c.y, on)}` : '-';
    })
    .join();
}

/** The automatic line past these stations, or null if there is no way round what is in between. */
function autoCourse(map: TileMap, buildings: readonly PlacedBuilding[], plan: RailPlan, stations: readonly PlacedBuilding[]): { nodes: Node[]; order: PlacedBuilding[]; loop: boolean } | null {
  const berths = stations.map(berth);
  const loop = stations.length > 2;
  const order = loop ? roundTrip(berths.map((b) => b[1])) : [0, 1];
  const n = order.length;
  const run = (k: number, flip: number) => (flip ? [...berths[order[k]]].reverse() : berths[order[k]]);
  const cost = tileCosts(map, buildings);
  const costAt = (x: number, y: number) => (map.inBounds(x, y) ? cost[y * map.width + x] : BLOCKED);
  /** An end that something stands right in front of is a poor way out, and one that is walled in is none. */
  const shut = (p: TileCoord, q: TileCoord) => {
    if (costAt(q.x * 2 - p.x, q.y * 2 - p.y) < 10) return 0;
    return DIRS.some(([dx, dy]) => costAt(q.x + dx, q.y + dy) < BLOCKED) ? 24 : 2000;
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

  const on = builtOn(buildings);
  const nodes: Node[] = [];
  for (let k = 0; k < n; k++) {
    const here = run(k, flips[k]);
    here.forEach((c, i) => nodes.push({ ...c, stop: k, middle: i === 1, level: levelOf(plan, stations[order[k]]) }));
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
      nodes.push({ ...c, level: Math.max(plan.level, lowestAt(map, c.x, c.y, on)) });
      // Later stretches rather not run on top of this one
      cost[c.y * map.width + c.x] += 30;
    }
  }
  return { nodes, order: order.map((k) => stations[k]), loop };
}

/** Stations that track could join, as far as enclosures and the zoo's wall allow: the largest such group. */
function withinReach(map: TileMap, buildings: readonly PlacedBuilding[], stations: readonly PlacedBuilding[]): PlacedBuilding[] {
  const cost = tileCosts(map, buildings);
  const { width: w, height: h } = map;
  const part = new Int32Array(w * h);
  let parts = 0;
  const stack: number[] = [];
  const members = new Map<number, Set<PlacedBuilding>>();
  for (const s of stations) {
    const b = berth(s);
    for (const end of [b[0], b[2]]) {
      for (const [dx, dy] of DIRS) {
        const x = end.x + dx;
        const y = end.y + dy;
        if (!map.inBounds(x, y) || cost[y * w + x] === BLOCKED) continue;
        const start = y * w + x;
        if (!part[start]) {
          part[start] = ++parts;
          stack.push(start);
          while (stack.length > 0) {
            const i = stack.pop()!;
            const ix = i % w;
            for (const j of [ix > 0 ? i - 1 : -1, ix < w - 1 ? i + 1 : -1, i - w, i + w]) {
              if (j < 0 || j >= w * h || part[j] || cost[j] === BLOCKED) continue;
              part[j] = parts;
              stack.push(j);
            }
          }
        }
        const group = members.get(part[start]) ?? new Set();
        group.add(s);
        members.set(part[start], group);
      }
    }
  }
  return [...members.values()].sort((a, b) => b.size - a.size).map((g) => stations.filter((s) => g.has(s)))[0] ?? [];
}

/** The track as it builds itself, past as many stations as it can reach. */
export function autoLine(map: TileMap, buildings: readonly PlacedBuilding[], plan: RailPlan): RailLine | null {
  const all = buildings.filter((b) => b.buildingId === STATION);
  if (all.length < 2) return null;
  const build = (stations: readonly PlacedBuilding[]) => {
    const c = stations.length > 1 ? autoCourse(map, buildings, plan, stations) : null;
    return c && makeLine(map, buildings, plan, c.nodes, c.order, c.loop);
  };
  const group = withinReach(map, buildings, all);
  const line = build(group);
  if (line || group.length < 2) return line;
  // A station at a dead end can spoil the round trip: try without each of them, then just two
  for (const s of group) {
    const without = group.length > 2 && build(group.filter((o) => o !== s));
    if (without) return without;
  }
  const pairs = group.flatMap((a, i) => group.slice(i + 1).map((b) => [a, b])).sort((p, q) => gapOf(q[0], q[1]) - gapOf(p[0], p[1]));
  for (const pair of pairs.slice(0, 12)) {
    const two = build(pair);
    if (two) return two;
  }
  return null;
}

/** All hand-built track: the line that trains run on comes first, if there is one. */
function manualLines(map: TileMap, buildings: readonly PlacedBuilding[], plan: RailPlan): { main: RailLine | null; rest: RailLine[] } {
  const on = builtOn(buildings);
  const chains = chainsOf(plan, buildings).sort((a, b) => b.stations.length - a.stations.length || b.tiles.length - a.tiles.length);
  const lines = chains.map((chain) => {
    const stop = new Map<string, { k: number; middle: boolean }>();
    chain.stations.forEach((s, k) => berth(s).forEach((c, i) => stop.set(key(c.x, c.y), { k, middle: i === 1 })));
    const nodes = chain.tiles.map((c): Node => {
      const s = stop.get(key(c.x, c.y));
      if (s) return { ...c, stop: s.k, middle: s.middle, level: levelOf(plan, chain.stations[s.k]) };
      return { ...c, level: Math.max(plan.track.get(key(c.x, c.y))?.level ?? plan.level, lowestAt(map, c.x, c.y, on)) };
    });
    return makeLine(map, buildings, plan, nodes, chain.stations, chain.loop);
  });
  const runs = lines.length > 0 && lines[0].stops.length > 1;
  return { main: runs ? lines[0] : null, rest: runs ? lines.slice(1) : lines };
}

/** Turns a course of tiles into smooth track. */
function makeLine(map: TileMap, buildings: readonly PlacedBuilding[], _plan: RailPlan, nodes: Node[], stations: readonly PlacedBuilding[], loop: boolean): RailLine {
  // Level at the stations, and no steeper than a train can take in between
  const m = nodes.length;
  const ground = nodes.map((c) => Math.max(...(map.getTile(c.x, c.y)?.corners ?? [0])) * ELEV_STEP);
  const wish = nodes.map((c, i) => ground[i] + beamPx(c.level));
  const z = [...wish];
  for (let round = 0; round < (loop ? 2 : 1); round++) {
    for (let i = 0; i < m; i++) if (loop || i > 0) z[i] = Math.max(z[i], z[(i - 1 + m) % m] - GRADE);
    for (let i = m - 1; i >= 0; i--) if (loop || i < m - 1) z[i] = Math.max(z[i], z[(i + 1) % m] - GRADE);
  }
  for (let i = 0; i < m; i++) if (nodes[i].stop !== undefined) z[i] = wish[i];
  for (let round = 0; round < 2; round++) {
    for (let i = 0; i < m; i++) if (nodes[i].stop === undefined && (loop || i > 0)) z[i] = Math.min(z[i], z[(i - 1 + m) % m] + GRADE * 1.2);
    for (let i = m - 1; i >= 0; i--) if (nodes[i].stop === undefined && (loop || i < m - 1)) z[i] = Math.min(z[i], z[(i + 1) % m] + GRADE * 1.2);
  }
  // Never into the ground, even beside a cliff
  for (let i = 0; i < m; i++) if (nodes[i].stop === undefined) z[i] = Math.max(z[i], ground[i] + beamPx(1));

  const on = builtOn(buildings);
  const line: RailLine = { points: [], length: 0, loop, stops: [], pieces: new Map(), pylons: new Map(), over: nodes.filter((c) => c.stop === undefined).map(({ x, y }) => ({ x, y })), lie: '', course: nodes };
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
    // Open ends stick out to the edge of their tile
    if (!loop && i === 0) {
      if (m === 1) before.x -= 0.5;
      else { before.x -= after.x - mid.x; before.y -= after.y - mid.y; }
    }
    if (!loop && i === m - 1) { after.x += mid.x - before.x; after.y += mid.y - before.y; }
    const first = Math.max(0, pts.length - 1);
    add(before.x, before.y, before.z);
    const straight = Math.abs(before.x + after.x - 2 * mid.x) + Math.abs(before.y + after.y - 2 * mid.y) < 1e-6;
    if (c.middle && c.stop !== undefined) {
      add(mid.x, mid.y, mid.z);
      line.stops.push({ station: stations[c.stop], s: pts[pts.length - 1].s, door: null });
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
    const open = t && !t.path && !TERRAIN_MAP[t.terrain].isWater && !on.has(k);
    if (c.stop === undefined && since >= 3 && (open || since >= 6)) {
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
  /** The line trains run on. */
  line: RailLine | null = null;
  /** Hand-built track that no train can use yet. */
  rest: RailLine[] = [];
  trains: Train[] = [];
  /** How the player wants it built. */
  setup: RailPlan = newRailPlan();
  private exhibitsFor: readonly ExhibitInfo[] | null = null;
  private stamp = '';
  private walked = -1;
  private walls = 0;

  /** All track there is, for drawing. */
  get lines(): RailLine[] {
    return this.line ? [this.line, ...this.rest] : this.rest;
  }

  /** Lays the track again if stations or what is in the way have changed. */
  refresh(map: TileMap, exhibits: readonly ExhibitInfo[], buildings: readonly PlacedBuilding[], ground = this.walked): void {
    const plan = this.setup;
    let stamp = `${map.width}`;
    let stations = 0;
    for (const b of buildings) {
      if (b.buildingId !== STATION) continue;
      stations++;
      stamp += `|${b.id},${b.x},${b.y},${b.facing ?? 0},${b.railLevel ?? ''}`;
    }
    stamp += `/${plan.mode},${plan.level},${plan.rev}`;
    const calm = exhibits === this.exhibitsFor && ground === this.walked;
    if (calm && stamp === this.stamp) return;
    const moved = stamp !== this.stamp;
    const walls = exhibits.reduce((n, e) => n * 7 + e.tiles.length + (e.tiles[0]?.x ?? 0) * 3, 1) % 1e9;
    const opened = walls !== this.walls;
    this.walls = walls;
    this.exhibitsFor = exhibits;
    this.walked = ground;
    this.stamp = stamp;
    if (stations === 0 && plan.track.size === 0) {
      this.line = null;
      this.rest = [];
      this.trains = [];
      return;
    }
    if (!moved) {
      // The track stays where it is unless something has come in its way, or a way may have opened
      const whole = !opened || plan.mode === 'manual' || (this.line?.stops.length ?? 0) === stations || stations < 2;
      if (whole && (this.line ? [this.line] : []).concat(plan.mode === 'manual' ? this.rest : []).every((l) => l.lie === lieOf(map, l.over, buildings))) {
        this.openDoors(map);
        return;
      }
    }
    const was = this.line;
    if (plan.mode === 'manual') {
      const { main, rest } = manualLines(map, buildings, plan);
      this.line = main;
      this.rest = rest;
    } else {
      this.line = autoLine(map, buildings, plan);
      // Stations it can't reach still have their own bit of track
      const on = new Set(this.line?.stops.map((s) => s.station.id));
      this.rest = buildings
        .filter((b) => b.buildingId === STATION && !on.has(b.id))
        .map((b) => makeLine(map, buildings, plan, berth(b).map((c, i) => ({ ...c, stop: 0, middle: i === 1, level: levelOf(plan, b) })), [b], false));
    }
    this.openDoors(map);
    const { line } = this;
    if (!line) {
      this.trains = [];
      return;
    }
    // Trains run on where the line they are on hasn't changed its course
    if (was && was.loop === line.loop && was.length === line.length && was.stops.map((s) => s.station.id).join() === line.stops.map((s) => s.station.id).join()) return;
    const count = line.loop ? Math.max(1, Math.min(line.stops.length, 5, Math.round(line.length / 42))) : 1;
    this.trains = Array.from({ length: count }, (_, i) => {
      const at = Math.floor((i * line.stops.length) / count);
      return { s: line.stops[at].s, v: 0, dir: 1, at, wait: 1.5, riders: this.trains[i]?.riders ?? 0 };
    });
  }

  private openDoors(map: TileMap): void {
    const walked = footpaths(map);
    for (const l of this.lines) for (const s of l.stops) s.door = doorOf(map, s.station, walked);
  }

  /** How a station stands, whether it is on the line or not. */
  stationAt(id: string): { stop: RailStop; joined: boolean } | null {
    for (const l of this.lines) {
      const stop = l.stops.find((s) => s.station.id === id);
      if (stop) return { stop, joined: l === this.line };
    }
    return null;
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

  /** Roughly how far somewhere is with a ride on the way, in steps on foot. */
  shortcut(from: { x: number; y: number }, to: { x: number; y: number }): number {
    const { line } = this;
    if (!line) return Infinity;
    const doors = line.stops.map((s) => s.door);
    const nearest = (p: { x: number; y: number }) => doors.reduce((best, d, i) => (d && (best < 0 || Math.hypot(d.x - p.x, d.y - p.y) < Math.hypot(doors[best]!.x - p.x, doors[best]!.y - p.y)) ? i : best), -1);
    const [a, b] = [nearest(from), nearest(to)];
    if (a < 0 || a === b) return Infinity;
    return Math.hypot(doors[a]!.x - from.x, doors[a]!.y - from.y) + Math.hypot(doors[b]!.x - to.x, doors[b]!.y - to.y) + this.rideLength(a, b) * 0.3 + 4;
  }

  /** Quickest way by train, counted in steps on foot, if it is within what somebody has patience for. */
  plan(near: (door: TileCoord) => number, far: (door: TileCoord) => number, patience: number): { from: string; to: string } | null {
    const { line } = this;
    if (!line) return null;
    let best: { from: string; to: string } | null = null;
    let least = patience;
    line.stops.forEach((a, i) => {
      if (!a.door) return;
      const there = near(a.door);
      if (there < 0 || there >= least) return;
      line.stops.forEach((b, j) => {
        if (i === j || !b.door) return;
        const onward = far(b.door);
        if (onward < 0) return;
        const total = there + onward + this.rideLength(i, j) * 0.36 + 5;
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
        // One after the other, those getting off first
        t.flow = Math.min(40, (t.flow ?? 0) + dt * 9);
        let more = false;
        for (const g of aboard.splice(0)) {
          if (g.rail!.to !== stop.station.id || !stop.door) aboard.push(g);
          else if (t.flow < 1) {
            more = true;
            aboard.push(g);
          } else {
            t.flow--;
            off(g, stop.station, stop.door);
          }
        }
        for (const g of waiting) {
          if (aboard.length >= SEATS || more) break;
          if (g.rail?.at !== stop.station.id || g.rail.train !== undefined || g.rail.since < CLIMB) continue;
          if (t.flow < 1) {
            more = true;
            break;
          }
          t.flow--;
          if (!fare(g, stop.station)) continue;
          g.rail.train = i;
          aboard.push(g);
        }
        t.wait -= dt;
        // The doors stay open a little for the last ones
        if (more && (t.held ?? 0) < 5) {
          t.held = (t.held ?? 0) + dt;
          t.wait = Math.max(t.wait, 0.3);
        }
        if (t.wait <= 0 && !this.blocked(i)) {
          if (!line.loop && (t.at === 0 || t.at === n - 1)) t.dir = t.at === 0 ? 1 : -1;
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
          t.flow = 0;
          t.held = 0;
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
