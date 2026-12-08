import { describe, expect, it } from "vitest";
import { planShot } from "../src/core/ai";
import { cloneBalls, newBall, rack, simulate, strike } from "../src/core/physics";
import { judge, newRules, summarize, type RulesState } from "../src/core/rules";
import { H, W } from "../src/core/table";

const seeded = (seed: number) => () => ((seed = (seed * 16807) % 2147483647) / 2147483647);

describe("computer player", () => {
  it("pots an easy straight-in ball", () => {
    const state: RulesState = { ...newRules(0), breakShot: false, ballInHand: "none", groups: ["solids", "stripes"] };
    const balls = [newBall(0, W / 2, H / 2), newBall(3, W * 0.75, H * 0.3), newBall(12, W * 0.3, H * 0.8), newBall(8, W * 0.15, H * 0.2)];
    let potted = 0;
    for (let i = 0; i < 6; i++) {
      const plan = planShot(state, balls, "hard", seeded(i + 1));
      const sim = cloneBalls(balls);
      strike(sim[0], plan.angle, plan.power, plan.spinX, plan.spinY);
      const out = judge(state, balls, summarize(simulate(sim)), plan.called);
      if (out.again && !out.foul) potted++;
    }
    expect(potted).toBeGreaterThanOrEqual(5);
  });

  it("breaks from behind the head string", () => {
    const plan = planShot(newRules(1), rack(seeded(3)), "normal", seeded(4));
    expect(plan.place).not.toBeNull();
    expect(plan.place!.x).toBeLessThanOrEqual(W / 4);
    expect(plan.power).toBeGreaterThan(0.9);
  });

  it("places the cue ball well with ball in hand and never fouls on an open shot", () => {
    const state: RulesState = { ...newRules(0), breakShot: false, ballInHand: "anywhere", groups: ["stripes", "solids"] };
    const balls = [newBall(0, 0, 0), newBall(9, W * 0.6, H * 0.5), newBall(2, W * 0.2, H * 0.2), newBall(8, W * 0.4, H * 0.7)];
    const plan = planShot(state, balls, "normal", seeded(9));
    expect(plan.place).not.toBeNull();
    const sim = cloneBalls(balls);
    sim[0].p = { ...plan.place! };
    strike(sim[0], plan.angle, plan.power, plan.spinX, plan.spinY);
    const out = judge(state, balls, summarize(simulate(sim)), plan.called);
    expect(out.foul).toBeNull();
  });
});

describe("the ladder", () => {
  // a few tables after the break: the cue ball and the object balls spread about
  const tables = Array.from({ length: 10 }, (_, k) => {
    const r = seeded(100 + k);
    const balls = [newBall(0, W * (0.2 + r() * 0.6), H * (0.2 + r() * 0.6))];
    for (const n of [1, 2, 3, 9, 10, 11, 8]) balls.push(newBall(n, W * (0.08 + r() * 0.84), H * (0.1 + r() * 0.8)));
    return balls.filter((b, i) => balls.every((o, j) => j >= i || Math.hypot(o.p.x - b.p.x, o.p.y - b.p.y) > 7));
  });
  const state: RulesState = { ...newRules(0), breakShot: false, ballInHand: "none", groups: ["solids", "stripes"] };
  const pots = (level: "hard" | "expert") => {
    let n = 0;
    tables.forEach((balls, k) => {
      for (let t = 0; t < 3; t++) {
        const plan = planShot(state, balls, level, seeded(500 + k * 7 + t));
        const sim = cloneBalls(balls);
        strike(sim[0], plan.angle, plan.power, plan.spinX, plan.spinY);
        const out = judge(state, balls, summarize(simulate(sim)), plan.called);
        if (out.again && !out.foul) n++;
      }
    });
    return n;
  };

  it("Vega pots at least as often as Orion", () => {
    expect(pots("expert")).toBeGreaterThanOrEqual(pots("hard"));
  }, 120000);

  it("Blaze hits far harder than the shot needs", () => {
    let hit = 0, needed = 0;
    tables.forEach((balls, k) => {
      hit += planShot(state, balls, "wild", seeded(900 + k)).power;
      needed += planShot(state, balls, "wild", seeded(900 + k), true).power;
    });
    expect(hit).toBeGreaterThan(needed * 1.3);
  }, 120000);
});
