# Joana's Games

**Play together, right in your browser.** Joana's Games is a small game platform: open the launcher,
make one free account, and play every game with it. Your name, your look, your saves and your play
time follow you from game to game and from device to device.

- Launcher: <https://she1bys.github.io/J-web/> (later at **joanagame.com**)
- Games so far: **[Gracia](games/gracia/README.md)**, a pixel-art block world (survival, creative, online with friends)

Everything (code, art, sounds, music) is original and made for this project.

## What's in the launcher

| Page | What's on it |
| --- | --- |
| **Home** | Your character on a little ringed planet (poke it), glowing blocks to pop, a big Play button, *Jump back in*, every game, what's new |
| **Games** | The whole library: search (press `/`), genre filters, sorting |
| **Game page** | Cover, Play, about, screenshots (click to enlarge), features, how to play for keyboard / touch / controller, updates, your progress, details |
| **Me** | Dress up your character (it's the same in every game, even as a guest), display name and play time per game |
| **Settings** | Email, password, sign out, delete account, sounds on / off, open games in this tab or a new one, install as an app, clear history |

The launcher is set in deep space: a black sky full of glowing, twinkling stars (with the odd
shooting star) that drift with depth as you move the pointer and scroll. Pointing at a game tints
the sky with its colours, like a console home screen. Buttons glow on a pink-to-blue gradient,
panels are frosted glass, and everything moves with quick, soft easing. Little sounds play on every
point and press, and Play throws stardust. The font is Comic Sans (with Comic Neue, an open
look-alike, on phones that don't have it). Everything respects the system's *reduce motion*
setting.

Signing in is optional. Guests can play everything; their progress stays on their device and moves
into their account the first time they sign in.

## Repository layout

```
.
├── apps/
│   └── launcher/            The main menu of the platform (served at the site root)
├── games/
│   └── gracia/              One folder per game (served at /games/<id>/)
│       └── store/           The game's store page: manifest.json, cover, screenshots
├── packages/
│   └── shared/              Code every app and game uses: accounts, cloud saves, play time, avatar, config
├── supabase/
│   └── migrations/          The database: profiles, saves and stats, with row-level security
├── docs/                    How the platform works, setting up accounts, adding a game
└── .github/workflows/       CI: type-check, test, build everything, deploy to GitHub Pages
```

It's an [npm workspaces](https://docs.npmjs.com/cli/using-npm/workspaces) monorepo: one
`npm install` at the root sets up everything, and each folder has its own `package.json`.

## Getting started

You need [Node.js](https://nodejs.org) 20.19 or newer.

```bash
npm install
npm run dev            # the launcher at http://localhost:5173
npm run dev:gracia     # Gracia at http://localhost:5174 (run both to go from one to the other)
```

| Command | What it does |
| --- | --- |
| `npm run dev` | Launcher development server |
| `npm run dev:gracia` | Gracia development server |
| `npm run build` | Build the whole site into `dist/` (launcher at the root, games in `dist/games/`) |
| `npm run preview` | Serve the built site at http://localhost:4173 |
| `npm test` | Run every workspace's tests |
| `npm run typecheck` | Type-check every workspace |
| `npm run check` | All of the above: run this before pushing |
| `npm run server` | Gracia's multiplayer server on this computer |

## Accounts and saves

Accounts use **[Supabase](https://supabase.com)** (email and password sign-in, a Postgres database).
Until it's set up, the site runs in guest mode and everything still works. Setup takes about ten
minutes: see **[docs/SUPABASE.md](docs/SUPABASE.md)**.

## More

- [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md): how the launcher, the games and the shared package fit together
- [docs/ADDING_A_GAME.md](docs/ADDING_A_GAME.md): put a new game on the platform
- [docs/SUPABASE.md](docs/SUPABASE.md): turn on accounts and cloud saves
- [games/gracia/README.md](games/gracia/README.md): everything about Gracia
