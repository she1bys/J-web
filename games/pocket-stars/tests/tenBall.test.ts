import { describe, expect, it } from "vitest";
import { finishShot, newMatch } from "../src/core/match";
import { planShot } from "../src/core/ai";
import { cloneBalls, newBall, rackTen, simulate, strike, type Ball } from "../src/core/physics";
import { judge, legalTargets, newRules, onBlack, summarize, type RulesState, type ShotSummary } from "../src/core/rules";
import { FOOT, H, R, W } from "../src/core/table";

const seeded = (seed: number) => () => ((seed = (seed * 16807) % 2147483647) / 2147483647);

const shot = (o: Partial<ShotSummary>): ShotSummary => ({ firstHit: 1, pocketed: [], railAfterHit: true, railBalls: 1, scratched: false, ...o });
const table = (...ns: number[]): Ball[] => [newBall(0, 30, 30), ...ns.map((n, i) => newBall(n, 60 + i * 10, 60))];
const playing = (extra: Partial<RulesState> = {}): RulesState => ({ ...newRules(0, "ten"), breakShot: false, ballInHand: "none", ...extra });
const names: [string, string] = ["You", "Nova"];

describe("10-ball", () => {
  it("racks a triangle of ten: the 1 on the foot spot, the 10 in the middle of the third row", () => {
    const balls = rackTen(() => 0.7);
    expect(balls.map(b => b.n)).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
    const one = balls.find(b => b.n === 1)!, ten = balls.find(b => b.n === 10)!;
    expect(one.p.x).toBeCloseTo(FOOT.x, 5);
    expect(one.p.y).toBeCloseTo(FOOT.y, 5);
    expect(ten.p.y).toBeCloseTo(FOOT.y, 5);
    expect(ten.p.x).toBeGreaterThan(one.p.x + 3 * R);
    for (const a of balls) for (const b of balls) if (a.n < b.n) expect(Math.hypot(a.p.x - b.p.x, a.p.y - b.p.y)).toBeGreaterThanOrEqual(2 * R);
    const m = newMatch(0, Math.random, "ten");
    expect(m.balls).toHaveLength(11);
    expect(m.rules.game).toBe("ten");
  });

  it("the lowest ball first; a ball down keeps you at the table", () => {
    expect(legalTargets(playing(), table(3, 5, 10))).toEqual([3]);
    const o = judge(playing(), table(3, 5, 10), shot({ firstHit: 3, pocketed: [{ ball: 5, pocket: 2 }] }), null, names);
    expect(o.again).toBe(true);
    const f = judge(playing(), table(3, 5, 10), shot({ firstHit: 5 }), null, names);
    expect(f.foul).toMatch(/3/);
    expect(f.state.ballInHand).toBe("anywhere");
  });

  it("the 10 early doesn't win: it comes back up, and the visit goes on only if another ball went down", () => {
    let o = judge(playing(), table(3, 5, 10), shot({ firstHit: 3, pocketed: [{ ball: 10, pocket: 2 }] }), null, names);
    expect(o.state.winner).toBeNull();
    expect(o.respot).toBe(10);
    expect(o.again).toBe(false);
    expect(o.state.turn).toBe(1);
    o = judge(playing(), table(3, 5, 10), shot({ firstHit: 3, pocketed: [{ ball: 3, pocket: 1 }, { ball: 10, pocket: 2 }] }), null, names);
    expect(o.respot).toBe(10);
    expect(o.again).toBe(true);
  });

  it("the 10 on the break comes back up", () => {
    const o = judge(newRules(0, "ten"), rackTen(), shot({ firstHit: 1, pocketed: [{ ball: 10, pocket: 3 }, { ball: 4, pocket: 1 }], railBalls: 4 }), null, names);
    expect(o.state.winner).toBeNull();
    expect(o.respot).toBe(10);
    expect(o.again).toBe(true);
  });

  it("the last ball: its pocket is called, and it wins only there", () => {
    expect(onBlack(playing(), table(10))).toBe(true);
    expect(onBlack(playing(), table(9, 10))).toBe(false);
    const win = judge(playing(), table(10), shot({ firstHit: 10, pocketed: [{ ball: 10, pocket: 4 }] }), 4, names);
    expect(win.state.winner).toBe(0);
    expect(win.message).toMatch(/You win/);
    expect(win.respot).toBeNull();
    const wrong = judge(playing(), table(10), shot({ firstHit: 10, pocketed: [{ ball: 10, pocket: 1 }] }), 4, names);
    expect(wrong.state.winner).toBeNull();
    expect(wrong.respot).toBe(10);
    expect(wrong.state.turn).toBe(1);
    expect(wrong.message).toMatch(/wrong pocket/i);
  });

  it("a foul with the 10 going down brings it back, ball in hand for the other player", () => {
    const m = { balls: table(3, 10), rules: playing(), shots: 0 };
    const before = m.balls.map(b => ({ ...b, p: { ...b.p } }));
    m.balls[2].pocket = 2;
    const o = finishShot(m, before, [
      { kind: "hit", a: 0, b: 10, speed: 100 } as never,
      { kind: "pocket", ball: 10, pocket: 2, speed: 100, at: { x: 0, y: 0 }, v: { x: 0, y: 0 } },
    ], null, names);
    expect(o.foul).toBeTruthy();
    expect(o.state.ballInHand).toBe("anywhere");
    const ten = m.balls.find(b => b.n === 10)!;
    expect(ten.pocket).toBeNull();
    expect(Math.hypot(ten.p.x - FOOT.x, ten.p.y - FOOT.y)).toBeLessThan(10);
  });

  it("the computer calls the 10's pocket and sinks it there", () => {
    const balls = [newBall(0, W / 2, H / 2), newBall(10, W * 0.75, H * 0.3)];
    let won = 0;
    for (let i = 0; i < 5; i++) {
      const plan = planShot(playing(), balls, "hard", seeded(i + 1));
      expect(plan.called).not.toBeNull();
      const sim = cloneBalls(balls);
      strike(sim[0], plan.angle, plan.power, plan.spinX, plan.spinY);
      if (judge(playing(), balls, summarize(simulate(sim)), plan.called, names).state.winner === 0) won++;
    }
    expect(won).toBeGreaterThanOrEqual(4);
  });
});
