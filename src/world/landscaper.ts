import { ALL_SCENERY, ANIMAL_CATALOG, SCENERY_CATALOG } from '../data/catalog';
import { biomeOfAnimal, biomesOf } from '../data/biomes';
import { kindOfGround, TERRAIN_MAP } from '../data/terrain';
import type { TileMap } from '../engine/TileMap';
import type { ExhibitInfo, ExpansionPack, Facing, PlacedScenery, SceneryId, SceneryKind } from '../types/entities';
import type { TerrainType, TileCoord } from '../types/grid';
import { coverUnits, plotTiles, sceneryPlot, scenerySize } from './footprints';

export interface LandscapePlan {
  terrain: { x: number; y: number; terrain: TerrainType }[];
  items: { sceneryId: SceneryId; x: number; y: number; facing: Facing }[];
  cost: number;
}

/** Repeatable random numbers, so that the price quoted is the price paid. */
function dice(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Works out the ground, plants, rocks, shelter and toys an exhibit still needs for one species. */
export function planLandscape(
  map: TileMap,
  ex: ExhibitInfo,
  scenery: readonly PlacedScenery[],
  speciesId: string,
  headcount: number,
  packs: Readonly<Record<ExpansionPack, boolean>>,
  /** Others living there, whose needs count as well */
  alsoHere: readonly string[] = [],
): LandscapePlan {
  const plan: LandscapePlan = { terrain: [], items: [], cost: 0 };
  const cfg = ANIMAL_CATALOG[speciesId];
  if (!cfg) return plan;
  const raw = cfg.rawConfig;
  const everyone = [cfg, ...alsoHere.flatMap((id) => (id === speciesId ? [] : ANIMAL_CATALOG[id] ?? []))];
  // A patch of ground for each kind, and plants from everyone's list in turn
  const ground4all = new Map<TerrainType, number>();
  for (const a of everyone) for (const [t, v] of Object.entries(a.terrainMix) as [TerrainType, number][]) ground4all.set(t, (ground4all.get(t) ?? 0) + v);
  const inTurn = (pick: (a: typeof cfg) => readonly SceneryId[]) => {
    const lists = everyone.map(pick);
    return [...new Set(Array.from({ length: Math.max(...lists.map((l) => l.length)) }, (_, i) => lists.flatMap((l) => l[i] ?? [])).flat())];
  };
  const r = dice(ex.tiles[0].x * 73856093 + ex.tiles[0].y * 19349663 + ex.tiles.length * 83492791);
  const keyOf = (x: number, y: number) => `${x},${y}`;

  const used = new Set<string>();
  for (const s of scenery) for (const t of plotTiles(sceneryPlot(s))) if (ex.tileKeys.has(keyOf(t.x, t.y))) used.add(keyOf(t.x, t.y));
  const gate = ex.gateCoord;
  const nearGate = (t: TileCoord) => gate !== null && Math.abs(t.x - gate.x) + Math.abs(t.y - gate.y) <= 1;
  const ground = new Map<string, TerrainType>();
  for (const t of ex.tiles) ground.set(keyOf(t.x, t.y), kindOfGround(map.getTile(t.x, t.y)!.terrain));
  const isWet = (t: TileCoord) => TERRAIN_MAP[ground.get(keyOf(t.x, t.y))!].isWater;

  // Ground: change only what is in surplus, in one patch per kind
  if (!ex.isTank) {
    const total = ex.tiles.length;
    const want = new Map<TerrainType, number>();
    const mix = [...ground4all];
    const sum = mix.reduce((s, [, v]) => s + v, 0) || 1;
    for (const [t, v] of mix) want.set(t, Math.round((v / sum) * total));
    const have = (t: TerrainType) => ex.tiles.filter((c) => ground.get(keyOf(c.x, c.y)) === t).length;
    // Water first, so that the pool gets the pick of the free ground
    const order = [...want].sort((a, b) => Number(TERRAIN_MAP[b[0]].isWater) - Number(TERRAIN_MAP[a[0]].isWater) || a[1] - b[1]);
    for (const [terrain, count] of order) {
      const wet = TERRAIN_MAP[terrain].isWater;
      let missing = count - have(terrain);
      if (missing <= 0) continue;
      const surplus = new Map<TerrainType, number>();
      for (const t of new Set(ground.values())) surplus.set(t, have(t) - (want.get(t) ?? 0));
      const options = ex.tiles.filter((c) => (surplus.get(ground.get(keyOf(c.x, c.y))!) ?? 0) > 0 && !(wet && (used.has(keyOf(c.x, c.y)) || nearGate(c))));
      if (options.length === 0) continue;
      const existing = ex.tiles.find((c) => ground.get(keyOf(c.x, c.y)) === terrain);
      const seed = existing ?? options[Math.floor(r() * options.length)];
      options.sort((a, b) => Math.hypot(a.x - seed.x, a.y - seed.y) - Math.hypot(b.x - seed.x, b.y - seed.y));
      for (const c of options) {
        if (missing <= 0) break;
        const from = ground.get(keyOf(c.x, c.y))!;
        if ((surplus.get(from) ?? 0) <= 0) continue;
        surplus.set(from, surplus.get(from)! - 1);
        ground.set(keyOf(c.x, c.y), terrain);
        plan.terrain.push({ x: c.x, y: c.y, terrain });
        plan.cost += TERRAIN_MAP[terrain].cost;
        missing--;
      }
    }
  }

  const free = (id: SceneryId, x: number, y: number, facing: Facing): boolean => {
    const marine = SCENERY_CATALOG[id].kind === 'marine_item';
    const plot = { x, y, ...scenerySize({ sceneryId: id, facing }) };
    return plotTiles(plot).every((c) => ex.tileKeys.has(keyOf(c.x, c.y)) && !used.has(keyOf(c.x, c.y)) && !nearGate(c) && isWet(c) === marine && !map.getTile(c.x, c.y)?.path);
  };
  /** Large things go to the back, where they hide nobody. */
  const place = (id: SceneryId, atBack: boolean): boolean => {
    const cfgItem = SCENERY_CATALOG[id];
    if (!cfgItem || !packs[cfgItem.pack]) return false;
    let best: { x: number; y: number; facing: Facing; score: number } | null = null;
    const turns: readonly Facing[] = cfgItem.footprint && cfgItem.footprint[0] !== cfgItem.footprint[1] ? [0, 1] : [r() < 0.5 ? 0 : 1];
    for (const t of ex.tiles) {
      for (const facing of turns) {
        if (!free(id, t.x, t.y, facing)) continue;
        let score = r() * (atBack ? 2 : 6);
        if (atBack) score -= t.x + t.y - (ex.tiles[0].x + ex.tiles[0].y);
        else {
          // Along the fence, and not in clumps, so the middle stays open to run about in
          for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
            if (used.has(keyOf(t.x + dx, t.y + dy))) score -= 2;
            if (!ex.tileKeys.has(keyOf(t.x + dx, t.y + dy))) score += 3;
          }
        }
        if (!best || score > best.score) best = { x: t.x, y: t.y, facing, score };
      }
    }
    if (!best) return false;
    const { x, y, facing } = best;
    plan.items.push({ sceneryId: id, x, y, facing });
    plan.cost += cfgItem.cost;
    for (const c of plotTiles({ x, y, ...scenerySize({ sceneryId: id, facing }) })) used.add(keyOf(c.x, c.y));
    return true;
  };

  if (ex.isTank) {
    if (ex.filterCount === 0) place('water_filter', false);
    const reefWanted = Math.max(1, headcount) - (ex.foliageById.coral_reef ?? 0) - ex.toyCount - ex.hoopCount;
    const reef: SceneryId[] = ['coral_reef', 'kelp_forest', 'marine_buoy', 'staghorn_coral', 'sea_fan', 'live_rock', 'brain_coral', 'tube_sponge', 'seagrass'];
    // Roomy tanks get a centrepiece and a few more plants
    if (ex.tiles.length >= 80 && ex.sceneryKinds < 4) place('rainbow_reef', false);
    const roomy = ex.sceneryKinds < 4 ? Math.floor(ex.tiles.length / 24) : 0;
    for (let i = 0; i < Math.min(9, Math.max(reefWanted, 2 - ex.sceneryKinds, roomy)); i++) place(reef[i], false);
    return plan;
  }

  const home = biomeOfAnimal(cfg);
  const area = (s: { footprint?: readonly [number, number] }) => (s.footprint ? s.footprint[0] * s.footprint[1] : 1);
  const inKeeping = (kind: SceneryKind) => ALL_SCENERY.filter((s) => s.kind === kind && packs[s.pack] && biomesOf(s).includes(home));

  const animals = Math.max(1, headcount, raw.herdSize.min);
  if (everyone.some((a) => a.rawConfig.requiresShelter) && ex.shelterCapacity < animals) {
    const need = animals - ex.shelterCapacity;
    // The cheapest one in keeping with the place that sleeps them all, without filling the whole exhibit
    const themed = inKeeping('shelter')
      .filter((s) => (s.capacity ?? 0) >= need && s.id !== 'egg_incubator' && area(s) * 5 <= ex.tiles.length)
      .sort((a, b) => a.cost - b.cost)
      .map((s) => s.id);
    const big = need > 5 ? ['grand_barn'] : [];
    [...themed, ...inTurn((a) => a.requiredShelters), ...big, 'wood_shelter', 'burrow_mound'].some((id) => place(id, true));
  }

  const kin = (ids: readonly SceneryId[], kind: 'foliage' | 'rock') => {
    const liked = ALL_SCENERY.filter((s) => s.kind === kind && packs[s.pack] && ids.includes(s.countsAs ?? s.id));
    const local = liked.filter((s) => biomesOf(s).includes(home));
    return local.some((s) => area(s) === 1) ? local : liked;
  };
  const fill = (kind: 'foliage' | 'rock', ids: readonly SceneryId[], min: number, max: number, have: number) => {
    const total = ex.tiles.length;
    let units = Math.max(1, Math.ceil(total * (min + (max - min) * 0.2))) - have;
    const most = Math.floor(total * max) - have;
    if (units > most) units = Math.max(0, most);
    const kinds = kin(ids, kind);
    const small = kinds.filter((s) => coverUnits(s.id) === 1);
    const large = kinds.filter((s) => coverUnits(s.id) > 1 && area(s) * 12 <= total);
    if (small.length === 0) return;
    if (total >= 36 && units >= 3 && large.length > 0) {
      const pick = large[Math.floor(r() * large.length)];
      if (coverUnits(pick.id) <= units && place(pick.id, true)) units -= coverUnits(pick.id);
    }
    // The animals' favourite makes up half of it, its relatives the rest
    for (let i = 0; units > 0 && i < 40; i++, units--) {
      const favourite = small.find((s) => s.id === ids[Math.floor(i / 2) % ids.length]) ?? small[0];
      const id = i % 2 === 0 ? favourite.id : small[Math.floor(r() * small.length)].id;
      if (!place(id, false)) break;
    }
  };
  // Those that fly want perches, somewhere to nest and something to come down for
  if (ex.isAviary && cfg.requiresAviary) {
    const large = cfg.minSpacePerAnimal >= 7;
    const wanted: SceneryId[] = large ? ['roost_cliff', 'giant_nest', 'perch_tree', 'perch_tree'] : ['perch_tree', 'nest_box', 'rope_perches', 'perch_tree'];
    const most = Math.max(2, Math.min(wanted.length, Math.floor(ex.tiles.length / 16)));
    for (const id of wanted.slice(0, Math.max(0, most - ex.perches.length))) if (area(SCENERY_CATALOG[id]) * 9 <= ex.tiles.length) place(id, false);
    if (!ex.perks.feeder) place('seed_feeder', false);
    if (!ex.perks.drinker) place('bird_bath', false);
  }
  fill('foliage', inTurn((a) => a.preferredFoliage), raw.foliageCoverage.min, raw.foliageCoverage.max, ex.foliageCount);
  fill('rock', inTurn((a) => a.preferredRocks), raw.rockCoverage.min, raw.rockCoverage.max, ex.rockCount);
  if (ex.toyCount === 0 && !(ex.isAviary && cfg.requiresAviary)) {
    const themed = inKeeping('toy').filter((s) => area(s) <= 4 && area(s) * 9 <= ex.tiles.length);
    [...themed.sort((a, b) => a.cost - b.cost).map((s) => s.id), 'enrichment_ball'].some((id) => place(id, false));
  }
  if (!ex.perks.drinker && !plan.items.some((i) => i.sceneryId === 'bird_bath') && ![...ground.values()].includes('fresh_water')) place('water_trough', false);
  return plan;
}
