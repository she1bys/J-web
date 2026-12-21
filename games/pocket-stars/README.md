# Pocket Stars

Pool in the browser, on a 3D table in a deep blue room: 8-ball or 9-ball against one of three
computer players or a friend on the same device, star challenges, and practice on your own. It
runs inside tuckzed at `/games/pocket-stars/`.

The physics, rules, computer players and menus are original and made in code. The table model and
the table sounds come from other people, used under their licences and credited below.
Everything you see in the game is a 3D model rendered with three.js: the table, the balls, the
cue, the aiming aids, and the HUD's pictures too (the balls in each player's rack, the computer
players' faces, the spin ball, the cue in the power bar, the fine-aim roller and the menu's cloth
and cue swatches). The only flat things left are the menu's text, buttons and icons.

## Playing

| | Mouse / keyboard | Touch |
| --- | --- | --- |
| Aim | Drag on the table, tap a ball or a spot, `←` `→` (a third of a degree; hold `Shift` for a fifteenth); in the player's view, drag sideways | Drag on the table, or tap a ball or a spot; in the player's view, drag sideways |
| Fine aim | `↑` `↓`, the mouse wheel (under a degree a notch; `Shift` finer), or the ridged roller | The ridged roller (its whole length is only a few degrees) |
| Shoot | Pull the power bar down and let go, or hold `Space` and let go | Pull the power bar down and let go |
| Spin | `S`, or the white ball at the top right | Tap the white ball |
| Ball in hand | Drag the cue ball | Drag the cue ball |
| Call the pocket (on the black) | Click a pocket: it turns gold and the turn line says "pocket called" (until then the pocket the aim suggests has a brighter white ring) | Tap a pocket |
| Camera: from above, or the player's view | `C`, or the camera button by the menu button | The camera button |
| Pause | `Esc` | The menu button |

**Rules** (8-ball): break from behind the line. After the break, the first ball potted decides the
groups: solids (1–7) or stripes (9–15). Pot all of yours, then call a pocket and sink the black.
Fouls give your opponent ball in hand anywhere: scratching, missing everything, hitting the other
group (or the black) first, or no ball reaching a cushion. Potting the black early, on a foul, or in
the wrong pocket loses. A break must pot a ball or send four to a cushion; the black potted on the
break comes back to the foot spot.

**How the computer plays** (`src/core/ai.ts`). It weighs every legal pot, tries the best few on a
copy of the table and plays the one that drops and leaves the cue ball well. It also plays like a
person:
- **Safeties.** With nothing on, Nova, Orion and Vega play a real safety: of the shots that hit a
  ball of theirs (full or thin, soft to medium) without fouling, the one that leaves you the worst
  next shot, often nothing at all. Pip and Blaze just hit one of theirs.
- **Weighing a pot against a safety.** Orion and Vega check whether a pot still drops with their
  aim a little off either way. One that only drops if it's perfect is given up for a safety, when
  there's one that leaves you nothing. (On your own, in the challenges, they always go for it.)
- **Misses like a person's.** About three misses in five on a cut are too full (aiming at the
  ball rather than past it), the commonest miss there is, and no more misses than before.
- **Taking its time.** A hard shot gets a longer look (up to about 1.7 s), a practice stroke or
  two and a breath before it lets go; an easy one is quick. Blaze never stops to think. Over most
  shots (the break too, and even Blaze) it waggles the cue: a practice stroke, the cue wavering
  off the line and back by up to a degree as it sights along it (`CPU_SIGHT` in `Game.ts`; not
  with reduced motion).

**Rating and the Matched opponent** (`src/core/rating.ts`): every game against the computer moves
an Elo rating that starts at 1000. Each computer player has a fixed one (Pip 800, Nova 1100, Blaze
1200, Orion 1400, Vega 1700), so beating someone above you moves it a lot and losing to someone
below you costs a lot; the first ten games move it further while it finds your level. Pick
*Matched* as the opponent and the computer plays at exactly your rating: `tuneFor` blends the aim
error, power error, shots weighed and position play of the two ladder players either side of it
(on a log scale), wobbling more than Pip below 800. Win and the next one is better, lose and it eases
off; the character nearest your rating takes the chair. A matched game doesn't count on that
character's ladder record or badge unless you were rated at least as high. The results show the
change, Your stats shows the rating and your best, and reaching 1400 wins the Strong player badge.

**Straight pool** (Game: Straight pool; `judgeStraight` in `src/core/rules.ts`, `rerack` in
`src/core/match.ts`): 14.1 continuous, kept simple. Any ball may be hit, but every shot after the
break names a pocket (the pocket call follows the aim, as on the black in 8-ball; tap a pocket to
pick another). A ball in the called pocket keeps you at the table and every ball the shot potted is
a point; balls potted without making the call score nothing and the turn passes. Pots on the
break count with no call. A foul (or the shot clock) costs a point and gives ball in hand. First to
25 wins. When one ball is left, the other fourteen go back in the triangle with the apex empty; the
last ball stays where it is unless it's in the triangle's way (then it goes to the head spot), and
a cue ball in the way comes back to hand behind the line. The panels show each player's points,
and Your stats keeps a straight pool record beside the others.

**Daily missions** (main menu; `src/app/missions.ts`): three small goals a day from a pool of
seventeen (pot 30 balls, win a game of 9-ball, pot 3 bank shots, beat the Matched opponent, pot 10
in the cut trainer, win 3 challenge stars and so on), the same three for everyone on a given day:
they're picked with a random number source seeded by the date, never two about winning games or
two about pot counts. Each pays $40–$70 into the wallet the moment it's done (it pops up like a
badge), and all three pay a $50 bonus and the Mission accomplished badge. Progress counts in any
game, practice or challenge, is kept on this device, and starts again the next day. The page shows
each one's progress and pay; selecting one takes you where it can be done.

**Tournament: the Pocket Stars Cup** (`CUP` in `src/app/App.ts`): three games in a row, 8-ball or
9-ball, free to enter: round one against Pip ($20), the semifinal against Nova ($40) and the final
against Orion ($150). Lose one and you're out. The panel between the pictures names the round; the
results say who's next (Enter plays on) or where you went out, and the final pays out with
"Champion!", a trophy and the Cup winner badge. Your stats counts cups won and your best run, and
the main menu shows the cups beside Tournament.

**The Masters** (`MASTERS` in `src/app/App.ts`): Tournament now offers two cups, and winning the
Pocket Stars Cup opens the second: Blaze in round one ($60), Orion in the semifinal ($120) and Vega
in the final ($400). It plays like the Cup, with its own record in Your stats (Masters won, your
best run) and its own badge, Master.

**League** (Tournament; `src/core/league.ts`, `showLeague` in `src/app/App.ts`): a season against all
five computer players. Six in the league, each meeting every other once over five rounds of three
games: you meet Pip in round one and Vega in round five, one game each, free to play. While you play
yours, the other four play each other, settled by how good each is (`STRENGTH`: Vega beats Pip five
times in six). A win is 2 points; level on points, whoever won the game between them goes above. The
league page shows the table (won–lost, points; each row's results under it) with your next game;
after each game the results say where you stand and how the others' games went. The final table pays
$500 for first, $200 for second and $80 for third, with the League champion badge for the title. The
season is kept on this device between visits; Your stats counts titles and your best finish.

**Party cup** (Two players; `src/core/party.ts`): four names, then a knockout on one device:
players 1 and 2 meet in semifinal 1, players 3 and 4 in semifinal 2, and the winners in the final.
Each match is a two-player game (8-ball or 9-ball, one game or a race, as picked), the panel
between the pictures names the round, and the results say who goes through, with the next match
on the main button; the final ends with "Champion!" and a trophy, and New party cup starts again
with the same four. A match in progress is kept like any game, so it can be continued.

**Watch two play** (Play the computer, `showWatch` in `src/app/App.ts`): pick the rack and two
computer players (who breaks, and who they play), then sit back. Both seats are played by the
computer with their own faces and banter; the power bar, aim tools and spin are hidden, F (or the
2× button) runs the game at double speed (`Game.pace`), and Esc stops. Nothing counts toward your
record, badges or XP.

**9-ball** (pick it with Game on the Play the computer and Two players menus; remembered): nine
balls racked in a diamond, the 1 at the front and the 9 in the middle (`rackNine` in
`src/core/physics.ts`). The cue ball must hit the lowest ball on the table first; any ball potted
on a legal shot keeps you at the table, and the 9 down on a legal shot wins, even off the break or
in a combination. Fouls (scratch, the wrong ball first, nothing hit, no cushion after the hit, a
weak break) give ball in hand anywhere, and a 9 potted on a foul comes back to the foot spot. The
scoreboard shows the balls still up, lowest first, with the one to hit ringed. The rules of every
game are in `src/core/rules.ts` (`judge` picks the right ones from `RulesState.game`).

**10-ball** (Game on the same menus; `rackTen` in `src/core/physics.ts`, `judgeTen` in
`src/core/rules.ts`): ten balls in a triangle of four rows, the 1 at the front and the 10 in the
middle. As in 9-ball, the lowest ball goes first and any ball down on a legal shot keeps you at the
table, but the 10 is called like the black: it wins only as the last ball, in the pocket you tap
(the computer calls its own). A 10 down any other way, on the break, early in a combination, on a
foul or in the wrong pocket, comes back to the foot spot; in the wrong pocket it also ends your
visit. Your stats keeps a 10-ball record beside the other two.

**Challenges** (`src/core/challenges.ts`): twenty-five set layouts in two chapters (and seven position drills after them), from a
dead-straight pot to clearing seven solids round the black, then a thin cut, both middle pockets,
the four corners, balls frozen on the rail, a run of six in order and an open table of ten. Pot every ball (any shown dimmed must stay up) before the shots run
out; fewer shots, more stars (par or fewer for three, one more for two). A plain miss only costs
the shot; a scratch, a ball that must stay up going down, or (in the in-order ones) a ball down off
the wrong first hit ends the try. Each opens when the one before has a star; the best stars are
kept (`loadStars` in `src/app/store.ts`). The layouts are made from the pockets' mouths, and
`tests/challenges.test.ts` checks each is fairly set up and that the hard computer can clear it in
its shots. The Challenges screen shows today's table and the three chapters (First shots, Harder
tables, Position drills; `CHAPTERS`), each with its stars won, and starts on the one you're working
through; a chapter opens its own list.

**Motion and access**: Motion, in Settings and help, is Like this device (the device's
reduce-motion setting), Full or Reduced. Reduced (the `calm` class on the page, `Table3D.calm`)
holds the markers on the cloth still (the drill ring, the ball-in-hand ring, a called pocket),
makes the player's camera cut to each view and turn with the aim at once instead of gliding,
and turns the screen's animations off; callouts, badges and "You win!" still come and go, as a
plain fade in place (before this, on a device asking for less motion they never showed at all).
A still table is then drawn a couple of times a second, not thirty. The menus are a listbox of
options, each read as "label, value" (an option row's arrows are only for the pointer; left and
right change it), the page is one `main` landmark, the power bar and fine-aim roller are named
groups, the turn line, callouts and chat bubbles are live regions and the results take focus.
Pinch zoom is no longer blocked by the page (the table itself still takes every touch).

**The menus**: the main menu only holds places to go (playing, challenges, practice, missions,
stats, the shop). Sound, vibration, the power bar, graphics, motion and How to play are in Settings
and help, which the pause menu opens too (the pause menu keeps the camera and the aiming lines, which
you change mid-game). In Play the computer and Two players, Start game comes right after the
options; watching two computer players and the party games are below it. Behind the main menu
the computer plays itself, and the camera circles the table slowly (once round in about a minute
and a half), a little above it and rising and falling a touch, in the room's light with the lamp
beams showing (`orbit` in `table3d.ts`; with reduced motion, the plain view from above).

**Position drills** (challenges 26–32, a track of their own that opens with a star on the first
challenge): one ball to pot and a gold ring on the cloth, and the shot that clears the table must
also leave the cue ball stopped in the ring (`inTarget` in `src/core/match.ts`, checked in
`finishShot`; the ring is `target` in the rules state). Potted with the cue ball outside it, the
try's over: "Potted, but the cue ball missed the ring". A stop shot, follow, screw back, a draw into
the middle pocket, a long draw, the tangent line off a cut, and a cut that brings the cue ball off
a cushion. Each ring is where a sound shot of the kind leaves the cue ball; the test searches power
and spin along the potting line and wants several shots that do it, but fewer than half the pots.
The ring breathes gold, and lights green while the cue ball rolls through or stops in it. The panel by your picture counts the shots left; the results drop the stars in one by
one, with Next challenge and Try again.

**First-game tips** (`src/app/coach.ts`): a new player's first game shows three short tips, each
in a card pointing at what it is about: aim (drag on the table, or the arrow keys), then power (the
bar), then spin (the ball in the corner). Each goes as soon as it has been done; Skip tips ends
them. Anyone who has played before (shots or games on record) doesn't get them, and How to play
can turn them back on for the next game.

**Practice**: a full rack on your own: break and clear the table. The cue ball can be played where
it stops (a scratch puts it in hand) or moved before every shot (Cue ball, on the Practice menu).
Z, or the arrow on the near rail, takes the last shot back (up to fifty). Clearing the table
records how many shots it took.

**Cut trainer** (Practice; `src/core/cuts.ts`, `src/ui/cutChart.ts`): twenty set cuts, four in each
band of angle (0–15°, 15–30°, 30–45°, 45–60°, 60–75°), shuffled. Each puts the 1 and the cue ball on
the table with the pocket to use lit gold (only that one), the status line naming the cut; the ball
must go in that pocket. `cutLayout` builds a layout from the pocket out: the 1 within reach of the
pocket's mouth, the ghost ball behind it, and the cue ball back along a line turned by the cut, all
on the cloth (the tests check every band can be made by aiming at the ghost ball). After twenty, the
results chart how many went in at each band this session, with a mark for your rate over every
session (kept on this device; the stats page shows it too). No hints and no shots back.

**Miss coach** (`src/core/missCoach.ts`): in practice and the cut trainer, a pot that misses gets
a line on why. The shot is played again from the table as it was struck, watching the moment the
cue ball meets the first ball: the way that ball leaves, against the line to the pocket it was
nearest to heading for (the lit one in the cut trainer), gives how many degrees it missed by and
whether to hit it thinner or fuller (or cut it the other way). A ball sent on line that still
stayed up either stopped short ("a bit more pace") or rattled in the jaws. Kicks, balls knocked
off line by another ball and shots at no pocket in particular get no comment. Longer lines like
these wrap onto two lines on a phone rather than being cut short.

**Bank trainer** (Practice; `src/core/banks.ts`): ten one-cushion banks. Each puts the 1 and the
cue ball on the near half with the pocket to use lit gold; the 1 has to come off the far long
cushion and drop in that pocket. `bankLayout` builds each one backwards: it mirrors the pocket's
mouth in the far cushion, sends the 1 along the line to that reflection (meeting the rail well
clear of the pockets), puts the cue ball behind it, then plays the shot through the real physics
over a small fan of aims and speeds and keeps the layout only if one of them goes in (the tests
check 25 layouts, each made off a cushion). The results give the count out of ten, with the best
kept on this device and shown on the stats page. No hints and no shots back.

**Killer** (Two players; `src/core/killer.ts`, `showKiller` in `src/app/App.ts`): the pub game for
two to six on one device. Everyone starts with three lives and plays one shot a turn, in order: pot a
ball (without a foul) and you're safe, miss or foul and you lose a life, and with none left you're
out. The scoreboard shows whose shot it is with their hearts and the balls still up, the panel
beside it how many are still in, and a line after every shot says who lost a life and who's next.
A cleared table is racked again for the next player's break. The last one left wins; the results
list everyone in the order they finished. Like 3-ball, it isn't kept to continue.

**3-ball** (Practice, or Two players; `src/core/threeBall.ts`, `showThree` in `src/app/App.ts`):
a quick game scored like golf. Three balls are racked in a small triangle on the foot spot; you
break from behind the line and clear them in as few strokes as you can. Every shot is a stroke, and
a foul (a scratch, or missing everything) costs one more; the panel between the pictures counts them.
On your own ("Just me") it keeps your best; with two to four players, each breaks a rack of their
own in turn, the results show the table so far and who's next, and the fewest strokes wins (level
players share the place). No hints, no shots back and no moving balls, and it isn't kept to continue.

**Shot preview** (practice; P, or the pause menu; `src/core/preview.ts`): while you aim, the shot is
played out ahead of time on a copy of the table, with the spin and the power as they're set (before
the power's pulled, at your last shot's), and the real paths are drawn: the cue ball's, and the
first ball it hits, off cushions and all. With the physics the same every time, the preview is
exact, so it's a way to learn what draw, follow and side really do. It's worked out again at most
ten times a second as you turn or pull, and it's only in plain practice (not the trainers, 3-ball,
killer or time attack). The setting is remembered.

**Time attack** (practice): three minutes to pot as many balls as you can
(`src/core/timeAttack.ts`). The clock, in the middle of the scoreboard with the count under it,
starts with the break and stops while the game is paused; the last ten seconds go red, pulse and
tick. A cleared table is racked again for a fresh break, and a scratch costs ten seconds. When the
time's up a shot still rolling plays out and its balls count. The best count is kept (Your stats,
and a tag on the menu), 20 in one go wins "Against the clock", and the result can be shared. There's
no taking shots back or moving balls in it, and it isn't saved to come back to.

A scratch that sinks the last ball with it brings that ball back up on the foot spot, so a rack
never ends with nothing on the table and nothing won.

**Free table** (practice): M or the four-way arrow on the near rail frees the table. Then a ball
dragged, any ball and the cue ball too, goes where it's let go (`canMove` in `src/core/match.ts`:
on the cloth, clear of the others; a spot that isn't snaps back to the last one that was). A bar
on the far rail (on the near one, upright) shows the balls potted: tap one and it's back on the
foot spot, or as near it as there's room (`bringBack`). Done, or simply playing a shot, ends it.
Each move is taken back with Z like a shot. A table changed by hand is marked (`arranged` in the
rules state), and clearing it then sets no record and wins no clearance badges or XP.

**Table links**: the share button on that bar (or Share this table, in the pause menu in practice)
makes a link to the table just as it stands: `?table=` and a code of at most 57 characters
(`src/core/layout.ts`: each ball still up as its number and where it is to half a centimetre,
packed into URL-safe base64). Opening the link starts practice on that table with the cue ball
where it was left, for a friend to try (asking first if it would throw away an unfinished game),
and takes the code back out of the address so a reload doesn't set it again. A code that isn't a
table (no cue ball, nothing to hit, a ball twice, off the cloth or in another ball) just opens the
menu; balls a hair into each other from the rounding are eased apart.

**Hints** (practice and challenges): H or the question mark on the near rail asks the hard computer
for its best shot (`planShot` with `exact`, in the worker): the cue turns to its line, the spin is
set, and a dashed gold mark on the power bar shows how hard to hit.

**Replay**: R or the replay button on the near rail plays the last shot again exactly as it went
(the physics is deterministic: the replay starts from a copy of the table as it was struck), with
a rose frame round the picture and "Replay" on the turn pill; then the table is back as it is.
Each ball draws its path behind it as it rolls, in its own colour (the cue ball's white): the
whole path for the cue ball and the balls the shot pots (known before it starts, by playing it
ahead on a copy), and a short comet's tail for the rest, so a break doesn't turn to spaghetti.
Highlights are played the same way. The replay is filmed as television shows a shot again
(`three/tvCamera.ts`): down low behind the cue ball as it's struck, then after the ball that
matters (the fastest object ball, else the cue ball) from a little above and behind it, the
picture leading it a touch, easing round as it turns; as a ball that goes in nears its pocket, a
cut to a camera low behind that pocket to watch it come in and drop, and a cut back to whatever's
still rolling (with reduced motion, the replay keeps the camera you play with).
Press it again to stop. It changes nothing: the rail, the potted balls and the score stay put.

**Shot clock** (on the same menus): off, 30 or 15 seconds a shot. A bar drains under the picture
of the player to shoot, turns red and ticks for the last five seconds, and stops while the game is
paused. Running out is a foul (`timeOut` in `src/core/rules.ts`): ball in hand for the other
player, or their break from behind the line if it was the break. The computer has no clock.

**Races** (Match, on the Play the computer and Two players menus): one game, or a race to 2, 3
or 5 racks. The racks won sit big in the middle of the scoreboard; the break goes back and forth;
the next rack is set up and saved the moment one ends, so leaving between racks loses nothing.
A bet, the computer's record and the results screen (with the final score) are settled once, at
the end of the match. Cup rounds stay single games.

**The game in numbers** (`src/core/matchStats.ts`): the results screen shows, under each player,
the balls they potted, their best run in one visit and their pot rate (the share of their shots
that put a ball down without a foul). They are saved with an unfinished game, so Continue keeps
them.

**Your stats** (main menu; `loadCareer` in `src/app/store.ts`): games won against the computer
(8-ball and 9-ball, and against each player), balls potted and how many of your shots put one
down, your best run in one visit, your longest pot (how far the ball rolled to the pocket), fouls,
practice racks cleared and your fastest, and challenge stars. Only your own shots count.

**Watch the game** (the replay button on the results; `reel`, `watchReel` in `src/app/App.ts`): every
shot of the rack just played is kept as it was struck (the table, where it was aimed, how hard, the
spin, who played it). After a game, the button plays them all back in order on the table at double
speed, captioned "Shot 5 of 23" with the player's name; Back or Esc stops it, and the results come
back as they were. With the physics the same every time, each shot plays out exactly as it did.

**Highlights** (Your stats; `src/app/highlights.ts`): every shot of yours that gets a shout (a
double or more, a combination, a bank, a kick, a long pot) is kept to watch again, the best twelve:
when the list is full the lowest shout goes, the oldest of those first. The physics plays a shot
out the same way every time, so what's kept is the table as it was struck and the stroke (aim,
power, spin), a few hundred bytes. Picking one plays it on the table behind the menus
(`Game.showcase`, which runs it like a replay), with what it was, who played it and where, and a
Back button (or Esc); then the list again.

**Highlight videos** (`src/ui/clip.ts`): while a highlight plays, the table's canvas is recorded
with the browser's own `MediaRecorder` (MP4 where the browser can make one, as Safari and recent
Chrome can, WebM otherwise). When the shot has played out the panel offers **Save video**: the
phone's share sheet where it can send files, a download otherwise. Leaving early (Back or Esc)
throws the recording away, and where a browser can't record a canvas the highlight just plays as
before.

**The shop** (Table and cue): the five first cloths and four first cues are everyone's; five more
cloths and six more cues are bought with winnings ($100 to $750) or won with challenge stars
(Champion gold cloth and Champion cue at 30, the Superstar cue at 45). Flicking through them
tries each one on the table behind the menu, with its price or the stars it needs; a Buy row
takes the money (`addOwned` in `src/app/store.ts`), and leaving puts back anything not yours.
Every new challenge star also pays $10 into the wallet, so an empty wallet can be filled again.

**Sharing** (challenge and daily results): the square button after the others shares a line like
"Pocket Stars · daily challenge, Tuesday's table: ★★★ in 4 shots" with a link, through the
phone's share sheet, or copies it where there's none (the button turns to a tick).

**Daily challenge** (top of Challenges; `dailyChallenge` in `src/core/challenges.ts`): a new layout
every day, built from the date alone so everyone gets the same table: three to five balls, each a
short way out from a pocket, and on some days the black as well, which must stay up. You get as
many shots as there are balls plus three; one shot a ball is three stars. Stars are kept per day
(`loadDaily`), each new one pays $10, and clearing it on consecutive days builds a streak, shown
on the menu and in Your stats; seven in a row wins the Every day badge.

**The winning ball in slow motion** (`winningMoment` in `src/game/Game.ts`): as the cue strikes,
the shot is played ahead on a copy of the table (the physics is deterministic, so the copy goes
exactly as the shot will) and judged. If it wins the game (the black, the 9, the last ball of a
rack or a challenge), time slows to about a quarter round the moment that ball drops, black bars
close in top and bottom, and then it all comes back up to speed.

**Rooms** (Table and cue; `ROOMS` in `src/app/store.ts`, `setRoom` in `src/game/three/table3d.ts`):
where the table stands. Each room recolours the lamps, the sky and floor light, the colour beyond
the table and the dark it fades into from a player's eye, and lays its own floor (drawn once on a
canvas: a carpet weave, stone or clay tiles, boards, or a glowing grid) that glows a little of
itself so it shows outside the lamp's pool. The club is everyone's; Midnight ($150), Neon bar
($300), Sunset terrace ($400) and Arctic hall ($500) are bought, and the Royal room is won with 20
challenge stars.

Rooms are silent: there is no background sound, only the table itself (balls, cushions,
pockets). Sound, in Settings and help, is On or Off.

**Callouts** (`src/core/callouts.ts`): a great legal pot is called across the table with a bright
flourish: a double, triple or more, a combination (the ball was sent in by another ball), a bank
(it came off a cushion on its way in), a kick (the cue ball went off a cushion before it reached a
ball), or a long pot (a metre and a half or more to the pocket). The words drop in letter by
letter, each overshooting and landing a beat after the one before, then a shine runs across them
(`showCallout` in `App.ts`; read out whole by screen readers), and a thin streak of light flares out
across them as they land. A happy "You win!" gets a shine too, and behind it soft, feathered rays of
warm light turn and little gold stars burst out, twinkle and fall away (`celebrate`). A foul makes
the edges of the screen pulse red twice. Smaller touches: a new message in the turn pill slides up
into place, the race score pops as a rack is won, a HUD button that comes on (undo, hint, replay)
pops in, and after a shot the power bar drains back down and its cue slides back up rather than
jumping (eased in `paintPower`, frame by frame: while it's pulled the bar follows the finger
exactly; a CSS transition on a registered property didn't always redraw on phones). A menu option's new value slides in
from the side it was flicked to (the shared menu marks the way, `ui-flick-l`/`-r`); setting spin
gives the spin button a small pulse; a called pocket's ring pops out a little and settles; when the
groups are decided each player's balls deal into their rack one after another; and in 9-ball and
10-ball the lit ball to hit pops when it changes (the HUD is redrawn often, so these carry a
negative start time, `--t0`, and run on where the last redraw left off). Going from the menu into a game, the camera glides down
from the circling view in the room into its place over the table, turning to look straight down,
the room fading only as it arrives (`fly` in `table3d.ts`). And a few more: the columns of the
charts (recent form, the cut trainer) grow up from the axis one after another; the spin picker
opens with a small pop; the shot clock slides out from the left as a turn begins; the speed button's
1× / 2× pops as it changes; and a highlight's card and the free-table bar rise into place.

**Vibration** (`src/ui/haptics.ts`): on phones that can, a light tap as you strike (firmer the
harder the shot), a bump as a ball drops, a double knock on your foul and a long buzz on a win.
Vibration, beside Sound in Settings and help, turns it off; elsewhere the row isn't shown.

**Your level** (`src/app/xp.ts`): XP for each ball you pot (10), each game against the computer
(20, plus 60, 120 or 220 for beating Pip, Nova or Orion, times the racks in a race), a cleared
practice rack (80), each new challenge star (30), the daily challenge (50) and each new badge
(100). Each level takes 50 more than the last (100 for the first); every new level pops up like a
badge and pays $25. Rookie, then Regular at 5, Hustler at 10, Shark at 15, Pro at 20, Master at
30 and Legend at 40. The results screen shows your level, the XP the game brought and the bar
filling; Your stats has the details.

**Recent form** (Your stats; `src/app/form.ts`, `src/ui/formChart.ts`): your last 20 games against
the computer, charted oldest to newest. Each column is as tall as the share of your shots that potted
a ball in that game, coloured by the result (won coral, lost blue; the pair is checked for
colour-blind readers), and hovering or tapping one names the opponent, the game, the day and the
balls potted. The row shows your last five results (W L W W L), and the page says how many you won
and how your potting in the last five compares with the games before.

**Achievements** (`src/app/achievements.ts`): thirty-five badges (first pot, a double, a bank, a
combination, a kick, a long pot, runs of five and eight, beating each of the five computer players, winning the
cup, the Masters and the league, all three daily missions, a break and run, fourteen in a row in straight pool, beating a player rated 300 above you, a rating of 1400, the 9 on your break, a 10-ball win, 3-ball in two strokes, 18 of 20 in the cut trainer, clearing practice racks, 20 balls in a time attack, every position drill
cleared and every one on three stars, challenge stars (15, 45 and every one), a week of daily challenges, $500 in the wallet). A new one slides down at
the top with its name; Your stats lists them all, with the day each was won.

**Computer players**: Pip (easy), Nova (normal), Blaze (wild), Orion (hard) and Vega (expert). Blaze opens once you've beaten Nova, and Vega once you've beaten Orion; until then they show as locked. Blaze weighs pots about as well as Nova but hits them far too hard (`force` in `src/core/ai.ts`), so balls fly everywhere; Vega weighs more shots than Orion, aims almost perfectly and always plays for the next one. They look at every legal ball and
pocket, keep the shots with a clear path and a sensible cut, try the best ones on a copy of the
table, and play the one that pots a ball and leaves a good next shot. Easier levels look at fewer
options and aim less precisely. They think in a Web Worker, so the table keeps moving.

**Money**: you start with $100 (the green dollar sign, `moneyIcon` in `src/app/wallet.ts`). Before a
game against the computer you pick a bet (or no bet; only amounts you have are offered). The bet
leaves your wallet when the game starts and is shown under the turn line; win and you get double
back, lose and it's gone. On the results, money won counts up in the pot from nothing, quickly
then slowing to the last dollar, each step a tiny tick, while the wallet in the corner ticks up
with it and gives a little bump as the last lands (`countUp` in `screens/results.ts`; cup and
league prizes too; with reduced motion, the sums straight away). A continued game keeps its bet. Starting a different game, or a new rack
from the pause menu, while one is unfinished counts as losing that bet; New rack always asks first
("Yes, lose $10" / "No, keep playing", with the cancel selected), saying what goes and what the new
rack will take, in two-player games too. The pause menu shows the wallet. Two-player games are never
for money. The wallet is kept on this device for now (`src/app/wallet.ts`, the only file that reads
or writes it), ready to move to your account.

**Layout** (`layout` in `src/app/App.ts`): lying down (a computer, a tablet, a phone on its side)
the scoreboard runs across the top: each player's name bar with their rack of balls under it,
beside their framed picture (the one to play lit up), and between the two pictures the pot (the
winnings at stake, or Friendly / VS). The pause button sits top left and the spin ball top right
with the camera button under it. The table is centred and as big as it fits; the tall power bar
is in the left margin, and in the right one the return rail comes out of the table with the tall
fine-aim roller just past it (Power bar: On the right, in the main and pause menus, swaps the two
for left-handed play, the power bar stepping down clear of the corner buttons; upright, the two
swap rails). Whose turn it is shows in a pill on the near rail, right of the
middle pocket, and messages show for a moment in its place. Sizes follow the screen (`--av`, the
pictures' size). Each player has a colour (you cyan, the opponent coral: `--c0`, `--c1`): it
lights their name bar and picture frame when it's their shot, and as the turn passes a band of
light in their colour runs out along their name bar from their picture, which gives a little pop
(`sweepTurn` in `App.ts`). The pictures react to each shot in a two-player game: a hop for a pot,
a shake for a foul (or the game lost), a droop for a miss, and a computer player's face smiles or
frowns for a moment too (`react` in `App.ts`; not with reduced motion). The pot says "Prize" over the winnings. The power bar
is a dark well under its percentage, with marks at each quarter and a small arrow nudging down
until you pull; pulled, the header turns cyan and a bright edge marks the power. The fine-aim
wheel is shaded into its ends with arrows top and bottom, and both light a cyan frame while held.
The square buttons have a fine frame and give a little when pressed. At the start of a game the
scoreboard drops in and the side tools slide in from the edges. A new game between two opens
with the players squaring up (`versus` in `App.ts`): a band in their two colours opens across the
table, their pictures and names sweep in from either side, VS slams down between them with a flash,
the game and the prize under it (speed lines rush in along the band, the card jolts as VS lands, and a
sheen runs across the band), then they part and the HUD comes in (under two seconds; the game
waits for it, a tap or a key skips it; not with reduced motion). On a phone held upright the scoreboard takes two rows (pictures and pot, then
names and racks), the table takes the whole width, and the power bar and the aiming tools sit on
its long rails between the side pockets and the bottom corners, so they cover no cloth. The player's view on a tall screen draws the lower part
of a taller picture (`playerLens` in `three/table3d.ts`), so the table, not the room above it,
fills the screen; with a cushion close behind the cue ball the camera steps in and looks down over
the rail. In the player's view the aiming lines are drawn over the balls, so a ball close in front
can't hide them. During the break the head string is drawn, with the area behind it lit faintly.
**The finish** (the last section of `src/styles.css`): one look for every screen. Panels are deep
glass (`--glass`) with a fine edge and a faint highlight along the top, like the power bar.
Rose gold (`--rose`, `--rose-grad`, `--rose-rule`) marks what's prestigious: the pot (a
rose-gold-edged plaque, the prize in rose gold, a slow glint crossing it; the dollar mark itself
stays green, `moneyIcon` in `src/app/wallet.ts`), the menus' headers (rose-gold lettering over a
rose-gold rule), the chosen menu row (lit from the left with a rose-gold bar and a small chevron,
instead of a white block), the keys, the main buttons (solid rose gold with a passing glint; the
others rose-gold-edged), the chat, and the winner on the results screen and the "You win!"
banner. The title is a white-to-silver gradient with the subtitle in rose-gold small capitals
after a short rule. The turn pill and messages are plain glass with just their words. A new page of the
menus comes in with its header bar wiping across and its rows sliding in one after another (the
same page shown again stays still), and the chosen row's light glides from row to row as the
choice moves (`glide` in `App.ts`). The menus
share their layout with the other games (`packages/shared/ui/ui.css`); this finish is Pocket
Stars' own.

**The end of a game**: "You win!" swells across the table, then the results: both players face to
face (they slide in from their own sides, VS slams down between them, their numbers pop in and
count up, and "Winner" stamps down over the winner with a shine across it, and money won flies
out of the pot as gold coins arcing up into the wallet while the sum counts; not with reduced
motion), "Winner" over the winner's picture, VS and the pot between them (what you won, or the bet
you lost, or your record against that opponent), and buttons for the main menu (Esc), Play again
(Enter) and, against the computer, Change opponent. Pausing stops everything: the balls, the cue and the computer's turn wait until you go back
to the game (`paused` on the game, set while a menu is over it). Quitting (or closing the page) in
the middle of a shot plays it out at once and judges it (`finishNow`), so the saved game is where
the balls really stopped and a shot can't be taken back. A Space-held shot is dropped when a menu
comes up or the window loses focus, and letting go of the power bar under a menu plays nothing. The controls and menus are solid enough that the
cue and the table don't show through, and the game fades back behind a menu; on a short window a
long menu drops its big title and tightens its rows. A menu's description box keeps the height of
its longest text (`fitDesc` in `packages/shared/src/menu.ts`), so the panel never moves as the
selection does, and a click lands on the row you pointed at. Esc in a submenu comes back to the row you
left from.

**Quick chat** (`src/app/chat.ts`, `openChat` in `src/app/App.ts`): a small speech button sits
beside each name bar. Yours opens a panel under your picture with two tabs, Faces (16 emoji) and
Lines (short phrases like "Good luck!" or "Nice shot!"); picking one shows it in a bubble under
your picture for a few seconds. T opens it from the keyboard (in a two-player game, for whoever is
to play), arrows move, Enter sends, Esc or a click outside closes it. The computer reacts to the
game in its own voice (a win, a loss, fouls, good runs: chattier when easy, quieter when hard) and
often answers what you send; its button mutes it (kept in settings as `muteChat`). Bubbles make a
soft two-note chime.

Unfinished games are kept on the device ("Continue" on the menu, or "Jump back in" in the
launcher), along with your record against each computer player.

### Controllers

`src/ui/gamepad.ts` reads a game pad (the browser's standard mapping) each frame. Its buttons are sent
in as the keys the game already knows, so every menu, the results and the table work as they do from
a keyboard: the d-pad (and the left stick in menus) are the arrows, A is Enter (select; held at the
table, it charges a shot like Space), B and Start are Escape, X spin, Y camera, View the replay, and
the bumpers the finest turns (Shift with an arrow). At the table the left stick turns the cue
smoothly (slow near the middle, up to 1.6 radians a second at the edge), and the right trigger sets
the power as it's squeezed; let go and the shot is played at the most it was squeezed. How to play
has a Controller page.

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
dark funnel (`pocketCups`): the width of the hole at the lip, narrowing to a throat (`THROAT_R`)
below, black at the bottom, deep brown at the lip and unlit, so the pockets read as deep round holes. Checked by drawing the physics over a render: the game's cushion lines lie on
the model's cushion noses and jaws, so balls bounce exactly where the cushions are drawn, and its
pockets on the model's holes (about 10.5 cm across). The catching circles of the corner pockets
sit a little deeper than the holes as drawn, so each pocket also knows where its visible hole is
(`hole` in `core/table.ts`): a ball whose centre comes over it tips in, so none can stop hanging
over a hole (one can still rest on the lip, as on a real table).

### Feel

- **Power and speed.** The pull sets the cue ball's speed at real shot speeds (`shotSpeed` in
  `src/core/physics.ts`, measured ranges in brackets): a quarter pull is a soft 1 m/s (0.5–1),
  half a medium 2.5 m/s (1.5–3), three quarters a firm 4.7 m/s (3–5), and a full pull a 7.5 m/s
  break (7–11). The curve, power^(1.38 + 0.37·power), is gentler at the soft end than a plain
  power law, so a 15% pull still sends the ball half a metre a second. The shot keeps the line it
  had when the cue started forward, whatever the pointer does meanwhile (`lastShot` on the game
  records each one: aim, power and spin). The cue drives forward from where it was pulled to the ball before it goes,
  quicker the harder the shot (`strokeTime`: the tip moves at about 1/1.6 of the ball's speed,
  speeding up all the way). It doesn't stop there: it follows through past where the ball was,
  5 cm on a touch shot up to 22 cm on a break (a few more on a draw shot, played by pushing on
  through low), easing to a stop in an eighth of a second, held a moment, then faded away
  (`followThrough` in `Game.ts`). The tip never catches the cue ball: on a soft shot, or with the
  ball frozen to another, it stops just behind it, and if the ball comes back at it (screwed back
  off an object ball), the cue is taken away at once. As the tip strikes, a little blue chalk
  puffs off it, spreading and settling as it fades (more and further on a firm shot), and the
  first contact of a hard shot, a break above all, glows for a moment where the balls meet
  (`three/effects.ts`; neither with reduced motion). A ball in hand is picked up: while you drag
  it (or the computer slides it into place, or you move a ball on a free table) it is held 2.5 cm
  off the cloth, a touch bigger from above, its shadow falling further off and spreading; let go,
  it drops and bounces once or twice on the cloth before it settles (`liftOf` in `table3d.ts`;
  not with reduced motion). Each new rack is racked before your eyes: the balls roll in from
  around the foot of the table one after another, slowing and turning as they come, into a
  wooden triangle that lifts away once they are packed (9-ball's diamond and the other racks
  come in without the frame), and straight pool's fourteen are racked the same way when they come
  back (`three/racking.ts`; your first shot cuts it short, and not with reduced motion). The
  cushions give: where a ball meets one, the rubber's nose is pushed back (up to most of a
  centimetre on a hard bank) and springs out again past where it was before it settles, and a firm
  ball off a pocket's jaw sets the jaw shaking for a moment (`cushionHit` in `table3d.ts`, moved in
  the table model's vertex shader; the model's long cushions are split into short triangles for
  it, by `three/refine.ts`, without opening any cracks, and that finer table, ten times the
  vertices, is drawn only while a cushion is giving). A fast ball leaves a soft trail of its own
  colour behind it (white for the cue ball) that follows the way it really came, round a cushion
  or along a curve, tapering to nothing, longer and brighter the faster it goes; as the ball slows
  below about 1.7 m/s the trail draws in after it (`three/streaks.ts`). A ball dropping into a
  pocket sends two soft waves of warm light out across the cloth from it, the second a beat
  behind, and a firm pot throws a few gold sparks up out of the pocket that arc and fall back
  (`potGlow` in `table3d.ts`, `ring` in `three/effects.ts`), and a hard break
  gives the camera a quick, small shake that dies away in a third of a second (`shake`; none of
  these with reduced motion). Cloth, ball and cushion values are measured ones (rolling resistance
  0.015, a medium-slow cloth); `tests/stroke.test.ts` and `tests/physics.test.ts` check the
  speeds and that more pull always means a faster, longer shot.
- **Aiming lines.** Thin white lines (under 2 px) with a fine black outline (`three/ribbon.ts`, sized in screen
  pixels), as in a top-down pool game: from the cue ball to a ring where it will touch, then two
  short straight lines (`shotGuide` in `src/core/physics.ts`). The object ball's runs along the
  line of centres, longer the fuller the hit; the cue ball's runs along the tangent, longer the
  thinner the hit, and there is none on a full hit. Aimed at a cushion first, a short line shows
  the bounce (none into a pocket's mouth). Each stops at the first ball or cushion in its way;
  nothing bends. The Aiming lines setting (pause menu) makes the two after-lines long or short, or,
  on Basic, leaves them off: only the line to the ring, for players who'd rather judge the rest.
  As you aim, a soft pulse of light glides slowly down the line to the ring (half a metre a
  second), which lights up and swells a little as it arrives, then the next after a short pause
  (`three/aimFlow.ts`); six seconds after the aim last moved it stops, so a still table isn't redrawn (not on a foul aim, nor with reduced motion). At the
  start of each turn the lines fade in over a quarter of a second rather than popping on.
- **Gravity.** Standard gravity, 9.80665 m/s² (`G` in `src/core/physics.ts`), for the cloth's
  friction and for balls falling into pockets.
- **Pockets.** A potted ball isn't animated along a fixed path: `three/pocketDrop.ts` carries on
  from where and how fast it went in, in 3D, with gravity, the round lip of the hole, the back of
  the pocket and the ball's spin. A slow ball creeps to the edge and tips over it; a fast one is
  checked at the back of the pocket. It drops and is steered down the funnel to its throat. The ball
  never fades or turns see-through. It stays solid and goes dark from the bottom up as it sinks below
  the cloth (`uSink` in the ball shader darkens whatever lies under the table top), as a real ball
  falls out of the lamp's light. Its shadow on the cloth fades as it drops
  (`tests/pocketDrop.test.ts`: it never jumps back up onto the rail, stays inside the pocket once
  below the cloth, falls about as fast as a dropped ball would, finishes down the funnel, and a ball
  that only just trickles in is still gone before the drop ends).
- **Light and balls.** A warm yellow lamp over the table, the room dark around it (a vignette over
  the picture, `.vignette` in `styles.css`). The balls are shaded like the balls in a top-down pool
  game (`ballMaterial` in `three/models.ts`): true colours, lit from the top left and darkening
  gently to the bottom right edge so they look round, with a satin finish that doesn't shine (only
  a faint, soft hint of the lamp, no bright spot, no reflections, no glare, and white parts never
  brighter than the ball's own colour). In the player's view they are polished: a small, sharp
  reflection of the lamps, a soft sheen round it and a faint warm rim. Their pictures are 1024 ×
  512 with the numbers sampled smoothly (`ballTexture`): as sharp as the balls are ever seen, at a
  quarter of the memory of 2048 × 1024 (16 balls at that size held 170 MB).
- **The cue.** Built in sections like a real one (`buildCue` in `three/models.ts`): a chalked
  leather tip, an ivory-white ferrule, a long maple shaft with fine grain and a light clearcoat, a
  steel joint, then the butt: a forearm with four inlaid points edged in the cue's colour, rings,
  an Irish linen wrap, a sleeve and a rubber bumper. Every texture is drawn in code.
- **Ball shadows.** On the model table the cloth's own shader draws them (the balls cast none into
  the shadow map): a soft dark fade round where each ball sits, darkest at the touch and dying away
  about a ball's width out, leaning a little away from the nearer lamp. No outline and no hard edge.
- **Potted balls at the top.** Each player's balls sit in a row of round sockets under their name;
  a potted ball leaves its socket empty. Under the pot, a box shows the balls the shot has potted
  as they drop, until the next shot: each one rises out of its pocket and arcs up over the table
  into its place there, landing with a little bounce (`flyUp` in `App.ts`, from where the camera
  shows the pocket; with reduced motion it just appears).
- **Two cameras** (the camera button, `C`, or Camera in the pause menu; remembered). *From
  above*: straight down, the plane through the balls lined up exactly with the 2D screen mapping.
  *Player*: someone standing at the table (`three/camera.ts`): behind the cue ball, eyes 40 cm
  above the cloth, looking down the shot and turning with the aim; when the ball is struck it
  rises to a view of the whole table, every pocket and ball in the picture and clear of the HUD
  (`wholeTable`: the nearest distance that fits the rails' corners, slid along the table so it sits
  centred even with a tall screen's offset lens), looking across from the long side behind the
  shot on a wide screen and down the length on a tall one (`watchSide`), then walks round to the
  cue ball for the next shot, every move eased (smootherstep, 0.9 s). Taps and drags hit the table through the 3D camera either way (`Table3D.pick`), so
  aiming at a ball, placing the cue ball and calling a pocket work the same; in the player's view
  a sideways drag turns the shot. The room fades into darkness, and the return rail is put away
  (the top bar shows the potted balls).
- **Cloth.** A woven billiard cloth made in code (`weaveImage` in `three/models.ts`): a fine 2/2
  twill of 3-px threads, fibre grain, soft fuzz and loose fibres, tiling seamlessly. On the model
  table it is laid over an even dye of the chosen colour, sampled twice at different sizes and
  angles so it never visibly repeats; none of the model's own low-resolution felt is kept. It has
  relief: the weave's slope tips the cloth's normal, so the lamps catch the raised threads and the
  felt reads as woven rather than printed (far off, the texture's own blur flattens it, so it never
  shimmers), and its fibres give a soft sheen along the eye's grazing line. On the cushions' steep
  faces the weave is laid on from the side, so it doesn't smear into streaks.
- **The table.** The lamp is painted into the cloth (`lampPool` in `three/table3d.ts`): bright in
  the middle, darker towards the cushions. Lacquered walnut rails and gunmetal caps round the
  pockets.
- **Ball return** (`three/returnRail.ts`). An open wire rail comes out of the side of the table at
  the foot end, turns down round a rounded elbow and runs beside the frame to a closed end: four
  chrome wires (two at the balls' sides, two under them) tied by hoops. Potted balls come out
  from under the wood one at a time and roll down it gently, picking up a little speed on its
  slope: about 0.2 m/s at first and 0.6 m/s by the end of an empty rail, some three seconds,
  then they line up, numbers up (`tests/returnRail.test.ts`). It is beside the table on wide
  screens and above it on tall ones.
- **Smooth edges.** SMAA antialiasing over the finished picture: the scene is drawn as before
  (tone mapped, in sRGB, with the browser's multisampling), copied into a texture, and SMAA
  smooths what jagged edges are left (ball outlines, the aiming lines, highlights). It runs on
  the picture as you see it, where its edge detection works best, so dark edges like the black
  ball on the cloth are caught too.
- **Sharpness** (`src/game/quality.ts`). The table is drawn with every pixel the screen has: a
  phone's 3× screen at 3× (a 6.1" phone held sideways gets 2556 × 1179, where it used to get
  1704 × 786), and a 1× or 1.25× monitor at 1.5×, scaled down like supersampling. The picture never
  goes over about 4K's worth of pixels. The HUD's pictures (the players, the racked balls, the cue
  in the power bar, the spin ball and the roller) are made at the same density. Graphics in the
  menus switches to Battery saver (at most 2×). If a device can't keep up (frames slower than 25 a
  second for two seconds; a phone in low-power mode holds 30, so that never counts) the picture
  steps down a quarter, never below 1.5×, for the rest of the session (`FrameWatch`).
- **Loading.** A plain loading screen (the 8 ball and the name, made in `index.html` itself, so
  it shows before any code has arrived) stands in until the menu is ready. The menu comes first:
  the table's shaders are compiled in the background (`compileAsync`, off the main thread where the
  browser allows) and the table fades in behind the menu once they are, and the in-game pictures
  (the power bar's cue, the spin ball, the cue roller) are drawn after the menu is up, when the
  page is idle, or straight away if a game starts first. On a slow phone the menu is usable in
  about 8 seconds instead of 20. The
  table's model is fetched alongside the code rather than after it has started, and three.js
  is built into a file of its own (`vite.config.ts`): it changes far less often than the game, so
  after an update a returning player downloads only the game's own code again, about 100 KB
  compressed instead of 310 KB.
- **Drawn only when it changes** (`three/frameGate.ts`). Most of a game is spent looking at a
  still table, and drawing the same picture 60 times a second only warms a phone and runs its
  battery down. Each frame lists what the picture depends on (the camera, every ball, the cue,
  the aiming lines, the rings and markers) and the table is drawn again only when one of them
  has moved. Slow markers that move by themselves (the turning ball-in-hand marker, a pulsing
  called pocket) are drawn about 30 times a second, and anything else (a new cloth or room, a
  resized window, the drifting haze in the light beams) shows within half a second. Lining up a
  shot without touching anything now draws about 2 frames a second instead of 60.
- **Light.** Two lamps over the table (`three/lamps.ts`) light two warm pools on the cloth that run
  together down the middle. Only their light is used: their shades hang so low they'd come between
  any camera and the table, so they are never drawn. From a player's eye two softer, warm beams
  slant in from the long sides with dust drifting in them (`three/lightBeam.ts`), fading with
  distance like real lamps.
- **Wood.** Matte, oiled walnut: the model's texture with a fine grain laid along each board
  (along the long rails, across the short ones, in two sizes so it never repeats), warmed and
  given a little more depth; no lacquer shine.
- **Into the pocket.** A ball going down a hole darkens and fades into the black of the pocket
  as it sinks, gone by the time it's a couple of balls deep (and always just before its drop
  ends), so it never sits visible at the bottom and then vanishes.
- **The cue over a ball.** While the cue lies over another ball on screen (the cue ball doesn't
  count), it eases to half see-through so the ball shows through it.
- **Power.** The power bar fills from cool to hot as it's pulled, with the shot's strength in per
  cent above it.
- **Sound** (`src/ui/audio.ts`): the table sounds are real recordings (see "The sounds" below).
  Each hit picks one of several takes (never the same one twice in a row), panned a little, and
  how hard it is decides a great deal: the cue is eight clean strokes of one cue, played over some
  22 dB by the shot's power, from a quiet tick for a feather touch to a full, crisp crack, a
  little softer at the top and a shade lower the gentler it is. A potted ball is one of four drops: one
  that only just tips in gives a single dull, quiet thud a moment late (it rolls over the edge
  first); a hard pot is loud and bright, with the knock against the back of the pocket first and
  at full pace a rattle, and it is heard from that pocket's side of the table. Ball clicks have 13
  takes. Only the very loudest moments are limited, so a soft shot stays soft. A potted ball rolls
  down the ball return near silently and gives a soft real knock as it reaches the line. A little
  of a small room's echo (a short, soft reverb made in WebAudio) is shared by all of them, so recordings
  made in different places sound like one table in one room. Until the recordings have loaded, or if they can't,
  every sound is made live with WebAudio instead. The menu sounds are soft mallet notes made live
  (a sine with a quiet bell overtone, a little hall reverb): a light tick moving between rows, a
  warm note to pick, a lower one to go back, a two-note chime when winnings land, and a short
  rising phrase for a win (two falling notes for a loss).

### The sounds

Real recordings of pool balls, a cue, a cushion and a pocket, all from
[Freesound](https://freesound.org) and all released under
**CC0 1.0** (public domain, https://creativecommons.org/publicdomain/zero/1.0/). No credit is
required, but here they are. Single clean hits were cut out of each (the first 2 ms before the
hit, a short fade at the end), levelled to the same loudness, and put one after another into two
files, `public/sounds/pool-2.mp3` (7 s, 98 KB) and `public/sounds/pool-extra-2.mp3` (3.6 s, 35 KB);
the names change with each new set, so no old copy is kept. `TAKES` in `src/ui/audio.ts` says
where each sits. The cue's second set of strokes are clean single knocks (nothing else in them),
their ring shortened and their level matched to the first set, so all eight sound like one cue.

| Sound | Recording | By |
| --- | --- | --- |
| Ball clicks (12 takes) | "Billiard Ball percussive hits" (https://freesound.org/s/245397/) | Cymeon |
| Ball click (1 take) | "billiard ball clack" (https://freesound.org/s/539854/) | Za-Games |
| Cue on the cue ball (8 takes) | "Billiards cue stick hits ball" (https://freesound.org/s/675330/) | craigsmith |
| Cushion | "pool-ball-bounce-off-rail" (https://freesound.org/s/42364/) | mccarthy@bedmas.com |
| A ball dropping into a pocket | "Ball hit by white then sunk" (https://freesound.org/s/655346/), the drop only | jadevelloza |
| A ball dropping into a pocket (2 takes) | "B_1 pool ball falling.wav" (https://freesound.org/s/441857/) | Yarmonics (Stuart Bowditch) |
| A ball only just dropping in | "Pool_Table_Ball_Hit.WAV" (https://freesound.org/s/443067/), the sink only | AmberdeMeillon |

They are not the sounds of any other pool game: no game's sounds were copied.

## Code

| Folder | What's in it |
| --- | --- |
| `src/core/` | No DOM, fully tested. `table.ts` (sizes, cushions with angled jaws, pockets), `physics.ts` (sliding and rolling balls with top, back and side spin; collisions; the rack), `rules.ts` (8-ball rules: fouls, groups, the black), `match.ts` (one rack, re-spotting, ball in hand), `ai.ts` (the computer players), `ai.worker.ts` |
| `src/game/` | `three/table3d.ts` (the 3D scene: wooden frame with a deep apron and legs, raised cushions, pocket cups with leather rims, pearl diamonds, the carpet, the lamp and its shadows; glossy balls that roll and drop into the pockets; the cue lifted over the rail; the aiming line, ghost ball, pocket rings and ball-in-hand ring as objects on the cloth. The camera looks straight down, so the plane through the balls lines up exactly with `render.ts`'s screen mapping, and the table stands up on tall screens), `three/returnRail.ts` (the wire ball return and how balls roll down it), `three/camera.ts` (the player's-eye camera), `three/pocketDrop.ts` (balls falling into the pockets), `three/effects.ts` (the chalk off the tip and the glow of a hard first contact), `three/racking.ts` (each new rack rolled in and framed), `three/refine.ts` (the model's cushions split finely, to give under a ball), `three/tvCamera.ts` (the replay's camera), `three/models.ts` (balls, cue, wood, felt, carpet), `three/hud3d.ts` (the HUD's pictures, rendered from the same models), `render.ts` (screen mapping, ball colours, each ball's turn as it rolls), `Game.ts` (a match on the table: input, the shot and the cue's stroke, the computer's turn, the balls in the return rail) |
| `src/app/` | `App.ts` (the HUD, power bar and spin, a match from start to finish, the main menu), `screens/` (each screen as functions of the App: `menus.ts` for the computer, two players, practice and pause; `results.ts`, `challenges.ts`, `tournament.ts`, `party.ts`, `trainers.ts`, `timeAttack.ts`, `stats.ts`, `reels.ts`, `look.ts`, `chatBar.ts`, `dailyMissions.ts`, `settings.ts`, and `rows.ts` for rows several share), `common.ts` (names and tables they share), `store.ts` (settings, saved match, record), `wallet.ts` (money and bets), `platform.ts` (launcher link, play time) |
| `src/ui/` | Sounds (recordings, with WebAudio stand-ins), avatars, a small DOM helper |
| `store/` | The launcher's store page: manifest, cover and screenshots |

**Physics in short**: each ball has a velocity `v`, a "roll" `s` (the speed its bottom would need
to roll without slipping) and side spin `e`. While `v` and `s` differ the ball skids and cloth
friction pulls them together; then it rolls and slows gently. Ball-to-ball hits swap the speed
along the line of centres and leave spin alone, which is what makes follow and draw work, with a
little "throw" from the friction between the balls. Side spin pushes the ball sideways off a
cushion, and does two things on the way there, as on a real table. **Squirt**: struck off centre,
the cue ball leaves a little to the other side of the cue's line, 2° at full side (a standard
maple shaft), so right spin sends it slightly left. **Swerve**: while it still skids it curves
gently back towards the spin's side, since a cue is always raised a little over the rail. A firm
shot keeps nearly all its squirt (about 5 cm off at 1.5 m); a soft or medium one swerves a third of
it back. Only the struck cue ball swerves, until it first touches anything: spin a ball picks up
from another has an upright axis and doesn't curve it. The aiming line follows the line the cue
ball will really leave on, so with side spin it parts from the cue by those 2°.

**Pockets** play like real ones: pace matters. A pocket's jaws (and the points where they meet
the cushions) are not cushions: a soft touch on them is deadened and the ball slips in, a hard
knock comes back lively, across the pocket and out (`jawBounce`). And a ball over the hole needs
a moment to fall (`FALL_TIME`, 0.06 s): a slow one always has it, but a fast one knocked across
the hole by a jaw is over it too briefly and rattles out against the other jaw. Fast and dead
straight, it carries on past the jaws into the back of the pocket and drops. So a soft ball at
an angle into a side pocket has about 6 cm to play with, a hard one only 3.5; corner pockets,
deeper and facing the ball, barely mind the pace (`tests/pockets.test.ts` measures them). The simulation runs in 1 ms steps, in centimetres, with real-world numbers: a 2.86 cm ball
on a 254 × 127 cm table, sliding friction 0.2, rolling resistance 0.012, cushions that give back
68–90% of the speed (less on harder hits), and a hardest shot of about 10.5 m/s (a typical shot is
3–5 m/s). A gentle lag shot takes a few seconds to come back down the table, like on a real one.

```bash
npm run dev:pool                         # from the repository root: http://localhost:5175
npm test -w games/pocket-stars           # physics, rules, the computer, whole games
npm run e2e -w games/pocket-stars        # every game type played through in Chromium (a few minutes)
```

**Play-through tests** (`e2e/`, Playwright). Twenty-four tests, one or more for every game type,
each started from the menus as a player would and played with real shots on the real page:
8-ball against the computer (a break, the computer's turn, a win, Play again), 9-ball, 10-ball
and straight pool to the winning ball, a Matched win moving the rating, two computer players
watched, an unfinished game continued, the cup and the league, two-player 8-ball lost on the
black, the party cup, killer, practice with a shot taken back, time attack, 3-ball, the cut and
bank trainers, challenge 1, the daily challenge and the missions list; also the challenge
chapters, a setting kept, the Motion setting, and an axe audit (`e2e/access.spec.ts`: nothing
serious or critical on the menus, in a game, paused or in Settings). Each also fails on any
error the page throws. The page's clock is the test's (`e2e/table.ts`): frames and
`performance.now` move only when the test says, so a shot runs in a fraction of its time and
every run is the same (software WebGL being most of the cost, the table is drawn one frame in
eight); to end a game, the table is set to one ball from the end and that ball is
potted for real, so the rules, results, money and records all run. They run in CI on every push
(`.github/workflows/deploy.yml`), separately from `npm run check`, which needs no browser.
