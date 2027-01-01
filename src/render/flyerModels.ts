import { flat, mix, Model, rgb, type Paint, type Vec3 } from './model3d';

/** Animals with wings: original models with one pose for the ground and one for the air. */
export type FlyerPose = 'walk' | 'graze' | 'sleep' | 'fly';
type FlyerBuilder = (pose: FlyerPose, frame: number) => Model;

const FRAMES = 6;
const EYE = flat('#15110d');
const turn = (frame: number) => (frame < 0 ? 0 : (frame / FRAMES) * Math.PI * 2);

interface Feathered {
  /** Radius of the body, and wing tip to wing tip. */
  r: number;
  span: number;
  leg: number;
  neck: number;
  c: string;
  belly?: string;
  wing: string;
  mid?: string;
  tip?: string;
  head?: string;
  face?: string;
  beak: string;
  bill: 'hook' | 'short' | 'long' | 'curved' | 'toucan' | 'hornbill' | 'pouch' | 'puffin' | 'snout';
  legC?: string;
  tail: number;
  tailC?: string;
  crest?: string;
  crown?: 'fan' | 'up' | 'spikes';
  /** Peacock: a long train behind, spread in a fan now and then. */
  train?: boolean;
  /** Small flight feathers on the legs, as some early gliders had. */
  legWings?: boolean;
  /** Stands tall rather than level. */
  upright?: number;
  ruff?: string;
}

/** A wing as a row of flat pieces, so that it can bend. `lift` raises the tip, `back` sweeps it. */
function spread(m: Model, root: Vec3, s: 1 | -1, half: number, chord: number, lift: number, back: number, paint: (t: number, fore: number) => Paint): void {
  const n = 16;
  for (let i = 0; i < n; i++) {
    const t = i / (n - 1);
    const bend = t < 0.45 ? t * 1.15 : 0.5175 + (t - 0.45) * 0.72;
    const y = root[1] + s * half * t;
    const z = root[2] + lift * half * bend;
    const c = chord * (t < 0.55 ? 1 : 1 - (t - 0.55) * 1.35);
    const x = root[0] - back * t * t * half + (t < 0.45 ? t * chord * 0.5 : chord * 0.225);
    m.ball([x, y, z], [c * 0.55, (half / n) * 1.15, 0.9], paint(t, 1));
    m.ball([x - c * 0.6, y, z - 0.25], [c * 0.5, (half / n) * 1.15, 0.55], paint(t, 0));
  }
}

export function feathered(b: Feathered): FlyerBuilder {
  const body = rgb(b.c);
  const belly = rgb(b.belly ?? b.c);
  const wingPaint = (t: number, fore: number): Paint => {
    const c = t > 0.72 && b.tip ? b.tip : fore ? b.wing : (b.mid ?? b.wing);
    return flat(c);
  };
  const head = (m: Model, at: Vec3, level: boolean): void => {
    const r = b.r * (b.bill === 'toucan' || b.bill === 'hornbill' || b.bill === 'puffin' ? 0.62 : 0.56);
    const hc = flat(b.head ?? b.c);
    const d = flat(b.beak);
    m.ball(at, [r * 1.06, r * 0.94, r], hc);
    if (b.face) m.pair((s) => m.ball([at[0] + r * 0.42, at[1] + s * r * 0.5, at[2]], [r * 0.6, r * 0.52, r * 0.62], flat(b.face!)));
    const x = at[0] + r * 0.8;
    const [, y, z] = at;
    if (b.bill === 'hook') {
      m.limb([x - r * 0.1, y, z + r * 0.08], [x + r * 0.55, y, z - r * 0.05], r * 0.42, r * 0.26, d);
      m.limb([x + r * 0.55, y, z - r * 0.05], [x + r * 0.62, y, z - r * 0.55], r * 0.25, r * 0.08, d);
    } else if (b.bill === 'short') m.limb([x, y, z], [x + r * 0.95, y, z - r * 0.1], r * 0.3, r * 0.1, d);
    else if (b.bill === 'snout') {
      m.limb([x - r * 0.2, y, z], [x + r * 1, y, z - r * 0.15], r * 0.5, r * 0.28, flat(b.head ?? b.c));
      for (let i = 0; i < 3; i++) m.pair((s) => m.ball([x + r * (0.3 + i * 0.3), y + s * r * 0.3, z - r * 0.36], 0.35, flat('#f3ecd6')));
    } else if (b.bill === 'long') m.limb([x, y, z], [x + r * 2.4, y, z - r * 0.35], r * 0.26, r * 0.07, d);
    else if (b.bill === 'curved') m.tube([[x, y, z], [x + r * 1.5, y, z - r * 0.2], [x + r * 2.5, y, z - r * 1.15]], [r * 0.25, r * 0.17, r * 0.07], d);
    else if (b.bill === 'toucan' || b.bill === 'hornbill') {
      const long: Paint = (px) => (px > x + r * 2 ? rgb('#1d1714') : rgb(b.beak));
      m.tube([[x - r * 0.15, y, z + r * 0.05], [x + r * 1.25, y, z + r * 0.12], [x + r * 2.4, y, z - r * 0.5]], [r * 0.56, r * 0.5, r * 0.16], long);
      if (b.bill === 'hornbill') m.ball([x + r * 0.45, y, z + r * 0.72], [r * 1.05, r * 0.4, r * 0.34], flat('#f2b632'));
    } else if (b.bill === 'puffin') {
      const bands: Paint = (px) => (px < x + r * 0.35 ? rgb('#48505c') : px < x + r * 0.52 ? rgb('#f3e2a0') : rgb(b.beak));
      m.ball([x + r * 0.4, y, z - r * 0.08], [r * 0.85, r * 0.24, r * 0.56], bands);
    } else {
      m.limb([x, y, z], [x + r * 3.1, y, z - r * 0.8], r * 0.26, r * 0.14, d);
      m.ball([x + r * 1.5, y, z - r * 0.95], [r * 1.5, r * 0.34, r * 0.55], flat('#e9a23c'), level ? 0 : 0.2);
    }
    m.pair((s) => m.ball([at[0] + r * 0.45, at[1] + s * r * 0.88, at[2] + r * 0.24], Math.max(0.55, r * 0.17), EYE));
    if (b.crest) {
      const cp = flat(b.crest);
      if (b.crown === 'spikes') {
        for (let i = 0; i < 7; i++) {
          const a = (i / 6 - 0.5) * 1.9;
          m.limb([at[0] - r * 0.2, at[1], at[2] + r * 0.7], [at[0] - r * 0.5, at[1] + Math.sin(a) * r * 1.7, at[2] + r * (0.9 + Math.cos(a) * 1.2)], 0.45, 0.45, cp);
        }
      } else if (b.crown === 'fan') {
        for (let i = 0; i < 5; i++) m.limb([at[0], at[1], at[2] + r * 0.7], [at[0] - r * (0.1 + i * 0.34), at[1], at[2] + r * (2.1 - i * 0.24)], 0.55, 0.85, cp);
      } else m.limb([at[0] + r * 0.1, at[1], at[2] + r * 0.7], [at[0] - r * 1.5, at[1], at[2] + r * 1.15], r * 0.34, r * 0.1, cp);
    }
  };

  const draw: FlyerBuilder = (pose, frame) => {
    const m = new Model();
    const ph = turn(frame);
    const r = b.r;
    if (pose === 'fly') {
      const beat = Math.sin(ph);
      const z = r * 2.2 - beat * r * 0.3;
      const trunk: Paint = (_x, _y, pz) => (pz < z - r * 0.15 ? belly : body);
      m.ball([0, 0, z], [r * 1.75, r * 0.9, r * 0.86], trunk);
      m.ball([-r * 1.5, 0, z + r * 0.1], [r * 1.15, r * 0.55, r * 0.45], flat(b.c));
      // Tail, fanned out a little
      const tc = flat(b.tailC ?? b.c);
      for (let k = -2; k <= 2; k++) m.limb([-r * 2, k * r * 0.12, z + r * 0.1], [-r * 2 - b.tail, k * (r * 0.22 + b.tail * 0.07), z - r * 0.05], r * 0.22, r * 0.16, tc);
      m.pair((s) => spread(m, [r * 0.55, s * r * 0.55, z + r * 0.4], s, b.span / 2 - r * 0.5, r * 1.35 + b.span * 0.045, 0.16 + beat * 0.62, 0.16, wingPaint));
      if (b.legWings) m.pair((s) => spread(m, [-r * 1.2, s * r * 0.4, z - r * 0.2], s, b.span * 0.24, r * 1.1, 0.02 + beat * 0.15, 0.3, wingPaint));
      const reach = b.neck * 0.75;
      const at: Vec3 = [r * 1.5 + reach, 0, z + r * 0.35];
      m.tube([[r * 1.1, 0, z + r * 0.1], [r * 1.4 + reach * 0.5, 0, z + r * (b.bill === 'pouch' ? 0.7 : 0.25)], at], [r * 0.6, r * 0.34, r * 0.34], flat(b.head ?? b.c));
      if (b.ruff) m.ball([r * 1.35, 0, z + r * 0.15], [r * 0.3, r * 0.62, r * 0.62], flat(b.ruff));
      head(m, at, true);
      m.pair((s) => m.limb([-r * 0.9, s * r * 0.3, z - r * 0.5], [-r * 1.5 - b.leg * 0.45, s * r * 0.3, z - r * 0.45], r * 0.12, r * 0.09, flat(b.legC ?? '#8a7350')));
      return m;
    }
    const rest = pose === 'sleep';
    const lean = b.upright ?? 0.45;
    const z = (rest ? 0 : b.leg) + r * 0.95;
    const tail = rest ? z : z - Math.sin(lean) * r * 0.9;
    const front: Vec3 = [r * 0.7 * Math.cos(lean), 0, z + r * 0.8 * Math.sin(lean)];
    const trunk: Paint = (px, _y, pz) => (px * Math.cos(lean * 1.2) - (pz - z) * 0.9 > r * 0.25 ? belly : body);
    m.limb([-r * 0.7 * Math.cos(lean), 0, tail], front, r * 0.86, r * 0.84, trunk);
    const tc = flat(b.tailC ?? b.c);
    const drop = Math.min(b.tail * Math.sin(lean) * 0.9, tail - 0.8);
    if (b.train) {
      // A train of eyed feathers, raised into a fan while it grazes
      const fan = pose === 'graze';
      for (let i = 0; i < 15; i++) {
        const a = (i / 14 - 0.5) * (fan ? 2.9 : 0.55);
        const L = b.tail * (fan ? 0.95 : 1.25);
        const end: Vec3 = fan ? [-r * 1.1, Math.sin(a) * L, z + Math.cos(a) * L] : [-r - L * Math.cos(a), Math.sin(a) * L, Math.max(1, z * 0.35)];
        m.limb([-r * 0.9, 0, z], end, 0.8, fan ? 1.5 : 1.1, flat(i % 2 ? '#2f8a5a' : '#3fa56a'));
        m.ball([end[0] + 0.5, end[1], end[2]], fan ? 1.75 : 1.2, flat('#2a5fb8'));
        m.ball([end[0] + 1.3, end[1], end[2]], fan ? 0.95 : 0.6, flat('#e0b040'));
      }
    } else for (let k = -1; k <= 1; k++) m.limb([-r * 0.9, k * r * 0.2, tail], [-r * 0.9 - b.tail * Math.cos(lean), k * r * 0.34, tail - Math.max(0, drop)], r * 0.3, r * 0.2, tc);
    // Folded wings
    m.pair((s) => {
      m.limb([front[0] * 0.7, s * r * 0.68, front[2] - r * 0.1], [-r * 1.15 * Math.cos(lean), s * r * 0.5, tail + r * 0.05], r * 0.5, r * 0.26, flat(b.wing));
      if (b.mid) m.limb([-r * 0.1, s * r * 0.82, z], [-r * 1.05, s * r * 0.62, tail + r * 0.02], r * 0.34, r * 0.18, flat(b.mid));
      if (b.tip) m.limb([-r * 0.9 * Math.cos(lean), s * r * 0.5, tail + r * 0.02], [-r * 1.7 * Math.cos(lean), s * r * 0.26, Math.max(0.8, tail - r * 0.35)], r * 0.25, r * 0.1, flat(b.tip));
    });
    if (!rest) m.pair((s) => {
      const sw = frame < 0 ? 0 : Math.sin(ph + (s > 0 ? 0 : Math.PI));
      const y = s * r * 0.36;
      const foot: Vec3 = [sw * b.leg * 0.34 + r * 0.1, y, 0.7];
      m.tube([[0, y, z - r * 0.5], [sw * b.leg * 0.12 - b.leg * 0.06, y, b.leg * 0.5 + 0.5], foot], [r * 0.2, r * 0.11, r * 0.11], flat(b.legC ?? '#8a7350'));
      m.ball([foot[0] + r * 0.16, y, 0.6], [Math.max(1.1, r * 0.34), Math.max(0.8, r * 0.22), 0.55], flat(b.legC ?? '#8a7350'));
      if (b.legWings) m.ball([-r * 0.5, y * 1.5, b.leg * 0.6], [r * 0.6, 0.7, b.leg * 0.4], flat(b.wing));
    });
    const low = pose !== 'walk';
    const at: Vec3 = low
      ? [front[0] + b.neck * 0.62 + r * 0.45, 0, Math.max(r * 0.5, front[2] - b.neck * 0.55 - r * (rest ? 0.1 : 0.4))]
      : [front[0] + b.neck * 0.22 + r * 0.2, 0, front[2] + b.neck + r * 0.55];
    const bow = b.bill === 'pouch' || b.bill === 'curved' ? 0.42 : 0.16;
    m.tube([front, [front[0] + b.neck * bow, 0, (front[2] + at[2]) / 2], at], [r * 0.6, r * 0.36, r * 0.36], flat(b.head ?? b.c));
    if (b.ruff) m.ball([front[0] + r * 0.1, 0, front[2] + r * 0.45], [r * 0.6, r * 0.66, r * 0.26], flat(b.ruff));
    head(m, at, false);
    return m;
  };
  // True to size, the little ones would be lost on the map
  const k = b.r < 4.5 ? 1.25 : 1;
  return (pose, frame) => draw(pose, frame).grow(k, true);
}

interface Ptero {
  r: number;
  span: number;
  /** Shoulder height when walking on all fours. */
  stand: number;
  neck: number;
  beak: number;
  c: string;
  belly: string;
  skin: string;
  crest?: string;
  crestShape?: 'back' | 'sail' | 'knob';
  beakC?: string;
  /** Long tail with a vane at its end. */
  tail?: number;
  teeth?: boolean;
  headR?: number;
}

/** Pterosaurs: skin wings on one long finger. They walk on their feet and folded hands. */
function pterosaur(p: Ptero): FlyerBuilder {
  const c = flat(p.c);
  const hr = p.headR ?? p.r * 0.62;
  const skin = rgb(p.skin);
  const vein = mix(skin, rgb(p.c), 0.55);
  const head = (m: Model, at: Vec3, dip: number): void => {
    const [x, y, z] = at;
    m.ball(at, [hr * 1.25, hr * 0.78, hr * 0.9], c);
    const end: Vec3 = [x + p.beak, y, z - p.beak * dip];
    const bc = flat(p.beakC ?? p.c);
    m.limb([x + hr * 0.5, y, z + hr * 0.1], end, hr * 0.56, hr * 0.12, bc);
    m.limb([x + hr * 0.5, y, z - hr * 0.35], [end[0] * 0.97 + x * 0.03, y, end[2] - hr * 0.3], hr * 0.34, hr * 0.1, flat(p.belly));
    if (p.teeth) for (let i = 0; i < 5; i++) m.pair((s) => m.ball([x + hr + (p.beak - hr) * (i / 5), y + s * hr * 0.3, z - p.beak * dip * (i / 5) - hr * 0.25], 0.5, flat('#f5eeda')));
    if (p.crest) {
      const cc = flat(p.crest);
      if (p.crestShape === 'sail') for (let i = 0; i < 9; i++) {
        const u = i / 8;
        const h = hr * (1.1 + Math.sin(u * Math.PI * 0.8 + 0.5) * 2.5);
        m.ball([x + hr * 1.9 - u * hr * 3.5, y, z + h * 0.5], [hr * 0.42, 0.9, h * 0.55], flat(i % 2 ? p.crest : mix2(p.crest, p.c)));
      }
      else if (p.crestShape === 'knob') m.ball([x + hr * 0.2, y, z + hr * 0.95], [hr * 1.15, hr * 0.28, hr * 0.5], cc);
      else m.tube([[x - hr * 0.2, y, z + hr * 0.35], [x - p.beak * 0.42, y, z + p.beak * 0.3], [x - p.beak * 0.82, y, z + p.beak * 0.42]], [hr * 0.5, hr * 0.34, hr * 0.1], cc);
    }
    m.pair((s) => m.ball([x + hr * 0.35, y + s * hr * 0.7, z + hr * 0.3], Math.max(0.6, hr * 0.17), EYE));
  };
  const tail = (m: Model, z: number, w: number): void => {
    if (!p.tail) return void m.limb([-p.r * 1.6, 0, z], [-p.r * 2.5, 0, z - 1], p.r * 0.25, p.r * 0.08, c);
    m.tube([[-p.r * 1.5, 0, z], [-p.r * 1.5 - p.tail * 0.5, w, z + 1], [-p.r * 1.5 - p.tail, w * 2, z]], [p.r * 0.26, p.r * 0.14, p.r * 0.1], c);
    m.ball([-p.r * 1.5 - p.tail, w * 2, z], [p.r * 0.95, 0.7, p.r * 0.5], flat(p.crest ?? p.skin));
  };

  return (pose, frame) => {
    const m = new Model();
    const ph = turn(frame);
    const r = p.r;
    if (pose === 'fly') {
      const beat = Math.sin(ph);
      const z = r * 2.4 - beat * r * 0.35;
      const trunk: Paint = (_x, _y, pz) => (pz < z - r * 0.2 ? rgb(p.belly) : rgb(p.c));
      m.ball([0, 0, z], [r * 1.9, r * 0.85, r * 0.8], trunk);
      tail(m, z, beat * r * 0.4);
      const half = p.span / 2 - r * 0.5;
      m.pair((s) => {
        const n = 20;
        for (let i = 0; i < n; i++) {
          const t = i / (n - 1);
          const bend = t < 0.4 ? t * 1.25 : 0.5 + (t - 0.4) * 0.62;
          const y = s * (r * 0.5 + half * t);
          const zz = z + r * 0.35 + (0.14 + beat * 0.6) * half * bend;
          // Leading edge runs forward to the wrist, then far back to the tip
          const lead = r * 0.7 + (t < 0.4 ? t * half * 0.34 : 0.136 * half - (t - 0.4) * half * 0.62);
          const chord = (r * 1.5 + half * 0.2) * (1 - t * 0.9);
          m.ball([lead, y, zz], [r * 0.24 * (1.2 - t), (half / n) * 1.2, r * 0.22 * (1.25 - t)], c);
          const web: Paint = (px) => (Math.sin(px * 0.9 + t * 20) > 0.8 ? vein : skin);
          m.ball([lead - chord * 0.5, y, zz - 0.3], [chord * 0.53, (half / n) * 1.2, 0.6], web);
        }
      });
      const at: Vec3 = [r * 1.5 + p.neck * 0.8, 0, z + r * 0.5 + p.neck * 0.25];
      m.limb([r * 1.2, 0, z + r * 0.2], at, r * 0.45, hr * 0.5, c);
      head(m, at, 0.1);
      m.pair((s) => m.limb([-r * 1.3, s * r * 0.35, z - r * 0.2], [-r * 2.5, s * r * 0.5, z - r * 0.2], r * 0.18, r * 0.1, c));
      return m;
    }
    const rest = pose === 'sleep';
    const low = pose !== 'walk';
    const sh = rest ? r * 1.1 : p.stand;
    const hip = rest ? r * 0.9 : p.stand * 0.72;
    const trunk: Paint = (px, _y, pz) => (pz < hip + (sh - hip) * (px / (r * 3) + 0.5) - r * 0.25 ? rgb(p.belly) : rgb(p.c));
    m.limb([-r * 1.3, 0, hip], [r * 1.2, 0, sh], r * 0.72, r * 0.84, trunk);
    tail(m, hip, 0);
    m.pair((s) => {
      const step = frame < 0 || rest ? 0 : Math.sin(ph + (s > 0 ? 0 : Math.PI));
      const hand: Vec3 = [r * 1.5 + step * r * 0.55, s * r * 1.15, 0.7];
      const elbow: Vec3 = [r * 0.5 + step * r * 0.2, s * r * 1.25, sh * 0.62];
      m.tube([[r * 0.95, s * r * 0.7, sh], elbow, hand], [r * 0.3, r * 0.22, r * 0.17], c);
      m.ball([hand[0] + r * 0.15, hand[1], 0.6], [r * 0.34, r * 0.22, 0.6], c);
      // The long wing finger, folded up along the body
      const tip: Vec3 = [-r * 1.2 - p.span * 0.1, s * r * 1.15, rest ? r * 0.9 : sh * 1.02 + p.span * 0.05];
      m.limb([hand[0] - r * 0.1, hand[1], rest ? r * 0.6 : sh * 0.3], tip, r * 0.16, r * 0.08, c);
      for (let i = 0; i < 9; i++) {
        const u = i / 8;
        const x = hand[0] - r * 0.3 + (tip[0] - hand[0]) * u;
        const top = (rest ? r * 0.6 : sh * 0.3) + (tip[2] - (rest ? r * 0.6 : sh * 0.3)) * u;
        const foot = Math.max(1, top - sh * 0.5 * Math.sin((1 - u * 0.85) * Math.PI * 0.55));
        m.ball([x, hand[1] - s * 0.3, (top + foot) / 2], [Math.abs(tip[0] - hand[0]) / 13, 0.7, Math.max(0.8, (top - foot) / 2)], flat(p.skin));
      }
      const back = -step;
      m.tube([[-r * 1.1, s * r * 0.5, hip], [-r * 0.7 + back * r * 0.2, s * r * 0.75, hip * 0.5], [-r * 1.2 + back * r * 0.5, s * r * 0.75, 0.7]], [r * 0.28, r * 0.18, r * 0.13], c);
      m.ball([-r * 1 + back * r * 0.5, s * r * 0.75, 0.6], [r * 0.4, r * 0.2, 0.6], c);
    });
    const at: Vec3 = low
      ? [r * 1.9 + p.neck * 0.75, 0, Math.max(hr, sh - p.neck * (rest ? 0.2 : 0.55))]
      : [r * 1.6 + p.neck * 0.4, 0, sh + p.neck * 0.9];
    m.tube([[r * 1.2, 0, sh], [(r * 1.3 + at[0]) / 2 + r * 0.25, 0, (sh + at[2]) / 2], at], [r * 0.5, hr * 0.62, hr * 0.56], c);
    head(m, at, low ? 0.35 : 0.22);
    return m;
  };
}

const mix2 = (a: string, b: string): string => {
  const [x, y] = [rgb(a), rgb(b)];
  return `#${[0, 1, 2].map((i) => Math.round((x[i] + y[i]) / 2).toString(16).padStart(2, '0')).join('')}`;
};

export const FLYERS: Record<string, FlyerBuilder> = {
  scarlet_macaw: feathered({ r: 3.8, span: 38, leg: 3, neck: 1.5, c: '#d3271f', wing: '#d3271f', mid: '#f0bd2a', tip: '#2560b8', face: '#f2ead9', beak: '#e9dfc6', bill: 'hook', tail: 15, upright: 0.95, legC: '#4b4540' }),
  hyacinth_macaw: feathered({ r: 4.3, span: 43, leg: 3, neck: 1.6, c: '#2547b5', wing: '#2f55c9', mid: '#1f3c9a', tip: '#172c70', face: '#f0c22e', beak: '#262322', bill: 'hook', tail: 16, upright: 0.95, legC: '#3a3634' }),
  sulphur_crested_cockatoo: feathered({ r: 3.9, span: 36, leg: 3, neck: 1.5, c: '#f7f5ec', wing: '#ffffff', mid: '#f3ecc4', beak: '#3a3634', bill: 'hook', tail: 7, crest: '#f2cf33', crown: 'fan', upright: 0.9, legC: '#5b5651' }),
  rainbow_lorikeet: feathered({ r: 3, span: 27, leg: 2.4, neck: 1.2, c: '#3b9c3c', belly: '#e8622a', wing: '#45ab42', mid: '#3b9c3c', tip: '#2c6f2e', head: '#3654c4', beak: '#d93a24', bill: 'hook', tail: 8, upright: 0.85, legC: '#6b6660' }),
  toco_toucan: feathered({ r: 4.2, span: 35, leg: 3.6, neck: 2, c: '#1c1a1d', belly: '#1c1a1d', wing: '#232126', head: '#f6f2e6', beak: '#ef8420', bill: 'toucan', tail: 8, upright: 0.7, legC: '#4f78a8' }),
  great_hornbill: feathered({ r: 5.2, span: 50, leg: 4.4, neck: 4, c: '#201d1d', belly: '#efe9d9', wing: '#262224', mid: '#efe9d9', tip: '#201d1d', head: '#e9cf8a', face: '#201d1d', beak: '#ecc43a', bill: 'hornbill', tail: 13, tailC: '#f1ecdf', upright: 0.6, legC: '#5a564f' }),
  laughing_kookaburra: feathered({ r: 3.6, span: 30, leg: 2.6, neck: 1, c: '#f0e8d8', wing: '#6a4b32', mid: '#4f7fa6', head: '#efe6d3', face: '#5b4130', beak: '#4a4038', bill: 'short', tail: 7, tailC: '#a3552c', upright: 0.65 }),
  harpy_eagle: feathered({ r: 6.2, span: 58, leg: 6, neck: 2, c: '#3c3f45', belly: '#f1efe8', wing: '#43464d', mid: '#7e8288', tip: '#2a2c31', head: '#a9adb2', beak: '#2b2b2d', bill: 'hook', tail: 12, tailC: '#55585f', crest: '#5d6168', crown: 'fan', upright: 0.95, legC: '#e6b72e' }),
  bald_eagle: feathered({ r: 6, span: 62, leg: 5, neck: 2, c: '#3a2517', wing: '#442c1b', mid: '#352114', tip: '#1f140d', head: '#faf8f1', beak: '#f0b427', bill: 'hook', tail: 10, tailC: '#faf8f1', upright: 0.85, legC: '#f0b427' }),
  snowy_owl: feathered({ r: 5.6, span: 48, leg: 2.6, neck: 0.4, c: '#f7f7f4', wing: '#f1f1ee', mid: '#dfe0dd', tip: '#c9cac6', head: '#fbfbf9', beak: '#2b2b2d', bill: 'short', tail: 6, upright: 1.1, legC: '#eceae2' }),
  andean_condor: feathered({ r: 7.2, span: 84, leg: 6, neck: 4, c: '#1d1b1d', wing: '#242225', mid: '#d9d7d0', tip: '#151416', head: '#b5736a', beak: '#e9dcc0', bill: 'hook', tail: 11, upright: 0.5, legC: '#6f6862', ruff: '#f7f5ee' }),
  indian_peafowl: feathered({ r: 6.4, span: 44, leg: 9, neck: 10, c: '#1f5fb0', wing: '#b08a5c', mid: '#8f6a40', tip: '#6b4a2a', head: '#1e56b8', face: '#f1ede0', beak: '#8b8172', bill: 'short', tail: 24, tailC: '#3a8a55', crest: '#2a67c0', crown: 'fan', train: true, upright: 0.35 }),
  scarlet_ibis: feathered({ r: 4.2, span: 38, leg: 9, neck: 6, c: '#e0371f', wing: '#ea452a', tip: '#1f1414', beak: '#c98a72', bill: 'curved', tail: 5, upright: 0.35, legC: '#e58a72' }),
  grey_crowned_crane: feathered({ r: 6, span: 62, leg: 17, neck: 14, c: '#8f989e', wing: '#eeece2', mid: '#c39a3c', tip: '#3a2420', head: '#20201f', face: '#f6f3ec', beak: '#5a5751', bill: 'short', tail: 9, tailC: '#7a4a28', crest: '#edc03a', crown: 'spikes', upright: 0.35, legC: '#33302e' }),
  great_white_pelican: feathered({ r: 7, span: 74, leg: 5, neck: 11, c: '#f8f4ec', wing: '#ffffff', mid: '#f1ede4', tip: '#2b2a2c', beak: '#d9b56a', bill: 'pouch', tail: 6, upright: 0.35, legC: '#e8a04a' }),
  atlantic_puffin: feathered({ r: 3.4, span: 24, leg: 2.2, neck: 0.8, c: '#1f2126', belly: '#f8f7f1', wing: '#24262c', head: '#1f2126', face: '#f3f1ea', beak: '#ec5a24', bill: 'puffin', tail: 3, upright: 1.15, legC: '#ee6a28' }),
  // Early gliders with feathers on all fours
  archaeopteryx: feathered({ r: 4, span: 34, leg: 5, neck: 3, c: '#2c3a46', belly: '#a9865a', wing: '#33475a', mid: '#54708a', tip: '#1b232b', head: '#8a5a34', beak: '#8a5a34', bill: 'snout', tail: 17, tailC: '#3c5266', upright: 0.3, legC: '#7a5a3a' }),
  microraptor: feathered({ r: 3.7, span: 33, leg: 5, neck: 2.6, c: '#20242f', belly: '#39405a', wing: '#262c40', mid: '#35406a', tip: '#161a26', head: '#232838', beak: '#232838', bill: 'snout', tail: 18, tailC: '#2c3554', upright: 0.3, legWings: true, legC: '#3a3f4f', crest: '#3b4a80' }),
  // Pterosaurs
  pterodactylus: pterosaur({ r: 4.2, span: 50, stand: 10, neck: 7, beak: 11, c: '#9a7a48', belly: '#e9d8ac', skin: '#c98f5a', crest: '#d8702e', crestShape: 'knob', teeth: true }),
  pteranodon: pterosaur({ r: 7, span: 98, stand: 20, neck: 9, beak: 23, c: '#8b6a4c', belly: '#ecdcb8', skin: '#b98a5e', crest: '#d5502c', crestShape: 'back', beakC: '#d8b060' }),
  dimorphodon: pterosaur({ r: 4.6, span: 46, stand: 11, neck: 4, beak: 9, headR: 4.6, c: '#3f5a52', belly: '#e0cf9c', skin: '#7f9a6a', crest: '#e0a030', beakC: '#dd7a30', tail: 19, teeth: true }),
  rhamphorhynchus: pterosaur({ r: 4, span: 52, stand: 9, neck: 5, beak: 11, c: '#55606e', belly: '#d9d2bd', skin: '#8796a6', crest: '#c84a3a', tail: 24, teeth: true }),
  tapejara: pterosaur({ r: 5, span: 62, stand: 14, neck: 7, beak: 11, c: '#5b4a3c', belly: '#e6d6b0', skin: '#94755a', crest: '#e7542c', crestShape: 'sail', beakC: '#efc04a' }),
  quetzalcoatlus: pterosaur({ r: 9, span: 124, stand: 34, neck: 28, beak: 30, headR: 5.4, c: '#a8957a', belly: '#f2ead2', skin: '#8f7a62', crest: '#c23f2e', crestShape: 'knob', beakC: '#dfc27a' }),
};
