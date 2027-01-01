import { flat, mix, Model, noise3, rgb, type Paint, type RGB, type Vec3 } from './model3d';

/** Body plans that fit neither the four-legged, two-legged nor fish-shaped builders. */
type Pose = 'walk' | 'graze' | 'sleep' | 'fly';
const FRAMES = 6;
const EYE = flat('#15110d');
const wave = (frame: number, off = 0) => (frame < 0 ? 0 : Math.sin((frame / FRAMES) * Math.PI * 2 + off));

interface Snake { L: number; r: number; c: string; belly?: string; dark: string; marks: 'saddles' | 'bands'; hood?: string }

export function snake(s: Snake, pose: Pose, frame: number): Model {
  const m = new Model();
  const base = rgb(s.c);
  const dark = rgb(s.dark);
  const along = (t: number): Paint => {
    const on = s.marks === 'bands' ? Math.sin(t * s.L * 0.55) > 0.5 : false;
    return (x, y, z) => (on ? dark : s.marks === 'saddles' && noise3(x * 0.42 + 3, y * 0.42 + 3, z * 0.3) > 0.58 ? dark : base);
  };
  const n = Math.round(s.L / (s.r * 0.55));
  const radius = (t: number) => s.r * (t < 0.12 ? 0.62 + t * 3.2 : t > 0.6 ? 1 - ((t - 0.6) / 0.4) * 0.86 : 1);
  const place = (t: number): Vec3 => {
    if (pose === 'sleep') {
      const a = t * Math.PI * 5;
      const R = s.r * 1.3 + (1 - t) * 0 + t * s.r * 4.6;
      return [Math.cos(a) * R, Math.sin(a) * R, s.r * (1 + (1 - t) * 1.4)];
    }
    const x = s.L * (0.3 - t * 0.62);
    return [x, Math.sin(t * 11 + (frame < 0 ? 0 : (frame / FRAMES) * Math.PI * 2)) * s.L * 0.085 * Math.min(1, t * 4 + 0.15), s.r * 0.95];
  };
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    m.ball(place(t), radius(t), along(t));
  }
  const neck = place(0);
  let head: Vec3 = pose === 'sleep' ? [neck[0] + s.r * 1.2, neck[1], neck[2] + s.r] : [neck[0] + s.r * 2, neck[1], s.r * 1.3];
  if (s.hood && pose === 'walk') {
    head = [neck[0] + s.r * 1.6, neck[1], s.L * 0.3];
    m.tube([neck, [neck[0] + s.r * 1.4, neck[1], s.L * 0.1], [neck[0] + s.r * 0.6, neck[1], s.L * 0.2], head], [s.r * 0.9, s.r * 0.85, s.r * 0.8, s.r * 0.8], flat(s.c));
    m.ball([neck[0] + s.r * 0.8, neck[1], s.L * 0.22], [s.r * 0.75, s.r * 2.3, s.L * 0.075], (x) => (x > neck[0] + s.r * 0.9 ? rgb(s.hood!) : base));
  } else m.limb(neck, head, s.r * 0.75, s.r * 0.85, flat(s.c));
  m.ball([head[0] + s.r * 0.7, head[1], head[2]], [s.r * 1.5, s.r * 1, s.r * 0.72], flat(s.c));
  m.pair((e) => m.ball([head[0] + s.r * 1, head[1] + e * s.r * 0.75, head[2] + s.r * 0.45], Math.max(0.55, s.r * 0.22), flat('#e0b83a')));
  return m;
}

/** Land tortoise. */
export function tortoise(L: number, shell: string, skin: string, pose: Pose, frame: number): Model {
  const m = new Model();
  const k = flat(skin);
  const lift = pose === 'sleep' ? 0 : L * 0.1;
  const plate: Paint = (x, y, z) => {
    const a = Math.atan2(y, x + 0.01);
    const seam = Math.abs(Math.sin(a * 4)) < 0.13 || Math.abs(((z - lift) / L) % 0.13 - 0.02) < 0.012;
    return seam ? mix(rgb(shell), rgb('#1c160e'), 0.5) : rgb(shell);
  };
  m.ball([0, 0, L * 0.16 + lift], [L * 0.36, L * 0.27, L * 0.25], plate);
  m.ball([0, 0, L * 0.1 + lift], [L * 0.37, L * 0.28, L * 0.06], flat('#b9a671'));
  const out = pose === 'sleep' ? 0.1 : 0.24;
  const head: Vec3 = [L * (0.28 + out), 0, lift + L * (pose === 'walk' ? 0.27 : 0.08)];
  m.limb([L * 0.28, 0, L * 0.13 + lift], head, L * 0.055, L * 0.055, k);
  m.ball([head[0] + L * 0.03, 0, head[2]], [L * 0.085, L * 0.065, L * 0.06], k);
  m.pair((s) => {
    m.ball([head[0] + L * 0.07, s * L * 0.05, head[2] + L * 0.025], Math.max(0.6, L * 0.014), EYE);
    for (const [fx, o] of [[0.22, 0], [-0.22, Math.PI]] as const) {
      const sw = wave(frame, o + (s > 0 ? 0 : Math.PI)) * L * 0.05;
      m.limb([fx * L, s * L * 0.19, L * 0.1 + lift], [fx * L + sw, s * L * 0.23, L * 0.05], L * 0.075, L * 0.065, k);
    }
  });
  return m;
}

/** Crabs and lobsters. */
export function crab(r: number, reach: number, c: string, dark: string, frame: number, tail = 0): Model {
  const m = new Model();
  const shell: Paint = (x, y, z) => mix(rgb(c), rgb(dark), noise3(x * 0.5 + 4, y * 0.5 + 4, z * 0.5) * 0.45);
  const h = reach * 0.3;
  m.ball([0, 0, h], tail ? [r * 1.3, r * 0.62, r * 0.6] : [r * 0.9, r, r * 0.55], shell);
  m.pair((s) => {
    for (let i = 0; i < 4; i++) {
      const x = r * (0.5 - i * 0.36);
      const step = wave(frame, i * 1.6 + (s > 0 ? 0 : 2)) * reach * 0.06;
      const splay = (1.2 - i * 0.75) * reach * 0.24;
      m.tube([[x, s * r * 0.6, h], [x + splay * 0.6, s * (r * 0.7 + reach * 0.5), h * 1.9], [x + splay + step, s * (r * 0.7 + reach * (tail ? 0.62 : 1)), 0.8]], [r * 0.15, r * 0.13, r * 0.06], shell);
    }
    m.tube([[r * 0.7, s * r * 0.5, h], [r * 1.1, s * (r + reach * 0.16), h * 1.25], [r * 1.5 + reach * 0.3, s * (r * 0.7 + reach * 0.05), h * 1.1]], [r * 0.18, r * 0.17, r * 0.2], shell);
    const tip: Vec3 = [r * 1.5 + reach * 0.3, s * (r * 0.7 + reach * 0.05), h * 1.1];
    const cl = r * (tail ? 0.5 : 0.36);
    m.ball(tip, [cl * 1.2, cl * 0.75, cl * 0.6], shell);
    m.limb([tip[0] + cl, tip[1] + cl * 0.35, tip[2]], [tip[0] + cl * 2.3, tip[1] + cl * 0.15, tip[2]], cl * 0.35, cl * 0.12, shell);
    m.limb([tip[0] + cl, tip[1] - cl * 0.35, tip[2]], [tip[0] + cl * 2.1, tip[1] - cl * 0.2, tip[2]], cl * 0.27, cl * 0.1, shell);
    m.ball([r * 0.95, s * r * 0.25, h + r * 0.4], Math.max(0.7, r * 0.11), EYE);
    if (tail) m.tube([[r * 1.2, s * r * 0.2, h + r * 0.2], [r * 1.9, s * r * 0.9, h + r * 1.1], [r * 1, s * r * 1.9, h + r * 1.4]], [0.5, 0.42, 0.35], flat(dark));
  });
  if (tail) {
    for (let i = 0; i < 6; i++) m.ball([-r * 1.1 - i * tail * 0.15, 0, h * 0.95 - i * 0.2], [tail * 0.12, r * (0.56 - i * 0.03), r * 0.42], i % 2 ? shell : flat(c));
    for (let k = -2; k <= 2; k++) m.ball([-r * 1.1 - tail, k * r * 0.34, h * 0.7], [tail * 0.16, r * 0.24, 0.9], shell);
  }
  return m;
}

/** Three seahorses swaying together. */
export function seahorses(c: string, belly: string, frame: number): Model {
  const m = new Model();
  const one = (x: number, y: number, k: number, off: number): void => {
    const s = wave(frame, off) * 0.7;
    const p: Paint = (_x, _y, z) => (Math.sin(z * 2.6) > 0.55 ? rgb(belly) : rgb(c));
    const at = (a: number, z: number): Vec3 => [x + a * k, y + s * (z / 20), z * k + 2];
    m.tube([at(1, 15), at(2.3, 11), at(1, 7), at(-0.8, 4), at(0.6, 1.4), at(2, 2.4)], [1.5, 2.5, 1.9, 1.1, 0.8, 0.5].map((r) => r * k), p);
    m.limb(at(1, 15), at(0.9, 18.5), 1.3 * k, 1.5 * k, p);
    m.ball(at(1.4, 19), [1.9 * k, 1.3 * k, 1.6 * k], flat(c));
    m.limb(at(2.6, 18.7), at(5.6, 17.9), 0.75 * k, 0.55 * k, flat(c));
    m.limb(at(0.6, 20), at(0.1, 22), 0.55 * k, 0.3 * k, flat(belly));
    m.ball(at(-1.8, 11), [0.5, 0.6, 2.4 * k], flat(belly));
    m.pair((e) => m.ball([x + 2 * k, y + e * 1.1 * k, 19.4 * k + 2], 0.55, EYE));
  };
  one(4, -5, 1, 0);
  one(-5, 2, 0.85, 1.6);
  one(3, 7, 0.75, 3.1);
  return m;
}

/** Coiled shells with a bunch of arms: nautilus and ammonite. */
export function nautilus(R: number, c: string, stripe: string, arms: string, frame: number, turns: number): Model {
  const m = new Model();
  const z0 = R * 1.25 + wave(frame) * 0.8;
  const steps = Math.round(34 * turns);
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const a = -0.35 - t * turns * Math.PI * 2;
    const grow = Math.pow(1 - t, turns > 1.5 ? 1.15 : 0.9);
    const rr = R * (0.12 + 0.62 * grow);
    const band = Math.sin(i * (turns > 1.5 ? 1.9 : 0.95)) > 0.35;
    m.ball([Math.cos(a) * rr - R * 0.15, 0, z0 - Math.sin(a) * rr], [R * (0.1 + grow * 0.36), R * (0.1 + grow * 0.42), R * (0.1 + grow * 0.36)], flat(band ? stripe : c));
  }
  const mouth: Vec3 = [R * 0.72, 0, z0 - R * 0.42];
  m.ball(mouth, [R * 0.34, R * 0.38, R * 0.34], flat(arms));
  m.pair((s) => m.ball([mouth[0] - R * 0.02, s * R * 0.4, mouth[2] + R * 0.06], R * 0.12, EYE));
  for (let i = 0; i < 9; i++) {
    const a = (i / 9) * Math.PI * 2;
    const w = wave(frame, i) * R * 0.08;
    m.tube([[mouth[0] + R * 0.2, Math.cos(a) * R * 0.2, mouth[2] + Math.sin(a) * R * 0.2], [mouth[0] + R * 0.62, Math.cos(a) * R * 0.34 + w, mouth[2] + Math.sin(a) * R * 0.3], [mouth[0] + R * 1.05, Math.cos(a) * R * 0.4 - w, mouth[2] + Math.sin(a) * R * 0.34 - R * 0.1]], [R * 0.08, R * 0.065, R * 0.03], flat(arms));
  }
  return m;
}

export function cuttlefish(c: string, dark: string, frame: number): Model {
  const m = new Model();
  const p: Paint = (x, y, z) => (Math.sin(x * 0.9 + Math.sin(y * 0.6) * 1.4) > 0.35 && z > 7 ? rgb(dark) : rgb(c));
  m.ball([-4, 0, 7.5], [12, 6.6, 4.4], p);
  m.pair((s) => { for (let i = 0; i < 10; i++) m.ball([-14 + i * 2.1, s * 6.6, 7 + wave(frame, i * 0.9) * 0.8], [1.6, 1.9, 0.6], flat('#e9dcc2')); });
  m.ball([9.5, 0, 7.5], [4.6, 4.2, 3.6], p);
  m.pair((s) => m.ball([10.4, s * 3.7, 8.4], 1.15, EYE));
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    m.tube([[12.5, Math.cos(a) * 1.8, 7 + Math.sin(a) * 1.6], [17, Math.cos(a) * 2.3 + wave(frame, i) * 0.5, 6.4 + Math.sin(a) * 1.5], [21, Math.cos(a) * 1.5, 5.4 + Math.sin(a)]], [1.1, 0.9, 0.45], p);
  }
  return m;
}

/** Ocean sunfish: all head and two tall fins. */
export function sunfish(frame: number): Model {
  const m = new Model();
  const w = wave(frame);
  const p: Paint = (x, y, z) => (noise3(x * 0.3, y * 0.3, z * 0.3) > 0.58 ? rgb('#c3cbd0') : rgb('#8b98a2'));
  m.ball([0, 0, 24], [15, 4.6, 12], p);
  m.ball([-12, w * 0.5, 24], [4.5, 1.6, 11], flat('#6f7c86'));
  m.tube([[-6, 0, 33], [-9, w * 2, 42], [-12, w * 3.4, 49]], [3.6, 2.6, 1.1], flat('#76838d'));
  m.tube([[-6, 0, 15], [-9, -w * 2, 7], [-12, -w * 3.4, 1.6]], [3.6, 2.6, 1.1], flat('#76838d'));
  m.ball([14.4, 0, 24], [1.6, 1.5, 1.7], flat('#4f5961'));
  return m.pair((s) => { m.ball([9.5, s * 3.4, 27], 1.35, EYE); m.ball([1, s * 5.4, 24], [3, 0.7, 2.4], flat('#76838d')); });
}

interface SeaReptile { L: number; neck: number; head: number; c: string; belly: string; dark?: string; fluke?: boolean; girth?: number }

/** Flippered hunters of the old seas, from long-necked to all jaw. */
export function seaReptile(s: SeaReptile, frame: number): Model {
  const m = new Model();
  const { L } = s;
  const g = (s.girth ?? 0.13) * L;
  const z0 = g * 1.05;
  const top = rgb(s.c);
  const dark = rgb(s.dark ?? '#1d2830');
  const p: Paint = (x, y, z) => (z < z0 * 0.72 ? rgb(s.belly) : noise3(x * 0.3 + 2, y * 0.3, z * 0.3) > 0.6 ? mix(top, dark, 0.45) : top);
  const w = wave(frame);
  m.ball([0, 0, z0], [L * 0.24, g * 1.15, g], p);
  // Tail
  m.tube([[-L * 0.16, 0, z0], [-L * 0.34, w * L * 0.03, z0 * 0.95], [-L * 0.52, -w * L * 0.05, z0 * 0.9]], [g * 0.75, g * 0.4, g * 0.12], p);
  if (s.fluke) {
    m.limb([-L * 0.48, -w * L * 0.045, z0], [-L * 0.57, -w * L * 0.06, z0 + L * 0.09], g * 0.24, 0.8, flat(s.c));
    m.limb([-L * 0.48, -w * L * 0.045, z0 * 0.9], [-L * 0.6, -w * L * 0.06, Math.max(1.4, z0 - L * 0.06)], g * 0.24, 0.8, flat(s.c));
  }
  const n = L * s.neck;
  const nr = g * (s.neck > 0.25 ? 0.34 : 0.62);
  const base: Vec3 = [L * 0.18, 0, z0 * 1.05];
  const rise = s.neck > 0.25 ? n * 0.55 : n * 0.1;
  const head: Vec3 = [base[0] + n * 0.8, w * n * 0.06, base[2] + rise];
  m.tube([base, [base[0] + n * 0.45, w * n * 0.03, base[2] + rise * 0.42], head], [g * 0.72, nr, nr * 0.85], s.neck > 0.25 ? flat(s.c) : p);
  const hl = L * s.head;
  const hr = Math.max(nr * 0.95, hl * 0.2);
  m.ball([head[0] + hl * 0.1, head[1], head[2]], [hl * 0.32, hr, hr * 0.85], p);
  m.limb([head[0] + hl * 0.2, head[1], head[2] + hr * 0.16], [head[0] + hl, head[1], head[2] + hr * 0.04], hr * 0.66, hr * 0.3, flat(s.c));
  m.limb([head[0] + hl * 0.15, head[1], head[2] - hr * 0.4], [head[0] + hl * 0.94, head[1], head[2] - hr * 0.5], hr * 0.5, hr * 0.22, flat(s.belly));
  for (let i = 0; i < 6; i++) m.pair((e) => m.ball([head[0] + hl * (0.34 + i * 0.11), head[1] + e * hr * (0.52 - i * 0.05), head[2] - hr * 0.2], Math.max(0.5, hr * 0.1), flat('#f6f0dc')));
  m.pair((e) => {
    m.ball([head[0] + hl * 0.2, head[1] + e * hr * 0.72, head[2] + hr * 0.5], Math.max(0.7, hr * 0.15), EYE);
    m.ball([L * 0.13, e * (g + L * 0.09), z0 * 0.62 + e * w], [L * 0.05, L * 0.1, 1.2], flat(s.c), 0, -e * 0.5);
    m.ball([-L * 0.15, e * (g * 0.8 + L * 0.075), z0 * 0.6 - e * w], [L * 0.045, L * 0.08, 1.1], flat(s.c), 0, -e * 0.65);
  });
  return m;
}

/** A shoal of little fish swimming as one. */
export function shoal(fish: (frame: number) => Model, spots: readonly Vec3[], scale: number, frame: number): Model {
  const m = new Model();
  spots.forEach((at, i) => m.add(fish(frame < 0 ? -1 : (frame + i * 2) % FRAMES), [at[0], at[1], at[2] + wave(frame, i * 1.7) * 0.6], scale * (1 - (i % 3) * 0.09)));
  return m;
}

/** Flat discs seen side on, such as angelfish and tangs. */
export function discFish(c: string, band: string, tail: string, tall: number, frame: number, bands = 3): Model {
  const m = new Model();
  const w = wave(frame);
  const p: Paint = (x) => (Math.abs(Math.sin(x * 0.32 * bands)) > 0.72 ? rgb(band) : rgb(c));
  m.ball([0, 0, 12], [9, 2.4, 6 * tall], p);
  m.limb([-8, 0, 12], [-13, w * 2, 15.5], 1.7, 0.9, flat(tail));
  m.limb([-8, 0, 12], [-13, w * 2, 8.5], 1.7, 0.9, flat(tail));
  m.limb([0, 0, 12 + 5 * tall], [-6, w, 13 + 8 * tall], 1.3, 0.6, flat(band));
  m.limb([0, 0, 12 - 5 * tall], [-5, w, Math.max(1, 11 - 7 * tall)], 1.1, 0.5, flat(band));
  m.limb([8, 0, 12], [10.6, 0, 11.6], 1.3, 0.6, flat(c));
  return m.pair((s) => m.ball([6.2, s * 1.9, 13.4], 0.95, EYE));
}

export const darker = (c: string, k = 0.5): RGB => mix(rgb(c), rgb('#14100c'), k);
