import type { ExpansionPack } from '../types/registry';

export interface ScenarioObjectiveSpec {
  id: string;
  label: string;
  target: number;
  unit?: string;
}

export interface ScenarioDefinition {
  id: 'freeform' | 'small_zoo' | 'small_dino_zoo' | 'beach_resort_zoo';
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
      'Build with Base Game, Dinosaur Digs, and Marine Mania combined on a 60×60 park with no time limit.',
    objectives: [
      { id: 'total_species', label: 'Exhibit 8 Complete Collection species', target: 8 },
      { id: 'zoo_rating', label: 'Reach 80+ Zoo Rating', target: 80, unit: '%' },
    ],
  },
] as const;

export const SCENARIO_MAP = Object.fromEntries(
  SCENARIOS.map((s) => [s.id, s]),
) as Record<ScenarioDefinition['id'], ScenarioDefinition>;
