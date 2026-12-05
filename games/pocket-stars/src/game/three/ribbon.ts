import * as THREE from "three";
import type { Vec } from "../../core/table";

/**
 * A thick line on the cloth with a black outline, for the aiming aids: a white ribbon over a wider
 * black one, with round joins and ends, along any path (straight, curved or turning off a
 * cushion). Widths are in screen pixels, so it looks the same on a phone and a big screen.
 */

const CAP = 10; // segments in a round join or end
const MAX_POINTS = 96;

class Strip {
  readonly mesh: THREE.Mesh;
  private readonly pos: Float32Array;
  private readonly geo = new THREE.BufferGeometry();

  constructor(color: THREE.ColorRepresentation, y: number, order: number) {
    // per segment two triangles; per point a round cap of CAP triangles
    this.pos = new Float32Array(((MAX_POINTS - 1) * 6 + MAX_POINTS * CAP * 3) * 3);
    this.geo.setAttribute("position", new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    const mat = new THREE.MeshBasicMaterial({ color, depthWrite: false, toneMapped: false, side: THREE.DoubleSide });
    this.mesh = new THREE.Mesh(this.geo, mat);
    this.mesh.position.y = y;
    this.mesh.renderOrder = order;
    this.mesh.frustumCulled = false;
  }

  get material(): THREE.MeshBasicMaterial {
    return this.mesh.material as THREE.MeshBasicMaterial;
  }

  /** Lay the strip along the points (table cm), `half` cm either side. */
  set(points: Vec[], half: number): void {
    const n = Math.min(points.length, MAX_POINTS);
    let i = 0;
    const put = (x: number, z: number) => { this.pos[i++] = x; this.pos[i++] = 0; this.pos[i++] = z; };
    for (let k = 0; k + 1 < n; k++) {
      const a = points[k], b = points[k + 1];
      const dx = b.x - a.x, dy = b.y - a.y;
      const l = Math.hypot(dx, dy);
      if (l < 1e-6) continue;
      const nx = (-dy / l) * half, ny = (dx / l) * half;
      put(a.x + nx, a.y + ny); put(b.x + nx, b.y + ny); put(b.x - nx, b.y - ny);
      put(a.x + nx, a.y + ny); put(b.x - nx, b.y - ny); put(a.x - nx, a.y - ny);
    }
    for (let k = 0; k < n; k++) {
      const c = points[k];
      for (let j = 0; j < CAP; j++) {
        const a0 = (j / CAP) * Math.PI * 2, a1 = ((j + 1) / CAP) * Math.PI * 2;
        put(c.x, c.y);
        put(c.x + Math.cos(a1) * half, c.y + Math.sin(a1) * half);
        put(c.x + Math.cos(a0) * half, c.y + Math.sin(a0) * half);
      }
    }
    this.geo.setDrawRange(0, i / 3);
    (this.geo.getAttribute("position") as THREE.BufferAttribute).needsUpdate = true;
  }
}

export class Ribbon {
  readonly group = new THREE.Group();
  private readonly outline: Strip;
  private readonly core: Strip;

  /** `y`: height above the cloth. Drawn after the cloth, the outline first. */
  constructor(y = 0.12) {
    this.outline = new Strip("#000000", y, 4);
    this.core = new Strip("#ffffff", y + 0.02, 5);
    this.group.add(this.outline.mesh, this.core.mesh);
    this.group.visible = false;
  }

  set visible(v: boolean) {
    this.group.visible = v;
  }

  setColor(color: THREE.ColorRepresentation): void {
    this.core.material.color.set(color);
  }

  /**
   * Show it along the points. `cmPerPx`: centimetres per screen pixel; `core` and `edge` the white
   * line's width and the outline's thickness, in pixels.
   */
  draw(points: Vec[], cmPerPx: number, core = 3.4, edge = 1.6): void {
    if (points.length < 2) { this.group.visible = false; return; }
    this.core.set(points, (core / 2) * cmPerPx);
    this.outline.set(points, (core / 2 + edge) * cmPerPx);
    this.group.visible = true;
  }
}

/** Trim a path so it starts `from` cm along it and is at most `len` cm long. */
export function trimPath(path: Vec[], from: number, len: number): Vec[] {
  const out: Vec[] = [];
  let run = 0;
  for (let i = 0; i + 1 < path.length; i++) {
    const a = path[i], b = path[i + 1];
    const l = Math.hypot(b.x - a.x, b.y - a.y);
    const s0 = run, s1 = run + l;
    run = s1;
    if (s1 <= from || l < 1e-9) continue;
    const at = (s: number): Vec => {
      const t = (s - s0) / l;
      return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t };
    };
    if (out.length === 0) out.push(at(Math.max(from, s0)));
    if (s1 >= from + len) { out.push(at(from + len)); return out; }
    out.push({ ...b });
  }
  return out;
}

/** A circle of points, closed (for the ghost ball's ring). */
export function circle(c: Vec, r: number, n = 40): Vec[] {
  const out: Vec[] = [];
  for (let i = 0; i <= n; i++) {
    const a = (i / n) * Math.PI * 2;
    out.push({ x: c.x + Math.cos(a) * r, y: c.y + Math.sin(a) * r });
  }
  return out;
}
