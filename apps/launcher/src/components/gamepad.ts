import { openPadKeyboard, typeable } from "./padKeyboard";
import { sfx } from "./sound";

/**
 * Controller support for the whole launcher: DualSense, DualShock, Xbox and any pad the browser
 * gives the standard layout. The d-pad or left stick moves between things on the page, A (Cross)
 * presses, B (Circle) or Back goes back, the shoulder buttons switch pages, Y (Triangle) opens a
 * game's details, Start (Options) opens Settings, and the right stick or the triggers scroll.
 * A on a text box brings up an on-screen keyboard; A on a list steps to its next choice.
 *
 * Moving works on every page: it finds the nearest thing you can press in that direction, and
 * scrolls instead when there's nothing more that way (or it's far off, past things to read). A
 * page or a window can take the moves itself first (the home screen does, the screenshot viewer
 * does) with `onPadMove`; the newest one asking wins until it lets go.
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
  /** The View / Share button: open or close the guide. */
  guide(): void;
}

type MoveHandler = (dir: Dir) => boolean;
type ButtonHandler = (button: "a" | "b" | "x" | "y") => boolean;
// The newest handler asks first: a window opened over a page takes the moves until it closes.
const moveHandlers: MoveHandler[] = [];
const buttonHandlers: ButtonHandler[] = [];
const inputListeners = new Set<() => void>();

const pushHandler = <T>(list: T[], f: T): (() => void) => {
  list.push(f);
  return () => {
    const i = list.lastIndexOf(f);
    if (i >= 0) list.splice(i, 1);
  };
};

/** Let the current page handle moves before the general focus movement does. Returns an undo. */
export const onPadMove = (f: MoveHandler): (() => void) => pushHandler(moveHandlers, f);

/** Let the current page handle A, B, X or Y before the default does. Returns an undo. */
export const onPadButton = (f: ButtonHandler): (() => void) => pushHandler(buttonHandlers, f);

// Each asks in turn, newest first, until one takes it (a page's that has gone lets go when asked).
const moveHandler = (dir: Dir): boolean => [...moveHandlers].reverse().some(f => f(dir));
const buttonHandler = (b: "a" | "b" | "x" | "y"): boolean => [...buttonHandlers].reverse().some(f => f(b));

/** Hear when the input in use (or the kind of pad) changes, to redraw button hints. */
export function onInputChange(f: () => void): () => void {
  inputListeners.add(f);
  return () => inputListeners.delete(f);
}

export const currentInput = (): Input => (document.documentElement.dataset.input as Input) || "pointer";
export const padKind = (): PadKind => (document.documentElement.dataset.pad as PadKind) || "xbox";

/** Settings can fix which buttons the hints show, whatever pad is plugged in. */
let fixedKind: PadKind | null = null;
export function setPadStyle(kind: PadKind | null): void {
  fixedKind = kind;
  const root = document.documentElement;
  const next = kind ?? detectedKind;
  if (root.dataset.pad === next) return;
  root.dataset.pad = next;
  for (const f of inputListeners) f();
}
let detectedKind: PadKind = "xbox";

function setInput(input: Input, kind?: PadKind): void {
  const root = document.documentElement;
  if (kind) detectedKind = kind;
  if (fixedKind) kind = fixedKind;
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

// (Not opacity: things still fading in as they scroll into view count, or they could never be reached.)
function visible(el: HTMLElement): boolean {
  if (el.closest("[inert], [hidden], .turning-out")) return false;
  const r = el.getBoundingClientRect();
  if (r.width < 2 || r.height < 2) return false;
  const style = getComputedStyle(el);
  return style.visibility !== "hidden" && style.display !== "none";
}

/** The window on top, if one is open (a keyboard can open over a sign-in window). */
export const topDialog = (): HTMLDialogElement | null => [...document.querySelectorAll<HTMLDialogElement>("dialog[open]")].at(-1) ?? null;

/** Everything you could press right now: inside the window on top if there is one. */
function candidates(scope: ParentNode = topDialog() ?? document): HTMLElement[] {
  return [...scope.querySelectorAll<HTMLElement>(FOCUSABLE)].filter(el => !el.matches(".skip-link, [data-pad-skip]") && visible(el));
}

const viewH = () => window.innerHeight;
const topBarH = () => parseFloat(getComputedStyle(document.documentElement).getPropertyValue("--top-h")) || 76;
const onScreen = (r: DOMRect) => r.bottom > topBarH() && r.top < viewH();
// (the top bar is always there, whatever the scroll)
const inView = (el: HTMLElement) => !!el.closest(".topbar") || onScreen(el.getBoundingClientRect());

/** Scroll the page a step, for when there's nothing to move to that way. False at the end. */
function scrollStep(dir: "up" | "down"): boolean {
  const max = document.documentElement.scrollHeight - viewH();
  if (dir === "down" ? window.scrollY >= max - 2 : window.scrollY <= 2) return false;
  window.scrollBy({ top: (dir === "down" ? 1 : -1) * viewH() * 0.45, behavior: smooth() });
  return true;
}

const smooth = (): ScrollBehavior => (matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth");

/** Choose the `at`th thing on a page (after it was drawn again), without scrolling. */
export function focusAt(root: ParentNode, at: number): void {
  candidates(root)[at]?.focus({ preventScroll: true, focusVisible: true });
}

/** Where the choice is on a page, as a count of the things on it (to come back to it later). */
export function focusIndex(root: ParentNode): number {
  const active = document.activeElement as HTMLElement | null;
  return active ? candidates(root).indexOf(active) : -1;
}

/**
 * With a controller, a page always has something chosen: the thing you left it on (`at`), or the
 * one it asks for with data-pad-first, or the first thing in view.
 */
export function padStart(root: HTMLElement, at = -1): void {
  if (currentInput() !== "pad" || topDialog() || root.contains(document.activeElement)) return;
  const all = candidates(root);
  const el = (at >= 0 ? all[at] : undefined) ?? root.querySelector<HTMLElement>("[data-pad-first]") ?? all.find(e => onScreen(e.getBoundingClientRect())) ?? all[0];
  if (el) focusEl(el);
}

/** The nearest thing in a direction, preferring ones lined up with where you are. */
export function moveFocus(dir: Dir): boolean {
  const all = candidates();
  if (!all.length) return (dir === "up" || dir === "down") && scrollStep(dir);
  let current = document.activeElement as HTMLElement | null;
  if (!current || current === document.body || !all.includes(current)) {
    // Nothing chosen yet: start with the first thing in view in the page (not the top bar).
    const first = all.find(el => el.closest("main") && onScreen(el.getBoundingClientRect())) ?? all.find(el => el.closest("main")) ?? all[0];
    focusEl(first);
    return true;
  }
  // Scrolled away from the chosen thing (with the stick): carry on from what's on screen now.
  if (!topDialog() && !inView(current)) {
    const shown = all.filter(el => el.closest("main") && onScreen(el.getBoundingClientRect()));
    const pick = dir === "up" ? shown.at(-1) : shown[0];
    if (pick) {
      focusEl(pick);
      return true;
    }
    current = null;
  }
  if (!current) return (dir === "up" || dir === "down") && scrollStep(dir);
  const a = current.getBoundingClientRect();
  const ax = a.left + a.width / 2, ay = a.top + a.height / 2;
  let best: HTMLElement | null = null;
  let bestScore = Infinity;
  // Up to the tabs only from the top of the page: further down, Up goes up the page first.
  const skipTop = dir === "up" && window.scrollY > 40 && !current.closest(".topbar");
  // Sideways stays where it is: within the page, or along the top (or bottom) bar, or along a row
  // marked data-pad-row (a set of tabs, say), never across.
  const bar = (el: Element) => el.closest(".topbar, .tabbar");
  const row = (el: Element) => el.closest(".topbar, .tabbar, [data-pad-row]");
  const sideways = dir === "left" || dir === "right";
  const here = bar(current), hereRow = row(current);
  for (const el of all) {
    if (el === current || el.contains(current) || current.contains(el)) continue;
    if (skipTop && el.closest(".topbar")) continue;
    if (sideways && row(el) !== hereRow) continue;
    const b = el.getBoundingClientRect();
    // Distances between the facing edges, so wide and narrow things compare fairly.
    let along: number, across: number;
    if (dir === "left" || dir === "right") {
      along = dir === "right" ? b.left - a.right : a.left - b.right;
      if (along < -Math.min(a.width, b.width) * 0.5) continue;
      const overlap = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
      across = overlap > 0 ? 0 : Math.abs(b.top + b.height / 2 - ay);
      // Sideways means roughly on this row: don't jump up to the top bar or down the page.
      if (across > Math.max(0, along) * 1.2 + a.height) continue;
    } else {
      along = dir === "down" ? b.top - a.bottom : a.top - b.bottom;
      if (along < -Math.min(a.height, b.height) * 0.5) continue;
      const overlap = Math.min(a.right, b.right) - Math.max(a.left, b.left);
      across = overlap > 0 ? 0 : Math.abs(b.left + b.width / 2 - ax);
      // of two things both straight above (or below), the one more in line with this one
      if (overlap > 0) across = -Math.min(1, overlap / a.width) * 12;
    }
    // Up and down reach the top (or bottom) bar only when nothing on the page lies that way.
    const score = Math.max(0, along) + across * 2.2 + (bar(el) !== here ? 1e5 : 0);
    if (score < bestScore) {
      bestScore = score;
      best = el;
    }
  }
  if (!best) return !topDialog() && (dir === "up" || dir === "down") && scrollStep(dir);
  // Far below (or above) with things to read in between: scroll towards it first.
  if (!topDialog() && (dir === "up" || dir === "down")) {
    const b = best.getBoundingClientRect();
    const beyond = dir === "down" ? b.top - viewH() : topBarH() - b.bottom;
    if (beyond > viewH() * 0.35 && scrollStep(dir)) return true;
  }
  focusEl(best);
  return true;
}

export function focusEl(el: HTMLElement): void {
  // (lit up as chosen even after a mouse click: by itself, the browser shows the ring of a focus
  // moved this way only if the keyboard was used last, so the controller would move unseen)
  el.focus({ preventScroll: true, focusVisible: true });
  el.scrollIntoView({ block: "nearest", inline: "nearest", behavior: smooth() });
  // Under the top bar: scroll it out from under (the top bar itself stays where it is).
  if (el.closest(".topbar, dialog")) return;
  const top = el.getBoundingClientRect().top;
  const bar = topBarH();
  if (top < bar + 12) window.scrollBy({ top: top - bar - 24, behavior: smooth() });
}

// ---------------------------------------------------------------------------------------------
// Reading the pads

const REPEAT_FIRST = 320;
const REPEAT_NEXT = 95;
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

  // (a quiet knock when there's nowhere further that way, only on the first push, not while held)
  const move = (dir: Dir, first = false) => {
    if (moveHandler(dir)) return;
    if (moveFocus(dir)) sfx("hover");
    else if (first) sfx("bump");
  };

  const press = (b: number) => {
    const dialog = topDialog();
    const active = document.activeElement as HTMLElement | null;
    switch (b) {
      case 0: // A / Cross
        if (buttonHandler("a")) return;
        if (!active || active === document.body || active === document.querySelector("main")) moveFocus("down");
        else if (typeable(active)) openPadKeyboard(active);
        else if (active instanceof HTMLSelectElement) stepSelect(active);
        else pressEl(active);
        return;
      case 1: // B / Circle
        if (dialog) dialog.close();
        // (a page can close something of its own first, like an open trophy card)
        else if (!buttonHandler("b")) hooks.back();
        return;
      case 8: // View (the two squares) / Share: the guide, from anywhere. (Not the Xbox button: on
        // a PC that opens Windows' Game Bar.) Over another window, it closes that one first.
        if (dialog && !dialog.classList.contains("guide")) dialog.close();
        else hooks.guide();
        return;
      case 2: // X / Square: a page's own use, or Play on a game's tile
        if (!buttonHandler("x")) active?.closest(".tile")?.querySelector<HTMLElement>(".tile-play")?.click();
        return;
      case 3: // Y / Triangle
        buttonHandler("y");
        return;
      case 6: // LT / L2: a screen up
      case 7: // RT / R2: a screen down
        if (!dialog) window.scrollBy({ top: (b === 7 ? 1 : -1) * viewH() * 0.8, behavior: smooth() });
        return;
      case 4: // LB / L1
        if (!dialog) hooks.page(-1);
        return;
      case 5: // RB / R1
        if (!dialog) hooks.page(1);
        return;
      case 9: // Start / Options: Settings, or (in a window that wants it, the keyboard) done
        if (!dialog) hooks.settings();
        else dialog.dispatchEvent(new CustomEvent("pad", { detail: "start" }));
        return;
    }
  };

  const poll = (now: number) => {
    raf = requestAnimationFrame(poll);
    const pads = navigator.getGamepads().filter((p): p is Gamepad => !!p && p.connected);
    if (!pads.length) return;
    // Every pad counts: whichever is pressed.
    const down: boolean[] = [];
    let ax = 0, ay = 0, ry = 0;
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
      if (Math.abs(p.axes[3] ?? 0) > Math.abs(ry)) ry = p.axes[3] ?? 0;
      if (Math.abs(ax) > DEAD || Math.abs(ay) > DEAD) used ??= p;
    }
    if (Math.abs(ry) > DEAD) used ??= pads[0];
    if (used && document.hasFocus()) setInput("pad", kindOf(used));
    // (and the controller test has every button to itself: Settings, components/padTest.ts)
    if (!document.hasFocus() || topDialog()?.hasAttribute("data-pad-test")) {
      wasDown = down;
      held = null;
      return;
    }

    // Buttons: on the press, not while held.
    for (const b of [0, 1, 2, 3, 4, 5, 6, 7, 8, 9]) if (down[b] && !wasDown[b]) press(b);

    // The right stick scrolls, faster the further it's pushed.
    // (A page can name a box of its own to scroll instead, like a chat's messages, with data-pad-scroll.)
    if (Math.abs(ry) > 0.2 && !topDialog()) (document.querySelector("main [data-pad-scroll]") ?? window).scrollBy(0, Math.sign(ry) * (Math.abs(ry) - 0.2) * 28);

    // Directions: the d-pad or the stick, repeating while held.
    let dir: Dir | null = down[12] ? "up" : down[13] ? "down" : down[14] ? "left" : down[15] ? "right" : null;
    if (!dir && (Math.abs(ax) > DEAD || Math.abs(ay) > DEAD)) dir = Math.abs(ax) > Math.abs(ay) ? (ax > 0 ? "right" : "left") : (ay > 0 ? "down" : "up");
    if (dir !== held) {
      held = dir;
      if (dir) {
        move(dir, true);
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

/** A list (the sort order): A steps to its next choice, round in a loop. */
function stepSelect(sel: HTMLSelectElement): void {
  const n = sel.options.length;
  if (!n) return;
  sel.selectedIndex = (sel.selectedIndex + 1) % n;
  sel.dispatchEvent(new Event("input", { bubbles: true }));
  sel.dispatchEvent(new Event("change", { bubbles: true }));
}

/** Press something, and keep the choice there if pressing redrew it (a toggle, a filter). */
function pressEl(el: HTMLElement): void {
  const parent = el.parentElement;
  const index = parent ? [...parent.children].indexOf(el) : -1;
  el.click();
  requestAnimationFrame(() => {
    if (el.isConnected || document.activeElement !== document.body || !parent?.isConnected) return;
    const again = parent.children[index] as HTMLElement | undefined;
    if (again) again.focus({ preventScroll: true, focusVisible: true });
  });
}
