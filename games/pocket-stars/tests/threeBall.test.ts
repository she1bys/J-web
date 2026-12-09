import { describe, expect, it } from "vitest";
import { leaders, newThreeBall, rackThree, score, standings, strokesOf, upNext } from "../src/core/threeBall";
import { FOOT, R } from "../src/core/table";
import { judge, newRules, type ShotSummary } from "../src/core/rules";

describe("3-ball", () => {
  it("racks three balls in a triangle, the front one on the foot spot", () => {
    const balls = rackThree(() => 0.4);
    expect(balls.map(b => b.n)).toEqual([0, 1, 2, 3]);
    const front = balls.filter(b => b.n !== 0).sort((a, b) => a.p.x - b.p.x)[0];
    expect(front.p.x).toBeCloseTo(FOOT.x, 5);
    expect(front.p.y).toBeCloseTo(FOOT.y, 5);
    for (const a of balls) for (const b of balls) if (a.n < b.n) expect(Math.hypot(a.p.x - b.p.x, a.p.y - b.p.y)).toBeGreaterThanOrEqual(2 * R);
  });

  it("a foul costs a stroke on top of the shot", () => {
    expect(strokesOf(3, 0)).toBe(3);
    expect(strokesOf(3, 2)).toBe(5);
  });

  it("plays the racks in turn, then ranks the fewest strokes first, ties sharing a place", () => {
    let t = newThreeBall(["Ann", "Bo", "Cy"]);
    expect(upNext(t)).toBe(0);
    t = score(t, 0, 5);
    expect(upNext(t)).toBe(1);
    t = score(t, 1, 3);
    expect(standings(t).map(e => e.name)).toEqual(["Bo", "Ann"]);
    t = score(t, 2, 3);
    expect(upNext(t)).toBeNull();
    expect(standings(t)).toEqual([
      { name: "Bo", strokes: 3, place: 1 },
      { name: "Cy", strokes: 3, place: 1 },
      { name: "Ann", strokes: 5, place: 3 },
    ]);
    expect(leaders(t)).toEqual(["Bo", "Cy"]);
  });

  it("plays to practice rules: the last ball down ends it, a scratch puts the cue ball in hand", () => {
    const balls = rackThree();
    const shot = (o: Partial<ShotSummary>): ShotSummary => ({ firstHit: 1, pocketed: [], railAfterHit: true, railBalls: 0, scratched: false, ...o });
    const state = { ...newRules(0, "practice"), breakShot: false, ballInHand: "none" as const };
    const onlyOne = balls.map(b => ({ ...b, pocket: b.n === 2 || b.n === 3 ? 1 : null }));
    expect(judge(state, onlyOne, shot({ pocketed: [{ ball: 1, pocket: 0 }] }), null).state.winner).toBe(0);
    const o = judge(state, balls, shot({ scratched: true, pocketed: [{ ball: 0, pocket: 2 }] }), null);
    expect(o.foul).toBeTruthy();
    expect(o.state.ballInHand).toBe("anywhere");
  });
});
