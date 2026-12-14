/**
 * The end of the intro (made in vite/intro.ts and shown before any script runs): once the
 * dashboard is there and the intro has had its moment, the big wordmark glides into the corner
 * where the dashboard's own sits, and the dashboard comes up through the fading light. Any key,
 * click, touch or controller button ends it straight away.
 */
import { sfx } from "./sound";

const MIN_MS = 2000;
const CALM_MS = 350;

export function finishIntro(): void {
  const root = document.documentElement;
  const el = document.getElementById("intro");
  if (!el || !root.classList.contains("intro")) {
    el?.remove();
    return;
  }
  const calm = root.classList.contains("intro-calm");
  let done = false;
  let poll = 0;

  const leave = () => {
    if (done) return;
    done = true;
    window.clearTimeout(timer);
    window.cancelAnimationFrame(poll);
    for (const t of ["keydown", "pointerdown", "wheel", "touchstart"]) window.removeEventListener(t, leave, true);
    try { sessionStorage.setItem("jg.intro", "1"); } catch { /* private mode */ }

    // the wordmark, to where the corner's is (when there's one on this page and room for it)
    const word = el.querySelector<SVGSVGElement>(".in-word");
    const corner = document.querySelector<SVGSVGElement>(".corner-brand .wordmark");
    const to = corner?.getBoundingClientRect();
    if (word && to && to.width > 0 && !calm) {
      word.getAnimations({ subtree: true }).forEach(a => a.finish());
      const from = word.getBoundingClientRect();
      sfx("glide");
      word.style.transform = `translate(${to.left - from.left}px, ${to.top - from.top}px) scale(${to.width / from.width})`;
    } else {
      el.classList.add("fade"); // nowhere to go: it fades where it is
    }
    el.classList.add("out");
    root.classList.add("intro-leaving");
    window.setTimeout(() => {
      // the corner's own wordmark takes over, in the same frame, exactly where the glide ended
      el.remove();
      root.classList.remove("intro", "intro-leaving", "intro-calm");
      for (const v of ["--in-bg1", "--in-bg2", "--in-bg3", "--in-a", "--in-a2", "--in-ink"]) root.style.removeProperty(v);
    }, calm ? 220 : 740);
  };

  // A controller button counts as a key.
  const pads = () => {
    for (const p of navigator.getGamepads?.() ?? []) if (p?.buttons.some(b => b.pressed)) return leave();
    poll = window.requestAnimationFrame(pads);
  };
  poll = window.requestAnimationFrame(pads);
  for (const t of ["keydown", "pointerdown", "wheel", "touchstart"]) window.addEventListener(t, leave, { capture: true, passive: true });
  const timer = window.setTimeout(leave, Math.max(0, (calm ? CALM_MS : MIN_MS) - performance.now()));
}
