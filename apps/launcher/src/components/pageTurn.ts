/**
 * Turning between the launcher's pages like a console dashboard: the pages sit side by side in a
 * strip, in the order of the tabs, and changing page slides the strip. The page you leave goes off
 * one side as the new one comes in from the other, together, and the new page's tiles arrive a
 * beat after it, column by column, so it settles rather than stops. Going to a tab further right
 * slides everything left; going back slides it right. Nothing moves with reduced motion.
 */

const reduced = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
const TURN_MS = 420;
const EASE = "cubic-bezier(0.25, 0.8, 0.25, 1)";
/** What counts as a tile of a page: these lag the slide a little, column by column. */
const PIECES = ".dt, .dash-feature, .tile, .card, .page-head, .filters, .hero, .back, .about, .section-head, .gallery, .features, .notfound > *, .empty";

let running: Animation[] = [];

/** Stop a turn that's still going (another page was picked in the middle of it). */
function finish(): void {
  for (const a of running) a.finish();
  running = [];
}

/**
 * Slide from the page `from` (already in `main`, or null) to `to`, in the direction `dir`
 * (1: the new page is to the right, -1: to the left). `to` goes into `main` straight away.
 * `scrolled` is how far down the old page was (the window is scrolled to the top first).
 */
export function turnPage(main: HTMLElement, from: HTMLElement | null, to: HTMLElement, dir: number, scrolled: number): void {
  finish();
  if (reduced() || !to.animate) {
    main.replaceChildren(to);
    return;
  }
  if (from) {
    // The old page stays where it was on the screen, laid over the new one, and slides away.
    from.classList.add("turning-out");
    from.inert = true;
    from.setAttribute("aria-hidden", "true");
    from.style.top = `${-scrolled}px`;
    main.append(to);
  } else {
    main.replaceChildren(to);
  }
  // (where the new page's tiles are, before anything moves)
  const all = [...to.querySelectorAll<HTMLElement>(PIECES)];
  const pieces = all.filter(el => !all.some(o => o !== el && o.contains(el)));
  const boxes = pieces.map(el => el.getBoundingClientRect());
  if (from) {
    const width = main.clientWidth || innerWidth;
    const out = from.animate(
      [{ transform: "translateX(0)", opacity: 1 }, { transform: `translateX(${-dir * width * 0.6}px)`, opacity: 0 }],
      { duration: TURN_MS * 0.8, easing: EASE, fill: "forwards" });
    out.onfinish = () => from.remove();
    out.oncancel = () => from.remove();
    running.push(out);
    running.push(to.animate(
      [{ transform: `translateX(${dir * width * 0.5}px)` }, { transform: "translateX(0)" }],
      { duration: TURN_MS, easing: EASE }));
  }
  // the tiles in view follow, the leading column first, each a little further behind
  const shown = boxes.filter(r => r.bottom > 0 && r.top < innerHeight && r.width > 0);
  if (!shown.length) return;
  const lead = dir > 0 ? Math.min(...shown.map(r => r.left)) : Math.max(...shown.map(r => r.right));
  pieces.forEach((el, i) => {
    const r = boxes[i];
    if (r.bottom <= 0 || r.top >= innerHeight || !r.width) return;
    el.classList.remove("reveal");
    const behind = Math.abs((dir > 0 ? r.left : r.right) - lead);
    const delay = Math.min(260, Math.round(behind / 180) * 40 + (r.top / innerHeight) * 40);
    running.push(el.animate(
      [{ transform: `translateX(${dir * (60 + behind * 0.12)}px)`, opacity: 0 }, { transform: "translateX(0)", opacity: 1 }],
      { duration: TURN_MS + 120, delay, easing: EASE, fill: "backwards" }));
  });
}

/** The tab row's underline glides to the tab that's on. */
export function placeTabBar(nav: HTMLElement, bar: HTMLElement): void {
  const on = nav.querySelector<HTMLElement>('[aria-current="page"]');
  if (!on || !on.offsetWidth) {
    bar.style.opacity = "0";
    return;
  }
  const pad = parseFloat(getComputedStyle(on).paddingLeft) || 0;
  bar.style.opacity = "1";
  bar.style.width = `${on.offsetWidth - pad * 2}px`;
  bar.style.transform = `translateX(${on.offsetLeft + pad}px)`;
}
