/** The end of a game: the results, face to face, and what was won. */
import type { Level } from "../../core/ai";
import { PARTY_ROUNDS, champion, decide, newParty, nextMatch, pairing } from "../../core/party";
import type { Outcome, Seat } from "../../core/rules";
import { ballImage } from "../../game/three/hud3d";
import { potRate } from "../../core/matchStats";
import { levelOf, loadXp, titleOf } from "../xp";
import { sfxMove, sfxTap } from "../../ui/audio";
import { CPU_NAMES } from "../../ui/avatars";
import { h, icon, svg } from "../../ui/dom";

import { PAYOUT, balance, money, moneyIcon } from "../wallet";
import { loadStats } from "../store";
import type { App } from "../App";
import { roundsOf } from "../common";
import { watchReel } from "./reels";
import { showLeague, playCup } from "./tournament";
import { playParty } from "./party";
import { showCpu } from "./menus";

export function hideResults(app: App): void {
  app.results.hidden = true;
  app.results.replaceChildren();
  if (app.resultsKeys) window.removeEventListener("keydown", app.resultsKeys, { capture: true });
  app.resultsKeys = null;
}

/** The end of a game: the winner over their picture, both players face to face, what was won. */
export function showOver(app: App, out: Outcome): void {
  const winner = out.state.winner!;
  const cpu = app.mode.kind === "cpu";
  // (the message ends with who won, which the screen shows anyway)
  const name = app.names[winner].replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const reason = out.message.replace(new RegExp(`\\s*(${name}|You) wins?!?$`), "").replace(/\.$/, "");
  const stats = cpu ? loadStats()[(app.mode as { level: Level }).level] : null;
  const bet = app.lastBet;
  const won = cpu && winner === 0;
  const record = stats ? `You've won ${stats.won} of ${stats.played} against ${app.names[1]}` : "";
  const m = app.mode;
  const cup = m.kind === "cpu" && m.cup !== undefined ? m.cup : null;
  const masters = m.kind === "cpu" && !!m.masters;
  const rounds = roundsOf(masters);
  const cupNote = cup === null ? "" : won
    ? (cup === 2 ? `Champion! You won ${masters ? "the Masters" : "the cup"} and ${money(app.cupPrize)}` : `Through to the ${rounds[cup + 1].name.toLowerCase()} · +${money(app.cupPrize)}`)
    : `Out in the ${rounds[cup].name.toLowerCase()}`;
  // the party cup: who goes through, and the next match (or the champion)
  const pt = m.kind === "local" && m.party ? m.party : null;
  const after = pt ? decide(pt, pt.match, winner) : null;
  const nextUp = after ? nextMatch(after) : null;
  const pairUp = after && nextUp !== null ? pairing(after, nextUp) : null;
  const partyNote = !after ? "" : champion(after) !== null ? `${app.names[winner]} wins the party cup!`
    : `${app.names[winner]} goes through to the final`;
  const news = app.leagueNews;
  const mv = app.ratingMove;
  const rated = m.kind === "cpu" && m.rated && mv ? `Your rating: ${mv.to} (${mv.to >= mv.from ? "+" : "−"}${Math.abs(mv.to - mv.from)})` : "";
  const note = news?.note || cupNote || partyNote || (bet > 0 ? (won ? `You won ${money(bet * PAYOUT)}` : `You lost your ${money(bet)} bet`) : rated || record);
  const again = bet > 0 && balance() >= bet ? bet : 0;
  app.hud.hidden = true;
  const card = (seat: Seat) => h("div", { class: `res-card${seat === winner ? " won" : ""}${seat === 1 ? " right" : ""}` },
    h("div", { class: "res-label" }, seat === winner ? "Winner" : ""),
    h("div", { class: "res-face" }, app.avatarFor(seat)),
    h("div", { class: "res-name" }, app.names[seat]),
    statsRow(app, seat));
  const potIn = bet > 0
    ? [svg(moneyIcon(44)), h("span", {}, money(won ? bet * PAYOUT : bet).slice(1))]
    : cup !== null && won ? [h("span", { class: "res-trophy" }, cup === 2 ? "🏆" : ""), h("span", {}, `+${money(app.cupPrize)}`)]
    : pt && champion(after!) !== null ? [h("span", { class: "res-trophy" }, "🏆"), h("span", {}, "Party cup")]
    : news?.prize ? [h("span", { class: "res-trophy" }, news.place === 1 ? "🏆" : ""), h("span", {}, `+${money(news.prize)}`)]
    : [h("img", { src: ballImage(8), alt: "", draggable: "false" }), h("span", {}, cup !== null ? rounds[cup].name : news ? "League" : pt ? PARTY_ROUNDS[pt.match] : cpu ? (m.kind === "cpu" && m.rated ? "Matched" : "Friendly") : "VS")];
  const go = (f: () => void) => () => { sfxTap(); hideResults(app); f(); };
  const next = cup === null ? null : won && cup < 2 ? cup + 1 : 0;
  const playAgain = news
    ? h("button", { class: "ui-btn ui-primary res-again", type: "button", onclick: go(() => showLeague(app)) }, news.done ? "The final table" : "The league table")
    : after
    ? h("button", { class: "ui-btn ui-primary res-again", type: "button", onclick: go(() => playParty(app, pairUp ? after : newParty(after.players))) },
      pairUp ? `${PARTY_ROUNDS[nextUp!]} · ${after.players[pairUp[0]]} vs ${after.players[pairUp[1]]}` : "New party cup")
    : next !== null
    ? h("button", { class: "ui-btn ui-primary res-again", type: "button", onclick: go(() => playCup(app, next, masters)) },
      won && cup! < 2 ? `${rounds[next].name} · vs ${CPU_NAMES[rounds[next].level]}` : masters ? "Play the Masters again" : "Play the cup again")
    : h("button", { class: "ui-btn ui-primary res-again", type: "button", onclick: go(() => app.playAgain(again)) },
      again ? `Play again · ${money(again)}` : "Play again");
  const buttons: HTMLElement[] = [
    h("button", { class: "ui-square res-back", type: "button", "aria-label": "Main menu", title: "Main menu (Esc)", onclick: go(() => app.showMenu()) }, icon("back", 26)),
    playAgain,
  ];
  if (app.reel.length > 1) buttons.push(h("button", { class: "ui-square res-reel", type: "button", "aria-label": "Watch the game again", title: "Watch the game again", onclick: () => { sfxTap(); watchReel(app, 0); } }, icon("replay", 24)));
  if (cpu && cup === null && !news) buttons.push(h("button", { class: "ui-btn res-change", type: "button", onclick: go(() => showCpu(app)) }, "Change opponent"));
  app.results.replaceChildren(
    bet > 0 ? h("div", { class: "res-wallet" }, app.purse()) : "",
    h("div", { class: "res-stage" },
      card(0),
      h("div", { class: "res-mid" },
        app.raceOf() > 1 ? h("div", { class: "res-vs res-frames" }, `${app.frames[0]}–${app.frames[1]}`) : h("div", { class: "res-vs" }, "VS"),
        h("div", { class: `res-pot${bet > 0 || (cup !== null && won) ? (won ? " money" : " lost") : ""}` }, ...potIn),
        note ? h("div", { class: "res-note" }, note) : "",
        news ? h("div", { class: "res-reason" }, news.reason) : reason ? h("div", { class: "res-reason" }, reason) : "",
        cpu ? xpRow(app) : ""),
      card(1)),
    h("div", { class: "res-actions" }, ...buttons));
  app.results.hidden = false;
  resultKeys(app, buttons, playAgain);
}

/** Your level, how far through it, and the XP this game brought. */
export function xpRow(app: App): HTMLElement {
  const l = levelOf(loadXp());
  return h("div", { class: "res-xp", title: `${l.into} of ${l.need} XP to level ${l.level + 1}` },
    h("span", {}, `Level ${l.level}`),
    h("em", {}, app.xpGame ? `+${app.xpGame} XP` : titleOf(l.level)),
    h("div", { class: "res-bar" }, h("i", { style: `--k:${(l.into / l.need).toFixed(3)}` })));
}

/** A player's numbers for the game just played, under their name on the results. */
export function statsRow(app: App, seat: Seat): HTMLElement {
  const s = app.stats[seat];
  const cell = (value: string, label: string) => h("div", {}, h("strong", {}, value), h("span", {}, label));
  return h("div", { class: "res-stats", title: `${s.shots} shot${s.shots === 1 ? "" : "s"}, ${s.fouls} foul${s.fouls === 1 ? "" : "s"}` },
    cell(String(s.potted), "Potted"), cell(String(s.best), "Best run"), cell(`${potRate(s)}%`, "Pot rate"));
}

/** Enter takes the main button, Escape the first (back), the arrows move between them. */
export function resultKeys(app: App, buttons: HTMLElement[], main: HTMLElement): void {
  main.focus({ preventScroll: true });
  app.resultsKeys = e => {
    if (app.results.hidden) return;
    const i = buttons.indexOf(document.activeElement as HTMLElement);
    if (e.key === "Escape" || e.key === "Backspace") (buttons[0] as HTMLButtonElement).click();
    else if (e.key === "ArrowRight" || e.key === "ArrowLeft") {
      const n = (Math.max(0, i) + (e.key === "ArrowRight" ? 1 : buttons.length - 1)) % buttons.length;
      buttons[n].focus();
      sfxMove();
    } else if (e.key === "Enter" || e.key === " ") (i >= 0 ? buttons[i] : main).click();
    else return;
    e.preventDefault();
    e.stopImmediatePropagation();
  };
  window.addEventListener("keydown", app.resultsKeys, { capture: true });
}

/** The end of practice or a challenge: what you did, the stars, what next. */
export function showSoloOver(app: App, o: {
  kicker: string; title: string; stars?: number; note: string; reason?: string; /** A chart or the like, under the note. */ extra?: HTMLElement;
  again: { label: string; run: () => void }; other?: { label: string; run: () => void }; back?: () => void;
  /** A line to share (the share sheet, or copied), for a result worth showing off. */
  share?: string;
}): void {
  app.hud.hidden = true;
  const go = (f: () => void) => () => { sfxTap(); hideResults(app); f(); };
  const main = h("button", { class: "ui-btn ui-primary res-again", type: "button", onclick: go(o.again.run) }, o.again.label);
  const buttons: HTMLElement[] = [
    h("button", { class: "ui-square res-back", type: "button", "aria-label": "Back", title: "Back (Esc)", onclick: go(o.back ?? (() => app.showMenu())) }, icon("back", 26)),
    main,
  ];
  if (o.other) buttons.push(h("button", { class: "ui-btn res-change", type: "button", onclick: go(o.other.run) }, o.other.label));
  if (o.share) {
    const text = o.share;
    const btn: HTMLButtonElement = h("button", { class: "ui-square res-share", type: "button", "aria-label": "Share", title: "Share" }, icon("share", 24));
    btn.onclick = () => {
      sfxTap();
      const done = () => { btn.replaceChildren(icon("check", 24)); btn.title = "Copied: paste it anywhere"; btn.setAttribute("aria-label", btn.title); };
      const url = location.origin + location.pathname;
      if (typeof navigator.share === "function") navigator.share({ text, url }).catch(() => undefined);
      else navigator.clipboard?.writeText(`${text}\n${url}`).then(done, () => undefined);
    };
    buttons.push(btn);
  }
  const stars = o.stars === undefined ? "" : h("div", { class: "res-stars", "aria-label": `${o.stars} of 3 stars` },
    ...[0, 1, 2].map(i => h("span", { class: `res-star${i < o.stars! ? " on" : ""}`, style: `--i:${i}` }, icon("star", 64))));
  app.results.replaceChildren(
    h("div", { class: "res-solo" },
      h("div", { class: "res-kicker" }, o.kicker),
      h("div", { class: "res-title" }, o.title),
      stars,
      h("div", { class: "res-note" }, o.note),
      o.extra ?? "",
      o.reason ? h("div", { class: "res-reason" }, o.reason) : "",
      xpRow(app)),
    h("div", { class: "res-actions" }, ...buttons));
  app.results.hidden = false;
  resultKeys(app, buttons, main);
}
