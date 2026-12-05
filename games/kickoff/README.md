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

- It lives in the Joana's Games workspace as `@joanagame/kickoff`, builds into `dist/games/kickoff/`
  with relative paths, and has a service worker (from `@joanagame/shared/vite`) so it plays offline.
- The title menu has one more item, **Joana's Games**, which goes back to the launcher
  (`src/ui/ui.ts`).
- Left out: Fantasy mode's panda (`public/panda/`), which isn't offered under an open licence, so
  there's no Fantasy mode; the asset sources (`assets-src/`) and Patch's development scripts.
- Most of the sound effects aren't in Patch's open repository either (their licence allows them in a
  game but not as files to share): see [MISSING_ASSETS.md](MISSING_ASSETS.md). The game plays with its
  music, ball sounds, post and horn.
- Online play needs Patch's rooms, which only exist when the game runs on patch.gg, so here the
  Online item doesn't appear.

## Run it

```bash
npm run dev:kickoff                # from the repository root: http://127.0.0.1:5580
npm run build -w games/kickoff     # into dist/games/kickoff/
npm test -w games/kickoff          # the quick checks: handling, graphics tiers, net wire format
npm run test:full -w games/kickoff # adds the slow ones: match stats, online play, the bots (about 7 minutes;
                                   # the stats check plays random bot matches and now and then misses)
```

## Controls

| | Controller | Keys and mouse |
| --- | --- | --- |
| Drive, brake and reverse | Right trigger, left trigger | W, S |
| Steer, and aim in the air | Left stick | A, D (W and S in the air) |
| Jump (twice to double jump, with a direction to dodge) | Cross / A | K or right mouse button |
| Boost | Circle / B | Left mouse button or J |
| Powerslide, air roll | Square / X | Shift |
| Air roll left, right | L1, R1 | Q, E |
| Ball camera | Triangle / Y | Space |
| Menu | Options / Menu | Esc |

Every button can be changed on the Controls page in the game's settings.
