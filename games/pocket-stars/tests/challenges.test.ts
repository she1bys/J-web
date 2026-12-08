import { describe, expect, it } from "vitest";
import { planShot } from "../src/core/ai";
import { CHALLENGES, challengeMatch, dailyChallenge, dayKey, starsFor, type Challenge } from "../src/core/challenges";
import { finishShot } from "../src/core/match";
import { cloneBalls, simulate, strike } from "../src/core/physics";
import { R, onCloth } from "../src/core/table";

/** A repeatable random number source. */
const seeded = (seed: number) => () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648);

/** Play a challenge with the hard computer; the shots it took, or null if it failed. */
const solve = (id: number, seed: number) => solveWith(CHALLENGES[id], seed);

function solveWith(c: Challenge, seed: number): number | null {
  const m = challengeMatch(c);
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

describe("the daily challenge", () => {
  const days = Array.from({ length: 24 }, (_, i) => dayKey(new Date(2026, 11, 1 + i * 3)));

  it("is the same all day, and different from day to day", () => {
    expect(dailyChallenge("2026-12-08")).toEqual(dailyChallenge("2026-12-08"));
    expect(dailyChallenge("2026-12-08")).not.toEqual(dailyChallenge("2026-12-09"));
    expect(dayKey(new Date(2026, 11, 8))).toBe("2026-12-08");
  });

  it("is set up fairly every day", () => {
    for (const day of days) {
      const c = dailyChallenge(day);
      const m = challengeMatch(c);
      expect(c.balls.length).toBeGreaterThanOrEqual(3);
      for (const b of m.balls) expect(onCloth(b.p), `${day}: ball ${b.n} on the cloth`).toBe(true);
      for (const a of m.balls) for (const b of m.balls) {
        if (a.n < b.n) expect(Math.hypot(a.p.x - b.p.x, a.p.y - b.p.y), `${day}: ${a.n} and ${b.n}`).toBeGreaterThanOrEqual(2 * R);
      }
    }
  });

  it("can nearly always be cleared by the hard computer", () => {
    let cleared = 0;
    const misses: string[] = [];
    for (const day of days) {
      const c = dailyChallenge(day);
      let ok = false;
      for (let seed = 1; seed <= 2 && !ok; seed++) ok = solveWith(c, seed * 31) !== null;
      if (ok) cleared++; else misses.push(day);
    }
    process.stderr.write(`daily: ${cleared}/${days.length} cleared; not: ${misses.join(", ")}\n`);
    expect(cleared / days.length).toBeGreaterThanOrEqual(0.8);
  }, 300000);
});
