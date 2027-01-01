import type { StaffRole } from '../types/entities';
import { flat, Model, rgb, type Paint, type Vec3 } from './model3d';

export type Headgear = 'none' | 'cap' | 'sunhat' | 'ranger' | 'hood';

export interface PersonLook {
  height: number;
  skin: string;
  shirt: string;
  pants: string;
  hair: string;
  hairStyle: 'short' | 'long' | 'bun' | 'bald';
  hat: Headgear;
  hatColor?: string;
  skirt?: boolean;
  shoes?: string;
  backpack?: string;
  coat?: string;
  tool?: 'rake' | 'broom' | 'flag' | 'clipboard' | 'bucket';
}

export const PERSON_FRAMES = 6;

/** Zoo visitors and staff share one skeleton; everything that varies is in the look. */
export function buildPersonModel(p: PersonLook, frame: number): Model {
  const m = new Model();
  const h = p.height;
  const phase = (frame / PERSON_FRAMES) * Math.PI * 2;
  const step = frame < 0 ? 0 : Math.sin(phase);
  const bob = frame < 0 ? 0 : Math.abs(step) * h * 0.012;
  const skin = flat(p.skin);
  const shirt = flat(p.coat ?? p.shirt);
  const pants = flat(p.pants);
  const hair = flat(p.hair);
  const shoes = flat(p.shoes ?? '#3a2d23');
  const hip = h * 0.46 + bob;
  const neck = h * 0.79 + bob;

  m.pair((s) => {
    const sw = step * s;
    const y = s * h * 0.052;
    const lift = frame < 0 ? 0 : Math.max(0, Math.cos(phase) * s) * h * 0.05;
    const knee: Vec3 = [sw * h * 0.075 + h * 0.012, y, h * 0.25 + lift];
    const foot: Vec3 = [sw * h * 0.145, y, h * 0.045 + lift];
    m.limb([0, y, hip], knee, h * 0.062, h * 0.05, p.skirt ? skin : pants);
    m.limb(knee, foot, h * 0.048, h * 0.038, p.skirt ? skin : pants);
    m.ball([foot[0] + h * 0.028, y, h * 0.026 + lift], [h * 0.068, h * 0.04, h * 0.03], shoes);
  });
  if (p.skirt) m.limb([0, 0, hip + h * 0.03], [0, 0, h * 0.31], h * 0.085, h * 0.125, pants);

  const torso: Paint = p.coat ? (x, y) => (x > h * 0.05 && Math.abs(y) < h * 0.03 ? rgb(p.shirt) : rgb(p.coat!)) : shirt;
  m.tube([[0, 0, hip], [0, 0, h * 0.6 + bob], [0, 0, h * 0.72 + bob]], [h * 0.088, h * 0.092, h * 0.098], torso);
  m.ball([0, 0, h * 0.71 + bob], [h * 0.085, h * 0.125, h * 0.07], torso);
  if (p.coat) m.limb([0, 0, hip], [0, 0, h * 0.34], h * 0.098, h * 0.112, torso);
  m.ball([0, 0, hip + h * 0.012], [h * 0.092, h * 0.098, h * 0.02], flat('#3b2a1c'));

  m.pair((s) => {
    const sw = -step * s;
    const y = s * h * 0.13;
    const carrying = p.tool && s < 0;
    const elbow: Vec3 = [carrying ? h * 0.05 : sw * h * 0.055, y * 1.12, h * 0.585 + bob];
    const hand: Vec3 = carrying ? [h * 0.16, y * 1.1, h * 0.54 + bob] : [sw * h * 0.13 + h * 0.03, y * 1.1, h * 0.45 + bob];
    m.limb([0, y, h * 0.725 + bob], elbow, h * 0.045, h * 0.038, shirt);
    m.limb(elbow, hand, h * 0.034, h * 0.028, p.coat ? shirt : skin);
    m.ball(hand, h * 0.034, skin);
    if (carrying) {
      const [hx, hy, hz] = hand;
      const wood = flat('#a07a45');
      if (p.tool === 'rake' || p.tool === 'broom') {
        m.limb([hx, hy, hz + h * 0.32], [hx + h * 0.08, hy, h * 0.06], h * 0.013, h * 0.013, wood);
        m.ball([hx + h * 0.09, hy, h * 0.045], p.tool === 'broom' ? [h * 0.04, h * 0.085, h * 0.05] : [h * 0.02, h * 0.1, h * 0.03], flat(p.tool === 'broom' ? '#d8b04e' : '#6c7178'));
      } else if (p.tool === 'flag') {
        m.limb([hx, hy, hz], [hx, hy, h * 1.12], h * 0.012, h * 0.012, wood);
        m.ball([hx - h * 0.085, hy, h * 1.06], [h * 0.09, h * 0.012, h * 0.055], flat('#e0b22e'));
      } else if (p.tool === 'clipboard') {
        m.ball([hx + h * 0.02, hy, hz + h * 0.05], [h * 0.022, h * 0.06, h * 0.08], flat('#c9a066'));
      } else {
        m.limb([hx, hy, hz - h * 0.05], [hx, hy, hz - h * 0.17], h * 0.065, h * 0.05, flat('#8f9aa3'));
        m.ball([hx, hy, hz - h * 0.035], [h * 0.055, h * 0.055, h * 0.02], flat('#a9c7cf'));
      }
    }
  });
  if (p.backpack) m.ball([-h * 0.12, 0, h * 0.63 + bob], [h * 0.065, h * 0.09, h * 0.105], flat(p.backpack));

  const hc: Vec3 = [h * 0.012, 0, neck + h * 0.105];
  const hr = h * 0.095;
  m.limb([0, 0, neck - h * 0.04], [0, 0, neck + h * 0.03], h * 0.038, h * 0.038, skin);
  m.ball(hc, [hr, hr * 0.92, hr * 1.12], skin);
  m.pair((s) => m.ball([hc[0] + hr * 0.86, s * hr * 0.38, hc[2] + hr * 0.12], Math.max(0.42, hr * 0.15), flat('#1b1511')));
  if (p.hairStyle !== 'bald') m.ball([hc[0] - hr * 0.24, 0, hc[2] + hr * 0.3], [hr * 0.98, hr * 1.02, hr * 0.98], hair);
  if (p.hairStyle === 'long') m.ball([hc[0] - hr * 0.55, 0, hc[2] - hr * 0.7], [hr * 0.55, hr * 0.92, hr * 1.15], hair);
  if (p.hairStyle === 'bun') m.ball([hc[0] - hr * 0.95, 0, hc[2] + hr * 0.75], hr * 0.45, hair);

  const hat = flat(p.hatColor ?? '#d8c48a');
  if (p.hat === 'cap') {
    m.ball([hc[0] - hr * 0.1, 0, hc[2] + hr * 0.55], [hr * 1.08, hr * 1.05, hr * 0.72], hat);
    m.ball([hc[0] + hr * 0.95, 0, hc[2] + hr * 0.45], [hr * 0.7, hr * 0.7, hr * 0.13], hat);
  } else if (p.hat === 'sunhat' || p.hat === 'ranger') {
    const brim = p.hat === 'ranger' ? 1.75 : 1.95;
    m.ball([hc[0], 0, hc[2] + hr * 0.52], [hr * brim, hr * brim, hr * 0.15], hat);
    m.ball([hc[0], 0, hc[2] + hr * 0.85], [hr * 0.98, hr * 0.98, hr * 0.68], hat);
    m.ball([hc[0], 0, hc[2] + hr * 0.68], [hr * 1.04, hr * 1.04, hr * 0.17], flat('#5b3f23'));
  } else if (p.hat === 'hood') {
    m.ball([hc[0] - hr * 0.22, 0, hc[2] + hr * 0.05], [hr * 1.08, hr * 1.1, hr * 1.25], hat);
  }
  return m;
}

export const STAFF_LOOKS: Record<StaffRole, PersonLook> = {
  zookeeper: { height: 33, skin: '#c98d62', shirt: '#b7a063', pants: '#7b6a3e', hair: '#3a2517', hairStyle: 'short', hat: 'ranger', hatColor: '#c6ad70', tool: 'bucket' },
  maintenance: { height: 33, skin: '#e0ae85', shirt: '#d9782f', pants: '#3d556f', hair: '#6b4a2c', hairStyle: 'short', hat: 'cap', hatColor: '#d9782f', tool: 'broom' },
  tour_guide: { height: 32, skin: '#8e5a3a', shirt: '#b3364a', pants: '#e3d5b4', hair: '#20150f', hairStyle: 'bun', hat: 'none', tool: 'flag' },
  scientist: { height: 33, skin: '#ecc49e', shirt: '#4d7896', pants: '#4a4a52', hair: '#8b8784', hairStyle: 'short', hat: 'none', coat: '#f1efe6', tool: 'clipboard' },
  marine_specialist: { height: 33, skin: '#a86c45', shirt: '#1f5f74', pants: '#1f5f74', hair: '#1c1512', hairStyle: 'long', hat: 'none', tool: 'bucket', shoes: '#e2a52e' },
};

/** Ready to dive: wetsuit, tank and mask. Used on the ladder and the dock. */
export const SCUBA_LOOK: PersonLook = { height: 33, skin: '#a86c45', shirt: '#22303c', pants: '#22303c', hair: '#22303c', hairStyle: 'short', hat: 'hood', hatColor: '#22303c', shoes: '#f2b92e', backpack: '#f2b92e' };

export const DIVER_COLORS = ['#f2b92e', '#ff6f9c', '#3fd0c8', '#ff8a3c'] as const;

/** A scuba diver swimming forward, legs kicking. The ground point is under the belt. */
export function buildDiverModel(variant: number, frame: number): Model {
  const m = new Model();
  const color = flat(DIVER_COLORS[variant % DIVER_COLORS.length]);
  const suit = flat('#22303c');
  const trim = flat('#3d5262');
  const ph = frame < 0 ? 0.6 : (frame / PERSON_FRAMES) * Math.PI * 2;
  const z = 10;
  m.tube([[-5, 0, z], [1, 0, z + 0.3], [8, 0, z + 0.9]], [3.4, 3.9, 4.2], suit);
  m.ball([8.5, 0, z + 0.9], [2.6, 5.2, 3.3], suit);
  m.ball([-4, 0, z], [1.1, 3.9, 3.9], color);
  // Head up a little, looking ahead
  m.ball([14.2, 0, z + 2.6], [3.6, 3.3, 3.6], suit);
  m.ball([15.7, 0, z + 2.3], [2.5, 2.7, 2.7], flat('#c08a62'));
  m.ball([17, 0, z + 3.3], [1.4, 2.9, 1.7], flat('#8fe6f6'));
  m.ball([16.4, 0, z + 3.3], [1.3, 3.2, 2.1], flat('#12181d'));
  m.ball([17.6, 0, z + 1], [1.3, 1.5, 1.1], flat('#2c3238'));
  m.tube([[17, 1.6, z + 1], [13, 4.4, z + 3], [8, 2, z + 7]], [0.6, 0.6, 0.6], flat('#2c3238'));
  // Air
  m.limb([-4, 0, z + 5.6], [7.5, 0, z + 6.3], 2.7, 2.7, color);
  m.limb([7.5, 0, z + 6.3], [9.4, 0, z + 6.4], 1.3, 1.3, flat('#aeb8be'));
  m.pair((s) => {
    const k = Math.sin(ph + (s > 0 ? 0 : Math.PI));
    const knee: Vec3 = [-12, s * 2.3, z - 0.5 + k * 1.9];
    const foot: Vec3 = [-19, s * 2.4, z - 1 + k * 4];
    m.limb([-5, s * 2, z], knee, 2.3, 1.9, suit);
    m.limb(knee, foot, 1.8, 1.4, suit);
    for (let i = 0; i < 4; i++) m.ball([foot[0] - 1.5 - i * 2.2, foot[1], foot[2] + k * 0.7 * i], [1.8, 1.7 + i * 0.5, 0.75], color);
    const reach = Math.sin(ph * 0.5 + s) * 1.5;
    const elbow: Vec3 = [11, s * 7, z - 1.6];
    const hand: Vec3 = [s > 0 ? 17 + reach : 10, s * 7.4, z - 2.4 + reach * 0.4];
    m.limb([8, s * 4.6, z + 0.6], elbow, 1.7, 1.4, suit);
    m.limb(elbow, hand, 1.3, 1.1, trim);
    m.ball(hand, 1.2, flat('#c08a62'));
  });
  return m;
}
