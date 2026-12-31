import { PERIOD, renderGroundTile } from '../render/groundTexture';
import { modelSprites } from '../render/ModelSprites';
import {
  ALL_BUILDINGS,
  ALL_FENCES,
  ALL_SCENERY,
} from '../data/catalog';
import { PATH_LIST } from '../data/paths';
import { TERRAIN_LIST } from '../data/terrain';
import { HALF_H, HALF_W, TILE_H, TILE_W } from '../engine/IsoMath';
import type { AnimalId, BuildingId, FenceId, SceneryId, StaffRole } from '../types/entities';
import type { PathType, TerrainType } from '../types/grid';
import type { PathConfig, TerrainConfig } from '../types/registry';

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function createCanvas(w: number, h: number): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
}

/**
 * Clips to a +0.6px expanded isometric diamond so adjacent seamless terrain tiles
 * never show sub-pixel hairline gaps on high-DPI mobile screens.
 */
function clipDiamond(ctx: CanvasRenderingContext2D, ox = 0, oy = 0, inset = 0): void {
  ctx.beginPath();
  ctx.moveTo(ox + HALF_W, oy + inset * 0.5);
  ctx.lineTo(ox + TILE_W - inset, oy + HALF_H);
  ctx.lineTo(ox + HALF_W, oy + TILE_H - inset * 0.5);
  ctx.lineTo(ox + inset, oy + HALF_H);
  ctx.closePath();
}

/**
 * Paints rich, organic 2003 pre-rendered pixel-dithered foliage clusters.
 */
function drawFoliageCluster(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  rx: number,
  ry: number,
  dark: string,
  mid: string,
  light: string,
  rand: () => number,
  leafCount = 46,
): void {
  // Base shadow mass
  ctx.fillStyle = dark;
  ctx.beginPath();
  ctx.ellipse(cx, cy + 1.5, rx, ry, 0, 0, Math.PI * 2);
  ctx.fill();

  for (let i = 0; i < leafCount; i++) {
    const a = rand() * Math.PI * 2;
    const r = Math.sqrt(rand());
    const lx = cx + Math.cos(a) * rx * r;
    const ly = cy + Math.sin(a) * ry * r;
    const rad = 1.8 + rand() * 2.4;
    // Directional sunlight from upper-left
    const lit =
      ((lx - cx) / Math.max(1, rx)) * -0.45 +
      ((ly - cy) / Math.max(1, ry)) * -0.65 +
      rand() * 0.55;
    ctx.fillStyle = lit > 0.32 ? light : lit > -0.18 ? mid : dark;
    ctx.beginPath();
    ctx.arc(lx, ly, rad, 0, Math.PI * 2);
    ctx.fill();
  }
}

export class SpriteCache {
  private terrainSprites = new Map<string, HTMLCanvasElement>();
  private pathSprites = new Map<PathType, HTMLCanvasElement>();
  private groundTiles = new Map<string, HTMLCanvasElement>();
  private scenerySprites = new Map<SceneryId, HTMLCanvasElement>();
  private buildingSprites = new Map<BuildingId, HTMLCanvasElement>();
  private fenceThumbSprites = new Map<FenceId, HTMLCanvasElement>();
  private thumbUrlCache = new Map<string, string>();

  readonly entranceGateSprite: HTMLCanvasElement;
  readonly dinoEggSprite: HTMLCanvasElement;
  readonly plazaFountainSprite: HTMLCanvasElement;
  readonly flowerHedgeSprite: HTMLCanvasElement;

  constructor() {
    this.buildTerrainSprites();
    this.buildPathSprites();
    this.buildScenerySprites();
    this.buildBuildingSprites();
    this.buildFenceThumbSprites();
    this.entranceGateSprite = this.buildEntranceGateSprite();
    this.dinoEggSprite = this.buildDinoEggSprite();
    this.plazaFountainSprite = this.buildPlazaFountainSprite();
    this.flowerHedgeSprite = this.buildFlowerHedgeSprite();
  }

  getTerrainSprite(terrain: TerrainType, variant: number): HTMLCanvasElement {
    const key = `${terrain}_${variant & 3}`;
    return this.terrainSprites.get(key) ?? this.terrainSprites.get('grass_0')!;
  }

  getPathSprite(path: PathType): HTMLCanvasElement {
    return this.pathSprites.get(path)!;
  }

  /** Seamless ground: the pattern carries on across neighbouring tiles of the same terrain. */
  getGroundTile(terrain: TerrainType, viewX: number, viewY: number): HTMLCanvasElement {
    const cfg = TERRAIN_LIST.find((t) => t.id === terrain);
    if (!cfg || cfg.isWater || terrain === 'concrete' || terrain === 'asphalt') {
      return this.getTerrainSprite(terrain, viewX * 7 + viewY * 3);
    }
    const tx = ((viewX % PERIOD) + PERIOD) % PERIOD;
    const ty = ((viewY % PERIOD) + PERIOD) % PERIOD;
    const key = `${terrain}_${tx}_${ty}`;
    let tile = this.groundTiles.get(key);
    if (!tile) {
      tile = renderGroundTile(cfg, tx, ty);
      this.groundTiles.set(key, tile);
    }
    return tile;
  }

  getScenerySprite(sceneryId: SceneryId): HTMLCanvasElement {
    return this.scenerySprites.get(sceneryId)!;
  }

  getBuildingSprite(buildingId: BuildingId): HTMLCanvasElement {
    return this.buildingSprites.get(buildingId)!;
  }

  private canvasToCachedUrl(key: string, canvas: HTMLCanvasElement | undefined): string {
    if (!canvas) return '';
    const existing = this.thumbUrlCache.get(key);
    if (existing) return existing;
    const url = canvas.toDataURL('image/png');
    this.thumbUrlCache.set(key, url);
    return url;
  }

  getAnimalThumbUrl(id: AnimalId): string {
    return this.canvasToCachedUrl(`ani_${id}`, modelSprites.animal(id, 'walk', 'SE', -1, true)?.canvas);
  }

  getBuildingThumbUrl(id: BuildingId): string {
    return this.canvasToCachedUrl(`bldg_${id}`, this.buildingSprites.get(id));
  }

  getSceneryThumbUrl(id: SceneryId): string {
    return this.canvasToCachedUrl(`scen_${id}`, modelSprites.sceneryItem(id)?.canvas ?? this.scenerySprites.get(id));
  }

  getFenceThumbUrl(id: FenceId): string {
    return this.canvasToCachedUrl(`fence_${id}`, this.fenceThumbSprites.get(id));
  }

  getStaffThumbUrl(role: StaffRole): string {
    return this.canvasToCachedUrl(`staff_${role}`, modelSprites.staff(role, 'SE', -1, true)?.canvas);
  }

  getTerrainThumbUrl(terrain: TerrainType): string {
    return this.canvasToCachedUrl(`ter_${terrain}`, this.getGroundTile(terrain, 0, 0));
  }

  getPathThumbUrl(path: PathType): string {
    return this.canvasToCachedUrl(`path_${path}`, this.pathSprites.get(path));
  }

  private buildTerrainSprites(): void {
    for (let tIdx = 0; tIdx < TERRAIN_LIST.length; tIdx++) {
      const cfg = TERRAIN_LIST[tIdx];
      for (let variant = 0; variant < 4; variant++) {
        const canvas = this.renderTerrainTile(cfg, tIdx * 131 + variant * 47 + 11);
        this.terrainSprites.set(`${cfg.id}_${variant}`, canvas);
      }
    }
  }

  /**
   * Seamless 2001/2003 pixel-dithered terrain: NO per-tile gradient or diamond border
   * so neighboring tiles blend seamlessly into organic grass, savannah, dirt, and water.
   */
  private renderTerrainTile(cfg: TerrainConfig, seed: number): HTMLCanvasElement {
    // 66x34 with 1px bleed prevents sub-pixel diamond seams at fractional mobile zoom levels
    const canvas = createCanvas(TILE_W + 2, TILE_H + 2);
    const ctx = canvas.getContext('2d')!;
    const rand = mulberry32(seed);

    ctx.save();
    ctx.translate(1, 1);
    clipDiamond(ctx, 0, 0, -0.5);
    ctx.clip();

    // Uniform rich base tone (eliminates the artificial checkerboard diamond look)
    ctx.fillStyle = cfg.baseColor;
    ctx.fillRect(-2, -2, TILE_W + 4, TILE_H + 4);

    if (cfg.isWater) {
      // Translucent turquoise water depth wash + baked organic caustic rings
      const wGrad = ctx.createLinearGradient(0, 0, TILE_W, TILE_H);
      wGrad.addColorStop(0, cfg.lightColor);
      wGrad.addColorStop(0.5, cfg.baseColor);
      wGrad.addColorStop(1, cfg.darkColor);
      ctx.globalAlpha = 0.42;
      ctx.fillStyle = wGrad;
      ctx.fillRect(-2, -2, TILE_W + 4, TILE_H + 4);

      for (let i = 0; i < 20; i++) {
        const rx = 4 + rand() * (TILE_W - 14);
        const ry = 3 + rand() * (TILE_H - 6);
        const rw = 4 + rand() * 9;
        ctx.fillStyle = i % 3 === 0 ? cfg.lightColor : cfg.darkColor;
        ctx.globalAlpha = i % 3 === 0 ? 0.34 : 0.28;
        ctx.fillRect(Math.round(rx), Math.round(ry), Math.round(rw), 1.5);
      }
      ctx.fillStyle = cfg.accentColor;
      ctx.globalAlpha = 0.32;
      for (let i = 0; i < 8; i++) {
        ctx.fillRect(Math.round(6 + rand() * 50), Math.round(4 + rand() * 24), 4.5, 1.2);
      }
    } else if (cfg.id === 'concrete' || cfg.id === 'asphalt') {
      // Fine architectural mineral noise
      for (let i = 0; i < 110; i++) {
        const px = Math.round(rand() * TILE_W);
        const py = Math.round(rand() * TILE_H);
        ctx.fillStyle = i % 2 === 0 ? cfg.lightColor : cfg.darkColor;
        ctx.globalAlpha = 0.26;
        ctx.fillRect(px, py, 1.5, 1.5);
      }
    } else {
      // Soft mottled soil/moss under-patches (gives warm 2003 organic depth without tile edges)
      for (let i = 0; i < 7; i++) {
        ctx.fillStyle = i % 2 === 0 ? cfg.darkColor : cfg.lightColor;
        ctx.globalAlpha = 0.16;
        ctx.beginPath();
        ctx.ellipse(
          6 + rand() * 52,
          4 + rand() * 24,
          5 + rand() * 6,
          2 + rand() * 2.8,
          0,
          0,
          Math.PI * 2,
        );
        ctx.fill();
      }
      // Fine procedural noise grain + organic grass blades / sand speckles / fallen leaves
      const count = cfg.id === 'savannah' || cfg.id === 'grass' ? 145 : 115;
      for (let i = 0; i < count; i++) {
        const px = Math.round(rand() * TILE_W);
        const py = Math.round(rand() * TILE_H);
        const r = rand();
        if (r < 0.44) {
          ctx.fillStyle = cfg.darkColor;
          ctx.globalAlpha = 0.42;
          ctx.fillRect(px, py, 1.8, 1.4);
        } else if (r < 0.84) {
          ctx.fillStyle = cfg.lightColor;
          ctx.globalAlpha = 0.44;
          ctx.fillRect(px, py, 1.8, 1.4);
        } else {
          ctx.fillStyle = cfg.accentColor;
          ctx.globalAlpha = cfg.id === 'deciduous' ? 0.56 : 0.34;
          ctx.fillRect(px, py, 1.5, 1.5);
        }
      }
      // Subtle micro-blade tufts on grass/savannah/forest or wind ripples on sand/snow
      if (cfg.id === 'sand' || cfg.id === 'snow') {
        ctx.fillStyle = cfg.lightColor;
        ctx.globalAlpha = 0.28;
        for (let i = 0; i < 6; i++) {
          ctx.fillRect(Math.round(8 + rand() * 44), Math.round(5 + rand() * 22), 6 + rand() * 5, 1);
        }
      } else {
        ctx.fillStyle = cfg.darkColor;
        ctx.globalAlpha = 0.32;
        for (let i = 0; i < 10; i++) {
          const tx = Math.round(6 + rand() * 52);
          const ty = Math.round(4 + rand() * 24);
          ctx.fillRect(tx, ty, 1, 2.5);
          ctx.fillRect(tx + 2, ty + 0.5, 1, 2);
        }
      }
    }

    ctx.restore();
    return canvas;
  }

  private buildPathSprites(): void {
    for (let i = 0; i < PATH_LIST.length; i++) {
      const cfg = PATH_LIST[i];
      this.pathSprites.set(cfg.id, this.renderPathTile(cfg, i * 59 + 23));
    }
  }

  /**
   * Seamless full-bleed path fill (outer stone curbs are drawn contextually in IsoRenderer
   * ONLY on borders touching non-path tiles, creating unified 2003 Zoo Tycoon plazas).
   */
  private renderPathTile(cfg: PathConfig, seed: number): HTMLCanvasElement {
    const canvas = createCanvas(TILE_W + 2, TILE_H + 2);
    const ctx = canvas.getContext('2d')!;
    const rand = mulberry32(seed);

    ctx.save();
    ctx.translate(1, 1);
    clipDiamond(ctx, 0, 0, -0.9);
    ctx.clip();

    ctx.fillStyle = cfg.baseColor;
    ctx.fillRect(-2, -2, TILE_W + 4, TILE_H + 4);

    if (cfg.id === 'brick_path') {
      ctx.strokeStyle = 'rgba(66, 28, 18, 0.34)';
      ctx.lineWidth = 0.9;
      for (let d = -TILE_W; d <= TILE_W; d += 8) {
        ctx.beginPath();
        ctx.moveTo(d, 0);
        ctx.lineTo(d + TILE_H * 2, TILE_H);
        ctx.stroke();
      }
      for (let d = 0; d <= TILE_W * 2; d += 10) {
        ctx.beginPath();
        ctx.moveTo(d, 0);
        ctx.lineTo(d - TILE_H * 2, TILE_H);
        ctx.stroke();
      }
      for (let i = 0; i < 24; i++) {
        ctx.fillStyle = i % 2 === 0 ? cfg.accentColor : '#8e4534';
        ctx.globalAlpha = 0.3;
        ctx.fillRect(Math.round(rand() * TILE_W), Math.round(rand() * TILE_H), 3, 2);
      }
    } else if (cfg.id === 'cobble_path') {
      // Classic 2003 light sandstone concourse pavers (subtle warm texture like photo-2)
      ctx.strokeStyle = 'rgba(98, 92, 78, 0.22)';
      ctx.lineWidth = 0.8;
      ctx.beginPath();
      ctx.moveTo(HALF_W * 0.5, HALF_H * 0.5);
      ctx.lineTo(HALF_W * 1.5, HALF_H * 1.5);
      ctx.moveTo(HALF_W * 1.5, HALF_H * 0.5);
      ctx.lineTo(HALF_W * 0.5, HALF_H * 1.5);
      ctx.stroke();
      for (let i = 0; i < 65; i++) {
        ctx.fillStyle = i % 2 === 0 ? cfg.accentColor : cfg.edgeColor;
        ctx.globalAlpha = 0.24;
        ctx.fillRect(Math.round(rand() * TILE_W), Math.round(rand() * TILE_H), 2, 1.5);
      }
    } else {
      for (let i = 0; i < 65; i++) {
        ctx.fillStyle = i % 2 === 0 ? cfg.accentColor : cfg.edgeColor;
        ctx.globalAlpha = 0.32;
        ctx.fillRect(Math.round(rand() * TILE_W), Math.round(rand() * TILE_H), 2, 1.5);
      }
    }

    ctx.restore();
    return canvas;
  }

  private buildDinoEggSprite(): HTMLCanvasElement {
    const canvas = createCanvas(44, 40);
    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = 'rgba(15, 20, 10, 0.34)';
    ctx.beginPath();
    ctx.ellipse(24, 33, 14, 5.5, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#6b4c28';
    ctx.beginPath();
    ctx.ellipse(22, 31, 13, 5.5, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#946c3a';
    ctx.lineWidth = 1.8;
    ctx.stroke();
    ctx.fillStyle = '#ede2c4';
    ctx.beginPath();
    ctx.ellipse(22, 22, 8, 11, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#6f6043';
    ctx.lineWidth = 1.1;
    ctx.stroke();
    ctx.fillStyle = '#5c783b';
    ctx.beginPath();
    ctx.arc(19, 19, 2.2, 0, Math.PI * 2);
    ctx.arc(25, 24, 1.8, 0, Math.PI * 2);
    ctx.arc(22, 14, 1.5, 0, Math.PI * 2);
    ctx.fill();
    return canvas;
  }

  /**
   * Iconic central Terracotta & Sandstone Park Fountain modeled directly after photo-1.png!
   */
  private buildPlazaFountainSprite(): HTMLCanvasElement {
    const w = 114;
    const h = 94;
    const canvas = createCanvas(w, h);
    const ctx = canvas.getContext('2d')!;
    const cx = w / 2;
    const cy = h - 26;

    // Ground cast shadow
    ctx.fillStyle = 'rgba(14, 20, 12, 0.38)';
    ctx.beginPath();
    ctx.ellipse(cx + 6, cy + 5, 47, 21, 0, 0, Math.PI * 2);
    ctx.fill();

    // Outer stepped dark-slate base plinth
    ctx.fillStyle = '#5c5852';
    ctx.beginPath();
    ctx.ellipse(cx, cy + 4, 44, 20, 0, 0, Math.PI * 2);
    ctx.fill();

    // Warm terracotta-sandstone outer basin wall
    const wallGrad = ctx.createLinearGradient(cx - 42, cy, cx + 42, cy);
    wallGrad.addColorStop(0, '#c28d64');
    wallGrad.addColorStop(0.55, '#9e6c47');
    wallGrad.addColorStop(1, '#6e492e');
    ctx.fillStyle = wallGrad;
    ctx.beginPath();
    ctx.ellipse(cx, cy + 1, 41, 18.5, 0, 0, Math.PI * 2);
    ctx.fill();

    // Carved coping rim top
    ctx.fillStyle = '#d4a67d';
    ctx.beginPath();
    ctx.ellipse(cx, cy - 4, 41, 18, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#593b24';
    ctx.lineWidth = 1.6;
    ctx.stroke();

    // Deep sparkling turquoise water pool
    const poolGrad = ctx.createRadialGradient(cx - 7, cy - 6, 4, cx, cy - 3, 34);
    poolGrad.addColorStop(0, '#96e6f7');
    poolGrad.addColorStop(0.55, '#46a5c7');
    poolGrad.addColorStop(1, '#206385');
    ctx.fillStyle = poolGrad;
    ctx.beginPath();
    ctx.ellipse(cx, cy - 3, 33, 14, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = 'rgba(218, 250, 255, 0.55)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.ellipse(cx, cy - 3, 21, 8.5, 0, 0, Math.PI * 2);
    ctx.stroke();

    // Carved terracotta stone pedestal & upper dish
    ctx.fillStyle = '#855c3d';
    ctx.fillRect(cx - 6.5, cy - 23, 13, 19);
    ctx.fillStyle = '#b8855c';
    ctx.fillRect(cx - 6.5, cy - 23, 5.5, 19);
    ctx.fillStyle = '#cca078';
    ctx.beginPath();
    ctx.ellipse(cx, cy - 21, 15, 6.8, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#593b24';
    ctx.lineWidth = 1.2;
    ctx.stroke();
    ctx.fillStyle = '#75d0eb';
    ctx.beginPath();
    ctx.ellipse(cx, cy - 22, 10.5, 4.4, 0, 0, Math.PI * 2);
    ctx.fill();

    return canvas;
  }

  /**
   * Classic dark-green trimmed zoo hedge & white/pink floral border.
   */
  private buildFlowerHedgeSprite(): HTMLCanvasElement {
    const canvas = createCanvas(44, 34);
    const ctx = canvas.getContext('2d')!;
    const rand = mulberry32(421);
    ctx.fillStyle = 'rgba(15, 22, 12, 0.3)';
    ctx.beginPath();
    ctx.ellipse(24, 25, 13, 5.5, 0, 0, Math.PI * 2);
    ctx.fill();
    drawFoliageCluster(ctx, 22, 18, 12, 7.5, '#1e4019', '#2f6124', '#4f8539', rand, 28);
    for (const [fx, fy, col] of [
      [16, 16, '#f7ece1'],
      [23, 14, '#e8909c'],
      [28, 18, '#f7ece1'],
      [20, 20, '#f2d479'],
    ] as const) {
      ctx.fillStyle = col;
      ctx.fillRect(fx, fy, 2.2, 2.2);
    }
    return canvas;
  }

  private buildScenerySprites(): void {
    for (let i = 0; i < ALL_SCENERY.length; i++) {
      const cfg = ALL_SCENERY[i];
      this.scenerySprites.set(cfg.id, this.renderScenery(cfg.id, i * 83 + 17));
    }
  }

  private renderScenery(id: SceneryId, seed: number): HTMLCanvasElement {
    const w = 72;
    const h = 76;
    const canvas = createCanvas(w, h);
    const ctx = canvas.getContext('2d')!;
    const rand = mulberry32(seed);

    // Rich directional cast shadow (signature 2003 pre-rendered depth)
    ctx.fillStyle = 'rgba(14, 22, 11, 0.34)';
    ctx.beginPath();
    ctx.ellipse(39, 63, 21, 9, 0.12, 0, Math.PI * 2);
    ctx.fill();

    if (id === 'acacia_tree') {
      ctx.strokeStyle = '#5c3f24';
      ctx.lineWidth = 4.5;
      ctx.beginPath();
      ctx.moveTo(35, 63);
      ctx.quadraticCurveTo(33, 47, 36, 33);
      ctx.moveTo(35, 43);
      ctx.lineTo(23, 34);
      ctx.moveTo(35, 41);
      ctx.lineTo(48, 33);
      ctx.stroke();
      drawFoliageCluster(ctx, 25, 31, 14, 6.5, '#345721', '#537a31', '#7ea346', rand, 32);
      drawFoliageCluster(ctx, 45, 31, 15, 6.5, '#345721', '#537a31', '#7ea346', rand, 32);
      drawFoliageCluster(ctx, 35, 26, 19, 7.5, '#345721', '#5c8736', '#8db352', rand, 44);
    } else if (id === 'bamboo_grove') {
      for (const s of [
        { x: 24, top: 20 },
        { x: 31, top: 13 },
        { x: 38, top: 16 },
        { x: 45, top: 23 },
      ]) {
        ctx.strokeStyle = '#3f7e2d';
        ctx.lineWidth = 3.2;
        ctx.beginPath();
        ctx.moveTo(s.x, 63);
        ctx.lineTo(s.x + 1, s.top);
        ctx.stroke();
        ctx.fillStyle = '#92cc60';
        for (let y = s.top + 8; y < 58; y += 9) ctx.fillRect(s.x - 1.5, y, 4, 1.5);
        drawFoliageCluster(ctx, s.x + 2, s.top + 5, 7, 4.5, '#2b591e', '#4d8f36', '#7ec255', rand, 14);
      }
    } else if (id === 'rainforest_palm' || id === 'cycad_palm') {
      const isCycad = id === 'cycad_palm';
      ctx.strokeStyle = isCycad ? '#5c3e20' : '#6c4b2d';
      ctx.lineWidth = isCycad ? 6.5 : 4.5;
      ctx.beginPath();
      ctx.moveTo(35, 63);
      ctx.quadraticCurveTo(isCycad ? 35 : 29, 47, 35, isCycad ? 38 : 26);
      ctx.stroke();
      const topY = isCycad ? 38 : 26;
      for (const ang of [-2.7, -2.1, -1.4, -0.7, -0.1, 0.5, 1.0]) {
        ctx.strokeStyle = isCycad ? '#3d7c30' : '#276931';
        ctx.lineWidth = 4.2;
        ctx.beginPath();
        ctx.moveTo(35, topY);
        ctx.quadraticCurveTo(
          35 + Math.cos(ang) * 15,
          topY + Math.sin(ang) * 8 - 5,
          35 + Math.cos(ang) * 23,
          topY + Math.sin(ang) * 13 + 5,
        );
        ctx.stroke();
        ctx.strokeStyle = '#5da34a';
        ctx.lineWidth = 1.5;
        ctx.stroke();
      }
    } else if (id === 'prehistoric_fern') {
      for (const ang of [-2.7, -2.1, -1.4, -0.7, -0.1, 0.4]) {
        ctx.strokeStyle = '#2d6e32';
        ctx.lineWidth = 3.8;
        ctx.beginPath();
        ctx.moveTo(36, 61);
        ctx.quadraticCurveTo(
          36 + Math.cos(ang) * 13,
          47,
          36 + Math.cos(ang) * 22,
          54 + Math.sin(ang) * 8,
        );
        ctx.stroke();
      }
      drawFoliageCluster(ctx, 36, 53, 9, 5, '#255928', '#468c3e', '#78bf5a', rand, 20);
    } else if (id === 'monkey_puzzle') {
      ctx.fillStyle = '#52361f';
      ctx.fillRect(34, 24, 4.5, 39);
      for (const tier of [
        { y: 45, w: 20 },
        { y: 35, w: 17 },
        { y: 25, w: 14 },
        { y: 16, w: 10 },
      ]) {
        drawFoliageCluster(ctx, 36, tier.y, tier.w, 5, '#1c4724', '#2d6636', '#4d8c4d', rand, 24);
      }
    } else if (id === 'deciduous_oak') {
      // Rich multi-cluster oak tree matching photo-2.png!
      ctx.fillStyle = '#54381f';
      ctx.fillRect(32, 41, 6.5, 22);
      ctx.strokeStyle = '#472e18';
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      ctx.moveTo(35, 46);
      ctx.lineTo(25, 36);
      ctx.moveTo(35, 44);
      ctx.lineTo(45, 35);
      ctx.stroke();
      drawFoliageCluster(ctx, 25, 34, 13, 10, '#22451a', '#3d6e29', '#6b993d', rand, 34);
      drawFoliageCluster(ctx, 45, 35, 12, 9.5, '#22451a', '#3d6e29', '#6b993d', rand, 32);
      drawFoliageCluster(ctx, 35, 24, 15, 11, '#264d1d', '#497d31', '#82ad49', rand, 44);
    } else if (id === 'snow_pine') {
      ctx.fillStyle = '#523721';
      ctx.fillRect(34, 52, 4.5, 12);
      for (const t of [
        { y: 53, w: 19, h: 16 },
        { y: 42, w: 15, h: 15 },
        { y: 31, w: 11, h: 14 },
      ]) {
        ctx.fillStyle = '#254a34';
        ctx.beginPath();
        ctx.moveTo(36, t.y - t.h);
        ctx.lineTo(36 + t.w, t.y);
        ctx.lineTo(36 - t.w, t.y);
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = '#e5f0f7';
        ctx.beginPath();
        ctx.moveTo(36, t.y - t.h);
        ctx.lineTo(36 + t.w * 0.56, t.y - t.h * 0.44);
        ctx.lineTo(36 - t.w * 0.56, t.y - t.h * 0.44);
        ctx.closePath();
        ctx.fill();
      }
    } else if (
      id === 'savannah_rock' ||
      id === 'mossy_rock' ||
      id === 'glacier_rock' ||
      id === 'volcanic_rock'
    ) {
      const palette =
        id === 'savannah_rock'
          ? ['#9c7d52', '#c2a678', '#6e5434']
          : id === 'mossy_rock'
            ? ['#70756d', '#91998e', '#4c524a']
            : id === 'volcanic_rock'
              ? ['#47444a', '#666169', '#29272b']
              : ['#8ec0da', '#d4edfc', '#5d8eab'];

      ctx.fillStyle = palette[2];
      ctx.beginPath();
      ctx.moveTo(19, 60);
      ctx.lineTo(28, 41);
      ctx.lineTo(47, 43);
      ctx.lineTo(54, 60);
      ctx.lineTo(36, 65);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = palette[0];
      ctx.beginPath();
      ctx.moveTo(19, 60);
      ctx.lineTo(28, 41);
      ctx.lineTo(39, 49);
      ctx.lineTo(36, 65);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = palette[1];
      ctx.beginPath();
      ctx.moveTo(28, 41);
      ctx.lineTo(47, 43);
      ctx.lineTo(39, 49);
      ctx.closePath();
      ctx.fill();

      if (id === 'mossy_rock') {
        drawFoliageCluster(ctx, 34, 45, 8, 3.5, '#2d5924', '#4d823b', '#70a852', rand, 14);
      } else if (id === 'volcanic_rock') {
        ctx.strokeStyle = '#e0672b';
        ctx.lineWidth = 1.8;
        ctx.beginPath();
        ctx.moveTo(30, 44);
        ctx.lineTo(37, 58);
        ctx.stroke();
      }
    } else if (id === 'rock_cave' || id === 'icy_shelter' || id === 'dino_shelter') {
      const isIce = id === 'icy_shelter';
      const isDino = id === 'dino_shelter';
      ctx.fillStyle = isIce ? '#6fa4c2' : isDino ? '#5c4b3b' : '#705a44';
      ctx.beginPath();
      ctx.moveTo(10, 62);
      ctx.quadraticCurveTo(18, 24, 37, 26);
      ctx.quadraticCurveTo(56, 28, 62, 62);
      ctx.lineTo(36, 68);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = isIce ? '#b3dcf2' : isDino ? '#856e56' : '#9c8264';
      ctx.beginPath();
      ctx.moveTo(13, 59);
      ctx.quadraticCurveTo(21, 28, 38, 28);
      ctx.lineTo(38, 47);
      ctx.lineTo(21, 61);
      ctx.closePath();
      ctx.fill();
      if (isDino) {
        drawFoliageCluster(ctx, 35, 29, 15, 5.5, '#254f20', '#3d7533', '#669e4d', rand, 24);
      }
      ctx.fillStyle = isIce ? '#1a3342' : '#1e140c';
      ctx.beginPath();
      ctx.arc(40, 61, 11, Math.PI, 0);
      ctx.fill();
    } else if (id === 'egg_incubator') {
      ctx.fillStyle = '#485663';
      ctx.beginPath();
      ctx.ellipse(36, 60, 16, 7.5, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = 'rgba(255, 210, 108, 0.56)';
      ctx.beginPath();
      ctx.arc(36, 55, 13, Math.PI, 0);
      ctx.fill();
      ctx.strokeStyle = '#cfe0eb';
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.fillStyle = '#ede2c4';
      ctx.beginPath();
      ctx.ellipse(36, 54, 5.2, 7.2, 0, 0, Math.PI * 2);
      ctx.fill();
    } else if (id === 'wood_shelter') {
      ctx.fillStyle = '#805329';
      ctx.beginPath();
      ctx.moveTo(16, 58);
      ctx.lineTo(36, 67);
      ctx.lineTo(36, 43);
      ctx.lineTo(16, 34);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#633d1d';
      ctx.beginPath();
      ctx.moveTo(36, 67);
      ctx.lineTo(56, 58);
      ctx.lineTo(56, 34);
      ctx.lineTo(36, 43);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#24150a';
      ctx.beginPath();
      ctx.moveTo(41, 64);
      ctx.lineTo(51, 59);
      ctx.lineTo(51, 45);
      ctx.lineTo(41, 49);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#a8743e';
      ctx.beginPath();
      ctx.moveTo(12, 35);
      ctx.lineTo(36, 23);
      ctx.lineTo(60, 35);
      ctx.lineTo(36, 46);
      ctx.closePath();
      ctx.fill();
    } else if (id === 'water_filter') {
      ctx.fillStyle = '#366b87';
      ctx.beginPath();
      ctx.roundRect(25, 40, 22, 22, 5);
      ctx.fill();
      ctx.fillStyle = '#99def7';
      ctx.beginPath();
      ctx.ellipse(36, 40, 11, 4.5, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(32, 32, 2.5, 0, Math.PI * 2);
      ctx.arc(39, 28, 3, 0, Math.PI * 2);
      ctx.arc(35, 22, 2, 0, Math.PI * 2);
      ctx.fill();
    } else if (id === 'marine_buoy') {
      ctx.strokeStyle = 'rgba(220, 248, 255, 0.7)';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.ellipse(36, 60, 13, 5, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.fillStyle = '#e04e3e';
      ctx.beginPath();
      ctx.arc(36, 51, 10, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#fff6e6';
      ctx.fillRect(26, 48, 20, 5);
    } else if (id === 'show_hoop') {
      ctx.fillStyle = '#2983ad';
      ctx.beginPath();
      ctx.ellipse(36, 61, 16, 5.5, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#f2b733';
      ctx.lineWidth = 4.2;
      ctx.beginPath();
      ctx.ellipse(36, 41, 12, 16, 0, 0, Math.PI * 2);
      ctx.stroke();
    } else if (id === 'coral_reef') {
      ctx.fillStyle = '#de6c59';
      ctx.beginPath();
      ctx.arc(28, 55, 8, 0, Math.PI * 2);
      ctx.arc(36, 51, 7, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#389e82';
      ctx.beginPath();
      ctx.ellipse(44, 55, 7, 11, 0.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#ebba52';
      ctx.beginPath();
      ctx.arc(35, 59, 5.5, 0, Math.PI * 2);
      ctx.fill();
    } else if (id === 'mermaid_statue') {
      // Classic Marine Mania weathered limestone & verdigris Mermaid Statue
      ctx.fillStyle = '#73858a';
      ctx.beginPath();
      ctx.ellipse(36, 62, 16, 6.5, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#314247';
      ctx.lineWidth = 1.2;
      ctx.stroke();
      ctx.fillStyle = '#9bb0b5';
      ctx.fillRect(27, 50, 18, 12);
      ctx.strokeRect(27, 50, 18, 12);
      // Curved mermaid statue tail + figure with turquoise sea patina
      ctx.fillStyle = '#6ec2b8';
      ctx.beginPath();
      ctx.ellipse(34, 47, 9, 5, -0.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#8ad6cc';
      ctx.beginPath();
      ctx.ellipse(37, 36, 5.2, 8.5, 0.1, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(38, 25, 4.4, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#d9efeb';
      ctx.fillRect(35, 22, 2.5, 2.5);
    } else if (id === 'lion_rock') {
      // Sun-warmed tiered Pride Rock perch
      ctx.fillStyle = '#997546';
      ctx.beginPath();
      ctx.moveTo(14, 66);
      ctx.lineTo(24, 48);
      ctx.lineTo(48, 44);
      ctx.lineTo(58, 60);
      ctx.lineTo(36, 70);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = '#4a351b';
      ctx.lineWidth = 1.2;
      ctx.stroke();
      // Lit upper sunning ledge
      ctx.fillStyle = '#d9b578';
      ctx.beginPath();
      ctx.moveTo(22, 49);
      ctx.lineTo(38, 37);
      ctx.lineTo(54, 43);
      ctx.lineTo(44, 52);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    } else if (id === 'sunken_log') {
      // Moss-draped hollow timber log
      ctx.fillStyle = '#6e4724';
      ctx.beginPath();
      ctx.ellipse(36, 58, 22, 8.5, -0.22, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#331e0c';
      ctx.lineWidth = 1.2;
      ctx.stroke();
      // Dark hollow end opening
      ctx.fillStyle = '#241407';
      ctx.beginPath();
      ctx.ellipse(53, 54, 5.2, 7.2, -0.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#9e703f';
      ctx.lineWidth = 1.6;
      ctx.stroke();
      // Emerald moss tufts
      ctx.fillStyle = '#4a8535';
      ctx.beginPath();
      ctx.ellipse(30, 52, 8, 3.2, -0.2, 0, Math.PI * 2);
      ctx.ellipse(42, 50, 5.5, 2.4, -0.1, 0, Math.PI * 2);
      ctx.fill();
    } else if (id === 'enrichment_ball') {
      // Bright striped zoo enrichment play ball
      const grad = ctx.createRadialGradient(31, 51, 2, 35, 56, 12);
      grad.addColorStop(0, '#ff8e6e');
      grad.addColorStop(0.55, '#e04832');
      grad.addColorStop(1, '#8c2214');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(35, 56, 11, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#4a1109';
      ctx.lineWidth = 1.2;
      ctx.stroke();
      ctx.strokeStyle = '#f7d859';
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      ctx.arc(35, 56, 7.2, -0.5, 2.1);
      ctx.stroke();
    } else if (id === 'jungle_gym') {
      // Multi-level timber climbing gym with rope & platform
      ctx.strokeStyle = '#5e3b1b';
      ctx.lineWidth = 3.2;
      ctx.beginPath();
      ctx.moveTo(22, 66);
      ctx.lineTo(22, 34);
      ctx.moveTo(48, 66);
      ctx.lineTo(48, 34);
      ctx.moveTo(35, 70);
      ctx.lineTo(35, 42);
      ctx.stroke();
      // Elevated wooden perch deck
      ctx.fillStyle = '#b58042';
      ctx.beginPath();
      ctx.moveTo(19, 39);
      ctx.lineTo(35, 31);
      ctx.lineTo(52, 39);
      ctx.lineTo(35, 47);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = '#4a2d12';
      ctx.lineWidth = 1.2;
      ctx.stroke();
      // Hanging climbing rope & tire swing
      ctx.strokeStyle = '#d4bc85';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(29, 44);
      ctx.lineTo(29, 55);
      ctx.stroke();
      ctx.strokeStyle = '#2a2e33';
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      ctx.arc(29, 58, 4.5, 0, Math.PI * 2);
      ctx.stroke();
    }

    return canvas;
  }

  private buildBuildingSprites(): void {
    for (const cfg of ALL_BUILDINGS) {
      this.buildingSprites.set(cfg.id, this.renderBuilding(cfg.id));
    }
  }

  /**
   * Authentic 2001/2003 Zoo Tycoon cream-clapboard & cedar-shingle shops
   * with iconic oversized 3D rooftop signs (directly inspired by photo-1.png's Burger & Drink Stands!).
   */
  private renderBuilding(id: BuildingId): HTMLCanvasElement {
    const w = 84;
    const h = 84;
    const canvas = createCanvas(w, h);
    const ctx = canvas.getContext('2d')!;
    const cx = 42;

    if (id === 'show_grandstand') {
      ctx.fillStyle = 'rgba(14, 22, 12, 0.4)';
      ctx.beginPath();
      ctx.ellipse(cx + 3, 71, 31, 12.5, 0.08, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#c4cfd6';
      ctx.beginPath();
      ctx.moveTo(12, 62);
      ctx.lineTo(cx, 75);
      ctx.lineTo(72, 62);
      ctx.lineTo(cx, 50);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = '#53626e';
      ctx.lineWidth = 1.2;
      ctx.stroke();

      for (let row = 0; row < 3; row++) {
        const yOff = row * 7.5;
        ctx.fillStyle = row % 2 === 0 ? '#206896' : '#3286bd';
        ctx.beginPath();
        ctx.moveTo(16 + row * 2, 57 - yOff);
        ctx.lineTo(cx, 67 - yOff);
        ctx.lineTo(68 - row * 2, 57 - yOff);
        ctx.lineTo(cx, 48 - yOff);
        ctx.closePath();
        ctx.fill();
        ctx.strokeStyle = '#154666';
        ctx.lineWidth = 0.9;
        ctx.stroke();
      }
      ctx.strokeStyle = '#eef5fa';
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.moveTo(20, 46);
      ctx.lineTo(20, 22);
      ctx.moveTo(64, 46);
      ctx.lineTo(64, 22);
      ctx.stroke();
      // Striped marine canopy
      ctx.fillStyle = '#19567d';
      ctx.beginPath();
      ctx.moveTo(14, 26);
      ctx.lineTo(cx, 13);
      ctx.lineTo(70, 26);
      ctx.lineTo(cx, 37);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = '#ebc052';
      ctx.lineWidth = 2;
      ctx.stroke();
      // Pennant flag on apex
      ctx.strokeStyle = '#eef5fa';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(cx, 13);
      ctx.lineTo(cx, 5);
      ctx.stroke();
      ctx.fillStyle = '#f2be3d';
      ctx.beginPath();
      ctx.moveTo(cx, 5);
      ctx.lineTo(cx + 9, 8);
      ctx.lineTo(cx, 11);
      ctx.closePath();
      ctx.fill();
      return canvas;
    }

    if (id === 'park_bench') {
      ctx.fillStyle = 'rgba(14, 20, 10, 0.34)';
      ctx.beginPath();
      ctx.ellipse(cx + 2, 68, 16, 6, 0, 0, Math.PI * 2);
      ctx.fill();
      // Dark wrought-iron scrolled frame legs
      ctx.fillStyle = '#252a2e';
      ctx.fillRect(28, 59, 3.2, 9);
      ctx.fillRect(50, 58, 3.2, 9);
      ctx.strokeStyle = '#1c2024';
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.moveTo(27, 57);
      ctx.lineTo(27, 68);
      ctx.moveTo(52, 56);
      ctx.lineTo(52, 67);
      ctx.stroke();
      // Multi-slat cedar seat
      ctx.fillStyle = '#a87139';
      ctx.beginPath();
      ctx.moveTo(24, 60);
      ctx.lineTo(44, 51);
      ctx.lineTo(56, 56);
      ctx.lineTo(36, 65);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = '#4f3113';
      ctx.lineWidth = 1;
      ctx.stroke();
      // Slatted backrest
      ctx.fillStyle = '#8a5928';
      ctx.beginPath();
      ctx.moveTo(24, 52);
      ctx.lineTo(44, 43);
      ctx.lineTo(44, 51);
      ctx.lineTo(24, 60);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.strokeStyle = '#5e3b17';
      ctx.beginPath();
      ctx.moveTo(24, 56);
      ctx.lineTo(44, 47);
      ctx.stroke();
      return canvas;
    }

    if (id === 'trash_can') {
      ctx.fillStyle = 'rgba(14, 20, 10, 0.34)';
      ctx.beginPath();
      ctx.ellipse(cx + 2, 69, 10, 4.6, 0, 0, Math.PI * 2);
      ctx.fill();
      // Slatted classic hunter-green wood zoo bin with brass band
      ctx.fillStyle = '#2e5932';
      ctx.fillRect(34, 49, 16, 19);
      ctx.strokeStyle = '#163018';
      ctx.lineWidth = 1.1;
      ctx.strokeRect(34, 49, 16, 19);
      ctx.fillStyle = '#3f7344';
      ctx.fillRect(35, 50, 5.5, 17);
      ctx.fillStyle = '#c9a34c';
      ctx.fillRect(34, 56, 16, 2.2);
      // Domed dark-iron top lid
      ctx.fillStyle = '#203b23';
      ctx.beginPath();
      ctx.ellipse(cx, 49, 8.5, 4.2, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#0e1f10';
      ctx.stroke();
      ctx.fillStyle = '#111a12';
      ctx.beginPath();
      ctx.ellipse(cx, 48.5, 4.6, 1.8, 0, 0, Math.PI * 2);
      ctx.fill();
      return canvas;
    }

    if (id === 'donation_box') {
      ctx.fillStyle = 'rgba(14, 20, 10, 0.34)';
      ctx.beginPath();
      ctx.ellipse(cx + 2, 69, 10.5, 4.8, 0, 0, Math.PI * 2);
      ctx.fill();
      // Pedestal post
      ctx.fillStyle = '#2d4f2e';
      ctx.fillRect(38, 53, 8, 15);
      ctx.strokeStyle = '#142916';
      ctx.lineWidth = 1.1;
      ctx.strokeRect(38, 53, 8, 15);
      // Angled wooden & brass donation box chest
      ctx.fillStyle = '#3c6e3d';
      ctx.fillRect(31, 41, 22, 14);
      ctx.strokeRect(31, 41, 22, 14);
      // Golden coin slot plaque
      ctx.fillStyle = '#e5bc4c';
      ctx.fillRect(33, 43, 18, 4.5);
      ctx.fillStyle = '#2b200a';
      ctx.fillRect(38, 44.5, 8, 1.8);
      // Coin emblem ($)
      ctx.fillStyle = '#f7d86a';
      ctx.beginPath();
      ctx.arc(cx, 51, 3.3, 0, Math.PI * 2);
      ctx.fill();
      return canvas;
    }

    // Authentic 2001/2003 cream-clapboard & pitched cedar-shingle booth (photo-1.png style!)
    const wallLeft =
      id === 'restroom' ? '#d9e3e8' : id === 'gift_shop' ? '#efe2c6' : '#f2ead4';
    const wallRight =
      id === 'restroom' ? '#b0bec7' : id === 'gift_shop' ? '#c9ba9b' : '#ccc2a9';
    const roofLight =
      id === 'gift_shop'
        ? '#397546'
        : id === 'restroom'
          ? '#4b7a9c'
          : '#a86e3b'; // classic warm cedar shingle on Burger & Drink stands (photo-1.png!)
    const roofDark =
      id === 'gift_shop'
        ? '#234d2c'
        : id === 'restroom'
          ? '#315570'
          : '#784a23';

    // Cast ground shadow
    ctx.fillStyle = 'rgba(12, 18, 10, 0.42)';
    ctx.beginPath();
    ctx.ellipse(cx + 5, 71, 29, 12.5, 0.08, 0, Math.PI * 2);
    ctx.fill();

    // Cut-stone foundation plinth
    ctx.fillStyle = '#858076';
    ctx.beginPath();
    ctx.moveTo(15, 62);
    ctx.lineTo(cx, 74);
    ctx.lineTo(69, 62);
    ctx.lineTo(cx, 51);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = '#47433c';
    ctx.lineWidth = 1.1;
    ctx.stroke();

    // Left sunlit cream clapboard wall
    ctx.fillStyle = wallLeft;
    ctx.beginPath();
    ctx.moveTo(17, 60);
    ctx.lineTo(cx, 71);
    ctx.lineTo(cx, 41);
    ctx.lineTo(17, 30);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = '#5c4932';
    ctx.lineWidth = 1.1;
    ctx.stroke();

    // Subtle vertical clapboard plank lines on left wall
    ctx.strokeStyle = 'rgba(110, 92, 66, 0.35)';
    ctx.lineWidth = 0.85;
    for (let i = 1; i <= 5; i++) {
      const f = i / 6;
      const lx = 17 + (cx - 17) * f;
      const topY = 30 + (41 - 30) * f;
      const botY = 60 + (71 - 60) * f;
      ctx.beginPath();
      ctx.moveTo(lx, topY);
      ctx.lineTo(lx, botY);
      ctx.stroke();
    }

    // Right shaded cream clapboard wall
    ctx.fillStyle = wallRight;
    ctx.beginPath();
    ctx.moveTo(cx, 71);
    ctx.lineTo(67, 60);
    ctx.lineTo(67, 30);
    ctx.lineTo(cx, 41);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = '#5c4932';
    ctx.lineWidth = 1.1;
    ctx.stroke();

    // Timber corner posts & lower wainscot trim
    ctx.strokeStyle = '#5e3c1f';
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.moveTo(17, 31);
    ctx.lineTo(17, 60);
    ctx.moveTo(cx, 41);
    ctx.lineTo(cx, 71);
    ctx.moveTo(67, 31);
    ctx.lineTo(67, 60);
    ctx.stroke();

    // Front-left or Front-right service window / awning (matching photo-1.png counter!)
    if (id === 'restroom') {
      // Twin recessed wood doors on left & right walls
      ctx.fillStyle = '#47301b';
      ctx.beginPath();
      ctx.moveTo(23, 62);
      ctx.lineTo(31, 66);
      ctx.lineTo(31, 50);
      ctx.lineTo(23, 46);
      ctx.closePath();
      ctx.fill();
      ctx.beginPath();
      ctx.moveTo(52, 66);
      ctx.lineTo(60, 62);
      ctx.lineTo(60, 46);
      ctx.lineTo(52, 50);
      ctx.closePath();
      ctx.fill();
      // Classic blue/white Restroom plaque
      ctx.fillStyle = '#25608c';
      ctx.beginPath();
      ctx.roundRect(44, 41, 18, 10, 2);
      ctx.fill();
      ctx.strokeStyle = '#eef6fc';
      ctx.lineWidth = 1;
      ctx.stroke();
      ctx.fillStyle = '#ffffff';
      ctx.font = '800 7.5px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('WC', 53, 48.5);
    } else {
      // Recessed dark service counter window on right wall
      ctx.fillStyle = '#261b12';
      ctx.beginPath();
      ctx.moveTo(45, 58);
      ctx.lineTo(63, 50);
      ctx.lineTo(63, 39);
      ctx.lineTo(45, 47);
      ctx.closePath();
      ctx.fill();
      // Warm interior menu glow
      ctx.fillStyle = '#5c4128';
      ctx.beginPath();
      ctx.moveTo(47, 55);
      ctx.lineTo(61, 49);
      ctx.lineTo(61, 43);
      ctx.lineTo(47, 49);
      ctx.closePath();
      ctx.fill();
      // Counter shelf ledge
      ctx.strokeStyle = '#f7eed7';
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.moveTo(44, 59);
      ctx.lineTo(64, 50);
      ctx.stroke();

      // Colorful striped shop awning over the counter!
      const stripeA =
        id === 'burger_stand' ? '#b83227' : id === 'lemonade_kiosk' ? '#d94132' : '#2a6b39';
      const stripeB = '#f7eed7';
      for (let s = 0; s < 4; s++) {
        const f0 = s / 4;
        const f1 = (s + 1) / 4;
        ctx.fillStyle = s % 2 === 0 ? stripeA : stripeB;
        ctx.beginPath();
        ctx.moveTo(44 + 20 * f0, 44 - 9 * f0);
        ctx.lineTo(44 + 20 * f1, 44 - 9 * f1);
        ctx.lineTo(46 + 20 * f1, 49 - 9 * f1);
        ctx.lineTo(46 + 20 * f0, 49 - 9 * f0);
        ctx.closePath();
        ctx.fill();
      }

      // Secondary menu board on left wall (just like photo-1.png!)
      ctx.fillStyle = '#2e2217';
      ctx.beginPath();
      ctx.moveTo(22, 46);
      ctx.lineTo(35, 52);
      ctx.lineTo(35, 43);
      ctx.lineTo(22, 37);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = '#d4aa52';
      ctx.lineWidth = 1;
      ctx.stroke();
    }

    // Overhanging pitched wood-shingle roof (left lit slope + right shaded slope)
    ctx.fillStyle = roofLight;
    ctx.beginPath();
    ctx.moveTo(12, 33);
    ctx.lineTo(cx, 16);
    ctx.lineTo(cx, 44);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = roofDark;
    ctx.beginPath();
    ctx.moveTo(cx, 16);
    ctx.lineTo(72, 33);
    ctx.lineTo(cx, 44);
    ctx.closePath();
    ctx.fill();

    // Horizontal shingle course texture lines on both roof slopes
    ctx.strokeStyle = 'rgba(42, 22, 9, 0.42)';
    ctx.lineWidth = 0.9;
    for (const frac of [0.28, 0.52, 0.76]) {
      ctx.beginPath();
      ctx.moveTo(cx - (cx - 12) * frac, 16 + (33 - 16) * frac);
      ctx.lineTo(cx, 16 + (44 - 16) * frac);
      ctx.lineTo(cx + (72 - cx) * frac, 16 + (33 - 16) * frac);
      ctx.stroke();
    }
    ctx.strokeStyle = '#38200d';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(12, 33);
    ctx.lineTo(cx, 16);
    ctx.lineTo(72, 33);
    ctx.lineTo(cx, 44);
    ctx.closePath();
    ctx.stroke();

    // ICONIC OVERSIZED 2001/2003 3D ROOFTOP PROPS (directly modeled after photo-1.png!)
    if (id === 'burger_stand') {
      // Giant tilted 3D Sesame-Seed Hamburger mounted on the roof!
      ctx.save();
      ctx.translate(cx - 2, 20);
      ctx.rotate(-0.14);
      // Roof shadow under burger
      ctx.fillStyle = 'rgba(20, 12, 6, 0.35)';
      ctx.beginPath();
      ctx.ellipse(2, 9, 11.5, 4, 0, 0, Math.PI * 2);
      ctx.fill();
      // Bottom golden bun
      ctx.fillStyle = '#cf8e34';
      ctx.beginPath();
      ctx.roundRect(-10.5, 4, 21, 4.5, 2.5);
      ctx.fill();
      ctx.strokeStyle = '#4f2d0d';
      ctx.lineWidth = 1;
      ctx.stroke();
      // Juicy dark patty + melted cheddar cheese + lettuce & tomato
      ctx.fillStyle = '#592912';
      ctx.beginPath();
      ctx.roundRect(-11.5, 0.5, 23, 4.2, 2);
      ctx.fill();
      ctx.fillStyle = '#f7c931';
      ctx.fillRect(-10.5, -0.5, 21, 2);
      ctx.fillStyle = '#d93829';
      ctx.fillRect(-9.5, -2, 19, 1.8);
      ctx.fillStyle = '#5db837';
      ctx.fillRect(-11, -3.2, 22, 2);
      // Domed glossy top bun with sesame seeds
      const bunGrad = ctx.createRadialGradient(-3, -7, 1, 0, -4, 12);
      bunGrad.addColorStop(0, '#f5c76e');
      bunGrad.addColorStop(0.6, '#d99636');
      bunGrad.addColorStop(1, '#9c6219');
      ctx.fillStyle = bunGrad;
      ctx.beginPath();
      ctx.ellipse(0, -2.5, 11, 7.2, 0, Math.PI, 0);
      ctx.fill();
      ctx.strokeStyle = '#522f0c';
      ctx.stroke();
      ctx.fillStyle = '#fff6d6';
      for (const [sx, sy] of [
        [-5, -6.5],
        [-1, -8],
        [3.5, -6.8],
        [-2.5, -4.8],
        [2, -4.6],
      ]) {
        ctx.fillRect(sx, sy, 1.5, 1);
      }
      ctx.restore();
    } else if (id === 'lemonade_kiosk') {
      // Giant tilted Red-and-White Striped Soda/Lemonade Cup with Bent Straw (just like photo-1.png!)
      ctx.save();
      ctx.translate(cx + 1, 18);
      ctx.rotate(0.14);
      // Bent white drinking straw
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 2.4;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(1, -6);
      ctx.lineTo(3, -14);
      ctx.lineTo(9, -15.5);
      ctx.stroke();
      ctx.strokeStyle = '#9eaab2';
      ctx.lineWidth = 0.7;
      ctx.stroke();
      // Tapered striped cup body
      ctx.fillStyle = '#f7f3e8';
      ctx.beginPath();
      ctx.moveTo(-8, -6);
      ctx.lineTo(8, -6);
      ctx.lineTo(5.8, 9);
      ctx.lineTo(-5.8, 9);
      ctx.closePath();
      ctx.fill();
      // Bold classic red vertical stripes
      ctx.fillStyle = '#d13429';
      ctx.beginPath();
      ctx.moveTo(-5.5, -6);
      ctx.lineTo(-2.5, -6);
      ctx.lineTo(-2, 9);
      ctx.lineTo(-4.3, 9);
      ctx.closePath();
      ctx.fill();
      ctx.beginPath();
      ctx.moveTo(1.8, -6);
      ctx.lineTo(4.8, -6);
      ctx.lineTo(3.6, 9);
      ctx.lineTo(1.2, 9);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = '#4a1b16';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(-8, -6);
      ctx.lineTo(8, -6);
      ctx.lineTo(5.8, 9);
      ctx.lineTo(-5.8, 9);
      ctx.closePath();
      ctx.stroke();
      // White dome lid + sunny yellow lemon slice garnish
      ctx.fillStyle = '#eef4f7';
      ctx.beginPath();
      ctx.ellipse(0, -6, 9, 2.8, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#6c7c85';
      ctx.stroke();
      ctx.fillStyle = '#f5d236';
      ctx.beginPath();
      ctx.arc(-6.5, -6.5, 4, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#9c7811';
      ctx.stroke();
      ctx.restore();
    } else if (id === 'gift_shop') {
      // Giant wrapped gold gift box with red ribbon bow on roof
      ctx.save();
      ctx.translate(cx, 17);
      ctx.fillStyle = '#e8b948';
      ctx.fillRect(-8, -4, 16, 12);
      ctx.strokeStyle = '#5c3c0d';
      ctx.lineWidth = 1.1;
      ctx.strokeRect(-8, -4, 16, 12);
      ctx.fillStyle = '#cf3529';
      ctx.fillRect(-2, -4, 4, 12);
      ctx.fillRect(-8, 0.5, 16, 3.2);
      // Ribbon bow loops
      ctx.beginPath();
      ctx.ellipse(-3.5, -6, 3.8, 2.2, -0.3, 0, Math.PI * 2);
      ctx.ellipse(3.5, -6, 3.8, 2.2, 0.3, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    return canvas;
  }

  /**
   * Renders crisp miniature isometric Fence, Electric Fence, Gate, and Tank Wall thumbnails
   * so Exhibits drawers display real visual previews instead of plain text letters!
   */
  private buildFenceThumbSprites(): void {
    for (const cfg of ALL_FENCES) {
      const c = createCanvas(56, 48);
      const ctx = c.getContext('2d')!;
      const x1 = 9;
      const y1 = 36;
      const x2 = 47;
      const y2 = 24;
      const h = Math.min(22, Math.max(12, cfg.heightPx * 0.92));

      // Ground grass diamond strip under fence
      ctx.fillStyle = cfg.isTankWall ? '#246f91' : '#4f7a32';
      ctx.beginPath();
      ctx.moveTo(4, 36);
      ctx.lineTo(48, 22);
      ctx.lineTo(54, 28);
      ctx.lineTo(10, 42);
      ctx.closePath();
      ctx.fill();

      if (cfg.id === 'exhibit_gate') {
        const mx = (x1 + x2) * 0.5;
        const my = (y1 + y2) * 0.5;
        ctx.fillStyle = 'rgba(92, 114, 136, 0.45)';
        ctx.beginPath();
        ctx.moveTo(x1, y1);
        ctx.lineTo(x2, y2);
        ctx.lineTo(x2, y2 - h);
        ctx.quadraticCurveTo(mx, my - h - 10, x1, y1 - h);
        ctx.closePath();
        ctx.fill();
        ctx.strokeStyle = '#385069';
        ctx.lineWidth = 2.6;
        ctx.stroke();
        ctx.strokeStyle = '#8fa8c2';
        ctx.lineWidth = 1.2;
        for (const f of [0.25, 0.5, 0.75]) {
          const bx = x1 + (x2 - x1) * f;
          const by = y1 + (y2 - y1) * f;
          ctx.beginPath();
          ctx.moveTo(bx, by);
          ctx.lineTo(bx, by - h - (f === 0.5 ? 4 : 2));
          ctx.stroke();
        }
      } else if (cfg.id === 'tank_portal') {
        ctx.fillStyle = 'rgba(62, 190, 214, 0.85)';
        ctx.beginPath();
        ctx.moveTo(x1, y1);
        ctx.lineTo(x2, y2);
        ctx.lineTo(x2, y2 - h);
        ctx.lineTo(x1, y1 - h);
        ctx.closePath();
        ctx.fill();
        ctx.strokeStyle = '#d9f8ff';
        ctx.lineWidth = 2.2;
        ctx.stroke();
      } else if (cfg.isTankWall) {
        const isGlass = cfg.id === 'tank_plexiglass';
        ctx.fillStyle = isGlass ? 'rgba(92, 204, 240, 0.62)' : '#8fa1ad';
        ctx.beginPath();
        ctx.moveTo(x1, y1);
        ctx.lineTo(x2, y2);
        ctx.lineTo(x2, y2 - h);
        ctx.lineTo(x1, y1 - h);
        ctx.closePath();
        ctx.fill();
        ctx.strokeStyle = isGlass ? '#d9faff' : '#4a5a66';
        ctx.lineWidth = 2;
        ctx.stroke();
      } else if (cfg.isElectrified) {
        ctx.fillStyle = 'rgba(54, 66, 76, 0.55)';
        ctx.beginPath();
        ctx.moveTo(x1, y1);
        ctx.lineTo(x2, y2);
        ctx.lineTo(x2, y2 - h);
        ctx.lineTo(x1, y1 - h);
        ctx.closePath();
        ctx.fill();
        ctx.strokeStyle = '#f5ca3d';
        ctx.lineWidth = 1.7;
        for (const frac of [0.3, 0.6, 0.9]) {
          ctx.beginPath();
          ctx.moveTo(x1, y1 - h * frac);
          ctx.lineTo(x2, y2 - h * frac);
          ctx.stroke();
        }
        ctx.strokeStyle = '#2c353d';
        ctx.lineWidth = 3;
        for (const f of [0, 0.5, 1]) {
          const bx = x1 + (x2 - x1) * f;
          const by = y1 + (y2 - y1) * f;
          ctx.beginPath();
          ctx.moveTo(bx, by);
          ctx.lineTo(bx, by - h - 2);
          ctx.stroke();
        }
      } else if (cfg.id === 'wooden_post') {
        ctx.strokeStyle = '#9c6834';
        ctx.lineWidth = 2.6;
        for (const frac of [0.35, 0.78]) {
          ctx.beginPath();
          ctx.moveTo(x1, y1 - h * frac);
          ctx.lineTo(x2, y2 - h * frac);
          ctx.stroke();
        }
        ctx.strokeStyle = '#5c3818';
        ctx.lineWidth = 3.2;
        for (const f of [0, 0.5, 1]) {
          const bx = x1 + (x2 - x1) * f;
          const by = y1 + (y2 - y1) * f;
          ctx.beginPath();
          ctx.moveTo(bx, by);
          ctx.lineTo(bx, by - h);
          ctx.stroke();
        }
      } else if (cfg.id === 'concrete_wall') {
        ctx.fillStyle = '#adb4ba';
        ctx.beginPath();
        ctx.moveTo(x1, y1);
        ctx.lineTo(x2, y2);
        ctx.lineTo(x2, y2 - h);
        ctx.lineTo(x1, y1 - h);
        ctx.closePath();
        ctx.fill();
        ctx.strokeStyle = '#5d656b';
        ctx.lineWidth = 1.6;
        ctx.stroke();
      } else if (cfg.id === 'viewing_glass') {
        ctx.fillStyle = 'rgba(155, 224, 245, 0.55)';
        ctx.beginPath();
        ctx.moveTo(x1, y1);
        ctx.lineTo(x2, y2);
        ctx.lineTo(x2, y2 - h);
        ctx.lineTo(x1, y1 - h);
        ctx.closePath();
        ctx.fill();
        ctx.strokeStyle = '#e3f9ff';
        ctx.lineWidth = 1.8;
        ctx.stroke();
      } else {
        // Classic iron-bar / chain-link fence (photo-1.png style!)
        ctx.fillStyle = 'rgba(170, 182, 192, 0.25)';
        ctx.beginPath();
        ctx.moveTo(x1, y1);
        ctx.lineTo(x2, y2);
        ctx.lineTo(x2, y2 - h);
        ctx.lineTo(x1, y1 - h);
        ctx.closePath();
        ctx.fill();
        ctx.strokeStyle = '#404a52';
        ctx.lineWidth = 1.3;
        for (const f of [0.16, 0.33, 0.5, 0.67, 0.84]) {
          const bx = x1 + (x2 - x1) * f;
          const by = y1 + (y2 - y1) * f;
          ctx.beginPath();
          ctx.moveTo(bx, by);
          ctx.lineTo(bx, by - h);
          ctx.stroke();
        }
        ctx.strokeStyle = '#293036';
        ctx.lineWidth = 2.2;
        ctx.beginPath();
        ctx.moveTo(x1, y1);
        ctx.lineTo(x1, y1 - h);
        ctx.lineTo(x2, y2 - h);
        ctx.lineTo(x2, y2);
        ctx.moveTo(x1, y1 - h * 0.5);
        ctx.lineTo(x2, y2 - h * 0.5);
        ctx.stroke();
      }

      this.fenceThumbSprites.set(cfg.id, c);
    }
  }

  private buildEntranceGateSprite(): HTMLCanvasElement {
    const w = 196;
    const h = 130;
    const canvas = createCanvas(w, h);
    const ctx = canvas.getContext('2d')!;
    const rand = mulberry32(901);

    ctx.fillStyle = 'rgba(14, 22, 12, 0.34)';
    ctx.beginPath();
    ctx.ellipse(w / 2 + 6, h - 18, 78, 22, 0, 0, Math.PI * 2);
    ctx.fill();

    const drawPillar = (cx: number, baseY: number) => {
      ctx.fillStyle = '#cbb68e';
      ctx.beginPath();
      ctx.moveTo(cx - 17, baseY - 6);
      ctx.lineTo(cx, baseY + 2);
      ctx.lineTo(cx, baseY - 52);
      ctx.lineTo(cx - 17, baseY - 60);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#9e8862';
      ctx.beginPath();
      ctx.moveTo(cx, baseY + 2);
      ctx.lineTo(cx + 17, baseY - 6);
      ctx.lineTo(cx + 17, baseY - 60);
      ctx.lineTo(cx, baseY - 52);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#e6d6b5';
      ctx.beginPath();
      ctx.moveTo(cx, baseY - 70);
      ctx.lineTo(cx + 19, baseY - 61);
      ctx.lineTo(cx, baseY - 52);
      ctx.lineTo(cx - 19, baseY - 61);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#245931';
      ctx.beginPath();
      ctx.moveTo(cx, baseY - 82);
      ctx.lineTo(cx + 15, baseY - 63);
      ctx.lineTo(cx, baseY - 55);
      ctx.lineTo(cx - 15, baseY - 63);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = '#c9a349';
      ctx.lineWidth = 1.4;
      ctx.stroke();
    };

    drawPillar(w / 2 - 52, h - 22);
    drawPillar(w / 2 + 52, h - 22);

    // Classic twin Ticket Booths flanking the entrance archway!
    const drawTicketBooth = (bx: number, by: number) => {
      // Booth body
      ctx.fillStyle = '#f2e8cf';
      ctx.fillRect(bx - 12, by - 28, 24, 24);
      ctx.strokeStyle = '#5c462a';
      ctx.lineWidth = 1.1;
      ctx.strokeRect(bx - 12, by - 28, 24, 24);
      // Ticket window glass & sill
      ctx.fillStyle = '#33536b';
      ctx.fillRect(bx - 7.5, by - 23, 15, 10);
      ctx.fillStyle = '#c9a349';
      ctx.fillRect(bx - 9, by - 13, 18, 2.5);
      // Forest-green pitched ticket booth roof
      ctx.fillStyle = '#245931';
      ctx.beginPath();
      ctx.moveTo(bx, by - 40);
      ctx.lineTo(bx + 16, by - 27);
      ctx.lineTo(bx - 16, by - 27);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = '#d9b152';
      ctx.lineWidth = 1.1;
      ctx.stroke();
    };
    drawTicketBooth(w / 2 - 74, h - 18);
    drawTicketBooth(w / 2 + 74, h - 18);

    // Ornate wrought-iron & timber archway crossbeam
    ctx.fillStyle = '#5c3b1e';
    ctx.fillRect(w / 2 - 54, h - 82, 108, 14);
    ctx.fillStyle = '#855a30';
    ctx.fillRect(w / 2 - 54, h - 84, 108, 4.5);

    // Classic embossed hunter-green & gold ZOO plaque
    ctx.fillStyle = '#1b4726';
    ctx.beginPath();
    ctx.roundRect(w / 2 - 44, h - 102, 88, 30, 8);
    ctx.fill();
    ctx.strokeStyle = '#d9b152';
    ctx.lineWidth = 2.8;
    ctx.stroke();

    ctx.fillStyle = '#fdf3d2';
    ctx.font = '800 15px "Fredoka", system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('ZOO', w / 2, h - 86);

    // Lush ornamental shrubbery flanking the ticket booths
    drawFoliageCluster(ctx, w / 2 - 89, h - 22, 9, 6, '#1b3d17', '#2f6124', '#51873a', rand, 18);
    drawFoliageCluster(ctx, w / 2 + 89, h - 22, 9, 6, '#1b3d17', '#2f6124', '#51873a', rand, 18);

    return canvas;
  }
}
