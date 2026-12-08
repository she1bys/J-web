import { describe, expect, it } from "vitest";
import { decodeLayout, encodeLayout } from "../src/core/layout";
import { newMatch } from "../src/core/match";
import { R } from "../src/core/table";

describe("table links", () => {
  it("a racked table comes back where it was, to half a centimetre", () => {
    const m = newMatch(0, () => 0.3, "practice");
    const code = encodeLayout(m.balls);
    expect(code.length).toBeLessThanOrEqual(57);
    expect(code).toMatch(/^[A-Za-z0-9_-]+$/);
    const back = decodeLayout(code)!;
    expect(back).toHaveLength(16);
    for (const b of m.balls) {
      const c = back.find(x => x.n === b.n)!;
      expect(c.pocket).toBeNull();
      expect(Math.abs(c.p.x - b.p.x)).toBeLessThanOrEqual(0.3);
      expect(Math.abs(c.p.y - b.p.y)).toBeLessThanOrEqual(0.3);
    }
    // and no two balls end up in each other
    for (const a of back) for (const c of back) if (a.n < c.n) expect(Math.hypot(a.p.x - c.p.x, a.p.y - c.p.y)).toBeGreaterThanOrEqual(2 * R);
  });

  it("balls down stay down", () => {
    const m = newMatch(0, () => 0.3, "practice");
    for (const b of m.balls) if (b.n > 3) b.pocket = 1;
    const back = decodeLayout(encodeLayout(m.balls))!;
    expect(back.filter(b => b.pocket === null).map(b => b.n)).toEqual([0, 1, 2, 3]);
    expect(back.filter(b => b.pocket !== null)).toHaveLength(12);
  });

  it("turns away codes that aren't tables", () => {
    const ball = (n: number, x: number, y: number) => ({ n, p: { x, y }, v: { x: 0, y: 0 }, s: { x: 0, y: 0 }, e: 0, pocket: null });
    expect(decodeLayout("")).toBeNull();
    expect(decodeLayout("zzz")).toBeNull();
    expect(decodeLayout("a!!")).toBeNull();
    expect(decodeLayout(encodeLayout([ball(0, 50, 50)]))).toBeNull(); // nothing to hit
    expect(decodeLayout(encodeLayout([ball(1, 50, 50), ball(2, 80, 50)]))).toBeNull(); // no cue ball
    expect(decodeLayout(encodeLayout([ball(0, 50, 50), ball(1, 50 + R, 50)]))).toBeNull(); // overlapping
    expect(decodeLayout(encodeLayout([ball(0, 50, 50), ball(1, 1, 50)]))).toBeNull(); // in the cushion
    expect(decodeLayout(encodeLayout([ball(0, 50, 50), ball(8, 120, 60)]))).not.toBeNull();
  });
});
