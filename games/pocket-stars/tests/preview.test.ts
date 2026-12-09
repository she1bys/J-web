import { describe, expect, it } from "vitest";
import { previewPaths } from "../src/core/preview";
import { cloneBalls, newBall, simulate, strike } from "../src/core/physics";

describe("shot preview", () => {
  const table = () => [newBall(0, 60, 56), newBall(1, 120, 50), newBall(2, 170, 80)];

  it("ends where the shot really ends, spin and all, and leaves the table alone", () => {
    for (const [aim, power, sx, sy] of [[-0.1, 0.5, 0, 0], [-0.1, 0.6, 0, -0.8], [-0.1, 0.4, 0.7, 0.5], [0.3, 0.8, 0, 0]]) {
      const balls = table();
      const paths = previewPaths(balls, aim, power, sx, sy);
      const real = cloneBalls(balls);
      strike(real[0], aim, power, sx, sy);
      simulate(real);
      const cue = paths.find(p => p.n === 0)!;
      if (real[0].pocket === null) {
        const end = cue.points[cue.points.length - 1];
        expect(end.x).toBeCloseTo(real[0].p.x, 6);
        expect(end.y).toBeCloseTo(real[0].p.y, 6);
      }
      // the table it was given hasn't moved
      expect(balls[0].p).toEqual({ x: 60, y: 56 });
      expect(balls[0].v).toEqual({ x: 0, y: 0 });
    }
  });

  it("follows the first ball hit too", () => {
    const balls = table();
    const aim = Math.atan2(50 - 56, 120 - 60);
    const paths = previewPaths(balls, aim, 0.4, 0, 0);
    expect(paths.map(p => p.n)).toEqual([0, 1]);
    expect(paths[1].points[0].x).toBeCloseTo(120, 0);
  });

  it("draw and follow send the cue ball different ways after the hit", () => {
    const balls = table();
    const aim = Math.atan2(50 - 56, 120 - 60);
    const end = (sy: number) => { const p = previewPaths(balls, aim, 0.4, 0, sy)[0].points; return p[p.length - 1]; };
    expect(end(0.8).x).toBeGreaterThan(end(-0.8).x + 20);
  });
});
