import type { AnimalId } from '../types/entities';
import type { FenceSegment } from '../types/grid';

/** Fence heights a player can pick. Index 1 is what every fence used to be. */
export const FENCE_HEIGHTS = [
  { name: 'Low', scale: 0.7, cost: 0.8 },
  { name: 'Standard', scale: 1, cost: 1 },
  { name: 'Tall', scale: 1.45, cost: 1.35 },
  { name: 'Extra tall', scale: 1.9, cost: 1.75 },
] as const;

export const DEFAULT_FENCE_HEIGHT = 2;
export const MAX_FENCE_HEIGHT = FENCE_HEIGHTS.length;

/** Tank height is also its water depth. One level is as tall as one step of terrain. */
export const DEFAULT_TANK_HEIGHT = 4;
export const MAX_TANK_HEIGHT = 12;

export function fenceHeightInfo(level: number | undefined): (typeof FENCE_HEIGHTS)[number] {
  return FENCE_HEIGHTS[Math.max(1, Math.min(MAX_FENCE_HEIGHT, level ?? DEFAULT_FENCE_HEIGHT)) - 1];
}

export function tankCostScale(level: number): number {
  return 0.6 + level * 0.1;
}

export function wallCostScale(isTank: boolean, level: number): number {
  return isTank ? tankCostScale(level) : fenceHeightInfo(level).cost;
}

export function fenceHeightPx(baseHeightPx: number, seg: Pick<FenceSegment, 'h'>): number {
  return Math.round(baseHeightPx * fenceHeightInfo(seg.h).scale);
}

/** Fence height, in world pixels, that keeps a jumper or climber in. */
const HOLDS_AT: readonly [number, readonly AnimalId[]][] = [
  [25, ['velociraptor', 'coelophysis']],
  [22, [
    'chimpanzee', 'lowland_gorilla', 'orangutan', 'mandrill', 'olive_baboon', 'african_lion', 'bengal_tiger',
    'white_bengal_tiger', 'siberian_tiger', 'leopard', 'black_leopard', 'clouded_leopard', 'snow_leopard', 'jaguar',
    'cheetah', 'mountain_lion', 'smilodon',
  ]],
  [18, ['red_kangaroo', 'gallimimus', 'caudipteryx']],
  [14, [
    'thomsons_gazelle', 'blackbuck', 'ibex', 'markhor', 'american_bighorn_sheep', 'japanese_serow', 'gray_wolf',
    'arctic_wolf', 'mexican_gray_wolf', 'african_wild_dog', 'reindeer', 'moose', 'bongo', 'sable_antelope', 'gemsbok',
  ]],
];

const NEEDS = new Map<string, number>(HOLDS_AT.flatMap(([px, ids]) => ids.map((id) => [id, px] as const)));

/** 0 for animals that neither jump nor climb. */
export function fenceHeightNeeded(speciesId: string): number {
  return NEEDS.get(speciesId) ?? 0;
}

/** Animals that will take a cliff other species won't. */
const CLIMBERS = new Set<string>([
  'ibex', 'markhor', 'american_bighorn_sheep', 'japanese_serow', 'snow_leopard', 'mountain_lion', 'chimpanzee',
  'lowland_gorilla', 'olive_baboon', 'mandrill', 'llama',
]);

export function maxCliffStep(speciesId: string): number {
  return CLIMBERS.has(speciesId) ? 3 : 1;
}
