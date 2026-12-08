import { describe, expect, it } from "vitest";
import { SCRATCH_COST, TIME_ATTACK, clockText, countTimedShot, newTimeAttack, runClock } from "../src/core/timeAttack";

describe("time attack", () => {
  it("waits for the break, then runs down to zero and stops there", () => {
    const t = newTimeAttack();
    expect(runClock(t, 5)).toBe(false);
    expect(t.left).toBe(TIME_ATTACK);
    t.started = true;
    expect(runClock(t, 60)).toBe(false);
    expect(t.left).toBe(TIME_ATTACK - 60);
    expect(runClock(t, 500)).toBe(true);
    expect(t.left).toBe(0);
    expect(runClock(t, 1)).toBe(false); // only once
  });

  it("counts balls and racks, and a scratch costs time (never below zero)", () => {
    const t = newTimeAttack();
    t.started = true;
    expect(countTimedShot(t, 2, false, false)).toBe(0);
    expect(countTimedShot(t, 1, true, false)).toBe(SCRATCH_COST);
    expect(t.left).toBe(TIME_ATTACK - SCRATCH_COST);
    countTimedShot(t, 3, false, true);
    expect(t).toMatchObject({ potted: 6, racks: 1, shots: 3, scratches: 1 });
    t.left = 4;
    expect(countTimedShot(t, 0, true, false)).toBe(4);
    expect(t.left).toBe(0);
  });

  it("shows minutes and seconds, then tenths at the end", () => {
    expect(clockText(180)).toBe("3:00");
    expect(clockText(125.2)).toBe("2:06");
    expect(clockText(59.01)).toBe("1:00");
    expect(clockText(10.5)).toBe("0:11");
    expect(clockText(9.41)).toBe("9.5");
    expect(clockText(0)).toBe("0.0");
  });
});
