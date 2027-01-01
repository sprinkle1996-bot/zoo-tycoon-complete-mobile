# Zoo Tycoon: Complete Collection — Mobile Browser Edition

A zoo-building game for phones, inspired by *Zoo Tycoon: Complete Collection* (2003). It runs in the browser, needs no server, and works offline once it is on your Home Screen.

**Play it: https://sprinkle1996-bot.github.io/zoo-tycoon-complete-mobile/**

On iPhone, open the link in Safari, then Share › Add to Home Screen. On Android, open it in Chrome, then the menu › Add to Home screen.

This is an unofficial fan project. It is not made or endorsed by Microsoft, which owns the Zoo Tycoon name. The artwork, scenarios, interface, sounds and music here are original to this project.

## What's in the game

| | |
|---|---|
| Species | 268: 132 in the base game, 80 from prehistory, 56 from the sea |
| Ground types | 31 |
| Path types | 29 |
| Fences and walls | 6 fences, 2 electrified fences, 2 aviary walls, 2 kinds of glass tank |
| Exhibit items | 196 plants, rocks, shelters, toys, care items and tank items |
| Buildings and decorations | 49 |
| Scenarios | 16, plus free play |
| Maps | 15, from 40×40 to 250×250 tiles |

### Land, ground and paths
- **Ground** comes in six groups: grass, soil and rock, forest floor, snow and ice, water, and paving. Animals' needs are written in the classic kinds, and each newer ground counts as one of them: a flower meadow is grass to a zebra, and red outback sand is sand. The menu says which ("Like Grass").
- **Paths** come as paved, natural, fun and bridges. They differ in looks and price. Bridges (Boardwalk, Bamboo Walk, Steel Walkway and Stone Causeway) are the ones that can cross water.
- **Hills and cliffs:** raise and dig smooth slopes, or move blocks with sheer sides. Paths, fences and shadows follow the land, and animals and guests stop at cliffs.
- **More land:** Build › Land adds to a zoo you already have, up to 250×250 tiles.

### Animals and exhibits
- **Fences** have four heights. Tap one to upgrade, raise or repair it, or to move it out and make the exhibit bigger.
- **Tanks** are all glass, 1 to 12 levels high, and can be made taller later. The first animal in an empty tank decides between fresh and salt water. Specialists climb a ladder to a small dock and dive in with scuba gear.
- **Aviaries** are see-through and get a domed roof once the walls close. Flying birds and pterosaurs live in them, fly about, and land on perches, nests and ledges.
- **Items by biome:** everything you can put in an exhibit is sorted into eleven biomes, at a size that suits the animals. Shelters, toys and care items can be turned.
- **One-tap furnishing** lays ground, plants and rocks for a species or a habitat.
- **Exhibit goals** are worth a star each, alongside diet, play, breeding and keeper talks.
- **Ten marine shows**, such as shark feeding, a diving bell, a cage dive, acrobatics and glowing jellies.
- **Breeding** follows the chances, litter sizes and rests of the 2001 game, fitted to this game's calendar. Many prehistoric animals hatch from eggs.
- **Selling to other zoos:** when a herd outgrows its exhibit, the exhibit's Animals page shows which zoo is buying that month, what it pays, and who can best be spared. Offers change monthly.
- **Escapes** take long neglect, and you are warned first.

### Running the zoo
- **Guests** come in families, pick exhibits to visit, and go home when their money runs out.
- **Five kinds of staff:** zookeepers, maintenance workers, tour guides, dinosaur scientists and marine specialists. Only those who look after animals go into exhibits, and they use the gate. Guides lead groups deeper into the zoo.
- **Monorail:** glass-roofed stations with an escalator, and guests who plan their day around the train. Place two or more; each new station gets a path to its door and joins the line. The track finds its own way, or you build it yourself: tap from station to station, tap the line to join it, and raise, lower or remove any part. It never goes through an enclosure.
- **Research and conservation:** 12 projects that unlock items, buildings and animals.
- **Finances:** twelve months of income, costs and bank balance. In free play you can add money or make it unlimited at any time.
- **Undo** takes back the last 12 building steps, unless animals would lose their home.
- **Saves** stay on your device, with autosave and a file you can export and import. Zoos from older versions still load.
- **Things that move:** volcanoes smoke, glow and erupt. Lava cracks pulse, hot springs steam, waterfalls and fountains run, wind pumps turn and flags wave.

### Made for phones
- **Shared homes:** animals that live peacefully together in the wild can share an exhibit, tank or aviary, each with a patch of its own ground. Every animal has a Friends page, every exhibit suggests good neighbours, the map marks homes as you place an animal, and the game warns before a bad match. Who suits whom, and why, is in `src/world/neighbours.ts`.
- **Soundtrack:** eight original pieces that follow what you look at: savanna, rainforest, ice, tanks, dinosaurs and the everyday zoo. The pause menu has the volume and the full list. After changing the score, run `python3 music/compose.py` (numpy, scipy, ffmpeg) and rename `MUSIC_CACHE` in `public/sw.js`.
- **Search all menus** from the magnifying glass in any build menu. It finds animals, items, ground, paths, staff and buildings by name or kind, copes with small spelling mistakes, and knows everyday words such as toilet, big cat or tree.
- Drag to move, pinch to zoom, and turn the map smoothly to any of four sides.
- Plants, rocks and toys go down with one tap. Bigger jobs show a preview to confirm.
- The layout follows the screen, including foldables that open and close mid-game.

## Run it yourself

You need Node.js 22 or later.

```bash
npm install
npm run dev:host   # open the address it prints on a phone on the same Wi-Fi
npm run build      # type-check and build into dist/
```

`dist/` is a plain static site. Every push to `main` is built and put on GitHub Pages by `.github/workflows/deploy-pages.yml`.

## Where things are

TypeScript and Vite, drawn on a 2D canvas, with no runtime dependencies.

| Folder | What it holds |
|---|---|
| `src/data` | Species, items, buildings, fences, ground, paths, biomes, scenarios |
| `src/engine` | The zoo's state, map, rules, simulation, camera and saves |
| `src/core` | Guests, staff and research |
| `src/world` | Map layouts, heights, aviaries, monorail and its track, breeding, marine shows, furnishing |
| `src/render`, `src/renderer` | Ground, models, sprites and the map itself |
| `src/ui`, `src/styles` | Menus, panels and their looks |
| `src/audio` | Music player, sound effects and animal calls |
| `music` | The soundtrack's score and instruments, and the script that plays them into `public/music` |

Animals, people, trees and buildings are small 3D models written in code and turned into shaded sprites in a background worker (`src/render/model3d.ts`, `spriteWorker.ts`). Ground and paths are drawn from patterns that run on from tile to tile (`groundTexture.ts`, `groundPatterns.ts`).

### Adding to it
- **A species:** a line in `src/data/animals/wildlife.ts` and a model in `src/render/animalModels.ts`, `flyerModels.ts` or `oddModels.ts`.
- **A ground:** its id in `src/types/grid.ts`, an entry in `src/data/terrain.ts` with `countsAs`, and a pattern in `src/render/groundPatterns.ts`.
- **A path:** its id in `src/types/grid.ts`, an entry in `src/data/paths.ts`, and a pattern in `src/render/groundPatterns.ts`.
- **A release:** change `CACHE_NAME` in `public/sw.js`, so installed copies pick up the new version.

The menus count their own contents, so the numbers in them keep up by themselves. The table above does not.
