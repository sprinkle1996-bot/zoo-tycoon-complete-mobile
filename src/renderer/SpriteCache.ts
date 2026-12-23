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

function clipDiamond(ctx: CanvasRenderingContext2D, ox = 0, oy = 0, inset = 0): void {
  ctx.beginPath();
  ctx.moveTo(ox + HALF_W, oy + inset * 0.5);
  ctx.lineTo(ox + TILE_W - inset, oy + HALF_H);
  ctx.lineTo(ox + HALF_W, oy + TILE_H - inset * 0.5);
  ctx.lineTo(ox + inset, oy + HALF_H);
  ctx.closePath();
}

export class SpriteCache {
  private terrainSprites = new Map<string, HTMLCanvasElement>();
  private pathSprites = new Map<PathType, HTMLCanvasElement>();
  private animalSprites = new Map<string, HTMLCanvasElement>();
  private scenerySprites = new Map<SceneryId, HTMLCanvasElement>();
  private buildingSprites = new Map<BuildingId, HTMLCanvasElement>();
  readonly entranceGateSprite: HTMLCanvasElement;
  readonly dinoEggSprite: HTMLCanvasElement;

  constructor() {
    this.buildTerrainSprites();
    this.buildPathSprites();
    this.buildAnimalSprites();
    this.buildScenerySprites();
    this.buildBuildingSprites();
    this.entranceGateSprite = this.buildEntranceGateSprite();
    this.dinoEggSprite = this.buildDinoEggSprite();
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
        const canvas = this.renderTerrainTile(cfg, tIdx * 97 + variant * 31 + 7);
        this.terrainSprites.set(`${cfg.id}_${variant}`, canvas);
      }
    }
  }

  private renderTerrainTile(cfg: TerrainConfig, seed: number): HTMLCanvasElement {
    const canvas = createCanvas(TILE_W, TILE_H);
    const ctx = canvas.getContext('2d')!;
    const rand = mulberry32(seed);

    ctx.save();
    clipDiamond(ctx);
    ctx.clip();

    const grad = ctx.createLinearGradient(0, 0, TILE_W, TILE_H);
    grad.addColorStop(0, cfg.lightColor);
    grad.addColorStop(0.55, cfg.baseColor);
    grad.addColorStop(1, cfg.darkColor);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, TILE_W, TILE_H);

    if (cfg.isWater) {
      for (let i = 0; i < 9; i++) {
        const rx = 8 + rand() * (TILE_W - 22);
        const ry = 5 + rand() * (TILE_H - 10);
        const rw = 5 + rand() * 8;
        ctx.fillStyle = i % 3 === 0 ? cfg.accentColor : cfg.lightColor;
        ctx.globalAlpha = i % 3 === 0 ? 0.45 : 0.35;
        ctx.fillRect(Math.round(rx), Math.round(ry), Math.round(rw), 1.5);
      }
      ctx.fillStyle = cfg.darkColor;
      ctx.globalAlpha = 0.38;
      for (let i = 0; i < 6; i++) {
        const rx = 10 + rand() * (TILE_W - 24);
        const ry = 6 + rand() * (TILE_H - 12);
        ctx.fillRect(Math.round(rx), Math.round(ry), Math.round(4 + rand() * 6), 1.5);
      }
    } else if (cfg.id === 'concrete') {
      ctx.strokeStyle = cfg.darkColor;
      ctx.globalAlpha = 0.35;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(HALF_W * 0.5, HALF_H * 0.5);
      ctx.lineTo(HALF_W * 1.5, HALF_H * 1.5);
      ctx.moveTo(HALF_W * 1.5, HALF_H * 0.5);
      ctx.lineTo(HALF_W * 0.5, HALF_H * 1.5);
      ctx.stroke();
      for (let i = 0; i < 18; i++) {
        ctx.fillStyle = i % 2 === 0 ? cfg.accentColor : cfg.darkColor;
        ctx.globalAlpha = 0.25;
        ctx.fillRect(Math.round(rand() * TILE_W), Math.round(rand() * TILE_H), 2, 1);
      }
    } else if (cfg.id === 'asphalt') {
      for (let i = 0; i < 36; i++) {
        ctx.fillStyle = i % 3 === 0 ? cfg.accentColor : cfg.darkColor;
        ctx.globalAlpha = 0.35;
        ctx.fillRect(Math.round(rand() * TILE_W), Math.round(rand() * TILE_H), 1.5, 1.5);
      }
    } else if (cfg.id === 'sand') {
      ctx.fillStyle = cfg.darkColor;
      ctx.globalAlpha = 0.28;
      for (let i = 0; i < 7; i++) {
        const rx = 8 + rand() * (TILE_W - 22);
        const ry = 5 + rand() * (TILE_H - 10);
        ctx.fillRect(Math.round(rx), Math.round(ry), Math.round(6 + rand() * 7), 1.5);
      }
      ctx.fillStyle = cfg.accentColor;
      ctx.globalAlpha = 0.45;
      for (let i = 0; i < 10; i++) {
        ctx.fillRect(Math.round(rand() * TILE_W), Math.round(rand() * TILE_H), 2, 1);
      }
    } else if (cfg.id === 'snow') {
      for (let i = 0; i < 16; i++) {
        ctx.fillStyle = i % 2 === 0 ? cfg.accentColor : cfg.darkColor;
        ctx.globalAlpha = i % 2 === 0 ? 0.7 : 0.32;
        ctx.fillRect(Math.round(rand() * TILE_W), Math.round(rand() * TILE_H), 3, 1.5);
      }
    } else {
      const tuftCount = cfg.category === 'forest' ? 26 : 20;
      for (let i = 0; i < tuftCount; i++) {
        const px = Math.round(6 + rand() * (TILE_W - 12));
        const py = Math.round(4 + rand() * (TILE_H - 8));
        const pick = rand();
        if (pick < 0.42) {
          ctx.fillStyle = cfg.darkColor;
          ctx.globalAlpha = 0.42;
          ctx.fillRect(px, py, 2, 2);
        } else if (pick < 0.8) {
          ctx.fillStyle = cfg.lightColor;
          ctx.globalAlpha = 0.55;
          ctx.fillRect(px, py, 2, 1.5);
        } else {
          ctx.fillStyle = cfg.accentColor;
          ctx.globalAlpha = cfg.id === 'deciduous' ? 0.65 : 0.48;
          ctx.fillRect(px, py, 2, 2);
        }
      }
    }

    ctx.restore();

    ctx.save();
    clipDiamond(ctx);
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.08)';
    ctx.lineWidth = 0.8;
    ctx.stroke();
    ctx.restore();

    return canvas;
  }

  private buildPathSprites(): void {
    for (let i = 0; i < PATH_LIST.length; i++) {
      const cfg = PATH_LIST[i];
      this.pathSprites.set(cfg.id, this.renderPathTile(cfg, i * 53 + 19));
    }
  }

  private renderPathTile(cfg: PathConfig, seed: number): HTMLCanvasElement {
    const canvas = createCanvas(TILE_W, TILE_H);
    const ctx = canvas.getContext('2d')!;
    const rand = mulberry32(seed);

    ctx.save();
    clipDiamond(ctx, 0, 0, 2);
    ctx.clip();

    ctx.fillStyle = cfg.baseColor;
    ctx.fillRect(0, 0, TILE_W, TILE_H);

    if (cfg.id === 'brick_path') {
      ctx.strokeStyle = 'rgba(72, 28, 18, 0.36)';
      ctx.lineWidth = 1;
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
      for (let i = 0; i < 14; i++) {
        ctx.fillStyle = i % 2 === 0 ? cfg.accentColor : '#9c4835';
        ctx.globalAlpha = 0.35;
        ctx.fillRect(Math.round(8 + rand() * 48), Math.round(5 + rand() * 22), 4, 2);
      }
    } else if (cfg.id === 'cobble_path') {
      for (let i = 0; i < 24; i++) {
        const cx = 8 + rand() * 48;
        const cy = 5 + rand() * 22;
        ctx.fillStyle = i % 3 === 0 ? cfg.accentColor : i % 3 === 1 ? '#878278' : '#b2aba0';
        ctx.globalAlpha = 0.72;
        ctx.beginPath();
        ctx.ellipse(cx, cy, 3.2, 1.8, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = 'rgba(60, 56, 48, 0.35)';
        ctx.lineWidth = 0.7;
        ctx.stroke();
      }
    } else if (cfg.id === 'asphalt_path') {
      for (let i = 0; i < 28; i++) {
        ctx.fillStyle = i % 2 === 0 ? cfg.accentColor : '#464c53';
        ctx.globalAlpha = 0.4;
        ctx.fillRect(Math.round(rand() * TILE_W), Math.round(rand() * TILE_H), 2, 1.5);
      }
    } else {
      for (let i = 0; i < 22; i++) {
        ctx.fillStyle = i % 2 === 0 ? cfg.accentColor : cfg.edgeColor;
        ctx.globalAlpha = 0.42;
        ctx.fillRect(Math.round(6 + rand() * 52), Math.round(4 + rand() * 24), 2.5, 1.5);
      }
    }

    ctx.restore();

    ctx.save();
    clipDiamond(ctx, 0, 0, 2);
    ctx.strokeStyle = cfg.edgeColor;
    ctx.lineWidth = 1.4;
    ctx.stroke();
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
    // Nest
    ctx.fillStyle = '#73532d';
    ctx.beginPath();
    ctx.ellipse(22, 31, 14, 6, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#9c723f';
    ctx.lineWidth = 2;
    ctx.stroke();
    // Egg
    ctx.fillStyle = '#f2e8cf';
    ctx.beginPath();
    ctx.ellipse(22, 22, 8.5, 11.5, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#a8966f';
    ctx.lineWidth = 1.2;
    ctx.stroke();
    // Prehistoric speckles
    ctx.fillStyle = '#6c8748';
    ctx.beginPath();
    ctx.arc(19, 19, 2.2, 0, Math.PI * 2);
    ctx.arc(25, 24, 1.8, 0, Math.PI * 2);
    ctx.arc(22, 14, 1.5, 0, Math.PI * 2);
    ctx.fill();
    return canvas;
  }

  private renderAnimal(id: AnimalId): HTMLCanvasElement {
    const w = 56;
    const h = 48;
    const canvas = createCanvas(w, h);
    const ctx = canvas.getContext('2d')!;

    ctx.fillStyle = 'rgba(18, 28, 18, 0.28)';
    ctx.beginPath();
    ctx.ellipse(28, 39, 16, 6.5, 0, 0, Math.PI * 2);
    ctx.fill();

    if (id === 'african_lion') {
      ctx.strokeStyle = '#c58f3a';
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.moveTo(15, 27);
      ctx.quadraticCurveTo(9, 23, 11, 18);
      ctx.stroke();
      ctx.fillStyle = '#6c3a14';
      ctx.beginPath();
      ctx.arc(11, 18, 2.8, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#b98332';
      ctx.fillRect(17, 30, 4, 8);
      ctx.fillRect(23, 31, 4, 8);
      ctx.fillRect(30, 30, 4, 8);
      ctx.fillRect(35, 31, 4, 8);
      ctx.fillStyle = '#dca64b';
      ctx.beginPath();
      ctx.ellipse(27, 27, 12, 7.5, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#7c4318';
      ctx.beginPath();
      ctx.arc(37, 22, 8.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#e7b960';
      ctx.beginPath();
      ctx.arc(39, 22.5, 5.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#2c190a';
      ctx.fillRect(40.5, 21, 1.8, 1.8);
      ctx.fillRect(43, 23, 2, 1.6);
    } else if (id === 'thomsons_gazelle') {
      ctx.fillStyle = '#a37138';
      ctx.fillRect(19, 29, 2.4, 10);
      ctx.fillRect(23, 30, 2.4, 9);
      ctx.fillRect(31, 29, 2.4, 10);
      ctx.fillRect(34, 30, 2.4, 9);
      ctx.fillStyle = '#cc9554';
      ctx.beginPath();
      ctx.ellipse(27, 26, 10, 5.5, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#f6f0e2';
      ctx.beginPath();
      ctx.ellipse(27, 29, 8, 2.6, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#2f2014';
      ctx.fillRect(20, 26.5, 13, 2);
      ctx.fillStyle = '#cc9554';
      ctx.beginPath();
      ctx.moveTo(33, 25);
      ctx.lineTo(38, 16);
      ctx.lineTo(41, 17);
      ctx.lineTo(37, 26);
      ctx.closePath();
      ctx.fill();
      ctx.beginPath();
      ctx.ellipse(41, 17, 4.2, 2.8, 0.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#382a1e';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(39, 15);
      ctx.quadraticCurveTo(37, 9, 34, 10);
      ctx.moveTo(41, 14);
      ctx.quadraticCurveTo(39, 8, 36, 9);
      ctx.stroke();
    } else if (id === 'african_elephant') {
      ctx.fillStyle = '#6f747b';
      ctx.fillRect(15, 28, 5.5, 11);
      ctx.fillRect(22, 29, 5.5, 10);
      ctx.fillRect(29, 28, 5.5, 11);
      ctx.fillRect(35, 29, 5, 10);
      ctx.fillStyle = '#8b9098';
      ctx.beginPath();
      ctx.ellipse(26, 24, 14.5, 10.5, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#757a82';
      ctx.beginPath();
      ctx.ellipse(33, 20, 7, 8, -0.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#969ba3';
      ctx.beginPath();
      ctx.arc(38, 20, 7, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#8b9098';
      ctx.lineWidth = 4.2;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(43, 22);
      ctx.quadraticCurveTo(48, 28, 44, 34);
      ctx.stroke();
      ctx.strokeStyle = '#fbf5e4';
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.moveTo(41, 24);
      ctx.quadraticCurveTo(47, 25, 48, 22);
      ctx.stroke();
      ctx.fillStyle = '#1f2328';
      ctx.fillRect(40, 18, 2, 2);
    } else if (id === 'bengal_tiger') {
      ctx.strokeStyle = '#e07b24';
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      ctx.moveTo(15, 27);
      ctx.quadraticCurveTo(9, 22, 12, 17);
      ctx.stroke();
      ctx.fillStyle = '#cf6d1d';
      ctx.fillRect(17, 30, 4, 8);
      ctx.fillRect(23, 31, 4, 8);
      ctx.fillRect(30, 30, 4, 8);
      ctx.fillRect(35, 31, 4, 8);
      ctx.fillStyle = '#e58129';
      ctx.beginPath();
      ctx.ellipse(27, 27, 12.5, 7, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#1f1710';
      for (const sx of [20, 24, 28, 32]) ctx.fillRect(sx, 21, 2, 9);
      ctx.fillStyle = '#e58129';
      ctx.beginPath();
      ctx.arc(39, 22.5, 6, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#fff5e4';
      ctx.beginPath();
      ctx.ellipse(41, 24.5, 3.6, 2.4, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#1f1710';
      ctx.fillRect(39, 20, 2, 2);
      ctx.fillRect(43, 23, 2, 1.5);
    } else if (id === 'polar_bear') {
      ctx.fillStyle = '#d3e1ec';
      ctx.fillRect(16, 29, 5, 9);
      ctx.fillRect(22, 30, 5, 9);
      ctx.fillRect(29, 29, 5, 9);
      ctx.fillRect(35, 30, 4.5, 9);
      ctx.fillStyle = '#f4f9fd';
      ctx.beginPath();
      ctx.ellipse(27, 26, 13.5, 8.5, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#bfd1df';
      ctx.lineWidth = 1;
      ctx.stroke();
      ctx.fillStyle = '#f8fcff';
      ctx.beginPath();
      ctx.ellipse(40, 22, 6.5, 5, 0.1, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.arc(36, 17.5, 2.4, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#1f2830';
      ctx.beginPath();
      ctx.arc(45.5, 22.5, 1.8, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillRect(40, 20.5, 1.8, 1.8);
    } else if (id === 'giant_panda') {
      ctx.fillStyle = '#1e2226';
      ctx.fillRect(17, 30, 4.5, 8);
      ctx.fillRect(23, 31, 4.5, 8);
      ctx.fillRect(30, 30, 4.5, 8);
      ctx.fillRect(35, 31, 4.5, 8);
      ctx.fillStyle = '#fafaf7';
      ctx.beginPath();
      ctx.ellipse(27, 26.5, 12, 8.5, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#1e2226';
      ctx.beginPath();
      ctx.ellipse(32, 26, 4.8, 8.2, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#fafaf7';
      ctx.beginPath();
      ctx.arc(38.5, 21.5, 6.4, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#1e2226';
      ctx.beginPath();
      ctx.arc(35, 16, 2.6, 0, Math.PI * 2);
      ctx.arc(41.5, 16, 2.4, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.ellipse(40.5, 21.5, 2.2, 1.6, 0.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillRect(43, 23, 2, 1.6);
      ctx.strokeStyle = '#53a646';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(43, 24.5);
      ctx.lineTo(49, 21);
      ctx.stroke();
    } else if (id === 'tyrannosaurus_rex') {
      // Heavy muscular tail
      ctx.fillStyle = '#476630';
      ctx.beginPath();
      ctx.moveTo(22, 24);
      ctx.lineTo(4, 21);
      ctx.lineTo(18, 30);
      ctx.closePath();
      ctx.fill();
      // Powerful hind legs
      ctx.fillStyle = '#3b5727';
      ctx.fillRect(21, 29, 6, 11);
      ctx.fillRect(29, 30, 5.5, 10);
      // Olive torso & dorsal stripes
      ctx.fillStyle = '#5c823d';
      ctx.beginPath();
      ctx.ellipse(28, 24, 12, 8.5, -0.25, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#354f22';
      ctx.fillRect(22, 18, 3, 6);
      ctx.fillRect(27, 17, 3, 6);
      // Massive T. rex head & teeth
      ctx.fillStyle = '#5c823d';
      ctx.beginPath();
      ctx.roundRect(35, 9, 16, 11, 4);
      ctx.fill();
      ctx.fillStyle = '#f5f0dc';
      for (let tx = 41; tx <= 49; tx += 3) {
        ctx.fillRect(tx, 18, 1.6, 2.6);
      }
      ctx.fillStyle = '#f7d14a';
      ctx.fillRect(41, 12, 2.2, 2.2);
      // Tiny iconic forelimbs
      ctx.strokeStyle = '#3b5727';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(35, 25);
      ctx.lineTo(40, 27);
      ctx.stroke();
    } else if (id === 'triceratops') {
      ctx.fillStyle = '#6f603c';
      ctx.fillRect(15, 29, 5, 10);
      ctx.fillRect(22, 30, 5, 9);
      ctx.fillRect(29, 29, 5, 10);
      ctx.fillRect(35, 30, 5, 9);
      // Tail + heavy body
      ctx.fillStyle = '#8f7d52';
      ctx.beginPath();
      ctx.moveTo(15, 26);
      ctx.lineTo(6, 29);
      ctx.lineTo(17, 30);
      ctx.closePath();
      ctx.fill();
      ctx.beginPath();
      ctx.ellipse(26, 25, 13, 8.5, 0, 0, Math.PI * 2);
      ctx.fill();
      // Scalloped frill
      ctx.fillStyle = '#75643e';
      ctx.beginPath();
      ctx.ellipse(37, 20, 6.5, 9.5, -0.35, 0, Math.PI * 2);
      ctx.fill();
      // Head & 3 ivory horns
      ctx.fillStyle = '#9c895c';
      ctx.beginPath();
      ctx.ellipse(42, 23, 7, 5, 0.15, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#f7f0d4';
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
      // Sweeping balancing tail
      ctx.strokeStyle = '#9c5625';
      ctx.lineWidth = 3.2;
      ctx.beginPath();
      ctx.moveTo(22, 24);
      ctx.quadraticCurveTo(10, 17, 5, 21);
      ctx.stroke();
      // Agile hind legs
      ctx.strokeStyle = '#7c4119';
      ctx.lineWidth = 2.8;
      ctx.beginPath();
      ctx.moveTo(25, 27);
      ctx.lineTo(23, 38);
      ctx.moveTo(30, 27);
      ctx.lineTo(31, 38);
      ctx.stroke();
      // Sleek striped raptor body
      ctx.fillStyle = '#c47535';
      ctx.beginPath();
      ctx.ellipse(28, 24, 9.5, 5.2, -0.3, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#5c2c10';
      ctx.fillRect(24, 20, 2, 6);
      ctx.fillRect(28, 19, 2, 6);
      // Curved neck & sharp snout
      ctx.strokeStyle = '#c47535';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(34, 22);
      ctx.lineTo(40, 14);
      ctx.stroke();
      ctx.fillStyle = '#c47535';
      ctx.beginPath();
      ctx.ellipse(44, 14, 6.5, 3.4, 0.1, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#ffdc5e';
      ctx.fillRect(43, 12.5, 1.8, 1.8);
    } else if (id === 'woolly_mammoth') {
      ctx.fillStyle = '#54351e';
      ctx.fillRect(14, 28, 5.5, 11);
      ctx.fillRect(21, 29, 5.5, 10);
      ctx.fillRect(29, 28, 5.5, 11);
      ctx.fillRect(35, 29, 5, 10);
      // Shaggy domed coat
      ctx.fillStyle = '#784e2e';
      ctx.beginPath();
      ctx.ellipse(26, 23, 14.5, 11, -0.1, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#8d5d38';
      ctx.beginPath();
      ctx.arc(36, 18, 7.5, 0, Math.PI * 2);
      ctx.fill();
      // Shaggy trunk
      ctx.strokeStyle = '#6c4527';
      ctx.lineWidth = 4;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(41, 20);
      ctx.quadraticCurveTo(46, 26, 42, 33);
      ctx.stroke();
      // Dramatic sweeping curved ivory tusks
      ctx.strokeStyle = '#f7eed6';
      ctx.lineWidth = 2.8;
      ctx.beginPath();
      ctx.moveTo(39, 23);
      ctx.bezierCurveTo(49, 27, 53, 18, 49, 10);
      ctx.stroke();
      ctx.fillStyle = '#1f150c';
      ctx.fillRect(39, 16, 2, 2);
    } else if (id === 'bottlenose_dolphin') {
      // Water ripple ring
      ctx.strokeStyle = 'rgba(205, 245, 255, 0.65)';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.ellipse(28, 36, 17, 6, 0, 0, Math.PI * 2);
      ctx.stroke();
      // Sleek arching blue-grey body
      ctx.fillStyle = '#5c93b0';
      ctx.beginPath();
      ctx.ellipse(27, 25, 14, 6.5, -0.18, 0, Math.PI * 2);
      ctx.fill();
      // Light belly
      ctx.fillStyle = '#c8e3f0';
      ctx.beginPath();
      ctx.ellipse(28, 28, 10, 3, -0.1, 0, Math.PI * 2);
      ctx.fill();
      // Dorsal fin & tail fluke
      ctx.fillStyle = '#487a96';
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
      // Bottlenose rostrum
      ctx.fillStyle = '#5c93b0';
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
      // Glossy black body
      ctx.fillStyle = '#182026';
      ctx.beginPath();
      ctx.ellipse(28, 26, 16, 8.5, -0.1, 0, Math.PI * 2);
      ctx.fill();
      // Iconic tall dorsal fin
      ctx.beginPath();
      ctx.moveTo(24, 18);
      ctx.lineTo(21, 4);
      ctx.lineTo(31, 17);
      ctx.closePath();
      ctx.fill();
      // Tail flukes
      ctx.beginPath();
      ctx.moveTo(13, 27);
      ctx.lineTo(5, 21);
      ctx.lineTo(7, 33);
      ctx.closePath();
      ctx.fill();
      // Crisp white Orca markings (belly + eye patch)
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
      // Torpedo grey shark body
      ctx.fillStyle = '#6c7c8a';
      ctx.beginPath();
      ctx.ellipse(28, 26, 16, 6.5, 0, 0, Math.PI * 2);
      ctx.fill();
      // White belly
      ctx.fillStyle = '#eef4f8';
      ctx.beginPath();
      ctx.ellipse(29, 29, 13, 3.2, 0, 0, Math.PI * 2);
      ctx.fill();
      // Sharp triangular dorsal & crescent tail
      ctx.fillStyle = '#536270';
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
      // Gill slits & dark eye
      ctx.strokeStyle = '#384652';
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
      // California Sea Lion
      ctx.fillStyle = '#6e4f38';
      ctx.beginPath();
      ctx.ellipse(26, 29, 12, 6, 0.15, 0, Math.PI * 2);
      ctx.fill();
      // Upright playful neck & head
      ctx.beginPath();
      ctx.ellipse(34, 20, 5.5, 9, 0.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#876348';
      ctx.beginPath();
      ctx.arc(36, 14, 4.5, 0, Math.PI * 2);
      ctx.fill();
      // Flippers
      ctx.fillStyle = '#4a3322';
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
    for (const cfg of ALL_SCENERY) {
      this.scenerySprites.set(cfg.id, this.renderScenery(cfg.id));
    }
  }

  private renderScenery(id: SceneryId): HTMLCanvasElement {
    const w = 64;
    const h = 68;
    const canvas = createCanvas(w, h);
    const ctx = canvas.getContext('2d')!;

    ctx.fillStyle = 'rgba(18, 28, 18, 0.24)';
    ctx.beginPath();
    ctx.ellipse(32, 56, 18, 8, 0, 0, Math.PI * 2);
    ctx.fill();

    if (id === 'acacia_tree') {
      ctx.strokeStyle = '#73502f';
      ctx.lineWidth = 4.5;
      ctx.beginPath();
      ctx.moveTo(32, 56);
      ctx.quadraticCurveTo(30, 42, 33, 30);
      ctx.moveTo(32, 38);
      ctx.lineTo(22, 31);
      ctx.moveTo(32, 36);
      ctx.lineTo(42, 30);
      ctx.stroke();
      ctx.fillStyle = '#47722c';
      ctx.beginPath();
      ctx.ellipse(32, 29, 22, 8.5, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#6ea143';
      ctx.beginPath();
      ctx.ellipse(31, 26, 19, 6.5, 0, 0, Math.PI * 2);
      ctx.fill();
    } else if (id === 'bamboo_grove') {
      for (const s of [
        { x: 22, top: 18 },
        { x: 28, top: 12 },
        { x: 35, top: 15 },
        { x: 41, top: 21 },
      ]) {
        ctx.strokeStyle = '#4d9638';
        ctx.lineWidth = 3.2;
        ctx.beginPath();
        ctx.moveTo(s.x, 56);
        ctx.lineTo(s.x + 1, s.top);
        ctx.stroke();
        ctx.fillStyle = '#a4df72';
        for (let y = s.top + 8; y < 52; y += 9) ctx.fillRect(s.x - 1.5, y, 4, 1.5);
        ctx.fillStyle = '#6ec24f';
        ctx.beginPath();
        ctx.ellipse(s.x + 4, s.top + 3, 6, 2.5, -0.35, 0, Math.PI * 2);
        ctx.ellipse(s.x - 4, s.top + 8, 5.5, 2.2, 0.35, 0, Math.PI * 2);
        ctx.fill();
      }
    } else if (id === 'rainforest_palm' || id === 'cycad_palm') {
      const isCycad = id === 'cycad_palm';
      ctx.strokeStyle = isCycad ? '#6e4c29' : '#7e5938';
      ctx.lineWidth = isCycad ? 6 : 4.5;
      ctx.beginPath();
      ctx.moveTo(32, 56);
      ctx.quadraticCurveTo(isCycad ? 32 : 26, 42, 32, isCycad ? 34 : 24);
      ctx.stroke();
      const topY = isCycad ? 34 : 24;
      for (const ang of [-2.6, -2.0, -1.2, -0.5, 0.2, 0.8]) {
        ctx.strokeStyle = isCycad ? '#4c943c' : '#2d7c3b';
        ctx.lineWidth = 3.8;
        ctx.beginPath();
        ctx.moveTo(32, topY);
        ctx.quadraticCurveTo(
          32 + Math.cos(ang) * 14,
          topY + Math.sin(ang) * 8 - 4,
          32 + Math.cos(ang) * 20,
          topY + Math.sin(ang) * 12 + 4,
        );
        ctx.stroke();
      }
    } else if (id === 'prehistoric_fern') {
      for (const ang of [-2.7, -2.1, -1.4, -0.7, -0.1, 0.4]) {
        ctx.strokeStyle = '#38853e';
        ctx.lineWidth = 3.5;
        ctx.beginPath();
        ctx.moveTo(32, 54);
        ctx.quadraticCurveTo(
          32 + Math.cos(ang) * 12,
          42,
          32 + Math.cos(ang) * 20,
          48 + Math.sin(ang) * 8,
        );
        ctx.stroke();
      }
      ctx.fillStyle = '#79c95f';
      ctx.beginPath();
      ctx.arc(32, 48, 5, 0, Math.PI * 2);
      ctx.fill();
    } else if (id === 'monkey_puzzle') {
      ctx.fillStyle = '#5c3f26';
      ctx.fillRect(30, 22, 4, 34);
      for (const tier of [
        { y: 40, w: 18 },
        { y: 31, w: 16 },
        { y: 22, w: 13 },
        { y: 15, w: 9 },
      ]) {
        ctx.fillStyle = '#2d6b38';
        ctx.beginPath();
        ctx.ellipse(32, tier.y, tier.w, 4.5, 0, 0, Math.PI * 2);
        ctx.fill();
      }
    } else if (id === 'deciduous_oak') {
      ctx.fillStyle = '#6c492a';
      ctx.fillRect(29, 36, 6, 20);
      ctx.fillStyle = '#3b6c2d';
      ctx.beginPath();
      ctx.arc(32, 28, 16, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#5c953e';
      ctx.beginPath();
      ctx.arc(26, 24, 11, 0, Math.PI * 2);
      ctx.arc(38, 25, 10, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#89b84a';
      ctx.beginPath();
      ctx.arc(31, 19, 9, 0, Math.PI * 2);
      ctx.fill();
    } else if (id === 'snow_pine') {
      ctx.fillStyle = '#5e4028';
      ctx.fillRect(30, 46, 4, 11);
      for (const t of [
        { y: 46, w: 18, h: 15 },
        { y: 36, w: 14, h: 14 },
        { y: 26, w: 10, h: 13 },
      ]) {
        ctx.fillStyle = '#2f593f';
        ctx.beginPath();
        ctx.moveTo(32, t.y - t.h);
        ctx.lineTo(32 + t.w, t.y);
        ctx.lineTo(32 - t.w, t.y);
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = '#ecf6fc';
        ctx.beginPath();
        ctx.moveTo(32, t.y - t.h);
        ctx.lineTo(32 + t.w * 0.55, t.y - t.h * 0.45);
        ctx.lineTo(32 - t.w * 0.55, t.y - t.h * 0.45);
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
          ? ['#a6875c', '#ccb184', '#7b603e']
          : id === 'mossy_rock'
            ? ['#7a8078', '#98a196', '#585d56']
            : id === 'volcanic_rock'
              ? ['#4d4a50', '#6d6870', '#2d2b30']
              : ['#96c8e2', '#d8f1ff', '#6598b5'];

      ctx.fillStyle = palette[2];
      ctx.beginPath();
      ctx.moveTo(16, 54);
      ctx.lineTo(24, 37);
      ctx.lineTo(42, 39);
      ctx.lineTo(48, 54);
      ctx.lineTo(32, 58);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = palette[0];
      ctx.beginPath();
      ctx.moveTo(16, 54);
      ctx.lineTo(24, 37);
      ctx.lineTo(35, 44);
      ctx.lineTo(32, 58);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = palette[1];
      ctx.beginPath();
      ctx.moveTo(24, 37);
      ctx.lineTo(42, 39);
      ctx.lineTo(35, 44);
      ctx.closePath();
      ctx.fill();

      if (id === 'mossy_rock') {
        ctx.fillStyle = '#559442';
        ctx.beginPath();
        ctx.ellipse(29, 41, 7, 3, -0.2, 0, Math.PI * 2);
        ctx.fill();
      } else if (id === 'volcanic_rock') {
        ctx.strokeStyle = '#e86f30';
        ctx.lineWidth = 1.8;
        ctx.beginPath();
        ctx.moveTo(26, 40);
        ctx.lineTo(33, 52);
        ctx.stroke();
      }
    } else if (id === 'rock_cave' || id === 'icy_shelter' || id === 'dino_shelter') {
      const isIce = id === 'icy_shelter';
      const isDino = id === 'dino_shelter';
      ctx.fillStyle = isIce ? '#77aecb' : isDino ? '#635140' : '#7a634b';
      ctx.beginPath();
      ctx.moveTo(8, 55);
      ctx.quadraticCurveTo(16, 20, 33, 22);
      ctx.quadraticCurveTo(50, 24, 56, 55);
      ctx.lineTo(32, 61);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = isIce ? '#bce3f7' : isDino ? '#8d755c' : '#a88d6e';
      ctx.beginPath();
      ctx.moveTo(11, 52);
      ctx.quadraticCurveTo(18, 24, 34, 24);
      ctx.lineTo(34, 42);
      ctx.lineTo(18, 54);
      ctx.closePath();
      ctx.fill();
      if (isDino) {
        // Prehistoric mossy vine cap
        ctx.fillStyle = '#3f7836';
        ctx.beginPath();
        ctx.ellipse(30, 26, 13, 4.5, 0, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.fillStyle = isIce ? '#1e394a' : '#22170f';
      ctx.beginPath();
      ctx.arc(36, 54, 10.5, Math.PI, 0);
      ctx.fill();
    } else if (id === 'egg_incubator') {
      // Heated glass dinosaur egg incubator dome
      ctx.fillStyle = '#4e5d6b';
      ctx.beginPath();
      ctx.ellipse(32, 53, 15, 7, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = 'rgba(255, 212, 112, 0.55)';
      ctx.beginPath();
      ctx.arc(32, 48, 12, Math.PI, 0);
      ctx.fill();
      ctx.strokeStyle = '#d4e2ec';
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.fillStyle = '#f2e8cf';
      ctx.beginPath();
      ctx.ellipse(32, 47, 5, 7, 0, 0, Math.PI * 2);
      ctx.fill();
    } else if (id === 'wood_shelter') {
      ctx.fillStyle = '#8b5b2e';
      ctx.beginPath();
      ctx.moveTo(14, 52);
      ctx.lineTo(32, 60);
      ctx.lineTo(32, 38);
      ctx.lineTo(14, 30);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#6e4521';
      ctx.beginPath();
      ctx.moveTo(32, 60);
      ctx.lineTo(50, 52);
      ctx.lineTo(50, 30);
      ctx.lineTo(32, 38);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#29180b';
      ctx.beginPath();
      ctx.moveTo(37, 57);
      ctx.lineTo(46, 53);
      ctx.lineTo(46, 40);
      ctx.lineTo(37, 44);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#b98349';
      ctx.beginPath();
      ctx.moveTo(10, 31);
      ctx.lineTo(32, 20);
      ctx.lineTo(54, 31);
      ctx.lineTo(32, 41);
      ctx.closePath();
      ctx.fill();
    } else if (id === 'water_filter') {
      ctx.fillStyle = '#3b7391';
      ctx.beginPath();
      ctx.roundRect(21, 34, 22, 22, 5);
      ctx.fill();
      ctx.fillStyle = '#9fe2fa';
      ctx.beginPath();
      ctx.ellipse(32, 34, 11, 4.5, 0, 0, Math.PI * 2);
      ctx.fill();
      // Rising air bubbles
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(28, 26, 2.5, 0, Math.PI * 2);
      ctx.arc(35, 22, 3, 0, Math.PI * 2);
      ctx.arc(31, 16, 2, 0, Math.PI * 2);
      ctx.fill();
    } else if (id === 'marine_buoy') {
      ctx.strokeStyle = 'rgba(220, 248, 255, 0.7)';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.ellipse(32, 53, 13, 5, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.fillStyle = '#e85342';
      ctx.beginPath();
      ctx.arc(32, 44, 10, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#fff8eb';
      ctx.fillRect(22, 41, 20, 5);
    } else if (id === 'show_hoop') {
      // Aqua floating pontoon + golden Marine Show jump ring
      ctx.fillStyle = '#2c8cb8';
      ctx.beginPath();
      ctx.ellipse(32, 54, 16, 5.5, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#f5bd38';
      ctx.lineWidth = 4.2;
      ctx.beginPath();
      ctx.ellipse(32, 34, 12, 16, 0, 0, Math.PI * 2);
      ctx.stroke();
    } else if (id === 'coral_reef') {
      ctx.fillStyle = '#e8725e';
      ctx.beginPath();
      ctx.arc(24, 48, 8, 0, Math.PI * 2);
      ctx.arc(32, 44, 7, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#3da88a';
      ctx.beginPath();
      ctx.ellipse(40, 48, 7, 11, 0.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#f2c15a';
      ctx.beginPath();
      ctx.arc(31, 52, 5.5, 0, Math.PI * 2);
      ctx.fill();
    }

    return canvas;
  }

  private buildBuildingSprites(): void {
    for (const cfg of ALL_BUILDINGS) {
      this.buildingSprites.set(cfg.id, this.renderBuilding(cfg.id));
    }
  }

  private renderBuilding(id: BuildingId): HTMLCanvasElement {
    const w = 64;
    const h = 68;
    const canvas = createCanvas(w, h);
    const ctx = canvas.getContext('2d')!;

    if (id === 'show_grandstand') {
      // Tiered Marine Show stadium bleachers with blue awning
      ctx.fillStyle = 'rgba(18,28,18,0.28)';
      ctx.beginPath();
      ctx.ellipse(32, 57, 25, 10, 0, 0, Math.PI * 2);
      ctx.fill();

      // Concrete base
      ctx.fillStyle = '#c8d4dc';
      ctx.beginPath();
      ctx.moveTo(10, 50);
      ctx.lineTo(32, 60);
      ctx.lineTo(54, 50);
      ctx.lineTo(32, 40);
      ctx.closePath();
      ctx.fill();

      // 3 blue stadium bleacher rows
      for (let row = 0; row < 3; row++) {
        const yOff = row * 7;
        ctx.fillStyle = row % 2 === 0 ? '#277bb0' : '#3896cc';
        ctx.beginPath();
        ctx.moveTo(13 + row * 2, 45 - yOff);
        ctx.lineTo(32, 53 - yOff);
        ctx.lineTo(51 - row * 2, 45 - yOff);
        ctx.lineTo(32, 38 - yOff);
        ctx.closePath();
        ctx.fill();
      }

      // Canopy awning posts & blue-and-gold roof
      ctx.strokeStyle = '#eef5fa';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(16, 36);
      ctx.lineTo(16, 18);
      ctx.moveTo(48, 36);
      ctx.lineTo(48, 18);
      ctx.stroke();

      ctx.fillStyle = '#1b5f8a';
      ctx.beginPath();
      ctx.moveTo(12, 20);
      ctx.lineTo(32, 10);
      ctx.lineTo(52, 20);
      ctx.lineTo(32, 29);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = '#f2c14e';
      ctx.lineWidth = 1.6;
      ctx.stroke();
      return canvas;
    }

    if (id === 'park_bench') {
      ctx.fillStyle = 'rgba(18,28,18,0.22)';
      ctx.beginPath();
      ctx.ellipse(32, 54, 12, 5, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#4e331c';
      ctx.fillRect(23, 47, 3, 7);
      ctx.fillRect(38, 47, 3, 7);
      ctx.fillStyle = '#a8743e';
      ctx.beginPath();
      ctx.moveTo(20, 47);
      ctx.lineTo(35, 40);
      ctx.lineTo(44, 44);
      ctx.lineTo(29, 51);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#8b5c2d';
      ctx.beginPath();
      ctx.moveTo(20, 42);
      ctx.lineTo(35, 35);
      ctx.lineTo(35, 40);
      ctx.lineTo(20, 47);
      ctx.closePath();
      ctx.fill();
      return canvas;
    }

    if (id === 'trash_can') {
      ctx.fillStyle = 'rgba(18,28,18,0.22)';
      ctx.beginPath();
      ctx.ellipse(32, 55, 8, 4, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#3c6e42';
      ctx.fillRect(26, 40, 12, 14);
      ctx.fillStyle = '#254a2a';
      ctx.beginPath();
      ctx.ellipse(32, 40, 6.5, 3, 0, 0, Math.PI * 2);
      ctx.fill();
      return canvas;
    }

    const wallLeft =
      id === 'burger_stand'
        ? '#f3e5c7'
        : id === 'lemonade_kiosk'
          ? '#fff3c4'
          : id === 'gift_shop'
            ? '#e8d7b5'
            : '#d6e3ea';
    const wallRight =
      id === 'burger_stand'
        ? '#d4c19c'
        : id === 'lemonade_kiosk'
          ? '#e5d496'
          : id === 'gift_shop'
            ? '#c6b38e'
            : '#b2c4cf';
    const roof =
      id === 'burger_stand'
        ? '#cc4435'
        : id === 'lemonade_kiosk'
          ? '#e2aa2e'
          : id === 'gift_shop'
            ? '#2d6e3e'
            : '#3a7199';

    ctx.fillStyle = 'rgba(18,28,18,0.28)';
    ctx.beginPath();
    ctx.ellipse(32, 56, 22, 10, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = wallLeft;
    ctx.beginPath();
    ctx.moveTo(13, 49);
    ctx.lineTo(32, 58);
    ctx.lineTo(32, 34);
    ctx.lineTo(13, 25);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = wallRight;
    ctx.beginPath();
    ctx.moveTo(32, 58);
    ctx.lineTo(51, 49);
    ctx.lineTo(51, 25);
    ctx.lineTo(32, 34);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#3b2c20';
    ctx.beginPath();
    ctx.moveTo(36, 48);
    ctx.lineTo(47, 43);
    ctx.lineTo(47, 34);
    ctx.lineTo(36, 39);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = roof;
    ctx.beginPath();
    ctx.moveTo(32, 14);
    ctx.lineTo(54, 26);
    ctx.lineTo(32, 37);
    ctx.lineTo(10, 26);
    ctx.closePath();
    ctx.fill();

    if (id === 'burger_stand') {
      ctx.fillStyle = '#e6aa4b';
      ctx.beginPath();
      ctx.arc(32, 14, 6, Math.PI, 0);
      ctx.fill();
      ctx.fillStyle = '#6c3219';
      ctx.fillRect(26, 14, 12, 2.5);
    } else if (id === 'lemonade_kiosk') {
      ctx.fillStyle = '#ffe459';
      ctx.beginPath();
      ctx.arc(32, 13, 5.5, 0, Math.PI * 2);
      ctx.fill();
    } else if (id === 'gift_shop') {
      ctx.fillStyle = '#e7bd58';
      ctx.fillRect(27, 11, 10, 7);
    } else if (id === 'restroom') {
      ctx.fillStyle = '#ffffff';
      ctx.font = '800 9px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('WC', 32, 28);
    }

    return canvas;
  }

  private buildEntranceGateSprite(): HTMLCanvasElement {
    const w = 180;
    const h = 118;
    const canvas = createCanvas(w, h);
    const ctx = canvas.getContext('2d')!;

    ctx.fillStyle = 'rgba(18, 32, 18, 0.28)';
    ctx.beginPath();
    ctx.ellipse(w / 2, h - 18, 72, 20, 0, 0, Math.PI * 2);
    ctx.fill();

    const drawPillar = (cx: number, baseY: number) => {
      ctx.fillStyle = '#d9c49d';
      ctx.beginPath();
      ctx.moveTo(cx - 16, baseY - 6);
      ctx.lineTo(cx, baseY + 2);
      ctx.lineTo(cx, baseY - 48);
      ctx.lineTo(cx - 16, baseY - 56);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#b49b72';
      ctx.beginPath();
      ctx.moveTo(cx, baseY + 2);
      ctx.lineTo(cx + 16, baseY - 6);
      ctx.lineTo(cx + 16, baseY - 56);
      ctx.lineTo(cx, baseY - 48);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#efe0bf';
      ctx.beginPath();
      ctx.moveTo(cx, baseY - 66);
      ctx.lineTo(cx + 18, baseY - 57);
      ctx.lineTo(cx, baseY - 48);
      ctx.lineTo(cx - 18, baseY - 57);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#2b6a3b';
      ctx.beginPath();
      ctx.moveTo(cx, baseY - 76);
      ctx.lineTo(cx + 14, baseY - 59);
      ctx.lineTo(cx, baseY - 52);
      ctx.lineTo(cx - 14, baseY - 59);
      ctx.closePath();
      ctx.fill();
    };

    drawPillar(w / 2 - 48, h - 22);
    drawPillar(w / 2 + 48, h - 22);

    ctx.fillStyle = '#6f4826';
    ctx.fillRect(w / 2 - 50, h - 76, 100, 14);
    ctx.fillStyle = '#926336';
    ctx.fillRect(w / 2 - 50, h - 78, 100, 5);

    ctx.fillStyle = '#1f532c';
    ctx.beginPath();
    ctx.roundRect(w / 2 - 38, h - 92, 76, 26, 8);
    ctx.fill();
    ctx.strokeStyle = '#e7bd58';
    ctx.lineWidth = 2.5;
    ctx.stroke();

    ctx.fillStyle = '#fff4cf';
    ctx.font = '800 13px "Fredoka", system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('ZOO', w / 2, h - 78);

    const drawShrub = (sx: number, sy: number) => {
      ctx.fillStyle = '#2d6e35';
      ctx.beginPath();
      ctx.arc(sx, sy, 8, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#53a64b';
      ctx.beginPath();
      ctx.arc(sx - 2, sy - 2, 5, 0, Math.PI * 2);
      ctx.fill();
    };
    drawShrub(w / 2 - 64, h - 24);
    drawShrub(w / 2 + 64, h - 24);

    return canvas;
  }
}
