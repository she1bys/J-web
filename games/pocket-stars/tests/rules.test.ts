import { describe, expect, it } from "vitest";
import { newBall, rack, type Ball } from "../src/core/physics";
import { judge, legalTargets, newRules, onBlack, type RulesState, type ShotSummary } from "../src/core/rules";

const shot = (o: Partial<ShotSummary>): ShotSummary => ({ firstHit: 1, pocketed: [], railAfterHit: true, railBalls: 1, scratched: false, ...o });
const playing = (groups: RulesState["groups"] = ["solids", "stripes"]): RulesState => ({ ...newRules(0), breakShot: false, ballInHand: "none", groups });
/** A table with just these balls on it (plus the cue ball). */
const table = (...ns: number[]): Ball[] => [newBall(0, 30, 30), ...ns.map((n, i) => newBall(n, 60 + i * 10, 60))];

describe("8-ball rules", () => {
  it("a good break keeps the table open and the shooter on", () => {
    const o = judge(newRules(0), rack(), shot({ firstHit: 1, pocketed: [{ ball: 3, pocket: 0 }], railBalls: 5 }), null);
    expect(o.foul).toBeNull();
    expect(o.again).toBe(true);
    expect(o.state.groups).toEqual([null, null]);
  });

  it("a weak break is a foul", () => {
    const o = judge(newRules(0), rack(), shot({ railBalls: 2 }), null);
    expect(o.foul).toMatch(/break/i);
    expect(o.state.turn).toBe(1);
    expect(o.state.ballInHand).toBe("anywhere");
  });

  it("the black on the break comes back up", () => {
    const o = judge(newRules(0), rack(), shot({ pocketed: [{ ball: 8, pocket: 2 }], railBalls: 4 }), null);
    expect(o.state.winner).toBeNull();
    expect(o.respotBlack).toBe(true);
  });

  it("the first ball potted after the break decides the groups", () => {
    const o = judge(playing([null, null]), rack(), shot({ firstHit: 11, pocketed: [{ ball: 11, pocket: 1 }, { ball: 2, pocket: 3 }] }), null);
    expect(o.assigned).toBe("stripes");
    expect(o.state.groups).toEqual(["stripes", "solids"]);
    expect(o.again).toBe(true);
    expect(o.state.turn).toBe(0);
  });

  it("scratching gives the other player ball in hand", () => {
    const o = judge(playing(), rack(), shot({ pocketed: [{ ball: 0, pocket: 0 }], scratched: true }), null, ["Ana", "Bo"]);
    expect(o.foul).toBe("Scratch");
    expect(o.state.turn).toBe(1);
    expect(o.state.ballInHand).toBe("anywhere");
    expect(o.message).toContain("Bo");
  });

  it("hitting the other group first is a foul, even if one of yours drops", () => {
    const o = judge(playing(), rack(), shot({ firstHit: 12, pocketed: [{ ball: 4, pocket: 0 }] }), null);
    expect(o.foul).toMatch(/stripe/);
    expect(o.again).toBe(false);
  });

  it("missing everything, or nothing reaching a cushion, is a foul", () => {
    expect(judge(playing(), rack(), shot({ firstHit: null }), null).foul).toBe("No ball hit");
    expect(judge(playing(), rack(), shot({ railAfterHit: false }), null).foul).toMatch(/cushion/);
  });

  it("potting only the other group's ball ends the turn without a foul", () => {
    const o = judge(playing(), rack(), shot({ firstHit: 2, pocketed: [{ ball: 10, pocket: 5 }] }), null);
    expect(o.foul).toBeNull();
    expect(o.again).toBe(false);
    expect(o.state.turn).toBe(1);
  });

  it("the black too early loses", () => {
    const o = judge(playing(), rack(), shot({ firstHit: 3, pocketed: [{ ball: 8, pocket: 0 }] }), null);
    expect(o.state.winner).toBe(1);
  });

  it("with your group cleared, the black in the called pocket wins and anywhere else loses", () => {
    const balls = table(8, 12);
    const state = playing();
    expect(onBlack(state, balls)).toBe(true);
    expect(legalTargets(state, balls)).toEqual([8]);
    expect(judge(state, balls, shot({ firstHit: 8, pocketed: [{ ball: 8, pocket: 2 }] }), 2).state.winner).toBe(0);
    expect(judge(state, balls, shot({ firstHit: 8, pocketed: [{ ball: 8, pocket: 3 }] }), 2).state.winner).toBe(1);
    expect(judge(state, balls, shot({ firstHit: 8, pocketed: [{ ball: 8, pocket: 2 }, { ball: 0, pocket: 1 }], scratched: true }), 2).state.winner).toBe(1);
  });

  it("on the black, hitting another ball first is a foul", () => {
    const o = judge(playing(), table(8, 12), shot({ firstHit: 12 }), 2);
    expect(o.foul).toMatch(/black/);
  });
});
