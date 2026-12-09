import { describe, expect, it } from "vitest";
import { FrameGate } from "../src/game/three/frameGate";

describe("FrameGate", () => {
  it("draws the first frame, then skips while nothing changes", () => {
    const g = new FrameGate(500);
    expect(g.shouldDraw([1, 2, 3], false, 0)).toBe(true);
    expect(g.shouldDraw([1, 2, 3], false, 16)).toBe(false);
    expect(g.shouldDraw([1, 2, 3], false, 32)).toBe(false);
    expect(g.skipped).toBe(2);
  });

  it("draws when the signature changes, in value or length", () => {
    const g = new FrameGate(500);
    g.shouldDraw([1, 2, 3], false, 0);
    expect(g.shouldDraw([1, 2, 3.01], false, 16)).toBe(true);
    expect(g.shouldDraw([1, 2, 3.01, 4], false, 32)).toBe(true);
    expect(g.shouldDraw([1, 2, 3.01, 4], false, 48)).toBe(false);
  });

  it("ignores changes too small to see", () => {
    const g = new FrameGate(500);
    g.shouldDraw([10, 0.5], false, 0);
    expect(g.shouldDraw([10 + 1e-6, 0.5 - 1e-6], false, 16)).toBe(false);
  });

  it("treats NaN as a change, so a broken value never freezes the picture", () => {
    const g = new FrameGate(500);
    g.shouldDraw([1], false, 0);
    expect(g.shouldDraw([NaN], false, 16)).toBe(true);
  });

  it("draws something that animates itself about 30 times a second", () => {
    const g = new FrameGate(500, 33);
    g.shouldDraw([1], false, 0);
    expect(g.shouldDraw([1], true, 16)).toBe(false);
    expect(g.shouldDraw([1], true, 33)).toBe(true);
    expect(g.shouldDraw([1], true, 49)).toBe(false);
    expect(g.shouldDraw([1], true, 66)).toBe(true);
    // (and every frame when it changes besides)
    expect(g.shouldDraw([2], true, 70)).toBe(true);
  });

  it("draws after invalidate, and at least every idleMs", () => {
    const g = new FrameGate(500);
    g.shouldDraw([1], false, 0);
    g.invalidate();
    expect(g.shouldDraw([1], false, 16)).toBe(true);
    expect(g.shouldDraw([1], false, 400)).toBe(false);
    expect(g.shouldDraw([1], false, 516)).toBe(true);
  });
});
