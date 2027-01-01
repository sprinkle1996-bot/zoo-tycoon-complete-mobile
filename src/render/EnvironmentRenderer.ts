import type { Sprite } from './model3d';
import { modelSprites } from './ModelSprites';
import { kindOfGround, TERRAIN_MAP } from '../data/terrain';
import { edgeNeighborDelta, HALF_H, HALF_W, TILE_H, TILE_W, viewEdgeToMapEdge, type Point2D } from '../engine/IsoMath';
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

const LIGHT_FRAMES = 32;
/** Spare room round a pane of tank glass, for its frame. */
const PANE_PAD = 4;
const FISH_COLORS = ['#ffb037', '#ffe14d', '#ff7a5c', '#7fe3ff'];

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
  private readonly lights: HTMLCanvasElement[] = [];
  private readonly fish: HTMLCanvasElement[] = [];
  private readonly panes = new Map<string, HTMLCanvasElement>();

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
        kindOfGround(neighbor.terrain) === 'snow'
          ? '#c7dce8'
          : neighbor.terrain === 'red_sand' ? '#a8522c' : kindOfGround(neighbor.terrain) === 'sand'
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
    // Well scrambled, or the weed would stand in rows
    const mixed = Math.imul(Math.imul(tile.x + 131, 374761393) ^ Math.imul(tile.y + 57, 668265263), 1274126177);
    const seed = (mixed ^ (mixed >>> 15)) >>> 20;

    // Sunlight, bent by the waves, moving over the sand
    const step = Math.floor(timeMs / 130) + seed;
    ctx.drawImage(this.sunlight(step % LIGHT_FRAMES), x - HALF_W, y - HALF_H, TILE_W, TILE_H);

    if (seed % 5 === 0) {
      const sway = Math.sin(timeMs * 0.0018 + tile.x + tile.y) * 3;
      const tall = 8 + Math.min(6, tile.tankLevel) * 5;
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
    } else if (seed % 9 === 2) {
      // A starfish and a shell
      ctx.fillStyle = seed % 2 ? '#f08a5a' : '#e8d9b8';
      for (let i = 0; i < 5; i++) ctx.fillRect(x + 4 + Math.cos(i * 1.257) * 3 - 1, y + Math.sin(i * 1.257) * 1.7 - 0.8, 2, 1.6);
      ctx.fillStyle = '#f6ead2';
      ctx.fillRect(x - 11, y + 2, 3, 2);
    }
    if (tile.tankLevel > 1 && seed % 6 === 3) this.drawLittleFish(ctx, x, y, seed, tile.tankLevel, timeMs);
  }

  /** One moment of the light on a tank floor, drawn once and kept. */
  private sunlight(frame: number): HTMLCanvasElement {
    const ready = this.lights[frame];
    if (ready) return ready;
    const c = document.createElement('canvas');
    c.width = TILE_W * 2;
    c.height = TILE_H * 2;
    const ctx = c.getContext('2d')!;
    ctx.scale(2, 2);
    const t = (frame / LIGHT_FRAMES) * Math.PI * 2;
    const bend = (k: number) => Math.sin(t + k * 2.1) * 4;
    const x = HALF_W;
    const y = HALF_H;
    ctx.strokeStyle = 'rgba(214, 255, 246, 0.22)';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(x - 24, y + bend(0) * 0.4);
    ctx.quadraticCurveTo(x - 8 + bend(1), y - 8 + bend(2) * 0.5, x + bend(3), y - 1);
    ctx.quadraticCurveTo(x + 9 + bend(4), y + 8, x + 24, y + bend(5) * 0.4);
    ctx.moveTo(x + bend(3), y - 1);
    ctx.quadraticCurveTo(x - 5 + bend(6), y + 6, x - 2 + bend(7), y + 12);
    ctx.stroke();
    this.lights[frame] = c;
    return c;
  }

  /** A small fish, drawn once for each color and direction. */
  private littleFish(color: number, to: 1 | -1): HTMLCanvasElement {
    const key = color * 2 + (to > 0 ? 1 : 0);
    const ready = this.fish[key];
    if (ready) return ready;
    const c = document.createElement('canvas');
    c.width = 28;
    c.height = 14;
    const ctx = c.getContext('2d')!;
    ctx.scale(2, 2);
    ctx.translate(7, 3.5);
    ctx.fillStyle = FISH_COLORS[color];
    ctx.beginPath();
    ctx.ellipse(0, 0, 3.4, 1.7, 0, 0, Math.PI * 2);
    ctx.moveTo(-to * 2.6, 0);
    ctx.lineTo(-to * 5.6, -2);
    ctx.lineTo(-to * 5.6, 2);
    ctx.fill();
    ctx.fillStyle = '#20303a';
    ctx.fillRect(to * 1.7 - 0.5, -0.9, 1, 1);
    this.fish[key] = c;
    return c;
  }

  /** A few small fish going back and forth. Only for show. */
  private drawLittleFish(ctx: CanvasRenderingContext2D, x: number, y: number, seed: number, level: number, timeMs: number): void {
    for (let i = 0; i < 3; i++) {
      const phase = timeMs * 0.0005 * (1 + (seed % 5) * 0.12) + seed + i * 0.35;
      const fx = x + Math.sin(phase) * 19 + (i - 1) * 3;
      const fy = y - level * (4 + (seed % 3) * 2) + Math.sin(phase * 2.3 + i * 2) * 3 + i * 4;
      ctx.drawImage(this.littleFish((seed >> 2) % 4, Math.cos(phase) >= 0 ? 1 : -1), fx - 7, fy - 3.5, 14, 7);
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
    dark = 0,
  ): void {
    const [t, r, b, l] = quad;
    for (const bubble of sampleTankBubbles(tile.x, tile.y, tile.tankLevel, timeMs)) {
      ctx.fillStyle = `rgba(225, 250, 255, ${bubble.alpha.toFixed(2)})`;
      ctx.beginPath();
      ctx.arc(t.x + bubble.offsetX, r.y + bubble.offsetY, bubble.radius, 0, Math.PI * 2);
      ctx.fill();
    }
    // For a show in the dark the whole tank goes blue-black
    ctx.fillStyle = dark > 0 ? `rgba(${Math.round(52 - 46 * dark)}, ${Math.round(186 - 172 * dark)}, ${Math.round(216 - 160 * dark)}, ${(0.24 + 0.5 * dark).toFixed(2)})` : 'rgba(52, 186, 216, 0.24)';
    ctx.beginPath();
    for (const p of quad) ctx.lineTo(p.x, p.y);
    ctx.closePath();
    ctx.fill();

    // A bright line where the water meets glass or a deck
    const foam = 0.4 + 0.2 * Math.sin(shimmerPhase * 1.45 + tile.x * 0.9 + tile.y * 0.7);
    ctx.strokeStyle = `rgba(226, 251, 255, ${foam.toFixed(2)})`;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    let shore = false;
    for (const [edge, p, q] of [['n', t, r], ['e', r, b], ['s', b, l], ['w', l, t]] as const) {
      const mapEdge = viewEdgeToMapEdge(edge, rot);
      const d = edgeNeighborDelta(mapEdge);
      const next = map.getTile(tile.x + d.x, tile.y + d.y);
      if (!tile.edges[mapEdge] && next && TERRAIN_MAP[next.terrain].isWater) continue;
      shore = true;
      ctx.moveTo(p.x, p.y);
      ctx.lineTo(q.x, q.y);
    }
    if (shore) ctx.stroke();

    const wave = Math.sin(shimmerPhase + tile.x * 0.7 + tile.y * 0.9);
    if (wave > 0.2) {
      ctx.fillStyle = `rgba(236, 253, 255, ${(0.2 + (wave - 0.2) * 0.4).toFixed(2)})`;
      ctx.fillRect(t.x - 9 + wave * 5, r.y - 2, 13, 1.5);
      ctx.fillRect(t.x + 2 - wave * 4, r.y + 4, 8, 1.2);
    }
  }

  /** A section of tank wall. Sections are alike, so each kind is drawn once and then copied. */
  drawTankGlass(
    ctx: CanvasRenderingContext2D,
    x1: number,
    y1: number,
    x2: number,
    y2: number,
    h: number,
    kind: 'plain' | 'armored',
    postColor: string,
    isFront: boolean,
    ladder: boolean,
  ): void {
    const left = Math.min(x1, x2);
    const top = Math.min(y1, y2) - h;
    const dx = x2 - x1;
    const dy = y2 - y1;
    // The sand heaps up differently from one to the next
    const sand = isFront ? Math.abs(Math.round(x1 / HALF_W) * 3 + Math.round(y1 / HALF_H)) % 4 : 0;
    const key = `${kind}${isFront ? sand : 'b'},${dx.toFixed(1)},${dy.toFixed(1)},${h.toFixed(1)}`;
    let pane = this.panes.get(key);
    if (!pane) {
      if (this.panes.size > 160) this.panes.clear();
      pane = document.createElement('canvas');
      pane.width = Math.ceil((Math.abs(dx) + PANE_PAD * 2) * 2);
      pane.height = Math.ceil((Math.abs(dy) + h + PANE_PAD * 2) * 2);
      const own = pane.getContext('2d')!;
      own.scale(2, 2);
      own.translate(PANE_PAD - left, PANE_PAD - top);
      this.paintTankGlass(own, x1, y1, x2, y2, h, kind, postColor, sand, isFront);
      this.panes.set(key, pane);
    }
    // The ladder is on the outside: in front of the near glass, behind the far glass
    if (ladder && !isFront) this.drawLadder(ctx, x1, y1, x2, y2, h);
    ctx.drawImage(pane, left - PANE_PAD, top - PANE_PAD, pane.width / 2, pane.height / 2);
    if (ladder && isFront) this.drawLadder(ctx, x1, y1, x2, y2, h);
  }

  /** Steel ladder up the middle of a wall section, its rails curving over the top. */
  private drawLadder(ctx: CanvasRenderingContext2D, x1: number, y1: number, x2: number, y2: number, h: number): void {
    const at = (f: number) => ({ x: x1 + (x2 - x1) * f, y: y1 + (y2 - y1) * f });
    const a = at(0.34);
    const b = at(0.66);
    const over = h + 13;
    for (const [color, wide] of [['#2f3c45', 4], ['#dfe8ed', 2.2]] as const) {
      ctx.strokeStyle = color;
      ctx.lineCap = 'round';
      ctx.lineWidth = wide * 0.72;
      ctx.beginPath();
      for (let up = 5; up < h + 2; up += 6.5) {
        ctx.moveTo(a.x, a.y - up);
        ctx.lineTo(b.x, b.y - up);
      }
      ctx.stroke();
      ctx.lineWidth = wide;
      ctx.beginPath();
      for (const p of [a, b]) {
        ctx.moveTo(p.x, p.y + 1);
        ctx.lineTo(p.x, p.y - over);
      }
      ctx.stroke();
    }
    ctx.lineCap = 'butt';
  }

  /** Every tank wall is glass: plain acrylic, thick glass in a steel frame, or the keepers' door in either. */
  private paintTankGlass(
    ctx: CanvasRenderingContext2D,
    x1: number,
    y1: number,
    x2: number,
    y2: number,
    h: number,
    kind: 'plain' | 'armored',
    postColor: string,
    sand: number,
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
    grad.addColorStop(0, isFront ? 'rgba(170, 240, 250, 0.16)' : 'rgba(120, 222, 240, 0.3)');
    grad.addColorStop(0.5, isFront ? 'rgba(40, 176, 210, 0.2)' : 'rgba(30, 158, 196, 0.36)');
    grad.addColorStop(1, isFront ? 'rgba(0, 104, 150, 0.34)' : 'rgba(6, 104, 146, 0.46)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
    ctx.lineTo(x2, y2 - h);
    ctx.lineTo(x1, y1 - h);
    ctx.closePath();
    ctx.fill();

    if (isFront && h > 14) {
      // The sand bed, cut off by the glass
      const bank = (f: number) => (kind === 'armored' ? 8 : 5) + Math.sin(sand * 1.7 + f * 3.5) * 1.6;
      ctx.fillStyle = '#d9c08a';
      ctx.beginPath();
      ctx.moveTo(x1, y1);
      ctx.lineTo(x2, y2);
      ctx.lineTo(x2, y2 - bank(1));
      ctx.quadraticCurveTo((x1 + x2) / 2, (y1 + y2) / 2 - bank(0.5) * 1.25, x1, y1 - bank(0));
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = 'rgba(120, 92, 48, 0.5)';
      for (const f of [0.2, 0.47, 0.78]) ctx.fillRect(x1 + (x2 - x1) * f, y1 + (y2 - y1) * f - 3, 2, 1.2);
    }

    // Waterline just under the rim
    const top = Math.max(1, h - 5);
    ctx.strokeStyle = 'rgba(225, 252, 255, 0.8)';
    ctx.lineWidth = 2;
    line(x1, y1 - top, x2, y2 - top);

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
      ctx.beginPath();
      ctx.moveTo(x1, y1 - 1.7);
      ctx.lineTo(x2, y2 - 1.7);
      ctx.lineTo(x2, y2 - h + 0.8);
      ctx.lineTo(x1, y1 - h + 0.8);
      ctx.closePath();
      ctx.strokeStyle = postColor;
      ctx.lineWidth = 4.2;
      ctx.stroke();
      ctx.strokeStyle = steel;
      ctx.lineWidth = 2;
      ctx.stroke();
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
