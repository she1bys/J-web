import { describe, expect, it } from "vitest";
import { MAPS, worldDimensions } from "../src/game/maps";
import { buildWorld } from "../src/game/world/generate";

describe("world sizes", () => {
  it("large and huge worlds scale across, not up", () => {
    const m = MAPS[0];
    expect(worldDimensions(m)).toEqual(m.size);
    expect(worldDimensions(m, "large")).toEqual({ x: m.size.x * 2, y: m.size.y, z: m.size.z * 2 });
    expect(worldDimensions(m, "huge").x).toBe(m.size.x * 3);
  });

  for (const map of MAPS) {
    it(`${map.name}: a large world generates, is lit, and spawns near the middle on dry land`, () => {
      const w = buildWorld({ mapId: map.id, seed: 1234, size: "large", edits: [] });
      expect(w.sx).toBe(map.size.x * 2);
      expect(w.data.length).toBe(w.sx * w.sy * w.sz);
      // Spawn is in the middle half of the world, not stuck in a corner
      expect(w.spawn.x).toBeGreaterThan(w.sx * 0.2);
      expect(w.spawn.x).toBeLessThan(w.sx * 0.8);
      expect(w.spawn.z).toBeGreaterThan(w.sz * 0.2);
      expect(w.spawn.z).toBeLessThan(w.sz * 0.8);
      // Open sky above the spawn is fully lit
      const i = (w.sy - 1) * w.sz * w.sx + Math.floor(w.spawn.z) * w.sx + Math.floor(w.spawn.x);
      expect(w.light[i] >> 4).toBe(15);
    });
  }

  it("applies saved edits when building", () => {
    const plain = buildWorld({ mapId: "flatlands", seed: 1, edits: [] });
    const i = 10 * plain.sz * plain.sx + 5 * plain.sx + 5;
    const edited = buildWorld({ mapId: "flatlands", seed: 1, edits: [i, 7 + 2 * 256] });
    expect(edited.data[i]).toBe(7);
    expect(edited.meta[i]).toBe(2);
  });
});
