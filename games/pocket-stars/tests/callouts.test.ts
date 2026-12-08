import { describe, expect, it } from "vitest";
import { callout } from "../src/core/callouts";
import type { SimEvent } from "../src/core/physics";

const hit = (a: number, b: number): SimEvent => ({ kind: "hit", a, b, speed: 100 });
const rail = (ball: number): SimEvent => ({ kind: "rail", ball, speed: 100 });
const pot = (ball: number): SimEvent => ({ kind: "pocket", ball, pocket: 0, speed: 100, at: { x: 0, y: 0 }, v: { x: 0, y: 0 } });

describe("shot callouts", () => {
  it("a plain pot is nothing special", () => expect(callout([hit(0, 3), pot(3)])).toBeNull());
  it("two down is a double, three a triple", () => {
    expect(callout([hit(0, 3), hit(3, 5), pot(3), pot(5)])?.text).toBe("Double!");
    expect(callout([hit(0, 3), pot(3), pot(5), pot(6)])?.text).toBe("Triple!");
  });
  it("a ball sent in by another ball is a combination", () => expect(callout([hit(0, 3), hit(3, 5), pot(5)])?.text).toBe("Combination!"));
  it("off a cushion after the hit is a bank", () => expect(callout([hit(0, 3), rail(3), pot(3)])?.text).toBe("Bank shot!"));
  it("a cushion before the cue ball reached the ball is a kick", () => expect(callout([rail(0), hit(0, 3), pot(3)])?.text).toBe("Kick shot!"));
  it("a long way to the pocket is a long pot", () => {
    expect(callout([hit(0, 3), pot(3)], new Map([[3, 180]]))?.text).toBe("Long pot!");
    expect(callout([hit(0, 3), pot(3)], new Map([[3, 60]]))).toBeNull();
  });
  it("the cue ball going down isn't a pot", () => expect(callout([hit(0, 3), pot(0)])).toBeNull());
});
