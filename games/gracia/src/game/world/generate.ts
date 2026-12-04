import { createRng } from "../../core/random";
import { getMap, worldDimensions, type WorldSize } from "../maps";
import type { Vec3 } from "../maps/types";
import { Lighting } from "./Lighting";
import { World } from "./World";

/** What it takes to build a world from scratch. */
export interface WorldRecipe {
  mapId: string;
  seed: number;
  size?: WorldSize;
  /** The player's saved changes (index, value pairs), applied after generating. */
  edits: readonly number[];
}

/** A generated, lit world, ready to play. Its buffers can be moved between threads. */
export interface BuiltWorld {
  sx: number; sy: number; sz: number;
  data: Uint8Array;
  meta: Uint8Array;
  light: Uint8Array;
  spawn: Vec3 & { yaw: number };
}

/** Generate the map, apply the player's changes, and light it. Runs in a worker or inline. */
export function buildWorld(r: WorldRecipe): BuiltWorld {
  const map = getMap(r.mapId);
  const size = worldDimensions(map, r.size);
  const world = new World(size.x, size.y, size.z);
  const layout = map.generate(world, { seed: r.seed, rng: createRng(r.seed) });
  world.applyEdits(r.edits);
  new Lighting(world).computeAll();
  return { sx: world.sx, sy: world.sy, sz: world.sz, data: world.data, meta: world.meta, light: world.light, spawn: layout.spawn };
}
