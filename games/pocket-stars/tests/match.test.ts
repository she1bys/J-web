import { describe, expect, it } from "vitest";
import { planShot, type Level } from "../src/core/ai";
import { finishShot, newMatch } from "../src/core/match";
import { cloneBalls, simulate, strike } from "../src/core/physics";

const seeded = (seed: number) => () => ((seed = (seed * 16807) % 2147483647) / 2147483647);

function playOut(levels: [Level, Level], seed: number) {
  const random = seeded(seed);
  const m = newMatch(0, random);
  let fouls = 0;
  while (m.rules.winner === null && m.shots < 200) {
    const plan = planShot(m.rules, m.balls, levels[m.rules.turn], random);
    const cue = m.balls.find(b => b.n === 0)!;
    if (plan.place) cue.p = { ...plan.place };
    const before = cloneBalls(m.balls);
    strike(cue, plan.angle, plan.power, plan.spinX, plan.spinY);
    const out = finishShot(m, before, simulate(m.balls), plan.called, ["A", "B"]);
    if (out.foul) fouls++;
  }
  return { m, fouls };
}

describe("a whole game", () => {
  it("computer against computer always finishes with a winner", () => {
    for (const seed of [1, 2, 3]) {
      const { m } = playOut(["hard", "normal"], seed);
      expect(m.rules.winner, `seed ${seed}`).not.toBeNull();
      expect(m.shots).toBeLessThan(200);
    }
  }, 60_000);

  it("the hard computer wins most games against the easy one", () => {
    // twenty games (every one seeded, so the result is the same each run), each starting in turn
    let hard = 0;
    for (let seed = 10; seed < 30; seed++) {
      const { m } = playOut(seed % 2 ? ["hard", "easy"] : ["easy", "hard"], seed);
      if (m.rules.winner === (seed % 2 ? 0 : 1)) hard++;
    }
    expect(hard).toBeGreaterThanOrEqual(12);
  }, 300_000);
});
