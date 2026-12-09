import { describe, expect, it } from "vitest";
import { candidates, planShot, type Tune } from "../src/core/ai";
import { cloneBalls, newBall, simulate, strike, type Ball } from "../src/core/physics";
import { judge, newRules, summarize, type RulesState } from "../src/core/rules";

const seeded = (s: number) => () => { s = (s * 16807) % 2147483647; return (s - 1) / 2147483646; };
const state: RulesState = { ...newRules(0), breakShot: false, ballInHand: "none", groups: ["solids", "stripes"] };
// Our 1 frozen to the top rail between their 9 and 10, which guard both pockets along it. (A
// player that weighs no pots at all, `tries: 0`, has nothing on: what's left is its safety game.)
const nothingOn = (safety: 0 | 1 | 2): Tune => ({ tries: 0, aimError: 0, powerError: 0, position: true, safety });
const layout = () => [newBall(0, 20, 100), newBall(1, 150, 3.6), newBall(9, 122, 8), newBall(10, 182, 8), newBall(8, 60, 30)];

/** Play a plan on a copy; the result and the other player's best pot from there (0: none). */
function after(balls: Ball[], plan: ReturnType<typeof planShot>) {
  const sim = cloneBalls(balls);
  strike(sim[0], plan.angle, plan.power, plan.spinX, plan.spinY);
  const out = judge(state, balls, summarize(simulate(sim)), plan.called);
  const cue = sim.find(b => b.n === 0)!;
  const leave = cue.pocket !== null ? 1 : candidates(out.state, sim, cue.p)[0]?.score ?? 0;
  return { out, leave };
}

describe("a computer player that plays like a person", () => {
  it("with nothing on, plays a real safety: no foul, and a worse leave than just hitting the ball", () => {
    const balls = layout();
    const plan = planShot(state, balls, nothingOn(2), seeded(3), true);
    expect(plan.kind).toBe("safety");
    expect(plan.target).toBe(1);
    const safe = after(balls, plan);
    expect(safe.out.foul).toBeNull();
    // a plain full hit at medium pace, as it used to play
    const plain = after(balls, { ...plan, angle: Math.atan2(3.6 - 100, 150 - 20), power: 0.5 });
    expect(safe.leave).toBeLessThan(plain.leave);
  });

  it("without a safety game it just hits a ball of its own", () => {
    const plan = planShot(state, layout(), nothingOn(0), seeded(3), true);
    expect(plan.target).toBeUndefined();
  });

  it("on its own (a challenge) it always goes for the pot", () => {
    const solo: RulesState = { ...newRules(0, "challenge"), groups: [null, null] };
    for (let s = 1; s <= 5; s++) expect(planShot(solo, layout(), "hard", seeded(s), true).kind).not.toBe("safety");
  });

  it("rates how hard each shot is, and the break as nothing to think about", () => {
    // dead straight into the bottom right corner, 40 cm
    const easy = planShot(state, [newBall(0, 160.8, 52.6), newBall(1, 190, 80), newBall(9, 60, 20)], "hard", seeded(1), true);
    expect(easy.kind).toBe("pot");
    expect(easy.hard!).toBeGreaterThanOrEqual(0);
    expect(easy.hard!).toBeLessThan(0.4);
    const brk = planShot(newRules(0), [newBall(0, 40, 56), newBall(1, 168, 56)], "hard", seeded(1));
    expect(brk.kind).toBe("break");
    expect(brk.hard).toBe(0);
  });

  it("misses a cut mostly on the full side", () => {
    // a firm half-ball cut on the 1 into the bottom right corner
    const balls = [newBall(0, 110, 40), newBall(1, 170, 70), newBall(9, 40, 100)];
    const exact = planShot(state, balls, "easy", seeded(1), true);
    expect(exact.kind).toBe("pot");
    const toBall = Math.atan2(70 - 40, 170 - 110);
    const fuller = Math.sign(toBall - exact.angle);
    let full = 0, thin = 0;
    for (let s = 1; s <= 400; s++) {
      const p = planShot(state, balls, "easy", seeded(s));
      if (p.target !== exact.target || Math.abs(p.angle - exact.angle) > 0.2) continue;
      const d = (p.angle - exact.angle) * fuller;
      if (d > 0.006) full++;
      else if (d < -0.006) thin++;
    }
    // (about three misses in five full, as people do)
    expect(full + thin).toBeGreaterThan(50);
    expect(full).toBeGreaterThan(thin * 1.3);
  });
});
