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
