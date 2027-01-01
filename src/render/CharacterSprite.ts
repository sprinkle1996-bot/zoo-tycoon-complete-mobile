import { WALK_FRAMES } from './animalModels';
import { modelSprites } from './ModelSprites';
import type { Sprite } from './model3d';
import { PERSON_FRAMES } from './personModels';
import type { Act } from './TankActs';
import { ANIMAL_CATALOG } from '../data/catalog';
import { ELEV_STEP, HALF_H, mapToViewFloat, tileToWorld } from '../engine/IsoMath';
import type { TileMap } from '../engine/TileMap';
import type { AnimalEntity, GuestEntity, StaffEntity } from '../types/entities';
import type { MapRotation } from '../types/game';
import {
  SpriteFactory,
  type EmoteKind,
  type HeldPropKind,
} from './SpriteFactory';

export type IsoFacing4 = 'NE' | 'NW' | 'SE' | 'SW';


/**
 * Computes classic 4-directional isometric facing (NE, NW, SE, SW) from a map-space velocity
 * vector transformed into the active camera rotation.
 */
export function resolveIsoFacing4(
  dx: number,
  dy: number,
  rot: MapRotation,
  fallback: IsoFacing4 = 'SE',
): IsoFacing4 {
  if (Math.hypot(dx, dy) < 0.004) return fallback;
  // Rotate map vector (dx, dy) into view-space (vdx, vdy)
  let vdx = dx;
  let vdy = dy;
  if (rot === 1) {
    vdx = -dy;
    vdy = dx;
  } else if (rot === 2) {
    vdx = -dx;
    vdy = -dy;
  } else if (rot === 3) {
    vdx = dy;
    vdy = -dx;
  }
  // In isometric projection: screenX ~ (vdx - vdy), screenY ~ (vdx + vdy)
  const sx = vdx - vdy;
  const sy = vdx + vdy;
  if (sy >= 0) {
    return sx >= 0 ? 'SE' : 'SW';
  }
  return sx >= 0 ? 'NE' : 'NW';
}

function hashString(str: string): number {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

export function getGuestHeldProp(g: GuestEntity): HeldPropKind {
  if (!g.inventory || g.inventory.length === 0) return 'none';
  for (let i = g.inventory.length - 1; i >= 0; i--) {
    const item = g.inventory[i].toLowerCase();
    if (item.includes('balloon')) return 'balloon';
    if (item.includes('burger') || item.includes('food')) return 'burger';
    if (item.includes('lemonade') || item.includes('drink')) return 'drink';
    if (item.includes('souvenir') || item.includes('plush') || item.includes('gift')) return 'gift';
  }
  return 'none';
}

export function resolveGuestEmote(g: GuestEntity): EmoteKind | null {
  if (g.emote && (g.emoteTimer ?? 0) > 0) return g.emote;
  if (g.leaving && g.happiness < 35) return 'sad';
  if (g.restroom < 26) return 'bathroom';
  if (g.hunger < 26) return 'hungry';
  if (g.thirst < 26) return 'thirsty';
  return null;
}

export function resolveAnimalEmote(a: AnimalEntity): EmoteKind | null {
  if (a.isEscaped) return 'escape';
  if (a.isSick) return 'sick';
  if (a.aiState === 'Sleeping') return 'zzz';
  if (a.aiState === 'Angry' || a.happiness < 40) return 'sad';
  if (a.hunger < 25) return 'hungry';
  if (a.thirst < 25) return 'thirsty';
  if (a.emote && (a.emoteTimer ?? 0) > 0) return a.emote;
  return null;
}

export class CharacterSpriteRenderer {
  private factory: SpriteFactory;

  constructor(factory: SpriteFactory) {
    this.factory = factory;
  }

  private drawSoftGroundShadow(
    ctx: CanvasRenderingContext2D,
    cx: number,
    cy: number,
    rx: number,
    ry: number,
    alpha = 0.28,
  ): void {
    ctx.save();
    ctx.fillStyle = `rgba(12, 20, 10, ${alpha.toFixed(2)})`;
    ctx.beginPath();
    ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  private drawEmoteBubble(
    ctx: CanvasRenderingContext2D,
    cx: number,
    cy: number,
    kind: EmoteKind,
    timeMs: number,
    seed: number,
  ): void {
    const sp = this.factory.getEmoteSprite(kind);
    const floatY =
      kind === 'zzz'
        ? -((timeMs * 0.015 + seed * 11) % 12)
        : Math.sin(timeMs * 0.006 + seed) * 1.8;
    const alpha = kind === 'zzz' ? Math.max(0.2, 1 - Math.abs(floatY) / 13) : 0.96;
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.drawImage(sp, Math.round(cx - sp.width * 0.5), Math.round(cy - sp.height + floatY));
    ctx.restore();
  }

  drawGuest(
    ctx: CanvasRenderingContext2D,
    map: TileMap,
    rot: MapRotation,
    guest: GuestEntity,
    elevation: number,
    timeMs: number,
    isSelected: boolean,
    drawSelectionRing: (ctx: CanvasRenderingContext2D, cx: number, cy: number, r: number, t: number) => void,
  ): void {
    const v = mapToViewFloat(guest.x, guest.y, map.width, map.height, rot);
    const pos = tileToWorld(v.x - 0.5, v.y - 0.5, elevation);
    const cx = pos.x;
    const footY = pos.y + HALF_H;

    if (isSelected) {
      drawSelectionRing(ctx, cx, footY, 13, timeMs);
    }

    const h = hashString(guest.id);
    const child = guest.ageGroup === 'Child';
    const dx = guest.targetX - guest.x;
    const dy = guest.targetY - guest.y;
    const moving = Math.hypot(dx, dy) > 0.04;
    const dir = resolveIsoFacing4(dx, dy, rot, guest.facingDir ?? 'SE');
    const frame = moving ? Math.floor(modelSprites.time * 0.011 + (h % 7)) % PERSON_FRAMES : -1;

    this.drawSoftGroundShadow(ctx, cx + 2.5, footY + 0.6, child ? 5 : 6.6, child ? 2.2 : 2.9, 0.3);
    const sprite = modelSprites.guest(guest, dir, frame);
    if (sprite) modelSprites.draw(ctx, sprite, cx, footY);

    // Whatever they last bought, held on the near side
    const propKind = getGuestHeldProp(guest);
    const propSprite = this.factory.getPropSprite(propKind);
    if (propSprite) {
      const side = dir === 'SE' || dir === 'NE' ? 1 : -1;
      const lift = child ? 0.72 : 1;
      ctx.save();
      ctx.translate(cx, footY);
      ctx.scale(side, 1);
      if (propKind === 'balloon') {
        ctx.drawImage(propSprite, 3 + Math.sin(modelSprites.time * 0.005 + h) * 1.5, -44 * lift);
      } else {
        ctx.drawImage(propSprite, 3, -20 * lift);
      }
      ctx.restore();
    }

    const emote = resolveGuestEmote(guest);
    if (emote) {
      this.drawEmoteBubble(ctx, cx, footY - (child ? 26 : 35), emote, timeMs, h % 19);
    }
  }

  drawStaff(
    ctx: CanvasRenderingContext2D,
    map: TileMap,
    rot: MapRotation,
    staff: StaffEntity,
    elevation: number,
    timeMs: number,
    isSelected: boolean,
    drawSelectionRing: (ctx: CanvasRenderingContext2D, cx: number, cy: number, r: number, t: number) => void,
  ): void {
    const v = mapToViewFloat(staff.x, staff.y, map.width, map.height, rot);
    const pos = tileToWorld(v.x - 0.5, v.y - 0.5, elevation);
    const cx = pos.x;
    const footY = pos.y + HALF_H;

    if (isSelected) {
      drawSelectionRing(ctx, cx, footY, 14, timeMs);
    }

    const h = hashString(staff.id);
    const next = staff.way?.[0] ?? { x: staff.targetX, y: staff.targetY };
    const dx = staff.stranded && !staff.way?.length ? 0 : next.x - staff.x;
    const dy = staff.stranded && !staff.way?.length ? 0 : next.y - staff.y;
    const moving = Math.hypot(dx, dy) > 0.04;
    const dir = resolveIsoFacing4(dx, dy, rot, staff.facingDir ?? 'SE');
    const frame = moving ? Math.floor(modelSprites.time * 0.011 + (h % 5)) % PERSON_FRAMES : -1;

    this.drawSoftGroundShadow(ctx, cx + 2.8, footY + 0.6, 7.2, 3.1, 0.32);
    const sprite = modelSprites.staff(staff.role, dir, frame);
    if (sprite) modelSprites.draw(ctx, sprite, cx, footY);

    // Subtle DRT urgent badge when Scientist is actively pursuing an escaped dinosaur
    if (staff.role === 'scientist' && staff.status.startsWith('DRT')) {
      this.drawEmoteBubble(ctx, cx, footY - 38, 'escape', timeMs, h % 13);
    }
  }

  drawAnimal(
    ctx: CanvasRenderingContext2D,
    map: TileMap,
    rot: MapRotation,
    animal: AnimalEntity,
    elevation: number,
    tankLevel: number,
    timeMs: number,
    isSelected: boolean,
    act: Act | null,
    eggSprite: HTMLCanvasElement,
    drawSelectionRing: (ctx: CanvasRenderingContext2D, cx: number, cy: number, r: number, t: number) => void,
  ): void {
    const v = mapToViewFloat(animal.x, animal.y, map.width, map.height, rot);
    const pos = tileToWorld(v.x - 0.5, v.y - 0.5, elevation);
    const cx = pos.x;
    const bedY = pos.y + HALF_H;
    const footY = bedY;

    if (isSelected && (animal.isEgg || tankLevel === 0)) drawSelectionRing(ctx, cx, footY, 18, timeMs);

    if (animal.isEgg) {
      this.drawSoftGroundShadow(ctx, cx + 4, footY + 1.5, 9, 4.2, 0.28);
      const eggSp = eggSprite;
      ctx.drawImage(eggSp, cx - eggSp.width * 0.5, footY - eggSp.height + 10);
      ctx.fillStyle = 'rgba(20, 32, 22, 0.78)';
      ctx.fillRect(cx - 14, pos.y - 12, 28, 5);
      ctx.fillStyle = '#f5c344';
      ctx.fillRect(cx - 13, pos.y - 11, (26 * animal.eggProgress) / 100, 3);
      return;
    }

    if (isSelected && tankLevel > 0) drawSelectionRing(ctx, cx, footY - tankLevel * ELEV_STEP * 0.5, 18, timeMs);
    this.drawAnimalAt(ctx, animal, cx, bedY, tankLevel, rot, timeMs, act, null);
  }

  /** Draws an animal over a point on the ground or on the bed of its tank. */
  drawAnimalAt(
    ctx: CanvasRenderingContext2D,
    animal: AnimalEntity,
    cx: number,
    bedY: number,
    tankLevel: number,
    rot: MapRotation,
    timeMs: number,
    act: Act | null,
    paint: ((s: Sprite) => Sprite) | null,
  ): void {
    let footY = bedY;
    const cfg = ANIMAL_CATALOG[animal.speciesId];
    const h = hashString(animal.id);

    // Baby animals render at exact 0.6x scale!
    const baseScale = animal.isBaby ? 0.6 : 1.0;

    // 4-Directional Facing (NE, NW, SE, SW)
    const dx = animal.targetX - animal.x;
    const dy = animal.targetY - animal.y;
    const moving = Math.hypot(dx, dy) > 0.05 && animal.aiState !== 'Sleeping';
    const dir = resolveIsoFacing4(
      dx,
      dy,
      rot,
      animal.facingDir ?? (animal.facingLeft ? 'SW' : 'SE'),
    );
    // State-based animations
    const isSleeping = animal.aiState === 'Sleeping';
    const isGrazing = animal.aiState === 'Eating' || animal.aiState === 'Drinking';
    const isSwimming = animal.aiState === 'Swimming' || Boolean(cfg?.requiresTank);
    const isAgitated = animal.aiState === 'Angry' || animal.isEscaped;

    const leap = act?.jump ?? 0;
    const swimming = isSwimming && !isSleeping;
    const walkFrame = moving || swimming ? Math.floor(modelSprites.time * (swimming ? 0.006 : 0.01) + (h % 7)) % WALK_FRAMES : -1;
    const flying = animal.aloft !== undefined;
    const pose = flying ? 'fly' : isSleeping ? 'sleep' : isGrazing && !moving ? 'graze' : 'walk';
    const strideBob = act ? 0 : swimming ? Math.sin(modelSprites.time * 0.0045 + h) * 1.8 : 0;
    const strideTilt = isAgitated ? Math.sin(modelSprites.time * 0.02 + h) * 0.045 : 0;
    // Big wings beat slowly and glide in between
    const broad = Math.min(1, (cfg?.minSpacePerAnimal ?? 4) / 10);
    const beat = modelSprites.time * (0.016 - broad * 0.008) + h;
    const gliding = flying && Math.sin(modelSprites.time * 0.0011 + h) > 0.75 - broad * 0.75 && (animal.alt ?? 0) > 8;
    const wingFrame = gliding ? 0 : Math.floor(beat) % WALK_FRAMES;
    const plain = modelSprites.animal(animal.speciesId, pose, dir, flying ? wingFrame : isSleeping ? -1 : (animal.alt ?? 0) > 0 ? -1 : walkFrame);
    const sprite = plain && paint ? paint(plain) : plain;
    const reach = sprite ? Math.max(8, Math.min(30, sprite.w * 0.3)) : 14;

    // In a tank, animals cruise between the bed and the surface, coming up now and then
    if (tankLevel > 0) {
      const water = tankLevel * ELEV_STEP - 4;
      const room = Math.max(0, water - (sprite ? sprite.ay * 0.8 : 16) * baseScale);
      const cruise = 0.5 + 0.5 * Math.sin(modelSprites.time * 0.00035 + (h % 100));
      const idle = isSleeping ? room * 0.15 : room * (0.2 + cruise * 0.8);
      const up = act ? idle + (room * act.deep - idle) * act.weight + (leap > 0 ? (water - room) * Math.min(1, leap / 10) + leap : 0) : idle;
      footY = bedY - up;
    }

    const alt = animal.alt ?? 0;
    footY -= alt;

    // Soft elliptical ground shadow (shrinks when leaping during marine shows)
    const leapFactor = Math.max(0.55, 1 - leap / 38 - alt / 260);
    this.drawSoftGroundShadow(
      ctx,
      cx + 4 * baseScale,
      bedY + 1,
      reach * baseScale * leapFactor,
      reach * 0.46 * baseScale * leapFactor,
      0.26 * leapFactor,
    );

    // Animated swim / surface ripple rings for Marine Mania swimmers
    if (isSwimming && tankLevel === 0) {
      const ripplePhase = ((timeMs * 0.0012 + (h % 17) * 0.11) % 1);
      const rippleR = (10 + ripplePhase * 11) * baseScale;
      ctx.save();
      ctx.strokeStyle = `rgba(215, 248, 255, ${(0.58 * (1 - ripplePhase)).toFixed(2)})`;
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.ellipse(cx, footY + 1, rippleR, rippleR * 0.42, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    const tilt = act ? act.tilt * act.weight * (dir === 'SE' || dir === 'NE' ? -1 : 1) : strideTilt;
    // A swimmer turns about its middle, a walker about its feet
    const pivot = act && sprite ? sprite.ay * 0.45 * baseScale : 0;
    ctx.save();
    ctx.translate(cx, footY + strideBob - pivot);
    if (tilt !== 0) ctx.rotate(tilt);
    if (sprite) modelSprites.draw(ctx, sprite, 0, pivot, baseScale);
    ctx.restore();
    if (act && act.weight > 0.5) return;

    const emote = resolveAnimalEmote(animal);
    if (emote) {
      this.drawEmoteBubble(ctx, cx, footY - (sprite ? Math.min(62, sprite.ay + 3) : 30) * baseScale, emote, timeMs, h % 23);
    }
  }
}
