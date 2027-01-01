import type { AnimalEntity } from '../types/entities';

/** Acts a tank can put on, each for its own kind of animal. */
export type ShowKind = 'feeding' | 'bell' | 'cage' | 'acrobatics' | 'spectacular' | 'balance' | 'otters' | 'glow' | 'colors' | 'ballet';

export interface LiveShow {
  kind: ShowKind;
  /** Seconds since it was announced. */
  t: number;
  /** Ids of the animals taking part, in order. */
  cast: string[];
  /** Middle of the stage and how far it reaches, in tiles. */
  x: number;
  y: number;
  r: number;
}

interface ShowInfo {
  title: string;
  note: string;
  seconds: number;
}

export const SHOWS: Readonly<Record<ShowKind, ShowInfo>> = {
  feeding: { title: 'Feeding Frenzy', note: 'A keeper in a boat throws fish to the sharks.', seconds: 31 },
  bell: { title: 'Diving Bell Descent', note: 'Explorers go down in a brass bell while sharks circle.', seconds: 31 },
  cage: { title: 'Shark Cage Dive', note: 'A diver is lowered among the sharks in a steel cage.', seconds: 31 },
  acrobatics: { title: 'Dolphin Acrobatics', note: 'Hoop jumps, crossing leaps and a walk on the tail.', seconds: 31 },
  spectacular: { title: 'Orca Spectacular', note: 'Huge breaches, one after another, and a grand finale.', seconds: 31 },
  balance: { title: 'Ball Masters', note: 'Seals on a floating stage pass a ball from nose to nose.', seconds: 27 },
  otters: { title: 'Otter Antics', note: 'They float on their backs and juggle shells.', seconds: 27 },
  glow: { title: 'Midnight Glow', note: 'The lights go down and the jellies light up.', seconds: 29 },
  colors: { title: 'Ink and Color', note: 'The octopus changes color and vanishes in clouds of ink.', seconds: 28 },
  ballet: { title: 'Ocean Ballet', note: 'Divers with ribbons swim in formation with gentle giants.', seconds: 30 },
};

/** Time the animals take to swim to their places, and to leave them. */
export const GATHER = 3;
export const PART = 2;
/** Breather after a show. */
export const SHOW_REST = 12;

const SHARKS = ['great_white_shark', 'hammerhead_shark', 'tiger_shark', 'shortfin_mako_shark'];
const STARS: readonly (readonly [readonly string[], readonly ShowKind[]])[] = [
  [SHARKS, ['feeding', 'bell', 'cage']],
  [['bottlenose_dolphin', 'harbor_porpoise'], ['acrobatics', 'ballet']],
  [['orca'], ['spectacular']],
  [['california_sea_lion', 'pacific_walrus', 'elephant_seal'], ['balance']],
  [['southern_sea_otter'], ['otters']],
  [['lions_mane_jelly'], ['glow']],
  [['giant_pacific_octopus'], ['colors']],
  [['manta_ray', 'green_sea_turtle', 'whale_shark', 'beluga', 'narwhal', 'west_indian_manatee'], ['ballet']],
];

/** Shows that the animals in a tank can put on. */
export function showsFor(residents: readonly Pick<AnimalEntity, 'speciesId'>[]): ShowKind[] {
  const here = new Set(residents.map((a) => a.speciesId));
  return [...new Set(STARS.filter(([who]) => who.some((id) => here.has(id))).flatMap(([, kinds]) => kinds))];
}

export function castFor(kind: ShowKind, residents: readonly AnimalEntity[]): string[] {
  const who = new Set(STARS.filter(([, kinds]) => kinds.includes(kind)).flatMap(([ids]) => ids));
  return residents
    .filter((a) => who.has(a.speciesId) && !a.isEgg && !a.isEscaped)
    .slice(0, 8)
    .map((a) => a.id);
}

/** Where a performer is at one moment. */
export interface Pose {
  /** Tiles from the middle of the stage. */
  x: number;
  y: number;
  /** 0 on the bottom, 1 at the surface. */
  deep: number;
  /** Pixels out of the water. */
  jump: number;
  /** Nose up, in radians. */
  tilt: number;
  /** Color it shines in, as a hue. */
  glow?: number;
}

const TAU = Math.PI * 2;
const clamp01 = (v: number) => Math.max(0, Math.min(1, v));
export const ease = (v: number) => {
  const k = clamp01(v);
  return k * k * (3 - 2 * k);
};
const lerp = (a: number, b: number, k: number) => a + (b - a) * k;
/** Up and down again as v goes from 0 to 1. */
const bump = (v: number) => (v <= 0 || v >= 1 ? 0 : Math.sin(v * Math.PI) ** 2);
const round = (a: number, r: number) => ({ x: Math.cos(a) * r, y: Math.sin(a) * r });

export const BAIT_EVERY = 3.4;
/** Where the keeper in the boat throws the nth fish. */
export const baitSpot = (n: number) => round(n * 2.4 + 0.6, 1.55);
/** How far down the bell or cage is: 1 at the surface. */
export function cageDepth(u: number, length: number): number {
  return lerp(1, 0.16, Math.min(ease(u / 5), ease((length - u) / 5)));
}
export const inkSpot = (n: number, r: number) => (n % 2 ? { x: 0.15, y: 0.1 } : round(n * 1.3, r * 0.75));
export const INK_EVERY = 5;

/** A leap along a line: q runs from 0 at one end to 1 at the other. */
function leap(q: number, reach: number, height: number): { along: number; deep: number; jump: number; tilt: number } {
  const along = (q * 2 - 1) * reach;
  const g = (q - 0.3) / 0.4;
  const air = g > 0 && g < 1;
  const away = Math.max(0, Math.abs(q - 0.5) - 0.2) / 0.3;
  return {
    along,
    deep: air ? 1 : 1 - ease(away) * 0.65,
    jump: air ? height * 4 * g * (1 - g) : 0,
    tilt: air ? 0.95 * (1 - 2 * g) : g <= 0 ? 0.5 * ease(1 - away) : -0.5 * ease(1 - away),
  };
}

/** The choreography. `u` is the time since everyone was in place; `i` of `n` is the performer. */
export function performance(show: LiveShow, i: number, u: number): Pose {
  const n = Math.max(1, show.cast.length);
  const R = show.r;
  const length = SHOWS[show.kind].seconds - GATHER - PART;
  const place = (i / n) * TAU;

  switch (show.kind) {
    case 'feeding': {
      const k = Math.floor(u / BAIT_EVERY);
      const v = ((u % BAIT_EVERY) - 1) / 1.9;
      const ring = round(place + u * 0.5, R * (0.9 + 0.1 * Math.sin(u * 0.7 + i * 2)));
      const own = k >= 0 && k % n === i ? bump(v) : 0;
      const bait = baitSpot(k);
      return {
        x: lerp(ring.x, bait.x, own),
        y: lerp(ring.y, bait.y, own),
        deep: lerp(0.3 + 0.16 * Math.sin(u * 0.6 + i), 1, own),
        jump: Math.max(0, (own - 0.7) / 0.3) * 20,
        tilt: own > 0 ? own * 0.95 * Math.cos(clamp01(v) * Math.PI) + Math.max(0, own - 0.7) : 0,
      };
    }
    case 'bell':
    case 'cage': {
      const turn = place + u * 0.46;
      // Every so often one comes in for a close look
      const close = bump(((u + i * 6) % (n * 6)) / 4.5);
      const wide = R * (0.86 + 0.14 * Math.sin(u * 0.5 + i * 1.9));
      const at = round(turn, lerp(wide, Math.min(1.15, R * 0.7), close));
      return { ...at, deep: lerp(0.28 + 0.24 * Math.sin(u * 0.43 + i * 1.3), 0.3, close), jump: 0, tilt: 0.16 * Math.cos(u * 0.43 + i * 1.3) };
    }
    case 'acrobatics': {
      const lane = (i - (n - 1) / 2) * Math.min(0.85, 2.6 / n);
      if (u < 9) {
        const back = Math.floor(u / 3) % 2 === 1;
        const l = leap((((u % 3) + 3) % 3) / 3, R, 46);
        return { x: back ? -l.along : l.along, y: lane, deep: l.deep, jump: l.jump, tilt: l.tilt };
      }
      if (u < 17.1) {
        const odd = i % 2 === 1;
        const s = u - 9 + (odd ? 1.35 : 0);
        const back = Math.floor(s / 2.7) % 2 === 1;
        const l = leap((s % 2.7) / 2.7, R, 40);
        const along = back ? -l.along : l.along;
        return { x: odd ? lane : along, y: odd ? along : lane, deep: l.deep, jump: l.jump, tilt: l.tilt };
      }
      if (u < 21.6) {
        const k = (u - 17.1) / 4.5;
        const up = Math.min(ease(k * 5), ease((1 - k) * 5));
        return { x: lerp(0.7, -0.7, k) * R, y: lane, deep: 0.5 + up * 0.5, jump: up * (13 + Math.sin(u * 13 + i) * 2.5), tilt: up * 1.2 };
      }
      const g = (u - 23.4) / 1.5;
      const air = g > 0 && g < 1;
      const at = round(place + u * 0.9, R * 0.62);
      return { ...at, deep: air ? 1 : 0.5 + 0.5 * ease((u - 22.2) / 1.1), jump: air ? 220 * g * (1 - g) : 0, tilt: air ? 1.1 * (1 - 2 * g) : 0.3 };
    }
    case 'spectacular': {
      const k = Math.floor(u / 4.4);
      const p = u - k * 4.4;
      const finale = u > length - 4.6;
      const on = finale || k % n === i;
      const ring = round(place + u * 0.45, R * 0.9);
      const spot = finale ? round(place, R * 0.5) : round(k * 2.1, R * 0.3);
      const q = finale ? u - (length - 4.6) : p;
      const go = on ? Math.min(ease(q / 1.5), ease((4.3 - q) / 1.1)) : 0;
      const g = (q - 1.6) / 1.5;
      const air = on && g > 0 && g < 1;
      return {
        x: lerp(ring.x, spot.x, go),
        y: lerp(ring.y, spot.y, go),
        deep: air ? 1 : lerp(0.4 + 0.12 * Math.sin(u + i), 0.95, go),
        jump: air ? 250 * g * (1 - g) : 0,
        tilt: air ? 1.25 - 2 * g : on && q < 1.6 ? 0.8 * go : 0,
      };
    }
    case 'balance': {
      if (i < 4) {
        const m = Math.min(4, n);
        return { x: (i - (m - 1) / 2) * 0.5, y: (i % 2 ? -0.22 : 0.22) * (m > 2 ? 1 : 0), deep: 1, jump: 11 + Math.abs(Math.sin(u * 2.1 + i)) * 1.5, tilt: 0.3 + 0.08 * Math.sin(u * 4.2 + i) };
      }
      return { ...round(place + u * 0.7, R * 0.95), deep: 0.7, jump: 0, tilt: 0 };
    }
    case 'otters': {
      const dive = bump((((u + i * 2.3) % 9) - 6.5) / 2.3);
      return { ...round(place + u * 0.32, R * (0.55 + 0.12 * Math.sin(u * 0.5 + i))), deep: 1 - dive * 0.8, jump: dive > 0.02 ? 0 : 1.5, tilt: dive > 0.02 ? -0.7 * Math.sin(dive * Math.PI) : 0.14 * Math.sin(u * 1.9 + i) };
    }
    case 'glow':
      return {
        ...round(place + u * 0.3, R * (0.55 + 0.3 * Math.sin(u * 0.4 + i * 1.7))),
        deep: 0.5 + 0.38 * Math.sin(u * 0.75 + i * 1.3),
        jump: 0,
        tilt: 0,
        glow: u * 34 + i * 70,
      };
    case 'colors': {
      const k = Math.floor((u + i * 1.2) / INK_EVERY);
      const p = u + i * 1.2 - k * INK_EVERY;
      const from = inkSpot(k - 1 + i, R);
      const to = inkSpot(k + i, R);
      const go = ease(p / 1.1);
      return { x: lerp(from.x, to.x, go), y: lerp(from.y, to.y, go), deep: 0.08 + 0.5 * bump(p / 1.3), jump: 0, tilt: 0, glow: k * 77 + i * 40 + Math.sin(p * 2.6) * 24 };
    }
    case 'ballet': {
      const s = u * 0.42 + place;
      return { x: R * Math.sin(s), y: R * 0.72 * Math.sin(s * 2), deep: 0.45 + 0.34 * Math.sin(s * 1.5 + i), jump: 0, tilt: 0.26 * Math.cos(s * 1.5 + i) };
    }
  }
}

/** One of the three dancers in Ocean Ballet. */
export function dancer(show: LiveShow, j: number, u: number): { x: number; y: number; deep: number } {
  const s = u * 0.42 + (j / 3) * TAU + 0.55;
  const R = show.r * 0.94;
  return { x: R * Math.sin(s), y: R * 0.72 * Math.sin(s * 2), deep: 0.5 + 0.3 * Math.sin(s * 1.5 + j * 2) };
}

/** Time since everyone was in place. Below 0 they are still on their way. */
export const showClock = (show: LiveShow): number => show.t - GATHER;
/** How much of the choreography applies: eases in while gathering and out again at the end. */
export const showWeight = (show: LiveShow, t = show.t): number => Math.min(ease(t / GATHER), ease((SHOWS[show.kind].seconds - t) / PART));
