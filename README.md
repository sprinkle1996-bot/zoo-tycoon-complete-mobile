# Zoo Tycoon: Complete Collection (2003) — Mobile Browser Clone

A faithful, 100% browser-based clone of *Zoo Tycoon: Complete Collection* (2003) built for **mobile web browsers (iOS Safari and Android Chrome)** with zero backend dependencies and full offline Progressive Web App (PWA) support.

## Features
- **Isometric Engine & Mobile Touch Controls:** 2D HTML5 Canvas isometric tile renderer with sloped hills and cliffs, DPR scaling (`<= 2`), strict viewport culling, unified Pointer Events (1-finger pan/paint, 2-finger pinch-zoom), `100dvh` safe-area HUD, and `>= 44×44px` tap targets across portrait and landscape orientations.
- **Base Game:** All 12 classic terrains, 4 path styles, 5 land fence types + Zookeeper Gates, flood-fill Exhibit boundary detection, real-time Suitability Engine + Advisor tips, 6 Base Game animals (*African Lion, Thomson's Gazelle, African Elephant, Bengal Tiger, Polar Bear, Giant Panda*), Zookeepers, Maintenance Workers, Tour Guides, guest economy, and the **Small Zoo** scenario.
- **Dinosaur Digs Expansion:** Electrified fences with power-failure/escape risk, prehistoric flora & rocks, Egg Incubator Station, Dino Scientists with live egg hatching, 4 prehistoric species (*Tyrannosaurus rex, Triceratops, Velociraptor, Woolly Mammoth*), and the **Small Dinosaur Zoo** scenario.
- **Marine Mania Expansion:** Modular all-glass Salt Water Tanks (Plexiglass or steel-framed Armored Glass), a ladder and dock that scuba-diving specialists use, selectable tank height (`1–12`, which is also the water depth and can be changed later), Water Filters, Buoys, Coral Reefs, 51 tank items from sea fans to a pirate wreck and a lost city, Show Hoops, Marine Show Grandstands, Marine Specialists, and ten live shows (shark feeding, diving bell, cage dive, dolphin acrobatics, glowing jellies and more, see `src/world/marineShows.ts`) that play by themselves or from the tank's panel, 4 marine species (*Bottlenose Dolphin, Orca, Great White Shark, California Sea Lion*), and the **Beach Resort Zoo** scenario.
- **Sandbox, Persistence & PWA:** Custom Freeform Sandbox setup (map size, biome theme, unlimited funds toggle), iOS-safe procedural Web Audio retro SFX, `localStorage` save/autosave + portable `.json` export/import, and Add-to-Home-Screen offline PWA support.

## Retro Overhaul
- **Timber & brass interface:** square bevelled controls, a calendar with months remaining, three play speeds, and view tools that fold away. Styles live in `src/styles/retro.css`, loaded last; remove that import to get the previous skin back.
- **Six more scenarios** (nine in total) that unlock as you complete others, defined in `src/data/scenarios.ts`.
- **Guests come in families**, have names, find real routes along paths, and go home when their money runs out.
- **Finance history:** income, running costs and bank balance for the last 12 months.
- **Park atmosphere:** wildflowers, lawn variation, cloud shadows and a light seasonal tint (`src/render/ParkAtmosphere.ts`), plus generated music, birdsong, crowd noise and animal calls.
- Winning a scenario no longer stops time: choose **Keep Playing**.

- **Pre-rendered 3D sprites:** all 268 species, guests, staff, trees and rocks are small 3D models (`src/render/animalModels.ts`, `personModels.ts`, `sceneryModels.ts`) rendered to shaded sprites in the browser by `src/render/model3d.ts`, with four facings, walk cycles, grazing and sleeping poses.
- **Fifteen maps:** hills, canyon, islands, jungle river, marsh, lake, mountains, volcano, fjord and more, at 40 to 250 tiles a side (`src/world/mapLayouts.ts`). The menus show a picture of each. Boardwalk is the path that can cross water.
- **Sixteen scenarios** in `src/data/scenarios.ts`.
- **Buildings and decorations:** food, shops, attractions and gardens from 1×1 to 3×3 tiles, modelled in `src/render/buildingModels.ts` and seen from all four sides. They face the nearest path unless turned. Some need research first. Prices and effects are in `src/data/base/amenities.ts`.
- **Exhibit items at full size:** trees, rocks, shelters and toys are to scale with the animals and stand on 1×1 to 3×3 tiles (`footprint` in the scenery data). Shelters, toys and care items can be turned, moved and sold after placing. Animals walk round them and go inside shelters to sleep. Items in older saves grow to full size where there is room.
- **Items by biome:** every plant, rock, shelter, toy and care item belongs to one or more of eleven biomes (`src/data/biomes.ts`), and the Exhibits menu can show everything for one of them. The biome sets are in `src/data/base/biomeScenery.ts`, modelled in `src/render/biomeModels.ts`, with pieces up to 4×3 tiles. Furnishing an exhibit picks from its animals' own biome.
- **Size:** new zoos start at 40×40 up to 250×250 tiles, and Build › Land adds land to an existing one until it reaches that size. Saves pack repeated tiles (`src/world/tilePack.ts`).
- **Funds:** in free play, the Finances page can add money or make it unlimited while the zoo is running.
- **Getting about:** staff find their way round fences and only enter an exhibit by its gate; guides never go in (`src/world/walkways.ts`). Guests choose exhibits to visit, and guides take groups on tours deeper into the zoo.
- **More animals:** 148 species beyond the original roster, one line each in `src/data/animals/wildlife.ts`: land animals, birds, dinosaurs and other prehistoric life, and sea life. Their models are in `src/render/animalModels.ts`, `flyerModels.ts` and `oddModels.ts`. The first animal to move into an empty tank decides whether it holds fresh or salt water.
- **Aviaries:** two kinds of see-through wall that bring a domed roof once they close (`src/world/aviary.ts`, `src/render/AviaryArt.ts`). Birds and pterosaurs live only in these, fly about, and land on perches, nests and ledges (`src/world/flight.ts`).
- **Monorail:** place two or more stations, and the track finds its own way between them (`src/world/monorail.ts`, `src/render/RailArt.ts`). Guests take the train when it is quicker than walking.
- **Breeding:** mates, litter sizes, chances and rests between litters per species follow the 2001 game, scaled to this game's calendar (`src/world/breeding.ts`, `src/data/breeding.ts`). Eggs need staff to look after them.
- **Running an exhibit:** five goals worth a star each, diet, play programme, breeding and keeper talks, care items with their own effects (`src/world/exhibitCare.ts`), and one-tap furnishing for a species or habitat (`src/world/landscaper.ts`).
- **Smooth menus and turning:** sprites and menu pictures are drawn in a background worker (`src/render/spriteWorker.ts`), menus change in place (`src/ui/morph.ts`), and level ground is kept as ready-made sheets that can be laid at any angle, so the map turns with everything on it upright (`src/render/GroundCache.ts`).
- **Undo** takes back the last 12 building steps, unless animals would lose their home.
- **Hills and cliffs:** every tile stores its four corner heights (−4 to 12). Raise Hill and Dig Valley form slopes by themselves; Raise Cliff and Dig Pit move a block with sheer sides. Animals and guests stop at cliffs, and fences, paths and shadows follow the land (`src/engine/TileMap.ts`, `src/render/terrainShape.ts`).
- **Enclosure heights:** fences come in Low, Standard, Tall and Extra tall, tanks in 1 to 6 (`src/world/enclosureHeights.ts`).
- **Escapes** take real neglect: an animal has to stay unhappy, or sit behind a far too weak fence, for about a month and a half. The player is warned part-way, only that animal gets out, and staff bring it back (`updateRestlessness` in `src/engine/Simulation.ts`).
- **Older saves** load as before; their stepped ground is smoothed into slopes.
- **Seamless ground:** terrain texture continues from tile to tile (`src/render/groundTexture.ts`).
- **Made for thumbs:** a next-step guide, pens that avoid paths and shops, animals and staff lined up for a single confirm, and larger buttons. Plants, rocks, shelters, toys and care items go down with one tap. Tap a fence to check it against the animals behind it, upgrade it, raise it or repair it, or move it out to make the enclosure bigger.

The scenarios, artwork, interface and music added here are original to this project.

## Quick Start

```bash
npm install
npm run dev:host   # Run locally and test directly on your phone over Wi-Fi
```

## Static Production Build

Configured with `base: './'` for zero-backend deployment to GitHub Pages, Netlify, or Cloudflare Pages:

```bash
npm run build
# Deploy the compiled dist/ folder to any static host
```
