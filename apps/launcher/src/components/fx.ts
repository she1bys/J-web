import { sfx } from "./sound";

const reduced = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
const COLORS = ["#ff5c9a", "#ffd23f", "#3ddc97", "#4cc9f0", "#9b5de5", "#ff8c42"];

/** A burst of paper confetti from a point on the screen. */
export function confetti(x: number, y: number, count = 28): void {
  if (reduced()) return;
  for (let i = 0; i < count; i++) {
    const s = document.createElement("span");
    s.className = "confetti";
    s.style.background = COLORS[i % COLORS.length];
    s.style.left = `${x}px`;
    s.style.top = `${y}px`;
    if (i % 3 === 0) s.style.borderRadius = "50%";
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

/** Cards that lean towards the pointer, with a soft shine following it. */
export function tilt(el: HTMLElement, max = 7): HTMLElement {
  el.classList.add("tilt");
  if (reduced()) return el;
  el.addEventListener("pointermove", e => {
    if (e.pointerType !== "mouse") return;
    const r = el.getBoundingClientRect();
    const px = (e.clientX - r.left) / r.width, py = (e.clientY - r.top) / r.height;
    el.style.setProperty("--rx", `${((0.5 - py) * max).toFixed(2)}deg`);
    el.style.setProperty("--ry", `${((px - 0.5) * max).toFixed(2)}deg`);
    el.style.setProperty("--gx", `${(px * 100).toFixed(1)}%`);
    el.style.setProperty("--gy", `${(py * 100).toFixed(1)}%`);
  });
  el.addEventListener("pointerleave", () => {
    el.style.removeProperty("--rx");
    el.style.removeProperty("--ry");
  });
  return el;
}

/** Play links celebrate first (sound and confetti), then go. Ctrl/middle clicks behave normally. */
export function celebrateLink(a: HTMLAnchorElement): HTMLAnchorElement {
  a.dataset.sfx = "";
  a.addEventListener("click", e => {
    if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    e.preventDefault();
    sfx("play");
    const r = a.getBoundingClientRect();
    confetti(r.left + r.width / 2, r.top + r.height / 2, 36);
    a.classList.add("launching");
    const go = () => (a.target === "_blank" ? window.open(a.href, "_blank", "noopener") : location.assign(a.href));
    setTimeout(() => {
      a.classList.remove("launching");
      go();
    }, reduced() ? 0 : 520);
  });
  return a;
}
