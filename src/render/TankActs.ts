import { ELEV_STEP, mapToViewTile, viewToMapTile } from '../engine/IsoMath';
import type { TileMap } from '../engine/TileMap';
import type { AnimalEntity, ExhibitInfo, StaffEntity } from '../types/entities';
import type { MapRotation } from '../types/game';
import type { CardinalEdge, TileData } from '../types/grid';
import {
  BAIT_EVERY,
  baitSpot,
  cageDepth,
  dancer,
  ease,
  GATHER,
  INK_EVERY,
  inkSpot,
  PART,
  performance as choreography,
  SHOWS,
  showWeight,
  type LiveShow,
  type Pose,
} from '../world/marineShows';
import { entryPose } from '../world/tankLadder';
import { resolveIsoFacing4, type CharacterSpriteRenderer } from './CharacterSprite';
import type { Projector } from './GroundCache';
import type { Sprite } from './model3d';
import { modelSprites } from './ModelSprites';
import { PERSON_FRAMES } from './personModels';

/** A performer's part, and how far it has got into it. */
export interface Act extends Pose {
  weight: number;
}

/** Something that has to be drawn with a tile of the map: with what is on its bed, or over its surface. */
interface Piece {
  depth: number;
  draw: (ctx: CanvasRenderingContext2D) => void;
}

interface Splash {
  x: number;
  y: number;
  height: number;
  size: number;
  born: number;
  tank: string;
}

interface Stage {
  ex: ExhibitInfo;
  show: LiveShow;
  /** Time on the show's own clock, smooth between simulation steps. */
  t: number;
  u: number;
  weight: number;
  bed: number;
  level: number;
}

const RIBBONS = ['#ff6f9c', '#ffd84a', '#5fe0d0'];
const keyOf = (x: number, y: number) => `${Math.floor(x)},${Math.floor(y)}`;
/** How high the dock stands over the tank's rim level, in pixels. */
const DOCK_TOP = 7;

/** Draws marine shows, divers and the docks they use. Prepared once per frame, then asked tile by tile. */
export class TankActs {
  private under = new Map<string, Piece[]>();
  private over = new Map<string, Piece[]>();
  private acts = new Map<string, Act>();
  private dark = new Map<string, number>();
  private lastJump = new Map<string, number>();
  private splashes: Splash[] = [];
  private tints = new Map<string, HTMLCanvasElement>();
  private project: Projector = () => ({ x: 0, y: 0 });
  private map!: TileMap;
  private rot: MapRotation = 0;

  /** Works out where everything is. `ahead` is the time since the last simulation step. */
  prepare(
    map: TileMap,
    exhibits: readonly ExhibitInfo[],
    animals: readonly AnimalEntity[],
    staff: readonly StaffEntity[],
    rot: MapRotation,
    project: Projector,
    ahead: number,
    people: CharacterSpriteRenderer,
    timeMs: number,
  ): void {
    this.under.clear();
    this.over.clear();
    this.acts.clear();
    this.dark.clear();
    this.project = project;
    this.map = map;
    this.rot = rot;
    const now = modelSprites.time;
    this.splashes = this.splashes.filter((s) => now - s.born < 900 && now >= s.born);

    for (const ex of exhibits) {
      if (!ex.isTank) continue;
      this.addDock(ex);
      if (!ex.show) continue;
      const show = ex.show;
      const t = show.t + ahead;
      const here = map.getTile(Math.floor(show.x), Math.floor(show.y));
      if (!here) continue;
      const stage: Stage = { ex, show, t, u: Math.max(0, t - GATHER), weight: showWeight(show, t), bed: here.elevation, level: here.tankLevel };
      const byId = new Map(animals.filter((a) => a.exhibitId === ex.id).map((a) => [a.id, a]));
      show.cast.forEach((id, i) => {
        const a = byId.get(id);
        if (a) this.addPerformer(stage, a, i, people, timeMs);
      });
      this.addProps(stage);
      if (show.kind === 'glow') this.dark.set(ex.id, stage.weight);
    }
    for (const s of this.splashes) {
      const tank = exhibits.find((e) => e.id === s.tank);
      if (tank) this.put(this.over, this.front(s.x, s.y, 1, tank), 9000, (ctx) => this.drawSplash(ctx, s, (now - s.born) / 900));
    }
    for (const member of staff) if (member.entry) this.addClimber(member);
  }

  actOf(animalId: string): Act | null {
    return this.acts.get(animalId) ?? null;
  }

  /** 0..1: how far the lights over a tank are down. */
  darkness(exhibitId: string | null): number {
    return exhibitId ? (this.dark.get(exhibitId) ?? 0) : 0;
  }

  drawUnder(ctx: CanvasRenderingContext2D, tileKey: string): void {
    this.drawList(ctx, this.under.get(tileKey));
  }

  drawOver(ctx: CanvasRenderingContext2D, tileKey: string): void {
    this.drawList(ctx, this.over.get(tileKey));
  }

  /** A diver at a point in a tank. `deep` is 0 on the bed and 1 at the surface. */
  drawDiver(ctx: CanvasRenderingContext2D, x: number, y: number, dx: number, dy: number, tile: TileData, deep: number, variant: number, seed: number, tilt = 0): void {
    const p = this.project(x, y, tile.elevation);
    const water = tile.tankLevel * ELEV_STEP - 4;
    const up = Math.max(0, water - 15) * deep;
    const dir = resolveIsoFacing4(dx, dy, this.rot, 'SE');
    const s = modelSprites.diver(variant, dir, Math.floor(modelSprites.time * 0.008 + seed) % PERSON_FRAMES);
    const bob = Math.sin(modelSprites.time * 0.003 + seed) * 1.5;
    ctx.save();
    ctx.fillStyle = 'rgba(8, 30, 40, 0.2)';
    ctx.beginPath();
    ctx.ellipse(p.x + 3, p.y + 1, 11, 4.4, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
    this.drawTilted(ctx, s, p.x, p.y - up + bob, tilt, dir === 'SE' || dir === 'NE');
    // Breath, in bursts
    const breath = (modelSprites.time * 0.0005 + seed * 0.37) % 1;
    const face = dir === 'SE' || dir === 'NE' ? 1 : -1;
    for (let i = 0; i < 5; i++) {
      const k = (breath + i * 0.05) * 1.25;
      if (k > 1) continue;
      const by = p.y - up - 16 - k * Math.max(10, water - up);
      if (by < p.y - water) continue;
      ctx.strokeStyle = `rgba(235, 252, 255, ${(0.85 * (1 - k * 0.5)).toFixed(2)})`;
      ctx.lineWidth = 0.9;
      ctx.beginPath();
      ctx.arc(p.x + face * 11 + Math.sin(k * 9 + i) * 2.4, by - i * 2.4, 1.2 + (i % 3) * 0.6, 0, Math.PI * 2);
      ctx.stroke();
    }
  }

  // ---------------------------------------------------------------- shows

  private addPerformer(stage: Stage, a: AnimalEntity, i: number, people: CharacterSpriteRenderer, timeMs: number): void {
    const { show, u, weight, ex } = stage;
    const pose = choreography(show, i, u);
    const act: Act = { ...pose, weight, jump: weight > 0.95 ? pose.jump : pose.jump * weight };
    const was = this.lastJump.get(a.id) ?? 0;
    if ((was > 2) !== (act.jump > 2) && show.kind !== 'balance' && show.kind !== 'otters') {
      const big = show.kind === 'spectacular' ? 2.1 : show.kind === 'feeding' ? 1.15 : 1;
      this.splash(stage, a.x, a.y, act.jump > 2 ? big * 0.7 : big);
    }
    this.lastJump.set(a.id, act.jump);
    const shown = act.jump > 0.5 || show.kind === 'glow' || show.kind === 'colors';
    this.acts.set(a.id, act);
    if (!shown || weight < 0.02) return;
    // Out of the water or shining: drawn over the surface of the whole stage
    const p = this.project(a.x, a.y, stage.bed);
    this.put(this.over, this.front(show.x, show.y, show.r, ex), this.depth(a.x, a.y) + (show.kind === 'balance' ? 60 : 1), (ctx) => {
      const tile = this.map.getTile(Math.floor(a.x), Math.floor(a.y));
      if (act.glow !== undefined) this.drawGlow(ctx, p.x, p.y - pose.deep * (stage.level * ELEV_STEP - 12) - 10, act.glow, weight * (show.kind === 'glow' ? 0.85 : 0.4), show.kind === 'glow' ? 46 : 30);
      people.drawAnimalAt(ctx, a, p.x, p.y, tile?.tankLevel ?? stage.level, this.rot, timeMs, act, act.glow === undefined ? null : (s) => this.tinted(s, act.glow!, weight * (show.kind === 'glow' ? 0.35 : 0.55)));
    });
  }

  private addProps(stage: Stage): void {
    const { show, u, weight, ex, level, bed } = stage;
    const length = SHOWS[show.kind].seconds - GATHER - PART;
    const stageFront = this.front(show.x, show.y, show.r, ex);
    const ground = (dx: number, dy: number) => this.project(show.x + dx, show.y + dy, bed);
    const surface = (dx: number, dy: number) => {
      const p = ground(dx, dy);
      return { x: p.x, y: p.y - level * ELEV_STEP + 4 };
    };
    const over = (dx: number, dy: number, draw: (ctx: CanvasRenderingContext2D) => void, nudge = 0) => this.put(this.over, stageFront, this.depth(show.x + dx, show.y + dy) + nudge, draw);
    const floating = (id: string, dx: number, dy: number, front: CardinalEdge = 's') =>
      over(dx, dy, (ctx) => {
        const p = surface(dx, dy);
        ctx.save();
        ctx.globalAlpha = Math.min(1, weight * 1.6);
        this.drawSprite(ctx, modelSprites.prop(id, front), p.x, p.y + Math.sin(modelSprites.time * 0.0022) * 1.2 + (1 - weight) * 5);
        ctx.restore();
      });

    switch (show.kind) {
      case 'feeding': {
        floating('show_boat', 0, 0);
        const k = Math.floor(u / BAIT_EVERY);
        const p = u % BAIT_EVERY;
        if (weight < 0.95 || p > 1.95) break;
        const spot = baitSpot(k);
        const fly = Math.min(1, Math.max(0, (p - 0.35) / 0.75));
        if (p < 0.35) break;
        const from = surface(0, 0);
        const to = surface(spot.x, spot.y);
        over(spot.x, spot.y, (ctx) => {
          const x = from.x + (to.x - from.x) * fly;
          const y = from.y - 42 + (to.y - from.y + 42) * fly - 30 * 4 * fly * (1 - fly) + (fly === 1 ? Math.sin(p * 9) : 0);
          ctx.save();
          ctx.translate(x, y);
          ctx.rotate(fly < 1 ? p * 7 : 0.2);
          ctx.fillStyle = '#b9cad6';
          ctx.strokeStyle = '#43545f';
          ctx.lineWidth = 0.8;
          ctx.beginPath();
          ctx.ellipse(0, 0, 5.2, 2.3, 0, 0, Math.PI * 2);
          ctx.moveTo(-4.4, 0);
          ctx.lineTo(-8, -2.8);
          ctx.lineTo(-8, 2.8);
          ctx.closePath();
          ctx.fill();
          ctx.stroke();
          ctx.restore();
        }, 2);
        if (fly === 1 && p < 1.2) this.splash(stage, show.x + spot.x, show.y + spot.y, 0.4, k);
        break;
      }
      case 'bell':
      case 'cage': {
        const id = show.kind === 'bell' ? 'show_bell' : 'show_cage';
        const deep = cageDepth(u, length);
        // Square to the boat, so that its boom reaches out over the middle
        const back = this.beside(stage, 0.84);
        floating('show_crane', back.x, back.y, this.facing(-back.x, -back.y));
        const water = level * ELEV_STEP - 4;
        const at = ground(0, 0);
        const y = at.y - deep * (water - 4) + Math.sin(modelSprites.time * 0.0016) * 1.4;
        const top = y - (show.kind === 'bell' ? 47 : 50);
        this.put(this.under, keyOf(show.x, show.y), this.depth(show.x, show.y), (ctx) => {
          ctx.save();
          ctx.globalAlpha = Math.min(1, weight * 1.6);
          ctx.fillStyle = 'rgba(8, 30, 40, 0.24)';
          ctx.beginPath();
          ctx.ellipse(at.x, at.y + 1, 22, 10, 0, 0, Math.PI * 2);
          ctx.fill();
          if (show.kind === 'bell') this.drawGlow(ctx, at.x, y - 22, 46, 0.5, 52);
          this.drawSprite(ctx, modelSprites.prop(id), at.x, y);
          this.drawBubbles(ctx, at.x, top, Math.max(0, water - (at.y - top)), 7);
          ctx.restore();
        });
        over(0, 0, (ctx) => {
          const hook = surface(0, 0);
          ctx.save();
          ctx.globalAlpha = Math.min(1, weight * 1.6);
          ctx.strokeStyle = '#39454d';
          ctx.lineWidth = 1.4;
          ctx.beginPath();
          ctx.moveTo(hook.x, hook.y - 46);
          ctx.lineTo(at.x, Math.max(top, hook.y - 46));
          ctx.stroke();
          ctx.restore();
        });
        break;
      }
      case 'acrobatics':
      case 'spectacular': {
        const back = this.behind(stage, show.r * 0.98);
        floating('show_stand', back.x, back.y, this.facing(-back.x, -back.y));
        if (show.kind === 'acrobatics' && u < 9) this.addHoop(stage, over, surface(0, 0), Math.min(1, ease(u), ease((9 - u) * 1.4)) * weight);
        break;
      }
      case 'balance': {
        floating('haul_out_dock', 0, 0);
        const on = show.cast.slice(0, 4).map((_, i) => choreography(show, i, u));
        if (weight < 0.9 || on.length === 0) break;
        const beat = 1.35;
        const k = Math.floor(u / beat);
        const q = (u / beat) % 1;
        const a = on[k % on.length];
        const b = on[(k + 1) % on.length];
        over(a.x, a.y, (ctx) => {
          const from = surface(a.x, a.y);
          const to = surface(b.x, b.y);
          const x = from.x + (to.x - from.x) * q;
          const y = from.y + (to.y - from.y) * q - 46 - 34 * 4 * q * (1 - q);
          this.drawBall(ctx, x, y, 6, u * 4);
        }, 50);
        break;
      }
      case 'otters':
        show.cast.forEach((_, i) => {
          const pose = choreography(show, i, u);
          if (pose.jump <= 0 || weight < 0.9) return;
          over(pose.x, pose.y, (ctx) => {
            const p = surface(pose.x, pose.y);
            for (let j = 0; j < 3; j++) {
              const q = (u * 0.9 + i * 0.3 + j / 3) % 1;
              ctx.fillStyle = ['#ffb7a0', '#fff0c8', '#f29a5c'][j];
              ctx.strokeStyle = '#6b4a2c';
              ctx.lineWidth = 0.7;
              ctx.beginPath();
              ctx.ellipse(p.x + Math.sin(q * Math.PI * 2) * 6, p.y - 15 - 24 * 4 * q * (1 - q) * 0.8, 2.6, 2, 0, 0, Math.PI * 2);
              ctx.fill();
              ctx.stroke();
            }
          }, 2);
        });
        break;
      case 'colors':
        this.put(this.under, keyOf(show.x, show.y), this.depth(show.x, show.y), (ctx) => {
          const p = ground(0, 0);
          ctx.save();
          ctx.globalAlpha = Math.min(1, weight * 1.6);
          this.drawSprite(ctx, modelSprites.prop('treasure_chest'), p.x, p.y);
          ctx.restore();
        });
        show.cast.forEach((_, i) => {
          const s = u + i * 1.2;
          const k = Math.floor(s / INK_EVERY);
          const age = (s - k * INK_EVERY) / 2.6;
          if (age > 1 || weight < 0.9) return;
          const spot = inkSpot(k - 1 + i, show.r);
          over(spot.x, spot.y, (ctx) => {
            const p = ground(spot.x, spot.y);
            for (let j = 0; j < 7; j++) {
              const a = j * 0.9 + k;
              const r = (6 + 15 * Math.sqrt(age)) * (0.75 + (j % 3) * 0.18);
              ctx.fillStyle = `rgba(26, 18, 40, ${(0.42 * (1 - age)).toFixed(2)})`;
              ctx.beginPath();
              ctx.ellipse(p.x + Math.cos(a) * r * 0.8, p.y - 14 - age * 9 + Math.sin(a) * r * 0.5, r, r * 0.72, 0, 0, Math.PI * 2);
              ctx.fill();
            }
          });
        });
        break;
      case 'ballet':
        for (let j = 0; j < 3; j++) this.addDancer(stage, j);
        break;
      default:
        break;
    }
  }

  private addDancer(stage: Stage, j: number): void {
    const { show, u, weight, bed, level } = stage;
    const at = dancer(show, j, u);
    const next = dancer(show, j, u + 0.2);
    const x = show.x + at.x;
    const y = show.y + at.y;
    const tile = this.map.getTile(Math.floor(x), Math.floor(y));
    if (!tile || tile.tankLevel === 0) return;
    const room = Math.max(0, level * ELEV_STEP - 19);
    this.put(this.under, keyOf(x, y), this.depth(x, y) + 1, (ctx) => {
      ctx.save();
      ctx.globalAlpha = Math.min(1, weight * 1.4);
      // A ribbon along the way it came
      const trail = Array.from({ length: 16 }, (_, i) => {
        const back = Math.max(0, u - 0.3 - i * 0.13);
        const d = dancer(show, j, back);
        const p = this.project(show.x + d.x, show.y + d.y, bed);
        return { x: p.x, y: p.y - 12 - d.deep * room + Math.sin(u * 5 - i * 0.9) * (1 + i * 0.28) };
      });
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      for (const [width, color] of [[4.6, 'rgba(20, 40, 60, 0.3)'], [3, RIBBONS[j]]] as const) {
        ctx.strokeStyle = color;
        ctx.lineWidth = width;
        ctx.beginPath();
        for (const p of trail) ctx.lineTo(p.x, p.y);
        ctx.stroke();
      }
      this.drawDiver(ctx, x, y, next.x - at.x, next.y - at.y, tile, at.deep, j + 1, j * 3, (next.deep - at.deep) * 4);
      ctx.restore();
    });
  }

  private addHoop(stage: Stage, over: (dx: number, dy: number, draw: (ctx: CanvasRenderingContext2D) => void, nudge?: number) => void, p: { x: number; y: number }, shown: number): void {
    if (shown <= 0) return;
    // The ring stands across the line of the jump
    const o = this.project(stage.show.x, stage.show.y, 0);
    const q = this.project(stage.show.x, stage.show.y + 1, 0);
    const n = Math.hypot(q.x - o.x, q.y - o.y) || 1;
    const across = { x: ((q.x - o.x) / n) * 21, y: ((q.y - o.y) / n) * 21 };
    const cy = p.y - 47;
    const half = (ctx: CanvasRenderingContext2D, start: number) => {
      ctx.save();
      ctx.globalAlpha = shown;
      for (let i = 0; i < 12; i++) {
        const a = start + (i / 12) * Math.PI;
        const b = start + ((i + 1.15) / 12) * Math.PI;
        ctx.strokeStyle = i % 2 ? '#ffd23c' : '#e8452f';
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.moveTo(p.x + across.x * Math.cos(a), cy + across.y * Math.cos(a) + 23 * Math.sin(a));
        ctx.lineTo(p.x + across.x * Math.cos(b), cy + across.y * Math.cos(b) + 23 * Math.sin(b));
        ctx.stroke();
      }
      ctx.restore();
    };
    const right = across.y * across.x > 0 ? 1 : -1;
    over(0, 0, (ctx) => {
      ctx.save();
      ctx.globalAlpha = shown;
      ctx.strokeStyle = '#5f6f7a';
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.moveTo(p.x, p.y);
      ctx.lineTo(p.x, cy + 23);
      ctx.stroke();
      ctx.fillStyle = '#f4f4ee';
      ctx.beginPath();
      ctx.ellipse(p.x, p.y, 9, 4.4, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
      half(ctx, right > 0 ? Math.PI / 2 : -Math.PI / 2);
    }, -60);
    over(0, 0, (ctx) => half(ctx, right > 0 ? -Math.PI / 2 : Math.PI / 2), 60);
  }

  // ---------------------------------------------------------------- ladder and dock

  private addDock(ex: ExhibitInfo): void {
    if (!ex.gateCoord) return;
    const { x, y } = ex.gateCoord;
    const tile = this.map.getTile(x, y);
    if (!tile || tile.tankLevel === 0) return;
    for (const [edge, dx, dy] of [['n', 0, -1], ['e', 1, 0], ['s', 0, 1], ['w', -1, 0]] as const) {
      if (!tile.edges[edge]?.isGate) continue;
      const top = tile.elevation + tile.tankLevel;
      const at = (out: number, side: number) => {
        const p = this.project(x + 0.5 + dx * (0.5 - out) + Math.abs(dy) * side, y + 0.5 + dy * (0.5 - out) + Math.abs(dx) * side, top);
        return { x: p.x, y: p.y - DOCK_TOP };
      };
      this.put(this.over, keyOf(x, y), -5000, (ctx) => this.drawDock(ctx, at));
    }
  }

  private drawDock(ctx: CanvasRenderingContext2D, at: (out: number, side: number) => { x: number; y: number }): void {
    const quad = [at(0, -0.36), at(0, 0.36), at(0.66, 0.36), at(0.66, -0.36)];
    const face = (a: { x: number; y: number }, b: { x: number; y: number }, color: string) => {
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
      ctx.lineTo(b.x, b.y + 5);
      ctx.lineTo(a.x, a.y + 5);
      ctx.closePath();
      ctx.fill();
    };
    const middle = quad.reduce((m, p) => ({ x: m.x + p.x / 4, y: m.y + p.y / 4 }), { x: 0, y: 0 });
    // Floats, then the sides that face the viewer
    for (const p of [at(0.56, -0.24), at(0.56, 0.24)]) {
      ctx.fillStyle = '#2f6f92';
      ctx.beginPath();
      ctx.ellipse(p.x, p.y + 7, 6, 3.4, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    for (let i = 0; i < 4; i++) {
      const a = quad[i];
      const b = quad[(i + 1) % 4];
      if ((a.y + b.y) / 2 > middle.y) face(a, b, (b.x - a.x) * (b.y - a.y) > 0 ? '#9a7040' : '#7d5830');
    }
    ctx.fillStyle = '#d9b077';
    ctx.strokeStyle = '#6b4a28';
    ctx.lineWidth = 0.9;
    ctx.beginPath();
    for (const p of quad) ctx.lineTo(p.x, p.y);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.strokeStyle = 'rgba(107, 74, 40, 0.65)';
    ctx.beginPath();
    for (const k of [0.13, 0.26, 0.39, 0.52]) {
      const a = at(k, -0.36);
      const b = at(k, 0.36);
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
    }
    ctx.stroke();
    // Posts, and a life ring on one of them
    for (const [out, side] of [[0.62, -0.32], [0.62, 0.32]] as const) {
      const p = at(out, side);
      ctx.strokeStyle = '#5b3f23';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(p.x, p.y);
      ctx.lineTo(p.x, p.y - 11);
      ctx.stroke();
      ctx.fillStyle = '#f4f4ee';
      ctx.fillRect(p.x - 1.6, p.y - 13, 3.2, 2.6);
    }
    const ring = at(0.62, 0.32);
    ctx.lineWidth = 2.4;
    for (let i = 0; i < 8; i++) {
      ctx.strokeStyle = i % 2 ? '#e8452f' : '#ffffff';
      ctx.beginPath();
      ctx.arc(ring.x, ring.y - 6, 4, (i / 8) * Math.PI * 2, ((i + 1) / 8) * Math.PI * 2);
      ctx.stroke();
    }
  }

  private addClimber(member: StaffEntity): void {
    const entry = member.entry!;
    const { rung, dock } = entry.ladder;
    const inside = this.map.getTile(Math.floor(dock.x), Math.floor(dock.y));
    if (!inside || inside.tankLevel === 0) return;
    const { at, k } = entryPose(entry);
    const dir = resolveIsoFacing4(dock.x - rung.x, dock.y - rung.y, this.rot, 'SE');
    const away = resolveIsoFacing4(rung.x - dock.x, rung.y - dock.y, this.rot, 'SE');
    const deck = (inside.elevation + inside.tankLevel) * ELEV_STEP + DOCK_TOP;
    if (at === 'ladder') {
      const ground = this.map.standingHeightAt(rung.x, rung.y);
      const p = this.project(rung.x, rung.y, ground);
      const up = (deck - ground * ELEV_STEP) * k;
      this.put(this.under, keyOf(rung.x, rung.y), 9000, (ctx) => this.drawSprite(ctx, modelSprites.scuba(dir, Math.floor(entry.t * 7) % PERSON_FRAMES), p.x, p.y - up));
      return;
    }
    const p = this.project(dock.x, dock.y, 0);
    if (at === 'dock') {
      this.put(this.over, keyOf(dock.x, dock.y), 0, (ctx) => this.drawSprite(ctx, modelSprites.scuba(k > 0.5 === entry.into ? dir : away, -1), p.x, p.y - deck));
      return;
    }
    // In head first
    const fall = -16 * 4 * k * (1 - k) * 0.5 + 34 * k * k;
    this.put(k < 0.75 ? this.over : this.under, keyOf(dock.x, dock.y), 5, (ctx) => this.drawTilted(ctx, modelSprites.diver(0, dir, 0), p.x, p.y - deck - 8 + fall, entry.into ? -0.25 - k * 0.9 : 0.5, dir === 'SE' || dir === 'NE'));
    if (k > 0.6 && !this.splashes.some((s) => Math.hypot(s.x - dock.x, s.y - dock.y) < 0.4)) {
      this.splashes.push({ x: dock.x, y: dock.y, height: inside.elevation + inside.tankLevel, size: 0.9, born: modelSprites.time, tank: inside.exhibitId ?? '' });
    }
  }

  // ---------------------------------------------------------------- drawing

  private drawSprite(ctx: CanvasRenderingContext2D, s: Sprite | null, x: number, y: number): void {
    if (s) modelSprites.draw(ctx, s, x, y);
  }

  /** Nose up by `tilt`, whichever way it looks. */
  private drawTilted(ctx: CanvasRenderingContext2D, s: Sprite | null, x: number, y: number, tilt: number, right: boolean): void {
    if (!s) return;
    const mid = s.ay * 0.45;
    ctx.save();
    ctx.translate(x, y - mid);
    ctx.rotate(right ? -tilt : tilt);
    modelSprites.draw(ctx, s, 0, mid);
    ctx.restore();
  }

  private drawGlow(ctx: CanvasRenderingContext2D, x: number, y: number, hue: number, strength: number, size: number): void {
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    const g = ctx.createRadialGradient(x, y, 2, x, y, size);
    g.addColorStop(0, `hsla(${hue % 360}, 95%, 65%, ${(strength * 0.75).toFixed(2)})`);
    g.addColorStop(0.45, `hsla(${hue % 360}, 95%, 55%, ${(strength * 0.3).toFixed(2)})`);
    g.addColorStop(1, `hsla(${hue % 360}, 95%, 50%, 0)`);
    ctx.fillStyle = g;
    ctx.fillRect(x - size, y - size, size * 2, size * 2);
    ctx.restore();
  }

  private tinted(s: Sprite, hue: number, strength: number): Sprite {
    const step = (((Math.round(hue / 15) % 24) + 24) % 24) * 15;
    const level = Math.round(strength * 5) / 5;
    const key = `${(s.canvas.width << 12) + s.canvas.height}_${s.ax.toFixed(2)}_${s.ay.toFixed(2)}_${step}_${level}`;
    let c = this.tints.get(key);
    if (!c) {
      if (this.tints.size > 260) this.tints.clear();
      c = document.createElement('canvas');
      c.width = s.canvas.width;
      c.height = s.canvas.height;
      const own = c.getContext('2d')!;
      own.drawImage(s.canvas, 0, 0);
      own.globalCompositeOperation = 'source-atop';
      own.fillStyle = `hsla(${step}, 90%, 58%, ${level})`;
      own.fillRect(0, 0, c.width, c.height);
      this.tints.set(key, c);
    }
    return { ...s, canvas: c };
  }

  private drawBall(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, spin: number): void {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(spin);
    ['#e8452f', '#ffffff', '#3f8fd8', '#ffffff', '#ffd23c', '#ffffff'].forEach((color, i) => {
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.arc(0, 0, r, (i / 6) * Math.PI * 2, ((i + 1) / 6) * Math.PI * 2);
      ctx.fill();
    });
    ctx.strokeStyle = 'rgba(40, 30, 20, 0.7)';
    ctx.lineWidth = 0.9;
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  private drawBubbles(ctx: CanvasRenderingContext2D, x: number, y: number, rise: number, n: number): void {
    ctx.fillStyle = 'rgba(232, 251, 255, 0.75)';
    for (let i = 0; i < n; i++) {
      const k = (modelSprites.time * 0.0006 + i / n) % 1;
      ctx.beginPath();
      ctx.arc(x + Math.sin(k * 8 + i * 2) * 5 + (i - n / 2) * 2, y - k * rise, 1 + (i % 3) * 0.7, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  private splash(stage: Stage, x: number, y: number, size: number, once = -1): void {
    const born = modelSprites.time;
    // A fish landing is asked for on several frames running
    if (once >= 0 && this.splashes.some((s) => Math.hypot(s.x - x, s.y - y) < 0.1)) return;
    if (this.splashes.length < 40) this.splashes.push({ x, y, height: stage.bed + stage.level, size, born, tank: stage.ex.id });
  }

  private drawSplash(ctx: CanvasRenderingContext2D, s: Splash, age: number): void {
    const p = this.project(s.x, s.y, s.height);
    const y = p.y + 4;
    const fade = 1 - age;
    ctx.save();
    ctx.strokeStyle = `rgba(240, 253, 255, ${(0.85 * fade).toFixed(2)})`;
    ctx.lineWidth = 1.8;
    for (const k of [1, 0.6]) {
      ctx.beginPath();
      ctx.ellipse(p.x, y, (7 + 24 * age) * s.size * k, (3.2 + 11 * age) * s.size * k, 0, 0, Math.PI * 2);
      ctx.stroke();
    }
    const drops = Math.round(10 + s.size * 9);
    for (let i = 0; i < drops; i++) {
      const a = (i / drops) * Math.PI * 2 + s.born;
      const far = (5 + ((i * 7) % 11)) * s.size;
      const high = (15 + ((i * 5) % 13)) * s.size;
      const dx = Math.cos(a) * far * (0.4 + age * 1.5);
      const dy = Math.sin(a) * far * 0.45 * (0.4 + age * 1.5) - high * 4 * age * (1 - age);
      ctx.fillStyle = `rgba(${i % 3 ? '244, 254, 255' : '170, 226, 240'}, ${(0.95 * fade).toFixed(2)})`;
      ctx.beginPath();
      ctx.arc(p.x + dx, y + dy, (1.1 + (i % 3) * 0.7) * Math.sqrt(s.size), 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  // ---------------------------------------------------------------- where things go

  private depth(x: number, y: number): number {
    return this.project(x, y, 0).y;
  }

  private put(list: Map<string, Piece[]>, key: string, depth: number, draw: (ctx: CanvasRenderingContext2D) => void): void {
    const pieces = list.get(key);
    if (pieces) pieces.push({ depth, draw });
    else list.set(key, [{ depth, draw }]);
  }

  private drawList(ctx: CanvasRenderingContext2D, pieces: Piece[] | undefined): void {
    if (!pieces) return;
    if (pieces.length > 1) pieces.sort((a, b) => a.depth - b.depth);
    for (const p of pieces) p.draw(ctx);
  }

  /** The tile in front of a stage: by the time it is drawn, all the water of the stage has been. */
  private front(x: number, y: number, r: number, ex: ExhibitInfo): string {
    const { width, height } = this.map;
    const v = mapToViewTile(Math.floor(x), Math.floor(y), width, height, this.rot);
    for (let k = Math.ceil((r + 0.8) * 0.75); k > 0; k--) {
      const t = viewToMapTile(v.x + k, v.y + k, width, height, this.rot);
      if (ex.tileKeys.has(`${t.x},${t.y}`)) return `${t.x},${t.y}`;
    }
    return keyOf(x, y);
  }

  /** The point of the stage furthest from the viewer that is still water. */
  private behind(stage: Stage, r: number): { x: number; y: number } {
    const k = r * Math.SQRT1_2;
    const spots = [{ x: -k, y: -k }, { x: k, y: -k }, { x: k, y: k }, { x: -k, y: k }];
    return spots.sort((a, b) => this.depth(a.x, a.y) - this.depth(b.x, b.y)).find((s) => stage.ex.tileKeys.has(keyOf(stage.show.x + s.x, stage.show.y + s.y))) ?? spots[0];
  }

  /** As far back as the map's own directions allow. */
  private beside(stage: Stage, r: number): { x: number; y: number } {
    const spots = [{ x: -r, y: 0 }, { x: 0, y: -r }, { x: r, y: 0 }, { x: 0, y: r }].sort((a, b) => this.depth(a.x, a.y) - this.depth(b.x, b.y));
    return spots.find((s) => stage.ex.tileKeys.has(keyOf(stage.show.x + s.x, stage.show.y + s.y))) ?? spots[0];
  }

  /** Side of the screen that a direction on the map points to. */
  private facing(dx: number, dy: number): CardinalEdge {
    const d = resolveIsoFacing4(dx - dy * 0.01, dy, this.rot, 'SE');
    return d === 'SE' ? 'e' : d === 'SW' ? 's' : d === 'NW' ? 'w' : 'n';
  }
}

