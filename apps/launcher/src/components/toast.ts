import { h } from "./dom";
import { icon } from "./icons";
import { sfx } from "./sound";

let host: HTMLElement | null = null;

/** A short message at the bottom of the screen. */
export function toast(text: string, kind: "info" | "good" | "bad" = "info", ms = 3200): void {
  host ??= document.body.appendChild(h("div", { class: "toasts", role: "status", "aria-live": "polite" }));
  const t = h("div", { class: `toast toast-${kind}` }, icon(kind === "good" ? "check" : kind === "bad" ? "x" : "info", 18), h("span", null, text));
  host.append(t);
  if (kind !== "bad") sfx("notify");
  setTimeout(() => {
    t.classList.add("toast-out");
    setTimeout(() => t.remove(), 300);
  }, ms);
}
