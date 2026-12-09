import { describe, expect, it } from "vitest";
import { planShot } from "../src/core/ai";
import { finishShot, newMatch, rerack } from "../src/core/match";
import { cloneBalls, rackSpots, simulate, strike } from "../src/core/physics";
import { STRAIGHT_GOAL, judge, legalTargets, newRules, onBlack, timeOut, type ShotSummary } from "../src/core/rules";
import { R } from "../src/core/table";

const shot = (o: Partial<ShotSummary>): ShotSummary => ({ firstHit: 3, pocketed: [], railAfterHit: true, railBalls: 0, scratched: false, ...o });
const playing = () => ({ ...newRules(0, "straight"), breakShot: false, ballInHand: "none" as const });

describe("straight pool", () => {
  it("starts at nil each, to the goal, with every shot after the break called", () => {
    const m = newMatch(0, Math.random, "straight");
    expect(m.rules.points).toEqual([0, 0]);
    expect(m.rules.goal).toBe(STRAIGHT_GOAL);
    expect(onBlack(m.rules, m.balls)).toBe(false);
    expect(onBlack(playing(), m.balls)).toBe(true);
    expect(legalTargets(playing(), m.balls)).toHaveLength(15);
  });

  it("scores every ball when one goes in the called pocket, and keeps the table", () => {
    const m = newMatch(0, Math.random, "straight");
    const out = judge(playing(), m.balls, shot({ pocketed: [{ ball: 3, pocket: 2 }, { ball: 7, pocket: 5 }] }), 2);
    expect(out.again).toBe(true);
    expect(out.state.points).toEqual([2, 0]);
  });

  it("scores nothing when nothing goes in the called pocket", () => {
    const m = newMatch(0, Math.random, "straight");
    const out = judge(playing(), m.balls, shot({ pocketed: [{ ball: 3, pocket: 1 }] }), 2);
    expect(out.again).toBe(false);
    expect(out.state.turn).toBe(1);
    expect(out.state.points).toEqual([0, 0]);
  });

  it("counts break pots without a call", () => {
    const m = newMatch(0, Math.random, "straight");
    const out = judge(m.rules, m.balls, shot({ pocketed: [{ ball: 4, pocket: 0 }], railBalls: 5 }), null);
    expect(out.again).toBe(true);
    expect(out.state.points).toEqual([1, 0]);
  });

  it("takes a point for a foul or running out of time, and gives ball in hand", () => {
    const m = newMatch(0, Math.random, "straight");
    const out = judge(playing(), m.balls, shot({ scratched: true, pocketed: [{ ball: 0, pocket: 3 }, { ball: 5, pocket: 3 }] }), 3);
    expect(out.foul).toBe("Scratch");
    expect(out.state.points).toEqual([-1, 0]);
    expect(out.state.ballInHand).toBe("anywhere");
    expect(timeOut(playing()).state.points).toEqual([-1, 0]);
  });

  it("wins on reaching the goal", () => {
    const m = newMatch(0, Math.random, "straight");
    const s = { ...playing(), points: [STRAIGHT_GOAL - 1, 3] as [number, number] };
    const out = judge(s, m.balls, shot({ pocketed: [{ ball: 9, pocket: 4 }] }), 4);
    expect(out.state.winner).toBe(0);
  });

  it("racks fourteen again around the last ball, with the apex left empty", () => {
    const m = newMatch(0, Math.random, "straight");
    m.rules = playing();
    for (const b of m.balls) if (b.n !== 0 && b.n !== 6) b.pocket = 1;
    const six = m.balls.find(b => b.n === 6)!;
    six.p = { x: 40, y: 30 };
    m.balls[0].p = { x: 100, y: 50 };
    expect(rerack(m)).toBe(false);
    const spots = rackSpots();
    const up = m.balls.filter(b => b.n !== 0 && b.pocket === null);
    expect(up).toHaveLength(15);
    expect(six.p).toEqual({ x: 40, y: 30 });
    expect(up.some(b => Math.hypot(b.p.x - spots[0].x, b.p.y - spots[0].y) < 0.01)).toBe(false);
  });

  it("moves the last ball and the cue ball out of the triangle's way", () => {
    const m = newMatch(0, Math.random, "straight");
    m.rules = playing();
    const spots = rackSpots();
    for (const b of m.balls) if (b.n !== 0 && b.n !== 6) b.pocket = 1;
    m.balls.find(b => b.n === 6)!.p = { ...spots[7] };
    m.balls[0].p = { x: spots[12].x, y: spots[12].y + 0.5 };
    expect(rerack(m)).toBe(true);
    expect(m.rules.ballInHand).toBe("kitchen");
    const all = m.balls.filter(b => b.pocket === null);
    for (const a of all) for (const b of all) if (a !== b) expect(Math.hypot(a.p.x - b.p.x, a.p.y - b.p.y)).toBeGreaterThan(2 * R - 0.01);
  });

  it("re-racks after a shot that leaves one ball", () => {
    const m = newMatch(0, Math.random, "straight");
    m.rules = playing();
    for (const b of m.balls) if (b.n > 2) b.pocket = 1;
    const two = m.balls.find(b => b.n === 2)!;
    two.p = { x: 30, y: 30 };
    const one = m.balls.find(b => b.n === 1)!;
    one.p = { x: 200, y: 12 };
    m.balls[0].p = { x: 160, y: 50 };
    const before = cloneBalls(m.balls);
    // the 1 into the top-right corner, near enough straight
    const pocket = { x: 224, y: 0 };
    const d = Math.hypot(pocket.x - one.p.x, pocket.y - one.p.y);
    const ghost = { x: one.p.x - ((pocket.x - one.p.x) / d) * 2 * R, y: one.p.y - ((pocket.y - one.p.y) / d) * 2 * R };
    strike(m.balls[0], Math.atan2(ghost.y - m.balls[0].p.y, ghost.x - m.balls[0].p.x), 0.45, 0, 0);
    const events = simulate(m.balls, 14, 1 / 800);
    const out = finishShot(m, before, events, 2, ["You", "Nova"]);
    expect(out.state.points).toEqual([1, 0]);
    expect(out.message).toContain("Re-rack");
    expect(m.balls.filter(b => b.n !== 0 && b.pocket === null)).toHaveLength(15);
  });

  it("the computer calls a pocket and plays a legal shot", () => {
    const m = newMatch(0, () => 0.3, "straight");
    m.rules = { ...playing(), turn: 1 };
    // open the rack up a little so there's a pot on
    m.balls.find(b => b.n === 1)!.p = { x: 190, y: 20 };
    m.balls[0].p = { x: 120, y: 40 };
    const plan = planShot(m.rules, m.balls, "hard", () => 0.5);
    expect(plan.called).not.toBeNull();
  });
});
