import { ALL_ANIMALS, ALL_BUILDINGS, ALL_SCENERY } from '../data/catalog';
import { PATH_LIST } from '../data/paths';
import { TERRAIN_LIST } from '../data/terrain';
import { HALF_H, HALF_W, TILE_H, TILE_W } from '../engine/IsoMath';
import type { AnimalId, BuildingId, SceneryId } from '../types/entities';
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
    const lit = (lx - cx) / Math.max(1, rx) * -0.45 + (ly - cy) / Math.max(1, ry) * -0.65 + rand() * 0.55;
    ctx.fillStyle = lit > 0.32 ? light : lit > -0.18 ? mid : dark;
    ctx.beginPath();
    ctx.arc(lx, ly, rad, 0, Math.PI * 2);
    ctx.fill();
  }
}

export class SpriteCache {
  private terrainSprites = new Map<string, HTMLCanvasElement>();
  private pathSprites = new Map<PathType, HTMLCanvasElement>();
  private animalSprites = new Map<string, HTMLCanvasElement>();
  private scenerySprites = new Map<SceneryId, HTMLCanvasElement>();
  private buildingSprites = new Map<BuildingId, HTMLCanvasElement>();
  readonly entranceGateSprite: HTMLCanvasElement;
  readonly dinoEggSprite: HTMLCanvasElement;
  readonly plazaFountainSprite: HTMLCanvasElement;
  readonly flowerHedgeSprite: HTMLCanvasElement;

  constructor() {
    this.buildTerrainSprites();
    this.buildPathSprites();
    this.buildAnimalSprites();
    this.buildScenerySprites();
    this.buildBuildingSprites();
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

  getAnimalSprite(speciesId: string): HTMLCanvasElement {
    return this.animalSprites.get(speciesId) ?? this.animalSprites.get('african_lion')!;
  }

  getScenerySprite(sceneryId: SceneryId): HTMLCanvasElement {
    return this.scenerySprites.get(sceneryId)!;
  }

  getBuildingSprite(buildingId: BuildingId): HTMLCanvasElement {
    return this.buildingSprites.get(buildingId)!;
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
      // Soft organic ripples
      for (let i = 0; i < 16; i++) {
        const rx = 4 + rand() * (TILE_W - 14);
        const ry = 3 + rand() * (TILE_H - 6);
        const rw = 4 + rand() * 8;
        ctx.fillStyle = i % 3 === 0 ? cfg.lightColor : cfg.darkColor;
        ctx.globalAlpha = i % 3 === 0 ? 0.36 : 0.32;
        ctx.fillRect(Math.round(rx), Math.round(ry), Math.round(rw), 1.5);
      }
      ctx.fillStyle = cfg.accentColor;
      ctx.globalAlpha = 0.28;
      for (let i = 0; i < 6; i++) {
        ctx.fillRect(Math.round(8 + rand() * 46), Math.round(5 + rand() * 22), 4, 1);
      }
    } else if (cfg.id === 'concrete' || cfg.id === 'asphalt') {
      // Fine architectural mineral noise
      for (let i = 0; i < 85; i++) {
        const px = Math.round(rand() * TILE_W);
        const py = Math.round(rand() * TILE_H);
        ctx.fillStyle = i % 2 === 0 ? cfg.lightColor : cfg.darkColor;
        ctx.globalAlpha = 0.28;
        ctx.fillRect(px, py, 1.5, 1.5);
      }
    } else {
      // Dense 2003-style organic pixel dithering (grass blades, dry savannah straw, forest moss)
      const count = cfg.id === 'savannah' || cfg.id === 'grass' ? 115 : 95;
      for (let i = 0; i < count; i++) {
        const px = Math.round(rand() * TILE_W);
        const py = Math.round(rand() * TILE_H);
        const r = rand();
        if (r < 0.42) {
          ctx.fillStyle = cfg.darkColor;
          ctx.globalAlpha = 0.45;
          ctx.fillRect(px, py, 2, 1.5);
        } else if (r < 0.82) {
          ctx.fillStyle = cfg.lightColor;
          ctx.globalAlpha = 0.48;
          ctx.fillRect(px, py, 2, 1.5);
        } else {
          ctx.fillStyle = cfg.accentColor;
          ctx.globalAlpha = cfg.id === 'deciduous' ? 0.58 : 0.36;
          ctx.fillRect(px, py, 1.5, 1.5);
        }
      }
      // Subtle micro-patches for natural mottled turf variation
      for (let i = 0; i < 5; i++) {
        ctx.fillStyle = i % 2 === 0 ? cfg.darkColor : cfg.lightColor;
        ctx.globalAlpha = 0.14;
        ctx.beginPath();
        ctx.ellipse(8 + rand() * 48, 5 + rand() * 22, 5 + rand() * 5, 2 + rand() * 2.5, 0, 0, Math.PI * 2);
        ctx.fill();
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
    clipDiamond(ctx, 0, 0, -0.4);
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

  private buildAnimalSprites(): void {
    for (const cfg of ALL_ANIMALS) {
      this.animalSprites.set(cfg.id, this.renderAnimal(cfg.id));
    }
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
   * Iconic central Stone Park Fountain inspired by photo-2.png!
   */
  private buildPlazaFountainSprite(): HTMLCanvasElement {
    const w = 112;
    const h = 92;
    const canvas = createCanvas(w, h);
    const ctx = canvas.getContext('2d')!;
    const cx = w / 2;
    const cy = h - 26;

    // Ground cast shadow
    ctx.fillStyle = 'rgba(16, 22, 14, 0.32)';
    ctx.beginPath();
    ctx.ellipse(cx + 6, cy + 4, 46, 20, 0, 0, Math.PI * 2);
    ctx.fill();

    // Outer tiered sandstone octagonal basin wall
    ctx.fillStyle = '#8b7760';
    ctx.beginPath();
    ctx.ellipse(cx, cy + 2, 42, 19, 0, 0, Math.PI * 2);
    ctx.fill();

    // Warm rim top
    ctx.fillStyle = '#c4ae92';
    ctx.beginPath();
    ctx.ellipse(cx, cy - 3, 41, 18, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#6f5d49';
    ctx.lineWidth = 1.5;
    ctx.stroke();

    // Sparkling sky-blue fountain pool
    const poolGrad = ctx.createRadialGradient(cx - 6, cy - 5, 4, cx, cy - 3, 34);
    poolGrad.addColorStop(0, '#8ad8f0');
    poolGrad.addColorStop(0.6, '#4b9ec2');
    poolGrad.addColorStop(1, '#2a6f91');
    ctx.fillStyle = poolGrad;
    ctx.beginPath();
    ctx.ellipse(cx, cy - 3, 33, 14, 0, 0, Math.PI * 2);
    ctx.fill();

    // Stone pedestal & upper bowl
    ctx.fillStyle = '#7c6b58';
    ctx.fillRect(cx - 6, cy - 22, 12, 18);
    ctx.fillStyle = '#b9a58a';
    ctx.beginPath();
    ctx.ellipse(cx, cy - 20, 14, 6.5, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#70c4e3';
    ctx.beginPath();
    ctx.ellipse(cx, cy - 21, 10, 4.2, 0, 0, Math.PI * 2);
    ctx.fill();

    return canvas;
  }

  /**
   * Classic dark-green trimmed zoo hedge & white/pink floral border (as seen in photo-2.png).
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
    // Tiny floral blossoms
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

  private renderAnimal(id: AnimalId): HTMLCanvasElement {
    const w = 56;
    const h = 48;
    const canvas = createCanvas(w, h);
    const ctx = canvas.getContext('2d')!;

    // Crisp 2003-style dark directional ground shadow
    ctx.fillStyle = 'rgba(16, 20, 12, 0.36)';
    ctx.beginPath();
    ctx.ellipse(30, 39, 15, 5.8, 0.08, 0, Math.PI * 2);
    ctx.fill();

    // Subtle dark anatomical outline helper
    ctx.strokeStyle = 'rgba(26, 20, 12, 0.58)';
    ctx.lineWidth = 1.1;

    if (id === 'african_lion') {
      ctx.strokeStyle = '#b57e2d';
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.moveTo(15, 27);
      ctx.quadraticCurveTo(9, 23, 11, 18);
      ctx.stroke();
      ctx.fillStyle = '#5c2f10';
      ctx.beginPath();
      ctx.arc(11, 18, 2.6, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#9e6f29';
      ctx.fillRect(17, 30, 3.8, 8.5);
      ctx.fillRect(23, 31, 3.8, 8.5);
      ctx.fillRect(30, 30, 3.8, 8.5);
      ctx.fillRect(35, 31, 3.8, 8.5);
      ctx.fillStyle = '#d49d46';
      ctx.beginPath();
      ctx.ellipse(27, 27, 12, 7.2, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = 'rgba(42, 26, 10, 0.55)';
      ctx.lineWidth = 1;
      ctx.stroke();
      // Sunlit back highlight
      ctx.fillStyle = '#ebc06b';
      ctx.beginPath();
      ctx.ellipse(26, 23.5, 9, 2.8, 0, 0, Math.PI * 2);
      ctx.fill();
      // Rich dark-chestnut mane
      ctx.fillStyle = '#693612';
      ctx.beginPath();
      ctx.arc(37, 22, 8.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#8a4c1d';
      ctx.beginPath();
      ctx.arc(36, 20, 6.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#e2b25a';
      ctx.beginPath();
      ctx.arc(39.5, 22.5, 4.8, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#241408';
      ctx.fillRect(40.5, 21, 1.8, 1.8);
      ctx.fillRect(43, 23, 2, 1.6);
    } else if (id === 'thomsons_gazelle') {
      ctx.fillStyle = '#8c5e2b';
      ctx.fillRect(19, 29, 2.2, 10);
      ctx.fillRect(23, 30, 2.2, 9);
      ctx.fillRect(31, 29, 2.2, 10);
      ctx.fillRect(34, 30, 2.2, 9);
      ctx.fillStyle = '#be8746';
      ctx.beginPath();
      ctx.ellipse(27, 26, 10, 5.4, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#f2ead9';
      ctx.beginPath();
      ctx.ellipse(27, 29, 8, 2.4, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#291c11';
      ctx.fillRect(20, 26.5, 13, 1.8);
      ctx.fillStyle = '#be8746';
      ctx.beginPath();
      ctx.moveTo(33, 25);
      ctx.lineTo(38, 15.5);
      ctx.lineTo(41, 16.5);
      ctx.lineTo(37, 26);
      ctx.closePath();
      ctx.fill();
      ctx.beginPath();
      ctx.ellipse(41, 16.5, 4.2, 2.6, 0.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#2b2016';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(39, 14.5);
      ctx.quadraticCurveTo(37, 8.5, 34, 9.5);
      ctx.moveTo(41, 13.5);
      ctx.quadraticCurveTo(39, 7.5, 36, 8.5);
      ctx.stroke();
    } else if (id === 'african_elephant') {
      ctx.fillStyle = '#5c6066';
      ctx.fillRect(15, 28, 5.5, 11);
      ctx.fillRect(22, 29, 5.5, 10);
      ctx.fillRect(29, 28, 5.5, 11);
      ctx.fillRect(35, 29, 5, 10);
      ctx.fillStyle = '#7e838a';
      ctx.beginPath();
      ctx.ellipse(26, 24, 14.5, 10.5, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#9aa0a8';
      ctx.beginPath();
      ctx.ellipse(25, 18.5, 10, 3.8, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#686d75';
      ctx.beginPath();
      ctx.ellipse(33, 20, 7, 8, -0.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#8b9098';
      ctx.beginPath();
      ctx.arc(38, 20, 7, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#7e838a';
      ctx.lineWidth = 4.2;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(43, 22);
      ctx.quadraticCurveTo(48, 28, 44, 34);
      ctx.stroke();
      ctx.strokeStyle = '#f8f0dc';
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.moveTo(41, 24);
      ctx.quadraticCurveTo(47, 25, 48, 22);
      ctx.stroke();
      ctx.fillStyle = '#1b1f24';
      ctx.fillRect(40, 18, 2, 2);
    } else if (id === 'bengal_tiger') {
      ctx.strokeStyle = '#d46f1c';
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.moveTo(15, 27);
      ctx.quadraticCurveTo(9, 22, 12, 17);
      ctx.stroke();
      ctx.fillStyle = '#bf6117';
      ctx.fillRect(17, 30, 4, 8);
      ctx.fillRect(23, 31, 4, 8);
      ctx.fillRect(30, 30, 4, 8);
      ctx.fillRect(35, 31, 4, 8);
      ctx.fillStyle = '#de7922';
      ctx.beginPath();
      ctx.ellipse(27, 27, 12.5, 7, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = 'rgba(30, 20, 10, 0.55)';
      ctx.lineWidth = 1;
      ctx.stroke();
      ctx.fillStyle = '#1c150e';
      for (const sx of [20, 24, 28, 32]) ctx.fillRect(sx, 21, 2, 9);
      ctx.fillStyle = '#de7922';
      ctx.beginPath();
      ctx.arc(39, 22.5, 5.8, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#fff5e4';
      ctx.beginPath();
      ctx.ellipse(41, 24.5, 3.6, 2.4, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#1c150e';
      ctx.fillRect(39, 20, 2, 2);
      ctx.fillRect(43, 23, 2, 1.5);
    } else if (id === 'polar_bear') {
      ctx.fillStyle = '#c4d4e0';
      ctx.fillRect(16, 29, 5, 9);
      ctx.fillRect(22, 30, 5, 9);
      ctx.fillRect(29, 29, 5, 9);
      ctx.fillRect(35, 30, 4.5, 9);
      ctx.fillStyle = '#eef5fa';
      ctx.beginPath();
      ctx.ellipse(27, 26, 13.5, 8.5, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#8fa4b5';
      ctx.lineWidth = 1.1;
      ctx.stroke();
      ctx.fillStyle = '#f8fcff';
      ctx.beginPath();
      ctx.ellipse(40, 22, 6.5, 5, 0.1, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.arc(36, 17.5, 2.4, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#1d242c';
      ctx.beginPath();
      ctx.arc(45.5, 22.5, 1.8, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillRect(40, 20.5, 1.8, 1.8);
    } else if (id === 'giant_panda') {
      ctx.fillStyle = '#1d2024';
      ctx.fillRect(17, 30, 4.5, 8);
      ctx.fillRect(23, 31, 4.5, 8);
      ctx.fillRect(30, 30, 4.5, 8);
      ctx.fillRect(35, 31, 4.5, 8);
      ctx.fillStyle = '#f6f6f0';
      ctx.beginPath();
      ctx.ellipse(27, 26.5, 12, 8.5, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = 'rgba(30,30,30,0.5)';
      ctx.stroke();
      ctx.fillStyle = '#1d2024';
      ctx.beginPath();
      ctx.ellipse(32, 26, 4.8, 8.2, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#f6f6f0';
      ctx.beginPath();
      ctx.arc(38.5, 21.5, 6.4, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#1d2024';
      ctx.beginPath();
      ctx.arc(35, 16, 2.6, 0, Math.PI * 2);
      ctx.arc(41.5, 16, 2.4, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.ellipse(40.5, 21.5, 2.2, 1.6, 0.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillRect(43, 23, 2, 1.6);
      ctx.strokeStyle = '#4e9640';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(43, 24.5);
      ctx.lineTo(49, 21);
      ctx.stroke();
    } else if (id === 'tyrannosaurus_rex') {
      ctx.fillStyle = '#435e2c';
      ctx.beginPath();
      ctx.moveTo(22, 24);
      ctx.lineTo(4, 21);
      ctx.lineTo(18, 30);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#364f23';
      ctx.fillRect(21, 29, 6, 11);
      ctx.fillRect(29, 30, 5.5, 10);
      ctx.fillStyle = '#567838';
      ctx.beginPath();
      ctx.ellipse(28, 24, 12, 8.5, -0.25, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#324a20';
      ctx.fillRect(22, 18, 3, 6);
      ctx.fillRect(27, 17, 3, 6);
      ctx.fillStyle = '#567838';
      ctx.beginPath();
      ctx.roundRect(35, 9, 16, 11, 4);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#f5f0dc';
      for (let tx = 41; tx <= 49; tx += 3) ctx.fillRect(tx, 18, 1.6, 2.6);
      ctx.fillStyle = '#f7d14a';
      ctx.fillRect(41, 12, 2.2, 2.2);
      ctx.strokeStyle = '#364f23';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(35, 25);
      ctx.lineTo(40, 27);
      ctx.stroke();
    } else if (id === 'triceratops') {
      ctx.fillStyle = '#655736';
      ctx.fillRect(15, 29, 5, 10);
      ctx.fillRect(22, 30, 5, 9);
      ctx.fillRect(29, 29, 5, 10);
      ctx.fillRect(35, 30, 5, 9);
      ctx.fillStyle = '#86744b';
      ctx.beginPath();
      ctx.moveTo(15, 26);
      ctx.lineTo(6, 29);
      ctx.lineTo(17, 30);
      ctx.closePath();
      ctx.fill();
      ctx.beginPath();
      ctx.ellipse(26, 25, 13, 8.5, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#6d5d39';
      ctx.beginPath();
      ctx.ellipse(37, 20, 6.5, 9.5, -0.35, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#948256';
      ctx.beginPath();
      ctx.ellipse(42, 23, 7, 5, 0.15, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#f5edd0';
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.moveTo(41, 19);
      ctx.lineTo(50, 14);
      ctx.moveTo(43, 21);
      ctx.lineTo(51, 18);
      ctx.moveTo(47, 23);
      ctx.lineTo(50, 20);
      ctx.stroke();
      ctx.fillStyle = '#241d11';
      ctx.fillRect(42, 21.5, 2, 2);
    } else if (id === 'velociraptor') {
      ctx.strokeStyle = '#914f22';
      ctx.lineWidth = 3.2;
      ctx.beginPath();
      ctx.moveTo(22, 24);
      ctx.quadraticCurveTo(10, 17, 5, 21);
      ctx.stroke();
      ctx.strokeStyle = '#733c17';
      ctx.lineWidth = 2.8;
      ctx.beginPath();
      ctx.moveTo(25, 27);
      ctx.lineTo(23, 38);
      ctx.moveTo(30, 27);
      ctx.lineTo(31, 38);
      ctx.stroke();
      ctx.fillStyle = '#ba6d30';
      ctx.beginPath();
      ctx.ellipse(28, 24, 9.5, 5.2, -0.3, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#52260d';
      ctx.fillRect(24, 20, 2, 6);
      ctx.fillRect(28, 19, 2, 6);
      ctx.strokeStyle = '#ba6d30';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(34, 22);
      ctx.lineTo(40, 14);
      ctx.stroke();
      ctx.fillStyle = '#ba6d30';
      ctx.beginPath();
      ctx.ellipse(44, 14, 6.5, 3.4, 0.1, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#ffdc5e';
      ctx.fillRect(43, 12.5, 1.8, 1.8);
    } else if (id === 'woolly_mammoth') {
      ctx.fillStyle = '#4e311b';
      ctx.fillRect(14, 28, 5.5, 11);
      ctx.fillRect(21, 29, 5.5, 10);
      ctx.fillRect(29, 28, 5.5, 11);
      ctx.fillRect(35, 29, 5, 10);
      ctx.fillStyle = '#72492a';
      ctx.beginPath();
      ctx.ellipse(26, 23, 14.5, 11, -0.1, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#875734';
      ctx.beginPath();
      ctx.arc(36, 18, 7.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#654024';
      ctx.lineWidth = 4;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(41, 20);
      ctx.quadraticCurveTo(46, 26, 42, 33);
      ctx.stroke();
      ctx.strokeStyle = '#f5ecd2';
      ctx.lineWidth = 2.8;
      ctx.beginPath();
      ctx.moveTo(39, 23);
      ctx.bezierCurveTo(49, 27, 53, 18, 49, 10);
      ctx.stroke();
      ctx.fillStyle = '#1f150c';
      ctx.fillRect(39, 16, 2, 2);
    } else if (id === 'bottlenose_dolphin') {
      ctx.strokeStyle = 'rgba(205, 245, 255, 0.65)';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.ellipse(28, 36, 17, 6, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.fillStyle = '#568ba8';
      ctx.beginPath();
      ctx.ellipse(27, 25, 14, 6.5, -0.18, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#c8e3f0';
      ctx.beginPath();
      ctx.ellipse(28, 28, 10, 3, -0.1, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#42728e';
      ctx.beginPath();
      ctx.moveTo(23, 19);
      ctx.lineTo(19, 11);
      ctx.lineTo(29, 18);
      ctx.closePath();
      ctx.fill();
      ctx.beginPath();
      ctx.moveTo(14, 27);
      ctx.lineTo(6, 22);
      ctx.lineTo(8, 32);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#568ba8';
      ctx.beginPath();
      ctx.ellipse(43, 24, 5.5, 2.4, 0.15, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#1b2b36';
      ctx.fillRect(38, 21.5, 2, 2);
    } else if (id === 'orca') {
      ctx.strokeStyle = 'rgba(205, 245, 255, 0.72)';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.ellipse(28, 37, 19, 7, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.fillStyle = '#161e24';
      ctx.beginPath();
      ctx.ellipse(28, 26, 16, 8.5, -0.1, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.moveTo(24, 18);
      ctx.lineTo(21, 4);
      ctx.lineTo(31, 17);
      ctx.closePath();
      ctx.fill();
      ctx.beginPath();
      ctx.moveTo(13, 27);
      ctx.lineTo(5, 21);
      ctx.lineTo(7, 33);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#f5fbff';
      ctx.beginPath();
      ctx.ellipse(31, 30, 11, 3.8, -0.08, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.ellipse(39, 22, 3.6, 1.8, -0.2, 0, Math.PI * 2);
      ctx.fill();
    } else if (id === 'great_white_shark') {
      ctx.strokeStyle = 'rgba(200, 240, 255, 0.6)';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.ellipse(28, 36, 18, 6, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.fillStyle = '#647482';
      ctx.beginPath();
      ctx.ellipse(28, 26, 16, 6.5, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#eef4f8';
      ctx.beginPath();
      ctx.ellipse(29, 29, 13, 3.2, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#4c5b69';
      ctx.beginPath();
      ctx.moveTo(24, 20);
      ctx.lineTo(21, 9);
      ctx.lineTo(31, 20);
      ctx.closePath();
      ctx.fill();
      ctx.beginPath();
      ctx.moveTo(12, 26);
      ctx.lineTo(4, 18);
      ctx.lineTo(8, 26);
      ctx.lineTo(5, 34);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = '#33404c';
      ctx.lineWidth = 1.2;
      for (const gx of [33, 35, 37]) {
        ctx.beginPath();
        ctx.moveTo(gx, 24);
        ctx.lineTo(gx, 28);
        ctx.stroke();
      }
      ctx.fillStyle = '#141a1f';
      ctx.fillRect(41, 24, 2, 2);
    } else {
      ctx.fillStyle = '#6b4c35';
      ctx.beginPath();
      ctx.ellipse(26, 29, 12, 6, 0.15, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.ellipse(34, 20, 5.5, 9, 0.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#846045';
      ctx.beginPath();
      ctx.arc(36, 14, 4.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#46301f';
      ctx.beginPath();
      ctx.ellipse(33, 33, 6, 2.5, 0.3, 0, Math.PI * 2);
      ctx.ellipse(15, 31, 5.5, 2.4, -0.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#1c140e';
      ctx.fillRect(38, 13, 1.8, 1.8);
      ctx.fillRect(40, 14.5, 1.8, 1.4);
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
    }

    return canvas;
  }

  private buildBuildingSprites(): void {
    for (const cfg of ALL_BUILDINGS) {
      this.buildingSprites.set(cfg.id, this.renderBuilding(cfg.id));
    }
  }

  /**
   * 2003-style detailed timber-and-shingle Zoo Tycoon shops inspired by the Burger Stand in photo-2.png!
   */
  private renderBuilding(id: BuildingId): HTMLCanvasElement {
    const w = 72;
    const h = 76;
    const canvas = createCanvas(w, h);
    const ctx = canvas.getContext('2d')!;

    if (id === 'show_grandstand') {
      ctx.fillStyle = 'rgba(16,24,14,0.34)';
      ctx.beginPath();
      ctx.ellipse(39, 64, 27, 11, 0.1, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#c4cfd6';
      ctx.beginPath();
      ctx.moveTo(12, 57);
      ctx.lineTo(36, 68);
      ctx.lineTo(60, 57);
      ctx.lineTo(36, 46);
      ctx.closePath();
      ctx.fill();
      for (let row = 0; row < 3; row++) {
        const yOff = row * 7;
        ctx.fillStyle = row % 2 === 0 ? '#2472a3' : '#358dc2';
        ctx.beginPath();
        ctx.moveTo(15 + row * 2, 52 - yOff);
        ctx.lineTo(36, 61 - yOff);
        ctx.lineTo(57 - row * 2, 52 - yOff);
        ctx.lineTo(36, 44 - yOff);
        ctx.closePath();
        ctx.fill();
      }
      ctx.strokeStyle = '#eef5fa';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(18, 42);
      ctx.lineTo(18, 22);
      ctx.moveTo(54, 42);
      ctx.lineTo(54, 22);
      ctx.stroke();
      ctx.fillStyle = '#1a5a82';
      ctx.beginPath();
      ctx.moveTo(14, 24);
      ctx.lineTo(36, 13);
      ctx.lineTo(58, 24);
      ctx.lineTo(36, 34);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = '#e8ba4c';
      ctx.lineWidth = 1.6;
      ctx.stroke();
      return canvas;
    }

    if (id === 'park_bench') {
      ctx.fillStyle = 'rgba(16,22,12,0.28)';
      ctx.beginPath();
      ctx.ellipse(37, 61, 13, 5, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#3d2815';
      ctx.fillRect(26, 54, 3, 7);
      ctx.fillRect(42, 54, 3, 7);
      ctx.fillStyle = '#9c6a36';
      ctx.beginPath();
      ctx.moveTo(22, 54);
      ctx.lineTo(38, 46);
      ctx.lineTo(48, 50);
      ctx.lineTo(32, 58);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#7d5227';
      ctx.beginPath();
      ctx.moveTo(22, 48);
      ctx.lineTo(38, 40);
      ctx.lineTo(38, 46);
      ctx.lineTo(22, 54);
      ctx.closePath();
      ctx.fill();
      return canvas;
    }

    if (id === 'trash_can') {
      ctx.fillStyle = 'rgba(16,22,12,0.28)';
      ctx.beginPath();
      ctx.ellipse(37, 62, 8, 4, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#36613a';
      ctx.fillRect(30, 46, 12, 15);
      ctx.fillStyle = '#1f3d23';
      ctx.beginPath();
      ctx.ellipse(36, 46, 6.5, 3, 0, 0, Math.PI * 2);
      ctx.fill();
      return canvas;
    }

    // Authentic 2003 timber-framed booth with overhanging shingle roof & counter (photo-2.png style)
    const wallLeft =
      id === 'burger_stand'
        ? '#dfd3ba'
        : id === 'lemonade_kiosk'
          ? '#f0e2b4'
          : id === 'gift_shop'
            ? '#d9c7a4'
            : '#cedbe0';
    const wallRight =
      id === 'burger_stand'
        ? '#b8aa90'
        : id === 'lemonade_kiosk'
          ? '#cbb988'
          : id === 'gift_shop'
            ? '#b3a17e'
            : '#a5b5bd';
    const roofDark =
      id === 'burger_stand'
        ? '#7a4d2c'
        : id === 'lemonade_kiosk'
          ? '#c48f26'
          : id === 'gift_shop'
            ? '#265c34'
            : '#326182';
    const roofLight =
      id === 'burger_stand'
        ? '#9c663c'
        : id === 'lemonade_kiosk'
          ? '#e0ab3b'
          : id === 'gift_shop'
            ? '#387d49'
            : '#4680a8';

    // Cast ground shadow
    ctx.fillStyle = 'rgba(15, 22, 12, 0.36)';
    ctx.beginPath();
    ctx.ellipse(41, 63, 25, 11, 0.08, 0, Math.PI * 2);
    ctx.fill();

    // Stone foundation plinth
    ctx.fillStyle = '#87837a';
    ctx.beginPath();
    ctx.moveTo(14, 57);
    ctx.lineTo(36, 67);
    ctx.lineTo(58, 57);
    ctx.lineTo(36, 48);
    ctx.closePath();
    ctx.fill();

    // Left wall + timber corner beams
    ctx.fillStyle = wallLeft;
    ctx.beginPath();
    ctx.moveTo(16, 55);
    ctx.lineTo(36, 64);
    ctx.lineTo(36, 38);
    ctx.lineTo(16, 29);
    ctx.closePath();
    ctx.fill();

    // Right wall
    ctx.fillStyle = wallRight;
    ctx.beginPath();
    ctx.moveTo(36, 64);
    ctx.lineTo(56, 55);
    ctx.lineTo(56, 29);
    ctx.lineTo(36, 38);
    ctx.closePath();
    ctx.fill();

    // Recessed dark service counter window + counter shelf
    ctx.fillStyle = '#261c14';
    ctx.beginPath();
    ctx.moveTo(39, 53);
    ctx.lineTo(53, 47);
    ctx.lineTo(53, 37);
    ctx.lineTo(39, 43);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = '#efe5cf';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(38, 54);
    ctx.lineTo(54, 47);
    ctx.stroke();

    // Pitched shingle roof (left lit slope + right shaded slope)
    ctx.fillStyle = roofLight;
    ctx.beginPath();
    ctx.moveTo(12, 31);
    ctx.lineTo(36, 17);
    ctx.lineTo(36, 42);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = roofDark;
    ctx.beginPath();
    ctx.moveTo(36, 17);
    ctx.lineTo(60, 31);
    ctx.lineTo(36, 42);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = '#3b2413';
    ctx.lineWidth = 1.2;
    ctx.stroke();

    // Classic 2003 giant roof emblem (Burger / Lemon / Gift / WC)
    if (id === 'burger_stand') {
      ctx.fillStyle = '#d4953d';
      ctx.beginPath();
      ctx.ellipse(36, 19, 8.5, 5, 0, Math.PI, 0);
      ctx.fill();
      ctx.fillStyle = '#5c2a14';
      ctx.fillRect(27.5, 19, 17, 2.8);
      ctx.fillStyle = '#5da842';
      ctx.fillRect(28, 17.5, 16, 1.8);
      ctx.fillStyle = '#d4953d';
      ctx.fillRect(28.5, 21.8, 15, 2.4);
    } else if (id === 'lemonade_kiosk') {
      ctx.fillStyle = '#f5d442';
      ctx.beginPath();
      ctx.arc(36, 17, 6.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#a37c17';
      ctx.lineWidth = 1.2;
      ctx.stroke();
    } else if (id === 'gift_shop') {
      ctx.fillStyle = '#e0b34c';
      ctx.fillRect(30, 13, 12, 8);
      ctx.fillStyle = '#c43e33';
      ctx.fillRect(35, 13, 2, 8);
      ctx.fillRect(30, 16, 12, 2);
    } else if (id === 'restroom') {
      ctx.fillStyle = '#ffffff';
      ctx.font = '800 9.5px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('WC', 36, 31);
    }

    return canvas;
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

    // Lush ornamental shrubbery flanking the entrance pillars
    drawFoliageCluster(ctx, w / 2 - 70, h - 26, 12, 8, '#1b3d17', '#2f6124', '#51873a', rand, 24);
    drawFoliageCluster(ctx, w / 2 + 70, h - 26, 12, 8, '#1b3d17', '#2f6124', '#51873a', rand, 24);

    return canvas;
  }
}
