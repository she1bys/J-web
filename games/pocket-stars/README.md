# Pocket Stars

8-ball pool in the browser, on a 3D table in a deep blue room. Play one of three computer players or
pass the device to a friend. It runs inside Joana's Games at `/games/pocket-stars/`.

Everything here (the physics, the table, the balls, the sounds) is original and made in code.
Everything you see in the game is a 3D model rendered with three.js: the table, the balls, the
cue, the aiming aids, and the HUD's pictures too (the balls in each player's rack, the computer
players' faces, the spin ball, the cue in the power bar, the fine-aim roller and the menu's cloth
and cue swatches). The only flat things left are the menu's text, buttons and icons.

## Playing

| | Mouse / keyboard | Touch |
| --- | --- | --- |
| Aim | Drag on the table, tap a spot, `←` `→` (hold `Shift` for small steps) | Drag on the table, or tap where to aim |
| Fine aim | `↑` `↓`, the mouse wheel, or the ridged roller | The ridged roller on the right |
| Shoot | Pull the power bar down and let go, or hold `Space` and let go | Pull the power bar down and let go |
| Spin | `S`, or the white ball at the top right | Tap the white ball |
| Ball in hand | Drag the cue ball | Drag the cue ball |
| Call the pocket (on the black) | Click a pocket | Tap a pocket |
| Pause | `Esc` | The menu button |

**Rules** (8-ball): break from behind the line. After the break, the first ball potted decides the
groups: solids (1–7) or stripes (9–15). Pot all of yours, then call a pocket and sink the black.
Fouls give your opponent ball in hand anywhere: scratching, missing everything, hitting the other
group (or the black) first, or no ball reaching a cushion. Potting the black early, on a foul, or in
the wrong pocket loses. A break must pot a ball or send four to a cushion; the black potted on the
break comes back to the foot spot.

**Computer players**: Pip (easy), Nova (normal) and Orion (hard). They look at every legal ball and
pocket, keep the shots with a clear path and a sensible cut, try the best ones on a copy of the
table, and play the one that pots a ball and leaves a good next shot. Easier levels look at fewer
options and aim less precisely. They think in a Web Worker, so the table keeps moving.

Unfinished games are kept on the device ("Continue" on the menu, or "Jump back in" in the
launcher), along with your record against each computer player.

### Feel

- **Power and speed.** The pull sets the cue ball's speed (`shotSpeed` in `src/core/physics.ts`:
  power to the 1.3, up to 10.5 m/s, a hard break), and the cue drives forward from where it was
  pulled to the ball before it goes, quicker the harder the shot (`strokeTime`: the tip moves at
  about 1/1.6 of the ball's speed, speeding up all the way). The physics uses measured cloth,
  ball and cushion values; `tests/stroke.test.ts` checks that more pull always means a faster,
  longer shot.
- **The table.** The lamp is painted into the cloth (`lampPool` in `three/table3d.ts`): bright in
  the middle, darker towards the cushions. Lacquered walnut rails, gunmetal caps round the
  pockets, and a chrome return rail beside the foot end where potted balls roll down and line
  up, numbers up (beside the table on wide screens, above it on tall ones).
- **Sound** (`src/ui/audio.ts`, all made live with WebAudio): ball clicks are a bright snap plus
  the balls' own short ring, a little different each time and higher when hit harder; cushions a
  rubbery thump; pockets a knock, a hollow drop and the ball rolling away; the return rail a
  roll that speeds up and a knock into the line; the cue a leather tock that brightens with
  power.

## Code

| Folder | What's in it |
| --- | --- |
| `src/core/` | No DOM, fully tested. `table.ts` (sizes, cushions with angled jaws, pockets), `physics.ts` (sliding and rolling balls with top, back and side spin; collisions; the rack), `rules.ts` (8-ball rules: fouls, groups, the black), `match.ts` (one rack, re-spotting, ball in hand), `ai.ts` (the computer players), `ai.worker.ts` |
| `src/game/` | `three/table3d.ts` (the 3D scene: wooden frame with a deep apron and legs, raised cushions, pocket cups with leather rims, pearl diamonds, the carpet, the lamp and its shadows; glossy balls that roll and drop into the pockets; the cue lifted over the rail; the aiming line, ghost ball, pocket rings and ball-in-hand ring as objects on the cloth. The camera looks straight down, so the plane through the balls lines up exactly with `render.ts`'s screen mapping, and the table stands up on tall screens), `three/models.ts` (balls, cue, wood, felt, carpet), `three/hud3d.ts` (the HUD's pictures, rendered from the same models), `render.ts` (screen mapping, ball colours, each ball's turn as it rolls), `Game.ts` (a match on the table: input, the shot and the cue's stroke, the computer's turn, the balls in the return rail) |
| `src/app/` | `App.ts` (menu, HUD, power bar, spin, pause, game over), `store.ts` (settings, saved match, record), `platform.ts` (launcher link, play time) |
| `src/ui/` | Sounds made with WebAudio, avatars, a small DOM helper |
| `store/` | The launcher's store page: manifest, cover and screenshots |

**Physics in short**: each ball has a velocity `v`, a "roll" `s` (the speed its bottom would need
to roll without slipping) and side spin `e`. While `v` and `s` differ the ball skids and cloth
friction pulls them together; then it rolls and slows gently. Ball-to-ball hits swap the speed
along the line of centres and leave spin alone, which is what makes follow and draw work, with a
little "throw" from the friction between the balls. Side spin pushes the ball sideways off a
cushion. The simulation runs in 1 ms steps, in centimetres, with real-world numbers: a 2.86 cm ball
on a 254 × 127 cm table, sliding friction 0.2, rolling resistance 0.012, cushions that give back
68–90% of the speed (less on harder hits), and a hardest shot of about 10.5 m/s (a typical shot is
3–5 m/s). A gentle lag shot takes a few seconds to come back down the table, like on a real one.

```bash
npm run dev:pool                         # from the repository root: http://localhost:5175
npm test -w games/pocket-stars           # physics, rules, the computer, whole games
```
