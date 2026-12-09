/**
 * Killer: the pub game for two to six on one table. Everyone starts with three lives and plays one
 * shot a turn, in order. Pot a ball (without a foul) and you're safe; miss, or foul, and you lose a
 * life. Lose your last and you're out. The last one left wins. The table is racked again whenever
 * it's cleared, and the break is a shot like any other.
 */

export const KILLER_LIVES = 3;
export const KILLER_MIN = 2, KILLER_MAX = 6;

export interface Killer {
  players: string[];
  lives: number[];
  /** Whose shot it is. */
  turn: number;
}

export const newKiller = (players: string[], lives = KILLER_LIVES): Killer =>
  ({ players: [...players], lives: players.map(() => lives), turn: 0 });

/** The players still in. */
export const alive = (k: Killer): number[] => k.lives.flatMap((l, i) => (l > 0 ? [i] : []));

/** The winner, once only one is left (null before). */
export function winnerOf(k: Killer): number | null {
  const left = alive(k);
  return left.length === 1 ? left[0] : null;
}

/** A shot played: a life lost if nothing went down or it was a foul, then the next player still in. */
export function killerShot(k: Killer, potted: boolean, foul: boolean): { next: Killer; lost: boolean; out: boolean } {
  const lost = foul || !potted;
  const lives = k.lives.map((l, i) => (i === k.turn && lost ? l - 1 : l));
  const out = lost && lives[k.turn] === 0;
  const n = k.players.length;
  let turn = k.turn;
  for (let step = 1; step <= n; step++) {
    const i = (k.turn + step) % n;
    if (lives[i] > 0) { turn = i; break; }
  }
  return { next: { ...k, lives, turn }, lost, out };
}
