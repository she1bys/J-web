import { describe, expect, it } from "vitest";
import { countShot, newStats, potRate, statsOf } from "../src/core/matchStats";

describe("match stats", () => {
  it("counts pots and the best run in one visit", () => {
    const s = newStats();
    countShot(s, 0, 2, false, true);
    countShot(s, 0, 1, false, true);
    countShot(s, 0, 0, false, false); // missed: the visit ends
    countShot(s, 1, 1, false, true);
    countShot(s, 1, 0, false, false);
    countShot(s, 0, 1, false, true);
    expect(s[0]).toMatchObject({ shots: 4, scoring: 3, potted: 4, best: 3, run: 1 });
    expect(s[1]).toMatchObject({ shots: 2, scoring: 1, potted: 1, best: 1, run: 0 });
    expect(potRate(s[0])).toBe(75);
  });
  it("a foul's balls don't count, and it ends the run", () => {
    const s = newStats();
    countShot(s, 0, 2, false, true);
    countShot(s, 0, 1, true, false);
    expect(s[0]).toMatchObject({ potted: 2, fouls: 1, run: 0, best: 2, scoring: 1 });
  });
  it("no shots, no rate", () => {
    expect(potRate(newStats()[0])).toBe(0);
  });
  it("reads saved numbers and refuses nonsense", () => {
    const s = newStats();
    countShot(s, 1, 1, false, true);
    expect(statsOf(JSON.parse(JSON.stringify(s)))).toEqual(s);
    expect(statsOf(undefined)).toEqual(newStats());
    expect(statsOf([{ shots: "x" }, {}])).toEqual(newStats());
  });
});
