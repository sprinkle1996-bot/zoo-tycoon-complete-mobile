import type { Sprite } from './model3d';
import { modelSprites } from './ModelSprites';
import { TERRAIN_MAP } from '../data/terrain';
import { edgeNeighborDelta, HALF_H, HALF_W, TILE_H, viewEdgeToMapEdge, type Point2D } from '../engine/IsoMath';
import type { TileMap } from '../engine/TileMap';
import type { LitterItem } from '../types/entities';
import type { MapRotation } from '../types/game';
import type { FenceSegment, TileData } from '../types/grid';
import {
  computeFoliageSway,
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
  drawAnimatedWaterTile(
    ctx: CanvasRenderingContext2D,
    map: TileMap,
    tile: TileData,
    pos: { x: number; y: number },
    rot: MapRotation,
    shimmerPhase: number,
  ): void {
    const nDir = edgeNeighborDelta(viewEdgeToMapEdge('n', rot));
    const eDir = edgeNeighborDelta(viewEdgeToMapEdge('e', rot));
    const sDir = edgeNeighborDelta(viewEdgeToMapEdge('s', rot));
    const wDir = edgeNeighborDelta(viewEdgeToMapEdge('w', rot));

    // Depth tinting layer
    if (tile.waterDepth >= 3) {
      const depth = tile.waterDepth;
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

  /** Sandy floor of a tank with weed, seen through the full depth of water. */
  drawTankBed(ctx: CanvasRenderingContext2D, tile: TileData, quad: readonly Point2D[], timeMs: number): void {
    const x = quad[0].x;
    const y = quad[1].y;
    const seed = (tile.x * 41 + tile.y * 97) & 63;
    if (seed % 5 === 0) {
      const sway = Math.sin(timeMs * 0.0018 + tile.x + tile.y) * 3;
      const tall = 8 + tile.tankLevel * 5;
      ctx.strokeStyle = 'rgba(46, 132, 82, 0.8)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      for (const [ox, len] of [[-6, 1], [0, 0.75], [5, 0.9]] as const) {
        ctx.moveTo(x + ox, y + 5);
        ctx.quadraticCurveTo(x + ox - sway, y + 5 - tall * len * 0.5, x + ox + sway, y + 5 - tall * len);
      }
      ctx.stroke();
    } else if (seed % 7 === 1) {
      ctx.fillStyle = 'rgba(46, 74, 88, 0.75)';
      ctx.beginPath();
      ctx.ellipse(x + 4, y + 2, 7, 3.4, 0, 0, Math.PI * 2);
      ctx.ellipse(x - 5, y + 4, 4, 2.2, 0, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  /** The water surface of a tank, laid over the animals below it. */
  drawTankSurface(
    ctx: CanvasRenderingContext2D,
    map: TileMap,
    tile: TileData,
    quad: readonly Point2D[],
    rot: MapRotation,
    shimmerPhase: number,
    timeMs: number,
  ): void {
    const [t, r, b, l] = quad;
    for (const bubble of sampleTankBubbles(tile.x, tile.y, tile.tankLevel, timeMs)) {
      ctx.fillStyle = `rgba(225, 250, 255, ${bubble.alpha.toFixed(2)})`;
      ctx.beginPath();
      ctx.arc(t.x + bubble.offsetX, r.y + bubble.offsetY, bubble.radius, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.fillStyle = 'rgba(46, 158, 200, 0.36)';
    ctx.beginPath();
    for (const p of quad) ctx.lineTo(p.x, p.y);
    ctx.closePath();
    ctx.fill();

    // A bright line where the water meets glass or a deck
    const foam = 0.4 + 0.2 * Math.sin(shimmerPhase * 1.45 + tile.x * 0.9 + tile.y * 0.7);
    ctx.strokeStyle = `rgba(226, 251, 255, ${foam.toFixed(2)})`;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    for (const [edge, p, q] of [['n', t, r], ['e', r, b], ['s', b, l], ['w', l, t]] as const) {
      const mapEdge = viewEdgeToMapEdge(edge, rot);
      const d = edgeNeighborDelta(mapEdge);
      const next = map.getTile(tile.x + d.x, tile.y + d.y);
      if (!tile.edges[mapEdge] && next && TERRAIN_MAP[next.terrain].isWater) continue;
      ctx.moveTo(p.x, p.y);
      ctx.lineTo(q.x, q.y);
    }
    ctx.stroke();

    const wave = Math.sin(shimmerPhase + tile.x * 0.7 + tile.y * 0.9);
    if (wave > 0.2) {
      ctx.fillStyle = `rgba(236, 253, 255, ${(0.2 + (wave - 0.2) * 0.4).toFixed(2)})`;
      ctx.fillRect(t.x - 9 + wave * 5, r.y - 2, 13, 1.5);
      ctx.fillRect(t.x + 2 - wave * 4, r.y + 4, 8, 1.2);
    }
  }

  /** Every tank wall is glass: plain acrylic, thick glass in a steel frame, or the keepers' door in either. */
  drawTankGlass(
    ctx: CanvasRenderingContext2D,
    x1: number,
    y1: number,
    x2: number,
    y2: number,
    h: number,
    kind: 'plain' | 'armored' | 'door',
    postColor: string,
    timeMs: number,
    isFront: boolean,
  ): void {
    const line = (xa: number, ya: number, xb: number, yb: number) => {
      ctx.beginPath();
      ctx.moveTo(xa, ya);
      ctx.lineTo(xb, yb);
      ctx.stroke();
    };
    const grad = ctx.createLinearGradient(x1, y1 - h, x1, y1);
    // The near glass stays clear enough to watch the animals through
    grad.addColorStop(0, isFront ? 'rgba(150, 228, 248, 0.2)' : 'rgba(130, 216, 242, 0.3)');
    grad.addColorStop(0.5, isFront ? 'rgba(48, 158, 204, 0.24)' : 'rgba(46, 150, 196, 0.38)');
    grad.addColorStop(1, isFront ? 'rgba(16, 84, 130, 0.38)' : 'rgba(18, 88, 132, 0.5)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
    ctx.lineTo(x2, y2 - h);
    ctx.lineTo(x1, y1 - h);
    ctx.closePath();
    ctx.fill();

    // Waterline just under the rim
    const wave = Math.sin(timeMs * 0.004 + (x1 + y1) * 0.05) * 1.3;
    const top = Math.max(1, h - 5);
    ctx.strokeStyle = 'rgba(225, 252, 255, 0.8)';
    ctx.lineWidth = 2;
    line(x1, y1 - top + wave * 0.5, x2, y2 - top - wave * 0.5);

    // Glare
    const mx = (x1 + x2) * 0.5;
    const my = (y1 + y2) * 0.5;
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.32)';
    ctx.lineWidth = 1.4;
    line(mx - 4, my - h * 0.72, mx + 2, my - h * 0.22);
    const along = (f: number) => ({ x: x1 + (x2 - x1) * f, y: y1 + (y2 - y1) * f });

    if (kind === 'armored') {
      // A second streak shows how thick the pane is
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.2)';
      line(mx + 1, my - h * 0.7, mx + 6, my - h * 0.3);
      // Steel sill, rim and posts, with a bolt at each corner
      const lit = (x2 - x1) * (y2 - y1) > 0;
      const steel = lit ? '#b9c6cf' : '#93a2ad';
      ctx.strokeStyle = postColor;
      ctx.lineWidth = 4.2;
      line(x1, y1 - 1.6, x2, y2 - 1.6);
      line(x1, y1 - h + 1, x2, y2 - h + 1);
      line(x1, y1, x1, y1 - h);
      line(x2, y2, x2, y2 - h);
      ctx.strokeStyle = steel;
      ctx.lineWidth = 2;
      line(x1, y1 - 1.9, x2, y2 - 1.9);
      line(x1, y1 - h + 0.6, x2, y2 - h + 0.6);
      line(x1, y1, x1, y1 - h);
      line(x2, y2, x2, y2 - h);
      ctx.fillStyle = '#eef4f7';
      for (const f of [0.14, 0.86]) {
        const p = along(f);
        ctx.fillRect(p.x - 0.7, p.y - h, 1.5, 1.5);
        ctx.fillRect(p.x - 0.7, p.y - 2.6, 1.5, 1.5);
      }
      return;
    }

    ctx.strokeStyle = postColor;
    ctx.lineWidth = 2.1;
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x1, y1 - h);
    ctx.lineTo(x2, y2 - h);
    ctx.lineTo(x2, y2);
    ctx.stroke();

    if (kind === 'door') {
      // A glass hatch in a bright frame, with a handle
      const a = along(0.2);
      const b = along(0.8);
      const up = Math.max(8, Math.min(h - 3, 34));
      ctx.fillStyle = 'rgba(120, 236, 246, 0.2)';
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
      ctx.lineTo(b.x, b.y - up);
      ctx.lineTo(a.x, a.y - up);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = '#1b4a5c';
      ctx.lineWidth = 3.4;
      ctx.stroke();
      ctx.strokeStyle = '#8ff0f4';
      ctx.lineWidth = 1.5;
      ctx.stroke();
      const grip = along(0.68);
      ctx.strokeStyle = '#f2d06a';
      ctx.lineWidth = 2;
      line(grip.x, grip.y - up * 0.42, grip.x, grip.y - up * 0.6);
    }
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

  /** Plants vary a little in size from tile to tile and lean with the wind; rocks stay put. */
  drawModelScenery(
    ctx: CanvasRenderingContext2D,
    sprite: Sprite,
    centre: { x: number; y: number },
    tileX: number,
    tileY: number,
    isFoliage: boolean,
    timeMs: number,
    scale: number,
  ): void {
    ctx.save();
    ctx.translate(centre.x, centre.y);
    if (isFoliage) ctx.transform(1, 0, computeFoliageSway(tileX, tileY, timeMs) * 0.4, 1, 0, 0);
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
