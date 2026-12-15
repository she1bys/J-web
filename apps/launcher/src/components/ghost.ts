/**
 * Waiting for a list: grey rows that shimmer where the rows will be (a picture and two lines), so
 * the page keeps its shape while it loads (styles: polish.css).
 */
import { h } from "./dom";

export function ghostRows(n = 3, o: { pic?: boolean; className?: string } = {}): HTMLElement {
  return h("div", { class: `ghost-rows ${o.className ?? ""}`, "aria-busy": "true", "aria-label": "Loading" },
    Array.from({ length: n }, () => h("span", { class: "ghost-row", "aria-hidden": "true" },
      o.pic !== false && h("i", { class: "ghost-pic" }), h("span", null, h("i"), h("i")))));
}

/** One grey block that shimmers, for a picture or a panel still to come. */
export function ghostBlock(height: number | string, className = ""): HTMLElement {
  return h("span", { class: `ghost-block ${className}`, "aria-hidden": "true", style: { height: typeof height === "number" ? `${height}px` : height } });
}
