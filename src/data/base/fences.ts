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
