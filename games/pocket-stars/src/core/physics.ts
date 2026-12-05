import { CUSHIONS, POCKETS, R, W, H, closestOnSegment, type Vec } from "./table";

/**
 * Ball physics, top down. Each ball slides, then rolls:
 *  - `v` is how fast the centre moves (cm/s).
 *  - `s` is the "roll" of the ball: how fast its bottom would have to move for it to roll without
 *    slipping. While v and s differ the ball skids, and cloth friction pulls them together. Top
 *    spin (s ahead of v) makes the cue ball follow through after a hit; back spin draws it back.
 *  - `e` is side spin, as the speed of the ball's edge. It bends the bounce off a cushion.
 * Balls are all the same mass; collisions between them are nearly elastic and don't change spin.
 */

export interface Ball {
  /** 0 is the cue ball, 1–7 solids, 8 the black, 9–15 stripes. */
  n: number;
  p: Vec;
  v: Vec;
  s: Vec;
  e: number;
  /** Dropped into this pocket (or null while on the table). */
  pocket: number | null;
}

export type SimEvent =
  | { kind: "hit"; a: number; b: number; speed: number }
  | { kind: "rail"; ball: number; speed: number }
  /** `at` and `v`: where the ball was and how it was moving as it went in (for the drop into the hole). */
  | { kind: "pocket"; ball: number; pocket: number; speed: number; at: Vec; v: Vec };

/*
 * Values measured on real tables and balls (standard cloth, phenolic balls; see Dr. Dave
 * Alciatore's pool physics notes): a ball skids with friction 0.2, rolls with resistance about
 * 0.015, balls bounce off each other at 0.95 and rub with friction 0.06 (which "throws" a cut ball
 * a degree or two), and cushions give back 70–90% of the speed (less for faster balls).
 */
/** Standard gravity, 9.80665 m/s², in cm/s². */
export const G = 980.665;
/** Cloth friction while a ball skids. */
const MU_SLIDE = 0.2;
/** Rolling resistance, as a share of g (measured cloths run 0.005–0.016; this is a medium-slow cloth). */
export const MU_ROLL = 0.015;
/** How quickly side spin wears off against the cloth (as surface speed, cm/s²). */
const SPIN_DECAY = 32;
const BALL_BOUNCE = 0.95;
/** Ball-on-ball friction. */
const MU_BALL = 0.06;
/** How much side spin turns into sideways speed at a cushion. */
const RAIL_GRIP = 0.3;
const REST = 0.5;

/** Cushion bounce for a ball arriving at `speed` cm/s: lively when slow, deader when hit hard. */
export const railBounce = (speed: number): number => Math.max(0.68, Math.min(0.9, 0.9 - speed * 0.00004));

export const STEP = 1 / 1000;
/**
 * The hardest shot, in cm/s: 7.5 m/s, a firm break. Real shots: soft 0.5–1 m/s, medium 1.5–3,
 * firm 3–5, a break 7–11 (Dr. Dave Alciatore's measurements).
 */
export const MAX_SPEED = 750;
/** How the pull maps to speed: a curve, so most of the bar is the everyday shots. */
const SPEED_CURVE = 1.75;

export const newBall = (n: number, x: number, y: number): Ball => ({ n, p: { x, y }, v: { x: 0, y: 0 }, s: { x: 0, y: 0 }, e: 0, pocket: null });

export const cloneBalls = (balls: Ball[]): Ball[] =>
  balls.map(b => ({ n: b.n, p: { ...b.p }, v: { ...b.v }, s: { ...b.s }, e: b.e, pocket: b.pocket }));

export const moving = (b: Ball): boolean => b.pocket === null && (b.v.x !== 0 || b.v.y !== 0 || b.s.x !== 0 || b.s.y !== 0);

export const anyMoving = (balls: Ball[]): boolean => balls.some(moving);

/**
 * How fast the cue ball leaves the tip for a power from 0 to 1 (cm/s): a quarter pull is a soft
 * 0.65 m/s, half a medium 2.2 m/s, three quarters a firm 4.5 m/s, a full pull the break.
 */
export const shotSpeed = (power: number): number => Math.max(0.015, Math.min(1, power)) ** SPEED_CURVE * MAX_SPEED;

/** The power that sends the cue ball off at `speed` cm/s. */
export const powerFor = (speed: number): number => Math.min(1, Math.max(0, speed / MAX_SPEED) ** (1 / SPEED_CURVE));

/**
 * How long the cue takes to come forward from `pull` cm back. A cue tip leaves the ball going
 * about 1.6 times as fast as the tip was moving (the cue is about three times heavier), and the
 * stroke speeds up all the way, so the tip's top speed is twice its average.
 */
export function strokeTime(power: number, pull: number): number {
  const tip = shotSpeed(power) / 1.6;
  return Math.max(0.045, Math.min(0.32, (2 * pull) / Math.max(1, tip)));
}

/**
 * Strike the cue ball.
 * @param angle direction of the shot (radians, screen coordinates)
 * @param power 0–1
 * @param spinX side spin, -1 (left) to 1 (right)
 * @param spinY -1 (draw, low) to 1 (follow, high)
 */
export function strike(cue: Ball, angle: number, power: number, spinX = 0, spinY = 0): void {
  // A curve gives finer control over soft shots; 50% power is about 2.2 m/s.
  const speed = shotSpeed(power);
  const dx = Math.cos(angle), dy = Math.sin(angle);
  cue.v = { x: dx * speed, y: dy * speed };
  // A cue hits up to half a radius off centre; 2.5 × offset / R is the spin that gives.
  const roll = 1.25 * spinY * speed;
  cue.s = { x: dx * roll, y: dy * roll };
  cue.e = 1.25 * spinX * speed;
}

function friction(b: Ball, dt: number): void {
  const slipX = b.v.x - b.s.x, slipY = b.v.y - b.s.y;
  const slip = Math.hypot(slipX, slipY);
  const change = 3.5 * MU_SLIDE * G * dt;
  if (slip > change) {
    // Skidding: friction slows the centre and turns the spin towards rolling.
    const ux = slipX / slip, uy = slipY / slip;
    const dv = MU_SLIDE * G * dt;
    b.v.x -= ux * dv; b.v.y -= uy * dv;
    b.s.x += ux * 2.5 * dv; b.s.y += uy * 2.5 * dv;
  } else {
    // Rolling: the two agree, and the ball slows gently.
    const rx = (5 * b.v.x + 2 * b.s.x) / 7, ry = (5 * b.v.y + 2 * b.s.y) / 7;
    const speed = Math.hypot(rx, ry);
    const next = Math.max(0, speed - MU_ROLL * G * dt);
    const k = speed > 0 ? next / speed : 0;
    b.v.x = b.s.x = rx * k;
    b.v.y = b.s.y = ry * k;
  }
  if (b.e !== 0) b.e = Math.abs(b.e) <= SPIN_DECAY * dt ? 0 : b.e - Math.sign(b.e) * SPIN_DECAY * dt;
  if (Math.hypot(b.v.x, b.v.y) < REST && Math.hypot(b.s.x, b.s.y) < REST) {
    b.v.x = b.v.y = b.s.x = b.s.y = 0;
    b.e = 0;
  }
}

function collideBalls(a: Ball, b: Ball, events: SimEvent[]): void {
  const dx = b.p.x - a.p.x, dy = b.p.y - a.p.y;
  const d2 = dx * dx + dy * dy;
  if (d2 >= 4 * R * R || d2 === 0) return;
  const d = Math.sqrt(d2);
  const nx = dx / d, ny = dy / d;
  // Push apart so they just touch.
  const push = (2 * R - d) / 2;
  a.p.x -= nx * push; a.p.y -= ny * push;
  b.p.x += nx * push; b.p.y += ny * push;
  const approach = (a.v.x - b.v.x) * nx + (a.v.y - b.v.y) * ny;
  if (approach <= 0) return;
  const j = ((1 + BALL_BOUNCE) / 2) * approach;
  a.v.x -= nx * j; a.v.y -= ny * j;
  b.v.x += nx * j; b.v.y += ny * j;
  // The balls rub where they touch: sideways movement and side spin "throw" the object ball a
  // little, and wear some of the spin off.
  const tx = -ny, ty = nx;
  const slip = (a.v.x - b.v.x) * tx + (a.v.y - b.v.y) * ty + a.e + b.e;
  const limit = MU_BALL * j;
  const jt = Math.max(-limit, Math.min(limit, slip / 7));
  a.v.x -= tx * jt; a.v.y -= ty * jt;
  b.v.x += tx * jt; b.v.y += ty * jt;
  a.e -= 2.5 * jt;
  b.e -= 2.5 * jt;
  events.push({ kind: "hit", a: a.n, b: b.n, speed: approach });
}

function collideCushions(b: Ball, events: SimEvent[]): void {
  // Only balls near the edge can touch a cushion.
  if (b.p.x > 12 && b.p.x < W - 12 && b.p.y > 12 && b.p.y < H - 12) return;
  for (const c of CUSHIONS) {
    const q = closestOnSegment(b.p, c);
    let nx = b.p.x - q.x, ny = b.p.y - q.y;
    const d = Math.hypot(nx, ny);
    if (d >= R) continue;
    if (d < 1e-6) { nx = c.n.x; ny = c.n.y; } else { nx /= d; ny /= d; }
    b.p.x = q.x + nx * R;
    b.p.y = q.y + ny * R;
    const vn = b.v.x * nx + b.v.y * ny;
    if (vn >= 0) continue;
    // Bounce: lose some speed into the rubber.
    const bounce = railBounce(-vn);
    b.v.x -= (1 + bounce) * vn * nx;
    b.v.y -= (1 + bounce) * vn * ny;
    // Side spin grips the cushion and pushes the ball sideways.
    const kick = RAIL_GRIP * b.e;
    b.v.x -= kick * ny;
    b.v.y += kick * nx;
    b.e *= 0.55;
    // The cushion catches the ball above its middle, which kills most of the roll into it.
    const sn = b.s.x * nx + b.s.y * ny;
    const vnAfter = b.v.x * nx + b.v.y * ny;
    b.s.x += (vnAfter * 0.4 - sn) * nx;
    b.s.y += (vnAfter * 0.4 - sn) * ny;
    events.push({ kind: "rail", ball: b.n, speed: -vn });
  }
}

function checkPockets(b: Ball, events: SimEvent[]): void {
  if (b.p.x > 14 && b.p.x < W - 14 && b.p.y > 10 && b.p.y < H - 10 && Math.abs(b.p.x - W / 2) > 12) return;
  let best = -1, bestD = Infinity;
  for (const p of POCKETS) {
    const d = Math.hypot(b.p.x - p.x, b.p.y - p.y);
    if (d < p.r) { best = p.id; bestD = d; break; }
    if (d < bestD) { bestD = d; best = p.id; }
  }
  const pocket = POCKETS[best];
  // In, or somehow past the cushion line: either way it has gone down a pocket.
  const escaped = b.p.x < -R || b.p.x > W + R || b.p.y < -R || b.p.y > H + R;
  if (bestD < pocket.r || escaped) {
    const speed = Math.hypot(b.v.x, b.v.y);
    const at = { ...b.p }, v = { ...b.v };
    b.pocket = pocket.id;
    b.p = { x: pocket.x, y: pocket.y };
    b.v = { x: 0, y: 0 }; b.s = { x: 0, y: 0 }; b.e = 0;
    events.push({ kind: "pocket", ball: b.n, pocket: pocket.id, speed, at, v });
  }
}

/** Advance every ball by one small step; returns what happened. */
export function step(balls: Ball[], dt = STEP, events: SimEvent[] = []): SimEvent[] {
  const live = balls.filter(b => b.pocket === null);
  for (const b of live) {
    if (!moving(b)) continue;
    friction(b, dt);
    b.p.x += b.v.x * dt;
    b.p.y += b.v.y * dt;
  }
  for (let i = 0; i < live.length; i++) {
    for (let j = i + 1; j < live.length; j++) {
      const a = live[i], b = live[j];
      if (!moving(a) && !moving(b)) continue;
      collideBalls(a, b, events);
    }
  }
  for (const b of live) {
    if (!moving(b)) continue;
    collideCushions(b, events);
    checkPockets(b, events);
  }
  return events;
}

/** Run until everything stops (or a time limit), collecting events. For tests and the computer player. */
export function simulate(balls: Ball[], maxSeconds = 25, dt = STEP): SimEvent[] {
  const events: SimEvent[] = [];
  const steps = Math.ceil(maxSeconds / dt);
  for (let i = 0; i < steps && anyMoving(balls); i++) step(balls, dt, events);
  return events;
}

/**
 * Where the cue ball, sent along `angle`, first touches something: a ball (and which) or a cushion.
 * Used for the aiming guide and by the computer player.
 */
export function traceShot(balls: Ball[], from: Vec, angle: number): { hit: Ball | null; at: Vec; dist: number } {
  const dx = Math.cos(angle), dy = Math.sin(angle);
  let best = Infinity, hit: Ball | null = null;
  for (const b of balls) {
    if (b.n === 0 || b.pocket !== null) continue;
    // Solve |from + t·d − b.p| = 2R for the first t > 0.
    const ox = from.x - b.p.x, oy = from.y - b.p.y;
    const bq = ox * dx + oy * dy;
    const cq = ox * ox + oy * oy - 4 * R * R;
    const disc = bq * bq - cq;
    if (disc < 0) continue;
    const t = -bq - Math.sqrt(disc);
    if (t > -0.01 && t < best) { best = Math.max(0, t); hit = b; }
  }
  // The cushion line the ball centre can reach, as a rectangle shrunk by R.
  const lim = (p: number, d: number, lo: number, hi: number) => (d > 0 ? (hi - p) / d : d < 0 ? (lo - p) / d : Infinity);
  const wall = Math.min(lim(from.x, dx, R, W - R), lim(from.y, dy, R, H - R));
  if (wall < best) { best = Math.max(0, wall); hit = null; }
  return { hit, at: { x: from.x + dx * best, y: from.y + dy * best }, dist: best };
}

export interface Prediction {
  /** Whether the cue ball gets as far as its first contact at this power. */
  reached: boolean;
  /** The cue ball centre's path from its first contact (a ball or a cushion) on. */
  cue: Vec[];
  /** The path of the ball it hits, from where it stands. */
  obj: Vec[];
}

/**
 * Where the shot will send the cue ball, and the first ball it hits: the shot played with the real
 * physics, those two balls alone, so follow and draw bend the cue ball's path and cushions turn
 * it, as they will. Paths stop after `cueLen` and `objLen` cm, or where a ball stops or drops.
 */
export function predictShot(balls: Ball[], angle: number, power: number, spinX: number, spinY: number, cueLen: number, objLen: number): Prediction {
  const cue0 = balls.find(b => b.n === 0 && b.pocket === null);
  if (!cue0) return { reached: false, cue: [], obj: [] };
  const first = traceShot(balls, cue0.p, angle);
  const [cue] = cloneBalls([cue0]);
  const set = [cue];
  const obj = first.hit ? cloneBalls([first.hit])[0] : null;
  if (obj) set.push(obj);
  strike(cue, angle, power, spinX, spinY);
  const events: SimEvent[] = [];
  const cuePath: Vec[] = [], objPath: Vec[] = [];
  let contact = false, cueDone = false, objDone = !obj;
  let cueRun = 0, objRun = 0;
  const add = (path: Vec[], b: Ball, run: number): number => {
    const last = path[path.length - 1];
    const d = Math.hypot(b.p.x - last.x, b.p.y - last.y);
    if (d >= 0.8) { path.push({ ...b.p }); return run + d; }
    return run;
  };
  for (let i = 0; i < 6 / STEP && !(cueDone && objDone); i++) {
    step(set, STEP, events);
    if (!contact) {
      contact = events.some(e => (e.kind === "hit" && (e.a === 0 || e.b === 0)) || (e.kind !== "hit" && e.ball === 0));
      if (contact) {
        cuePath.push({ ...cue.p });
        if (obj) objPath.push({ x: first.hit!.p.x, y: first.hit!.p.y }, { ...obj.p });
        if (cue.pocket !== null) cueDone = true;
      } else if (!moving(cue)) return { reached: false, cue: [], obj: [] };
      continue;
    }
    if (!cueDone) {
      cueRun = add(cuePath, cue, cueRun);
      if (cue.pocket !== null || !moving(cue) || cueRun >= cueLen) cueDone = true;
    }
    if (!objDone && obj) {
      objRun = add(objPath, obj, objRun);
      if (obj.pocket !== null || !moving(obj) || objRun >= objLen) objDone = true;
    }
  }
  return { reached: contact, cue: cuePath, obj: objPath };
}

/** The rack: front ball on the foot spot, the black in the middle, a solid and a stripe in the back corners. */
export function rack(random: () => number = Math.random): Ball[] {
  const solids = [1, 2, 3, 4, 5, 6, 7], stripes = [9, 10, 11, 12, 13, 14, 15];
  const shuffle = (a: number[]) => {
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(random() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  };
  shuffle(solids); shuffle(stripes);
  // Fixed places: 8 in the middle, one of each group in the back corners.
  const corners = random() < 0.5 ? [solids.pop()!, stripes.pop()!] : [stripes.pop()!, solids.pop()!];
  const rest = shuffle([...solids, ...stripes]);
  const gap = 0.02;
  const dx = Math.sqrt(3) * (R + gap);
  const balls: Ball[] = [newBall(0, W / 4, H / 2)];
  for (let row = 0; row < 5; row++) {
    for (let k = 0; k <= row; k++) {
      let n: number;
      if (row === 2 && k === 1) n = 8;
      else if (row === 4 && k === 0) n = corners[0];
      else if (row === 4 && k === 4) n = corners[1];
      else n = rest.pop()!;
      balls.push(newBall(n, W * 0.75 + row * dx, H / 2 + (k - row / 2) * 2 * (R + gap)));
    }
  }
  return balls.sort((a, b) => a.n - b.n);
}
