/**
 * The league: a season against all five computer players. Six in it (you and the five), each
 * meeting every other once over five rounds of three games. Each round you play one of them, and
 * the other four play each other: those games are settled by how good each is (`STRENGTH`), with
 * a random source so a seeded season plays out the same. A win is 2 points; level on points, the
 * one who won the game between them goes above, and past that the league's order (you first).
 */
import type { Level } from "./ai";

/** Who's in it: 0 is you, then the computer players by level. */
export const LEAGUE_CPUS: Level[] = ["easy", "normal", "wild", "hard", "expert"];
export const LEAGUE_ROUNDS = 5;
/** How good each is, for settling the games you aren't in (a chance in proportion). */
export const STRENGTH: Record<Level, number> = { easy: 1, normal: 2, wild: 2.4, hard: 3.6, expert: 5 };

export interface Fixture { a: number; b: number; winner: number | null }

export interface League {
  /** Each round's three games; in every one, you're `a` in the first. */
  rounds: Fixture[][];
  /** The round being played (LEAGUE_ROUNDS once the season's over). */
  round: number;
}

/** The pairings: the circle method on six, then the rounds ordered so you meet Pip first and Vega last. */
export function newLeague(): League {
  const ids = [0, 1, 2, 3, 4, 5];
  const rounds: Fixture[][] = [];
  for (let r = 0; r < LEAGUE_ROUNDS; r++) {
    const order = [ids[0], ...ids.slice(1).map((_, i) => ids[1 + ((i + r) % 5)])];
    const games: Fixture[] = [];
    for (let k = 0; k < 3; k++) games.push({ a: order[k], b: order[5 - k], winner: null });
    // your game first, with you as a
    games.sort((x, y) => Number(y.a === 0 || y.b === 0) - Number(x.a === 0 || x.b === 0));
    if (games[0].b === 0) games[0] = { a: 0, b: games[0].a, winner: null };
    rounds.push(games);
  }
  rounds.sort((x, y) => x[0].b - y[0].b);
  return { rounds, round: 0 };
}

/** Your opponent this round (1–5), or null once the season's done. */
export const opponentOf = (l: League): number | null => (l.round < LEAGUE_ROUNDS ? l.rounds[l.round][0].b : null);

/** A computer player's level by their place in the league. */
export const levelOf = (id: number): Level => LEAGUE_CPUS[id - 1];

/**
 * Your game this round is done: the result in, the other two games settled, on to the next round.
 * A new league is returned.
 */
export function playRound(l: League, youWon: boolean, random: () => number = Math.random): League {
  if (l.round >= LEAGUE_ROUNDS) return l;
  const rounds = l.rounds.map((games, r) => r !== l.round ? games : games.map((g, i) => {
    if (i === 0) return { ...g, winner: youWon ? 0 : g.b };
    const sa = STRENGTH[levelOf(g.a)], sb = STRENGTH[levelOf(g.b)];
    return { ...g, winner: random() < sa / (sa + sb) ? g.a : g.b };
  }));
  return { rounds, round: l.round + 1 };
}

export interface Standing { id: number; played: number; won: number; points: number; place: number }

/** The table: most points first. */
export function table(l: League): Standing[] {
  const rows: Standing[] = [0, 1, 2, 3, 4, 5].map(id => ({ id, played: 0, won: 0, points: 0, place: 0 }));
  const games = l.rounds.flat().filter(g => g.winner !== null);
  for (const g of games) {
    rows[g.a].played++; rows[g.b].played++;
    rows[g.winner!].won++; rows[g.winner!].points += 2;
  }
  const beat = (x: number, y: number) => games.some(g => g.winner === x && (g.a === y || g.b === y));
  const order = [...rows].sort((x, y) => y.points - x.points || Number(beat(y.id, x.id)) - Number(beat(x.id, y.id)) || x.id - y.id);
  order.forEach((r, i) => { r.place = i + 1; });
  return order;
}

/** What the season pays by where you finish (1st to 6th). */
export const LEAGUE_PRIZES = [500, 200, 80, 0, 0, 0];

/** Is a saved league sound? */
export function validLeague(v: unknown): v is League {
  const l = v as League;
  if (!l || typeof l !== "object" || !Array.isArray(l.rounds) || l.rounds.length !== LEAGUE_ROUNDS) return false;
  if (typeof l.round !== "number" || l.round < 0 || l.round > LEAGUE_ROUNDS) return false;
  return l.rounds.every(r => Array.isArray(r) && r.length === 3 && r.every(g =>
    g && [g.a, g.b].every(n => Number.isInteger(n) && n >= 0 && n <= 5) && (g.winner === null || g.winner === g.a || g.winner === g.b)));
}
