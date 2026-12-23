import type { PathType } from '../types/grid';
import type { PathConfig } from '../types/registry';

export const PATH_LIST: readonly PathConfig[] = [
  {
    id: 'dirt_path',
    name: 'Dirt Path',
    shortName: 'Dirt',
    cost: 10,
    appealBonus: 1,
    baseColor: '#c09869',
    edgeColor: '#8f6b43',
    accentColor: '#d6b385',
    description: 'Natural safari walkway for rustic zones.',
  },
  {
    id: 'asphalt_path',
    name: 'Asphalt Path',
    shortName: 'Asphalt',
    cost: 15,
    appealBonus: 2,
    baseColor: '#5e656d',
    edgeColor: '#c8c4b8',
    accentColor: '#7a828b',
    description: 'Smooth modern paved zoo promenade.',
  },
  {
    id: 'brick_path',
    name: 'Red Brick Path',
    shortName: 'Brick',
    cost: 25,
    appealBonus: 4,
    baseColor: '#b85c47',
    edgeColor: '#d8c9b4',
    accentColor: '#cf745c',
    description: 'Classic heritage park brick walkway.',
  },
  {
    id: 'cobble_path',
    name: 'Cobblestone Path',
    shortName: 'Cobble',
    cost: 30,
    appealBonus: 5,
    baseColor: '#9c978d',
    edgeColor: '#716c63',
    accentColor: '#beb8ac',
    description: 'Premium European plaza cobblestones.',
  },
] as const;

export const PATH_MAP: Record<PathType, PathConfig> = Object.fromEntries(
  PATH_LIST.map((p) => [p.id, p]),
) as Record<PathType, PathConfig>;
