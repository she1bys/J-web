import { rack, rackNine, rackSpots, rackTen, type Ball, type SimEvent } from "./physics";
import { judge, newRules, summarize, type Outcome, type RulesState, type Seat, type Variant } from "./rules";
import { FOOT, HEAD_X, H, R, W, onCloth, type Vec } from "./table";

/** One rack: the balls and the rules state, with the bookkeeping between shots. */
export interface Match {
  balls: Ball[];
  rules: RulesState;
  shots: number;
}

export function newMatch(first: Seat = 0, random: () => number = Math.random, game: Variant = "eight"): Match {
  return { balls: game === "nine" ? rackNine(random) : game === "ten" ? rackTen(random) : rack(random), rules: newRules(first, game), shots: 0 };
}

/** Is there room for a ball centre here? */
export function isFree(balls: Ball[], p: Vec, ignore = -1): boolean {
  return balls.every(b => b.n === ignore || b.pocket !== null || Math.hypot(b.p.x - p.x, b.p.y - p.y) >= 2 * R + 0.05);
}

/** May the cue ball be put down here? */
export function canPlace(m: Match, p: Vec): boolean {
  if (!onCloth(p)) return false;
  if (m.rules.ballInHand === "kitchen" && p.x > HEAD_X) return false;
  return isFree(m.balls, p, 0);
}

/** The nearest free place for a ball along a line from `from` (used to put balls back on the table). */
export function freeSpot(balls: Ball[], from: Vec, ignore: number, dir: Vec = { x: 1, y: 0 }): Vec {
  for (let d = 0; d < W; d += 0.5) {
    for (const sign of [1, -1]) {
      const p = { x: from.x + dir.x * d * sign, y: from.y + dir.y * d * sign };
      if (onCloth(p) && isFree(balls, p, ignore)) return p;
    }
  }
  return { ...from };
}

/** Free table (practice): may ball `n` be put down here? Anywhere on the cloth clear of the others. */
export function canMove(m: Match, n: number, p: Vec): boolean {
  return onCloth(p) && isFree(m.balls, p, n);
}

/** Free table: put a potted ball back on the table, on the foot spot or the nearest free place to it. */
export function bringBack(m: Match, n: number): boolean {
  const ball = m.balls.find(b => b.n === n);
  if (!ball || ball.pocket === null) return false;
  ball.pocket = null;
  ball.v = { x: 0, y: 0 }; ball.s = { x: 0, y: 0 }; ball.e = 0;
  ball.p = freeSpot(m.balls, FOOT, n);
  m.rules = { ...m.rules, arranged: true };
  return true;
}

/** Position drills: is the cue ball (on the table) stopped in the ring? */
export const inTarget = (t: { x: number; y: number; r: number }, cue: Ball): boolean =>
  cue.pocket === null && Math.hypot(cue.p.x - t.x, cue.p.y - t.y) <= t.r;

/** Clamp a wished-for cue ball spot into the allowed area. */
export function clampPlacement(m: Match, p: Vec): Vec {
  const maxX = m.rules.ballInHand === "kitchen" ? HEAD_X : W - R;
  return { x: Math.min(maxX, Math.max(R, p.x)), y: Math.min(H - R, Math.max(R, p.y)) };
}

/**
 * Score a finished shot and get the table ready for the next one.
 * @param before the balls as they were when the shot was struck
 */
export function finishShot(m: Match, before: Ball[], events: SimEvent[], called: number | null, names: [string, string]): Outcome {
  let out = judge(m.rules, before, summarize(events), called, names);
  // a position drill: clearing the table isn't enough, the cue ball must stop in the ring too
  const t = out.state.target;
  if (t && out.state.winner === 0 && !inTarget(t, m.balls[0])) {
    out = { ...out, state: { ...out.state, winner: 1 }, again: false, message: "Potted, but the cue ball missed the ring!" };
  }
  m.rules = out.state;
  m.shots++;
  if (out.respot !== null) {
    const ball = m.balls.find(b => b.n === out.respot)!;
    ball.pocket = null;
    ball.v = { x: 0, y: 0 }; ball.s = { x: 0, y: 0 }; ball.e = 0;
    ball.p = freeSpot(m.balls, FOOT, ball.n);
  }
  const cue = m.balls.find(b => b.n === 0)!;
  if (cue.pocket !== null) {
    cue.pocket = null;
    cue.p = freeSpot(m.balls, { x: HEAD_X, y: H / 2 }, 0, { x: 0, y: 1 });
  }
  if (out.state.game === "straight" && out.state.winner === null && m.balls.filter(b => b.n !== 0 && b.pocket === null).length <= 1) {
    const moved = rerack(m);
    out = { ...out, state: m.rules, message: [out.message, `Re-rack!${moved ? " The cue ball goes behind the line." : ""}`].filter(Boolean).join(" ") };
  }
  return out;
}

/**
 * Straight pool: one ball left, so the other fourteen go back in the triangle, the apex left empty.
 * The ball left (and the cue ball) stay where they are, unless they're in the way: the ball goes
 * to the head spot, the cue ball in hand behind the line. True if the cue ball had to move.
 */
export function rerack(m: Match): boolean {
  const spots = rackSpots();
  const inRack = (p: Vec) => spots.some(s => Math.hypot(s.x - p.x, s.y - p.y) < 2 * R + 0.1);
  const last = m.balls.find(b => b.n !== 0 && b.pocket === null);
  if (last && inRack(last.p)) last.p = freeSpot(m.balls, { x: HEAD_X / 2, y: H / 2 }, last.n, { x: 0, y: 1 });
  const cue = m.balls.find(b => b.n === 0)!;
  let moved = false;
  if (inRack(cue.p)) {
    moved = true;
    cue.p = freeSpot(m.balls, { x: HEAD_X / 2, y: H / 2 }, 0, { x: 0, y: 1 });
    m.rules = { ...m.rules, ballInHand: "kitchen" };
  }
  const down = m.balls.filter(b => b.n !== 0 && b.pocket !== null).sort((a, b) => a.n - b.n);
  // (the last two down with one shot: all fifteen go back, the apex filled too)
  const from = down.length >= spots.length ? 0 : 1;
  down.forEach((b, i) => {
    b.pocket = null;
    b.v = { x: 0, y: 0 }; b.s = { x: 0, y: 0 }; b.e = 0;
    b.p = { ...spots[i + from] };
  });
  return moved;
}
