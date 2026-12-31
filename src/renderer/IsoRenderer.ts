import { plotOf, plotSize, plotTiles, type PlotRect } from '../world/footprints';
import { PERIOD } from '../render/groundTexture';
import { LEVEL_LIGHTS, TerrainShaper } from '../render/terrainShape';
import { fenceHeightPx } from '../world/enclosureHeights';
import { ANIMAL_CATALOG, FENCE_CATALOG, SCENERY_CATALOG } from '../data/catalog';
import { PATH_MAP } from '../data/paths';
import { TERRAIN_MAP } from '../data/terrain';
import { computeFenceRectSegments } from '../engine/ExhibitManager';
import type { GameStore } from '../engine/GameStore';
import {
  edgeNeighborDelta,
  getViewDimensions,
  getVisibleTileBounds,
  HALF_H,
  HALF_W,
  mapEdgeToViewEdge,
  mapToViewFloat,
  mapToViewTile,
  TILE_H,
  ELEV_STEP,
  tileQuad,
  tileToWorld,
  viewCorners,
  type Point2D,
  viewEdgeToMapEdge,
  viewToMapTile,
} from '../engine/IsoMath';
import { BRIDGE_LIFT, type TileMap } from '../engine/TileMap';
import { CharacterSpriteRenderer } from '../render/CharacterSprite';
import { EnvironmentRenderer } from '../render/EnvironmentRenderer';
import { modelSprites } from '../render/ModelSprites';
import { ParkAtmosphere } from '../render/ParkAtmosphere';
import { SpriteFactory } from '../render/SpriteFactory';
import type {
  AnimalEntity,
  ExhibitInfo,
  FenceId,
  GuestEntity,
  LitterItem,
  PendingPlacement,
  PlacedBuilding,
  PlacedScenery,
  SceneryId,
  StaffEntity,
  StaffRole,
} from '../types/entities';
import type { GameState, LiveCostTooltip, MapRotation } from '../types/game';
import type { CardinalEdge, Corners, FenceSegment, TileCoord, TileData } from '../types/grid';
import { computeIsoZIndex } from '../world/EnvironmentSystem';
import { SpriteCache } from './SpriteCache';

export interface RenderStats {
  visibleTiles: number;
  totalTiles: number;
}

interface AmbientBird {
  /** Normalized map-space start coordinates (0..1) */
  u0: number;
  v0: number;
  /** Drift velocity in map tiles/sec */
  du: number;
  dv: number;
  altitude: number;
  wingPhase: number;
  wingSpeed: number;
  size: number;
  tint: string;
}

/** Tank props that sit on the bottom rather than float. */
const SUBMERGED = new Set(['coral_reef', 'kelp_forest', 'sunken_ship']);
const FACING_EDGE = ['s', 'e', 'n', 'w'] as const;

export class IsoRenderer {
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private sprites: SpriteCache;
  private spriteFactory: SpriteFactory;
  private characterRenderer: CharacterSpriteRenderer;
  private envRenderer: EnvironmentRenderer;
  private readonly atmosphere = new ParkAtmosphere();
  private readonly shaper = new TerrainShaper();
  private dpr = 1;
  private viewportW = 1;
  private viewportH = 1;
  private readonly ambientBirds: readonly AmbientBird[] = [
    { u0: 0.15, v0: 0.22, du: 1.35, dv: 0.65, altitude: 64, wingPhase: 0.2, wingSpeed: 0.0085, size: 1.0, tint: '#f4efe2' },
    { u0: 0.18, v0: 0.25, du: 1.35, dv: 0.65, altitude: 58, wingPhase: 1.9, wingSpeed: 0.0091, size: 0.88, tint: '#e8e0cf' },
    { u0: 0.62, v0: 0.14, du: -1.1, dv: 0.95, altitude: 72, wingPhase: 3.1, wingSpeed: 0.0078, size: 1.05, tint: '#faf6eb' },
    { u0: 0.78, v0: 0.52, du: -1.45, dv: -0.55, altitude: 68, wingPhase: 4.5, wingSpeed: 0.0088, size: 0.92, tint: '#dcd3be' },
    { u0: 0.35, v0: 0.75, du: 1.15, dv: -0.82, altitude: 62, wingPhase: 2.4, wingSpeed: 0.0082, size: 0.95, tint: '#f3ede0' },
    { u0: 0.52, v0: 0.42, du: 0.9, dv: 0.78, altitude: 76, wingPhase: 5.2, wingSpeed: 0.0074, size: 1.08, tint: '#ebe4d2' },
  ];

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    const ctx = canvas.getContext('2d', { alpha: false });
    if (!ctx) {
      throw new Error('Could not acquire 2D canvas context');
    }
    this.ctx = ctx;
    this.sprites = new SpriteCache();
    this.spriteFactory = new SpriteFactory();
    this.characterRenderer = new CharacterSpriteRenderer(this.spriteFactory);
    this.envRenderer = new EnvironmentRenderer();
    this.resize();
  }

  getViewportSize(): { width: number; height: number } {
    return { width: this.viewportW, height: this.viewportH };
  }

  getSprites(): SpriteCache {
    return this.sprites;
  }

  resize(): void {
    const rect = this.canvas.getBoundingClientRect();
    const w = Math.max(1, Math.floor(rect.width));
    const h = Math.max(1, Math.floor(rect.height));
    const dpr = Math.min(window.devicePixelRatio || 1, 2);

    this.viewportW = w;
    this.viewportH = h;
    this.dpr = dpr;

    const targetW = Math.round(w * dpr);
    const targetH = Math.round(h * dpr);
    if (this.canvas.width !== targetW || this.canvas.height !== targetH) {
      this.canvas.width = targetW;
      this.canvas.height = targetH;
    }
  }

  render(store: GameStore, timeMs: number): RenderStats {
    const ctx = this.ctx;
    const vw = this.viewportW;
    const vh = this.viewportH;
    const map = store.map;
    const camera = store.camera;
    const state = store.getState();
    const rot = state.mapRotation;
    const visualAngle = store.getVisualRotationOffset();
    const { viewW, viewH } = getViewDimensions(map.width, map.height, rot);

    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);

    const bg = ctx.createLinearGradient(0, 0, 0, vh);
    bg.addColorStop(0, state.scenario.pack === 'marineMania' ? '#163d52' : '#1b301c');
    bg.addColorStop(1, state.scenario.pack === 'marineMania' ? '#0e2838' : '#101f12');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, vw, vh);

    ctx.save();
    ctx.translate(vw * 0.5, vh * 0.5);
    if (Math.abs(visualAngle) > 1e-5) {
      ctx.scale(1, 0.5);
      ctx.rotate(visualAngle);
      ctx.scale(1, 2);
    }
    ctx.scale(camera.zoom, camera.zoom);
    ctx.translate(-camera.x, -camera.y);
    // Crisp retro pixel-art edges (nearest-neighbor equivalent)
    ctx.imageSmoothingEnabled = false;

    modelSprites.beginFrame(timeMs, state.speed, camera.zoom * this.dpr);
    this.drawMapBaseSkirt(ctx, viewW, viewH);

    const bounds = getVisibleTileBounds(camera, vw, vh, viewW, viewH, visualAngle);
    let visibleTiles = 0;

    const exhibitMap = new Map<string, ExhibitInfo>();
    for (const ex of store.exhibits) exhibitMap.set(ex.id, ex);

    const sceneryMap = new Map<string, PlacedScenery[]>();
    for (const s of store.scenery) {
      const k = `${s.x},${s.y}`;
      const arr = sceneryMap.get(k) ?? [];
      arr.push(s);
      sceneryMap.set(k, arr);
    }

    const buildingMap = new Map<string, PlacedBuilding>();
    for (const b of store.buildings) for (const t of plotTiles(plotOf(b))) buildingMap.set(`${t.x},${t.y}`, b);

    const litterMap = new Map<string, LitterItem[]>();
    for (const l of store.litter) {
      const k = `${l.x},${l.y}`;
      const arr = litterMap.get(k) ?? [];
      arr.push(l);
      litterMap.set(k, arr);
    }

    const animalMap = new Map<string, AnimalEntity[]>();
    for (const a of store.animals) {
      const k = `${Math.floor(a.x)},${Math.floor(a.y)}`;
      const arr = animalMap.get(k) ?? [];
      arr.push(a);
      animalMap.set(k, arr);
    }

    const guestMap = new Map<string, GuestEntity[]>();
    for (const g of store.guests) {
      const k = `${Math.floor(g.x)},${Math.floor(g.y)}`;
      const arr = guestMap.get(k) ?? [];
      arr.push(g);
      guestMap.set(k, arr);
    }

    const staffMap = new Map<string, StaffEntity[]>();
    for (const st of store.staff) {
      const k = `${Math.floor(st.x)},${Math.floor(st.y)}`;
      const arr = staffMap.get(k) ?? [];
      arr.push(st);
      staffMap.set(k, arr);
    }

    const highlightedExhibitIds = new Set<string>();
    if (state.inspector?.kind === 'exhibit') {
      highlightedExhibitIds.add(state.inspector.exhibitId);
    } else if (state.activeTool.kind === 'assign_staff_exhibit') {
      const targetStaffId = state.activeTool.staffId;
      const st = store.staff.find((m) => m.id === targetStaffId);
      if (st?.assignedExhibitIds) {
        for (const eid of st.assignedExhibitIds) highlightedExhibitIds.add(eid);
      }
    } else if (state.inspector?.kind === 'staff') {
      const targetStaffId = state.inspector.staffId;
      const st = store.staff.find((m) => m.id === targetStaffId);
      if (st?.assignedExhibitIds) {
        for (const eid of st.assignedExhibitIds) highlightedExhibitIds.add(eid);
      }
    }
    const shimmerPhase = timeMs * 0.0024;
    const entrance = map.entranceCenter;
    const fountainCoord = map.fountainCenter;
    let entranceDrawn = false;
    let fountainDrawn = false;

    const backNMapEdge = viewEdgeToMapEdge('n', rot);
    const backWMapEdge = viewEdgeToMapEdge('w', rot);
    const frontSMapEdge = viewEdgeToMapEdge('s', rot);
    const frontEMapEdge = viewEdgeToMapEdge('e', rot);
    // Show isometric tile gridlines ONLY while actively in Build/Terrain/Edit mode (or explicit grid toggle)
    const showTileGrid = state.showGrid || state.activeTool.kind !== 'pan';

    for (let sum = bounds.minSum; sum <= bounds.maxSum; sum++) {
      const xFromYMin = sum - bounds.maxY;
      const xFromYMax = sum - bounds.minY;
      const xFromDiffMin = Math.floor((sum + bounds.minDiff) * 0.5);
      const xFromDiffMax = Math.ceil((sum + bounds.maxDiff) * 0.5);

      const startVX = Math.max(bounds.minX, xFromYMin, xFromDiffMin);
      const endVX = Math.min(bounds.maxX, xFromYMax, xFromDiffMax);

      for (let vx = startVX; vx <= endVX; vx++) {
        const vy = sum - vx;
        const { x, y } = viewToMapTile(vx, vy, map.width, map.height, rot);
        const tile = map.getTile(x, y);
        if (!tile) continue;

        const isMarineTank = Boolean(tile.exhibitId && exhibitMap.get(tile.exhibitId)?.isTank);
        const isTankWater = isMarineTank && TERRAIN_MAP[tile.terrain].isWater;
        // Dry land inside a tank is a deck at the water's surface
        const deck = isMarineTank && !isTankWater ? tile.tankLevel : 0;
        const quad = tileQuad(vx, vy, viewCorners(tile.corners, rot), deck);
        const pos = tileToWorld(vx, vy, tile.elevation + deck);
        this.drawTileGround(
          ctx,
          map,
          tile,
          pos,
          quad,
          deck,
          vx,
          vy,
          rot,
          showTileGrid,
          shimmerPhase,
          timeMs,
          isMarineTank,
          highlightedExhibitIds,
        );
        visibleTiles++;

        // SubLayer 1: Back fences (N/W)
        const edgeBackN = tile.edges[backNMapEdge];
        if (edgeBackN) this.drawWall(ctx, map, tile, vx, vy, 'n', edgeBackN, rot, timeMs);
        const edgeBackW = tile.edges[backWMapEdge];
        if (edgeBackW) this.drawWall(ctx, map, tile, vx, vy, 'w', edgeBackW, rot, timeMs);

        const tileKey = `${x},${y}`;

        // SubLayer 2: Visible path litter & exhibit animal waste
        const litters = litterMap.get(tileKey);
        if (litters) {
          for (const l of litters) {
            this.envRenderer.drawClutterOrWaste(ctx, pos, l, this.spriteFactory, timeMs);
          }
        }

        // Centerpiece Stone Park Fountain with animated sparkling water jet
        if (!fountainDrawn && fountainCoord && x === fountainCoord.x && y === fountainCoord.y) {
          this.drawPlazaFountain(ctx, pos, timeMs);
          fountainDrawn = true;
        }

        // SubLayer 3: Living foliage (with staggered wind sway), rocks, shelters & buildings
        const scList = sceneryMap.get(tileKey);
        if (scList) {
          for (const s of scList) {
            // Buoys, hoops and filters float; they are drawn once the water is in
            if (isTankWater && !SUBMERGED.has(s.sceneryId)) continue;
            const scCfg = SCENERY_CATALOG[s.sceneryId];
            if (scCfg && scCfg.kind !== 'marine_item') {
              const rx = scCfg.kind === 'shelter' ? 22 : scCfg.kind === 'foliage' ? 17 : 12;
              const ry = scCfg.kind === 'shelter' ? 10.5 : scCfg.kind === 'foliage' ? 8 : 5.5;
              this.drawIsoDropShadow(ctx, pos.x + 8, pos.y + HALF_H + 3, rx, ry, 0.25);
            }
            const model = modelSprites.sceneryItem(s.sceneryId);
            if (model) {
              this.envRenderer.drawModelScenery(ctx, model, pos, x, y, scCfg?.kind === 'foliage', timeMs);
              continue;
            }
            const sp = this.sprites.getScenerySprite(s.sceneryId);
            this.envRenderer.drawSceneryWithSway(
              ctx,
              sp,
              pos,
              x,
              y,
              scCfg?.kind === 'foliage',
              timeMs,
            );
          }
        }

        const bldg = buildingMap.get(tileKey);
        if (bldg) {
          const selected = state.inspector?.kind === 'building' && state.inspector.buildingId === bldg.id;
          this.drawBuildingPart(ctx, map, bldg, x, y, vx, vy, tile.elevation, rot, selected ? timeMs : null);
        }

        // SubLayer 5: Characters (Animals, Guests, Staff) strictly sorted by isometric depth zIndex = (vx + vy) * 10 + 5
        const aList = animalMap.get(tileKey);
        const gList = guestMap.get(tileKey);
        const stList = staffMap.get(tileKey);

        if (aList || gList || stList) {
          type CharDrawEntry = { z: number; draw: () => void };
          const entries: CharDrawEntry[] = [];

          if (aList) {
            for (const a of aList) {
              const vf = mapToViewFloat(a.x, a.y, map.width, map.height, rot);
              const ex = a.exhibitId ? exhibitMap.get(a.exhibitId) : undefined;
              const inLiveShow = Boolean(
                ex && ex.showActiveTimer > 0 && ANIMAL_CATALOG[a.speciesId]?.trainableForShows,
              );
              const selected = state.inspector?.kind === 'animal' && state.inspector.animalId === a.id;
              entries.push({
                z: computeIsoZIndex(vf.x, vf.y, 5),
                draw: () =>
                  this.characterRenderer.drawAnimal(
                    ctx,
                    map,
                    rot,
                    a,
                    map.standingHeightAt(a.x, a.y),
                    isTankWater ? tile.tankLevel : 0,
                    timeMs,
                    selected,
                    inLiveShow,
                    this.sprites.dinoEggSprite,
                    this.drawSelectionRing,
                  ),
              });
            }
          }

          if (gList) {
            for (const g of gList) {
              const vf = mapToViewFloat(g.x, g.y, map.width, map.height, rot);
              const selected = state.inspector?.kind === 'guest' && state.inspector.guestId === g.id;
              entries.push({
                z: computeIsoZIndex(vf.x, vf.y, 5),
                draw: () =>
                  this.characterRenderer.drawGuest(
                    ctx,
                    map,
                    rot,
                    g,
                    map.standingHeightAt(g.x, g.y),
                    timeMs,
                    selected,
                    this.drawSelectionRing,
                  ),
              });
            }
          }

          if (stList) {
            for (const st of stList) {
              const vf = mapToViewFloat(st.x, st.y, map.width, map.height, rot);
              const selected = state.inspector?.kind === 'staff' && state.inspector.staffId === st.id;
              entries.push({
                z: computeIsoZIndex(vf.x, vf.y, 5),
                draw: () =>
                  this.characterRenderer.drawStaff(
                    ctx,
                    map,
                    rot,
                    st,
                    map.standingHeightAt(st.x, st.y),
                    timeMs,
                    selected,
                    this.drawSelectionRing,
                  ),
              });
            }
          }

          if (entries.length > 1) {
            entries.sort((u, w) => u.z - w.z);
          }
          for (const item of entries) item.draw();
        }

        // The water itself goes over whatever is swimming in it
        if (isTankWater) {
          const surface = quad.map((p) => ({ x: p.x, y: p.y - tile.tankLevel * ELEV_STEP + 4 }));
          this.envRenderer.drawTankSurface(ctx, map, tile, surface, rot, shimmerPhase, timeMs);
          for (const s of scList ?? []) {
            if (SUBMERGED.has(s.sceneryId)) continue;
            const sp = this.sprites.getScenerySprite(s.sceneryId);
            this.envRenderer.drawSceneryWithSway(ctx, sp, surface[0], x, y, false, timeMs);
          }
        }

        // SubLayer 8: Front map-boundary fences (S/E)
        if (vy === viewH - 1) {
          const edgeFrontS = tile.edges[frontSMapEdge];
          if (edgeFrontS) this.drawWall(ctx, map, tile, vx, vy, 's', edgeFrontS, rot, timeMs);
        }
        if (vx === viewW - 1) {
          const edgeFrontE = tile.edges[frontEMapEdge];
          if (edgeFrontE) this.drawWall(ctx, map, tile, vx, vy, 'e', edgeFrontE, rot, timeMs);
        }

        if (!entranceDrawn && x === entrance.x && y === entrance.y) {
          this.drawEntranceGate(ctx, pos);
          entranceDrawn = true;
        }
      }
    }

    if (state.hoveredTile && !state.pendingPlacement) {
      this.drawToolPreview(ctx, map, state, state.hoveredTile, rot);
    }

    if (state.pendingPlacement) {
      const p = state.pendingPlacement;
      const isTank = Boolean(FENCE_CATALOG[p.itemId as FenceId]?.isTankWall);
      this.drawPendingPlacement(ctx, map, p, rot, timeMs, isTank ? state.tankHeight : state.fenceHeight);
    }

    if (state.inspector?.kind === 'tile') {
      const sel = map.getTile(state.inspector.coord.x, state.inspector.coord.y);
      if (sel) {
        this.drawSelectedTilePulse(ctx, map, sel, rot, timeMs);
      }
    }

    if (store.floatingFeedback.length > 0) {
      this.drawFloatingFeedback(ctx, map, store, rot);
    }

    if (Math.abs(visualAngle) < 1e-5) {
      const w = vw / camera.zoom;
      const h = vh / camera.zoom;
      this.atmosphere.drawCloudShadows(
        ctx,
        { left: camera.x - w / 2, top: camera.y - h / 2, width: w, height: h },
        timeMs,
      );
    }

    // Lightweight ambient birds gliding across the zoo sky
    this.drawAmbientBirds(ctx, map, rot, timeMs);

    if (state.liveCostTooltip && !state.pendingPlacement) {
      this.drawLiveCostTooltip(ctx, map, state.liveCostTooltip, rot);
    }

    ctx.restore();
    this.atmosphere.drawSeasonTint(ctx, state.date.month, vw, vh);

    return {
      visibleTiles,
      totalTiles: map.width * map.height,
    };
  }

  private drawPlazaFountain(
    ctx: CanvasRenderingContext2D,
    pos: { x: number; y: number },
    timeMs: number,
  ): void {
    const sp = this.sprites.plazaFountainSprite;
    const fx = pos.x;
    const fy = pos.y + HALF_H;
    ctx.drawImage(sp, fx - sp.width * 0.5, fy - sp.height + 28);

    // Tall shimmering white water jet rising from center (iconic photo-2.png fountain plume!)
    const jetH = 44 + Math.sin(timeMs * 0.012) * 3.5;
    const grad = ctx.createLinearGradient(fx, fy - 18, fx, fy - 18 - jetH);
    grad.addColorStop(0, 'rgba(235, 250, 255, 0.92)');
    grad.addColorStop(0.65, 'rgba(255, 255, 255, 0.85)');
    grad.addColorStop(1, 'rgba(255, 255, 255, 0.15)');

    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.moveTo(fx - 3.5, fy - 18);
    ctx.quadraticCurveTo(fx - 5, fy - 18 - jetH * 0.7, fx, fy - 18 - jetH);
    ctx.quadraticCurveTo(fx + 5, fy - 18 - jetH * 0.7, fx + 3.5, fy - 18);
    ctx.closePath();
    ctx.fill();

    // Cascading spray droplets
    ctx.fillStyle = 'rgba(240, 252, 255, 0.85)';
    for (let i = 0; i < 6; i++) {
      const p = ((timeMs * 0.002 + i * 0.17) % 1);
      const dx = (i % 2 === 0 ? 1 : -1) * (3 + p * 12);
      const dy = -18 - jetH * (1 - p * p) + 4;
      ctx.fillRect(fx + dx, fy + dy, 2, 2);
    }
  }

  private drawMapBaseSkirt(ctx: CanvasRenderingContext2D, viewW: number, viewH: number): void {
    const top = tileToWorld(0, 0, 0);
    const right = tileToWorld(viewW - 1, 0, 0);
    const bottom = tileToWorld(viewW - 1, viewH - 1, 0);
    const left = tileToWorld(0, viewH - 1, 0);
    const skirtDepth = 22;

    ctx.fillStyle = '#4a3624';
    ctx.beginPath();
    ctx.moveTo(left.x - HALF_W, left.y + HALF_H);
    ctx.lineTo(bottom.x, bottom.y + TILE_H);
    ctx.lineTo(bottom.x, bottom.y + TILE_H + skirtDepth);
    ctx.lineTo(left.x - HALF_W, left.y + HALF_H + skirtDepth);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = '#332518';
    ctx.beginPath();
    ctx.moveTo(bottom.x, bottom.y + TILE_H);
    ctx.lineTo(right.x + HALF_W, right.y + HALF_H);
    ctx.lineTo(right.x + HALF_W, right.y + HALF_H + skirtDepth);
    ctx.lineTo(bottom.x, bottom.y + TILE_H + skirtDepth);
    ctx.closePath();
    ctx.fill();

    ctx.strokeStyle = 'rgba(218, 198, 152, 0.25)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(top.x, top.y);
    ctx.lineTo(right.x + HALF_W, right.y + HALF_H);
    ctx.lineTo(bottom.x, bottom.y + TILE_H);
    ctx.lineTo(left.x - HALF_W, left.y + HALF_H);
    ctx.closePath();
    ctx.stroke();
  }

  private drawTileGround(
    ctx: CanvasRenderingContext2D,
    map: TileMap,
    tile: TileData,
    pos: { x: number; y: number },
    quad: readonly Point2D[],
    deck: number,
    viewX: number,
    viewY: number,
    rot: MapRotation,
    showGrid: boolean,
    shimmerPhase: number,
    timeMs: number,
    isMarineTank: boolean,
    highlightedExhibitIds: ReadonlySet<string>,
  ): void {
    const cfg = TERRAIN_MAP[tile.terrain];
    const nDir = edgeNeighborDelta(viewEdgeToMapEdge('n', rot));
    const eDir = edgeNeighborDelta(viewEdgeToMapEdge('e', rot));
    const sDir = edgeNeighborDelta(viewEdgeToMapEdge('s', rot));
    const wDir = edgeNeighborDelta(viewEdgeToMapEdge('w', rot));

    const [pT, pR, pB, pL] = quad;
    const view = viewCorners(tile.corners, rot);
    const baseX = (viewX - viewY) * HALF_W;
    const baseY = (viewX + viewY) * HALF_H - deck * ELEV_STEP;
    const isTankWater = isMarineTank && cfg.isWater;
    const lights = this.shaper.cornerLights(map, tile, rot);
    const hasRelief = lights !== LEVEL_LIGHTS || deck > 0;

    // Rock faces wherever the ground in front is lower
    if (hasRelief) {
      const facing = (t: TileData | null): Corners => {
        if (!t) return [0, 0, 0, 0];
        const c = viewCorners(t.corners, rot);
        const d = t.tankLevel > 0 && !TERRAIN_MAP[t.terrain].isWater ? t.tankLevel : 0;
        return d ? [c[0] + d, c[1] + d, c[2] + d, c[3] + d] : c;
      };
      const front = facing(map.getTile(tile.x + sDir.x, tile.y + sDir.y));
      const right = facing(map.getTile(tile.x + eDir.x, tile.y + eDir.y));
      const rockSeed = (tile.x * 31 + tile.y * 17) & 255;
      this.shaper.drawCliff(ctx, pL, pB, view[3] + deck - front[0], view[2] + deck - front[1], 'left', cfg, rockSeed);
      this.shaper.drawCliff(ctx, pB, pR, view[2] + deck - right[3], view[1] + deck - right[0], 'right', cfg, rockSeed + 1);
    }

    // Draw seamless bleed-padded terrain sprite (-1px offset compensates for 1px bleed)
    // Paths cover their whole tile; drawing grass beneath them would leave green seams
    if (!tile.path) {
      const ground = isTankWater ? 'sand' : tile.terrain;
      const sprite = this.sprites.getGroundTile(ground, viewX, viewY);
      const key = `${ground}${((viewX % PERIOD) + PERIOD) % PERIOD}_${((viewY % PERIOD) + PERIOD) % PERIOD}`;
      const tint = isTankWater ? `rgba(8, 74, 118, ${(0.3 + tile.tankLevel * 0.05).toFixed(2)})` : undefined;
      this.shaper.drawSurface(ctx, sprite, key, view, baseX, baseY, lights, tint);
    }
    if (hasRelief) this.drawCliffEdges(ctx, map, tile, quad, view, deck, rot);
    if (isTankWater) {
      this.envRenderer.drawTankBed(ctx, tile, quad, timeMs);
      return;
    }

    this.atmosphere.drawGroundVariation(ctx, tile, pos);

    // Smooth feathered biome blending where two different land terrains meet
    if (!cfg.isWater && !tile.path) {
      const nTile = map.getTile(tile.x + nDir.x, tile.y + nDir.y);
      const wTile = map.getTile(tile.x + wDir.x, tile.y + wDir.y);
      const eTile = map.getTile(tile.x + eDir.x, tile.y + eDir.y);
      const sTile = map.getTile(tile.x + sDir.x, tile.y + sDir.y);

      const featherEdge = (
        neighbor: TileData | null,
        ax: number,
        ay: number,
        bx: number,
        by: number,
        inwardX: number,
        inwardY: number,
      ) => {
        if (!neighbor || neighbor.terrain === tile.terrain) return;
        const nCfg = TERRAIN_MAP[neighbor.terrain];
        if (nCfg.isWater) return;
        ctx.save();
        // Soft translucent feathered band along seam
        ctx.globalAlpha = 0.34;
        ctx.fillStyle = nCfg.baseColor;
        ctx.beginPath();
        ctx.moveTo(ax, ay);
        ctx.lineTo(bx, by);
        ctx.lineTo(bx + inwardX * 5.2, by + inwardY * 3.2);
        ctx.lineTo(ax + inwardX * 5.2, ay + inwardY * 3.2);
        ctx.closePath();
        ctx.fill();
        // Organic stipple tufts breaking up the geometric diamond edge
        ctx.globalAlpha = 0.56;
        for (let k = 1; k <= 6; k++) {
          const t = k / 7;
          const jitter = ((tile.variant + k) % 3) * 1.4;
          const px = ax + (bx - ax) * t + inwardX * (1.2 + jitter);
          const py = ay + (by - ay) * t + inwardY * (0.8 + jitter * 0.6);
          ctx.fillRect(px - 1.8, py - 1, 3.6, 2.2);
        }
        ctx.restore();
      };

      featherEdge(nTile, pT.x, pT.y, pR.x, pR.y, -0.6, 0.7);
      featherEdge(wTile, pL.x, pL.y, pT.x, pT.y, 0.6, 0.7);
      featherEdge(eTile, pR.x, pR.y, pB.x, pB.y, -0.6, -0.7);
      featherEdge(sTile, pB.x, pB.y, pL.x, pL.y, 0.6, -0.7);
    }

    if (cfg.isWater) {
      this.envRenderer.drawAnimatedWaterTile(
        ctx,
        map,
        tile,
        pos,
        rot,
        shimmerPhase,
      );
    }

    // Seamless path rendering: only draw stone curb edges where touching non-path tiles!
    if (tile.path) {
      const pathSprite = this.sprites.getPathSprite(tile.path);
      if (cfg.isWater) {
        // A bridge: shadow on the water, posts at the front, then the deck
        const up = BRIDGE_LIFT * ELEV_STEP;
        ctx.fillStyle = 'rgba(8, 34, 52, 0.34)';
        ctx.beginPath();
        for (const p of quad) ctx.lineTo(p.x + 3, p.y + 2);
        ctx.fill();
        ctx.fillStyle = '#5a3d22';
        for (const p of [pL, pB, pR]) ctx.fillRect(p.x - 1.4 + (p === pL ? 2.6 : p === pR ? -2.6 : 0), p.y - up, 2.8, up + 3);
        ctx.fillStyle = '#7a5230';
        ctx.beginPath();
        for (const [px, py] of [[pL.x, pL.y - up], [pB.x, pB.y - up], [pR.x, pR.y - up], [pR.x, pR.y - up + 2.4], [pB.x, pB.y - up + 2.4], [pL.x, pL.y - up + 2.4]]) ctx.lineTo(px, py);
        ctx.fill();
        this.shaper.drawSurface(ctx, pathSprite, tile.path, view, baseX, baseY - up, lights);
        this.drawBridgeRails(ctx, map, tile, quad, up, rot);
        return;
      }
      this.shaper.drawSurface(ctx, pathSprite, tile.path, view, baseX, baseY, lights);

      const pCfg = PATH_MAP[tile.path];
      ctx.strokeStyle = pCfg.edgeColor;
      ctx.lineWidth = 1.6;
      const nHas = Boolean(map.getTile(tile.x + nDir.x, tile.y + nDir.y)?.path);
      const eHas = Boolean(map.getTile(tile.x + eDir.x, tile.y + eDir.y)?.path);
      const sHas = Boolean(map.getTile(tile.x + sDir.x, tile.y + sDir.y)?.path);
      const wHas = Boolean(map.getTile(tile.x + wDir.x, tile.y + wDir.y)?.path);

      ctx.beginPath();
      if (!nHas) {
        ctx.moveTo(pT.x, pT.y + 0.8);
        ctx.lineTo(pR.x - 0.8, pR.y);
      }
      if (!eHas) {
        ctx.moveTo(pR.x - 0.8, pR.y);
        ctx.lineTo(pB.x, pB.y - 0.8);
      }
      if (!sHas) {
        ctx.moveTo(pB.x, pB.y - 0.8);
        ctx.lineTo(pL.x + 0.8, pL.y);
      }
      if (!wHas) {
        ctx.moveTo(pL.x + 0.8, pL.y);
        ctx.lineTo(pT.x, pT.y + 0.8);
      }
      ctx.stroke();
    }

    if (tile.exhibitId && highlightedExhibitIds.has(tile.exhibitId)) {
      ctx.fillStyle = 'rgba(255, 224, 102, 0.16)';
      ctx.beginPath();
      for (const p of quad) ctx.lineTo(p.x, p.y);
      ctx.closePath();
      ctx.fill();
    }

    if (showGrid) {
      ctx.strokeStyle = 'rgba(18, 30, 14, 0.24)';
      ctx.lineWidth = 0.8;
      ctx.beginPath();
      for (const p of quad) ctx.lineTo(p.x, p.y);
      ctx.closePath();
      ctx.stroke();
    }
  }

  /** Rope rail on the sides of a bridge that drop to open water. */
  private drawBridgeRails(ctx: CanvasRenderingContext2D, map: TileMap, tile: TileData, quad: readonly Point2D[], up: number, rot: MapRotation): void {
    const [t, r, b, l] = quad;
    for (const [edge, p, q] of [['n', t, r], ['w', l, t], ['e', r, b], ['s', b, l]] as const) {
      const d = edgeNeighborDelta(viewEdgeToMapEdge(edge, rot));
      if (map.getTile(tile.x + d.x, tile.y + d.y)?.path) continue;
      ctx.fillStyle = '#6b4726';
      for (const f of [0.04, 0.5, 0.96]) ctx.fillRect(p.x + (q.x - p.x) * f - 0.9, p.y + (q.y - p.y) * f - up - 8, 1.8, 8.5);
      ctx.strokeStyle = '#d6bd8a';
      ctx.lineWidth = 1.3;
      ctx.beginPath();
      ctx.moveTo(p.x, p.y - up - 7);
      ctx.quadraticCurveTo((p.x * 3 + q.x) / 4, (p.y * 3 + q.y) / 4 - up - 4.6, (p.x + q.x) / 2, (p.y + q.y) / 2 - up - 7);
      ctx.quadraticCurveTo((p.x + q.x * 3) / 4, (p.y + q.y * 3) / 4 - up - 4.6, q.x, q.y - up - 7);
      ctx.stroke();
    }
  }

  /** Screen point of the middle of a plot. */
  private plotCentre(map: TileMap, plot: PlotRect, elevation: number, rot: MapRotation): Point2D {
    const v = mapToViewFloat(plot.x + plot.w / 2, plot.y + plot.h / 2, map.width, map.height, rot);
    const pos = tileToWorld(v.x, v.y, elevation);
    return { x: pos.x, y: pos.y };
  }

  /**
   * Draws the strip of a building that belongs to one of its front tiles. Cutting it up this way lets
   * people walk behind one end of a long building and in front of the other.
   */
  private drawBuildingPart(
    ctx: CanvasRenderingContext2D,
    map: TileMap,
    b: PlacedBuilding,
    x: number,
    y: number,
    vx: number,
    vy: number,
    elevation: number,
    rot: MapRotation,
    selectedMs: number | null,
  ): void {
    const plot = plotOf(b);
    const inPlot = (tx: number, ty: number) => tx >= plot.x && tx < plot.x + plot.w && ty >= plot.y && ty < plot.y + plot.h;
    const next = (edge: CardinalEdge) => {
      const d = edgeNeighborDelta(viewEdgeToMapEdge(edge, rot));
      return inPlot(x + d.x, y + d.y);
    };
    const openS = !next('s');
    const openE = !next('e');
    const centre = this.plotCentre(map, plot, elevation, rot);
    if (selectedMs !== null && !next('n') && !next('w')) {
      this.drawSelectionRing(ctx, centre.x, centre.y, 20 + 14 * Math.max(plot.w, plot.h), selectedMs);
    }
    if (!openS && !openE) return;
    const sprite = modelSprites.building(b.buildingId, mapEdgeToViewEdge(FACING_EDGE[b.facing ?? 0], rot));
    if (!sprite) return;
    if (plot.w * plot.h === 1) {
      this.drawIsoDropShadow(ctx, centre.x + 8, centre.y + 3, 22, 10.5, 0.24);
      modelSprites.draw(ctx, sprite, centre.x, centre.y);
      return;
    }
    const mid = (vx - vy) * HALF_W;
    const left = openS ? (next('w') ? mid - HALF_W : -Infinity) : mid;
    const right = openE ? (next('n') ? mid + HALF_W : Infinity) : mid;
    const x0 = Math.max(0, left - (centre.x - sprite.ax));
    const x1 = Math.min(sprite.w, right - (centre.x - sprite.ax) + 0.5);
    if (x1 <= x0) return;
    const k = sprite.canvas.width / sprite.w;
    ctx.drawImage(sprite.canvas, x0 * k, 0, (x1 - x0) * k, sprite.canvas.height, centre.x - sprite.ax + x0, centre.y - sprite.ay, x1 - x0, sprite.h);
  }

  /** Lit rim along the far side of a raised block, and shade at the foot of a cliff behind. */
  private drawCliffEdges(
    ctx: CanvasRenderingContext2D,
    map: TileMap,
    tile: TileData,
    quad: readonly Point2D[],
    view: Readonly<Corners>,
    deck: number,
    rot: MapRotation,
  ): void {
    const [t, r, , l] = quad;
    for (const [edge, p, q, mineP, mineQ, k, m] of [
      ['n', t, r, view[0], view[1], 3, 2],
      ['w', l, t, view[3], view[0], 2, 1],
    ] as const) {
      const d = edgeNeighborDelta(viewEdgeToMapEdge(edge, rot));
      const next = map.getTile(tile.x + d.x, tile.y + d.y);
      if (!next) continue;
      const other = viewCorners(next.corners, rot);
      const drop = Math.max(mineP - other[k], mineQ - other[m]) + deck;
      const rise = Math.max(other[k] - mineP, other[m] - mineQ) - deck;
      if (drop >= 1) {
        ctx.strokeStyle = 'rgba(255, 250, 200, 0.42)';
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.moveTo(p.x, p.y + 0.6);
        ctx.lineTo(q.x, q.y + 0.6);
        ctx.stroke();
      } else if (rise >= 1) {
        const side = edge === 'n' ? -1 : 1;
        for (const [w, alpha] of [[9, 0.12], [4.5, 0.18]] as const) {
          ctx.fillStyle = `rgba(12, 18, 24, ${alpha})`;
          ctx.beginPath();
          ctx.moveTo(p.x, p.y);
          ctx.lineTo(q.x, q.y);
          ctx.lineTo(q.x + side * w, q.y + w / 2);
          ctx.lineTo(p.x + side * w, p.y + w / 2);
          ctx.closePath();
          ctx.fill();
        }
      }
    }
  }

  /** Outline of a tile's surface on screen, at deck or water level inside tanks. */
  private surfaceQuad(map: TileMap, tile: TileData, rot: MapRotation): Point2D[] {
    const v = mapToViewTile(tile.x, tile.y, map.width, map.height, rot);
    return tileQuad(v.x, v.y, viewCorners(tile.corners, rot), tile.tankLevel);
  }

  /** Where a wall meets the ground. On a cliff it stands on the upper side. Also returns that height. */
  private wallFoot(
    map: TileMap,
    tile: TileData,
    vx: number,
    vy: number,
    edge: CardinalEdge,
    rot: MapRotation,
  ): { a: Point2D; b: Point2D; low: number; neighbor: TileData | null } {
    const d = edgeNeighborDelta(viewEdgeToMapEdge(edge, rot));
    const neighbor = map.getTile(tile.x + d.x, tile.y + d.y);
    const mine = viewCorners(tile.corners, rot);
    const theirs = neighbor ? viewCorners(neighbor.corners, rot) : mine;
    // This tile's two corners on the edge, and the neighbour's matching ones
    const [i, j, k, l] =
      edge === 'n' ? [0, 1, 3, 2] : edge === 'e' ? [1, 2, 0, 3] : edge === 's' ? [2, 3, 1, 0] : [3, 0, 2, 1];
    const ha = neighbor ? Math.max(mine[i], theirs[k]) : mine[i];
    const hb = neighbor ? Math.max(mine[j], theirs[l]) : mine[j];
    const flat = tileQuad(vx, vy, [0, 0, 0, 0]);
    return {
      a: { x: flat[i].x, y: flat[i].y - ha * ELEV_STEP },
      b: { x: flat[j].x, y: flat[j].y - hb * ELEV_STEP },
      low: Math.min(ha, hb),
      neighbor,
    };
  }

  private drawWall(
    ctx: CanvasRenderingContext2D,
    map: TileMap,
    tile: TileData,
    vx: number,
    vy: number,
    edge: CardinalEdge,
    seg: FenceSegment,
    rot: MapRotation,
    timeMs: number,
  ): void {
    const { a, b, low, neighbor } = this.wallFoot(map, tile, vx, vy, edge, rot);
    const cfg = FENCE_CATALOG[seg.fenceId as FenceId] ?? FENCE_CATALOG.low_chainlink;
    let h = seg.isPerimeterWall ? 22 : fenceHeightPx(cfg.heightPx, seg);
    // Tank walls reach just above the water, wherever the bed is
    let rim = -Infinity;
    for (const t of [tile, neighbor]) if (t && t.tankLevel > 0) rim = Math.max(rim, t.elevation + t.tankLevel);
    if (rim > -Infinity) {
      const tankH = Math.max(5, (rim - low) * ELEV_STEP + 5);
      h = seg.isPerimeterWall ? Math.max(h, tankH) : tankH;
    }
    const front = tile.tankLevel === 0 && Boolean(neighbor && neighbor.tankLevel > 0);
    // On sloping ground a tank keeps a level rim: build from the lower end and let the ground hide the rest
    const flat = tileQuad(vx, vy, [0, 0, 0, 0]);
    const from = { n: 0, e: 1, s: 2, w: 3 }[edge];
    const ha = a.y - flat[from].y;
    const hb = b.y - flat[(from + 1) % 4].y;
    if (rim === -Infinity || ha === hb) {
      this.drawFenceEdge(ctx, a, b, h, edge, seg, timeMs, front);
      return;
    }
    const sunk = Math.max(ha, hb);
    const higher = low + Math.abs(ha - hb) / ELEV_STEP;
    ctx.save();
    ctx.beginPath();
    const over = b.x > a.x ? 1.2 : -1.2;
    ctx.moveTo(a.x - over, a.y);
    ctx.lineTo(b.x + over, b.y);
    ctx.lineTo(b.x + over, b.y - 200);
    ctx.lineTo(a.x - over, a.y - 200);
    ctx.clip();
    this.drawFenceEdge(
      ctx,
      { x: a.x, y: a.y - ha + sunk },
      { x: b.x, y: b.y - hb + sunk },
      Math.max(h, (higher - low) * ELEV_STEP + 5),
      edge,
      seg,
      timeMs,
      front,
    );
    ctx.restore();
  }

  private drawWallPreview(
    ctx: CanvasRenderingContext2D,
    map: TileMap,
    tile: TileData,
    edge: CardinalEdge,
    rot: MapRotation,
    level: number,
    seg: FenceSegment,
    timeMs: number,
  ): void {
    const v = mapToViewTile(tile.x, tile.y, map.width, map.height, rot);
    const { a, b } = this.wallFoot(map, tile, v.x, v.y, edge, rot);
    const cfg = FENCE_CATALOG[seg.fenceId as FenceId] ?? FENCE_CATALOG.low_chainlink;
    const h = seg.isTankWall ? level * ELEV_STEP + 5 : fenceHeightPx(cfg.heightPx, { h: level });
    this.drawFenceEdge(ctx, a, b, h, edge, seg, timeMs, edge === 's' || edge === 'e');
  }

  /**
   * 2003-style detailed iron-bar, chain-link, wooden, concrete, electric, and aquarium fences
   * with vertical stanchions, crisp rails, arched Zookeeper gates, and consistent angled cast shadows.
   */
  private drawFenceEdge(
    ctx: CanvasRenderingContext2D,
    a: Point2D,
    b: Point2D,
    h: number,
    edge: CardinalEdge,
    seg: FenceSegment,
    timeMs: number,
    isTankFront = false,
  ): void {
    const cfg = FENCE_CATALOG[seg.fenceId as FenceId] ?? FENCE_CATALOG.low_chainlink;
    const { x: x1, y: y1 } = a;
    const { x: x2, y: y2 } = b;
    const damaged = seg.health < 70;

    ctx.save();
    // Consistent isometric angled cast drop shadow projected toward east-southeast
    const shDx = h * 0.42;
    const shDy = h * 0.16;
    ctx.fillStyle = seg.isPerimeterWall
      ? 'rgba(12, 22, 10, 0.28)'
      : cfg.id === 'viewing_glass' || cfg.id === 'tank_plexiglass'
        ? 'rgba(12, 22, 10, 0.14)'
        : 'rgba(12, 22, 10, 0.22)';
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
    ctx.lineTo(x2 + shDx, y2 + shDy);
    ctx.lineTo(x1 + shDx, y1 + shDy);
    ctx.closePath();
    ctx.fill();

    if (seg.isPerimeterWall) {
      // Classic 2003 Zoo Tycoon stone/concrete Zoo Perimeter Wall with top coping & corner pillars
      const wallH = h;
      const isLit = edge === 'n' || edge === 'w';
      ctx.fillStyle = isLit ? '#c2b59b' : '#9c8f76';
      ctx.beginPath();
      ctx.moveTo(x1, y1);
      ctx.lineTo(x2, y2);
      ctx.lineTo(x2, y2 - wallH);
      ctx.lineTo(x1, y1 - wallH);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = '#5c5240';
      ctx.lineWidth = 1.2;
      ctx.stroke();

      // Subtle masonry course line
      ctx.strokeStyle = 'rgba(72, 62, 46, 0.35)';
      ctx.lineWidth = 0.9;
      ctx.beginPath();
      ctx.moveTo(x1, y1 - wallH * 0.5);
      ctx.lineTo(x2, y2 - wallH * 0.5);
      ctx.stroke();

      // Sunlit carved stone coping cap along the wall top
      ctx.strokeStyle = '#dfd4be';
      ctx.lineWidth = 3.2;
      ctx.beginPath();
      ctx.moveTo(x1, y1 - wallH);
      ctx.lineTo(x2, y2 - wallH);
      ctx.stroke();

      // Periodic stone pillar cap at vertex
      ctx.fillStyle = '#d6c8ad';
      ctx.fillRect(x1 - 2.6, y1 - wallH - 3, 5.2, 5.2);
      ctx.strokeStyle = '#5c5240';
      ctx.lineWidth = 0.9;
      ctx.strokeRect(x1 - 2.6, y1 - wallH - 3, 5.2, 5.2);
      ctx.restore();
      return;
    }

    if (seg.fenceId === 'tank_portal') {
      ctx.fillStyle = 'rgba(62, 181, 201, 0.86)';
      ctx.beginPath();
      ctx.moveTo(x1, y1);
      ctx.lineTo(x2, y2);
      ctx.lineTo(x2, y2 - h);
      ctx.lineTo(x1, y1 - h);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = '#194559';
      ctx.lineWidth = 2.4;
      ctx.stroke();
    } else if (seg.isGate) {
      // Classic Zoo Tycoon arched blue-steel Zookeeper Gate (just like photo-2.png!)
      const mx = (x1 + x2) * 0.5;
      const my = (y1 + y2) * 0.5;
      ctx.fillStyle = 'rgba(92, 114, 136, 0.42)';
      ctx.beginPath();
      ctx.moveTo(x1, y1);
      ctx.lineTo(x2, y2);
      ctx.lineTo(x2, y2 - h);
      ctx.quadraticCurveTo(mx, my - h - 10, x1, y1 - h);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = '#364b61';
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      ctx.moveTo(x1, y1);
      ctx.lineTo(x1, y1 - h);
      ctx.quadraticCurveTo(mx, my - h - 10, x2, y2 - h);
      ctx.lineTo(x2, y2);
      ctx.stroke();
      // Vertical gate bars
      ctx.strokeStyle = '#4e6782';
      ctx.lineWidth = 1.2;
      for (const f of [0.25, 0.5, 0.75]) {
        const bx = x1 + (x2 - x1) * f;
        const by = y1 + (y2 - y1) * f;
        ctx.beginPath();
        ctx.moveTo(bx, by);
        ctx.lineTo(bx, by - h - (f === 0.5 ? 4 : 2));
        ctx.stroke();
      }
    } else if (cfg.isTankWall) {
      const isGlass = cfg.id === 'tank_plexiglass';
      this.envRenderer.drawAcrylicTankWall(
        ctx,
        x1,
        y1,
        x2,
        y2,
        h,
        isGlass,
        cfg.postColor,
        timeMs,
        isTankFront,
      );
    } else if (cfg.isElectrified) {
      const powered = seg.isPowered !== false;
      ctx.fillStyle = damaged ? 'rgba(214, 72, 60, 0.3)' : 'rgba(34, 42, 48, 0.36)';
      ctx.beginPath();
      ctx.moveTo(x1, y1);
      ctx.lineTo(x2, y2);
      ctx.lineTo(x2, y2 - h);
      ctx.lineTo(x1, y1 - h);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = cfg.postColor;
      ctx.lineWidth = 2.8;
      ctx.beginPath();
      ctx.moveTo(x1, y1);
      ctx.lineTo(x1, y1 - h);
      ctx.moveTo(x2, y2);
      ctx.lineTo(x2, y2 - h);
      ctx.stroke();
      const pulse = 0.72 + 0.28 * Math.sin(timeMs * 0.012);
      ctx.strokeStyle = powered
        ? `rgba(255, 202, 58, ${pulse.toFixed(2)})`
        : 'rgba(225, 74, 62, 0.9)';
      ctx.lineWidth = 1.9;
      for (const frac of [0.32, 0.62, 0.94]) {
        ctx.beginPath();
        ctx.moveTo(x1, y1 - h * frac);
        ctx.lineTo(x2, y2 - h * frac);
        ctx.stroke();
      }
    } else if (cfg.id === 'viewing_glass') {
      ctx.fillStyle = damaged ? 'rgba(220, 140, 130, 0.45)' : 'rgba(148, 212, 232, 0.42)';
      ctx.beginPath();
      ctx.moveTo(x1, y1);
      ctx.lineTo(x2, y2);
      ctx.lineTo(x2, y2 - h);
      ctx.lineTo(x1, y1 - h);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = '#3c4b59';
      ctx.lineWidth = 1.8;
      ctx.stroke();
    } else if (cfg.id === 'concrete_wall') {
      ctx.fillStyle = damaged ? '#9e7d78' : '#a8a69e';
      ctx.beginPath();
      ctx.moveTo(x1, y1);
      ctx.lineTo(x2, y2);
      ctx.lineTo(x2, y2 - h * 0.65);
      ctx.lineTo(x1, y1 - h * 0.65);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = '#575752';
      ctx.lineWidth = 1.5;
      ctx.stroke();
      // Iron upper picket bars
      ctx.strokeStyle = '#33383d';
      ctx.lineWidth = 1.3;
      ctx.beginPath();
      ctx.moveTo(x1, y1 - h);
      ctx.lineTo(x2, y2 - h);
      for (const f of [0, 0.25, 0.5, 0.75, 1]) {
        const bx = x1 + (x2 - x1) * f;
        const by = y1 + (y2 - y1) * f;
        ctx.moveTo(bx, by - h * 0.65);
        ctx.lineTo(bx, by - h);
      }
      ctx.stroke();
    } else if (cfg.id === 'wooden_post') {
      ctx.strokeStyle = damaged ? '#a64d3f' : '#8f6235';
      ctx.lineWidth = 2.2;
      for (const frac of [0.35, 0.76]) {
        ctx.beginPath();
        ctx.moveTo(x1, y1 - h * frac);
        ctx.lineTo(x2, y2 - h * frac);
        ctx.stroke();
      }
      ctx.strokeStyle = '#543518';
      ctx.lineWidth = 2.6;
      for (const f of [0, 0.5, 1]) {
        const bx = x1 + (x2 - x1) * f;
        const by = y1 + (y2 - y1) * f;
        ctx.beginPath();
        ctx.moveTo(bx, by);
        ctx.lineTo(bx, by - h);
        ctx.stroke();
      }
    } else {
      // Classic 2003 crisp iron/chain-link bar fence (photo-2.png style!)
      ctx.fillStyle = damaged ? 'rgba(204, 86, 74, 0.3)' : 'rgba(155, 168, 178, 0.22)';
      ctx.beginPath();
      ctx.moveTo(x1, y1);
      ctx.lineTo(x2, y2);
      ctx.lineTo(x2, y2 - h);
      ctx.lineTo(x1, y1 - h);
      ctx.closePath();
      ctx.fill();

      // Rhythmic vertical iron bars
      ctx.strokeStyle = damaged ? '#9e3a30' : '#404850';
      ctx.lineWidth = 1.15;
      for (const f of [0.16, 0.33, 0.5, 0.67, 0.84]) {
        const bx = x1 + (x2 - x1) * f;
        const by = y1 + (y2 - y1) * f;
        ctx.beginPath();
        ctx.moveTo(bx, by);
        ctx.lineTo(bx, by - h);
        ctx.stroke();
      }

      // Top, mid, and sturdy end posts
      ctx.strokeStyle = '#2d343b';
      ctx.lineWidth = 1.9;
      ctx.beginPath();
      ctx.moveTo(x1, y1);
      ctx.lineTo(x1, y1 - h);
      ctx.lineTo(x2, y2 - h);
      ctx.lineTo(x2, y2);
      ctx.moveTo(x1, y1 - h * 0.5);
      ctx.lineTo(x2, y2 - h * 0.5);
      ctx.stroke();
    }

    // 3-state visual integrity (intact / worn / broken) + electric fence spark arcs
    this.envRenderer.drawFenceIntegrityOverlay(
      ctx,
      x1,
      y1,
      x2,
      y2,
      h,
      seg,
      Boolean(cfg.isElectrified),
      timeMs,
    );
    ctx.restore();
  }

  private drawSelectionRing = (
    ctx: CanvasRenderingContext2D,
    cx: number,
    cy: number,
    radius: number,
    timeMs: number,
  ): void => {
    const pulse = 0.65 + 0.35 * Math.sin(timeMs * 0.007);
    ctx.save();
    ctx.strokeStyle = `rgba(255, 224, 102, ${pulse.toFixed(2)})`;
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.ellipse(cx, cy, radius, radius * 0.5, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  };

  private drawPendingPlacement(
    ctx: CanvasRenderingContext2D,
    map: TileMap,
    p: PendingPlacement,
    rot: MapRotation,
    timeMs: number,
    wallLevel: number,
  ): void {
    const validFill = 'rgba(116, 224, 96, 0.28)';
    const validStroke = '#9df58c';
    const badFill = 'rgba(235, 76, 62, 0.34)';
    const badStroke = '#ff8578';

    if (p.kind === 'fence_segments' && p.segments) {
      const isTank = Boolean(FENCE_CATALOG[p.itemId as FenceId]?.isTankWall);
      const pulse = 0.72 + 0.22 * Math.sin(timeMs * 0.008);
      ctx.save();
      for (const s of p.segments) {
        const t = map.getTile(s.x, s.y);
        if (!t) continue;
        const v = mapToViewTile(t.x, t.y, map.width, map.height, rot);
        const visualEdge = mapEdgeToViewEdge(s.edge, rot);

        const { a: from, b: to } = this.wallFoot(map, t, v.x, v.y, visualEdge, rot);
        const { x: x1, y: y1 } = from;
        const { x: x2, y: y2 } = to;

        const isRemove = Boolean(s.remove);
        ctx.strokeStyle = !p.valid || isRemove
          ? `rgba(255, 108, 92, ${pulse.toFixed(2)})`
          : isTank
            ? `rgba(82, 226, 255, ${pulse.toFixed(2)})`
            : `rgba(148, 250, 128, ${pulse.toFixed(2)})`;
        ctx.lineWidth = 5;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(x1, y1);
        ctx.lineTo(x2, y2);
        ctx.stroke();

        if (!isRemove) {
          ctx.globalAlpha = 0.85;
          this.drawWallPreview(
            ctx,
            map,
            t,
            visualEdge,
            rot,
            wallLevel,
            {
              fenceId: p.itemId,
              health: p.valid ? 100 : 40,
              isPowered: true,
              isTankWall: isTank,
            },
            timeMs,
          );
          ctx.globalAlpha = 1;
        }

        // Crisp endpoint post dots for clear mobile touch feedback
        ctx.fillStyle = isRemove || !p.valid ? '#ff8578' : '#fff2a6';
        ctx.beginPath();
        ctx.arc(x1, y1, 3.2, 0, Math.PI * 2);
        ctx.arc(x2, y2, 3.2, 0, Math.PI * 2);
        ctx.fill();
      }
      const lastSeg = p.segments[p.segments.length - 1];
      const lastTile = lastSeg ? map.getTile(lastSeg.x, lastSeg.y) : null;
      if (lastTile) {
        const lv = mapToViewTile(lastTile.x, lastTile.y, map.width, map.height, rot);
        const lpos = tileToWorld(lv.x, lv.y, lastTile.elevation);
        this.drawWorldPill(
          ctx,
          lpos.x,
          lpos.y - 26,
          p.valid ? (p.cost > 0 ? `-$${p.cost.toLocaleString()}` : 'Remove') : 'Blocked',
          p.valid ? (p.cost > 0 ? 'cost' : 'refund') : 'invalid',
        );
      }
      ctx.restore();
      return;
    }

    if (p.kind === 'fence_rect' && p.endCoord) {
      const minX = Math.min(p.coord.x, p.endCoord.x);
      const maxX = Math.max(p.coord.x, p.endCoord.x);
      const minY = Math.min(p.coord.y, p.endCoord.y);
      const maxY = Math.max(p.coord.y, p.endCoord.y);
      const isTank = Boolean(FENCE_CATALOG[p.itemId as FenceId]?.isTankWall);

      for (let y = minY; y <= maxY; y++) {
        for (let x = minX; x <= maxX; x++) {
          const t = map.getTile(x, y);
          if (!t) continue;
          ctx.fillStyle = p.valid
            ? isTank
              ? 'rgba(52, 178, 228, 0.34)'
              : 'rgba(116, 224, 96, 0.18)'
            : badFill;
          ctx.beginPath();
          for (const q of this.surfaceQuad(map, t, rot)) ctx.lineTo(q.x, q.y);
          ctx.closePath();
          ctx.fill();
        }
      }

      const segs = computeFenceRectSegments(minX, minY, maxX, maxY);
      ctx.save();
      ctx.globalAlpha = 0.8;
      for (const s of segs) {
        const t = map.getTile(s.x, s.y);
        if (!t) continue;
        const visualEdge = mapEdgeToViewEdge(s.edge, rot);
        this.drawWallPreview(
          ctx,
          map,
          t,
          visualEdge,
          rot,
          wallLevel,
          {
            fenceId: p.itemId,
            health: p.valid ? 100 : 40,
            isPowered: true,
            isTankWall: isTank,
          },
          timeMs,
        );
      }
      ctx.globalAlpha = 1;
      const midX = Math.floor((minX + maxX) * 0.5);
      const midY = Math.floor((minY + maxY) * 0.5);
      const midTile = map.getTile(midX, midY);
      if (midTile) {
        const mv = mapToViewTile(midX, midY, map.width, map.height, rot);
        const mpos = tileToWorld(mv.x, mv.y, midTile.elevation);
        this.drawWorldPill(
          ctx,
          mpos.x,
          mpos.y - 12,
          p.valid ? `-$${p.cost.toLocaleString()}` : 'Blocked',
          p.valid ? 'cost' : 'invalid',
        );
      }
      ctx.restore();
      return;
    }

    if (p.kind === 'fence_gate' && p.edge) {
      const tile = map.getTile(p.coord.x, p.coord.y);
      if (tile) {
        const vTile = mapToViewTile(tile.x, tile.y, map.width, map.height, rot);
        const pos = tileToWorld(vTile.x, vTile.y, tile.elevation);
        const visualEdge = mapEdgeToViewEdge(p.edge, rot);
        ctx.save();
        ctx.globalAlpha = 0.86 + 0.12 * Math.sin(timeMs * 0.01);
        this.drawWallPreview(
          ctx,
          map,
          tile,
          visualEdge,
          rot,
          wallLevel,
          {
            fenceId: p.itemId,
            health: p.valid ? 100 : 40,
            isGate: true,
            isTankWall: p.itemId === 'tank_portal',
          },
          timeMs,
        );
        this.drawWorldPill(
          ctx,
          pos.x,
          pos.y - 26,
          p.valid ? `-$${p.cost}` : 'Invalid',
          p.valid ? 'cost' : 'invalid',
        );
        ctx.restore();
      }
      return;
    }

    const tile = map.getTile(p.coord.x, p.coord.y);
    if (!tile) return;
    const vTile = mapToViewTile(tile.x, tile.y, map.width, map.height, rot);
    const pos = tileToWorld(vTile.x, vTile.y, tile.elevation + tile.tankLevel);

    ctx.fillStyle = p.valid ? validFill : badFill;
    ctx.strokeStyle = p.valid ? validStroke : badStroke;
    ctx.lineWidth = 2.2;
    const plot = p.kind === 'building' ? { ...p.coord, ...plotSize(p.itemId, p.facing ?? 0) } : { ...p.coord, w: 1, h: 1 };
    for (const c of plotTiles(plot)) {
      const t = map.getTile(c.x, c.y);
      if (!t) continue;
      ctx.beginPath();
      for (const q of this.surfaceQuad(map, t, rot)) ctx.lineTo(q.x, q.y);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    }

    ctx.save();
    ctx.globalAlpha = 0.78 + 0.14 * Math.sin(timeMs * 0.008);
    if (p.kind === 'animal') {
      const cfg = ANIMAL_CATALOG[p.itemId as keyof typeof ANIMAL_CATALOG];
      if (cfg?.hatchedFromEgg) {
        const sp = this.sprites.dinoEggSprite;
        ctx.drawImage(sp, pos.x - sp.width * 0.5, pos.y + HALF_H - sp.height + 11);
      } else {
        const sp = modelSprites.animal(p.itemId, 'walk', 'SE', -1, true);
        if (sp) modelSprites.draw(ctx, sp, pos.x, pos.y + HALF_H);
      }
    } else if (p.kind === 'scenery') {
      const model = modelSprites.sceneryItem(p.itemId as SceneryId);
      const sp = this.sprites.getScenerySprite(p.itemId as SceneryId);
      if (model) modelSprites.draw(ctx, model, pos.x, pos.y + HALF_H);
      else ctx.drawImage(sp, pos.x - sp.width * 0.5, pos.y + TILE_H - sp.height + 9);
    } else if (p.kind === 'building') {
      const facing = p.facing ?? 0;
      const sprite = modelSprites.building(p.itemId, mapEdgeToViewEdge(FACING_EDGE[facing], rot), true);
      const at = this.plotCentre(map, { ...p.coord, ...plotSize(p.itemId, facing) }, tile.elevation, rot);
      if (sprite) modelSprites.draw(ctx, sprite, at.x, at.y);
    } else if (p.kind === 'staff') {
      const sp = modelSprites.staff(p.itemId as StaffRole, 'SE', -1, true);
      if (sp) modelSprites.draw(ctx, sp, pos.x, pos.y + HALF_H);
    }
    ctx.restore();

    if (p.cost > 0 || !p.valid) {
      this.drawWorldPill(
        ctx,
        pos.x,
        pos.y - 18,
        p.valid ? `-$${p.cost.toLocaleString()}` : 'Blocked',
        p.valid ? 'cost' : 'invalid',
      );
    }
  }

  private drawEntranceGate(ctx: CanvasRenderingContext2D, pos: { x: number; y: number }): void {
    const sprite = this.sprites.entranceGateSprite;
    ctx.drawImage(sprite, pos.x - sprite.width * 0.5, pos.y - sprite.height + TILE_H + 12);
  }

  private drawToolPreview(
    ctx: CanvasRenderingContext2D,
    map: TileMap,
    state: GameState,
    coord: TileCoord,
    rot: MapRotation,
  ): void {
    const tool = state.activeTool;
    let coords: TileCoord[] = [coord];
    let fill = 'rgba(255, 232, 130, 0.24)';
    let stroke = '#ffe275';

    if (tool.kind === 'terrain' || tool.kind === 'elevation' || tool.kind === 'bulldoze') {
      coords = map.getBrushCoords(coord.x, coord.y, tool.brushSize);
    }

    if (tool.kind === 'bulldoze') {
      fill = 'rgba(230, 74, 60, 0.34)';
      stroke = '#ff7d6b';
    } else if (tool.kind === 'path') {
      const target = map.getTile(coord.x, coord.y);
      const invalid = !target || target.isLocked || TERRAIN_MAP[target.terrain].isWater;
      fill = invalid ? 'rgba(230, 74, 60, 0.38)' : 'rgba(130, 236, 152, 0.34)';
      stroke = invalid ? '#ff7d6b' : '#8bf5a0';
    } else if (tool.kind === 'pan') {
      fill = 'rgba(255, 255, 255, 0.14)';
      stroke = 'rgba(255, 245, 210, 0.62)';
    }

    for (const c of coords) {
      const tile = map.getTile(c.x, c.y);
      if (!tile) continue;
      const isTileInvalid = tile.isLocked && tool.kind !== 'pan';
      ctx.fillStyle = isTileInvalid ? 'rgba(220, 60, 60, 0.38)' : fill;
      ctx.strokeStyle = isTileInvalid ? '#ff6a6a' : stroke;
      ctx.lineWidth = 1.8;

      ctx.beginPath();
      for (const q of this.surfaceQuad(map, tile, rot)) ctx.lineTo(q.x, q.y);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    }
  }

  private drawSelectedTilePulse(
    ctx: CanvasRenderingContext2D,
    map: TileMap,
    tile: TileData,
    rot: MapRotation,
    timeMs: number,
  ): void {
    const pulse = 0.65 + 0.35 * Math.sin(timeMs * 0.006);

    ctx.save();
    ctx.strokeStyle = `rgba(255, 224, 102, ${pulse.toFixed(2)})`;
    ctx.fillStyle = `rgba(255, 224, 102, ${(pulse * 0.2).toFixed(2)})`;
    ctx.lineWidth = 2.4;

    ctx.beginPath();
    for (const q of this.surfaceQuad(map, tile, rot)) ctx.lineTo(q.x, q.y);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }

  private drawWorldPill(
    ctx: CanvasRenderingContext2D,
    wx: number,
    wy: number,
    text: string,
    tone: 'cost' | 'refund' | 'invalid',
  ): void {
    ctx.save();
    ctx.font = '800 11px system-ui, -apple-system, sans-serif';
    const textW = ctx.measureText(text).width;
    const padX = 7;
    const bw = textW + padX * 2;
    const bh = 19;
    const bx = wx - bw * 0.5;
    const by = wy - bh;

    ctx.fillStyle =
      tone === 'cost'
        ? 'rgba(20, 68, 28, 0.92)'
        : tone === 'refund'
          ? 'rgba(138, 34, 26, 0.92)'
          : 'rgba(128, 28, 24, 0.92)';
    ctx.strokeStyle =
      tone === 'cost' ? '#95f584' : tone === 'refund' ? '#ffb09e' : '#ff8c7a';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.roundRect(bx, by, bw, bh, 9);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = tone === 'cost' ? '#d4ffcb' : '#ffe3dc';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, wx, by + bh * 0.5 + 0.5);
    ctx.restore();
  }

  private drawLiveCostTooltip(
    ctx: CanvasRenderingContext2D,
    map: TileMap,
    tooltip: LiveCostTooltip,
    rot: MapRotation,
  ): void {
    const elev = map.standingHeightAt(tooltip.x, tooltip.y);
    const v = mapToViewFloat(tooltip.x, tooltip.y, map.width, map.height, rot);
    const pos = tileToWorld(v.x - 0.5, v.y - 0.5, elev);
    this.drawWorldPill(ctx, pos.x, pos.y - 16, tooltip.text, tooltip.tone);
  }

  /**
   * Classic 2003 animated floating green smiley faces (suitability improved)
   * and red frown faces (suitability dropped) rising above affected animals.
   */
  private drawFloatingFeedback(
    ctx: CanvasRenderingContext2D,
    map: TileMap,
    store: GameStore,
    rot: MapRotation,
  ): void {
    ctx.save();
    for (const fb of store.floatingFeedback) {
      const progress = Math.min(1, fb.age / Math.max(0.1, fb.duration));
      const alpha = progress < 0.7 ? 1 : 1 - (progress - 0.7) / 0.3;
      const floatY = -28 - progress * 34;

      const elev = map.standingHeightAt(fb.x, fb.y) + (map.getTile(Math.floor(fb.x), Math.floor(fb.y))?.tankLevel ?? 0) * 0.6;
      const v = mapToViewFloat(fb.x, fb.y, map.width, map.height, rot);
      const pos = tileToWorld(v.x - 0.5, v.y - 0.5, elev);
      const cx = pos.x;
      const cy = pos.y + HALF_H + floatY;
      const r = 9.5;

      ctx.globalAlpha = Math.max(0, alpha);
      // Soft drop glow
      ctx.fillStyle = 'rgba(0, 0, 0, 0.35)';
      ctx.beginPath();
      ctx.arc(cx + 1, cy + 1.5, r + 1, 0, Math.PI * 2);
      ctx.fill();

      // Face circle (classic bright green smiley vs red frown)
      ctx.fillStyle = fb.kind === 'happy' ? '#49d652' : '#eb4a3e';
      ctx.strokeStyle = fb.kind === 'happy' ? '#124a18' : '#5e110c';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // Eyes
      ctx.fillStyle = '#141a14';
      ctx.beginPath();
      ctx.arc(cx - 3.2, cy - 2.2, 1.35, 0, Math.PI * 2);
      ctx.arc(cx + 3.2, cy - 2.2, 1.35, 0, Math.PI * 2);
      ctx.fill();

      // Smile or Frown arc
      ctx.strokeStyle = '#141a14';
      ctx.lineWidth = 1.6;
      ctx.lineCap = 'round';
      ctx.beginPath();
      if (fb.kind === 'happy') {
        ctx.arc(cx, cy + 0.5, 4.4, 0.15 * Math.PI, 0.85 * Math.PI);
      } else {
        ctx.arc(cx, cy + 5.2, 4.2, 1.18 * Math.PI, 1.82 * Math.PI);
      }
      ctx.stroke();
    }
    ctx.restore();
  }

  /**
   * Consistent angled soft isometric drop shadow (sunlight from top-left -> shadow cast east-southeast).
   */
  private drawIsoDropShadow(
    ctx: CanvasRenderingContext2D,
    cx: number,
    cy: number,
    rx: number,
    ry: number,
    alpha = 0.25,
  ): void {
    ctx.save();
    ctx.fillStyle = `rgba(10, 20, 8, ${alpha.toFixed(2)})`;
    ctx.beginPath();
    ctx.ellipse(cx, cy, rx, ry, 0.22, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  /**
   * Lightweight ambient birds gliding gracefully across the zoo sky with matching ground shadows.
   */
  private drawAmbientBirds(
    ctx: CanvasRenderingContext2D,
    map: TileMap,
    rot: MapRotation,
    timeMs: number,
  ): void {
    const tSec = timeMs * 0.001;
    const spanX = map.width + 12;
    const spanY = map.height + 12;

    ctx.save();
    for (const bird of this.ambientBirds) {
      // Smooth continuous wrap in map tile space
      const rawX = ((bird.u0 * spanX + bird.du * tSec) % spanX + spanX) % spanX - 6;
      const rawY = ((bird.v0 * spanY + bird.dv * tSec) % spanY + spanY) % spanY - 6;

      // Soft edge fade near exterior map perimeter
      const edgeDist = Math.min(rawX + 3, map.width + 3 - rawX, rawY + 3, map.height + 3 - rawY);
      if (edgeDist <= 0) continue;
      const edgeAlpha = Math.min(1, edgeDist / 4);

      const v = mapToViewFloat(rawX, rawY, map.width, map.height, rot);
      const ground = tileToWorld(v.x - 0.5, v.y - 0.5, 0);

      // Wingbeat animation (gentle gliding flap)
      const flap = Math.sin(timeMs * bird.wingSpeed + bird.wingPhase);
      const wingTipY = flap * 3.8 * bird.size;
      const wingSpan = 6.5 * bird.size;

      // Ground shadow projected consistently east-southeast beneath bird
      ctx.globalAlpha = 0.16 * edgeAlpha;
      ctx.strokeStyle = '#0c180a';
      ctx.lineWidth = 2.0 * bird.size;
      ctx.lineCap = 'round';
      const shx = ground.x + 26;
      const shy = ground.y + HALF_H + 14;
      ctx.beginPath();
      ctx.moveTo(shx - wingSpan * 0.85, shy + wingTipY * 0.45);
      ctx.quadraticCurveTo(shx, shy - 1.5, shx + wingSpan * 0.85, shy + wingTipY * 0.45);
      ctx.stroke();

      // Gliding bird silhouette high in sky
      const bx = ground.x;
      const by = ground.y - bird.altitude + Math.sin(tSec * 1.1 + bird.wingPhase) * 3.5;
      ctx.globalAlpha = 0.88 * edgeAlpha;
      ctx.strokeStyle = '#2d3328';
      ctx.lineWidth = 2.1 * bird.size;
      ctx.beginPath();
      ctx.moveTo(bx - wingSpan, by + wingTipY);
      ctx.quadraticCurveTo(bx - wingSpan * 0.35, by - 2.6 * bird.size, bx, by);
      ctx.quadraticCurveTo(bx + wingSpan * 0.35, by - 2.6 * bird.size, bx + wingSpan, by + wingTipY);
      ctx.stroke();

      // Sunlit wing highlight
      ctx.strokeStyle = bird.tint;
      ctx.lineWidth = 1.2 * bird.size;
      ctx.beginPath();
      ctx.moveTo(bx - wingSpan * 0.9, by + wingTipY - 0.6);
      ctx.quadraticCurveTo(bx - wingSpan * 0.32, by - 3.1 * bird.size, bx, by - 0.5);
      ctx.quadraticCurveTo(bx + wingSpan * 0.32, by - 3.1 * bird.size, bx + wingSpan * 0.9, by + wingTipY - 0.6);
      ctx.stroke();
    }
    ctx.restore();
  }
}
