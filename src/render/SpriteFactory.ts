import type { StaffRole } from '../types/entities';

export type GuestArchetype = 'man' | 'woman' | 'child';
export type FacingVertical = 'front' | 'back';
export type HeldPropKind = 'none' | 'balloon' | 'burger' | 'drink' | 'gift';
export type EmoteKind =
  | 'happy'
  | 'neutral'
  | 'sad'
  | 'hungry'
  | 'thirsty'
  | 'bathroom'
  | 'escape'
  | 'sick'
  | 'zzz';

function makePixelCanvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d')!;
  ctx.imageSmoothingEnabled = false;
  return [c, ctx];
}

function shadeHex(hex: string, factor: number): string {
  const clean = hex.replace('#', '');
  const n = parseInt(clean.length === 3 ? clean.replace(/(.)/g, '$1$1') : clean, 16);
  if (Number.isNaN(n)) return hex;
  const r = Math.max(0, Math.min(255, Math.round(((n >> 16) & 255) * factor)));
  const g = Math.max(0, Math.min(255, Math.round(((n >> 8) & 255) * factor)));
  const b = Math.max(0, Math.min(255, Math.round((n & 255) * factor)));
  return `rgb(${r},${g},${b})`;
}

/**
 * Pre-bakes and caches crisp pixel-art / classic 2003 isometric sprites for
 * Guests (Man/Woman/Child), all 5 iconic Staff roles, held props, clutter/waste,
 * and classic floating emote bubbles. Uses offscreen canvas caching for 60 FPS mobile rendering.
 */
export class SpriteFactory {
  private guestCache = new Map<string, HTMLCanvasElement>();
  private staffCache = new Map<string, HTMLCanvasElement>();
  private propCache = new Map<HeldPropKind, HTMLCanvasElement>();
  private litterSprites: HTMLCanvasElement[] = [];
  private wasteSprites: HTMLCanvasElement[] = [];
  private emoteCache = new Map<EmoteKind, HTMLCanvasElement>();

  constructor() {
    this.bakeProps();
    this.bakeClutterAndWaste();
    this.bakeEmotes();
    this.prewarmStaffSprites();
  }

  private prewarmStaffSprites(): void {
    const roles: StaffRole[] = [
      'zookeeper',
      'maintenance',
      'tour_guide',
      'scientist',
      'marine_specialist',
    ];
    for (const role of roles) {
      for (const facing of ['front', 'back'] as const) {
        for (let frame = 0; frame < 4; frame++) {
          this.getStaffSprite(role, facing, frame);
        }
      }
    }
  }

  getGuestSprite(
    archetype: GuestArchetype,
    shirtColor: string,
    pantsColor: string,
    hairColor: string,
    hatColor: string | null,
    facing: FacingVertical,
    frame: number,
  ): HTMLCanvasElement {
    const f = ((frame % 4) + 4) % 4;
    const key = `${archetype}|${shirtColor}|${pantsColor}|${hairColor}|${hatColor ?? 'nohat'}|${facing}|${f}`;
    let cached = this.guestCache.get(key);
    if (cached) return cached;

    // Prevent unbounded growth if hundreds of unique palettes appear over very long sessions
    if (this.guestCache.size > 720) {
      this.guestCache.clear();
    }

    cached = this.bakeGuestSprite(archetype, shirtColor, pantsColor, hairColor, hatColor, facing, f);
    this.guestCache.set(key, cached);
    return cached;
  }

  getStaffSprite(
    role: StaffRole,
    facing: FacingVertical,
    frame: number,
  ): HTMLCanvasElement {
    const f = ((frame % 4) + 4) % 4;
    const key = `${role}|${facing}|${f}`;
    let cached = this.staffCache.get(key);
    if (!cached) {
      cached = this.bakeStaffSprite(role, facing, f);
      this.staffCache.set(key, cached);
    }
    return cached;
  }

  getPropSprite(kind: HeldPropKind): HTMLCanvasElement | null {
    if (kind === 'none') return null;
    return this.propCache.get(kind) ?? null;
  }

  getLitterSprite(variant: number): HTMLCanvasElement {
    return this.litterSprites[Math.abs(variant) % this.litterSprites.length];
  }

  getWasteSprite(variant: number): HTMLCanvasElement {
    return this.wasteSprites[Math.abs(variant) % this.wasteSprites.length];
  }

  getEmoteSprite(kind: EmoteKind): HTMLCanvasElement {
    return this.emoteCache.get(kind) ?? this.emoteCache.get('happy')!;
  }

  private bakeGuestSprite(
    archetype: GuestArchetype,
    shirtColor: string,
    pantsColor: string,
    hairColor: string,
    hatColor: string | null,
    facing: FacingVertical,
    frame: number,
  ): HTMLCanvasElement {
    const [canvas, ctx] = makePixelCanvas(28, 36);
    const cx = 14;
    const footY = 33;
    const isChild = archetype === 'child';
    const isWoman = archetype === 'woman';
    const hScale = isChild ? 0.78 : 1.0;

    // 4-frame stride offsets (0: neutral, 1: left forward, 2: neutral, 3: right forward)
    const stride = frame === 1 ? 1.8 : frame === 3 ? -1.8 : 0;
    const bob = frame === 1 || frame === 3 ? -1 : 0;
    const skin = '#f2c79d';
    const skinShadow = '#d6a478';
    const shirtDark = shadeHex(shirtColor, 0.72);
    const pantsDark = shadeHex(pantsColor, 0.74);

    ctx.save();
    ctx.translate(cx, footY + bob);
    ctx.scale(hScale, hScale);

    // Shoes & Legs (angled 3/4 isometric stride)
    const leftLegX = -3 + stride * 0.85;
    const rightLegX = 1 - stride * 0.85;
    const leftFootLift = frame === 1 ? -1.2 : 0;
    const rightFootLift = frame === 3 ? -1.2 : 0;

    // Far leg
    ctx.fillStyle = pantsDark;
    ctx.fillRect(Math.round(leftLegX), -10, 3, 8 + leftFootLift);
    ctx.fillStyle = '#29221d';
    ctx.fillRect(Math.round(leftLegX), -2 + leftFootLift, 3.5, 2);

    // Near leg
    ctx.fillStyle = pantsColor;
    ctx.fillRect(Math.round(rightLegX), -10, 3, 8 + rightFootLift);
    ctx.fillStyle = '#3b3028';
    ctx.fillRect(Math.round(rightLegX), -2 + rightFootLift, 3.5, 2);

    // Woman skirt/shorts accent
    if (isWoman) {
      ctx.fillStyle = pantsColor;
      ctx.beginPath();
      ctx.moveTo(-4.5, -13);
      ctx.lineTo(4.5, -13);
      ctx.lineTo(5.5, -7);
      ctx.lineTo(-5.5, -7);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = 'rgba(18, 16, 14, 0.55)';
      ctx.lineWidth = 0.8;
      ctx.stroke();
    }

    // Back arm (swings opposite to legs)
    ctx.fillStyle = shirtDark;
    ctx.fillRect(Math.round(-5.5 - stride * 0.6), -18, 2.2, 6);
    ctx.fillStyle = skinShadow;
    ctx.fillRect(Math.round(-5.5 - stride * 0.6), -12, 2, 2);

    // Torso (slightly tapered for Woman, broader for Man)
    const torsoW = isWoman ? 7.6 : 9;
    const torsoX = -torsoW * 0.5;
    ctx.fillStyle = shirtColor;
    ctx.fillRect(Math.round(torsoX), -20, Math.round(torsoW), 10);
    // Shadow side of shirt (3/4 lighting from top-left)
    ctx.fillStyle = shirtDark;
    ctx.fillRect(Math.round(torsoX + torsoW - 2.6), -20, 2.6, 10);
    ctx.strokeStyle = 'rgba(20, 18, 16, 0.68)';
    ctx.lineWidth = 0.9;
    ctx.strokeRect(Math.round(torsoX), -20, Math.round(torsoW), 10);

    // Collar / backpack detail depending on front/back 3/4 view
    if (facing === 'back') {
      ctx.fillStyle = shadeHex(pantsColor, 0.9);
      ctx.fillRect(-3, -19, 6, 6);
      ctx.strokeStyle = 'rgba(20, 18, 16, 0.45)';
      ctx.strokeRect(-3, -19, 6, 6);
    } else {
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(-1.5, -20, 3, 2);
    }

    // Near arm
    ctx.fillStyle = shirtColor;
    ctx.fillRect(Math.round(3.4 + stride * 0.6), -18, 2.4, 6);
    ctx.fillStyle = skin;
    ctx.fillRect(Math.round(3.4 + stride * 0.6), -12, 2.2, 2.2);

    // Head
    ctx.fillStyle = skin;
    ctx.beginPath();
    ctx.arc(0, -24.5, 4.1, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = 'rgba(32, 22, 14, 0.68)';
    ctx.lineWidth = 0.85;
    ctx.stroke();

    // Hair & Face details
    ctx.fillStyle = hairColor;
    if (facing === 'back') {
      ctx.beginPath();
      ctx.arc(0, -25, 4.3, 0, Math.PI * 2);
      ctx.fill();
      if (isWoman) {
        ctx.fillRect(-3.8, -24, 7.6, 5.5);
      }
    } else {
      ctx.beginPath();
      ctx.arc(0, -26.2, 4.1, Math.PI, 0);
      ctx.fill();
      if (isWoman) {
        ctx.fillRect(-4.3, -25.5, 2, 5);
        ctx.fillRect(2.3, -25.5, 2, 5);
      }
      // Crisp 3/4 eyes looking toward front-right (SE; mirrored for SW)
      ctx.fillStyle = '#1f1916';
      ctx.fillRect(0.2, -24.8, 1.3, 1.4);
      ctx.fillRect(2.3, -24.8, 1.3, 1.4);
    }

    // Optional sun hat / baseball cap
    if (hatColor) {
      ctx.fillStyle = hatColor;
      ctx.fillRect(-4.8, -28.4, 9.6, 2);
      ctx.fillRect(-3.4, -30.5, 6.8, 2.4);
    }

    ctx.restore();
    return canvas;
  }

  private bakeStaffSprite(
    role: StaffRole,
    facing: FacingVertical,
    frame: number,
  ): HTMLCanvasElement {
    const [canvas, ctx] = makePixelCanvas(34, 40);
    const cx = 17;
    const footY = 36;
    const stride = frame === 1 ? 2.1 : frame === 3 ? -2.1 : 0;
    const bob = frame === 1 || frame === 3 ? -1 : 0;
    const skin = '#f0c498';

    // Iconic 2003 color-coded staff uniform palettes
    const palette: Record<
      StaffRole,
      { shirt: string; pants: string; hat: string; boot: string }
    > = {
      zookeeper: { shirt: '#d6be86', pants: '#8f7547', hat: '#e8d7a5', boot: '#4a3219' },
      maintenance: { shirt: '#336db5', pants: '#27538a', hat: '#234a7a', boot: '#22262b' },
      tour_guide: { shirt: '#498249', pants: '#9c8353', hat: '#366136', boot: '#45311e' },
      scientist: { shirt: '#f4f7fa', pants: '#36414f', hat: '#543b24', boot: '#232830' },
      marine_specialist: { shirt: '#1a425e', pants: '#133147', hat: '#22a3ad', boot: '#102433' },
    };
    const pal = palette[role];
    const shirtDark = shadeHex(pal.shirt, 0.78);
    const pantsDark = shadeHex(pal.pants, 0.78);

    ctx.save();
    ctx.translate(cx, footY + bob);

    // Legs & Boots
    const leftX = -3.2 + stride * 0.9;
    const rightX = 0.8 - stride * 0.9;
    const leftLift = frame === 1 ? -1.4 : 0;
    const rightLift = frame === 3 ? -1.4 : 0;

    if (role === 'zookeeper') {
      // Khaki safari shorts + bare knees + tall socks/boots
      ctx.fillStyle = pantsDark;
      ctx.fillRect(Math.round(leftX), -11, 3.2, 4.5);
      ctx.fillStyle = skin;
      ctx.fillRect(Math.round(leftX + 0.3), -6.5, 2.5, 3 + leftLift);
      ctx.fillStyle = pal.boot;
      ctx.fillRect(Math.round(leftX), -3.5 + leftLift, 3.6, 3.5);

      ctx.fillStyle = pal.pants;
      ctx.fillRect(Math.round(rightX), -11, 3.2, 4.5);
      ctx.fillStyle = skin;
      ctx.fillRect(Math.round(rightX + 0.3), -6.5, 2.5, 3 + rightLift);
      ctx.fillStyle = pal.boot;
      ctx.fillRect(Math.round(rightX), -3.5 + rightLift, 3.6, 3.5);
    } else {
      ctx.fillStyle = pantsDark;
      ctx.fillRect(Math.round(leftX), -11, 3.2, 8.5 + leftLift);
      ctx.fillStyle = pal.boot;
      ctx.fillRect(Math.round(leftX), -2.5 + leftLift, 3.8, 2.5);

      ctx.fillStyle = pal.pants;
      ctx.fillRect(Math.round(rightX), -11, 3.2, 8.5 + rightLift);
      ctx.fillStyle = pal.boot;
      ctx.fillRect(Math.round(rightX), -2.5 + rightLift, 3.8, 2.5);
    }

    // Back arm
    ctx.fillStyle = shirtDark;
    ctx.fillRect(Math.round(-6.2 - stride * 0.55), -19.5, 2.4, 6.5);
    ctx.fillStyle = skin;
    ctx.fillRect(Math.round(-6.2 - stride * 0.55), -13, 2.2, 2);

    // Torso / Uniform Coat
    const coatHeight = role === 'scientist' ? 14 : 10.5;
    ctx.fillStyle = pal.shirt;
    ctx.fillRect(-4.6, -21, 9.2, coatHeight);
    ctx.fillStyle = shirtDark;
    ctx.fillRect(1.8, -21, 2.8, coatHeight);
    ctx.strokeStyle = 'rgba(18, 20, 22, 0.72)';
    ctx.lineWidth = 0.95;
    ctx.strokeRect(-4.6, -21, 9.2, coatHeight);

    // Role-specific uniform detailing
    if (role === 'zookeeper') {
      // Safari belt & dual shirt pockets
      ctx.fillStyle = '#52381c';
      ctx.fillRect(-4.6, -12.2, 9.2, 1.8);
      if (facing === 'front') {
        ctx.fillStyle = '#bda368';
        ctx.fillRect(-3.4, -18.5, 2.4, 2.5);
        ctx.fillRect(1, -18.5, 2.4, 2.5);
      }
    } else if (role === 'maintenance') {
      // Utility belt + yellow buckle
      ctx.fillStyle = '#1b2c42';
      ctx.fillRect(-4.6, -12.5, 9.2, 2);
      ctx.fillStyle = '#e8c148';
      ctx.fillRect(-1, -12.5, 2.2, 2);
    } else if (role === 'tour_guide') {
      // Tan utility vest over hunter-green shirt
      ctx.fillStyle = '#c9ad73';
      ctx.fillRect(-3.6, -20.5, 7.2, 9);
      if (facing === 'front') {
        ctx.fillStyle = '#498249';
        ctx.fillRect(-1.2, -20.5, 2.4, 9);
      }
    } else if (role === 'scientist' && facing === 'front') {
      // Blue shirt & tie under open white lab coat
      ctx.fillStyle = '#3b73a8';
      ctx.fillRect(-1.5, -20.5, 3, 7);
      ctx.fillStyle = '#c43e35';
      ctx.fillRect(-0.5, -19.5, 1.2, 5);
    } else if (role === 'marine_specialist') {
      // Iconic teal scuba wetsuit diagonal stripe & trim
      ctx.fillStyle = '#2dc4cc';
      ctx.fillRect(-4.5, -18, 9, 2.8);
      ctx.fillStyle = '#f2c849';
      ctx.fillRect(-4.5, -14.2, 9, 1.4);
    }

    // Near arm
    ctx.fillStyle = pal.shirt;
    ctx.fillRect(Math.round(3.8 + stride * 0.55), -19.5, 2.6, 6.5);
    ctx.fillStyle = skin;
    ctx.fillRect(Math.round(3.8 + stride * 0.55), -13, 2.4, 2.2);

    // Role-specific iconic held prop!
    if (role === 'maintenance') {
      // Broom / push-sweeper in right hand
      ctx.strokeStyle = '#8f6234';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(6.5, -24);
      ctx.lineTo(8.5, -2);
      ctx.stroke();
      ctx.fillStyle = '#d9b15b';
      ctx.fillRect(5.5, -4, 6.5, 3.2);
    } else if (role === 'tour_guide') {
      // Tall gold/emerald Tour Guide flag!
      ctx.strokeStyle = '#d4c8aa';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(6.5, -12);
      ctx.lineTo(8.5, -34);
      ctx.stroke();
      ctx.fillStyle = '#f2be35';
      ctx.beginPath();
      ctx.moveTo(8.5, -34);
      ctx.lineTo(15.5, -31);
      ctx.lineTo(8.5, -27.5);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = '#5c410d';
      ctx.lineWidth = 0.8;
      ctx.stroke();
    } else if (role === 'scientist') {
      // Wooden research clipboard with white checklist page
      ctx.fillStyle = '#8f5d32';
      ctx.fillRect(4.5, -17, 5, 6.5);
      ctx.fillStyle = '#f5f2e6';
      ctx.fillRect(5.2, -16, 3.6, 4.6);
      ctx.fillStyle = '#475466';
      ctx.fillRect(5.8, -14.8, 2.4, 0.8);
      ctx.fillRect(5.8, -13.2, 2.4, 0.8);
    } else if (role === 'zookeeper') {
      // Small galvanized feed bucket in hand
      ctx.fillStyle = '#8a99a6';
      ctx.fillRect(4.8, -13, 4.6, 4.8);
      ctx.strokeStyle = '#38444f';
      ctx.lineWidth = 0.8;
      ctx.strokeRect(4.8, -13, 4.6, 4.8);
    }

    // Head
    ctx.fillStyle = skin;
    ctx.beginPath();
    ctx.arc(0, -25.5, 4.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = 'rgba(26, 18, 12, 0.72)';
    ctx.lineWidth = 0.9;
    ctx.stroke();

    if (facing === 'back') {
      ctx.fillStyle = '#4a3520';
      ctx.beginPath();
      ctx.arc(0, -25.8, 4.3, 0, Math.PI * 2);
      ctx.fill();
    } else {
      ctx.fillStyle = '#1d1815';
      ctx.fillRect(0.2, -25.8, 1.4, 1.4);
      ctx.fillRect(2.3, -25.8, 1.4, 1.4);
      if (role === 'scientist') {
        // Classic round glasses
        ctx.strokeStyle = '#303b4a';
        ctx.lineWidth = 0.8;
        ctx.strokeRect(-0.4, -26.5, 2.2, 2.2);
        ctx.strokeRect(2.1, -26.5, 2.2, 2.2);
      }
    }

    // Iconic Headgear
    if (role === 'zookeeper') {
      // Classic domed khaki pith / safari helmet with wide brim!
      ctx.fillStyle = pal.hat;
      ctx.beginPath();
      ctx.ellipse(0, -28.6, 6.8, 2.1, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.arc(0, -28.8, 4.5, Math.PI, 0);
      ctx.fill();
      ctx.strokeStyle = '#5c4b27';
      ctx.lineWidth = 0.85;
      ctx.stroke();
      ctx.fillStyle = '#6b4d23';
      ctx.fillRect(-4.3, -29.2, 8.6, 1.2);
    } else if (role === 'maintenance' || role === 'tour_guide') {
      // Peaked cap
      ctx.fillStyle = pal.hat;
      ctx.beginPath();
      ctx.arc(0, -28.4, 4.3, Math.PI, 0);
      ctx.fill();
      ctx.fillRect(-4.4, -29, 9.6, 1.8);
      if (facing === 'front') {
        ctx.fillRect(2.5, -28.5, 3.8, 1.4);
      }
    } else if (role === 'marine_specialist') {
      // Swim goggles pushed up onto forehead
      ctx.fillStyle = '#1f2c38';
      ctx.fillRect(-4.2, -28.8, 8.4, 2);
      ctx.fillStyle = '#75ebff';
      ctx.fillRect(-2.6, -29.2, 2.4, 2.2);
      ctx.fillRect(0.6, -29.2, 2.4, 2.2);
    } else {
      // Scientist hair
      ctx.fillStyle = pal.hat;
      ctx.beginPath();
      ctx.arc(0, -27.2, 4.2, Math.PI, 0);
      ctx.fill();
    }

    ctx.restore();
    return canvas;
  }

  private bakeProps(): void {
    // 1. Zoo Balloon on a string
    {
      const [c, ctx] = makePixelCanvas(16, 26);
      ctx.strokeStyle = '#e8e2d0';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(8, 24);
      ctx.quadraticCurveTo(6, 17, 8, 11);
      ctx.stroke();
      ctx.fillStyle = '#e84343';
      ctx.beginPath();
      ctx.ellipse(8, 6.5, 4.5, 5.5, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#751818';
      ctx.lineWidth = 0.8;
      ctx.stroke();
      ctx.fillStyle = 'rgba(255, 255, 255, 0.72)';
      ctx.fillRect(5.5, 3.5, 2, 2.4);
      this.propCache.set('balloon', c);
    }

    // 2. Safari Burger
    {
      const [c, ctx] = makePixelCanvas(12, 12);
      ctx.fillStyle = '#d99a43';
      ctx.fillRect(2, 3, 8, 2.5);
      ctx.fillStyle = '#479438';
      ctx.fillRect(1.5, 5.3, 9, 1.4);
      ctx.fillStyle = '#6b381a';
      ctx.fillRect(2, 6.5, 8, 2);
      ctx.fillStyle = '#d99a43';
      ctx.fillRect(2, 8.5, 8, 1.8);
      this.propCache.set('burger', c);
    }

    // 3. Lemonade Cup with Straw
    {
      const [c, ctx] = makePixelCanvas(12, 14);
      ctx.strokeStyle = '#f25749';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(6, 5);
      ctx.lineTo(8, 1);
      ctx.stroke();
      ctx.fillStyle = '#f5f2e6';
      ctx.fillRect(3, 5, 6, 7);
      ctx.fillStyle = '#f2cf43';
      ctx.fillRect(3, 7, 6, 3);
      ctx.strokeStyle = '#524938';
      ctx.lineWidth = 0.8;
      ctx.strokeRect(3, 5, 6, 7);
      this.propCache.set('drink', c);
    }

    // 4. Zoo Gift Bag
    {
      const [c, ctx] = makePixelCanvas(12, 14);
      ctx.strokeStyle = '#e8c24a';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.arc(6, 5, 2.2, Math.PI, 0);
      ctx.stroke();
      ctx.fillStyle = '#3b8c52';
      ctx.fillRect(2.5, 5, 7, 7);
      ctx.strokeStyle = '#1b4728';
      ctx.lineWidth = 0.9;
      ctx.strokeRect(2.5, 5, 7, 7);
      ctx.fillStyle = '#f5d469';
      ctx.fillRect(5, 7, 2, 2.5);
      this.propCache.set('gift', c);
    }
  }

  private bakeClutterAndWaste(): void {
    // 3 distinct path litter sprites: soda cup, striped burger wrapper, crumpled napkin + cup
    {
      const [c, ctx] = makePixelCanvas(18, 14);
      ctx.fillStyle = 'rgba(12, 18, 10, 0.25)';
      ctx.beginPath();
      ctx.ellipse(9, 10, 6, 2.5, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#f4efe2';
      ctx.fillRect(4, 5, 6.5, 4.5);
      ctx.fillStyle = '#d9453b';
      ctx.fillRect(6, 5, 2.2, 4.5);
      ctx.fillStyle = '#e8c456';
      ctx.fillRect(11, 7, 3.5, 2.5);
      this.litterSprites.push(c);
    }
    {
      const [c, ctx] = makePixelCanvas(18, 14);
      ctx.fillStyle = 'rgba(12, 18, 10, 0.25)';
      ctx.beginPath();
      ctx.ellipse(9, 10, 6.5, 2.5, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#f7f3e8';
      ctx.beginPath();
      ctx.moveTo(4, 9);
      ctx.lineTo(8, 4);
      ctx.lineTo(14, 6);
      ctx.lineTo(11, 10);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = '#8c7e65';
      ctx.lineWidth = 0.8;
      ctx.stroke();
      ctx.fillStyle = '#387dc4';
      ctx.fillRect(7.5, 6, 3, 2);
      this.litterSprites.push(c);
    }
    {
      const [c, ctx] = makePixelCanvas(18, 14);
      ctx.fillStyle = 'rgba(12, 18, 10, 0.25)';
      ctx.beginPath();
      ctx.ellipse(9, 10, 6, 2.4, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#e3b84f';
      ctx.fillRect(4, 6, 5, 4);
      ctx.fillStyle = '#d94d3f';
      ctx.fillRect(10, 5, 4.5, 5);
      ctx.fillStyle = '#fff5e0';
      ctx.fillRect(11, 4, 2, 1.5);
      this.litterSprites.push(c);
    }

    // 2 distinct animal waste pile sprites
    for (let v = 0; v < 2; v++) {
      const [c, ctx] = makePixelCanvas(20, 16);
      ctx.fillStyle = 'rgba(15, 22, 10, 0.28)';
      ctx.beginPath();
      ctx.ellipse(10, 12, 7.5, 3, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = v === 0 ? '#5e3c1c' : '#4f3216';
      ctx.beginPath();
      ctx.ellipse(10, 10.5, 6.5, 3.4, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#754c24';
      ctx.beginPath();
      ctx.ellipse(9.5, 8.2, 4.4, 2.6, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#8a5c2e';
      ctx.beginPath();
      ctx.arc(10, 6.5, 2.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#2e1c0b';
      ctx.lineWidth = 0.8;
      ctx.stroke();
      this.wasteSprites.push(c);
    }
  }

  private bakeEmotes(): void {
    const drawBubbleBase = (
      ctx: CanvasRenderingContext2D,
      fill: string,
      border: string,
    ) => {
      ctx.fillStyle = fill;
      ctx.beginPath();
      ctx.roundRect(2, 2, 18, 15, 6);
      ctx.fill();
      ctx.strokeStyle = border;
      ctx.lineWidth = 1.4;
      ctx.stroke();
      // Speech tail
      ctx.fillStyle = fill;
      ctx.beginPath();
      ctx.moveTo(9, 17);
      ctx.lineTo(11, 21);
      ctx.lineTo(13, 17);
      ctx.closePath();
      ctx.fill();
    };

    const kinds: EmoteKind[] = [
      'happy',
      'neutral',
      'sad',
      'hungry',
      'thirsty',
      'bathroom',
      'escape',
      'sick',
      'zzz',
    ];

    for (const kind of kinds) {
      const [c, ctx] = makePixelCanvas(22, 22);
      if (kind === 'happy') {
        drawBubbleBase(ctx, '#39a845', '#154d1b');
        ctx.fillStyle = '#fff9d6';
        ctx.fillRect(7.5, 6.5, 2, 2);
        ctx.fillRect(12.5, 6.5, 2, 2);
        ctx.strokeStyle = '#fff9d6';
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.arc(11, 9.5, 4, 0.2, Math.PI - 0.2);
        ctx.stroke();
      } else if (kind === 'neutral') {
        drawBubbleBase(ctx, '#e0b338', '#6b4d0c');
        ctx.fillStyle = '#291e06';
        ctx.fillRect(7.5, 6.5, 2, 2);
        ctx.fillRect(12.5, 6.5, 2, 2);
        ctx.fillRect(7.5, 11.5, 7, 1.6);
      } else if (kind === 'sad') {
        drawBubbleBase(ctx, '#d94136', '#61140e');
        ctx.fillStyle = '#fff4eb';
        ctx.fillRect(7.5, 6.5, 2, 2);
        ctx.fillRect(12.5, 6.5, 2, 2);
        ctx.strokeStyle = '#fff4eb';
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.arc(11, 14.5, 3.6, Math.PI + 0.35, -0.35);
        ctx.stroke();
      } else if (kind === 'hungry') {
        drawBubbleBase(ctx, '#fcf3db', '#8c5a20');
        ctx.fillStyle = '#d9963d';
        ctx.fillRect(6, 5.5, 10, 2.5);
        ctx.fillStyle = '#479438';
        ctx.fillRect(5.5, 8, 11, 1.5);
        ctx.fillStyle = '#6b3617';
        ctx.fillRect(6, 9.5, 10, 2.2);
        ctx.fillStyle = '#d9963d';
        ctx.fillRect(6, 11.7, 10, 1.8);
      } else if (kind === 'thirsty') {
        drawBubbleBase(ctx, '#e8f7fc', '#246c8c');
        ctx.fillStyle = '#f2cf43';
        ctx.fillRect(8, 6.5, 6, 7);
        ctx.strokeStyle = '#246c8c';
        ctx.lineWidth = 1;
        ctx.strokeRect(8, 6.5, 6, 7);
        ctx.strokeStyle = '#d9453b';
        ctx.beginPath();
        ctx.moveTo(11, 6.5);
        ctx.lineTo(13.5, 3.5);
        ctx.stroke();
      } else if (kind === 'bathroom') {
        drawBubbleBase(ctx, '#e6eef7', '#2b5280');
        ctx.fillStyle = '#2b5280';
        ctx.font = '800 8px sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('WC', 11, 10);
      } else if (kind === 'escape') {
        drawBubbleBase(ctx, '#d93025', '#fff2f0');
        ctx.fillStyle = '#ffffff';
        ctx.font = '900 12px sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('!', 11, 10);
      } else if (kind === 'sick') {
        drawBubbleBase(ctx, '#e68c24', '#593006');
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(9.5, 5.5, 3, 8.5);
        ctx.fillRect(6.8, 8.2, 8.4, 3);
      } else {
        // Zzz
        ctx.fillStyle = '#e8f3ff';
        ctx.strokeStyle = '#1f3b5c';
        ctx.lineWidth = 2.2;
        ctx.font = '800 10px sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.strokeText('Zzz', 11, 11);
        ctx.fillText('Zzz', 11, 11);
      }
      this.emoteCache.set(kind, c);
    }
  }
}
