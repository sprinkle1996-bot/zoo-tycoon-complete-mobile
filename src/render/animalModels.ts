import { ANIMAL_CATALOG } from '../data/catalog';
import { FLYERS, feathered } from './flyerModels';
import { flat, mix, Model, noise3, rgb, type Paint, type RGB, type Vec3 } from './model3d';
import { crab, cuttlefish, discFish, nautilus, seahorses, seaReptile, shoal, snake, sunfish, tortoise } from './oddModels';

/** Original low-detail models for the whole roster, built from a handful of adjustable body plans. */
export type Pose = 'walk' | 'graze' | 'sleep' | 'fly';
export const WALK_FRAMES = 6;

type Coat =
  | 'plain' | 'stripes' | 'zebra' | 'spots' | 'rosettes' | 'patches' | 'saddle' | 'panda' | 'mottle' | 'bands';
type Ear = 'none' | 'round' | 'point' | 'long' | 'fan' | 'small';
type Horn =
  | 'none' | 'straight' | 'curl' | 'sweep' | 'spiral' | 'buffalo' | 'antler' | 'palm' | 'nose' | 'nose2' | 'uni'
  | 'giraffe' | 'three' | 'spikes';
type Tail = 'thin' | 'tuft' | 'bushy' | 'stub' | 'heavy' | 'horse' | 'club' | 'thagomizer' | 'paddle';

interface Quad {
  L: number; H: number; W: number; leg: number; lr: number;
  neck: number; na: number; nr: number; head: number; snout: number; sr?: number;
  c: string; belly?: string; sock?: string; dark?: string; muzzle?: string; coat?: Coat;
  ear?: Ear; horn?: Horn; hornC?: string; tail?: Tail; tl?: number;
  mane?: 'lion' | 'crest' | 'shag'; maneC?: string; hump?: number; slope?: number;
  trunk?: boolean; tusk?: number; plates?: 'stego' | 'armour'; frill?: string; whiskers?: boolean;
  /** Long hollow crest swept back from the nose; tall spines down neck and back; a coat of quills. */
  pipe?: string; spines?: string; quills?: string; twoHumps?: boolean;
}

const EYE = flat('#15110d');

function coatPaint(q: Quad): Paint {
  const base = rgb(q.c);
  const belly = rgb(q.belly ?? q.c);
  const dark = rgb(q.dark ?? '#2a2018');
  const low = q.leg + q.H * 0.22;
  const under = (z: number, c: RGB): RGB => (z < low && z > q.leg * 0.72 ? mix(belly, c, 0.15) : c);
  const kind = q.coat ?? 'plain';
  return (x, y, z) => {
    const n = noise3(x * 0.35 + 40, y * 0.35 + 40, z * 0.35 + 40);
    const body = mix(base, dark, (n - 0.5) * 0.16 + 0.03);
    if (kind === 'stripes') {
      const w = Math.sin(x * 1.25 + Math.sin(z * 0.55 + y * 0.3) * 1.1);
      return w > 0.52 ? dark : under(z, body);
    }
    if (kind === 'zebra') return Math.sin(x * 1.5 + z * 0.35 + Math.abs(y) * 0.2) > 0.05 ? dark : body;
    if (kind === 'spots') return noise3(x * 0.95, y * 0.95, z * 0.95) > 0.67 ? dark : under(z, body);
    if (kind === 'rosettes') {
      const s = noise3(x * 0.62 + 9, y * 0.62 + 9, z * 0.62 + 9);
      return s > 0.62 && s < 0.76 ? dark : s >= 0.76 ? mix(base, dark, 0.35) : under(z, body);
    }
    if (kind === 'patches') {
      const s = noise3(x * 0.42 + 5, y * 0.42 + 5, z * 0.42 + 5);
      return Math.abs(s - 0.5) < 0.055 ? belly : z < q.leg * 0.6 ? belly : dark;
    }
    if (kind === 'saddle') return z > q.leg + q.H * 0.55 && x < q.L * 0.45 ? mix(dark, body, 0.12) : under(z, body);
    if (kind === 'panda') return Math.abs(x - q.L * 0.26) < q.L * 0.13 ? dark : body;
    if (kind === 'mottle') return n > 0.6 ? mix(base, dark, 0.5) : under(z, body);
    if (kind === 'bands') return x < -q.L * 0.18 && Math.sin(x * 2) > 0 ? dark : under(z, body);
    return under(z, body);
  };
}

function quadruped(q: Quad, pose: Pose, frame: number): Model {
  const m = new Model();
  const coat = coatPaint(q);
  const dark = flat(q.dark ?? '#2a2018');
  const sock = q.sock ? flat(q.sock) : coat;
  const lying = pose === 'sleep';
  const leg = lying ? q.H * 0.05 : q.leg;
  const slope = q.slope ?? 0;
  const cz = leg + q.H * 0.5;
  // Paint is written for the standing animal, so shift it when the body is lowered
  const drop = q.leg - leg;
  const skin: Paint = drop ? (x, y, z) => coat(x, y, z + drop) : coat;

  const heavy = q.H > q.L * 0.62;
  m.ball([0, 0, cz], [q.L * 0.4, q.W * 0.5, q.H * 0.48], skin);
  m.ball([q.L * 0.25, 0, cz + q.H * 0.05 + slope * 0.5], [q.L * 0.25, q.W * 0.5, q.H * (heavy ? 0.52 : 0.54)], skin);
  m.ball([-q.L * 0.27, 0, cz + q.H * 0.02 - slope * 0.5], [q.L * 0.25, q.W * 0.5, q.H * 0.5], skin);
  if (q.hump) for (const hx of q.twoHumps ? [0.2, -0.2] : [q.horn === 'buffalo' ? 0.2 : 0]) m.ball([q.L * hx, 0, cz + q.H * 0.5], [q.L * (q.twoHumps ? 0.12 : 0.17), q.W * 0.28, q.hump], skin);

  const phase = (frame / WALK_FRAMES) * Math.PI * 2;
  for (const [fx, side, off] of [[0.3, 1, 0], [0.3, -1, Math.PI], [-0.31, 1, Math.PI], [-0.31, -1, 0]] as const) {
    const hx = q.L * fx;
    const hy = side * q.W * 0.29;
    const top = cz - q.H * 0.12 + (fx > 0 ? slope * 0.4 : -slope * 0.4);
    if (lying) {
      m.limb([hx, hy * 1.2, q.lr], [hx + q.L * 0.2, hy * 1.35, q.lr], q.lr * 1.15, q.lr * 0.9, sock);
      continue;
    }
    const swing = frame < 0 ? 0 : Math.sin(phase + off);
    const lift = frame < 0 ? 0 : Math.max(0, Math.cos(phase + off)) * q.leg * 0.16;
    const footX = hx + swing * q.leg * 0.34;
    const kneeX = hx + swing * q.leg * 0.2 + (fx > 0 ? 0.6 : -1) * q.lr * 0.4;
    m.limb([hx, hy, top], [kneeX, hy, q.leg * 0.5 + lift], q.lr * 1.55, q.lr, skin);
    m.limb([kneeX, hy, q.leg * 0.5 + lift], [footX, hy, q.lr * 0.75 + lift], q.lr, q.lr * 0.9, sock);
    m.ball([footX + q.lr * 0.35, hy, q.lr * 0.55 + lift], [q.lr * 1.15, q.lr, q.lr * 0.62], q.sock ? sock : dark);
  }

  // Neck and head
  const na = ((pose === 'graze' ? -52 : lying ? Math.min(q.na, 8) : q.na) * Math.PI) / 180;
  const nb: Vec3 = [q.L * 0.4, 0, cz + q.H * 0.16 + slope * 0.5];
  const hc: Vec3 = [nb[0] + Math.cos(na) * q.neck, 0, Math.max(q.head * 0.9, nb[2] + Math.sin(na) * q.neck)];
  m.limb(nb, hc, q.nr * 1.25, q.nr * 0.85, skin);
  const faceC = q.coat === 'panda' ? flat(q.c) : skin;
  m.ball(hc, [q.head * 1.1, q.head * 0.92, q.head], faceC);
  const down = pose === 'graze' ? -0.8 : -0.32;
  const sr = q.sr ?? q.head * 0.6;
  const nose: Vec3 = [hc[0] + q.head * 0.55 + Math.cos(down) * q.snout, 0, hc[2] - q.head * 0.12 + Math.sin(down) * q.snout];
  if (q.snout > 0) {
    m.limb([hc[0] + q.head * 0.4, 0, hc[2] - q.head * 0.12], nose, sr * 1.15, sr * 0.85, q.muzzle ? flat(q.muzzle) : faceC);
    if (!q.trunk) m.ball([nose[0] + sr * 0.6, 0, nose[2] + sr * 0.3], sr * 0.42, dark);
  }
  m.pair((s) => m.ball([hc[0] + q.head * 0.68, s * q.head * 0.62, hc[2] + q.head * 0.32], Math.max(0.6, q.head * 0.17), EYE));
  if (q.coat === 'panda') m.pair((s) => m.ball([hc[0] + q.head * 0.66, s * q.head * 0.5, hc[2] + q.head * 0.2], q.head * 0.32, dark));

  const ear = q.ear ?? 'round';
  const earC = q.coat === 'panda' ? dark : skin;
  m.pair((s) => {
    const e: Vec3 = [hc[0] - q.head * 0.3, s * q.head * 0.72, hc[2] + q.head * 0.72];
    if (ear === 'round') m.ball(e, [q.head * 0.2, q.head * 0.34, q.head * 0.36], earC);
    else if (ear === 'small') m.ball(e, q.head * 0.2, earC);
    else if (ear === 'point') m.limb(e, [e[0], e[1] * 1.1, e[2] + q.head * 0.65], q.head * 0.3, q.head * 0.08, earC);
    else if (ear === 'long') m.limb(e, [e[0] - q.head * 0.5, e[1] + s * q.head * 0.8, e[2] + q.head * 0.6], q.head * 0.24, q.head * 0.12, earC);
    else if (ear === 'fan') m.ball([hc[0] - q.head * 0.55, s * q.head * 1.35, hc[2] - q.head * 0.1], [q.head * 0.28, q.head * 0.8, q.head * 0.95], earC, 0, s * 0.5);
  });

  if (q.mane) {
    const mc = flat(q.maneC ?? q.dark ?? '#4a3018');
    if (q.mane === 'lion') {
      for (let i = 0; i < 11; i++) {
        const a = (i / 11) * Math.PI * 2;
        m.ball([hc[0] - q.head * 0.45, Math.sin(a) * q.head * 1.05, hc[2] + Math.cos(a) * q.head * 1.05], q.head * 0.62, mc);
      }
      m.ball([hc[0] - q.head * 1.1, 0, hc[2] - q.head * 0.7], [q.head, q.head * 1.15, q.head * 1.3], mc);
    } else if (q.mane === 'crest') {
      for (let i = 0; i <= 7; i++) {
        const t = i / 7;
        m.ball([nb[0] + (hc[0] - nb[0]) * t - q.nr * 0.6, 0, nb[2] + (hc[2] - nb[2]) * t + q.nr * 0.95], q.nr * 0.42, mc);
      }
    } else {
      m.ball([q.L * 0.3, 0, cz], [q.L * 0.26, q.W * 0.58, q.H * 0.62], mc);
      m.ball([hc[0] - q.head * 0.4, 0, hc[2] + q.head * 0.1], [q.head, q.head * 1.1, q.head * 1.1], mc);
    }
  }

  const hornC = flat(q.hornC ?? '#d9cfae');
  const horn = q.horn ?? 'none';
  const h = q.head;
  const top: Vec3 = [hc[0] - h * 0.1, 0, hc[2] + h * 0.8];
  if (horn === 'straight' || horn === 'sweep' || horn === 'spiral') {
    m.pair((s) => {
      const len = h * (horn === 'straight' ? 3 : 2.3);
      const pts: Vec3[] = [];
      for (let i = 0; i <= 6; i++) {
        const t = i / 6;
        const w = horn === 'spiral' ? Math.sin(t * Math.PI * 3) * h * 0.28 : 0;
        const back = horn === 'sweep' ? t * t * len * 0.75 : t * len * 0.35;
        pts.push([top[0] - back, s * (h * 0.38 + t * h * 0.35 + w), top[2] + Math.sin(t * 1.7) * len * 0.72]);
      }
      m.tube(pts, [0.3, 0.27, 0.24, 0.2, 0.16, 0.12, 0.08].map((r) => Math.max(0.5, r * h)), hornC);
    });
  } else if (horn === 'curl') {
    m.pair((s) => {
      const pts: Vec3[] = [];
      for (let i = 0; i <= 8; i++) {
        const a = -0.4 + (i / 8) * 4.6;
        pts.push([top[0] - h * 0.75 + Math.cos(a) * h * 0.9, s * (h * 0.65 + i * h * 0.09), hc[2] + h * 0.25 + Math.sin(a) * h * 0.95]);
      }
      m.tube(pts, pts.map((_, i) => h * (0.4 - i * 0.034)), hornC);
    });
  } else if (horn === 'buffalo') {
    m.pair((s) => m.tube([[top[0], s * h * 0.2, top[2]], [top[0], s * h * 1.25, top[2] - h * 0.4], [top[0], s * h * 1.75, top[2] + h * 0.35], [top[0] + h * 0.1, s * h * 1.5, top[2] + h * 0.95]], [h * 0.34, h * 0.3, h * 0.2, h * 0.1], hornC));
  } else if (horn === 'antler' || horn === 'palm') {
    m.pair((s) => {
      const a: Vec3 = [top[0], s * h * 0.4, top[2]];
      const b: Vec3 = [top[0] - h * 0.6, s * h * 1.5, top[2] + h * 1.3];
      const c: Vec3 = [top[0] + h * 0.1, s * h * 1.7, top[2] + h * 2.6];
      m.tube([a, b, c], [h * 0.2, h * 0.17, h * 0.1], hornC);
      if (horn === 'palm') m.ball([b[0], b[1] + s * h * 0.6, b[2] + h * 0.55], [h * 0.95, h * 0.75, h * 0.22], hornC, 0.3);
      m.limb(b, [b[0] + h * 1.1, b[1], b[2] + h * 0.7], h * 0.14, h * 0.08, hornC);
      m.limb(a, [a[0] + h * 0.95, a[1] + s * h * 0.2, a[2] + h * 0.6], h * 0.14, h * 0.08, hornC);
    });
  } else if (horn === 'giraffe') {
    m.pair((s) => m.limb([top[0], s * h * 0.35, top[2]], [top[0] - h * 0.2, s * h * 0.42, top[2] + h * 0.7], h * 0.14, h * 0.2, dark));
  } else if (horn === 'uni') {
    m.limb([hc[0] + h * 0.55, 0, hc[2] + h * 0.7], [hc[0] + h * 1.5, 0, hc[2] + h * 2.9], h * 0.26, h * 0.06, hornC);
  }
  if (horn === 'nose' || horn === 'nose2' || horn === 'three' || horn === 'spikes') {
    m.limb([nose[0] - sr * 0.1, 0, nose[2] + sr * 0.7], [nose[0] + h * 0.45, 0, nose[2] + sr + h * (horn === 'three' ? 0.6 : 1.4)], h * 0.3, h * 0.07, hornC);
    if (horn === 'nose2') m.limb([nose[0] - h * 0.65, 0, nose[2] + sr], [nose[0] - h * 0.5, 0, nose[2] + sr + h * 0.75], h * 0.24, h * 0.07, hornC);
    if (horn === 'three') m.pair((s) => m.limb([hc[0] + h * 0.3, s * h * 0.55, hc[2] + h * 0.6], [hc[0] + h * 2, s * h * 0.85, hc[2] + h * 1.7], h * 0.24, h * 0.07, hornC));
  }
  if (q.frill) {
    m.ball([hc[0] - h * 0.55, 0, hc[2] + h * 0.75], [h * 0.3, h * 1.6, h * 1.45], flat(q.frill), 0.5);
    if (horn === 'spikes') for (let i = -3; i <= 3; i++) {
      const a = i * 0.42;
      m.limb([hc[0] - h * 0.9, Math.sin(a) * h * 1.45, hc[2] + h * 0.8 + Math.cos(a) * h * 1.2], [hc[0] - h * 1.5, Math.sin(a) * h * 2.3, hc[2] + h + Math.cos(a) * h * 2.1], h * 0.2, h * 0.06, hornC);
    }
  }

  if (q.pipe) m.tube([[hc[0] + h * 0.5, 0, hc[2] + h * 0.6], [hc[0] - h * 0.7, 0, hc[2] + h * 1.5], [hc[0] - h * 2.3, 0, hc[2] + h * 2]], [h * 0.42, h * 0.36, h * 0.2], flat(q.pipe));
  if (q.spines) {
    for (let i = 0; i <= 15; i++) {
      const t = i / 15;
      const onNeck = t > 0.4;
      const u = onNeck ? (t - 0.4) / 0.6 : t / 0.4;
      const at: Vec3 = onNeck ? [nb[0] + (hc[0] - nb[0]) * u * 0.9, 0, nb[2] + (hc[2] - nb[2]) * u * 0.9 + q.nr] : [-q.L * 0.35 + u * q.L * 0.75, 0, cz + q.H * 0.48];
      const len = q.H * (onNeck ? 0.55 - u * 0.35 : 0.2 + u * 0.3);
      m.limb(at, [at[0] - len * 0.3, 0, at[2] + len], 1.3, 0.6, flat(i % 2 ? q.spines : q.c));
    }
  }
  if (q.quills) for (let i = 0; i < 70; i++) {
    const a = ((i * 0.618034) % 1) * Math.PI - Math.PI / 2;
    const u = i / 70 - 0.5;
    const from: Vec3 = [u * q.L * 0.7 - q.L * 0.08, Math.sin(a) * q.W * 0.45, cz + Math.cos(a) * q.H * 0.42];
    m.limb(from, [from[0] - q.H * 0.55, from[1] * 1.5, from[2] + q.H * 0.34 * Math.cos(a) + 0.6], 0.5, 0.4, flat(i % 3 ? q.quills : '#2a2119'));
  }
  if (q.trunk) {
    const sway = frame < 0 ? 0 : Math.sin(phase) * h * 0.2;
    const low = pose === 'graze' || lying;
    m.tube([[hc[0] + h * 0.7, 0, hc[2] - h * 0.1], [hc[0] + h * 1.25, 0, hc[2] - h], [hc[0] + h * 1.2 + sway, 0, Math.max(1.5, hc[2] - h * 2.2)], [hc[0] + h * (low ? 1.9 : 1.6) + sway, 0, Math.max(1.2, hc[2] - h * 2.9)]], [h * 0.42, h * 0.32, h * 0.23, h * 0.17], skin);
  }
  if (q.tusk) m.pair((s) => m.tube([[hc[0] + h * 0.7, s * h * 0.42, hc[2] - h * 0.5], [hc[0] + h * 1.3, s * h * 0.55, hc[2] - h * 0.5 - q.tusk! * 0.35], [hc[0] + h * 1.2 + q.tusk! * 0.8, s * h * 0.5, hc[2] - h * 0.5]], [h * 0.15, h * 0.13, h * 0.06], flat('#f4ecd2')));

  // Tail
  const tb: Vec3 = [-q.L * 0.48, 0, cz + q.H * 0.2 - slope * 0.5];
  const tl = q.tl ?? q.L * 0.4;
  const wag = frame < 0 ? 0 : Math.sin(phase) * tl * 0.12;
  const tail = q.tail ?? 'thin';
  if (tail === 'heavy' || tail === 'club' || tail === 'thagomizer') {
    const tip: Vec3 = [tb[0] - tl, wag, Math.max(1.5, tb[2] - q.H * (tail === 'club' ? 0.5 : 0.15))];
    m.tube([[tb[0] + q.L * 0.12, 0, cz], [tb[0] - tl * 0.45, wag * 0.4, tb[2] - q.H * 0.16], tip], [q.H * 0.34, q.H * 0.17, Math.max(0.8, q.H * 0.05)], skin);
    if (tail === 'club') m.ball(tip, [q.H * 0.24, q.H * 0.26, q.H * 0.17], dark);
    if (tail === 'thagomizer') m.pair((s) => { m.limb([tip[0] + 3, tip[1], tip[2]], [tip[0] - 1, tip[1] + s * 5, tip[2] + 5], 0.9, 0.4, hornC); m.limb([tip[0], tip[1], tip[2]], [tip[0] - 5, tip[1] + s * 4, tip[2] + 4], 0.9, 0.4, hornC); });
  } else if (tail === 'paddle') {
    m.ball([tb[0] - tl * 0.5, wag * 0.4, Math.max(1.6, tb[2] - q.H * 0.45)], [tl * 0.55, q.W * 0.34, 1.1], dark);
  } else if (tail === 'stub') {
    m.ball([tb[0], 0, tb[2]], q.H * 0.13, skin);
  } else if (tail === 'horse') {
    m.tube([tb, [tb[0] - tl * 0.35, wag, tb[2] - tl * 0.3], [tb[0] - tl * 0.35, wag, tb[2] - tl]], [q.lr * 0.8, q.lr * 1.1, q.lr * 0.6], flat(q.maneC ?? q.dark ?? '#2a2018'));
  } else if (tail === 'bushy') {
    m.tube([tb, [tb[0] - tl * 0.55, wag, tb[2] - tl * 0.35], [tb[0] - tl, wag * 1.6, tb[2] - tl * 0.5]], [q.lr * 0.8, q.lr * 1.5, q.lr * 0.6], skin);
  } else {
    m.tube([tb, [tb[0] - tl * 0.45, wag, tb[2] - tl * 0.5], [tb[0] - tl * 0.75, wag * 1.8, Math.max(1.2, tb[2] - tl * 0.75)]], [q.lr * 0.62, q.lr * 0.5, q.lr * 0.42], skin);
    if (tail === 'tuft') m.ball([tb[0] - tl * 0.78, wag * 1.8, Math.max(1.2, tb[2] - tl * 0.8)], q.lr * 0.85, dark);
  }

  if (q.plates === 'stego') for (let i = 0; i < 9; i++) {
    const t = i / 8;
    const size = Math.sin(0.35 + t * 2.4) * q.H * 0.36;
    m.ball([q.L * 0.45 - t * q.L * 1.15, (i % 2 ? 1 : -1) * q.W * 0.08, cz + q.H * (0.5 - Math.max(0, t - 0.6) * 0.8) + size * 0.6], [size * 0.75, 0.9, size], flat(q.hornC ?? '#c2703a'));
  }
  if (q.plates === 'armour') for (let i = 0; i < 6; i++) for (let j = -2; j <= 2; j++) {
    m.ball([q.L * 0.38 - i * q.L * 0.155, j * q.W * 0.21, cz + q.H * (0.5 - Math.abs(j) * 0.1)], q.H * 0.1, hornC);
  }
  return m;
}

// ---------------------------------------------------------------------------------------------

interface Theropod { size: number; c: string; belly: string; dark: string; coat?: Coat; feather?: string; sail?: string; ears?: boolean; beak?: string; jaw?: number; arm?: number; neck?: number;
  /** Bony dome; twin head crests; brow horns; claws (length); thick back hump. */
  dome?: string; crests?: string; brow?: string; claws?: number; hump?: string;
}

/** Two-legged bodies balanced by a heavy tail: hunting dinosaurs, ostrich mimics and kangaroos. */
function theropod(t: Theropod, pose: Pose, frame: number): Model {
  const m = new Model();
  const s = t.size;
  let coat = coatPaint({ L: s, H: s * 0.4, W: 1, leg: s * 0.55, lr: 1, neck: 1, na: 0, nr: 1, head: 1, snout: 0, c: t.c, belly: t.belly, dark: t.dark, coat: t.coat });
  const rest = pose === 'sleep';
  const standing = coat;
  if (rest) coat = (x, y, zz) => standing(x, y, zz + s * 0.42);
  const z = rest ? s * 0.24 : s * 0.66;
  const phase = (frame / WALK_FRAMES) * Math.PI * 2;
  const upright = t.ears ? 0.75 : 0.12;
  const hip: Vec3 = [0, 0, z];
  const chest: Vec3 = [s * 0.36 * Math.cos(upright), 0, z + s * 0.36 * Math.sin(upright)];
  m.limb(hip, chest, s * 0.2, s * 0.155, coat);
  const wag = frame < 0 ? 0 : Math.sin(phase) * s * 0.08;
  m.tube([hip, [-s * 0.4, wag * 0.5, z - s * (t.ears ? 0.3 : 0.02)], [-s * 0.9, wag, t.ears || rest ? s * 0.06 : z + s * 0.02]], [s * 0.18, s * 0.09, s * 0.025], coat);
  const nk = t.neck ?? 0.3;
  const low = pose === 'graze' || rest;
  const head: Vec3 = [chest[0] + s * (low ? 0.4 : 0.16), 0, Math.max(s * 0.1, chest[2] + s * (low ? -0.32 : nk))];
  // Lowered heads would otherwise pick up belly colour
  const headCoat: Paint = low ? (x, y, zz) => coat(x, y, zz + s * 0.8) : coat;
  m.limb(chest, head, s * 0.115, s * 0.075, headCoat);
  const jaw = t.jaw ?? 0.24;
  m.ball(head, [s * 0.12, s * 0.085, s * 0.095], headCoat);
  m.limb([head[0] + s * 0.05, 0, head[2]], [head[0] + s * jaw, 0, head[2] - s * 0.045], s * 0.08, s * 0.048, t.beak ? flat(t.beak) : headCoat);
  if (!t.beak && !t.ears) for (let i = 0; i < 4; i++) m.pair((e) => m.ball([head[0] + s * (0.1 + i * (jaw - 0.1) / 4), e * s * 0.058, head[2] - s * 0.055], Math.max(0.5, s * 0.014), flat('#f3ecd6')));
  m.pair((e) => m.ball([head[0] + s * 0.06, e * s * 0.07, head[2] + s * 0.045], Math.max(0.6, s * 0.02), EYE));
  if (t.ears) m.pair((e) => m.limb([head[0] - s * 0.05, e * s * 0.05, head[2] + s * 0.07], [head[0] - s * 0.1, e * s * 0.1, head[2] + s * 0.27], s * 0.045, s * 0.02, coat));
  if (t.dome) { m.ball([head[0] - s * 0.01, 0, head[2] + s * 0.09], [s * 0.1, s * 0.085, s * 0.085], flat(t.dome)); for (let i = 0; i < 7; i++) m.ball([head[0] - s * 0.06, Math.sin(i - 3) * s * 0.08, head[2] + s * (0.03 + Math.cos(i - 3) * 0.02)], s * 0.018, flat('#e9dcb8')); }
  if (t.crests) m.pair((e) => { for (let i = 0; i < 6; i++) m.ball([head[0] + s * (0.16 - i * 0.045), e * s * 0.045, head[2] + s * (0.09 + Math.sin((i / 5) * Math.PI) * 0.05)], [s * 0.035, s * 0.014, s * 0.06], flat(t.crests!)); });
  if (t.brow) m.pair((e) => m.limb([head[0] + s * 0.03, e * s * 0.06, head[2] + s * 0.07], [head[0] + s * 0.02, e * s * 0.13, head[2] + s * 0.17], s * 0.032, s * 0.01, flat(t.brow!)));
  if (t.hump) for (let i = 0; i < 9; i++) { const u = i / 8; const hg = Math.sin(u * Math.PI) * s * 0.18; m.ball([s * 0.34 - u * s * 0.62, 0, z + s * 0.12 + hg * 0.5], [s * 0.08, s * 0.09, s * 0.06 + hg * 0.6], flat(t.hump)); }
  m.pair((e) => {
    const off = e > 0 ? 0 : Math.PI;
    const hop = t.ears ? Math.sin(phase) : Math.sin(phase + off);
    const sw = frame < 0 || rest ? 0 : hop;
    const lift = frame < 0 || rest ? 0 : Math.max(0, Math.cos(t.ears ? phase : phase + off)) * s * 0.08;
    const y = e * s * 0.13;
    const foot: Vec3 = [sw * s * 0.24, y, s * 0.03 + lift];
    m.limb([0, y, z - s * 0.04], [s * 0.14 + sw * s * 0.1, y, z * 0.55 + lift], s * 0.115, s * 0.07, coat);
    m.limb([s * 0.14 + sw * s * 0.1, y, z * 0.55 + lift], [foot[0] - s * 0.06, y, z * 0.2 + lift], s * 0.055, s * 0.038, coat);
    m.limb([foot[0] - s * 0.06, y, z * 0.2 + lift], [foot[0], y, foot[2]], s * 0.035, s * 0.035, coat);
    m.ball([foot[0] + s * 0.06, y, foot[2]], [s * (t.ears ? 0.16 : 0.1), s * 0.05, s * 0.03], coat);
    const arm = t.arm ?? 0.16;
    m.limb([chest[0] + s * 0.03, e * s * 0.12, chest[2] - s * 0.05], [chest[0] + s * 0.13, e * s * 0.13, chest[2] - s * arm], s * 0.035, s * 0.02, coat);
    if (t.claws) for (let i = -1; i <= 1; i++) m.tube([[chest[0] + s * 0.13, e * s * 0.13, chest[2] - s * arm], [chest[0] + s * (0.16 + t.claws * 0.5), e * s * (0.13 + i * 0.03), chest[2] - s * (arm + t.claws * 0.35)], [chest[0] + s * (0.14 + t.claws * 0.55), e * s * (0.13 + i * 0.04), chest[2] - s * (arm + t.claws)]], [s * 0.016, s * 0.013, s * 0.006], flat('#3a3128'));
    if (t.feather) m.ball([chest[0] - s * 0.06, e * s * 0.15, chest[2] - s * 0.05], [s * 0.2, s * 0.035, s * 0.09], flat(t.feather), 0.2);
  });
  if (t.feather) m.ball([-s * 0.86, wag, z + s * 0.05], [s * 0.17, s * 0.1, s * 0.03], flat(t.feather));
  if (t.sail) for (let i = 0; i < 10; i++) {
    const u = i / 9;
    const hgt = Math.sin(u * Math.PI) * s * 0.36 + s * 0.05;
    m.ball([s * 0.38 - u * s * 0.72, 0, z + s * 0.12 + hgt * 0.5], [s * 0.055, s * 0.02, hgt * 0.62], flat(i % 2 ? t.sail : t.c));
  }
  return m;
}

interface Bird { leg: number; body: number; neck: number; c: string; wing: string; beak: string; legC: string; headC?: string; curve?: boolean }

function bird(b: Bird, pose: Pose, frame: number): Model {
  const m = new Model();
  const c = flat(b.c);
  const phase = (frame / WALK_FRAMES) * Math.PI * 2;
  const z = (pose === 'sleep' ? 0 : b.leg) + b.body * 0.7;
  m.ball([0, 0, z], [b.body, b.body * 0.68, b.body * 0.7], c, 0.12);
  m.ball([-b.body * 0.75, 0, z + b.body * 0.1], [b.body * 0.6, b.body * 0.45, b.body * 0.32], flat(b.wing), 0.25);
  m.pair((s) => m.ball([-b.body * 0.15, s * b.body * 0.52, z + b.body * 0.1], [b.body * 0.8, b.body * 0.22, b.body * 0.46], flat(b.wing), 0.1));
  if (pose !== 'sleep') m.pair((s) => {
    const sw = frame < 0 ? 0 : Math.sin(phase + (s > 0 ? 0 : Math.PI));
    const y = s * b.body * 0.26;
    m.tube([[0, y, z - b.body * 0.4], [sw * b.leg * 0.12 - 0.6, y, b.leg * 0.5], [sw * b.leg * 0.3, y, 0.8]], [1.1, 0.75, 0.75], flat(b.legC));
    m.ball([sw * b.leg * 0.3 + 1, y, 0.6], [1.8, 1.1, 0.5], flat(b.legC));
  });
  const low = pose !== 'walk';
  const nb: Vec3 = [b.body * 0.75, 0, z + b.body * 0.25];
  const hd: Vec3 = low ? [nb[0] + b.neck * 0.55, 0, Math.max(2, nb[2] - b.neck * 0.7)] : [nb[0] + b.neck * 0.22, 0, nb[2] + b.neck];
  const mid: Vec3 = b.curve && !low ? [nb[0] + b.neck * 0.42, 0, nb[2] + b.neck * 0.38] : [(nb[0] + hd[0]) / 2, 0, (nb[2] + hd[2]) / 2];
  const hc = flat(b.headC ?? b.c);
  m.tube([nb, mid, hd], [b.body * 0.3, b.body * 0.17, b.body * 0.17], hc);
  m.ball(hd, b.body * 0.3, hc);
  m.limb([hd[0] + b.body * 0.2, 0, hd[2]], [hd[0] + b.body * 0.62, 0, hd[2] - b.body * (b.curve ? 0.34 : 0.08)], b.body * 0.14, b.body * 0.07, flat(b.beak));
  m.pair((s) => m.ball([hd[0] + b.body * 0.12, s * b.body * 0.23, hd[2] + b.body * 0.07], 0.65, EYE));
  return m;
}

function penguin(pose: Pose, frame: number): Model {
  const m = new Model();
  const back: Paint = (x, _y, z) => (x > 1.6 && z < 17 ? rgb('#f3f1e6') : rgb('#23282f'));
  const w = frame < 0 ? 0 : Math.sin((frame / WALK_FRAMES) * Math.PI * 2);
  if (pose === 'sleep') return m.ball([0, 0, 4.5], [10, 4.8, 4.6], (_x, _y, z) => rgb(z < 3 ? '#f3f1e6' : '#23282f')).ball([10, 0, 5.5], 3.2, flat('#23282f'));
  m.ball([0, w * 0.6, 9.5], [5.2, 5.4, 8.6], back);
  m.ball([0.6, w, 19], [3.6, 3.3, 3.5], flat('#1c2026'));
  m.pair((s) => m.ball([0.4, w + s * 2.7, 18], [1.6, 1, 2], flat('#f0b43a')));
  m.limb([3.2, w, 19], [6.6, w, 18.4], 0.9, 0.5, flat('#d8783a'));
  m.pair((s) => { m.ball([-0.5, s * 5.8 + w * 0.6, 10], [1.8, 0.9, 5.4], flat('#23282f')); m.ball([1.8 + s * w * 1.6, s * 2.4, 0.8], [2.6, 1.7, 0.8], flat('#c9853a')); m.ball([2.6, w + s * 1.9, 20.2], 0.55, flat('#f7f7f0')); });
  return m;
}

interface Ape { s: number; c: string; face: string; chest?: string; upright?: boolean; long?: boolean }

function ape(a: Ape, pose: Pose, frame: number): Model {
  const m = new Model();
  const s = a.s;
  const c = coatPaint({ L: s, H: s, W: s, leg: 0, lr: 1, neck: 0, na: 0, nr: 1, head: 1, snout: 0, c: a.c, dark: '#120e0b' });
  const face = flat(a.face);
  const ph = frame < 0 ? 0 : Math.sin((frame / WALK_FRAMES) * Math.PI * 2);
  const sit = pose !== 'walk';
  if (a.upright) {
    const z = sit ? s * 0.35 : s * 0.75;
    m.ball([0, 0, z + s * 0.28], [s * 0.27, s * 0.36, s * 0.42], c);
    m.pair((e) => {
      m.limb([0, e * s * 0.16, z], [ph * e * s * 0.2 + (sit ? s * 0.4 : 0), e * s * 0.18, s * 0.08], s * 0.16, s * 0.11, c);
      m.ball([ph * e * s * 0.2 + s * (sit ? 0.45 : 0.08), e * s * 0.18, s * 0.06], [s * 0.17, s * 0.1, s * 0.06], c);
      m.tube([[0, e * s * 0.33, z + s * 0.5], [0, e * s * 0.46, z + s * 0.12], [s * 0.1 - ph * e * s * 0.18, e * s * 0.42, z - s * 0.18]], [s * 0.13, s * 0.11, s * 0.09], c);
    });
    const h: Vec3 = [s * 0.08, 0, z + s * 0.82];
    m.ball(h, [s * 0.18, s * 0.17, s * 0.21], c);
    m.ball([h[0] + s * 0.11, 0, h[2] - s * 0.02], [s * 0.1, s * 0.12, s * 0.13], face);
    m.pair((e) => m.ball([h[0] + s * 0.2, e * s * 0.055, h[2] + s * 0.03], Math.max(0.6, s * 0.025), EYE));
    return m;
  }
  const sh: Vec3 = sit ? [s * 0.08, 0, s * 0.62] : [s * 0.3, 0, s * 0.62];
  const hip: Vec3 = sit ? [-s * 0.08, 0, s * 0.22] : [-s * 0.3, 0, s * 0.42];
  m.limb(hip, sh, s * 0.23, s * 0.27, c);
  if (a.chest) m.ball([hip[0], 0, hip[2] + s * 0.19], [s * 0.26, s * 0.2, s * 0.09], flat(a.chest));
  m.pair((e) => {
    m.tube([[sh[0], e * s * 0.25, sh[2]], [sh[0] + s * 0.08 + ph * e * s * 0.08, e * s * 0.33, s * 0.32], [sh[0] + s * 0.12 + ph * e * s * 0.2, e * s * 0.29, s * 0.06]], [s * 0.13, s * 0.105, s * 0.08], c);
    m.tube([[hip[0], e * s * 0.16, hip[2]], [hip[0] + s * 0.16 - ph * e * s * 0.08, e * s * 0.22, s * 0.22], [hip[0] + s * (sit ? 0.28 : 0.04) - ph * e * s * 0.16, e * s * 0.2, s * 0.05]], [s * 0.14, s * 0.1, s * 0.07], c);
    if (a.long) m.ball([sh[0], e * s * 0.3, sh[2] - s * 0.1], [s * 0.12, s * 0.1, s * 0.24], c);
  });
  const h: Vec3 = [sh[0] + s * (sit ? 0.12 : 0.24), 0, sh[2] + s * 0.26];
  m.ball(h, [s * 0.17, s * 0.16, s * 0.19], c);
  m.ball([h[0] + s * 0.1, 0, h[2] - s * 0.045], [s * 0.11, s * 0.115, s * 0.115], face);
  m.pair((e) => { m.ball([h[0] + s * 0.17, e * s * 0.06, h[2] + s * 0.035], Math.max(0.55, s * 0.024), EYE); m.ball([h[0], e * s * 0.17, h[2]], s * 0.05, face); });
  return m;
}

// ---------------------------------------------------------------------------------------------

interface Swimmer {
  L: number; fat: number; c: string; belly: string; dark?: string; coat?: 'plain' | 'orca' | 'stripes' | 'spots' | 'mottle';
  fluke?: boolean; dorsal?: number; nose?: 'round' | 'beak' | 'point' | 'bill' | 'saw' | 'tusk' | 'hammer' | 'blunt' | 'bow'; fin?: number;
}

/** Fish, sharks and whales, floating with the waterline just below the belly. */
function swimmer(f: Swimmer, frame: number): Model {
  const m = new Model();
  const a = rgb(f.c);
  const b = rgb(f.belly);
  const d = rgb(f.dark ?? '#1a2027');
  const z0 = f.L * f.fat * 0.62;
  const skin: Paint = (x, y, z) => {
    const u = x / f.L;
    if (z < z0 - f.L * f.fat * 0.16) return b;
    if (f.coat === 'orca') {
      const eye = Math.hypot((u - 0.3) * 1.2, (z - z0 - f.L * 0.03) / f.L) < 0.07 && Math.abs(y) > f.L * 0.05;
      return eye ? b : a;
    }
    if (f.coat === 'stripes' && Math.sin(x * 1.15) > 0.45) return d;
    if (f.coat === 'spots' && noise3(x * 0.8, y * 0.8, z * 0.8) > 0.68) return b;
    if (f.coat === 'mottle' && noise3(x * 0.5, y * 0.5, z * 0.5) > 0.6) return mix(a, d, 0.45);
    return a;
  };
  const ph = frame < 0 ? 0 : (frame / WALK_FRAMES) * Math.PI * 2;
  const N = 30;
  const at = (t: number): Vec3 => {
    const w = Math.sin(ph - t * 3) * t * t * f.L * 0.09;
    return [f.L * (0.42 - t * 0.86), f.fluke ? 0 : w, z0 + (f.fluke ? w : 0)];
  };
  for (let i = 0; i <= N; i++) {
    const t = i / N;
    const blunt = f.nose === 'blunt' ? 0.82 : f.nose === 'bow' ? 0.7 : 0.42;
    const r = f.L * f.fat * 0.5 * (t < 0.3 ? blunt + (1 - blunt) * Math.sin((t / 0.3) * Math.PI * 0.5) : Math.pow(Math.cos(((t - 0.3) / 0.7) * Math.PI * 0.5), 0.85) * 0.9 + 0.1);
    m.ball(at(t), [f.L * 0.07, r * 0.92, r], skin);
  }
  const tip = at(1);
  const back = flat(f.c);
  if (f.fluke) m.pair((s) => m.ball([tip[0] - f.L * 0.05, s * f.L * 0.1, tip[2]], [f.L * 0.055, f.L * 0.12, f.L * 0.014], back, 0, s * 0.5));
  else {
    m.limb(tip, [tip[0] - f.L * 0.13, tip[1], tip[2] + f.L * 0.16], f.L * 0.035, f.L * 0.01, back);
    m.limb(tip, [tip[0] - f.L * 0.1, tip[1], tip[2] - f.L * 0.11], f.L * 0.032, f.L * 0.01, back);
  }
  const top = f.L * f.fat * 0.45;
  if (f.dorsal) m.tube([[f.L * 0.06, 0, z0 + top * 0.8], [-f.L * 0.01, 0, z0 + top + f.L * f.dorsal * 0.55], [-f.L * 0.08, 0, z0 + top + f.L * f.dorsal]], [f.L * 0.045, f.L * 0.032, f.L * 0.01], back);
  const fin = f.fin ?? 0.18;
  m.pair((s) => m.limb([f.L * 0.16, s * f.L * f.fat * 0.4, z0 - top * 0.4], [f.L * 0.03, s * (f.L * f.fat * 0.4 + f.L * fin), z0 - top * 0.75], f.L * 0.042, f.L * 0.014, back));
  const nx = f.L * 0.44;
  if (f.nose === 'beak') m.limb([nx, 0, z0 - top * 0.15], [nx + f.L * 0.1, 0, z0 - top * 0.3], f.L * 0.03, f.L * 0.022, back);
  if (f.nose === 'point') m.limb([nx, 0, z0], [nx + f.L * 0.07, 0, z0], f.L * f.fat * 0.17, f.L * 0.012, skin);
  if (f.nose === 'bill') m.limb([nx, 0, z0], [nx + f.L * 0.36, 0, z0 + 0.5], f.L * 0.03, f.L * 0.008, back);
  if (f.nose === 'tusk') m.limb([nx, 0, z0], [nx + f.L * 0.42, 0, z0 + 2], f.L * 0.015, f.L * 0.007, flat('#efe5c8'));
  if (f.nose === 'saw') { m.limb([nx, 0, z0], [nx + f.L * 0.28, 0, z0], f.L * 0.026, f.L * 0.018, back); for (let i = 1; i < 7; i++) m.pair((s) => m.ball([nx + f.L * 0.04 * i, s * f.L * 0.035, z0], f.L * 0.011, flat('#f0ead8'))); }
  if (f.nose === 'hammer') m.ball([nx, 0, z0], [f.L * 0.04, f.L * 0.16, f.L * 0.028], back);
  const ey = f.nose === 'hammer' ? f.L * 0.155 : f.L * f.fat * 0.33;
  m.pair((s) => m.ball([f.L * (f.nose === 'hammer' ? 0.46 : 0.33), s * ey, z0 + top * 0.12], Math.max(0.6, f.L * 0.014), EYE));
  return m;
}

interface Seal { L: number; c: string; belly: string; tusks?: boolean; trunk?: boolean; whisk?: boolean; paddle?: boolean; back?: boolean }

function seal(s: Seal, pose: Pose, frame: number): Model {
  const m = new Model();
  const p: Paint = (x, _y, z) => (z < s.L * 0.09 && x > -s.L * 0.3 ? rgb(s.belly) : mix(rgb(s.c), rgb('#1c1713'), noise3(x * 0.4 + 9, z * 0.4 + 9, 3) * 0.18));
  const w = frame < 0 ? 0 : Math.sin((frame / WALK_FRAMES) * Math.PI * 2);
  const up = pose === 'sleep' || s.paddle ? 0.06 : 0.3;
  const L = s.L;
  m.tube([[-L * 0.46, 0, L * 0.05], [-L * 0.2, w * 0.6, L * 0.14], [L * 0.12, 0, L * 0.19], [L * 0.3, 0, L * (0.17 + up * 0.55)], [L * 0.4, 0, L * (0.18 + up)]], [L * 0.05, L * 0.14, L * 0.18, L * 0.13, L * 0.095], p);
  const h: Vec3 = [L * 0.45, 0, L * (0.2 + up)];
  m.ball(h, [L * 0.11, L * 0.09, L * 0.09], p);
  m.ball([h[0] + L * 0.09, 0, h[2] - L * 0.025], [L * (s.trunk ? 0.09 : 0.06), L * 0.06, L * (s.trunk ? 0.075 : 0.045)], s.whisk || s.tusks ? flat(s.belly) : p);
  m.ball([h[0] + L * 0.145, 0, h[2]], L * 0.02, EYE);
  m.pair((e) => {
    m.ball([h[0] + L * 0.055, e * L * 0.065, h[2] + L * 0.035], Math.max(0.6, L * 0.016), EYE);
    m.ball([L * 0.16, e * L * 0.2, L * 0.05 + (e * w > 0 ? 0.8 : 0)], [L * 0.09, L * 0.1, L * 0.022], flat(s.c), 0, e * 0.7);
    if (s.tusks) m.limb([h[0] + L * 0.12, e * L * 0.03, h[2] - L * 0.05], [h[0] + L * 0.13, e * L * 0.04, h[2] - L * 0.2], L * 0.016, L * 0.009, flat('#f3ead0'));
    if (!s.paddle) m.ball([-L * 0.5, e * L * 0.05, L * 0.045], [L * 0.09, L * 0.035, L * 0.02], flat(s.c), 0, -e * 0.4);
  });
  if (s.paddle) m.ball([-L * 0.5, 0, L * 0.07 + w * 0.6], [L * 0.1, L * 0.11, L * 0.022], flat(s.c));
  return m;
}

function crawler(L: number, c: string, belly: string, pose: Pose, frame: number, jaw: number, ridge: boolean): Model {
  const m = new Model();
  const p = coatPaint({ L, H: L * 0.18, W: 1, leg: L * 0.03, lr: 1, neck: 0, na: 0, nr: 1, head: 1, snout: 0, c, belly, dark: '#1d2413', coat: 'mottle' });
  const ph = frame < 0 ? 0 : (frame / WALK_FRAMES) * Math.PI * 2;
  const y = (x: number) => (frame < 0 ? 0 : Math.sin(ph + x * 0.14) * L * 0.025);
  const z = pose === 'sleep' ? L * 0.06 : L * 0.095;
  const xs = [-0.62, -0.38, -0.18, 0, 0.18, 0.3];
  m.tube(xs.map((x) => [x * L, y(x * L), x < -0.3 ? L * 0.05 : z] as Vec3), [0.012, 0.045, 0.08, 0.1, 0.085, 0.065].map((r) => r * L), p);
  m.ball([L * 0.34, y(L * 0.34), z + L * 0.01], [L * 0.08, L * 0.065, L * 0.05], p);
  m.limb([L * 0.36, y(L * 0.36), z], [L * (0.4 + jaw), y(L * 0.4), z - L * 0.012], L * 0.048, L * 0.028, p);
  m.pair((e) => {
    m.ball([L * 0.36, y(L * 0.36) + e * L * 0.035, z + L * 0.055], L * 0.018, flat('#d8b23a'));
    for (const [fx, o] of [[0.18, 0], [-0.16, Math.PI]] as const) {
      const sw = frame < 0 ? 0 : Math.sin(ph + o + (e > 0 ? 0 : Math.PI)) * L * 0.05;
      m.tube([[fx * L, e * L * 0.07, z], [fx * L + sw * 0.5, e * L * 0.15, z * 0.9], [fx * L + sw + L * 0.02, e * L * 0.165, L * 0.015]], [L * 0.035, L * 0.028, L * 0.022], p);
    }
  });
  if (ridge) for (let i = 0; i < 12; i++) m.ball([L * (0.22 - i * 0.065), y(L * (0.22 - i * 0.065)), z + L * (0.09 - Math.max(0, i - 5) * 0.012)], L * 0.02, flat('#2c3a1c'));
  return m;
}

function turtle(L: number, shell: string, skin: string, frame: number, spikes: boolean): Model {
  const m = new Model();
  const w = frame < 0 ? 0 : Math.sin((frame / WALK_FRAMES) * Math.PI * 2);
  const sh: Paint = (x, y) => (noise3(x * 0.34 + 3, y * 0.34 + 3, 1) > 0.56 ? mix(rgb(shell), rgb('#20180c'), 0.42) : rgb(shell));
  const k = flat(skin);
  m.ball([0, 0, L * 0.17], [L * 0.36, L * 0.29, L * 0.17], sh);
  m.ball([0, 0, L * 0.11], [L * 0.35, L * 0.28, L * 0.07], flat('#d8c690'));
  m.limb([L * 0.3, 0, L * 0.14], [L * 0.45, 0, L * 0.2], L * 0.06, L * 0.075, k);
  m.pair((s) => {
    m.ball([L * 0.49, s * L * 0.055, L * 0.23], L * 0.018, EYE);
    m.ball([L * 0.22, s * (L * 0.34), L * 0.08], [L * 0.08, L * (spikes ? 0.08 : 0.17), L * 0.03], k, 0, -s * (0.5 + w * 0.25));
    m.ball([-L * 0.27, s * L * 0.24, L * 0.07], [L * 0.09, L * 0.06, L * 0.03], k, 0, s * (0.5 + w * 0.2));
    if (spikes) m.limb([L * 0.4, s * L * 0.06, L * 0.25], [L * 0.36, s * L * 0.17, L * 0.34], L * 0.03, L * 0.01, flat('#d9cfae'));
  });
  if (spikes) m.limb([-L * 0.32, 0, L * 0.1], [-L * 0.6, 0, L * 0.05], L * 0.06, L * 0.03, k);
  return m;
}

function tentacled(kind: 'octopus' | 'squid' | 'jelly', c: string, frame: number): Model {
  const m = new Model();
  const ph = frame < 0 ? 0 : (frame / WALK_FRAMES) * Math.PI * 2;
  const p: Paint = (x, y, z) => mix(rgb(c), rgb('#fff1dc'), noise3(x * 0.6 + 7, y * 0.6 + 7, z * 0.6) * 0.3);
  if (kind === 'squid') {
    m.tube([[-24, 0, 8], [-8, 0, 9], [6, 0, 8]], [1.4, 5, 4], p);
    m.pair((s) => { m.ball([-19, s * 4.5, 8], [5, 4.5, 0.9], flat(c), 0, s * 0.4); m.ball([8, s * 3.4, 9], 1.5, EYE); });
    for (let i = 0; i < 8; i++) { const a = (i / 8) * Math.PI * 2; m.tube([[8, Math.sin(a) * 2, 8 + Math.cos(a) * 2], [17, Math.sin(a) * 4 + Math.sin(ph + i), 6 + Math.cos(a) * 3], [26, Math.sin(a) * 5 + Math.sin(ph + i + 1) * 2, 5 + Math.cos(a) * 3]], [1.4, 1, 0.55], p); }
    return m;
  }
  const n = kind === 'jelly' ? 12 : 8;
  if (kind === 'jelly') m.ball([0, 0, 17 + Math.sin(ph) * 0.8], [9 + Math.sin(ph) * 0.6, 9 + Math.sin(ph) * 0.6, 5.5], p);
  else { m.ball([-3, 0, 12], [6.5, 6, 7], p); m.pair((s) => m.ball([2.2, s * 3.4, 10], 1.3, EYE)); }
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2;
    const r = kind === 'jelly' ? 6 : 5;
    const wv = Math.sin(ph + i * 1.3);
    if (kind === 'jelly') m.tube([[Math.cos(a) * r, Math.sin(a) * r, 14], [Math.cos(a) * r + wv, Math.sin(a) * r, 8], [Math.cos(a) * (r + 1) - wv, Math.sin(a) * (r + 1), 1.5]], [0.7, 0.6, 0.4], flat('#f3c987'));
    else m.tube([[Math.cos(a) * r * 0.6, Math.sin(a) * r * 0.6, 6], [Math.cos(a) * 9, Math.sin(a) * 9, 2.4 + Math.max(0, wv)], [Math.cos(a + wv * 0.15) * 16, Math.sin(a + wv * 0.15) * 16, 1.4]], [2.2, 1.5, 0.7], p);
  }
  return m;
}

function ray(frame: number, c = '#33424f', spots?: string): Model {
  const m = new Model();
  const f = frame < 0 ? 0 : Math.sin((frame / WALK_FRAMES) * Math.PI * 2);
  const p: Paint = (x, y, z) => rgb(z < 5.5 ? '#e4e8ea' : spots && noise3(x * 1.1, y * 1.1, 2) > 0.74 ? spots : c);
  m.ball([0, 0, 7], [12, 7, 3], p);
  m.pair((s) => { for (let i = 1; i <= 6; i++) { const t = i / 6; m.ball([1 - t * 5, s * (4 + t * 17), 7 + f * t * t * 5], [9 * (1 - t * 0.78), 3.4, 1.7 * (1 - t * 0.6)], p); } m.limb([10, s * 3, 7], [16, s * 3.4, 6.6], 1.4, 0.7, p); });
  return m.limb([-11, 0, 7], [-27, f, 7], 0.9, 0.35, p);
}

function eel(frame: number, c = '#7f9a37', dark = '#35531f', under?: string): Model {
  const ph = frame < 0 ? 0 : (frame / WALK_FRAMES) * Math.PI * 2;
  const pts: Vec3[] = [];
  for (let i = 0; i <= 12; i++) pts.push([20 - i * 3.6, Math.sin(ph + i * 0.75) * 4.2, 4.5]);
  const p: Paint = (x, y, z) => (noise3(x * 0.7, y * 0.7, z * 0.7) > 0.62 ? rgb(dark) : under && z < 3.6 ? rgb(under) : rgb(c));
  const m = new Model().tube(pts, pts.map((_, i) => (i < 9 ? 3 : 3 - (i - 8) * 0.55)), p);
  return m.pair((s) => m.ball([21.4, pts[0][1] + s * 1.9, 6], 0.75, EYE));
}

function plesiosaur(c: string, belly: string, frame: number, humps: boolean): Model {
  const m = new Model();
  const p: Paint = (_x, _y, z) => (z < 5 ? rgb(belly) : rgb(c));
  const w = frame < 0 ? 0 : Math.sin((frame / WALK_FRAMES) * Math.PI * 2);
  m.ball([0, 0, 7], [17, 9, 6.5], p);
  if (humps) { m.ball([-7, 0, 12], [6, 5, 5], p); m.ball([7, 0, 12], [5, 5, 4.5], p); }
  m.tube([[13, 0, 9], [21, w, 18], [26, w * 1.4, 29], [31, w * 1.6, 31]], [4.6, 3, 2.3, 2.6], p);
  m.limb([31, w * 1.6, 31], [37, w * 1.6, 29.5], 2.5, 1.4, p);
  m.tube([[-14, 0, 7], [-28, w * 2, 5]], [4, 0.9], p);
  return m.pair((s) => { m.ball([33, w * 1.6 + s * 1.9, 32.4], 0.75, EYE); m.ball([9, s * 12, 4 + s * w], [4, 7.5, 1.1], flat(c), 0, -s * 0.5); m.ball([-10, s * 10.5, 4 - s * w], [3.6, 6, 1], flat(c), 0, -s * 0.6); });
}

function merfolk(frame: number): Model {
  const m = new Model();
  const w = frame < 0 ? 0 : Math.sin((frame / WALK_FRAMES) * Math.PI * 2);
  const skin = flat('#c98f63');
  const tail: Paint = (x, _y, z) => (Math.sin(x * 2.1) * Math.sin(z * 2.1) > 0.2 ? rgb('#1d7f6d') : rgb('#38b59a'));
  m.tube([[0, 0, 10], [-7, 0, 5.5 + w], [-16, 0, 4 + w * 1.5]], [3.7, 3.2, 1.3], tail);
  m.pair((s) => m.ball([-20, s * 2.8, 4.5 + w * 1.8], [3.8, 2.6, 0.7], flat('#7fd6b4'), 0, s * 0.6));
  m.limb([0, 0, 10], [1.4, 0, 17], 3, 3.2, skin);
  m.ball([1.8, 0, 16], [2.6, 3.4, 2.2], flat('#8a4fa0'));
  m.pair((s) => m.tube([[1.4, s * 3, 18.4], [4, s * 4.8, 14], [7, s * 3.6, 12 + w * s]], [1.2, 1, 0.8], skin));
  m.ball([2, 0, 23.4], [2.7, 2.6, 3], skin);
  m.ball([0.6, 0, 23.8], [3.2, 3.2, 3.6], flat('#5a2b18'));
  m.ball([-1.2, 0, 18.6], [1.9, 3, 4.6], flat('#5a2b18'));
  return m.pair((s) => m.ball([4.5, s * 1.05, 23.6], 0.5, EYE));
}

// ---------------------------------------------------------------------------------------------

type Builder = (pose: Pose, frame: number) => Model;
const still = (build: (frame: number) => Model): Builder => (_p, f) => build(f);
const Q = (q: Quad): Builder => (p, f) => quadruped(q, p, f);
const T = (t: Theropod): Builder => (p, f) => theropod(t, p, f);
const S = (s: Swimmer): Builder => (_p, f) => swimmer(s, f);
const E = (s: Seal): Builder => (p, f) => seal(s, p, f);
const A = (a: Ape): Builder => (p, f) => ape(a, p, f);

const cat: Quad = { L: 27, H: 9.5, W: 8.5, leg: 9.5, lr: 1.75, neck: 6, na: 28, nr: 3.2, head: 4, snout: 1.9, c: '#cf9a4c', belly: '#f0dcae', dark: '#2a1c10', ear: 'round', tail: 'thin', tl: 17 };
const bear: Quad = { L: 30, H: 16, W: 14.5, leg: 9, lr: 3.1, neck: 6, na: 14, nr: 5.4, head: 5.4, snout: 3, c: '#5a3a22', dark: '#1d130c', muzzle: '#a27b52', ear: 'round', tail: 'stub' };
const hound: Quad = { L: 22, H: 8, W: 6.8, leg: 10, lr: 1.35, neck: 5.5, na: 34, nr: 2.6, head: 3.2, snout: 3.2, c: '#8b8378', belly: '#d9d2c2', dark: '#33302c', ear: 'point', tail: 'bushy', tl: 11 };
const deer: Quad = { L: 21, H: 8.6, W: 6.8, leg: 13, lr: 1.15, neck: 9, na: 55, nr: 2.2, head: 2.9, snout: 3, c: '#c08a4a', belly: '#f3e7cd', dark: '#2e2116', ear: 'long', tail: 'tuft', tl: 6, horn: 'straight', hornC: '#3b3026' };
const ox: Quad = { L: 32, H: 17, W: 14, leg: 11, lr: 2.5, neck: 6, na: 6, nr: 5.4, head: 5, snout: 4, c: '#3d332b', dark: '#17120e', ear: 'long', tail: 'tuft', tl: 13, horn: 'buffalo', hornC: '#8b8071' };
const goat: Quad = { L: 22, H: 10.5, W: 8.6, leg: 9.5, lr: 1.6, neck: 6.5, na: 45, nr: 2.9, head: 3.2, snout: 2.8, c: '#9b7d57', belly: '#e8dcc0', dark: '#33271a', ear: 'long', tail: 'stub', horn: 'sweep', hornC: '#76684f' };
const horse: Quad = { L: 27, H: 11.5, W: 9.4, leg: 13.5, lr: 1.75, neck: 11, na: 48, nr: 3.4, head: 3.4, snout: 5, c: '#ece7da', dark: '#1c1a18', ear: 'point', tail: 'horse', tl: 12, mane: 'crest' };
const rhino: Quad = { L: 38, H: 19, W: 17, leg: 10, lr: 3.6, neck: 7, na: -4, nr: 6.6, head: 5.8, snout: 6, c: '#83807b', dark: '#3e3b38', ear: 'long', tail: 'tuft', tl: 9, horn: 'nose2', hornC: '#c9bfa6' };
const jumbo: Quad = { L: 42, H: 28, W: 23, leg: 17, lr: 4.4, neck: 8, na: 16, nr: 8, head: 9, snout: 0, c: '#8a8886', dark: '#45423f', ear: 'fan', tail: 'tuft', tl: 15, trunk: true, tusk: 7 };
const ornitho: Quad = { L: 34, H: 17, W: 13, leg: 16, lr: 2.9, neck: 12, na: 42, nr: 3.6, head: 4.2, snout: 5, c: '#7a8a45', belly: '#d9cf95', dark: '#3a4520', coat: 'mottle', ear: 'none', tail: 'heavy', tl: 34 };
const sauropod: Quad = { L: 50, H: 26, W: 21, leg: 21, lr: 4.8, neck: 46, na: 40, nr: 5, head: 4.6, snout: 3.6, c: '#7b8794', belly: '#c4c9c4', dark: '#46505a', coat: 'mottle', ear: 'none', tail: 'heavy', tl: 52 };
const cera: Quad = { L: 38, H: 21, W: 18, leg: 11, lr: 3.8, neck: 5, na: 0, nr: 6.6, head: 6.4, snout: 6, c: '#8c7446', belly: '#d8c795', dark: '#4a3a1e', coat: 'mottle', ear: 'none', tail: 'heavy', tl: 20, horn: 'three', hornC: '#efe4c4', frill: '#b06a35' };

const SPECIES: Record<string, Builder> = {
  african_buffalo: Q(ox),
  african_elephant: Q(jumbo),
  asian_elephant: Q({ ...jumbo, L: 40, H: 26, c: '#93877f', ear: 'round', tusk: 4 }),
  african_lion: Q({ ...cat, L: 28, H: 10.5, W: 9.5, mane: 'lion', maneC: '#7a431b', tail: 'tuft', head: 4.4 }),
  african_warthog: Q({ L: 22, H: 10.5, W: 8.8, leg: 7, lr: 1.6, neck: 4, na: 0, nr: 3.8, head: 4, snout: 4.4, c: '#7d6250', dark: '#33241b', ear: 'point', tail: 'tuft', tl: 9, tusk: 3, mane: 'crest', maneC: '#46301f' }),
  black_rhinoceros: Q(rhino),
  javan_rhinoceros: Q({ ...rhino, L: 35, c: '#8d7f78', horn: 'nose' }),
  cheetah: Q({ ...cat, L: 25, H: 7.8, W: 6.6, leg: 11.5, lr: 1.35, head: 3.2, c: '#dba852', coat: 'spots', tl: 18 }),
  common_wildebeest: Q({ ...ox, L: 26, H: 13, W: 9.6, leg: 13, lr: 1.6, neck: 7, na: 20, nr: 3.8, head: 3.8, snout: 5, c: '#6b665f', horn: 'buffalo', hornC: '#2d2823', mane: 'crest', slope: 2.4 }),
  giraffe: Q({ L: 25, H: 14, W: 11, leg: 25, lr: 2, neck: 32, na: 66, nr: 3.4, head: 3.4, snout: 4.4, c: '#e8cf96', belly: '#efdcae', dark: '#9a5d28', coat: 'patches', ear: 'long', horn: 'giraffe', tail: 'tuft', tl: 15, slope: 4 }),
  greater_flamingo: (p, f) => bird({ leg: 15, body: 6, neck: 13, c: '#ef8fa0', wing: '#dd5f78', beak: '#2a2020', legC: '#d9788a', curve: true }, p, f),
  ostrich: (p, f) => bird({ leg: 17, body: 9.5, neck: 17, c: '#26221f', wing: '#e6e0d2', beak: '#c99f6a', legC: '#c7a183', headC: '#c7a183' }, p, f),
  emperor_penguin: penguin,
  hippopotamus: Q({ L: 36, H: 20, W: 19, leg: 6.5, lr: 3.6, neck: 5, na: 0, nr: 8, head: 7, snout: 6, sr: 5.6, c: '#86706c', belly: '#c79c90', dark: '#463835', ear: 'small', tail: 'stub' }),
  leopard: Q({ ...cat, coat: 'rosettes', c: '#d9a64f' }),
  jaguar: Q({ ...cat, H: 10.6, W: 9.6, lr: 2, head: 4.5, coat: 'rosettes', c: '#cf8f38' }),
  black_leopard: Q({ ...cat, coat: 'rosettes', c: '#33302f', belly: '#3b3736', dark: '#151313' }),
  clouded_leopard: Q({ ...cat, L: 23, H: 8, leg: 7.5, coat: 'patches', c: '#c7ad7a', belly: '#e0cf9f', dark: '#8a744c', tl: 20 }),
  snow_leopard: Q({ ...cat, coat: 'rosettes', c: '#cfccc4', belly: '#f2f0ea', dark: '#5d5a56', tail: 'bushy', tl: 21 }),
  mountain_lion: Q({ ...cat, c: '#b98a58', belly: '#ecdcc0' }),
  bengal_tiger: Q({ ...cat, L: 31, H: 11, W: 10, lr: 2.1, head: 4.8, c: '#dd7a24', belly: '#f7ecd6', coat: 'stripes' }),
  white_bengal_tiger: Q({ ...cat, L: 31, H: 11, W: 10, lr: 2.1, head: 4.8, c: '#eeebe2', belly: '#fbfaf5', dark: '#46403a', coat: 'stripes' }),
  siberian_tiger: Q({ ...cat, L: 33, H: 12.4, W: 11.4, lr: 2.4, head: 5.2, c: '#cf8543', belly: '#f8f0df', dark: '#4a2f1b', coat: 'stripes' }),
  smilodon: Q({ ...cat, L: 29, H: 12, W: 11, lr: 2.4, head: 5, c: '#b68448', tusk: 4.5, tail: 'stub', slope: 2 }),
  olive_baboon: Q({ L: 17, H: 9, W: 7.6, leg: 8.4, lr: 1.5, neck: 4.4, na: 30, nr: 3.4, head: 3.6, snout: 3.4, c: '#7d7446', dark: '#3a351f', muzzle: '#4c4238', ear: 'small', tail: 'thin', tl: 13, slope: 2 }),
  mandrill: Q({ L: 18, H: 9.8, W: 8.4, leg: 8.4, lr: 1.7, neck: 4.4, na: 30, nr: 3.8, head: 4, snout: 3.6, c: '#5d5a3a', dark: '#2a2a1a', muzzle: '#4a78c2', ear: 'small', tail: 'stub', slope: 2.4, mane: 'shag', maneC: '#8a7a42' }),
  plains_zebra: Q({ ...horse, leg: 12, coat: 'zebra', tail: 'tuft', tl: 11, muzzle: '#2b2826' }),
  przewalskis_wild_horse: Q({ ...horse, leg: 11.5, c: '#bd9360', belly: '#ead7b2', sock: '#4a3522', dark: '#33261a' }),
  unicorn: Q({ ...horse, c: '#fbf9f6', maneC: '#c9a3dc', horn: 'uni', hornC: '#f0cf6a' }),
  red_kangaroo: T({ size: 26, c: '#b0653a', belly: '#ead3b4', dark: '#5c301a', ears: true, jaw: 0.18, neck: 0.24, arm: 0.24 }),
  spotted_hyena: Q({ ...hound, H: 9.4, W: 7.6, nr: 3.4, head: 3.9, c: '#b39a6c', coat: 'spots', ear: 'round', slope: 3.4, muzzle: '#3e342a' }),
  thomsons_gazelle: Q({ ...deer, L: 18, H: 7.4, W: 5.8, leg: 12, coat: 'saddle', c: '#f2e4c6', dark: '#c0803c', hornC: '#2f271f' }),
  blackbuck: Q({ ...deer, L: 19, coat: 'saddle', c: '#f3ede0', dark: '#332a24', horn: 'spiral' }),
  sable_antelope: Q({ ...deer, L: 26, H: 11.5, W: 9, leg: 13, lr: 1.6, nr: 3.2, head: 3.5, snout: 4.4, c: '#33261f', belly: '#efe7d6', horn: 'sweep', mane: 'crest' }),
  gemsbok: Q({ ...deer, L: 25, H: 11, W: 9, leg: 12.5, lr: 1.55, nr: 3, head: 3.4, snout: 4.2, c: '#a79a88', belly: '#f1ebdd', sock: '#e9e2d3', horn: 'straight' }),
  bongo: Q({ ...deer, L: 26, H: 12, W: 9.4, leg: 11.5, lr: 1.6, nr: 3.2, head: 3.5, snout: 4, c: '#a3491e', dark: '#f0e4cc', coat: 'stripes', horn: 'spiral', hornC: '#54442f' }),
  okapi: Q({ ...deer, L: 26, H: 12.5, W: 9.6, leg: 15, lr: 1.7, neck: 13, nr: 3.2, head: 3.4, snout: 4.6, c: '#4c2a20', belly: '#4c2a20', sock: '#efe6d6', dark: '#efe6d6', coat: 'bands', horn: 'none', slope: 2 }),
  moose: Q({ ...deer, L: 32, H: 17, W: 13, leg: 18, lr: 2.2, neck: 9, na: 30, nr: 5, head: 4.6, snout: 7, c: '#4f3727', belly: '#6a4d38', sock: '#a4937c', horn: 'palm', hornC: '#c2a878', tail: 'stub', slope: 3 }),
  reindeer: Q({ ...deer, L: 24, H: 11.5, W: 9.4, leg: 11, lr: 1.6, nr: 3.6, na: 36, head: 3.3, snout: 3.8, c: '#7a6552', belly: '#e9e2d6', horn: 'antler', hornC: '#a88f6c', tail: 'stub', mane: 'crest', maneC: '#e4dccd' }),
  american_bighorn_sheep: Q({ ...goat, H: 12, W: 10, c: '#8c6d4d', horn: 'curl', hornC: '#b39a6c' }),
  ibex: Q({ ...goat, horn: 'sweep', hornC: '#57493a' }),
  markhor: Q({ ...goat, c: '#b7a182', horn: 'spiral', mane: 'crest', maneC: '#e6dcc6' }),
  japanese_serow: Q({ ...goat, c: '#4b4844', belly: '#6f6a63', horn: 'none', mane: 'shag', maneC: '#6b675f', ear: 'point' }),
  llama: Q({ ...goat, L: 21, H: 13, W: 11, leg: 12, neck: 15, na: 70, nr: 3.4, head: 3.2, snout: 2.6, c: '#efe3cc', dark: '#6b5640', horn: 'none', ear: 'point' }),
  macrauchenia: Q({ ...horse, L: 29, H: 14, leg: 15, neck: 17, na: 60, c: '#a98257', belly: '#dcc197', tail: 'tuft', mane: undefined, snout: 6, dark: '#4a3521' }),
  dromedary_camel: Q({ ...horse, L: 28, H: 14, W: 11, leg: 17, neck: 15, na: 42, c: '#c79c60', belly: '#dcb984', hump: 8, tail: 'tuft', tl: 11, mane: undefined, dark: '#5b4024', snout: 4.4 }),
  gray_wolf: Q({ ...hound, coat: 'saddle', dark: '#4a4640' }),
  arctic_wolf: Q({ ...hound, c: '#f0eee6', belly: '#fbfaf6', dark: '#8d897f' }),
  mexican_gray_wolf: Q({ ...hound, L: 20, c: '#a08764', belly: '#e9dcc0', coat: 'saddle', dark: '#3f3528' }),
  african_wild_dog: Q({ ...hound, L: 20, c: '#a8793f', belly: '#efe0bd', dark: '#221c17', coat: 'patches', ear: 'round' }),
  giant_panda: Q({ ...bear, L: 26, c: '#f4f1e8', sock: '#23211f', dark: '#23211f', coat: 'panda', muzzle: '#f4f1e8' }),
  grizzly_bear: Q({ ...bear, L: 32, c: '#7a5230', slope: 2.4 }),
  black_bear: Q({ ...bear, L: 27, H: 14, c: '#2a2624' }),
  asian_black_bear: Q({ ...bear, L: 26, H: 14, c: '#26232a', mane: 'shag', maneC: '#34303a' }),
  polar_bear: Q({ ...bear, L: 34, neck: 9, c: '#f4efe0', belly: '#e9e1cb', dark: '#3a352d', muzzle: '#e7dfc9' }),
  magnet_polar_bear: Q({ ...bear, L: 34, neck: 9, c: '#dfeaf2', belly: '#c4d6e4', dark: '#3b4c66', muzzle: '#c4d6e4' }),
  giant_anteater: Q({ L: 24, H: 10.5, W: 8, leg: 7, lr: 1.9, neck: 7, na: -4, nr: 3, head: 2.6, snout: 9, sr: 1.4, c: '#6b6055', dark: '#221d19', coat: 'saddle', ear: 'small', tail: 'bushy', tl: 21 }),
  malayan_tapir: Q({ L: 27, H: 14, W: 12, leg: 8.5, lr: 2.3, neck: 6, na: 14, nr: 4.6, head: 4.2, snout: 5, sr: 2, c: '#2b2929', dark: '#ece8df', coat: 'saddle', ear: 'round', tail: 'stub' }),
  american_bison: Q({ ...ox, H: 18, hump: 7, c: '#6e4a2c', mane: 'shag', maneC: '#38241a', hornC: '#2f2822', slope: 4 }),
  chimpanzee: A({ s: 21, c: '#2a2422', face: '#c49a7a' }),
  lowland_gorilla: A({ s: 28, c: '#2b2b2e', face: '#1b1a1b', chest: '#8b8c90' }),
  orangutan: A({ s: 24, c: '#b2521f', face: '#6b4432', long: true }),
  yeti: A({ s: 34, c: '#e9f0f3', face: '#7f98a8', upright: true }),
  bigfoot: A({ s: 34, c: '#5b3a24', face: '#8f6a4d', upright: true }),
  komodo_dragon: (p, f) => crawler(44, '#6d6a4b', '#a39a6e', p, f, 0.05, false),
  saltwater_crocodile: (p, f) => crawler(52, '#5b6b38', '#c9c48c', p, f, 0.17, true),
  deinosuchus: (p, f) => crawler(66, '#46552f', '#b6b07c', p, f, 0.19, true),
  // Prehistoric
  camptosaurus: Q({ ...ornitho, L: 28, H: 14, leg: 13, tl: 27 }),
  iguanodon: Q({ ...ornitho, c: '#6f7f55', dark: '#37422a' }),
  lambeosaurus: Q({ ...ornitho, c: '#a5763b', dark: '#5a3b18', frill: '#c94f35', head: 4.4 }),
  plateosaurus: Q({ ...ornitho, L: 32, H: 15, neck: 20, na: 48, snout: 3, c: '#7c9a6a', dark: '#46603a' }),
  apatosaurus: Q(sauropod),
  kentrosaurus: Q({ ...cera, L: 32, H: 17, leg: 10, frill: undefined, horn: 'none', plates: 'stego', tail: 'thagomizer', tl: 26, head: 3.6, snout: 3.6, nr: 4, neck: 8, c: '#6d7b3b', dark: '#3a4320', hornC: '#d6b04e' }),
  stegosaurus: Q({ ...cera, L: 40, H: 23, leg: 12, frill: undefined, horn: 'none', plates: 'stego', tail: 'thagomizer', tl: 30, head: 3.8, snout: 4, nr: 4.4, neck: 9, na: -6, c: '#5f7d4f', dark: '#33472b', hornC: '#cc6b33' }),
  styracosaurus: Q({ ...cera, L: 34, H: 19, c: '#9a5b3a', dark: '#552c18', horn: 'spikes', frill: '#d2a144' }),
  triceratops: Q(cera),
  ankylosaurus: Q({ ...cera, L: 38, H: 16, W: 21, leg: 7.5, frill: undefined, horn: 'none', plates: 'armour', tail: 'club', tl: 24, head: 5, snout: 3, c: '#8a7350', dark: '#4a3b26', hornC: '#d2c093' }),
  gallimimus: T({ size: 36, c: '#b08d58', belly: '#ead9ae', dark: '#6d4f29', neck: 0.52, beak: '#5c4a30', jaw: 0.17, arm: 0.2 }),
  velociraptor: T({ size: 25, c: '#a2673a', belly: '#e6d2a4', dark: '#4e2b16', coat: 'stripes', feather: '#5f3b22', jaw: 0.27, arm: 0.2 }),
  coelophysis: T({ size: 25, c: '#5f8a5a', belly: '#dcdcaa', dark: '#2e4a2c', coat: 'mottle', neck: 0.42, jaw: 0.25 }),
  caudipteryx: T({ size: 20, c: '#c9a24c', belly: '#f1e6c2', dark: '#7b5620', feather: '#4a79a8', neck: 0.36, beak: '#6b5535', jaw: 0.16 }),
  herrerasaurus: T({ size: 32, c: '#7d4a3a', belly: '#dcc096', dark: '#3f2019', coat: 'stripes' }),
  allosaurus: T({ size: 46, c: '#7f7a3c', belly: '#ddd2a0', dark: '#3e3c1b', coat: 'stripes', jaw: 0.28 }),
  tyrannosaurus_rex: T({ size: 56, c: '#7c5a37', belly: '#d9c298', dark: '#3d2815', coat: 'mottle', jaw: 0.3, arm: 0.1, neck: 0.26 }),
  spinosaurus: T({ size: 54, c: '#5a7488', belly: '#d9d6bd', dark: '#2c3f4d', coat: 'mottle', sail: '#c4552f', jaw: 0.36, arm: 0.24 }),
  megatherium: Q({ ...bear, L: 40, H: 25, W: 21, leg: 13, lr: 4.4, neck: 9, na: 24, nr: 6.4, head: 5.8, snout: 4.4, c: '#8a5f38', muzzle: '#c29a6b', tail: 'heavy', tl: 18, slope: 3 }),
  meiolania: (_p, f) => turtle(46, '#7c6a3c', '#8c8a5a', f, true),
  woolly_mammoth: Q({ ...jumbo, c: '#6e452a', dark: '#38210f', ear: 'round', tusk: 14, slope: 4, mane: 'shag', maneC: '#54331d' }),
  woolly_rhinoceros: Q({ ...rhino, c: '#7c5738', dark: '#3f2917', mane: 'shag', maneC: '#5f4029', hornC: '#d9ccab' }),
  plesiosaurus: (_p, f) => plesiosaur('#3f7f93', '#cfe2dc', f, false),
  loch_ness_monster: (_p, f) => plesiosaur('#4f7a4a', '#c5d2a0', f, true),
  // Marine
  atlantic_swordfish: S({ L: 42, fat: 0.24, c: '#3d5878', belly: '#dfe6ea', nose: 'bill', dorsal: 0.17 }),
  bluefin_tuna: S({ L: 34, fat: 0.33, c: '#2f4a74', belly: '#d9dfe2', nose: 'point', dorsal: 0.1, fin: 0.1 }),
  barracuda: S({ L: 38, fat: 0.17, c: '#8696a0', belly: '#e9edec', dark: '#4d5b64', coat: 'stripes', nose: 'point', dorsal: 0.07, fin: 0.07 }),
  beluga: S({ L: 42, fat: 0.33, c: '#eef2f3', belly: '#ffffff', fluke: true, nose: 'blunt' }),
  bottlenose_dolphin: S({ L: 38, fat: 0.29, c: '#74899c', belly: '#e0e6e8', fluke: true, dorsal: 0.13, nose: 'beak' }),
  harbor_porpoise: S({ L: 29, fat: 0.33, c: '#4d5a66', belly: '#dfe3e4', fluke: true, dorsal: 0.1, nose: 'round' }),
  narwhal: S({ L: 42, fat: 0.31, c: '#8d99a1', belly: '#eef0ec', dark: '#48535b', coat: 'mottle', fluke: true, nose: 'tusk' }),
  orca: S({ L: 52, fat: 0.33, c: '#1e2329', belly: '#f3f4f0', coat: 'orca', fluke: true, dorsal: 0.24, nose: 'round', fin: 0.2 }),
  humpback_whale: S({ L: 70, fat: 0.32, c: '#37434e', belly: '#cfd6d6', fluke: true, dorsal: 0.05, nose: 'bow', fin: 0.32 }),
  sperm_whale: S({ L: 70, fat: 0.31, c: '#59534f', belly: '#8d8580', fluke: true, dorsal: 0.03, nose: 'blunt', fin: 0.1 }),
  bowhead_whale: S({ L: 66, fat: 0.4, c: '#2a2e33', belly: '#7e858a', fluke: true, nose: 'bow', fin: 0.14 }),
  great_white_shark: S({ L: 50, fat: 0.28, c: '#76818a', belly: '#f1f2ee', dorsal: 0.16, nose: 'point' }),
  shortfin_mako_shark: S({ L: 42, fat: 0.24, c: '#3f638c', belly: '#eef1ef', dorsal: 0.14, nose: 'point' }),
  tiger_shark: S({ L: 48, fat: 0.28, c: '#748070', belly: '#eceddf', dark: '#444d42', coat: 'stripes', dorsal: 0.14, nose: 'blunt' }),
  hammerhead_shark: S({ L: 46, fat: 0.23, c: '#8a8775', belly: '#eeece0', dorsal: 0.2, nose: 'hammer' }),
  whale_shark: S({ L: 66, fat: 0.28, c: '#44596a', belly: '#e9efe9', coat: 'spots', dorsal: 0.11, nose: 'blunt' }),
  common_sawfish: S({ L: 44, fat: 0.22, c: '#8d7f63', belly: '#e9e1c9', dorsal: 0.11, nose: 'saw', fin: 0.22 }),
  california_sea_lion: E({ L: 34, c: '#5d4231', belly: '#8d6b4f' }),
  elephant_seal: E({ L: 48, c: '#85705c', belly: '#ad957b', trunk: true }),
  pacific_walrus: E({ L: 44, c: '#9a6448', belly: '#c4977a', tusks: true }),
  southern_sea_otter: E({ L: 26, c: '#5a3d2a', belly: '#cdb08c', whisk: true }),
  west_indian_manatee: E({ L: 44, c: '#81837f', belly: '#a5a59d', paddle: true }),
  green_sea_turtle: (_p, f) => turtle(38, '#5f7a3b', '#8fa564', f, false),
  giant_pacific_octopus: (_p, f) => tentacled('octopus', '#c0472f', f),
  giant_squid: (_p, f) => tentacled('squid', '#b8505a', f),
  lions_mane_jelly: (_p, f) => tentacled('jelly', '#d9792e', f),
  manta_ray: (_p, f) => ray(f),
  green_moray_eel: (_p, f) => eel(f),
  mermaid: (_p, f) => merfolk(f),
  ...FLYERS,
  // Land animals from around the world
  red_panda: Q({ ...bear, L: 17, H: 8, W: 7, leg: 5, lr: 1.5, neck: 3, nr: 3, head: 3.7, snout: 1.7, c: '#b5532a', belly: '#2b1a14', sock: '#2b1a14', dark: '#e8c9a0', muzzle: '#f4ead8', ear: 'point', tail: 'bushy', tl: 15 }),
  koala: A({ s: 15, c: '#9a9da0', face: '#cfcfcd' }),
  capybara: Q({ L: 20, H: 11, W: 9.6, leg: 5, lr: 1.7, neck: 4, na: 14, nr: 4, head: 4, snout: 3.8, sr: 3, c: '#9a6b3e', dark: '#4a3320', ear: 'small', tail: 'stub' }),
  meerkat: T({ size: 15, c: '#c6a06c', belly: '#ead9b8', dark: '#5f452a', ears: true, jaw: 0.2, neck: 0.3, arm: 0.2, coat: 'stripes' }),
  red_fox: Q({ ...hound, L: 17, H: 6.4, W: 5.4, leg: 7.4, lr: 1.1, nr: 2.1, head: 2.9, c: '#cf6427', belly: '#f6f0e4', sock: '#2a211c', dark: '#3b2417', muzzle: '#f6f0e4', tl: 14 }),
  arctic_fox: Q({ ...hound, L: 16, H: 7, W: 6, leg: 6, lr: 1.2, nr: 2.5, head: 2.9, snout: 2.3, c: '#f6f7f6', belly: '#ffffff', dark: '#b9c2c8', ear: 'round', tl: 14 }),
  fennec_fox: Q({ ...hound, L: 14, H: 5.4, W: 4.6, leg: 6, lr: 0.95, nr: 1.8, head: 2.6, snout: 2, c: '#e7c894', belly: '#fbf3e0', dark: '#9a7748', ear: 'long', tl: 11 }),
  ring_tailed_lemur: Q({ L: 15, H: 6.4, W: 5.4, leg: 7.6, lr: 1.1, neck: 4, na: 42, nr: 2.1, head: 2.9, snout: 2, c: '#9a968f', belly: '#efece4', dark: '#1f1d1c', muzzle: '#2a2726', coat: 'bands', ear: 'point', tail: 'bushy', tl: 20 }),
  two_toed_sloth: A({ s: 18, c: '#a08a68', face: '#d8c6a4', long: true }),
  tasmanian_devil: Q({ ...bear, L: 16, H: 7.6, W: 6.8, leg: 4.6, lr: 1.4, neck: 3, na: 10, nr: 3.1, head: 3.5, snout: 2.4, c: '#221f21', dark: '#efece6', muzzle: '#8a5f5a', ear: 'round', tail: 'thin', tl: 9 }),
  common_wombat: Q({ ...bear, L: 18, H: 9.6, W: 9, leg: 4.2, lr: 1.9, neck: 3, na: 6, nr: 4, head: 4.1, snout: 2, c: '#7b6450', muzzle: '#4b3a30', ear: 'small' }),
  crested_porcupine: Q({ L: 18, H: 9, W: 8.4, leg: 4, lr: 1.4, neck: 3, na: 6, nr: 3.2, head: 3.3, snout: 2.6, c: '#3b302a', dark: '#1b1512', ear: 'small', tail: 'stub', quills: '#f1e9d6' }),
  giant_armadillo: Q({ L: 21, H: 9, W: 9, leg: 4.4, lr: 1.6, neck: 4, na: -4, nr: 2.6, head: 2.6, snout: 4.4, c: '#8d7a62', dark: '#4d4031', ear: 'long', tail: 'heavy', tl: 13, plates: 'armour', hornC: '#b09a7c' }),
  ground_pangolin: Q({ L: 19, H: 8.4, W: 7.4, leg: 4.4, lr: 1.5, neck: 4, na: -8, nr: 2.3, head: 2.2, snout: 3.6, c: '#8f6b3f', dark: '#4f3a22', ear: 'none', tail: 'heavy', tl: 20, plates: 'armour', hornC: '#a98250' }),
  muskox: Q({ ...ox, L: 30, H: 19, W: 15, leg: 7, c: '#4a3324', mane: 'shag', maneC: '#382517', hornC: '#d8cdb0', hump: 4, slope: 2 }),
  wild_yak: Q({ ...ox, L: 32, H: 19, leg: 8, c: '#2c2422', mane: 'shag', maneC: '#1f1817', horn: 'straight', hornC: '#8f857a', tail: 'bushy', hump: 4, slope: 2 }),
  greater_kudu: Q({ ...deer, L: 27, H: 12, W: 9, leg: 15, lr: 1.6, neck: 12, nr: 2.9, head: 3.4, snout: 4.2, c: '#a68763', belly: '#a68763', dark: '#efe6d4', coat: 'stripes', horn: 'spiral', hornC: '#4f4132', mane: 'crest', maneC: '#6c5338' }),
  impala: Q({ ...deer, L: 20, coat: 'saddle', c: '#d9ae74', belly: '#f8f1e2', dark: '#a8622c', horn: 'sweep' }),
  waterbuck: Q({ ...deer, L: 25, H: 12, W: 9.4, leg: 11.5, lr: 1.6, nr: 3.4, head: 3.5, snout: 4, c: '#6f5e50', belly: '#8d7d6e', dark: '#2c231d', horn: 'straight', mane: 'shag', maneC: '#645344' }),
  red_deer: Q({ ...deer, L: 26, H: 12, W: 9.4, leg: 13, lr: 1.6, neck: 11, nr: 3.4, head: 3.5, snout: 4, c: '#8f5a34', belly: '#c9a882', horn: 'antler', hornC: '#a98f6a', mane: 'crest', maneC: '#5c3a22' }),
  eurasian_lynx: Q({ ...cat, L: 21, H: 9, W: 7.8, leg: 10.5, lr: 1.9, head: 3.9, c: '#b99a72', belly: '#f2e8d6', dark: '#5f472e', coat: 'spots', ear: 'point', tail: 'stub', mane: 'crest', maneC: '#cbb088' }),
  serval: Q({ ...cat, L: 20, H: 7, W: 6, leg: 11, lr: 1.2, head: 3, c: '#dcb267', coat: 'spots', ear: 'long', tl: 9 }),
  ocelot: Q({ ...cat, L: 19, H: 7, W: 6, leg: 7.4, lr: 1.4, head: 3.3, c: '#cfa467', coat: 'rosettes', tl: 11 }),
  caracal: Q({ ...cat, L: 20, H: 7.6, W: 6.4, leg: 9.8, lr: 1.4, head: 3.2, c: '#c07a46', belly: '#f4e6d0', ear: 'long', tl: 8 }),
  honey_badger: Q({ ...bear, L: 18, H: 7, W: 7, leg: 4.4, lr: 1.5, neck: 4, na: 4, nr: 2.9, head: 3, snout: 2.4, c: '#dedbd2', dark: '#1b191a', sock: '#1b191a', belly: '#1b191a', coat: 'mottle', muzzle: '#1b191a', ear: 'none', tail: 'bushy', tl: 6 }),
  wolverine: Q({ ...bear, L: 20, H: 8.6, W: 7.8, leg: 5.6, lr: 1.8, neck: 4, nr: 3.2, head: 3.4, snout: 2.6, c: '#4a3223', dark: '#b08a5c', muzzle: '#2b1d15', tail: 'bushy', tl: 10 }),
  common_raccoon: Q({ ...bear, L: 16, H: 8, W: 7, leg: 5, lr: 1.2, neck: 3, nr: 2.7, head: 3.2, snout: 2.2, c: '#87837c', belly: '#c9c4b9', dark: '#2a2725', muzzle: '#2a2725', coat: 'bands', ear: 'point', tail: 'bushy', tl: 11 }),
  aardvark: Q({ L: 24, H: 11, W: 9, leg: 7, lr: 1.8, neck: 5, na: -4, nr: 3, head: 3, snout: 7.5, sr: 1.9, c: '#a58670', belly: '#c5a68e', dark: '#5c4536', ear: 'long', tail: 'heavy', tl: 15 }),
  north_american_beaver: Q({ ...bear, L: 18, H: 9.4, W: 8.6, leg: 3.6, lr: 1.4, neck: 3, na: 6, nr: 3.4, head: 3.5, snout: 2, c: '#6b4427', dark: '#2b2320', muzzle: '#8d6540', ear: 'small', tail: 'paddle', tl: 12 }),
  sun_bear: Q({ ...bear, L: 23, H: 11.6, W: 10, leg: 8, lr: 2.3, c: '#1f1a1a', dark: '#e0a24a', muzzle: '#c99a62', ear: 'small' }),
  spectacled_bear: Q({ ...bear, L: 27, H: 14, W: 12, c: '#211b1a', muzzle: '#ecd9a8', mane: 'shag', maneC: '#2b2423' }),
  bactrian_camel: Q({ ...horse, L: 29, H: 15, W: 12, leg: 15, neck: 13, na: 38, c: '#a47a48', belly: '#8a6237', hump: 8, twoHumps: true, tail: 'tuft', tl: 10, mane: undefined, dark: '#5b4024', snout: 4.4 }),
  pygmy_hippopotamus: Q({ L: 25, H: 13.6, W: 12.4, leg: 6, lr: 2.5, neck: 4, na: 4, nr: 5.4, head: 4.8, snout: 4, sr: 3.6, c: '#4b4143', belly: '#8d706b', dark: '#2a2224', ear: 'small', tail: 'stub' }),
  lar_gibbon: A({ s: 17, c: '#d9c49a', face: '#241d1a', long: true }),
  japanese_macaque: A({ s: 17, c: '#a79a86', face: '#d9736a' }),
  dingo: Q({ ...hound, L: 20, c: '#cf9350', belly: '#f1e2c4', sock: '#f1e2c4', dark: '#8a5a2c' }),
  coyote: Q({ ...hound, L: 20, H: 7.4, c: '#a58d6c', belly: '#e6dcc4', coat: 'saddle', dark: '#7c6a52', muzzle: '#b98d5c' }),
  red_river_hog: Q({ L: 21, H: 10.4, W: 8.6, leg: 6.4, lr: 1.5, neck: 4, na: 0, nr: 3.8, head: 3.7, snout: 4.6, c: '#c4602a', dark: '#2b1a12', muzzle: '#f4ece0', ear: 'long', tail: 'tuft', tl: 9, tusk: 2, mane: 'crest', maneC: '#f4ece0' }),
  babirusa: Q({ L: 21, H: 10.4, W: 8.6, leg: 7, lr: 1.4, neck: 4, na: 0, nr: 3.6, head: 3.5, snout: 4.4, c: '#8c8078', dark: '#4b423d', ear: 'small', tail: 'thin', tl: 8, tusk: 5 }),
  red_necked_wallaby: T({ size: 20, c: '#8f7a68', belly: '#efe6d6', dark: '#5a3826', ears: true, jaw: 0.18, neck: 0.24, arm: 0.22 }),
  alpaca: Q({ ...goat, L: 20, H: 14, W: 12, leg: 9.5, neck: 13, na: 72, nr: 4, head: 3.8, snout: 2, c: '#f3ece0', dark: '#8d6a4b', horn: 'none', ear: 'point', mane: 'shag', maneC: '#f8f3ea' }),
  aldabra_giant_tortoise: (p, f) => tortoise(40, '#6a6250', '#857c68', p, f),
  american_alligator: (p, f) => crawler(48, '#3d4534', '#cfc79a', p, f, 0.15, true),
  gharial: (p, f) => crawler(50, '#77784f', '#d8d2a8', p, f, 0.26, false),
  green_anaconda: (p, f) => snake({ L: 76, r: 3.1, c: '#5f7034', dark: '#23291a', marks: 'saddles' }, p, f),
  king_cobra: (p, f) => snake({ L: 62, r: 2.1, c: '#5c5a33', dark: '#e0cf8c', marks: 'bands', hood: '#e6c65a' }, p, f),
  // Birds that keep their feet on the ground
  emu: feathered({ r: 8.6, span: 20, leg: 15, neck: 14, c: '#5e4b3a', wing: '#6b5745', mid: '#4f3f31', head: '#56646e', beak: '#3a3430', bill: 'short', tail: 5, upright: 0.15, legC: '#4b443c' }),
  southern_cassowary: feathered({ r: 8.4, span: 18, leg: 13, neck: 12, c: '#1c1a1e', wing: '#232026', head: '#2a68c0', face: '#3f8fd8', beak: '#3a3430', bill: 'short', tail: 4, crest: '#9a8458', crown: 'up', upright: 0.15, legC: '#8a8474', ruff: '#d4402c' }),
  greater_rhea: feathered({ r: 7.8, span: 22, leg: 14, neck: 14, c: '#8f867a', belly: '#ece6da', wing: '#a59b8e', mid: '#7a7166', head: '#c9c0b2', beak: '#9a8460', bill: 'short', tail: 3, upright: 0.15, legC: '#a89a84' }),
  secretary_bird: feathered({ r: 5.4, span: 50, leg: 18, neck: 6, c: '#b9bdc0', wing: '#aab0b4', mid: '#2a2a2c', tip: '#1f1f21', head: '#c6c9cb', face: '#e8752c', beak: '#8f979c', bill: 'hook', tail: 15, tailC: '#8f9599', crest: '#1f1f21', crown: 'fan', upright: 0.35, legC: '#d8a48c' }),
  african_penguin: (p, f) => penguin(p, f).grow(0.78, true),
  dodo: feathered({ r: 8.4, span: 14, leg: 6, neck: 5, c: '#8c8c8e', belly: '#b9b7b0', wing: '#a3a3a4', mid: '#e2dccb', head: '#a2a09c', face: '#cdb89a', beak: '#b9a24c', bill: 'hook', tail: 5, tailC: '#efe9da', upright: 0.3, legC: '#d9b44a' }),
  terror_bird: feathered({ r: 11, span: 26, leg: 20, neck: 15, c: '#7c4a2a', belly: '#d9bb8c', wing: '#8d5a34', mid: '#5b331b', head: '#a9612f', face: '#d9852f', beak: '#e0c27a', bill: 'hook', tail: 9, crest: '#3f2413', crown: 'fan', upright: 0.25, legC: '#b99a5c' }),
  // More dinosaurs
  brachiosaurus: Q({ ...sauropod, L: 50, H: 29, W: 23, leg: 27, lr: 5.2, neck: 56, na: 66, nr: 5.4, head: 5, slope: 9, c: '#8a8f6a', belly: '#d2cda4', dark: '#545a3d', tl: 38 }),
  diplodocus: Q({ ...sauropod, L: 52, H: 22, W: 18, leg: 18, lr: 4.2, neck: 50, na: 24, nr: 4, head: 4, c: '#8f7b66', belly: '#d8cab0', dark: '#57483a', tl: 68 }),
  amargasaurus: Q({ ...sauropod, L: 36, H: 19, W: 15, leg: 14, lr: 3.4, neck: 27, na: 40, nr: 3.6, head: 3.6, c: '#5f8a7a', belly: '#d9dcb8', dark: '#335247', tl: 36, spines: '#dd7a35' }),
  carnotaurus: T({ size: 44, c: '#a34a2e', belly: '#e6cda0', dark: '#52201a', coat: 'mottle', jaw: 0.22, arm: 0.06, brow: '#3a2a20' }),
  giganotosaurus: T({ size: 58, c: '#5b6470', belly: '#d9d3bc', dark: '#272d36', coat: 'stripes', jaw: 0.33, arm: 0.12, neck: 0.25 }),
  carcharodontosaurus: T({ size: 54, c: '#a98d4c', belly: '#eee0b4', dark: '#5f4a22', coat: 'stripes', jaw: 0.34, arm: 0.12 }),
  baryonyx: T({ size: 42, c: '#4f7d78', belly: '#dfe2c0', dark: '#28453f', coat: 'mottle', jaw: 0.36, arm: 0.24, claws: 0.07 }),
  dilophosaurus: T({ size: 36, c: '#5d7a3c', belly: '#e0d9a0', dark: '#2f4120', coat: 'stripes', jaw: 0.25, neck: 0.36, crests: '#e0562c' }),
  utahraptor: T({ size: 37, c: '#4b4a55', belly: '#d8cfbd', dark: '#1f1f27', coat: 'stripes', feather: '#7f3a2c', jaw: 0.26, arm: 0.22 }),
  deinonychus: T({ size: 28, c: '#c0904a', belly: '#f0e0b4', dark: '#6b4420', coat: 'stripes', feather: '#3a2c24', jaw: 0.27, arm: 0.2 }),
  therizinosaurus: T({ size: 48, c: '#8a7a5a', belly: '#dccfa8', dark: '#4a3f2c', coat: 'mottle', feather: '#a78a54', neck: 0.56, beak: '#5a4c36', jaw: 0.17, arm: 0.2, claws: 0.24 }),
  oviraptor: T({ size: 22, c: '#3f7f8c', belly: '#ead8b0', dark: '#1f474f', feather: '#d08a34', neck: 0.34, beak: '#e0c060', jaw: 0.15, crests: '#e0703a' }),
  compsognathus: T({ size: 15, c: '#6f9a3e', belly: '#e9e4ae', dark: '#3c5a20', coat: 'stripes', neck: 0.34, jaw: 0.24 }),
  deinocheirus: T({ size: 50, c: '#9c7146', belly: '#ecd6a8', dark: '#55381f', coat: 'mottle', feather: '#c9a25c', neck: 0.44, beak: '#4f4234', jaw: 0.26, arm: 0.28, claws: 0.08, hump: '#b5542c' }),
  pachycephalosaurus: T({ size: 30, c: '#8d6f4b', belly: '#e6d5aa', dark: '#4c3920', coat: 'mottle', neck: 0.3, beak: '#6a553a', jaw: 0.17, arm: 0.13, dome: '#d8893c' }),
  parasaurolophus: Q({ ...ornitho, L: 33, c: '#b38a42', belly: '#efdfb0', dark: '#6b4a1e', pipe: '#c2482e', neck: 13 }),
  corythosaurus: Q({ ...ornitho, L: 33, c: '#5f8f6a', belly: '#dfe0b4', dark: '#31523a', frill: '#dc8a34', head: 4.4 }),
  maiasaura: Q({ ...ornitho, L: 32, c: '#9a7f66', belly: '#e8dabd', dark: '#574433' }),
  ouranosaurus: Q({ ...ornitho, L: 31, c: '#7f8fa0', belly: '#e4dfc8', dark: '#465463', spines: '#d8683a' }),
  protoceratops: Q({ ...cera, L: 21, H: 11, W: 10, leg: 6, lr: 2.1, neck: 3, nr: 3.8, head: 4.2, snout: 3.4, tl: 13, c: '#c09a5c', dark: '#77572c', horn: 'none', frill: '#d86f3c' }),
  psittacosaurus: Q({ ...ornitho, L: 17, H: 8.4, W: 6.8, leg: 7.4, lr: 1.5, neck: 5, nr: 2.2, head: 3.1, snout: 2, tl: 17, c: '#6e7a3a', dark: '#39421c', belly: '#dfd29a' }),
  pachyrhinosaurus: Q({ ...cera, L: 37, H: 20, c: '#6b7f73', dark: '#36463d', belly: '#d8d8bd', horn: 'spikes', frill: '#c9683a', hornC: '#e9dcc0' }),
  torosaurus: Q({ ...cera, L: 41, H: 22, c: '#86603f', dark: '#452d1a', frill: '#d9a53c', head: 7 }),
  euoplocephalus: Q({ ...cera, L: 32, H: 14, W: 18, leg: 6.6, frill: undefined, horn: 'none', plates: 'armour', tail: 'club', tl: 21, head: 4.6, snout: 2.6, c: '#5f6b4a', dark: '#323a26', hornC: '#c4bd94' }),
  huayangosaurus: Q({ ...cera, L: 27, H: 14, leg: 9, frill: undefined, horn: 'none', plates: 'stego', tail: 'thagomizer', tl: 21, head: 3.3, snout: 3, nr: 3.4, neck: 7, c: '#a87a3c', dark: '#5f401c', hornC: '#4f7f9a' }),
  // Before and after the dinosaurs
  dimetrodon: (p, f) => {
    const m = crawler(44, '#7a5a38', '#dcc594', p, f, 0.07, false);
    for (let i = 0; i < 17; i++) { const u = i / 16; const h = Math.sin(u * Math.PI) * 17 + 2; m.limb([9 - u * 22, 0, 6], [9 - u * 22, 0, 6 + h], 1.15, 0.7, flat(i % 2 ? '#d2562e' : '#e59a3f')); }
    return m;
  },
  titanoboa: (p, f) => snake({ L: 130, r: 5.6, c: '#6b5a34', dark: '#2c2415', marks: 'saddles' }, p, f),
  glyptodon: (p, f) => tortoise(50, '#8d7c5c', '#a58a66', p, f),
  dire_wolf: Q({ ...hound, L: 28, H: 11, W: 9.4, leg: 11.5, lr: 1.9, neck: 7, nr: 3.9, head: 4.3, snout: 4, c: '#6a5c4c', belly: '#c9b99c', coat: 'saddle', dark: '#2f2822', tl: 14 }),
  cave_bear: Q({ ...bear, L: 38, H: 21, W: 18, leg: 11, lr: 3.9, nr: 6.6, head: 6.6, c: '#8d6a46', mane: 'shag', maneC: '#765638', slope: 3 }),
  cave_lion: Q({ ...cat, L: 33, H: 12.6, W: 11.4, leg: 11, lr: 2.3, head: 5.2, c: '#cdb78c', belly: '#f0e6ce', tail: 'tuft', mane: 'crest', maneC: '#b59b6c' }),
  megaloceros: Q({ ...deer, L: 31, H: 15, W: 11.5, leg: 16, lr: 2, neck: 11, na: 44, nr: 4.4, head: 4.3, snout: 5, c: '#8a5f3c', belly: '#e2cda8', horn: 'palm', hornC: '#c7ab7a', hump: 4, tail: 'stub' }),
  entelodon: Q({ L: 30, H: 15, W: 11.6, leg: 12, lr: 2.2, neck: 6, na: 4, nr: 5.4, head: 5.6, snout: 7, c: '#6e5240', belly: '#b8987a', dark: '#33241b', ear: 'small', tail: 'tuft', tl: 9, tusk: 3, mane: 'crest', maneC: '#2f2018', slope: 2 }),
  paraceratherium: Q({ L: 52, H: 31, W: 25, leg: 31, lr: 5.2, neck: 26, na: 46, nr: 7.4, head: 6.6, snout: 7.4, c: '#8b8175', belly: '#b3a897', dark: '#4b443c', ear: 'round', tail: 'tuft', tl: 15, slope: 4 }),
  // More life under water
  clownfish: still((f) => shoal((k) => discFish('#ef7a22', '#fbfaf4', '#ef7a22', 0.72, k, 1.6), [[9, 3, 6], [-3, -7, 11], [-5, 8, 3], [6, -2, 17], [-12, 1, 9]], 0.62, f)),
  blue_tang: still((f) => shoal((k) => discFish('#2450c8', '#141d4e', '#f2cf2e', 0.95, k, 0.8), [[9, 3, 4], [-3, -8, 9], [-6, 8, 2], [5, -2, 16], [-13, 0, 8]], 0.66, f)),
  queen_angelfish: still((f) => shoal((k) => discFish('#f0c63a', '#2f7fd0', '#f4dc4a', 1.4, k, 1), [[7, 4, 2], [-7, -6, 8], [-5, 9, 12]], 0.85, f)),
  red_bellied_piranha: still((f) => shoal((k) => swimmer({ L: 15, fat: 0.5, c: '#a04a3a', belly: '#e0552f', dark: '#2c343a', dorsal: 0.1, nose: 'round', fin: 0.1 }, k), [[8, 4, 1], [-4, -7, 6], [-6, 9, 9], [6, -3, 13], [-13, 1, 3]], 0.95, f)),
  lined_seahorse: still((f) => seahorses('#e0a63a', '#fbe3a4', f)),
  ocean_sunfish: still(sunfish),
  japanese_spider_crab: still((f) => crab(8, 30, '#d2622f', '#f0c49a', f)),
  american_lobster: still((f) => crab(7, 13, '#a8341f', '#4c1a14', f, 17)),
  chambered_nautilus: still((f) => nautilus(13, '#f6ead4', '#b3532a', '#e6b98e', f, 1.05)),
  common_cuttlefish: still((f) => cuttlefish('#c9a47a', '#6b4a33', f)),
  moon_jelly: still((f) => tentacled('jelly', '#bcd0ea', f)),
  spotted_eagle_ray: still((f) => ray(f, '#26344a', '#eef3f5')),
  electric_eel: still((f) => eel(f, '#4b4a3e', '#2c2b25', '#d98a3c')),
  leatherback_turtle: still((f) => turtle(48, '#2b3138', '#3b444d', f, false)),
  harbor_seal: E({ L: 30, c: '#8f9496', belly: '#c5c8c6', whisk: true }),
  leopard_seal: E({ L: 42, c: '#5d666e', belly: '#d3d7d6' }),
  dugong: E({ L: 42, c: '#a08a78', belly: '#c9b6a4', paddle: true }),
  amazon_river_dolphin: S({ L: 35, fat: 0.3, c: '#e59aa0', belly: '#f7d2d0', fluke: true, dorsal: 0.04, nose: 'beak', fin: 0.2 }),
  commersons_dolphin: S({ L: 28, fat: 0.34, c: '#1f2429', belly: '#f6f7f4', coat: 'orca', fluke: true, dorsal: 0.1, nose: 'round' }),
  long_finned_pilot_whale: S({ L: 50, fat: 0.31, c: '#22262b', belly: '#5d646a', fluke: true, dorsal: 0.1, nose: 'blunt', fin: 0.24 }),
  blue_whale: S({ L: 88, fat: 0.26, c: '#4c7391', belly: '#a9c0cc', dark: '#355468', coat: 'mottle', fluke: true, dorsal: 0.03, nose: 'bow', fin: 0.14 }),
  basking_shark: S({ L: 60, fat: 0.27, c: '#5b5750', belly: '#b5afa4', dark: '#3a3733', coat: 'mottle', dorsal: 0.14, nose: 'bow' }),
  thresher_shark: (p, f) => { const m = S({ L: 40, fat: 0.28, c: '#5a5f86', belly: '#f0f1ef', dorsal: 0.13, nose: 'point', fin: 0.22 })(p, f); const w = f < 0 ? 0 : Math.sin((f / WALK_FRAMES) * Math.PI * 2 - 3); return m.tube([[-17, 0, 9], [-32, w * 4, 17], [-50, w * 9, 22]], [1.5, 1.4, 0.5], flat('#5a5f86')); },
  leopard_shark: S({ L: 36, fat: 0.22, c: '#a5a08c', belly: '#f0ede0', dark: '#4c4638', coat: 'stripes', dorsal: 0.12, nose: 'round' }),
  nurse_shark: S({ L: 42, fat: 0.26, c: '#9a7048', belly: '#dcc19c', dorsal: 0.1, nose: 'blunt' }),
  arapaima: S({ L: 46, fat: 0.24, c: '#5a6b58', belly: '#c9573f', dark: '#9a3324', coat: 'mottle', dorsal: 0.05, nose: 'round', fin: 0.08 }),
  white_sturgeon: S({ L: 46, fat: 0.23, c: '#7f8a8c', belly: '#ecebe2', dark: '#55605f', coat: 'mottle', dorsal: 0.06, nose: 'point', fin: 0.1 }),
  // Old seas
  mosasaurus: still((f) => seaReptile({ L: 92, neck: 0.1, head: 0.22, c: '#3c5f74', belly: '#dbe3da', dark: '#1d3240', fluke: true, girth: 0.1 }, f)),
  megalodon: S({ L: 82, fat: 0.31, c: '#5f6c78', belly: '#eef0ec', dorsal: 0.17, nose: 'point', fin: 0.2 }),
  ichthyosaurus: S({ L: 40, fat: 0.31, c: '#3f6b7f', belly: '#e0e8e2', dark: '#254250', coat: 'mottle', dorsal: 0.14, nose: 'beak', fin: 0.18 }),
  liopleurodon: still((f) => seaReptile({ L: 70, neck: 0.12, head: 0.27, c: '#2f3c42', belly: '#eee9d6', dark: '#131a1d', girth: 0.13 }, f)),
  elasmosaurus: still((f) => seaReptile({ L: 62, neck: 0.95, head: 0.11, c: '#5f8a76', belly: '#e6e6c8', dark: '#30503f', girth: 0.14 }, f)),
  dunkleosteus: (p, f) => {
    const m = S({ L: 56, fat: 0.36, c: '#6b5b45', belly: '#cdbd98', dark: '#3c3224', coat: 'mottle', nose: 'blunt', fin: 0.14, dorsal: 0.06 })(p, f);
    m.ball([14, 0, 14], [13, 10.6, 11], (x, _y, z) => (Math.abs(Math.sin(x * 0.42)) < 0.14 || Math.abs(Math.sin(z * 0.34 + 1)) < 0.1 ? rgb('#3c3224') : rgb('#9a8460')));
    m.limb([22, 0, 14.5], [29, 0, 12], 5, 2.4, flat('#a8926c')).limb([20, 0, 6.6], [27.5, 0, 6.8], 3.6, 1.7, flat('#8d7754'));
    return m.pair((s) => { m.limb([28, s * 1.5, 11], [28.4, s * 1.4, 7.6], 1.3, 0.4, flat('#f3ead0')); m.ball([21, s * 7.6, 17], 1.9, flat('#d9b23c')); m.ball([21.9, s * 8.6, 17.2], 1, EYE); });
  },
  helicoprion: (p, f) => {
    const m = S({ L: 48, fat: 0.25, c: '#556f6a', belly: '#dde4d6', dark: '#2f4642', coat: 'mottle', dorsal: 0.15, nose: 'point' })(p, f);
    m.limb([19, 0, 4.6], [26, 0, 4.4], 2.2, 1.5, flat('#c9d2c2'));
    for (let i = 0; i < 22; i++) { const a = i * 0.46; const r = 3.4 - i * 0.11; m.ball([24 + Math.cos(a) * r, 0, 6 + Math.sin(a) * r], [0.9, 0.5, 0.9], flat('#f8f2de')); }
    return m;
  },
  archelon: still((f) => turtle(66, '#5c4a33', '#6f6a52', f, false)),
  ammonite: still((f) => nautilus(15, '#c98f4a', '#7a4526', '#d98a72', f, 2.3)),
  coelacanth: S({ L: 42, fat: 0.33, c: '#3a4d78', belly: '#6f86ae', dark: '#dfe6ee', coat: 'spots', nose: 'round', dorsal: 0.1, fin: 0.16 }),
};

/** Walking frames run 0..WALK_FRAMES-1; frame -1 is standing still. */
export function buildAnimalModel(speciesId: string, pose: Pose, frame: number): Model {
  const build = SPECIES[speciesId];
  if (build) return build(pose, frame);
  const cfg = ANIMAL_CATALOG[speciesId];
  return quadruped({ ...deer, c: cfg?.primaryColor ?? '#a07a4c', horn: 'none' }, pose, frame);
}

export const MODELLED_SPECIES: readonly string[] = Object.keys(SPECIES);
