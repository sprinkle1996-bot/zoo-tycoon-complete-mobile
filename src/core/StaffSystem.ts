import type { AnimalEntity, StaffEntity, StaffRole } from '../types/entities';

export interface StaffRoleSpec {
  role: StaffRole;
  title: string;
  monthlySalary: number;
  hireCost: number;
  capabilities: readonly string[];
}

export const STAFF_ROLE_SPECS: Record<StaffRole, StaffRoleSpec> = {
  zookeeper: {
    role: 'zookeeper',
    title: 'Zookeeper',
    monthlySalary: 160,
    hireCost: 350,
    capabilities: ['Feed & water land animals', 'Clean exhibit waste', 'Heal sick animals'],
  },
  maintenance: {
    role: 'maintenance',
    title: 'Maintenance Worker',
    monthlySalary: 130,
    hireCost: 300,
    capabilities: ['Empty trash bins', 'Sweep path litter', 'Repair degraded fences'],
  },
  tour_guide: {
    role: 'tour_guide',
    title: 'Tour Guide',
    monthlySalary: 140,
    hireCost: 320,
    capabilities: ['Patrol guest paths', 'Boost nearby guest happiness', 'Increase Donation Box payouts'],
  },
  scientist: {
    role: 'scientist',
    title: 'Dino Scientist',
    monthlySalary: 240,
    hireCost: 520,
    capabilities: ['Incubate dinosaur eggs', 'Care for dinosaurs', 'Deploy DRT tranquilizer capture on escapes'],
  },
  marine_specialist: {
    role: 'marine_specialist',
    title: 'Marine Specialist',
    monthlySalary: 220,
    hireCost: 480,
    capabilities: ['Maintain tank filtration', 'Feed marine animals', 'Train show species (1–5 Star Rating)'],
  },
};

export interface StaffTaskItem {
  kind: 'feed' | 'clean' | 'heal' | 'repair' | 'sweep' | 'incubate' | 'drt_capture' | 'train_show' | 'tour';
  targetX: number;
  targetY: number;
  priority: number;
  label: string;
}

/**
 * Converts a marine animal's 0–100 training level into a classic 1–5 Marine Show Star Rating.
 */
export function getShowStarRating(trainingLevel: number): 1 | 2 | 3 | 4 | 5 {
  if (trainingLevel >= 88) return 5;
  if (trainingLevel >= 70) return 4;
  if (trainingLevel >= 50) return 3;
  if (trainingLevel >= 30) return 2;
  return 1;
}

/**
 * Returns a Donation Box payout multiplier when a Tour Guide is patrolling nearby.
 */
export function getTourGuideDonationMultiplier(
  x: number,
  y: number,
  staffList: readonly StaffEntity[],
): number {
  for (const s of staffList) {
    if (s.role !== 'tour_guide' || !s.duties.leadTours) continue;
    if (Math.hypot(s.x - x, s.y - y) <= 7.5) {
      return 1.5;
    }
  }
  return 1.0;
}

/**
 * Evaluates whether a Scientist should launch a DRT (Dinosaur Recovery Team) tranquilizer recapture
 * for an escaped dinosaur or prehistoric animal.
 */
export function findDrtCaptureTarget(
  scientist: StaffEntity,
  animals: readonly AnimalEntity[],
  isDinoSpecies: (speciesId: string) => boolean,
): AnimalEntity | null {
  let best: AnimalEntity | null = null;
  let bestDist = Infinity;
  for (const a of animals) {
    if (!a.isEscaped || !isDinoSpecies(a.speciesId)) continue;
    const d = Math.hypot(a.x - scientist.x, a.y - scientist.y);
    if (d < bestDist) {
      bestDist = d;
      best = a;
    }
  }
  return best;
}
