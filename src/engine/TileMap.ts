import { PATH_MAP } from '../data/paths';
import { TERRAIN_MAP } from '../data/terrain';
import type { BiomeTemplate, BrushSize, ElevationAction } from '../types/game';
import type { CardinalEdge, Corners, PathType, TerrainType, TileCoord, TileData } from '../types/grid';
import { placeFenceRect, setSymmetricFence } from './ExhibitManager';
import { MAX_ELEVATION, MIN_ELEVATION } from './IsoMath';

export type MapLayoutType =
  | 'freeform'
  | 'small_zoo'
  | 'small_dino_zoo'
  | 'beach_resort_zoo'
  | BiomeTemplate;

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

export const EXTERIOR_BORDER = 2;

export class TileMap {
  width: number;
  height: number;
  entranceCenter: TileCoord;
  fountainCenter: TileCoord | null;
  private tiles: TileData[];

  constructor(width = 60, height = 60, layout: MapLayoutType = 'freeform') {
    this.width = width;
    this.height = height;
    this.entranceCenter = { x: Math.floor(width / 2), y: height - EXTERIOR_BORDER - 1 };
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

  inPlayableBounds(x: number, y: number): boolean {
    return (
      x >= EXTERIOR_BORDER &&
      x < this.width - EXTERIOR_BORDER &&
      y >= EXTERIOR_BORDER &&
      y < this.height - EXTERIOR_BORDER
    );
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
      c?: Corners;
      p?: PathType;
      wd?: number;
      en?: boolean;
      lk?: boolean;
      ex?: boolean;
      n?: TileData['edges']['n'];
      e?: TileData['edges']['e'];
      s?: TileData['edges']['s'];
      w?: TileData['edges']['w'];
    }[],
    hasCorners = true,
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
          corners: rec?.c ? [...rec.c] : [rec?.el ?? 0, rec?.el ?? 0, rec?.el ?? 0, rec?.el ?? 0],
          elevation: rec?.c ? (rec.c[0] + rec.c[1] + rec.c[2] + rec.c[3]) / 4 : rec?.el ?? 0,
          path: rec?.p ?? null,
          waterDepth: rec?.wd ?? 0,
          edges: {
            n: rec?.n ? { ...rec.n } : null,
            e: rec?.e ? { ...rec.e } : null,
            s: rec?.s ? { ...rec.s } : null,
            w: rec?.w ? { ...rec.w } : null,
          },
          exhibitId: null,
          tankLevel: 0,
          isEntrance: Boolean(rec?.en),
          isLocked: Boolean(rec?.lk),
          isExterior: Boolean(rec?.ex),
          variant: hashVariant(x, y),
        };
      }
    }
    this.heightVersion++;
    if (!hasCorners) this.smoothSteps();
  }

  /**
   * Surrounds the playable zoo interior with a classic concrete/stone Zoo Perimeter Wall,
   * leaving a 3-tile opening at the Zoo Entrance Gatehouse.
   */
  private buildZooPerimeterWall(): void {
    const minX = EXTERIOR_BORDER;
    const maxX = this.width - EXTERIOR_BORDER - 1;
    const minY = EXTERIOR_BORDER;
    const maxY = this.height - EXTERIOR_BORDER - 1;
    const ex = this.entranceCenter.x;

    const wallSeg = {
      fenceId: 'concrete_wall',
      health: 100,
      isPerimeterWall: true,
    } as const;

    for (let x = minX; x <= maxX; x++) {
      setSymmetricFence(this, x, minY, 'n', { ...wallSeg });
      // Leave 3-tile archway opening at the Zoo Entrance
      if (Math.abs(x - ex) > 1) {
        setSymmetricFence(this, x, maxY, 's', { ...wallSeg });
      }
    }
    for (let y = minY; y <= maxY; y++) {
      setSymmetricFence(this, minX, y, 'w', { ...wallSeg });
      setSymmetricFence(this, maxX, y, 'e', { ...wallSeg });
    }
  }

  /**
   * Initializes classic layouts for Scenarios (Small Zoo, Small Dinosaur Zoo, Beach Resort Zoo)
   * and Freeform Biome Templates (Grassy Plains, Savannah Flats, Coastal Beach, Prehistoric Valley, Arctic Tundra).
   */
  resetLayout(width: number, height: number, layout: MapLayoutType): void {
    this.buildLayout(width, height, layout);
    this.smoothSteps();
  }

  private buildLayout(width: number, height: number, layout: MapLayoutType): void {
    this.width = width;
    this.height = height;
    this.entranceCenter = { x: Math.floor(width / 2), y: height - EXTERIOR_BORDER - 1 };
    this.tiles = new Array<TileData>(width * height);

    const baseTerrain: TerrainType =
      layout === 'beach_resort_zoo' || layout === 'coastal_beach'
        ? 'sand'
        : layout === 'savannah_flats'
          ? 'savannah'
          : layout === 'arctic_tundra'
            ? 'snow'
            : layout === 'prehistoric_valley'
              ? 'coniferous'
              : 'grass';

    const exteriorTerrain: TerrainType =
      layout === 'beach_resort_zoo' || layout === 'coastal_beach'
        ? 'sand'
        : layout === 'savannah_flats'
          ? 'savannah'
          : layout === 'arctic_tundra'
            ? 'snow'
            : layout === 'prehistoric_valley' || layout === 'small_dino_zoo'
              ? 'coniferous'
              : 'grass';

    for (let y = 0; y < this.height; y++) {
      for (let x = 0; x < this.width; x++) {
        const isExterior = !this.inPlayableBounds(x, y);
        this.tiles[this.index(x, y)] = {
          x,
          y,
          terrain: isExterior ? exteriorTerrain : baseTerrain,
          corners: [0, 0, 0, 0],
          elevation: 0,
          path: null,
          waterDepth: 0,
          edges: { n: null, e: null, s: null, w: null },
          exhibitId: null,
          tankLevel: 0,
          isEntrance: false,
          isLocked: isExterior,
          isExterior,
          variant: hashVariant(x, y),
        };
      }
    }

    const ex = this.entranceCenter.x;
    const ey = this.entranceCenter.y;

    // Classic concrete/stone Zoo Perimeter Wall enclosing the playable zoo grounds
    this.buildZooPerimeterWall();

    // Concrete entry apron, exterior arrival plaza & locked Zoo Entrance gatehouse (3 tiles wide)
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
        } else if (Math.abs(dx) <= 1 && dy > 0) {
          t.path = 'asphalt_path';
        }
      }
    }

    // Wide seamless 2003 sandstone concourse promenade leading straight to the central Park Fountain
    const promenadeLen = width <= 40 ? 8 : 10;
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

    if (layout === 'small_zoo' || layout === 'grassy_plains') {
      const wingLen = width >= 80 ? 14 : width >= 60 ? 12 : 10;
      for (let dx = 3; dx <= wingLen; dx++) {
        for (const dy of [0, 1]) {
          const rightTile = this.getTile(ex + dx, plazaY + dy);
          const leftTile = this.getTile(ex - dx, plazaY + dy);
          if (rightTile && !rightTile.isLocked) rightTile.path = 'cobble_path';
          if (leftTile && !leftTile.isLocked) leftTile.path = 'cobble_path';
        }
      }
      return;
    }

    if (layout === 'savannah_flats') {
      // Sun-baked Savannah & Dirt plains with a natural oasis watering hole
      for (let y = 2; y < this.height - 5; y++) {
        for (let x = 2; x < this.width - 2; x++) {
          const t = this.getTile(x, y);
          if (!t || t.isLocked || t.path) continue;
          const wave = Math.sin(x * 0.22 + y * 0.14) + Math.cos(y * 0.26);
          if (wave > 0.85) {
            t.terrain = 'dirt';
          }
        }
      }
      const oasisCx = ex + Math.round(this.width * 0.16);
      const oasisCy = Math.max(8, plazaY - 8);
      for (let dy = -5; dy <= 5; dy++) {
        for (let dx = -6; dx <= 6; dx++) {
          const dist = (dx * dx) / 26 + (dy * dy) / 16;
          const t = this.getTile(oasisCx + dx, oasisCy + dy);
          if (!t || t.isLocked || t.path) continue;
          if (dist <= 0.62) {
            t.terrain = 'fresh_water';
            t.waterDepth = 2;
          } else if (dist <= 1.05) {
            t.terrain = 'dirt';
          }
        }
      }
      for (let dx = 3; dx <= 11; dx++) {
        const rightTile = this.getTile(ex + dx, plazaY);
        const leftTile = this.getTile(ex - dx, plazaY);
        if (rightTile && !TERRAIN_MAP[rightTile.terrain].isWater) rightTile.path = 'dirt_path';
        if (leftTile && !TERRAIN_MAP[leftTile.terrain].isWater) leftTile.path = 'dirt_path';
      }
      return;
    }

    if (layout === 'arctic_tundra') {
      // Crisp snow expanse with glacial lakes, snowline pine pockets, and frost ridges
      for (let y = 2; y < this.height - 5; y++) {
        for (let x = 2; x < this.width - 2; x++) {
          const t = this.getTile(x, y);
          if (!t || t.isLocked || t.path) continue;
          const wave = Math.sin(x * 0.19) + Math.cos(y * 0.21);
          if (wave < -0.95 && y < plazaY - 6) {
            t.terrain = 'coniferous';
          } else if (y < Math.floor(this.height * 0.2) && wave > 0.5) {
            t.elevation = 1;
          }
        }
      }
      const lakeCx = ex - Math.round(this.width * 0.17);
      const lakeCy = Math.max(9, plazaY - 9);
      for (let dy = -4; dy <= 4; dy++) {
        for (let dx = -5; dx <= 5; dx++) {
          const dist = (dx * dx) / 20 + (dy * dy) / 14;
          const t = this.getTile(lakeCx + dx, lakeCy + dy);
          if (!t || t.isLocked || t.path) continue;
          if (dist <= 0.72) {
            t.terrain = 'fresh_water';
            t.waterDepth = 3;
          }
        }
      }
      for (let dx = 3; dx <= 11; dx++) {
        const rightTile = this.getTile(ex + dx, plazaY);
        const leftTile = this.getTile(ex - dx, plazaY);
        if (rightTile && !TERRAIN_MAP[rightTile.terrain].isWater) rightTile.path = 'cobble_path';
        if (leftTile && !TERRAIN_MAP[leftTile.terrain].isWater) leftTile.path = 'cobble_path';
      }
      return;
    }

    if (layout === 'prehistoric_valley') {
      // Dense Coniferous & Rainforest mix with a winding prehistoric stream, ready for Dinosaur Digs
      for (let y = 2; y < this.height - 5; y++) {
        for (let x = 2; x < this.width - 2; x++) {
          const t = this.getTile(x, y);
          if (!t || t.isLocked || t.path) continue;
          const wave = Math.sin(x * 0.24) + Math.cos(y * 0.22);
          if (wave > 0.35) {
            t.terrain = 'rainforest';
          } else if (wave < -0.75) {
            t.terrain = 'deciduous';
          } else {
            t.terrain = 'coniferous';
          }
          if (y < Math.floor(this.height * 0.16) && wave > 0.5) {
            t.elevation = 1;
          }
        }
      }
      // Winding freshwater stream across the northern valley
      const streamYBase = Math.max(8, Math.floor(this.height * 0.28));
      for (let x = 4; x < this.width - 4; x++) {
        const sy = Math.round(streamYBase + Math.sin(x * 0.25) * 2.5);
        for (const dy of [0, 1]) {
          const t = this.getTile(x, sy + dy);
          if (t && !t.isLocked && !t.path) {
            t.terrain = 'fresh_water';
            t.waterDepth = 2;
            t.elevation = 0;
          }
        }
      }
      for (let dx = 3; dx <= 12; dx++) {
        const rightTile = this.getTile(ex + dx, plazaY);
        const leftTile = this.getTile(ex - dx, plazaY);
        if (rightTile && !TERRAIN_MAP[rightTile.terrain].isWater) rightTile.path = 'dirt_path';
        if (leftTile && !TERRAIN_MAP[leftTile.terrain].isWater) leftTile.path = 'dirt_path';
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

    if (layout === 'beach_resort_zoo' || layout === 'coastal_beach') {
      // Coastal resort: sunlit sandy beach with ocean saltwater cove along north/east edges
      const waterBand = Math.round(this.height * 0.25);
      const sandBand = Math.round(this.height * 0.44);
      for (let y = 0; y < this.height; y++) {
        for (let x = 0; x < this.width; x++) {
          const t = this.getTile(x, y);
          if (!t || t.isLocked || t.path) continue;
          const shoreDist = y + (this.width - 1 - x) * 0.35 + Math.sin(x * 0.22) * 2.5;
          if (shoreDist < waterBand) {
            t.terrain = 'salt_water';
            t.waterDepth = shoreDist < waterBand * 0.6 ? 5 : 3;
          } else if (shoreDist < sandBand) {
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

    // Scenic freshwater pond & savannah hill for default Freeform Sandbox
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
    const brush = this.getBrushCoords(cx, cy, brushSize);

    // Water finds its level: the lowest ground under the brush, or an open pool it joins just below that
    let waterline = Infinity;
    if (cfg.isWater) {
      const painted = brush.map((c) => this.getTile(c.x, c.y)).filter((t): t is TileData => Boolean(t && !t.isLocked));
      for (const t of painted) waterline = Math.min(waterline, ...t.corners);
      let pool = waterline;
      for (const t of painted) {
        for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
          const n = this.getTile(t.x + dx, t.y + dy);
          if (!n || n.tankLevel > 0 || !TERRAIN_MAP[n.terrain].isWater) continue;
          if (n.elevation >= waterline - 2) pool = Math.min(pool, n.elevation);
        }
      }
      waterline = pool;
    }

    for (const c of brush) {
      const tile = this.getTile(c.x, c.y);
      if (!tile || tile.isLocked) continue;
      if (tile.terrain === terrain) continue;
      tile.terrain = terrain;
      if (cfg.isWater) {
        if (tile.tankLevel === 0) this.levelTile(tile.x, tile.y, waterline);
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

  /** Tiles whose ground can follow a slope. Water, tanks and the entrance need level ground. */
  private canSlope(tile: TileData | null): tile is TileData {
    return Boolean(tile && !tile.isLocked && tile.tankLevel === 0 && !TERRAIN_MAP[tile.terrain].isWater);
  }

  /** Goes up whenever the ground changes shape, so cached lighting knows to refresh. */
  heightVersion = 0;

  private setCorners(tile: TileData, corners: Corners): void {
    this.heightVersion++;
    tile.corners = corners;
    tile.elevation = (corners[0] + corners[1] + corners[2] + corners[3]) / 4;
  }

  /** Makes a tile level at the given height, or at its lowest corner. */
  levelTile(x: number, y: number, height?: number): void {
    const tile = this.getTile(x, y);
    if (!tile || tile.isLocked) return;
    const h = height ?? Math.min(...tile.corners);
    this.setCorners(tile, [h, h, h, h]);
  }

  isLevel(tile: TileData): boolean {
    const c = tile.corners;
    return c[0] === c[1] && c[1] === c[2] && c[2] === c[3];
  }

  /** Ground height anywhere on the map, following slopes. */
  heightAt(x: number, y: number): number {
    const tile = this.getTile(Math.floor(x), Math.floor(y));
    if (!tile) return 0;
    const fx = x - tile.x;
    const fy = y - tile.y;
    const [a, b, c, d] = tile.corners;
    return a * (1 - fx) * (1 - fy) + b * fx * (1 - fy) + c * fx * fy + d * (1 - fx) * fy;
  }

  /** Height a creature on foot stands at: dry land inside a tank is level with the water's surface. */
  standingHeightAt(x: number, y: number): number {
    const tile = this.getTile(Math.floor(x), Math.floor(y));
    const deck = tile && tile.tankLevel > 0 && !TERRAIN_MAP[tile.terrain].isWater ? tile.tankLevel : 0;
    return this.heightAt(x, y) + deck;
  }

  /** Size of the step between two neighbouring tiles. 0 on a slope, more across a cliff. */
  stepBetween(ax: number, ay: number, bx: number, by: number): number {
    const a = this.getTile(ax, ay)?.corners;
    const b = this.getTile(bx, by)?.corners;
    if (!a || !b) return 0;
    if (bx > ax) return Math.max(Math.abs(a[1] - b[0]), Math.abs(a[2] - b[3]));
    if (bx < ax) return Math.max(Math.abs(a[0] - b[1]), Math.abs(a[3] - b[2]));
    if (by > ay) return Math.max(Math.abs(a[3] - b[0]), Math.abs(a[2] - b[1]));
    if (by < ay) return Math.max(Math.abs(a[0] - b[3]), Math.abs(a[1] - b[2]));
    return 0;
  }

  /** Whether a straight walk meets no cliff higher than maxStep. */
  isWalkClear(ax: number, ay: number, bx: number, by: number, maxStep: number): boolean {
    const n = Math.ceil(Math.hypot(bx - ax, by - ay) * 3);
    let px = Math.floor(ax);
    let py = Math.floor(ay);
    for (let i = 1; i <= n; i++) {
      const x = Math.floor(ax + ((bx - ax) * i) / n);
      const y = Math.floor(ay + ((by - ay) * i) / n);
      if (x === px && y === py) continue;
      if (x !== px && y !== py) {
        // Cutting a corner: fine if either way round is
        const viaX = Math.max(this.stepBetween(px, py, x, py), this.stepBetween(x, py, x, y));
        const viaY = Math.max(this.stepBetween(px, py, px, y), this.stepBetween(px, y, x, y));
        if (Math.min(viaX, viaY) > maxStep) return false;
      } else if (this.stepBetween(px, py, x, y) > maxStep) return false;
      px = x;
      py = y;
    }
    return true;
  }

  /**
   * Moves chosen corners to new heights and lets the land around them follow, one level per tile.
   * Neighbours only follow where they already meet this ground: across a cliff they stay put.
   */
  private reshape(moves: readonly { tile: TileData; corner: number; height: number }[]): Set<TileData> {
    const touched = new Set<TileData>();
    const pinned = new Set<string>();
    const pinKey = (t: TileData, c: number) => `${t.x},${t.y},${c}`;
    const queue: TileData[] = [];
    // The four tiles meeting at a corner, and which of their corners it is
    const around = [
      [0, 0, 0],
      [-1, 0, 1],
      [-1, -1, 2],
      [0, -1, 3],
    ] as const;

    const move = (tile: TileData, corner: number, height: number): void => {
      const from = tile.corners[corner];
      const vx = tile.x + (corner === 1 || corner === 2 ? 1 : 0);
      const vy = tile.y + (corner >= 2 ? 1 : 0);
      for (const [dx, dy, c] of around) {
        const t = this.getTile(vx + dx, vy + dy);
        if (!this.canSlope(t) || t.corners[c] !== from || pinned.has(pinKey(t, c))) continue;
        pinned.add(pinKey(t, c));
        if (from === height) continue;
        const next: Corners = [...t.corners];
        next[c] = height;
        this.setCorners(t, next);
        touched.add(t);
        queue.push(t);
      }
    };

    for (const m of moves) if (!pinned.has(pinKey(m.tile, m.corner))) move(m.tile, m.corner, m.height);

    for (let head = 0; head < queue.length && head < 20000; head++) {
      const t = queue[head];
      const fixed = t.corners.filter((_, c) => pinned.has(pinKey(t, c)));
      if (fixed.length === 0) continue;
      const lo = Math.max(...fixed) - 1;
      const hi = Math.min(...fixed) + 1;
      if (lo > hi) continue;
      for (let c = 0; c < 4; c++) {
        if (pinned.has(pinKey(t, c))) continue;
        const h = Math.max(lo, Math.min(hi, t.corners[c]));
        if (h !== t.corners[c]) move(t, c, h);
      }
    }
    return touched;
  }

  /** The height a stroke works towards, taken from the first tile touched. Each new tap goes one level further. */
  sculptTarget(x: number, y: number, action: ElevationAction): number {
    const c = this.getTile(x, y)?.corners ?? [0, 0, 0, 0];
    if (action === 'raise' || action === 'cliff_up') return Math.max(...c) + 1;
    if (action === 'lower' || action === 'cliff_down') return Math.min(...c) - 1;
    return Math.round((c[0] + c[1] + c[2] + c[3]) / 4);
  }

  sculptElevation(
    cx: number,
    cy: number,
    action: ElevationAction,
    brushSize: BrushSize,
    target: number,
    isOccupied: (x: number, y: number) => boolean = () => false,
  ): MutationResult {
    const costPerTile = 15;
    const clampH = (h: number) => Math.max(MIN_ELEVATION, Math.min(MAX_ELEVATION, h));
    const area = this.getBrushCoords(cx, cy, brushSize)
      .map((c) => this.getTile(c.x, c.y))
      .filter((t): t is TileData => Boolean(t && !t.isLocked && t.tankLevel === 0));
    if (area.length === 0) return { changed: false, cost: 0, tilesModified: 0 };

    let touched = new Set<TileData>();
    if (action === 'cliff_up' || action === 'cliff_down') {
      for (const t of area) {
        // The whole tile moves as a block, keeping any slope it has
        const d = action === 'cliff_up' ? target - Math.max(...t.corners) : target - Math.min(...t.corners);
        if (action === 'cliff_up' ? d <= 0 : d >= 0) continue;
        const next = t.corners.map((h) => clampH(h + d)) as Corners;
        if (next.every((h, i) => h === t.corners[i])) continue;
        this.setCorners(t, next);
        touched.add(t);
      }
    } else {
      const land = area.filter((t) => this.canSlope(t));
      if (land.length === 0) {
        return { changed: false, cost: 0, tilesModified: 0, blockedReason: 'Water has to stay level. Use the cliff tools here.' };
      }
      const level = clampH(target);
      const moves = land.flatMap((tile) =>
        tile.corners.map((h, corner) => ({
          tile,
          corner,
          height: action === 'raise' ? Math.max(h, level) : action === 'lower' ? Math.min(h, level) : level,
        })),
      );
      touched = this.reshape(moves);
      // Flattening also closes cliffs inside the brush, which don't share corners
      if (action === 'flatten') {
        const h = level;
        for (const t of land) {
          if (t.corners.every((c) => c === h)) continue;
          this.setCorners(t, [h, h, h, h]);
          touched.add(t);
        }
      }
    }

    // Shops keep level foundations
    for (const t of touched) {
      if (!this.isLevel(t) && isOccupied(t.x, t.y)) this.levelTile(t.x, t.y, Math.round(t.elevation));
    }
    return { changed: touched.size > 0, cost: Math.min(touched.size, area.length) * costPerTile, tilesModified: touched.size };
  }

  /** Turns per-tile step heights into rolling ground. Used for new maps and for saves from before slopes existed. */
  smoothSteps(): void {
    const heights = this.tiles.map((t) => Math.round(t.elevation));
    const at = (x: number, y: number) => (this.inBounds(x, y) ? heights[this.index(x, y)] : 0);
    const vertex = (x: number, y: number) => Math.max(at(x, y), at(x - 1, y), at(x, y - 1), at(x - 1, y - 1));
    for (const t of this.tiles) {
      const h = heights[this.index(t.x, t.y)];
      if (!this.canSlope(t)) this.setCorners(t, [h, h, h, h]);
      else this.setCorners(t, [vertex(t.x, t.y), vertex(t.x + 1, t.y), vertex(t.x + 1, t.y + 1), vertex(t.x, t.y + 1)]);
    }
    for (const t of this.tiles) {
      const max = Math.max(...t.corners);
      if (!this.canSlope(t) || max - Math.min(...t.corners) <= 1) continue;
      this.reshape(t.corners.map((h, corner) => ({ tile: t, corner, height: Math.max(h, max - 1) })));
    }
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
        const seg = tile.edges[edge];
        if (seg && !seg.isPerimeterWall) {
          setSymmetricFence(this, c.x, c.y, edge, null);
          didModify = true;
        }
      }

      if (tile.path !== null) {
        tile.path = null;
        didModify = true;
      } else if (!didModify && tile.terrain !== 'grass') {
        tile.terrain = 'grass';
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
