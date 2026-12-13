/** Standard-mapping gamepad buttons (Xbox names; PlayStation and others map the same way). */
export const PAD = {
  A: 0, B: 1, X: 2, Y: 3, LB: 4, RB: 5, LT: 6, RT: 7,
  Back: 8, Start: 9, L3: 10, R3: 11, Up: 12, Down: 13, Left: 14, Right: 15,
} as const;

export interface PadFrame {
  /** Sticks after the dead zone: left x/y, right x/y (-1…1, y down is positive). */
  lx: number; ly: number; rx: number; ry: number;
  /** Is a button held now? */
  held(b: number): boolean;
  /** Was a button pressed since the last frame? */
  pressed(b: number): boolean;
}

const DEAD = 0.18;
const dead = (v: number) => (Math.abs(v) < DEAD ? 0 : (v - Math.sign(v) * DEAD) / (1 - DEAD));

/**
 * Reads the first connected controller once per frame, with button-press edges. Several
 * readers (menus, the game) can each keep their own so presses aren't lost between them.
 */
export class PadReader {
  private prev: boolean[] = [];

  /** Read the controller now, or null if there isn't one. */
  read(): PadFrame | null {
    const pads = typeof navigator !== "undefined" && navigator.getGamepads ? navigator.getGamepads() : [];
    const pad = [...pads].find(p => p && p.connected);
    if (!pad) {
      this.prev = [];
      return null;
    }
    const now = pad.buttons.map(b => b.pressed || b.value > 0.5);
    const prev = this.prev;
    this.prev = now;
    // (the console's guide has the controller while it's up: shared/systemGuide.ts)
    if (globalThis.document?.documentElement.dataset.tzGuide) return null;
    const ax = pad.axes;
    return {
      lx: dead(ax[0] ?? 0), ly: dead(ax[1] ?? 0), rx: dead(ax[2] ?? 0), ry: dead(ax[3] ?? 0),
      held: b => !!now[b],
      pressed: b => !!now[b] && !prev[b],
    };
  }
}

/** Has any controller ever been connected? (Gamepads only show up after a button press.) */
export const hasGamepadApi = () => typeof navigator !== "undefined" && typeof navigator.getGamepads === "function";
