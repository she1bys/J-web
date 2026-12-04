import type { AccountState } from "@joanagame/shared";
import { CONTROL_LABELS, formatDate, playUrl, type Game } from "../catalog/catalog";
import type { Prefs } from "../app/prefs";
import { link, type Route } from "../app/router";
import { h, type Child } from "../components/dom";
import { icon } from "../components/icons";

/** What every page gets to draw itself. */
export interface ViewContext {
  route: Route;
  account: AccountState;
  prefs: Prefs;
  setPrefs(patch: Partial<Prefs>): void;
  /** Called with the top bar's search text as it's typed. */
  onSearch(fn: (q: string) => void): void;
  search: string;
}

export type View = (ctx: ViewContext) => HTMLElement;

export const bg = (url: string): Record<string, string> => (url ? { backgroundImage: `url("${url}")` } : {});

export function sectionHead(title: string, extra?: Child): HTMLElement {
  return h("div", { class: "section-head" }, h("h2", null, title), extra);
}

/** The Play button: a real link, so it also works with a middle click or "open in new tab". */
export function playLink(game: Game, prefs: Prefs, o: { resume?: string; label?: string; className?: string } = {}): HTMLAnchorElement {
  const a = h("a", { class: o.className ?? "btn btn-accent btn-lg btn-play", href: playUrl(game, o.resume) }, icon("play", 20), o.label ?? "Play");
  if (prefs.openIn === "new") {
    a.target = "_blank";
    a.rel = "noopener";
  }
  return a;
}

export function isNew(game: Game, days = 21): boolean {
  return Date.now() - new Date(`${game.released}T12:00:00`).getTime() < days * 864e5;
}

export function isUpdated(game: Game, days = 14): boolean {
  return !isNew(game) && Date.now() - new Date(`${game.updated}T12:00:00`).getTime() < days * 864e5;
}

export function gameCard(game: Game): HTMLElement {
  const tag = isNew(game) ? h("span", { class: "badge" }, "New") : isUpdated(game) ? h("span", { class: "badge badge-ink" }, "Updated") : null;
  return h("a", { class: "card game-card", href: link(`games/${game.id}`) },
    h("div", { class: `cover${game.coverUrl ? "" : " no-art"}`, style: bg(game.coverUrl) }, tag),
    h("div", { class: "body" },
      h("h3", null, game.title),
      h("p", null, game.tagline),
      h("div", { class: "chips" }, game.genres.slice(0, 3).map(g => h("span", { class: "chip" }, g))),
      h("div", { class: "meta" },
        h("span", null, icon("users", 14), game.players.max > 1 ? `1–${game.players.max}` : "1"),
        game.offline && h("span", null, icon("offline", 14), "Offline"),
        h("span", null, icon("calendar", 14), formatDate(game.updated))),
    ),
  );
}

export function soonCard(): HTMLElement {
  return h("div", { class: "soon-card" }, icon("spark", 32), h("b", null, "More games coming soon"),
    h("p", null, "New games land here automatically. Your account works in all of them."));
}

/** A big banner for a game, with its cover behind it. */
export function hero(game: Game, prefs: Prefs, o: { kicker?: string; details?: boolean; className?: string } = {}): HTMLElement {
  return h("section", { class: `hero ${o.className ?? ""}${game.coverUrl ? "" : " no-art"}`, style: bg(game.coverUrl), "aria-label": game.title },
    h("div", { class: "hero-body" },
      h("div", { class: "hero-kicker" },
        o.kicker && h("span", { class: "badge" }, o.kicker),
        isNew(game) && !o.kicker && h("span", { class: "badge" }, "New"),
        h("span", { class: "chips" }, game.genres.slice(0, 3).map(g => h("span", { class: "chip" }, g)))),
      h("h2", null, game.title),
      h("p", null, game.tagline),
      h("div", { class: "hero-meta" },
        h("span", null, icon("users", 16), game.players.label),
        h("span", null, icon("tag", 16), `Version ${game.version}`),
        game.offline && h("span", null, icon("offline", 16), "Plays offline"),
        h("span", { "aria-label": game.controls.map(c => CONTROL_LABELS[c].label).join(", ") },
          game.controls.map(c => icon(CONTROL_LABELS[c].icon, 16)))),
      h("div", { class: "hero-actions" },
        playLink(game, prefs),
        o.details && h("a", { class: "btn btn-lg", href: link(`games/${game.id}`) }, icon("info", 20), "Details")),
    ),
  );
}

export function empty(iconName: string, title: string, text: string, action?: Child): HTMLElement {
  return h("div", { class: "empty" }, icon(iconName, 32), h("b", null, title), h("p", null, text), action);
}

export function greetingWord(d = new Date()): string {
  const hr = d.getHours();
  return hr < 5 ? "Good night" : hr < 12 ? "Good morning" : hr < 18 ? "Good afternoon" : "Good evening";
}

/** "3h 20m", "45m", "0m": short enough for a stat tile. */
export function shortTime(seconds: number): string {
  const m = Math.floor(seconds / 60);
  const hr = Math.floor(m / 60);
  return hr ? (m % 60 ? `${hr}h ${m % 60}m` : `${hr}h`) : `${m}m`;
}
