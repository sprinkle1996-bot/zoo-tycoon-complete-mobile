import type { BuildingId, StaffRole } from '../../types/entities';

export interface BuildingConfig {
  id: BuildingId;
  name: string;
  shortName: string;
  cost: number;
  monthlyUpkeep: number;
  serviceType: 'food' | 'drink' | 'gift' | 'restroom' | 'bench' | 'trash' | 'donation';
  pricePerUse: number;
  needRestore: number;
  primaryColor: string;
  roofColor: string;
  description: string;
}

export const BASE_BUILDINGS: readonly BuildingConfig[] = [
  {
    id: 'burger_stand',
    name: 'Safari Burger Stand',
    shortName: 'Burgers',
    cost: 450,
    monthlyUpkeep: 45,
    serviceType: 'food',
    pricePerUse: 10,
    needRestore: 65,
    primaryColor: '#f3e5c7',
    roofColor: '#cc4435',
    description: 'Satisfies guest hunger and brings steady concession income.',
  },
  {
    id: 'lemonade_kiosk',
    name: 'Lemonade Kiosk',
    shortName: 'Drinks',
    cost: 350,
    monthlyUpkeep: 35,
    serviceType: 'drink',
    pricePerUse: 7,
    needRestore: 70,
    primaryColor: '#fff3c4',
    roofColor: '#e2aa2e',
    description: 'Refreshing cold drinks that keep thirsty guests happy.',
  },
  {
    id: 'gift_shop',
    name: 'Zoo Gift Shop',
    shortName: 'Gift Shop',
    cost: 650,
    monthlyUpkeep: 55,
    serviceType: 'gift',
    pricePerUse: 18,
    needRestore: 30,
    primaryColor: '#e8d7b5',
    roofColor: '#2d6e3e',
    description: 'Plush lions & pandas! High profit margin from happy visitors.',
  },
  {
    id: 'restroom',
    name: 'Park Restroom',
    shortName: 'Restroom',
    cost: 320,
    monthlyUpkeep: 30,
    serviceType: 'restroom',
    pricePerUse: 0,
    needRestore: 90,
    primaryColor: '#dce6ec',
    roofColor: '#3a7199',
    description: 'Essential guest amenity preventing unhappy early departures.',
  },
  {
    id: 'park_bench',
    name: 'Wooden Bench',
    shortName: 'Bench',
    cost: 75,
    monthlyUpkeep: 5,
    serviceType: 'bench',
    pricePerUse: 0,
    needRestore: 55,
    primaryColor: '#9e6b3b',
    roofColor: '#694421',
    description: 'Lets tired guests rest and regain energy along walkways.',
  },
  {
    id: 'trash_can',
    name: 'Trash Bin',
    shortName: 'Trash Bin',
    cost: 50,
    monthlyUpkeep: 5,
    serviceType: 'trash',
    pricePerUse: 0,
    needRestore: 0,
    primaryColor: '#48734d',
    roofColor: '#2e4d32',
    description: 'Reduces guest litter on nearby paths.',
  },
  {
    id: 'donation_box',
    name: 'Donation Box',
    shortName: 'Donations',
    cost: 120,
    monthlyUpkeep: 5,
    serviceType: 'donation',
    pricePerUse: 0,
    needRestore: 0,
    primaryColor: '#3d6b38',
    roofColor: '#d9b54a',
    description: 'Place along paths by exhibits (>80% suitability) to collect $5–$50 guest donations! Boosted by Tour Guides.',
  },
] as const;

export const BUILDING_MAP: Record<BuildingId, BuildingConfig> = Object.fromEntries(
  BASE_BUILDINGS.map((b) => [b.id, b]),
) as Record<BuildingId, BuildingConfig>;

export interface StaffConfig {
  role: StaffRole;
  name: string;
  shortName: string;
  hireCost: number;
  monthlySalary: number;
  shirtColor: string;
  hatColor: string;
  description: string;
}

export const BASE_STAFF: readonly StaffConfig[] = [
  {
    role: 'zookeeper',
    name: 'Zookeeper',
    shortName: 'Zookeeper',
    hireCost: 350,
    monthlySalary: 160,
    shirtColor: '#c2a66b',
    hatColor: '#7a5c2e',
    description: 'Enters exhibits via gates to feed, water, clean, and heal land animals.',
  },
  {
    role: 'maintenance',
    name: 'Maintenance Worker',
    shortName: 'Maint.',
    hireCost: 300,
    monthlySalary: 130,
    shirtColor: '#3d74b8',
    hatColor: '#264d7d',
    description: 'Sweeps guest litter and automatically repairs aging fences.',
  },
  {
    role: 'tour_guide',
    name: 'Tour Guide',
    shortName: 'Guide',
    hireCost: 320,
    monthlySalary: 140,
    shirtColor: '#c44b3b',
    hatColor: '#e5b84c',
    description: 'Educates visitors along paths, boosting Guest Happiness and Zoo Rating.',
  },
] as const;

export const STAFF_MAP: Record<StaffRole, StaffConfig> = Object.fromEntries(
  BASE_STAFF.map((s) => [s.role, s]),
) as Record<StaffRole, StaffConfig>;
