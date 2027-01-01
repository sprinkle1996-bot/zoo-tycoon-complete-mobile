import type { TileMap } from '../engine/TileMap';
import type { PlacedBuilding } from '../types/entities';
import type { TileCoord } from '../types/grid';
import { covers } from './footprints';
import { berth, BLOCKED, builtOn, DIRS, findWay, headingOf, key, lowestAt, MAX_LEVEL, MIN_LEVEL, STATION, tileCosts, USUAL_LEVEL } from './railWays';

/** One tile of hand-built track. `links` has a bit for each of DIRS in which it goes on. */
export interface TrackPiece { x: number; y: number; level: number; links: number }

/** How the monorail is built: by itself, or piece by piece by the player. */
export interface RailPlan {
  mode: 'auto' | 'manual';
  /** Height of the automatic track, and of stations that have none of their own. */
  level: number;
  track: Map<string, TrackPiece>;
  /** Goes up with every change, so that the line is made again. */
  rev: number;
}

export interface SavedRailPlan { mode: 'auto' | 'manual'; level: number; track: [x: number, y: number, level: number, links: number][] }

export const newRailPlan = (): RailPlan => ({ mode: 'auto', level: USUAL_LEVEL, track: new Map(), rev: 0 });
export const packPlan = (p: RailPlan): SavedRailPlan => ({ mode: p.mode, level: p.level, track: [...p.track.values()].map((t) => [t.x, t.y, t.level, t.links]) });
export function unpackPlan(s: SavedRailPlan | undefined, rev = 0): RailPlan {
  if (!s) return newRailPlan();
  return { mode: s.mode === 'manual' ? 'manual' : 'auto', level: s.level || USUAL_LEVEL, track: new Map((s.track ?? []).map(([x, y, level, links]) => [key(x, y), { x, y, level, links }])), rev };
}

export const levelOf = (p: RailPlan, b: PlacedBuilding): number => b.railLevel ?? p.level;

const count = (links: number): number => (links & 1) + ((links >> 1) & 1) + ((links >> 2) & 1) + ((links >> 3) & 1);

/** The ways on from a tile of track or the end of a station's platform. */
interface Spot { at: TileCoord; station?: PlacedBuilding; /** Tiles it is joined to already. */ joined: TileCoord[]; level: number }

/** Looks up what track there is on a tile. */
class Yard {
  readonly plan: RailPlan;
  readonly stations: PlacedBuilding[];
  private ends = new Map<string, { station: PlacedBuilding; inner: TileCoord }>();
  constructor(plan: RailPlan, buildings: readonly PlacedBuilding[]) {
    this.plan = plan;
    this.stations = buildings.filter((b) => b.buildingId === STATION);
    for (const station of this.stations) {
      const b = berth(station);
      this.ends.set(key(b[0].x, b[0].y), { station, inner: b[1] });
      this.ends.set(key(b[2].x, b[2].y), { station, inner: b[1] });
    }
  }

  spot(c: TileCoord): Spot | null {
    const p = this.plan.track.get(key(c.x, c.y));
    if (p) return { at: { x: p.x, y: p.y }, level: p.level, joined: DIRS.flatMap(([dx, dy], d) => (p.links & (1 << d) ? [{ x: p.x + dx, y: p.y + dy }] : [])) };
    const end = this.ends.get(key(c.x, c.y));
    if (!end) return null;
    const joined = [end.inner];
    DIRS.forEach(([dx, dy], d) => {
      const q = this.plan.track.get(key(c.x + dx, c.y + dy));
      if (q && q.links & (1 << ((d + 2) % 4))) joined.push({ x: q.x, y: q.y });
    });
    return { at: { x: c.x, y: c.y }, station: end.station, level: levelOf(this.plan, end.station), joined };
  }

  /** Whether track can still be joined on here. */
  open(c: TileCoord): Spot | null {
    const s = this.spot(c);
    return s && s.joined.length < 2 ? s : null;
  }

  /** The free end of a platform that is best for going to, or coming from, somewhere. */
  endTowards(station: PlacedBuilding, goal: TileCoord): TileCoord | undefined {
    const mid = berth(station)[1];
    const score = (c: TileCoord) => gap(c, goal) + ((c.x - mid.x) * (goal.x - c.x) + (c.y - mid.y) * (goal.y - c.y) < 0 ? 7 : 0);
    return this.freeEnds(station).sort((a, b) => score(a) - score(b))[0];
  }

  freeEnds(station: PlacedBuilding): TileCoord[] {
    const b = berth(station);
    return [b[0], b[2]].filter((c) => this.open(c));
  }

  link(a: TileCoord, b: TileCoord): void {
    const d = headingOf(a, b);
    const pa = this.plan.track.get(key(a.x, a.y));
    const pb = this.plan.track.get(key(b.x, b.y));
    if (pa) pa.links |= 1 << d;
    if (pb) pb.links |= 1 << ((d + 2) % 4);
  }
}

const gap = (a: TileCoord, b: TileCoord) => Math.abs(a.x - b.x) + Math.abs(a.y - b.y);

/** Every place where track can be joined on. */
export function openEnds(plan: RailPlan, buildings: readonly PlacedBuilding[]): { x: number; y: number; level: number; station: boolean }[] {
  const yard = new Yard(plan, buildings);
  const out: { x: number; y: number; level: number; station: boolean }[] = [];
  for (const p of plan.track.values()) if (count(p.links) < 2) out.push({ x: p.x, y: p.y, level: p.level, station: false });
  for (const s of yard.stations) for (const c of yard.freeEnds(s)) out.push({ ...c, level: levelOf(plan, s), station: true });
  return out;
}

export interface LayResult { from: TileCoord | null; changed: boolean; problem?: string }

/**
 * Goes on from `from` to the tapped tile, or picks where to start if there is no `from` yet. In between, the track
 * takes the shortest way there is, so a tap on the next station is enough to get there.
 */
export function layTo(map: TileMap, buildings: readonly PlacedBuilding[], plan: RailPlan, from: TileCoord | null, tap: TileCoord): LayResult {
  const yard = new Yard(plan, buildings);
  const station = yard.stations.find((b) => covers(b, tap.x, tap.y));
  let start = from && yard.open(from);
  if (!start) {
    if (station) {
      const free = yard.freeEnds(station).sort((a, b) => gap(a, tap) - gap(b, tap))[0];
      return free ? { from: free, changed: false } : { from: null, changed: false, problem: 'Both ends of this station have track already.' };
    }
    const ends = openEnds(plan, buildings).filter((e) => gap(e, tap) <= 1).sort((a, b) => gap(a, tap) - gap(b, tap));
    if (ends.length > 0) return { from: { x: ends[0].x, y: ends[0].y }, changed: false };
    return { from: null, changed: false, problem: 'Start at a station, or at an open end of the track.' };
  }
  if (tap.x === start.at.x && tap.y === start.at.y) return { from: start.at, changed: false };
  if (station && station === start.station) {
    const other = yard.freeEnds(station).find((c) => key(c.x, c.y) !== key(from!.x, from!.y));
    return { from: other ?? start.at, changed: false };
  }
  // A platform with nothing joined yet can be left from either end
  if (start.station && yard.freeEnds(start.station).length === 2) start = yard.open(yard.endTowards(start.station, tap)!)!;
  let goal: Spot | null = null;
  if (station) {
    const best = yard.endTowards(station, start.at);
    if (!best) return joinAt(map, buildings, plan, start.at, tap);
    goal = yard.open(best);
  } else {
    const there = plan.track.get(key(tap.x, tap.y));
    if (there && count(there.links) >= 2) return joinAt(map, buildings, plan, start.at, tap);
    if (there) goal = yard.open(tap);
  }
  const end = goal?.at ?? tap;
  const tile = map.getTile(end.x, end.y);
  if (!tile || tile.isExterior) return { from: start.at, changed: false, problem: 'Stay inside the zoo wall.' };
  if (tile.exhibitId) return { from: start.at, changed: false, problem: "The monorail can't go through enclosures." };

  const cost = tileCosts(map, buildings);
  for (const p of plan.track.values()) if (map.inBounds(p.x, p.y)) cost[p.y * map.width + p.x] = BLOCKED;
  cost[start.at.y * map.width + start.at.x] = 1;
  cost[end.y * map.width + end.x] = 1;
  const coming = start.joined[0] ? headingOf(start.joined[0], start.at) : null;
  // It may not come in where the goal has its other side joined
  let way = findWay(map, cost, start.at, coming, end, null);
  if (goal?.joined[0] && way.length > 1 && key(way[way.length - 2].x, way[way.length - 2].y) === key(goal.joined[0].x, goal.joined[0].y)) way = [];
  if (way.length < 2) return { from: start.at, changed: false, problem: 'There is no way through to there. Enclosures, stations and other track are in the way.' };

  const n = way.length - 1;
  way.forEach((c, i) => {
    if (i === 0 || (i === n && goal)) return;
    const level = goal ? Math.max(goal.level - (n - i), Math.min(goal.level + (n - i), start.level)) : start.level;
    plan.track.set(key(c.x, c.y), { x: c.x, y: c.y, level, links: 0 });
  });
  for (let i = 1; i <= n; i++) yard.link(way[i - 1], way[i]);
  plan.rev++;
  if (!goal) return { from: end, changed: true };
  // Through a station, the track can go straight on from its other side
  return { from: (goal.station && yard.freeEnds(goal.station)[0]) ?? null, changed: true };
}

/** Lays a worked-out way between two ends, climbing or dropping evenly from the one to the other. */
function layWay(yard: Yard, way: readonly TileCoord[]): void {
  const n = way.length - 1;
  const [a, b] = [yard.spot(way[0])!.level, yard.spot(way[n])!.level];
  way.forEach((c, i) => {
    if (i > 0 && i < n) yard.plan.track.set(key(c.x, c.y), { x: c.x, y: c.y, level: Math.max(b - (n - i), Math.min(b + (n - i), a)), links: 0 });
  });
  for (let i = 1; i <= n; i++) yard.link(way[i - 1], way[i]);
}

/** Tapping the line while laying track brings the new stretch into it, both its ends. */
function joinAt(map: TileMap, buildings: readonly PlacedBuilding[], plan: RailPlan, from: TileCoord, tap: TileCoord): LayResult {
  const res = joinChains(map, buildings, plan, from, tap);
  return res.changed ? { from: null, changed: true } : { from, changed: false, problem: res.problem };
}

/** Works a station, with whatever track it has, into the main line at the place where that takes the least new track. */
export function joinStation(map: TileMap, buildings: readonly PlacedBuilding[], plan: RailPlan, station: PlacedBuilding): { changed: boolean; problem?: string } {
  return joinChains(map, buildings, plan, berth(station)[1], null);
}

function joinChains(map: TileMap, buildings: readonly PlacedBuilding[], plan: RailPlan, member: TileCoord, near: TileCoord | null): { changed: boolean; problem?: string } {
  const yard = new Yard(plan, buildings);
  const has = (c: Chain, at: TileCoord) => c.tiles.some((t) => t.x === at.x && t.y === at.y);
  const chains = chainsOf(plan, buildings);
  const mine = chains.find((c) => has(c, member));
  if (!mine || mine.loop) return { changed: false, problem: 'This track goes round in a loop of its own already.' };
  const touched = near && (yard.stations.find((b) => covers(b, near.x, near.y)) ?? null);
  const goal = touched ? berth(touched)[1] : near;
  const main = goal ? chains.find((c) => has(c, goal)) : chains.filter((c) => c !== mine && c.stations.length > 0).sort((a, b) => b.stations.length - a.stations.length || b.tiles.length - a.tiles.length)[0];
  if (!main) return { changed: false, problem: 'There is no other station to join it to yet.' };
  if (main === mine) return { changed: false, problem: "Track can't cross other track." };

  const open = tileCosts(map, buildings);
  const cost = Float32Array.from(open);
  const at = (c: TileCoord) => c.y * map.width + c.x;
  for (const p of plan.track.values()) if (map.inBounds(p.x, p.y)) cost[at(p)] = BLOCKED;
  const [e1, e2] = [mine.tiles[0], mine.tiles[mine.tiles.length - 1]];
  const middle = { x: (e1.x + e2.x) / 2, y: (e1.y + e2.y) / 2 };
  const long = mine.tiles.length > 1;
  const comes = (tiles: readonly TileCoord[], end: TileCoord, inner: TileCoord | undefined) => (tiles.length > 1 && inner ? headingOf(inner, end) : null);
  const find = (a: TileCoord, heading: number | null, b: TileCoord) => {
    const keep = [cost[at(a)], cost[at(b)]];
    cost[at(a)] = cost[at(b)] = 1;
    const way = findWay(map, cost, a, heading, b, null, false);
    [cost[at(a)], cost[at(b)]] = keep;
    return way.length > 1 ? way : null;
  };

  let best: { ways: TileCoord[][]; out: TileCoord[]; price: number } | null = null;
  const offer = (ways: TileCoord[][], out: TileCoord[]) => {
    const price = ways.reduce((n, w) => n + w.length, 0) - out.length;
    if (!best || price < best.price) best = { ways, out, price };
  };
  const line = main.tiles;
  const n = line.length;
  // On from one of its ends
  if (!main.loop && !near) {
    for (const [end, inner] of [[line[0], line[1]], [line[n - 1], line[n - 2]]] as const) {
      for (const e of long ? [e1, e2] : [e1]) {
        const way = find(end, comes(line, end, inner), e);
        if (way) offer([way], []);
      }
    }
  }
  // Or in between: a few tiles go, and both ends of the gap lead to the new stretch
  if (long) {
    const aim = near ?? middle;
    const free = line.map((c, i) => ({ c, i })).filter(({ c }) => plan.track.has(key(c.x, c.y)));
    free.sort((a, b) => gap(a.c, aim) - gap(b.c, aim));
    const tries = free.slice(0, near ? 4 : 1);
    for (let k = 3; !near && k < free.length && tries.length < 9; k += 3) tries.push(free[k]);
    for (const { i } of tries) for (const half of [1, 3, 6]) {
      const [a, b] = [i - half, i + half];
      if (!main.loop && (a < 0 || b >= n)) continue;
      if (half * 2 + 1 > n - 2) continue;
      const get = (k: number) => line[((k % n) + n) % n];
      const out = Array.from({ length: half * 2 - 1 }, (_, k) => get(a + 1 + k));
      if (out.some((c) => !plan.track.has(key(c.x, c.y)))) continue;
      for (const c of out) cost[at(c)] = open[at(c)];
      for (const [p, q] of [[e1, e2], [e2, e1]]) {
        const first = find(get(a), main.loop || a > 0 ? headingOf(get(a - 1), get(a)) : null, p);
        if (!first) continue;
        const hidden = first.slice(1, -1).map((c) => [at(c), cost[at(c)]] as const);
        for (const [j] of hidden) cost[j] = BLOCKED;
        const second = find(q, comes(mine.tiles, q, q === e1 ? mine.tiles[1] : mine.tiles[mine.tiles.length - 2]), get(b));
        for (const [j, v] of hidden) cost[j] = v;
        if (second) offer([first, second], out);
      }
      for (const c of out) cost[at(c)] = BLOCKED;
    }
  }
  const chosen = best as { ways: TileCoord[][]; out: TileCoord[] } | null;
  if (!chosen) return { changed: false, problem: 'There is no way from there to the line. Enclosures, stations and other track are in between.' };
  removeTrack(plan, chosen.out);
  for (const way of chosen.ways) layWay(new Yard(plan, buildings), way);
  plan.rev++;
  return { changed: true };
}

/** Tiles of track in order, from `p` on, going away from `prev`. Ends early when it comes back to the start. */
function follow(yard: Yard, first: TileCoord, next: TileCoord): { way: TileCoord[]; closed: boolean } {
  const way: TileCoord[] = [];
  let prev = first;
  let at = next;
  for (let guard = 0; guard < 20000; guard++) {
    if (at.x === first.x && at.y === first.y) return { way, closed: true };
    way.push(at);
    // Through a station's three tiles in one go
    const s = yard.stations.find((b) => berth(b).some((c) => c.x === at.x && c.y === at.y));
    let on: TileCoord | undefined;
    if (s && key(berth(s)[1].x, berth(s)[1].y) === key(at.x, at.y)) on = [berth(s)[0], berth(s)[2]].find((c) => key(c.x, c.y) !== key(prev.x, prev.y));
    else on = yard.spot(at)?.joined.find((c) => key(c.x, c.y) !== key(prev.x, prev.y));
    if (!on) return { way, closed: false };
    prev = at;
    at = on;
  }
  return { way, closed: false };
}

export interface Chain { tiles: TileCoord[]; loop: boolean; stations: PlacedBuilding[] }

/** All connected stretches of hand-built track, with the stations on them in order. */
export function chainsOf(plan: RailPlan, buildings: readonly PlacedBuilding[]): Chain[] {
  const yard = new Yard(plan, buildings);
  const seen = new Set<string>();
  const out: Chain[] = [];
  const middle = new Map(yard.stations.map((b) => [key(berth(b)[1].x, berth(b)[1].y), b]));
  const trace = (at: TileCoord, ways: TileCoord[]) => {
    if (seen.has(key(at.x, at.y))) return;
    let tiles: TileCoord[] = [at];
    let loop = false;
    if (ways[0]) {
      const ahead = follow(yard, at, ways[0]);
      loop = ahead.closed;
      tiles = [at, ...ahead.way];
    }
    if (!loop && ways[1]) tiles = [...follow(yard, at, ways[1]).way.reverse(), ...tiles];
    for (const c of tiles) seen.add(key(c.x, c.y));
    out.push({ tiles, loop, stations: tiles.flatMap((c) => middle.get(key(c.x, c.y)) ?? []) });
  };
  for (const s of yard.stations) {
    const b = berth(s);
    trace(b[1], [b[2], b[0]]);
  }
  for (const p of plan.track.values()) trace(p, yard.spot(p)!.joined);
  return out;
}

/** Takes track away, and lets go of what it was joined to. */
export function removeTrack(plan: RailPlan, tiles: readonly TileCoord[]): boolean {
  let any = false;
  for (const c of tiles) {
    const p = plan.track.get(key(c.x, c.y));
    if (!p) continue;
    any = true;
    plan.track.delete(key(c.x, c.y));
    DIRS.forEach(([dx, dy], d) => {
      const q = plan.track.get(key(c.x + dx, c.y + dy));
      if (q) q.links &= ~(1 << ((d + 2) % 4));
    });
  }
  if (any) plan.rev++;
  return any;
}

/** Clears track that an enclosure or building has come down on, and ends that lead nowhere. Returns how many tiles went. */
export function tidyTrack(map: TileMap, plan: RailPlan, buildings: readonly PlacedBuilding[]): number {
  if (plan.track.size === 0) return 0;
  const cost = tileCosts(map, buildings);
  const gone = [...plan.track.values()].filter((p) => !map.inBounds(p.x, p.y) || cost[p.y * map.width + p.x] === BLOCKED);
  removeTrack(plan, gone);
  // Joints with a station that has been sold or turned
  const ends = new Set(buildings.filter((b) => b.buildingId === STATION).flatMap((b) => [berth(b)[0], berth(b)[2]]).map((c) => key(c.x, c.y)));
  for (const p of plan.track.values()) {
    DIRS.forEach(([dx, dy], d) => {
      if (!(p.links & (1 << d))) return;
      const k = key(p.x + dx, p.y + dy);
      const q = plan.track.get(k);
      if (q ? q.links & (1 << ((d + 2) % 4)) : ends.has(k)) return;
      p.links &= ~(1 << d);
      plan.rev++;
    });
  }
  return gone.length;
}

/**
 * Raises or lowers a tile of track by a step. Its neighbours follow as far as they must for a slope that trains can
 * take. Stations stay as they are.
 */
export function bendTrack(map: TileMap, plan: RailPlan, buildings: readonly PlacedBuilding[], at: TileCoord, by: 1 | -1): { changed: boolean; problem?: string } {
  const p = plan.track.get(key(at.x, at.y));
  if (!p) return { changed: false };
  const to = p.level + by;
  if (to > MAX_LEVEL) return { changed: false, problem: "That is as high as it goes." };
  if (to < MIN_LEVEL) return { changed: false, problem: 'It is on the ground already.' };
  if (by < 0 && to < lowestAt(map, at.x, at.y, builtOn(buildings))) return { changed: false, problem: 'Trains need this much room over what is below.' };
  const yard = new Yard(plan, buildings);
  // Everything within reach, by steps along the track
  const change = new Map<TrackPiece, number>([[p, to]]);
  const seen = new Set([key(p.x, p.y)]);
  let edge: TileCoord[] = [p];
  for (let far = 1; edge.length > 0 && far < MAX_LEVEL; far++) {
    const next: TileCoord[] = [];
    for (const c of edge) for (const j of yard.spot(c)?.joined ?? []) {
      const k = key(j.x, j.y);
      if (seen.has(k)) continue;
      seen.add(k);
      const q = plan.track.get(k);
      const s = yard.spot(j);
      const now = q?.level ?? s?.level;
      if (now === undefined) continue;
      const want = by > 0 ? Math.max(now, to - far) : Math.min(now, to + far);
      if (want === now) continue;
      if (!q) return { changed: false, problem: 'Too close to the station for that. Change the height of the station instead.' };
      change.set(q, want);
      next.push(j);
    }
    edge = next;
  }
  for (const [q, level] of change) q.level = level;
  plan.rev++;
  return { changed: true };
}

/** Lets the track beside a station follow when that goes up or down. */
export function settleTrack(plan: RailPlan, buildings: readonly PlacedBuilding[], station: PlacedBuilding): void {
  const yard = new Yard(plan, buildings);
  const level = levelOf(plan, station);
  const b = berth(station);
  const seen = new Set(b.map((c) => key(c.x, c.y)));
  let edge: TileCoord[] = [b[0], b[2]];
  for (let far = 1; edge.length > 0 && far < MAX_LEVEL; far++) {
    edge = edge.flatMap((c) => yard.spot(c)?.joined ?? []).filter((j) => {
      const k = key(j.x, j.y);
      const q = plan.track.get(k);
      if (!q || seen.has(k)) return false;
      seen.add(k);
      q.level = Math.max(level - far, Math.min(level + far, q.level));
      return true;
    });
  }
  plan.rev++;
}

/** Takes an existing line over as hand-built track. */
export function adopt(plan: RailPlan, buildings: readonly PlacedBuilding[], tiles: readonly { x: number; y: number; level: number; stop?: number }[], loop: boolean): void {
  plan.track.clear();
  const yard = new Yard(plan, buildings);
  const own = new Set(yard.stations.flatMap(berth).map((c) => key(c.x, c.y)));
  for (const c of tiles) if (!own.has(key(c.x, c.y)) && !plan.track.has(key(c.x, c.y))) plan.track.set(key(c.x, c.y), { x: c.x, y: c.y, level: c.level, links: 0 });
  const n = tiles.length;
  for (let i = 0; i < (loop ? n : n - 1); i++) {
    const a = tiles[i];
    const b = tiles[(i + 1) % n];
    if (gap(a, b) !== 1 || (own.has(key(a.x, a.y)) && own.has(key(b.x, b.y)))) continue;
    const [pa, pb] = [plan.track.get(key(a.x, a.y)), plan.track.get(key(b.x, b.y))];
    const d = headingOf(a, b);
    // Where the automatic track ran over itself, only the first of the two stays
    if (pa && pa.links & (1 << d)) continue;
    if ((pa && count(pa.links) >= 2) || (pb && count(pb.links) >= 2)) continue;
    if ((!pa && !yard.open(a)) || (!pb && !yard.open(b))) continue;
    yard.link(a, b);
  }
  plan.rev++;
}

/** Shifts all track, when land is added on. */
export function shiftTrack(plan: RailPlan, dx: number, dy: number): void {
  const all = [...plan.track.values()];
  plan.track = new Map(all.map((p) => [key(p.x + dx, p.y + dy), { ...p, x: p.x + dx, y: p.y + dy }]));
  plan.rev++;
}
