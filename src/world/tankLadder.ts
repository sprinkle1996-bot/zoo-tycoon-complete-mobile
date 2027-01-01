import type { TileMap } from '../engine/TileMap';
import type { ExhibitInfo } from '../types/entities';
import type { CardinalEdge } from '../types/grid';

const STEP: Record<CardinalEdge, readonly [number, number]> = { n: [0, -1], e: [1, 0], s: [0, 1], w: [-1, 0] };

/** Where people get into a tank: up a ladder outside, onto a small dock inside. In map units. */
export interface TankLadder {
  /** On the ground, at the foot of the ladder. */
  foot: { x: number; y: number };
  /** On the ladder. */
  rung: { x: number; y: number };
  dock: { x: number; y: number };
}

export function ladderOf(map: TileMap, ex: ExhibitInfo): TankLadder | null {
  if (!ex.isTank || !ex.gateCoord) return null;
  const { x, y } = ex.gateCoord;
  const t = map.getTile(x, y);
  for (const edge of ['s', 'e', 'n', 'w'] as const) {
    if (!t?.edges[edge]?.isGate) continue;
    const [dx, dy] = STEP[edge];
    const at = (out: number) => ({ x: x + 0.5 + dx * (0.5 + out), y: y + 0.5 + dy * (0.5 + out) });
    return { foot: at(0.55), rung: at(0.06), dock: at(-0.36) };
  }
  return null;
}

/** A climb over the wall, one way or the other. */
export interface TankEntry {
  t: number;
  into: boolean;
  /** Seconds on the ladder: more for a taller tank. */
  climb: number;
  ladder: TankLadder;
}

const ON_DOCK = 1.5;
const PLUNGE = 0.7;

export const startEntry = (ladder: TankLadder, into: boolean, level: number): TankEntry => ({ t: 0, into, ladder, climb: 0.8 + level * 0.32 });
export const entryDone = (e: TankEntry): boolean => e.t >= e.climb + ON_DOCK + PLUNGE;

/** `k` runs from 0 at the ground to 1 on the dock on the ladder, and from 0 on the dock to 1 in the water in the plunge. */
export function entryPose(e: TankEntry): { at: 'ladder' | 'dock' | 'plunge'; k: number } {
  // Coming out is the same thing backwards
  const t = e.into ? e.t : e.climb + ON_DOCK + PLUNGE - e.t;
  if (t < e.climb) return { at: 'ladder', k: Math.max(0, t / e.climb) };
  if (t < e.climb + ON_DOCK) return { at: 'dock', k: (t - e.climb) / ON_DOCK };
  return { at: 'plunge', k: Math.min(1, (t - e.climb - ON_DOCK) / PLUNGE) };
}

/** Next point on the way to somewhere, going round tanks rather than through them. */
export function wayRound(map: TileMap, exhibits: readonly ExhibitInfo[], from: { x: number; y: number }, to: { x: number; y: number }): { x: number; y: number } {
  const inTank = (x: number, y: number) => (map.getTile(Math.floor(x), Math.floor(y))?.tankLevel ?? 0) > 0;
  const blocker = (a: { x: number; y: number }, b: { x: number; y: number }): ExhibitInfo | null => {
    const n = Math.ceil(Math.hypot(b.x - a.x, b.y - a.y) / 0.25);
    for (let i = 1; i < n; i++) {
      const x = a.x + ((b.x - a.x) * i) / n;
      const y = a.y + ((b.y - a.y) * i) / n;
      if (!inTank(x, y)) continue;
      const id = map.getTile(Math.floor(x), Math.floor(y))?.exhibitId;
      const ex = exhibits.find((e) => e.id === id);
      if (ex) return ex;
    }
    return null;
  };
  const first = blocker(from, to);
  if (!first) return to;

  // Shortest way by the corners of the tanks in between
  const nodes = [from, to];
  const tanks = new Set([first]);
  for (const ex of exhibits) if (ex.isTank && tanks.size < 6) tanks.add(ex);
  for (const ex of tanks) {
    const xs = ex.tiles.map((t) => t.x);
    const ys = ex.tiles.map((t) => t.y);
    const [x0, x1, y0, y1] = [Math.min(...xs) - 0.6, Math.max(...xs) + 1.6, Math.min(...ys) - 0.6, Math.max(...ys) + 1.6];
    for (const [x, y] of [[x0, y0], [x1, y0], [x1, y1], [x0, y1]]) if (!inTank(x, y) && !map.getTile(Math.floor(x), Math.floor(y))?.isExterior) nodes.push({ x, y });
  }
  const cost = nodes.map(() => Infinity);
  const back = nodes.map(() => -1);
  const left = new Set(nodes.keys());
  cost[0] = 0;
  while (left.size > 0) {
    const i = [...left].reduce((a, b) => (cost[b] < cost[a] ? b : a));
    if (cost[i] === Infinity || i === 1) break;
    left.delete(i);
    for (const j of left) {
      const d = cost[i] + Math.hypot(nodes[i].x - nodes[j].x, nodes[i].y - nodes[j].y);
      if (d >= cost[j] || blocker(nodes[i], nodes[j])) continue;
      cost[j] = d;
      back[j] = i;
    }
  }
  if (cost[1] === Infinity) return to;
  let at = 1;
  while (back[at] > 0) at = back[at];
  return nodes[at];
}
