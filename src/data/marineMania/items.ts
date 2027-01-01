import type { BuildingConfig, StaffConfig } from '../base/buildings';
import type { FenceConfig } from '../base/fences';
import type { SceneryConfig } from '../base/scenery';

export const MARINE_FENCES: readonly (FenceConfig & {
  pack: 'marineMania';
  isTankWall?: boolean;
})[] = [
  {
    id: 'tank_plexiglass',
    name: 'Plexiglass Tank Wall',
    shortName: 'Plexiglass',
    pack: 'marineMania',
    cost: 95,
    strength: 4,
    visibility: 1.35,
    heightPx: 28,
    color: '#5ec8eb',
    postColor: '#255a75',
    isTankWall: true,
    description: 'Crystal-clear modular saltwater tank wall for underwater viewing.',
  },
  {
    id: 'tank_concrete',
    name: 'Armored Glass Tank Wall',
    shortName: 'Strong Glass',
    pack: 'marineMania',
    cost: 120,
    strength: 5,
    visibility: 1.3,
    heightPx: 28,
    color: '#6fc3dc',
    postColor: '#4d5f6c',
    isTankWall: true,
    description: 'Thick laminated glass in a steel frame, strong enough for Orcas and just as clear.',
  },
  {
    id: 'tank_portal',
    name: 'Tank Portal / Ramp',
    shortName: 'Tank Portal',
    pack: 'marineMania',
    cost: 80,
    strength: 4,
    visibility: 1.0,
    heightPx: 24,
    color: '#3eb5c9',
    postColor: '#1f4f63',
    isGate: true,
    isTankWall: true,
    description: 'Marine Specialist access portal and ramp for hybrid Sea Lion exhibits.',
  },
] as const;

export const MARINE_SCENERY: readonly (SceneryConfig & { pack: 'marineMania' })[] = [
  {
    id: 'water_filter',
    name: 'Tank Water Filter',
    shortName: 'Filter',
    pack: 'marineMania',
    kind: 'marine_item',
    cost: 380,
    biome: 'Marine',
    primaryColor: '#4d92b5',
    accentColor: '#b9e8fc',
    description: 'Keeps Salt Water Tank cleanliness high — essential for all marine animals.',
  },
  {
    id: 'marine_buoy',
    name: 'Play Buoy & Ball',
    shortName: 'Buoy Toy',
    pack: 'marineMania',
    kind: 'marine_item',
    cost: 160,
    biome: 'Marine',
    primaryColor: '#e85b48',
    accentColor: '#fff5e0',
    description: 'Floating enrichment toy for Dolphin, Orca, and Sea Lion balance tricks.',
  },
  {
    id: 'show_hoop',
    name: 'Marine Show Hoop',
    shortName: 'Show Hoop',
    pack: 'marineMania',
    kind: 'marine_item',
    cost: 290,
    biome: 'Marine',
    primaryColor: '#f2b838',
    accentColor: '#3096c9',
    description: 'Boosts Marine Show Rating! Dolphins, Orcas & Sea Lions jump through it during shows.',
  },
  {
    id: 'coral_reef',
    name: 'Kelp & Coral Reef',
    shortName: 'Coral Reef',
    pack: 'marineMania',
    kind: 'marine_item',
    cost: 120,
    biome: 'Marine',
    primaryColor: '#eb7a67',
    accentColor: '#47b08e',
    description: 'Colorful underwater coral & kelp formation improving tank suitability.',
  },
  {
    id: 'mermaid_statue',
    name: 'Mermaid Statue',
    shortName: 'Mermaid Stat.',
    pack: 'marineMania',
    kind: 'marine_item',
    cost: 950,
    biome: 'Marine',
    primaryColor: '#7fd1c7',
    accentColor: '#f2e4c4',
    description: 'Enchanted sea-jade statue! Place inside a Saltwater Tank to awaken a legendary Mermaid!',
  },
] as const;

export const MARINE_BUILDINGS: readonly (BuildingConfig & { pack: 'marineMania' })[] = [
  {
    id: 'show_grandstand',
    category: 'attractions',
    name: 'Marine Show Grandstand',
    shortName: 'Grandstand',
    pack: 'marineMania',
    cost: 950,
    monthlyUpkeep: 75,
    serviceType: 'gift',
    pricePerUse: 15,
    needRestore: 35,
    primaryColor: '#e6edf2',
    roofColor: '#1f74a3',
    description:
      'Place beside a Salt Water Tank with trainable marine animals to host live Marine Shows!',
  },
] as const;

export const MARINE_STAFF: readonly (StaffConfig & { pack: 'marineMania' })[] = [
  {
    role: 'marine_specialist',
    name: 'Marine Specialist',
    shortName: 'Marine Spec.',
    pack: 'marineMania',
    hireCost: 480,
    monthlySalary: 220,
    shirtColor: '#2587b8',
    hatColor: '#f2c14e',
    description: 'Feeds marine animals, maintains water filters, and trains show performers.',
  },
] as const;
