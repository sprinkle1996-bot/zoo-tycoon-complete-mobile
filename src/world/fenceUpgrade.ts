import { ALL_FENCES, ANIMAL_CATALOG, FENCE_CATALOG } from '../data/catalog';
import { setSymmetricFence } from '../engine/ExhibitManager';
import { canonicalizeFenceEdge, type CanonicalFenceEdge } from '../engine/IsoMath';
import type { TileMap } from '../engine/TileMap';
import type { ExhibitInfo, FenceId } from '../types/entities';
import type { EnabledPacks } from '../types/game';
import type { CardinalEdge, FenceSegment, TileCoord } from '../types/grid';
import { DEFAULT_FENCE_HEIGHT, fenceHeightNeeded, fenceHeightPx, MAX_FENCE_HEIGHT, wallCostScale } from './enclosureHeights';

/** A side of a tile with a fence on it. In an exhibit, the tile is the one inside. */
export interface FenceSpot {
  x: number;
  y: number;
  edge: CardinalEdge;
}

/** What the animals in an exhibit ask of its fence. */
export interface FenceNeeds {
  strength: number;
  strongest: string;
  px: number;
  jumper: string;
  electric: string;
  /** Who would fly off without a roof. */
  roof: string;
}

interface SectionChange {
  at: CanonicalFenceEdge;
  seg: FenceSegment;
}

export interface FencePlan {
  fenceId: FenceId;
  changes: SectionChange[];
  /** How many sections get a new kind of fence; the rest are only raised. */
  replaced: number;
  level: number;
  cost: number;
}

const SIDES: readonly CardinalEdge[] = ['n', 'e', 's', 'w'];
/** Share of an old fence's price that comes off the new one. */
const TRADE_IN = 0.5;
/** Raising a section by one step, as in the exhibit panel. */
const RAISE = 9;

const isGate = (seg: FenceSegment) => Boolean(seg.isGate || FENCE_CATALOG[seg.fenceId as FenceId]?.isGate);

export function fenceAt(map: TileMap, at: FenceSpot): FenceSegment | null {
  const seg = map.getTile(at.x, at.y)?.edges[at.edge] ?? null;
  return seg && !seg.isPerimeterWall ? seg : null;
}

/** Every fence section round an area, each once. */
export function sectionsRound(map: TileMap, tiles: readonly TileCoord[]): CanonicalFenceEdge[] {
  const found = new Map<string, CanonicalFenceEdge>();
  for (const { x, y } of tiles) {
    for (const edge of SIDES) {
      if (!fenceAt(map, { x, y, edge })) continue;
      const c = canonicalizeFenceEdge(x, y, edge, map.width, map.height);
      found.set(c.key, c);
    }
  }
  return [...found.values()];
}

/** A fence that closes nothing in: all sections joined end to end with this one. */
export function sectionsJoined(map: TileMap, from: FenceSpot): CanonicalFenceEdge[] {
  const first = canonicalizeFenceEdge(from.x, from.y, from.edge, map.width, map.height);
  const found = new Map([[first.key, first]]);
  const queue = [first];
  for (let i = 0; i < queue.length && queue.length < 400; i++) {
    const { x, y, edge } = queue[i];
    const ends =
      edge === 'n' ? [[x, y], [x + 1, y]] : edge === 'w' ? [[x, y], [x, y + 1]] : edge === 's' ? [[x, y + 1], [x + 1, y + 1]] : [[x + 1, y], [x + 1, y + 1]];
    for (const [px, py] of ends) {
      const meeting: FenceSpot[] = [
        { x: px, y: py, edge: 'n' },
        { x: px - 1, y: py, edge: 'n' },
        { x: px, y: py, edge: 'w' },
        { x: px, y: py - 1, edge: 'w' },
      ];
      for (const m of meeting) {
        if (!fenceAt(map, m) || map.getTile(m.x, m.y)?.exhibitId) continue;
        const c = canonicalizeFenceEdge(m.x, m.y, m.edge, map.width, map.height);
        if (found.has(c.key)) continue;
        found.set(c.key, c);
        queue.push(c);
      }
    }
  }
  return [...found.values()];
}

export function fenceNeeds(speciesIds: Iterable<string>): FenceNeeds {
  const needs: FenceNeeds = { strength: 0, strongest: '', px: 0, jumper: '', electric: '', roof: '' };
  for (const id of speciesIds) {
    const cfg = ANIMAL_CATALOG[id];
    if (!cfg) continue;
    if (cfg.minFenceStrength > needs.strength) {
      needs.strength = cfg.minFenceStrength;
      needs.strongest = cfg.name;
    }
    const px = cfg.requiresTank ? 0 : fenceHeightNeeded(id);
    if (px > needs.px) {
      needs.px = px;
      needs.jumper = cfg.name;
    }
    if (cfg.requiresElectricFence) needs.electric = cfg.name;
    if (cfg.requiresAviary) needs.roof = cfg.name;
  }
  return needs;
}

/** What is wrong with a kind of fence at a height, in a word or two. */
export function fenceShortfall(id: FenceId, level: number, needs: FenceNeeds, tank: boolean): string {
  const cfg = FENCE_CATALOG[id];
  if (cfg.strength < needs.strength) return 'Too weak';
  if (tank) return '';
  if (needs.roof && !cfg.isAviary) return 'No roof';
  if (needs.electric && !cfg.isElectrified) return 'Not electric';
  return fenceHeightPx(cfg.heightPx, { h: level }) < needs.px ? 'Too low' : '';
}

function priceOf(old: FenceSegment, id: FenceId, level: number, tankLevel: number): number {
  const was = old.h ?? DEFAULT_FENCE_HEIGHT;
  if (old.fenceId === id) return tankLevel > 0 ? 0 : Math.max(0, level - was) * RAISE;
  const value = (fence: FenceId, h: number) => FENCE_CATALOG[fence].cost * wallCostScale(tankLevel > 0, tankLevel > 0 ? tankLevel : h);
  const oldWorth = FENCE_CATALOG[old.fenceId as FenceId] ? value(old.fenceId as FenceId, was) * (old.health / 100) * TRADE_IN : 0;
  return Math.max(0, Math.round(value(id, level) - oldWorth));
}

/** Works out a change of fence. `pick` says what each section should become, or null to leave it. */
function draft(
  map: TileMap,
  sections: readonly CanonicalFenceEdge[],
  fenceId: FenceId,
  tankLevel: number,
  pick: (seg: FenceSegment, level: number) => { id: FenceId; level: number } | null,
): FencePlan {
  const plan: FencePlan = { fenceId, changes: [], replaced: 0, level: 0, cost: 0 };
  for (const at of sections) {
    const seg = fenceAt(map, at);
    // A fence shared by a pen and a tank belongs to whichever kind of wall it is
    if (!seg || Boolean(seg.isTankWall) !== tankLevel > 0) continue;
    const was = seg.h ?? DEFAULT_FENCE_HEIGHT;
    const want = pick(seg, was);
    if (!want) continue;
    plan.level = Math.max(plan.level, want.level);
    const swap = want.id !== seg.fenceId;
    if (!swap && want.level === was) continue;
    plan.cost += priceOf(seg, want.id, want.level, tankLevel);
    const next: FenceSegment = { ...seg, fenceId: want.id };
    if (swap) {
      next.health = 100;
      next.isPowered = Boolean(FENCE_CATALOG[want.id].isElectrified);
      plan.replaced++;
    }
    if (tankLevel === 0) next.h = want.level;
    plan.changes.push({ at, seg: next });
  }
  return plan;
}

/** Gives all sections one kind of fence, at the height they have. Gates stay gates. */
export function planSwap(map: TileMap, sections: readonly CanonicalFenceEdge[], id: FenceId, tankLevel: number): FencePlan {
  return draft(map, sections, id, tankLevel, (seg, level) => (isGate(seg) ? null : { id, level }));
}

/** Changes the height of sections. When raising, those that are higher already stay. */
export function planHeight(map: TileMap, sections: readonly CanonicalFenceEdge[], level: number, raise: boolean): FencePlan {
  const to = Math.max(1, Math.min(MAX_FENCE_HEIGHT, level));
  return draft(map, sections, 'low_chainlink', 0, (seg, was) => ({ id: seg.fenceId as FenceId, level: raise ? Math.max(was, to) : to }));
}

/** The cheapest way to make a fence hold the animals behind it. Sections that are good enough stay. */
export function planFix(
  map: TileMap,
  sections: readonly CanonicalFenceEdge[],
  needs: FenceNeeds,
  tankLevel: number,
  packs: EnabledPacks,
): FencePlan | null {
  const tank = tankLevel > 0;
  const levelFor = (id: FenceId, from: number): number | null => {
    for (let level = from; level <= MAX_FENCE_HEIGHT; level++) if (!fenceShortfall(id, level, needs, tank)) return level;
    return null;
  };
  let best: FencePlan | null = null;
  for (const cfg of ALL_FENCES) {
    if (cfg.isGate || Boolean(cfg.isTankWall) !== tank || !packs[cfg.pack]) continue;
    if (levelFor(cfg.id, 1) === null) continue;
    const plan = draft(map, sections, cfg.id, tankLevel, (seg, was) => {
      const old = seg.fenceId as FenceId;
      if (isGate(seg)) return null;
      const keep = levelFor(old, was);
      return keep !== null ? { id: old, level: keep } : { id: cfg.id, level: levelFor(cfg.id, was)! };
    });
    if (!best || plan.cost < best.cost) best = plan;
  }
  if (!best || best.changes.length === 0) return null;
  // Gates rise with the fence beside them
  const level = best.level;
  const gates = tank ? null : draft(map, sections, best.fenceId, 0, (seg, was) => (isGate(seg) ? { id: seg.fenceId as FenceId, level: Math.max(was, level) } : null));
  if (gates) {
    best.changes.push(...gates.changes);
    best.cost += gates.cost;
  }
  return best;
}

export function carryOut(map: TileMap, plan: FencePlan): void {
  for (const { at, seg } of plan.changes) setSymmetricFence(map, at.x, at.y, at.edge, seg);
}

export interface FenceReport {
  seg: FenceSegment;
  exhibit: ExhibitInfo | null;
  isTank: boolean;
  /** 0 for fences on land. */
  tankLevel: number;
  /** Sections in the whole fence. */
  total: number;
  /** Sections a change would touch. */
  sections: CanonicalFenceEdge[];
  needs: FenceNeeds;
}
