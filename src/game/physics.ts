import type { World } from "./world/World";

export interface Vec3Mut { x: number; y: number; z: number }

/** Does an upright box (feet at pos, half width hw, height h) overlap any solid block? */
export function boxCollides(world: World, p: Vec3Mut, hw: number, h: number): boolean {
  const x0 = Math.floor(p.x - hw + 1e-4);
  const x1 = Math.floor(p.x + hw - 1e-4);
  const y0 = Math.floor(p.y + 1e-4);
  const y1 = Math.floor(p.y + h - 1e-4);
  const z0 = Math.floor(p.z - hw + 1e-4);
  const z1 = Math.floor(p.z + hw - 1e-4);
  for (let y = y0; y <= y1; y++) {
    for (let z = z0; z <= z1; z++) {
      for (let x = x0; x <= x1; x++) if (world.isSolid(x, y, z)) return true;
    }
  }
  return false;
}

/** Move a box along one axis; on contact snap it flush to the block. Returns true if blocked. */
export function moveBox(world: World, p: Vec3Mut, hw: number, h: number, axis: "x" | "y" | "z", d: number): boolean {
  if (!d) return false;
  const before = p[axis];
  p[axis] += d;
  if (!boxCollides(world, p, hw, h)) return false;
  if (axis === "y") p.y = d < 0 ? Math.floor(p.y) + 1 : Math.floor(p.y + h) - h - 1e-4;
  else p[axis] = d > 0 ? Math.floor(p[axis] + hw) - hw - 1e-4 : Math.floor(p[axis] - hw) + 1 + hw + 1e-4;
  if (boxCollides(world, p, hw, h)) p[axis] = before;
  return true;
}
