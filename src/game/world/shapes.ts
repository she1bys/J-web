import { Block, BLOCKS, FACING_DIRS, isOpaque } from "./blocks";
import type { World } from "./World";

/** An axis-aligned box inside a block cell: [x0, y0, z0, x1, y1, z1] in 0–1 (fences reach 1.5 up). */
export type Box = [number, number, number, number, number, number];

const FULL: Box = [0, 0, 0, 1, 1, 1];

/** Does a fence at (x, y, z) join the block next to it? (other fences, gates, or solid blocks) */
function joins(world: World, x: number, y: number, z: number): boolean {
  const id = world.get(x, y, z);
  return id === Block.Fence || isOpaque(id);
}

/** The half of a cell in a facing direction (used by stairs and doors). */
function half(facing: number, y0: number, y1: number): Box {
  const [dx, , dz] = FACING_DIRS[facing & 3];
  if (dx > 0) return [0.5, y0, 0, 1, y1, 1];
  if (dx < 0) return [0, y0, 0, 0.5, y1, 1];
  if (dz > 0) return [0, y0, 0.5, 1, y1, 1];
  return [0, y0, 0, 1, y1, 0.5];
}

/** A thin door panel along one side of the cell. */
function doorPanel(meta: number): Box {
  const facing = meta & 3;
  const open = (meta & 4) !== 0;
  // An open door swings to lie along the side next to its hinge.
  const side = open ? (facing + 1) & 3 : facing;
  const t = 3 / 16;
  const [dx, , dz] = FACING_DIRS[side];
  if (dx > 0) return [1 - t, 0, 0, 1, 1, 1];
  if (dx < 0) return [0, 0, 0, t, 1, 1];
  if (dz > 0) return [0, 0, 1 - t, 1, 1, 1];
  return [0, 0, 0, 1, 1, t];
}

/**
 * The boxes a block is made of. `purpose` "collide" gives what you bump into (fences are
 * 1.5 tall so you can't hop over); "render" gives what's drawn (thinner fence rails).
 * Returns null for blocks you pass through (air, water, plants, torches).
 */
export function blockBoxes(world: World, x: number, y: number, z: number, id: number, meta: number, purpose: "render" | "collide"): Box[] | null {
  const def = BLOCKS[id];
  if (!def) return null;
  if (purpose === "collide" && !def.solid) return null;
  const shape = def.shape;
  switch (shape.kind) {
    case "cube":
      return [FULL];
    case "cross":
      return purpose === "collide" ? null : null;
    case "box":
      return [[0, 0, 0, 1, shape.height, 1]];
    case "slab":
      return [meta & 1 ? [0, 0.5, 0, 1, 1, 1] : [0, 0, 0, 1, 0.5, 1]];
    case "stairs":
      return [[0, 0, 0, 1, 0.5, 1], half(meta, 0.5, 1)];
    case "door":
      return [doorPanel(meta)];
    case "fence": {
      const top = purpose === "collide" ? 1.5 : 1;
      const p = 0.375, q = 0.625;
      const boxes: Box[] = [[p, 0, p, q, top, q]];
      const rail = (x0: number, z0: number, x1: number, z1: number) => {
        if (purpose === "collide") boxes.push([x0, 0, z0, x1, top, z1]);
        else {
          boxes.push([x0, 0.75, z0, x1, 0.9, z1]);
          boxes.push([x0, 0.4, z0, x1, 0.55, z1]);
        }
      };
      const r0 = 0.4375, r1 = 0.5625;
      if (joins(world, x - 1, y, z)) rail(0, r0, p, r1);
      if (joins(world, x + 1, y, z)) rail(q, r0, 1, r1);
      if (joins(world, x, y, z - 1)) rail(r0, 0, r1, p);
      if (joins(world, x, y, z + 1)) rail(r0, q, r1, 1);
      return boxes;
    }
  }
}
