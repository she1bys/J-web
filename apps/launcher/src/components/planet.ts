import { h } from "./dom";
import { sfx } from "./sound";

export type Phase = "dawn" | "day" | "dusk" | "night";

/** The time of day, for the character's small talk. */
export function phaseOf(d = new Date()): Phase {
  const hr = d.getHours() + d.getMinutes() / 60;
  return hr < 5.5 ? "night" : hr < 8.5 ? "dawn" : hr < 17.5 ? "day" : hr < 20.5 ? "dusk" : "night";
}

/** Glowing blocks floating around the planet (phones show the first three). */
const BLOCKS: { kind: string; x: number; y: number; s: number; d: number }[] = [
  { kind: "gem", x: 12, y: 18, s: 0.9, d: 0 },
  { kind: "ball", x: 82, y: 10, s: 0.8, d: 2.1 },
  { kind: "grass", x: 86, y: 58, s: 1, d: 1.2 },
  { kind: "sand", x: 6, y: 62, s: 0.7, d: 3.4 },
  { kind: "ice", x: 70, y: 36, s: 0.6, d: 4.2 },
];

/**
 * A little planet with a ring, for a character to stand on. Blocks float around it and pop when
 * tapped (they come back after a while), and the whole scene leans gently with the pointer.
 */
export function planetStage(o: { character?: HTMLElement; blocks?: boolean; onPop?: (popped: number) => void } = {}): HTMLElement {
  let popped = 0;
  const blocks = (o.blocks ?? true) ? BLOCKS.map(b => {
    const el = h("button", {
      type: "button", class: `float-block fb-${b.kind}`, "aria-label": b.kind === "ball" ? "Pop the ball" : "Pop the block", "data-sfx": "",
      style: { left: `${b.x}%`, top: `${b.y}%`, "--s": String(b.s), animationDelay: `${-b.d}s` },
    });
    el.addEventListener("click", () => {
      if (el.classList.contains("popped")) return;
      el.classList.remove("back");
      el.classList.add("popped");
      sfx("pick");
      popped++;
      o.onPop?.(popped);
      setTimeout(() => {
        el.classList.remove("popped");
        el.classList.add("back");
      }, 5000);
    });
    return el;
  }) : [];

  const el = h("div", { class: "stage" },
    h("div", { class: "stage-glow", "aria-hidden": "true" }),
    h("div", { class: "stage-inner" },
      h("div", { class: "planet-wrap", "aria-hidden": "true" },
        h("span", { class: "ring ring-back" }),
        h("div", { class: "planet" }),
        h("span", { class: "atmo" }),
        h("span", { class: "ring ring-front" })),
      o.character,
      blocks),
  );

  el.addEventListener("pointermove", e => {
    if (e.pointerType !== "mouse") return;
    const r = el.getBoundingClientRect();
    el.style.setProperty("--px", ((e.clientX - r.left) / r.width - 0.5).toFixed(3));
    el.style.setProperty("--py", ((e.clientY - r.top) / r.height - 0.5).toFixed(3));
  });
  el.addEventListener("pointerleave", () => {
    el.style.setProperty("--px", "0");
    el.style.setProperty("--py", "0");
  });
  return el;
}
