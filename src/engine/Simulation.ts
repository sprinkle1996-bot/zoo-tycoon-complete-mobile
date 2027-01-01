import { DIETS, ENRICHMENT, starGiving, starThrill } from '../world/exhibitCare';
import { distanceTo, frontDoor } from '../world/footprints';
import { castFor, performance, SHOW_REST, showClock, SHOWS, showsFor, type ShowKind } from '../world/marineShows';
import { breed } from '../world/breeding';
import { Monorail, platformSpot, STATION } from '../world/monorail';
import { fly, ground, isAloft } from '../world/flight';
import { entryDone, entryPose, ladderOf, startEntry } from '../world/tankLadder';
import { gateFront, groundSignature, Walkways, type Walker } from '../world/walkways';
import { fenceHeightNeeded, maxCliffStep } from '../world/enclosureHeights';
import { evaluateGuestLowNeedThought, rollDonationBoxAmount } from '../core/GuestAI';
import { findDrtCaptureTarget, getTourGuideDonationMultiplier } from '../core/StaffSystem';
import { ALL_ANIMALS, ANIMAL_CATALOG, BUILDING_CATALOG, FENCE_CATALOG } from '../data/catalog';
import { TERRAIN_MAP } from '../data/terrain';
import type {
  AnimalEntity,
  ExhibitInfo,
  FenceId,
  GuestEntity,
  GuestThought,
  LitterItem,
  PlacedBuilding,
  StaffDuties,
  StaffEntity,
  StaffRole,
} from '../types/entities';
import type { CardinalEdge, FenceSegment, TileCoord } from '../types/grid';
import { restoreExhibitPower, setSymmetricFence } from './ExhibitManager';
import type { TileMap } from './TileMap';

const SHIRT_COLORS = ['#d9534f', '#3b82c4', '#e6a23c', '#53a653', '#c96bb8', '#3da6a6'];
const HAT_COLORS = ['#f3e2b8', '#425870', '#8c5332', '#2f633c', '#d4823b'];

const MAX_ACTIVE_GUESTS = 96;
/** Bigger grounds and more to see bring more people at once. */
const guestLimit = (map: TileMap, exhibits: number): number =>
  Math.round(Math.min(Math.max(MAX_ACTIVE_GUESTS, Math.max(map.width, map.height) * 1.1 - 14), Math.max(MAX_ACTIVE_GUESTS, 50 + exhibits * 3)));
/** How much more than an ordinary zoo there is of the grounds, and so of everything lying about. */
export const sprawl = (map: TileMap): number => Math.max(1, (map.width * map.height) / 10000);

const FIRST_NAMES_F = ['Ada', 'Bea', 'Carmen', 'Dina', 'Esther', 'Farah', 'Greta', 'Hana', 'Ines', 'June', 'Keiko', 'Lena', 'Maya', 'Nora', 'Opal', 'Priya', 'Rosa', 'Tess'];
const FIRST_NAMES_M = ['Abel', 'Boris', 'Cal', 'Dev', 'Emil', 'Felix', 'Gus', 'Hugo', 'Ivan', 'Jonah', 'Kofi', 'Leo', 'Milo', 'Nate', 'Omar', 'Pete', 'Ravi', 'Theo'];
const SURNAMES = ['Abbott', 'Bauer', 'Castillo', 'Dunn', 'Eriksen', 'Foley', 'Garcia', 'Huang', 'Ibrahim', 'Jensen', 'Kaplan', 'Lowe', 'Mensah', 'Novak', 'Okafor', 'Patel', 'Quinn', 'Rossi', 'Sato', 'Tran', 'Vance', 'Whitlock'];

function pickOne<T>(list: readonly T[]): T {
  return list[Math.floor(Math.random() * list.length)];
}

/** Most visitors come in groups: roughly half alone, the rest in parties of 2 to 4. */
function rollPartySize(): number {
  const r = Math.random();
  return r < 0.45 ? 1 : r < 0.7 ? 2 : r < 0.88 ? 3 : 4;
}

export interface SimCallbacks {
  onRevenue: (kind: 'admissions' | 'concessions' | 'gifts', amount: number) => void;
  onNotify: (text: string, tone: 'info' | 'success' | 'warning' | 'error') => void;
  onBirth: (father: AnimalEntity, young: number, exhibit: ExhibitInfo) => void;
  onExhibitsDirty: () => void;
}

export function createDefaultStaffDuties(role: StaffRole): StaffDuties {
  return {
    feedAnimals: role === 'zookeeper' || role === 'scientist' || role === 'marine_specialist',
    cleanExhibits: role === 'zookeeper' || role === 'scientist' || role === 'marine_specialist',
    healAnimals: role === 'zookeeper' || role === 'scientist' || role === 'marine_specialist',
    sweepTrash: role === 'maintenance',
    repairFences: role === 'maintenance' || role === 'scientist',
    emptyBins: role === 'maintenance',
    hatchEggs: role === 'scientist',
    trainAnimals: role === 'marine_specialist',
    leadTours: role === 'tour_guide',
  };
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function pushGuestThought(
  g: GuestEntity,
  text: string,
  dateLabel: string,
  tone: GuestThought['tone'] = 'neutral',
): void {
  g.thought = text;
  if (!Array.isArray(g.thoughts)) g.thoughts = [];
  if (g.thoughts[0]?.text === text) return;
  g.thoughts.unshift({ text, date: dateLabel, tone });
  if (g.thoughts.length > 14) {
    g.thoughts.length = 14;
  }

  // Trigger a brief classic floating emote bubble above the guest's head
  const lower = text.toLowerCase();
  if (lower.includes('escaped')) {
    g.emote = 'escape';
  } else if (lower.includes('restroom')) {
    g.emote = 'bathroom';
  } else if (lower.includes('hungry') || lower.includes('starving')) {
    g.emote = 'hungry';
  } else if (lower.includes('thirsty') || lower.includes('parched')) {
    g.emote = 'thirsty';
  } else if (tone === 'good') {
    g.emote = 'happy';
  } else if (tone === 'bad') {
    g.emote = 'sad';
  } else {
    g.emote = 'neutral';
  }
  g.emoteTimer = 3.2;
}

function moveToward(
  entity: {
    x: number;
    y: number;
    targetX: number;
    targetY: number;
    facingDir?: 'NE' | 'NW' | 'SE' | 'SW';
  },
  speed: number,
  dt: number,
): boolean {
  const dx = entity.targetX - entity.x;
  const dy = entity.targetY - entity.y;
  const dist = Math.hypot(dx, dy);
  if (dist > 0.01) {
    const sx = dx - dy;
    const sy = dx + dy;
    entity.facingDir = sy >= 0 ? (sx >= 0 ? 'SE' : 'SW') : sx >= 0 ? 'NE' : 'NW';
  }
  if (dist <= speed * dt + 0.03) {
    entity.x = entity.targetX;
    entity.y = entity.targetY;
    return true;
  }
  entity.x += (dx / dist) * speed * dt;
  entity.y += (dy / dist) * speed * dt;
  return false;
}

/** Condition below which ordinary wear leaves a fence alone. */
const WORN_FLOOR = 60;
/** Condition of a section an animal has just forced its way through. */
const BATTERED = 12;
/** A month lasts about 54 seconds, so this takes roughly a month and a half to reach 100. */
const RESTLESS_PER_SECOND = 1.25;
const OPEN_GRACE_SECONDS = 40;

/** Whether an enclosure is of the right sort: a tank for swimmers, a roof for those that fly. */
export const suitsKind = (e: ExhibitInfo, cfg: { requiresTank?: boolean; requiresAviary?: boolean } | undefined): boolean =>
  e.isTank === Boolean(cfg?.requiresTank) && (!cfg?.requiresAviary || e.isAviary);

/** Its old exhibit if that still stands, otherwise one with its own kind. */
export function findHomeExhibit(
  animal: AnimalEntity,
  exhibits: readonly ExhibitInfo[],
  animals: readonly AnimalEntity[],
): ExhibitInfo | undefined {
  const cfg = ANIMAL_CATALOG[animal.speciesId];
  const fits = (e: ExhibitInfo) => suitsKind(e, cfg);
  const key = `${Math.floor(animal.homeX ?? -1)},${Math.floor(animal.homeY ?? -1)}`;
  return (
    exhibits.find((e) => fits(e) && e.tileKeys.has(key)) ??
    exhibits.find((e) => fits(e) && animals.some((a) => a.exhibitId === e.id && a.speciesId === animal.speciesId)) ??
    // Saves from before homes were remembered: any empty enclosure will do
    (animal.homeX === undefined ? exhibits.find((e) => fits(e) && e.animalIds.length === 0) : undefined)
  );
}

const hasDrink = (ex: ExhibitInfo): boolean => (ex.terrainCounts.fresh_water ?? 0) > 0 || Boolean(ex.perks.drinker);

/** Whether the straight way from a to b runs into something solid. Where it starts doesn't count. */
function bumps(ex: ExhibitInfo, ax: number, ay: number, bx: number, by: number): boolean {
  if (ex.solid.size === 0) return false;
  const start = `${Math.floor(ax)},${Math.floor(ay)}`;
  const n = Math.ceil(Math.hypot(bx - ax, by - ay) / 0.35);
  for (let i = 1; i <= n; i++) {
    const key = `${Math.floor(ax + ((bx - ax) * i) / n)},${Math.floor(ay + ((by - ay) * i) / n)}`;
    if (key !== start && ex.solid.has(key)) return true;
  }
  return false;
}

export function putInExhibit(animal: AnimalEntity, home: ExhibitInfo): void {
  const walkable = home.tiles.filter((t) => !home.solid.has(`${t.x},${t.y}`));
  const spot = walkable[Math.floor(walkable.length / 2)] ?? home.tiles[Math.floor(home.tiles.length / 2)];
  animal.insideOf = undefined;
  animal.bedtimeIn = undefined;
  ground(animal);
  animal.x = animal.targetX = spot.x + 0.5;
  animal.y = animal.targetY = spot.y + 0.5;
  animal.exhibitId = home.id;
  animal.isEscaped = false;
  animal.aiState = home.isTank ? 'Swimming' : 'Walking';
  animal.restless = 0;
  animal.looseFor = 0;
  animal.happiness = Math.max(animal.happiness, 50);
}

/** Finds open water for a show: clear of walls and large items, and close to the audience. */
function findStage(ex: ExhibitInfo, map: TileMap, buildings: readonly PlacedBuilding[]): { x: number; y: number; r: number } {
  const wet = ex.tiles.filter((c) => TERRAIN_MAP[map.getTile(c.x, c.y)?.terrain ?? 'grass'].isWater);
  const keys = new Set(wet.map((c) => `${c.x},${c.y}`));
  const stands = buildings.filter((b) => b.buildingId === 'show_grandstand');
  let best = { x: ex.tiles[0].x + 0.5, y: ex.tiles[0].y + 0.5, r: 1.2 };
  let most = -Infinity;
  for (const c of wet) {
    // Largest square of open water round this tile
    let open = 0;
    let free = 0;
    for (let k = 1; k <= 4; k++) {
      let water = true;
      let clear = true;
      for (let d = -k; d <= k; d++) {
        for (const [x, y] of [[c.x + d, c.y - k], [c.x + d, c.y + k], [c.x - k, c.y + d], [c.x + k, c.y + d]]) {
          if (!keys.has(`${x},${y}`)) water = false;
          if (ex.solid.has(`${x},${y}`)) clear = false;
        }
      }
      if (!water) break;
      open = k;
      if (clear && free === k - 1) free = k;
    }
    const near = stands.reduce((m, b) => Math.min(m, Math.hypot(b.x - c.x, b.y - c.y)), 30);
    const score = open * 2 + free * 1.5 - (ex.solid.has(`${c.x},${c.y}`) ? 3 : 0) - near * 0.22;
    if (score > most) {
      most = score;
      best = { x: c.x + 0.5, y: c.y + 0.5, r: Math.max(1.2, Math.min(3.1, open - 0.1)) };
    }
  }
  return best;
}

export class SimulationEngine {
  private guestSpawnTimer = 0;
  private guestIdSeq = 1;
  private litterIdSeq = 1;
  /** Walking distance over paths to each goal tile, rebuilt every couple of seconds as paths change. */
  private routeCache = new Map<number, Int16Array>();
  /** Where people can walk, kept until exhibits change. */
  private ground: Walkways | null = null;
  private groundFor: readonly ExhibitInfo[] | null = null;
  private groundAge = 0;
  private stamp = 0;
  private clock = 0;
  /** Steps along paths to the furthest corner of the zoo. */
  private reach = 0;
  readonly rail = new Monorail();
  private nearby = new Map<string, { guests: number; dung: number; until: number }>();
  /** Exhibits a member of staff found no way into, and until when not to try again. */
  private noWay = new Map<string, number>();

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
    dateLabel: string,
    callbacks: SimCallbacks,
  ): void {
    this.clock += dt;
    this.groundAge += dt;
    if (!this.ground || this.groundFor !== exhibits || this.groundAge > 2) {
      this.groundFor = exhibits;
      this.groundAge = 0;
      const signature = groundSignature(map, exhibits, buildings);
      if (!this.ground || signature !== this.stamp) {
        this.ground = new Walkways(map, exhibits, buildings);
        this.stamp = signature;
        this.routeCache.clear();
        this.reach = this.routeTo(map, map.entranceCenter).reduce((m, d) => (d > m ? d : m), 0);
      }
    }
    this.rail.refresh(map, exhibits, buildings, this.stamp);
    this.runTrains(dt, guests, callbacks);
    this.updateExhibitsAndShows(dt, map, exhibits, animals, guests, buildings, dateLabel, callbacks);
    this.updateAnimals(dt, map, exhibits, animals, guests, litter, callbacks);
    this.updateGuestSpawning(
      dt,
      map,
      animals,
      guests,
      admissionPrice,
      zooRating,
      dateLabel,
      callbacks,
    );
    this.updateGuests(
      dt,
      map,
      exhibits,
      animals,
      guests,
      staff,
      buildings,
      litter,
      dateLabel,
      callbacks,
    );
    this.updateStaff(dt, map, exhibits, animals, guests, staff, buildings, litter, dateLabel, callbacks);
  }

  /** Opens a show. Without a kind, one that the animals in the tank can do is picked. */
  startShow(
    ex: ExhibitInfo,
    map: TileMap,
    animals: readonly AnimalEntity[],
    guests: GuestEntity[],
    buildings: readonly PlacedBuilding[],
    dateLabel: string,
    callbacks: SimCallbacks,
    wanted?: ShowKind,
  ): boolean {
    const residents = animals.filter((a) => a.exhibitId === ex.id);
    const kinds = showsFor(residents);
    const kind = wanted && kinds.includes(wanted) ? wanted : kinds[Math.floor(Math.random() * kinds.length)];
    const cast = kind ? castFor(kind, residents) : [];
    if (!kind || cast.length === 0) return false;
    ex.show = { kind, t: 0, cast, ...findStage(ex, map, buildings) };
    ex.showActiveTimer = SHOWS[kind].seconds;
    let spectators = 0;
    for (const g of guests) {
      if (Math.hypot(g.x - ex.show.x, g.y - ex.show.y) > 12) continue;
      g.happiness = clamp(g.happiness + 12 + ex.showRating * 0.1, 0, 100);
      g.fun = clamp(g.fun + 24, 0, 100);
      g.emote = 'happy';
      g.emoteTimer = 6;
      pushGuestThought(g, `${SHOWS[kind].title} at ${ex.name} was amazing! (${ex.showRating}% rating!)`, dateLabel, 'good');
      spectators++;
    }
    const tickets = Math.max(60, spectators * 24);
    callbacks.onRevenue('admissions', tickets);
    callbacks.onNotify(`Marine Show in ${ex.name}: ${SHOWS[kind].title}! Rating ${ex.showRating}% (+$${tickets})`, 'success');
    return true;
  }

  /** Moves a performer along its choreography. Returns false if it isn't in a show. */
  private perform(animal: AnimalEntity, exhibit: ExhibitInfo | null, dt: number): boolean {
    const show = exhibit?.show;
    const i = show ? show.cast.indexOf(animal.id) : -1;
    if (!show || i < 0) return false;
    const u = Math.max(0, showClock(show));
    const to = performance(show, i, u);
    const next = performance(show, i, u + 0.3);
    const dx = show.x + to.x - animal.x;
    const dy = show.y + to.y - animal.y;
    const dist = Math.hypot(dx, dy);
    const step = (showClock(show) < 0 ? 3 : 6) * dt;
    const k = dist <= step ? 1 : step / dist;
    animal.x += dx * k;
    animal.y += dy * k;
    // Look where it is going next
    animal.targetX = show.x + next.x;
    animal.targetY = show.y + next.y;
    const [hx, hy] = [animal.targetX - animal.x, animal.targetY - animal.y];
    if (Math.hypot(hx, hy) > 0.02) animal.facingDir = hx + hy >= 0 ? (hx - hy >= 0 ? 'SE' : 'SW') : hx - hy >= 0 ? 'NE' : 'NW';
    animal.aiState = 'Swimming';
    animal.insideOf = undefined;
    animal.energy = Math.max(animal.energy, 30);
    animal.wanderTimer = 0;
    return true;
  }

  private updateExhibitsAndShows(
    dt: number,
    map: TileMap,
    exhibits: ExhibitInfo[],
    animals: readonly AnimalEntity[],
    guests: GuestEntity[],
    buildings: readonly PlacedBuilding[],
    dateLabel: string,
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
        if (ex.show) {
          ex.show.t += dt;
          ex.showActiveTimer = Math.max(0, SHOWS[ex.show.kind].seconds - ex.show.t);
          if (ex.showActiveTimer === 0 || !ex.show.cast.some((id) => ex.animalIds.includes(id))) {
            ex.show = undefined;
            ex.showActiveTimer = 0;
            ex.showRest = SHOW_REST;
          }
        } else if ((ex.showRest ?? 0) > 0) {
          ex.showRest = Math.max(0, (ex.showRest ?? 0) - dt);
        } else if (ex.hasGrandstand && ex.showRating > 0 && Math.random() < dt * 0.08) {
          this.startShow(ex, map, animals, guests, buildings, dateLabel, callbacks);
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
    guests: readonly GuestEntity[],
    litter: LitterItem[],
    callbacks: SimCallbacks,
  ): void {
    const exhibitById = new Map(exhibits.map((e) => [e.id, e]));
    const dung = litter.filter((l) => l.isAnimalWaste);
    for (const animal of animals) {
      const cfg = ANIMAL_CATALOG[animal.speciesId];
      if (!cfg) continue;

      const exhibit = animal.exhibitId ? exhibitById.get(animal.exhibitId) ?? null : null;

      // Dinosaur Digs Egg Incubation State
      if (animal.isEgg) {
        animal.aiState = 'Incubating';
        const passiveRate = exhibit && exhibit.incubatorCount > 0 ? 2.4 : animal.tended ? 0.45 : 0;
        animal.eggProgress = clamp(animal.eggProgress + dt * passiveRate, 0, 100);
        if (animal.eggProgress >= 100) {
          animal.isEgg = false;
          animal.isBaby = true;
          animal.ageMonths = 0;
          animal.aiState = 'Walking';
          callbacks.onNotify(`${animal.name} (${cfg.name}) hatched from its egg!`, 'success');
          callbacks.onExhibitsDirty();
        }
        continue;
      }

      // 1. Hunger & Thirst decay
      const diet = DIETS[exhibit?.care.diet ?? 0];
      const play = ENRICHMENT[exhibit?.care.enrichment ?? 0];
      const perks = exhibit?.perks ?? {};
      animal.hunger = clamp(animal.hunger - dt * 0.4 * diet.hunger * (perks.feeder ? 0.5 : 1), 0, 100);
      animal.thirst = clamp(animal.thirst - dt * (cfg.requiresTank ? 0.06 : 0.44), 0, 100);

      if (cfg.requiresTank) {
        animal.thirst = 100;
      } else if (exhibit && hasDrink(exhibit)) {
        if (animal.thirst < 78) {
          animal.thirst = clamp(animal.thirst + dt * 0.9, 0, 100);
        } else {
          animal.thirst = clamp(animal.thirst + dt * 0.3, 0, 100);
        }
      }

      // 2. Privacy / Crowding (affected by staring guests + shelter availability)
      const hasShelter = exhibit
        ? cfg.requiresTank
          ? exhibit.filterCount > 0
          : exhibit.shelters.length > 0
        : false;
      // Who and what is close by is looked at a few times a second, not at every step
      let near = this.nearby.get(animal.id);
      if (!near || near.until <= this.clock) {
        near = { guests: 0, dung: 0, until: this.clock + 0.35 + Math.random() * 0.15 };
        for (const g of guests) if (Math.abs(g.x - animal.x) <= 5.2 && Math.hypot(g.x - animal.x, g.y - animal.y) <= 5.2) near.guests++;
        for (const l of dung) if (Math.abs(l.x - animal.x) < 5 && Math.hypot(l.x - animal.x, l.y - animal.y) < 5) near.dung++;
        this.nearby.set(animal.id, near);
      }
      const nearbyGuests = near.guests;
      const crowdStress = !hasShelter && nearbyGuests >= 2 ? nearbyGuests * (perks.shade ? 0.15 : 0.35) : 0;
      const privacyDelta = hasShelter ? 0.45 - Math.max(0, nearbyGuests - 5) * 0.08 : -0.18 - crowdStress;
      animal.privacy = clamp(animal.privacy + privacyDelta * dt, 10, 100);

      // 3. Energy / Rest cycle
      // Being fed or grumbling doesn't get it out of its shelter
      if (animal.insideOf) animal.aiState = 'Sleeping';
      const isSleeping = animal.aiState === 'Sleeping';
      if (isSleeping) {
        animal.energy = clamp(animal.energy + dt * (hasShelter ? 5.2 : 3.6) * (perks.shade ? 1.35 : 1), 0, 100);
        const den = animal.insideOf ? exhibit?.dens.find((d) => d.id === animal.insideOf) : undefined;
        if (animal.insideOf && !den) animal.insideOf = undefined;
        if (animal.energy >= 82) {
          if (den) {
            animal.x = animal.targetX = den.doorX;
            animal.y = animal.targetY = den.doorY;
            animal.insideOf = undefined;
          }
          animal.aiState = cfg.requiresTank ? 'Swimming' : 'Walking';
        }
      } else {
        animal.energy = clamp(animal.energy - dt * 0.34, 0, 100);
        if (animal.energy < 30 && !animal.isEscaped && !animal.bedtimeIn && exhibit && !cfg.requiresTank && !isAloft(animal) && !animal.alt) {
          // Head for a shelter with a free place, if it can walk there
          const den = exhibit.dens.find(
            (d) =>
              animals.reduce((n, a) => n + (a !== animal && (a.insideOf === d.id || a.bedtimeIn === d.id) ? 1 : 0), 0) < d.capacity &&
              map.isWalkClear(animal.x, animal.y, d.doorX, d.doorY, maxCliffStep(animal.speciesId)),
          );
          if (den) {
            animal.bedtimeIn = den.id;
            animal.targetX = den.doorX;
            animal.targetY = den.doorY;
          }
        }
        if (animal.energy < (animal.bedtimeIn ? 16 : 26) && !animal.isEscaped) {
          animal.aiState = 'Sleeping';
          animal.bedtimeIn = undefined;
        }
      }

      // 3b. Animal Fun / Enrichment need (satisfied by Enrichment Toys & Marine Props!)
      const hasToys = Boolean(exhibit && (exhibit.toyCount > 0 || exhibit.hoopCount > 0));
      const toyRecovery = hasToys ? 1.15 + Math.min(1.5, (exhibit?.toyCount ?? 0) * 0.45) : -0.32;
      animal.fun = clamp((typeof animal.fun === 'number' ? animal.fun : 76) + (toyRecovery + play.fun + (perks.wallow ? 0.3 : 0)) * dt, 10, 100);

      // 4. Health logic (starving, dehydrated, dirty waste, or murky water)
      const wasteNearby = near.dung;
      const murkyTank = Boolean(cfg.requiresTank && exhibit && exhibit.waterCleanliness < 40);
      if (animal.hunger < 20 || animal.thirst < 20 || wasteNearby >= 4 || murkyTank) {
        animal.health = clamp(animal.health - dt * 0.55, 10, 100);
        if (animal.health < 45) animal.isSick = true;
      } else if (!animal.isSick) {
        animal.health = clamp(animal.health + dt * 0.14 * diet.healing * (perks.wallow ? 2 : 1), 0, 100);
      }
      if (animal.isSick && perks.clinic) {
        animal.health = clamp(animal.health + dt * 0.9, 0, 100);
        if (animal.health >= 80) animal.isSick = false;
      }

      // 5. Weighted Happiness (Suitability 36%, Hunger 16%, Thirst 12%, Health 13%, Privacy 9%, Energy 7%, Fun 7%)
      const targetHappiness = animal.isEscaped
        ? 22
        : animal.suitability * 0.36 +
          animal.hunger * 0.16 +
          animal.thirst * 0.12 +
          animal.health * 0.13 +
          animal.privacy * 0.09 +
          animal.energy * 0.07 +
          animal.fun * 0.07 +
          diet.mood +
          play.mood;
      animal.happiness = clamp(
        animal.happiness + (targetHappiness - animal.happiness) * Math.min(1, dt * 0.42),
        0,
        100,
      );

      // 6. Live AI State assignment
      if (animal.isEscaped) {
        animal.aiState = 'Escaped';
      } else if (animal.happiness < 34) {
        animal.aiState = 'Angry';
      } else if (animal.aiState !== 'Sleeping' && animal.aiState !== 'Eating') {
        if (animal.thirst < 55 && exhibit && hasDrink(exhibit) && !cfg.requiresTank) {
          animal.aiState = 'Drinking';
        } else if (animal.happiness >= 72 && animal.energy >= 50 && exhibit && (exhibit.toyCount > 0 || exhibit.animalIds.length >= 2)) {
          animal.aiState = Math.sin(animal.wanderTimer * 2) > 0.25 ? 'Playing' : cfg.requiresTank ? 'Swimming' : 'Walking';
        } else {
          animal.aiState = cfg.requiresTank ? 'Swimming' : 'Walking';
        }
      }

      // Gentle passive show training practice if hoop/buoy is in the tank
      if (cfg.trainableForShows && exhibit && (exhibit.hoopCount > 0 || exhibit.toyCount > 0)) {
        animal.trainingLevel = clamp(animal.trainingLevel + dt * 0.5, 0, 100);
      }

      // Occasional waste for land animals
      if (
        exhibit &&
        !cfg.requiresTank &&
        !animal.isEscaped &&
        Math.random() < dt * (perks.clinic ? 0.007 : 0.014) &&
        litter.length < 44 * sprawl(map)
      ) {
        litter.push({
          id: `waste_${this.litterIdSeq++}`,
          x: Math.floor(animal.x),
          y: Math.floor(animal.y),
          isAnimalWaste: true,
        });
      }

      // 7. Fence wear and escapes
      if (exhibit && !animal.isEscaped) {
        animal.looseFor = 0;
        // Everyday wear makes a fence shabby but never opens it
        if (Math.random() < dt * 0.008) this.damageExhibitFence(map, exhibit, 4, callbacks, WORN_FLOOR);
        if (cfg.requiresAviary && !exhibit.isAviary) {
          // Nothing but air above it
          if (!animal.roofless) callbacks.onNotify(`${animal.name} has no roof over it and may fly off. Put aviary walls all round!`, 'warning');
          animal.roofless = (animal.roofless ?? 0) + dt;
          if (animal.roofless > OPEN_GRACE_SECONDS) {
            animal.roofless = 0;
            this.breakOut(animal, `${animal.name} (${cfg.name}) flew out of its open exhibit!`, callbacks);
          }
        } else {
          animal.roofless = undefined;
          this.updateRestlessness(animal, cfg, exhibit, animals, map, dt, callbacks);
        }
      } else if (!exhibit && !animal.isEscaped && !animal.isEgg && !cfg.requiresTank) {
        // The enclosure is open, usually because its fence is being rebuilt. Animals take a while to notice
        if (!animal.looseFor) callbacks.onNotify(`${animal.name}'s exhibit is open. Close the fence!`, 'warning');
        animal.looseFor = (animal.looseFor ?? 0) + dt;
        if (animal.looseFor > OPEN_GRACE_SECONDS) this.breakOut(animal, `${animal.name} (${cfg.name}) wandered out of its open exhibit!`, callbacks);
      }

      // 8. Mates and young
      if (animal.isPregnant) {
        // From a save made when there still was a pregnancy to sit out
        animal.pregnancyProgress += dt * 4.5;
        if (animal.pregnancyProgress >= 100 && exhibit) {
          animal.isPregnant = false;
          animal.pregnancyProgress = 0;
          callbacks.onBirth(animals.find((a) => a.exhibitId === exhibit.id && a.speciesId === animal.speciesId && a.sex === 'M' && !a.isBaby) ?? animal, 1, exhibit);
        }
      } else if (exhibit && !animal.isEscaped) {
        const young = breed(animal, exhibit, animals, dt);
        if (young > 0) callbacks.onBirth(animal, young, exhibit);
      }

      // 9. Movement & swimming (pauses while Sleeping)
      if (this.perform(animal, exhibit, dt)) continue;
      if (cfg.requiresAviary && fly(animal, animal.isEscaped ? null : exhibit, map, animals, { space: cfg.minSpacePerAnimal, baby: animal.isBaby }, dt)) continue;
      if (animal.aiState === 'Sleeping' || animal.insideOf) continue;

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
      if (animal.bedtimeIn) {
        const den = exhibit?.dens.find((d) => d.id === animal.bedtimeIn);
        if (!den || animal.isEscaped) animal.bedtimeIn = undefined;
        else if (Math.hypot(animal.x - den.doorX, animal.y - den.doorY) < 0.2) {
          animal.bedtimeIn = undefined;
          animal.insideOf = den.id;
          animal.x = animal.targetX = den.x;
          animal.y = animal.targetY = den.y;
          animal.aiState = 'Sleeping';
        }
        continue;
      }

      if (arrived && animal.wanderTimer <= 0) {
        if (animal.aiState === 'Eating') {
          animal.aiState = cfg.requiresTank ? 'Swimming' : 'Walking';
        }
        animal.wanderTimer = cfg.requiresTank ? 0.6 + Math.random() * 1.4 : 1.4 + Math.random() * 2.6;
        if (exhibit && !animal.isEscaped && exhibit.tiles.length > 0) {
          const candidates = exhibit.tiles.filter((tc) => {
            const t = map.getTile(tc.x, tc.y);
            if (!t) return false;
            const isWater = TERRAIN_MAP[t.terrain].isWater;
            if (cfg.requiresTank && !cfg.isHybrid) return isWater;
            if (cfg.isHybrid || animal.speciesId === 'polar_bear') return true;
            return !isWater && !exhibit.solid.has(`${tc.x},${tc.y}`);
          });
          let pool = candidates.length > 0 ? candidates : exhibit.tiles;
          // Off to the trough, the feeder or a toy, depending on what it feels like
          const errand =
            animal.hunger < 70 && exhibit.spots.feeder.length > 0
              ? exhibit.spots.feeder
              : animal.thirst < 70 && exhibit.spots.drinker.length > 0
                ? exhibit.spots.drinker
                : exhibit.spots.toy;
          if (errand.length > 0 && !cfg.requiresTank && Math.random() < 0.4) pool = errand;
          const maxStep = maxCliffStep(animal.speciesId);
          // Look for somewhere it can walk to without going over a cliff; otherwise stay put
          for (let attempt = 0; attempt < 9; attempt++) {
            const pick = pool[Math.floor(Math.random() * pool.length)];
            const tx = pick.x + 0.25 + Math.random() * 0.5;
            const ty = pick.y + 0.25 + Math.random() * 0.5;
            if (!cfg.requiresTank && !map.isWalkClear(animal.x, animal.y, tx, ty, maxStep)) continue;
            // Round things rather than through them, unless it would be stuck otherwise
            if (attempt < 7 && !cfg.requiresTank && bumps(exhibit, animal.x, animal.y, tx, ty)) continue;
            animal.targetX = tx;
            animal.targetY = ty;
            break;
          }
        } else if (animal.isEscaped && !cfg.requiresTank) {
          const rx = clamp(Math.floor(animal.x + (Math.random() * 8 - 4)), 2, map.width - 3);
          const ry = clamp(Math.floor(animal.y + (Math.random() * 8 - 4)), 2, map.height - 3);
          const tile = map.getTile(rx, ry);
          if (
            tile &&
            !TERRAIN_MAP[tile.terrain].isWater &&
            map.isWalkClear(animal.x, animal.y, rx + 0.5, ry + 0.5, maxCliffStep(animal.speciesId))
          ) {
            animal.targetX = rx + 0.5;
            animal.targetY = ry + 0.5;
          }
        }
      }
    }
  }

  private breakOut(animal: AnimalEntity, message: string, callbacks: SimCallbacks): void {
    animal.homeX = animal.x;
    animal.homeY = animal.y;
    animal.insideOf = undefined;
    animal.bedtimeIn = undefined;
    animal.isEscaped = true;
    animal.exhibitId = null;
    animal.aiState = 'Escaped';
    animal.restless = 0;
    animal.looseFor = 0;
    callbacks.onNotify(message, 'error');
    callbacks.onExhibitsDirty();
  }

  /**
   * Contented animals stay put whatever the fence is like. One that is unhappy for weeks grows restless,
   * the player is warned, and only then does it start on the fence.
   */
  private updateRestlessness(
    animal: AnimalEntity,
    cfg: (typeof ANIMAL_CATALOG)[string],
    exhibit: ExhibitInfo,
    animals: readonly AnimalEntity[],
    map: TileMap,
    dt: number,
    callbacks: SimCallbacks,
  ): void {
    const before = animal.restless ?? 0;
    const gap = cfg.minFenceStrength - exhibit.minFenceStrength;
    const tooLow = !exhibit.isTank && !exhibit.isAviary && exhibit.lowestFencePx < fenceHeightNeeded(animal.speciesId);
    const noPower = Boolean(cfg.requiresElectricFence && (!exhibit.isElectrified || !exhibit.isPowered));
    const mood = animal.happiness;

    let reason = '';
    if (!animal.isBaby && !animal.isEgg && !cfg.requiresTank) {
      if (mood < 25) reason = 'it is miserable here';
      else if (gap >= 2 && mood < 65) reason = 'the fence is far too weak for it';
      else if (noPower && mood < 55) reason = 'the electric fence is off';
      else if (gap === 1 && mood < 45) reason = 'it is unhappy and the fence is weak';
      else if (tooLow && mood < 45) reason = 'it is unhappy and could clear this fence';
    }
    const now = reason
      ? Math.min(100, before + dt * RESTLESS_PER_SECOND * (0.6 + cfg.escapeRisk * 0.6))
      : Math.max(0, before - dt * RESTLESS_PER_SECOND * 2);
    animal.restless = now;
    if (reason && before < 40 && now >= 40 && !animals.some((a) => a !== animal && a.exhibitId === exhibit.id && (a.restless ?? 0) >= 40)) {
      callbacks.onNotify(`${animal.name} (${cfg.shortName}) is getting restless: ${reason}.`, 'warning');
    }
    if (now < 100) return;

    if (cfg.requiresElectricFence && exhibit.isElectrified && exhibit.isPowered && Math.random() < dt * 0.03) {
      this.tripExhibitPower(map, exhibit, callbacks);
      return;
    }
    if (Math.random() >= dt * 0.14) return;
    if (tooLow) {
      this.breakOut(animal, `${animal.name} got over the fence at ${exhibit.name}! Build it taller.`, callbacks);
    } else if (this.damageExhibitFence(map, exhibit, 12, callbacks)) {
      this.breakOut(animal, `${animal.name} broke out of ${exhibit.name}!`, callbacks);
    } else return;
    // The excitement is over for the others
    for (const other of animals) if (other.exhibitId === exhibit.id) other.restless = Math.min(other.restless ?? 0, 20);
  }

  /** The loose animal a keeper should go after: the one it is after already, or the nearest that nobody else is. */
  private pickChase(member: StaffEntity, staff: readonly StaffEntity[], loose: readonly AnimalEntity[]): AnimalEntity | null {
    const mine = loose.find((a) => a.id === member.chasing);
    if (mine) return mine;
    member.chasing = undefined;
    if (loose.length === 0) return null;
    const team = staff.filter((o) => o.role === member.role);
    const taken = new Set(team.filter((o) => o !== member && o.chasing).map((o) => o.chasing));
    if (taken.size >= Math.ceil(team.length / 3)) return null;
    let best: AnimalEntity | null = null;
    for (const a of loose) {
      if (taken.has(a.id)) continue;
      if (!best || Math.hypot(a.x - member.x, a.y - member.y) < Math.hypot(best.x - member.x, best.y - member.y)) best = a;
    }
    return best;
  }

  /** Where a caught animal belongs: its old exhibit, or another with its own kind. */
  private returnHome(animal: AnimalEntity, exhibits: readonly ExhibitInfo[], animals: readonly AnimalEntity[]): boolean {
    const home = findHomeExhibit(animal, exhibits, animals);
    if (!home) return false;
    putInExhibit(animal, home);
    return true;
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

  /**
   * Wears a fence section down, to `floor` at most. With no floor an animal is forcing its way out, and the
   * result says whether it has just got through. The section is left standing, battered, so the rest stay in.
   */
  private damageExhibitFence(
    map: TileMap,
    exhibit: ExhibitInfo,
    damage: number,
    callbacks: SimCallbacks,
    floor = 0,
  ): boolean {
    const edges: CardinalEdge[] = ['n', 'e', 's', 'w'];
    const standing: { x: number; y: number; edge: CardinalEdge; seg: FenceSegment }[] = [];
    for (const tc of exhibit.tiles) {
      const tile = map.getTile(tc.x, tc.y);
      if (!tile) continue;
      for (const edge of edges) {
        const seg = tile.edges[edge];
        if (seg && !seg.isGate && !seg.isPerimeterWall && seg.health > floor) standing.push({ x: tc.x, y: tc.y, edge, seg });
      }
    }
    if (standing.length === 0) return false;
    // Wear lands anywhere; an animal that wants out keeps at the weakest spot
    const { x, y, edge, seg } =
      floor > 0
        ? standing[Math.floor(Math.random() * standing.length)]
        : standing.reduce((low, f) => (f.seg.health < low.seg.health ? f : low));
    const through = seg.health - damage <= 0;
    const health = through ? BATTERED : Math.max(floor, seg.health - damage);
    setSymmetricFence(map, x, y, edge, { ...seg, health });
    if (health < 55 && seg.health >= 55) {
      if (floor === 0) callbacks.onNotify(`The fence at ${exhibit.name} is giving way. Repair it!`, 'warning');
      callbacks.onExhibitsDirty();
    }
    return through;
  }

  private updateGuestSpawning(
    dt: number,
    map: TileMap,
    animals: readonly AnimalEntity[],
    guests: GuestEntity[],
    admissionPrice: number,
    zooRating: number,
    dateLabel: string,
    callbacks: SimCallbacks,
  ): void {
    const limit = guestLimit(map, new Set(animals.map((a) => a.exhibitId)).size);
    if (guests.length >= limit) return;

    const speciesList = Array.from(
      new Set(animals.filter((a) => !a.isEscaped && !a.isEgg).map((a) => a.speciesId)),
    );
    const speciesCount = speciesList.length;
    const fairPrice = 15 + speciesCount * 6.5 + zooRating * 0.28;
    const priceFactor =
      admissionPrice <= fairPrice ? 1.05 : Math.max(0.15, fairPrice / admissionPrice);

    // Higher Zoo Rating organically increases guest spawn rate at the entrance
    const ratingBoost = 0.65 + (zooRating / 100) * 1.15;
    const baseInterval = speciesCount === 0 ? 6.4 : Math.max(1.1, 4.6 - speciesCount * 0.45);
    const interval = baseInterval / (priceFactor * ratingBoost);

    this.guestSpawnTimer += dt;
    if (this.guestSpawnTimer < interval) return;
    this.guestSpawnTimer = 0;

    const ex = map.entranceCenter.x;
    const ey = map.entranceCenter.y;
    const partySize = Math.min(rollPartySize(), limit - guests.length);
    // A party of three uses up three arrivals, so groups never change the overall guest flow
    this.guestSpawnTimer = -interval * (partySize - 1);
    const surname = pickOne(SURNAMES);
    let leaderId: string | undefined;

    for (let member = 0; member < partySize; member++) {
    const seq = this.guestIdSeq++;
    const id = `guest_${seq}`;
    const gender: 'M' | 'F' = Math.random() < 0.5 ? 'M' : 'F';
    const name = `${pickOne(gender === 'F' ? FIRST_NAMES_F : FIRST_NAMES_M)} ${surname}`;
    const ageGroup: 'Adult' | 'Child' = member >= 2 || (member === 1 && Math.random() < 0.4) ? 'Child' : 'Adult';
    const favoritePool = speciesList.length > 0 ? speciesList : ALL_ANIMALS.map((a) => a.id);
    const favoriteAnimal = favoritePool[seq % favoritePool.length];

    let initialHappiness = 76;
    let initialThought = 'Excited to explore the zoo!';
    let initialTone: GuestThought['tone'] = 'good';
    if (admissionPrice <= Math.max(15, fairPrice * 0.88)) {
      initialHappiness = 84;
      initialThought = 'Admission is a great value!';
      initialTone = 'good';
    } else if (admissionPrice > fairPrice + 10) {
      initialHappiness = 56;
      initialThought = `Admission ($${admissionPrice}) feels a bit expensive.`;
      initialTone = 'bad';
    }

    const guest: GuestEntity = {
      id,
      name,
      ageGroup,
      gender,
      favoriteAnimal,
      x: ex + 0.5 + (member % 2) * 0.35,
      y: ey + 0.5 + member * 0.2,
      targetX: ex + 0.5,
      targetY: Math.max(2, ey - 3) + 0.5,
      facingDir: 'NE',
      shirtColor: SHIRT_COLORS[seq % SHIRT_COLORS.length],
      hatColor: HAT_COLORS[seq % HAT_COLORS.length],
      emote: initialTone === 'good' ? 'happy' : initialTone === 'bad' ? 'sad' : null,
      emoteTimer: 2.5,
      hunger: 74 + Math.random() * 24,
      thirst: 72 + Math.random() * 24,
      restroom: 78 + Math.random() * 20,
      energy: 84 + Math.random() * 16,
      fun: 64 + Math.random() * 20,
      happiness: initialHappiness,
      cash: ageGroup === 'Child' ? 35 + Math.floor(Math.random() * 35) : 65 + Math.floor(Math.random() * 75),
      moneySpent: admissionPrice,
      inventory: [],
      visitedExhibits: [],
      thought: initialThought,
      thoughts: [{ text: initialThought, date: dateLabel, tone: initialTone }],
      timeInPark: 0,
      leaving: false,
      seenSpecies: [],
      moveTimer: 0,
      decisionTimer: 1.5,
      leaderId,
    };

    guests.push(guest);
    callbacks.onRevenue('admissions', admissionPrice);
    leaderId ??= id;
    }
  }

  private updateGuests(
    dt: number,
    map: TileMap,
    exhibits: readonly ExhibitInfo[],
    animals: readonly AnimalEntity[],
    guests: GuestEntity[],
    staff: readonly StaffEntity[],
    buildings: readonly PlacedBuilding[],
    litter: LitterItem[],
    dateLabel: string,
    callbacks: SimCallbacks,
  ): void {
    const escapedAnimals = animals.filter((a) => a.isEscaped);
    const walkwayLitterCount = litter.filter((l) => !l.isAnimalWaste).length;

    const guides = new Map(staff.filter((s) => s.role === 'tour_guide').map((s) => [s.id, s]));
    // How many are at or on their way to each exhibit, so that the next guest can pick a quieter one
    const crowd = new Map<string, number>();
    for (const g of guests) if (g.plan?.exhibitId) crowd.set(g.plan.exhibitId, (crowd.get(g.plan.exhibitId) ?? 0) + 1);
    // It takes longer to see a large zoo
    const stretch = Math.max(1, Math.min(1.8, this.reach / 75));
    const byId = new Map(guests.map((g) => [g.id, g]));

    for (let i = guests.length - 1; i >= 0; i--) {
      const g = guests[i];
      g.timeInPark += dt;
      const leader = g.leaderId ? byId.get(g.leaderId) : undefined;
      if (leader?.leaving) g.leaving = true;
      if (g.emoteTimer && g.emoteTimer > 0) {
        g.emoteTimer = Math.max(0, g.emoteTimer - dt);
        if (g.emoteTimer === 0) g.emote = null;
      }
      g.hunger = clamp(g.hunger - dt * 0.72, 0, 100);
      g.thirst = clamp(g.thirst - dt * 0.84, 0, 100);
      g.restroom = clamp(g.restroom - dt * 0.5, 0, 100);
      g.energy = clamp(g.energy - dt * 0.3, 0, 100);
      g.fun = clamp(g.fun - dt * 0.42, 0, 100);

      if (g.rail) {
        this.rideAlong(g, map, dt, dateLabel);
        continue;
      }

      for (const esc of escapedAnimals) {
        if (Math.hypot(esc.x - g.x, esc.y - g.y) < 6.5) {
          g.happiness = clamp(g.happiness - dt * 16, 5, 100);
          pushGuestThought(g, 'Run! An animal escaped!', dateLabel, 'bad');
          g.leaving = true;
        }
      }

      const nearbyLitter = litter.find(
        (l) => !l.isAnimalWaste && Math.hypot(l.x - g.x, l.y - g.y) < 2.6,
      );
      if (nearbyLitter) {
        g.happiness = clamp(g.happiness - dt * 1.6, 5, 100);
        if (Math.random() < dt * 0.35) {
          pushGuestThought(g, 'This zoo is too dirty!', dateLabel, 'bad');
        }
      } else if (walkwayLitterCount === 0 && g.timeInPark > 25 && Math.random() < dt * 0.03) {
        pushGuestThought(g, 'This zoo is so clean!', dateLabel, 'good');
      }

      // Critical need checks (if any need hits 0, happiness tanks and guest leaves early!)
      if (g.hunger <= 0 || g.thirst <= 0 || g.restroom <= 0 || g.energy <= 0) {
        g.happiness = clamp(g.happiness - dt * 5.5, 0, 100);
        if (g.restroom <= 0) pushGuestThought(g, "I can't find a restroom! I'm leaving.", dateLabel, 'bad');
        else if (g.hunger <= 0) pushGuestThought(g, "I'm starving! Heading home.", dateLabel, 'bad');
        else if (g.thirst <= 0) pushGuestThought(g, "I'm parched with no drinks anywhere!", dateLabel, 'bad');
        else pushGuestThought(g, "I'm exhausted — time to go home.", dateLabel, 'bad');
        g.leaving = true;
      } else {
        g.decisionTimer -= dt;
        if (g.decisionTimer <= 0) {
          g.decisionTimer = 3.5 + Math.random() * 2.5;
          const nearbyTrashCount = litter.filter(
            (l) => !l.isAnimalWaste && Math.hypot(l.x - g.x, l.y - g.y) < 3.5,
          ).length;
          const lowNeed = evaluateGuestLowNeedThought(g, nearbyTrashCount);
          if (lowNeed.thought) {
            pushGuestThought(g, lowNeed.thought, dateLabel, lowNeed.tone);
          }
        }

        // Smooth happiness coupling with needs
        const avgNeeds =
          g.hunger * 0.2 + g.thirst * 0.2 + g.restroom * 0.2 + g.energy * 0.15 + g.fun * 0.25;
        if (avgNeeds < 45) {
          g.happiness = clamp(g.happiness - dt * 1.1, 5, 100);
        }
      }

      if (g.timeInPark > 225 * stretch || (g.happiness < 20 && g.timeInPark > 28)) {
        g.leaving = true;
      }

      const speed = g.leaving ? 1.8 : g.guideId ? 1.7 : 1.35;
      const arrived = moveToward(g, speed, dt);

      if (arrived) {
        if (
          g.leaving &&
          Math.hypot(g.x - (map.entranceCenter.x + 0.5), g.y - (map.entranceCenter.y + 0.5)) < 1.8
        ) {
          guests.splice(i, 1);
          continue;
        }

        this.checkGuestExhibitViewing(
          g,
          exhibits,
          animals,
          buildings,
          staff,
          dateLabel,
          callbacks,
        );
        this.checkGuestBuildingUse(g, map, buildings, litter, dateLabel, callbacks);

        g.moveTimer -= dt;
        if (g.moveTimer <= 0) {
          g.moveTimer = 0.22 + Math.random() * 0.4;
          this.enjoySurroundings(g, buildings, dateLabel);
          const guide = this.follows(g, guides);
          const next = this.pickNextGuestStep(g, map, exhibits, buildings, crowd, leader, guide);
          // On the way somewhere they walk on; once there they take their time
          if (next.brisk) g.moveTimer = Math.random() * 0.08;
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
    buildings: readonly PlacedBuilding[],
    staff: readonly StaffEntity[],
    dateLabel: string,
    callbacks: SimCallbacks,
  ): void {
    let resident: AnimalEntity | null = null;
    let gap = 4.8;
    for (const a of animals) {
      const dx = a.x - g.x;
      const dy = a.y - g.y;
      if (dx > gap || dx < -gap || dy > gap || dy < -gap || !a.exhibitId || a.isEgg) continue;
      const d = Math.hypot(dx, dy);
      if (d <= gap) {
        gap = d;
        resident = a;
      }
    }
    if (!resident) return;
    for (const ex of exhibits) {
      if (ex.animalIds.length === 0) continue;
      if (ex.id !== resident.exhibitId) continue;
      const cfg = ANIMAL_CATALOG[resident.speciesId];
      if (!cfg) continue;

      if (!g.visitedExhibits.includes(ex.name)) {
        g.visitedExhibits.push(ex.name);
      }

      const isFav = resident.speciesId === g.favoriteAnimal;
      const firstView = !g.seenSpecies.includes(resident.speciesId);
      if (firstView) {
        g.seenSpecies.push(resident.speciesId);
        const thrill =
          (cfg.guestAppeal / 100) * (isFav ? 22 : 15) * (0.45 + resident.happiness / 140) * starThrill(ex);
        g.happiness = clamp(g.happiness + thrill, 0, 100);
        g.fun = clamp(g.fun + (isFav ? 32 : 22), 0, 100);
        const viewText = isFav
          ? `Yes! Seeing ${resident.name} (${cfg.shortName}), my favorite animal!`
          : cfg.pack === 'dinoDigs'
            ? `Unbelievable! The view of ${resident.name} is incredible!`
            : cfg.pack === 'marineMania'
              ? `The view of ${resident.name}'s tank is breathtaking!`
              : `The view of ${resident.name} is great!`;
        pushGuestThought(g, viewText, dateLabel, 'good');
      } else {
        // Runs every tick while they watch, so this is a slow, steady pleasure
        g.fun = clamp(g.fun + 0.06, 0, 100);
        g.happiness = clamp(g.happiness + 0.035, 0, 100);
      }

      // Pathside Donation Box payout ($5-$50) when viewing an exhibit with >80% suitability
      const exSuitability =
        ex.suitabilityBySpecies[resident.speciesId]?.score ?? resident.suitability;
      if (firstView && exSuitability > 80 && g.cash >= 5) {
        let nearestBox: PlacedBuilding | null = null;
        let bestDist = 7.5;
        for (const b of buildings) {
          if (b.buildingId !== 'donation_box') continue;
          const dist = Math.hypot(b.x + 0.5 - g.x, b.y + 0.5 - g.y);
          if (dist < bestDist) {
            bestDist = dist;
            nearestBox = b;
          }
        }
        if (nearestBox) {
          const guideMult = getTourGuideDonationMultiplier(
            nearestBox.x + 0.5,
            nearestBox.y + 0.5,
            staff,
          );
          const donation = rollDonationBoxAmount(
            exSuitability,
            g.happiness,
            g.cash,
            guideMult * starGiving(ex),
          );
          if (donation >= 5) {
            g.cash -= donation;
            g.moneySpent += donation;
            nearestBox.totalVisits++;
            nearestBox.totalRevenue += donation;
            nearestBox.monthlyRevenue = (nearestBox.monthlyRevenue ?? 0) + donation;
            callbacks.onRevenue('gifts', donation);
            pushGuestThought(
              g,
              `Donated $${donation} to support ${resident.name}!`,
              dateLabel,
              'good',
            );
          }
        }
      }
      return;
    }
  }

  /** Takes a guest's money for something and books it. */
  private sell(g: GuestEntity, b: PlacedBuilding, price: number, ledger: 'admissions' | 'concessions' | 'gifts', callbacks: SimCallbacks): void {
    g.cash -= price;
    g.moneySpent += price;
    b.totalVisits++;
    b.totalRevenue += price;
    b.monthlyRevenue = (b.monthlyRevenue ?? 0) + price;
    callbacks.onRevenue(ledger, price);
  }

  /** Needs a building sees to besides its main one. */
  private applyExtras(g: GuestEntity, cfg: (typeof BUILDING_CATALOG)[string]): void {
    if (cfg.drink) g.thirst = clamp(g.thirst + cfg.drink, 0, 100);
    if (cfg.thirstCost) g.thirst = clamp(g.thirst - cfg.thirstCost, 0, 100);
    if (cfg.energy) g.energy = clamp(g.energy + cfg.energy, 0, 100);
    if (cfg.toilet) g.restroom = clamp(g.restroom + cfg.toilet, 0, 100);
    const fun = (cfg.fun ?? 0) + (g.ageGroup === 'Child' ? cfg.childBonus ?? 0 : 0);
    if (fun) g.fun = clamp(g.fun + fun, 0, 100);
  }

  private checkGuestBuildingUse(
    g: GuestEntity,
    map: TileMap,
    buildings: readonly PlacedBuilding[],
    litter: LitterItem[],
    dateLabel: string,
    callbacks: SimCallbacks,
  ): void {
    for (const b of buildings) {
      const cfg = BUILDING_CATALOG[b.buildingId];
      if (!cfg || cfg.serviceType === 'decor' || cfg.serviceType === 'compost' || cfg.serviceType === 'transport') continue;
      if (distanceTo(b, g.x, g.y) > 2.5) continue;
      const price = b.itemPrice ?? cfg.pricePerUse;
      const overpriced = cfg.pricePerUse > 0 && price > cfg.pricePerUse * 1.45;
      const refuses = (what: string, chance = 0.65): boolean => {
        if (!overpriced || Math.random() >= chance) return false;
        pushGuestThought(g, what, dateLabel, 'bad');
        return true;
      };

      if (b.buildingId === 'show_grandstand' && g.cash >= price && Math.random() < 0.35) {
        if (refuses(`${cfg.name} tickets are too expensive.`)) return;
        g.happiness = clamp(g.happiness + 12, 0, 100);
        g.fun = clamp(g.fun + 28, 0, 100);
        if (!g.inventory.includes('Show Ticket')) g.inventory.push('Show Ticket');
        pushGuestThought(g, 'Got front-row seats at the Marine Show Grandstand!', dateLabel, 'good');
        this.sell(g, b, price, 'admissions', callbacks);
        return;
      }

      if (cfg.serviceType === 'attraction') {
        // Everyone tours a place once
        const ticket = `${cfg.name} Ticket`;
        if (g.leaving || g.inventory.includes(ticket) || g.cash < price || Math.random() > 0.3) continue;
        if (refuses(`The ${cfg.name} costs too much.`)) {
          g.inventory.push(ticket);
          return;
        }
        this.applyExtras(g, cfg);
        const height = cfg.hilltop ? Math.max(0, map.heightAt(b.x + 0.5, b.y + 0.5)) : 0;
        g.fun = clamp(g.fun + height * 4, 0, 100);
        g.happiness = clamp(g.happiness + 6 + (cfg.fun ?? 0) * 0.2 + height * 1.5, 0, 100);
        g.inventory.push(ticket);
        g.plan = undefined;
        pushGuestThought(g, cfg.thought ?? `The ${cfg.name} was great!`, dateLabel, 'good');
        this.sell(g, b, price, 'admissions', callbacks);
        return;
      }

      if ((cfg.serviceType === 'food' && g.hunger < 62) || (cfg.serviceType === 'drink' && g.thirst < 62)) {
        const isFood = cfg.serviceType === 'food';
        if (g.cash < price) {
          if (g.cash < 5 && !g.leaving) {
            pushGuestThought(g, 'All out of spending money. What a day!', dateLabel, 'neutral');
            g.leaving = true;
          }
          return;
        }
        if (refuses(`The ${cfg.name} is too expensive.`)) return;
        if (isFood) g.hunger = clamp(g.hunger + cfg.needRestore, 0, 100);
        else g.thirst = clamp(g.thirst + cfg.needRestore, 0, 100);
        this.applyExtras(g, cfg);
        g.happiness = clamp(g.happiness + (isFood ? 9 : 8), 0, 100);
        const item = cfg.item ?? cfg.shortName;
        g.inventory.push(item);
        pushGuestThought(
          g,
          b.buildingId === 'lemonade_kiosk' ? 'Ice-cold lemonade. Refreshing!' : isFood ? `That ${item} hit the spot!` : `Just what I needed: ${item}!`,
          dateLabel,
          'good',
        );
        this.sell(g, b, price, 'concessions', callbacks);
        this.maybeDropLitter(g, map, buildings, litter);
        return;
      }

      if (cfg.serviceType === 'restroom' && g.restroom < 58) {
        g.restroom = 100;
        this.applyExtras(g, cfg);
        g.happiness = clamp(g.happiness + 7, 0, 100);
        b.totalVisits++;
        pushGuestThought(g, 'Glad I found a clean restroom!', dateLabel, 'good');
        return;
      }

      if (cfg.serviceType === 'bench' && g.energy < 65) {
        g.energy = clamp(g.energy + cfg.needRestore, 0, 100);
        this.applyExtras(g, cfg);
        g.happiness = clamp(g.happiness + 5, 0, 100);
        b.totalVisits++;
        pushGuestThought(g, b.buildingId === 'park_bench' ? 'Nice bench to rest my feet.' : `What a lovely spot to sit: a ${cfg.name.toLowerCase()}.`, dateLabel, 'neutral');
        return;
      }

      if (
        cfg.serviceType === 'gift' &&
        b.buildingId !== 'show_grandstand' &&
        g.happiness >= 68 &&
        g.seenSpecies.length >= 1 &&
        g.cash >= price &&
        Math.random() < 0.35
      ) {
        const item = b.buildingId === 'gift_shop' && g.ageGroup === 'Child' ? 'Zoo Balloon' : cfg.item ?? cfg.shortName;
        // The gift shop has something new every time; one giant plush is enough
        const bought = g.inventory.filter((i) => i === item).length;
        if (bought >= (b.buildingId === 'gift_shop' ? (g.ageGroup === 'Child' ? 2 : 3) : 1)) continue;
        if (refuses(`The ${cfg.name} is too expensive.`, 0.7)) return;
        this.applyExtras(g, cfg);
        g.happiness = clamp(g.happiness + 10, 0, 100);
        g.inventory.push(item);
        pushGuestThought(g, `Bought a ${item} from the ${cfg.name.replace(/^Zoo /, '')}!`, dateLabel, 'good');
        this.sell(g, b, price, 'gifts', callbacks);
        return;
      }
    }
  }

  /** Flowers, statues and fountains lift the mood of anyone strolling past. */
  private enjoySurroundings(g: GuestEntity, buildings: readonly PlacedBuilding[], dateLabel: string): void {
    let beauty = 0;
    let best: PlacedBuilding | null = null;
    for (const b of buildings) {
      const cfg = BUILDING_CATALOG[b.buildingId];
      if (!cfg?.beauty || distanceTo(b, g.x, g.y) > 3.5) continue;
      beauty += cfg.beauty;
      if (cfg.cooling) g.thirst = clamp(g.thirst + 0.15, 0, 100);
      if (!best || cfg.beauty > (BUILDING_CATALOG[best.buildingId].beauty ?? 0)) best = b;
    }
    if (!best) return;
    g.happiness = clamp(g.happiness + Math.min(0.5, beauty * 0.05), 0, 100);
    if (Math.random() < 0.012) {
      pushGuestThought(g, `The ${BUILDING_CATALOG[best.buildingId].name} is beautiful.`, dateLabel, 'good');
    }
  }

  private maybeDropLitter(
    g: GuestEntity,
    map: TileMap,
    buildings: readonly PlacedBuilding[],
    litter: LitterItem[],
  ): void {
    if (litter.length >= 44 * sprawl(map)) return;
    const hasTrashBin = buildings.some(
      (b) => b.buildingId === 'trash_can' && Math.hypot(b.x - g.x, b.y - g.y) <= 5.5,
    );
    if (!hasTrashBin && Math.random() < 0.4) {
      litter.push({
        id: `litter_${this.litterIdSeq++}`,
        x: Math.floor(g.x),
        y: Math.floor(g.y),
        isAnimalWaste: false,
      });
    }
  }

  /** The guide a guest walks after, as long as both are up to it. */
  private follows(g: GuestEntity, guides: ReadonlyMap<string, StaffEntity>): StaffEntity | undefined {
    if (!g.guideId) return undefined;
    const guide = guides.get(g.guideId);
    const pressing = Math.min(g.hunger, g.thirst, g.restroom, g.energy) < 28;
    if (guide?.tour && !g.leaving && !pressing && Math.hypot(guide.x - g.x, guide.y - g.y) < 16) return guide;
    g.guideId = undefined;
    return undefined;
  }

  /** Somewhere new to go: the favorite animal, something not seen yet, and rather where it's quiet. */
  private chooseVisit(g: GuestEntity, map: TileMap, exhibits: readonly ExhibitInfo[], crowd: Map<string, number>): GuestEntity['plan'] {
    const ground = this.ground!;
    const gate = this.routeTo(map, map.entranceCenter);
    const been = (g.been ??= []);
    let best: GuestEntity['plan'];
    let most = -Infinity;
    const firstRide = this.fancies(g) && !g.inventory.includes('Monorail Ticket');
    for (const ex of exhibits) {
      if (ex.animalIds.length === 0) continue;
      const views = (ground.views.get(ex.id) ?? []).filter((v) => (gate[v.y * map.width + v.x] ?? -1) >= 0);
      if (views.length === 0) continue;
      const spot = views[Math.floor(Math.random() * views.length)];
      // With a train at hand, the far side of the park is no longer far
      const walk = Math.hypot(spot.x - g.x, spot.y - g.y);
      const ride = this.rail.shortcut(g, spot);
      const score =
        Math.random() * 1.2 +
        (firstRide && ride < walk - 4 ? 1.1 : 0) -
        (been.includes(ex.id) ? 1.6 : 0) +
        (ex.suitabilityBySpecies[g.favoriteAnimal] ? 0.5 : 0) -
        (crowd.get(ex.id) ?? 0) * 0.09 -
        Math.min(walk, ride) * 0.012;
      if (score > most) {
        most = score;
        best = { ...spot, steps: 160, exhibitId: ex.id };
      }
    }
    if (best && been.includes(best.exhibitId!) && Math.random() < 0.55) best = undefined;
    if (best) {
      crowd.set(best.exhibitId!, (crowd.get(best.exhibitId!) ?? 0) + 1);
      return best;
    }
    // Seen it all, or nothing to see: a walk to another part of the park
    let far = 0;
    for (let k = 0; k < 24; k++) {
      const x = Math.floor(Math.random() * map.width);
      const y = Math.floor(Math.random() * map.height);
      const d = gate[y * map.width + x];
      if (d > far) {
        far = d;
        best = { x, y, steps: 120 };
      }
    }
    return best;
  }

  private pickNextGuestStep(
    g: GuestEntity,
    map: TileMap,
    exhibits: readonly ExhibitInfo[],
    buildings: readonly PlacedBuilding[],
    crowd: Map<string, number>,
    leader?: GuestEntity,
    guide?: StaffEntity,
  ): TileCoord & { brisk?: boolean } {
    const cx = Math.floor(g.x);
    const cy = Math.floor(g.y);
    const ground = this.ground!;

    let goal: TileCoord | null = null;
    let brisk = false;
    if (g.leaving) {
      goal = map.entranceCenter;
      brisk = true;
    } else if (guide) {
      const gx = Math.floor(guide.x);
      const gy = Math.floor(guide.y);
      g.plan = undefined;
      if (Math.abs(gx - cx) + Math.abs(gy - cy) > 1) {
        goal = { x: gx, y: gy };
        brisk = true;
      }
    } else {
      // Pick the guest's lowest urgent need first!
      const urgentNeeds: Array<{ value: number; service: string }> = [
        { value: g.restroom, service: 'restroom' },
        { value: g.hunger, service: 'food' },
        { value: g.thirst, service: 'drink' },
        { value: g.energy, service: 'bench' },
      ].sort((a, b) => a.value - b.value);

      for (const need of urgentNeeds) {
        if (need.value < 50) {
          // Nobody queues for something they can't pay for
          const affordable = buildings.filter(
            (b) => (b.itemPrice ?? BUILDING_CATALOG[b.buildingId]?.pricePerUse ?? 0) <= g.cash,
          );
          const bld = this.findNearestBuilding(g, affordable, need.service);
          if (bld) {
            goal = bld;
            brisk = true;
            break;
          }
        }
      }

      if (!goal && !leader && g.happiness >= 72 && g.seenSpecies.length > 0 && Math.random() < 0.05) {
        const shop = this.findNearestBuilding(g, buildings, 'gift');
        if (shop) g.plan = { ...shop, steps: 60 };
      }

      // Now and then a guest sets out for an attraction and sticks with it
      if (!goal && !leader) {
        if (!g.plan && Math.random() < (g.fun < 60 ? 0.4 : 0.2)) {
          const wanted = buildings.filter((b) => {
            const cfg = BUILDING_CATALOG[b.buildingId];
            return cfg?.serviceType === 'attraction' && !g.inventory.includes(`${cfg.name} Ticket`) && g.cash >= (b.itemPrice ?? cfg.pricePerUse);
          });
          if (wanted.length > 0) g.plan = { ...frontDoor(wanted[Math.floor(Math.random() * wanted.length)]), steps: 120 };
        }
        g.plan ??= this.chooseVisit(g, map, exhibits, crowd);
        if (g.plan) {
          goal = { x: g.plan.x, y: g.plan.y };
          brisk = true;
          g.plan.steps--;
          if (g.plan.steps <= 0) g.plan = undefined;
        }
      }
    }

    // Family members wander off for their own needs, then catch up with whoever they came with
    if (!goal && leader && !guide) {
      const lx = Math.floor(leader.targetX);
      const ly = Math.floor(leader.targetY);
      if (Math.abs(lx - cx) + Math.abs(ly - cy) <= 1 && (lx === cx && ly === cy || ground.canStep(cx, cy, lx, ly))) return { x: lx, y: ly };
      goal = { x: lx, y: ly };
      brisk = true;
    }

    const board = guide ? null : this.towardsTrain(g, map, goal, leader, buildings);
    if (board === 'aboard') return { x: cx, y: cy };
    if (board) {
      goal = board;
      brisk = true;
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
      if (!tile || tile.exhibitId) continue;
      if (tile.path && map.stepBetween(cx, cy, nx, ny) <= 1 && ground.canStep(cx, cy, nx, ny)) walkable.push({ x: nx, y: ny });
    }

    if (walkable.length === 0) {
      // The path has gone from under them: back to the entrance, round the fences
      const way = ground.route(g, { x: map.entranceCenter.x + 0.5, y: map.entranceCenter.y + 0.5 }, 'guide').tiles;
      return way[0] ? { ...way[0], brisk: true } : { x: cx, y: cy };
    }

    if (goal) {
      const route = this.routeTo(map, goal);
      const cost = (t: TileCoord) => {
        const d = route[t.y * map.width + t.x];
        return d < 0 ? 9999 : d;
      };
      const here = map.inBounds(cx, cy) ? cost({ x: cx, y: cy }) : 9999;
      if (here >= 9999) g.plan = g.ride = undefined;
      walkable.sort((a, b) => cost(a) - cost(b));
      const visit = board ? undefined : g.plan;
      if (here > (visit || board ? 0 : 1) && Math.random() < 0.96) return { ...walkable[0], brisk };
      if (visit && here === 0) {
        // Arrived: stand and watch for a while, then on to the next thing
        visit.stay ??= 5 + Math.floor(Math.random() * 8);
        if (visit.stay-- > 0) return { x: cx, y: cy };
        if (visit.exhibitId) (g.been ??= []).push(visit.exhibitId);
        g.plan = undefined;
        return { x: cx, y: cy, brisk: true };
      }
    }
    // Mill about instead of pacing between the same two tiles
    if (guide) return Math.random() < 0.8 ? { x: cx, y: cy } : walkable[Math.floor(Math.random() * walkable.length)];
    return walkable[Math.floor(Math.random() * walkable.length)];
  }

  /**
   * Whether to go by monorail. Hands back the way to the platform, 'aboard' for those who just got there,
   * or null for anyone better off on foot.
   */
  private towardsTrain(
    g: GuestEntity,
    map: TileMap,
    goal: TileCoord | null,
    leader: GuestEntity | undefined,
    buildings: readonly PlacedBuilding[],
  ): TileCoord | 'aboard' | null {
    const { rail } = this;
    if (!rail.line) {
      g.ride = undefined;
      return null;
    }
    const steps = (to: TileCoord, from: TileCoord) => this.routeTo(map, to)[from.y * map.width + from.x] ?? -1;
    const here = { x: Math.floor(g.x), y: Math.floor(g.y) };
    const errand = g.leaving ? 'home' : g.plan ? `${g.plan.x},${g.plan.y}` : '';
    if (!g.ride && leader && !g.leaving) {
      // Families travel together
      const theirs = leader.rail ? { from: leader.rail.at, to: leader.rail.to } : leader.ride;
      if (theirs && Math.min(g.hunger, g.thirst, g.restroom) >= 30) g.ride = { ...theirs };
    } else if (!g.ride && goal && errand && g.weighed !== errand) {
      g.weighed = errand;
      const walk = steps(goal, here);
      const fresh = !g.inventory.includes('Monorail Ticket');
      if (walk >= 12) {
        // Most would rather sit in a train than walk, even if that takes a little longer
        const patience = walk * (g.energy < 45 ? 1.35 : 1.1) + (fresh && this.fancies(g) ? 9 : 2);
        const fast = rail.plan((door) => steps(door, here), (door) => steps(goal, door), patience);
        if (fast && this.affords(g, fast.from, buildings)) g.ride = fast;
      }
      if (!g.ride && !g.leaving && fresh && this.fancies(g) && Math.random() < 0.3) {
        // Some just fancy a ride
        const near = rail.line.stops.filter((s) => s.door && steps(s.door, here) >= 0 && steps(s.door, here) < 36);
        const from = near[Math.floor(Math.random() * near.length)];
        const far = rail.line.stops.filter((s) => s.door && s !== from);
        const to = far[Math.floor(Math.random() * far.length)];
        if (from && to && this.affords(g, from.station.id, buildings)) g.ride = { from: from.station.id, to: to.station.id };
      }
    }
    if (!g.ride) return null;
    const stop = rail.line.stops[rail.stopOf(g.ride.from)];
    if (!stop?.door || rail.stopOf(g.ride.to) < 0) {
      g.ride = undefined;
      return null;
    }
    if (steps(stop.door, here) !== 0) return stop.door;
    const spot = platformSpot(stop.station, Number(g.id.replace(/\D/g, '')) || 1);
    g.rail = { at: g.ride.from, to: g.ride.to, since: 0 };
    g.ride = undefined;
    g.guideId = undefined;
    g.x = g.targetX = spot.x;
    g.y = g.targetY = spot.y;
    return 'aboard';
  }

  /** Two in three parties look forward to the monorail from the moment they come in. */
  private fancies(g: GuestEntity): boolean {
    const n = Number((g.leaderId ?? g.id).replace(/\D/g, '')) || 0;
    return ((n * 2654435761) >>> 0) % 3 !== 0;
  }

  private affords(g: GuestEntity, stationId: string, buildings: readonly PlacedBuilding[]): boolean {
    const b = buildings.find((x) => x.id === stationId);
    const usual = BUILDING_CATALOG[STATION].pricePerUse;
    const price = b?.itemPrice ?? usual;
    return g.cash >= price && (price <= usual * 1.5 || Math.random() < (usual * 1.1) / price);
  }

  private runTrains(dt: number, guests: GuestEntity[], callbacks: SimCallbacks): void {
    this.rail.step(
      dt,
      guests,
      (g, b) => {
        const price = b.itemPrice ?? BUILDING_CATALOG[STATION].pricePerUse;
        if (g.cash < price) return false;
        this.sell(g, b, price, 'admissions', callbacks);
        if (!g.inventory.includes('Monorail Ticket')) g.inventory.push('Monorail Ticket');
        return true;
      },
      (g, _b, door) => this.setDown(g, door),
    );
  }

  private setDown(g: GuestEntity, at: TileCoord): void {
    g.rail = undefined;
    g.x = at.x + 0.3 + Math.random() * 0.4;
    g.y = at.y + 0.3 + Math.random() * 0.4;
    g.targetX = g.x;
    g.targetY = g.y;
    g.moveTimer = Math.random() * 0.3;
  }

  /** Waiting on a platform or sitting in a train. */
  private rideAlong(g: GuestEntity, map: TileMap, dt: number, dateLabel: string): void {
    const ride = g.rail!;
    const { line } = this.rail;
    ride.since += dt;
    g.energy = clamp(g.energy + dt * 2.2, 0, 100);
    if (ride.train !== undefined) {
      g.fun = clamp(g.fun + dt * 1.6, 0, 100);
      g.happiness = clamp(g.happiness + dt * 0.5, 0, 100);
      if (Math.random() < dt * 0.06) pushGuestThought(g, 'You can see the whole zoo from the monorail!', dateLabel, 'good');
    }
    const from = this.rail.stopOf(ride.at);
    const gone = !line || from < 0 || this.rail.stopOf(ride.to) < 0 || (ride.train !== undefined && !this.rail.trains[ride.train]);
    const bored = ride.train === undefined && ride.since > 60;
    if (!gone && !bored) return;
    if (bored) pushGuestThought(g, 'The train never came. I will walk.', dateLabel, 'bad');
    const stop = line?.stops[from] ?? line?.stops.find((s) => s.door);
    this.setDown(g, stop?.door ?? this.nearestPath(map, g));
  }

  private nearestPath(map: TileMap, at: { x: number; y: number }): TileCoord {
    for (let r = 0; r <= 10; r++) {
      for (let dy = -r; dy <= r; dy++) {
        for (let dx = -r; dx <= r; dx++) {
          if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
          const t = map.getTile(Math.floor(at.x) + dx, Math.floor(at.y) + dy);
          if (t?.path && !t.exhibitId) return { x: t.x, y: t.y };
        }
      }
    }
    return map.entranceCenter;
  }

  /** Breadth-first distances over path tiles, starting from the path nearest the goal. -1 = unreachable. */
  private routeTo(map: TileMap, goal: TileCoord): Int16Array {
    const key = goal.y * map.width + goal.x;
    const cached = this.routeCache.get(key);
    if (cached && cached.length === map.width * map.height) return cached;

    const dist = new Int16Array(map.width * map.height).fill(-1);
    const queue: number[] = [];
    for (let r = 0; r <= 8 && queue.length === 0; r++) {
      for (let dy = -r; dy <= r; dy++) {
        for (let dx = -r; dx <= r; dx++) {
          if (Math.abs(dx) + Math.abs(dy) !== r) continue;
          const t = map.getTile(goal.x + dx, goal.y + dy);
          if (!t?.path || t.exhibitId) continue;
          const i = t.y * map.width + t.x;
          dist[i] = 0;
          queue.push(i);
        }
      }
    }
    for (let head = 0; head < queue.length; head++) {
      const i = queue[head];
      const x = i % map.width;
      const y = (i - x) / map.width;
      for (const [nx, ny] of [[x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1]] as const) {
        const t = map.getTile(nx, ny);
        const ni = ny * map.width + nx;
        if (!t?.path || t.exhibitId || dist[ni] >= 0 || map.stepBetween(x, y, nx, ny) > 1 || !this.ground!.canStep(x, y, nx, ny)) continue;
        dist[ni] = dist[i] + 1;
        queue.push(ni);
      }
    }
    if (this.routeCache.size > 260) this.routeCache.clear();
    this.routeCache.set(key, dist);
    return dist;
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
      if (!cfg) continue;
      const serves =
        cfg.serviceType === serviceType
          ? b.buildingId !== 'show_grandstand'
          : (serviceType === 'drink' && (cfg.drink ?? 0) >= 50 && g.hunger < 62) ||
            (serviceType === 'restroom' && (cfg.toilet ?? 0) >= 50 && g.hunger < 62);
      if (!serves) continue;
      const dist = distanceTo(b, g.x, g.y);
      if (dist < bestDist) {
        bestDist = dist;
        best = frontDoor(b);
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
    buildings: readonly PlacedBuilding[],
    litter: LitterItem[],
    dateLabel: string,
    callbacks: SimCallbacks,
  ): void {
    for (const member of staff) {
      const duties = member.duties ?? createDefaultStaffDuties(member.role);
      const assignedSet =
        member.assignedExhibitIds && member.assignedExhibitIds.length > 0
          ? new Set(member.assignedExhibitIds)
          : null;

      if (member.entry) {
        const climb = member.entry;
        climb.t += dt;
        const on = entryPose(climb).at;
        const spot = on === 'ladder' ? climb.ladder.rung : climb.ladder.dock;
        member.x = member.targetX = spot.x;
        member.y = member.targetY = spot.y;
        if (entryDone(climb)) {
          member.entry = undefined;
          member.actionTimer = 0.1;
          if (!climb.into) {
            member.x = member.targetX = climb.ladder.foot.x;
            member.y = member.targetY = climb.ladder.foot.y;
            member.actionTimer = 2.5;
          }
        }
        continue;
      }
      const afloat = map.getTile(Math.floor(member.x), Math.floor(member.y));
      const swims = Boolean(afloat && afloat.tankLevel > 0 && TERRAIN_MAP[afloat.terrain].isWater);
      if (member.chasing) {
        // It doesn't wait where it was first seen
        const prey = animals.find((a) => a.id === member.chasing);
        if (!prey?.isEscaped) member.chasing = undefined;
        else if (Math.hypot(prey.x - member.targetX, prey.y - member.targetY) > 2.5) {
          member.targetX = prey.x;
          member.targetY = prey.y;
        } else if (Math.hypot(prey.x - member.x, prey.y - member.y) < 2.5) member.way = [];
      }
      const arrived = swims ? moveToward(member, 1.35, dt) : this.walk(member, dt, guests);
      member.actionTimer -= dt;
      if (!arrived || member.actionTimer > 0) continue;
      if (member.stranded && member.chasing) {
        // Out of reach for now: across water, say
        const prey = animals.find((a) => a.id === member.chasing);
        if (prey && Math.hypot(prey.x - member.x, prey.y - member.y) > 3) {
          this.noWay.set(`${member.id}|${prey.id}`, this.clock + 20);
          member.chasing = undefined;
        }
      }
      if (member.stranded && member.boundFor) {
        // No gate that leads there: see to the others, and try again later
        this.noWay.set(`${member.id}|${member.boundFor}`, this.clock + 25);
        member.boundFor = undefined;
      }
      /** The exhibit it is standing in. Nobody works through a fence. */
      const hereId = map.getTile(Math.floor(member.x), Math.floor(member.y))?.exhibitId ?? null;
      const canGo = (id: string | null): boolean => id !== null && (this.noWay.get(`${member.id}|${id}`) ?? 0) < this.clock;
      const taken = (id: string): boolean => staff.some((o) => o !== member && o.role === member.role && o.boundFor === id);

      const isAllowedExhibit = (exhibitId: string | null): boolean => {
        if (!exhibitId) return false;
        if (!assignedSet) return true;
        return assignedSet.has(exhibitId);
      };

      if (member.role === 'zookeeper') {
        // One keeper to each loose animal, and most of them stay with the feeding
        const loose = this.pickChase(
          member,
          staff,
          animals.filter((a) => a.isEscaped && !a.isEgg && ANIMAL_CATALOG[a.speciesId]?.pack === 'base' && !ANIMAL_CATALOG[a.speciesId]?.requiresTank && canGo(a.id)),
        );
        if (loose && findHomeExhibit(loose, exhibits, animals)) {
          if (Math.hypot(loose.x - member.x, loose.y - member.y) <= 3 && this.returnHome(loose, exhibits, animals)) {
            callbacks.onNotify(`${member.name} brought ${loose.name} home.`, 'success');
            callbacks.onExhibitsDirty();
            member.chasing = undefined;
            member.status = `Returned ${loose.name}`;
            member.actionTimer = 1.2;
          } else {
            member.chasing = loose.id;
            member.targetX = loose.x;
            member.targetY = loose.y;
            member.status = `Catching ${loose.name}`;
          }
          continue;
        }
        const needyHere = animals.filter(
          (a) =>
            !a.isEscaped &&
            !a.isEgg &&
            ANIMAL_CATALOG[a.speciesId]?.pack === 'base' &&
            a.exhibitId === hereId &&
            isAllowedExhibit(a.exhibitId) &&
            Math.hypot(a.x - member.x, a.y - member.y) <= 5 &&
            ((duties.feedAnimals && (a.hunger < 85 || a.thirst < 85)) ||
              (duties.healAnimals && (a.isSick || a.health < 90))),
        );
        if (needyHere.length > 0) {
          for (const a of needyHere) {
            if (duties.feedAnimals) {
              a.hunger = 100;
              a.thirst = 100;
              a.aiState = 'Eating';
            }
            if (duties.healAnimals) {
              a.health = 100;
              a.isSick = false;
            }
          }
          if (duties.cleanExhibits) {
            this.clearNearbyWaste(litter, map, member.x, member.y);
          }
          member.status = `Feeding ${needyHere[0].name}`;
          member.actionTimer = 1.5;
          continue;
        }

        // Reptile eggs need somebody to look after them
        const egg = duties.feedAnimals
          ? animals.find((a) => a.isEgg && !a.tended && ANIMAL_CATALOG[a.speciesId]?.pack === 'base' && isAllowedExhibit(a.exhibitId) && canGo(a.exhibitId))
          : undefined;
        if (egg) {
          if (egg.exhibitId === hereId && Math.hypot(egg.x - member.x, egg.y - member.y) <= 1.6) {
            egg.tended = true;
            member.status = `Looking after a ${ANIMAL_CATALOG[egg.speciesId].shortName} egg`;
            member.actionTimer = 2;
          } else {
            member.targetX = egg.x;
            member.targetY = egg.y;
            member.boundFor = egg.exhibitId ?? undefined;
            member.status = `On the way to a ${ANIMAL_CATALOG[egg.speciesId].shortName} egg`;
          }
          continue;
        }

        const gatedIds = new Set(
          exhibits
            .filter((e) => e.hasGate && !e.isTank && canGo(e.id) && (!assignedSet || assignedSet.has(e.id)))
            .map((e) => e.id),
        );
        // Finish the exhibit first, and leave the ones a colleague is seeing to
        const busy = new Set(staff.filter((o) => o !== member && o.role === member.role && !o.chasing).map((o) => o.boundFor));
        const urgency = (a: AnimalEntity) => {
          const low = Math.min(a.hunger, a.thirst, a.health);
          const needy = (duties.feedAnimals && Math.min(a.hunger, a.thirst) < 85) || (duties.healAnimals && (a.isSick || a.health < 90));
          return (needy ? 0 : 1000) + low * 0.7 + Math.hypot(a.x - member.x, a.y - member.y) * 0.5 - (a.exhibitId === hereId ? 60 : 0) + (busy.has(a.exhibitId!) ? 150 : 0);
        };
        const candidates = animals
          .filter(
            (a) =>
              !a.isEscaped &&
              !a.isEgg &&
              ANIMAL_CATALOG[a.speciesId]?.pack === 'base' &&
              a.exhibitId &&
              gatedIds.has(a.exhibitId),
          )
          .sort((a, b) => urgency(a) - urgency(b));

        if (
          candidates.length > 0 &&
          ((duties.feedAnimals && Math.min(candidates[0].hunger, candidates[0].thirst) < 85) ||
            (duties.healAnimals && (candidates[0].isSick || candidates[0].health < 90)))
        ) {
          member.boundFor = candidates[0].exhibitId ?? undefined;
          member.targetX = candidates[0].x;
          member.targetY = candidates[0].y;
          member.status =
            candidates[0].isSick || candidates[0].health < 80
              ? `Healing ${candidates[0].name}`
              : `Feeding ${candidates[0].name}`;
          continue;
        }

        if (duties.cleanExhibits) {
          // The nearest pile, where no colleague is at work already
          let waste: LitterItem | undefined;
          let gap = Infinity;
          for (const l of litter) {
            if (!l.isAnimalWaste) continue;
            const pen = map.getTile(l.x, l.y)?.exhibitId ?? null;
            if (pen && (!gatedIds.has(pen) || (pen !== hereId && taken(pen)))) continue;
            if (assignedSet && !(pen && assignedSet.has(pen))) continue;
            const d = Math.hypot(l.x - member.x, l.y - member.y);
            if (d < gap) {
              gap = d;
              waste = l;
            }
          }
          if (waste) {
            const pen = map.getTile(waste.x, waste.y)?.exhibitId ?? null;
            if (pen === hereId && Math.hypot(waste.x + 0.5 - member.x, waste.y + 0.5 - member.y) <= 2.4) {
              this.clearNearbyWaste(litter, map, member.x, member.y);
              member.status = 'Cleaning Exhibit';
              member.actionTimer = 1.2;
            } else {
              member.boundFor = pen ?? undefined;
              member.targetX = waste.x + 0.5;
              member.targetY = waste.y + 0.5;
              member.status = 'Heading to clean Exhibit';
            }
            continue;
          }
        }

        member.boundFor = undefined;
        member.status = assignedSet ? 'Patrolling assigned exhibits' : 'Idle — patrolling exhibits';
        member.actionTimer = 2.0;
        const pool = exhibits.filter((e) => !e.isTank && (!assignedSet || assignedSet.has(e.id)));
        this.wanderStaffNearExhibits(member, map, pool);
      } else if (member.role === 'scientist') {
        // 0. DRT (Dinosaur Recovery Team) tranquilizer response on escaped dinosaurs
        const drtTarget = findDrtCaptureTarget(
          member,
          animals.filter((a) => a.isEscaped && canGo(a.id) && !staff.some((o) => o !== member && o.role === 'scientist' && o.chasing === a.id)),
          (sid) => ANIMAL_CATALOG[sid]?.pack === 'dinoDigs',
        );
        if (drtTarget) {
          const distToEscapee = Math.hypot(drtTarget.x - member.x, drtTarget.y - member.y);
          if (distToEscapee <= 3.6) {
            if (!this.returnHome(drtTarget, exhibits, animals)) {
              const pen =
                exhibits.find((e) => e.isElectrified && !e.isTank && e.animalIds.length === 0) ??
                exhibits.find((e) => !e.isTank && e.animalIds.length === 0);
              if (pen) putInExhibit(drtTarget, pen);
              else {
                member.status = `${drtTarget.name} has no exhibit to go back to`;
                member.actionTimer = 3;
                continue;
              }
            }
            drtTarget.aiState = 'Sleeping';
            drtTarget.energy = 60;
            callbacks.onNotify(
              `DRT Tranquilizer: ${member.name} safely recaptured ${drtTarget.name}!`,
              'success',
            );
            callbacks.onExhibitsDirty();
            member.chasing = undefined;
            member.status = `DRT recaptured ${drtTarget.name}`;
            member.actionTimer = 1.6;
            continue;
          } else {
            member.chasing = drtTarget.id;
            member.targetX = drtTarget.x;
            member.targetY = drtTarget.y;
            member.status = `DRT pursuing ${drtTarget.name}!`;
            continue;
          }
        }

        // 1. Restore unpowered electrified exhibit
        if (duties.repairFences) {
          const unpoweredNear = exhibits.find(
            (e) =>
              e.isElectrified &&
              !e.isPowered &&
              (!assignedSet || assignedSet.has(e.id)) &&
              e.gateCoord &&
              Math.hypot(e.gateCoord.x - member.x, e.gateCoord.y - member.y) <= 3.2,
          );
          if (unpoweredNear) {
            restoreExhibitPower(map, unpoweredNear);
            callbacks.onNotify(
              `${member.name} restored electric power in ${unpoweredNear.name}!`,
              'success',
            );
            callbacks.onExhibitsDirty();
            member.status = `Restoring power (${unpoweredNear.name})`;
            member.actionTimer = 1.4;
            continue;
          }
        }

        // 2. Incubate & hatch nearby dinosaur egg
        if (duties.hatchEggs) {
          const eggHere = animals.find(
            (a) =>
              a.isEgg &&
              ANIMAL_CATALOG[a.speciesId]?.pack !== 'base' &&
              a.exhibitId === hereId &&
              isAllowedExhibit(a.exhibitId) &&
              Math.hypot(a.x - member.x, a.y - member.y) <= 2.8,
          );
          if (eggHere) {
            const ex = exhibits.find((e) => e.id === eggHere.exhibitId);
            const boost = ex && ex.incubatorCount > 0 ? 52 : 36;
            eggHere.tended = true;
            eggHere.eggProgress = clamp(eggHere.eggProgress + boost, 0, 100);
            member.status = `Hatching ${ANIMAL_CATALOG[eggHere.speciesId].shortName} Egg (${Math.round(eggHere.eggProgress)}%)`;
            member.actionTimer = 1.3;
            if (eggHere.eggProgress >= 100) {
              eggHere.isEgg = false;
              eggHere.isBaby = true;
              eggHere.ageMonths = 0;
              eggHere.aiState = 'Walking';
              callbacks.onNotify(
                `${member.name} hatched ${eggHere.name} (${ANIMAL_CATALOG[eggHere.speciesId].name})!`,
                'success',
              );
              callbacks.onExhibitsDirty();
            }
            continue;
          }
        }

        // 3. Feed/heal nearby Dinosaur Digs species
        const dinoHere = animals.filter(
          (a) =>
            !a.isEscaped &&
            !a.isEgg &&
            ANIMAL_CATALOG[a.speciesId]?.pack === 'dinoDigs' &&
            a.exhibitId === hereId &&
            isAllowedExhibit(a.exhibitId) &&
            Math.hypot(a.x - member.x, a.y - member.y) <= 5 &&
            ((duties.feedAnimals && (a.hunger < 86 || a.thirst < 86)) ||
              (duties.healAnimals && (a.health < 92 || a.isSick))),
        );
        if (dinoHere.length > 0) {
          for (const d of dinoHere) {
            if (duties.feedAnimals) {
              d.hunger = 100;
              d.thirst = 100;
              d.aiState = 'Eating';
            }
            if (duties.healAnimals) {
              d.health = 100;
              d.isSick = false;
            }
          }
          if (duties.cleanExhibits) this.clearNearbyWaste(litter, map, member.x, member.y);
          member.status = `Caring for ${dinoHere[0].name}`;
          member.actionTimer = 1.5;
          continue;
        }

        if (duties.repairFences) {
          const unpowered = exhibits.find(
            (e) =>
              e.isElectrified &&
              !e.isPowered &&
              e.gateCoord &&
              (!assignedSet || assignedSet.has(e.id)),
          );
          if (unpowered && unpowered.gateCoord) {
            const front = gateFront(map, unpowered) ?? unpowered.gateCoord;
            member.boundFor = undefined;
            member.targetX = front.x;
            member.targetY = front.y;
            member.status = `Restoring power (${unpowered.name})`;
            continue;
          }
        }

        if (duties.hatchEggs) {
          const nextEgg = animals.find((a) => a.isEgg && ANIMAL_CATALOG[a.speciesId]?.pack !== 'base' && isAllowedExhibit(a.exhibitId) && canGo(a.exhibitId));
          if (nextEgg) {
            member.boundFor = nextEgg.exhibitId ?? undefined;
            member.targetX = nextEgg.x;
            member.targetY = nextEgg.y;
            member.status = `Hatching ${ANIMAL_CATALOG[nextEgg.speciesId].shortName} Egg`;
            continue;
          }
        }

        const needyDino = animals
          .filter(
            (a) =>
              !a.isEscaped &&
              !a.isEgg &&
              ANIMAL_CATALOG[a.speciesId]?.pack === 'dinoDigs' &&
              isAllowedExhibit(a.exhibitId) &&
              canGo(a.exhibitId),
          )
          .sort((a, b) => {
            const low = (d: AnimalEntity) => Math.min(d.hunger, d.thirst, d.health) - (d.exhibitId === hereId ? 60 : 0) + (taken(d.exhibitId!) ? 150 : 0) + Math.hypot(d.x - member.x, d.y - member.y) * 0.5;
            return low(a) - low(b);
          })
          .find((d) => Math.min(d.hunger, d.thirst, d.health) < 86);

        if (needyDino) {
          member.boundFor = needyDino.exhibitId ?? undefined;
          member.targetX = needyDino.x;
          member.targetY = needyDino.y;
          member.status = `Caring for ${needyDino.name}`;
          continue;
        }

        member.boundFor = undefined;
        member.status = 'Idle — monitoring Dinosaur exhibits';
        member.actionTimer = 2.0;
        const dinoPool = exhibits.filter((e) => e.isElectrified && (!assignedSet || assignedSet.has(e.id)));
        this.wanderStaffNearExhibits(member, map, dinoPool);
      } else if (member.role === 'marine_specialist') {
        const here = map.getTile(Math.floor(member.x), Math.floor(member.y));
        const allowed = (e: ExhibitInfo) => e.isTank && (!assignedSet || assignedSet.has(e.id));
        const tank = swims ? exhibits.find((e) => e.id === here?.exhibitId) : undefined;
        if (tank) {
          const ladder = ladderOf(map, tank);
          const others = exhibits.filter((e) => e !== tank && allowed(e) && e.animalIds.length > 0);
          if (member.calledTo === tank.id) member.calledTo = undefined;
          const called = member.calledTo !== undefined && exhibits.some((e) => e.id === member.calledTo);
          // With more than one tank to look after, nobody stays down for ever
          if (called || !allowed(tank) || ((member.dives ?? 0) >= 7 && others.length > 0) || tank.animalIds.length === 0) {
            if (ladder && Math.hypot(ladder.dock.x - member.x, ladder.dock.y - member.y) > 0.1) {
              member.targetX = ladder.dock.x;
              member.targetY = ladder.dock.y;
              member.status = `Leaving ${tank.name}`;
              continue;
            }
            member.dives = 0;
            member.doneAt = tank.id;
            member.boundFor = undefined;
            member.status = `Climbing out of ${tank.name}`;
            if (ladder) member.entry = startEntry(ladder, false, Math.round(tank.avgWaterDepth));
            else if (others.length > 0) {
              const spot = others[0].tiles[0];
              member.targetX = spot.x + 0.5;
              member.targetY = spot.y + 0.5;
            } else member.actionTimer = 3;
            continue;
          }

          if (duties.cleanExhibits) tank.waterCleanliness = clamp(tank.waterCleanliness + 24, 0, 100);
          const tankAnimals = animals.filter((a) => a.exhibitId === tank.id && !a.isEscaped);
          let trainedTarget: AnimalEntity | null = null;
          for (const ma of tankAnimals) {
            if (duties.feedAnimals) {
              ma.hunger = 100;
              ma.thirst = 100;
            }
            if (duties.healAnimals) {
              ma.health = 100;
              ma.isSick = false;
            }
            if (duties.trainAnimals && ANIMAL_CATALOG[ma.speciesId]?.trainableForShows && ma.trainingLevel < 100) {
              ma.trainingLevel = clamp(ma.trainingLevel + 24, 0, 100);
              trainedTarget = ma;
            }
          }
          member.dives = (member.dives ?? 0) + 1;
          this.swimOn(member, tank, map, trainedTarget, tankAnimals);
          callbacks.onExhibitsDirty();
          continue;
        }

        const wanted = member.calledTo ? exhibits.find((e) => e.isTank && e.id === member.calledTo) : undefined;
        const tanks = wanted ? [wanted] : exhibits.filter((e) => allowed(e) && e.animalIds.length > 0);
        if (tanks.length > 0) {
          const ladders = new Map(tanks.map((e) => [e, ladderOf(map, e)]));
          const footGap = (e: ExhibitInfo) => {
            const l = ladders.get(e);
            return l ? Math.hypot(l.foot.x - member.x, l.foot.y - member.y) : Infinity;
          };
          const needs = (e: ExhibitInfo) =>
            (e.waterCleanliness < 80 ? 30 : 0) +
            (duties.trainAnimals && e.hasGrandstand && e.showRating < 85 ? 40 : 0) +
            animals.reduce((n, a) => (a.exhibitId === e.id ? Math.max(n, 100 - Math.min(a.hunger, a.health)) : n), 0) * 0.6 -
            // Somebody is down there, or on the way
            (staff.some((o) => o !== member && o.role === 'marine_specialist' && o.boundFor === e.id) ? 35 : 0);
          // At the foot of a ladder, perhaps because the player asked: go in there
          // but not straight back into the one just left
          const rest = tanks.length > 1 ? tanks.filter((e) => e.id !== member.doneAt) : tanks;
          const pick = rest.find((e) => footGap(e) < 0.3) ?? [...rest].sort((a, b) => needs(b) - needs(a) || footGap(a) - footGap(b))[0];
          member.boundFor = pick.id;
          const ladder = ladders.get(pick);
          if (ladder && footGap(pick) < 0.3) {
            member.entry = startEntry(ladder, true, Math.round(pick.avgWaterDepth));
            member.dives = 0;
            member.status = `Climbing into ${pick.name}`;
            continue;
          }
          const goal = ladder?.foot ?? { x: pick.tiles[0].x + 0.5, y: pick.tiles[0].y + 0.5 };
          member.targetX = goal.x;
          member.targetY = goal.y;
          member.status = `Heading to ${pick.name}`;
          continue;
        }

        member.status = 'Idle — checking Salt Water Tanks';
        member.actionTimer = 2.0;
        const tankPool = exhibits.filter((e) => e.isTank && (!assignedSet || assignedSet.has(e.id)));
        this.wanderStaffNearExhibits(member, map, tankPool);
      } else if (member.role === 'maintenance') {
        if (duties.sweepTrash) {
          const trashIdx = litter.findIndex(
            (l) => !l.isAnimalWaste && Math.hypot(l.x + 0.5 - member.x, l.y + 0.5 - member.y) <= 2.2,
          );
          if (trashIdx >= 0) {
            litter.splice(trashIdx, 1);
            member.status = 'Sweeping Trash';
            member.actionTimer = 1.2;
            continue;
          }
        }

        if (duties.repairFences) {
          const repaired = this.repairNearbyFence(map, Math.floor(member.x), Math.floor(member.y));
          if (repaired) {
            member.status = 'Repairing Fence';
            member.actionTimer = 1.4;
            callbacks.onExhibitsDirty();
            continue;
          }

          const damagedTile = this.findDamagedOrUnpoweredFenceTile(map, member);
          if (damagedTile) {
            const side = this.outerSide(map, damagedTile);
            member.targetX = side.x + 0.5;
            member.targetY = side.y + 0.5;
            member.status = 'Heading to repair fence';
            continue;
          }
        }

        if (duties.sweepTrash) {
          // The nearest first, and not one a colleague is already heading for
          const nextTrash = litter
            .filter((l) => !l.isAnimalWaste && canGo(`trash${l.x},${l.y}`) && !staff.some((o) => o !== member && o.role === 'maintenance' && o.targetX === l.x + 0.5 && o.targetY === l.y + 0.5))
            .sort((a, b) => Math.hypot(a.x - member.x, a.y - member.y) - Math.hypot(b.x - member.x, b.y - member.y))[0];
          if (nextTrash) {
            member.boundFor = `trash${nextTrash.x},${nextTrash.y}`;
            member.targetX = nextTrash.x + 0.5;
            member.targetY = nextTrash.y + 0.5;
            member.status = 'Heading to sweep trash';
            continue;
          }
        }

        if (duties.emptyBins) {
          const bins = buildings.filter((b) => b.buildingId === 'trash_can');
          if (bins.length > 0 && Math.random() < 0.45) {
            const bin = bins[Math.floor(Math.random() * bins.length)];
            member.targetX = bin.x + 0.5;
            member.targetY = bin.y + 0.5;
            member.status = 'Emptying Trash Bins';
            member.actionTimer = 1.8;
            continue;
          }
        }

        member.status = 'Idle — patrolling paths';
        member.actionTimer = 2.2;
        member.boundFor = undefined;
        // Over the paths, wherever guests may have dropped something
        const gate = this.routeTo(map, map.entranceCenter);
        for (let k = 0; k < 40; k++) {
          const x = Math.floor(Math.random() * map.width);
          const y = Math.floor(Math.random() * map.height);
          if (gate[y * map.width + x] < 0) continue;
          member.targetX = x + 0.5;
          member.targetY = y + 0.5;
          break;
        }
      } else if (member.role === 'tour_guide') {
        this.guide(member, map, exhibits.filter((e) => e.animalIds.length > 0 && (!assignedSet || assignedSet.has(e.id))), guests, dateLabel, duties.leadTours);
      }
    }
  }

  /** One step along the way to a member's target, round fences and through gates. True once there. */
  private walk(member: StaffEntity, dt: number, guests: readonly GuestEntity[]): boolean {
    const ground = this.ground!;
    const was = member.wayFor;
    if (!member.way || !was || was.x !== member.targetX || was.y !== member.targetY || was.stamp !== this.stamp) {
      const who: Walker = member.role === 'tour_guide' ? 'guide' : member.role === 'maintenance' ? 'worker' : 'keeper';
      const to = { x: member.targetX, y: member.targetY };
      const way = ground.route(member, to, who);
      const pen = ground.penAt(member.x, member.y);
      const last = way.points[way.points.length - 1] ?? member;
      if (!way.reached && pen !== 0 && ground.penAt(last.x, last.y) === pen) {
        // Shut in with no gate to leave by: somebody lifts them out
        const out = ground.outside(member.x, member.y);
        if (out) {
          member.x = out.x;
          member.y = out.y;
        }
        way.points = [];
      }
      member.way = way.points;
      member.stranded = !way.reached;
      member.wayFor = { ...to, stamp: this.stamp };
    }
    if (member.way.length === 0) return true;
    if (member.tour?.talk) {
      member.tour.talk = Math.max(0, member.tour.talk - dt);
      if (member.tour.talk > 0) return false;
      member.status = `Leading ${member.tour.led} guest${member.tour.led === 1 ? '' : 's'} to ${member.tour.next}`;
    }
    // A guide waits for stragglers
    if (member.tour && member.tour.led > 0) {
      const group = guests.filter((g) => g.guideId === member.id);
      const close = group.filter((g) => Math.hypot(g.x - member.x, g.y - member.y) < 3.2).length;
      if (group.length > 0 && close < group.length * 0.5) return false;
    }
    const next = { x: member.x, y: member.y, targetX: member.way[0].x, targetY: member.way[0].y, facingDir: member.facingDir };
    const there = moveToward(next, member.tour && member.tour.led > 0 ? 1.45 : 1.95, dt);
    member.x = next.x;
    member.y = next.y;
    member.facingDir = next.facingDir;
    if (there) member.way.shift();
    return member.way.length === 0;
  }

  /**
   * Tours: the guide goes to where guests stand about, gathers a group and takes it from exhibit to exhibit, each
   * further into the zoo, with a talk at every stop. The group is let go at the far end.
   */
  private guide(member: StaffEntity, map: TileMap, exhibits: readonly ExhibitInfo[], guests: GuestEntity[], dateLabel: string, onDuty: boolean): void {
    const ground = this.ground!;
    const group = guests.filter((g) => g.guideId === member.id);
    const done = () => {
      for (const g of group) g.guideId = undefined;
      member.tour = undefined;
    };
    const gate = this.routeTo(map, map.entranceCenter);
    const depth = (c: TileCoord) => gate[Math.floor(c.y) * map.width + Math.floor(c.x)] ?? -1;
    const tour = member.tour;
    if (!onDuty) {
      done();
      member.status = 'Idle';
      member.actionTimer = 2.2;
      return;
    }

    if (tour && tour.stops.length > 0) {
      const ex = exhibits.find((e) => e.id === tour.stops[0]);
      if (ex && group.length > 0 && !member.stranded) {
        // At the stop: the talk
        for (const g of group) {
          if (Math.hypot(g.x - member.x, g.y - member.y) > 6) continue;
          g.happiness = clamp(g.happiness + 9, 0, 100);
          g.fun = clamp(g.fun + 20, 0, 100);
          (g.been ??= []).push(ex.id);
          pushGuestThought(g, `${member.name} told us all about ${ex.name}!`, dateLabel, 'good');
        }
        member.status = `Telling ${group.length} guest${group.length === 1 ? '' : 's'} about ${ex.name}`;
        tour.talk = 5;
      }
      tour.stops.shift();
      tour.led = group.length;
      const next = exhibits.find((e) => e.id === tour.stops[0]);
      const spot = next && group.length > 0 ? this.lookout(next, map, member) : null;
      if (next && spot) {
        // Some more may join on the way, if there is room
        this.gather(member, guests, 12 - group.length, 2.6);
        tour.spot = spot;
        tour.next = next.name;
        member.targetX = spot.x + 0.5;
        member.targetY = spot.y + 0.5;
        member.status = ex && group.length > 0 ? member.status : `Leading a tour to ${next.name}`;
        return;
      }
      // The last talk, then everybody is free to look round
      if (tour.talk) member.actionTimer = tour.talk;
      done();
      return;
    }

    // Gather a group here
    const joined = tour ? this.gather(member, guests, 12, 4.5) : 0;
    if (tour && joined > 0) {
      const visitors = (e: ExhibitInfo) => guests.filter((g) => g.plan?.exhibitId === e.id || Math.hypot((g.plan?.x ?? g.x) - e.tiles[0].x, (g.plan?.y ?? g.y) - e.tiles[0].y) < 4).length;
      const from = Math.max(0, depth(member));
      const stops = exhibits
        .map((e) => ({ e, spot: this.lookout(e, map, member) }))
        .filter((c): c is { e: ExhibitInfo; spot: TileCoord } => c.spot !== null)
        .map((c) => ({ id: c.e.id, spot: c.spot, name: c.e.name, far: depth(c.spot), worth: depth(c.spot) * 0.06 - visitors(c.e) * 0.35 + Math.random() * 1.5 }))
        .sort((a, b) => b.worth - a.worth)
        .slice(0, 4)
        // Nearest to the entrance first, so that every stop leads deeper into the zoo
        .sort((a, b) => (a.far < from - 6 ? 1000 : 0) + a.far - (b.far < from - 6 ? 1000 : 0) - b.far);
      if (stops.length > 0) {
        member.tour = { stops: stops.map((c) => c.id), spot: stops[0].spot, led: joined };
        member.targetX = stops[0].spot.x + 0.5;
        member.targetY = stops[0].spot.y + 0.5;
        member.status = `Leading ${joined} guest${joined === 1 ? '' : 's'} to ${stops[0].name}`;
        member.actionTimer = 1.2;
        return;
      }
      for (const g of guests) if (g.guideId === member.id) g.guideId = undefined;
    }

    // Look for a knot of guests, rather near the entrance than deep in the zoo
    let crowdAt: GuestEntity | null = null;
    let most = 0;
    for (const g of guests) {
      if (g.leaving || g.guideId || g.leaderId || g.timeInPark > 165 * Math.max(1, Math.min(1.8, this.reach / 75))) continue;
      let n = 0;
      for (const o of guests) if (!o.leaving && !o.guideId && Math.abs(o.x - g.x) < 3.5 && Math.abs(o.y - g.y) < 3.5) n++;
      const score = n * (1 + 12 / (12 + Math.max(0, depth(g)))) * (0.8 + Math.random() * 0.4);
      if (score > most && ground.penAt(g.x, g.y) === 0) {
        most = score;
        crowdAt = g;
      }
    }
    member.actionTimer = 1.5;
    if (crowdAt) {
      member.tour = { stops: [], spot: { x: Math.floor(crowdAt.x), y: Math.floor(crowdAt.y) }, led: 0 };
      member.targetX = Math.floor(crowdAt.x) + 0.5;
      member.targetY = Math.floor(crowdAt.y) + 0.5;
      member.status = 'Gathering guests for a tour';
    } else {
      member.tour = undefined;
      member.targetX = map.entranceCenter.x + 0.5 + Math.round(Math.random() * 2 - 1);
      member.targetY = map.entranceCenter.y - 3.5 - Math.random() * 3;
      member.status = 'Waiting for guests at the entrance';
    }
  }

  /** Asks guests nearby along, families together. Returns how many come. */
  private gather(member: StaffEntity, guests: GuestEntity[], room: number, radius: number): number {
    let joined = 0;
    const along = new Set<string>();
    for (const g of guests) {
      if (joined >= room) break;
      if (g.leaving || g.guideId || g.leaderId || g.timeInPark > 185) continue;
      if (Math.min(g.hunger, g.thirst, g.restroom, g.energy) < 40 || Math.hypot(g.x - member.x, g.y - member.y) > radius) continue;
      if (Math.random() > 0.8) continue;
      const family = guests.reduce((n, o) => n + (o.leaderId === g.id ? 1 : 0), 1);
      if (joined > 0 && joined + family > room) continue;
      g.guideId = member.id;
      g.plan = undefined;
      along.add(g.id);
      joined += family;
    }
    for (const g of guests) if (g.leaderId && along.has(g.leaderId) && !g.leaving) g.guideId = member.id;
    return joined;
  }

  /** A spot on a path to see an exhibit from, that can be walked to from the entrance. */
  private lookout(ex: ExhibitInfo, map: TileMap, from: { x: number; y: number }): TileCoord | null {
    const gate = this.routeTo(map, map.entranceCenter);
    const views = (this.ground!.views.get(ex.id) ?? []).filter((v) => gate[v.y * map.width + v.x] >= 0);
    if (views.length === 0) return null;
    return views[0] && Math.random() < 0.5
      ? views[Math.floor(Math.random() * views.length)]
      : views.reduce((a, b) => (Math.hypot(a.x - from.x, a.y - from.y) <= Math.hypot(b.x - from.x, b.y - from.y) ? a : b));
  }

  /** Of the two sides of a fence, the one that is not in an exhibit. */
  private outerSide(map: TileMap, c: TileCoord): TileCoord {
    if (!map.getTile(c.x, c.y)?.exhibitId) return c;
    const near = [[0, -1], [1, 0], [0, 1], [-1, 0], [1, 1], [-1, 1], [1, -1], [-1, -1], [0, -2], [2, 0], [0, 2], [-2, 0]];
    for (const [dx, dy] of near) {
      const t = map.getTile(c.x + dx, c.y + dy);
      if (t && !t.exhibitId && !t.isExterior && !TERRAIN_MAP[t.terrain].isWater) return { x: t.x, y: t.y };
    }
    return c;
  }

  /** Sends a diver to the next thing to see to in a tank. */
  private swimOn(member: StaffEntity, tank: ExhibitInfo, map: TileMap, pupil: AnimalEntity | null, animals: readonly AnimalEntity[]): void {
    const wet = tank.tiles.filter((c) => {
      const t = map.getTile(c.x, c.y);
      return t && TERRAIN_MAP[t.terrain].isWater && (!tank.show || Math.hypot(c.x + 0.5 - tank.show.x, c.y + 0.5 - tank.show.y) > tank.show.r + 0.9);
    });
    const friend = pupil ?? animals[Math.floor(Math.random() * animals.length)];
    member.actionTimer = 0.5 + Math.random() * 0.9;
    if (!tank.show && friend && (pupil || Math.random() < 0.6)) {
      const side = Math.random() * Math.PI * 2;
      const x = friend.targetX + Math.cos(side) * 0.9;
      const y = friend.targetY + Math.sin(side) * 0.9;
      const t = map.getTile(Math.floor(x), Math.floor(y));
      if (t?.exhibitId === tank.id && TERRAIN_MAP[t.terrain].isWater) {
        member.targetX = x;
        member.targetY = y;
        member.status = pupil ? `Training ${friend.name} underwater` : `Diving with ${friend.name}`;
        return;
      }
    }
    const spot = wet[Math.floor(Math.random() * wet.length)];
    if (!spot) return;
    member.targetX = spot.x + 0.25 + Math.random() * 0.5;
    member.targetY = spot.y + 0.25 + Math.random() * 0.5;
    member.status = tank.show ? 'Watching over the show' : Math.random() < 0.5 ? `Scrubbing the glass of ${tank.name}` : `Checking the reef in ${tank.name}`;
  }

  private clearNearbyWaste(litter: LitterItem[], map: TileMap, x: number, y: number): void {
    const pen = map.getTile(Math.floor(x), Math.floor(y))?.exhibitId;
    for (let li = litter.length - 1; li >= 0; li--) {
      if (litter[li].isAnimalWaste && map.getTile(litter[li].x, litter[li].y)?.exhibitId === pen && Math.hypot(litter[li].x - x, litter[li].y - y) <= 4.5) {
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
    // In front of the gate or the ladder, not inside
    const front = ex && (ladderOf(map, ex)?.foot ?? gateFront(map, ex));
    if (front) {
      member.targetX = front.x;
      member.targetY = front.y;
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
          if (!seg || seg.isPerimeterWall) continue;
          const isElec = Boolean(FENCE_CATALOG[seg.fenceId as FenceId]?.isElectrified);
          if (seg.health < 95 || (isElec && seg.isPowered === false)) {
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

  /** The worst fence in the park, counting nearer ones as a little more urgent. */
  private findDamagedOrUnpoweredFenceTile(map: TileMap, from: { x: number; y: number }): TileCoord | null {
    const edges: CardinalEdge[] = ['n', 'e', 's', 'w'];
    let best: TileCoord | null = null;
    let bestScore = Infinity;
    for (const tile of map.getAllTiles()) {
      for (const edge of edges) {
        const seg = tile.edges[edge];
        if (!seg || seg.isPerimeterWall) continue;
        const dead = seg.isPowered === false && Boolean(FENCE_CATALOG[seg.fenceId as FenceId]?.isElectrified);
        if (seg.health >= 90 && !dead) continue;
        const score = (dead ? 0 : seg.health) + Math.hypot(tile.x - from.x, tile.y - from.y);
        if (score < bestScore) {
          bestScore = score;
          best = { x: tile.x, y: tile.y };
        }
      }
    }
    return best;
  }
}
