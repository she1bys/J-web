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

/**
 * Something richer than a toast (a friend's pop-up), in the toasts' own stack at the bottom, so
 * the two never cover each other. It goes after `ms`, or when `out` is called.
 */
export function popIn(el: HTMLElement, ms = 5000): () => void {
  host ??= document.body.appendChild(h("div", { class: "toasts", role: "status", "aria-live": "polite" }));
  host.append(el);
  let gone = false;
  const out = () => {
    if (gone) return;
    gone = true;
    el.classList.add("toast-out");
    setTimeout(() => el.remove(), 300);
  };
  setTimeout(out, ms);
  return out;
}
