import { accountStats, recentActivity, type GameStats } from "@joanagame/shared";
import { GAMES, type Game } from "../catalog/catalog";
import { h } from "../components/dom";
import { icon } from "../components/icons";
import { sfx } from "../components/sound";
import { empty, gameTile, soonTile, type View, candyFor } from "./parts";

type Sort = "updated" | "recent" | "most" | "released" | "az";
const SORT_KEY = "jg.games.sort";

const matches = (g: Game, q: string) => {
  if (!q) return true;
  const hay = [g.title, g.tagline, ...g.genres, ...g.modes, ...g.description].join(" ").toLowerCase();
  return q.toLowerCase().split(/\s+/).every(w => hay.includes(w));
};

export const GamesView: View = ctx => {
  const genres = [...new Set(GAMES.flatMap(g => g.genres))].sort();
  let genre = ctx.route.query.get("genre") ?? "";
  let sort: Sort = "updated";
  try { sort = (sessionStorage.getItem(SORT_KEY) as Sort | null) ?? "updated"; } catch { /* private mode */ }
  // (when you last played each, and for how long, for those two orders)
  const played = recentActivity().map(a => a.game);
  const lastAt = (g: Game) => { const i = played.indexOf(g.id); return i < 0 ? 999 : i; };
  let stats: Record<string, GameStats> = {};
  void accountStats().then(got => { stats = got; if (sort === "most" && grid.isConnected) draw(); });
  const secs = (g: Game) => stats[g.id]?.play_seconds ?? 0;
  let q = ctx.route.query.get("q") ?? "";

  const grid = h("div", { class: "tiles" });
  const count = h("p", { class: "muted", "aria-live": "polite" });
  const chips = h("div", { class: "chips", role: "group", "aria-label": "Genre" });

  const draw = () => {
    const list = GAMES.filter(g => (!genre || g.genres.includes(genre)) && matches(g, q)).sort((a, b) =>
      (sort === "recent" ? lastAt(a) - lastAt(b) : sort === "most" ? secs(b) - secs(a) : 0) ||
      (sort === "az" ? a.title.localeCompare(b.title) : sort === "released" ? b.released.localeCompare(a.released) : b.updated.localeCompare(a.updated)));
    count.textContent = q || genre
      ? `${list.length} ${list.length === 1 ? "game" : "games"} found`
      : `${GAMES.length} ${GAMES.length === 1 ? "game" : "games"}`;
    grid.replaceChildren(...(list.length
      ? [...list.map(g => gameTile(g, ctx.prefs)), ...(q || genre ? [] : [soonTile()])]
      : [empty("search", "Nothing here... yet!", "Try another word or pick a different genre.",
        h("button", { class: "btn btn-sm", type: "button", onclick: () => { genre = ""; q = ""; input.value = ""; drawChips(); draw(); } }, "Show everything"))]));
    // With a controller, the page starts on the first game.
    grid.querySelector(".tile-link")?.setAttribute("data-pad-first", "");
  };
  const drawChips = () => chips.replaceChildren(
    ...["", ...genres].map(g => h("button", {
      type: "button", class: "chip chip-btn", "aria-pressed": String(genre === g), "data-sfx": "pick", style: { "--c": g ? candyFor(g) : "#fff" },
      onclick: () => { genre = g; drawChips(); draw(); },
    }, g || "Everything")));

  const input = h("input", {
    id: "game-search", type: "search", value: q, placeholder: "Search games…", autocomplete: "off", enterkeyhint: "search", "aria-label": "Search games",
  });
  let typed = 0;
  input.addEventListener("input", () => {
    q = input.value.trim();
    draw();
    if (performance.now() - typed > 90) sfx("hover");
    typed = performance.now();
  });

  const sortSel = h("select", { class: "select", "aria-label": "Sort by" },
    h("option", { value: "updated" }, "Recently updated"),
    h("option", { value: "recent" }, "Recently played"),
    h("option", { value: "most" }, "Most played"),
    h("option", { value: "released" }, "Newest"),
    h("option", { value: "az" }, "A to Z"));
  sortSel.value = sort;
  if (sortSel.value !== sort) sortSel.value = sort = "updated";
  sortSel.addEventListener("change", () => {
    sort = sortSel.value as Sort;
    try { sessionStorage.setItem(SORT_KEY, sort); } catch { /* fine */ }
    sfx("pick");
    draw();
  });

  drawChips();
  draw();

  return h("div", { class: "page" },
    h("header", { class: "page-head" },
      h("div", null, h("h1", null, "Games"), count),
      // (the search and the sort together: the sort never lands among the genres)
      h("div", { class: "head-tools" },
        h("label", { class: "big-search" }, icon("search", 22), input, h("kbd", { class: "hide-phone", "aria-hidden": "true" }, "/")),
        sortSel)),
    h("div", { class: "filters" }, chips),
    grid,
  );
};
