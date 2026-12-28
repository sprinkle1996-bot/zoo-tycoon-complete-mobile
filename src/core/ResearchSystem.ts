import type { AnimalConfig } from '../world/types';
import type { ResearchFundingLevel, ResearchState } from '../types/game';

export type ResearchBudgetTier = Exclude<ResearchFundingLevel, 'none'>;

export interface AnimalUnlockContext {
  elapsedMonths: number;
  research: ResearchState;
  unlockedSecretIds: readonly string[];
  unlockAllSpecies?: boolean;
}

export interface AnimalUnlockStatus {
  unlocked: boolean;
  reason: string;
}

/**
 * Checks whether a species from the 120-animal Complete Collection roster is unlocked for adoption.
 * Supports:
 * - Freeform "Start with All Species Unlocked" toggle
 * - Time-gated species (3, 6, 9, 12 months)
 * - Research-gated endangered & prehistoric species (unlocked via Conservation/Research milestones)
 * - Secret Easter egg species ("Xanadu" Unicorn, Mermaid Statue tank Mermaid, "Cretaceous Corral" Triceratops)
 */
export function getAnimalUnlockStatus(
  animal: AnimalConfig,
  ctx: AnimalUnlockContext,
): AnimalUnlockStatus {
  if (ctx.unlockedSecretIds.includes(animal.id)) {
    return { unlocked: true, reason: 'Unlocked' };
  }

  if (animal.unlockCondition === 'secret') {
    if (animal.id === 'unicorn') {
      return { unlocked: false, reason: 'Secret: Rename any exhibit "Xanadu"' };
    }
    if (animal.id === 'mermaid') {
      return { unlocked: false, reason: 'Secret: Place Mermaid Statue in Saltwater Tank' };
    }
    return { unlocked: false, reason: 'Secret Easter Egg Unlock' };
  }

  if (ctx.unlockAllSpecies) {
    return { unlocked: true, reason: 'Freeform Unlocked' };
  }

  const cond = animal.unlockCondition;
  if (cond === 'beginning') return { unlocked: true, reason: 'Available' };
  if (cond === '3_months') {
    return ctx.elapsedMonths >= 3
      ? { unlocked: true, reason: 'Available' }
      : { unlocked: false, reason: `Unlocks Month 4 (now M${ctx.elapsedMonths + 1})` };
  }
  if (cond === '6_months') {
    return ctx.elapsedMonths >= 6
      ? { unlocked: true, reason: 'Available' }
      : { unlocked: false, reason: `Unlocks Month 7 (now M${ctx.elapsedMonths + 1})` };
  }
  if (cond === '9_months') {
    return ctx.elapsedMonths >= 9
      ? { unlocked: true, reason: 'Available' }
      : { unlocked: false, reason: `Unlocks Month 10 (now M${ctx.elapsedMonths + 1})` };
  }
  if (cond === '12_months') {
    return ctx.elapsedMonths >= 12
      ? { unlocked: true, reason: 'Available' }
      : { unlocked: false, reason: `Unlocks Year 2 (now M${ctx.elapsedMonths + 1})` };
  }

  // Research-gated endangered / prehistoric / deep-marine species
  const unlockedIds = ctx.research.unlockedIds;
  if (animal.pack === 'dino') {
    const ok = unlockedIds.includes('res_dino_care') || unlockedIds.includes('cons_endangered_animals');
    return ok
      ? { unlocked: true, reason: 'Researched' }
      : { unlocked: false, reason: 'Requires Dinosaur Care or Endangered Research' };
  }
  if (animal.pack === 'marine') {
    const ok = unlockedIds.includes('res_marine_care') || unlockedIds.includes('cons_endangered_animals');
    return ok
      ? { unlocked: true, reason: 'Researched' }
      : { unlocked: false, reason: 'Requires Marine Care or Endangered Research' };
  }
  const ok = unlockedIds.includes('cons_endangered_animals') || unlockedIds.includes('res_animal_care');
  return ok
    ? { unlocked: true, reason: 'Researched' }
    : { unlocked: false, reason: 'Requires Animal Care or Endangered Conservation' };
}
