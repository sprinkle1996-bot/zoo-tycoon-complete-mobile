import { ANIMAL_CATALOG, FENCE_CATALOG, STAFF_CATALOG } from '../data/catalog';
import { TERRAIN_MAP } from '../data/terrain';
import { computeFenceRectSegments } from '../engine/ExhibitManager';
import type { GameStore } from '../engine/GameStore';
import {
  ELEV_STEP,
  getVisibleTileBounds,
  HALF_H,
  HALF_W,
  TILE_H,
  tileToWorld,
} from '../engine/IsoMath';
import type { TileMap } from '../engine/TileMap';
import type {
  AnimalEntity,
  BuildingId,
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
import type { GameState } from '../types/game';
import type { CardinalEdge, FenceSegment, TileCoord, TileData } from '../types/grid';
import { SpriteCache } from './SpriteCache';

export interface RenderStats {
  visibleTiles: number;
  totalTiles: number;
}

export class IsoRenderer {
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private sprites: SpriteCache;
  private dpr = 1;
  private viewportW = 1;
  private viewportH = 1;

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    const ctx = canvas.getContext('2d', { alpha: false });
    if (!ctx) {
      throw new Error('Could not acquire 2D canvas context');
    }
    this.ctx = ctx;
    this.sprites = new SpriteCache();
    this.resize();
  }

  getViewportSize(): { width: number; height: number } {
    return { width: this.viewportW, height: this.viewportH };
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

    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);

    const bg = ctx.createLinearGradient(0, 0, 0, vh);
    bg.addColorStop(0, state.scenario.pack === 'marineMania' ? '#174059' : '#1c3b24');
    bg.addColorStop(1, state.scenario.pack === 'marineMania' ? '#0f2b3d' : '#142a1b');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, vw, vh);

    ctx.save();
    ctx.translate(vw * 0.5, vh * 0.5);
    ctx.scale(camera.zoom, camera.zoom);
    ctx.translate(-camera.x, -camera.y);
    ctx.imageSmoothingEnabled = camera.zoom < 1.35;

    this.drawMapBaseSkirt(ctx, map);

    const bounds = getVisibleTileBounds(camera, vw, vh, map.width, map.height);
    let visibleTiles = 0;

    const exhibitMap = new Map<string, ExhibitInfo>();
    for (const ex of store.exhibits) {
      exhibitMap.set(ex.id, ex);
    }

    const sceneryMap = new Map<string, PlacedScenery[]>();
    for (const s of store.scenery) {
      const k = `${s.x},${s.y}`;
      const arr = sceneryMap.get(k) ?? [];
      arr.push(s);
      sceneryMap.set(k, arr);
    }

    const buildingMap = new Map<string, PlacedBuilding>();
    for (const b of store.buildings) {
      buildingMap.set(`${b.x},${b.y}`, b);
    }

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

    const inspectedExhibitId =
      state.inspector?.kind === 'exhibit' ? state.inspector.exhibitId : null;
    const shimmerPhase = timeMs * 0.0024;
    const entrance = map.entranceCenter;
    let entranceDrawn = false;

    for (let sum = bounds.minSum; sum <= bounds.maxSum; sum++) {
      const xFromYMin = sum - bounds.maxY;
      const xFromYMax = sum - bounds.minY;
      const xFromDiffMin = Math.floor((sum + bounds.minDiff) * 0.5);
      const xFromDiffMax = Math.ceil((sum + bounds.maxDiff) * 0.5);

      const startX = Math.max(bounds.minX, xFromYMin, xFromDiffMin);
      const endX = Math.min(bounds.maxX, xFromYMax, xFromDiffMax);

      for (let x = startX; x <= endX; x++) {
        const y = sum - x;
        const tile = map.getTile(x, y);
        if (!tile) continue;

        const pos = tileToWorld(tile.x, tile.y, tile.elevation);
        this.drawTileGround(ctx, map, tile, pos, state.showGrid, shimmerPhase, inspectedExhibitId);
        visibleTiles++;

        if (tile.edges.n) this.drawFenceEdge(ctx, pos, 'n', tile.edges.n, timeMs);
        if (tile.edges.w) this.drawFenceEdge(ctx, pos, 'w', tile.edges.w, timeMs);

        const tileKey = `${x},${y}`;

        const litters = litterMap.get(tileKey);
        if (litters) {
          for (const l of litters) this.drawLitter(ctx, pos, l);
        }

        const scList = sceneryMap.get(tileKey);
        if (scList) {
          for (const s of scList) {
            const sp = this.sprites.getScenerySprite(s.sceneryId);
            ctx.drawImage(sp, pos.x - sp.width * 0.5, pos.y + TILE_H - sp.height + 6);
          }
        }

        const bldg = buildingMap.get(tileKey);
        if (bldg) {
          const sp = this.sprites.getBuildingSprite(bldg.buildingId);
          ctx.drawImage(sp, pos.x - sp.width * 0.5, pos.y + TILE_H - sp.height + 6);
          if (state.inspector?.kind === 'building' && state.inspector.buildingId === bldg.id) {
            this.drawSelectionRing(ctx, pos.x, pos.y + HALF_H, 24, timeMs);
          }
        }

        const aList = animalMap.get(tileKey);
        if (aList) {
          for (const a of aList) {
            const ex = a.exhibitId ? exhibitMap.get(a.exhibitId) : undefined;
            const inLiveShow = Boolean(
              ex && ex.showActiveTimer > 0 && ANIMAL_CATALOG[a.speciesId]?.trainableForShows,
            );
            this.drawAnimal(
              ctx,
              a,
              tile.elevation,
              timeMs,
              state.inspector?.kind === 'animal' && state.inspector.animalId === a.id,
              inLiveShow,
            );
          }
        }

        const gList = guestMap.get(tileKey);
        if (gList) {
          for (const g of gList) {
            this.drawPerson(
              ctx,
              g.x,
              g.y,
              tile.elevation,
              g.shirtColor,
              g.hatColor,
              false,
              timeMs,
              state.inspector?.kind === 'guest' && state.inspector.guestId === g.id,
            );
          }
        }

        const stList = staffMap.get(tileKey);
        if (stList) {
          for (const st of stList) {
            const cfg = STAFF_CATALOG[st.role];
            this.drawPerson(
              ctx,
              st.x,
              st.y,
              tile.elevation,
              cfg.shirtColor,
              cfg.hatColor,
              true,
              timeMs,
              state.inspector?.kind === 'staff' && state.inspector.staffId === st.id,
            );
          }
        }

        if (y === map.height - 1 && tile.edges.s) {
          this.drawFenceEdge(ctx, pos, 's', tile.edges.s, timeMs);
        }
        if (x === map.width - 1 && tile.edges.e) {
          this.drawFenceEdge(ctx, pos, 'e', tile.edges.e, timeMs);
        }

        if (!entranceDrawn && x === entrance.x && y === entrance.y) {
          this.drawEntranceGate(ctx, tile);
          entranceDrawn = true;
        }
      }
    }

    if (state.hoveredTile && !state.pendingPlacement) {
      this.drawToolPreview(ctx, map, state, state.hoveredTile);
    }

    if (state.pendingPlacement) {
      this.drawPendingPlacement(ctx, map, state.pendingPlacement, timeMs);
    }

    if (state.inspector?.kind === 'tile') {
      const sel = map.getTile(state.inspector.coord.x, state.inspector.coord.y);
      if (sel) {
        this.drawSelectedTilePulse(ctx, sel, timeMs);
      }
    }

    ctx.restore();

    return {
      visibleTiles,
      totalTiles: map.width * map.height,
    };
  }

  private drawMapBaseSkirt(ctx: CanvasRenderingContext2D, map: TileMap): void {
    const top = tileToWorld(0, 0, 0);
    const right = tileToWorld(map.width - 1, 0, 0);
    const bottom = tileToWorld(map.width - 1, map.height - 1, 0);
    const left = tileToWorld(0, map.height - 1, 0);
    const skirtDepth = 22;

    ctx.fillStyle = '#4e3926';
    ctx.beginPath();
    ctx.moveTo(left.x - HALF_W, left.y + HALF_H);
    ctx.lineTo(bottom.x, bottom.y + TILE_H);
    ctx.lineTo(bottom.x, bottom.y + TILE_H + skirtDepth);
    ctx.lineTo(left.x - HALF_W, left.y + HALF_H + skirtDepth);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = '#382819';
    ctx.beginPath();
    ctx.moveTo(bottom.x, bottom.y + TILE_H);
    ctx.lineTo(right.x + HALF_W, right.y + HALF_H);
    ctx.lineTo(right.x + HALF_W, right.y + HALF_H + skirtDepth);
    ctx.lineTo(bottom.x, bottom.y + TILE_H + skirtDepth);
    ctx.closePath();
    ctx.fill();

    ctx.strokeStyle = 'rgba(235, 215, 170, 0.22)';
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
    showGrid: boolean,
    shimmerPhase: number,
    inspectedExhibitId: string | null,
  ): void {
    const cfg = TERRAIN_MAP[tile.terrain];

    if (tile.elevation > 0) {
      const southNeighbor = map.getTile(tile.x, tile.y + 1);
      const eastNeighbor = map.getTile(tile.x + 1, tile.y);
      const dropLeft = tile.elevation - (southNeighbor ? southNeighbor.elevation : 0);
      const dropRight = tile.elevation - (eastNeighbor ? eastNeighbor.elevation : 0);

      if (dropLeft > 0) {
        const h = dropLeft * ELEV_STEP + 2;
        ctx.fillStyle = cfg.cliffLeft;
        ctx.beginPath();
        ctx.moveTo(pos.x - HALF_W, pos.y + HALF_H);
        ctx.lineTo(pos.x, pos.y + TILE_H);
        ctx.lineTo(pos.x, pos.y + TILE_H + h);
        ctx.lineTo(pos.x - HALF_W, pos.y + HALF_H + h);
        ctx.closePath();
        ctx.fill();
      }
      if (dropRight > 0) {
        const h = dropRight * ELEV_STEP + 2;
        ctx.fillStyle = cfg.cliffRight;
        ctx.beginPath();
        ctx.moveTo(pos.x, pos.y + TILE_H);
        ctx.lineTo(pos.x + HALF_W, pos.y + HALF_H);
        ctx.lineTo(pos.x + HALF_W, pos.y + HALF_H + h);
        ctx.lineTo(pos.x, pos.y + TILE_H + h);
        ctx.closePath();
        ctx.fill();
      }
    }

    const terrainSprite = this.sprites.getTerrainSprite(tile.terrain, tile.variant);
    ctx.drawImage(terrainSprite, pos.x - HALF_W, pos.y);

    // Deeper ocean shading for deep Marine Mania tanks (depth 4..6)
    if (cfg.isWater && tile.waterDepth >= 4) {
      const deepAlpha = Math.min(0.32, (tile.waterDepth - 3) * 0.11);
      ctx.fillStyle = `rgba(6, 36, 62, ${deepAlpha.toFixed(2)})`;
      ctx.beginPath();
      ctx.moveTo(pos.x, pos.y);
      ctx.lineTo(pos.x + HALF_W, pos.y + HALF_H);
      ctx.lineTo(pos.x, pos.y + TILE_H);
      ctx.lineTo(pos.x - HALF_W, pos.y + HALF_H);
      ctx.closePath();
      ctx.fill();
    }

    if (cfg.isWater) {
      const wave = Math.sin(shimmerPhase + tile.x * 0.7 + tile.y * 0.9);
      if (wave > 0.45) {
        ctx.fillStyle = 'rgba(255, 255, 255, 0.36)';
        ctx.fillRect(pos.x - 6 + wave * 4, pos.y + HALF_H - 1, 9, 1.5);
      }
    }

    if (tile.path) {
      const pathSprite = this.sprites.getPathSprite(tile.path);
      ctx.drawImage(pathSprite, pos.x - HALF_W, pos.y);
    }

    if (inspectedExhibitId && tile.exhibitId === inspectedExhibitId) {
      ctx.fillStyle = 'rgba(255, 224, 102, 0.16)';
      ctx.beginPath();
      ctx.moveTo(pos.x, pos.y);
      ctx.lineTo(pos.x + HALF_W, pos.y + HALF_H);
      ctx.lineTo(pos.x, pos.y + TILE_H);
      ctx.lineTo(pos.x - HALF_W, pos.y + HALF_H);
      ctx.closePath();
      ctx.fill();
    }

    if (showGrid) {
      ctx.strokeStyle = 'rgba(20, 35, 22, 0.24)';
      ctx.lineWidth = 0.8;
      ctx.beginPath();
      ctx.moveTo(pos.x, pos.y);
      ctx.lineTo(pos.x + HALF_W, pos.y + HALF_H);
      ctx.lineTo(pos.x, pos.y + TILE_H);
      ctx.lineTo(pos.x - HALF_W, pos.y + HALF_H);
      ctx.closePath();
      ctx.stroke();
    }
  }

  private drawFenceEdge(
    ctx: CanvasRenderingContext2D,
    pos: { x: number; y: number },
    edge: CardinalEdge,
    seg: FenceSegment,
    timeMs: number,
  ): void {
    const cfg = FENCE_CATALOG[seg.fenceId as FenceId] ?? FENCE_CATALOG.low_chainlink;
    let x1 = pos.x;
    let y1 = pos.y;
    let x2 = pos.x;
    let y2 = pos.y;

    if (edge === 'n') {
      x1 = pos.x;
      y1 = pos.y;
      x2 = pos.x + HALF_W;
      y2 = pos.y + HALF_H;
    } else if (edge === 'e') {
      x1 = pos.x + HALF_W;
      y1 = pos.y + HALF_H;
      x2 = pos.x;
      y2 = pos.y + TILE_H;
    } else if (edge === 's') {
      x1 = pos.x;
      y1 = pos.y + TILE_H;
      x2 = pos.x - HALF_W;
      y2 = pos.y + HALF_H;
    } else {
      x1 = pos.x - HALF_W;
      y1 = pos.y + HALF_H;
      x2 = pos.x;
      y2 = pos.y;
    }

    const h = cfg.heightPx;
    const damaged = seg.health < 70;

    ctx.save();
    if (seg.fenceId === 'tank_portal') {
      // Aqua Marine Mania Tank Portal / Sea Lion Ramp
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
      ctx.fillStyle = 'rgba(201, 147, 59, 0.85)';
      ctx.beginPath();
      ctx.moveTo(x1, y1);
      ctx.lineTo(x2, y2);
      ctx.lineTo(x2, y2 - h);
      ctx.lineTo(x1, y1 - h);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = '#4c3217';
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.moveTo(x1, y1);
      ctx.lineTo(x1, y1 - h - 3);
      ctx.lineTo(x2, y2 - h - 3);
      ctx.lineTo(x2, y2);
      ctx.stroke();
    } else if (cfg.isTankWall) {
      const isGlass = cfg.id === 'tank_plexiglass';
      ctx.fillStyle = isGlass ? 'rgba(94, 200, 235, 0.56)' : 'rgba(136, 156, 168, 0.94)';
      ctx.beginPath();
      ctx.moveTo(x1, y1);
      ctx.lineTo(x2, y2);
      ctx.lineTo(x2, y2 - h);
      ctx.lineTo(x1, y1 - h);
      ctx.closePath();
      ctx.fill();
      // Waterline reflection band on plexiglass tank walls
      if (isGlass) {
        ctx.strokeStyle = 'rgba(230, 252, 255, 0.72)';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(x1, y1 - h * 0.78);
        ctx.lineTo(x2, y2 - h * 0.78);
        ctx.stroke();
      }
      ctx.strokeStyle = cfg.postColor;
      ctx.lineWidth = 2.2;
      ctx.stroke();
    } else if (cfg.isElectrified) {
      const powered = seg.isPowered !== false;
      ctx.fillStyle = damaged ? 'rgba(214, 72, 60, 0.3)' : 'rgba(42, 50, 58, 0.34)';
      ctx.beginPath();
      ctx.moveTo(x1, y1);
      ctx.lineTo(x2, y2);
      ctx.lineTo(x2, y2 - h);
      ctx.lineTo(x1, y1 - h);
      ctx.closePath();
      ctx.fill();

      // Heavy steel stanchions
      ctx.strokeStyle = cfg.postColor;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(x1, y1);
      ctx.lineTo(x1, y1 - h);
      ctx.moveTo(x2, y2);
      ctx.lineTo(x2, y2 - h);
      ctx.stroke();

      // Electrified high-voltage horizontal cables
      const pulse = 0.7 + 0.3 * Math.sin(timeMs * 0.012);
      ctx.strokeStyle = powered
        ? `rgba(255, 202, 58, ${pulse.toFixed(2)})`
        : 'rgba(225, 74, 62, 0.9)';
      ctx.lineWidth = 1.9;
      for (const frac of [0.35, 0.65, 0.94]) {
        ctx.beginPath();
        ctx.moveTo(x1, y1 - h * frac);
        ctx.lineTo(x2, y2 - h * frac);
        ctx.stroke();
      }
    } else if (cfg.id === 'viewing_glass') {
      ctx.fillStyle = damaged ? 'rgba(220, 140, 130, 0.45)' : 'rgba(136, 212, 235, 0.48)';
      ctx.beginPath();
      ctx.moveTo(x1, y1);
      ctx.lineTo(x2, y2);
      ctx.lineTo(x2, y2 - h);
      ctx.lineTo(x1, y1 - h);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = cfg.postColor;
      ctx.lineWidth = 1.6;
      ctx.stroke();
    } else if (cfg.id === 'concrete_wall') {
      ctx.fillStyle = damaged ? '#9e7d78' : cfg.color;
      ctx.beginPath();
      ctx.moveTo(x1, y1);
      ctx.lineTo(x2, y2);
      ctx.lineTo(x2, y2 - h * 0.72);
      ctx.lineTo(x1, y1 - h * 0.72);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = cfg.postColor;
      ctx.lineWidth = 1.6;
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(x1, y1 - h);
      ctx.lineTo(x2, y2 - h);
      ctx.moveTo(x1, y1 - h * 0.72);
      ctx.lineTo(x1, y1 - h);
      ctx.moveTo(x2, y2 - h * 0.72);
      ctx.lineTo(x2, y2 - h);
      ctx.stroke();
    } else if (cfg.id === 'wooden_post') {
      ctx.strokeStyle = damaged ? '#a64d3f' : cfg.color;
      ctx.lineWidth = 2.2;
      for (const frac of [0.38, 0.78]) {
        ctx.beginPath();
        ctx.moveTo(x1, y1 - h * frac);
        ctx.lineTo(x2, y2 - h * frac);
        ctx.stroke();
      }
      ctx.strokeStyle = cfg.postColor;
      ctx.lineWidth = 2.8;
      ctx.beginPath();
      ctx.moveTo(x1, y1);
      ctx.lineTo(x1, y1 - h);
      ctx.moveTo(x2, y2);
      ctx.lineTo(x2, y2 - h);
      ctx.stroke();
    } else {
      ctx.fillStyle = damaged ? 'rgba(204, 86, 74, 0.32)' : 'rgba(190, 204, 218, 0.34)';
      ctx.beginPath();
      ctx.moveTo(x1, y1);
      ctx.lineTo(x2, y2);
      ctx.lineTo(x2, y2 - h);
      ctx.lineTo(x1, y1 - h);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = cfg.postColor;
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(x1, y1);
      ctx.lineTo(x1, y1 - h);
      ctx.lineTo(x2, y2 - h);
      ctx.lineTo(x2, y2);
      ctx.stroke();
    }
    ctx.restore();
  }

  private drawAnimal(
    ctx: CanvasRenderingContext2D,
    animal: AnimalEntity,
    elevation: number,
    timeMs: number,
    isSelected: boolean,
    inLiveShow: boolean,
  ): void {
    const pos = tileToWorld(animal.x - 0.5, animal.y - 0.5, elevation);

    if (isSelected) {
      this.drawSelectionRing(ctx, pos.x, pos.y + HALF_H, 18, timeMs);
    }

    if (animal.isEgg) {
      const eggSp = this.sprites.dinoEggSprite;
      ctx.drawImage(eggSp, pos.x - eggSp.width * 0.5, pos.y + HALF_H - eggSp.height + 10);
      // Incubation progress bar
      ctx.fillStyle = 'rgba(20, 32, 22, 0.78)';
      ctx.fillRect(pos.x - 14, pos.y - 12, 28, 5);
      ctx.fillStyle = '#f5c344';
      ctx.fillRect(pos.x - 13, pos.y - 11, (26 * animal.eggProgress) / 100, 3);
      return;
    }

    const sprite = this.sprites.getAnimalSprite(animal.speciesId);
    const scale = animal.isBaby ? 0.68 : 1.0;
    const leap = inLiveShow ? Math.abs(Math.sin(timeMs * 0.009 + animal.x)) * 18 : 0;
    const bob = inLiveShow ? -leap : Math.sin(timeMs * 0.006 + animal.x * 2) * 1.1;

    ctx.save();
    ctx.translate(pos.x, pos.y + HALF_H + bob);
    if (animal.facingLeft) {
      ctx.scale(-scale, scale);
    } else {
      ctx.scale(scale, scale);
    }
    ctx.drawImage(sprite, -sprite.width * 0.5, -sprite.height + 11);
    ctx.restore();

    if (inLiveShow && leap > 6) {
      ctx.strokeStyle = 'rgba(235, 252, 255, 0.85)';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.arc(pos.x, pos.y + HALF_H, 14, Math.PI, 0);
      ctx.stroke();
    }

    if (animal.isEscaped || animal.isSick || animal.happiness < 45) {
      const badgeColor = animal.isEscaped ? '#d93829' : animal.isSick ? '#e08b22' : '#d6a42b';
      ctx.fillStyle = badgeColor;
      ctx.beginPath();
      ctx.arc(pos.x, pos.y - 16, 7.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#fff';
      ctx.lineWidth = 1.5;
      ctx.stroke();
      ctx.fillStyle = '#fff';
      ctx.font = '800 10px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(animal.isEscaped ? '!' : animal.isSick ? '+' : '!', pos.x, pos.y - 15.5);
    }
  }

  private drawPerson(
    ctx: CanvasRenderingContext2D,
    gx: number,
    gy: number,
    elevation: number,
    shirtColor: string,
    hatColor: string,
    isStaff: boolean,
    timeMs: number,
    isSelected: boolean,
  ): void {
    const pos = tileToWorld(gx - 0.5, gy - 0.5, elevation);
    const walkBob = Math.abs(Math.sin(timeMs * 0.011 + gx * 3 + gy)) * 1.8;
    const cx = pos.x;
    const cy = pos.y + HALF_H - walkBob;

    if (isSelected) {
      this.drawSelectionRing(ctx, pos.x, pos.y + HALF_H, 12, timeMs);
    }

    ctx.fillStyle = 'rgba(16, 26, 16, 0.28)';
    ctx.beginPath();
    ctx.ellipse(cx, pos.y + HALF_H + 1, 5.5, 2.8, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = shirtColor;
    ctx.beginPath();
    ctx.roundRect(cx - 4, cy - 13, 8, 10, 3);
    ctx.fill();

    ctx.fillStyle = '#f2caa0';
    ctx.beginPath();
    ctx.arc(cx, cy - 16, 3.6, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = hatColor;
    if (isStaff) {
      ctx.fillRect(cx - 5.5, cy - 19, 11, 2);
      ctx.fillRect(cx - 3.5, cy - 21.5, 7, 3);
    } else {
      ctx.beginPath();
      ctx.arc(cx, cy - 17.5, 3.5, Math.PI, 0);
      ctx.fill();
    }
  }

  private drawLitter(
    ctx: CanvasRenderingContext2D,
    pos: { x: number; y: number },
    l: LitterItem,
  ): void {
    const cx = pos.x + 6;
    const cy = pos.y + HALF_H + 3;
    if (l.isAnimalWaste) {
      ctx.fillStyle = '#5c3c1e';
      ctx.beginPath();
      ctx.ellipse(cx, cy, 4.5, 2.5, 0, 0, Math.PI * 2);
      ctx.fill();
    } else {
      ctx.fillStyle = '#f0ebe1';
      ctx.fillRect(cx - 3, cy - 2, 5, 3.5);
      ctx.fillStyle = '#d45143';
      ctx.fillRect(cx - 1, cy - 1.5, 2, 2);
    }
  }

  private drawSelectionRing(
    ctx: CanvasRenderingContext2D,
    cx: number,
    cy: number,
    radius: number,
    timeMs: number,
  ): void {
    const pulse = 0.65 + 0.35 * Math.sin(timeMs * 0.007);
    ctx.save();
    ctx.strokeStyle = `rgba(255, 224, 102, ${pulse.toFixed(2)})`;
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.ellipse(cx, cy, radius, radius * 0.5, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  private drawPendingPlacement(
    ctx: CanvasRenderingContext2D,
    map: TileMap,
    p: PendingPlacement,
    timeMs: number,
  ): void {
    const validFill = 'rgba(92, 232, 126, 0.28)';
    const validStroke = '#88f7a3';
    const badFill = 'rgba(235, 76, 62, 0.34)';
    const badStroke = '#ff8578';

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
          const pos = tileToWorld(x, y, t.elevation);
          ctx.fillStyle = p.valid
            ? isTank
              ? 'rgba(52, 178, 228, 0.34)'
              : 'rgba(92, 232, 126, 0.18)'
            : badFill;
          ctx.beginPath();
          ctx.moveTo(pos.x, pos.y);
          ctx.lineTo(pos.x + HALF_W, pos.y + HALF_H);
          ctx.lineTo(pos.x, pos.y + TILE_H);
          ctx.lineTo(pos.x - HALF_W, pos.y + HALF_H);
          ctx.closePath();
          ctx.fill();
        }
      }

      const segs = computeFenceRectSegments(minX, minY, maxX, maxY);
      ctx.save();
      ctx.globalAlpha = 0.78;
      for (const s of segs) {
        const t = map.getTile(s.x, s.y);
        if (!t) continue;
        const pos = tileToWorld(t.x, t.y, t.elevation);
        this.drawFenceEdge(
          ctx,
          pos,
          s.edge,
          {
            fenceId: p.itemId,
            health: p.valid ? 100 : 40,
            isPowered: true,
            isTankWall: isTank,
          },
          timeMs,
        );
      }
      ctx.restore();
      return;
    }

    const tile = map.getTile(p.coord.x, p.coord.y);
    if (!tile) return;
    const pos = tileToWorld(tile.x, tile.y, tile.elevation);

    ctx.fillStyle = p.valid ? validFill : badFill;
    ctx.strokeStyle = p.valid ? validStroke : badStroke;
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.moveTo(pos.x, pos.y + 0.5);
    ctx.lineTo(pos.x + HALF_W - 0.5, pos.y + HALF_H);
    ctx.lineTo(pos.x, pos.y + TILE_H - 0.5);
    ctx.lineTo(pos.x - HALF_W + 0.5, pos.y + HALF_H);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    ctx.save();
    ctx.globalAlpha = 0.75 + 0.15 * Math.sin(timeMs * 0.008);
    if (p.kind === 'animal') {
      const cfg = ANIMAL_CATALOG[p.itemId as keyof typeof ANIMAL_CATALOG];
      const sp = cfg?.hatchedFromEgg
        ? this.sprites.dinoEggSprite
        : this.sprites.getAnimalSprite(p.itemId);
      ctx.drawImage(sp, pos.x - sp.width * 0.5, pos.y + HALF_H - sp.height + 11);
    } else if (p.kind === 'scenery') {
      const sp = this.sprites.getScenerySprite(p.itemId as SceneryId);
      ctx.drawImage(sp, pos.x - sp.width * 0.5, pos.y + TILE_H - sp.height + 6);
    } else if (p.kind === 'building') {
      const sp = this.sprites.getBuildingSprite(p.itemId as BuildingId);
      ctx.drawImage(sp, pos.x - sp.width * 0.5, pos.y + TILE_H - sp.height + 6);
    } else if (p.kind === 'staff') {
      const cfg = STAFF_CATALOG[p.itemId as StaffRole];
      this.drawPerson(
        ctx,
        p.coord.x + 0.5,
        p.coord.y + 0.5,
        tile.elevation,
        cfg.shirtColor,
        cfg.hatColor,
        true,
        timeMs,
        false,
      );
    }
    ctx.restore();
  }

  private drawEntranceGate(ctx: CanvasRenderingContext2D, centerTile: TileData): void {
    const pos = tileToWorld(centerTile.x, centerTile.y, centerTile.elevation);
    const sprite = this.sprites.entranceGateSprite;
    ctx.drawImage(sprite, pos.x - sprite.width * 0.5, pos.y - sprite.height + TILE_H + 10);
  }

  private drawToolPreview(
    ctx: CanvasRenderingContext2D,
    map: TileMap,
    state: GameState,
    coord: TileCoord,
  ): void {
    const tool = state.activeTool;
    let coords: TileCoord[] = [coord];
    let fill = 'rgba(255, 232, 130, 0.28)';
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
      stroke = 'rgba(255, 245, 210, 0.65)';
    }

    for (const c of coords) {
      const tile = map.getTile(c.x, c.y);
      if (!tile) continue;
      const pos = tileToWorld(tile.x, tile.y, tile.elevation);
      const isTileInvalid = tile.isLocked && tool.kind !== 'pan';
      ctx.fillStyle = isTileInvalid ? 'rgba(220, 60, 60, 0.38)' : fill;
      ctx.strokeStyle = isTileInvalid ? '#ff6a6a' : stroke;
      ctx.lineWidth = 1.8;

      ctx.beginPath();
      ctx.moveTo(pos.x, pos.y + 0.5);
      ctx.lineTo(pos.x + HALF_W - 0.5, pos.y + HALF_H);
      ctx.lineTo(pos.x, pos.y + TILE_H - 0.5);
      ctx.lineTo(pos.x - HALF_W + 0.5, pos.y + HALF_H);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    }
  }

  private drawSelectedTilePulse(
    ctx: CanvasRenderingContext2D,
    tile: TileData,
    timeMs: number,
  ): void {
    const pos = tileToWorld(tile.x, tile.y, tile.elevation);
    const pulse = 0.65 + 0.35 * Math.sin(timeMs * 0.006);

    ctx.save();
    ctx.strokeStyle = `rgba(255, 224, 102, ${pulse.toFixed(2)})`;
    ctx.fillStyle = `rgba(255, 224, 102, ${(pulse * 0.2).toFixed(2)})`;
    ctx.lineWidth = 2.4;

    ctx.beginPath();
    ctx.moveTo(pos.x, pos.y + 1);
    ctx.lineTo(pos.x + HALF_W - 1, pos.y + HALF_H);
    ctx.lineTo(pos.x, pos.y + TILE_H - 1);
    ctx.lineTo(pos.x - HALF_W + 1, pos.y + HALF_H);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }
}
