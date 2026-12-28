import type { GuestEntity } from '../types/entities';

export interface GuestNeedReport {
  lowestNeed: 'hunger' | 'thirst' | 'bathroom' | 'energy' | 'fun' | null;
  thought: string | null;
  tone: 'good' | 'neutral' | 'bad';
}

/**
 * Evaluates a guest's 5 decaying meters (hunger, thirst, bathroom, energy, fun)
 * and produces a classic Zoo Tycoon thought string when any meter drops below 30.
 */
export function evaluateGuestLowNeedThought(
  guest: GuestEntity,
  nearbyLitterCount = 0,
): GuestNeedReport {
  if (nearbyLitterCount >= 2) {
    return {
      lowestNeed: null,
      thought: 'This zoo is too dirty!',
      tone: 'bad',
    };
  }

  const meters: Array<{
    key: 'hunger' | 'thirst' | 'bathroom' | 'energy' | 'fun';
    val: number;
    thought: string;
  }> = [
    { key: 'bathroom', val: guest.restroom, thought: "I really need to find a Restroom!" },
    { key: 'hunger', val: guest.hunger, thought: "I'm hungry, I'll look for a Burger Stand." },
    { key: 'thirst', val: guest.thirst, thought: "I'm thirsty — where is a Lemonade Kiosk?" },
    { key: 'energy', val: guest.energy, thought: "My feet hurt! I'd love a Park Bench to sit on." },
    { key: 'fun', val: guest.fun, thought: 'I want to see more exciting animals or a Marine Show!' },
  ];

  meters.sort((a, b) => a.val - b.val);
  const lowest = meters[0];
  if (lowest && lowest.val < 30) {
    return {
      lowestNeed: lowest.key,
      thought: lowest.thought,
      tone: 'bad',
    };
  }
  return { lowestNeed: null, thought: null, tone: 'neutral' };
}

/**
 * Rolls a Donation Box contribution ($5–$50) when a guest views an exhibit with >80% suitability.
 * Weighted by suitability, guest happiness, cash on hand, and nearby Tour Guides.
 */
export function rollDonationBoxAmount(
  exhibitSuitability: number,
  guestHappiness: number,
  guestCash: number,
  tourGuideMultiplier = 1.0,
  rng: () => number = Math.random,
): number {
  if (exhibitSuitability <= 80 || guestCash < 5) return 0;

  // Base chance 24% at 81% suitability, scaling up to ~55% at 100% suitability + happy guest + Tour Guide
  const suitFactor = (exhibitSuitability - 80) / 20; // 0..1
  const happyFactor = Math.max(0, (guestHappiness - 55) / 45);
  const chance = Math.min(0.75, (0.24 + suitFactor * 0.22 + happyFactor * 0.12) * tourGuideMultiplier);

  if (rng() > chance) return 0;

  const raw = 5 + Math.floor((suitFactor * 22 + happyFactor * 14 + rng() * 14) * tourGuideMultiplier);
  const rounded = Math.max(5, Math.min(50, Math.round(raw / 5) * 5));
  return Math.min(guestCash, rounded);
}
