import { STEP, anyMoving, cloneBalls, step, strike, type Ball, type SimEvent } from "./physics";
import { POCKETS, R, type Vec } from "./table";

/**
 * Why a pot missed. The physics plays a shot out the same way every time, so the shot is played
 * again here, watching the moment the cue ball meets the first ball: the way that ball leaves,
 * against the line to the pocket it was nearest to heading for, says whether it was cut too thin
 * or too full (and by how much); a ball sent dead on line that still stayed up was short of pace
 * or rattled in the jaws.
 */

export type MissFix = "thinner" | "fuller" | "other-side" | "pace" | "jaws";

export interface MissNote {
  ball: number;
  pocket: number;
  /** How far the ball's line was from the pocket's, in degrees. */
  off: number;
  fix: MissFix;
  text: string;
}

/** Pockets further off the ball's line than this weren't what it was played at. */
const AIMED_AT = (20 * Math.PI) / 180;

const ang = (v: Vec) => Math.atan2(v.y, v.x);
/** a − b, turned into (−π, π]. */
const turn = (a: number, b: number) => {
  let d = a - b;
  while (d <= -Math.PI) d += 2 * Math.PI;
  while (d > Math.PI) d -= 2 * Math.PI;
  return d;
};
const deg = (r: number) => (r * 180) / Math.PI;

/**
 * Play the shot (the table as struck, and the stroke) and say why the first ball hit didn't drop.
 * `pocket`: the one it was meant for, when that's known (the cut trainer's lit pocket).
 * Null when there's nothing to say: it went in, nothing was hit, the cue ball went off a cushion
 * first, another ball got in the way, or the ball wasn't sent at any pocket.
 */
export function missNote(balls: Ball[], aim: number, power: number, spinX = 0, spinY = 0, pocket: number | null = null): MissNote | null {
  const sim = cloneBalls(balls);
  const cue = sim.find(b => b.n === 0);
  if (!cue || cue.pocket !== null) return null;
  strike(cue, aim, power, spinX, spinY);
  const events: SimEvent[] = [];
  let obj: Ball | null = null;
  let from: Vec = { x: 0, y: 0 }, out: Vec = { x: 0, y: 0 }, came: Vec = { x: 0, y: 0 };
  let after = 0;
  const limit = Math.ceil(25 / STEP);
  for (let i = 0; i < limit && anyMoving(sim); i++) {
    const v = { ...cue.v }, n0 = events.length;
    step(sim, STEP, events);
    if (obj) continue;
    for (const e of events.slice(n0)) {
      if (e.kind === "rail" && e.ball === 0) return null;
      if (e.kind === "hit" && (e.a === 0 || e.b === 0)) {
        obj = sim.find(b => b.n === (e.a === 0 ? e.b : e.a))!;
        from = { ...obj.p }; out = { ...obj.v }; came = v;
        after = events.indexOf(e) + 1;
        break;
      }
    }
  }
  if (!obj) return null;
  const n = obj.n;
  const later = events.slice(after);
  if (later.some(e => e.kind === "pocket" && e.ball === n)) return null;
  // knocked off its line by another ball on the way: nothing to learn about the cut
  if (later.some(e => e.kind === "hit" && (e.a === n || e.b === n) && e.a !== 0 && e.b !== 0)) return null;
  if (Math.hypot(out.x, out.y) < 1) return null;

  const dir = ang(out);
  let best: { id: number; d: number; dist: number; corner: boolean } | null = null;
  for (const p of POCKETS) {
    if (pocket !== null && p.id !== pocket) continue;
    const to = { x: p.mouth.x - from.x, y: p.mouth.y - from.y };
    const d = turn(ang(to), dir);
    if (Math.abs(d) < AIMED_AT && (!best || Math.abs(d) < Math.abs(best.d))) best = { id: p.id, d, dist: Math.hypot(to.x, to.y), corner: p.corner };
  }
  if (!best) return null;
  const off = deg(Math.abs(best.d));
  // the room the ball's centre has to drop: about a ball's width at a corner, less at the side
  const room = Math.atan((best.corner ? 1.05 : 0.8) * R / Math.max(best.dist, 1));
  const name = `The ${n === 8 ? "black" : n}`;
  if (Math.abs(best.d) <= room) {
    const end = obj.p, mouth = POCKETS[best.id].mouth;
    const short = Math.hypot(end.x - mouth.x, end.y - mouth.y) > 2 * R && Math.hypot(end.x - from.x, end.y - from.y) < best.dist;
    return short
      ? { ball: n, pocket: best.id, off, fix: "pace", text: `${name} was on line but stopped short: a bit more pace.` }
      : { ball: n, pocket: best.id, off, fix: "jaws", text: `${name} was on line but rattled in the jaws: softer, or a hair straighter at the middle.` };
  }
  // which side of the cue ball's path each line is, and how far round
  const path = ang(came);
  const got = turn(dir, path), want = turn(dir + best.d, path);
  const tiny = (1 * Math.PI) / 180;
  let fix: MissFix;
  if (Math.sign(got) !== Math.sign(want) && Math.abs(got) > tiny && Math.abs(want) > tiny) fix = "other-side";
  else fix = Math.abs(want) > Math.abs(got) ? "thinner" : "fuller";
  const by = off < 1 ? off.toFixed(1) : off.toFixed(0);
  const text = fix === "other-side"
    ? `${name} went the wrong side of the pocket: cut it the other way.`
    : `${name} missed by ${by}°: hit it a touch ${fix}.`;
  return { ball: n, pocket: best.id, off, fix, text };
}
