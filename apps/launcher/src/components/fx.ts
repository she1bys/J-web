import { fadeOutMusic } from "./music";
import { sfx } from "./sound";

const reduced = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
// (green and white bits, with dark ones to show on the light dashboard)
const COLORS = ["#6fd23c", "#ffffff", "#26292d"];

/** A small burst of paper bits from a point on the screen. */
export function confetti(x: number, y: number, count = 28): void {
  if (reduced()) return;
  for (let i = 0; i < count; i++) {
    const s = document.createElement("span");
    s.className = "confetti";
    s.style.background = COLORS[i % COLORS.length];
    s.style.left = `${x}px`;
    s.style.top = `${y}px`;
    document.body.append(s);
    const angle = Math.random() * Math.PI * 2;
    const speed = 80 + Math.random() * 170;
    const dx = Math.cos(angle) * speed, dy = Math.sin(angle) * speed - 120;
    s.animate([
      { transform: "translate(-50%, -50%) rotate(0deg) scale(1)", opacity: 1 },
      { transform: `translate(calc(-50% + ${dx}px), calc(-50% + ${dy}px)) rotate(${Math.random() * 540}deg) scale(1)`, opacity: 1, offset: 0.55 },
      { transform: `translate(calc(-50% + ${dx * 1.3}px), calc(-50% + ${dy + 220}px)) rotate(${Math.random() * 900}deg) scale(.6)`, opacity: 0 },
    ], { duration: 900 + Math.random() * 500, easing: "cubic-bezier(.2,.7,.4,1)" }).onfinish = () => s.remove();
  }
}

/** Play links celebrate first (sound and a little confetti), then go. Ctrl/middle clicks behave normally. */
export function celebrateLink(a: HTMLAnchorElement): HTMLAnchorElement {
  a.dataset.sfx = "";
  a.addEventListener("click", e => {
    if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    e.preventDefault();
    sfx("play");
    const r = a.getBoundingClientRect();
    confetti(r.left + r.width / 2, r.top + r.height / 2, 24);
    a.classList.add("launching");
    const go = () => (a.target === "_blank" ? window.open(a.href, "_blank", "noopener") : location.assign(a.href));
    // leaving for a game in this tab: the dashboard's music bows out
    if (a.target !== "_blank") fadeOutMusic();
    setTimeout(() => {
      a.classList.remove("launching");
      go();
    }, reduced() ? 0 : 520);
  });
  return a;
}

/**
 * Cards rise softly into view the first time they scroll onto the screen, one after another.
 * Anything already on screen shows straight away (with a small stagger).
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
      el.style.setProperty("--d", `${Math.min(n++, 6) * 0.07}s`);
      el.classList.add("in");
      done(el);
    }
  }, { rootMargin: "0px 0px -6% 0px" });
  for (const el of items) {
    el.classList.add("reveal");
    io.observe(el);
  }
}
