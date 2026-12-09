import { describe, expect, it } from "vitest";
import { SQUIRT, STEP, newBall, squirt, step, strike, type Ball, type SimEvent } from "../src/core/physics";
import { H } from "../src/core/table";

/** Where the cue ball is (sideways from the aim line along y = H/2) when it has gone `dist` cm along. */
function offsetAt(power: number, spinX: number, dist: number, extra: Ball[] = []): number {
  const cue = newBall(0, 20, H / 2);
  const balls = [cue, ...extra];
  strike(cue, 0, power, spinX, 0);
  const ev: SimEvent[] = [];
  for (let t = 0; t < 10 && cue.p.x - 20 < dist; t += STEP) step(balls, STEP, ev);
  // (screen y runs down: + is to the right of a shot going along +x)
  return cue.p.y - H / 2;
}

describe("squirt and swerve", () => {
  it("sends the cue ball off to the other side of the spin", () => {
    expect(squirt(0) === 0).toBe(true);
    expect(squirt(1)).toBeCloseTo(-SQUIRT);
    expect(squirt(-1)).toBeCloseTo(SQUIRT);
    expect(squirt(3)).toBeCloseTo(-SQUIRT); // (never more than full side)
    const cue = newBall(0, 50, 50);
    strike(cue, 0.3, 0.5, 1, 0);
    expect(Math.atan2(cue.v.y, cue.v.x)).toBeCloseTo(0.3 - SQUIRT, 6);
  });

  it("with no side spin goes dead straight", () => {
    expect(Math.abs(offsetAt(0.5, 0, 150))).toBeLessThan(1e-9);
  });

  it("right spin ends up left of the aim, left spin right, by the same", () => {
    const r = offsetAt(0.6, 1, 150), l = offsetAt(0.6, -1, 150);
    expect(r).toBeLessThan(0);
    expect(l).toBeGreaterThan(0);
    expect(r).toBeCloseTo(-l, 6);
  });

  it("a firm shot keeps nearly all its squirt; a soft one swerves much of it back", () => {
    const pure = 150 * Math.tan(SQUIRT); // about 5 cm off at 1.5 m
    const firm = -offsetAt(0.85, 1, 150), soft = -offsetAt(0.3, 1, 150);
    expect(firm).toBeGreaterThan(pure * 0.8);
    expect(firm).toBeLessThanOrEqual(pure + 0.01);
    expect(soft).toBeLessThan(firm);
    expect(soft).toBeGreaterThan(0); // (but never curves all the way back past the aim)
  });

  it("only the struck cue ball swerves: the ball it hits doesn't, nor the cue ball after the hit", () => {
    const obj = newBall(1, 60, H / 2);
    const cue = newBall(0, 20, H / 2);
    strike(cue, 0, 0.5, 1, 0);
    expect(cue.w).toBeGreaterThan(0);
    const ev: SimEvent[] = [];
    for (let t = 0; t < 1 && !ev.some(e => e.kind === "hit"); t += STEP) step([cue, obj], STEP, ev);
    expect(ev.some(e => e.kind === "hit")).toBe(true);
    expect(cue.w).toBeUndefined();
    expect(obj.w).toBeUndefined();
  });
});
