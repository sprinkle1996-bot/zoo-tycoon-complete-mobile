import { glowOf } from '../render/Motion';
import { GROUND_SURFACES, PATH_SURFACES, surfaceCanvas, surfacePixels, type Surface, type SurfaceTile } from '../render/groundPatterns';
import { drawAviaryWall } from '../render/AviaryArt';
import { PERIOD, renderGroundTile } from '../render/groundTexture';
import { modelSprites, spriteWorker } from '../render/ModelSprites';
import {
  ALL_FENCES,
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
  private pathSprites = new Map<string, HTMLCanvasElement>();
  /** Tiles drawn ahead and not used yet. */
  private readyTiles = new Map<string, Uint8ClampedArray<ArrayBuffer>>();
  private groundTiles = new Map<string, HTMLCanvasElement>();
  private fenceThumbSprites = new Map<FenceId, HTMLCanvasElement>();
  private thumbUrlCache = new Map<string, string>();

  readonly entranceGateSprite: HTMLCanvasElement;
  readonly dinoEggSprite: HTMLCanvasElement;
  readonly plazaFountainSprite: HTMLCanvasElement;
  readonly flowerHedgeSprite: HTMLCanvasElement;

  constructor() {
    this.drawGroundAhead();
    this.buildFenceThumbSprites();
    this.entranceGateSprite = this.buildEntranceGateSprite();
    this.dinoEggSprite = this.buildDinoEggSprite();
    this.plazaFountainSprite = this.buildPlazaFountainSprite();
    this.flowerHedgeSprite = this.buildFlowerHedgeSprite();
  }

  /** Draws the patterned grounds and paths in the background, so the first use of one never causes a hitch. */
  private drawGroundAhead(): void {
    try {
      const worker = spriteWorker();
      worker.onmessage = (e: MessageEvent<SurfaceTile | 'done'>) => {
        if (e.data === 'done') worker.terminate();
        else this.readyTiles.set(e.data.key, e.data.data);
      };
      worker.onerror = () => worker.terminate();
      worker.postMessage('ground');
    } catch {
      // No worker here: each tile is drawn when it is first needed.
    }
  }

  private surfaceTile(surface: Surface, id: string, tx: number, ty: number): HTMLCanvasElement {
    const key = `${id}_${tx}_${ty}`;
    const ready = this.readyTiles.get(key);
    this.readyTiles.delete(key);
    return surfaceCanvas(ready ?? surfacePixels(surface, tx, ty));
  }

  getTerrainSprite(terrain: TerrainType, variant: number): HTMLCanvasElement {
    const key = `${terrain}_${variant & 3}`;
    let sprite = this.terrainSprites.get(key);
    if (!sprite) {
      const index = Math.max(0, TERRAIN_LIST.findIndex((t) => t.id === terrain));
      sprite = this.renderTerrainTile(TERRAIN_LIST[index], index * 131 + (variant & 3) * 47 + 11);
      this.terrainSprites.set(key, sprite);
    }
    return sprite;
  }

  /** Paving for one spot. Irregular kinds take a few tiles before they repeat. The key tells pieces apart. */
  getPathTile(path: PathType, viewX: number, viewY: number): { sprite: HTMLCanvasElement; key: string } {
    const surface = PATH_SURFACES[path];
    const period = surface?.period ?? 1;
    const tx = ((viewX % period) + period) % period;
    const ty = ((viewY % period) + period) % period;
    const key = `${path}${tx}_${ty}`;
    let sprite = this.pathSprites.get(key);
    if (!sprite) {
      const index = PATH_LIST.findIndex((p) => p.id === path);
      sprite = surface ? this.surfaceTile(surface, `path_${path}`, tx, ty) : this.renderPathTile(PATH_LIST[index], index * 59 + 23);
      this.pathSprites.set(key, sprite);
    }
    return { sprite, key };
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
      const surface = GROUND_SURFACES[terrain];
      tile = surface ? this.surfaceTile(surface, `ground_${terrain}`, tx, ty) : renderGroundTile(cfg, tx, ty);
      this.groundTiles.set(key, tile);
    }
    return tile;
  }

  private glows = new Map<HTMLCanvasElement, HTMLCanvasElement>();
  /** The glowing cracks in a tile of volcanic ash. */
  getGlow(viewX: number, viewY: number): HTMLCanvasElement {
    const tile = this.getGroundTile('volcanic_ash', viewX, viewY);
    let glow = this.glows.get(tile);
    if (!glow) this.glows.set(tile, (glow = glowOf(tile)));
    return glow;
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
    return modelSprites.animalPicture(id);
  }

  getBuildingThumbUrl(id: BuildingId): string {
    return modelSprites.buildingPicture(id);
  }

  getSceneryThumbUrl(id: SceneryId): string {
    return modelSprites.sceneryPicture(id);
  }

  getFenceThumbUrl(id: FenceId): string {
    return this.canvasToCachedUrl(`fence_${id}`, this.fenceThumbSprites.get(id));
  }

  getStaffThumbUrl(role: StaffRole): string {
    return modelSprites.staffPicture(role);
  }

  getTerrainThumbUrl(terrain: TerrainType): string {
    return this.canvasToCachedUrl(`ter_${terrain}`, this.getGroundTile(terrain, 0, 0));
  }

  getPathThumbUrl(path: PathType): string {
    return this.canvasToCachedUrl(`path_${path}`, this.getPathTile(path, 0, 0).sprite);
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
    } else if (cfg.id === 'slate_path') {
      // Four slabs to a tile, each its own shade, with pale joints
      for (const [u, v, tone] of [[0, 0, 0.1], [0.5, 0, 0], [0, 0.5, 0.05], [0.5, 0.5, 0.14]] as const) {
        const x = HALF_W + (u - v) * HALF_W;
        const y = (u + v) * HALF_H;
        ctx.fillStyle = tone > 0.08 ? cfg.accentColor : '#5f6b75';
        ctx.globalAlpha = 0.35;
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.lineTo(x + HALF_W * 0.5, y + HALF_H * 0.5);
        ctx.lineTo(x, y + HALF_H);
        ctx.lineTo(x - HALF_W * 0.5, y + HALF_H * 0.5);
        ctx.closePath();
        ctx.fill();
      }
      ctx.globalAlpha = 0.55;
      ctx.strokeStyle = cfg.edgeColor;
      ctx.lineWidth = 0.9;
      ctx.beginPath();
      ctx.moveTo(HALF_W * 0.5, HALF_H * 0.5);
      ctx.lineTo(HALF_W * 1.5, HALF_H * 1.5);
      ctx.moveTo(HALF_W * 1.5, HALF_H * 0.5);
      ctx.lineTo(HALF_W * 0.5, HALF_H * 1.5);
      ctx.stroke();
    } else if (cfg.id === 'boardwalk') {
      // Planks
      for (let k = 0; k < 8; k++) {
        ctx.fillStyle = [cfg.accentColor, '#9a6b3e', '#b48453', cfg.baseColor][(k * 3 + 1) % 4];
        ctx.globalAlpha = 0.75;
        const a = k / 8;
        const b2 = (k + 1) / 8;
        ctx.beginPath();
        ctx.moveTo(HALF_W + a * HALF_W, a * HALF_H);
        ctx.lineTo(HALF_W + b2 * HALF_W, b2 * HALF_H);
        ctx.lineTo(b2 * HALF_W, HALF_H + b2 * HALF_H);
        ctx.lineTo(a * HALF_W, HALF_H + a * HALF_H);
        ctx.closePath();
        ctx.fill();
        ctx.globalAlpha = 0.6;
        ctx.strokeStyle = cfg.edgeColor;
        ctx.lineWidth = 0.9;
        ctx.beginPath();
        ctx.moveTo(HALF_W + b2 * HALF_W, b2 * HALF_H);
        ctx.lineTo(b2 * HALF_W, HALF_H + b2 * HALF_H);
        ctx.stroke();
      }
    } else if (cfg.id === 'gravel_path') {
      for (let i = 0; i < 190; i++) {
        ctx.fillStyle = [cfg.accentColor, cfg.edgeColor, '#8d8a81', '#bdb8ad'][i % 4];
        ctx.globalAlpha = 0.5;
        ctx.fillRect(Math.round(rand() * TILE_W), Math.round(rand() * TILE_H), 1.5 + (i % 3) * 0.5, 1.4);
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

      if (cfg.isAviary) {
        // A little aviary with its dome
        const kind = cfg.id === 'aviary_glass' ? 'glass' : 'mesh';
        const base = [{ x: 28, y: 26 }, { x: 50, y: 35 }, { x: 28, y: 44 }, { x: 6, y: 35 }];
        const up = 19;
        ctx.fillStyle = '#4f7a32';
        ctx.beginPath();
        for (const p of base) ctx.lineTo(p.x, p.y);
        ctx.fill();
        drawAviaryWall(ctx, base[0], base[1], up, kind, 0, false, false);
        drawAviaryWall(ctx, base[3], base[0], up, kind, 0, false, false);
        ctx.fillStyle = kind === 'glass' ? 'rgba(190, 230, 244, 0.5)' : 'rgba(110, 160, 138, 0.42)';
        ctx.strokeStyle = kind === 'glass' ? '#6d7f88' : '#2f5a49';
        ctx.lineWidth = 1.3;
        ctx.beginPath();
        ctx.moveTo(6, 35 - up);
        ctx.bezierCurveTo(10, 0, 46, 0, 50, 35 - up);
        ctx.lineTo(28, 44 - up);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        ctx.beginPath();
        for (const [x, y] of [[17, 39.5], [28, 44], [39, 39.5]]) {
          ctx.moveTo(x, y - up);
          ctx.quadraticCurveTo(28 + (x - 28) * 0.9, 8, 28, 4);
        }
        ctx.stroke();
        drawAviaryWall(ctx, base[3], base[2], up, kind, 0, false, true);
        drawAviaryWall(ctx, base[2], base[1], up, kind, 0, false, true);
      } else if (cfg.id === 'exhibit_gate') {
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
        ctx.fillStyle = 'rgba(92, 204, 240, 0.62)';
        ctx.beginPath();
        ctx.moveTo(x1, y1);
        ctx.lineTo(x2, y2);
        ctx.lineTo(x2, y2 - h);
        ctx.lineTo(x1, y1 - h);
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = '#d9b077';
        ctx.fillRect(18, 7, 26, 4);
        for (const [color, wide] of [['#2f3c45', 4.4], ['#eef4f7', 2.2]] as const) {
          ctx.strokeStyle = color;
          ctx.lineWidth = wide;
          ctx.beginPath();
          ctx.moveTo(22, 35);
          ctx.lineTo(22, 3);
          ctx.moveTo(34, 31);
          ctx.lineTo(34, 1);
          for (let y = 30; y > 8; y -= 6) {
            ctx.moveTo(22, y);
            ctx.lineTo(34, y - 3.6);
          }
          ctx.stroke();
        }
      } else if (cfg.isTankWall) {
        const framed = cfg.id === 'tank_concrete';
        ctx.fillStyle = framed ? 'rgba(74, 180, 222, 0.66)' : 'rgba(92, 204, 240, 0.62)';
        ctx.beginPath();
        ctx.moveTo(x1, y1);
        ctx.lineTo(x2, y2);
        ctx.lineTo(x2, y2 - h);
        ctx.lineTo(x1, y1 - h);
        ctx.closePath();
        ctx.fill();
        ctx.strokeStyle = framed ? '#4d5f6c' : '#d9faff';
        ctx.lineWidth = framed ? 4.4 : 2;
        ctx.stroke();
        if (framed) {
          ctx.strokeStyle = '#c3d0d8';
          ctx.lineWidth = 1.8;
          ctx.stroke();
        }
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.6)';
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.moveTo(25, 30 - h * 0.72);
        ctx.lineTo(31, 29 - h * 0.25);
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
