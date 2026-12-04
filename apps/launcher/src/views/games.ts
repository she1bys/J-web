import { GAMES, type Game } from "../catalog/catalog";
import { h } from "../components/dom";
import { icon } from "../components/icons";
import { empty, gameCard, soonCard, type View } from "./parts";

type Sort = "updated" | "released" | "az";

const matches = (g: Game, q: string) => {
  if (!q) return true;
  const hay = [g.title, g.tagline, ...g.genres, ...g.modes, ...g.description].join(" ").toLowerCase();
  return q.toLowerCase().split(/\s+/).every(w => hay.includes(w));
};

export const GamesView: View = ctx => {
  const genres = [...new Set(GAMES.flatMap(g => g.genres))].sort();
  let genre = ctx.route.query.get("genre") ?? "";
  let sort: Sort = "updated";
  let q = ctx.search;

  const grid = h("div", { class: "game-grid" });
  const count = h("p");
  const chips = h("div", { class: "chips", role: "group", "aria-label": "Genre" });

  const draw = () => {
    const list = GAMES.filter(g => (!genre || g.genres.includes(genre)) && matches(g, q)).sort((a, b) =>
      sort === "az" ? a.title.localeCompare(b.title) : sort === "released" ? b.released.localeCompare(a.released) : b.updated.localeCompare(a.updated));
    count.textContent = q || genre
      ? `${list.length} of ${GAMES.length} ${GAMES.length === 1 ? "game" : "games"}${q ? ` matching "${q}"` : ""}`
      : `${GAMES.length} ${GAMES.length === 1 ? "game" : "games"}, all free, all in your browser`;
    grid.replaceChildren(...(list.length
      ? [...list.map(gameCard), ...(q || genre ? [] : [soonCard()])]
      : [empty("search", "No games found", "Try another word or genre.",
        h("button", { class: "btn btn-sm", type: "button", onclick: () => { genre = ""; q = ""; drawChips(); draw(); } }, "Clear filters"))]));
  };
  const drawChips = () => chips.replaceChildren(
    ...["", ...genres].map(g => h("button", {
      type: "button", class: "chip", "aria-pressed": String(genre === g),
      onclick: () => { genre = g; drawChips(); draw(); },
    }, g || "All")));

  ctx.onSearch(text => { q = text; draw(); });
  drawChips();
  draw();

  const sortSel = h("select", { class: "select", "aria-label": "Sort by" },
    h("option", { value: "updated" }, "Recently updated"),
    h("option", { value: "released" }, "Newest"),
    h("option", { value: "az" }, "A to Z"));
  sortSel.addEventListener("change", () => { sort = sortSel.value as Sort; draw(); });

  return h("div", { class: "page" },
    h("header", { class: "page-head" }, h("div", null, h("h1", null, "Games"), count)),
    h("div", { class: "filters" }, icon("tag", 18), chips, h("span", { style: { marginLeft: "auto" } }), sortSel),
    grid,
  );
};
