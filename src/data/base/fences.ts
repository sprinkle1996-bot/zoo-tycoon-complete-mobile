import type { FenceId } from '../../types/entities';

export interface FenceConfig {
  id: FenceId;
  name: string;
  shortName: string;
  cost: number;
  strength: number; // 1..4
  visibility: number; // Guest viewing appeal multiplier
  heightPx: number;
  color: string;
  postColor: string;
  isGate?: boolean;
  /** Comes with a see-through roof, once it closes. */
  isAviary?: boolean;
  description: string;
}

export const BASE_FENCES: readonly FenceConfig[] = [
  {
    id: 'low_chainlink',
    name: 'Low Chain-Link',
    shortName: 'Low Chain',
    cost: 20,
    strength: 1,
    visibility: 1.0,
    heightPx: 14,
    color: '#9aa4ad',
    postColor: '#5c6670',
    description: 'Affordable low wire fence ideal for calm grazers like Gazelles.',
  },
  {
    id: 'wooden_post',
    name: 'Wooden Rail Fence',
    shortName: 'Wood Rail',
    cost: 28,
    strength: 2,
    visibility: 0.95,
    heightPx: 18,
    color: '#9c6c3b',
    postColor: '#694421',
    description: 'Warm timber fence suited for Pandas and woodland exhibits.',
  },
  {
    id: 'viewing_glass',
    name: 'Reinforced Glass',
    shortName: 'Glass Wall',
    cost: 55,
    strength: 3,
    visibility: 1.25,
    heightPx: 22,
    color: '#88d4eb',
    postColor: '#4e5d6b',
    description: 'Crystal-clear viewing wall that boosts guest excitement.',
  },
  {
    id: 'high_chainlink',
    name: 'High Chain-Link',
    shortName: 'High Chain',
    cost: 42,
    strength: 3,
    visibility: 0.95,
    heightPx: 24,
    color: '#838e99',
    postColor: '#414a54',
    description: 'Tall heavy-gauge wire fence strong enough for Lions, Tigers & Bears.',
  },
  {
    id: 'concrete_wall',
    name: 'Concrete & Iron',
    shortName: 'Concrete',
    cost: 70,
    strength: 4,
    visibility: 0.85,
    heightPx: 26,
    color: '#b6bbc0',
    postColor: '#5e646b',
    description: 'Maximum-strength reinforced barrier built for African Elephants.',
  },
  {
    id: 'aviary_mesh',
    name: 'Mesh Aviary',
    shortName: 'Mesh Aviary',
    cost: 75,
    strength: 3,
    visibility: 1.05,
    heightPx: 66,
    color: '#5f8f7a',
    postColor: '#2f5a49',
    isAviary: true,
    description: 'Fine steel mesh on a green frame, with a domed roof over the top. For parrots, owls and other birds.',
  },
  {
    id: 'aviary_glass',
    name: 'Glass Aviary',
    shortName: 'Glass Dome',
    cost: 130,
    strength: 5,
    visibility: 1.3,
    heightPx: 66,
    color: '#c4e8f4',
    postColor: '#6d7f88',
    isAviary: true,
    description: 'A see-through glasshouse with a domed roof, strong enough for eagles and pterosaurs.',
  },
  {
    id: 'exhibit_gate',
    name: 'Zookeeper Gate',
    shortName: 'Gate',
    cost: 60,
    strength: 4,
    visibility: 0.9,
    heightPx: 22,
    color: '#c9933b',
    postColor: '#4c3217',
    isGate: true,
    description: 'Place on an exhibit fence so Zookeepers can enter to feed and heal.',
  },
] as const;

export const FENCE_MAP: Record<FenceId, FenceConfig> = Object.fromEntries(
  BASE_FENCES.map((f) => [f.id, f]),
) as Record<FenceId, FenceConfig>;
