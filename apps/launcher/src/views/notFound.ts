import { link } from "../app/router";
import { GAMES } from "../catalog/catalog";
import { h } from "../components/dom";
import { bg, tint, type View } from "./parts";

export const NotFoundView: View = () =>
  h("div", { class: "page notfound" },
    h("h1", null, "404"),
    h("p", { class: "muted" }, "There's nothing here. Maybe the page moved, or the link has a typo."),
    h("a", { class: "btn btn-primary", href: link(""), "data-pad-first": "" }, "Back to home"),
    h("p", { class: "muted", style: { marginTop: "36px" } }, "or jump into a game"),
    h("div", { class: "nf-games" }, GAMES.map(g =>
      h("a", { class: "nf-game", href: link(`games/${g.id}`), style: tint(g), "data-sfx": "nav" },
        h("span", { style: bg(g.coverSmall) }), h("b", null, g.title)))));
