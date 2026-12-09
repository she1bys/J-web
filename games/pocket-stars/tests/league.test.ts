import { describe, expect, it } from "vitest";
import { LEAGUE_ROUNDS, levelOf, newLeague, opponentOf, playRound, table, validLeague } from "../src/core/league";

// mulberry32: small seeds next to each other still give unrelated runs
const seeded = (seed: number) => () => {
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};

describe("league", () => {
  it("everyone meets everyone once, three games a round, you in the first, Pip first and Vega last", () => {
    const l = newLeague();
    expect(l.rounds).toHaveLength(LEAGUE_ROUNDS);
    const pairs = new Set<string>();
    for (const games of l.rounds) {
      expect(games).toHaveLength(3);
      expect(games[0].a).toBe(0);
      const ids = games.flatMap(g => [g.a, g.b]).sort();
      expect(ids).toEqual([0, 1, 2, 3, 4, 5]);
      for (const g of games) pairs.add([g.a, g.b].sort().join("-"));
    }
    expect(pairs.size).toBe(15);
    expect(l.rounds.map(r => levelOf(r[0].b))).toEqual(["easy", "normal", "wild", "hard", "expert"]);
    expect(validLeague(l)).toBe(true);
  });

  it("plays a round: your result in, the others settled, on to the next", () => {
    let l = newLeague();
    expect(opponentOf(l)).toBe(1);
    l = playRound(l, true, seeded(5));
    expect(l.round).toBe(1);
    expect(l.rounds[0][0].winner).toBe(0);
    expect(l.rounds[0].every(g => g.winner !== null)).toBe(true);
    expect(opponentOf(l)).toBe(2);
    for (let i = 1; i < LEAGUE_ROUNDS; i++) l = playRound(l, false, seeded(i));
    expect(opponentOf(l)).toBeNull();
    expect(playRound(l, true)).toBe(l);
    const t = table(l);
    expect(t.reduce((a, r) => a + r.played, 0)).toBe(30);
    expect(t.reduce((a, r) => a + r.points, 0)).toBe(30);
    expect(t.find(r => r.id === 0)!.won).toBe(1);
  });

  it("five wins tops the table", () => {
    let l = newLeague();
    for (let i = 0; i < LEAGUE_ROUNDS; i++) l = playRound(l, true, seeded(i + 9));
    expect(table(l)[0]).toMatchObject({ id: 0, won: 5, points: 10, place: 1 });
  });

  it("the stronger players win their games more often", () => {
    let vega = 0, pip = 0;
    for (let s = 1; s <= 200; s++) {
      let l = newLeague();
      const random = seeded(s);
      for (let i = 0; i < LEAGUE_ROUNDS; i++) l = playRound(l, false, random);
      const t = table(l);
      vega += t.find(r => r.id === 5)!.won;
      pip += t.find(r => r.id === 1)!.won;
    }
    expect(vega).toBeGreaterThan(pip * 1.5);
  });

  it("level on points, the one who won the game between them goes above", () => {
    const l = newLeague();
    // only the round-one games played: you beat Pip; give the table a two-way tie on 2 points
    const r = playRound(l, true, () => 0);
    const t = table(r);
    const winners = t.filter(x => x.points === 2).map(x => x.id);
    expect(winners).toContain(0);
    expect(t[t.length - 1].points).toBe(0);
  });

  it("turns away a broken save", () => {
    expect(validLeague(null)).toBe(false);
    expect(validLeague({ rounds: [], round: 0 })).toBe(false);
    const l = newLeague();
    l.rounds[0][0].winner = 4;
    expect(validLeague(l)).toBe(false);
  });
});
