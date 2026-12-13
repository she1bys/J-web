// Touch controls for phones and tablets: a stick on the left half of the screen and buttons on the right.
//
// The stick floats: it appears wherever a thumb lands on the left side and follows it from there (it rests, faint, at
// the bottom left to show where it is). Pushed anywhere but back it drives that way; pulled back it reverses. In the air
// it pitches and turns like a pad's stick. On the right: Jump (hold for a higher jump, tap twice to double jump, tap
// with the stick pushed to dodge), Boost, Drift (a powerslide on the ground, free air roll in the air) and the ball
// camera; Pause at the top. All of it goes into `game.input.touch`, which input.ts reads with the keys and the pad.
//
// Elsewhere on screen anything marked data-touch is a button too: free play's ball chips, a replay's Skip, and the
// score at the top (held: the scoreboard).

import type { Game } from '../game/game.ts';

type Held = 'jump' | 'boost' | 'drift';
type Tap = 'ballCam';

const STICK = 58; // how far (px) the thumb travels for a full push
const DEAD = 0.1;

export class TouchControls {
  private root: HTMLElement;
  private base: HTMLElement;
  private knob: HTMLElement;
  private stickId: number | null = null;
  private origin = { x: 0, y: 0 };
  private shown = false;
  private game: Game;
  /** Pause was tapped (the interface opens its pause menu, as for Escape or a pad's Options). */
  onPause: () => void = () => {};
  private coarse = typeof matchMedia !== 'undefined' ? matchMedia('(hover: none) and (pointer: coarse)') : null;

  constructor(parent: HTMLElement, game: Game) {
    this.game = game;
    const btn = (cls: string, label: string, icon = ''): string =>
      `<button type="button" class="tc-btn ${cls}" aria-label="${label}">${icon}<span>${label}</span></button>`;
    const root = document.createElement('div');
    root.className = 'tc';
    root.innerHTML = `
      <div class="tc-zone" aria-hidden="true"><div class="tc-base"><div class="tc-knob"></div><span class="tc-tip">Drive</span></div></div>
      ${btn('tc-pause', 'Pause', '<i class="tc-bars"></i>')}
      ${btn('tc-cam', 'Cam', '<i class="tc-cam-ic"></i>')}
      ${btn('tc-drift', 'Drift')}
      ${btn('tc-boost', 'Boost')}
      ${btn('tc-jump', 'Jump')}`;
    parent.appendChild(root);
    this.root = root;
    this.base = root.querySelector('.tc-base') as HTMLElement;
    this.knob = root.querySelector('.tc-knob') as HTMLElement;

    // the stick
    const zone = root.querySelector('.tc-zone') as HTMLElement;
    zone.addEventListener('pointerdown', (e) => {
      if (this.stickId !== null) return;
      e.preventDefault();
      this.stickId = e.pointerId;
      zone.setPointerCapture(e.pointerId);
      const r = zone.getBoundingClientRect();
      this.origin = { x: e.clientX, y: e.clientY };
      this.base.style.left = `${e.clientX - r.left}px`;
      this.base.style.top = `${e.clientY - r.top}px`;
      this.base.classList.add('on');
      root.classList.add('used');
      this.move(e.clientX, e.clientY);
    });
    zone.addEventListener('pointermove', (e) => { if (e.pointerId === this.stickId) this.move(e.clientX, e.clientY); });
    const up = (e: PointerEvent): void => { if (e.pointerId === this.stickId) this.releaseStick(); };
    zone.addEventListener('pointerup', up);
    zone.addEventListener('pointercancel', up);

    // the buttons: held ones while a finger is on them, the rest a tap each
    const hold = (sel: string, key: Held): void => {
      const b = root.querySelector(sel) as HTMLElement;
      const ids = new Set<number>();
      const set = (): void => { this.game.input.touch[key] = ids.size > 0; b.classList.toggle('down', ids.size > 0); };
      b.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        b.setPointerCapture(e.pointerId);
        ids.add(e.pointerId);
        set();
        if (ids.size === 1) buzz(key === 'jump' ? 12 : 6);
      });
      const off = (e: PointerEvent): void => { ids.delete(e.pointerId); set(); };
      b.addEventListener('pointerup', off);
      b.addEventListener('pointercancel', off);
      b.addEventListener('lostpointercapture', off);
    };
    hold('.tc-jump', 'jump');
    hold('.tc-boost', 'boost');
    hold('.tc-drift', 'drift');
    const tap = (sel: string, key: Tap): void => {
      const b = root.querySelector(sel) as HTMLElement;
      b.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        this.game.input.touch.taps[key]++;
        b.classList.add('down');
        buzz(6);
        setTimeout(() => b.classList.remove('down'), 140);
      });
    };
    tap('.tc-cam', 'ballCam');
    const pause = root.querySelector('.tc-pause') as HTMLElement;
    pause.addEventListener('pointerdown', (e) => { e.preventDefault(); buzz(6); this.onPause(); });

    // anything else on screen marked data-touch (free play's chips, a replay's Skip)
    parent.addEventListener('pointerdown', (e) => {
      if (e.pointerType === 'mouse') return;
      const el = (e.target as Element | null)?.closest?.<HTMLElement>('[data-touch]');
      if (!el || !this.game.input.usingTouch) return;
      const t = this.game.input.touch.taps;
      const what = el.dataset.touch ?? '';
      if (what === 'scoreboard') {
        // held: everyone's stats for as long as the finger stays on the score
        e.preventDefault();
        this.game.input.touch.scoreboard = true;
        const up = (): void => { this.game.input.touch.scoreboard = false; window.removeEventListener('pointerup', up); window.removeEventListener('pointercancel', up); };
        window.addEventListener('pointerup', up);
        window.addEventListener('pointercancel', up);
        return;
      }
      if (what === 'skip') t.skip++;
      else if (what === 'reset') t.reset++;
      else if (what.startsWith('fp')) t.fp = Number(what.slice(2));
      else return;
      e.preventDefault();
      el.classList.add('tapped');
      buzz(6);
      setTimeout(() => el.classList.remove('tapped'), 160);
    });
  }

  private move(x: number, y: number): void {
    let dx = (x - this.origin.x) / STICK, dy = (y - this.origin.y) / STICK;
    const m = Math.hypot(dx, dy);
    // the base follows a thumb that goes past the edge, so turning back answers at once
    if (m > 1) {
      this.origin.x += (dx / m) * (m - 1) * STICK;
      this.origin.y += (dy / m) * (m - 1) * STICK;
      const r = this.base.parentElement!.getBoundingClientRect();
      this.base.style.left = `${this.origin.x - r.left}px`;
      this.base.style.top = `${this.origin.y - r.top}px`;
      dx /= m; dy /= m;
    }
    this.knob.style.transform = `translate(${dx * STICK}px, ${dy * STICK}px)`;
    const mm = Math.min(1, Math.hypot(dx, dy));
    const k = mm < DEAD ? 0 : (mm - DEAD) / (1 - DEAD) / (mm || 1);
    this.game.input.touch.x = dx * k;
    this.game.input.touch.y = dy * k;
  }

  private releaseStick(): void {
    this.stickId = null;
    this.game.input.touch.x = 0;
    this.game.input.touch.y = 0;
    this.knob.style.transform = '';
    this.base.classList.remove('on');
    this.base.style.left = '';
    this.base.style.top = '';
  }

  /** Let go of everything (the controls were hidden: a menu, a replay, full time). */
  private releaseAll(): void {
    this.releaseStick();
    const t = this.game.input.touch;
    t.jump = t.boost = t.drift = t.scoreboard = false;
    this.root.querySelectorAll('.down').forEach((b) => b.classList.remove('down'));
  }

  // once a frame: shown on a touch screen while the game is being played, and not while a controller is in hand
  frame(game: Game, inPlay: boolean): void {
    const touchScreen = !!this.coarse?.matches || game.input.usingTouch;
    const replay = game.replaying;
    const show = touchScreen && inPlay && !game.showroom && !game.input.usingPad && game.match.phase !== 'ended';
    if (show !== this.shown) {
      this.shown = show;
      this.root.classList.toggle('on', show);
      if (!show) this.releaseAll();
    }
    this.root.classList.toggle('replay', show && replay);
    this.root.classList.toggle('air', show && !!game.player && !game.player.wheelsWithContact.some(Boolean));
  }
}

function buzz(ms: number): void {
  try { navigator.vibrate?.(ms); } catch { /* not on this device */ }
}
