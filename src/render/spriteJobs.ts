import { posing } from './posing';
import type { BuildingId, SceneryId } from '../types/entities';
import { buildAnimalModel, type Pose } from './animalModels';
import { buildBuildingModel } from './buildingModels';
import type { Model } from './model3d';
import { buildDiverModel, buildPersonModel, type PersonLook } from './personModels';
import { buildSceneryModel } from './sceneryModels';

type Subject =
  | { kind: 'animal'; id: string; pose: Pose; frame: number }
  | { kind: 'person'; look: PersonLook; frame: number }
  | { kind: 'diver'; variant: number; frame: number }
  | { kind: 'scenery'; id: SceneryId }
  | { kind: 'building'; id: BuildingId };

/** Everything needed to draw one sprite, in a form that can be sent to another thread. */
export type SpriteJob = Subject & { heading: number; scale: number; /** A picture for a menu, where nothing moves. */ still?: true };

export function buildModel(job: SpriteJob): Model {
  posing.still = Boolean(job.still);
  switch (job.kind) {
    case 'animal':
      return buildAnimalModel(job.id, job.pose, job.frame);
    case 'person':
      return buildPersonModel(job.look, job.frame);
    case 'diver':
      return buildDiverModel(job.variant, job.frame);
    case 'scenery':
      return buildSceneryModel(job.id);
    case 'building':
      return buildBuildingModel(job.id);
  }
}
