import { describe, expect, it } from "vitest";
import { H, R, W } from "../src/core/table";
import { RAIL_LENGTH, TRAY_GAP, railAt, rollTime, rolled, slotAt } from "../src/game/three/returnRail";

// The ball return: a wire rail out of the side of the table, round an elbow and down beside the
// frame. Potted balls roll along it gently and line up at the closed end.
describe("the return rail", () => {
  it("is one smooth path: out of the table's side, round the bend, down beside the frame", () => {
    const start = railAt(0), end = railAt(RAIL_LENGTH);
    expect(start.x).toBeLessThan(W + 10); // under the frame's wood (it ends at about W + 12)
    expect(start.dx).toBe(1);
    expect(end.dz).toBe(1);
    expect(end.x).toBeGreaterThan(W + 12 + R); // clear of the frame
    expect(end.z).toBeLessThan(H + 12);
    for (let s = 0.5; s <= RAIL_LENGTH; s += 0.5) {
      const a = railAt(s - 0.5), b = railAt(s);
      // no jumps, and it never turns sharply
      expect(Math.hypot(b.x - a.x, b.z - a.z)).toBeCloseTo(0.5, 2);
      expect(a.dx * b.dx + a.dz * b.dz).toBeGreaterThan(Math.cos(0.1));
    }
  });

  it("has room for every ball in the straight part beside the table", () => {
    // fifteen balls at most (the cue ball comes back to the table)
    expect(railAt(slotAt(14)).dz).toBe(1);
    expect(slotAt(0) - slotAt(1)).toBeGreaterThanOrEqual(2 * R);
  });

  it("rolls balls slowly, gathering a little speed, then stopping in place", () => {
    const t0 = rollTime(0);
    expect(t0).toBeGreaterThan(2.4); // the whole empty rail takes a few seconds
    expect(t0).toBeLessThan(3.6);
    const speedAt = (t: number) => (rolled(0, t + 0.01) - rolled(0, t)) / 0.01;
    expect(speedAt(0)).toBeGreaterThan(15);
    expect(speedAt(0)).toBeLessThan(30); // cm/s: a slow roll out from under the table
    expect(speedAt(t0 - 0.05)).toBeGreaterThan(speedAt(0)); // faster as it goes
    expect(speedAt(t0 - 0.05)).toBeLessThan(80); // but never more than a gentle 0.8 m/s
    expect(rolled(0, t0 + 1)).toBe(slotAt(0));
    // a fuller line: less far to go, less time
    expect(rollTime(10)).toBeLessThan(rollTime(0));
  });

  it("never lets one ball roll into the one before it", () => {
    // two balls potted at once come out TRAY_GAP apart and keep their distance
    for (let t = 0; t < rollTime(0) + 1; t += 0.02) {
      const first = rolled(0, t), second = rolled(1, t - TRAY_GAP);
      if (t >= TRAY_GAP) expect(first - second).toBeGreaterThanOrEqual(2 * R - 1e-6);
    }
  });
});
