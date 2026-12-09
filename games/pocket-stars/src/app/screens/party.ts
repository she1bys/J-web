/** The party games: killer, 3-ball and the party cup. */
import { PLATFORM } from "@joanagame/shared";
import { newParty, nextMatch, pairing, type Party } from "../../core/party";
import { newMatch } from "../../core/match";
import type { Outcome } from "../../core/rules";
import { buzzFoul } from "../../ui/haptics";
import { sfxResult, unlockAudio } from "../../ui/audio";
import { KILLER_LIVES, KILLER_MAX, KILLER_MIN, killerShot, newKiller, winnerOf } from "../../core/killer";
import { THREE_PLAYERS, leaders, newThreeBall, score, standings, strokesOf, upNext, type ThreeBall } from "../../core/threeBall";
import { clearMatch, loadCareer, updateCareer } from "../store";
import type { App } from "../App";
import { TITLE } from "../common";
import { raceRow, rackRow } from "./rows";
import { showSoloOver } from "./results";
import { showLocal, showPractice } from "./menus";

/** Killer: how many, and who. */
export function showKiller(app: App, count = app.killerNames.length): void {
  const names = app.killerNames;
  while (names.length < count) names.push(`Player ${names.length + 1}`);
  names.length = count;
  const clean = (s: string, i: number) => s.trim().slice(0, 16) || `Player ${i + 1}`;
  app.menu.show({
    kicker: PLATFORM.name, title: TITLE, subtitle: "Pool", head: "Killer", back: () => showLocal(app, "Killer"),
    items: [
      {
        kind: "option", label: "Players", value: String(count),
        options: Array.from({ length: KILLER_MAX - KILLER_MIN + 1 }, (_, i) => ({ value: String(i + KILLER_MIN), label: String(i + KILLER_MIN) })),
        desc: `Everyone starts with ${KILLER_LIVES} lives. Pass the device round after every shot.`,
        change: v => showKiller(app, Number(v)),
      },
      ...names.map((n, i) => ({
        kind: "input" as const, label: `Player ${i + 1}`, value: n,
        desc: i === 0 ? "Breaks first." : "", change: (v: string) => { names[i] = v; },
      })),
      {
        label: "Start killer",
        desc: "One shot each, in turn. Pot a ball and you're safe; miss or foul and you lose a life. The table's racked again when it's cleared.",
        run: () => { unlockAudio(); clearMatch(); playKiller(app, names.map(clean)); },
      },
    ],
    selected: count + 1,
  });
}

export function playKiller(app: App, players: string[]): void {
  app.killerNames = [...players];
  app.killer = newKiller(players);
  app.killerOut = [];
  app.play({ kind: "practice", killer: true }, [players[0], ""]);
}

/** A killer shot: a life or not, the next player up, the table again if it's cleared. */
export function killerTurn(app: App, out: Outcome): void {
  const k = app.killer!;
  const name = k.players[k.turn];
  const potted = app.game.potted.some(n => n !== 0);
  const r = killerShot(k, potted, !!out.foul);
  app.killer = r.next;
  if (r.out) app.killerOut.push(k.turn);
  const lives = r.next.lives[k.turn];
  const won = winnerOf(r.next);
  if (won !== null) { killerOver(app, won); return; }
  const next = r.next.players[r.next.turn];
  app.names = [next, ""];
  app.say(r.out ? `${name} is out! ${next}'s shot` : r.lost ? `${out.foul ? `${out.foul}: ` : ""}${name} loses a life (${lives} left) · ${next}'s shot` : `Safe! ${next}'s shot`);
  if (r.lost) buzzFoul();
  // a cleared table goes back in the rack for the next player's break
  if (out.state.winner === 0) {
    const game = app.game.match;
    window.setTimeout(() => {
      if (app.game.match !== game || app.hud.hidden || !app.killer) return;
      app.game.start(newMatch(0, Math.random, "practice"), app.seats());
      app.updateHud();
      app.say(`Racked again: ${app.names[0]} breaks`);
    }, 1300);
  }
  app.updateHud();
  app.paintStake();
}

/** The last one standing. */
export function killerOver(app: App, winner: number): void {
  const k = app.killer!;
  app.game.interactive = false;
  app.clock.stop();
  sfxResult(true);
  const order = [winner, ...[...app.killerOut].reverse()];
  const nth = ["1st", "2nd", "3rd", "4th", "5th", "6th"];
  const name = k.players[winner];
  app.note(`Killer: ${name} wins`);
  const players = k.players;
  window.setTimeout(() => app.showBanner(`${name} wins!`, true), 400);
  window.setTimeout(() => {
    if (app.killer !== k) return;
    showSoloOver(app, {
      kicker: "Killer", title: `${name} wins!`,
      note: `${"♥".repeat(k.lives[winner])} left`,
      reason: order.map((p, i) => `${nth[i]} ${players[p]}`).join(" · "),
      again: { label: "Play again", run: () => playKiller(app, players) },
      back: () => showKiller(app, players.length),
    });
  }, 2200);
}

/** 3-ball: how many play and who, then the first rack. */
export function showThree(app: App, count = Math.max(1, app.threeNames.length), back: () => void = () => showPractice(app)): void {
  const names = app.threeNames;
  while (names.length < count) names.push(`Player ${names.length + 1}`);
  names.length = count;
  // on your own it's you; with others, "You" would be anyone
  const me = app.myName();
  if (count === 1) names[0] = me;
  else if (names[0] === "You") names[0] = "Player 1";
  const best = loadCareer().threeBest;
  const clean = (s: string, i: number) => s.trim().slice(0, 16) || (count === 1 ? app.myName() : `Player ${i + 1}`);
  app.menu.show({
    kicker: PLATFORM.name, title: TITLE, subtitle: "Pool", head: "3-ball", back,
    badge: best ? document.createTextNode(`Best ${best}`) : undefined,
    items: [
      {
        kind: "option", label: "Players", value: String(count),
        options: Array.from({ length: THREE_PLAYERS }, (_, i) => ({ value: String(i + 1), label: i === 0 ? "Just me" : String(i + 1) })),
        desc: v => (v === "1" ? "On your own: a score to beat." : "Pass the device round: each breaks a rack of their own, in turn."),
        change: v => showThree(app, Number(v), back),
      },
      ...(count > 1 ? names.map((n, i) => ({
        kind: "input" as const, label: `Player ${i + 1}`, value: n,
        desc: i === 0 ? "Breaks first." : "", change: (v: string) => { names[i] = v; },
      })) : []),
      {
        label: "Start 3-ball",
        desc: "Three balls to clear, scored like golf: every shot is a stroke, a foul (a scratch, or missing everything) costs one more, and the fewest strokes wins.",
        run: () => { unlockAudio(); clearMatch(); playThree(app, newThreeBall(names.map(clean))); },
      },
    ],
    selected: count > 1 ? count + 1 : 1,
  });
}

/** The next player's rack. */
export function playThree(app: App, t: ThreeBall): void {
  const i = upNext(t);
  if (i === null) return;
  app.play({ kind: "practice", three: { ...t, player: i } }, [t.players[i], ""]);
}

/** A 3-ball rack cleared: the score in, then the next player or the final table. */
export function threeDone(app: App, t: ThreeBall & { player: number }): void {
  const strokes = strokesOf(app.stats[0].shots, app.stats[0].fouls);
  const plain: ThreeBall = score({ players: t.players, scores: t.scores }, t.player, strokes);
  const game = app.game.match;
  const later = (ms: number, f: () => void) => window.setTimeout(() => { if (app.game.match === game && !app.hud.hidden) f(); }, ms);
  const name = t.players[t.player];
  const s = (n: number) => `${n} stroke${n === 1 ? "" : "s"}`;
  const table = standings(plain).map(e => `${e.place}. ${e.name} ${e.strokes}`).join(" · ");
  const back = () => showThree(app, t.players.length);
  const again = { label: "Play again", run: () => playThree(app, newThreeBall(t.players)) };
  app.note(`3-ball: ${name} in ${s(strokes)}`);
  if (strokes <= 2 && t.players.length === 1) app.awards(["hole-in-one"]);
  later(500, () => app.showBanner("Cleared!", true));
  const next = upNext(plain);
  // on your own: a score to beat
  if (t.players.length === 1) {
    const was = loadCareer().threeBest;
    const best = !was || strokes < was;
    if (best) updateCareer(c => { c.threeBest = strokes; });
    sfxResult(best);
    later(2300, () => showSoloOver(app, {
      kicker: "3-ball", title: s(strokes),
      note: best ? (was ? `New best: down from ${was}` : "Your first score to beat") : `Your best: ${was}`,
      reason: strokes === 2 ? "A hole in one: all three off the break and the next shot!" : undefined,
      again, back,
      share: best ? `I cleared 3-ball in ${s(strokes)} in Pocket Stars. Beat that!` : undefined,
    }));
    return;
  }
  sfxResult(true);
  if (next !== null) {
    later(2300, () => showSoloOver(app, {
      kicker: `3-ball · ${name}`, title: s(strokes), note: table,
      reason: `${t.players[next]} is next: pass the device.`,
      again: { label: `${t.players[next]}'s rack`, run: () => playThree(app, plain) }, back,
    }));
    return;
  }
  const top = leaders(plain);
  later(2300, () => showSoloOver(app, {
    kicker: "3-ball · the final table",
    title: top.length === 1 ? `${top[0]} wins!` : `A tie: ${top.join(" and ")}`,
    note: table, again, back,
  }));
}

/** The party cup: four names, the game and the match length, then the first semifinal. */
export function showParty(app: App): void {
  const names = ["Player 1", "Player 2", "Player 3", "Player 4"];
  const clean = (s: string, i: number) => s.trim().slice(0, 16) || `Player ${i + 1}`;
  app.menu.show({
    kicker: PLATFORM.name, title: TITLE, subtitle: "Pool", head: "Party cup",
    back: () => showLocal(app, "Party cup"),
    items: [
      ...names.map((n, i) => ({
        kind: "input" as const, label: `Player ${i + 1}`, value: n,
        desc: i < 2 ? "Players 1 and 2 meet in the first semifinal." : "Players 3 and 4 meet in the second; the winners play the final.",
        change: (v: string) => { names[i] = v; },
      })),
      rackRow(app, () => undefined),
      raceRow(app),
      {
        label: "Start the party cup", desc: "Pass the device round: each match is two players taking turns.",
        run: () => { unlockAudio(); clearMatch(); playParty(app, newParty(names.map(clean))); },
      },
    ],
    selected: 6,
  });
}

/** The party cup's next match. */
export function playParty(app: App, p: Party): void {
  const i = nextMatch(p);
  const pair = i === null ? null : pairing(p, i);
  if (i === null || !pair) return;
  app.play({ kind: "local", game: app.settings.rack, race: app.settings.race, clock: app.settings.shotClock, party: { ...p, match: i } },
    [p.players[pair[0]], p.players[pair[1]]]);
}
