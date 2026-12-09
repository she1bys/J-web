import { describe, expect, it } from "vitest";
import { bankLayout, makes } from "../src/core/banks";
import { newBall, simulate, strike } from "../src/core/physics";
import { POCKETS, onCloth } from "../src/core/table";

const seeded = (seed: number) => () => {
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};

describe("bank trainer", () => {
  it("every layout can be made, off the cushion across the table", () => {
    const r = seeded(4);
    const t0 = Date.now();
    for (let i = 0; i < 25; i++) {
      const l = bankLayout(r);
      expect(onCloth(l.obj, 6) && onCloth(l.cue, 6)).toBe(true);
      expect(makes(l.cue, l.obj, l.pocket, l.aim, l.power)).toBe(true);
      // the ball and its pocket are on opposite halves: it has to come off the far cushion
      const pk = POCKETS[l.pocket];
      const balls = [newBall(0, l.cue.x, l.cue.y), newBall(1, l.obj.x, l.obj.y)];
      strike(balls[0], l.aim, l.power, 0, 0);
      const ev = simulate(balls, 12);
      const rails = ev.filter(e => e.kind === "rail" && e.ball === 1).length;
      expect(rails, `layout ${i} to pocket ${pk.id}`).toBeGreaterThanOrEqual(1);
    }
    // quick enough to build between shots
    expect((Date.now() - t0) / 25).toBeLessThan(250);
  });
});
