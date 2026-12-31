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

/** Small shared sprites: held items, litter, waste and thought bubbles. */
export class SpriteFactory {
  private propCache = new Map<HeldPropKind, HTMLCanvasElement>();
  private litterSprites: HTMLCanvasElement[] = [];
  private wasteSprites: HTMLCanvasElement[] = [];
  private emoteCache = new Map<EmoteKind, HTMLCanvasElement>();

  constructor() {
    this.bakeProps();
    this.bakeClutterAndWaste();
    this.bakeEmotes();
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
