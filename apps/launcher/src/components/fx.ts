import { reducedMotion as reduced } from "./motion";

/**
 * Cards rise softly into view the first time they scroll onto the screen, one after another.
 * Anything already on screen when the page opens shows straight away.
 */
export function reveal(root: ParentNode, selector = ".tile, .news-card, .resume, .feature, .shot, .game-stat"): void {
  const items = [...root.querySelectorAll<HTMLElement>(selector)];
  if (!items.length || reduced() || !("IntersectionObserver" in window)) return;
  const done = (el: HTMLElement) => {
    const end = (e: TransitionEvent) => {
      if (e.target !== el) return;
      el.removeEventListener("transitionend", end);
      el.classList.remove("reveal", "in");
    };
    el.addEventListener("transitionend", end);
    // In case the transition never runs (e.g. the tab is hidden).
    setTimeout(() => el.classList.remove("reveal", "in"), 1600);
  };
  const io = new IntersectionObserver(entries => {
    let n = 0;
    for (const e of entries) {
      if (!e.isIntersecting) continue;
      const el = e.target as HTMLElement;
      io.unobserve(el);
      el.style.setProperty("--d", `${Math.min(n++, 6) * 0.05}s`);
      el.classList.add("in");
      done(el);
    }
  }, { rootMargin: "0px 0px -6% 0px" });
  for (const el of items) {
    if (el.getBoundingClientRect().top < innerHeight * 0.94) continue;
    el.classList.add("reveal");
    io.observe(el);
  }
}
