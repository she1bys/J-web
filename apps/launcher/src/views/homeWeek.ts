import { accountStats, accountsEnabled, recentActivity, type AccountState } from "@joanagame/shared";
import { forumsEnabled, postCount } from "@joanagame/shared/forums";
import { earnedTrophies, nextTrophies } from "@joanagame/shared/trophies";
import { gameById } from "../catalog/catalog";
import { link } from "../app/router";
import { h } from "../components/dom";
import { icon } from "../components/icons";
import { aimNext } from "../components/trophyList";
import { bg, shortTime } from "./parts";

/*
 * Two Home cards: last week in a few numbers (shown at the start of each week), and the trophies
 * closest to done across every game.
 */

const DAY = 864e5;

/** Midnight at the start of this week's Monday, local time. */
function weekStart(t = Date.now()): number {
  const d = new Date(t);
  d.setHours(0, 0, 0, 0);
  d.setDate(d.getDate() - ((d.getDay() + 6) % 7));
  return d.getTime();
}
const weekId = (start: number) => new Date(start).toLocaleDateString("en-CA");

interface WeekNote {
  /** the week (its Monday) these totals were taken in */
  week: string;
  /** play time per game, as it stood at the first visit that week */
  totals: Record<string, number>;
  /** what was played the week before, worked out at that first visit */
  last?: { week: string; seconds: Record<string, number> };
}

/**
 * There's no history of play time, only running totals; so the first visit of each week notes them,
 * and the next week's first visit takes one from the other. Last week's play is known from the
 * second week on (and only when there was a visit in each).
 */
function noteWeek(key: string, totals: Record<string, number>): WeekNote["last"] {
  const now = weekStart();
  const week = weekId(now);
  const lastWeek = weekId(weekStart(now - DAY));
  let st: WeekNote | null = null;
  try { st = JSON.parse(localStorage.getItem(key) ?? "null") as WeekNote | null; } catch { st = null; }
  if (st && st.week === week) return st.last?.week === lastWeek ? st.last : undefined;
  let last: WeekNote["last"];
  if (st && st.week === lastWeek && st.totals) {
    const seconds: Record<string, number> = {};
    for (const [g, n] of Object.entries(totals)) seconds[g] = Math.max(0, n - (st.totals[g] ?? 0));
    last = { week: lastWeek, seconds };
  }
  try { localStorage.setItem(key, JSON.stringify({ week, totals, last } satisfies WeekNote)); } catch { /* private mode */ }
  return last;
}

/**
 * Last week at a glance: play time, the game you played most, trophies won and forum posts. Shown
 * Monday to Wednesday, when there was something to show, until put away.
 */
export function weeklyRecap(acc: AccountState): HTMLElement | null {
  const who = acc.status === "signed-in" && acc.userId ? acc.userId : "local";
  const noteKey = `joanagame.week.${who}`;
  const hideKey = `joanagame.recap.hidden.${who}`;
  const start = weekStart();
  const from = weekStart(start - DAY);
  const day = (new Date().getDay() + 6) % 7; // 0 = Monday
  let hidden = false;
  try { hidden = localStorage.getItem(hideKey) === weekId(start); } catch { hidden = true; }
  const show = day <= 2 && !hidden;

  const box = h("section", { class: "card card-pad wr-card", "aria-label": "Your week", hidden: true });
  void (async () => {
    const stats = await accountStats().catch(() => ({}));
    const totals = Object.fromEntries(Object.entries(stats).map(([g, s]) => [g, s.play_seconds || 0]));
    const last = noteWeek(noteKey, totals);
    if (!show) return;

    const inWeek = (t: number) => t >= from && t < start;
    const trophies = earnedTrophies().filter(t => inWeek(t.at)).length;
    const seconds = last ? Object.values(last.seconds).reduce((a, b) => a + b, 0) : 0;
    // the game played most: by time where it's known, else by the times it was opened
    let top: string | null = null;
    if (last && seconds > 0) top = Object.entries(last.seconds).sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;
    if (!top) {
      const opened = new Map<string, number>();
      for (const a of recentActivity()) if (inWeek(a.at)) opened.set(a.game, (opened.get(a.game) ?? 0) + 1);
      top = [...opened].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;
    }
    const posts = acc.status === "signed-in" && acc.userId && accountsEnabled() && forumsEnabled()
      ? await postCount(acc.userId, from, start).catch(() => 0) : 0;
    const game = top ? gameById(top) : undefined;
    if (!seconds && !trophies && !posts && !game) return;

    const range = `${new Date(from).toLocaleDateString(undefined, { day: "numeric", month: "short" })} – ${new Date(start - DAY).toLocaleDateString(undefined, { day: "numeric", month: "short" })}`;
    const stat = (ic: string, value: string, label: string) =>
      h("li", { class: "wr-stat" }, h("span", { class: "wr-ic", "aria-hidden": "true" }, icon(ic, 20)), h("b", null, value), h("small", null, label));
    box.replaceChildren(
      h("h2", { class: "card-title" }, icon("calendar", 18), "your week", h("span", { class: "wr-range" }, range),
        h("button", { class: "ck-hide", type: "button", "aria-label": "Put away last week's recap", title: "Put away", "data-sfx": "close", onclick: () => {
          try { localStorage.setItem(hideKey, weekId(start)); } catch { /* private mode */ }
          box.remove();
        } }, icon("x", 16))),
      h("ul", { class: "wr-stats", role: "list" },
        last && stat("clock", shortTime(seconds), "played"),
        stat("trophy", String(trophies), trophies === 1 ? "trophy won" : "trophies won"),
        forumsEnabled() && acc.status === "signed-in" && stat("forum", String(posts), posts === 1 ? "forum post" : "forum posts"),
        game && h("li", { class: "wr-stat wr-game" },
          h("a", { href: link(`games/${game.id}`), "data-sfx": "nav", "aria-label": `Played most: ${game.title}` },
            h("span", { class: "thumb", style: bg(game.coverSmall), "aria-hidden": "true" }),
            h("span", null, h("b", null, game.title), h("small", null, "played most"))))));
    box.hidden = false;
  })();
  return box;
}

/** The trophies closest to done in every game (or the most common ones), once you've started on them. */
export function aimNextHome(): HTMLElement | null {
  const started = earnedTrophies().length > 0 || nextTrophies({ max: 1 }).some(t => t.progress !== null);
  if (!started) return null;
  const list = aimNext({ max: 3 });
  if (!list) return null;
  list.classList.add("an-grid");
  return h("section", { class: "card card-pad aim-card aim-home", "aria-label": "Aim for next" },
    h("h2", { class: "card-title" }, icon("target", 18), "aim for next"), list);
}
