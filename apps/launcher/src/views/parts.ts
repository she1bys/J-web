import type { AccountState } from "@joanagame/shared";
import { CONTROL_LABELS, formatDate, playUrl, type Game } from "../catalog/catalog";
import type { Prefs } from "../app/prefs";
import { link, type Route } from "../app/router";
import { h, type Child } from "../components/dom";
import { celebrateLink, tilt } from "../components/fx";
import { icon } from "../components/icons";
import { resetAmbient, setAmbient } from "../components/space";

/** What every page gets to draw itself. */
export interface ViewContext {
  route: Route;
  account: AccountState;
  prefs: Prefs;
  setPrefs(patch: Partial<Prefs>): void;
}

export type View = (ctx: ViewContext) => HTMLElement;

export const bg = (url: string): Record<string, string> => (url ? { backgroundImage: `url("${url}")` } : {});

/** Accent colours, handed out in turn to decorate lists. */
export const CANDY = ["var(--accent)", "var(--violet)", "var(--cyan)", "var(--gold)", "var(--mint)", "var(--tangerine)"];

/** Pointing at (or tabbing to) a game tints the whole sky with its picture, like a console home screen. */
export function ambientOnHover<T extends HTMLElement>(el: T, url: string): T {
  if (!url) return el;
  el.addEventListener("pointerenter", e => e.pointerType === "mouse" && setAmbient(url));
  el.addEventListener("pointerleave", () => resetAmbient());
  el.addEventListener("focusin", () => setAmbient(url));
  el.addEventListener("focusout", () => resetAmbient());
  return el;
}

export function sectionHead(title: string, extra?: Child, emoji?: string): HTMLElement {
  return h("div", { class: "section-head" }, h("h2", null, emoji && h("span", { class: "wiggle", "aria-hidden": "true" }, emoji), title), extra);
}

/** The Play button: a real link (so middle click works), which celebrates before going. */
export function playLink(game: Game, prefs: Prefs, o: { resume?: string; label?: string; className?: string } = {}): HTMLAnchorElement {
  const a = h("a", { class: o.className ?? "btn btn-accent btn-lg btn-play", href: playUrl(game, o.resume) }, icon("play", 22), h("span", null, o.label ?? "Play"));
  if (prefs.openIn === "new") {
    a.target = "_blank";
    a.rel = "noopener";
  }
  return celebrateLink(a);
}

export function isNew(game: Game, days = 21): boolean {
  return Date.now() - new Date(`${game.released}T12:00:00`).getTime() < days * 864e5;
}

export function isUpdated(game: Game, days = 14): boolean {
  return !isNew(game) && Date.now() - new Date(`${game.updated}T12:00:00`).getTime() < days * 864e5;
}

/** A big game tile: leans towards the pointer, the picture drifts, and Play pops up. */
export function gameTile(game: Game, prefs: Prefs, i = 0): HTMLElement {
  const tag = isNew(game) ? h("span", { class: "sticker" }, "New!") : isUpdated(game) ? h("span", { class: "sticker sticker-sun" }, "Updated") : null;
  const tile = h("article", { class: "tile", style: { "--c": CANDY[i % CANDY.length] } },
    h("a", { class: "tile-link", href: link(`games/${game.id}`), "aria-label": `${game.title}: details`, "data-sfx": "nav" },
      h("div", { class: `tile-cover${game.coverUrl ? "" : " no-art"}` },
        h("div", { class: "tile-img", style: bg(game.coverUrl) }), h("span", { class: "glare" }), tag),
      h("div", { class: "tile-body" },
        h("h3", null, game.title),
        h("p", null, game.tagline),
        h("div", { class: "tile-meta" },
          h("span", null, icon("users", 16), game.players.max > 1 ? `1–${game.players.max}` : "1"),
          game.offline && h("span", null, icon("offline", 16), "Offline"),
          h("span", { "aria-label": game.controls.map(c => CONTROL_LABELS[c].label).join(", ") }, game.controls.map(c => icon(CONTROL_LABELS[c].icon, 16)))))),
    playLink(game, prefs, { className: "btn btn-accent tile-play", label: "Play" }),
  );
  return ambientOnHover(tilt(tile, 5), game.coverUrl);
}

export function soonTile(): HTMLElement {
  return h("div", { class: "tile tile-soon" },
    h("div", { class: "soon-q", "aria-hidden": "true" }, "?"),
    h("b", null, "More games are on the way"),
    h("p", null, "They'll pop up right here, and your account works in all of them."));
}

/** A big banner for a game, with its cover behind it. */
export function hero(game: Game, prefs: Prefs, o: { kicker?: string; className?: string } = {}): HTMLElement {
  return h("section", { class: `hero ${o.className ?? ""}${game.coverUrl ? "" : " no-art"}`, "aria-label": game.title },
    h("div", { class: "hero-img", style: bg(game.coverUrl) }),
    h("div", { class: "hero-body" },
      h("div", { class: "chips" },
        (o.kicker || isNew(game)) && h("span", { class: "sticker" }, o.kicker ?? "New!"),
        game.genres.slice(0, 3).map(g => h("span", { class: "chip chip-glass" }, g))),
      h("h1", null, game.title),
      h("p", null, game.tagline),
      h("div", { class: "hero-actions" }, playLink(game, prefs)),
      h("div", { class: "hero-meta" },
        h("span", null, icon("users", 16), game.players.label),
        game.offline && h("span", null, icon("offline", 16), "Plays offline"),
        h("span", null, icon("tag", 16), `v${game.version}`)),
    ),
  );
}

export function empty(iconName: string, title: string, text: string, action?: Child): HTMLElement {
  return h("div", { class: "empty" }, h("span", { class: "empty-ic" }, icon(iconName, 30)), h("b", null, title), h("p", null, text), action);
}

export function greetingWord(d = new Date()): string {
  const hr = d.getHours();
  return hr < 5 ? "Hey night owl" : hr < 12 ? "Good morning" : hr < 18 ? "Good afternoon" : "Good evening";
}

/** "3h 20m", "45m", "0m": short enough for a stat tile. */
export function shortTime(seconds: number): string {
  const m = Math.floor(seconds / 60);
  const hr = Math.floor(m / 60);
  return hr ? (m % 60 ? `${hr}h ${m % 60}m` : `${hr}h`) : `${m}m`;
}

export { formatDate };
