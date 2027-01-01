import type { BiomeTemplate, ScenarioId } from '../types/game';
import type { ExpansionPack } from '../types/registry';

export interface ScenarioObjectiveSpec {
  id: string;
  label: string;
  target: number;
  unit?: string;
}

export interface ScenarioDefinition {
  id: ScenarioId;
  title: string;
  pack: 'freeform' | ExpansionPack;
  difficulty: 'Sandbox' | 'Beginner' | 'Intermediate' | 'Advanced';
  mapWidth: number;
  mapHeight: number;
  startingCash: number;
  unlimitedCash?: boolean;
  monthLimit: number | null;
  availableInPhase: 2 | 3;
  description: string;
  objectives: ScenarioObjectiveSpec[];
  /** Terrain template, when the scenario has no hand-built layout of its own. */
  layout?: BiomeTemplate;
  zooName?: string;
  startingLoan?: number;
  /** Number of other scenarios that must be completed first. */
  unlockAfter?: number;
}

export const SCENARIOS: readonly ScenarioDefinition[] = [
  {
    id: 'small_zoo',
    title: 'Small Zoo',
    pack: 'base',
    difficulty: 'Beginner',
    mapWidth: 40,
    mapHeight: 40,
    startingCash: 20000,
    monthLimit: 12,
    availableInPhase: 2,
    description:
      'Base Game scenario: transform a 40×40 meadow into a thriving neighborhood zoo within 12 months.',
    objectives: [
      { id: 'base_species', label: 'Exhibit 4 different Base Game species', target: 4 },
      { id: 'animal_happiness', label: 'Achieve 70+ Animal Happiness', target: 70, unit: '%' },
      { id: 'guest_happiness', label: 'Achieve 65+ Guest Happiness', target: 65, unit: '%' },
      { id: 'zoo_rating', label: 'Reach 50+ Zoo Rating', target: 50, unit: '%' },
    ],
  },
  {
    id: 'small_dino_zoo',
    title: 'Small Dinosaur Zoo',
    pack: 'dinoDigs',
    difficulty: 'Intermediate',
    mapWidth: 50,
    mapHeight: 50,
    startingCash: 45000,
    monthLimit: 18,
    availableInPhase: 3,
    description:
      'Dinosaur Digs scenario: pre-forested 50×50 park with a starter electrified enclosure. Hatch prehistoric stars safely!',
    objectives: [
      { id: 'dino_species', label: 'Hatch & exhibit 3 Dinosaur Digs species', target: 3 },
      { id: 'dino_suitability', label: '75+ Dinosaur Exhibit Suitability', target: 75, unit: '%' },
      { id: 'zero_escapes', label: 'Maintain 0 active escapes', target: 0 },
      { id: 'zoo_rating', label: 'Reach 65+ Zoo Rating', target: 65, unit: '%' },
    ],
  },
  {
    id: 'beach_resort_zoo',
    title: 'Beach Resort Zoo',
    pack: 'marineMania',
    difficulty: 'Advanced',
    mapWidth: 60,
    mapHeight: 60,
    startingCash: 60000,
    monthLimit: 24,
    availableInPhase: 3,
    description:
      'Marine Mania coastal resort: construct deep Salt Water Tanks and dazzle crowds with a 70+ rating Marine Show!',
    objectives: [
      { id: 'marine_species', label: 'Exhibit 3 Marine Mania species', target: 3 },
      { id: 'show_rating', label: 'Run a Show Tank rated 70+', target: 70, unit: '%' },
      { id: 'guest_happiness', label: 'Maintain 80+ Guest Happiness', target: 80, unit: '%' },
      { id: 'zoo_rating', label: 'Reach 75+ Zoo Rating', target: 75, unit: '%' },
    ],
  },
  {
    id: 'maple_hollow',
    title: 'Maple Hollow Reopens',
    pack: 'base',
    difficulty: 'Beginner',
    mapWidth: 40,
    mapHeight: 40,
    startingCash: 24000,
    startingLoan: 10000,
    monthLimit: 14,
    availableInPhase: 2,
    layout: 'grassy_plains',
    zooName: 'Maple Hollow Zoo',
    description:
      'The town zoo closed ten years ago and left a bank loan behind. Bring the crowds back and prove the place can pay its own way.',
    objectives: [
      { id: 'base_species', label: 'Exhibit 5 different species', target: 5 },
      { id: 'guest_count', label: 'Have 35 guests in the park at once', target: 35 },
      { id: 'monthly_profit', label: 'Finish a month $1,500 in profit', target: 1500, unit: '$' },
    ],
  },
  {
    id: 'dust_creek',
    title: 'Dust Creek Safari',
    pack: 'base',
    difficulty: 'Intermediate',
    mapWidth: 60,
    mapHeight: 60,
    startingCash: 38000,
    monthLimit: 18,
    availableInPhase: 2,
    layout: 'savannah_flats',
    zooName: 'Dust Creek Safari Park',
    unlockAfter: 1,
    description:
      'Dry plains, one watering hole, and a long drive from the city. Guests only come this far for animals that look at home.',
    objectives: [
      { id: 'base_species', label: 'Exhibit 6 different species', target: 6 },
      { id: 'animal_happiness', label: 'Reach 78% Animal Happiness', target: 78, unit: '%' },
      { id: 'guest_count', label: 'Have 50 guests in the park at once', target: 50 },
      { id: 'zoo_rating', label: 'Reach a 65% Zoo Rating', target: 65, unit: '%' },
    ],
  },
  {
    id: 'frostbite_point',
    title: 'Frostbite Point',
    pack: 'base',
    difficulty: 'Intermediate',
    mapWidth: 50,
    mapHeight: 50,
    startingCash: 34000,
    monthLimit: 16,
    availableInPhase: 2,
    layout: 'arctic_tundra',
    zooName: 'Frostbite Point Wildlife Station',
    unlockAfter: 1,
    description:
      'A research outpost at the edge of the ice opens its doors to visitors. Keep cold-weather animals thriving and the walkways spotless.',
    objectives: [
      { id: 'tundra_species', label: 'Exhibit 3 tundra species', target: 3 },
      { id: 'animal_happiness', label: 'Reach 80% Animal Happiness', target: 80, unit: '%' },
      { id: 'cleanliness', label: 'Keep the park 90% clean', target: 90, unit: '%' },
    ],
  },
  {
    id: 'ember_ridge',
    title: 'Ember Ridge',
    pack: 'dinoDigs',
    difficulty: 'Advanced',
    mapWidth: 60,
    mapHeight: 60,
    startingCash: 60000,
    monthLimit: 24,
    availableInPhase: 3,
    layout: 'prehistoric_valley',
    zooName: 'Ember Ridge Preserve',
    unlockAfter: 3,
    description:
      'The investors want giants, the insurers want zero incidents, and the fences are your problem.',
    objectives: [
      { id: 'dino_species', label: 'Exhibit 4 prehistoric species', target: 4 },
      { id: 'dino_suitability', label: 'Reach 80% prehistoric exhibit suitability', target: 80, unit: '%' },
      { id: 'zero_escapes', label: 'No animals on the loose', target: 0 },
      { id: 'monthly_profit', label: 'Finish a month $750 in profit', target: 750, unit: '$' },
    ],
  },
  {
    id: 'harbor_lights',
    title: 'Harbor Lights',
    pack: 'marineMania',
    difficulty: 'Advanced',
    mapWidth: 60,
    mapHeight: 60,
    startingCash: 70000,
    monthLimit: 24,
    availableInPhase: 3,
    layout: 'coastal_beach',
    zooName: 'Harbor Lights Aquarium',
    unlockAfter: 3,
    description:
      'The old fishing pier is now yours. Fill the tanks, train a show worth the ticket, and keep the water clear.',
    objectives: [
      { id: 'marine_species', label: 'Exhibit 4 marine species', target: 4 },
      { id: 'show_rating', label: 'Run a show rated 75%', target: 75, unit: '%' },
      { id: 'guest_count', label: 'Have 60 guests in the park at once', target: 60 },
    ],
  },
  {
    id: 'hillcrest_gardens',
    title: 'Hillcrest Gardens',
    pack: 'base',
    difficulty: 'Beginner',
    mapWidth: 60,
    mapHeight: 60,
    startingCash: 30000,
    monthLimit: 16,
    availableInPhase: 2,
    layout: 'rolling_hills',
    zooName: 'Hillcrest Gardens Zoo',
    description:
      'An old estate in the hills, left to the town on one condition: it must stay as pretty as it was. Plant, build and please.',
    objectives: [
      { id: 'base_species', label: 'Exhibit 5 different species', target: 5 },
      { id: 'beauty', label: 'Reach 30 beauty points with decorations', target: 30 },
      { id: 'guest_count', label: 'Have 45 guests in the park at once', target: 45 },
    ],
  },
  {
    id: 'red_mesa',
    title: 'Red Mesa',
    pack: 'base',
    difficulty: 'Intermediate',
    mapWidth: 60,
    mapHeight: 60,
    startingCash: 42000,
    monthLimit: 20,
    availableInPhase: 2,
    layout: 'red_canyon',
    zooName: 'Red Mesa Wildlife Park',
    unlockAfter: 1,
    description:
      'Flat land is scarce between the cliffs. Fit a desert park around the mesas and give tour buses a reason to stop.',
    objectives: [
      { id: 'desert_species', label: 'Exhibit 6 desert or savannah species', target: 6 },
      { id: 'attraction_count', label: 'Run 3 different attractions', target: 3 },
      { id: 'guest_count', label: 'Have 60 guests in the park at once', target: 60 },
    ],
  },
  {
    id: 'river_camp',
    title: 'River Camp',
    pack: 'base',
    difficulty: 'Intermediate',
    mapWidth: 60,
    mapHeight: 60,
    startingCash: 45000,
    monthLimit: 24,
    availableInPhase: 2,
    layout: 'jungle_river',
    zooName: 'River Camp Rainforest Zoo',
    unlockAfter: 2,
    description:
      'A breeding station on both banks of a jungle river. Keep rainforest animals so content that they raise young.',
    objectives: [
      { id: 'rainforest_species', label: 'Exhibit 5 rainforest species', target: 5 },
      { id: 'animal_happiness', label: 'Reach 78% Animal Happiness', target: 78, unit: '%' },
      { id: 'births', label: 'Welcome 5 newborn animals', target: 5 },
    ],
  },
  {
    id: 'high_pass',
    title: 'High Pass',
    pack: 'base',
    difficulty: 'Advanced',
    mapWidth: 60,
    mapHeight: 60,
    startingCash: 46000,
    monthLimit: 22,
    availableInPhase: 2,
    layout: 'mountain_pass',
    zooName: 'High Pass Mountain Zoo',
    unlockAfter: 3,
    description:
      'Steep ground, thin air and a long road up. Mountain and northern animals only: anything else looks lost here.',
    objectives: [
      { id: 'highland_species', label: 'Exhibit 7 mountain or northern species', target: 7 },
      { id: 'guest_count', label: 'Have 70 guests in the park at once', target: 70 },
      { id: 'zoo_rating', label: 'Reach an 80% Zoo Rating', target: 80, unit: '%' },
    ],
  },
  {
    id: 'lagoon_resort',
    title: 'Lagoon Resort',
    pack: 'marineMania',
    difficulty: 'Advanced',
    mapWidth: 60,
    mapHeight: 60,
    startingCash: 75000,
    monthLimit: 26,
    availableInPhase: 3,
    layout: 'lagoon_islands',
    zooName: 'Lagoon Resort Aquapark',
    unlockAfter: 4,
    description:
      'The hotel chain wants an aquarium across its islands, with boardwalks between them and something to do on every one.',
    objectives: [
      { id: 'marine_species', label: 'Exhibit 3 marine species', target: 3 },
      { id: 'attraction_count', label: 'Run 3 different attractions', target: 3 },
      { id: 'guest_happiness', label: 'Reach 80% Guest Happiness', target: 80, unit: '%' },
    ],
  },
  {
    id: 'sleeping_giant',
    title: 'Sleeping Giant',
    pack: 'dinoDigs',
    difficulty: 'Advanced',
    mapWidth: 60,
    mapHeight: 60,
    startingCash: 70000,
    monthLimit: 26,
    availableInPhase: 3,
    layout: 'old_volcano',
    zooName: 'Sleeping Giant Dinosaur Park',
    unlockAfter: 5,
    description:
      'The volcano has been quiet for ten thousand years. The animals you are about to put around it will not be.',
    objectives: [
      { id: 'dino_species', label: 'Exhibit 5 prehistoric species', target: 5 },
      { id: 'zero_escapes', label: 'No animals on the loose', target: 0 },
      { id: 'attraction_count', label: 'Run 2 different attractions', target: 2 },
      { id: 'guest_count', label: 'Have 60 guests in the park at once', target: 60 },
    ],
  },
  {
    id: 'lakeside_jubilee',
    title: 'Lakeside Jubilee',
    pack: 'base',
    difficulty: 'Advanced',
    mapWidth: 80,
    mapHeight: 80,
    startingCash: 60000,
    monthLimit: 30,
    availableInPhase: 2,
    layout: 'great_lake',
    zooName: 'Lakeside Jubilee Zoo',
    unlockAfter: 6,
    description:
      'The city turns two hundred and wants a zoo worth the party: many animals, fine gardens and a full day out.',
    objectives: [
      { id: 'total_species', label: 'Exhibit 12 different species', target: 12 },
      { id: 'beauty', label: 'Reach 60 beauty points with decorations', target: 60 },
      { id: 'attraction_count', label: 'Run 5 different attractions', target: 5 },
      { id: 'zoo_rating', label: 'Reach an 80% Zoo Rating', target: 80, unit: '%' },
    ],
  },
  {
    id: 'in_the_black',
    title: 'In the Black',
    pack: 'base',
    difficulty: 'Advanced',
    mapWidth: 60,
    mapHeight: 60,
    startingCash: 28000,
    startingLoan: 25000,
    monthLimit: 30,
    availableInPhase: 2,
    layout: 'grassy_plains',
    zooName: 'Millbrook City Zoo',
    unlockAfter: 4,
    description:
      'The city council hands you a maxed-out loan and thirty months. Clear the debt, build a reserve, and keep the zoo worth visiting.',
    objectives: [
      { id: 'loan_free', label: 'Owe the bank nothing', target: 0, unit: '$' },
      { id: 'cash_on_hand', label: 'Hold $25,000 in cash', target: 25000, unit: '$' },
      { id: 'zoo_rating', label: 'Reach a 70% Zoo Rating', target: 70, unit: '%' },
    ],
  },
  {
    id: 'freeform',
    title: 'Freeform Sandbox',
    pack: 'freeform',
    difficulty: 'Sandbox',
    mapWidth: 60,
    mapHeight: 60,
    startingCash: 50000,
    monthLimit: null,
    availableInPhase: 2,
    description:
      'Build with Base Game, Dinosaur Digs, and Marine Mania combined in a park of any size, with no time limit.',
    objectives: [
      { id: 'total_species', label: 'Exhibit 8 Complete Collection species', target: 8 },
      { id: 'zoo_rating', label: 'Reach 80+ Zoo Rating', target: 80, unit: '%' },
    ],
  },
] as const;

export const SCENARIO_MAP = Object.fromEntries(
  SCENARIOS.map((s) => [s.id, s]),
) as Record<ScenarioDefinition['id'], ScenarioDefinition>;

export function isScenarioUnlocked(sc: ScenarioDefinition, completed: ReadonlySet<string>): boolean {
  return completed.has(sc.id) || completed.size >= (sc.unlockAfter ?? 0);
}
