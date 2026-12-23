import { PATH_MAP } from '../data/paths';
import { TERRAIN_MAP } from '../data/terrain';
import type { BrushSize, ElevationAction } from '../types/game';
import type { CardinalEdge, PathType, TerrainType, TileCoord, TileData } from '../types/grid';
import { placeFenceRect, setSymmetricFence } from './ExhibitManager';
import { MAX_ELEVATION } from './IsoMath';

export type MapLayoutType = 'freeform' | 'small_zoo' | 'small_dino_zoo' | 'beach_resort_zoo';

export interface MutationResult {
  changed: boolean;
  cost: number;
  tilesModified: number;
  blockedReason?: string;
}

function hashVariant(x: number, y: number): number {
  const n = Math.imul(x * 374761393 + y * 668265263, 1274126177);
  return ((n ^ (n >>> 16)) >>> 0) % 4;
}

export class TileMap {
  width: number;
  height: number;
  entranceCenter: TileCoord;
  fountainCenter: TileCoord | null;
  private tiles: TileData[];

  constructor(width = 60, height = 60, layout: MapLayoutType = 'freeform') {
    this.width = width;
    this.height = height;
    this.entranceCenter = { x: Math.floor(width / 2), y: height - 3 };
    this.fountainCenter = null;
    this.tiles = new Array<TileData>(width * height);
    this.resetLayout(width, height, layout);
  }

  private index(x: number, y: number): number {
    return y * this.width + x;
  }

  inBounds(x: number, y: number): boolean {
    return x >= 0 && x < this.width && y >= 0 && y < this.height;
  }

  getTile(x: number, y: number): TileData | null {
    if (!this.inBounds(x, y)) return null;
    return this.tiles[this.index(x, y)];
  }

  getAllTiles(): readonly TileData[] {
    return this.tiles;
  }

  restoreFromCompactTiles(
    width: number,
    height: number,
    entranceCenter: TileCoord,
    records: readonly {
      t: TerrainType;
      el?: number;
      p?: PathType;
      wd?: number;
      en?: boolean;
      lk?: boolean;
      n?: TileData['edges']['n'];
      e?: TileData['edges']['e'];
      s?: TileData['edges']['s'];
      w?: TileData['edges']['w'];
    }[],
  ): void {
    this.width = width;
    this.height = height;
    this.entranceCenter = { ...entranceCenter };
    this.fountainCenter = { x: entranceCenter.x, y: Math.max(4, entranceCenter.y - 11) };
    this.tiles = new Array<TileData>(width * height);

    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const idx = y * width + x;
        const rec = records[idx];
        this.tiles[idx] = {
          x,
          y,
          terrain: rec?.t ?? 'grass',
          elevation: rec?.el ?? 0,
          path: rec?.p ?? null,
          waterDepth: rec?.wd ?? 0,
          edges: {
            n: rec?.n ? { ...rec.n } : null,
            e: rec?.e ? { ...rec.e } : null,
            s: rec?.s ? { ...rec.s } : null,
            w: rec?.w ? { ...rec.w } : null,
          },
          exhibitId: null,
          isEntrance: Boolean(rec?.en),
          isLocked: Boolean(rec?.lk),
          variant: hashVariant(x, y),
        };
      }
    }
  }

  /**
   * Initializes classic layouts for Small Zoo (40x40), Small Dinosaur Zoo (50x50),
   * Beach Resort Zoo (60x60), and Freeform Sandbox (60x60).
   */
  resetLayout(width: number, height: number, layout: MapLayoutType): void {
    this.width = width;
    this.height = height;
    this.entranceCenter = { x: Math.floor(width / 2), y: height - 3 };
    this.tiles = new Array<TileData>(width * height);

    const baseTerrain: TerrainType = layout === 'beach_resort_zoo' ? 'sand' : 'grass';

    for (let y = 0; y < this.height; y++) {
      for (let x = 0; x < this.width; x++) {
        this.tiles[this.index(x, y)] = {
          x,
          y,
          terrain: baseTerrain,
          elevation: 0,
          path: null,
          waterDepth: 0,
          edges: { n: null, e: null, s: null, w: null },
          exhibitId: null,
          isEntrance: false,
          isLocked: false,
          variant: hashVariant(x, y),
        };
      }
    }

    const ex = this.entranceCenter.x;
    const ey = this.entranceCenter.y;

    // Concrete entry apron & locked Zoo Entrance gatehouse (3 tiles wide)
    for (let dy = -1; dy <= 2; dy++) {
      for (let dx = -3; dx <= 3; dx++) {
        const t = this.getTile(ex + dx, ey + dy);
        if (!t) continue;
        if (dy >= 0) {
          t.terrain = 'concrete';
          t.isLocked = true;
        }
        if (Math.abs(dx) <= 1 && dy === 0) {
          t.isEntrance = true;
          t.path = 'cobble_path';
        }
      }
    }

    // Wide seamless 2003 sandstone concourse promenade leading straight to the central Park Fountain
    const promenadeLen = layout === 'small_zoo' ? 8 : 10;
    for (let step = 1; step <= promenadeLen; step++) {
      for (let dx = -1; dx <= 1; dx++) {
        const t = this.getTile(ex + dx, ey - step);
        if (!t) continue;
        t.path = 'cobble_path';
      }
    }

    const plazaY = ey - promenadeLen - 2;
    this.fountainCenter = { x: ex, y: plazaY };
    for (let dy = -2; dy <= 2; dy++) {
      for (let dx = -2; dx <= 2; dx++) {
        if (Math.abs(dx) === 2 && Math.abs(dy) === 2) continue;
        const t = this.getTile(ex + dx, plazaY + dy);
        if (t) {
          t.path = 'cobble_path';
          if (dx === 0 && dy === 0) t.isLocked = true;
        }
      }
    }

    if (layout === 'small_zoo') {
      // Wide 2-tile classic sandstone feeder boulevards branching east & west (photo-2.png style)
      for (let dx = 3; dx <= 10; dx++) {
        for (const dy of [0, 1]) {
          const rightTile = this.getTile(ex + dx, plazaY + dy);
          const leftTile = this.getTile(ex - dx, plazaY + dy);
          if (rightTile) rightTile.path = 'cobble_path';
          if (leftTile) leftTile.path = 'cobble_path';
        }
      }
      return;
    }

    if (layout === 'small_dino_zoo') {
      // Pre-forested prehistoric biome patches (Coniferous + Rainforest)
      for (let y = 2; y < this.height - 6; y++) {
        for (let x = 2; x < this.width - 2; x++) {
          const t = this.getTile(x, y);
          if (!t || t.isLocked || t.path) continue;
          const wave = Math.sin(x * 0.28) + Math.cos(y * 0.24);
          if (wave > 0.55) {
            t.terrain = 'rainforest';
          } else if (wave < -0.45) {
            t.terrain = 'coniferous';
          } else if (y < 14) {
            t.terrain = 'deciduous';
          }
        }
      }

      // Feeder paths around the pre-built electrified starter enclosure
      for (let dx = 3; dx <= 10; dx++) {
        const rightTile = this.getTile(ex + dx, plazaY);
        const leftTile = this.getTile(ex - dx, plazaY);
        if (rightTile) rightTile.path = 'dirt_path';
        if (leftTile) leftTile.path = 'dirt_path';
      }

      // 1 pre-built empty Electrified Reinforced Enclosure (6x6) beside the promenade!
      const encX1 = ex + 3;
      const encY1 = plazaY - 7;
      const encX2 = ex + 8;
      const encY2 = plazaY - 2;
      for (let y = encY1; y <= encY2; y++) {
        for (let x = encX1; x <= encX2; x++) {
          const t = this.getTile(x, y);
          if (!t) continue;
          if (x === encX2 && y <= encY1 + 2) {
            t.terrain = 'fresh_water';
          } else if (x <= encX1 + 2) {
            t.terrain = 'rainforest';
          } else {
            t.terrain = 'coniferous';
          }
        }
      }
      placeFenceRect(this, encX1, encY1, encX2, encY2, 'electric_reinforced');
      return;
    }

    if (layout === 'beach_resort_zoo') {
      // Coastal resort: sunlit sandy beach with ocean saltwater cove along north/east edges
      for (let y = 0; y < this.height; y++) {
        for (let x = 0; x < this.width; x++) {
          const t = this.getTile(x, y);
          if (!t || t.isLocked || t.path) continue;
          const shoreDist = y + (this.width - 1 - x) * 0.35 + Math.sin(x * 0.22) * 2.5;
          if (shoreDist < 15) {
            t.terrain = 'salt_water';
            t.waterDepth = shoreDist < 9 ? 5 : 3;
          } else if (shoreDist < 25) {
            t.terrain = 'sand';
          } else if (y > this.height - 20 && x < ex - 6) {
            t.terrain = 'grass';
          }
        }
      }

      // Wide boardwalk promenade branching east & west for Marine Tanks & Show Grandstands
      for (let dx = 3; dx <= 14; dx++) {
        const rightTile = this.getTile(ex + dx, plazaY);
        const leftTile = this.getTile(ex - dx, plazaY);
        if (rightTile && !TERRAIN_MAP[rightTile.terrain].isWater) rightTile.path = 'cobble_path';
        if (leftTile && !TERRAIN_MAP[leftTile.terrain].isWater) leftTile.path = 'cobble_path';
      }
      return;
    }

    // Scenic freshwater pond & savannah hill for Freeform Sandbox
    const pondCx = ex + 9;
    const pondCy = ey - 12;
    for (let dy = -4; dy <= 4; dy++) {
      for (let dx = -5; dx <= 5; dx++) {
        const dist = (dx * dx) / 18 + (dy * dy) / 11;
        const t = this.getTile(pondCx + dx, pondCy + dy);
        if (!t || t.isLocked || t.path) continue;
        if (dist <= 0.65) {
          t.terrain = 'fresh_water';
        } else if (dist <= 1.05) {
          t.terrain = 'sand';
        }
      }
    }

    const hillCx = ex - 10;
    const hillCy = ey - 14;
    for (let dy = -4; dy <= 4; dy++) {
      for (let dx = -4; dx <= 4; dx++) {
        const dist = Math.hypot(dx, dy);
        const t = this.getTile(hillCx + dx, hillCy + dy);
        if (!t || t.isLocked || t.path) continue;
        if (dist <= 1.8) {
          t.elevation = 2;
          t.terrain = 'savannah';
        } else if (dist <= 3.3) {
          t.elevation = 1;
          t.terrain = 'savannah';
        }
      }
    }
  }

  getBrushCoords(cx: number, cy: number, brushSize: BrushSize): TileCoord[] {
    const coords: TileCoord[] = [];
    const halfLow = Math.floor((brushSize - 1) / 2);
    const halfHigh = Math.ceil((brushSize - 1) / 2);
    for (let dy = -halfLow; dy <= halfHigh; dy++) {
      for (let dx = -halfLow; dx <= halfHigh; dx++) {
        const x = cx + dx;
        const y = cy + dy;
        if (this.inBounds(x, y)) {
          coords.push({ x, y });
        }
      }
    }
    return coords;
  }

  estimateTerrainCost(
    cx: number,
    cy: number,
    terrain: TerrainType,
    brushSize: BrushSize,
  ): { cost: number; count: number } {
    const cfg = TERRAIN_MAP[terrain];
    let count = 0;
    for (const c of this.getBrushCoords(cx, cy, brushSize)) {
      const tile = this.getTile(c.x, c.y);
      if (!tile || tile.isLocked) continue;
      if (tile.terrain !== terrain) {
        count++;
      }
    }
    return { cost: count * cfg.cost, count };
  }

  paintTerrain(
    cx: number,
    cy: number,
    terrain: TerrainType,
    brushSize: BrushSize,
  ): MutationResult {
    const cfg = TERRAIN_MAP[terrain];
    let tilesModified = 0;
    for (const c of this.getBrushCoords(cx, cy, brushSize)) {
      const tile = this.getTile(c.x, c.y);
      if (!tile || tile.isLocked) continue;
      if (tile.terrain === terrain) continue;
      tile.terrain = terrain;
      if (cfg.isWater) {
        if (tile.path) tile.path = null;
        if (tile.waterDepth === 0) tile.waterDepth = terrain === 'salt_water' ? 4 : 2;
      } else {
        tile.waterDepth = 0;
      }
      tilesModified++;
    }
    return {
      changed: tilesModified > 0,
      cost: tilesModified * cfg.cost,
      tilesModified,
    };
  }

  placePath(x: number, y: number, pathType: PathType): MutationResult {
    const tile = this.getTile(x, y);
    if (!tile) return { changed: false, cost: 0, tilesModified: 0 };
    if (tile.isLocked) {
      return {
        changed: false,
        cost: 0,
        tilesModified: 0,
        blockedReason: 'Entrance plaza tiles cannot be modified.',
      };
    }
    if (TERRAIN_MAP[tile.terrain].isWater) {
      return {
        changed: false,
        cost: 0,
        tilesModified: 0,
        blockedReason: 'Cannot place paths directly on water.',
      };
    }
    if (tile.path === pathType) {
      return { changed: false, cost: 0, tilesModified: 0 };
    }
    tile.path = pathType;
    return {
      changed: true,
      cost: PATH_MAP[pathType].cost,
      tilesModified: 1,
    };
  }

  sculptElevation(
    cx: number,
    cy: number,
    action: ElevationAction,
    brushSize: BrushSize,
    flattenTarget = 0,
  ): MutationResult {
    let tilesModified = 0;
    const costPerTile = 15;
    for (const c of this.getBrushCoords(cx, cy, brushSize)) {
      const tile = this.getTile(c.x, c.y);
      if (!tile || tile.isLocked) continue;
      const prev = tile.elevation;
      let next = prev;
      if (action === 'raise') {
        next = Math.min(MAX_ELEVATION, prev + 1);
      } else if (action === 'lower') {
        next = Math.max(0, prev - 1);
      } else {
        next = Math.max(0, Math.min(MAX_ELEVATION, flattenTarget));
      }
      if (next !== prev) {
        tile.elevation = next;
        tilesModified++;
      }
    }
    return {
      changed: tilesModified > 0,
      cost: tilesModified * costPerTile,
      tilesModified,
    };
  }

  bulldoze(cx: number, cy: number, brushSize: BrushSize): MutationResult {
    let tilesModified = 0;
    const costPerTile = 5;
    const edges: CardinalEdge[] = ['n', 'e', 's', 'w'];

    for (const c of this.getBrushCoords(cx, cy, brushSize)) {
      const tile = this.getTile(c.x, c.y);
      if (!tile || tile.isLocked) continue;
      let didModify = false;

      for (const edge of edges) {
        if (tile.edges[edge]) {
          setSymmetricFence(this, c.x, c.y, edge, null);
          didModify = true;
        }
      }

      if (tile.path !== null) {
        tile.path = null;
        didModify = true;
      } else if (!didModify && (tile.terrain !== 'grass' || tile.elevation !== 0)) {
        tile.terrain = 'grass';
        tile.elevation = 0;
        tile.waterDepth = 0;
        didModify = true;
      }

      if (didModify) tilesModified++;
    }

    return {
      changed: tilesModified > 0,
      cost: tilesModified * costPerTile,
      tilesModified,
    };
  }
}
