import { ANIMAL_CATALOG } from '../data/catalog';
import { HALF_H, mapToViewFloat, tileToWorld } from '../engine/IsoMath';
import type { TileMap } from '../engine/TileMap';
import type { SpriteCache } from '../renderer/SpriteCache';
import type { AnimalEntity, GuestEntity, StaffEntity } from '../types/entities';
import type { MapRotation } from '../types/game';
import {
  SpriteFactory,
  type EmoteKind,
  type FacingVertical,
  type GuestArchetype,
  type HeldPropKind,
} from './SpriteFactory';

export type IsoFacing4 = 'NE' | 'NW' | 'SE' | 'SW';

const GUEST_PANTS_PALETTE = ['#31435c', '#4b5563', '#5c4b36', '#2c3d4f', '#6b5c4a', '#3c4d3e'];
const GUEST_HAIR_PALETTE = ['#2b1e14', '#5c3c1e', '#a87c3e', '#1c1c1e', '#8c4327', '#7a7570'];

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

export function facingToVerticalAndMirror(dir: IsoFacing4): {
  vertical: FacingVertical;
  mirrorX: boolean;
} {
  if (dir === 'SE') return { vertical: 'front', mirrorX: false };
  if (dir === 'SW') return { vertical: 'front', mirrorX: true };
  if (dir === 'NE') return { vertical: 'back', mirrorX: false };
  return { vertical: 'back', mirrorX: true };
}

function hashString(str: string): number {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

export function getGuestArchetype(g: GuestEntity): GuestArchetype {
  if (g.ageGroup === 'Child') return 'child';
  if (g.gender === 'F') return 'woman';
  if (g.gender === 'M') return 'man';
  return hashString(g.id) % 2 === 0 ? 'man' : 'woman';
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
    const archetype = getGuestArchetype(guest);
    const pantsColor = guest.pantsColor ?? GUEST_PANTS_PALETTE[h % GUEST_PANTS_PALETTE.length];
    const hairColor = guest.hairColor ?? GUEST_HAIR_PALETTE[(h >> 4) % GUEST_HAIR_PALETTE.length];
    const hasHat = h % 3 === 0 ? guest.hatColor : null;

    const dx = guest.targetX - guest.x;
    const dy = guest.targetY - guest.y;
    const moving = Math.hypot(dx, dy) > 0.04;
    const dir = resolveIsoFacing4(dx, dy, rot, guest.facingDir ?? 'SE');
    const { vertical, mirrorX } = facingToVerticalAndMirror(dir);
    const frame = moving ? Math.floor(timeMs * 0.0085 + (h % 7)) % 4 : 0;

    // Soft elliptical ground shadow directly beneath feet
    const shadowRx = archetype === 'child' ? 5.2 : 6.6;
    this.drawSoftGroundShadow(ctx, cx + 2.5, footY + 1.2, shadowRx, shadowRx * 0.44, 0.3);

    const sprite = this.factory.getGuestSprite(
      archetype,
      guest.shirtColor,
      pantsColor,
      hairColor,
      hasHat,
      vertical,
      frame,
    );

    ctx.save();
    ctx.translate(cx, footY);
    if (mirrorX) ctx.scale(-1, 1);
    ctx.drawImage(sprite, -sprite.width * 0.5, -sprite.height + 4);

    // Draw held purchased prop (balloon, burger, drink, gift bag)
    const propKind = getGuestHeldProp(guest);
    const propSprite = this.factory.getPropSprite(propKind);
    if (propSprite) {
      if (propKind === 'balloon') {
        const sway = Math.sin(timeMs * 0.005 + h) * 1.5;
        ctx.drawImage(propSprite, 3 + sway, -42);
      } else {
        ctx.drawImage(propSprite, 3, -21);
      }
    }
    ctx.restore();

    const emote = resolveGuestEmote(guest);
    if (emote) {
      this.drawEmoteBubble(ctx, cx, footY - (archetype === 'child' ? 28 : 34), emote, timeMs, h % 19);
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
    const dx = staff.targetX - staff.x;
    const dy = staff.targetY - staff.y;
    const moving = Math.hypot(dx, dy) > 0.04;
    const dir = resolveIsoFacing4(dx, dy, rot, staff.facingDir ?? 'SE');
    const { vertical, mirrorX } = facingToVerticalAndMirror(dir);
    const frame = moving ? Math.floor(timeMs * 0.0095 + (h % 5)) % 4 : 0;

    this.drawSoftGroundShadow(ctx, cx + 2.8, footY + 1.2, 7.4, 3.3, 0.32);

    const sprite = this.factory.getStaffSprite(staff.role, vertical, frame);
    ctx.save();
    ctx.translate(cx, footY);
    if (mirrorX) ctx.scale(-1, 1);
    ctx.drawImage(sprite, -sprite.width * 0.5, -sprite.height + 4);
    ctx.restore();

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
    timeMs: number,
    isSelected: boolean,
    inLiveShow: boolean,
    sprites: SpriteCache,
    drawSelectionRing: (ctx: CanvasRenderingContext2D, cx: number, cy: number, r: number, t: number) => void,
  ): void {
    const v = mapToViewFloat(animal.x, animal.y, map.width, map.height, rot);
    const pos = tileToWorld(v.x - 0.5, v.y - 0.5, elevation);
    const cx = pos.x;
    const footY = pos.y + HALF_H;

    if (isSelected) {
      drawSelectionRing(ctx, cx, footY, 18, timeMs);
    }

    if (animal.isEgg) {
      this.drawSoftGroundShadow(ctx, cx + 4, footY + 1.5, 9, 4.2, 0.28);
      const eggSp = sprites.dinoEggSprite;
      ctx.drawImage(eggSp, cx - eggSp.width * 0.5, footY - eggSp.height + 10);
      ctx.fillStyle = 'rgba(20, 32, 22, 0.78)';
      ctx.fillRect(cx - 14, pos.y - 12, 28, 5);
      ctx.fillStyle = '#f5c344';
      ctx.fillRect(cx - 13, pos.y - 11, (26 * animal.eggProgress) / 100, 3);
      return;
    }

    const cfg = ANIMAL_CATALOG[animal.speciesId];
    const sprite = sprites.getAnimalSprite(animal.speciesId);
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
    const { vertical, mirrorX } = facingToVerticalAndMirror(dir);

    // State-based animations
    const isSleeping = animal.aiState === 'Sleeping';
    const isGrazing = animal.aiState === 'Eating' || animal.aiState === 'Drinking';
    const isSwimming = animal.aiState === 'Swimming' || Boolean(cfg?.requiresTank);
    const isAgitated = animal.aiState === 'Angry' || animal.isEscaped;

    const leap = inLiveShow ? Math.abs(Math.sin(timeMs * 0.009 + animal.x)) * 18 : 0;
    const walkFrame = moving ? Math.floor(timeMs * 0.008 + (h % 7)) % 4 : 0;
    const strideBob =
      inLiveShow
        ? -leap
        : isSleeping
          ? 2.2
          : isGrazing
            ? Math.abs(Math.sin(timeMs * 0.0055 + h)) * 1.6
            : isSwimming
              ? Math.sin(timeMs * 0.0045 + h) * 2.2
              : walkFrame === 1 || walkFrame === 3
                ? -1.6
                : 0;
    const strideTilt =
      isAgitated
        ? Math.sin(timeMs * 0.028 + h) * 0.1
        : isGrazing
          ? 0.07 * Math.sin(timeMs * 0.0055 + h)
          : moving
            ? (walkFrame === 1 ? 0.045 : walkFrame === 3 ? -0.045 : 0)
            : 0;

    // Soft elliptical ground shadow (shrinks when leaping during marine shows)
    const leapFactor = Math.max(0.55, 1 - leap / 38);
    this.drawSoftGroundShadow(
      ctx,
      cx + 5 * baseScale,
      footY + 2,
      14 * baseScale * leapFactor,
      6.2 * baseScale * leapFactor,
      0.26 * leapFactor,
    );

    // Animated swim / surface ripple rings for Marine Mania swimmers
    if (isSwimming && !inLiveShow) {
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

    ctx.save();
    ctx.translate(cx, footY + strideBob);
    if (strideTilt !== 0) ctx.rotate(strideTilt);
    const sx = mirrorX ? -baseScale : baseScale;
    const sy = isSleeping ? baseScale * 0.78 : baseScale;
    ctx.scale(sx, sy);

    // Subtle back-3/4 depth contrast when animal walks away (NE / NW)
    if (vertical === 'back') {
      ctx.filter = 'brightness(0.91)';
    }
    ctx.drawImage(sprite, -sprite.width * 0.5, -sprite.height + 11);
    ctx.restore();

    if (inLiveShow && leap > 6) {
      ctx.strokeStyle = 'rgba(235, 252, 255, 0.85)';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.arc(cx, footY, 14, Math.PI, 0);
      ctx.stroke();
    }

    const emote = resolveAnimalEmote(animal);
    if (emote) {
      this.drawEmoteBubble(ctx, cx, footY - 30 * baseScale, emote, timeMs, h % 23);
    }
  }
}
