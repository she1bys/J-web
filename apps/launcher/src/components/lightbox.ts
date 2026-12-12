import { Dialog } from "./dialog";
import { h } from "./dom";
import { icon } from "./icons";
import { onPadMove } from "./gamepad";

/** Full-size screenshots, with arrows (and arrow keys) to flip through them. */
export function openLightbox(shots: { url: string; caption: string }[], start: number): void {
  if (!shots.length) return;
  const d = new Dialog("Screenshots", "lightbox");
  let i = start;
  const img = h("img", { alt: "" });
  const caption = h("b");
  const counter = h("span");
  const go = (n: number) => {
    i = (n + shots.length) % shots.length;
    img.src = shots[i].url;
    img.alt = shots[i].caption;
    caption.textContent = shots[i].caption;
    counter.textContent = `${i + 1} / ${shots.length}`;
  };
  const many = shots.length > 1;
  d.set(
    h("figure", null,
      img,
      many && h("button", { type: "button", class: "icon-btn lb-nav lb-prev", "aria-label": "Previous", onclick: () => go(i - 1) }, icon("chevronLeft", 28)),
      many && h("button", { type: "button", class: "icon-btn lb-nav lb-next", "aria-label": "Next", onclick: () => go(i + 1) }, icon("chevronRight", 28)),
      h("figcaption", null, caption, counter)),
  );
  d.el.addEventListener("keydown", e => {
    if (e.key === "ArrowLeft") go(i - 1);
    else if (e.key === "ArrowRight") go(i + 1);
  });
  // Swipe on touch screens.
  let x0 = 0;
  img.addEventListener("touchstart", e => (x0 = e.touches[0].clientX), { passive: true });
  img.addEventListener("touchend", e => {
    const dx = e.changedTouches[0].clientX - x0;
    if (Math.abs(dx) > 40) go(dx < 0 ? i + 1 : i - 1);
  });
  // With a controller: left and right flip, B closes.
  const off = onPadMove(dir => {
    if (!d.el.open) return false;
    if (dir === "left" || dir === "right") go(dir === "left" ? i - 1 : i + 1);
    return true;
  });
  go(i);
  d.open(off);
}
