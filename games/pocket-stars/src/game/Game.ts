import type { Level, Plan, Tune } from "../core/ai";
import { planShot } from "../core/ai";
import { bringBack, canMove, canPlace, clampPlacement, finishShot, inTarget, type Match } from "../core/match";
import { STEP, anyMoving, shotGuide, simulate, squirt, strokeTime, cloneBalls, step, strike, traceShot, type Ball, type SimEvent } from "../core/physics";
import { groupOf, judge, legalTargets, onBlack, solo, summarize, type Outcome, type RulesState, type Seat } from "../core/rules";
import { H, POCKETS, R, W, type Vec } from "../core/table";
import { sfxClack, sfxCue, sfxCushion, sfxPocket, sfxTap, sfxTray, unlockAudio } from "../ui/audio";
import { buzzPot, buzzStrike } from "../ui/haptics";
import { BallArt, RAIL, makeView, toScreen, type Cloth, type CueLook, type Guide, type Room, type View } from "./render";
import type { CameraMode, CameraShot } from "./three/camera";
import { DROP_TIME, Table3D, type Scene3DState } from "./three/table3d";
import { TRAY_GAP, rollTime } from "./three/returnRail";
import { FrameWatch, renderScale, type Graphics } from "./quality";
import { previewPaths, type PreviewPath } from "../core/preview";

/**
 * Runs a match on the table (drawn in 3D by three/table3d.ts): aiming, the shot itself, the computer's turns.
 * The HUD around it (players, power, spin) is plain HTML owned by the app; this class reports to
 * it through the hooks below and takes the player's input from it.
 */

/** Seconds the computer takes to slide its ball in hand into place. */
const CPU_PLACE = 0.45;

export interface Seats {
  names: [string, string];
  /** Which seats the computer plays, and how well. */
  cpu: [Level | Tune | null, Level | Tune | null];
}

export interface GameHooks {
  /** Something changed that the HUD shows (turn, groups, balls left, phase). */
  update(): void;
  /** A message for the players, e.g. "Scratch! Ball in hand for Nova". */
  say(text: string): void;
  /** A shot has been played and judged (the match is in its new state). */
  shotDone(out: Outcome): void;
}

/** How far back the cue is drawn at full power (cm). */
const PULL_CM = 26;
/** One practice stroke of the computer's cue (s). */
const CPU_FEATHER = 0.5;
/** How far (radians) the computer's cue wavers off its line as it sights along it: about a degree. */
const CPU_SIGHT = 0.016;
export type Phase = "idle" | "aim" | "stroke" | "shooting" | "cpu" | "over" | "replay";

const TAU = Math.PI * 2;
const wrap = (a: number) => ((a % TAU) + TAU) % TAU;
const ease = (t: number) => (t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2);
const shortest = (from: number, to: number) => {
  let d = wrap(to - from);
  if (d > Math.PI) d -= TAU;
  return d;
};

interface Drop { ball: Ball; pocket: Vec; t: number }

/** The last `len` cm of a path. */
function tail(points: Vec[], len: number): Vec[] {
  let i = points.length - 1, d = 0;
  while (i > 0 && d < len) { d += Math.hypot(points[i].x - points[i - 1].x, points[i].y - points[i - 1].y); i--; }
  return points.slice(i);
}

/** The table at a moment: what taking a shot (or a move) back returns to. */
interface Snapshot { balls: Ball[]; rules: RulesState; shots: number; aim: number; spin: { x: number; y: number } }

export class Game {
  private readonly table3d = new Table3D();
  readonly canvas = this.table3d.renderer.domElement;
  private view!: View;
  private inset = { top: 70, right: 56, bottom: 12, left: 76 };

  match!: Match;
  seats: Seats = { names: ["Player 1", "Player 2"], cpu: [null, null] };
  phase: Phase = "idle";
  aim = 0;
  /** 0–1 while the power control is held. */
  power = 0;
  spin = { x: 0, y: 0 };
  /** The pocket called for the black. */
  called: number | null = null;
  /** The cut trainer: the one pocket the ball's to go in, lit while aiming. */
  fixedPocket: number | null = null;
  /** Whether the player picked the pocket for the black (rather than the guess from the aim). */
  calledByHand = false;
  guideLong = true;
  /** Only the line to the ball: not where the balls go after (a harder game). */
  guideBasic = false;
  /** The camera: straight down over the table, or a player's eye behind the cue ball. */
  /** Behind the main menu: the camera circling the table (see Table3D.circling). */
  get circling(): boolean { return this.table3d.circling; }
  set circling(on: boolean) {
    if (on === this.table3d.circling) return;
    this.table3d.circling = on;
    this.table3d.gate.invalidate();
  }

  /** Reduced motion (see Table3D.calm). */
  get calm(): boolean { return this.table3d.calm; }
  set calm(on: boolean) { this.table3d.calm = on; }
  get cameraMode(): CameraMode { return this.table3d.cameraMode; }
  set cameraMode(m: CameraMode) { this.table3d.cameraMode = m; }

  /** Set while the pause menu is over the game: time stands still. */
  paused = false;

  /** Shows the cue and guide (off on the menu's demo table). */
  interactive = false;

  private arts = new Map<number, BallArt>();
  private drops: Drop[] = [];
  /** The cue on its way forward to the ball: how far back it started (cm) and the shot's power. */
  private stroke: { t: number; dur: number; from: number; power: number; angle: number } | null = null;
  /** The cue after the strike: where the ball was, how far it carries through, since when (`time`); `back`: the ball turned back towards it. */
  /** The shot's first contact has been seen (for its flash). */
  private flashed = true;
  private follow: { at: Vec; angle: number; spin: { x: number; y: number }; t0: number; through: number; back: number | null } | null = null;
  /** The last shot played: which way, how hard, with what spin (handy for checking a shot went where it was aimed). */
  lastShot: { aim: number; power: number; spin: { x: number; y: number } } | null = null;
  /** Potted balls on their way down the return rail and lined up in it, in the order they went in. */
  private tray: { n: number; t: number }[] = [];
  /** The balls potted by the shot being played (or the last one), in the order they went in: the HUD shows them. */
  potted: number[] = [];
  /** Where each ball just potted went in (the pocket, on the table), until the HUD flies it up from there. */
  readonly potFrom = new Map<number, Vec>();
  /** Who played the last shot. */
  shooter: Seat = 0;
  /** How far each ball potted by the last shot rolled to its pocket (cm), by number. */
  potDistance = new Map<number, number>();
  private before: Ball[] = [];
  /** The table before each shot of this game, newest last (for taking shots back in practice). */
  private history: Snapshot[] = [];
  private events: SimEvent[] = [];
  /** The last shot as it was struck, to show again (the physics plays it out the same way every time). */
  private replaySrc: { balls: Ball[]; aim: number; power: number; spin: { x: number; y: number } } | null = null;
  /** While a replay runs: the real table, put back when it's over. */
  private replaying: { live: Ball[]; rot: Map<number, number[]>; aim: number; spin: { x: number; y: number }; endIn: number; pots: Map<number, number> } | null = null;
  private seen = 0;
  private acc = 0;
  private last = performance.now();
  private time = 0;
  private placing: { ok: boolean; lastOk: Vec } | null = null;
  /**
   * Free table (practice): dragging a ball moves it, any ball, rather than aiming. `moving` is
   * the ball being dragged: where it was, the last free spot it passed, and the table before.
   */
  arranging = false;
  /** A replay's trails: where each ball has rolled so far (table cm, a point every centimetre or so). */
  private trails = new Map<number, Vec[]>();
  /** The balls whose whole path is drawn: the cue ball and those the shot pots (the rest, a short tail). */
  private trailFull = new Set<number>();
  /** How fast the game runs (watching the computer: 2 for double speed). */
  pace = 1;
  /** A highlight playing: what to do when it's over. */
  private showcaseDone: (() => void) | null = null;
  private moving: { n: number; from: Vec; ok: boolean; lastOk: Vec; snap: Snapshot } | null = null;
  private dragAim: { lastAngle: number; downX: number; downY: number; lastX: number; moved: boolean } | null = null;
  /** Where and which way the last shot was played, for the player's camera to watch it from. */
  private shotFrom: { at: Vec; angle: number } | null = null;
  private cpuAnim: { plan: Plan; t: number; fromAim: number; fromPlace: Vec | null; strokes: number; settle: number } | null = null;
  private cpuJob = 0;
  /** Asking the computer for a hint (practice and challenges): the job, and the cue turning to its line. */
  private hintJob = 0;
  private hintAnim: { from: number; to: number; t: number; place: Vec | null; fromPlace: Vec } | null = null;
  /** The power the hint suggests (0–1), shown on the power bar; null with no hint showing. */
  hintPower: number | null = null;
  /** Practice: draw where the shot will really send the cue ball and the first ball it hits. */
  preview = false;
  /** The preview worked out last: for what (aim, power, spin, table), when, and the paths. */
  private previewKey = "";
  private previewAt = -1;
  private previewCache: PreviewPath[] | null = null;
  /** The power the preview plays the shot at before the power's pulled: the last shot's. */
  private previewPower = 0.45;
  /**
   * A shot that wins the game: when (seconds into it) the deciding ball drops, so time can slow
   * round that moment. Found as the cue strikes, by playing the shot ahead on a copy of the table.
   */
  private slow: { at: number } | null = null;
  /** Seconds into the shot so far, and how fast the shot is running now (1: full speed). */
  private simT = 0;
  private timeScale = 1;
  /** Waiting for a hint. */
  hinting = false;
  private worker: Worker | null = null;
  private charging = false;
  private chargeT = 0;
  private settleTimer = 0;
  /** The balls have stopped and the shot is waiting to be judged. */
  private settlePending = false;
  private _graphics: Graphics = "sharp";
  /** Lowered by the safety net when the device can't keep up. */
  private scaleCap = Infinity;
  private readonly watch = new FrameWatch();

  constructor(private readonly hooks: GameHooks) {
    this.canvas.className = "table-canvas";
    try {
      this.worker = new Worker(new URL("../core/ai.worker.ts", import.meta.url), { type: "module" });
      this.worker.onmessage = (e: MessageEvent<{ id: number; plan: Plan }>) => {
        if (e.data.id === this.cpuJob) this.startCpuShot(e.data.plan);
        else if (e.data.id === -this.hintJob) this.showHint(e.data.plan);
      };
    } catch {
      this.worker = null;
    }
    this.bindInput();
    window.addEventListener("resize", () => this.resize());
    // nor one let go in another window
    window.addEventListener("blur", () => this.cancelCharge());
    requestAnimationFrame(t => this.frame(t));
  }

  // ————— Setup —————

  /** Where the table stands. */
  setRoom(room: Room): void {
    this.table3d.setRoom(room);
  }

  setLook(cloth: Cloth, cue: CueLook): void {
    this.table3d.setCloth(cloth);
    this.table3d.setCue(cue);
  }

  setInset(inset: { top: number; right: number; bottom: number; left: number }): void {
    this.inset = inset;
    this.resize();
  }

  /** Start playing a match (new, or a saved one). */
  start(match: Match, seats: Seats, interactive = true): void {
    this.match = match;
    this.seats = seats;
    this.interactive = interactive;
    this.drops = [];
    this.potted = [];
    this.potFrom.clear();
    this.history = [];
    this.replaySrc = null;
    this.replaying = null;
    this.showcaseDone = null;
    this.shotFrom = null;
    this.stroke = null;
    // a saved match comes back with its potted balls already in the rail
    this.tray = match.balls.filter(b => b.pocket !== null && b.n !== 0).map(b => ({ n: b.n, t: 99 }));
    this.arts.clear();
    for (const b of match.balls) this.arts.set(b.n, new BallArt(b.n));
    this.table3d.setBalls(match.balls);
    this.spin = { x: 0, y: 0 };
    this.power = 0;
    this.called = null;
    this.calledByHand = false;
    this.cpuAnim = null;
    this.cpuJob++;
    clearTimeout(this.settleTimer);
    this.settlePending = false;
    this.charging = false;
    this.placing = null;
    this.moving = null;
    this.arranging = false;
    this.dragAim = null;
    this.pointAtRack();
    this.resize();
    // a fresh rack is racked before your eyes
    if (interactive && match.shots === 0) this.table3d.rackIn(match.balls);
    else this.table3d.stopRack();
    if (!interactive) this.phase = "idle";
    else this.nextTurn();
  }

  /** Stop everything (back to the menu). */
  stop(): void {
    this.cpuJob++;
    this.cpuAnim = null;
    this.interactive = false;
    this.phase = "idle";
    clearTimeout(this.settleTimer);
    this.settlePending = false;
    this.charging = false;
  }

  /**
   * Play the shot in progress to its end at once and judge it (the cue coming through, the balls
   * rolling, the wait before the next turn), silently. Leaving mid-shot then saves where the balls
   * really stop, so quitting can't take a shot back.
   */
  finishNow(): void {
    if (!this.match || !this.interactive) return;
    if (this.replaying) this.endReplay();
    if (this.phase === "stroke" && this.stroke) this.hit(this.stroke.power, this.stroke.angle);
    if (this.phase === "shooting") {
      const balls = this.match.balls;
      for (let i = 0; i < 120000 && anyMoving(balls); i++) step(balls, STEP, this.events);
      for (; this.seen < this.events.length; this.seen++) {
        const e = this.events[this.seen];
        if (e.kind !== "pocket") continue;
        if (e.ball !== 0 && !this.tray.some(x => x.n === e.ball)) this.tray.push({ n: e.ball, t: 99 });
        this.potted.push(e.ball);
        const from = this.before.find(b => b.n === e.ball), pk = POCKETS[e.pocket];
        if (from) this.potDistance.set(e.ball, Math.hypot(from.p.x - pk.x, from.p.y - pk.y));
      }
      this.phase = "idle";
      this.settlePending = true;
    }
    if (this.settlePending) {
      clearTimeout(this.settleTimer);
      this.settle();
    }
  }

  /** What happened in the last shot (hits, cushions, pots), in order. */
  get shotEvents(): readonly SimEvent[] {
    return this.events;
  }

  /** The table as it is now, to come back to. */
  private snapshot(aim = this.aim): Snapshot {
    return { balls: cloneBalls(this.match.balls), rules: { ...this.match.rules }, shots: this.match.shots, aim, spin: { ...this.spin } };
  }

  private remember(s: Snapshot): void {
    this.history.push(s);
    if (this.history.length > 50) this.history.shift();
  }

  /** Can the balls be moved by hand now (practice, between shots)? */
  get canArrange(): boolean {
    return !!this.match && this.match.rules.game === "practice" && this.phase === "aim" && this.interactive;
  }

  /** Free table on or off: while on, a ball dragged goes where it's put. */
  setArranging(on: boolean): boolean {
    if (on && !this.canArrange) return false;
    this.endDrag();
    this.arranging = on;
    if (on) {
      this.cancelCharge();
      this.power = 0;
      this.hintPower = null;
      this.dropHint();
    }
    this.hooks.update();
    return true;
  }

  /** Free table: a potted ball back on the table (on the foot spot, or as near it as there's room). */
  returnBall(n: number): boolean {
    if (!this.arranging || !this.canArrange) return false;
    const snap = this.snapshot();
    if (!bringBack(this.match, n)) return false;
    this.remember(snap);
    this.tray = this.tray.filter(x => x.n !== n);
    this.autoCall();
    this.hooks.update();
    return true;
  }

  /** Is there a shot to take back (and is it a moment when one can be)? */
  /** The preview for the shot as it's set now (worked out again at most ten times a second). */
  private previewNow(): PreviewPath[] | null {
    const power = this.power > 0.02 ? this.power : this.previewPower;
    const c = this.cueBall.p;
    const key = `${this.aim.toFixed(4)}|${power.toFixed(3)}|${this.spin.x.toFixed(2)},${this.spin.y.toFixed(2)}|${c.x.toFixed(1)},${c.y.toFixed(1)}|${this.match.shots}`;
    if (key !== this.previewKey && (this.time - this.previewAt > 0.1 || this.previewAt > this.time)) {
      this.previewKey = key;
      this.previewAt = this.time;
      this.previewCache = previewPaths(this.match.balls, this.aim, power, this.spin.x, this.spin.y);
    }
    return this.previewCache;
  }

  get canUndo(): boolean {
    return this.history.length > 0 && this.phase === "aim" && this.interactive;
  }

  /** Put the table back as it was before the last shot. */
  undo(): boolean {
    if (!this.canUndo) return false;
    const h = this.history.pop()!;
    this.replaySrc = null;
    this.match.balls = cloneBalls(h.balls);
    this.match.rules = { ...h.rules };
    this.match.shots = h.shots;
    this.table3d.setBalls(this.match.balls);
    this.drops = [];
    this.potted = [];
    // the rail keeps the balls still down, in the order they went
    this.tray = this.tray.filter(x => this.match.balls.find(b => b.n === x.n)?.pocket !== null).map(x => ({ n: x.n, t: Math.max(x.t, 99) }));
    this.cancelCharge();
    this.power = 0;
    this.placing = null;
    this.moving = null;
    this.dragAim = null;
    this.aim = h.aim;
    this.spin = { ...h.spin };
    this.hintPower = null;
    this.dropHint();
    this.phase = "aim";
    this.hooks.update();
    return true;
  }

  /** Ask the computer for the best shot from here; the cue turns to it and the power bar marks how hard. */
  hint(): boolean {
    if (this.phase !== "aim" || !this.humanTurn || !this.interactive || this.hinting || this.placing) return false;
    const job = ++this.hintJob;
    this.hinting = true;
    if (this.worker) {
      this.worker.postMessage({ id: -job, rules: this.match.rules, balls: cloneBalls(this.match.balls), level: "hard", exact: true });
    } else {
      window.setTimeout(() => job === this.hintJob && this.showHint(planShot(this.match.rules, this.match.balls, "hard", Math.random, true)), 30);
    }
    this.hooks.update();
    return true;
  }

  private showHint(plan: Plan): void {
    this.hinting = false;
    if (this.phase !== "aim" || !this.humanTurn) { this.hooks.update(); return; }
    this.hintAnim = { from: this.aim, to: plan.angle, t: 0, place: plan.place, fromPlace: { ...this.cueBall.p } };
    this.spin = { x: plan.spinX, y: plan.spinY };
    this.hintPower = plan.power;
    if (plan.called !== null) { this.called = plan.called; this.calledByHand = true; }
    this.hooks.update();
  }

  /** Forget the hint (the player has taken over). */
  private dropHint(): void {
    this.hintAnim = null;
    if (this.hinting) { this.hinting = false; this.hintJob++; }
  }

  /** Is there a shot to watch again, and is now a moment to? */
  get canReplay(): boolean {
    return !!this.replaySrc && this.phase === "aim" && this.humanTurn && this.interactive && !this.placing && this.match.rules.winner === null;
  }

  get replayOn(): boolean {
    return this.replaying !== null;
  }

  /** Play the last shot again, as it went (the table goes back to how it is now afterwards). */
  replay(): boolean {
    if (!this.canReplay) return false;
    const src = this.replaySrc!;
    this.cancelCharge();
    this.power = 0;
    this.dragAim = null;
    this.replaying = {
      live: this.match.balls, aim: this.aim, spin: { ...this.spin }, endIn: -1,
      rot: new Map([...this.arts].map(([n, a]) => [n, [...a.rot]])), pots: new Map(),
    };
    this.match.balls = cloneBalls(src.balls);
    this.table3d.setBalls(this.match.balls);
    this.trails = new Map(this.match.balls.filter(b => b.pocket === null).map(b => [b.n, [{ ...b.p }]]));
    // (the physics plays it the same way every time, so which balls go down is known already)
    const ahead = cloneBalls(src.balls);
    strike(ahead[0], src.aim, src.power, src.spin.x, src.spin.y);
    simulate(ahead);
    this.trailFull = new Set([0, ...ahead.filter(b => b.pocket !== null && b.n !== 0).map(b => b.n)]);
    for (const b of ahead) if (b.pocket !== null) this.replaying.pots.set(b.n, b.pocket);
    this.drops = [];
    this.events = [];
    this.seen = 0;
    this.acc = 0;
    this.aim = src.aim;
    this.spin = { ...src.spin };
    this.shotFrom = { at: { ...this.cueBall.p }, angle: src.aim };
    strike(this.cueBall, src.aim, src.power, src.spin.x, src.spin.y);
    sfxCue(src.power);
    this.phase = "replay";
    this.hooks.update();
    return true;
  }

  /** The last shot as it was struck (the table, and the stroke), or null before the first. */
  get lastStrike(): { balls: Ball[]; aim: number; power: number; spin: { x: number; y: number } } | null {
    const r = this.replaySrc;
    return r ? { balls: cloneBalls(r.balls), aim: r.aim, power: r.power, spin: { ...r.spin } } : null;
  }

  /**
   * Show a shot kept from before (a highlight) on the table behind the menus: the balls as they
   * were, struck the same way; `done` once they've stopped and had a moment.
   */
  showcase(balls: Ball[], aim: number, power: number, spin: { x: number; y: number }, rules: RulesState, done: () => void): void {
    this.start({ balls: cloneBalls(balls), rules, shots: 0 }, { names: ["", ""], cpu: [null, null] }, false);
    this.replaySrc = { balls: cloneBalls(balls), aim, power, spin: { ...spin } };
    this.showcaseDone = done;
    this.phase = "aim";
    this.interactive = true;
    const ok = this.replay();
    this.interactive = false;
    if (!ok) { this.phase = "idle"; this.showcaseDone = null; done(); }
  }

  /** Stop a showcase now (the balls go back to how the shot started). */
  endShowcase(): void {
    if (this.showcaseDone) this.endReplay();
  }

  /** Back to the table as it really is. */
  endReplay(): void {
    const r = this.replaying;
    if (!r) return;
    this.replaying = null;
    this.trails.clear();
    this.match.balls = r.live;
    this.table3d.setBalls(this.match.balls);
    for (const [n, rot] of r.rot) { const a = this.arts.get(n); if (a) a.rot = rot; }
    this.drops = [];
    this.events = [];
    this.seen = 0;
    this.aim = r.aim;
    this.spin = r.spin;
    this.shotFrom = null;
    this.phase = this.interactive ? "aim" : "idle";
    const done = this.showcaseDone;
    this.showcaseDone = null;
    if (done) { this.hooks.update(); done(); return; }
    this.hooks.update();
  }

  get turn(): Seat {
    return this.match.rules.turn;
  }

  get humanTurn(): boolean {
    return this.seats.cpu[this.turn] === null;
  }

  get cueBall(): Ball {
    return this.match.balls[0];
  }

  /** Is the player to shoot on the black? */
  get onBlack(): boolean {
    return onBlack(this.match.rules, this.match.balls);
  }

  /**
   * If the cue isn't pointing at a ball the player may hit, point it at the nearest one that can
   * be hit straight on (or failing that, the nearest one).
   */
  private aimAtTarget(): void {
    const balls = this.match.balls;
    const legal = legalTargets(this.match.rules, balls);
    const cue = this.cueBall.p;
    const now = traceShot(balls, cue, this.aim).hit;
    if (now && legal.includes(now.n)) return;
    const options = balls
      .filter(b => b.pocket === null && legal.includes(b.n))
      .map(b => ({ b, d: Math.hypot(b.p.x - cue.x, b.p.y - cue.y), a: Math.atan2(b.p.y - cue.y, b.p.x - cue.x) }))
      .sort((a, b) => a.d - b.d);
    const clear = options.find(o => traceShot(balls, cue, o.a).hit?.n === o.b.n) ?? options[0];
    if (clear) this.aim = wrap(clear.a);
  }

  private pointAtRack(): void {
    const head = this.match.balls.filter(b => b.n !== 0 && b.pocket === null).sort((a, b) => a.p.x - b.p.x)[0];
    if (head) this.aim = Math.atan2(head.p.y - this.cueBall.p.y, head.p.x - this.cueBall.p.x);
  }

  /** How sharp to draw (see `quality.ts`); setting it redraws at the new size. */
  get graphics(): Graphics {
    return this._graphics;
  }

  set graphics(g: Graphics) {
    if (g === this._graphics) return;
    this._graphics = g;
    this.scaleCap = Infinity;
    this.resize();
  }

  /** Pixels per css pixel the table is drawn with right now. */
  get pixelScale(): number {
    return this.view.dpr;
  }

  private resize(): void {
    const w = this.canvas.clientWidth || window.innerWidth;
    const h = this.canvas.clientHeight || window.innerHeight;
    const dpr = renderScale(window.devicePixelRatio || 1, w, h, this._graphics, this.scaleCap);
    this.watch.hush(performance.now());
    this.view = makeView(w, h, this.inset, dpr);
    this.table3d.setView(this.view, w, h);
  }

  /** A point on the table in css pixels (also handy for automated tests). */
  screenOf(p: Vec): Vec {
    return toScreen(this.view, p);
  }

  /** A point on the cloth where the camera shows it now, in css pixels (the player's camera too). */
  seenAt(p: Vec): Vec {
    return this.table3d.project(p);
  }

  /** Where the table sits on screen (css px), for laying out the HUD around it. */
  tableBox(): { x: number; y: number; w: number; h: number; upright: boolean } {
    const a = toScreen(this.view, { x: -RAIL, y: -RAIL });
    const b = toScreen(this.view, { x: W + RAIL, y: H + RAIL });
    return { x: Math.min(a.x, b.x), y: Math.min(a.y, b.y), w: Math.abs(b.x - a.x), h: Math.abs(b.y - a.y), upright: this.view.upright };
  }

  // ————— Turns —————

  /**
   * The turn is lost without a shot (the shot clock ran out): the rules have their say, and the
   * table goes to whoever is next.
   */
  forfeitTurn(out: Outcome): void {
    if (this.phase !== "aim" || !this.humanTurn) return;
    this.cancelCharge();
    this.dragAim = null;
    this.placing = null;
    this.match.rules = out.state;
    if (out.message) this.hooks.say(out.message);
    this.nextTurn();
    this.hooks.update();
  }

  private nextTurn(): void {
    if (this.match.rules.winner !== null) {
      this.phase = "over";
      this.hooks.update();
      return;
    }
    this.power = 0;
    this.spin = { x: 0, y: 0 };
    this.called = null;
    this.calledByHand = false;
    this.hintPower = null;
    this.dropHint();
    if (this.humanTurn) {
      this.phase = "aim";
      this.aimAtTarget();
      this.autoCall();
    } else this.cpuTurn();
    this.hooks.update();
  }

  /**
   * Take the shot the player has lined up: the cue drives forward from where it was pulled back
   * to, faster the harder the shot, and the ball goes when the tip meets it.
   */
  shoot(power: number): void {
    if (this.phase !== "aim" && this.phase !== "cpu") return;
    if (this.phase === "aim" && !this.humanTurn) return;
    if (this.placing || this.moving) return;
    this.arranging = false;
    if (this.onBlack && this.called === null) this.autoCall();
    unlockAudio();
    const from = Math.max(1.5, this.power * PULL_CM);
    // the line is fixed from here: nothing can turn it while the cue comes through
    this.dragAim = null;
    this.dropHint();
    if (this.hintPower !== null) { this.hintPower = null; }
    this.stroke = { t: 0, dur: strokeTime(power, from), from, power, angle: this.aim };
    this.phase = "stroke";
    this.hooks.update();
  }

  /** The tip meets the cue ball. */
  private hit(power: number, angle: number): void {
    this.stroke = null;
    this.aim = angle;
    this.lastShot = { aim: angle, power, spin: { ...this.spin } };
    sfxCue(power);
    if (this.humanTurn) buzzStrike(power);
    this.before = cloneBalls(this.match.balls);
    this.potDistance = new Map();
    this.shooter = this.turn;
    this.replaySrc = { balls: cloneBalls(this.match.balls), aim: angle, power, spin: { ...this.spin } };
    this.remember(this.snapshot(angle));
    this.potted = [];
    this.potFrom.clear();
    this.events = [];
    this.seen = 0;
    this.acc = 0;
    this.shotFrom = { at: { ...this.cueBall.p }, angle: this.aim };
    if (this.humanTurn) this.previewPower = power;
    this.table3d.stopRack();
    if (this.interactive) this.table3d.puff(this.cueBall.p, this.aim, power, this.spin);
    this.flashed = false;
    strike(this.cueBall, this.aim, power, this.spin.x, this.spin.y);
    // the cue carries on through where the ball was: further on a firm shot, and on a draw shot
    // (a player pushes through low), then is held a moment and taken away
    this.follow = {
      at: { ...this.shotFrom.at }, angle, spin: { ...this.spin }, t0: this.time,
      through: Math.min(22, 5 + 14 * power + (this.spin.y < -0.2 ? 4 : 0)), back: null,
    };
    this.simT = 0;
    const at = this.interactive ? this.winningMoment() : null;
    this.slow = at === null ? null : { at };
    this.power = 0;
    this.phase = "shooting";
    this.hooks.update();
  }

  /**
   * If the shot just struck wins the game, when its last ball drops (seconds in). The physics is
   * deterministic, so the copy plays out exactly as the shot itself will.
   */
  private winningMoment(): number | null {
    const balls = cloneBalls(this.match.balls);
    const events: SimEvent[] = [];
    let last = -1;
    for (let n = 0; n < 60000 && anyMoving(balls); n++) {
      const k = events.length;
      step(balls, STEP, events);
      for (let i = k; i < events.length; i++) {
        const e = events[i];
        if (e.kind === "pocket" && e.ball !== 0) last = n;
      }
    }
    if (last < 0) return null;
    const out = judge(this.match.rules, this.before, summarize(events), this.called, this.seats.names);
    const won = solo(this.match.rules) ? out.state.winner === 0 : out.state.winner === this.turn;
    return won ? (last + 1) * STEP : null;
  }

  /** How fast the shot runs this far into it: slowing into the winning ball's drop and back out. */
  private speedAt(t: number): number {
    if (!this.slow) return 1;
    const d = t - this.slow.at, low = 0.28;
    const mix = (a: number, b: number, k: number) => a + (b - a) * Math.max(0, Math.min(1, k));
    if (d < -1.0 || d > 0.6) return 1;
    if (d < -0.65) return mix(1, low, (d + 1.0) / 0.35);
    if (d < 0.3) return low;
    return mix(low, 1, (d - 0.3) / 0.3);
  }

  /** The winning ball is on its way: the shot is running slow. */
  get slowing(): boolean {
    return this.phase === "shooting" && this.timeScale < 0.95;
  }

  private settle(): void {
    this.settlePending = false;
    const down = new Set(this.match.balls.filter(b => b.pocket !== null && b.n !== 0).map(b => b.n));
    const out = finishShot(this.match, this.before, this.events, this.called, this.seats.names);
    // straight pool's fourteen back on the table: racked before your eyes too
    const back = this.match.balls.filter(b => b.pocket === null && down.has(b.n));
    if (back.length >= 3 && this.interactive) this.table3d.rackIn(back);
    // (balls back on the table, re-racked in straight pool, leave the rail)
    this.tray = this.tray.filter(x => this.match.balls.find(b => b.n === x.n)?.pocket !== null);
    if (out.message) this.hooks.say(out.message);
    this.hooks.shotDone(out);
    this.nextTurn();
  }

  // ————— The computer —————

  private cpuTurn(): void {
    this.phase = "cpu";
    const job = ++this.cpuJob;
    const level = this.seats.cpu[this.turn]!;
    const started = performance.now();
    // Blaze doesn't stop to think
    const hasty = level === "wild" || (typeof level === "object" && !!level?.force);
    const go = (plan: Plan) => {
      if (job !== this.cpuJob) return;
      // Think for at least a moment, like a person would: longer over a hard one.
      const think = 650 + (plan.hard ?? 0) * (hasty ? 250 : 1100);
      const wait = Math.max(0, think - (performance.now() - started));
      window.setTimeout(() => this.whenRunning(() => job === this.cpuJob && this.startCpuShot(plan)), wait);
    };
    if (this.worker) {
      this.pendingGo = go;
      this.worker.postMessage({ id: job, rules: this.match.rules, balls: cloneBalls(this.match.balls), level });
    } else {
      window.setTimeout(() => go(planShot(this.match.rules, this.match.balls, level)), 30);
    }
  }

  private pendingGo: ((plan: Plan) => void) | null = null;

  /** Run `f` now, or once the game is unpaused. */
  private whenRunning(f: () => void): void {
    if (!this.paused) { f(); return; }
    const job = this.cpuJob;
    const wait = () => {
      if (job !== this.cpuJob) return; // the game was left or restarted meanwhile
      if (this.paused) requestAnimationFrame(wait);
      else f();
    };
    requestAnimationFrame(wait);
  }

  private startCpuShot(plan: Plan): void {
    // From the worker: route through the minimum thinking time first.
    if (this.pendingGo) {
      const go = this.pendingGo;
      this.pendingGo = null;
      go(plan);
      return;
    }
    if (this.phase !== "cpu") return;
    const level = this.seats.cpu[this.turn];
    const hasty = level === "wild" || (typeof level === "object" && !!level?.force);
    const hard = plan.hard ?? 0;
    // a practice stroke or two over a hard one, and a breath before letting go (and, unless the
    // motion's calmed, a waggle of the cue over most shots, sighting along the line)
    const strokes = hasty ? (this.calm ? 0 : 1) : plan.kind === "break" ? (this.calm ? 0 : 2) : hard > 0.65 ? 2 : hard > 0.35 ? 1 : this.calm ? 0 : 1;
    this.cpuAnim = { plan, t: 0, fromAim: this.aim, fromPlace: plan.place ? { ...this.cueBall.p } : null, strokes, settle: hasty ? 0 : hard * 0.35 };
    this.called = plan.called;
  }

  /** The computer's cue: slide the ball into place, swing round to the line, draw back, strike. */
  private animateCpu(dt: number): void {
    const a = this.cpuAnim;
    if (!a) return;
    a.t += dt;
    const place = a.fromPlace ? CPU_PLACE : 0;
    const turn = 0.75;
    const draw = 0.55;
    if (a.fromPlace && a.plan.place) {
      const k = ease(Math.min(1, a.t / place));
      this.cueBall.p = { x: a.fromPlace.x + (a.plan.place.x - a.fromPlace.x) * k, y: a.fromPlace.y + (a.plan.place.y - a.fromPlace.y) * k };
    }
    const tt = Math.max(0, a.t - place);
    this.aim = a.fromAim + shortest(a.fromAim, a.plan.angle) * ease(Math.min(1, tt / turn));
    this.spin = { x: a.plan.spinX, y: a.plan.spinY };
    // practice strokes: the cue eases back a little and forward again
    const feather = CPU_FEATHER * a.strokes;
    const fs = tt - turn - 0.15;
    if (fs > 0 && fs < feather) {
      this.power = Math.min(0.35, a.plan.power * 0.6 + 0.05) * Math.sin(Math.PI * ((fs / CPU_FEATHER) % 1)) ** 2;
      // sighting: the cue wavers off the line and back while it feathers, less and less
      if (!this.calm) this.aim = a.plan.angle + CPU_SIGHT * Math.sin((fs / feather) * Math.PI * 2 * a.strokes * 0.75) * (1 - fs / feather);
      return;
    }
    const pull = Math.max(0, tt - turn - 0.15 - feather);
    this.power = a.plan.power * ease(Math.min(1, pull / draw));
    if (pull >= draw + 0.12 + a.settle) {
      this.aim = a.plan.angle;
      if (a.plan.place) this.cueBall.p = { ...a.plan.place };
      this.cpuAnim = null;
      const power = a.plan.power;
      this.match.rules = { ...this.match.rules, ballInHand: "none" };
      this.shoot(power);
    }
  }

  // ————— Aiming helpers —————

  /** Pick a pocket for the black from where the guide says it'll go (until the player picks one). */
  autoCall(): void {
    if (!this.onBlack || this.calledByHand) return;
    const black = this.match.balls.find(b => b.n === 8)!;
    const t = traceShot(this.match.balls, this.cueBall.p, this.aim);
    let dir = { x: Math.cos(this.aim), y: Math.sin(this.aim) };
    if (t.hit?.n === 8) dir = { x: black.p.x - t.at.x, y: black.p.y - t.at.y };
    let best = 0, bestDot = -Infinity;
    for (const pk of POCKETS) {
      const to = { x: pk.mouth.x - black.p.x, y: pk.mouth.y - black.p.y };
      const dot = (to.x * dir.x + to.y * dir.y) / (Math.hypot(to.x, to.y) * Math.hypot(dir.x, dir.y) || 1);
      if (dot > bestDot) { bestDot = dot; best = pk.id; }
    }
    this.called = best;
  }

  callPocket(id: number): void {
    this.called = id;
    this.calledByHand = true;
  }

  turnAim(delta: number): void {
    if (this.phase !== "aim" || !this.humanTurn) return;
    this.hintAnim = null;
    this.aim = wrap(this.aim + delta);
    this.autoCall();
  }

  setSpin(x: number, y: number): void {
    const l = Math.hypot(x, y);
    const k = l > 1 ? 1 / l : 1;
    this.spin = { x: x * k, y: y * k };
  }

  // ————— Input on the table —————

  /** The table point under a screen point, for whichever camera is showing. */
  private pick(x: number, y: number): Vec | null {
    return this.table3d.pick(x, y);
  }

  private bindInput(): void {
    const c = this.canvas;
    c.addEventListener("pointerdown", e => {
      unlockAudio();
      if (this.phase !== "aim" || !this.humanTurn || !this.interactive) return;
      const p = this.pick(e.offsetX, e.offsetY);
      if (!p) return;
      const cue = this.cueBall.p;
      const touchSlop = e.pointerType === "touch" ? 3 : 1;
      try { c.setPointerCapture(e.pointerId); } catch { /* not a live pointer */ }
      if (this.arranging) {
        const b = this.ballAt(p, true, touchSlop);
        if (b) {
          this.dropHint();
          this.moving = { n: b.n, from: { ...b.p }, ok: true, lastOk: { ...b.p }, snap: this.snapshot() };
          return;
        }
      }
      if (this.match.rules.ballInHand !== "none" && Math.hypot(p.x - cue.x, p.y - cue.y) < R * 2.4 + touchSlop) {
        this.placing = { ok: true, lastOk: { ...cue } };
        return;
      }
      // a tap on a ball aims at it, even one hanging in a pocket's jaws
      if (this.onBlack && !this.ballAt(p)) {
        const pk = POCKETS.find(k => Math.hypot(p.x - k.x, p.y - k.y) < 11);
        if (pk) {
          sfxTap();
          this.callPocket(pk.id);
          this.hooks.update();
          return;
        }
      }
      this.dragAim = { lastAngle: Math.atan2(p.y - cue.y, p.x - cue.x), downX: e.offsetX, downY: e.offsetY, lastX: e.offsetX, moved: false };
    });
    c.addEventListener("pointermove", e => {
      if (!this.placing && !this.dragAim && !this.moving) return;
      // the button came up without a pointerup reaching us (it happens): stop dragging
      if (e.pointerType === "mouse" && e.buttons === 0) { this.endDrag(); return; }
      if (this.moving) {
        const mv = this.moving;
        const lift = this.pick(e.offsetX, e.offsetY - (e.pointerType === "touch" ? 28 : 0));
        if (!lift) return;
        const ball = this.match.balls.find(b => b.n === mv.n)!;
        const at = { x: Math.min(W - R, Math.max(R, lift.x)), y: Math.min(H - R, Math.max(R, lift.y)) };
        ball.p = at;
        mv.ok = canMove(this.match, mv.n, at);
        if (mv.ok) mv.lastOk = { ...at };
        return;
      }
      if (this.placing) {
        // Lift the ball a little above the finger so it can be seen.
        const lift = this.pick(e.offsetX, e.offsetY - (e.pointerType === "touch" ? 28 : 0));
        if (!lift) return;
        const at = clampPlacement(this.match, lift);
        this.cueBall.p = at;
        this.placing.ok = canPlace(this.match, at);
        if (this.placing.ok) this.placing.lastOk = { ...at };
        return;
      }
      const d = this.dragAim!;
      if (Math.hypot(e.offsetX - d.downX, e.offsetY - d.downY) > 6) d.moved = true;
      if (!d.moved) { d.lastX = e.offsetX; return; }
      if (this.table3d.playerView) {
        // standing behind the ball: dragging sideways turns the shot (and the view with it)
        this.turnAim((e.offsetX - d.lastX) * (e.shiftKey ? 0.0008 : 0.0035));
        d.lastX = e.offsetX;
        return;
      }
      const p = this.pick(e.offsetX, e.offsetY);
      if (!p) return;
      const cue = this.cueBall.p;
      const angle = Math.atan2(p.y - cue.y, p.x - cue.x);
      // Close to the cue ball the angle jumps about; turn more gently there.
      const dist = Math.hypot(p.x - cue.x, p.y - cue.y);
      const gain = Math.min(1, dist / 18);
      this.turnAim(shortest(d.lastAngle, angle) * gain);
      d.lastAngle = angle;
    });
    const up = (e: PointerEvent) => {
      const tap = this.dragAim && !this.dragAim.moved;
      this.endDrag();
      // A tap aims straight at the spot (at the middle of a ball, if it's on one).
      if (!tap || e.type !== "pointerup" || this.phase !== "aim" || !this.humanTurn) return;
      const p = this.pick(e.offsetX, e.offsetY);
      if (!p) return;
      const cue = this.cueBall.p;
      const to = this.ballAt(p)?.p ?? p;
      if (Math.hypot(to.x - cue.x, to.y - cue.y) > R) {
        this.aim = wrap(Math.atan2(to.y - cue.y, to.x - cue.x));
        this.autoCall();
      }
    };
    c.addEventListener("pointerup", up);
    c.addEventListener("pointercancel", up);
    c.addEventListener("lostpointercapture", () => this.endDrag());
    c.addEventListener("wheel", e => {
      e.preventDefault();
      // a notch of the wheel is a small turn (lines and pages count as about 40 px)
      const px = e.deltaY * (e.deltaMode === 0 ? 1 : 40);
      const turn = px * (e.shiftKey ? 0.00003 : 0.00015);
      this.turnAim(Math.max(-0.02, Math.min(0.02, turn)));
    }, { passive: false });
  }

  /** Let go of the cue ball being placed, or stop turning the aim. */
  private endDrag(): void {
    if (this.moving) {
      const mv = this.moving;
      const ball = this.match.balls.find(b => b.n === mv.n)!;
      if (!mv.ok) ball.p = { ...mv.lastOk };
      this.moving = null;
      if (Math.hypot(ball.p.x - mv.from.x, ball.p.y - mv.from.y) > 0.01) {
        this.remember(mv.snap);
        this.match.rules = { ...this.match.rules, arranged: true };
        sfxTap();
      }
      this.autoCall();
      this.hooks.update();
    }
    if (this.placing) {
      if (!this.placing.ok) this.cueBall.p = { ...this.placing.lastOk };
      this.placing = null;
      this.autoCall();
      this.hooks.update();
    }
    this.dragAim = null;
  }

  /** The object ball (or any ball, with `cue`) under a table point, if any (a little generous, for fingers). */
  private ballAt(p: Vec, cue = false, slop = 0): Ball | undefined {
    let best: Ball | undefined, bd = R * 1.5 + slop;
    for (const b of this.match.balls) {
      if ((b.n === 0 && !cue) || b.pocket !== null) continue;
      const d = Math.hypot(b.p.x - p.x, b.p.y - p.y);
      if (d < bd) { bd = d; best = b; }
    }
    return best;
  }

  /** Keyboard: arrows to aim, hold Space to build power and let go to shoot. */
  key(e: KeyboardEvent, down: boolean): boolean {
    if (this.phase !== "aim" || !this.humanTurn || !this.interactive) return false;
    // left and right turn a third of a degree a press (Shift: a fifteenth); up and down a twentieth
    const fine = e.shiftKey ? 0.2 : 1;
    if (down && (e.key === "ArrowLeft" || e.key === "ArrowRight")) {
      this.turnAim((e.key === "ArrowLeft" ? -1 : 1) * 0.006 * fine);
      return true;
    }
    if (down && (e.key === "ArrowUp" || e.key === "ArrowDown")) {
      this.turnAim((e.key === "ArrowUp" ? -1 : 1) * 0.0009);
      return true;
    }
    if (e.key === " " || e.key === "Enter") {
      if (down && !this.charging && !e.repeat) {
        this.charging = true;
        this.chargeT = 0;
      } else if (!down && this.charging) {
        this.charging = false;
        const p = this.power;
        if (p > 0.02) this.shoot(p);
        else this.power = 0;
      }
      return true;
    }
    return false;
  }

  /** Let go of a Space-held shot without playing it. */
  cancelCharge(): void {
    if (!this.charging) return;
    this.charging = false;
    if (this.phase === "aim") this.power = 0;
  }

  /** The power control: 0 while resting, rising as it's pulled. */
  setPower(p: number): void {
    if (this.phase !== "aim" || !this.humanTurn) return;
    this.power = Math.max(0, Math.min(1, p));
  }

  // ————— Frame —————

  private frame(now: number): void {
    // too slow to keep up at this sharpness: a step down (see FrameWatch)
    if (this.match && !this.paused && this.watch.add(now, now - this.last) && this.view.dpr > 1.5) {
      this.scaleCap = Math.max(1.5, this.view.dpr * 0.75);
      this.resize();
    }
    // paused, nothing moves: the balls, the cue, the computer's turn, the clock
    const dt = this.paused ? 0 : Math.min(0.05, (now - this.last) / 1000) * this.pace;
    this.last = now;
    this.time += dt;
    if (this.match) {
      // (a key let go while a menu was up never reaches us)
      if (this.charging && (this.paused || this.phase !== "aim")) this.cancelCharge();
      if (this.charging) {
        this.chargeT += dt;
        // Up and back down, so you can wait for the power you want.
        const cycle = (this.chargeT / 1.3) % 2;
        this.power = cycle < 1 ? cycle : 2 - cycle;
      }
      if (this.phase === "cpu") this.animateCpu(dt);
      if (this.hintAnim && this.phase === "aim") {
        const a = this.hintAnim;
        a.t = Math.min(1, a.t + dt / 0.6);
        const k = ease(a.t);
        if (a.place) this.cueBall.p = { x: a.fromPlace.x + (a.place.x - a.fromPlace.x) * k, y: a.fromPlace.y + (a.place.y - a.fromPlace.y) * k };
        this.aim = wrap(a.from + shortest(a.from, a.to) * k);
        if (a.t >= 1) this.hintAnim = null;
      }
      if (this.phase === "stroke" && this.stroke) {
        this.stroke.t += dt;
        if (this.stroke.t >= this.stroke.dur) this.hit(this.stroke.power, this.stroke.angle);
      }
      if (this.phase === "shooting" || this.phase === "replay") this.simulate(dt);
      if (this.replaying && this.replaying.endIn >= 0) {
        this.replaying.endIn -= dt;
        if (this.replaying.endIn < 0) this.endReplay();
      }
      // (a ball dropping in slow motion drops slowly too)
      if (this.phase !== "shooting") this.timeScale = 1;
      for (const d of this.drops) d.t += dt * this.timeScale;
      this.drops = this.drops.filter(d => d.t < DROP_TIME);
      for (const b of this.tray) {
        const before = b.t;
        b.t += dt;
        // out from under the table: it rolls down the rail and knocks into the line
        if (before < DROP_TIME && b.t >= DROP_TIME) {
          const i = this.tray.indexOf(b);
          sfxTray(rollTime(i), i === 0);
        }
      }
      this.draw();
    }
    requestAnimationFrame(t => this.frame(t));
  }

  private simulate(dt: number): void {
    this.timeScale = this.replaying ? 1 : this.speedAt(this.simT);
    dt *= this.timeScale;
    this.acc += dt;
    const balls = this.match.balls;
    while (this.acc >= STEP) {
      this.acc -= STEP;
      this.simT += STEP;
      step(balls, STEP, this.events);
    }
    for (const b of balls) if (b.pocket === null) this.arts.get(b.n)?.roll(b, dt);
    if (this.replaying) {
      // a replay draws each ball's path behind it
      for (const b of balls) {
        const t = this.trails.get(b.n);
        if (!t || b.pocket !== null) continue;
        const end = t[t.length - 1];
        if (Math.hypot(b.p.x - end.x, b.p.y - end.y) >= 1.2) t.push({ ...b.p });
      }
    }
    for (; this.seen < this.events.length; this.seen++) {
      const e = this.events[this.seen];
      if (e.kind === "hit") {
        sfxClack(e.speed);
        // the first contact of a hard shot (a break) lights up where the balls meet
        if (!this.flashed && this.interactive) {
          this.flashed = true;
          const a = balls.find(b => b.n === e.a), b = balls.find(b => b.n === e.b);
          if (a && b) this.table3d.contact(a.p, b.p, e.speed);
        }
      }
      else if (e.kind === "rail") {
        sfxCushion(e.speed);
        if (e.at && e.n) this.table3d.cushionHit(e.at, e.n, e.speed, !!e.jaw);
      }
      else {
        const pk = POCKETS[e.pocket];
        // heard from its side of the table
        sfxPocket(e.speed, (pk.x / W - 0.5) * 0.8);
        if (this.interactive || this.replaying) this.table3d.potGlow(pk, e.speed);
        if (!this.replaying) buzzPot();
        const ball = balls.find(b => b.n === e.ball)!;
        if (this.replaying) this.trails.get(e.ball)?.push({ ...e.at });
        // Start the drop from where it went in, moving as it was.
        this.drops.push({ ball: { ...ball, p: { ...e.at }, v: { ...e.v } }, pocket: { x: pk.x, y: pk.y }, t: 0 });
        if (this.replaying) continue; // (a replay changes nothing: the rail, the potted balls)
        const from = this.before.find(b => b.n === ball.n);
        if (from) this.potDistance.set(ball.n, Math.hypot(from.p.x - pk.x, from.p.y - pk.y));
        if (ball.n !== 0 && !this.tray.some(x => x.n === ball.n)) {
          // one at a time out from under the table, a moment apart
          const last = this.tray[this.tray.length - 1];
          this.tray.push({ n: ball.n, t: last && last.t < TRAY_GAP ? last.t - TRAY_GAP : 0 });
        }
        this.potted.push(ball.n);
        if (this.interactive) this.potFrom.set(ball.n, { x: pk.x, y: pk.y });
        this.hooks.update();
      }
    }
    if (this.replaying) {
      // a moment to see where they stopped, then back to the table as it is
      if (!anyMoving(balls) && this.replaying.endIn < 0) this.replaying.endIn = 0.9;
      return;
    }
    if (!anyMoving(balls) && this.phase === "shooting") {
      this.phase = "idle";
      this.settlePending = true;
      this.settleTimer = window.setTimeout(() => this.whenRunning(() => this.settlePending && this.settle()), 260);
    }
  }

  private draw(): void {
    const rules = this.match.rules;
    const stroking = this.phase === "stroke" && this.stroke !== null;
    const aiming = this.interactive && (this.phase === "aim" || this.phase === "cpu" || stroking);
    const human = this.humanTurn && this.phase === "aim";
    let guide: Guide | null = null;
    if (aiming && human && !this.placing && !this.moving) {
      // along the line the cue ball will really leave on: side spin squirts it off the cue's line
      const line = this.aim + squirt(this.spin.x);
      const g = shotGuide(this.match.balls, this.cueBall.p, line, this.guideLong ? 40 : 18, this.guideLong ? 30 : 13);
      const legal = g.hit === null || legalTargets(rules, this.match.balls).includes(g.hit.n);
      guide = { from: this.cueBall.p, contact: g.contact, target: g.hit, legal, angle: line, objLine: this.guideBasic ? null : g.obj, cueLine: this.guideBasic ? null : g.cue };
    }
    const showCall = aiming && this.onBlack && (human || this.called !== null);
    const showHand = aiming && rules.ballInHand !== "none" && (this.humanTurn || !!this.cpuAnim?.fromPlace);
    const showCue = aiming && !this.placing && !this.moving && !(this.phase === "cpu" && !this.cpuAnim);
    const mv = this.moving ? this.match.balls.find(b => b.n === this.moving!.n) : undefined;
    this.table3d.render({
      balls: this.match.balls,
      arts: this.arts,
      drops: this.drops,
      // (a ball put back on the table, like the cue ball, leaves the rail)
      tray: this.tray.filter(x => this.match.balls.find(b => b.n === x.n)?.pocket !== null),
      cue: showCue ? { at: this.cueBall.p, angle: this.aim, pull: this.cuePull(), spin: this.spin }
        : this.phase === "shooting" && this.interactive ? this.followThrough() : null,
      guide,
      kitchen: aiming && human && rules.ballInHand === "kitchen",
      pocketCall: aiming && this.fixedPocket !== null ? { called: this.fixedPocket, sure: true, only: true }
        : showCall ? { called: this.called, sure: this.calledByHand || !human } : null,
      // (lit only once the shot's under way: the cue ball may start in it)
      trails: this.replaying ? [...this.trails].filter(([, t]) => t.length > 1).map(([n, points]) => ({ n, points: this.trailFull.has(n) ? points : tail(points, 36) }))
        : aiming && human && this.preview && !this.placing && !this.moving ? this.previewNow() : null,
      target: rules.target ? { at: rules.target, r: rules.target.r, in: this.phase !== "aim" && this.phase !== "stroke" && inTarget(rules.target, this.cueBall) } : null,
      held: this.moving ? this.moving.n : this.placing ? 0
        : this.cpuAnim?.fromPlace && this.cpuAnim.plan.place && this.cpuAnim.t < CPU_PLACE ? 0 : null,
      hand: mv ? { at: mv.p, ok: this.moving!.ok } : showHand ? { at: this.cueBall.p, ok: this.placing ? this.placing.ok : true } : null,
      time: this.time,
      shot: this.cameraShot(),
      tv: this.replaying && this.shotFrom ? { at: this.shotFrom.at, angle: this.shotFrom.angle, pots: this.replaying.pots } : null,
    });
  }

  /** What the player's camera follows: the shot being lined up, the one being played, or nothing (the menu's demo). */
  private cameraShot(): CameraShot | null {
    if (!this.interactive || !this.match) return null;
    if (this.placing || this.moving) return { stage: "hold" };
    if (this.phase === "aim" || this.phase === "cpu" || this.phase === "stroke") return { stage: "aim", at: this.cueBall.p, angle: this.aim };
    if (this.shotFrom) return { stage: "watch", at: this.shotFrom.at, angle: this.shotFrom.angle };
    return { stage: "aim", at: this.cueBall.p, angle: this.aim };
  }

  /**
   * After the strike: the cue easing on through to its full follow-through, held there, then
   * fading away. The tip never reaches the cue ball (a soft shot or a frozen ball: it stops behind
   * it), and if the ball comes back towards it (a draw shot), the cue is taken away at once.
   */
  private followThrough(): Scene3DState["cue"] {
    const f = this.follow;
    if (!f) return null;
    const t = this.time - f.t0;
    const OUT = 0.13, HOLD = 0.4, FADE = 0.3;
    const k = Math.min(1, t / OUT);
    let d = f.through * (1 - (1 - k) * (1 - k));
    let alpha = t < OUT + HOLD ? 1 : 1 - (t - OUT - HOLD) / FADE;
    const cb = this.cueBall, dx = Math.cos(f.angle), dy = Math.sin(f.angle);
    if (cb.pocket === null) {
      const travel = (cb.p.x - f.at.x) * dx + (cb.p.y - f.at.y) * dy;
      d = Math.min(d, Math.max(0, travel + 0.9));
      if (f.back === null && cb.v.x * dx + cb.v.y * dy < -1 && t > 0.05) f.back = t;
    }
    if (f.back !== null) alpha = Math.min(alpha, 1 - (t - f.back) / 0.15);
    if (alpha <= 0) { this.follow = null; return null; }
    return { at: f.at, angle: f.angle, pull: -d, spin: f.spin, alpha };
  }

  /** How far the cue is drawn back from the ball (cm): as pulled, or closing in during the stroke. */
  private cuePull(): number {
    const st = this.stroke;
    if (!st) return this.power * PULL_CM;
    // speeding up all the way, like an arm pushing through, to just touching the ball
    const k = Math.min(1, st.t / st.dur);
    return st.from * (1 - k * k);
  }

  /** For the HUD: how many of each group are down, and what's live. */
  groupBalls(seat: Seat): { n: number; down: boolean }[] {
    const g = this.match.rules.groups[seat];
    if (!g) return [];
    const nums = g === "solids" ? [1, 2, 3, 4, 5, 6, 7] : [9, 10, 11, 12, 13, 14, 15];
    // Balls dropping right now still count as down.
    return nums.map(n => ({ n, down: this.match.balls.find(b => b.n === n)!.pocket !== null }));
  }

  ballLeft(n: number): boolean {
    const b = this.match.balls.find(x => x.n === n);
    return !!b && b.pocket === null && groupOf(n) !== "cue";
  }
}
