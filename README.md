# J Web

**Play together, right in your browser.** J Web is a small game platform: open the launcher,
make one free account, and play every game with it. Your name, your avatar, your saves and your play
time follow you from game to game and from device to device.

- Hosted on [Vercel](vercel.json), which builds `main` on every push (later at **joanagame.com**)
- Games so far:
  - **[Gracia](games/gracia/README.md)**, a pixel-art block world (survival, creative, online with friends)
  - **[Pocket Stars](games/pocket-stars/README.md)**, 8-ball pool against the computer or a friend
  - **[KICKOFF](games/kickoff/README.md)**, rocket-car football, made by [Patch](https://patch.gg/games/blendi/kickoff) and shared under the MIT licence
  - **[Midnight Chess](games/chess/README.md)**, chess on a carved 3D wooden set, against the computer or a friend

Everything (code, art, sounds, music) is original and made for this project.

## What's in the launcher

| Page | What's on it |
| --- | --- |
| **Home** | A dashboard of flat tiles on a light, airy backdrop, with the tabs along the top in big thin lowercase (home, games, me, settings). The chosen game fills the big tile in the middle (time played, players, controls; press it to play, or *details*). Your games sit in a row under it: point at one, tap it or move to it and it fills the big tile. Around them: you, the game you played last (*jump back in*, or *surprise me* before you've played), all games, settings and what's new. The arrow keys and a controller move between the tiles |
| **Games** | The whole library: search (press `/`), genre filters, sorting |
| **Game page** | Cover, Play, about, screenshots (click to enlarge), features, how to play for keyboard / touch / controller, updates, your progress, details |
| **Me** | Dress up your character (it's the same in every game, even as a guest), display name and play time per game |
| **Settings** | Email, password, sign out, delete account, sounds on / off, music on / off, open games in this tab or a new one, install as an app, clear history |

The look is a light console dashboard, on every page: a pale grey room where soft lights
wander and broad white ribbons swell and flow behind everything (still if you ask for reduced
motion), the tabs along the top in big thin lowercase with a faint green glow behind the one that's on,
and flat square tiles and white cards. Whatever you point at or move to grows a little and gets a
white frame and a green glow; the main action (Play) is green, and each game's own colour is a
thin mark on its tiles and page. Headings are thin and lowercase. Your character stands on a pale,
spotlit floor on the Me page. Little sounds play on every point and press, and relaxing music plays quietly behind the
dashboard: "Hypnotic Chill" by cynicmusic (CC0, from OpenGameArt), the same track Kickoff uses. It
fades in on the first click, key or touch (browsers keep sound off until then), loops, goes quiet
while the tab is hidden and fades out when a game starts. The speaker in the top bar silences it
with the other sounds, and Settings has its own switch (`components/music.ts`,
`public/audio/hypnotic_chill.opus`). The type is Barlow and
Barlow Condensed (SIL Open Font Licence). There's no footer: if the connection drops, a note says the games still
work, and another says when it's back. (`apps/launcher/src/styles/dash.css` for the frame and
the home page, `pages.css` for the other pages.)

**Changing page** slides like a dashboard: the pages sit side by side in a strip in the order of
the tabs (a game's page just after Games), so going to a tab further right slides the page you're
on off to the left as the new one comes in from the right, and going back slides the other way.
The new page's tiles arrive a beat behind it, column by column, and the glow behind the tabs glides
along to the new one (`components/pageTurn.ts`). `[` and `]` switch to the tab before or after,
like a controller's shoulder buttons.

The games' menus share their own kit (`@joanagame/shared/menu` and `ui.css`): a title, a coloured
header bar and a list of rows, worked with the mouse, touch, arrow keys or WASD, Enter and Esc.
Everything respects the system's *reduce motion* setting.

**Controllers**: the whole launcher works with a DualSense, DualShock, Xbox or any standard
controller, on every page. The d-pad or left stick moves, A / Cross presses, B / Circle (or Back)
goes back, LB RB / L1 R1 switch pages, Y / Triangle opens a game's details, X / Square plays the
chosen game in the list, Start / Options opens Settings, and the right stick or the triggers
scroll. Every page starts with something chosen, and going back returns to where you were. Down
scrolls on through text when there's nothing more to choose, so long pages can be read to the end.
A on a text box brings up an on-screen keyboard (X deletes, Y is a space, Start is done); A on the
sort order steps through it; left and right flip screenshots. A bar at the foot of each page shows
what the buttons do (`components/gamepad.ts`, `padKeyboard.ts`). The button hints
on the home screen show the symbols of the controller in use (or the keys, without one). Xbox
buttons are drawn in the Xbox 360 look: glossy round A, B, X and Y in green, red, blue and yellow,
dark curved bumpers and a silver Start. They're drawn in `components/buttonHint.ts`, not
Microsoft's artwork. If the controller in use is unplugged or switched off, in the launcher or
in any game, a card slides up at the bottom with a crossed-out controller and "Controller
disconnected", until it comes back or the keyboard, mouse or touch takes over
(`packages/shared/src/padNotice.ts`, picture in `packages/shared/assets`).

Signing in is optional. Guests can play everything; their progress stays on their device and moves
into their account the first time they sign in.

## Repository layout

```
.
├── apps/
│   └── launcher/            The main menu of the platform (served at the site root)
├── games/
│   ├── gracia/              One folder per game (served at /games/<id>/)
│   │   └── store/           The game's store page: manifest.json, cover, screenshots
│   ├── pocket-stars/        8-ball pool
│   ├── kickoff/             Rocket-car football (Patch's, MIT: see its README)
│   └── chess/               Midnight Chess
├── packages/
│   └── shared/              Code every app and game uses: accounts, cloud saves, play time, avatar, config
├── supabase/
│   └── migrations/          The database: profiles, saves and stats, with row-level security
├── docs/                    How the platform works, setting up accounts, adding a game
├── vercel.json              How Vercel builds the site
└── .github/workflows/       CI: type-check, test and build everything
```

It's an [npm workspaces](https://docs.npmjs.com/cli/using-npm/workspaces) monorepo: one
`npm install` at the root sets up everything, and each folder has its own `package.json`.

## Getting started

You need [Node.js](https://nodejs.org) 20.19 or newer.

```bash
npm install
npm run dev            # the launcher at http://localhost:5173
npm run dev:gracia     # Gracia at http://localhost:5174 (run both to go from one to the other)
npm run dev:pool       # Pocket Stars at http://localhost:5175
npm run dev:kickoff    # KICKOFF at http://127.0.0.1:5580
```

| Command | What it does |
| --- | --- |
| `npm run dev` | Launcher development server |
| `npm run dev:gracia` | Gracia development server |
| `npm run dev:pool` | Pocket Stars development server |
| `npm run dev:kickoff` | KICKOFF development server |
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
- [games/pocket-stars/README.md](games/pocket-stars/README.md): everything about Pocket Stars
- [games/kickoff/README.md](games/kickoff/README.md): where KICKOFF comes from, its licences, and what's changed
