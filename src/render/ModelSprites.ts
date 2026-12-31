import type { BuildingId, GuestEntity, SceneryId, StaffRole } from '../types/entities';
import type { CardinalEdge } from '../types/grid';
import { buildAnimalModel, WALK_FRAMES, type Pose } from './animalModels';
import { renderModel, type Sprite } from './model3d';
import { buildPersonModel, PERSON_FRAMES, STAFF_LOOKS, type PersonLook } from './personModels';
import { buildBuildingModel, footprintOf } from './buildingModels';
import { buildSceneryModel } from './sceneryModels';

export type Dir4 = 'NE' | 'NW' | 'SE' | 'SW';

const HEADING: Record<Dir4, number> = { SE: 45, SW: 135, NW: 225, NE: 315 };
/** Heading of a building whose front looks towards that side of the screen. */
const FRONT: Record<CardinalEdge, number> = { s: 135, e: 45, n: 315, w: 225 };
/** Most sprite memory to keep before dropping the least recently used. */
const MAX_BYTES = 56 * 1024 * 1024;
/** Time per frame that may go on rendering new sprites; the rest wait, so walking into view never stutters. */
const BUDGET_MS = 6;

const SKINS = ['#f3cfae', '#e6b48c', '#d09a6c', '#b37a4e', '#8f5c3a', '#6d4329', '#4f3020'];
const HAIR = ['#1d1612', '#34221a', '#5b3a22', '#8a5a2e', '#c69a55', '#8b8783', '#9c4a22'];
const SHIRTS = ['#c8453a', '#2f6fae', '#e0a834', '#4a944a', '#a8528f', '#2f8f90', '#ece6d6', '#d8743a', '#5b5fa8', '#d98a9a', '#7a8b3a', '#3a4a5a'];
const PANTS = ['#3f5673', '#8a7550', '#4a4038', '#6f7b84', '#a58f68', '#2f3a4a'];
const HATS = ['#e6d6a2', '#c2503c', '#3f6a9a', '#f0ece0', '#6a8a3c'];

export function hashText(text: string): number {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
  h = Math.imul(h ^ (h >>> 15), 2246822519);
  return (h ^ (h >>> 13)) >>> 0;
}

export class ModelSprites {
  private cache = new Map<string, Sprite>();
  private bytes = 0;
  private budget = BUDGET_MS;
  private looks = new Map<string, { key: string; look: PersonLook }>();
  private scenery = new Map<SceneryId, Sprite | null>();
  private smooth = true;
  private lastMs = 0;
  /** Animation clock: stands still while the game is paused. */
  time = 0;

  beginFrame(timeMs: number, speed: number, pixelsPerUnit: number): void {
    const dt = Math.max(0, Math.min(100, timeMs - this.lastMs));
    this.lastMs = timeMs;
    this.time += dt * Math.min(speed, 2);
    this.budget = BUDGET_MS;
    this.smooth = pixelsPerUnit < 2;
  }

  private get(key: string, fallbackKey: string, bake: () => Sprite, force: boolean): Sprite | null {
    const hit = this.cache.get(key);
    if (hit) {
      this.cache.delete(key);
      this.cache.set(key, hit);
      return hit;
    }
    if (!force && this.budget <= 0) return this.cache.get(fallbackKey) ?? null;
    const t0 = performance.now();
    const sprite = bake();
    this.budget -= performance.now() - t0;
    this.cache.set(key, sprite);
    this.bytes += sprite.canvas.width * sprite.canvas.height * 4;
    for (const [oldKey, old] of this.cache) {
      if (this.bytes <= MAX_BYTES || oldKey === key) break;
      this.cache.delete(oldKey);
      this.bytes -= old.canvas.width * old.canvas.height * 4;
    }
    return sprite;
  }

  /** frame -1 = standing still. */
  animal(speciesId: string, pose: Pose, dir: Dir4, frame: number, force = false): Sprite | null {
    const f = frame < 0 ? -1 : frame % WALK_FRAMES;
    const idle = `a|${speciesId}|walk|${dir}|-1`;
    // Bake the standing pose first: it stands in for frames that aren't ready yet
    const wanted = this.cache.has(idle) || f < 0 ? f : -1;
    const p: Pose = this.cache.has(idle) || force ? pose : 'walk';
    return this.get(`a|${speciesId}|${p}|${dir}|${wanted}`, idle, () => renderModel(buildAnimalModel(speciesId, p, wanted), HEADING[dir]), force);
  }

  private person(key: string, look: PersonLook, dir: Dir4, frame: number, force: boolean): Sprite | null {
    const f = frame < 0 ? -1 : frame % PERSON_FRAMES;
    const idle = `p|${key}|${dir}|-1`;
    const wanted = this.cache.has(idle) || f < 0 ? f : -1;
    return this.get(`p|${key}|${dir}|${wanted}`, idle, () => renderModel(buildPersonModel(look, wanted), HEADING[dir]), force);
  }

  guest(g: GuestEntity, dir: Dir4, frame: number, force = false): Sprite | null {
    let entry = this.looks.get(g.id);
    if (!entry) {
      entry = lookForGuest(g);
      if (this.looks.size > 400) this.looks.clear();
      this.looks.set(g.id, entry);
    }
    return this.person(entry.key, entry.look, dir, frame, force);
  }

  staff(role: StaffRole, dir: Dir4, frame: number, force = false): Sprite | null {
    return this.person(`staff_${role}`, STAFF_LOOKS[role], dir, frame, force);
  }

  /** A building with its front towards one side of the screen. */
  building(id: BuildingId, front: CardinalEdge, force = false): Sprite | null {
    return this.get(`b|${id}|${front}`, '', () => renderModel(buildBuildingModel(id), FRONT[front]), force);
  }

  buildingThumb(id: BuildingId): Sprite {
    const [w, d] = footprintOf(id);
    return renderModel(buildBuildingModel(id), FRONT.s, 1 / Math.max(1, (w + d) / 2.6));
  }

  /** null for items that have no model and keep their drawn sprite. */
  sceneryItem(id: SceneryId): Sprite | null {
    let s = this.scenery.get(id);
    if (s === undefined) {
      const model = buildSceneryModel(id);
      s = model ? renderModel(model, 20) : null;
      this.scenery.set(id, s);
    }
    return s;
  }

  /** Draws with the sprite's ground point at (x, y). */
  draw(ctx: CanvasRenderingContext2D, s: Sprite, x: number, y: number, scale = 1): void {
    const before = ctx.imageSmoothingEnabled;
    ctx.imageSmoothingEnabled = this.smooth;
    ctx.drawImage(s.canvas, x - s.ax * scale, y - s.ay * scale, s.w * scale, s.h * scale);
    ctx.imageSmoothingEnabled = before;
  }
}

function lookForGuest(g: GuestEntity): { key: string; look: PersonLook } {
  const h = hashText(g.id);
  // Families share a skin tone and hair colour
  const kin = hashText(g.leaderId ?? g.id);
  const child = g.ageGroup === 'Child';
  const woman = g.gender === 'F';
  const variant = h % 12;
  const skin = kin % SKINS.length;
  const hair = child ? (kin >>> 4) % 5 : (kin >>> 4) % HAIR.length;
  const hat = variant % 4 === 0 ? 'cap' : variant % 6 === 1 ? 'sunhat' : 'none';
  const look: PersonLook = {
    height: child ? 23 : woman ? 31 : 33,
    skin: SKINS[skin],
    hair: HAIR[hair],
    shirt: SHIRTS[variant],
    pants: PANTS[(variant * 5) % PANTS.length],
    hairStyle: woman ? (variant % 3 === 0 ? 'bun' : 'long') : !child && variant === 7 ? 'bald' : 'short',
    hat,
    hatColor: HATS[variant % HATS.length],
    skirt: woman && variant % 5 === 2,
    backpack: variant % 5 === 3 ? '#8a5a34' : undefined,
  };
  return { key: `${child ? 'c' : 'a'}${woman ? 'f' : 'm'}${variant}_${skin}_${hair}`, look };
}

export const modelSprites = new ModelSprites();
