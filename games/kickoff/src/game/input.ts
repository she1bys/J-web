// Keyboard, gamepad and touch -> car controls and camera inputs. (Touch: ui/touch.ts fills `touch` below.)
// Every action reads its buttons from settings.binds (binds.ts). Default pad layout is blendi's: R2 drive, L2 reverse
// (and air roll in the air), Cross jump, Circle boost, Square powerslide, Triangle ball camera, L1/R1 air roll
// left/right, right stick look, R3 rear view. Sticks, menu buttons and pause are fixed.

import type { Controls } from '../sim/car.ts';
import type { Settings } from './settings.ts';
import { KICKS, type BindAction, KEY_RESERVED, PAD_RESERVED } from './binds.ts';

export type PlayerInput = {
  controls: Controls;
  dodgeX: number; // raw stick after deadzone, before sensitivity (for the dodge test)
  dodgeY: number;
  swivelX: number; // -1..1
  swivelY: number;
  rearView: boolean;
  ballCamPressed: boolean; // edge
  ballCamHeld: boolean;
  resetPressed: boolean;
  // free play's ball controls (edge): 0 none, 1 ball in front, 2 ball on the car, 3 pass, 4 pop up, 5 shot at goal
  freeplayAction: number;
  quickChat: number; // edge: 1-4, the quick chat button pressed (up/info, left/praise, right/reactions, down/sorry)
  chatPressed: boolean; // edge: open the typed chat
  pausePressed: boolean;
  skipPressed: boolean;
  scoreboardHeld: boolean;
  usingPad: boolean;
  menu: { up: boolean; down: boolean; left: boolean; right: boolean; accept: boolean; back: boolean };
};

const dz = (v: number, d: number): number => {
  const a = Math.abs(v);
  if (a <= d) return 0;
  return Math.sign(v) * Math.min(1, (a - d) / (1 - d));
};
const sens = (v: number, s: number): number => Math.max(-1, Math.min(1, v * s));

export class Input {
  private keys = new Set<string>();
  private mouse = new Set<number>();
  private prevFp = 0;
  private prevQc = 0;
  private prevChat = false;
  // a chat press is kept until the chat takes it: a step that reads the controls (a guest's prediction) must not eat it
  private qcLatched = 0;
  private chatLatched = false;
  private bindsSeen: Settings['binds'] | null = null; // the bindings the last read used (for keys caught as they go down)
  takeQuickChat(): number { const q = this.qcLatched; this.qcLatched = 0; return q; }
  takeChatOpen(): boolean { const c = this.chatLatched; this.chatLatched = false; return c; }
  private teamLatched = false;
  takeTeamChatOpen(): boolean { const c = this.teamLatched; this.teamLatched = false; return c; }
  private prev = { ballCam: false, reset: false, pause: false, skip: false, up: false, down: false, left: false, right: false, accept: false, back: false };
  usingPad = false;
  // the on-screen controls (ui/touch.ts): the stick (-1..1, down is positive like a pad's), the held buttons, and taps
  // waiting to be read once (each is a press of that button for one read)
  touch = { x: 0, y: 0, jump: false, boost: false, drift: false, scoreboard: false, taps: { ballCam: 0, skip: 0, fp: 0, reset: 0 } };
  // the player's hands are on the screen (a phone or tablet): prompts name the on-screen buttons
  usingTouch = typeof matchMedia !== 'undefined' && matchMedia('(hover: none) and (pointer: coarse)').matches;
  padIndex = -1;
  padId = '';
  // test hook: when set, replaces live input
  script: ((tick: number) => Partial<Controls> & { ballCam?: boolean; swivelX?: number; swivelY?: number; rearView?: boolean }) | null = null;
  scriptPrevBallCam = false;
  // rebinding: the next key or mouse button (keys) or pad button (pad) goes to `done`; Escape / Options cancel (null)
  private capture: { device: 'keys' | 'pad'; done: (code: string | number | null) => void; padHeld: Set<number>; at: number } | null = null;
  private swallowPad = false;
  get capturing(): boolean { return this.capture !== null; }
  get swallowing(): boolean { return this.swallowPad; }
  listen(device: 'keys' | 'pad', done: (code: string | number | null) => void): void {
    const p = this.pad();
    const held = new Set<number>();
    if (p) p.buttons.forEach((b, i) => { if (b.pressed) held.add(i); });
    this.capture = { device, done, padHeld: held, at: performance.now() };
  }
  stopListening(): void { this.capture = null; }
  private finish(code: string | number | null): void {
    const c = this.capture;
    this.capture = null;
    // what was pressed to bind must not also act (Enter, Cross, a click on the menu)
    this.keys.clear();
    this.mouse.clear();
    this.swallowPad = c?.device === 'pad'; // keys are cleared above; a pad button is ignored until let go
    c?.done(code);
  }

  constructor(target: HTMLElement | Window = window) {
    window.addEventListener('keydown', (e) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA') return; // typing a message: not the car's keys
      if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Tab'].includes(e.code)) e.preventDefault();
      if (this.capture) {
        e.preventDefault();
        e.stopImmediatePropagation();
        if (e.repeat) return;
        if (e.code === 'Escape') this.finish(null);
        else if (this.capture.device === 'keys' && !KEY_RESERVED.has(e.code)) this.finish(e.code);
        return;
      }
      this.keys.add(e.code);
      this.usingPad = false;
      this.usingTouch = false;
      // a chat key is caught as it goes down, however short the tap
      const B = this.bindsSeen;
      if (B && !e.repeat) {
        const q = B.keys.qc1.includes(e.code) ? 1 : B.keys.qc2.includes(e.code) ? 2 : B.keys.qc3.includes(e.code) ? 3 : B.keys.qc4.includes(e.code) ? 4 : 0;
        if (q) this.qcLatched = q;
        if (B.keys.chat.includes(e.code)) this.chatLatched = true;
        if (B.keys.teamChat.includes(e.code)) this.teamLatched = true;
      }
    });
    window.addEventListener('keyup', (e) => this.keys.delete(e.code));
    window.addEventListener('blur', () => {
      this.keys.clear();
      this.mouse.clear();
    });
    window.addEventListener('mousedown', (e) => {
      const c = this.capture;
      if (!c) return;
      e.preventDefault();
      e.stopImmediatePropagation();
      if (c.device === 'keys' && performance.now() - c.at > 150) this.finish('Mouse' + e.button);
    }, true);
    target.addEventListener('mousedown', (e) => {
      if (this.capture) return;
      this.mouse.add((e as MouseEvent).button);
      this.usingPad = false;
    });
    window.addEventListener('mouseup', (e) => this.mouse.delete(e.button));
    window.addEventListener('contextmenu', (e) => e.preventDefault());
  }

  private pad(): Gamepad | null {
    // (the console's guide has the controller while it's up: shared/systemGuide.ts)
    if (globalThis.document?.documentElement.dataset.tzGuide) return null;
    const pads = navigator.getGamepads ? navigator.getGamepads() : [];
    if (this.padIndex >= 0 && pads[this.padIndex]) return pads[this.padIndex];
    for (const p of pads) {
      if (p && p.connected && p.mapping === 'standard') {
        this.padIndex = p.index;
        this.padId = p.id;
        return p;
      }
    }
    for (const p of pads) {
      if (p && p.connected) {
        this.padIndex = p.index;
        this.padId = p.id;
        return p;
      }
    }
    return null;
  }

  rumble(strong: number, weak: number, ms: number): void {
    const p = this.pad();
    const act = (p as unknown as { vibrationActuator?: { playEffect?: (t: string, o: object) => Promise<unknown> } } | null)?.vibrationActuator;
    if (!this.usingPad || !act?.playEffect) return;
    act.playEffect('dual-rumble', { duration: ms, strongMagnitude: Math.min(1, strong), weakMagnitude: Math.min(1, weak) }).catch(() => {});
  }

  // nothing pressed (while listening for a binding, and right after one); edges stay set so a held button does not fire
  private idle(out: PlayerInput): PlayerInput {
    this.prevFp = 0;
    this.prev = { ...this.prev, ballCam: false, accept: true, back: true, pause: true, skip: true, reset: true };
    out.usingPad = this.usingPad;
    return out;
  }

  kicksLive = false; // the player is a character in the air: the kick buttons kick (game.ts sets it)
  private kickLatch = false; // a kick button still held from the air does nothing else until it is let go

  read(s: Settings, inAir: boolean, tick: number): PlayerInput {
    const k = (c: string): boolean => (c.startsWith('Mouse') ? this.mouse.has(Number(c.slice(5))) : this.keys.has(c));
    const B = s.binds;
    this.bindsSeen = B;
    const held = (a: BindAction): boolean => B.keys[a].some(k);
    const out: PlayerInput = {
      controls: { throttle: 0, steer: 0, pitch: 0, yaw: 0, roll: 0, jump: false, boost: false, handbrake: false },
      dodgeX: 0, dodgeY: 0, swivelX: 0, swivelY: 0, rearView: false,
      ballCamPressed: false, ballCamHeld: false, resetPressed: false, freeplayAction: 0, quickChat: 0, chatPressed: false, pausePressed: false, skipPressed: false, scoreboardHeld: false,
      usingPad: this.usingPad,
      menu: { up: false, down: false, left: false, right: false, accept: false, back: false },
    };
    const c = out.controls;
    let ballCam = false, reset = false, pause = false, skip = false;
    // the genre's reference's own defaults: keys 1 to 5; d-pad down, up, left, right (its shot is on L1, which is air roll here)
    // (blendi, 2026-11-24: no pass; d-pad left and key 3 reset instead)
    let fp = held('fpFront') ? 1 : held('fpCar') ? 2 : held('fpPop') ? 4 : held('fpShot') ? 5 : 0;
    let qc = held('qc1') ? 1 : held('qc2') ? 2 : held('qc3') ? 3 : held('qc4') ? 4 : 0;
    let chat = held('chat');
    let kick = held('block') ? 5 : held('kickUp') ? 1 : held('kickDown') ? 2 : held('kickLeft') ? 3 : held('kickRight') ? 4 : 0;
    let mUp = false, mDown = false, mLeft = false, mRight = false, mAccept = false, mBack = false;

    // ---- keyboard and mouse ----
    const kx = (held('steerRight') ? 1 : 0) - (held('steerLeft') ? 1 : 0);
    const ky = (held('pitchUp') ? 1 : 0) - (held('pitchDown') ? 1 : 0); // positive pulls the nose up
    const kThrottle = (held('forward') ? 1 : 0) - (held('reverse') ? 1 : 0);
    const kRoll = (held('airRollRight') ? 1 : 0) - (held('airRollLeft') ? 1 : 0);
    const kAirRoll = held('airRoll');
    let steer = kx, pitch = ky, yaw = kx, roll = kRoll, throttle = kThrottle;
    let rawX = kx, rawY = ky;
    if (kAirRoll && inAir) {
      roll = kx;
      yaw = 0;
    }
    c.jump = held('jump');
    c.boost = held('boost');
    c.handbrake = held('powerslide');
    ballCam = held('ballCam');
    reset = held('reset');
    pause = k('Escape');
    skip = c.jump;
    out.rearView = held('rearView');
    out.scoreboardHeld = held('scoreboard');
    out.swivelX = (held('lookRight') ? 1 : 0) - (held('lookLeft') ? 1 : 0);
    mUp = k('ArrowUp') || k('KeyW'); mDown = k('ArrowDown') || k('KeyS');
    mLeft = k('ArrowLeft') || k('KeyA'); mRight = k('ArrowRight') || k('KeyD');
    mAccept = k('Enter') || k('Space'); mBack = k('Escape');

    // ---- touch: the stick drives (pushed anywhere but back: forward; pulled back: reverse) and steers; in the air it
    // pitches and turns like a pad's stick, and Drift held there is free air roll ----
    const t = this.touch;
    const tap = (k: keyof typeof t.taps): boolean => { const on = t.taps[k] > 0; t.taps[k] = 0; return on; };
    if (t.x !== 0 || t.y !== 0 || t.jump || t.boost || t.drift) {
      this.usingPad = false;
      this.usingTouch = true;
      const mag = Math.min(1, Math.hypot(t.x, t.y));
      throttle = mag < 0.12 ? kThrottle : t.y > 0.5 ? -Math.min(1, (t.y - 0.2) / 0.6) : Math.min(1, mag * 1.3);
      steer = sens(t.x, s.controls.steeringSensitivity);
      pitch = sens(s.controls.invertPitch ? -t.y : t.y, s.controls.aerialSensitivity);
      yaw = sens(t.x, s.controls.aerialSensitivity);
      roll = kRoll;
      if (t.drift && inAir) { roll = yaw; yaw = 0; }
      rawX = t.x;
      rawY = t.y;
      c.jump = c.jump || t.jump;
      c.boost = c.boost || t.boost;
      c.handbrake = c.handbrake || (t.drift && !inAir);
      skip = c.jump;
    }
    if (t.scoreboard) out.scoreboardHeld = true;
    if (tap('ballCam')) ballCam = true;
    if (tap('skip')) skip = true;
    if (tap('reset')) reset = true;
    { const f = t.taps.fp; t.taps.fp = 0; if (f && !fp) fp = f; }

    // ---- gamepad ----
    const p = this.pad();
    if (!p) this.swallowPad = false;
    if (p) {
      const b = (i: number): boolean => !!p.buttons[i]?.pressed;
      const v = (i: number): number => p.buttons[i]?.value ?? 0;
      const ax = (i: number): number => p.axes[i] ?? 0;
      // rebinding on the pad: the first button pressed that was not already down when listening began
      if (this.capture?.device === 'pad') {
        const cap = this.capture;
        for (const i of [...cap.padHeld]) if (!b(i)) cap.padHeld.delete(i);
        for (let i = 0; i < p.buttons.length; i++) {
          if (b(i) && !cap.padHeld.has(i)) { this.finish(PAD_RESERVED.has(i) ? null : i); break; }
        }
      }
      if (this.swallowPad) {
        if (p.buttons.some((x) => x.pressed)) { this.usingPad = true; return this.idle(out); }
        this.swallowPad = false;
      }
      const pv = (a: BindAction): number => Math.max(0, ...B.pad[a].map((i) => (i === 6 || i === 7 ? (v(i) > 0.1 ? v(i) : 0) : b(i) ? 1 : 0)));
      const ph = (a: BindAction): boolean => pv(a) > 0.1;
      const active = p.buttons.some((x) => x.pressed) || Math.abs(ax(0)) > 0.3 || Math.abs(ax(1)) > 0.3 || Math.abs(ax(2)) > 0.3 || Math.abs(ax(3)) > 0.3;
      if (active) { this.usingPad = true; this.usingTouch = false; }
      if (this.usingPad) {
        // which stick drives and which looks (Settings, Controls, Controller)
        const drive = s.controls.swapSticks ? 2 : 0, look = s.controls.swapSticks ? 0 : 2;
        const lx = dz(ax(drive), s.controls.deadzone);
        const ly = dz(ax(drive + 1), s.controls.deadzone);
        throttle = pv('forward') - pv('reverse');
        rawX = lx;
        rawY = ly;
        steer = sens(lx, s.controls.steeringSensitivity);
        pitch = sens(s.controls.invertPitch ? -ly : ly, s.controls.aerialSensitivity);
        yaw = sens(lx, s.controls.aerialSensitivity);
        roll = (ph('airRollRight') ? 1 : 0) - (ph('airRollLeft') ? 1 : 0);
        if (ph('airRoll') && inAir) {
          // free air roll (L2 by default, which is reverse on the ground)
          roll = yaw;
          yaw = 0;
        }
        c.jump = ph('jump');
        c.boost = ph('boost');
        c.handbrake = ph('powerslide');
        ballCam = ph('ballCam');
        out.rearView = ph('rearView');
        out.swivelX = dz(ax(look), s.controls.deadzone);
        out.swivelY = dz(ax(look + 1), s.controls.deadzone);
        reset = ph('reset');
        if (!fp) fp = ph('fpFront') ? 1 : ph('fpCar') ? 2 : ph('fpPop') ? 4 : ph('fpShot') ? 5 : 0;
        if (!qc) qc = ph('qc1') ? 1 : ph('qc2') ? 2 : ph('qc3') ? 3 : ph('qc4') ? 4 : 0;
        chat = chat || ph('chat');
        if (!kick) kick = ph('block') ? 5 : ph('kickUp') ? 1 : ph('kickDown') ? 2 : ph('kickLeft') ? 3 : ph('kickRight') ? 4 : 0;
        pause = b(9);
        skip = c.jump;
        out.scoreboardHeld = out.scoreboardHeld || ph('scoreboard'); // the key still works with a pad in hand
        mUp = b(12) || ax(1) < -0.5; mDown = b(13) || ax(1) > 0.5;
        mLeft = b(14) || ax(0) < -0.5; mRight = b(15) || ax(0) > 0.5;
        mAccept = b(0); mBack = b(1) || b(9);
      }
    }
    c.throttle = throttle;
    c.steer = steer;
    c.pitch = pitch;
    c.yaw = yaw;
    c.roll = roll;
    out.dodgeX = rawX;
    out.dodgeY = rawY;
    out.usingPad = this.usingPad;

    if (this.capture) return this.idle(out);
    if (!kick || (!KICKS && kick !== 5)) this.kickLatch = false;
    else if (this.kicksLive) this.kickLatch = true;
    if (this.kickLatch) { fp = 0; qc = 0; reset = false; }
    if (!KICKS && kick !== 5) kick = 0; // (5: the block)
    c.kick = this.kicksLive ? kick : 0;

    // ---- scripted input for tests ----
    if (this.script) {
      const sc = this.script(tick);
      Object.assign(c, { throttle: 0, steer: 0, pitch: 0, yaw: 0, roll: 0, jump: false, boost: false, handbrake: false, kick: 0 });
      for (const key of ['throttle', 'steer', 'pitch', 'yaw', 'roll', 'jump', 'boost', 'handbrake', 'kick'] as const) {
        if (sc[key] !== undefined) (c as Record<string, number | boolean>)[key] = sc[key] as number | boolean;
      }
      ballCam = !!sc.ballCam;
      out.swivelX = sc.swivelX ?? 0;
      out.swivelY = sc.swivelY ?? 0;
      out.rearView = !!sc.rearView;
      out.dodgeX = c.yaw + c.roll;
      out.dodgeY = c.pitch;
      reset = pause = skip = false;
      fp = 0;
      qc = 0;
      chat = false;
    }

    out.ballCamHeld = ballCam;
    out.ballCamPressed = ballCam && !this.prev.ballCam;
    out.resetPressed = reset && !this.prev.reset;
    out.freeplayAction = fp !== this.prevFp ? fp : 0;
    this.prevFp = fp;
    out.quickChat = qc !== this.prevQc ? qc : 0;
    this.prevQc = qc;
    out.chatPressed = chat && !this.prevChat;
    this.prevChat = chat;
    if (out.quickChat) this.qcLatched = out.quickChat;
    if (out.chatPressed) this.chatLatched = true;
    out.pausePressed = pause && !this.prev.pause;
    out.skipPressed = skip && !this.prev.skip;
    out.menu = {
      up: mUp && !this.prev.up, down: mDown && !this.prev.down, left: mLeft && !this.prev.left, right: mRight && !this.prev.right,
      accept: mAccept && !this.prev.accept, back: mBack && !this.prev.back,
    };
    this.prev = { ballCam, reset, pause, skip, up: mUp, down: mDown, left: mLeft, right: mRight, accept: mAccept, back: mBack };
    return out;
  }
}
