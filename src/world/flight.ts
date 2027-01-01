import type { TileMap } from '../engine/TileMap';
import { TERRAIN_MAP } from '../data/terrain';
import type { AnimalEntity, ExhibitInfo } from '../types/entities';
import { wallPx } from './aviary';

/** World pixels a second, going up and coming down. */
const CLIMB = 30;
const SINK = 24;
/** Tiles before the landing place where it starts to come down. */
const GLIDE = 2.4;

export interface Wings { space: number; baby: boolean }

const inside = (ex: ExhibitInfo, ax: number, ay: number, bx: number, by: number): boolean => {
  const n = Math.ceil(Math.hypot(bx - ax, by - ay) / 0.3);
  for (let i = 0; i <= n; i++) {
    const u = n === 0 ? 0 : i / n;
    if (!ex.tileKeys.has(`${Math.floor(ax + (bx - ax) * u)},${Math.floor(ay + (by - ay) * u)}`)) return false;
  }
  return true;
};

/** Height that leaves its back clear of the roof. */
const ceiling = (ex: ExhibitInfo | null, w: Wings): number => (ex ? Math.max(10, wallPx(ex) - Math.min(34, 10 + w.space * 2)) : 70);

interface Roost { x: number; y: number; up: number }

/** Somewhere to come down: a perch if there is one free, else open ground. */
function roostFor(a: AnimalEntity, ex: ExhibitInfo | null, map: TileMap, others: readonly AnimalEntity[], w: Wings): Roost | null {
  if (!ex) {
    for (let i = 0; i < 8; i++) {
      const x = Math.floor(a.x + (Math.random() - 0.5) * 9);
      const y = Math.floor(a.y + (Math.random() - 0.5) * 9);
      const t = map.getTile(x, y);
      if (t && !t.isExterior && !t.exhibitId && !TERRAIN_MAP[t.terrain].isWater) return { x: x + 0.5, y: y + 0.5, up: 0 };
    }
    return null;
  }
  if (Math.random() < 0.62) {
    const free = ex.perches.filter(
      (p) => p.up <= ceiling(ex, w) + 12 && !others.some((o) => o !== a && (o.roost ?? 0) > 0 && Math.abs(o.targetX - p.x) < 0.5 && Math.abs(o.targetY - p.y) < 0.5),
    );
    const spot = free[Math.floor(Math.random() * free.length)];
    if (spot && inside(ex, a.x, a.y, spot.x, spot.y)) return spot;
  }
  for (let i = 0; i < 12; i++) {
    const t = ex.tiles[Math.floor(Math.random() * ex.tiles.length)];
    const x = t.x + 0.25 + Math.random() * 0.5;
    const y = t.y + 0.25 + Math.random() * 0.5;
    if (ex.solid.has(`${t.x},${t.y}`) || TERRAIN_MAP[map.getTile(t.x, t.y)?.terrain ?? 'grass'].isWater) continue;
    if (inside(ex, a.x, a.y, x, y)) return { x, y, up: 0 };
  }
  return null;
}

function nextTurn(a: AnimalEntity, ex: ExhibitInfo | null, map: TileMap, w: Wings): void {
  const room = ceiling(ex, w);
  a.soar = room * (0.45 + Math.random() * 0.55);
  let best: { x: number; y: number; d: number } | null = null;
  for (let i = 0; i < 8; i++) {
    let x: number;
    let y: number;
    if (ex) {
      const t = ex.tiles[Math.floor(Math.random() * ex.tiles.length)];
      x = t.x + 0.3 + Math.random() * 0.4;
      y = t.y + 0.3 + Math.random() * 0.4;
      if (!inside(ex, a.x, a.y, x, y)) continue;
    } else {
      x = Math.max(3, Math.min(map.width - 4, a.x + (Math.random() - 0.5) * 14));
      y = Math.max(3, Math.min(map.height - 4, a.y + (Math.random() - 0.5) * 14));
    }
    // Long, sweeping stretches look better than fluttering on the spot
    const d = Math.min(7, Math.hypot(x - a.x, y - a.y));
    if (!best || d > best.d) best = { x, y, d };
  }
  if (best) {
    a.targetX = best.x;
    a.targetY = best.y;
  }
}

/** Puts it down where it is, such as when it is caught or moved. */
export function ground(a: AnimalEntity): void {
  a.alt = undefined;
  a.aloft = undefined;
  a.roost = undefined;
  a.soar = undefined;
}

export const isAloft = (a: AnimalEntity): boolean => a.aloft !== undefined;

/** One step of flying. True when it was in the air or on a perch, so that it doesn't walk as well. */
export function fly(a: AnimalEntity, ex: ExhibitInfo | null, map: TileMap, others: readonly AnimalEntity[], w: Wings, dt: number): boolean {
  const tired = a.aiState === 'Sleeping';
  if (a.aloft === undefined) {
    if (a.insideOf) {
      ground(a);
      return false;
    }
    const perched = (a.alt ?? 0) > 0.5;
    // The perch was taken away from under it
    if (perched && ex && !ex.perches.some((p) => Math.abs(p.x - a.x) < 0.3 && Math.abs(p.y - a.y) < 0.3)) {
      a.aloft = 1;
      a.roost = 0;
    } else if (w.baby || tired || (!perched && a.bedtimeIn)) return perched;
    else {
      a.wanderTimer -= perched ? dt : 0;
      const still = Math.hypot(a.targetX - a.x, a.targetY - a.y) < 0.05;
      if (a.wanderTimer > dt || !still) return perched;
      // Now and then it would rather walk about
      if (!perched && Math.random() < 0.35) return false;
      a.aloft = 2 + Math.floor(Math.random() * 5);
      a.bedtimeIn = undefined;
      nextTurn(a, ex, map, w);
      return true;
    }
  }
  if (tired && a.aloft > 0) a.aloft = 1;
  const dx = a.targetX - a.x;
  const dy = a.targetY - a.y;
  const gap = Math.hypot(dx, dy);
  const landing = a.aloft === 0;
  const pace = (landing && gap < 1 ? 1.3 : 2.1 + Math.min(0.7, w.space * 0.05)) * dt;
  if (gap > pace) {
    a.x += (dx / gap) * pace;
    a.y += (dy / gap) * pace;
    if (Math.abs(dx) > 0.01) a.facingLeft = dx < 0;
  } else {
    a.x = a.targetX;
    a.y = a.targetY;
  }
  const want = landing && gap < GLIDE ? (a.roost ?? 0) + (Math.max(0, (a.soar ?? 20) - (a.roost ?? 0)) * gap) / GLIDE : (a.soar ?? 20);
  const alt = a.alt ?? 0;
  a.alt = Math.max(0, alt + Math.max(-SINK * dt * 1.6, Math.min(CLIMB * dt, want - alt)));
  if (gap > pace) return true;
  if (landing) {
    if (Math.abs(a.alt - (a.roost ?? 0)) > 1.2) return true;
    a.alt = a.roost ?? 0;
    a.aloft = undefined;
    a.wanderTimer = (a.alt > 0 ? 5 : 2.5) + Math.random() * 8;
    return true;
  }
  a.aloft--;
  if (a.aloft <= 0) {
    const spot = roostFor(a, ex, map, others, w);
    if (spot) {
      a.aloft = 0;
      a.targetX = spot.x;
      a.targetY = spot.y;
      a.roost = spot.up;
      a.soar = Math.max(spot.up + 8, Math.min(a.soar ?? 20, ceiling(ex, w)));
      return true;
    }
    a.aloft = 1;
  }
  nextTurn(a, ex, map, w);
  return true;
}
