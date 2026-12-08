import { describe, expect, it } from "vitest";
import { bringBack, canMove, finishShot, newMatch } from "../src/core/match";
import { R, W, H, FOOT } from "../src/core/table";

const practice = () => newMatch(0, () => 0.5, "practice");

describe("free table", () => {
  it("lets a ball go anywhere on the cloth clear of the others", () => {
    const m = practice();
    expect(canMove(m, 1, { x: W / 4, y: H / 2 + 20 })).toBe(true);
    // not on top of a neighbour, nor off the cloth
    const other = m.balls.find(b => b.n !== 1 && b.n !== 0)!;
    expect(canMove(m, 1, { x: other.p.x + R, y: other.p.y })).toBe(false);
    expect(canMove(m, 1, { x: R / 2, y: H / 2 })).toBe(false);
    expect(canMove(m, 0, { x: W / 2, y: H - R })).toBe(true);
  });

  it("puts a potted ball back on the foot spot, or the nearest free place, and marks the table", () => {
    const m = practice();
    const five = m.balls.find(b => b.n === 5)!;
    five.pocket = 2;
    expect(bringBack(m, 5)).toBe(true);
    expect(five.pocket).toBeNull();
    expect(m.rules.arranged).toBe(true);
    // the rack covers the foot spot, so it lands clear of every ball
    for (const b of m.balls) if (b.n !== 5) expect(Math.hypot(b.p.x - five.p.x, b.p.y - five.p.y)).toBeGreaterThanOrEqual(2 * R);
    expect(bringBack(m, 5)).toBe(false); // already on the table
  });

  it("lands on the foot spot itself when it's free", () => {
    const m = practice();
    for (const b of m.balls) if (b.n !== 0) b.pocket = 1;
    bringBack(m, 9);
    expect(m.balls.find(b => b.n === 9)!.p).toEqual(FOOT);
  });

  it("keeps the mark through the shots that follow", () => {
    const m = practice();
    m.rules = { ...m.rules, arranged: true };
    const before = m.balls.map(b => ({ ...b, p: { ...b.p }, v: { ...b.v }, s: { ...b.s } }));
    finishShot(m, before, [{ kind: "hit", a: 0, b: 1, speed: 1 }], null, ["You", ""]);
    expect(m.rules.arranged).toBe(true);
  });
});
