import picture from "../assets/controller-disconnected.png";

/**
 * When a controller that was in use is unplugged or switched off, a card slides up at the bottom
 * of the screen: the crossed-out controller and a line on what to do. It goes when the controller
 * comes back, or when the keyboard, mouse or a finger is used instead: like a console, it waits
 * for you. Works the same in the launcher and every game, whatever their own styles (it brings its own).
 *
 * Browsers only report a controller once a button on it has been pressed on the page, so the card
 * never shows for one that was never used here.
 */
export function watchControllers(): void {
  if (typeof window === "undefined" || watching) return;
  watching = true;

  let card: HTMLElement | null = null;

  const hide = () => {
    const c = card;
    card = null;
    if (!c) return;
    c.classList.add("jw-pad-out");
    setTimeout(() => c.remove(), 320);
  };

  window.addEventListener("gamepaddisconnected", () => {
    // another controller still on: nothing to say
    if (navigator.getGamepads?.().some(p => p?.connected)) return;
    hide();
    addStyle();
    card = document.createElement("div");
    card.className = "jw-pad";
    card.setAttribute("role", "status");
    card.setAttribute("aria-live", "polite");
    const img = document.createElement("img");
    img.src = picture;
    img.alt = "";
    img.width = img.height = 56;
    const words = document.createElement("div");
    const title = document.createElement("strong");
    title.textContent = "Controller disconnected";
    const line = document.createElement("span");
    line.textContent = "Turn it back on or plug it in to carry on.";
    words.append(title, line);
    card.append(img, words);
    // a manual popover sits in the top layer, so the card shows over an open dialog too
    card.popover = "manual";
    document.body.append(card);
    try { card.showPopover(); } catch { /* an older browser: the fixed card is enough */ }
  });
  window.addEventListener("gamepadconnected", hide);
  for (const type of ["keydown", "pointerdown"] as const) window.addEventListener(type, () => card && hide(), { passive: true });
}

let watching = false;
let styled = false;

function addStyle(): void {
  if (styled) return;
  styled = true;
  const s = document.createElement("style");
  s.textContent = `
.jw-pad {
  position: fixed; z-index: 2147483000; inset: auto auto calc(28px + env(safe-area-inset-bottom)) 50%; margin: 0; overflow: visible;
  display: flex; align-items: center; gap: 16px; max-width: calc(100vw - 32px);
  padding: 14px 26px 14px 16px; border-radius: 0;
  background: linear-gradient(180deg, #4a5257 0%, #2c3539 55%, #1f2629 100%); color: #fff;
  border: 2px solid #8a969d; box-shadow: 0 14px 40px rgb(0 0 0 / 0.35), inset 0 1px 0 rgb(255 255 255 / 0.18);
  font: 400 15px/1.35 Barlow, system-ui, sans-serif; text-align: left;
  transform: translateX(-50%); animation: jw-pad-in 0.38s cubic-bezier(.2,.9,.3,1.25) both;
  pointer-events: none;
}
.jw-pad img { flex: none; width: 56px; height: 56px; }
.jw-pad div { display: grid; gap: 3px; }
.jw-pad strong { font-weight: 600; font-size: 17px; }
.jw-pad span { color: #c3ccd1; }
.jw-pad img { border-radius: 50%; background: #e9ecee; box-shadow: 0 0 0 2px #8ce038; }
.jw-pad.jw-pad-out { animation: jw-pad-out 0.3s ease-in both; }
@keyframes jw-pad-in { from { opacity: 0; transform: translate(-50%, 24px) scale(0.94); } }
@keyframes jw-pad-out { to { opacity: 0; transform: translate(-50%, 16px); } }
@media (prefers-reduced-motion: reduce) { .jw-pad, .jw-pad.jw-pad-out { animation-duration: 0.01ms; } }
`;
  document.head.append(s);
}
