import { describe, expect, it } from "vitest";
import { AIM_TURN, coachStep, tipText } from "../src/app/coach";

describe("first-game tips", () => {
  it("starts with aiming", () => {
    expect(coachStep({ turned: 0, shots: 0, spun: false })).toBe("aim");
  });
  it("moves to power once the cue has turned a little", () => {
    expect(coachStep({ turned: AIM_TURN / 2, shots: 0, spun: false })).toBe("aim");
    expect(coachStep({ turned: AIM_TURN, shots: 0, spun: false })).toBe("power");
  });
  it("a shot straight away counts for aiming too, and spin comes next", () => {
    expect(coachStep({ turned: 0, shots: 1, spun: false })).toBe("spin");
  });
  it("ends once spin is tried, or after the second shot", () => {
    expect(coachStep({ turned: 1, shots: 1, spun: true })).toBeNull();
    expect(coachStep({ turned: 1, shots: 2, spun: false })).toBeNull();
  });
  it("speaks to touch and to keys", () => {
    expect(tipText("aim", false)).toContain("←");
    expect(tipText("aim", true)).not.toContain("←");
    expect(tipText("power", false)).toContain("Space");
  });
});
