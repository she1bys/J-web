import { describe, expect, it } from "vitest";
import { jawBounce, newBall, simulate, type Ball } from "../src/core/physics";
import { POCKETS } from "../src/core/table";

/** How wide (cm, across its path) the band of rolling balls that a pocket takes first time is. */
function window_(pk: number, deg: number, speed: number): number {
  const P = POCKETS[pk];
  const a = (deg * Math.PI) / 180;
  const dir = { x: Math.cos(a), y: Math.sin(a) };
  const side = { x: -dir.y, y: dir.x };
  let n = 0;
  for (let off = -6; off <= 6.001; off += 0.25) {
    const b: Ball = newBall(1, P.mouth.x - dir.x * 60 + side.x * off, P.mouth.y - dir.y * 60 + side.y * off);
    b.v = { x: dir.x * speed, y: dir.y * speed };
    b.s = { ...b.v };
    // (only its first arrival: a ball that rattles out may come round again)
    simulate([b], 75 / speed + 0.12);
    if (b.pocket === pk) n++;
  }
  return n * 0.25;
}

describe("pockets", () => {
  it("jaws deaden a soft touch and throw back a hard one", () => {
    expect(jawBounce(10)).toBeCloseTo(0.55);
    expect(jawBounce(1000)).toBeCloseTo(0.85);
    for (let s = 0; s < 400; s += 20) expect(jawBounce(s + 20)).toBeGreaterThanOrEqual(jawBounce(s));
  });

  it("a side pocket takes a soft ball at an angle far more readily than a hard one", () => {
    const soft = window_(1, 230, 80), hard = window_(1, 230, 650);
    expect(soft).toBeGreaterThan(5.5);
    expect(hard).toBeLessThan(soft * 0.7);
    expect(hard).toBeGreaterThan(2); // (hard to make, never impossible)
  });

  it("straight into a side pocket, hard, still drops, if a touch narrower", () => {
    const soft = window_(1, 270, 80), hard = window_(1, 270, 650);
    expect(hard).toBeGreaterThan(6);
    expect(hard).toBeLessThanOrEqual(soft);
  });

  it("a corner pocket barely minds the pace", () => {
    expect(window_(0, 225, 650)).toBeGreaterThanOrEqual(window_(0, 225, 80) - 0.5);
  });

  it("a ball that slows to a stop over the hole drops: none is left hanging", () => {
    for (const pk of POCKETS) {
      const b = newBall(1, pk.hole.x * 0.6 + pk.mouth.x * 0.4, pk.hole.y * 0.6 + pk.mouth.y * 0.4);
      b.v = { x: (pk.hole.x - b.p.x) * 4, y: (pk.hole.y - b.p.y) * 4 };
      b.s = { ...b.v };
      simulate([b], 3);
      expect(b.pocket).toBe(pk.id);
      expect(b.f).toBeUndefined();
    }
  });
});
