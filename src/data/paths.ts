import type { PathType } from '../types/grid';
import type { PathConfig } from '../types/registry';

export const PATH_LIST: readonly PathConfig[] = [
  {
    id: 'dirt_path',
    name: 'Dirt Path',
    shortName: 'Dirt',
    cost: 10,
    appealBonus: 1,
    baseColor: '#b39063',
    edgeColor: '#7d5f3b',
    accentColor: '#c9a87a',
    description: 'Natural safari walkway for rustic zones.',
  },
  {
    id: 'asphalt_path',
    name: 'Asphalt Path',
    shortName: 'Asphalt',
    cost: 15,
    appealBonus: 2,
    baseColor: '#64686b',
    edgeColor: '#9ea2a4',
    accentColor: '#7b8084',
    description: 'Smooth paved modern zoo walkway.',
  },
  {
    id: 'brick_path',
    name: 'Red Brick Path',
    shortName: 'Brick',
    cost: 25,
    appealBonus: 4,
    baseColor: '#a65c49',
    edgeColor: '#bfb4a2',
    accentColor: '#bc725e',
    description: 'Classic heritage park brick promenade.',
  },
  {
    id: 'cobble_path',
    name: 'Sandstone Concourse',
    shortName: 'Stone',
    cost: 30,
    appealBonus: 5,
    baseColor: '#b8b09c',
    edgeColor: '#7d7768',
    accentColor: '#cfc8b6',
    description: 'Classic 2003 Zoo Tycoon light stone plaza walkway.',
  },
] as const;

export const PATH_MAP: Record<PathType, PathConfig> = Object.fromEntries(
  PATH_LIST.map((p) => [p.id, p]),
) as Record<PathType, PathConfig>;
