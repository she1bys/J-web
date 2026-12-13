// Menu input, read once per drawn frame straight from the keyboard and the pad.
// The game's own `lastInput.menu` edges are produced per simulation step (two a frame at 60 Hz), so an edge in the
// first step is gone by the time a frame looks; menus also need held-time for repeats and slider acceleration.

export type NavState = {
  up: boolean; down: boolean; left: boolean; right: boolean; // pressed, with key-repeat while held
  accept: boolean; back: boolean; pause: boolean; tabPrev: boolean; tabNext: boolean; // pressed this frame
  erase: boolean; alt: boolean; // the pad's Square and Triangle, pressed this frame (the code entry's delete and join)
  holdX: number; // -1 / 0 / 1 while left or right is held
  holdTime: number; // seconds the horizontal direction has been held
  holdY: number; // -1 (up) / 0 / 1 (down) while held, for scrolling
  holdYTime: number;
  confirmHeld: boolean; // accept or back still down (used to keep the car still until they are let go)
  pad: boolean; // this frame's presses came from the pad
};

const REPEAT_DELAY = 0.36;
const REPEAT_EVERY = 0.105;

type Level = { up: boolean; down: boolean; left: boolean; right: boolean; accept: boolean; back: boolean; pause: boolean; tabPrev: boolean; tabNext: boolean; erase: boolean; alt: boolean };
const noLevel = (): Level => ({ up: false, down: false, left: false, right: false, accept: false, back: false, pause: false, tabPrev: false, tabNext: false, erase: false, alt: false });

export class MenuInput {
  private keys = new Set<string>();
  private prev: Level = noLevel();
  private cur: Level = noLevel();
  private held = { up: 0, down: 0, left: 0, right: 0 };
  private next = { up: 0, down: 0, left: 0, right: 0 };
  readonly state: NavState = {
    up: false, down: false, left: false, right: false, accept: false, back: false, pause: false, tabPrev: false, tabNext: false, erase: false, alt: false,
    holdX: 0, holdTime: 0, holdY: 0, holdYTime: 0, confirmHeld: false, pad: false,
  };
  padIndex = -1;
  private stick = { t: 0, on: { up: false, down: false, left: false, right: false }, off: { up: -9, down: -9, left: -9, right: -9 } };
  // While a screen takes typed letters (the room code), only the arrows, Enter and Esc steer the menu.
  typing = false;

  constructor() {
    window.addEventListener('keydown', (e) => this.keys.add(e.code));
    window.addEventListener('keyup', (e) => this.keys.delete(e.code));
    window.addEventListener('blur', () => this.keys.clear());
  }

  // Forget what is held, so a press that opened a screen does not also act inside it.
  swallow(): void {
    const c = this.cur;
    Object.assign(this.prev, c);
    this.held.up = this.held.down = this.held.left = this.held.right = 0;
  }

  poll(dt: number, preferredPad: number): NavState {
    const k = this.keys;
    const c = this.cur;
    const letters = !this.typing;
    c.up = k.has('ArrowUp') || (letters && k.has('KeyW'));
    c.down = k.has('ArrowDown') || (letters && k.has('KeyS'));
    c.left = k.has('ArrowLeft') || (letters && k.has('KeyA'));
    c.right = k.has('ArrowRight') || (letters && k.has('KeyD'));
    c.accept = k.has('Enter') || k.has('NumpadEnter') || (letters && k.has('Space'));
    c.back = k.has('Escape') || (letters && k.has('Backspace'));
    c.pause = k.has('Escape');
    c.tabPrev = letters && k.has('KeyQ');
    c.tabNext = letters && k.has('KeyE');
    c.erase = false;
    c.alt = false;
    let fromPad = false;

    const pads = navigator.getGamepads ? navigator.getGamepads() : [];
    let p: Gamepad | null = preferredPad >= 0 ? pads[preferredPad] ?? null : null;
    if (!p) for (const q of pads) if (q && q.connected) { p = q; break; }
    // (not while the console's guide is up, or until its buttons are let go: shared/systemGuide.ts)
    if (p && globalThis.document?.documentElement.dataset.tzGuide) p = null;
    if (p) {
      const b = (i: number): boolean => !!p!.buttons[i]?.pressed;
      const ax = (i: number): number => p!.axes[i] ?? 0;
      // the stick: on past 0.55, off again under 0.35, and a flick's spring back past the middle is not a press the
      // other way (the opposite side is ignored for 0.15 s after one lets go)
      const st = this.stick;
      st.t += dt;
      const side = (v: number, onNow: boolean): boolean => (onNow ? Math.abs(v) > 0.35 : Math.abs(v) > 0.55);
      const stickDir = (v: number, neg: 'up' | 'left', pos: 'down' | 'right'): [boolean, boolean] => {
        let n = side(Math.min(v, 0), st.on[neg]) && v < 0, q = side(Math.max(v, 0), st.on[pos]) && v > 0;
        if (n && !st.on[neg] && st.t - st.off[pos] < 0.15) n = false;
        if (q && !st.on[pos] && st.t - st.off[neg] < 0.15) q = false;
        for (const [k, now] of [[neg, n], [pos, q]] as const) { if (st.on[k] && !now) st.off[k] = st.t; st.on[k] = now; }
        return [n, q];
      };
      const [su, sd] = stickDir(ax(1), 'up', 'down');
      const [sl, sr] = stickDir(ax(0), 'left', 'right');
      const u = b(12) || su, d = b(13) || sd, l = b(14) || sl, r = b(15) || sr;
      const any = u || d || l || r || b(0) || b(1) || b(2) || b(3) || b(9) || b(4) || b(5);
      if (any) fromPad = true;
      c.up ||= u; c.down ||= d; c.left ||= l; c.right ||= r;
      c.accept ||= b(0);
      c.back ||= b(1);
      c.pause ||= b(9);
      c.tabPrev ||= b(4);
      c.tabNext ||= b(5);
      c.erase ||= b(2);
      c.alt ||= b(3);
    }

    const s = this.state;
    const pv = this.prev;
    for (const dir of ['up', 'down', 'left', 'right'] as const) {
      let fire = false;
      if (c[dir]) {
        if (!pv[dir]) {
          fire = true;
          this.held[dir] = 0;
          this.next[dir] = REPEAT_DELAY;
        } else {
          this.held[dir] += dt;
          if (this.held[dir] >= this.next[dir]) {
            fire = true;
            this.next[dir] += REPEAT_EVERY;
          }
        }
      } else {
        this.held[dir] = 0;
      }
      s[dir] = fire;
    }
    s.accept = c.accept && !pv.accept;
    s.back = c.back && !pv.back;
    s.pause = c.pause && !pv.pause;
    s.tabPrev = c.tabPrev && !pv.tabPrev;
    s.tabNext = c.tabNext && !pv.tabNext;
    s.erase = c.erase && !pv.erase;
    s.alt = c.alt && !pv.alt;
    s.holdX = c.left === c.right ? 0 : c.left ? -1 : 1;
    s.holdTime = s.holdX < 0 ? this.held.left : s.holdX > 0 ? this.held.right : 0;
    s.holdY = c.up === c.down ? 0 : c.up ? -1 : 1;
    s.holdYTime = s.holdY < 0 ? this.held.up : s.holdY > 0 ? this.held.down : 0;
    s.confirmHeld = c.accept || c.back || c.pause;
    s.pad = fromPad;
    Object.assign(pv, c);
    return s;
  }
}
