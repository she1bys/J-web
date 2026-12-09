/** The Cup, the Masters and the league. */
import type { MenuItem } from "@joanagame/shared/menu";
import { PLATFORM } from "@joanagame/shared";
import { sfxBack, sfxCoins, unlockAudio } from "../../ui/audio";
import { CPU_NAMES } from "../../ui/avatars";
import {
  LEAGUE_PRIZES, LEAGUE_ROUNDS, levelOf as leagueLevel, newLeague, opponentOf, playRound,
  table as leagueTable, type League,
} from "../../core/league";
import { balance, earn, money } from "../wallet";
import { clearMatch, loadMatch, loadCareer, updateCareer, rackName, loadLeague, saveLeague } from "../store";
import type { App } from "../App";
import { LEVEL_TEXT, TITLE, CUP, MASTERS, roundsOf, rowOf } from "../common";
import { rackRow } from "./rows";
import { hideResults } from "./results";

/** Cups won, for the menu. */
export function cupTag(): string {
  const c = loadCareer();
  const n = c.cups + c.masters;
  return n ? `🏆 ${n}` : "";
}

/** A league game's result into the season (unless it's from a season since replaced). */
export function leagueResult(app: App, round: number, won: boolean): typeof app.leagueNews {
  const was = loadLeague();
  if (!was || was.round !== round) return null;
  const l = playRound(was, won);
  saveLeague(l);
  const t = leagueTable(l);
  const me = t.find(r => r.id === 0)!;
  const nth = (n: number) => `${n}${n === 1 ? "st" : n === 2 ? "nd" : n === 3 ? "rd" : "th"}`;
  const others = l.rounds[round].slice(1).map(g => `${leagueName(app, g.winner!)} beat ${leagueName(app, g.winner === g.a ? g.b : g.a)}`).join(" · ");
  const done = l.round >= LEAGUE_ROUNDS;
  let prize = 0;
  if (done) {
    prize = LEAGUE_PRIZES[me.place - 1];
    if (prize) { earn(prize); window.setTimeout(() => sfxCoins(), 750); }
    updateCareer(c => { c.leagueBest = c.leagueBest ? Math.min(c.leagueBest, me.place) : me.place; if (me.place === 1) c.leagues++; });
    if (me.place === 1) app.awards(["league"]);
    if (balance() >= 500) app.awards(["rich"]);
  }
  const pts = `${me.points} point${me.points === 1 ? "" : "s"}`;
  const note = done
    ? (me.place === 1 ? `League champions! Top on ${pts}${prize ? `, and ${money(prize)}` : ""}` : `The season's over: you finished ${nth(me.place)} on ${pts}${prize ? ` · +${money(prize)}` : ""}`)
    : `You're ${nth(me.place)} on ${pts} after round ${round + 1}`;
  return { note, reason: `Elsewhere: ${others}`, done, place: me.place, prize };
}

/** A name in the league: you, or a computer player. */
export function leagueName(app: App, id: number): string {
  return id === 0 ? (app.myName() === "You" ? "You" : app.myName()) : CPU_NAMES[leagueLevel(id)];
}

/** The league: the table, your next game, and a new season when this one's done. */
export function showLeague(app: App): void {
  hideResults(app);
  app.hud.hidden = true;
  let l = loadLeague();
  const saved = loadMatch();
  const back = () => showTournament(app, "League");
  const start = (fresh: League) => { saveLeague(fresh); showLeague(app); };
  if (!l) { l = newLeague(); saveLeague(l); }
  const league = l;
  const t = leagueTable(league);
  const done = league.round >= LEAGUE_ROUNDS;
  const opp = opponentOf(league);
  const lose = saved?.bet ? ` Your unfinished game and its ${money(saved.bet)} bet will be lost.` : saved ? " Your unfinished game will be lost." : "";
  const resultsOf = (id: number) => league.rounds.flat().filter(g => g.winner !== null && (g.a === id || g.b === id))
    .map(g => `${g.winner === id ? "beat" : "lost to"} ${leagueName(app, g.a === id ? g.b : g.a)}`);
  const items: MenuItem[] = [
    ...t.map(r => ({
      label: `${r.place}. ${leagueName(app, r.id)}`,
      tag: `${r.won}–${r.played - r.won} · ${r.points} pt${r.points === 1 ? "" : "s"}`,
      desc: r.played ? `${r.id === 0 ? "You" : leagueName(app, r.id)}: ${resultsOf(r.id).join(", ")}.` : "No games yet.",
      run: () => undefined,
    })),
    done
      ? { label: "Start a new season", desc: `The table's final. A new season starts everyone on nought. First pays ${money(LEAGUE_PRIZES[0])}, second ${money(LEAGUE_PRIZES[1])}, third ${money(LEAGUE_PRIZES[2])}.`, run: () => start(newLeague()) }
      : {
        label: `Round ${league.round + 1}: vs ${leagueName(app, opp!)}`,
        desc: `One game of ${rackName(app.settings.rack)}, free to play. The others play their games as you play yours.${lose}`,
        run: () => {
          unlockAudio(); clearMatch();
          app.play({ kind: "cpu", level: leagueLevel(opp!), game: app.settings.rack, league: league.round }, [app.myName(), CPU_NAMES[leagueLevel(opp!)]]);
        },
      },
    ...(!done && league.round > 0 ? [{ label: "Start the season again", desc: "Throw this season away and start from round 1.", run: () => start(newLeague()) }] : []),
  ];
  app.menu.show({
    kicker: PLATFORM.name, title: TITLE, subtitle: "Pool", head: done ? "League · final table" : `League · round ${league.round + 1} of ${LEAGUE_ROUNDS}`,
    badge: app.purse(), back, items, selected: 6,
  });
}

/** The two cups: the Pocket Stars Cup, and the Masters for those who've won it. */
export function showTournament(app: App, focus?: string): void {
  const c = loadCareer();
  const open = c.cups > 0;
  const items: MenuItem[] = [
    {
      label: "Pocket Stars Cup", tag: c.cups ? `🏆 ${c.cups}` : "",
      desc: `Pip, then Nova, then Orion in the final: ${money(CUP.reduce((a, r) => a + r.prize, 0))} for all three.`, run: () => showCup(app, false),
    },
    {
      label: "The Masters", tag: open ? (c.masters ? `🏆 ${c.masters}` : "") : "Locked",
      desc: open ? `Blaze, then Orion, then Vega in the final: ${money(MASTERS.reduce((a, r) => a + r.prize, 0))} for all three.` : "Win the Pocket Stars Cup to be invited.",
      run: () => { if (open) showCup(app, true); else sfxBack(); },
    },
    {
      label: "League", tag: (() => { const l = loadLeague(); return l && l.round < LEAGUE_ROUNDS ? `Round ${l.round + 1}` : c.leagues ? `🏆 ${c.leagues}` : ""; })(),
      desc: "A season against all five: play each once, while they play each other. Top the table for the title and the big prize.",
      run: () => showLeague(app),
    },
  ];
  app.menu.show({
    kicker: PLATFORM.name, title: TITLE, subtitle: "Pool", head: "Tournament", badge: app.purse(),
    back: () => app.showMenu("Tournament"), items, selected: rowOf(items, focus) ?? (open ? 1 : 0),
  });
}

/** A cup: three games in a row, each harder; lose one and you're out. */
export function showCup(app: App, masters: boolean): void {
  const saved = loadMatch();
  const lose = saved?.bet ? ` Your unfinished game and its ${money(saved.bet)} bet will be lost.` : saved ? " Your unfinished game will be lost." : "";
  const c = loadCareer();
  const rounds = roundsOf(masters);
  const total = rounds.reduce((a, r) => a + r.prize, 0);
  const [won, reached] = masters ? [c.masters, c.mastersBest] : [c.cups, c.cupBest];
  const best = reached ? ` Your best: ${won ? `won ${won} time${won === 1 ? "" : "s"}` : `reached the ${rounds[Math.min(2, reached - 1)].name.toLowerCase()}`}.` : "";
  app.menu.show({
    kicker: PLATFORM.name, title: TITLE, subtitle: "Pool", head: masters ? "The Masters" : "Pocket Stars Cup",
    badge: app.purse(),
    back: () => showTournament(app, masters ? "The Masters" : "Pocket Stars Cup"),
    items: [
      rackRow(app, () => undefined),
      ...rounds.map((r, i) => ({
        label: `${r.name}: ${CPU_NAMES[r.level]}`, tag: `+${money(r.prize)}`,
        desc: `${LEVEL_TEXT[r.level]} Win to ${i < 2 ? "go through and " : ""}take ${money(r.prize)}.`, run: () => undefined,
      })),
      {
        label: masters ? "Start the Masters" : "Start the cup", desc: `Free to enter. Win all three for ${money(total)} and the trophy.${best}${lose}`,
        run: () => { unlockAudio(); clearMatch(); playCup(app, 0, masters); },
      },
    ],
    selected: 4,
  });
}

export function playCup(app: App, round: number, masters = false): void {
  const r = roundsOf(masters)[round];
  app.play({ kind: "cpu", level: r.level, game: app.settings.rack, cup: round, ...(masters ? { masters } : {}) }, [app.myName(), CPU_NAMES[r.level]]);
}
