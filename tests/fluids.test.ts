import { describe, expect, it } from "vitest";
import { World } from "../src/game/world/World";
import { Block } from "../src/game/world/blocks";
import { Fluids, MAX_FLOW } from "../src/game/world/Fluids";
import { blockBoxes } from "../src/game/world/shapes";
import { boxCollides, moveBox } from "../src/game/physics";

const floor = () => {
  const w = new World(32, 16, 32);
  w.fill(0, 0, 0, 31, 3, 31, Block.Stone);
  return w;
};

/** Run the fluid simulation, applying its edits, until nothing changes. */
function settle(w: World, f: Fluids, limit = 200): void {
  for (let n = 0; n < limit && f.pending; n++) {
    const { edits } = f.step();
    for (const [x, y, z, id, meta] of edits) {
      w.set(x, y, z, id, meta);
      f.touch(x, y, z);
    }
  }
}

describe("water", () => {
  it("spreads from a source, thinning out, then drains when the source is gone", () => {
    const w = floor();
    const f = new Fluids(w);
    w.set(16, 4, 16, Block.Water, 0);
    f.touch(16, 4, 16);
    settle(w, f);
    expect(w.getMeta(17, 4, 16)).toBe(1);
    expect(w.getMeta(16, 4, 19)).toBe(3);
    expect(w.isWater(16 + MAX_FLOW, 4, 16)).toBe(true);
    expect(w.isWater(16 + MAX_FLOW + 1, 4, 16)).toBe(false);
    expect(w.isWater(16, 5, 16)).toBe(false); // doesn't climb

    w.set(16, 4, 16, Block.Air);
    f.touch(16, 4, 16);
    settle(w, f);
    let left = 0;
    for (let z = 0; z < 32; z++) for (let x = 0; x < 32; x++) if (w.isWater(x, 4, z)) left++;
    expect(left).toBe(0);
  });

  it("falls down off a ledge, then spreads at the bottom", () => {
    const w = floor();
    w.fill(0, 4, 0, 15, 8, 31, Block.Stone); // a cliff top at y 8 for x < 16
    const f = new Fluids(w);
    w.set(15, 9, 16, Block.Water, 0);
    f.touch(15, 9, 16);
    settle(w, f);
    expect(w.isWater(16, 9, 16)).toBe(true); // over the edge
    expect(w.isWater(16, 5, 16)).toBe(true); // falling column
    expect(w.isWater(18, 4, 16)).toBe(true); // spreading at the bottom
  });

  it("a hole dug next to a lake fills in, and two sources make a new one", () => {
    const w = floor();
    w.fill(10, 4, 10, 12, 4, 10, Block.Water); // a row of sources
    w.fill(10, 4, 12, 12, 4, 12, Block.Water); // and another
    const f = new Fluids(w);
    f.touch(11, 4, 11); // the gap between them
    const fill = f.step().edits.find(([x, y, z]) => x === 11 && y === 4 && z === 11);
    expect(fill).toEqual([11, 4, 11, Block.Water, 0]);
  });

  it("sand with nothing under it starts falling", () => {
    const w = floor();
    w.set(5, 8, 5, Block.Sand);
    const f = new Fluids(w);
    f.touch(5, 8, 5);
    const { falling } = f.step();
    expect(falling).toEqual([[5, 8, 5, Block.Sand, 0]]);
    w.set(6, 4, 6, Block.Sand);
    f.touch(6, 4, 6);
    expect(f.step().falling).toEqual([]);
  });
});

describe("block shapes", () => {
  it("slabs, stairs and doors have the right boxes", () => {
    const w = floor();
    expect(blockBoxes(w, 0, 4, 0, Block.PlankSlab, 0, "collide")).toEqual([[0, 0, 0, 1, 0.5, 1]]);
    expect(blockBoxes(w, 0, 4, 0, Block.PlankSlab, 1, "collide")).toEqual([[0, 0.5, 0, 1, 1, 1]]);
    expect(blockBoxes(w, 0, 4, 0, Block.CobbleStairs, 3, "collide")?.length).toBe(2);
    const closed = blockBoxes(w, 0, 4, 0, Block.Door, 0, "collide")!;
    const open = blockBoxes(w, 0, 4, 0, Block.Door, 4, "collide")!;
    expect(closed).not.toEqual(open);
  });

  it("you walk onto a slab but bump into a fence", () => {
    const w = floor();
    w.set(10, 4, 10, Block.PlankSlab, 0);
    // Standing on the slab: feet rest at 4.5
    const p = { x: 10.5, y: 5, z: 10.5 };
    moveBox(w, p, 0.3, 1.8, "y", -2);
    expect(p.y).toBeCloseTo(4.5, 3);

    w.set(14, 4, 10, Block.Fence);
    const q = { x: 12.5, y: 4, z: 10.5 };
    const blocked = moveBox(w, q, 0.3, 1.8, "x", 3);
    expect(blocked).toBe(true);
    expect(q.x).toBeLessThan(14.375 - 0.29);
    // Fences are too tall to hop over: a box 1.2 up still hits
    expect(boxCollides(w, { x: 14.5, y: 5.2, z: 10.5 }, 0.3, 1.8)).toBe(true);
  });
});
