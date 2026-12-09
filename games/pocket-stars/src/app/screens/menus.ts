/** The menus before a game: the computer, two players, practice, watching; and the pause menu. */
import type { MenuItem } from "@joanagame/shared/menu";
import { PLATFORM } from "@joanagame/shared";
import type { Level } from "../../core/ai";

import { sfxTap, unlockAudio } from "../../ui/audio";
import { CPU_NAMES } from "../../ui/avatars";
import { faceFor, ratingBand } from "../../core/rating";
import { BANK_SHOTS } from "../../core/banks";
import { PAYOUT, balance, betChoices, money, moneyIcon } from "../wallet";
import { clearMatch, loadMatch, loadStats, loadCareer, loadCutRecord, type Settings } from "../store";
import type { App } from "../App";
import { LEVELS, LEVEL_NAMES, LEVEL_TEXT, UNLOCK, TITLE, rowOf } from "../common";
import { raceRow, rackRow, clockRow } from "./rows";
import { showSettings } from "./settings";
import { showChallenges } from "./challenges";
import { showKiller, showThree, showParty } from "./party";
import { closeChat } from "./chatBar";

export function showPractice(app: App): void {
  const saved = loadMatch();
  const lose = saved?.bet ? ` Your unfinished game and its ${money(saved.bet)} bet will be lost.` : saved ? " Your unfinished game will be lost." : "";
  const best = loadCareer().timeBest;
  app.menu.show({
    kicker: PLATFORM.name, title: TITLE, subtitle: "Pool", head: "Practice",
    back: () => app.showMenu("Practice"),
    items: [
      {
        kind: "option", label: "Cue ball", value: app.settings.freeCue ? "free" : "lies",
        options: [{ value: "lies", label: "Where it stops" }, { value: "free", label: "Move it any time" }],
        desc: v => (v === "free" ? "Put the cue ball where you like before every shot: good for drilling one shot." : "Play it where it stops, like a real game. Scratch and it's in your hand."),
        change: v => app.save({ freeCue: v === "free" }),
      },
      {
        label: "Start practice", desc: `Break and clear the table. Z takes a shot back.${lose}`,
        run: () => { unlockAudio(); clearMatch(); app.play({ kind: "practice", freeCue: app.settings.freeCue }, [app.myName(), ""]); },
      },
      {
        label: "Cut trainer", tag: (() => { const r = loadCutRecord(), t = r.reduce((a, x) => a + x.tries, 0); return t ? `${Math.round((r.reduce((a, x) => a + x.made, 0) / t) * 100)}%` : ""; })(),
        desc: "Twenty set cuts, from dead straight to thin, each into a lit pocket. See which angles you make, and which you miss.",
        run: () => { unlockAudio(); clearMatch(); app.play({ kind: "practice", cuts: true }, [app.myName(), ""]); },
      },
      {
        label: "Bank trainer", tag: loadCareer().bankBest ? `Best ${loadCareer().bankBest}/${BANK_SHOTS}` : "",
        desc: "Ten one-cushion banks: send the 1 off the far cushion into the lit pocket. Every one can be made.",
        run: () => { unlockAudio(); clearMatch(); app.play({ kind: "practice", banks: true }, [app.myName(), ""]); },
      },
      {
        label: "3-ball", tag: loadCareer().threeBest ? `Best ${loadCareer().threeBest}` : "",
        desc: "Three balls, scored like golf: clear them in as few strokes as you can. On your own or with up to four.",
        run: () => showThree(app),
      },
      {
        label: "Time attack", tag: best ? `Best ${best}` : "",
        desc: `Three minutes to pot all you can, from your break. Clear the table and it's racked again; a scratch costs ten seconds.${lose}`,
        run: () => { unlockAudio(); clearMatch(); app.play({ kind: "practice", timed: true }, [app.myName(), ""]); },
      },
    ],
    selected: 1,
  });
}

export function showCpu(app: App, focus = 5): void {
  const stats = loadStats();
  let level: Level = app.settings.level;
  const matched = app.settings.matched;
  const rating = loadCareer().rating;
  const lockedBy = (l: Level) => { const by = UNLOCK[l]; return by && stats[by].won === 0 ? by : null; };
  const locked = matched ? null : lockedBy(level);
  const record = (l: Level) => {
    const r = stats[l];
    return r.played ? ` You've won ${r.won} of ${r.played}.` : "";
  };
  const have = balance();
  const choices = betChoices(have);
  // the last bet, or the biggest you can still afford under it
  let bet = [...choices].reverse().find(b => b <= app.settings.bet) ?? 0;
  const saved = loadMatch();
  const lose = saved?.bet ? ` Your unfinished game and its ${money(saved.bet)} bet will be lost.` : saved ? " Your unfinished game will be lost." : "";
  app.menu.show({
    kicker: PLATFORM.name, title: TITLE, subtitle: "Pool", head: "Play the computer",
    badge: app.purse(have),
    back: () => app.showMenu("Play the computer"),
    items: [
      rackRow(app, () => undefined),
      {
        kind: "option", label: "Opponent", value: matched ? "matched" : level,
        options: [
          ...LEVELS.map(l => ({ value: l, label: `${CPU_NAMES[l]} · ${lockedBy(l) ? "Locked" : LEVEL_NAMES[l]}` })),
          { value: "matched", label: `Matched · ${rating}` },
        ],
        desc: v => {
          if (v === "matched") return `Plays at your rating, ${rating} (${ratingBand(rating)}): beat it and it gets better, lose and it eases off. ${CPU_NAMES[faceFor(rating)]} takes the chair.`;
          const by = lockedBy(v as Level);
          return by ? `Beat ${CPU_NAMES[by]} to meet ${CPU_NAMES[v as Level]}. ${LEVEL_TEXT[v as Level]}` : LEVEL_TEXT[v as Level] + record(v as Level);
        },
        change: v => { if (v === "matched") app.save({ matched: true }); else { level = v as Level; app.save({ level, matched: false }); } showCpu(app, 1); },
      },
      {
        kind: "option", label: "Bet", value: String(bet),
        options: choices.map(b => ({ value: String(b), label: b ? money(b).slice(1) : "No bet" })),
        icon: v => (v !== "0" ? moneyIcon(18) : undefined),
        desc: v => (v === "0"
          ? (choices.length === 1 ? "You have no money left to bet. Play just for fun." : "Just for fun: nothing to win or lose.")
          : `Win and you get ${money(Number(v) * PAYOUT)}. Lose and the ${money(Number(v))} is gone.`),
        change: v => { bet = Number(v); app.save({ bet }); },
      },
      raceRow(app),
      clockRow(app),
      {
        label: "Start game", desc: locked ? `Beat ${CPU_NAMES[locked]} first to play ${CPU_NAMES[level]}.` : `Good luck!${lose}`, disabled: !!locked,
        run: () => {
          if (locked) return;
          unlockAudio();
          clearMatch();
          const face = matched ? faceFor(rating) : level;
          app.play({ kind: "cpu", level: face, game: app.settings.rack, race: app.settings.race, clock: app.settings.shotClock, ...(matched ? { rated: rating } : {}) }, [app.myName(), CPU_NAMES[face]], undefined, bet);
        },
      },
      { label: "Watch two play", desc: "Pick two of the computer players and watch them play each other.", run: () => showWatch(app) },
    ],
    selected: focus,
  });
}

/** Watching: two computer players, one against the other. */
export function showWatch(app: App): void {
  const pick: [Level, Level] = ["hard", "expert"];
  app.menu.show({
    kicker: PLATFORM.name, title: TITLE, subtitle: "Pool", head: "Watch two play",
    back: () => showCpu(app, 6),
    items: [
      rackRow(app, () => undefined),
      ...([0, 1] as const).map(seat => ({
        kind: "option" as const, label: seat === 0 ? "Breaking" : "Against", value: pick[seat],
        options: LEVELS.map(l => ({ value: l, label: `${CPU_NAMES[l]} · ${LEVEL_NAMES[l]}` })),
        desc: (v: string) => LEVEL_TEXT[v as Level],
        change: (v: string) => { pick[seat] = v as Level; },
      })),
      {
        label: "Start watching", desc: "Sit back: F runs it at double speed, Esc to stop.",
        run: () => {
          unlockAudio();
          clearMatch();
          app.firstBreak = 0;
          const names: [string, string] = pick[0] === pick[1] ? [CPU_NAMES[pick[0]], `${CPU_NAMES[pick[1]]} 2`] : [CPU_NAMES[pick[0]], CPU_NAMES[pick[1]]];
          app.play({ kind: "local", game: app.settings.rack, watch: [...pick] }, names);
        },
      },
    ],
    selected: 3,
  });
}

export function showLocal(app: App, focus?: string): void {
  const names: [string, string] = [app.myName() === "You" ? "Player 1" : app.myName(), "Player 2"];
  const clean = (s: string, d: string) => s.trim().slice(0, 16) || d;
  const items: MenuItem[] = [
      rackRow(app, () => undefined),
      { kind: "input", label: "Player 1", value: names[0], desc: "Breaks first.", change: v => { names[0] = v; } },
      { kind: "input", label: "Player 2", value: names[1], change: v => { names[1] = v; } },
      raceRow(app),
      clockRow(app),
      {
        label: "Start game", desc: "Take turns on this device.",
        run: () => { unlockAudio(); clearMatch(); app.play({ kind: "local", game: app.settings.rack, race: app.settings.race, clock: app.settings.shotClock }, [clean(names[0], "Player 1"), clean(names[1], "Player 2")]); },
      },
      { label: "Party cup", desc: "Four players, knocked out two at a time: two semifinals, then the final.", run: () => showParty(app) },
      { label: "Killer", desc: "Two to six players, three lives each, one shot a turn: pot a ball or lose a life. The last one left wins.", run: () => showKiller(app) },
      { label: "3-ball", desc: "Up to four players, each clearing three balls in as few strokes as they can: the fewest wins.", run: () => showThree(app, Math.max(2, app.threeNames.length), () => showLocal(app, "3-ball")) },
  ];
  app.menu.show({
    kicker: PLATFORM.name, title: TITLE, subtitle: "Pool", head: "Two players",
    back: () => app.showMenu("Two players"),
    items,
    selected: rowOf(items, focus) ?? 5,
  });
}

export function showPause(app: App, focus?: string): void {
  if (app.game.phase === "over" || app.hud.hidden) return;
  if (!focus) sfxTap();
  app.closeSheet();
  closeChat(app);
  const resume = () => app.menu.hide();
  const items: MenuItem[] = [
      { label: "Resume", run: resume },
      {
        kind: "option", label: "Camera", value: app.settings.camera,
        options: [{ value: "top", label: "From above" }, { value: "player", label: "Player" }],
        desc: "Look down on the whole table, or along the cue. C switches during play.",
        change: v => app.save({ camera: v as Settings["camera"] }),
      },
      {
        kind: "option", label: "Aiming lines", value: app.settings.guide,
        options: [{ value: "long", label: "Long" }, { value: "short", label: "Short" }, { value: "basic", label: "Basic" }],
        desc: v => (v === "basic" ? "Only the line to the ball you'll hit: where it goes after is up to you." : "How far the lines show where the balls will go."),
        change: v => app.save({ guide: v as Settings["guide"] }),
      },
      { label: "Settings and help", desc: "Sound, vibration, the power bar, graphics, motion, and how to play.", run: () => showSettings(app, () => showPause(app, "Settings and help")) },
      ...(app.mode.kind === "practice" && !app.scored ? [{
        label: `Shot preview: ${app.settings.preview ? "on" : "off"}`,
        desc: "Draw where the shot will really go, the spin and the power as they're set, off cushions and all (P). Practice only.",
        run: () => { app.togglePreview(); showPause(app, `Shot preview: ${app.settings.preview ? "on" : "off"}`); },
      }, {
        label: "Take a shot back", desc: app.game.canUndo ? "Put the table back as it was before your last shot (Z)." : "No shot to take back yet.",
        run: () => { if (app.game.canUndo) { app.menu.hide(); app.undo(); } },
      }, {
        label: "Share this table", desc: "A link that sets these balls up just so, for a friend to try (or you, later). Move them first with M.",
        run: () => { app.menu.hide(); app.shareTable(); },
      }] : []),
      ...(app.noHint ? [] : app.mode.kind === "challenge" ? [{
        label: "Restart challenge", desc: "Set the balls up again and start over.",
        run: () => { const m = app.mode; app.play(m, app.names); },
      }] : [{
        label: app.ta ? "Start again" : app.mode.kind === "practice" ? "Rack again" : "New rack",
        desc: app.bet > 0
          ? `Throw this game away and start again from the break. Your ${money(app.bet)} bet is lost.`
          : "Throw this game away and start again from the break.",
        run: () => confirmNewRack(app),
      }]),
      app.mode.kind === "challenge"
        ? { label: "Back to challenges", desc: "Leave this try.", run: () => { const m = app.mode as { id: number; daily?: string }; app.game.stop(); showChallenges(app, m.daily ? -1 : m.id); } }
        : { label: "Quit to main menu", desc: app.scored ? "Leave this game: it isn't kept." : "Your game is saved: you can continue it later.", run: () => { app.game.finishNow(); app.showMenu(); } },
  ];
  app.menu.show({
    kicker: TITLE, title: "Paused", head: "Pause menu", dim: true, back: resume,
    badge: app.mode.kind === "cpu" ? app.purse() : undefined,
    items, selected: rowOf(items, focus),
  });
}

/** New rack throws the game (and any bet on it) away, so it asks first. */
export function confirmNewRack(app: App): void {
  const bet = app.bet;
  const again = bet > 0 && balance() >= bet ? bet : 0;
  const lose = app.mode.kind === "cpu"
    ? (bet > 0 ? `This game will be thrown away and your ${money(bet)} bet is gone.` : "This game will be thrown away.")
    : app.mode.kind === "practice" ? "The balls go back in the rack for a fresh break."
    : `${app.names[0]} and ${app.names[1]}'s game will be thrown away.`;
  const next = bet > 0 ? (again ? ` The new rack takes another ${money(again)} bet from your ${money(balance())}.` : " You can't cover the same bet again, so the new rack has no bet.") : "";
  const back = () => showPause(app, "New rack");
  app.menu.show({
    kicker: TITLE, title: app.mode.kind === "practice" ? "Rack again?" : "New rack?", head: "Start again", dim: true, back,
    badge: app.mode.kind === "cpu" ? app.purse() : undefined,
    items: [
      { label: bet > 0 ? `Yes, lose ${money(bet)}` : "Yes, start again", desc: lose + next, run: () => { clearMatch(); app.play(app.mode, app.names, undefined, again); } },
      { label: "No, keep playing", desc: "Back to your game.", run: () => app.menu.hide() },
    ],
    selected: 1,
  });
}
