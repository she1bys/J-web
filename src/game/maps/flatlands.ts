import { Block } from "../world/blocks";
import type { MapDefinition } from "./types";

/** A flat, open space for building. You can fly here. */
export const flatlands: MapDefinition = {
  id: "flatlands",
  name: "Flatlands",
  description: "Creative mode: build anything, fly",
  size: { x: 80, y: 48, z: 80 },
  seed: 5,
  sky: { day: 0xc8e6ff, night: 0x0b1026, dusk: 0xffb38a },
  ambience: { wind: 0.3, birds: 0.5, waves: 0, crickets: 0.5 },
  weather: { chance: 0.3 },
  fog: [36, 90],
  hotbar: [Block.Grass, Block.Planks, Block.Brick, Block.Cobble, Block.Glass, Block.Sandstone, Block.Ice, Block.Lantern, Block.Rose],
  startTime: 0.2,
  defaultMode: "creative",

  generate(w) {
    const GROUND = 4;
    w.fill(0, 0, 0, w.sx - 1, 0, w.sz - 1, Block.Bedrock);
    w.fill(0, 1, 0, w.sx - 1, GROUND - 1, w.sz - 1, Block.Dirt);
    w.fill(0, GROUND, 0, w.sx - 1, GROUND, w.sz - 1, Block.Grass);

    // Landmarks are laid out for the map's normal size; bigger worlds keep them in the middle.
    const ox = (w.sx - 80) >> 1, oz = (w.sz - 80) >> 1;
    const spawn = { x: 40 + ox, z: 60 + oz };
    return {
      spawn: { x: spawn.x + 0.5, y: GROUND + 1, z: spawn.z + 0.5, yaw: 0 },
    };
  },
};
