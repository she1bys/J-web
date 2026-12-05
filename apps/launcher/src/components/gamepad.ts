import { sfx } from "./sound";

/**
 * Controller support for the whole launcher: DualSense, DualShock, Xbox and any pad the browser
 * gives the standard layout. The d-pad or left stick moves between things on the page, A (Cross)
 * presses, B (Circle) goes back, the shoulder buttons switch pages, Y (Triangle) opens a game's
 * details and Start (Options) opens Settings.
 *
 * Moving works on every page: it finds the nearest thing you can press in that direction. A page
 * can take the moves itself first (the home screen's row of games does) with `onPadMove`.
 *
 * The page also learns which input is in use (`<html data-input="pad|keys|pointer">`,
 * `data-pad="ps|xbox"`), so button hints can show the right symbols.
 */

export type Dir = "up" | "down" | "left" | "right";
export type PadKind = "ps" | "xbox";
export type Input = "pad" | "keys" | "pointer";

interface Hooks {
  /** Go to the page before or after this one in the top bar. */
  page(step: -1 | 1): void;
  /** Open Settings. */
  settings(): void;
  /** Go back. */
  back(): void;
}

type MoveHandler = (dir: Dir) => boolean;
type ButtonHandler = (button: "a" | "x" | "y") => boolean;
let moveHandler: MoveHandler | null = null;
let buttonHandler: ButtonHandler | null = null;
const inputListeners = new Set<() => void>();

/** Let the current page handle moves before the general focus movement does. Returns an undo. */
export function onPadMove(f: MoveHandler): () => void {
  moveHandler = f;
  return () => { if (moveHandler === f) moveHandler = null; };
}

/** Let the current page handle A, X or Y before the default does. Returns an undo. */
export function onPadButton(f: ButtonHandler): () => void {
  buttonHandler = f;
  return () => { if (buttonHandler === f) buttonHandler = null; };
}

/** Hear when the input in use (or the kind of pad) changes, to redraw button hints. */
export function onInputChange(f: () => void): () => void {
  inputListeners.add(f);
  return () => inputListeners.delete(f);
}

export const currentInput = (): Input => (document.documentElement.dataset.input as Input) || "pointer";
export const padKind = (): PadKind => (document.documentElement.dataset.pad as PadKind) || "xbox";

function setInput(input: Input, kind?: PadKind): void {
  const root = document.documentElement;
  if (root.dataset.input === input && (!kind || root.dataset.pad === kind)) return;
  root.dataset.input = input;
  if (kind) root.dataset.pad = kind;
  for (const f of inputListeners) f();
}

// Xbox first: its pads are also called "Wireless Controller". Sony's vendor id is 054c.
const kindOf = (pad: Gamepad): PadKind =>
  /xbox|xinput|045e/i.test(pad.id) ? "xbox" : /054c|dualsense|dualshock|playstation|wireless controller/i.test(pad.id) ? "ps" : "xbox";

// ---------------------------------------------------------------------------------------------
// Moving focus by direction

const FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

function visible(el: HTMLElement): boolean {
  if (el.closest("[inert], [hidden]")) return false;
  const r = el.getBoundingClientRect();
  if (r.width < 2 || r.height < 2) return false;
  const style = getComputedStyle(el);
  return style.visibility !== "hidden" && style.display !== "none" && Number(style.opacity) > 0.05;
}

/** Everything you could press right now: inside the open dialog if there is one. */
function candidates(): HTMLElement[] {
  const dialog = document.querySelector<HTMLDialogElement>("dialog[open]");
  const scope: ParentNode = dialog ?? document;
  return [...scope.querySelectorAll<HTMLElement>(FOCUSABLE)].filter(el => !el.classList.contains("skip-link") && visible(el));
}

/** The nearest thing in a direction, preferring ones lined up with where you are. */
export function moveFocus(dir: Dir): boolean {
  const all = candidates();
  if (!all.length) return false;
  const current = document.activeElement as HTMLElement | null;
  if (!current || current === document.body || !all.includes(current)) {
    // Nothing chosen yet: start with the first thing in the page (not the top bar).
    const first = all.find(el => el.closest("main")) ?? all[0];
    focusEl(first);
    return true;
  }
  const a = current.getBoundingClientRect();
  const ax = a.left + a.width / 2, ay = a.top + a.height / 2;
  let best: HTMLElement | null = null;
  let bestScore = Infinity;
  for (const el of all) {
    if (el === current || el.contains(current) || current.contains(el)) continue;
    const b = el.getBoundingClientRect();
    // Distances between the facing edges, so wide and narrow things compare fairly.
    let along: number, across: number;
    if (dir === "left" || dir === "right") {
      along = dir === "right" ? b.left - a.right : a.left - b.right;
      if (along < -a.width * 0.5) continue;
      const overlap = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
      across = overlap > 0 ? 0 : Math.abs(b.top + b.height / 2 - ay);
      // Sideways means roughly on this row: don't jump up to the top bar or down the page.
      if (across > Math.max(0, along) * 1.2 + a.height) continue;
    } else {
      along = dir === "down" ? b.top - a.bottom : a.top - b.bottom;
      if (along < -a.height * 0.5) continue;
      const overlap = Math.min(a.right, b.right) - Math.max(a.left, b.left);
      across = overlap > 0 ? 0 : Math.abs(b.left + b.width / 2 - ax);
    }
    const score = Math.max(0, along) + across * 2.2;
    if (score < bestScore) {
      bestScore = score;
      best = el;
    }
  }
  if (!best) return false;
  focusEl(best);
  return true;
}

export function focusEl(el: HTMLElement): void {
  el.focus({ preventScroll: true });
  el.scrollIntoView({ block: "nearest", inline: "nearest", behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
  // Near the top of the page, show the top of the page too (the top bar sits over it).
  const top = el.getBoundingClientRect().top;
  const bar = parseFloat(getComputedStyle(document.documentElement).getPropertyValue("--top-h")) || 76;
  if (top < bar + 12) window.scrollBy({ top: top - bar - 24, behavior: "smooth" });
}

// ---------------------------------------------------------------------------------------------
// Reading the pads

const REPEAT_FIRST = 380;
const REPEAT_NEXT = 110;
const DEAD = 0.5;

export function startGamepad(hooks: Hooks): void {
  if (!("getGamepads" in navigator)) return;
  let raf = 0;
  let wasDown: boolean[] = [];
  let held: Dir | null = null;
  let nextRepeat = 0;

  // Which input is in use, for the button hints.
  window.addEventListener("pointermove", e => { if (e.pointerType === "mouse" && (Math.abs(e.movementX) + Math.abs(e.movementY) > 2)) setInput("pointer"); }, { passive: true });
  window.addEventListener("pointerdown", () => setInput("pointer"), { passive: true });
  window.addEventListener("keydown", e => { if (!e.repeat) setInput("keys"); });

  const move = (dir: Dir) => {
    if (moveHandler?.(dir)) return;
    if (moveFocus(dir)) sfx("hover");
  };

  const press = (b: number) => {
    const dialog = document.querySelector<HTMLDialogElement>("dialog[open]");
    const active = document.activeElement as HTMLElement | null;
    switch (b) {
      case 0: // A / Cross
        if (buttonHandler?.("a")) return;
        if (active && active !== document.body && active !== document.querySelector("main")) active.click();
        else moveFocus("down");
        return;
      case 1: // B / Circle
        if (dialog) dialog.close();
        else hooks.back();
        return;
      case 2: // X / Square
        buttonHandler?.("x");
        return;
      case 3: // Y / Triangle
        buttonHandler?.("y");
        return;
      case 4: // LB / L1
        if (!dialog) hooks.page(-1);
        return;
      case 5: // RB / R1
        if (!dialog) hooks.page(1);
        return;
      case 9: // Start / Options
        if (!dialog) hooks.settings();
        return;
    }
  };

  const poll = (now: number) => {
    raf = requestAnimationFrame(poll);
    const pads = navigator.getGamepads().filter((p): p is Gamepad => !!p && p.connected);
    if (!pads.length) return;
    // Every pad counts: whichever is pressed.
    const down: boolean[] = [];
    let ax = 0, ay = 0;
    let used: Gamepad | null = null;
    for (const p of pads) {
      p.buttons.forEach((b, i) => {
        if (b.pressed || b.value > 0.6) {
          down[i] = true;
          used = p;
        }
      });
      if (Math.abs(p.axes[0] ?? 0) > Math.abs(ax)) ax = p.axes[0] ?? 0;
      if (Math.abs(p.axes[1] ?? 0) > Math.abs(ay)) ay = p.axes[1] ?? 0;
      if (Math.abs(ax) > DEAD || Math.abs(ay) > DEAD) used ??= p;
    }
    if (used && document.hasFocus()) setInput("pad", kindOf(used));
    if (!document.hasFocus()) {
      wasDown = down;
      held = null;
      return;
    }

    // Buttons: on the press, not while held.
    for (const b of [0, 1, 2, 3, 4, 5, 9]) if (down[b] && !wasDown[b]) press(b);

    // Directions: the d-pad or the stick, repeating while held.
    let dir: Dir | null = down[12] ? "up" : down[13] ? "down" : down[14] ? "left" : down[15] ? "right" : null;
    if (!dir && (Math.abs(ax) > DEAD || Math.abs(ay) > DEAD)) dir = Math.abs(ax) > Math.abs(ay) ? (ax > 0 ? "right" : "left") : (ay > 0 ? "down" : "up");
    if (dir !== held) {
      held = dir;
      if (dir) {
        move(dir);
        nextRepeat = now + REPEAT_FIRST;
      }
    } else if (dir && now >= nextRepeat) {
      move(dir);
      nextRepeat = now + REPEAT_NEXT;
    }
    wasDown = down;
  };

  const run = () => {
    cancelAnimationFrame(raf);
    if (navigator.getGamepads().some(p => p?.connected)) raf = requestAnimationFrame(poll);
  };
  window.addEventListener("gamepadconnected", e => {
    setInput("pad", kindOf(e.gamepad));
    run();
  });
  window.addEventListener("gamepaddisconnected", () => {
    run();
    if (!navigator.getGamepads().some(p => p?.connected)) setInput("pointer");
  });
  run();
}
