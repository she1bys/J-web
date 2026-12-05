import { describe, expect, it } from "vitest";
import { MAX_SPEED, newBall, shotSpeed, step, strike, strokeTime } from "../src/core/physics";

// How hard the cue is pulled decides how fast the cue ball leaves, how quickly the cue comes
// through, and how far the ball goes.
describe("power and speed", () => {
  it("full power is a hard break, and more pull is always faster", () => {
    expect(shotSpeed(1)).toBe(MAX_SPEED);
    let last = 0;
    for (let p = 0.05; p <= 1.0001; p += 0.05) {
      const v = shotSpeed(p);
      expect(v).toBeGreaterThan(last);
      last = v;
    }
  });

  it("the cue comes through quicker on harder shots", () => {
    const soft = strokeTime(0.15, 0.15 * 26);
    const hard = strokeTime(1, 26);
    expect(hard).toBeLessThan(soft);
    expect(hard).toBeGreaterThanOrEqual(0.045);
    expect(soft).toBeLessThanOrEqual(0.32);
  });

  it("a harder shot rolls further, and the cue ball leaves at the shot's speed", () => {
    const travel = (power: number): number => {
      const b = newBall(0, 30, 63.5);
      strike(b, 0, power);
      expect(Math.hypot(b.v.x, b.v.y)).toBeCloseTo(shotSpeed(power), 3);
      // an endless table: only the distance matters, so keep it away from the cushions
      let far = 0;
      for (let i = 0; i < 20000 && Math.hypot(b.v.x, b.v.y) > 0.5; i++) {
        const x0 = b.p.x;
        step([b], 1 / 1000, []);
        far += b.p.x - x0;
        b.p.x = 30;
      }
      return far;
    };
    const d = [0.1, 0.25, 0.5].map(travel);
    expect(d[1]).toBeGreaterThan(d[0]);
    expect(d[2]).toBeGreaterThan(d[1]);
  });
});
