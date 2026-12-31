import type { Sprite } from './model3d';
import { modelSprites } from './ModelSprites';
import { TERRAIN_MAP } from '../data/terrain';
import { edgeNeighborDelta, ELEV_STEP, HALF_H, HALF_W, TILE_H, viewEdgeToMapEdge } from '../engine/IsoMath';
import type { TileMap } from '../engine/TileMap';
import type { LitterItem } from '../types/entities';
import type { MapRotation } from '../types/game';
import type { FenceSegment, TileData } from '../types/grid';
import type { TerrainConfig } from '../types/registry';
import {
  computeFoliageSway,
  computeTileSlopeInfo,
  getFenceIntegrityState,
  sampleTankBubbles,
} from '../world/EnvironmentSystem';
import type { SpriteFactory } from './SpriteFactory';

/**
 * Renders dynamic 2003-style Zoo Tycoon environment behaviors:
 * - Shaded angled isometric elevation slopes & cliff strata
 * - Animated shimmering water, pulsing shoreline foam, underwater kelp/rocks & rising tank bubbles
 * - Translucent tinted acrylic Marine Mania tank walls showing depth layers
 * - Staggered sine-wave wind sway on trees & foliage
 * - Pre-cached path litter & exhibit animal waste (with tiny circling flies)
 * - 3-state fence integrity (intact / worn / broken) + electric fence spark arcs
 */
export class EnvironmentRenderer {
  drawElevationSlopes(
    ctx: CanvasRenderingContext2D,
    map: TileMap,
    tile: TileData,
    pos: { x: number; y: number },
    rot: MapRotation,
    cfg: TerrainConfig,
  ): void {
    const slope = computeTileSlopeInfo(tile, map, rot);
    if (!slope.hasSlopes) return;

    // Front-left angled cliff/slope face (sunlit-mid tone)
    if (slope.dropSouth > 0) {
      const h = slope.dropSouth * ELEV_STEP + 2;
      const grad = ctx.createLinearGradient(pos.x - HALF_W, pos.y + HALF_H, pos.x - HALF_W, pos.y + HALF_H + h);
      grad.addColorStop(0, cfg.baseColor);
      grad.addColorStop(0.24, cfg.cliffLeft);
      grad.addColorStop(1, cfg.cliffRight);
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.moveTo(pos.x - HALF_W, pos.y + HALF_H);
      ctx.lineTo(pos.x, pos.y + TILE_H);
      ctx.lineTo(pos.x, pos.y + TILE_H + h);
      ctx.lineTo(pos.x - HALF_W, pos.y + HALF_H + h);
      ctx.closePath();
      ctx.fill();

      // Sunlit top bevel highlight + earthen strata ridge
      ctx.strokeStyle = 'rgba(255, 245, 210, 0.24)';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(pos.x - HALF_W, pos.y + HALF_H + 1);
      ctx.lineTo(pos.x, pos.y + TILE_H + 1);
      ctx.stroke();

      ctx.strokeStyle = 'rgba(28, 22, 14, 0.26)';
      ctx.lineWidth = 0.9;
      ctx.beginPath();
      ctx.moveTo(pos.x - HALF_W, pos.y + HALF_H + h * 0.55);
      ctx.lineTo(pos.x, pos.y + TILE_H + h * 0.55);
      ctx.stroke();
    }

    // Front-right angled cliff/slope face (shadowed side)
    if (slope.dropEast > 0) {
      const h = slope.dropEast * ELEV_STEP + 2;
      const grad = ctx.createLinearGradient(pos.x, pos.y + TILE_H, pos.x, pos.y + TILE_H + h);
      grad.addColorStop(0, cfg.cliffLeft);
      grad.addColorStop(0.32, cfg.cliffRight);
      grad.addColorStop(1, '#261e15');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.moveTo(pos.x, pos.y + TILE_H);
      ctx.lineTo(pos.x + HALF_W, pos.y + HALF_H);
      ctx.lineTo(pos.x + HALF_W, pos.y + HALF_H + h);
      ctx.lineTo(pos.x, pos.y + TILE_H + h);
      ctx.closePath();
      ctx.fill();

      // Shadowed corner crease + strata
      ctx.strokeStyle = 'rgba(12, 10, 8, 0.34)';
      ctx.lineWidth = 1.1;
      ctx.beginPath();
      ctx.moveTo(pos.x, pos.y + TILE_H);
      ctx.lineTo(pos.x, pos.y + TILE_H + h);
      ctx.moveTo(pos.x, pos.y + TILE_H + h * 0.55);
      ctx.lineTo(pos.x + HALF_W, pos.y + HALF_H + h * 0.55);
      ctx.stroke();
    }

    // Subtle ambient occlusion shadow cast at the foot of adjacent higher slopes (N/W)
    if (slope.riseNorth > 0) {
      ctx.save();
      ctx.fillStyle = 'rgba(10, 18, 8, 0.18)';
      ctx.beginPath();
      ctx.moveTo(pos.x, pos.y);
      ctx.lineTo(pos.x + HALF_W, pos.y + HALF_H);
      ctx.lineTo(pos.x + HALF_W - 7, pos.y + HALF_H + 4);
      ctx.lineTo(pos.x - 5, pos.y + 5);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }
    if (slope.riseWest > 0) {
      ctx.save();
      ctx.fillStyle = 'rgba(255, 248, 215, 0.1)';
      ctx.beginPath();
      ctx.moveTo(pos.x - HALF_W, pos.y + HALF_H);
      ctx.lineTo(pos.x, pos.y);
      ctx.lineTo(pos.x + 5, pos.y + 4);
      ctx.lineTo(pos.x - HALF_W + 7, pos.y + HALF_H + 4);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }
  }

  drawAnimatedWaterTile(
    ctx: CanvasRenderingContext2D,
    map: TileMap,
    tile: TileData,
    pos: { x: number; y: number },
    rot: MapRotation,
    shimmerPhase: number,
    timeMs: number,
    isMarineTank: boolean,
  ): void {
    const nDir = edgeNeighborDelta(viewEdgeToMapEdge('n', rot));
    const eDir = edgeNeighborDelta(viewEdgeToMapEdge('e', rot));
    const sDir = edgeNeighborDelta(viewEdgeToMapEdge('s', rot));
    const wDir = edgeNeighborDelta(viewEdgeToMapEdge('w', rot));

    // Depth tinting layer
    if (tile.waterDepth >= 3 || isMarineTank) {
      const depth = Math.max(tile.waterDepth, isMarineTank ? 3 : 2);
      const deepAlpha = Math.min(0.36, (depth - 2) * 0.1);
      ctx.fillStyle = `rgba(6, 38, 66, ${deepAlpha.toFixed(2)})`;
      ctx.beginPath();
      ctx.moveTo(pos.x, pos.y);
      ctx.lineTo(pos.x + HALF_W, pos.y + HALF_H);
      ctx.lineTo(pos.x, pos.y + TILE_H);
      ctx.lineTo(pos.x - HALF_W, pos.y + HALF_H);
      ctx.closePath();
      ctx.fill();
    }

    // Underwater kelp blades, submerged stones, and rising bubbles inside Marine Mania tanks!
    if (isMarineTank) {
      const seed = (tile.x * 41 + tile.y * 97) & 63;
      if (seed % 5 === 0) {
        // Underwater swaying kelp fronds
        const sway = Math.sin(timeMs * 0.0028 + tile.x + tile.y) * 2.6;
        ctx.save();
        ctx.strokeStyle = 'rgba(34, 128, 92, 0.56)';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(pos.x - 5, pos.y + HALF_H + 5);
        ctx.quadraticCurveTo(pos.x - 5 + sway, pos.y + HALF_H - 1, pos.x - 4 + sway * 1.4, pos.y + HALF_H - 7);
        ctx.moveTo(pos.x + 2, pos.y + HALF_H + 6);
        ctx.quadraticCurveTo(pos.x + 2 - sway * 0.8, pos.y + HALF_H + 1, pos.x + 3 + sway, pos.y + HALF_H - 5);
        ctx.stroke();
        ctx.restore();
      } else if (seed % 7 === 1) {
        // Submerged seabed pebbles
        ctx.fillStyle = 'rgba(42, 86, 102, 0.45)';
        ctx.beginPath();
        ctx.ellipse(pos.x + 4, pos.y + HALF_H + 2, 5.5, 2.4, 0, 0, Math.PI * 2);
        ctx.fill();
      }

      const bubbles = sampleTankBubbles(tile.x, tile.y, Math.max(3, tile.waterDepth), timeMs);
      if (bubbles.length > 0) {
        ctx.save();
        for (const b of bubbles) {
          ctx.fillStyle = `rgba(220, 250, 255, ${b.alpha.toFixed(2)})`;
          ctx.beginPath();
          ctx.arc(pos.x + b.offsetX, pos.y + b.offsetY, b.radius, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();
      }
    }

    // Crisp 2003 sandy shoreline banks + gentle animated turquoise foam where water meets land
    const nTile = map.getTile(tile.x + nDir.x, tile.y + nDir.y);
    const eTile = map.getTile(tile.x + eDir.x, tile.y + eDir.y);
    const sTile = map.getTile(tile.x + sDir.x, tile.y + sDir.y);
    const wTile = map.getTile(tile.x + wDir.x, tile.y + wDir.y);
    const foamPulse = 0.42 + 0.22 * Math.sin(shimmerPhase * 1.45 + tile.x * 0.9 + tile.y * 0.7);

    const drawShoreEdge = (
      neighbor: TileData | null,
      ax: number,
      ay: number,
      bx: number,
      by: number,
      inwardX: number,
      inwardY: number,
    ) => {
      if (!neighbor || TERRAIN_MAP[neighbor.terrain].isWater) return;
      const bankColor =
        neighbor.terrain === 'snow'
          ? '#c7dce8'
          : neighbor.terrain === 'sand'
            ? '#c99c62'
            : '#9a8458';
      ctx.save();
      ctx.strokeStyle = bankColor;
      ctx.lineWidth = 3.2;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(ax, ay);
      ctx.lineTo(bx, by);
      ctx.stroke();

      ctx.strokeStyle = `rgba(222, 252, 255, ${foamPulse.toFixed(2)})`;
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(ax + inwardX * 3.2, ay + inwardY * 2.1);
      ctx.lineTo(bx + inwardX * 3.2, by + inwardY * 2.1);
      ctx.stroke();
      ctx.restore();
    };

    drawShoreEdge(nTile, pos.x, pos.y, pos.x + HALF_W, pos.y + HALF_H, -0.7, 0.8);
    drawShoreEdge(eTile, pos.x + HALF_W, pos.y + HALF_H, pos.x, pos.y + TILE_H, -0.7, -0.8);
    drawShoreEdge(sTile, pos.x, pos.y + TILE_H, pos.x - HALF_W, pos.y + HALF_H, 0.7, -0.8);
    drawShoreEdge(wTile, pos.x - HALF_W, pos.y + HALF_H, pos.x, pos.y, 0.7, 0.8);

    // Dual animated sunlight caustic shimmer highlights
    const waveA = Math.sin(shimmerPhase + tile.x * 0.7 + tile.y * 0.9);
    if (waveA > 0.35) {
      ctx.fillStyle = `rgba(232, 253, 255, ${(0.22 + (waveA - 0.35) * 0.4).toFixed(2)})`;
      ctx.fillRect(pos.x - 7 + waveA * 4, pos.y + HALF_H - 1.5, 10, 1.5);
    }
    const waveB = Math.sin(shimmerPhase * 1.3 + tile.x * 1.1 - tile.y * 0.6);
    if (waveB > 0.55) {
      ctx.fillStyle = 'rgba(204, 247, 255, 0.28)';
      ctx.fillRect(pos.x - 2 - waveB * 3, pos.y + HALF_H + 3.5, 7, 1.2);
    }
  }

  /**
   * Renders translucent tinted acrylic glass wall styling for Marine Mania tanks so depth
   * layers, waterline meniscus, and swimming animals beneath the surface stay clearly visible.
   */
  drawAcrylicTankWall(
    ctx: CanvasRenderingContext2D,
    x1: number,
    y1: number,
    x2: number,
    y2: number,
    h: number,
    isGlass: boolean,
    postColor: string,
    timeMs: number,
  ): void {
    if (isGlass) {
      const grad = ctx.createLinearGradient(x1, y1 - h, x1, y1);
      grad.addColorStop(0, 'rgba(130, 224, 248, 0.34)');
      grad.addColorStop(0.55, 'rgba(42, 162, 206, 0.44)');
      grad.addColorStop(1, 'rgba(18, 92, 134, 0.58)');
      ctx.fillStyle = grad;
    } else {
      ctx.fillStyle = 'rgba(136, 156, 168, 0.92)';
    }

    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
    ctx.lineTo(x2, y2 - h);
    ctx.lineTo(x1, y1 - h);
    ctx.closePath();
    ctx.fill();

    if (isGlass) {
      // Animated waterline meniscus ribbon near top of glass
      const wave = Math.sin(timeMs * 0.004 + (x1 + y1) * 0.05) * 1.3;
      ctx.strokeStyle = 'rgba(225, 252, 255, 0.8)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(x1, y1 - h * 0.8 + wave);
      ctx.lineTo(x2, y2 - h * 0.8 - wave);
      ctx.stroke();

      // Diagonal acrylic glare streak
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.32)';
      ctx.lineWidth = 1.4;
      const mx = (x1 + x2) * 0.5;
      const my = (y1 + y2) * 0.5;
      ctx.beginPath();
      ctx.moveTo(mx - 4, my - h * 0.72);
      ctx.lineTo(mx + 2, my - h * 0.22);
      ctx.stroke();
    }

    ctx.strokeStyle = postColor;
    ctx.lineWidth = 2.1;
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x1, y1 - h);
    ctx.lineTo(x2, y2 - h);
    ctx.lineTo(x2, y2);
    ctx.stroke();
  }

  /**
   * Renders 3-state fence degradation overlays (intact -> worn/cracked -> broken)
   * and animated electric spark arcs on damaged or unpowered electrified fences.
   */
  drawFenceIntegrityOverlay(
    ctx: CanvasRenderingContext2D,
    x1: number,
    y1: number,
    x2: number,
    y2: number,
    h: number,
    seg: FenceSegment,
    isElectrified: boolean,
    timeMs: number,
  ): void {
    const state = getFenceIntegrityState(seg.health);
    if (state === 'intact' && (!isElectrified || seg.isPowered !== false)) return;

    const mx = (x1 + x2) * 0.5;
    const my = (y1 + y2) * 0.5;

    if (state === 'worn') {
      // Visible cracks & rust patches
      ctx.strokeStyle = '#3b2416';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(mx - 4, my - h * 0.85);
      ctx.lineTo(mx - 1, my - h * 0.52);
      ctx.lineTo(mx + 3, my - h * 0.25);
      ctx.stroke();

      ctx.fillStyle = 'rgba(176, 84, 38, 0.55)';
      ctx.fillRect(mx - 3, my - h * 0.45, 5, 3);
    } else if (state === 'broken') {
      // Breached jagged gap + snapped rail debris
      ctx.fillStyle = 'rgba(26, 20, 14, 0.55)';
      ctx.beginPath();
      ctx.moveTo(mx - 6, my - h * 0.92);
      ctx.lineTo(mx + 6, my - h * 0.92);
      ctx.lineTo(mx + 4, my - 2);
      ctx.lineTo(mx - 5, my - 2);
      ctx.closePath();
      ctx.fill();

      // Snapped cross-splinters & warning stripe
      ctx.strokeStyle = '#e04f3e';
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.moveTo(mx - 6, my - h * 0.8);
      ctx.lineTo(mx + 5, my - h * 0.25);
      ctx.moveTo(mx + 6, my - h * 0.78);
      ctx.lineTo(mx - 5, my - h * 0.25);
      ctx.stroke();
    }

    // Animated electric sparks on damaged or unpowered electrified fences!
    if (isElectrified && (state !== 'intact' || seg.isPowered === false)) {
      const sparkTick = Math.floor(timeMs * 0.015 + x1 + y1) % 3;
      if (sparkTick !== 0) {
        const jx = Math.sin(timeMs * 0.05 + x1) * 4;
        const jy = Math.cos(timeMs * 0.04 + y1) * 3;
        ctx.strokeStyle = sparkTick === 1 ? '#80e9ff' : '#ffe45e';
        ctx.lineWidth = 1.7;
        ctx.beginPath();
        ctx.moveTo(mx - 5, my - h * 0.65);
        ctx.lineTo(mx + jx * 0.5, my - h * 0.8 + jy);
        ctx.lineTo(mx + 5 + jx * 0.4, my - h * 0.55 - jy);
        ctx.stroke();
      }
    }
  }

  /**
   * Draws scenery anchored at its tile base, applying a gentle staggered sine-wave
   * wind sway transform to trees and foliage sprites.
   */
  drawSceneryWithSway(
    ctx: CanvasRenderingContext2D,
    sp: HTMLCanvasElement,
    pos: { x: number; y: number },
    tileX: number,
    tileY: number,
    isFoliage: boolean,
    timeMs: number,
  ): void {
    const baseX = pos.x;
    const baseY = pos.y + TILE_H + 9;
    if (!isFoliage) {
      ctx.drawImage(sp, baseX - sp.width * 0.5, baseY - sp.height);
      return;
    }

    const sway = computeFoliageSway(tileX, tileY, timeMs);
    ctx.save();
    ctx.translate(baseX, baseY);
    // Horizontal shear keeps trunk base firmly planted while canopy sways gently
    ctx.transform(1, 0, sway, 1, 0, 0);
    ctx.drawImage(sp, -sp.width * 0.5, -sp.height);
    ctx.restore();
  }

  /** Plants vary a little in size from tile to tile and lean with the wind; rocks stay put. */
  drawModelScenery(
    ctx: CanvasRenderingContext2D,
    sprite: Sprite,
    pos: { x: number; y: number },
    tileX: number,
    tileY: number,
    isFoliage: boolean,
    timeMs: number,
  ): void {
    const scale = 0.94 + (((tileX * 73 + tileY * 151) >>> 0) % 7) * 0.045;
    ctx.save();
    ctx.translate(pos.x, pos.y + HALF_H + 3);
    if (isFoliage) ctx.transform(1, 0, computeFoliageSway(tileX, tileY, timeMs) * 0.7, 1, 0, 0);
    modelSprites.draw(ctx, sprite, 0, 0, scale);
    ctx.restore();
  }

  /**
   * Draws pre-cached path litter (cups/wrappers) or exhibit animal waste (with tiny circling flies).
   */
  drawClutterOrWaste(
    ctx: CanvasRenderingContext2D,
    pos: { x: number; y: number },
    item: LitterItem,
    factory: SpriteFactory,
    timeMs: number,
  ): void {
    let hash = 0;
    for (let i = 0; i < item.id.length; i++) hash = (hash * 31 + item.id.charCodeAt(i)) | 0;
    const offsetX = ((Math.abs(hash) % 13) - 6);
    const offsetY = ((Math.abs(hash >> 3) % 7) - 3);
    const cx = pos.x + offsetX;
    const cy = pos.y + HALF_H + offsetY;

    if (item.isAnimalWaste) {
      const sp = factory.getWasteSprite(Math.abs(hash));
      ctx.drawImage(sp, Math.round(cx - sp.width * 0.5), Math.round(cy - sp.height * 0.5));
      // Two tiny buzzing flies circling over uncleaned exhibit waste
      const ang = timeMs * 0.007 + hash;
      ctx.fillStyle = '#1b1d18';
      ctx.fillRect(cx + Math.cos(ang) * 5.5, cy - 6 + Math.sin(ang * 1.4) * 2.5, 1.5, 1.5);
      ctx.fillRect(cx + Math.cos(ang + 2.4) * 4.5, cy - 8 + Math.sin(ang * 1.7 + 1) * 2, 1.5, 1.5);
    } else {
      const sp = factory.getLitterSprite(Math.abs(hash));
      ctx.drawImage(sp, Math.round(cx - sp.width * 0.5), Math.round(cy - sp.height * 0.5));
    }
  }
}
