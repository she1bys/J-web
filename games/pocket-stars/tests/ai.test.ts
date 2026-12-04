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
