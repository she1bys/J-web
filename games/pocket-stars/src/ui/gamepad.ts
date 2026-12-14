/**
 * Playing with a game controller (the browser's standard mapping: an Xbox or PlayStation pad).
 * The buttons become the keys the game already knows, so the menus, the results and the table all
 * work as they do from a keyboard; the sticks and the right trigger are read as they move.
 *
 *   D-pad / left stick  menus: move and change · table: the stick turns the cue
 *   LB / RB             the finest turns of the cue
 *   A                   select · hold to charge a shot, let go to play it (like Space)
 *   RT                  squeeze for power, let go to play at the most you squeezed
 *   B / Start           back · pause
 *   X spin · Y camera · L3 (press the left stick) replay
 *   (View is the console's: it opens the tuckzed guide over the game, @joanagame/shared/guide)
 */

/** What the table needs that keys can't give: smooth turns and the trigger's power. */
export interface PadTable {
  /** Is the table taking a shot from you right now (no menu up, your turn to aim)? */
  aiming(): boolean;
  /** Turn the cue by this many radians. */
  turn(by: number): void;
  /** The trigger's power while it's held (0–1), or null when it's let go. */
  power(p: number | null): void;
  /** Play the shot at this power. */
  shoot(p: number): void;
  /** A controller was plugged in (or woke up). */
  connected(name: string): void;
}

const KEYS: Record<number, string> = { 0: "Enter", 1: "Escape", 2: "s", 3: "c", 10: "r", 9: "Escape" };
const ARROWS: Record<number, string> = { 12: "ArrowUp", 13: "ArrowDown", 14: "ArrowLeft", 15: "ArrowRight" };
/** How long a held direction waits before it repeats, then how often (ms). */
const DELAY = 380, REPEAT = 90;
const DEAD = 0.18;

const press = (key: string, down: boolean, extra: KeyboardEventInit = {}) =>
  window.dispatchEvent(new KeyboardEvent(down ? "keydown" : "keyup", { key, bubbles: true, cancelable: true, ...extra }));

export class Gamepads {
  private held = new Map<string, number>();
  private last = 0;
  private raf = 0;
  private trigger = 0;
  private peak = 0;
  private seen = new Set<string>();

  constructor(private readonly table: PadTable) {
    window.addEventListener("gamepadconnected", e => {
      const pad = (e as GamepadEvent).gamepad;
      if (!this.seen.has(pad.id)) { this.seen.add(pad.id); table.connected(pad.id); }
      this.start();
    });
    // a pad already plugged in before the page loaded shows up on its first button press
    this.start();
  }

  private start(): void {
    if (this.raf || typeof navigator.getGamepads !== "function") return;
    this.last = performance.now();
    const loop = (now: number) => {
      this.raf = requestAnimationFrame(loop);
      this.poll(now);
    };
    this.raf = requestAnimationFrame(loop);
  }

  /** One look at every pad. */
  poll(now: number): void {
    const dt = Math.min(0.05, (now - this.last) / 1000);
    this.last = now;
    const pads = [...(navigator.getGamepads?.() ?? [])].filter((p): p is Gamepad => !!p && p.connected);
    const pad = pads[0];
    // (the console's guide has the controller while it's up: shared/systemGuide.ts)
    if (!pad || globalThis.document?.documentElement.dataset.tzGuide) { this.releaseAll(); return; }
    if (!this.seen.has(pad.id)) { this.seen.add(pad.id); this.table.connected(pad.id); }
    const on = (i: number) => !!pad.buttons[i]?.pressed;
    const aiming = this.table.aiming();
    // buttons that are keys
    for (const [i, key] of Object.entries(KEYS)) this.hold(`b${i}`, key, on(Number(i)), now, false);
    // directions: the d-pad always steps; the left stick steps in menus and turns the cue at the table
    const sx = pad.axes[0] ?? 0, sy = pad.axes[1] ?? 0;
    const stick = (n: number) => (Math.abs(n) > 0.6 ? Math.sign(n) : 0);
    for (const [i, key] of Object.entries(ARROWS)) {
      const n = Number(i);
      const fromStick = !aiming && ((n === 12 && stick(sy) < 0) || (n === 13 && stick(sy) > 0) || (n === 14 && stick(sx) < 0) || (n === 15 && stick(sx) > 0));
      this.hold(`d${i}`, key, on(n) || fromStick, now, true);
    }
    // the bumpers: the finest turns (an arrow with Shift held)
    this.hold("lb", "ArrowLeft", on(4), now, true, { shiftKey: true });
    this.hold("rb", "ArrowRight", on(5), now, true, { shiftKey: true });
    if (aiming && Math.abs(sx) > DEAD) {
      // gentle near the middle, quick at the edge: up to 1.6 radians a second
      const k = (Math.abs(sx) - DEAD) / (1 - DEAD);
      this.table.turn(Math.sign(sx) * k * k * k * 1.6 * dt);
    }
    // the right trigger: power while it's squeezed, the shot when it's let go
    const t = pad.buttons[7]?.value ?? 0;
    if (aiming && t > 0.04) {
      this.peak = Math.max(this.peak, t);
      this.table.power(t);
    } else if (this.trigger > 0.04) {
      if (aiming && this.peak > 0.06) this.table.shoot(this.peak);
      else this.table.power(null);
      this.peak = 0;
    }
    this.trigger = t;
  }

  /** A button held as a key: down once, repeated if it's a direction, up when let go. */
  private hold(id: string, key: string, down: boolean, now: number, repeats: boolean, extra: KeyboardEventInit = {}): void {
    const since = this.held.get(id);
    if (down && since === undefined) {
      this.held.set(id, now);
      press(key, true, extra);
    } else if (down && since !== undefined && repeats && now - since > DELAY) {
      this.held.set(id, now - DELAY + REPEAT);
      press(key, true, { ...extra, repeat: true });
    } else if (!down && since !== undefined) {
      this.held.delete(id);
      press(key, false, extra);
    }
  }

  private releaseAll(): void {
    for (const id of [...this.held.keys()]) this.held.delete(id);
    this.trigger = 0;
    this.peak = 0;
  }
}
