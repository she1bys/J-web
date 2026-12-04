import { h } from "./dom";
import { sfx } from "./sound";

export type Phase = "dawn" | "day" | "dusk" | "night";

export function phaseOf(d = new Date()): Phase {
  const hr = d.getHours() + d.getMinutes() / 60;
  return hr < 5.5 ? "night" : hr < 8.5 ? "dawn" : hr < 17.5 ? "day" : hr < 20.5 ? "dusk" : "night";
}

const BLOCKS: { kind: string; x: number; y: number; s: number; d: number }[] = [
  // Kept clear of the greeting text (the first three are the ones phones show).
  { kind: "grass", x: 5, y: 82, s: 1, d: 0 },
  { kind: "gem", x: 88, y: 56, s: 0.75, d: 1.2 },
  { kind: "ice", x: 90, y: 6, s: 0.65, d: 2.1 },
  { kind: "sand", x: 40, y: 5, s: 0.7, d: 0.6 },
  { kind: "grass", x: 61, y: 50, s: 0.85, d: 1.6 },
];

/**
 * A little sky that follows the clock (sunrise, day, sunset, night), with drifting clouds,
 * twinkling stars and floating blocks. It leans with the pointer, and blocks pop when tapped.
 */
export function sky(o: { onPop?: (popped: number) => void } = {}): HTMLElement {
  let popped = 0;
  const blocks = BLOCKS.map(b => {
    const el = h("button", {
      type: "button", class: `float-block fb-${b.kind}`, "aria-label": "Pop the block", "data-sfx": "",
      style: { left: `${b.x}%`, top: `${b.y}%`, "--s": String(b.s), animationDelay: `${-b.d}s` },
    });
    el.addEventListener("click", () => {
      if (el.classList.contains("popped")) return;
      el.classList.add("popped");
      sfx("pick");
      popped++;
      o.onPop?.(popped);
      setTimeout(() => el.classList.remove("popped"), 4000);
    });
    return el;
  });

  const stars = h("div", { class: "stars", "aria-hidden": "true" },
    Array.from({ length: 26 }, (_, i) => h("i", {
      style: { left: `${(i * 37) % 100}%`, top: `${(i * 53) % 70}%`, animationDelay: `${(i % 7) * 0.4}s` },
    })));

  const el = h("div", { class: "sky", "aria-hidden": "false" },
    h("div", { class: "sky-far", "aria-hidden": "true" },
      h("div", { class: "orb" }),
      stars,
      h("span", { class: "cloud c1" }), h("span", { class: "cloud c2" }), h("span", { class: "cloud c3" })),
    h("div", { class: "sky-near" }, blocks),
    h("div", { class: "hill", "aria-hidden": "true" }),
  );

  const setPhase = () => (el.dataset.phase = phaseOf());
  setPhase();
  const timer = setInterval(() => (el.isConnected ? setPhase() : clearInterval(timer)), 60_000);

  el.addEventListener("pointermove", e => {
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
