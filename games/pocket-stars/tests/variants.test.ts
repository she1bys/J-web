import { describe, expect, it } from "vitest";
import { newMatch, finishShot } from "../src/core/match";
import { planShot } from "../src/core/ai";
import { cloneBalls, newBall, rackNine, simulate, strike, type Ball } from "../src/core/physics";
import { judge, legalTargets, newRules, onBlack, timeOut, type RulesState, type ShotSummary } from "../src/core/rules";
import { FOOT, R } from "../src/core/table";

const shot = (o: Partial<ShotSummary>): ShotSummary => ({ firstHit: 1, pocketed: [], railAfterHit: true, railBalls: 1, scratched: false, ...o });
const table = (...ns: number[]): Ball[] => [newBall(0, 30, 30), ...ns.map((n, i) => newBall(n, 60 + i * 10, 60))];
const playing = (game: RulesState["game"], extra: Partial<RulesState> = {}): RulesState => ({ ...newRules(0, game), breakShot: false, ballInHand: "none", ...extra });

describe("9-ball", () => {
  it("racks a diamond of nine: the 1 on the foot spot, the 9 in the middle", () => {
    const balls = rackNine(() => 0.3);
    expect(balls.map(b => b.n)).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8, 9]);
    const one = balls.find(b => b.n === 1)!, nine = balls.find(b => b.n === 9)!;
    expect(one.p.x).toBeCloseTo(FOOT.x, 5);
    expect(one.p.y).toBeCloseTo(FOOT.y, 5);
    expect(nine.p.y).toBeCloseTo(FOOT.y, 5);
    expect(nine.p.x).toBeGreaterThan(one.p.x + 3 * R);
    for (const a of balls) for (const b of balls) if (a.n < b.n) expect(Math.hypot(a.p.x - b.p.x, a.p.y - b.p.y)).toBeGreaterThanOrEqual(2 * R);
  });

  it("a new 9-ball match uses it", () => {
    const m = newMatch(0, Math.random, "nine");
    expect(m.balls).toHaveLength(10);
    expect(m.rules.game).toBe("nine");
  });

  it("the lowest ball is the only one to hit first", () => {
    expect(legalTargets(playing("nine"), table(3, 5, 9))).toEqual([3]);
  });

  it("hitting another ball first is a foul: ball in hand for the other player", () => {
    const o = judge(playing("nine"), table(3, 5, 9), shot({ firstHit: 5, pocketed: [{ ball: 5, pocket: 0 }] }), null);
    expect(o.foul).toMatch(/3/);
    expect(o.state.turn).toBe(1);
    expect(o.state.ballInHand).toBe("anywhere");
  });

  it("any ball down on a legal hit keeps you at the table", () => {
    const o = judge(playing("nine"), table(3, 5, 9), shot({ firstHit: 3, pocketed: [{ ball: 5, pocket: 2 }] }), null);
    expect(o.foul).toBeNull();
    expect(o.again).toBe(true);
  });

  it("the 9 on a legal shot wins, even early (a combination)", () => {
    const o = judge(playing("nine"), table(3, 5, 9), shot({ firstHit: 3, pocketed: [{ ball: 9, pocket: 2 }] }), null, ["You", "Nova"]);
    expect(o.state.winner).toBe(0);
    expect(o.message).toMatch(/You win/);
  });

  it("the 9 on the break wins", () => {
    const o = judge(newRules(0, "nine"), rackNine(), shot({ firstHit: 1, pocketed: [{ ball: 9, pocket: 3 }], railBalls: 4 }), null, ["You", "Nova"]);
    expect(o.state.winner).toBe(0);
  });

  it("the 9 on a foul comes back to the foot spot", () => {
    const m = { balls: table(3, 9), rules: playing("nine"), shots: 0 };
    const before = m.balls.map(b => ({ ...b, p: { ...b.p } }));
    m.balls[2].pocket = 2;
    const o = finishShot(m, before, [
      { kind: "hit", a: 0, b: 9, speed: 100 } as never,
      { kind: "pocket", ball: 9, pocket: 2, speed: 100, at: { x: 0, y: 0 }, v: { x: 0, y: 0 } },
    ], null, ["You", "Nova"]);
    expect(o.foul).toBeTruthy();
    expect(o.state.winner).toBeNull();
    const nine = m.balls.find(b => b.n === 9)!;
    expect(nine.pocket).toBeNull();
    expect(Math.hypot(nine.p.x - FOOT.x, nine.p.y - FOOT.y)).toBeLessThan(10);
  });

  it("there's no black to call", () => {
    expect(onBlack(playing("nine"), table(8))).toBe(false);
  });
});

describe("practice", () => {
  it("is always your shot, foul or not", () => {
    const o = judge(playing("practice"), table(1, 2), shot({ firstHit: null }), null);
    expect(o.state.turn).toBe(0);
    expect(o.again).toBe(true);
    expect(o.state.winner).toBeNull();
  });

  it("a scratch puts the cue ball in hand", () => {
    const o = judge(playing("practice"), table(1, 2), shot({ scratched: true, pocketed: [{ ball: 0, pocket: 1 }] }), null);
    expect(o.state.ballInHand).toBe("anywhere");
  });

  it("the black is just another ball, and clearing the table finishes", () => {
    const o = judge(playing("practice"), table(8), shot({ firstHit: 8, pocketed: [{ ball: 8, pocket: 1 }] }), null);
    expect(o.state.winner).toBe(0);
  });

  it("the last ball down with the cue ball comes back up, so there's still a table to clear", () => {
    const o = judge(playing("practice"), table(5), shot({ firstHit: 5, scratched: true, pocketed: [{ ball: 5, pocket: 1 }, { ball: 0, pocket: 2 }] }), null);
    expect(o.state.winner).toBeNull();
    expect(o.respot).toBe(5);
    expect(o.state.ballInHand).toBe("anywhere");
  });

  it("with the cue ball free it can always be moved", () => {
    const o = judge(playing("practice", { freeCue: true }), table(1, 2), shot({}), null);
    expect(o.state.ballInHand).toBe("anywhere");
  });
});

describe("challenge rules", () => {
  const c = (extra: Partial<RulesState> = {}) => playing("challenge", { shotsLeft: 3, ...extra });

  it("counts the shots down and finishes when the targets are down", () => {
    let o = judge(c(), table(1, 2), shot({ pocketed: [{ ball: 1, pocket: 0 }] }), null);
    expect(o.state.shotsLeft).toBe(2);
    expect(o.state.winner).toBeNull();
    o = judge(c(), table(1), shot({ pocketed: [{ ball: 1, pocket: 0 }] }), null);
    expect(o.state.winner).toBe(0);
  });

  it("out of shots is a loss", () => {
    const o = judge(c({ shotsLeft: 1 }), table(1, 2), shot({}), null);
    expect(o.state.winner).toBe(1);
    expect(o.message).toMatch(/out of shots/i);
  });

  it("a scratch ends the try", () => {
    const o = judge(c(), table(1, 2), shot({ scratched: true, pocketed: [{ ball: 0, pocket: 1 }] }), null);
    expect(o.state.winner).toBe(1);
  });

  it("balls to avoid must stay up, and don't count as targets", () => {
    let o = judge(c({ avoid: [8] }), table(1, 8), shot({ pocketed: [{ ball: 1, pocket: 0 }] }), null);
    expect(o.state.winner).toBe(0);
    o = judge(c({ avoid: [8] }), table(1, 2, 8), shot({ pocketed: [{ ball: 8, pocket: 0 }] }), null);
    expect(o.state.winner).toBe(1);
    expect(legalTargets(c({ avoid: [8] }), table(1, 8))).toEqual([1]);
  });

  it("in order: the lowest first; potting off the wrong ball ends the try", () => {
    expect(legalTargets(c({ ordered: true }), table(2, 4))).toEqual([2]);
    const o = judge(c({ ordered: true }), table(2, 4), shot({ firstHit: 4, pocketed: [{ ball: 4, pocket: 0 }] }), null);
    expect(o.state.winner).toBe(1);
  });

  it("a plain miss only costs the shot", () => {
    let o = judge(c(), table(1, 2), shot({ firstHit: null }), null);
    expect(o.state.winner).toBeNull();
    expect(o.state.shotsLeft).toBe(2);
    expect(o.message).toMatch(/shot gone/);
    o = judge(c({ ordered: true }), table(2, 4), shot({ firstHit: 4 }), null);
    expect(o.state.winner).toBeNull();
  });
});

describe("whole games", () => {
  const seeded = (seed: number) => () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648);
  const playOut = (game: "nine" | "practice", seed: number, max = 120) => {
    const random = seeded(seed);
    const m = newMatch(0, random, game);
    for (let i = 0; i < max && m.rules.winner === null; i++) {
      const plan = planShot(m.rules, m.balls, "hard", random);
      if (plan.place) m.balls[0].p = plan.place;
      const before = cloneBalls(m.balls);
      strike(m.balls[0], plan.angle, plan.power, plan.spinX, plan.spinY);
      finishShot(m, before, simulate(m.balls), plan.called, ["You", "Nova"]);
    }
    return m;
  };

  it("the computer plays 9-ball through to a winner", () => {
    for (const seed of [11, 23]) {
      const m = playOut("nine", seed);
      expect(m.rules.winner).not.toBeNull();
      expect(m.balls.find(b => b.n === 9)!.pocket).not.toBeNull();
    }
  }, 120000);

  it("the computer clears a practice rack", () => {
    const m = playOut("practice", 5);
    expect(m.rules.winner).toBe(0);
    expect(m.balls.every(b => b.n === 0 || b.pocket !== null)).toBe(true);
  }, 120000);
});

describe("the shot clock", () => {
  it("out of time: a foul, ball in hand anywhere for the other player", () => {
    const s = { ...newRules(0), breakShot: false, ballInHand: "none" as const };
    const out = timeOut(s, ["Ann", "Bo"]);
    expect(out.foul).toBe("Out of time");
    expect(out.state.turn).toBe(1);
    expect(out.state.ballInHand).toBe("anywhere");
    expect(out.message).toBe("Out of time! Ball in hand for Bo");
  });
  it("on the break, the other player breaks from behind the line", () => {
    const out = timeOut(newRules(0, "nine"));
    expect(out.state.breakShot).toBe(true);
    expect(out.state.ballInHand).toBe("kitchen");
    expect(out.state.game).toBe("nine");
  });
});
