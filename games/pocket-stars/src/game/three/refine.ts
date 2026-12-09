import * as THREE from "three";

/**
 * Splits the triangles of `geo` that `near` picks (given each triangle's world-space bounds) until
 * none of their edges is longer than `maxEdge` in world space (`toWorld`), so a vertex shader can
 * bend them smoothly: the table model's cushions are a few long triangles each, with nothing in
 * between to dent. An edge is split at its middle for every picked triangle that has it, so
 * neighbours stay joined. A triangle `near` does not pick can share a split edge only where it lies wholly
 * outside the picked region, so as long as the shader moves nothing outside that region, nothing
 * cracks. Returns a new, non-indexed geometry with the same attributes.
 */
export function refine(geo: THREE.BufferGeometry, toWorld: THREE.Matrix4, near: (min: THREE.Vector3, max: THREE.Vector3) => boolean, maxEdge: number): THREE.BufferGeometry {
  const src = geo.index ? geo.toNonIndexed() : geo;
  // position first: a corner's first three values are where it is
  const names = ["position", ...Object.keys(src.attributes).filter(n => n !== "position")];
  const sizes = names.map(n => src.attributes[n].itemSize);
  // Each corner: its attributes' values, all in one array, and where it is in the world (a
  // middle's is the middle of its ends'). Both triangles on an edge find it the same length from
  // the same corners, and its middle in the same place whichever way round they hold it, so they
  // split it alike.
  type Corner = { v: number[]; x: number; y: number; z: number };
  const w = new THREE.Vector3();
  const named = (v: number[], x: number, y: number, z: number): Corner => ({ v, x, y, z });
  const corner = (i: number): Corner => {
    const v: number[] = [];
    names.forEach((n, k) => {
      const a = src.attributes[n];
      for (let j = 0; j < sizes[k]; j++) v.push(a.getComponent(i, j));
    });
    w.set(v[0], v[1], v[2]).applyMatrix4(toWorld);
    return named(v, w.x, w.y, w.z);
  };
  const mid = (a: Corner, b: Corner): Corner => named(a.v.map((v, i) => (v + b.v[i]) / 2), (a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2);
  const max2 = maxEdge * maxEdge;
  const long = (a: Corner, b: Corner) => (a.x - b.x) ** 2 + (a.y - b.y) ** 2 + (a.z - b.z) ** 2 > max2;

  const keep: Corner[][] = [];
  let work: Corner[][] = [];
  const count = src.attributes.position.count;
  const lo = new THREE.Vector3(), hi = new THREE.Vector3();
  for (let i = 0; i < count; i += 3) {
    const t = [corner(i), corner(i + 1), corner(i + 2)];
    lo.set(Math.min(t[0].x, t[1].x, t[2].x), Math.min(t[0].y, t[1].y, t[2].y), Math.min(t[0].z, t[1].z, t[2].z));
    hi.set(Math.max(t[0].x, t[1].x, t[2].x), Math.max(t[0].y, t[1].y, t[2].y), Math.max(t[0].z, t[1].z, t[2].z));
    (near(lo, hi) ? work : keep).push(t);
  }
  for (let pass = 0; pass < 12; pass++) {
    let any = false;
    const next: Corner[][] = [];
    for (const t of work) {
      const cut = [0, 1, 2].map(e => long(t[e], t[(e + 1) % 3]));
      const n = cut.filter(Boolean).length;
      if (n === 0) { next.push(t); continue; }
      any = true;
      const m = [0, 1, 2].map(e => mid(t[e], t[(e + 1) % 3]));
      if (n === 3) {
        next.push([t[0], m[0], m[2]], [m[0], t[1], m[1]], [m[2], m[1], t[2]], [m[0], m[1], m[2]]);
      } else if (n === 1) {
        const e = cut.indexOf(true);
        const a = t[e], b = t[(e + 1) % 3], c = t[(e + 2) % 3];
        next.push([a, m[e], c], [m[e], b, c]);
      } else {
        // two edges cut: the corner between them is cut off, the rest split in two
        const e = cut.indexOf(false); // the uncut edge, a → b
        const a = t[e], b = t[(e + 1) % 3], c = t[(e + 2) % 3];
        const mb = m[(e + 1) % 3], mc = m[(e + 2) % 3]; // on b → c and c → a
        next.push([mc, mb, c], [a, b, mb], [a, mb, mc]);
      }
    }
    work = next;
    if (!any) break;
  }
  const all = keep.concat(work);
  const out = new THREE.BufferGeometry();
  names.forEach((n, k) => {
    const off = sizes.slice(0, k).reduce((s, v) => s + v, 0);
    const arr = new Float32Array(all.length * 3 * sizes[k]);
    let i = 0;
    for (const t of all) for (const c of t) for (let j = 0; j < sizes[k]; j++) arr[i++] = c.v[off + j];
    // (read back as plain values: getComponent undoes any quantizing)
    out.setAttribute(n, new THREE.BufferAttribute(arr, sizes[k]));
  });
  return out;
}
