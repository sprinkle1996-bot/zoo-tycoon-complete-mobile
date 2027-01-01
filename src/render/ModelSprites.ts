import type { BuildingId, GuestEntity, SceneryId, StaffRole } from '../types/entities';
import type { CardinalEdge } from '../types/grid';
import { WALK_FRAMES, type Pose } from './animalModels';
import { footprintOf } from './buildingModels';
import { rasterModel, toSprite, type Raster, type Sprite } from './model3d';
import { PERSON_FRAMES, SCUBA_LOOK, STAFF_LOOKS, type PersonLook } from './personModels';
import { sceneryFootprint } from './sceneryModels';
import { buildModel, type SpriteJob } from './spriteJobs';

export type Dir4 = 'NE' | 'NW' | 'SE' | 'SW';

const HEADING: Record<Dir4, number> = { SE: 45, SW: 135, NW: 225, NE: 315 };
/** Heading of a building or shelter whose front looks towards that side of the screen. */
const FRONT: Record<CardinalEdge, number> = { s: 135, e: 45, n: 315, w: 225 };
/** Most sprite memory to keep before dropping the least recently used. */
const MAX_BYTES = 72 * 1024 * 1024;
/** A clear picture, one pixel in size. */
const BLANK = 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7';
/** Jobs handed to the drawing thread at once: enough to keep it busy, few enough that urgent ones needn't queue. */
const IN_FLIGHT = 2;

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

export const spriteWorker = (): Worker => new Worker(new URL('./spriteWorker.ts', import.meta.url), { type: 'module' });

export class ModelSprites {
  private cache = new Map<string, Sprite>();
  private bytes = 0;
  private looks = new Map<string, { key: string; look: PersonLook }>();
  private smooth = true;
  private lastMs = 0;
  /** Animation clock: stands still while the game is paused. */
  time = 0;

  /** Sprites the map is waiting for, most recent request last, and pictures for menus. */
  private wanted = new Map<string, SpriteJob>();
  private pictures = new Map<string, SpriteJob>();
  /** Menu pictures nobody has asked for yet, drawn while there is nothing else to do. */
  private ahead = new Map<string, SpriteJob>();
  private inFlight = new Set<string>();
  private worker: Worker | null = null;
  private workerFailed = false;
  private thumbs = new Map<string, string>();
  private pumpQueued = false;
  private preparing = false;
  /** Called when a map sprite has arrived, for screens that aren't redrawn every frame. */
  onSprite: (() => void) | null = null;

  beginFrame(timeMs: number, speed: number, pixelsPerUnit: number): void {
    const dt = Math.max(0, Math.min(100, timeMs - this.lastMs));
    this.lastMs = timeMs;
    this.time += dt * Math.min(speed, 2);
    this.smooth = pixelsPerUnit < 2;
  }

  private startWorker(): Worker | null {
    if (this.worker || this.workerFailed) return this.worker;
    try {
      this.worker = spriteWorker();
      this.worker.onmessage = (e: MessageEvent<{ key: string; raster: Raster }>) => this.receive(e.data.key, e.data.raster);
      this.worker.onerror = () => {
        // No background drawing in this browser: carry on here, a sprite at a time
        this.worker = null;
        this.workerFailed = true;
        this.inFlight.clear();
        this.queuePump();
      };
    } catch {
      this.workerFailed = true;
    }
    return this.worker;
  }

  private queuePump(): void {
    if (this.pumpQueued) return;
    this.pumpQueued = true;
    setTimeout(() => {
      this.pumpQueued = false;
      this.pump();
    }, 0);
  }

  private pump(): void {
    const worker = this.startWorker();
    while (this.inFlight.size < (worker ? IN_FLIGHT : 1)) {
      const next = this.nextJob();
      if (!next) return;
      const [key, job] = next;
      if (worker) {
        this.inFlight.add(key);
        worker.postMessage({ key, job });
      } else {
        this.receive(key, rasterModel(buildModel(job), job.heading, job.scale));
        this.queuePump();
        return;
      }
    }
  }

  private nextJob(): [string, SpriteJob] | null {
    for (const queue of [this.wanted, this.pictures, this.ahead]) {
      for (const [key, job] of queue) {
        if (this.inFlight.has(key)) continue;
        return [key, job];
      }
    }
    return null;
  }

  private receive(key: string, raster: Raster): void {
    this.inFlight.delete(key);
    this.pictures.delete(key);
    this.ahead.delete(key);
    const forMenu = key.startsWith('t');
    this.wanted.delete(key);
    const sprite = toSprite(raster);
    if (forMenu) {
      sprite.canvas.toBlob((blob) => {
        if (!blob) return;
        const url = URL.createObjectURL(blob);
        this.thumbs.set(key, url);
        // Menus that are already open show it straight away
        for (const img of document.querySelectorAll<HTMLImageElement>(`img[src$="#${key}"]`)) img.src = url;
      });
    } else {
      this.store(key, sprite);
      this.onSprite?.();
    }
    this.queuePump();
  }

  private store(key: string, sprite: Sprite): void {
    this.cache.set(key, sprite);
    this.bytes += sprite.canvas.width * sprite.canvas.height * 4;
    for (const [oldKey, old] of this.cache) {
      if (this.bytes <= MAX_BYTES || oldKey === key) break;
      this.cache.delete(oldKey);
      this.bytes -= old.canvas.width * old.canvas.height * 4;
    }
  }

  /** The sprite if it is ready; otherwise asks for it and hands back the stand-in, if there is one. */
  private get(key: string, fallbackKey: string, job: () => SpriteJob): Sprite | null {
    const hit = this.cache.get(key);
    if (hit) {
      this.cache.delete(key);
      this.cache.set(key, hit);
      return hit;
    }
    if (!this.wanted.has(key)) {
      this.wanted.set(key, job());
      this.queuePump();
    }
    return this.cache.get(fallbackKey) ?? null;
  }

  /** Address of a menu picture. Until it has been drawn this is an empty image, swapped for the real one later. */
  private picture(key: string, job: () => SpriteJob): string {
    const url = this.thumbs.get(key);
    if (url) return url;
    if (this.preparing) {
      if (!this.pictures.has(key)) this.ahead.set(key, job());
    } else if (!this.pictures.has(key)) {
      this.pictures.set(key, job());
    }
    this.queuePump();
    return `${BLANK}#${key}`;
  }

  /** Lines up menu pictures before they are needed. */
  prepare(ask: () => void): void {
    this.preparing = true;
    ask();
    this.preparing = false;
  }

  /** frame -1 = standing still. */
  animal(speciesId: string, pose: Pose, dir: Dir4, frame: number): Sprite | null {
    const f = frame < 0 ? -1 : frame % WALK_FRAMES;
    const idle = `a|${speciesId}|walk|${dir}|-1`;
    // Draw the standing pose first: it stands in for frames that aren't ready yet
    const known = this.cache.has(idle);
    const frameWanted = known || f < 0 ? f : -1;
    const p: Pose = known ? pose : 'walk';
    return this.get(`a|${speciesId}|${p}|${dir}|${frameWanted}`, idle, () => ({ kind: 'animal', id: speciesId, pose: p, frame: frameWanted, heading: HEADING[dir], scale: 1 }));
  }

  private person(key: string, look: PersonLook, dir: Dir4, frame: number): Sprite | null {
    const f = frame < 0 ? -1 : frame % PERSON_FRAMES;
    const idle = `p|${key}|${dir}|-1`;
    const frameWanted = this.cache.has(idle) || f < 0 ? f : -1;
    return this.get(`p|${key}|${dir}|${frameWanted}`, idle, () => ({ kind: 'person', look, frame: frameWanted, heading: HEADING[dir], scale: 1 }));
  }

  guest(g: GuestEntity, dir: Dir4, frame: number): Sprite | null {
    let entry = this.looks.get(g.id);
    if (!entry) {
      entry = lookForGuest(g);
      if (this.looks.size > 400) this.looks.clear();
      this.looks.set(g.id, entry);
    }
    return this.person(entry.key, entry.look, dir, frame);
  }

  staff(role: StaffRole, dir: Dir4, frame: number): Sprite | null {
    return this.person(`staff_${role}`, STAFF_LOOKS[role], dir, frame);
  }

  /** Staff in diving gear, on their feet. */
  scuba(dir: Dir4, frame: number): Sprite | null {
    return this.person('scuba', SCUBA_LOOK, dir, frame);
  }

  /** Somebody swimming under water. */
  diver(variant: number, dir: Dir4, frame: number): Sprite | null {
    const f = frame < 0 ? 0 : frame % PERSON_FRAMES;
    const first = `d|${variant}|${dir}|0`;
    const wanted = this.cache.has(first) ? f : 0;
    return this.get(`d|${variant}|${dir}|${wanted}`, first, () => ({ kind: 'diver', variant, frame: wanted, heading: HEADING[dir], scale: 1 }));
  }

  /** Something used only in shows. */
  prop(id: string, front: CardinalEdge = 's'): Sprite | null {
    return this.sceneryItem(id, front);
  }

  /** Another view of the same thing, to show until the right one is ready. */
  private anySide(kind: 'b' | 's', id: string): string {
    for (const f of ['s', 'e', 'n', 'w']) if (this.cache.has(`${kind}|${id}|${f}`)) return `${kind}|${id}|${f}`;
    return '';
  }

  /** Lines up views that will be needed once the map is turned, drawn only when there is nothing else to do. */
  foresee(kind: 'b' | 's', id: string): void {
    if (this.bytes > MAX_BYTES * 0.75) return;
    for (const f of ['s', 'e', 'n', 'w'] as const) {
      const key = `${kind}|${id}|${f}`;
      if (this.cache.has(key) || this.wanted.has(key) || this.ahead.has(key)) continue;
      this.ahead.set(key, kind === 'b' ? { kind: 'building', id, heading: FRONT[f], scale: 1 } : { kind: 'scenery', id, heading: FRONT[f], scale: 1 });
      this.queuePump();
    }
  }

  foreseeAnimal(id: string): void {
    if (this.bytes > MAX_BYTES * 0.75) return;
    for (const d of ['SE', 'SW', 'NW', 'NE'] as const) {
      const key = `a|${id}|walk|${d}|-1`;
      if (this.cache.has(key) || this.wanted.has(key) || this.ahead.has(key)) continue;
      this.ahead.set(key, { kind: 'animal', id, pose: 'walk', frame: -1, heading: HEADING[d], scale: 1 });
      this.queuePump();
    }
  }

  /** A building with its front towards one side of the screen. */
  building(id: BuildingId, front: CardinalEdge): Sprite | null {
    return this.get(`b|${id}|${front}`, this.anySide('b', id), () => ({ kind: 'building', id, heading: FRONT[front], scale: 1 }));
  }

  /** A plant, rock, shelter or toy, with its front towards one side of the screen. */
  sceneryItem(id: SceneryId, front: CardinalEdge = 's'): Sprite | null {
    return this.get(`s|${id}|${front}`, this.anySide('s', id), () => ({ kind: 'scenery', id, heading: FRONT[front], scale: 1 }));
  }

  animalPicture(id: string): string {
    return this.picture(`ta|${id}`, () => ({ kind: 'animal', id, pose: 'walk', frame: -1, heading: HEADING.SE, scale: 0.8 }));
  }

  staffPicture(role: StaffRole): string {
    return this.picture(`tp|${role}`, () => ({ kind: 'person', look: STAFF_LOOKS[role], frame: -1, heading: HEADING.SE, scale: 1 }));
  }

  buildingPicture(id: BuildingId): string {
    const [w, d] = footprintOf(id);
    return this.picture(`tb|${id}`, () => ({ kind: 'building', still: true, id, heading: FRONT.s, scale: 1 / Math.max(1, (w + d) / 2.6) }));
  }

  sceneryPicture(id: SceneryId): string {
    const [w, d] = sceneryFootprint(id);
    return this.picture(`ts|${id}`, () => ({ kind: 'scenery', still: true, id, heading: FRONT.s, scale: 0.72 / Math.max(1, (w + d) / 2.6) }));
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
