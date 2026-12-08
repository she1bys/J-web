/**
 * Time attack (practice): three minutes to pot as many balls as you can. The clock starts with
 * the break; a cleared table is racked again; a scratch costs ten seconds. When the time is up a
 * shot still rolling plays out, and what it pots counts.
 */

export const TIME_ATTACK = 180;
export const SCRATCH_COST = 10;

export interface TimeAttack {
  /** Seconds left (never below 0). */
  left: number;
  /** Has the clock started (the first break struck)? */
  started: boolean;
  /** Balls potted so far, and racks cleared. */
  potted: number;
  racks: number;
  /** Shots played, and scratches. */
  shots: number;
  scratches: number;
  /** Time's up (the result is in once the last shot has stopped). */
  over: boolean;
}

export const newTimeAttack = (): TimeAttack => ({ left: TIME_ATTACK, started: false, potted: 0, racks: 0, shots: 0, scratches: 0, over: false });

/** Run the clock on by `dt` seconds (only once it's started). True when this runs it out. */
export function runClock(t: TimeAttack, dt: number): boolean {
  if (!t.started || t.over || t.left <= 0) return false;
  t.left = Math.max(0, t.left - dt);
  return t.left === 0;
}

/** A shot played: what it potted, and whether the cue ball went down. Returns the seconds it cost. */
export function countTimedShot(t: TimeAttack, potted: number, scratched: boolean, cleared: boolean): number {
  t.shots++;
  t.potted += potted;
  if (cleared) t.racks++;
  if (!scratched) return 0;
  t.scratches++;
  const cost = Math.min(t.left, SCRATCH_COST);
  t.left -= cost;
  return cost;
}

/** The clock as it's shown: 2:05, or tenths in the last ten seconds (9.4). */
export function clockText(left: number): string {
  if (left < 10) return (Math.ceil(left * 10) / 10).toFixed(1);
  const s = Math.ceil(left);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}
