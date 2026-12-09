import { describe, expect, it } from "vitest";
import { LEVEL_TUNE } from "../src/core/ai";
import { FLOOR, LEVEL_RATING, expected, faceFor, rate, tuneFor } from "../src/core/rating";

describe("rating", () => {
  it("expects an even game between equals and favours the stronger", () => {
    expect(expected(1000, 1000)).toBeCloseTo(0.5);
    expect(expected(1400, 1000)).toBeCloseTo(10 / 11, 5);
    expect(expected(1000, 1400) + expected(1400, 1000)).toBeCloseTo(1);
  });

  it("moves more for an upset than for the expected result", () => {
    const up = rate(1000, 1400, true, 20) - 1000;
    const easy = rate(1000, 800, true, 20) - 1000;
    expect(up).toBeGreaterThan(easy);
    expect(easy).toBeGreaterThan(0);
    expect(rate(1000, 800, false, 20)).toBeLessThan(1000);
  });

  it("settles faster at first and never drops under the floor", () => {
    expect(rate(1000, 1000, true, 0) - 1000).toBe(20);
    expect(rate(1000, 1000, true, 10) - 1000).toBe(12);
    expect(rate(FLOOR, 1700, false, 30)).toBe(FLOOR);
  });

  it("plays exactly like a ladder player at that player's rating", () => {
    for (const l of ["easy", "normal", "hard", "expert"] as const) {
      const t = tuneFor(LEVEL_RATING[l]), want = LEVEL_TUNE[l];
      expect(t.tries).toBe(want.tries);
      expect(t.aimError).toBeCloseTo(want.aimError, 8);
      expect(t.powerError).toBeCloseTo(want.powerError, 8);
      expect(t.position).toBe(want.position);
    }
  });

  it("gets steadily better as the rating rises", () => {
    let last = tuneFor(FLOOR);
    expect(last.aimError).toBeGreaterThan(LEVEL_TUNE.easy.aimError);
    for (let r = FLOOR + 25; r <= 1800; r += 25) {
      const t = tuneFor(r);
      expect(t.aimError).toBeLessThanOrEqual(last.aimError);
      expect(t.powerError).toBeLessThanOrEqual(last.powerError);
      expect(t.tries).toBeGreaterThanOrEqual(last.tries);
      last = t;
    }
    expect(tuneFor(2000)).toEqual(tuneFor(LEVEL_RATING.expert));
  });

  it("seats the nearest character", () => {
    expect(faceFor(700)).toBe("easy");
    expect(faceFor(1000)).toBe("normal");
    expect(faceFor(1300)).toBe("hard");
    expect(faceFor(1600)).toBe("expert");
  });
});
