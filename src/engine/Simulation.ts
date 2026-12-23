import { ANIMAL_CATALOG, BUILDING_CATALOG, FENCE_CATALOG } from '../data/catalog';
import { TERRAIN_MAP } from '../data/terrain';
import type {
  AnimalEntity,
  AnimalId,
  ExhibitInfo,
  FenceId,
  GuestEntity,
  LitterItem,
  PlacedBuilding,
  StaffEntity,
} from '../types/entities';
import type { CardinalEdge, TileCoord } from '../types/grid';
import { restoreExhibitPower, setSymmetricFence } from './ExhibitManager';
import type { TileMap } from './TileMap';

const GUEST_FIRST_NAMES = [
  'Maya',
  'Liam',
  'Chloe',
  'Noah',
  'Sofia',
  'Lucas',
  'Aria',
  'Ethan',
  'Zoe',
  'Owen',
  'Nora',
  'Caleb',
  'Mila',
  'Leo',
  'Hannah',
  'Sam',
];

const SHIRT_COLORS = ['#d9534f', '#3b82c4', '#e6a23c', '#53a653', '#c96bb8', '#3da6a6'];
const HAT_COLORS = ['#f3e2b8', '#425870', '#8c5332', '#2f633c', '#d4823b'];

const MAX_ACTIVE_GUESTS = 64;

export interface SimCallbacks {
  onRevenue: (kind: 'admissions' | 'concessions' | 'gifts', amount: number) => void;
  onNotify: (text: string, tone: 'info' | 'success' | 'warning' | 'error') => void;
  onBirth: (speciesId: AnimalId, x: number, y: number, exhibitId: string | null) => void;
  onExhibitsDirty: () => void;
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function moveToward(
  entity: { x: number; y: number; targetX: number; targetY: number },
  speed: number,
  dt: number,
): boolean {
  const dx = entity.targetX - entity.x;
  const dy = entity.targetY - entity.y;
  const dist = Math.hypot(dx, dy);
  if (dist <= speed * dt + 0.03) {
    entity.x = entity.targetX;
    entity.y = entity.targetY;
    return true;
  }
  entity.x += (dx / dist) * speed * dt;
  entity.y += (dy / dist) * speed * dt;
  return false;
}

export class SimulationEngine {
  private guestSpawnTimer = 0;
  private guestIdSeq = 1;
  private litterIdSeq = 1;

  step(
    dt: number,
    map: TileMap,
    exhibits: ExhibitInfo[],
    animals: AnimalEntity[],
    guests: GuestEntity[],
    staff: StaffEntity[],
    buildings: readonly PlacedBuilding[],
    litter: LitterItem[],
    admissionPrice: number,
    zooRating: number,
    callbacks: SimCallbacks,
  ): void {
    this.updateExhibitsAndShows(dt, exhibits, animals, guests, callbacks);
    this.updateAnimals(dt, map, exhibits, animals, litter, callbacks);
    this.updateGuestSpawning(dt, map, animals, guests, admissionPrice, zooRating, callbacks);
    this.updateGuests(dt, map, exhibits, animals, guests, buildings, litter, callbacks);
    this.updateStaff(dt, map, exhibits, animals, guests, staff, litter, callbacks);
  }

  private updateExhibitsAndShows(
    dt: number,
    exhibits: ExhibitInfo[],
    animals: readonly AnimalEntity[],
    guests: GuestEntity[],
    callbacks: SimCallbacks,
  ): void {
    for (const ex of exhibits) {
      // Marine Tank water cleanliness simulation
      if (ex.isTank) {
        const residentCount = ex.animalIds.length;
        const decay = residentCount * 0.24 * dt;
        const filterRecovery = ex.filterCount * 0.65 * dt;
        ex.waterCleanliness = clamp(ex.waterCleanliness - decay + filterRecovery, 15, 100);

        // Live Marine Show cycles when Grandstand + trainable performers are present
        if (ex.hasGrandstand && ex.showRating > 0) {
          if (ex.showActiveTimer > 0) {
            ex.showActiveTimer = Math.max(0, ex.showActiveTimer - dt);
          } else if (Math.random() < dt * 0.06) {
            ex.showActiveTimer = 9;
            // Delight nearby guests and collect show seat bonus
            let spectators = 0;
            const center = ex.tiles[Math.floor(ex.tiles.length / 2)];
            for (const g of guests) {
              if (center && Math.hypot(g.x - center.x, g.y - center.y) <= 12) {
                g.happiness = clamp(g.happiness + 12 + ex.showRating * 0.1, 0, 100);
                g.thought = `Amazing Marine Show! (${ex.showRating}% rating!)`;
                spectators++;
              }
            }
            const ticketBonus = Math.max(40, spectators * 14);
            callbacks.onRevenue('admissions', ticketBonus);
            callbacks.onNotify(
              `Marine Show in ${ex.name}! Rating ${ex.showRating}% (+$${ticketBonus})`,
              'success',
            );
          }
        }
      }

      // Live Show Rating refresh from current animal training & happiness
      if (ex.isTank && ex.hasGrandstand) {
        const performers = animals.filter(
          (a) =>
            a.exhibitId === ex.id &&
            !a.isEgg &&
            !a.isEscaped &&
            ANIMAL_CATALOG[a.speciesId]?.trainableForShows,
        );
        if (performers.length > 0) {
          const avgTraining =
            performers.reduce((acc, a) => acc + a.trainingLevel, 0) / performers.length;
          const avgHappiness =
            performers.reduce((acc, a) => acc + a.happiness, 0) / performers.length;
          const marqueeBonus = performers.some((a) => a.speciesId === 'orca')
            ? 14
            : performers.some((a) => a.speciesId === 'bottlenose_dolphin')
              ? 10
              : 7;
          const propBonus = Math.min(20, ex.hoopCount * 10 + ex.toyCount * 6);
          const multiBonus = Math.min(8, (performers.length - 1) * 4);
          ex.showRating = clamp(
            Math.round(avgTraining * 0.42 + avgHappiness * 0.28 + marqueeBonus + propBonus + multiBonus),
            0,
            100,
          );
        }
      }
    }
  }

  private updateAnimals(
    dt: number,
    map: TileMap,
    exhibits: readonly ExhibitInfo[],
    animals: AnimalEntity[],
    litter: LitterItem[],
    callbacks: SimCallbacks,
  ): void {
    for (const animal of animals) {
      const cfg = ANIMAL_CATALOG[animal.speciesId];
      if (!cfg) continue;

      const exhibit = animal.exhibitId
        ? exhibits.find((e) => e.id === animal.exhibitId) ?? null
        : null;

      // Dinosaur Digs Egg Incubation State
      if (animal.isEgg) {
        const passiveRate = exhibit && exhibit.incubatorCount > 0 ? 2.4 : 0.45;
        animal.eggProgress = clamp(animal.eggProgress + dt * passiveRate, 0, 100);
        if (animal.eggProgress >= 100) {
          animal.isEgg = false;
          animal.isBaby = true;
          animal.ageMonths = 0;
          callbacks.onNotify(`A ${cfg.name} hatched from its egg!`, 'success');
          callbacks.onExhibitsDirty();
        }
        continue;
      }

      // Needs decay
      animal.hunger = clamp(animal.hunger - dt * 0.42, 0, 100);
      animal.thirst = clamp(animal.thirst - dt * (cfg.requiresTank ? 0.08 : 0.48), 0, 100);

      if (cfg.requiresTank) {
        animal.thirst = 100;
      } else if (exhibit && (exhibit.terrainCounts.fresh_water ?? 0) > 0) {
        animal.thirst = clamp(animal.thirst + dt * 0.36, 0, 100);
      }

      const hasShelter = exhibit
        ? cfg.requiresTank
          ? exhibit.filterCount > 0
          : exhibit.shelters.length > 0
        : false;
      animal.privacy = clamp(animal.privacy + (hasShelter ? dt * 0.4 : -dt * 0.2), 15, 100);

      // Health logic (including murky water check for Marine Mania)
      const wasteNearby = litter.filter(
        (l) => l.isAnimalWaste && Math.hypot(l.x - animal.x, l.y - animal.y) < 5,
      ).length;
      const murkyTank = Boolean(cfg.requiresTank && exhibit && exhibit.waterCleanliness < 40);
      if (animal.hunger < 20 || animal.thirst < 20 || wasteNearby >= 4 || murkyTank) {
        animal.health = clamp(animal.health - dt * 0.55, 10, 100);
        if (animal.health < 45) animal.isSick = true;
      } else if (!animal.isSick) {
        animal.health = clamp(animal.health + dt * 0.14, 0, 100);
      }

      // Happiness trends smoothly toward suitability + needs
      const targetHappiness = animal.isEscaped
        ? 25
        : animal.suitability * 0.52 +
          animal.hunger * 0.18 +
          animal.thirst * 0.12 +
          animal.health * 0.12 +
          animal.privacy * 0.06;
      animal.happiness = clamp(
        animal.happiness + (targetHappiness - animal.happiness) * Math.min(1, dt * 0.38),
        0,
        100,
      );

      // Gentle passive show training practice if hoop/buoy is in the tank
      if (cfg.trainableForShows && exhibit && (exhibit.hoopCount > 0 || exhibit.toyCount > 0)) {
        animal.trainingLevel = clamp(animal.trainingLevel + dt * 0.5, 0, 100);
      }

      // Occasional waste for land animals
      if (
        exhibit &&
        !cfg.requiresTank &&
        !animal.isEscaped &&
        Math.random() < dt * 0.014 &&
        litter.length < 40
      ) {
        litter.push({
          id: `waste_${this.litterIdSeq++}`,
          x: Math.floor(animal.x),
          y: Math.floor(animal.y),
          isAnimalWaste: true,
        });
      }

      // Dinosaur Digs: Electrified fence power flicker & extreme escape risk
      if (exhibit && !animal.isEscaped) {
        const weakFence = exhibit.minFenceStrength < cfg.minFenceStrength;
        const missingElectric = Boolean(cfg.requiresElectricFence && (!exhibit.isElectrified || !exhibit.isPowered));
        const agitated = animal.happiness < 40;

        // Rare power surge if dinosaur is unhappy inside an electrified exhibit
        if (
          cfg.requiresElectricFence &&
          exhibit.isElectrified &&
          exhibit.isPowered &&
          agitated &&
          Math.random() < dt * 0.018
        ) {
          this.tripExhibitPower(map, exhibit, callbacks);
        }

        if ((weakFence || missingElectric || agitated) && Math.random() < dt * cfg.escapeRisk * 0.1) {
          this.damageExhibitFence(map, exhibit, missingElectric ? 28 : weakFence ? 18 : 10, callbacks);
        }
      } else if (!exhibit && !animal.isEscaped && !cfg.requiresTank) {
        animal.isEscaped = true;
        callbacks.onNotify(`${cfg.name} escaped its exhibit!`, 'error');
      }

      // Breeding check for happy adult pairs
      if (animal.breedCooldown > 0) {
        animal.breedCooldown = Math.max(0, animal.breedCooldown - dt);
      }
      if (
        exhibit &&
        !animal.isBaby &&
        !animal.isEscaped &&
        animal.breedCooldown <= 0 &&
        animal.suitability >= 70 &&
        animal.happiness >= 75 &&
        Math.random() < dt * 0.012
      ) {
        const peers = animals.filter(
          (a) =>
            a.exhibitId === exhibit.id &&
            a.speciesId === animal.speciesId &&
            !a.isEscaped &&
            !a.isEgg,
        );
        const adultPeers = peers.filter((a) => !a.isBaby);
        const maxRoom = Math.floor(exhibit.tiles.length / Math.max(4, cfg.minSpacePerAnimal));
        if (adultPeers.length >= 2 && peers.length < Math.min(cfg.idealGroupMax + 1, maxRoom)) {
          animal.breedCooldown = 90;
          for (const p of adultPeers) p.breedCooldown = 90;
          callbacks.onBirth(animal.speciesId, animal.x, animal.y, exhibit.id);
        }
      }

      // Movement & swimming
      animal.wanderTimer -= dt;
      const prevX = animal.x;
      const speed = animal.isEscaped
        ? 1.55
        : cfg.requiresTank
          ? 1.15
          : animal.isBaby
            ? 0.75
            : 0.9;
      const arrived = moveToward(animal, speed, dt);
      if (Math.abs(animal.x - prevX) > 0.002) {
        animal.facingLeft = animal.x < prevX;
      }

      if (arrived && animal.wanderTimer <= 0) {
        animal.wanderTimer = cfg.requiresTank ? 0.6 + Math.random() * 1.4 : 1.4 + Math.random() * 2.6;
        if (exhibit && !animal.isEscaped && exhibit.tiles.length > 0) {
          const candidates = exhibit.tiles.filter((tc) => {
            const t = map.getTile(tc.x, tc.y);
            if (!t) return false;
            const isWater = TERRAIN_MAP[t.terrain].isWater;
            if (cfg.requiresTank && !cfg.isHybrid) return isWater;
            if (cfg.isHybrid || animal.speciesId === 'polar_bear') return true;
            return !isWater;
          });
          const pool = candidates.length > 0 ? candidates : exhibit.tiles;
          const pick = pool[Math.floor(Math.random() * pool.length)];
          animal.targetX = pick.x + 0.25 + Math.random() * 0.5;
          animal.targetY = pick.y + 0.25 + Math.random() * 0.5;
        } else if (!cfg.requiresTank) {
          const rx = clamp(Math.floor(animal.x + (Math.random() * 8 - 4)), 2, map.width - 3);
          const ry = clamp(Math.floor(animal.y + (Math.random() * 8 - 4)), 2, map.height - 3);
          const tile = map.getTile(rx, ry);
          if (tile && !TERRAIN_MAP[tile.terrain].isWater) {
            animal.targetX = rx + 0.5;
            animal.targetY = ry + 0.5;
          }
        }
      }
    }
  }

  private tripExhibitPower(
    map: TileMap,
    exhibit: ExhibitInfo,
    callbacks: SimCallbacks,
  ): void {
    const edges: CardinalEdge[] = ['n', 'e', 's', 'w'];
    let tripped = false;
    for (const tc of exhibit.tiles) {
      const tile = map.getTile(tc.x, tc.y);
      if (!tile) continue;
      for (const edge of edges) {
        const seg = tile.edges[edge];
        if (seg && FENCE_CATALOG[seg.fenceId as FenceId]?.isElectrified && seg.isPowered) {
          setSymmetricFence(map, tc.x, tc.y, edge, { ...seg, isPowered: false });
          tripped = true;
        }
      }
    }
    if (tripped) {
      callbacks.onNotify(`Power failure in ${exhibit.name}! Dinosaurs may escape!`, 'error');
      callbacks.onExhibitsDirty();
    }
  }

  private damageExhibitFence(
    map: TileMap,
    exhibit: ExhibitInfo,
    damage: number,
    callbacks: SimCallbacks,
  ): void {
    const edges: CardinalEdge[] = ['n', 'e', 's', 'w'];
    for (const tc of exhibit.tiles) {
      const tile = map.getTile(tc.x, tc.y);
      if (!tile) continue;
      for (const edge of edges) {
        const seg = tile.edges[edge];
        if (seg && !seg.isGate && seg.health > 0) {
          const nextHealth = Math.max(0, seg.health - damage);
          setSymmetricFence(
            map,
            tc.x,
            tc.y,
            edge,
            nextHealth <= 0 ? null : { ...seg, health: nextHealth },
          );
          if (nextHealth <= 0) {
            callbacks.onNotify(`A fence broke in ${exhibit.name}!`, 'error');
            callbacks.onExhibitsDirty();
          }
          return;
        }
      }
    }
  }

  private updateGuestSpawning(
    dt: number,
    map: TileMap,
    animals: readonly AnimalEntity[],
    guests: GuestEntity[],
    admissionPrice: number,
    zooRating: number,
    callbacks: SimCallbacks,
  ): void {
    if (guests.length >= MAX_ACTIVE_GUESTS) return;

    const speciesCount = new Set(
      animals.filter((a) => !a.isEscaped && !a.isEgg).map((a) => a.speciesId),
    ).size;
    const fairPrice = 15 + speciesCount * 6.5 + zooRating * 0.26;
    const priceFactor =
      admissionPrice <= fairPrice ? 1 : Math.max(0.15, fairPrice / admissionPrice);

    const baseInterval = speciesCount === 0 ? 7.0 : Math.max(1.4, 5.0 - speciesCount * 0.6);
    const interval = baseInterval / priceFactor;

    this.guestSpawnTimer += dt;
    if (this.guestSpawnTimer < interval) return;
    this.guestSpawnTimer = 0;

    const ex = map.entranceCenter.x;
    const ey = map.entranceCenter.y;
    const id = `guest_${this.guestIdSeq++}`;
    const name = `${GUEST_FIRST_NAMES[this.guestIdSeq % GUEST_FIRST_NAMES.length]} #${this.guestIdSeq}`;

    guests.push({
      id,
      name,
      x: ex + 0.5,
      y: ey + 0.5,
      targetX: ex + 0.5,
      targetY: Math.max(2, ey - 3) + 0.5,
      shirtColor: SHIRT_COLORS[this.guestIdSeq % SHIRT_COLORS.length],
      hatColor: HAT_COLORS[this.guestIdSeq % HAT_COLORS.length],
      hunger: 72 + Math.random() * 25,
      thirst: 70 + Math.random() * 25,
      restroom: 78 + Math.random() * 20,
      energy: 82 + Math.random() * 18,
      happiness: admissionPrice > fairPrice + 12 ? 58 : 78,
      cash: 55 + Math.floor(Math.random() * 65),
      thought: 'Excited to explore the park!',
      timeInPark: 0,
      leaving: false,
      seenSpecies: [],
      moveTimer: 0,
    });

    callbacks.onRevenue('admissions', admissionPrice);
  }

  private updateGuests(
    dt: number,
    map: TileMap,
    exhibits: readonly ExhibitInfo[],
    animals: readonly AnimalEntity[],
    guests: GuestEntity[],
    buildings: readonly PlacedBuilding[],
    litter: LitterItem[],
    callbacks: SimCallbacks,
  ): void {
    const escapedAnimals = animals.filter((a) => a.isEscaped);

    for (let i = guests.length - 1; i >= 0; i--) {
      const g = guests[i];
      g.timeInPark += dt;
      g.hunger = clamp(g.hunger - dt * 0.5, 0, 100);
      g.thirst = clamp(g.thirst - dt * 0.6, 0, 100);
      g.restroom = clamp(g.restroom - dt * 0.45, 0, 100);
      g.energy = clamp(g.energy - dt * 0.32, 0, 100);

      for (const esc of escapedAnimals) {
        if (Math.hypot(esc.x - g.x, esc.y - g.y) < 6.5) {
          g.happiness = clamp(g.happiness - dt * 16, 5, 100);
          g.thought = 'Run! A creature escaped!';
          g.leaving = true;
        }
      }

      const nearbyLitter = litter.find(
        (l) => !l.isAnimalWaste && Math.hypot(l.x - g.x, l.y - g.y) < 2.2,
      );
      if (nearbyLitter) {
        g.happiness = clamp(g.happiness - dt * 1.3, 10, 100);
      }

      if (g.hunger < 20) {
        g.happiness = clamp(g.happiness - dt * 1.4, 10, 100);
        g.thought = "I'm hungry — looking for a burger stand!";
      } else if (g.thirst < 20) {
        g.happiness = clamp(g.happiness - dt * 1.4, 10, 100);
        g.thought = 'So thirsty! Need a lemonade kiosk.';
      } else if (g.restroom < 18) {
        g.happiness = clamp(g.happiness - dt * 1.6, 10, 100);
        g.thought = 'Need to find a restroom!';
      }

      if (g.timeInPark > 165 || (g.happiness < 22 && g.timeInPark > 30)) {
        g.leaving = true;
      }

      const speed = g.leaving ? 1.8 : 1.35;
      const arrived = moveToward(g, speed, dt);

      if (arrived) {
        if (
          g.leaving &&
          Math.hypot(g.x - (map.entranceCenter.x + 0.5), g.y - (map.entranceCenter.y + 0.5)) < 1.8
        ) {
          guests.splice(i, 1);
          continue;
        }

        this.checkGuestExhibitViewing(g, exhibits, animals);
        this.checkGuestBuildingUse(g, buildings, litter, callbacks);

        g.moveTimer -= dt;
        if (g.moveTimer <= 0) {
          g.moveTimer = 0.25 + Math.random() * 0.45;
          const next = this.pickNextGuestStep(g, map, exhibits, buildings);
          g.targetX = next.x + 0.25 + Math.random() * 0.5;
          g.targetY = next.y + 0.25 + Math.random() * 0.5;
        }
      }
    }
  }

  private checkGuestExhibitViewing(
    g: GuestEntity,
    exhibits: readonly ExhibitInfo[],
    animals: readonly AnimalEntity[],
  ): void {
    for (const ex of exhibits) {
      if (ex.animalIds.length === 0) continue;
      const resident = animals.find(
        (a) => a.exhibitId === ex.id && !a.isEgg && Math.hypot(a.x - g.x, a.y - g.y) <= 4.5,
      );
      if (!resident) continue;
      const cfg = ANIMAL_CATALOG[resident.speciesId];
      if (!cfg) continue;

      if (!g.seenSpecies.includes(resident.speciesId)) {
        g.seenSpecies.push(resident.speciesId);
        const thrill = (cfg.guestAppeal / 100) * 15 * (0.45 + resident.happiness / 140);
        g.happiness = clamp(g.happiness + thrill, 0, 100);
        g.thought =
          cfg.pack === 'dinoDigs'
            ? `Unbelievable! A real ${cfg.name}!`
            : cfg.pack === 'marineMania'
              ? `The ${cfg.name} tank is breathtaking!`
              : `Wow, the ${cfg.name} looks so happy!`;
      } else {
        g.happiness = clamp(g.happiness + 0.9, 0, 100);
      }
      return;
    }
  }

  private checkGuestBuildingUse(
    g: GuestEntity,
    buildings: readonly PlacedBuilding[],
    litter: LitterItem[],
    callbacks: SimCallbacks,
  ): void {
    for (const b of buildings) {
      if (Math.hypot(b.x + 0.5 - g.x, b.y + 0.5 - g.y) > 2.4) continue;
      const cfg = BUILDING_CATALOG[b.buildingId];
      if (!cfg) continue;

      if (b.buildingId === 'show_grandstand' && g.cash >= cfg.pricePerUse && Math.random() < 0.35) {
        g.cash -= cfg.pricePerUse;
        g.happiness = clamp(g.happiness + 12, 0, 100);
        b.totalVisits++;
        b.totalRevenue += cfg.pricePerUse;
        g.thought = 'Got front-row seats at the Marine Show Grandstand!';
        callbacks.onRevenue('admissions', cfg.pricePerUse);
        return;
      }

      if (cfg.serviceType === 'food' && g.hunger < 60 && g.cash >= cfg.pricePerUse) {
        g.hunger = clamp(g.hunger + cfg.needRestore, 0, 100);
        g.happiness = clamp(g.happiness + 9, 0, 100);
        g.cash -= cfg.pricePerUse;
        b.totalVisits++;
        b.totalRevenue += cfg.pricePerUse;
        g.thought = 'That Safari Burger hit the spot!';
        callbacks.onRevenue('concessions', cfg.pricePerUse);
        this.maybeDropLitter(g, buildings, litter);
        return;
      }
      if (cfg.serviceType === 'drink' && g.thirst < 60 && g.cash >= cfg.pricePerUse) {
        g.thirst = clamp(g.thirst + cfg.needRestore, 0, 100);
        g.happiness = clamp(g.happiness + 8, 0, 100);
        g.cash -= cfg.pricePerUse;
        b.totalVisits++;
        b.totalRevenue += cfg.pricePerUse;
        g.thought = 'Ice-cold lemonade — refreshing!';
        callbacks.onRevenue('concessions', cfg.pricePerUse);
        this.maybeDropLitter(g, buildings, litter);
        return;
      }
      if (cfg.serviceType === 'restroom' && g.restroom < 55) {
        g.restroom = 100;
        g.happiness = clamp(g.happiness + 7, 0, 100);
        b.totalVisits++;
        g.thought = 'Much better!';
        return;
      }
      if (cfg.serviceType === 'bench' && g.energy < 65) {
        g.energy = clamp(g.energy + cfg.needRestore, 0, 100);
        g.happiness = clamp(g.happiness + 5, 0, 100);
        b.totalVisits++;
        return;
      }
      if (
        cfg.serviceType === 'gift' &&
        b.buildingId === 'gift_shop' &&
        g.happiness >= 72 &&
        g.seenSpecies.length >= 1 &&
        g.cash >= cfg.pricePerUse &&
        Math.random() < 0.35
      ) {
        g.cash -= cfg.pricePerUse;
        g.happiness = clamp(g.happiness + 10, 0, 100);
        b.totalVisits++;
        b.totalRevenue += cfg.pricePerUse;
        g.thought = 'Bought a souvenir from the Gift Shop!';
        callbacks.onRevenue('gifts', cfg.pricePerUse);
        return;
      }
    }
  }

  private maybeDropLitter(
    g: GuestEntity,
    buildings: readonly PlacedBuilding[],
    litter: LitterItem[],
  ): void {
    if (litter.length >= 36) return;
    const hasTrashBin = buildings.some(
      (b) => b.buildingId === 'trash_can' && Math.hypot(b.x - g.x, b.y - g.y) <= 5.5,
    );
    if (!hasTrashBin && Math.random() < 0.35) {
      litter.push({
        id: `litter_${this.litterIdSeq++}`,
        x: Math.floor(g.x),
        y: Math.floor(g.y),
        isAnimalWaste: false,
      });
    }
  }

  private pickNextGuestStep(
    g: GuestEntity,
    map: TileMap,
    exhibits: readonly ExhibitInfo[],
    buildings: readonly PlacedBuilding[],
  ): TileCoord {
    const cx = Math.floor(g.x);
    const cy = Math.floor(g.y);

    let goal: TileCoord | null = null;
    if (g.leaving) {
      goal = map.entranceCenter;
    } else if (g.restroom < 45) {
      goal = this.findNearestBuilding(g, buildings, 'restroom');
    } else if (g.hunger < 48) {
      goal = this.findNearestBuilding(g, buildings, 'food');
    } else if (g.thirst < 48) {
      goal = this.findNearestBuilding(g, buildings, 'drink');
    } else if (g.energy < 42) {
      goal = this.findNearestBuilding(g, buildings, 'bench');
    } else if (g.happiness >= 74 && g.seenSpecies.length > 0 && Math.random() < 0.3) {
      goal = this.findNearestBuilding(g, buildings, 'gift');
    }

    if (!goal && exhibits.length > 0) {
      const occupied = exhibits.filter((e) => e.animalIds.length > 0);
      if (occupied.length > 0) {
        const pick = occupied[Math.floor(Math.random() * occupied.length)];
        goal = pick.gateCoord ?? pick.tiles[0];
      }
    }

    const dirs = [
      { dx: 1, dy: 0 },
      { dx: -1, dy: 0 },
      { dx: 0, dy: 1 },
      { dx: 0, dy: -1 },
    ];
    const walkable: TileCoord[] = [];
    for (const d of dirs) {
      const nx = cx + d.dx;
      const ny = cy + d.dy;
      const tile = map.getTile(nx, ny);
      if (!tile || tile.exhibitId || TERRAIN_MAP[tile.terrain].isWater) continue;
      if (tile.path) walkable.push({ x: nx, y: ny });
    }

    if (walkable.length === 0) {
      return {
        x: cx + Math.sign(map.entranceCenter.x - cx),
        y: cy + Math.sign(map.entranceCenter.y - cy),
      };
    }

    if (goal) {
      walkable.sort(
        (a, b) =>
          Math.hypot(a.x - goal.x, a.y - goal.y) - Math.hypot(b.x - goal.x, b.y - goal.y),
      );
      if (Math.random() < 0.78) return walkable[0];
    }

    return walkable[Math.floor(Math.random() * walkable.length)];
  }

  private findNearestBuilding(
    g: GuestEntity,
    buildings: readonly PlacedBuilding[],
    serviceType: string,
  ): TileCoord | null {
    let best: TileCoord | null = null;
    let bestDist = Infinity;
    for (const b of buildings) {
      const cfg = BUILDING_CATALOG[b.buildingId];
      if (!cfg || cfg.serviceType !== serviceType) continue;
      const dist = Math.hypot(b.x - g.x, b.y - g.y);
      if (dist < bestDist) {
        bestDist = dist;
        best = { x: b.x, y: b.y };
      }
    }
    return best;
  }

  private updateStaff(
    dt: number,
    map: TileMap,
    exhibits: ExhibitInfo[],
    animals: AnimalEntity[],
    guests: GuestEntity[],
    staff: StaffEntity[],
    litter: LitterItem[],
    callbacks: SimCallbacks,
  ): void {
    for (const member of staff) {
      const arrived = moveToward(member, 1.9, dt);
      member.actionTimer -= dt;
      if (!arrived || member.actionTimer > 0) continue;

      if (member.role === 'zookeeper') {
        const needyHere = animals.filter(
          (a) =>
            !a.isEscaped &&
            !a.isEgg &&
            ANIMAL_CATALOG[a.speciesId]?.pack === 'base' &&
            Math.hypot(a.x - member.x, a.y - member.y) <= 2.6 &&
            (a.hunger < 85 || a.thirst < 85 || a.isSick || a.health < 90),
        );
        if (needyHere.length > 0) {
          for (const a of needyHere) {
            a.hunger = 100;
            a.thirst = 100;
            a.health = 100;
            a.isSick = false;
          }
          this.clearNearbyWaste(litter, member.x, member.y);
          member.status = 'Feeding & caring for animals';
          member.actionTimer = 1.5;
          continue;
        }

        const gatedIds = new Set(exhibits.filter((e) => e.hasGate && !e.isTank).map((e) => e.id));
        const candidates = animals
          .filter(
            (a) =>
              !a.isEscaped &&
              !a.isEgg &&
              ANIMAL_CATALOG[a.speciesId]?.pack === 'base' &&
              a.exhibitId &&
              gatedIds.has(a.exhibitId),
          )
          .sort(
            (a, b) =>
              Math.min(a.hunger, a.thirst, a.health) - Math.min(b.hunger, b.thirst, b.health),
          );

        if (
          candidates.length > 0 &&
          Math.min(candidates[0].hunger, candidates[0].thirst, candidates[0].health) < 85
        ) {
          member.targetX = candidates[0].x;
          member.targetY = candidates[0].y;
          member.status = `Feeding ${ANIMAL_CATALOG[candidates[0].speciesId].shortName}`;
          continue;
        }

        const waste = litter.find((l) => l.isAnimalWaste);
        if (waste) {
          member.targetX = waste.x + 0.5;
          member.targetY = waste.y + 0.5;
          member.status = 'Cleaning exhibit';
          continue;
        }

        member.status = 'Patrolling Base exhibits';
        member.actionTimer = 2.0;
        this.wanderStaffNearExhibits(member, map, exhibits.filter((e) => !e.isTank));
      } else if (member.role === 'scientist') {
        // 1. Restore unpowered electrified exhibit if standing nearby
        const unpoweredNear = exhibits.find(
          (e) =>
            e.isElectrified &&
            !e.isPowered &&
            e.gateCoord &&
            Math.hypot(e.gateCoord.x - member.x, e.gateCoord.y - member.y) <= 3.2,
        );
        if (unpoweredNear) {
          restoreExhibitPower(map, unpoweredNear);
          callbacks.onNotify(`Scientist restored electric power in ${unpoweredNear.name}!`, 'success');
          callbacks.onExhibitsDirty();
          member.status = 'Restored electric fence power';
          member.actionTimer = 1.4;
          continue;
        }

        // 2. Incubate & hatch nearby dinosaur egg!
        const eggHere = animals.find(
          (a) => a.isEgg && Math.hypot(a.x - member.x, a.y - member.y) <= 2.6,
        );
        if (eggHere) {
          const ex = exhibits.find((e) => e.id === eggHere.exhibitId);
          const boost = ex && ex.incubatorCount > 0 ? 52 : 36;
          eggHere.eggProgress = clamp(eggHere.eggProgress + boost, 0, 100);
          member.status = `Incubating ${ANIMAL_CATALOG[eggHere.speciesId].shortName} egg (${Math.round(eggHere.eggProgress)}%)`;
          member.actionTimer = 1.3;
          if (eggHere.eggProgress >= 100) {
            eggHere.isEgg = false;
            eggHere.isBaby = true;
            eggHere.ageMonths = 0;
            callbacks.onNotify(
              `${member.name} hatched a ${ANIMAL_CATALOG[eggHere.speciesId].name}!`,
              'success',
            );
            callbacks.onExhibitsDirty();
          }
          continue;
        }

        // 3. Feed/heal nearby Dinosaur Digs species
        const dinoHere = animals.filter(
          (a) =>
            !a.isEscaped &&
            !a.isEgg &&
            ANIMAL_CATALOG[a.speciesId]?.pack === 'dinoDigs' &&
            Math.hypot(a.x - member.x, a.y - member.y) <= 2.8 &&
            (a.hunger < 86 || a.thirst < 86 || a.health < 92 || a.isSick),
        );
        if (dinoHere.length > 0) {
          for (const d of dinoHere) {
            d.hunger = 100;
            d.thirst = 100;
            d.health = 100;
            d.isSick = false;
          }
          this.clearNearbyWaste(litter, member.x, member.y);
          member.status = 'Caring for dinosaurs';
          member.actionTimer = 1.5;
          continue;
        }

        // Seek unpowered electric exhibit first
        const unpowered = exhibits.find((e) => e.isElectrified && !e.isPowered && e.gateCoord);
        if (unpowered && unpowered.gateCoord) {
          member.targetX = unpowered.gateCoord.x + 0.5;
          member.targetY = unpowered.gateCoord.y + 0.5;
          member.status = 'Rushing to restore fence power!';
          continue;
        }

        // Seek next unhatched egg
        const nextEgg = animals.find((a) => a.isEgg);
        if (nextEgg) {
          member.targetX = nextEgg.x;
          member.targetY = nextEgg.y;
          member.status = `Heading to hatch ${ANIMAL_CATALOG[nextEgg.speciesId].shortName} egg`;
          continue;
        }

        // Seek hungry/sick dino
        const needyDino = animals
          .filter(
            (a) =>
              !a.isEscaped &&
              !a.isEgg &&
              ANIMAL_CATALOG[a.speciesId]?.pack === 'dinoDigs',
          )
          .sort(
            (a, b) =>
              Math.min(a.hunger, a.thirst, a.health) - Math.min(b.hunger, b.thirst, b.health),
          )[0];

        if (needyDino && Math.min(needyDino.hunger, needyDino.thirst, needyDino.health) < 86) {
          member.targetX = needyDino.x;
          member.targetY = needyDino.y;
          member.status = `Caring for ${ANIMAL_CATALOG[needyDino.speciesId].shortName}`;
          continue;
        }

        member.status = 'Monitoring Dinosaur exhibits';
        member.actionTimer = 2.0;
        this.wanderStaffNearExhibits(member, map, exhibits.filter((e) => e.isElectrified));
      } else if (member.role === 'marine_specialist') {
        // 1. Tend nearby Marine Tank (clean water, feed marine animals, train show performers!)
        const nearTank = exhibits.find(
          (e) =>
            e.isTank &&
            e.tiles.some((tc) => Math.hypot(tc.x + 0.5 - member.x, tc.y + 0.5 - member.y) <= 3.2),
        );
        if (nearTank) {
          nearTank.waterCleanliness = clamp(nearTank.waterCleanliness + 24, 0, 100);
          const tankAnimals = animals.filter((a) => a.exhibitId === nearTank.id && !a.isEscaped);
          let trainedAny = false;
          for (const ma of tankAnimals) {
            ma.hunger = 100;
            ma.thirst = 100;
            ma.health = 100;
            ma.isSick = false;
            if (ANIMAL_CATALOG[ma.speciesId]?.trainableForShows && ma.trainingLevel < 100) {
              ma.trainingLevel = clamp(ma.trainingLevel + 24, 0, 100);
              trainedAny = true;
            }
          }
          if (tankAnimals.length > 0) {
            member.status = trainedAny
              ? `Training Marine Show stars in ${nearTank.name}`
              : `Feeding & servicing ${nearTank.name}`;
            member.actionTimer = 1.6;
            callbacks.onExhibitsDirty();
            continue;
          }
        }

        // Seek marine tank with trainable performers or dirty water / hungry residents
        const tanks = exhibits.filter((e) => e.isTank && e.animalIds.length > 0);
        if (tanks.length > 0) {
          tanks.sort((a, b) => {
            const aNeeds =
              (a.waterCleanliness < 80 ? 30 : 0) +
              (a.hasGrandstand && a.showRating < 85 ? 40 : 0);
            const bNeeds =
              (b.waterCleanliness < 80 ? 30 : 0) +
              (b.hasGrandstand && b.showRating < 85 ? 40 : 0);
            return bNeeds - aNeeds;
          });
          const pick = tanks[0];
          const spot = pick.gateCoord ?? pick.tiles[0];
          if (spot) {
            member.targetX = spot.x + 0.5;
            member.targetY = spot.y + 0.5;
            member.status = `Heading to ${pick.name}`;
            continue;
          }
        }

        member.status = 'Checking Salt Water Tanks';
        member.actionTimer = 2.0;
        this.wanderStaffNearExhibits(member, map, exhibits.filter((e) => e.isTank));
      } else if (member.role === 'maintenance') {
        const trashIdx = litter.findIndex(
          (l) => !l.isAnimalWaste && Math.hypot(l.x + 0.5 - member.x, l.y + 0.5 - member.y) <= 2.0,
        );
        if (trashIdx >= 0) {
          litter.splice(trashIdx, 1);
          member.status = 'Sweeping walkway litter';
          member.actionTimer = 1.2;
          continue;
        }

        const repaired = this.repairNearbyFence(map, Math.floor(member.x), Math.floor(member.y));
        if (repaired) {
          member.status = 'Repairing barrier & power';
          member.actionTimer = 1.4;
          callbacks.onExhibitsDirty();
          continue;
        }

        const damagedTile = this.findDamagedOrUnpoweredFenceTile(map);
        if (damagedTile) {
          member.targetX = damagedTile.x + 0.5;
          member.targetY = damagedTile.y + 0.5;
          member.status = 'Heading to repair fence';
          continue;
        }

        const nextTrash = litter.find((l) => !l.isAnimalWaste);
        if (nextTrash) {
          member.targetX = nextTrash.x + 0.5;
          member.targetY = nextTrash.y + 0.5;
          member.status = 'Heading to pick up litter';
          continue;
        }

        member.status = 'Inspecting park paths';
        member.actionTimer = 2.2;
        member.targetX = clamp(map.entranceCenter.x + (Math.random() * 14 - 7), 3, map.width - 4);
        member.targetY = clamp(map.entranceCenter.y - 4 - Math.random() * 12, 3, map.height - 4);
      } else if (member.role === 'tour_guide') {
        let boosted = 0;
        for (const g of guests) {
          if (Math.hypot(g.x - member.x, g.y - member.y) <= 5.8) {
            g.happiness = clamp(g.happiness + 5, 0, 100);
            g.thought = 'That Tour Guide shared awesome facts!';
            boosted++;
          }
        }
        member.status = boosted > 0 ? `Hosting tour (${boosted} guests)` : 'Leading park tour';
        member.actionTimer = 2.2;
        this.wanderStaffNearExhibits(member, map, exhibits.filter((e) => e.animalIds.length > 0));
      }
    }
  }

  private clearNearbyWaste(litter: LitterItem[], x: number, y: number): void {
    for (let li = litter.length - 1; li >= 0; li--) {
      if (litter[li].isAnimalWaste && Math.hypot(litter[li].x - x, litter[li].y - y) <= 4.5) {
        litter.splice(li, 1);
      }
    }
  }

  private wanderStaffNearExhibits(
    member: StaffEntity,
    map: TileMap,
    exhibits: readonly ExhibitInfo[],
  ): void {
    const ex = exhibits[Math.floor(Math.random() * exhibits.length)];
    if (ex && ex.gateCoord) {
      member.targetX = ex.gateCoord.x + 0.5;
      member.targetY = ex.gateCoord.y + 0.5;
    } else {
      member.targetX = clamp(map.entranceCenter.x + (Math.random() * 10 - 5), 3, map.width - 4);
      member.targetY = clamp(map.entranceCenter.y - 8 + (Math.random() * 6 - 3), 3, map.height - 4);
    }
  }

  private repairNearbyFence(map: TileMap, cx: number, cy: number): boolean {
    const edges: CardinalEdge[] = ['n', 'e', 's', 'w'];
    for (let dy = -2; dy <= 2; dy++) {
      for (let dx = -2; dx <= 2; dx++) {
        const t = map.getTile(cx + dx, cy + dy);
        if (!t) continue;
        for (const edge of edges) {
          const seg = t.edges[edge];
          if (seg && (seg.health < 95 || seg.isPowered === false)) {
            const isElec = Boolean(FENCE_CATALOG[seg.fenceId as FenceId]?.isElectrified);
            setSymmetricFence(map, t.x, t.y, edge, {
              ...seg,
              health: 100,
              isPowered: isElec ? true : seg.isPowered,
            });
            return true;
          }
        }
      }
    }
    return false;
  }

  private findDamagedOrUnpoweredFenceTile(map: TileMap): TileCoord | null {
    const edges: CardinalEdge[] = ['n', 'e', 's', 'w'];
    for (const tile of map.getAllTiles()) {
      for (const edge of edges) {
        const seg = tile.edges[edge];
        if (seg && (seg.health < 90 || seg.isPowered === false)) {
          return { x: tile.x, y: tile.y };
        }
      }
    }
    return null;
  }
}
