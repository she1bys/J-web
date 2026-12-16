import { recentActivity, timeAgo, type AccountState } from "@joanagame/shared";
import { trophyProgress, trophySet } from "@joanagame/shared/trophies";
import { CONTROL_LABELS, formatDate, playUrl, type Game } from "../catalog/catalog";
import type { Prefs } from "../app/prefs";
import { link, type Route } from "../app/router";
import { h, type Child } from "../components/dom";
import { playOnClick } from "../components/launch";
import { icon } from "../components/icons";

/** What every page gets to draw itself. */
export interface ViewContext {
  route: Route;
  account: AccountState;
  prefs: Prefs;
  setPrefs(patch: Partial<Prefs>): void;
}

export type View = (ctx: ViewContext) => HTMLElement;

/**
 * A page that can follow a change of address within its own section by itself (Social, going
 * from one friend to another), instead of being drawn again. `reroute` says whether it did.
 */
export type RoutedPage = HTMLElement & { reroute?: (route: Route) => boolean };

export const bg = (url: string): Record<string, string> => (url ? { backgroundImage: `url("${url}")` } : {});

/** The candy colours, for anything that wants a colour of its own (genre chips, section marks). */
const CANDY = ["var(--c-sky)", "var(--c-yellow)", "var(--c-mint)", "var(--c-violet)", "var(--c-orange)", "var(--c-pink)"];

/** The same word always gets the same colour. */
export function candyFor(word: string): string {
  let n = 0;
  for (const ch of word) n = (n * 31 + ch.charCodeAt(0)) >>> 0;
  return CANDY[n % CANDY.length];
}

/** A game's own colour, for its tiles and page. */
export const tint = (game: Game): Record<string, string> => ({ "--tint": game.accent });

export function genreChip(genre: string): HTMLElement {
  return h("span", { class: "chip chip-candy", style: { "--c": candyFor(genre) } }, genre);
}

/** A section's heading, with its icon (the same family as the panels' title bars). */
export function sectionHead(title: string, extra?: Child, ic?: string): HTMLElement {
  return h("div", { class: "section-head" }, h("h2", null, ic && icon(ic, 24), title), extra);
}

/** The Play button: a real link (so middle click works), which shows the loading card before going. */
export function playLink(game: Game, prefs: Prefs, o: { resume?: string; label?: string; className?: string } = {}): HTMLAnchorElement {
  const a = h("a", { class: o.className ?? "btn btn-accent btn-lg btn-play", href: playUrl(game, o.resume) }, icon("play", 22), h("span", null, o.label ?? "Play"));
  if (prefs.openIn === "new") {
    a.target = "_blank";
    a.rel = "noopener";
  }
  return playOnClick(a, game);
}

export function isNew(game: Game, days = 14): boolean {
  return Date.now() - new Date(`${game.released}T12:00:00`).getTime() < days * 864e5;
}

export function isUpdated(game: Game, days = 14): boolean {
  return !isNew(game) && Date.now() - new Date(`${game.updated}T12:00:00`).getTime() < days * 864e5;
}

/**
 * A big game tile: leans towards the pointer, the picture drifts, and Play pops up. Once you've
 * played it, it shows how far along its trophies you are and when you last played, and Play
 * becomes Continue, straight back into what you were doing. A spot at its top left is kept for the
 * faces of friends playing it now (filled by the Games page).
 */
export function gameTile(game: Game, prefs: Prefs): HTMLElement {
  const tag = isNew(game) ? h("span", { class: "sticker" }, "New") : isUpdated(game) ? h("span", { class: "sticker" }, "Updated") : null;
  const last = recentActivity().find(a => a.game === game.id);
  const p = trophySet(game.id) ? trophyProgress(game.id) : null;
  const you = (last || (p && p.earned > 0)) && h("div", { class: "tile-you" },
    p && h("span", { class: "tile-tro", "aria-label": `${p.earned} of ${p.total} trophies` }, icon("trophy", 14), `${p.earned}/${p.total}`,
      h("i", { "aria-hidden": "true" }, h("b", { style: { width: `${Math.round(p.share * 100)}%` } }))),
    last && h("span", null, icon("history", 14), `played ${timeAgo(last.at)}`));
  const tile = h("article", { class: `tile${last ? " tile-played" : ""}`, style: tint(game), "data-game": game.id },
    h("a", { class: "tile-link", href: link(`games/${game.id}`), "aria-label": `${game.title}: details`, "data-sfx": "nav" },
      h("div", { class: `tile-cover${game.coverUrl ? "" : " no-art"}` },
        h("div", { class: "tile-img", style: bg(game.coverSmall) }), tag, h("span", { class: "tile-friends", hidden: true })),
      h("div", { class: "tile-body" },
        h("h3", null, game.title),
        h("p", null, game.tagline),
        you,
        h("div", { class: "tile-meta" },
          h("span", null, icon("users", 16), game.players.max > 1 ? `1–${game.players.max}` : "1"),
          game.offline && h("span", { title: "Works offline too" }, icon("offline", 16), "Offline too"),
          h("span", { "aria-label": game.controls.map(c => CONTROL_LABELS[c].label).join(", ") }, game.controls.map(c => icon(CONTROL_LABELS[c].icon, 16)))))),
    playLink(game, prefs, { className: "btn btn-accent tile-play", label: last ? "Continue" : "Play", resume: last?.resume }),
  );
  // A controller chooses the tile, and plays it with X (no stop on the little Play button).
  tile.querySelector(".tile-play")?.setAttribute("data-pad-skip", "");
  return tile;
}

/** A big banner for a game, with its cover behind it. */
export function hero(game: Game, prefs: Prefs, o: { kicker?: string; className?: string } = {}): HTMLElement {
  return h("section", { class: `hero ${o.className ?? ""}${game.coverUrl ? "" : " no-art"}`, "aria-label": game.title, style: tint(game) },
    h("div", { class: "hero-img", style: bg(game.coverUrl) }),
    h("div", { class: "hero-body" },
      h("div", { class: "chips" },
        (o.kicker || isNew(game)) && h("span", { class: "sticker" }, o.kicker ?? "New"),
        game.genres.slice(0, 3).map(genreChip)),
      h("h1", null, game.title),
      h("p", null, game.tagline),
      h("div", { class: "hero-actions" }, playLink(game, prefs)),
      h("div", { class: "hero-meta" },
        h("span", null, icon("users", 16), game.players.label),
        game.offline && h("span", null, icon("offline", 16), "Works offline too"),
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

/** What a free account adds, for a guest: six things, each with a word on what it means. */
export function accountUnlocks(): HTMLElement {
  const items: [string, string, string][] = [
    ["users", "Friends & chat", "add friends, see who's on, talk"],
    ["headphones", "Party voice", "talk while you play"],
    ["cloud", "Trophies synced", "your progress on every device"],
    ["forum", "Forums", "post, reply and follow threads"],
    ["rank", "Badges", "earn a rank beside your name"],
    ["dice", "Online chess", "play your friends live"],
  ];
  return h("ul", { class: "unlocks", role: "list", "aria-label": "What an account unlocks" },
    items.map(([ic, title, text]) => h("li", null, h("span", { class: "ul-ic", "aria-hidden": "true" }, icon(ic, 20)), h("b", null, title), h("small", null, text))));
}
