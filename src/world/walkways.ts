import { TERRAIN_MAP } from '../data/terrain';
import type { TileMap } from '../engine/TileMap';
import type { ExhibitInfo, PlacedBuilding } from '../types/entities';
import type { CardinalEdge, TileCoord } from '../types/grid';
import { plotOf, plotTiles } from './footprints';

export interface Spot {
  x: number;
  y: number;
}

/** Keepers may use gates. Workers do when nothing else helps. Guides never go into an enclosure. */
export type Walker = 'keeper' | 'worker' | 'guide';

const SIDES: readonly { edge: CardinalEdge; back: CardinalEdge; dx: number; dy: number }[] = [
  { edge: 'n', back: 's', dx: 0, dy: -1 },
  { edge: 'e', back: 'w', dx: 1, dy: 0 },
  { edge: 's', back: 'n', dx: 0, dy: 1 },
  { edge: 'w', back: 'e', dx: -1, dy: 0 },
];

/** For each side, the corners that two tiles share there: this tile's and the other's, twice. */
const SHARED = [[0, 3, 1, 2], [1, 0, 2, 3], [3, 0, 2, 1], [0, 1, 3, 2]] as const;

const PATH = 0;
const GROUND = 1;
/** Water, buildings and big items: walked round when there is a way round. */
const AWKWARD = 2;
/** The inside of a tank. */
const SHUT = 3;

/** What people on foot can and can't cross, worked out once whenever fences or exhibits change. */
export class Walkways {
  readonly width: number;
  readonly height: number;
  private readonly kind: Uint8Array;
  /** Per tile, a bit for every side with a fence on it, and another for every side with a gate. */
  private readonly walls: Uint8Array;
  private readonly gates: Uint8Array;
  /** Number of the exhibit a tile is in, 0 outside. */
  private readonly pen: Int16Array;
  private readonly steep: Uint8Array;
  private readonly best: Float32Array;
  private readonly came: Int32Array;
  /** Path tiles that an exhibit can be seen from. */
  readonly views = new Map<string, TileCoord[]>();

  constructor(map: TileMap, exhibits: readonly ExhibitInfo[], buildings: readonly PlacedBuilding[]) {
    const { width, height } = map;
    this.width = width;
    this.height = height;
    const n = width * height;
    this.kind = new Uint8Array(n);
    this.walls = new Uint8Array(n);
    this.gates = new Uint8Array(n);
    this.pen = new Int16Array(n);
    this.steep = new Uint8Array(n);
    this.best = new Float32Array(n);
    this.came = new Int32Array(n);
    const penOf = new Map(exhibits.map((e, i) => [e.id, i + 1]));
    const tiles = map.getAllTiles();
    for (let i = 0; i < n; i++) {
      const t = tiles[i];
      this.kind[i] = t.tankLevel > 0 ? SHUT : t.path ? PATH : TERRAIN_MAP[t.terrain].isWater ? AWKWARD : GROUND;
      this.pen[i] = t.exhibitId ? (penOf.get(t.exhibitId) ?? 0) : 0;
      const { edges, corners: a } = t;
      for (let bit = 0; bit < 4; bit++) {
        const side = SIDES[bit];
        const inside = bit === 0 ? t.y > 0 : bit === 1 ? t.x < width - 1 : bit === 2 ? t.y < height - 1 : t.x > 0;
        const other = inside ? tiles[i + side.dx + side.dy * width] : null;
        const seg = edges[side.edge] ?? other?.edges[side.back];
        if (seg) {
          if (seg.isGate) this.gates[i] |= 1 << bit;
          else this.walls[i] |= 1 << bit;
        }
        if (!other) continue;
        const b = other.corners;
        const [p, q, r, u] = SHARED[bit];
        if (Math.abs(a[p] - b[q]) > 1 || Math.abs(a[r] - b[u]) > 1) this.steep[i] |= 1 << bit;
      }
    }
    for (const b of buildings) for (const t of plotTiles(plotOf(b))) this.awkward(t.x, t.y);
    for (const e of exhibits) {
      for (const key of e.solid) {
        const [x, y] = key.split(',').map(Number);
        this.awkward(x, y);
      }
      this.views.set(e.id, this.lookouts(e));
    }
  }

  private awkward(x: number, y: number): void {
    const i = this.at(x, y);
    if (i >= 0 && this.kind[i] === GROUND) this.kind[i] = AWKWARD;
  }

  private at(x: number, y: number): number {
    return x < 0 || y < 0 || x >= this.width || y >= this.height ? -1 : y * this.width + x;
  }

  /** Paths close enough to an exhibit to see into it: the nearest ring of them that there is. */
  private lookouts(e: ExhibitInfo): TileCoord[] {
    for (const reach of [1, 2, 3, 4]) {
      const found = new Map<number, TileCoord>();
      for (const c of e.tiles) {
        for (let dy = -reach; dy <= reach; dy++) {
          for (let dx = -reach; dx <= reach; dx++) {
            const i = this.at(c.x + dx, c.y + dy);
            if (i >= 0 && this.kind[i] === PATH && this.pen[i] === 0) found.set(i, { x: c.x + dx, y: c.y + dy });
          }
        }
      }
      if (found.size === 0) continue;
      // Spread over the whole side, but no more than a handful
      const all = [...found.values()];
      const step = Math.max(1, all.length / 10);
      return Array.from({ length: Math.min(10, all.length) }, (_, k) => all[Math.floor(k * step)]);
    }
    return [];
  }

  /** Whether somebody on a path can step from one tile to the next one. */
  canStep(x: number, y: number, nx: number, ny: number): boolean {
    const i = this.at(x, y);
    const bit = SIDES.findIndex((s) => s.dx === nx - x && s.dy === ny - y);
    return i >= 0 && bit >= 0 && ((this.walls[i] | this.gates[i]) & (1 << bit)) === 0;
  }

  penAt(x: number, y: number): number {
    const i = this.at(Math.floor(x), Math.floor(y));
    return i < 0 ? 0 : this.pen[i];
  }

  /** The nearest dry tile that belongs to no exhibit. */
  outside(x: number, y: number): Spot | null {
    const cx = Math.floor(x);
    const cy = Math.floor(y);
    for (let r = 1; r < Math.max(this.width, this.height); r++) {
      let best: Spot | null = null;
      let near = Infinity;
      for (let dy = -r; dy <= r; dy++) {
        for (let dx = -r; dx <= r; dx++) {
          if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
          const i = this.at(cx + dx, cy + dy);
          if (i < 0 || this.pen[i] !== 0 || this.kind[i] > GROUND) continue;
          const d = Math.hypot(dx, dy);
          if (d < near) {
            near = d;
            best = { x: cx + dx + 0.5, y: cy + dy + 0.5 };
          }
        }
      }
      if (best) return best;
    }
    return null;
  }

  private weight(i: number, who: Walker): number {
    if (this.kind[i] === PATH) return 1;
    if (this.kind[i] === GROUND) return who === 'guide' ? 3.5 : 1.45;
    return 9;
  }

  /**
   * The way on foot between two points, as the corners to walk to. Ends as near as one can get when there is no way.
   */
  route(from: Spot, to: Spot, who: Walker): { points: Spot[]; tiles: TileCoord[]; reached: boolean } {
    const { width } = this;
    const sx = Math.floor(from.x);
    const sy = Math.floor(from.y);
    const tx = Math.floor(to.x);
    const ty = Math.floor(to.y);
    const start = this.at(sx, sy);
    const goal = this.at(tx, ty);
    if (start < 0 || goal < 0) return { points: [], tiles: [], reached: false };
    if (start === goal) return { points: [{ x: to.x, y: to.y }], tiles: [], reached: true };

    const home = this.pen[start];
    const { best, came } = this;
    best.fill(Infinity);
    came.fill(-1);
    const heap = new Heap();
    best[start] = 0;
    heap.push(start, 0);
    let closest = start;
    let gap = Math.hypot(tx - sx, ty - sy);
    while (heap.size > 0) {
      const i = heap.pop();
      if (i === goal) break;
      const x = i % width;
      const y = (i - x) / width;
      const d = Math.hypot(tx - x, ty - y);
      if (d < gap) {
        gap = d;
        closest = i;
      }
      for (let bit = 0; bit < 4; bit++) {
        const s = SIDES[bit];
        const j = this.at(x + s.dx, y + s.dy);
        if (j < 0 || this.kind[j] === SHUT || (this.walls[i] & (1 << bit)) !== 0) continue;
        let cost = this.weight(j, who);
        if (who === 'guide') {
          // Somebody who was put down inside may leave, and that is all
          if (this.pen[j] !== 0 && this.pen[j] !== home) continue;
          if (home !== 0 && this.pen[i] === 0 && this.pen[j] === home) continue;
        } else if (who === 'worker' && this.pen[j] !== 0 && this.pen[i] === 0) cost += 30;
        if ((this.gates[i] & (1 << bit)) !== 0) cost += 1;
        if ((this.steep[i] & (1 << bit)) !== 0) cost += 12;
        const total = best[i] + cost;
        if (total >= best[j] - 1e-4) continue;
        best[j] = total;
        came[j] = i;
        heap.push(j, total + Math.abs(tx - x - s.dx) + Math.abs(ty - y - s.dy));
      }
    }
    const reached = best[goal] < Infinity;
    const end = reached ? goal : closest;
    const order: number[] = [];
    for (let i = end; i >= 0; i = came[i]) order.push(i);
    order.reverse();
    const tiles = order.slice(1).map((i) => ({ x: i % width, y: Math.floor(i / width) }));
    return { points: this.corners(from, reached ? to : null, order), tiles, reached };
  }

  /** Cuts corners where the ground allows, but always goes squarely through the middle of a gate. */
  private corners(from: Spot, to: Spot | null, order: readonly number[]): Spot[] {
    const { width } = this;
    const mid = (i: number): Spot => ({ x: (i % width) + 0.5, y: Math.floor(i / width) + 0.5 });
    const out: Spot[] = [];
    let leg: Spot[] = [from];
    const flush = () => {
      let k = 0;
      while (k < leg.length - 1) {
        let far = k + 1;
        for (let m = Math.min(leg.length - 1, k + 24); m > k + 1; m--) {
          if (this.isClear(leg[k], leg[m])) {
            far = m;
            break;
          }
        }
        out.push(leg[far]);
        k = far;
      }
    };
    for (let k = 1; k < order.length; k++) {
      const a = order[k - 1];
      const b = order[k];
      const dx = (b % width) - (a % width);
      const dy = Math.floor(b / width) - Math.floor(a / width);
      const bit = SIDES.findIndex((s) => s.dx === dx && s.dy === dy);
      if ((this.gates[a] & (1 << bit)) !== 0) {
        const m = mid(a);
        leg.push(m);
        flush();
        out.push({ x: m.x + dx / 2, y: m.y + dy / 2 });
        out.push(mid(b));
        leg = [mid(b)];
      } else leg.push(mid(b));
    }
    if (to) {
      // The last tile is the goal's own: go to the goal instead of its middle
      if (leg.length > 1) leg[leg.length - 1] = to;
      else leg.push(to);
    }
    flush();
    return out;
  }

  /** Whether a straight line meets no fence, and no worse ground than where it starts and ends. */
  private isClear(a: Spot, b: Spot): boolean {
    let x = Math.floor(a.x);
    let y = Math.floor(a.y);
    const limit = Math.max(this.kind[this.at(x, y)], this.kind[this.at(Math.floor(b.x), Math.floor(b.y))]);
    const n = Math.ceil(Math.hypot(b.x - a.x, b.y - a.y) / 0.08);
    for (let k = 1; k <= n; k++) {
      const nx = Math.floor(a.x + ((b.x - a.x) * k) / n);
      const ny = Math.floor(a.y + ((b.y - a.y) * k) / n);
      if (nx === x && ny === y) continue;
      if (nx !== x && ny !== y) return false;
      const i = this.at(x, y);
      const bit = SIDES.findIndex((s) => s.dx === nx - x && s.dy === ny - y);
      if (((this.walls[i] | this.gates[i] | this.steep[i]) & (1 << bit)) !== 0) return false;
      if (this.kind[this.at(nx, ny)] > limit) return false;
      x = nx;
      y = ny;
    }
    return true;
  }
}

/** Smallest first. */
class Heap {
  private readonly ids: number[] = [];
  private readonly keys: number[] = [];

  get size(): number {
    return this.ids.length;
  }

  push(id: number, key: number): void {
    const { ids, keys } = this;
    let i = ids.length;
    ids.push(id);
    keys.push(key);
    while (i > 0) {
      const up = (i - 1) >> 1;
      if (keys[up] <= key) break;
      ids[i] = ids[up];
      keys[i] = keys[up];
      i = up;
    }
    ids[i] = id;
    keys[i] = key;
  }

  pop(): number {
    const { ids, keys } = this;
    const top = ids[0];
    const id = ids.pop()!;
    const key = keys.pop()!;
    const n = ids.length;
    if (n > 0) {
      let i = 0;
      for (;;) {
        let c = 2 * i + 1;
        if (c >= n) break;
        if (c + 1 < n && keys[c + 1] < keys[c]) c++;
        if (keys[c] >= key) break;
        ids[i] = ids[c];
        keys[i] = keys[c];
        i = c;
      }
      ids[i] = id;
      keys[i] = key;
    }
    return top;
  }
}

/** Changes whenever anything does that matters to people on foot. */
export function groundSignature(map: TileMap, exhibits: readonly ExhibitInfo[], buildings: readonly PlacedBuilding[]): number {
  let h = (map.width * 7919 + map.heightVersion) | 0;
  const tiles = map.getAllTiles();
  for (let i = 0; i < tiles.length; i++) {
    const t = tiles[i];
    const e = t.edges;
    const bits =
      (t.path ? 1 : 0) + (t.tankLevel > 0 ? 2 : 0) + (t.waterDepth > 0 ? 4 : 0) + (t.exhibitId ? 8 : 0) +
      (e.n ? (e.n.isGate ? 32 : 16) : 0) + (e.e ? (e.e.isGate ? 128 : 64) : 0) + (e.s ? (e.s.isGate ? 512 : 256) : 0) + (e.w ? (e.w.isGate ? 2048 : 1024) : 0);
    if (bits !== 0) h = Math.imul(h ^ (bits + i * 4099), 16777619);
  }
  for (const b of buildings) h = Math.imul(h ^ (b.x * 263 + b.y * 65537), 2246822519);
  for (const x of exhibits) h = Math.imul(h ^ (x.tiles.length * 31 + x.solid.size * 1009 + x.tiles[0].x + x.tiles[0].y * 257), 16777619);
  return h;
}

/** The tile in front of an exhibit's gate, where staff wait without going in. */
export function gateFront(map: TileMap, ex: ExhibitInfo): Spot | null {
  if (!ex.gateCoord) return null;
  const t = map.getTile(ex.gateCoord.x, ex.gateCoord.y);
  const s = SIDES.find((side) => t?.edges[side.edge]?.isGate);
  return s ? { x: ex.gateCoord.x + s.dx + 0.5, y: ex.gateCoord.y + s.dy + 0.5 } : null;
}
