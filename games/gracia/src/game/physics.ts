import type { World } from "./world/World";
import { blockBoxes, type Box } from "./world/shapes";

export interface Vec3Mut { x: number; y: number; z: number }

const FULL: Box = [0, 0, 0, 1, 1, 1];
const EPS = 1e-4;

/** Solid boxes in one cell, in cell-local coordinates. The world's sides and floor are walls. */
function cellBoxes(world: World, x: number, y: number, z: number): Box[] {
  if (x < 0 || z < 0 || x >= world.sx || z >= world.sz || y < 0) return [FULL];
  if (y >= world.sy) return [];
  const i = world.index(x, y, z);
  return blockBoxes(world, x, y, z, world.data[i], world.meta[i], "collide") ?? [];
}

/** Every solid box (in world coordinates) touching a region. Fences reach 1.5 up, so look one cell lower. */
function boxesIn(world: World, min: number[], max: number[], visit: (b: number[]) => boolean | void): boolean {
  for (let y = Math.floor(min[1]) - 1; y <= Math.floor(max[1] - EPS); y++) {
    for (let z = Math.floor(min[2]); z <= Math.floor(max[2] - EPS); z++) {
      for (let x = Math.floor(min[0]); x <= Math.floor(max[0] - EPS); x++) {
        for (const b of cellBoxes(world, x, y, z)) {
          if (visit([x + b[0], y + b[1], z + b[2], x + b[3], y + b[4], z + b[5]])) return true;
        }
      }
    }
  }
  return false;
}

const overlaps = (aMin: number[], aMax: number[], b: number[], skip = -1) => {
  for (let k = 0; k < 3; k++) {
    if (k === skip) continue;
    if (aMax[k] <= b[k] + EPS || aMin[k] >= b[k + 3] - EPS) return false;
  }
  return true;
};

/** Does an upright box (feet at pos, half width hw, height h) overlap anything solid? */
export function boxCollides(world: World, p: Vec3Mut, hw: number, h: number): boolean {
  const min = [p.x - hw, p.y, p.z - hw];
  const max = [p.x + hw, p.y + h, p.z + hw];
  return boxesIn(world, min, max, b => overlaps(min, max, b));
}

/**
 * Move a box along one axis by up to `d`, stopping flush against the first solid box in the
 * way. Works with any block shape (slabs, stairs, fences, doors). Returns true if blocked.
 */
export function moveBox(world: World, p: Vec3Mut, hw: number, h: number, axis: "x" | "y" | "z", d: number): boolean {
  if (!d) return false;
  const ax = axis === "x" ? 0 : axis === "y" ? 1 : 2;
  const min = [p.x - hw, p.y, p.z - hw];
  const max = [p.x + hw, p.y + h, p.z + hw];
  const sMin = [...min];
  const sMax = [...max];
  if (d > 0) sMax[ax] += d;
  else sMin[ax] += d;
  let allowed = d;
  boxesIn(world, sMin, sMax, b => {
    if (!overlaps(min, max, b, ax)) return;
    if (d > 0 && b[ax] >= max[ax] - EPS) allowed = Math.min(allowed, b[ax] - max[ax] - EPS);
    else if (d < 0 && b[ax + 3] <= min[ax] + EPS) allowed = Math.max(allowed, b[ax + 3] - min[ax] + EPS);
  });
  if (Math.sign(allowed) !== Math.sign(d)) allowed = 0;
  p[axis] += allowed;
  return Math.abs(allowed - d) > 1e-6;
}
