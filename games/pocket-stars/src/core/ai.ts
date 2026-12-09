import { G, MU_ROLL, cloneBalls, powerFor, simulate, strike, traceShot, type Ball } from "./physics";
import { judge, legalTargets, onBlack, solo, summarize, type RulesState } from "./rules";
import { HEAD_X, H, POCKETS, R, W, onCloth, type Vec } from "./table";

/**
 * The computer player. It looks at every legal ball and pocket, keeps the shots with a clear
 * path and a sensible cut, tries the best few on a copy of the table, and plays the one that
 * pots a ball and leaves the cue ball somewhere useful. Easier levels look at fewer options and
 * aim less precisely.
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
}

/**
 * How each computer player plays: how many pots it weighs, how far its aim and its power wander,
 * whether it plays for the next shot, and (`force`) how much harder than it should it hits.
 */
export interface Tune { tries: number; aimError: number; powerError: number; position: boolean; force?: number }

export const LEVEL_TUNE: Record<Level, Tune> = {
  easy: { tries: 4, aimError: 0.022, powerError: 0.18, position: false },
  normal: { tries: 8, aimError: 0.008, powerError: 0.08, position: true },
  // Blaze sees the pots well enough, then hits them far too hard: balls everywhere
  wild: { tries: 10, aimError: 0.0055, powerError: 0.1, position: false, force: 1.45 },
  hard: { tries: 14, aimError: 0.0025, powerError: 0.03, position: true },
  // Vega weighs everything, misses almost nothing and always thinks a shot ahead
  expert: { tries: 22, aimError: 0.0011, powerError: 0.018, position: true },
};

const SIM_DT = 1 / 800;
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

interface Tried { plan: Plan; value: number }

function tryShot(state: RulesState, balls: Ball[], plan: Plan, position: boolean, random: () => number): Tried {
  const sim = cloneBalls(balls);
  const cue = sim.find(b => b.n === 0)!;
  if (plan.place) cue.p = { ...plan.place };
  const before = cloneBalls(sim);
  strike(cue, plan.angle, plan.power, plan.spinX, plan.spinY);
  const events = simulate(sim, 14, SIM_DT);
  const summary = summarize(events);
  const out = judge(state, before, summary, plan.called);
  // (on your own the table is always yours again: what counts is a ball going down)
  const scored = solo(state) ? summary.pocketed.some(p => p.ball !== 0) : out.again;
  let value: number;
  if (out.state.winner !== null) value = out.state.winner === state.turn ? 100 : -100;
  else if (out.foul) value = -10;
  else if (scored) value = 5 + (position ? leaveScore(out.state, sim) * 4 : 0) + random() * 0.05;
  else value = 0;
  return { plan, value };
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
    return { angle, power: 0.92 + random() * 0.08, spinX: 0, spinY: 0, called: null, place };
  }

  const blackShot = onBlack(state, balls);
  let tried: Tried[] = [];
  const cands = candidates(state, balls, cueAt).slice(0, cfg.tries);
  for (const c of cands) {
    const called = blackShot ? c.pocket : null;
    const spins: [number, number][] = cfg.position ? [[0, 0], [0, 0.6], [0, -0.6]] : [[0, 0]];
    const powers = cfg.position ? [c.power, Math.min(1, c.power * 1.35)] : [c.power];
    for (const [sx, sy] of spins) {
      for (const power of powers) tried.push(tryShot(state, balls, { angle: c.angle, power, spinX: sx, spinY: sy, called, place }, cfg.position, random));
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
    ? { ...pick.plan }
    : { angle: random() * Math.PI * 2, power: 0.5, spinX: 0, spinY: 0, called: null, place };
  if (exact) return plan;
  // Human-like wobble.
  const gauss = () => (random() + random() + random() - 1.5) / 1.5;
  plan.angle += gauss() * cfg.aimError;
  plan.power = Math.min(1, Math.max(0.08, plan.power * (cfg.force ?? 1) * (1 + gauss() * cfg.powerError)));
  return plan;
}
