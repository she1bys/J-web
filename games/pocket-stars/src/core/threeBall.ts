/**
 * 3-ball: a quick game for one to four players, scored like golf. Each player in turn breaks a
 * rack of three and clears it; every shot is a stroke and every foul (a scratch, or missing
 * everything) costs one more. The fewest strokes wins. On your own it's a score to beat.
 */
import { newBall, type Ball } from "./physics";
import { FOOT, H, R, W } from "./table";

export const THREE_PLAYERS = 4;

export interface ThreeBall {
  players: string[];
  /** Each player's strokes, once they've cleared their rack. */
  scores: (number | null)[];
}

export const newThreeBall = (players: string[]): ThreeBall => ({ players: [...players], scores: players.map(() => null) });

/** Whose rack is next (null once everyone's played). */
export function upNext(t: ThreeBall): number | null {
  const i = t.scores.findIndex(s => s === null);
  return i < 0 ? null : i;
}

/** Strokes for a rack: every shot, and one more for every foul. */
export const strokesOf = (shots: number, fouls: number): number => shots + fouls;

/** A player's rack is done: their score is in. */
export function score(t: ThreeBall, player: number, strokes: number): ThreeBall {
  return { ...t, scores: t.scores.map((s, i) => (i === player ? strokes : s)) };
}

/** The table so far, fewest strokes first; players level share a place. */
export function standings(t: ThreeBall): { name: string; strokes: number; place: number }[] {
  const done = t.players.flatMap((name, i) => (t.scores[i] === null ? [] : [{ name, strokes: t.scores[i]!, i }]));
  done.sort((a, b) => a.strokes - b.strokes || a.i - b.i);
  return done.map(d => ({ name: d.name, strokes: d.strokes, place: 1 + done.findIndex(e => e.strokes === d.strokes) }));
}

/** The winners: everyone on the fewest strokes (more than one is a tie). */
export function leaders(t: ThreeBall): string[] {
  const s = standings(t);
  return s.filter(e => e.place === 1).map(e => e.name);
}

/** Three balls in a small triangle, the front one on the foot spot, the cue ball in the kitchen. */
export function rackThree(random: () => number = Math.random): Ball[] {
  const ns = [1, 2, 3];
  for (let i = ns.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [ns[i], ns[j]] = [ns[j], ns[i]];
  }
  const gap = 0.02;
  const dx = Math.sqrt(3) * (R + gap);
  const balls: Ball[] = [newBall(0, W / 4, H / 2)];
  balls.push(newBall(ns[0], FOOT.x, FOOT.y));
  balls.push(newBall(ns[1], FOOT.x + dx, FOOT.y - (R + gap)));
  balls.push(newBall(ns[2], FOOT.x + dx, FOOT.y + (R + gap)));
  return balls.sort((a, b) => a.n - b.n);
}
