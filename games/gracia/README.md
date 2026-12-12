# Gracia

A pixel-art block game that runs in the browser, on computers and phones. The name is inspired by
Joana: her name means "God is gracious", and *gracia* means grace.
Tap the title to open the menu, create or load a world, and play in
**Survival** (health, hunger, gather, craft) or **Creative** (every block, flying).

## Tech stack

| Part | Choice | Why |
| --- | --- | --- |
| Language | **TypeScript** | JavaScript with type checking, so mistakes are caught before the game runs |
| 3D engine | **[three.js](https://threejs.org)** | The standard WebGL library for 3D in the browser |
| Build tool | **[Vite](https://vite.dev)** | Instant reloads while developing, small optimised builds |
| Tests | **[Vitest](https://vitest.dev)** | Fast unit tests for the world, physics, maps and font |
| Font | **Silkscreen** (via Fontsource) | Pixel font for menus and HUD, bundled locally |

Everything else (textures, sound effects, the character, the maps) is made in code. The only media files are the songs you add.

## Getting started

Gracia is one of the games on [tuckzed](../../README.md). From the repository root:

```bash
npm install
npm run dev:gracia      # just the game, at http://localhost:5174
npm run dev             # the launcher, at http://localhost:5173 (run both to click through)
```

| Command (from the root) | What it does |
| --- | --- |
| `npm run dev:gracia` | Start Gracia's development server with live reload |
| `npm test -w games/gracia` | Run Gracia's unit tests |
| `npm run typecheck -w games/gracia` | Check types without building |
| `npm run build` | Build the whole site (launcher + every game) into `dist/` |
| `npm run server` | Run the multiplayer server on this computer (port 8787) |

> The game must be served over http(s). Opening `index.html` directly from disk won't work.

## Accounts

When a player is signed in to tuckzed (see [docs/SUPABASE.md](../../docs/SUPABASE.md)):

- **Worlds go to the cloud.** Each world is one cloud save. Changes upload about 20 seconds after
  you build something, and straight away when you pause or quit. Worlds made as a guest move into
  the account the first time someone signs in on that device. Offline, changes wait and upload later.
- **Your name and look** come from the account, and changing them in the game changes them everywhere.
- **Play time** and **recently played** worlds show up in the launcher, which can open a world
  directly (`games/gracia/?world=<id>`).

The code for this is in `src/app/cloud.ts` (sync) and `src/app/platform.ts` (play time, launcher link).

## Project structure

```
games/gracia/
├── store/                     Store page for the launcher: manifest.json, cover and screenshots
├── index.html                 Page shell (viewport, manifest, app root)
├── public/                    Static files copied as-is (icon, web app manifest)
├── src/
│   ├── main.ts                Entry point: styles + starts the App
│   ├── app/App.ts             The flow: title → menus → intro → game → pause
│   ├── app/cloud.ts           Keeps worlds in the player's tuckzed account
│   ├── app/platform.ts        Play time and the link back to the launcher
│   ├── config/
│   │   ├── game.ts            Title text and credits  ← rename the game here
│   │   ├── settings.ts        Player settings and their defaults
│   │   └── character.ts       Your character's colours in Gracia's worlds
│   ├── audio/                 Sound: engine (3D, reverb, limiter), sound designs, ambience
│   ├── core/                  Small shared building blocks
│   │   ├── MusicPlayer.ts     Plays your songs, shuffled
│   │   ├── songStore.ts       Songs added from a device (kept in the browser)
│   │   ├── noise.ts           Terrain noise
│   │   ├── random.ts          Seeded random numbers
│   │   ├── storage.ts         Safe localStorage access
│   │   ├── timeline.ts        Animation timing helpers
│   │   ├── viewport.ts        Landscape handling on phones
│   │   ├── mobile.ts          Blocks pinch/double-tap zoom
│   │   └── gamepad.ts         Reads controllers
│   ├── assets/music/          Drop song files here to bundle them with the game
│   ├── fonts/pixelFont.ts     The 6×7 pixel font (A–Z, 0–9)
│   ├── title/                 Title screen: pixel name, debris, cursor trail
│   ├── cinematic/             The sunset intro movie
│   ├── ui/Menu.ts             Menu rendering and keyboard navigation
│   ├── styles/                CSS, one file per area
│   ├── net/                   Multiplayer: message protocol and the connection
│   └── game/
│       ├── Game.ts            Runs a world: blocks, player, inventory, survival, commands, saving
│       ├── modes.ts           Survival / creative rules
│       ├── world/             Blocks + shapes, world grid, lighting, water, chunk meshing, generation worker, saves
│       ├── items/             Item list, icons, inventory, crafting recipes, block drops
│       ├── survival/          Health, hunger and air
│       ├── entities/          Dropped items, falling blocks, creatures, other players
│       ├── commands/          The command system (/give, /tp, …), one registry + built-ins
│       ├── textures/          Pixel-art texture atlas painted in code
│       ├── player/            Physics, camera rig, character model, item in hand
│       ├── input/             Keyboard + mouse, touch controls, gamepad
│       ├── hud/               Item bar, vitals, inventory screen, command bar, death screen
│       ├── effects/           Sky + day/night, clouds, debris, block selection
│       └── maps/              One file per map type, plus shared/ helpers
├── server/                    Multiplayer server (Cloudflare Worker, or Node for local play)
├── tests/                     Unit tests
└── docs/                      Guides for extending the game
```

## Worlds and game modes

**Play** opens your worlds: load a saved one, or **Create new world** with a name, a map type,
a mode and an optional seed (same seed = same terrain). Worlds are saved in the browser,
including everything built, your inventory, health and position.

**Online:** *Play online* on a world gives it a code; friends use **Join a friend** with that code.
Needs the small multiplayer server in `server/` (free on Cloudflare): see
[docs/MULTIPLAYER.md](docs/MULTIPLAYER.md). For local play: `npm run server`.

**World size:** Normal (80–96 blocks across), Large (×2) or Huge (×3, up to 288 × 288). Worlds are
generated in a background thread while the intro plays; chunks near you are drawn first and the rest
appear as you come into view, so big worlds stay smooth.

| | Survival | Creative |
| --- | --- | --- |
| Health, hunger, air | Yes: fall damage, drowning, starving | No |
| Mining | Takes time; tools speed it up; stone needs a pickaxe | Instant |
| Blocks | Mined blocks drop as items; placing uses them up | Unlimited, from the palette |
| Flying | No | Double-tap jump, or `/fly` |
| Inventory | Backpack + crafting list | Backpack + every item |

### Survival guide

1. Punch trees for **wood** → craft **planks**, **sticks** and a **crafting table** (by hand).
2. Next to the table: **wooden pickaxe** → mine stone for **cobblestone** → **stone tools** and a **furnace**.
3. Dig into caves for **coal** and **iron ore**. Coal + stick = **torches** (caves are dark at night and underground).
4. In the furnace (fuel: coal or planks): iron ore → **iron ingots** → **iron tools**; sand → glass; raw meat → cooked.
5. **Farming:** a hoe turns grass or dirt into farmland; plant **seeds** (they drop from grass); ripe wheat → **bread**.
6. **Saplings** (from leaves) grow into trees. **Chests** store 27 stacks. A **bed** sets your respawn point and skips the night.

Food: apples, bread, cooked meat. Select it and press *use* to eat.

### Building

- **Slabs** (half blocks) go on the lower or upper half depending on where you aim; two make a full block.
  You walk up slabs and **stairs** without jumping. Stairs climb away from you when placed.
- **Fences** are too tall to jump over. **Doors** are two blocks tall; *use* opens and closes them.
- **Clay** in nine colours: sand + dirt → white clay; white clay + apple / wheat / leaves / ice / coal /
  fluff → red, yellow, green, blue, black, pink (and mixes for orange and purple).
- **Water flows**: it spreads up to 7 blocks from a source, pours over edges and drains when the source
  is gone. Two sources side by side make a new one. **Sand and gravel fall** when nothing holds them up.
- `/setblock x y z block [state]` takes an optional state (facing for stairs, 1 for an upper slab…).

### Creatures and weather

- **Fluffbun** (friendly): a fluffy hopper; drops **fluff** for beds. Likes seeds, wheat, apples.
- **Mossback** (friendly): a slow grazer with a mossy shell; drops **meat** (cook it in a furnace).
- **Gloom** (night creature): comes out in darkness, can't appear near torchlight, fades at sunrise.
  Turn off per world with *Night creatures: Off* when creating it, or `/gamerule nightCreatures false`.
- Hold mine/attack on a creature to hit it (swords hit hardest). Use food on an animal to feed it.
- Weather: rain, thunderstorms, snow on cold maps. `/weather clear|rain|storm`, `/summon <creature>`.
Switch any time with `/gamemode survival` or `/gamemode creative`.

## Commands

Press **T** or **/** (or **CMD** on a phone). Tab completes; ↑/↓ recalls earlier commands.

| Command | What it does |
| --- | --- |
| `/help [command]` | List commands or explain one |
| `/gamemode <survival\|creative>` | Switch mode (`/gm s`, `/gm c`) |
| `/give <item> [count]` | Get items: `/give stone_pickaxe`, `/give planks 64` |
| `/items` | List every item name |
| `/tp <x> <y> <z>` | Teleport; `~` is relative: `/tp ~ ~10 ~` |
| `/spawn`, `/setspawn [x y z]` | Go to / set the respawn point |
| `/time <set\|add\|query> …` | `sunrise`, `noon`, `sunset`, `midnight`, or hours (0–24) |
| `/setblock x y z <block>` | Place or remove one block |
| `/fill x1 y1 z1 x2 y2 z2 <block>` | Fill a box (up to 32,768 blocks) |
| `/gamerule <keepInventory\|dayCycle> [true\|false]` | World rules |
| `/heal`, `/feed`, `/kill`, `/clear`, `/fly`, `/pos`, `/seed` | Handy extras |

Adding a command: write a `Command` in `src/game/commands/builtin.ts` (or a new file) and register it.
Commands only use the `CommandContext` interface, so they'll also work on a multiplayer server later.

## Maps

| Map | File | Highlights |
| --- | --- | --- |
| Meadow | `src/game/maps/meadow.ts` | Hills, pond, cabin, oak trees |
| Desert | `src/game/maps/desert.ts` | Dunes, cacti, palm oasis, stepped pyramid |
| Snowy Peaks | `src/game/maps/snowyPeaks.ts` | Mountains, pines, frozen lake |
| Sunset Islands | `src/game/maps/sunsetIslands.ts` | Islands in a warm sea, golden-hour sky |
| Flatlands | `src/game/maps/flatlands.ts` | Flat and open, suggested for creative |

To add one, see [docs/ADDING_A_MAP.md](docs/ADDING_A_MAP.md). Planning for online play is in
[docs/MULTIPLAYER.md](docs/MULTIPLAYER.md).

## Sound

All sound effects are designed in code (`src/audio/sounds.ts`) and rendered once when the game
starts, several variations each, so repeated sounds like footsteps never sound identical.

- **Materials:** wood, stone and glass ring at their own resonant frequencies; grass, sand, snow
  and leaves are built from many tiny grains of crunch.
- **3D:** blocks you break or place are heard from where they are, and footsteps from your feet.
- **Mix:** light outdoor reverb, a limiter so nothing distorts, muffled sound under water.
- **Ambience:** each map has its own soundscape: wind, birdsong by day, crickets at night, surf
  on the islands (`ambience` in each map file).
- **Settings:** separate volumes for sound effects, ambience and music.

## Music

The game plays your own songs, shuffled. There are two ways to add them:

1. **For everyone:** put audio files (`.mp3`, `.m4a`, `.ogg`, `.wav`…) in
   [`src/assets/music/`](src/assets/music/). On GitHub you can use *Add file → Upload files* in that
   folder. They're picked up automatically on the next deploy. Only add music you have the right to
   share, because it's published on the public site.
2. **Just for you:** in the game, open *Settings → Music → Add songs from device*. Those songs are
   saved in that browser only and never uploaded.

*Settings → Music* also has on/off, volume and *Next song*.

## Renaming the game

Change `title` in [`src/config/game.ts`](src/config/game.ts): it's only shown on the title screen.
Also update `<title>` in `index.html` and the names in `public/manifest.webmanifest`.

## Controls

**Computer:** WASD move · mouse look · Space jump (double-tap to fly in creative) · Shift sprint ·
hold left click to mine · right click to build or eat · 1–9 or wheel to pick · E inventory ·
T or / commands · Q drop (Ctrl+Q whole stack) · V camera · Esc pause.

**Controller** (Xbox, PlayStation, Switch Pro… in Chrome, Edge, Safari, Firefox): left stick move
(click to sprint) · right stick look · A jump · B sneak / fly down · RT mine · LT use · LB/RB or d-pad
←/→ change slot · Y inventory · X drop · View/Back camera · d-pad ↑ fly · d-pad ↓ commands ·
Start pause. In menus: d-pad or stick to move, A to choose, B to go back.

**Character:** *Settings → Character* picks the skin, hair, outfit and heart colours of the figure you walk around as. Your picture in the menu is your tuckzed avatar, chosen on the launcher's Me page.

**Phone / tablet (landscape):** left thumb anywhere for the joystick (push to the edge to sprint) ·
drag on the right to look · hold MINE · tap USE to build or eat · JUMP (double-tap to fly in creative) ·
BAG inventory · CMD commands · CAM switches view.

On Android the game goes fullscreen and locks to landscape when you press Play. iPhones don't
allow websites to lock orientation, so the game view rotates itself while the phone is upright.
Adding the site to the home screen opens it fullscreen in landscape.

## Deploying

- **GitHub Pages:** in the repository settings, go to *Pages* and set *Source* to **GitHub Actions**.
  Every push to `main` then runs the checks and publishes the site.
- **Vercel / Netlify:** import the repository; they detect Vite automatically
  (build command `npm run build`, output folder `dist`).

## Credits and licences

- three.js: MIT licence
- Silkscreen font by Jason Kottke: SIL Open Font License
