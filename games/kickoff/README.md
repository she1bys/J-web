# KICKOFF

Rocket-car football: drive, jump, boost and fly into a giant ball, 1v1 to 3v3 against the computer,
or free play to practise.

**KICKOFF is not ours.** It is made by [Patch](https://patch.gg) (`blendi/kickoff`,
https://patch.gg/games/blendi/kickoff), and this folder is a copy of its open repository
(`https://git.patch.gg/blendi/kickoff.git`, commit `c1c0bc7`), brought in under its licences:

- the code is MIT ([LICENSE](LICENSE), copyright Patch);
- Patch's own art is CC0, the other cars are CC BY 4.0 and must be credited, the music, sky and grass
  are CC0, the font is SIL OFL ([LICENSE-ART](LICENSE-ART), [CREDITS.md](CREDITS.md)). The game's own
  Credits screen lists them all, and every build carries `THIRD-PARTY-NOTICES.md`.

Their original README is kept as [UPSTREAM-README.md](UPSTREAM-README.md).

## What's different here

- It lives in the tuckzed workspace as `@joanagame/kickoff`, builds into `dist/games/kickoff/`
  with relative paths, and has a service worker (from `@joanagame/shared/vite`) so it plays offline.
- The title menu has one more item, **tuckzed**, which goes back to the launcher
  (`src/ui/ui.ts`).
- Left out: Fantasy mode's panda (`public/panda/`), which isn't offered under an open licence, so
  there's no Fantasy mode; the asset sources (`assets-src/`) and Patch's development scripts.
- Most of the sound effects aren't in Patch's open repository either (their licence allows them in a
  game but not as files to share): see [MISSING_ASSETS.md](MISSING_ASSETS.md). The game plays with its
  music, ball sounds, post and horn.
- **Music player**: *Music* on the title menu and the pause menu shows what's playing (title, artist,
  time) with Play / Pause, Next, Previous, In order / Shuffle and the music volume, and lists every
  track to pick from; it works with the pad, the keyboard and the mouse. Once you pick or skip, the
  music is yours: it no longer changes between the menu and match playlists, and goes through every
  track. Shuffle is remembered (`src/audio/audio.ts` MusicPlayer, `src/ui/ui.ts` musicScreen).
  To add a song: put it in `public/audio/music/<file>.opus` and add a line to `MUSIC` in
  `src/audio/mix.ts` (`file`, `title`, `author`, `use`, and `url` / `licence` for the credit), and
  credit it in `CREDITS.md` and `public/credits.json`. Only music whose licence allows it in a game:
  NCS (NoCopyrightSounds) tracks, for example, need a licence from ncs.io/licensing for use in games;
  their free licence covers videos and streams only.
- Online play needs Patch's rooms, which only exist when the game runs on patch.gg, so here the
  Online item doesn't appear.
- **Driver assists** (`src/game/assist.ts`), each one switchable under Settings, Controls. They only
  adjust what the player asks of their own car, as a hand on the pad would, so the simulation, the
  bots, replays and online play are untouched:
  - *Landing help*: falling towards the floor tilted, with no air input, the car levels itself and
    lands on its wheels (in `tests/assist.test.ts` it touches down level in 8 of 8 tilted drops
    against 0 of 8 without it, and settles in 0.02 s instead of about 0.5 s).
  - *Smooth key steering*: a steering key turns the wheels over about a seventh of a second instead
    of all at once, so small corrections at speed don't throw the car. A stick is left as it is.
  - *Get back up by itself*: left on its roof or side, the car presses jump for you after about
    half a second, which rolls it back onto its wheels.
- **Tyre marks** (`src/render/fx/skids.ts`): sliding wheels leave soft dark stripes on the turf
  that fade over about nine seconds.
- **Showroom title screen** (`src/game/showroom.ts`): instead of a computer match, the title shows
  your car parked on the centre spot with the stadium behind it, the menu on the left and a card with
  the car's name bottom right. The camera drifts a little; nothing is simulated.
- **Garage** (title menu): every car in `public/cars/garage.json`, one to a line. The car in focus is
  parked on the pitch while the camera goes round it, with its author and licence on the card;
  Select drives it from then on (remembered on this device). The other cars on the pitch stay the
  Hatch, and every car drives the same: each body is fitted over the same hitbox
  (`src/render/cars.ts`), so the choice only changes the look. The first car on the list loads with
  the game, the others in the background. Patch's game offered only the Hatch; the other five were
  already in its repository with their credits.

## Adding a car

1. Get a model you're allowed to use: on Sketchfab, a *downloadable* model under CC BY or CC0 that is
   the uploader's own work. Not a rip from another game or film, and no real brands or characters.
   Note the title, author, licence and link.
2. Turn it into the game's format (the full rules are under `convention` in `public/cars/cars.json`):
   a `.glb` with forward +Z, up +Y, origin on the ground under the middle of the car, about 4.2 m
   long. It needs five top-level nodes, `body`, `wheel_fl`, `wheel_fr`, `wheel_rl` and `wheel_rr`,
   each wheel at its axle centre, and the team colour goes on materials named `paint`. Compress
   it with meshopt, with WebP textures.
3. Put it in `public/cars/<slug>.glb` and add a line to `public/cars/garage.json`:
   `{ "slug": "<slug>", "name": "Short name", "by": "Author", "licence": "CC BY 4.0" }`.
4. Credit it in `public/credits.json` under Cars (name, by, licence, url). CC BY requires that
   credit. Add its full record to `public/cars/cars.json` too.
5. `npm run build -w games/kickoff`, then check it in the Garage.

## Run it

```bash
npm run dev:kickoff                # from the repository root: http://127.0.0.1:5580
npm run build -w games/kickoff     # into dist/games/kickoff/
npm test -w games/kickoff          # the quick checks: handling, assists, graphics tiers, net wire format
npm run test:full -w games/kickoff # adds the slow ones: match stats, online play, the bots (about 7 minutes;
                                   # the stats check plays random bot matches and now and then misses)
```

## Controls

| | Controller | Keys and mouse | Touch |
| --- | --- | --- | --- |
| Drive, brake and reverse | Right trigger, left trigger | W, S | Stick up; pull it down to brake and reverse |
| Steer, and aim in the air | Left stick | A, D (W and S in the air) | Stick |
| Jump (twice to double jump, with a direction to dodge) | Cross / A | K or right mouse button | Jump |
| Boost | Circle / B | Left mouse button or J | Boost |
| Powerslide, air roll | Square / X | Shift | Drift |
| Air roll left, right | L1, R1 | Q, E | Hold Drift and steer |
| Ball camera | Triangle / Y | Space | Cam |
| Scoreboard | Press the left stick | Tab | Touch and hold the score |
| Menu | Options / Menu | Esc | Pause button, top left |

On a phone or tablet the touch controls show during play (`src/ui/touch.ts`): the stick appears
where the left thumb lands and follows it, and the buttons sit under the right thumb. They hide in
the menus and as soon as a controller or the keyboard is used, and come back on the next touch.
During a replay only Pause shows; tap the Skip chip to skip it. In free play the chips at the top
are tappable too.

Every button can be changed on the Controls page in the game's settings. On the controller tab
there are also (`src/game/binds.ts`, `src/game/input.ts`):

- **Button layout**: *Standard* (above), *Bumpers* (boost on R1, powerslide and air roll on L1,
  air roll left and right on Square and Circle) or *Buttons* (for worn triggers: drive on Cross,
  reverse on Square, jump on R1). Changing any button makes it *Custom*.
- **Steer and aim with**: the left stick (and look with the right) or the other way round.
- **Nose up in the air**: pull back (the default) or push forward.
