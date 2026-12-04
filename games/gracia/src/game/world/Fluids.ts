import { Block, BLOCKS } from "./blocks";
import type { World } from "./World";

/** Flowing water reaches this many blocks from its source. */
export const MAX_FLOW = 7;

export type Cell = [number, number, number, number, number];

const SIDES: [number, number][] = [[1, 0], [-1, 0], [0, 1], [0, -1]];

/**
 * Flowing water and falling blocks. Water's meta is its level: 0 is a source block, 1–7 is
 * flowing water getting thinner further from the source. Only cells near a change are looked
 * at, so a still ocean costs nothing. Call `touch` when blocks change and `step` a few times a
 * second; `step` returns the edits to make and the blocks that should start falling.
 */
export class Fluids {
  private queue = new Set<number>();

  constructor(private world: World) {}

  get pending(): number {
    return this.queue.size;
  }

  /** A block changed: look at it and its neighbours next step. */
  touch(x: number, y: number, z: number): void {
    const w = this.world;
    for (const [dx, dy, dz] of [[0, 0, 0], [1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]]) {
      const nx = x + dx, ny = y + dy, nz = z + dz;
      if (w.inBounds(nx, ny, nz)) this.queue.add(w.index(nx, ny, nz));
    }
  }

  /** The level water should have in (x, y, z), or -1 for none. Sources keep themselves. */
  expected(x: number, y: number, z: number): number {
    const w = this.world;
    let sources = 0;
    let best = Infinity;
    for (const [dx, dz] of SIDES) {
      const nx = x + dx, nz = z + dz;
      if (!w.isWater(nx, y, nz)) continue;
      const level = w.getMeta(nx, y, nz);
      if (level === 0) sources++;
      // Water spreads sideways from a source, or once it's resting on something.
      const below = w.get(nx, y - 1, nz);
      const resting = below !== Block.Air && !(below === Block.Water && w.getMeta(nx, y - 1, nz) > 0);
      if (level === 0 || resting) best = Math.min(best, level + 1);
    }
    // Two sources side by side over something firm make a new source (pools refill).
    const under = w.get(x, y - 1, z);
    if (sources >= 2 && (BLOCKS[under]?.solid || (under === Block.Water && w.getMeta(x, y - 1, z) === 0))) return 0;
    if (w.isWater(x, y + 1, z)) return 1;
    return best <= MAX_FLOW ? best : -1;
  }

  /** Advance one tick: up to `max` queued cells. */
  step(max = 400): { edits: Cell[]; falling: Cell[] } {
    const w = this.world;
    const edits: Cell[] = [];
    const falling: Cell[] = [];
    const cells = [...this.queue].slice(0, max);
    for (const i of cells) this.queue.delete(i);
    for (const i of cells) {
      const [x, y, z] = w.coords(i);
      const id = w.data[i];
      const def = BLOCKS[id];
      if (def?.falls) {
        const below = w.get(x, y - 1, z);
        if (y > 0 && (below === Block.Air || below === Block.Water)) falling.push([x, y, z, id, w.meta[i]]);
        continue;
      }
      if (id === Block.Water) {
        if (w.meta[i] === 0) continue;
        const want = this.expected(x, y, z);
        if (want < 0) edits.push([x, y, z, Block.Air, 0]);
        else if (want !== w.meta[i]) edits.push([x, y, z, Block.Water, want]);
      } else if (id === Block.Air) {
        const want = this.expected(x, y, z);
        if (want >= 0) edits.push([x, y, z, Block.Water, want]);
      }
    }
    return { edits, falling };
  }
}
