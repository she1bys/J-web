/**
 * One game's numbers for each player, for the results screen: balls potted, the best run (balls
 * in one visit to the table), and how many of their shots put a ball down.
 */
export interface PlayerStats {
  shots: number;
  /** Shots that potted at least one ball, without a foul. */
  scoring: number;
  potted: number;
  fouls: number;
  /** Balls potted so far in this visit, and the most in any visit. */
  run: number;
  best: number;
}

export type MatchStats = [PlayerStats, PlayerStats];

export const newStats = (): MatchStats => [blank(), blank()];
const blank = (): PlayerStats => ({ shots: 0, scoring: 0, potted: 0, fouls: 0, run: 0, best: 0 });

/**
 * Count a shot. `potted`: the object balls that went down; `foul`: the shot was a foul (its balls
 * don't count); `again`: the same player goes on.
 */
export function countShot(stats: MatchStats, seat: 0 | 1, potted: number, foul: boolean, again: boolean): void {
  const s = stats[seat];
  s.shots++;
  if (foul) s.fouls++;
  const good = foul ? 0 : potted;
  if (good) { s.scoring++; s.potted += good; s.run += good; s.best = Math.max(s.best, s.run); }
  if (!again || foul) s.run = 0;
}

/** Shots that potted a ball, in per cent (0 before any shot). */
export const potRate = (s: PlayerStats): number => (s.shots ? Math.round((s.scoring / s.shots) * 100) : 0);

/** A saved game's numbers, or fresh ones if it has none (or they don't look right). */
export function statsOf(v: unknown): MatchStats {
  const ok = (p: unknown): p is PlayerStats => !!p && typeof p === "object" &&
    ["shots", "scoring", "potted", "fouls", "run", "best"].every(k => typeof (p as Record<string, unknown>)[k] === "number");
  return Array.isArray(v) && v.length === 2 && ok(v[0]) && ok(v[1]) ? [{ ...v[0] }, { ...v[1] }] : newStats();
}
