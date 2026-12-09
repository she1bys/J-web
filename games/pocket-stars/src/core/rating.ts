import { LEVEL_TUNE, type Level, type Tune } from "./ai";

/**
 * Your rating: an Elo number that every game against the computer moves. Each computer player has
 * a fixed rating; beat one rated above you and yours goes up a lot, lose to one below you and it
 * drops a lot. The matched opponent plays at exactly your rating, its aim and power blended
 * between the two players either side of it, so it keeps pace as you get better.
 */

export const START_RATING = 1000;
/** Ratings never go below this (the matched opponent's weakest). */
export const FLOOR = 600;

export const LEVEL_RATING: Record<Level, number> = { easy: 800, normal: 1100, wild: 1200, hard: 1400, expert: 1700 };

/** The players the matched opponent is blended from, weakest first (Blaze's wild hitting is a style, not a strength). */
const LADDER: Level[] = ["easy", "normal", "hard", "expert"];

/** The chance the player rated `a` beats the one rated `b`. */
export function expected(a: number, b: number): number {
  return 1 / (1 + 10 ** ((b - a) / 400));
}

/** How far one game can move you: more while the rating is still finding its level. */
export function kFactor(games: number): number {
  return games < 10 ? 40 : 24;
}

/** Your new rating after a game against a player rated `opp`. */
export function rate(rating: number, opp: number, won: boolean, games: number): number {
  return Math.max(FLOOR, Math.round(rating + kFactor(games) * ((won ? 1 : 0) - expected(rating, opp))));
}

const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const glerp = (a: number, b: number, t: number) => a * (b / a) ** t;

/**
 * How a computer player rated `rating` plays. Between two of the ladder it is a blend of them
 * (aim and power error blended on a log scale, since halving the wobble is a step up wherever
 * you are); below Pip it wobbles more than Pip, down to the floor; above Vega it is Vega.
 */
export function tuneFor(rating: number): Tune {
  const r = Math.max(FLOOR, Math.min(LEVEL_RATING.expert, rating));
  let i = LADDER.findIndex((_, k) => k === LADDER.length - 2 || r <= LEVEL_RATING[LADDER[k + 1]]);
  i = Math.max(0, i);
  const lo = LADDER[i], hi = LADDER[i + 1];
  const t = (r - LEVEL_RATING[lo]) / (LEVEL_RATING[hi] - LEVEL_RATING[lo]);
  const a = LEVEL_TUNE[lo], b = LEVEL_TUNE[hi];
  return {
    tries: Math.max(2, Math.round(lerp(a.tries, b.tries, t))),
    aimError: glerp(a.aimError, b.aimError, t),
    powerError: glerp(a.powerError, b.powerError, t),
    position: t >= 0.5 ? b.position : a.position,
    safety: t >= 0.5 ? b.safety : a.safety,
  };
}

/** Which character sits in the matched opponent's chair: the ladder player nearest the rating. */
export function faceFor(rating: number): Level {
  return LADDER.reduce((best, l) => (Math.abs(LEVEL_RATING[l] - rating) < Math.abs(LEVEL_RATING[best] - rating) ? l : best));
}

/** A word for where a rating sits, for the menus. */
export function ratingBand(rating: number): string {
  return rating < 850 ? "Beginner" : rating < 1050 ? "Club" : rating < 1250 ? "Good" : rating < 1450 ? "Strong" : rating < 1650 ? "Expert" : "Master";
}
