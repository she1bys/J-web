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

### The table model

The table is **"Pool Table Traditional" by fizyman**
(https://sketchfab.com/3d-models/pool-table-traditional-e0b938c0c2e74eb794a49ebde2543977), licensed
**CC BY 4.0** (https://creativecommons.org/licenses/by/4.0/), modified: trimmed to the table alone
(its lamp, cues and balls left out), the pocket nets removed (every triangle drawn from the
see-through net part of its texture), textures converted to WebP and the mesh compressed
(`public/models/pool-table.glb`, 546 KB). In the
game its felt takes the chosen cloth colour, the wood is warmed and made satin, and the lamp's light
is painted over it. The credit is shown under the main menu.

It is a real 8-foot table, so the playing area is now 224 × 112 cm (`src/core/table.ts`) and the
model is drawn at its own size, the cushions and pockets to scale. The balls are played a little
bigger than real ones (70 mm across instead of 57, `R` in `src/core/table.ts`) so they read well on a
screen; the pockets still take them easily. The
drawn table in `three/table3d.ts` stays as the fallback while it loads. Under each pocket hole is a
dark cup (`pocketCups`): black at the bottom, deep brown at the lip, unlit, so the pockets read as
deep round holes. Checked by drawing the physics over a render: the game's cushion lines lie on
the model's cushion noses and jaws, so balls bounce exactly where the cushions are drawn, and its
pockets on the model's holes (about 10.5 cm across).

### Feel

- **Power and speed.** The pull sets the cue ball's speed at real shot speeds (`shotSpeed` in
  `src/core/physics.ts`, measured ranges in brackets): a quarter pull is a soft 0.65 m/s (0.5–1),
  half a medium 2.2 m/s (1.5–3), three quarters a firm 4.5 m/s (3–5), and a full pull a 7.5 m/s
  break (7–11). The cue drives forward from where it was pulled to the ball before it goes,
  quicker the harder the shot (`strokeTime`: the tip moves at about 1/1.6 of the ball's speed,
  speeding up all the way). Cloth, ball and cushion values are measured ones (rolling resistance
  0.015, a medium-slow cloth); `tests/stroke.test.ts` and `tests/physics.test.ts` check the
  speeds and that more pull always means a faster, longer shot.
- **Aiming lines.** Thick white lines with a black outline (`three/ribbon.ts`, sized in screen
  pixels): from the cue ball to a ring where it will touch, then where the object ball goes and
  where the cue ball goes. The paths are the shot itself, played ahead with the real physics for
  those two balls (`predictShot`): follow bends the cue ball forward, draw pulls it back, and a
  cushion turns it. Before the pull it shows a medium shot (or a firm one, if a medium one would
  not get there); while you pull it shows the power you have.
- **Gravity.** Standard gravity, 9.80665 m/s² (`G` in `src/core/physics.ts`), for the cloth's
  friction and for balls falling into pockets.
- **Pockets.** A potted ball isn't animated along a fixed path: `three/pocketDrop.ts` carries on
  from where and how fast it went in, in 3D, with gravity, the round lip of the hole, the back of
  the pocket and the ball's spin. It rolls over the lip, drops, knocks against the back if it went
  in hard and sinks into the dark, out of sight in about a fifth of a second
  (`tests/pocketDrop.test.ts`: it never jumps back up onto the rail, stays inside the pocket once
  below the cloth, and falls about as fast as a dropped ball would).
- **Light and balls.** A warm yellow lamp over the table, the room dark around it (a vignette over
  the picture, `.vignette` in `styles.css`). The balls are shaded like the balls in a top-down pool
  game (`ballMaterial` in `three/models.ts`): true colours, lit from the top left and darkening to
  the bottom right edge so they look round, one small sharp highlight, no reflections and no
  glare, and a soft dark shadow on the cloth under each one. Their pictures are 2048 × 1024 with
  the numbers sampled smoothly (`ballTexture`), so they stay sharp.
- **Potted balls at the top.** Each player's balls sit in a dark tray of sockets beside their name;
  a potted ball leaves its socket empty. The box in the middle shows the balls the shot has potted
  as they drop, until the next shot.
- **Cloth.** A woven billiard cloth made in code (`weaveImage` in `three/models.ts`): a fine 2/2
  twill of 3-px threads, fibre grain, soft fuzz and loose fibres, tiling seamlessly. On the model
  table it is laid over an even dye of the chosen colour, sampled twice at different sizes and
  angles so it never visibly repeats; none of the model's own low-resolution felt is kept.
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
