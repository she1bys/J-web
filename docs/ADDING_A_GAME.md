# Adding a game

A new game shows up in the launcher (home, library, its own page, the side menu) as soon as its
folder has a store manifest. Here's the whole recipe, using `skyrace` as an example id.

## 1. Make the folder

```
games/skyrace/
├── package.json        name "@joanagame/skyrace", scripts dev / build / typecheck / test
├── tsconfig.json       extends ../../tsconfig.base.json
├── vite.config.ts
├── index.html
├── src/
└── store/
    ├── manifest.json
    ├── cover.webp        16:10, 1280 × 800
    ├── cover.small.webp  the same at 640 wide, for tiles
    ├── shot-*.webp       screenshots, same sizes
    └── shot-*.small.webp
```

Put your pictures in `store/` as `.jpg` or `.png` (16:10, at least 1280 wide), then run
`python3 scripts/store-images.py` (it needs Pillow: `pip install pillow`). It makes both WebP sizes,
removes the originals and updates the names in `manifest.json`. The launcher shows the small one
on tiles and the big one only where it's large, so the home page stays quick on a phone.

The quickest start is to copy `package.json`, `tsconfig.json` and `vite.config.ts` from
`games/gracia` and change the names. The important part of `vite.config.ts`:

```ts
export default defineConfig({
  base: "./",
  envDir: "../..",
  build: { outDir: "../../dist/games/skyrace", emptyOutDir: true },
  plugins: [serviceWorker({ cachePrefix: "skyrace", label: "Skyrace" }), preloadMain()],
});
```

Then run `npm install` at the root, and add the game to the root `build` script:

```json
"build": "npm run build -w apps/launcher && npm run build -w games/gracia && npm run build -w games/skyrace"
```

The launcher must stay first: it clears `dist/`.

## 2. Write the store page

`store/manifest.json` describes the game. Copy `games/gracia/store/manifest.json` and change it.

| Field | Notes |
| --- | --- |
| `id` | The folder name. Also used for cloud saves and play time, so never change it later |
| `path` | `"games/skyrace/"` |
| `devUrl` | The game's dev server, e.g. `"http://localhost:5175/"` (pick a free port) |
| `title`, `tagline`, `description` | `description` is a list of paragraphs |
| `version`, `released`, `updated` | Dates as `YYYY-MM-DD`. Games released in the last 3 weeks get a *New* badge, recently updated ones *Updated* |
| `accent` | A colour for the game's dot in the side menu |
| `genres`, `modes`, `players`, `controls`, `offline`, `saves` | Shown on the game page; genres also power the library filters |
| `features` | `icon` is one of the launcher's icon names (see `apps/launcher/src/components/icons.ts`) |
| `cover`, `screenshots` | File names in `store/` (the `.webp` ones; the `.small.webp` beside each is found by itself) |
| `howToPlay` | One row per action, with `keyboard`, `touch` and `gamepad` columns. Write keys in brackets to show them as keys: `"[Space]"` |
| `news` | Dated updates, newest first. They also appear in *What's new* on the home page |

## 3. Use the account (optional, but players will love it)

```ts
import { account, addPlayTime, recordActivity, putSave, getSave, lookColors } from "@joanagame/shared";

account.subscribe(s => {
  if (s.status === "signed-in") useName(s.profile?.display_name, lookColors(s.profile!.avatar));
});
void account.init();

recordActivity({ game: "skyrace", title: "Track 3", detail: "Time trial", resume: "?track=3" });
void addPlayTime("skyrace", secondsPlayed, /* new session */ true);
await putSave("skyrace", "progress", { bestTimes });
```

- `resume` is added to the game's address when the player clicks it in *Continue playing*.
- Saves are JSON, up to 5 MB each and 200 per game per player. Gracia's `src/app/cloud.ts` is a full
  example of syncing that also works offline.
- Add a way back to the launcher, e.g. a menu button that opens `../../`.

## 4. Check

```bash
npm run check
npm run preview      # http://localhost:4173: open the launcher, then the game
```
