/** The end of a game: the results, face to face, and what was won. */
import type { Level } from "../../core/ai";
import { PARTY_ROUNDS, champion, decide, newParty, nextMatch, pairing } from "../../core/party";
import type { Outcome, Seat } from "../../core/rules";
import { ballImage } from "../../game/three/hud3d";
import { potRate } from "../../core/matchStats";
import { levelOf, loadXp, titleOf } from "../xp";
import { sfxMove, sfxTap, sfxTick } from "../../ui/audio";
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
  // money won counts up in the pot, and the wallet ticks up with it
  const prize = bet > 0 ? (won ? bet * PAYOUT : 0) : cup !== null && won ? app.cupPrize : news?.prize ?? 0;
  const potSum = h("span", {}, "");
  const potIn = bet > 0
    ? [svg(moneyIcon(44)), won ? potSum : h("span", {}, money(bet).slice(1))]
    : cup !== null && won ? [h("span", { class: "res-trophy" }, cup === 2 ? "🏆" : ""), potSum]
    : pt && champion(after!) !== null ? [h("span", { class: "res-trophy" }, "🏆"), h("span", {}, "Party cup")]
    : news?.prize ? [h("span", { class: "res-trophy" }, news.place === 1 ? "🏆" : ""), potSum]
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
  const sumText = (n: number) => bet > 0 ? money(n).slice(1) : `+${money(n)}`;
  const purse = h("div", { class: "res-wallet" }, app.purse(balance() - prize));
  countUp(prize, n => {
    potSum.textContent = sumText(n);
    purse.replaceChildren(app.purse(balance() - prize + n));
  }, () => { purse.classList.remove("bump"); void purse.offsetWidth; purse.classList.add("bump"); });
  const potEl = h("div", { class: `res-pot${bet > 0 || (cup !== null && won) ? (won ? " money" : " lost") : ""}` }, ...potIn);
  app.results.replaceChildren(
    bet > 0 ? purse : "",
    h("div", { class: "res-stage" },
      card(0),
      h("div", { class: "res-mid" },
        app.raceOf() > 1 ? h("div", { class: "res-vs res-frames" }, `${app.frames[0]}–${app.frames[1]}`) : h("div", { class: "res-vs" }, "VS"),
        potEl,
        note ? h("div", { class: "res-note" }, note) : "",
        news ? h("div", { class: "res-reason" }, news.reason) : reason ? h("div", { class: "res-reason" }, reason) : "",
        cpu ? xpRow(app) : ""),
      card(1)),
    h("div", { class: "res-actions" }, ...buttons));
  app.results.hidden = false;
  resultKeys(app, buttons, playAgain);
  if (prize > 0 && bet > 0 && !document.documentElement.classList.contains("calm")) {
    window.setTimeout(() => { if (potEl.isConnected) coinsFly(potEl, purse, Math.min(14, 4 + Math.round(prize / 8))); }, 450);
  }
}

/**
 * Winnings on their way: gold coins spring out of the pot one after another and arc up into the
 * wallet in the corner while the sum counts up.
 */
function coinsFly(from: HTMLElement, to: HTMLElement, n: number): void {
  const a = from.getBoundingClientRect(), b = to.getBoundingClientRect();
  const x0 = a.left + a.width / 2, y0 = a.top + a.height * 0.4;
  const x1 = b.left + b.width * 0.25, y1 = b.top + b.height / 2;
  for (let i = 0; i < n; i++) {
    window.setTimeout(() => {
      const coin = h("i", { class: "coin-fly", "aria-hidden": "true" });
      coin.style.left = `${x0}px`;
      coin.style.top = `${y0}px`;
      document.body.append(coin);
      const dx = x1 - x0, dy = y1 - y0, spread = (Math.random() - 0.5) * 120;
      const flight = coin.animate([
        { transform: "translate(-50%, -50%) scale(.4) rotateY(0deg)", opacity: 0 },
        { transform: `translate(calc(-50% + ${spread}px), calc(-50% - ${40 + Math.random() * 40}px)) scale(1.1) rotateY(180deg)`, opacity: 1, offset: 0.3 },
        { transform: `translate(calc(-50% + ${dx * 0.6 + spread * 0.5}px), calc(-50% + ${dy * 0.75}px)) scale(.9) rotateY(400deg)`, opacity: 1, offset: 0.75 },
        { transform: `translate(calc(-50% + ${dx}px), calc(-50% + ${dy}px)) scale(.45) rotateY(540deg)`, opacity: 0.2 },
      ], { duration: 820 + Math.random() * 160, easing: "cubic-bezier(.45, 0, .55, 1)", fill: "forwards" });
      flight.onfinish = () => coin.remove();
    }, i * 85);
  }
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
  // the numbers count up as the cards come in (straight away with reduced motion)
  const cell = (value: number, label: string, unit = "") => {
    const num = h("strong", {}, `${value}${unit}`);
    if (value > 0 && !document.documentElement.classList.contains("calm")) {
      num.textContent = `0${unit}`;
      const t0 = performance.now();
      const step = () => {
        const t = Math.min(1, Math.max(0, (performance.now() - t0 - 500) / 700));
        num.textContent = `${Math.round(value * (1 - (1 - t) ** 3))}${unit}`;
        if (t < 1) requestAnimationFrame(step);
      };
      requestAnimationFrame(step);
    }
    return h("div", {}, num, h("span", {}, label));
  };
  return h("div", { class: "res-stats", title: `${s.shots} shot${s.shots === 1 ? "" : "s"}, ${s.fouls} foul${s.fouls === 1 ? "" : "s"}` },
    cell(s.potted, "Potted"), cell(s.best, "Best run"), cell(potRate(s), "Pot rate", "%"));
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

/**
 * Money won, counted up: `show` is given each amount from nothing to `to` as it goes, a tick for
 * each step, then `done` as it lands. It waits a moment for the results to come in, then goes
 * quickly at first and slows to the last dollar. With reduced motion, the sum straight away.
 */
function countUp(to: number, show: (n: number) => void, done: () => void): void {
  if (to <= 0 || document.documentElement.classList.contains("calm")) { show(to); return; }
  show(0);
  const WAIT = 450, DUR = Math.min(1400, 500 + to * 6);
  const t0 = performance.now();
  let last = 0;
  const step = () => {
    const t = Math.min(1, Math.max(0, (performance.now() - t0 - WAIT) / DUR));
    const n = Math.round(to * (1 - (1 - t) ** 3));
    if (n !== last) { last = n; show(n); sfxTick(); }
    if (t < 1) requestAnimationFrame(step);
    else { show(to); done(); }
  };
  requestAnimationFrame(step);
}
