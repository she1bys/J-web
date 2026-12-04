import * as THREE from "three";
import { Block, BLOCKS } from "../world/blocks";
import { tileUV } from "../textures/atlas";
import type { World } from "../world/World";

interface Faller {
  id: number;
  meta: number;
  mesh: THREE.Mesh;
  x: number;
  z: number;
  y: number;
  vy: number;
}

/**
 * Sand and gravel with nothing under them drop as a falling block and settle where they land.
 * `land` places the block (or drops it as an item if the spot is taken).
 */
export class FallingBlocks {
  private list: Faller[] = [];
  private mat: THREE.MeshBasicMaterial;
  private geos = new Map<number, THREE.BufferGeometry>();

  constructor(private scene: THREE.Scene, private world: World, texture: THREE.Texture) {
    this.mat = new THREE.MeshBasicMaterial({ map: texture });
  }

  get count(): number {
    return this.list.length;
  }

  private geo(id: number): THREE.BufferGeometry {
    let g = this.geos.get(id);
    if (g) return g;
    g = new THREE.BoxGeometry(1, 1, 1);
    const tiles = BLOCKS[id]?.tiles ?? [0, 0, 0];
    const faceTile = [tiles[1], tiles[1], tiles[0], tiles[2], tiles[1], tiles[1]];
    const uv = g.attributes.uv;
    for (let f = 0; f < 6; f++) {
      const [u0, v0, u1, v1] = tileUV(faceTile[f]);
      for (let k = 0; k < 4; k++) {
        const i = f * 4 + k;
        uv.setXY(i, u0 + uv.getX(i) * (u1 - u0), v0 + uv.getY(i) * (v1 - v0));
      }
    }
    this.geos.set(id, g);
    return g;
  }

  /** Start a block falling from cell (x, y, z). The caller removes it from the world. */
  spawn(id: number, meta: number, x: number, y: number, z: number): void {
    const mesh = new THREE.Mesh(this.geo(id), this.mat);
    mesh.position.set(x + 0.5, y + 0.5, z + 0.5);
    this.scene.add(mesh);
    this.list.push({ id, meta, mesh, x, z, y, vy: 0 });
  }

  update(dt: number, light: number, land: (id: number, meta: number, x: number, y: number, z: number) => void): void {
    this.mat.color.setScalar(light);
    for (let i = this.list.length - 1; i >= 0; i--) {
      const f = this.list[i];
      f.vy = Math.max(-30, f.vy - 28 * dt);
      const next = f.y + f.vy * dt;
      // Land on the first thing that isn't air or water below.
      const cell = Math.floor(next);
      const below = this.world.get(f.x, cell, f.z);
      const blocked = cell < 0 || (below !== Block.Air && below !== Block.Water);
      if (blocked) {
        const at = Math.max(0, cell + 1);
        this.remove(i);
        land(f.id, f.meta, f.x, at, f.z);
        continue;
      }
      f.y = next;
      f.mesh.position.y = f.y + 0.5;
    }
  }

  private remove(i: number): void {
    this.list[i].mesh.removeFromParent();
    this.list.splice(i, 1);
  }

  dispose(): void {
    for (const f of this.list) f.mesh.removeFromParent();
    this.list = [];
    for (const g of this.geos.values()) g.dispose();
    this.mat.dispose();
  }
}
