import { beforeEach, describe, expect, it } from "vitest";
import { dailyStreak } from "../src/app/store";

describe("daily streak", () => {
  beforeEach(() => undefined);
  const today = new Date(2026, 11, 8, 15);
  it("counts days in a row up to today", () => {
    expect(dailyStreak(today, { "2026-12-08": 2, "2026-12-07": 1, "2026-12-06": 3, "2026-12-04": 1 })).toBe(3);
  });
  it("still counts up to yesterday while today's is to do", () => {
    expect(dailyStreak(today, { "2026-12-07": 1, "2026-12-06": 3 })).toBe(2);
  });
  it("a gap breaks it", () => {
    expect(dailyStreak(today, { "2026-12-06": 3 })).toBe(0);
  });
  it("crosses months", () => {
    expect(dailyStreak(new Date(2027, 0, 1), { "2027-01-01": 1, "2026-12-31": 1, "2026-12-30": 2 })).toBe(3);
  });
});
