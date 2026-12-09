import { describe, expect, it } from "vitest";
import { cutLayout, ghostBall } from "../src/core/cuts";
import { missNote } from "../src/core/missCoach";
import { newBall } from "../src/core/physics";

/** A seeded random, so each run sees the same layouts. */
function seeded(seed: number): () => number {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const table = (l: { cue: { x: number; y: number }; obj: { x: number; y: number } }) => [newBall(0, l.cue.x, l.cue.y), newBall(1, l.obj.x, l.obj.y)];

describe("miss coach", () => {
  it("tells a cut played too thin to go fuller, and one too full to go thinner", () => {
    const random = seeded(7);
    let checked = 0;
    for (let k = 0; k < 24; k++) {
      const l = cutLayout(1 + (k % 3), random);
      const g = ghostBall(l.obj, l.pocket);
      const toGhost = Math.atan2(g.y - l.cue.y, g.x - l.cue.x);
      const toObj = Math.atan2(l.obj.y - l.cue.y, l.obj.x - l.cue.x);
      let side = toObj - toGhost;
      while (side > Math.PI) side -= 2 * Math.PI;
      while (side < -Math.PI) side += 2 * Math.PI;
      const into = Math.sign(side);
      const d = 0.014;
      const thin = missNote(table(l), toGhost - into * d, 0.5, 0, 0, l.pocket);
      const full = missNote(table(l), toGhost + into * d, 0.5, 0, 0, l.pocket);
      if (thin) { expect(thin.fix).toBe("fuller"); expect(thin.text).toContain("fuller"); checked++; }
      if (full) { expect(full.fix).toBe("thinner"); checked++; }
    }
    expect(checked).toBeGreaterThan(24);
  });

  it("says nothing when the ball goes in", () => {
    const random = seeded(3);
    let quiet = 0;
    for (let k = 0; k < 10; k++) {
      const l = cutLayout(0, random);
      const g = ghostBall(l.obj, l.pocket);
      if (missNote(table(l), Math.atan2(g.y - l.cue.y, g.x - l.cue.x), 0.5) === null) quiet++;
    }
    expect(quiet).toBeGreaterThanOrEqual(8);
  });

  it("knows a ball on line that ran out of pace", () => {
    // a straight-in shot at the bottom-right corner, hit far too softly to get there
    const mouth = { x: 221.8, y: 109.8 }, obj = { x: 130, y: 20 };
    const d = Math.hypot(mouth.x - obj.x, mouth.y - obj.y), u = { x: (mouth.x - obj.x) / d, y: (mouth.y - obj.y) / d };
    const balls = [newBall(0, obj.x - u.x * 25, obj.y - u.y * 25), newBall(1, obj.x, obj.y)];
    const note = missNote(balls, Math.atan2(u.y, u.x), 0.15);
    expect(note?.fix).toBe("pace");
    expect(note?.pocket).toBe(3);
    expect(note?.text).toContain("more pace");
  });

  it("says nothing about a shot that hits nothing or goes off a cushion first", () => {
    expect(missNote([newBall(0, 40, 56), newBall(1, 80, 20)], Math.PI, 0.4)).toBeNull();
  });
});
