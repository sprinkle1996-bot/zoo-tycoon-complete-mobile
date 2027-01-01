import { FENCE_CATALOG, SCENERY_CATALOG } from '../data/catalog';
import { TERRAIN_MAP } from '../data/terrain';
import { setSymmetricFence } from '../engine/ExhibitManager';
import type { TileMap } from '../engine/TileMap';
import type { ExhibitInfo, FenceId, PlacedBuilding, PlacedScenery } from '../types/entities';
import type { CardinalEdge, FenceSegment, TerrainType, TileCoord } from '../types/grid';
import { DEFAULT_FENCE_HEIGHT, wallCostScale } from './enclosureHeights';
import type { FenceSpot } from './fenceUpgrade';
import { covers, plotTiles, sceneryCovers, sceneryPlot } from './footprints';

export interface ExpandPlan {
  /** The ground that is added, or that would be if nothing stood in the way. */
  tiles: (TileCoord & { terrain: TerrainType })[];
  fences: (FenceSpot & { seg: FenceSegment })[];
  cost: number;
  /** Why it can't be done. */
  problem?: string;
  /** Sides that stay where they are because something is beside them, when growing all round. */
  stuck: number;
  why: string;
  /** Straight sides of the exhibit. */
  sides: number;
}

interface Park {
  map: TileMap;
  exhibits: readonly ExhibitInfo[];
  buildings: readonly PlacedBuilding[];
  scenery: readonly PlacedScenery[];
}

const STEP: Record<CardinalEdge, readonly [number, number]> = { n: [0, -1], e: [1, 0], s: [0, 1], w: [-1, 0] };
const SIDES: readonly CardinalEdge[] = ['n', 'e', 's', 'w'];
const keyOf = (x: number, y: number) => `${x},${y}`;

/** The straight side of an exhibit that a piece of its fence belongs to. */
export function sideOf(ex: ExhibitInfo, at: FenceSpot): FenceSpot[] {
  const [ox, oy] = STEP[at.edge];
  const on = (x: number, y: number) => ex.tileKeys.has(keyOf(x, y)) && !ex.tileKeys.has(keyOf(x + ox, y + oy));
  if (!on(at.x, at.y)) return [];
  const [ax, ay] = [Math.abs(oy), Math.abs(ox)];
  let { x, y } = at;
  while (on(x - ax, y - ay)) {
    x -= ax;
    y -= ay;
  }
  const side: FenceSpot[] = [];
  for (; on(x, y); x += ax, y += ay) side.push({ x, y, edge: at.edge });
  return side;
}

function allSides(ex: ExhibitInfo): FenceSpot[][] {
  const seen = new Set<string>();
  const sides: FenceSpot[][] = [];
  for (const { x, y } of ex.tiles) {
    for (const edge of SIDES) {
      if (seen.has(`${x},${y},${edge}`)) continue;
      const side = sideOf(ex, { x, y, edge });
      for (const s of side) seen.add(`${s.x},${s.y},${s.edge}`);
      if (side.length > 0) sides.push(side);
    }
  }
  return sides;
}

const beyond = (s: FenceSpot): TileCoord => ({ x: s.x + STEP[s.edge][0], y: s.y + STEP[s.edge][1] });

/** What keeps a tile from joining an exhibit. */
function obstacle(park: Park, ex: ExhibitInfo, { x, y }: TileCoord): string {
  const t = park.map.getTile(x, y);
  if (!t || t.isExterior) return 'The zoo wall is in the way.';
  if (t.isLocked) return 'The zoo entrance is in the way.';
  if (t.exhibitId) return `${park.exhibits.find((e) => e.id === t.exhibitId)?.name ?? 'Another exhibit'} is in the way.`;
  if (t.path) return 'A path is in the way.';
  if (park.buildings.some((b) => covers(b, x, y))) return 'A building is in the way.';
  const item = ex.isTank ? park.scenery.find((s) => sceneryCovers(s, x, y)) : undefined;
  return item ? `${SCENERY_CATALOG[item.sceneryId]?.shortName ?? 'Something'} stands in the way. Clear it first.` : '';
}

/** An item the new fence would cut through. */
function cutItem(park: Park, ex: ExhibitInfo, added: ReadonlyMap<string, TileCoord>): PlacedScenery | undefined {
  return park.scenery.find((s) => {
    const plot = plotTiles(sceneryPlot(s));
    return plot.length > 1 && plot.some((t) => added.has(keyOf(t.x, t.y))) && !plot.every((t) => added.has(keyOf(t.x, t.y)) || ex.tileKeys.has(keyOf(t.x, t.y)));
  });
}

const cutNote = (s: PlacedScenery) => `The fence would run through ${SCENERY_CATALOG[s.sceneryId]?.shortName ?? 'an item'}. Move it first.`;

/** Works out the ground and fence for the tiles to add. */
function layOut(map: TileMap, ex: ExhibitInfo, added: ReadonlyMap<string, TileCoord>): ExpandPlan {
  const plan: ExpandPlan = { tiles: [], fences: [], cost: 0, stuck: 0, why: '', sides: 0 };
  const isIn = (x: number, y: number) => ex.tileKeys.has(keyOf(x, y)) || added.has(keyOf(x, y));

  // Ground and fence like what is there already
  const ground = new Map<TerrainType, number>();
  const kinds = new Map<string, { seg: FenceSegment; n: number }>();
  let removed = 0;
  for (const { x, y } of ex.tiles) {
    const t = map.getTile(x, y)!;
    if (TERRAIN_MAP[t.terrain].isWater === ex.isTank) ground.set(t.terrain, (ground.get(t.terrain) ?? 0) + 1);
    for (const edge of SIDES) {
      const seg = t.edges[edge];
      const [dx, dy] = STEP[edge];
      if (!seg || seg.isPerimeterWall || ex.tileKeys.has(keyOf(x + dx, y + dy))) continue;
      if (added.has(keyOf(x + dx, y + dy))) removed++;
      if (seg.isGate || Boolean(seg.isTankWall) !== ex.isTank) continue;
      const k = `${seg.fenceId},${seg.h ?? 0}`;
      const kind = kinds.get(k) ?? { seg, n: 0 };
      kind.n++;
      kinds.set(k, kind);
    }
  }
  const main = [...ground].sort((a, b) => b[1] - a[1])[0]?.[0];
  const usual: FenceSegment = [...kinds.values()].sort((a, b) => b.n - a.n)[0]?.seg ?? {
    fenceId: ex.isTank ? 'tank_concrete' : 'high_chainlink',
    health: 100,
    isTankWall: ex.isTank,
  };

  for (const { x, y } of added.values()) {
    const t = map.getTile(x, y)!;
    let terrain = t.terrain;
    if (ex.isTank) terrain = main ?? 'salt_water';
    else if (!TERRAIN_MAP[t.terrain].isWater) {
      // Ground carries on from the nearest tile inside
      let near: TerrainType | undefined;
      for (const [dx, dy] of [[0, -1], [1, 0], [0, 1], [-1, 0], [-1, -1], [1, -1], [1, 1], [-1, 1]]) {
        const inner = ex.tileKeys.has(keyOf(x + dx, y + dy)) ? map.getTile(x + dx, y + dy) : null;
        if (!inner || TERRAIN_MAP[inner.terrain].isWater) continue;
        near = inner.terrain;
        break;
      }
      terrain = near ?? main ?? terrain;
      if (terrain !== t.terrain) plan.cost += TERRAIN_MAP[terrain].cost;
    }
    plan.tiles.push({ x, y, terrain });
    for (const edge of SIDES) {
      const [dx, dy] = STEP[edge];
      if (isIn(x + dx, y + dy)) continue;
      // A fence that stands there already, such as the next pen's, is shared
      if ((t.edges[edge]?.health ?? 0) > 0) continue;
      const old = ex.tileKeys.has(keyOf(x - dx, y - dy)) ? map.getTile(x - dx, y - dy)?.edges[edge] : null;
      plan.fences.push({ x, y, edge, seg: old && !old.isPerimeterWall ? { ...old } : { ...usual, health: 100 } });
    }
  }
  const level = ex.isTank ? Math.max(1, Math.round(ex.avgWaterDepth)) : (usual.h ?? DEFAULT_FENCE_HEIGHT);
  const each = Math.round((FENCE_CATALOG[usual.fenceId as FenceId]?.cost ?? 40) * wallCostScale(ex.isTank, level));
  plan.cost += Math.max(0, plan.fences.length - removed) * each;
  return plan;
}

/** Moves one side out by a tile. */
export function planSide(park: Park, ex: ExhibitInfo, at: FenceSpot): ExpandPlan {
  const side = sideOf(ex, at).map(beyond);
  const problem = side.map((t) => obstacle(park, ex, t)).find(Boolean);
  const added = new Map(side.map((t) => [keyOf(t.x, t.y), t]));
  if (problem || side.length === 0) {
    return { tiles: side.map((t) => ({ ...t, terrain: 'grass' as TerrainType })), fences: [], cost: 0, stuck: 1, why: '', sides: 1, problem: problem || 'This fence runs through the middle.' };
  }
  const plan = layOut(park.map, ex, added);
  const cut = cutItem(park, ex, added);
  return { ...plan, sides: 1, problem: cut && cutNote(cut) };
}

/** Moves every side out by a tile. Sides with something beside them stay. */
export function planAllRound(park: Park, ex: ExhibitInfo): ExpandPlan {
  const sides = allSides(ex);
  let free: FenceSpot[][] = [];
  let why = '';
  for (const side of sides) {
    const note = side.map((s) => obstacle(park, ex, beyond(s))).find(Boolean);
    if (note) why ||= note;
    else free.push(side);
  }
  for (;;) {
    const added = new Map<string, TileCoord>();
    for (const s of free.flat()) {
      const t = beyond(s);
      added.set(keyOf(t.x, t.y), t);
    }
    // Fill the corners between two sides that moved
    const corners: TileCoord[] = [];
    for (const { x, y } of ex.tiles) {
      for (const [dx, dy] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
        const t = { x: x + dx, y: y + dy };
        if (ex.tileKeys.has(keyOf(t.x, t.y)) || added.has(keyOf(t.x, t.y))) continue;
        if (added.has(keyOf(x, t.y)) && added.has(keyOf(t.x, y)) && !obstacle(park, ex, t)) corners.push(t);
      }
    }
    for (const t of corners) added.set(keyOf(t.x, t.y), t);
    const cut = cutItem(park, ex, added);
    if (!cut) {
      const plan = layOut(park.map, ex, added);
      return { ...plan, sides: sides.length, stuck: sides.length - free.length, why, problem: free.length === 0 ? why || 'There is no room round it.' : undefined };
    }
    why ||= cutNote(cut);
    const hit = (t: TileCoord) => sceneryCovers(cut, t.x, t.y);
    const fewer = free.filter((side) => !side.some((s) => hit(beyond(s))));
    // Cut only by a corner: let one of the sides beside it stay
    free = fewer.length < free.length ? fewer : free.slice(0, -1);
  }
}

export function expandExhibit(map: TileMap, ex: ExhibitInfo, plan: ExpandPlan): void {
  const added = new Set(plan.tiles.map((t) => keyOf(t.x, t.y)));
  const depth = Math.max(1, Math.round(ex.avgWaterDepth));
  const bed = ex.isTank ? Math.min(...ex.tiles.flatMap((t) => map.getTile(t.x, t.y)?.corners ?? [])) : 0;
  for (const { x, y, terrain } of plan.tiles) {
    for (const edge of SIDES) {
      const [dx, dy] = STEP[edge];
      const k = keyOf(x + dx, y + dy);
      if (map.getTile(x, y)?.edges[edge] && (added.has(k) || ex.tileKeys.has(k))) setSymmetricFence(map, x, y, edge, null);
    }
    const t = map.getTile(x, y);
    if (!t) continue;
    if (ex.isTank) {
      t.terrain = terrain;
      t.waterDepth = depth;
      map.levelTile(x, y, bed);
    } else if (t.terrain !== terrain) map.paintTerrain(x, y, terrain, 1);
  }
  for (const f of plan.fences) setSymmetricFence(map, f.x, f.y, f.edge, f.seg);
}
