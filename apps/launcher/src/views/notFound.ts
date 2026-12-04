import { link } from "../app/router";
import { h } from "../components/dom";
import type { View } from "./parts";

export const NotFoundView: View = () =>
  h("div", { class: "page notfound" },
    h("h1", null, "404"),
    h("p", { class: "muted" }, "There's nothing here. Maybe the page moved, or the link has a typo."),
    h("a", { class: "btn btn-primary", href: link("") }, "Back to home"));
