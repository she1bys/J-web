import { CUSHIONS, HOLE_TIP, POCKETS, R, W, H, closestOnSegment, type Vec } from "./table";

/**
 * Ball physics, top down. Each ball slides, then rolls:
 *  - `v` is how fast the centre moves (cm/s).
 *  - `s` is the "roll" of the ball: how fast its bottom would have to move for it to roll without
 *    slipping. While v and s differ the ball skids, and cloth friction pulls them together. Top
 *    spin (s ahead of v) makes the cue ball follow through after a hit; back spin draws it back.
 *  - `e` is side spin, as the speed of the ball's edge. It bends the bounce off a cushion, and
 *    while the ball skids it curves it gently towards the spin's side ("swerve").
 * Hitting the cue ball off centre also sends it off a little to the other side of the aim
 * ("squirt"): the tip pushes the ball sideways as it slides off.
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
  /**
   * Swerve (cm/s², + to the right of its path): set by a cue struck off centre, while it skids,
   * until the ball first touches anything. Spin picked up from another ball has an upright axis
   * and doesn't curve a ball.
   */
  w?: number;
  /** How long (s) its centre has been over a pocket's hole without dropping yet (see checkPockets). */
  f?: number;
}

export type SimEvent =
  | { kind: "hit"; a: number; b: number; speed: number }
  /** `at`, `n`: where on the cushion (its normal, into the table); `jaw`: a pocket's jaw or point. */
  | { kind: "rail"; ball: number; speed: number; at?: Vec; n?: Vec; jaw?: boolean }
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
/**
 * Squirt at full side (half a radius off centre), in radians: 2°, a standard maple shaft (low
 * deflection shafts measure about 1°, plain ones up to 3°).
 */
export const SQUIRT = 0.035;
/**
 * Swerve: while it skids, a cue ball with side spin curves towards that side. A cue is always
 * raised a little over the rail, which tilts the spin's axis; the cloth then pulls the ball
 * sideways. Sideways pull per cm/s of edge speed, and its most (cm/s²): on a slow shot this takes
 * back some of the squirt before the ball reaches the object ball, on a firm one hardly any.
 */
const SWERVE = 0.03, SWERVE_MAX = 12;

/** How far off the aim a cue ball goes for side spin `spinX` (-1 left to 1 right): to the other side. */
export const squirt = (spinX: number): number => -SQUIRT * Math.max(-1, Math.min(1, spinX));

/**
 * A pocket's jaw (its facing) for a ball meeting it at `speed` cm/s (straight into it): a soft
 * touch is deadened, and the ball slips along it and drops; a hard knock comes back off it
 * lively, across the pocket and out. So a pocket takes a slow ball off the jaw, but a firm shot
 * only well centred, as on a real table.
 */
export const jawBounce = (speed: number): number => {
  const k = Math.max(0, Math.min(1, (speed - JAW_SOFT) / (JAW_HARD - JAW_SOFT)));
  return 0.55 + 0.3 * k * k * (3 - 2 * k);
};
const JAW_SOFT = 40, JAW_HARD = 260;
/** Where each jaw meets its cushion: the pocket's points, which play as jaws too. */
const KNUCKLES = CUSHIONS.filter(c => c.jaw).map(c => c.a);
const atKnuckle = (q: Vec): boolean => KNUCKLES.some(k => Math.abs(k.x - q.x) < 1e-6 && Math.abs(k.y - q.y) < 1e-6);

/** Cushion bounce for a ball arriving at `speed` cm/s: lively when slow, deader when hit hard. */
export const railBounce = (speed: number): number => Math.max(0.68, Math.min(0.9, 0.9 - speed * 0.00004));

export const STEP = 1 / 1000;
/**
 * The hardest shot, in cm/s: 7.5 m/s, a firm break. Real shots: soft 0.5–1 m/s, medium 1.5–3,
 * firm 3–5, a break 7–11 (Dr. Dave Alciatore's measurements).
 */
export const MAX_SPEED = 750;
/**
 * How the pull maps to speed: power^(a + b·power), a curve so most of the bar is the everyday
 * shots, but gentler at the soft end than a plain power law, so a small pull still sends the ball
 * a useful way (15% about half a metre a second).
 */
const CURVE_A = 1.38, CURVE_B = 0.37;

export const newBall = (n: number, x: number, y: number): Ball => ({ n, p: { x, y }, v: { x: 0, y: 0 }, s: { x: 0, y: 0 }, e: 0, pocket: null });

export const cloneBalls = (balls: Ball[]): Ball[] =>
  balls.map(b => {
    const c: Ball = { n: b.n, p: { ...b.p }, v: { ...b.v }, s: { ...b.s }, e: b.e, pocket: b.pocket };
    if (b.w) c.w = b.w;
    if (b.f) c.f = b.f;
    return c;
  });

export const moving = (b: Ball): boolean => b.pocket === null && (b.v.x !== 0 || b.v.y !== 0 || b.s.x !== 0 || b.s.y !== 0);

export const anyMoving = (balls: Ball[]): boolean => balls.some(moving);

/**
 * How fast the cue ball leaves the tip for a power from 0 to 1 (cm/s): a quarter pull is a soft
 * 1 m/s, half a medium 2.5 m/s, three quarters a firm 4.7 m/s, a full pull the break.
 */
export const shotSpeed = (power: number): number => {
  const p = Math.max(0.015, Math.min(1, power));
  return p ** (CURVE_A + CURVE_B * p) * MAX_SPEED;
};

/** The power that sends the cue ball off at `speed` cm/s (the curve always rises, so halve the range). */
export const powerFor = (speed: number): number => {
  if (speed >= MAX_SPEED) return 1;
  let lo = 0, hi = 1;
  for (let i = 0; i < 40; i++) {
    const mid = (lo + hi) / 2;
    if (shotSpeed(mid) < speed) lo = mid; else hi = mid;
  }
  return (lo + hi) / 2;
};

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
  const dir = angle + squirt(spinX);
  const dx = Math.cos(dir), dy = Math.sin(dir);
  cue.v = { x: dx * speed, y: dy * speed };
  // A cue hits up to half a radius off centre; 2.5 × offset / R is the spin that gives.
  const roll = 1.25 * spinY * speed;
  cue.s = { x: dx * roll, y: dy * roll };
  cue.e = 1.25 * spinX * speed;
  cue.w = Math.sign(cue.e) * Math.min(SWERVE_MAX, SWERVE * Math.abs(cue.e));
  if (!cue.w) delete cue.w;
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
    // swerve: struck off centre, it curves towards that side (to the right of its path for right spin)
    const sp = Math.hypot(b.v.x, b.v.y);
    if (b.w && sp > 1) {
      const a = b.w * dt / sp;
      const vx = b.v.x;
      b.v.x -= b.v.y * a;
      b.v.y += vx * a;
      // (the roll turns with it, so the turn isn't taken back as slip)
      const sx = b.s.x;
      b.s.x -= b.s.y * a;
      b.s.y += sx * a;
    }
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
    delete b.w;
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
  delete a.w; delete b.w;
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
    delete b.w;
    // Bounce: lose some speed into the rubber.
    const jaw = !!c.jaw || atKnuckle(q);
    const bounce = jaw ? jawBounce(-vn) : railBounce(-vn);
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
    events.push({ kind: "rail", ball: b.n, speed: -vn, at: { x: q.x, y: q.y }, n: { x: nx, y: ny }, jaw });
  }
}

/**
 * A ball over a hole needs a moment to fall: about this long (s) for its centre to drop a quarter
 * of the ball below the lip, where the far edge catches it. A slow ball has all the time it needs.
 * A fast one sent across the hole by a jaw is over it too briefly and meets the other jaw: it
 * rattles out, as on a real table, where a pocket takes a firm shot only if it is well centred.
 * Fast and straight in, it carries on past the cushion line into the back of the pocket and drops.
 */
export const FALL_TIME = 0.06;
/** How far behind the cushion line (cm, beyond a ball's radius) the back of a pocket catches a ball: past the jaws. */
const BACK = 2.5;
/** Slower than this (cm/s) over the hole, a ball drops at once (it would never get across). */
const FALL_SLOW = 40;

function checkPockets(b: Ball, events: SimEvent[], dt: number): void {
  if (b.p.x > 14 && b.p.x < W - 14 && b.p.y > 10 && b.p.y < H - 10 && Math.abs(b.p.x - W / 2) > 12) {
    if (b.f) delete b.f;
    return;
  }
  let best = -1, bestD = Infinity;
  for (const p of POCKETS) {
    const d = Math.hypot(b.p.x - p.x, b.p.y - p.y);
    // (the visible hole sits a little in from the catching circle: a ball over it tips in too,
    // so none comes to rest hanging over the hole)
    if (d < p.r || Math.hypot(b.p.x - p.hole.x, b.p.y - p.hole.y) < HOLE_TIP) { best = p.id; bestD = -1; break; }
    if (d < bestD) { bestD = d; best = p.id; }
  }
  const pocket = POCKETS[best];
  // Past the jaws, behind the cushion line: into the back of the pocket, and down.
  const back = R + BACK;
  const escaped = b.p.x < -back || b.p.x > W + back || b.p.y < -back || b.p.y > H + back;
  let falls = escaped;
  if (!falls && bestD < pocket.r) {
    b.f = (b.f ?? 0) + dt;
    falls = b.f >= FALL_TIME || Math.hypot(b.v.x, b.v.y) < FALL_SLOW;
  } else if (b.f) delete b.f;
  if (falls) {
    const speed = Math.hypot(b.v.x, b.v.y);
    const at = { ...b.p }, v = { ...b.v };
    b.pocket = pocket.id;
    b.p = { x: pocket.x, y: pocket.y };
    b.v = { x: 0, y: 0 }; b.s = { x: 0, y: 0 }; b.e = 0;
    delete b.f; delete b.w;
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
    checkPockets(b, events, dt);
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

/** A straight line on the cloth, from `a` to `b`. */
export type Segment = [Vec, Vec];

export interface ShotGuide {
  /** What the cue ball touches first (null: a cushion), and where its centre is then. */
  hit: Ball | null;
  contact: Vec;
  /** Where the object ball goes: straight along the line of centres, from its edge. */
  obj: Segment | null;
  /** Where the cue ball goes: straight along the tangent off the ball, or off the cushion. */
  cue: Segment | null;
}

/** How far a ball centre at `from` can move along the unit `d` before it meets a ball or a cushion. */
function clearRun(balls: Ball[], from: Vec, d: Vec, skip: Ball[]): number {
  let best = Infinity;
  for (const b of balls) {
    if (b.n === 0 || b.pocket !== null || skip.includes(b)) continue;
    const ox = from.x - b.p.x, oy = from.y - b.p.y;
    const bq = ox * d.x + oy * d.y;
    const cq = ox * ox + oy * oy - 4 * R * R;
    const disc = bq * bq - cq;
    if (disc < 0 || bq > 0) continue;
    best = Math.min(best, Math.max(0, -bq - Math.sqrt(disc)));
  }
  const lim = (p: number, v: number, lo: number, hi: number) => (v > 1e-9 ? (hi - p) / v : v < -1e-9 ? (lo - p) / v : Infinity);
  return Math.max(0, Math.min(best, lim(from.x, d.x, R, W - R), lim(from.y, d.y, R, H - R)));
}

/**
 * The aiming guide, as in a top-down pool game: short straight lines, nothing bent. The object
 * ball's line runs along the line of centres, longer the fuller the hit; the cue ball's line runs
 * along the tangent, longer the thinner the hit (none on a full hit). Aimed at a cushion first, a
 * short line shows the bounce. Each stops at the first ball or cushion in its way.
 * `objLen`, `cueLen`: the longest lines, in cm.
 */
export function shotGuide(balls: Ball[], from: Vec, angle: number, objLen: number, cueLen: number): ShotGuide {
  const t = traceShot(balls, from, angle);
  const d = { x: Math.cos(angle), y: Math.sin(angle) };
  const line = (start: Vec, dir: Vec, len: number, skip: Ball[]): Segment | null => {
    const a = { x: start.x + dir.x * R, y: start.y + dir.y * R };
    // from the ball's edge, as far as its front edge can go: up to the ball or cushion in the way
    const run = Math.min(len, clearRun(balls, start, dir, skip));
    return run > 1 ? [a, { x: a.x + dir.x * run, y: a.y + dir.y * run }] : null;
  };
  if (!t.hit) {
    // into a pocket's mouth: it drops, no bounce to show
    if (POCKETS.some(pk => Math.hypot(t.at.x - pk.mouth.x, t.at.y - pk.mouth.y) < (pk.corner ? 9.6 : 6.9))) {
      return { hit: null, contact: t.at, obj: null, cue: null };
    }
    // off the cushion: the angle it went in at, mirrored
    const r = { ...d };
    if (t.at.x <= R + 1e-6 || t.at.x >= W - R - 1e-6) r.x = -r.x;
    if (t.at.y <= R + 1e-6 || t.at.y >= H - R - 1e-6) r.y = -r.y;
    return { hit: null, contact: t.at, obj: null, cue: line(t.at, r, cueLen, []) };
  }
  const nx = t.hit.p.x - t.at.x, ny = t.hit.p.y - t.at.y;
  const nl = Math.hypot(nx, ny) || 1;
  const u = { x: nx / nl, y: ny / nl };
  const full = Math.max(0, d.x * u.x + d.y * u.y); // 1 straight on, 0 a bare touch
  const tx = d.x - u.x * full, ty = d.y - u.y * full;
  const tl = Math.hypot(tx, ty);
  const obj = line(t.hit.p, u, objLen * (0.3 + 0.7 * full), [t.hit]);
  const cue = tl > 1e-6 ? line(t.at, { x: tx / tl, y: ty / tl }, cueLen * tl, [t.hit]) : null;
  return { hit: t.hit, contact: t.at, obj, cue };
}

/** The 9-ball rack: a diamond, the 1 on the foot spot, the 9 in the middle, the rest anywhere. */
export function rackNine(random: () => number = Math.random): Ball[] {
  const rest = [2, 3, 4, 5, 6, 7, 8];
  for (let i = rest.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [rest[i], rest[j]] = [rest[j], rest[i]];
  }
  const gap = 0.02;
  const dx = Math.sqrt(3) * (R + gap);
  const balls: Ball[] = [newBall(0, W / 4, H / 2)];
  [1, 2, 3, 2, 1].forEach((count, row) => {
    for (let k = 0; k < count; k++) {
      const n = row === 0 ? 1 : row === 2 && k === 1 ? 9 : rest.pop()!;
      balls.push(newBall(n, W * 0.75 + row * dx, H / 2 + (k - (count - 1) / 2) * 2 * (R + gap)));
    }
  });
  return balls.sort((a, b) => a.n - b.n);
}

/** 10-ball: ten balls in a triangle of four rows, the 1 at the front and the 10 in the middle. */
export function rackTen(random: () => number = Math.random): Ball[] {
  const rest = [2, 3, 4, 5, 6, 7, 8, 9];
  for (let i = rest.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [rest[i], rest[j]] = [rest[j], rest[i]];
  }
  const gap = 0.02;
  const dx = Math.sqrt(3) * (R + gap);
  const balls: Ball[] = [newBall(0, W / 4, H / 2)];
  for (let row = 0; row < 4; row++) {
    for (let k = 0; k <= row; k++) {
      const n = row === 0 ? 1 : row === 2 && k === 1 ? 10 : rest.pop()!;
      balls.push(newBall(n, W * 0.75 + row * dx, H / 2 + (k - row / 2) * 2 * (R + gap)));
    }
  }
  return balls.sort((a, b) => a.n - b.n);
}

/** The rack: front ball on the foot spot, the black in the middle, a solid and a stripe in the back corners. */
/** The fifteen places in the triangle, apex first, row by row. */
export function rackSpots(): { x: number; y: number }[] {
  const gap = 0.02, dx = Math.sqrt(3) * (R + gap), out: { x: number; y: number }[] = [];
  for (let row = 0; row < 5; row++) for (let k = 0; k <= row; k++) out.push({ x: W * 0.75 + row * dx, y: H / 2 + (k - row / 2) * 2 * (R + gap) });
  return out;
}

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
