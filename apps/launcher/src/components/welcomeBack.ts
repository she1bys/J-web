import { formatPlayTime, localStats, recentActivity } from "@joanagame/shared";
import { gameById, playUrl } from "../catalog/catalog";
import { h } from "./dom";
import { icon } from "./icons";
import { playOnClick } from "./launch";
import { sfx } from "./sound";
import { TROPHY_TIERS, earnedTrophies, trophyDef, trophySvg } from "@joanagame/shared/trophies";

/**
 * "Welcome back": when you come back to the launcher from a game, a card along the bottom says
 * what you just did, like a console's notification: the game's cover, how long you played, what
 * you were in the middle of, and a button to go straight back in (to carry on where you were, when
 * the game left a place to carry on from). Starting a game notes where you were (`noteLeaving`);
 * coming back reads it once (`welcomeBack`). Nothing when you were only gone a moment.
 */

const KEY = "jg.away";
/** On screen this long (longer while you point at it). */
const SHOW_MS = 9000;

interface Away {
  game: string;
  /** when you left (ms) */
  at: number;
  /** the game's play time on this device when you left */
  seconds: number;
  /** opened in another tab (this one stayed here) */
  newTab: boolean;
}

/** Starting a game: remember which, and its play time so far. */
export function noteLeaving(game: string, newTab: boolean): void {
  const away: Away = { game, at: Date.now(), seconds: localStats()[game]?.play_seconds ?? 0, newTab };
  try { sessionStorage.setItem(KEY, JSON.stringify(away)); } catch { /* private mode: no card */ }
}

function read(): Away | null {
  try {
    const a = JSON.parse(sessionStorage.getItem(KEY) ?? "null") as Away | null;
    return a && typeof a.game === "string" && typeof a.at === "number" ? a : null;
  } catch {
    return null;
  }
}

let card: HTMLElement | null = null;

/** Back in the launcher: the card, if there's something to say. `newTab` says whether to play in one. */
export function welcomeBack(newTab: boolean): void {
  const away = read();
  if (!away || document.visibilityState !== "visible") return;
  const game = gameById(away.game);
  const stats = localStats()[away.game];
  const played = (stats?.play_seconds ?? 0) - away.seconds;
  // The game counts its own play time; while that hasn't come in yet (or the game doesn't keep
  // one), the time away from this page, when the game had this tab to itself.
  const gone = (Date.now() - away.at) / 1000;
  const seconds = played >= 30 ? played : !away.newTab && gone < 6 * 3600 ? gone : 0;
  // A game still open in another tab: say nothing until it has some play time to show.
  if (away.newTab && played < 60) return;
  try { sessionStorage.removeItem(KEY); } catch { /* fine */ }
  if (!game || seconds < 30) return;

  const last = recentActivity().find(a => a.game === away.game && a.at >= away.at - 1000);
  const resume = last?.resume ?? "";
  const doing = last ? [last.title, last.detail].filter(Boolean).join(" · ") : "";
  const total = stats?.play_seconds ?? 0;
  // trophies earned in it meanwhile: how many, the best one's cup and their names
  const won = earnedTrophies(away.game).filter(t => t.at >= away.at - 1000).map(t => trophyDef(t.game, t.id)!).filter(Boolean);
  const best = TROPHY_TIERS.find(t => won.some(w => w.tier === t.tier))?.tier;
  const cup = h("span", { class: "wb-cup", "aria-hidden": "true" });
  if (best) cup.innerHTML = trophySvg(best, 18);

  card?.remove();
  const close = () => {
    if (!el.isConnected || el.classList.contains("out")) return;
    el.classList.add("out");
    window.setTimeout(() => el.remove(), 320);
  };
  const go = playOnClick(h("a", { class: "wb-go", href: playUrl(game, resume), target: newTab ? "_blank" : null, onclick: close }, icon("play", 16), resume ? "continue" : "play again"), game);
  const el = h("div", { class: "wb", role: "status", "aria-live": "polite", style: { "--tint": game.accent } },
    h("span", { class: "wb-cover", style: game.coverSmall ? { backgroundImage: `url("${game.coverSmall}")` } : null }),
    h("div", { class: "wb-text" },
      h("small", null, "welcome back"),
      h("b", null, `${formatPlayTime(seconds)} in ${game.title}`),
      h("span", null, doing || (total > seconds + 59 ? `${formatPlayTime(total)} played in all` : "nice game")),
      won.length > 0 && h("span", { class: "wb-tr", title: won.map(w => w.name).join(", ") }, cup,
        h("b", null, won.length === 1 ? "1 trophy" : `${won.length} trophies`), ` · ${won.map(w => w.name).join(", ")}`)),
    go,
    h("button", { class: "wb-x", type: "button", "aria-label": "Close", "data-sfx": "", onclick: close }, icon("x", 16)));
  card = el;
  document.body.append(el);
  sfx("pick");

  let timer = window.setTimeout(close, SHOW_MS);
  el.addEventListener("pointerenter", () => window.clearTimeout(timer));
  el.addEventListener("pointerleave", () => { timer = window.setTimeout(close, 3000); });
  el.addEventListener("focusin", () => window.clearTimeout(timer));
}
