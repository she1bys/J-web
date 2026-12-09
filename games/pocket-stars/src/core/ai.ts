import { G, MU_ROLL, cloneBalls, powerFor, simulate, strike, traceShot, type Ball } from "./physics";
import { judge, legalTargets, onBlack, solo, summarize, type RulesState } from "./rules";
import { HEAD_X, H, POCKETS, R, W, onCloth, type Vec } from "./table";

/**
 * The computer player. It looks at every legal ball and pocket, keeps the shots with a clear
 * path and a sensible cut, tries the best few on a copy of the table, and plays the one that
 * pots a ball and leaves the cue ball somewhere useful. Easier levels look at fewer options and
 * aim less precisely.
 *
 * It plays like a person, too. With nothing on, the better players play a real safety: of the
 * shots that hit a ball of theirs without fouling, the one that leaves the other player the worst
 * next shot. The best ones also weigh a pot against a safety: a pot that only drops if it's hit
 * dead on (a hair either way and it stays up) isn't worth leaving the table open for, when a
 * good safety is there. And when it misses, it mostly misses the way people do: a cut hit a
 * little too full.
 */

export type Level = "easy" | "normal" | "wild" | "hard" | "expert";

export interface Plan {
  angle: number;
  power: number;
  spinX: number;
  spinY: number;
  /** Pocket called for the black. */
  called: number | null;
  /** Where to put the cue ball first, when it has ball in hand. */
  place: Vec | null;
  /** What sort of shot: a pot, a safety, the break. */
  kind?: "pot" | "safety" | "break";
  /** The ball it means to hit first. */
  target?: number;
  /** How hard the shot is, 0 (easy) to 1: a harder one gets a longer look and a practice stroke or two. */
  hard?: number;
}

/**
 * How each computer player plays: how many pots it weighs, how far its aim and its power wander,
 * whether it plays for the next shot, and (`force`) how much harder than it should it hits.
 */
export interface Tune {
  tries: number; aimError: number; powerError: number; position: boolean; force?: number;
  /** 1: with nothing to pot, play a real safety; 2: also play one rather than a pot that needs to be perfect. */
  safety?: 0 | 1 | 2;
}

export const LEVEL_TUNE: Record<Level, Tune> = {
  easy: { tries: 4, aimError: 0.022, powerError: 0.18, position: false },
  normal: { tries: 8, aimError: 0.008, powerError: 0.08, position: true, safety: 1 },
  // Blaze sees the pots well enough, then hits them far too hard: balls everywhere
  wild: { tries: 10, aimError: 0.0055, powerError: 0.1, position: false, force: 1.45 },
  hard: { tries: 14, aimError: 0.0025, powerError: 0.03, position: true, safety: 2 },
  // Vega weighs everything, misses almost nothing and always thinks a shot ahead
  expert: { tries: 22, aimError: 0.0011, powerError: 0.018, position: true, safety: 2 },
};

const SIM_DT = 1 / 800;
const SAFETY_DT = 1 / 500;
const sub = (a: Vec, b: Vec): Vec => ({ x: a.x - b.x, y: a.y - b.y });
const len = (a: Vec): number => Math.hypot(a.x, a.y);
const norm = (a: Vec): Vec => { const l = len(a) || 1; return { x: a.x / l, y: a.y / l }; };

/** Distance from point p to segment a–b. */
function segDist(p: Vec, a: Vec, b: Vec): number {
  const d = sub(b, a);
  const t = Math.max(0, Math.min(1, ((p.x - a.x) * d.x + (p.y - a.y) * d.y) / (d.x * d.x + d.y * d.y || 1)));
  return Math.hypot(p.x - (a.x + d.x * t), p.y - (a.y + d.y * t));
}

function clearPath(balls: Ball[], a: Vec, b: Vec, skip: number[]): boolean {
  return balls.every(o => o.pocket !== null || skip.includes(o.n) || segDist(o.p, a, b) > 2 * R - 0.2);
}

/** Where to send a ball so it drops into a pocket: a point just inside the mouth. */
function pocketTarget(pocketId: number): Vec {
  return POCKETS[pocketId].mouth;
}

interface Candidate { target: number; pocket: number; angle: number; power: number; score: number }

/** Every reasonable direct pot from where the cue ball is. */
export function candidates(state: RulesState, balls: Ball[], cueAt: Vec): Candidate[] {
  const out: Candidate[] = [];
  for (const n of legalTargets(state, balls)) {
    const t = balls.find(b => b.n === n);
    if (!t || t.pocket !== null) continue;
    for (const pk of POCKETS) {
      const aim = pocketTarget(pk.id);
      const toPocket = sub(aim, t.p);
      const d2 = len(toPocket);
      const dir = norm(toPocket);
      // Side pockets only take balls coming in fairly straight.
      if (!pk.corner) {
        const into = pk.y < 0 ? -dir.y : dir.y;
        if (into < 0.55) continue;
      } else {
        // Corner pockets: not along the rail from too far round.
        const diag = norm(sub({ x: pk.x, y: pk.y }, { x: W / 2, y: H / 2 }));
        if (dir.x * diag.x + dir.y * diag.y < 0.2) continue;
      }
      const ghost = { x: t.p.x - dir.x * 2 * R, y: t.p.y - dir.y * 2 * R };
      if (!onCloth(ghost, -0.5)) continue;
      const toGhost = sub(ghost, cueAt);
      const d1 = len(toGhost);
      if (d1 < 0.5) continue;
      const aimDir = norm(toGhost);
      const cut = aimDir.x * dir.x + aimDir.y * dir.y;
      if (cut < 0.2) continue;
      if (!clearPath(balls, t.p, aim, [0, n])) continue;
      if (!clearPath(balls, cueAt, ghost, [0, n])) continue;
      const angle = Math.atan2(aimDir.y, aimDir.x);
      const first = traceShot(balls, cueAt, angle);
      if (first.hit?.n !== n) continue;
      // Enough pace for the object ball to reach the pocket with some to spare (it skids first and
      // keeps 5/7 of its speed once rolling), and for the cue ball to get there.
      const roll = MU_ROLL * G;
      const objSpeed = (Math.sqrt(40 * 40 + 2 * roll * (d2 + 20)) * 7) / 5;
      const atContact = objSpeed / (0.975 * Math.max(0.35, cut));
      const cueSpeed = Math.sqrt(atContact * atContact + 2 * roll * d1) * 1.08;
      const power = Math.min(0.95, Math.max(0.1, powerFor(cueSpeed)));
      const score = cut ** 2.2 / (1 + (d1 + d2 * 1.4) / 220) * (pk.corner ? 1 : 0.85);
      out.push({ target: n, pocket: pk.id, angle, power, score });
    }
  }
  return out.sort((a, b) => b.score - a.score);
}

/** How good a leave is for the shooter: their best next pot from where the cue ball stopped. */
function leaveScore(state: RulesState, balls: Ball[]): number {
  const cue = balls.find(b => b.n === 0)!;
  if (cue.pocket !== null) return 0;
  const c = candidates(state, balls, cue.p);
  return c.length ? c[0].score + Math.min(3, c.length) * 0.03 : 0;
}

interface Tried { plan: Plan; value: number; scored?: boolean }

/**
 * Play a shot on a copy of the table and score it. A pot is worth 5 (and more for a good leave,
 * with `position`); a foul -10; a game won or lost ±100. With `safety`, a shot that pots nothing
 * is worth up to 1, less the better the shot it leaves the other player.
 */
function tryShot(state: RulesState, balls: Ball[], plan: Plan, position: boolean, random: () => number, safety = false, dt = SIM_DT): Tried {
  const sim = cloneBalls(balls);
  const cue = sim.find(b => b.n === 0)!;
  if (plan.place) cue.p = { ...plan.place };
  const before = cloneBalls(sim);
  strike(cue, plan.angle, plan.power, plan.spinX, plan.spinY);
  const events = simulate(sim, 14, dt);
  const summary = summarize(events);
  const out = judge(state, before, summary, plan.called);
  // (on your own the table is always yours again: what counts is a ball going down)
  const scored = solo(state) ? summary.pocketed.some(p => p.ball !== 0) : out.again;
  let value: number;
  if (out.state.winner !== null) value = out.state.winner === state.turn ? 100 : -100;
  else if (out.foul) value = -10;
  else if (scored) value = 5 + (position ? leaveScore(out.state, sim) * 4 : 0) + random() * 0.05;
  else value = safety ? 1 - 3 * leaveScore(out.state, sim) : 0;
  return { plan, value, scored };
}

/** Whether a pot still drops with the aim off by a little either way (`wobble` radians). */
function forgiving(state: RulesState, balls: Ball[], plan: Plan, wobble: number, random: () => number): boolean {
  let made = 0;
  for (const off of [-wobble, wobble]) {
    const t = tryShot(state, balls, { ...plan, angle: plan.angle + off }, false, random);
    if (t.scored && t.value > 0) made++;
  }
  return made > 0;
}

/**
 * Safeties: the nearest legal balls (up to three), each hit full or thin, soft or medium, scored by
 * what they leave; then the best of those tuned a little either way. About thirty tries at most,
 * so a safety costs the computer no more thought than a pot does.
 */
function safeties(state: RulesState, balls: Ball[], cueAt: Vec, place: Vec | null, called: number | null, random: () => number): Tried[] {
  const out: Tried[] = [];
  const play = (n: number, base: number, edge: number, k: number, power: number) => {
    const plan: Plan = { angle: base + k * edge, power, spinX: 0, spinY: 0, called, place, kind: "safety", target: n };
    if (traceShot(balls, cueAt, plan.angle).hit?.n !== n) return null;
    // (soft shots, judged by where the balls end up: a coarser step does)
    const t = tryShot(state, balls, plan, false, random, true, SAFETY_DT);
    // (one that happens to pot a ball is a pot)
    if (t.scored) t.plan.kind = "pot";
    out.push(t);
    return t;
  };
  const near = legalTargets(state, balls)
    .map(n => balls.find(b => b.n === n)!)
    .filter(t => t && t.pocket === null)
    .map(t => ({ t, d: Math.hypot(t.p.x - cueAt.x, t.p.y - cueAt.y) }))
    .sort((a, b) => a.d - b.d)
    .slice(0, 3);
  let best: { n: number; base: number; edge: number; k: number; power: number; value: number } | null = null;
  for (const { t, d } of near) {
    const base = Math.atan2(t.p.y - cueAt.y, t.p.x - cueAt.x);
    // (up to a thin edge either side: 2R off centre at this distance)
    const edge = Math.asin(Math.min(1, (2 * R * 0.9) / Math.max(2 * R, d)));
    for (const k of [0, -0.45, 0.45, -0.85, 0.85]) {
      for (const power of [0.25, 0.48]) {
        const r = play(t.n, base, edge, k, power);
        if (r && (!best || r.value > best.value)) best = { n: t.n, base, edge, k, power, value: r.value };
      }
    }
  }
  if (best) {
    const b = best;
    for (const [dk, dp] of [[-0.2, 1], [0.2, 1], [0, 0.75], [0, 1.3]]) play(b.n, b.base, b.edge, Math.max(-0.9, Math.min(0.9, b.k + dk)), b.power * dp);
  }
  return out;
}

/** Pick a spot for the cue ball when it's in hand. */
function placeCue(state: RulesState, balls: Ball[], random: () => number): Vec {
  const kitchen = state.ballInHand === "kitchen";
  const free = (p: Vec) => onCloth(p, 0.3) && (!kitchen || p.x <= HEAD_X) &&
    balls.every(b => b.n === 0 || b.pocket !== null || Math.hypot(b.p.x - p.x, b.p.y - p.y) > 2 * R + 0.4);
  if (state.breakShot) {
    const p = { x: HEAD_X - 4, y: H / 2 + (random() - 0.5) * 30 };
    return free(p) ? p : { x: HEAD_X - 4, y: H / 2 };
  }
  let best: Vec | null = null, bestScore = -1;
  const consider = (p: Vec) => {
    if (!free(p)) return;
    const c = candidates(state, balls, p);
    const s = c.length ? c[0].score : 0;
    if (s > bestScore) { bestScore = s; best = p; }
  };
  // Straight behind each ball, lined up with each pocket, at a few distances.
  for (const n of legalTargets(state, balls)) {
    const t = balls.find(b => b.n === n)!;
    for (const pk of POCKETS) {
      const dir = norm(sub(pocketTarget(pk.id), t.p));
      for (const d of [14, 26, 45]) consider({ x: t.p.x - dir.x * (2 * R + d), y: t.p.y - dir.y * (2 * R + d) });
    }
  }
  for (let i = 0; i < 30; i++) consider({ x: R + random() * (W - 2 * R), y: R + random() * (H - 2 * R) });
  if (best) return best;
  for (let i = 0; i < 400; i++) {
    const p = { x: R + random() * (kitchen ? HEAD_X - R : W - 2 * R), y: R + random() * (H - 2 * R) };
    if (free(p)) return p;
  }
  return { x: HEAD_X / 2, y: H / 2 };
}

/** @param exact no human wobble on the aim and power (for showing a player the shot) */
export function planShot(state: RulesState, balls: Ball[], level: Level | Tune, random: () => number = Math.random, exact = false): Plan {
  const cfg = typeof level === "string" ? LEVEL_TUNE[level] : level;
  const place = state.ballInHand !== "none" ? placeCue(state, balls, random) : null;
  const cueAt = place ?? balls.find(b => b.n === 0)!.p;

  // The break: hard at the front of the rack.
  if (state.breakShot) {
    const head = balls.filter(b => b.n !== 0 && b.pocket === null).sort((a, b) => a.p.x - b.p.x)[0];
    const angle = Math.atan2(head.p.y - cueAt.y, head.p.x - cueAt.x) + (random() - 0.5) * 0.01;
    return { angle, power: 0.92 + random() * 0.08, spinX: 0, spinY: 0, called: null, place, kind: "break", hard: 0 };
  }

  const blackShot = onBlack(state, balls);
  let tried: Tried[] = [];
  const cands = candidates(state, balls, cueAt).slice(0, cfg.tries);
  const hardOf = new Map<Plan, number>();
  for (const c of cands) {
    const called = blackShot ? c.pocket : null;
    const spins: [number, number][] = cfg.position ? [[0, 0], [0, 0.6], [0, -0.6]] : [[0, 0]];
    const powers = cfg.position ? [c.power, Math.min(1, c.power * 1.35)] : [c.power];
    for (const [sx, sy] of spins) {
      for (const power of powers) {
        const plan: Plan = { angle: c.angle, power, spinX: sx, spinY: sy, called, place, kind: "pot", target: c.target };
        hardOf.set(plan, Math.max(0, Math.min(1, 1 - Math.sqrt(c.score))));
        tried.push(tryShot(state, balls, plan, cfg.position, random));
      }
    }
  }

  // A real safety, where there's another player to leave in trouble: with nothing to pot, or
  // (the best players) rather than a pot that only drops if it's perfect.
  const safety = cfg.safety ?? 0;
  if (safety > 0 && !solo(state)) {
    const best = [...tried].sort((a, b) => b.value - a.value)[0];
    const none = !best || best.value <= 0;
    // (only a pot hard enough to be in doubt is checked)
    const shaky = !none && safety >= 2 && best.value < 100 && (hardOf.get(best.plan) ?? 0) >= 0.45 && !forgiving(state, balls, best.plan, Math.max(0.002, cfg.aimError * 1.6), random);
    if (none || shaky) {
      const safe = safeties(state, balls, cueAt, place, blackShot ? 0 : null, random).sort((a, b) => b.value - a.value)[0];
      // (with nothing on, the least bad safety that doesn't foul; a shaky pot is given up only
      // for a safety that really leaves nothing)
      if (safe && (none ? safe.value > -5 : safe.value >= 0.5)) {
        hardOf.set(safe.plan, 0.6);
        tried = none ? [safe, ...tried] : [{ ...safe, value: best.value + 1 }, ...tried];
      }
    }
  }

  // Nothing to pot: play safe, just hit one of ours without fouling.
  if (!tried.some(t => t.value > 0)) {
    const targets = legalTargets(state, balls).map(n => balls.find(b => b.n === n)!);
    for (const t of targets) {
      const base = Math.atan2(t.p.y - cueAt.y, t.p.x - cueAt.x);
      for (const off of [0, -0.04, 0.04, -0.09, 0.09]) {
        for (const power of [0.3, 0.5]) tried.push(tryShot(state, balls, { angle: base + off, power, spinX: 0, spinY: 0, called: blackShot ? 0 : null, place }, false, random));
      }
    }
  }
  tried = tried.sort((a, b) => b.value - a.value);
  // The easy computer doesn't always pick its best idea.
  const pick = level === "easy" && tried.length > 1 && random() < 0.35 ? tried[1] : tried[0];
  const plan: Plan = pick
    ? { ...pick.plan, kind: pick.plan.kind ?? "safety", hard: hardOf.get(pick.plan) ?? 0.4 }
    : { angle: random() * Math.PI * 2, power: 0.5, spinX: 0, spinY: 0, called: null, place, hard: 0.4 };
  if (exact) return plan;
  // Human-like wobble.
  const gauss = () => (random() + random() + random() - 1.5) / 1.5;
  let wobble = gauss() * cfg.aimError;
  // People mostly miss a cut by hitting it too full (aiming at the ball, not past it), seldom
  // too thin: the more the cut, the more the misses lean that way (no more of them, though).
  const t = plan.kind === "pot" ? balls.find(b => b.n === plan.target) : undefined;
  if (t) {
    let off = Math.atan2(t.p.y - cueAt.y, t.p.x - cueAt.x) - plan.angle;
    off = Math.atan2(Math.sin(off), Math.cos(off));
    const cut = Math.min(1, Math.abs(off) / 0.35);
    // (a thin-side miss often comes out full instead, and never bigger; which, from the miss's own
    // size, so the computer's other choices aren't shifted)
    const coin = (Math.abs(wobble) / (cfg.aimError || 1) * 9973) % 1;
    if (Math.sign(wobble) !== Math.sign(off)) wobble *= coin < 0.5 * cut ? -0.85 : 0.85;
  }
  plan.angle += wobble;
  plan.power = Math.min(1, Math.max(0.08, plan.power * (cfg.force ?? 1) * (1 + gauss() * cfg.powerError)));
  return plan;
}
