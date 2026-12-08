import { describe, expect, it } from "vitest";
import { planShot } from "../src/core/ai";
import { CHALLENGES, challengeMatch, starsFor } from "../src/core/challenges";
import { finishShot } from "../src/core/match";
import { cloneBalls, simulate, strike } from "../src/core/physics";
import { R, onCloth } from "../src/core/table";

/** A repeatable random number source. */
const seeded = (seed: number) => () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648);

/** Play a challenge with the hard computer; the shots it took, or null if it failed. */
function solve(id: number, seed: number): number | null {
  const m = challengeMatch(id);
  const random = seeded(seed);
  for (let i = 0; i < 30 && m.rules.winner === null; i++) {
    const plan = planShot(m.rules, m.balls, "hard", random);
    const before = cloneBalls(m.balls);
    strike(m.balls[0], plan.angle, plan.power, plan.spinX, plan.spinY);
    const events = simulate(m.balls);
    finishShot(m, before, events, plan.called, ["You", ""]);
  }
  return m.rules.winner === 0 ? m.shots : null;
}

describe("challenges", () => {
  CHALLENGES.forEach((c, id) => {
    it(`${id + 1}. ${c.name}: set up fairly`, () => {
      const m = challengeMatch(id);
      for (const b of m.balls) expect(onCloth(b.p), `ball ${b.n} on the cloth`).toBe(true);
      for (const a of m.balls) for (const b of m.balls) {
        if (a.n < b.n) expect(Math.hypot(a.p.x - b.p.x, a.p.y - b.p.y), `${a.n} and ${b.n} apart`).toBeGreaterThanOrEqual(2 * R);
      }
      expect(c.shots).toBeGreaterThan(c.par);
      expect(m.rules.shotsLeft).toBe(c.shots);
    });

    it(`${id + 1}. ${c.name}: the hard computer can clear it in its shots`, () => {
      let cleared = 0;
      const tries: (number | null)[] = [];
      for (let seed = 1; seed <= 4; seed++) { const r = solve(id, seed * 7919); tries.push(r); if (r !== null) cleared++; }
      process.stderr.write(`${c.name}: ${JSON.stringify(tries)} (par ${c.par}, shots ${c.shots})\n`);
      expect(cleared).toBeGreaterThanOrEqual(2);
    }, 120000);
  });

  it("gives stars for fewer shots", () => {
    const c = CHALLENGES[4];
    expect(starsFor(c, true, c.par)).toBe(3);
    expect(starsFor(c, true, c.par + 1)).toBe(2);
    expect(starsFor(c, true, c.par + 2)).toBe(1);
    expect(starsFor(c, false, 1)).toBe(0);
  });
});
