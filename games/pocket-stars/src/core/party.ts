/**
 * The party cup: four players on one device, knocked out two at a time. Semifinal 1 is the first
 * two names, semifinal 2 the other two, and the winners meet in the final.
 */

export interface Party {
  /** Four names, in the order given. */
  players: string[];
  /** Who won each match (a player's index), or null until it's played: semifinals 1 and 2, final. */
  winners: (number | null)[];
}

export const PARTY_ROUNDS = ["Semifinal 1", "Semifinal 2", "Final"];

export const newParty = (players: string[]): Party => ({ players: players.slice(0, 4), winners: [null, null, null] });

/** The two players (by index) in match `i`, or null while they aren't known yet. */
export function pairing(p: Party, i: number): [number, number] | null {
  if (i === 0) return [0, 1];
  if (i === 1) return [2, 3];
  const [a, b] = p.winners;
  return i === 2 && a !== null && b !== null ? [a, b] : null;
}

/** The next match to play, or null when the cup's won. */
export function nextMatch(p: Party): number | null {
  for (let i = 0; i < 3; i++) if (p.winners[i] === null && pairing(p, i)) return i;
  return null;
}

/** Match `i` won by the player in seat `seat` (0: the first named in it). */
export function decide(p: Party, i: number, seat: 0 | 1): Party {
  const pair = pairing(p, i);
  if (!pair || p.winners[i] !== null) return p;
  const winners = [...p.winners];
  winners[i] = pair[seat];
  return { players: [...p.players], winners };
}

/** The winner of the final, if it's been played. */
export const champion = (p: Party): number | null => p.winners[2] ?? null;
