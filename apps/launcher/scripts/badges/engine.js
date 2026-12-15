// Renders a badge as a small 3D model: extruded, bevelled metal and enamel pieces lit by a studio
// environment, onto a transparent canvas, with a soft shadow baked under it. Runs in a browser page
// (render.html), driven by render.mjs; the designs themselves are in designs.js.
import * as THREE from "three";
import { SVGLoader } from "three/addons/loaders/SVGLoader.js";
import opentype from "/opentype.module.js";
import { DESIGNS } from "/designs.js";

const W = 900; // working resolution (rendered big, then scaled down)
const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true, premultipliedAlpha: false });
renderer.setSize(W, W, false);
renderer.setClearColor(0x000000, 0);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.NeutralToneMapping;
renderer.toneMappingExposure = 1.0;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
document.body.appendChild(renderer.domElement);

// ——— the studio: a dark room with a big soft light above and in front, a strip light on the right,
// and a warm bounce from below. Metal is only as good as what it reflects.
function studio() {
  const sc = new THREE.Scene();
  const geo = new THREE.SphereGeometry(50, 64, 32);
  const col = [];
  const p = geo.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const y = p.getY(i) / 50, z = p.getZ(i) / 50;
    // bright above, a lit horizon in front, dark below and behind
    const x = p.getX(i) / 50;
    // smooth everywhere (a kink in the room shows as a hard line in a flat reflection)
    let v = 0.09 + 1.05 * ((y + 1) / 2) ** 2.4 + 0.3 * ((z + 1) / 2) ** 2 * ((1 - x) / 2) ** 1.5;
    col.push(v, v * 0.98, v * 0.95);
  }
  geo.setAttribute("color", new THREE.Float32BufferAttribute(col, 3));
  sc.add(new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide })));
  const panel = (w, h, pos, look, k, tint = [1, 1, 1]) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }));
    m.material.color.setRGB(k * tint[0], k * tint[1], k * tint[2]);
    m.position.set(...pos); m.lookAt(...look); sc.add(m);
  };
  panel(30, 18, [-14, 22, 26], [0, 0, 0], 6.0);            // key: a softbox above left, in front
  panel(8, 40, [30, 4, 14], [0, 0, 0], 2.6, [0.95, 0.97, 1]); // a strip on the right
  panel(50, 16, [0, -26, 24], [0, 0, 0], 1.5, [1, 0.92, 0.84]); // a warm bounce from below
  panel(16, 24, [-34, 6, 18], [0, 0, 0], 1.8);              // a softer one on the left              // a little fill straight on
  const pm = new THREE.PMREMGenerator(renderer);
  const env = pm.fromScene(sc, 0.035).texture;
  pm.dispose();
  return env;
}
const ENV = studio();

// ——— materials
const metal = (color, rough, extra = {}) => new THREE.MeshPhysicalMaterial({ color, metalness: 1, roughness: rough, envMapIntensity: 1, ...extra });
const enamel = (color, rough = 0.4, extra = {}) => new THREE.MeshPhysicalMaterial({ color, metalness: 0, roughness: rough, clearcoat: 0.8, clearcoatRoughness: 0.12, envMapIntensity: 0.75, ...extra });
export const MAT = {
  gold: metal(0xf5c15a, 0.26),
  gold2: metal(0xd9a441, 0.42),          // a duller gold (recessed parts)
  silver: metal(0xcdd3da, 0.2),
  silver2: metal(0xaab0b8, 0.4),
  bronze: metal(0xb98058, 0.3),
  bronze2: metal(0xa86a3c, 0.42),
  steel: metal(0x5b6169, 0.34),           // gunmetal
  dark: metal(0x2a2d32, 0.42),
  red: enamel(0xb0101c),
  blue: enamel(0x0b2a7a),
  green: enamel(0x16602a),
  purple: enamel(0x4a0f80),
  white: enamel(0xeeeae2, 0.3),
  black: enamel(0x08090b, 0.3),
};

// ——— shapes from SVG path data, in the 100×100 design space (y down), turned into 3D space
// (y up, centred on 0).
const loader = new SVGLoader();
export function shapes(d, transform = "", rule = "nonzero") {
  const data = loader.parse(`<svg xmlns="http://www.w3.org/2000/svg"><g transform="matrix(1 0 0 -1 -50 50)"><g transform="${transform}"><path fill-rule="${rule}" d="${d}"/></g></g></svg>`);
  return data.paths.flatMap(p => SVGLoader.createShapes(p));
}

let group, small = false;
const keep = [];
function add(geo, mat) {
  const m = new THREE.Mesh(geo, mat);
  m.castShadow = true; m.receiveShadow = true;
  group.add(m); keep.push(geo);
  return m;
}

/**
 * One solid piece: a shape pushed up from `z` by `depth`, its top edge rounded off by `bevel`
 * (the outline stays where it's drawn). `seg`: 1 for a hard chamfer, more for a rounder edge.
 */
export function piece(d, mat, o = {}) {
  const bs = o.bevel ?? 0.9, bt = o.bt ?? bs * 0.9, depth = o.depth ?? 3, z = o.z ?? 0;
  const body = Math.max(0.05, depth - bt);
  let list = shapes(d, o.transform, o.rule);
  if (o.holes) {
    // cut each hole out of the shape that holds it
    const hs = shapes(o.holes, o.transform);
    for (const h of hs) {
      const p0 = h.getPoints()[0];
      const host = list.find(s => { const b = new THREE.Box2().setFromPoints(s.getPoints()); return b.containsPoint(p0); });
      if (host) host.holes.push(new THREE.Path(h.getPoints(24)));
    }
  }
  const geo = new THREE.ExtrudeGeometry(list, {
    depth: body, bevelEnabled: bs > 0, bevelThickness: bt, bevelSize: bs, bevelOffset: -bs,
    bevelSegments: o.seg ?? 5, curveSegments: o.curve ?? 40,
  });
  geo.translate(0, 0, z);
  return add(geo, typeof mat === "string" ? MAT[mat] : mat);
}

/**
 * A faceted solid: the outline at `z + depth`, every edge rising to a ridge at height `h` above it
 * from a centre (stars, diamonds), with flat facets. Points are in design space.
 */
export function facetted(pts, cx, cy, mat, o = {}) {
  const z = o.z ?? 0, depth = o.depth ?? 2, h = o.h ?? 3;
  const P = pts.map(([x, y]) => new THREE.Vector3(x - 50, 50 - y, z + depth));
  const apex = new THREE.Vector3(cx - 50, 50 - cy, z + depth + h);
  const pos = [];
  const tri = (a, b, c) => pos.push(a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z);
  // keep the winding anticlockwise seen from the front
  let area = 0;
  for (let i = 0; i < P.length; i++) { const a = P[i], b = P[(i + 1) % P.length]; area += a.x * b.y - b.x * a.y; }
  const L = area > 0 ? P : [...P].reverse();
  for (let i = 0; i < L.length; i++) {
    const a = L[i], b = L[(i + 1) % L.length];
    tri(apex, a, b);
    const a0 = a.clone().setZ(z), b0 = b.clone().setZ(z);
    tri(a0, b0, b); tri(a0, b, a);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  geo.computeVertexNormals();
  return add(geo, typeof mat === "string" ? MAT[mat] : mat);
}

/** The points of a five-pointed star (point up, unless turned). */
export function starPts(cx, cy, r, turn = 0, inner = 0.42, n = 5) {
  const out = [];
  for (let i = 0; i < n * 2; i++) {
    const a = ((turn - 90 + (i * 180) / n) * Math.PI) / 180;
    const rr = i % 2 ? r * inner : r;
    out.push([cx + rr * Math.cos(a), cy + rr * Math.sin(a)]);
  }
  return out;
}
export const ptsPath = pts => pts.map(([x, y], i) => `${i ? "L" : "M"}${x.toFixed(3)} ${y.toFixed(3)}`).join("") + "Z";

/** A faceted star on a thin bevelled base. */
export function star(cx, cy, r, mat, o = {}) {
  const pts = starPts(cx, cy, r, o.turn ?? 0, o.inner ?? 0.42);
  const z = o.z ?? 0;
  const base = o.base ?? Math.max(0.5, r * 0.06);
  if (o.rim !== false) piece(ptsPath(pts), mat, { z, depth: base, bevel: Math.min(0.5, r * 0.03), seg: 2 });
  return facetted(pts, cx, cy, mat, { z: z + base * 0.98, depth: 0.001, h: o.h ?? r * 0.2 });
}

// ——— words
const fonts = {};
export async function loadFonts() {
  const get = async (k, url) => { fonts[k] = opentype.parse(await (await fetch(url)).arrayBuffer()); };
  await Promise.all([get("sans", "/fonts/Inter-Black.otf"), get("serif", "/fonts/DejaVuSerif-Bold.ttf")]);
}

/**
 * Words as path data: along an arc (`arc`: its centre and radius, letters standing on it; negative
 * radius bends the other way), or straight. Centred on `x`. `squash`: horizontal scale.
 */
export function words(text, o) {
  const font = fonts[o.font ?? "sans"];
  const size = o.size, squash = o.squash ?? 0.86, track = (o.track ?? 0.08) * size;
  const glyphs = font.stringToGlyphs(text);
  const adv = glyphs.map(g => (g.advanceWidth / font.unitsPerEm) * size * squash + track);
  const total = adv.reduce((a, b) => a + b, 0) - track;
  let d = "", at = -total / 2;
  glyphs.forEach((g, i) => {
    const mid = at + (adv[i] - track) / 2;
    let x, y, rot;
    if (o.arc) {
      const { cx, cy, r } = o.arc;
      const ang = mid / r; // radians from the top of the arc
      x = cx + r * Math.sin(ang); y = cy - r * Math.cos(ang); rot = (ang * 180) / Math.PI;
    } else { x = (o.x ?? 50) + mid; y = o.y; rot = 0; }
    const p = g.getPath(0, 0, size);
    const w = (g.advanceWidth / font.unitsPerEm) * size;
    const m = new DOMMatrix().translate(x, y).rotate(rot).scale(squash, 1).translate(-w / 2, size * (o.lift ?? 0.36));
    for (const c of p.commands) {
      const t = (px, py) => { const q = m.transformPoint({ x: px, y: py }); return `${q.x.toFixed(3)} ${q.y.toFixed(3)}`; };
      if (c.type === "M") d += `M${t(c.x, c.y)}`;
      else if (c.type === "L") d += `L${t(c.x, c.y)}`;
      else if (c.type === "Q") d += `Q${t(c.x1, c.y1)} ${t(c.x, c.y)}`;
      else if (c.type === "C") d += `C${t(c.x1, c.y1)} ${t(c.x2, c.y2)} ${t(c.x, c.y)}`;
      else if (c.type === "Z") d += "Z";
    }
    at += adv[i];
  });
  return d;
}

// ——— helpers for drawing
export const f = x => (Math.round(x * 1000) / 1000).toString();
export function circle(cx, cy, r, ccw = false) {
  const s = ccw ? 0 : 1;
  return `M${f(cx - r)} ${f(cy)}A${f(r)} ${f(r)} 0 1 ${s} ${f(cx + r)} ${f(cy)}A${f(r)} ${f(r)} 0 1 ${s} ${f(cx - r)} ${f(cy)}Z`;
}
export const ring = (cx, cy, r1, r2) => circle(cx, cy, r1) + circle(cx, cy, r2, true);
export const rect = (x, y, w, h) => `M${f(x)} ${f(y)}H${f(x + w)}V${f(y + h)}H${f(x)}Z`;
export function rrect(x, y, w, h, r) {
  return `M${f(x + r)} ${f(y)}H${f(x + w - r)}Q${f(x + w)} ${f(y)} ${f(x + w)} ${f(y + r)}V${f(y + h - r)}Q${f(x + w)} ${f(y + h)} ${f(x + w - r)} ${f(y + h)}H${f(x + r)}Q${f(x)} ${f(y + h)} ${f(x)} ${f(y + h - r)}V${f(y + r)}Q${f(x)} ${f(y)} ${f(x + r)} ${f(y)}Z`;
}
/** Mirror absolute path data about x = 50. */
export function mirror(d) {
  let i = 0, cmd = "";
  return d.replace(/[A-Za-z]|-?\d*\.?\d+(?:e-?\d+)?/g, t => {
    if (/[A-Za-z]/.test(t)) { cmd = t; i = 0; return t; }
    if (cmd === "A") { const k = i++ % 7; return k === 5 ? f(100 - Number(t)) : k === 4 ? String(1 - Number(t)) : t; }
    if (cmd === "V") return t;
    if (cmd === "H") return f(100 - Number(t));
    return i++ % 2 === 0 ? f(100 - Number(t)) : t;
  });
}
/** A smooth closed curve through points (Catmull-Rom). */
export function smooth(p) {
  const at = i => p[(i + p.length) % p.length];
  let d = `M${f(p[0][0])} ${f(p[0][1])}`;
  for (let i = 0; i < p.length; i++) {
    const [p0, p1, p2, p3] = [at(i - 1), at(i), at(i + 1), at(i + 2)];
    d += `C${f(p1[0] + (p2[0] - p0[0]) / 6)} ${f(p1[1] + (p2[1] - p0[1]) / 6)} ${f(p2[0] - (p3[0] - p1[0]) / 6)} ${f(p2[1] - (p3[1] - p1[1]) / 6)} ${f(p2[0])} ${f(p2[1])}`;
  }
  return d + "Z";
}
/** A tapered stroke along a polyline: a closed outline `w0` wide at the start, `w1` at the end. */
export function taper(pts, w0, w1 = w0) {
  const L = [], R = [];
  for (let i = 0; i < pts.length; i++) {
    const a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)];
    const dx = b[0] - a[0], dy = b[1] - a[1], len = Math.hypot(dx, dy) || 1;
    const w = (w0 + (w1 - w0) * (i / (pts.length - 1))) / 2;
    L.push([pts[i][0] - (dy / len) * w, pts[i][1] + (dx / len) * w]);
    R.push([pts[i][0] + (dy / len) * w, pts[i][1] - (dx / len) * w]);
  }
  return ptsPath([...L, ...R.reverse()]);
}
export const isSmall = () => small;

// ——— the render
const scene = new THREE.Scene();
scene.environment = ENV;
const key = new THREE.DirectionalLight(0xffffff, 1.4);
key.position.set(-40, 70, 110);
key.castShadow = true;
key.shadow.mapSize.set(2048, 2048);
Object.assign(key.shadow.camera, { left: -70, right: 70, top: 70, bottom: -70, near: 10, far: 400 });
key.shadow.bias = -0.0004; key.shadow.normalBias = 0.25; key.shadow.radius = 4;
scene.add(key);
const rim = new THREE.DirectionalLight(0xfff1dc, 0.5);
rim.position.set(80, -20, 60);
scene.add(rim);
const camera = new THREE.PerspectiveCamera(16, 1, 100, 1000);

/** Every badge there's a design for. */
export const ids = () => Object.keys(DESIGNS).filter(k => k !== "default");

/**
 * Render one badge. `size`: the image's width and height in pixels; `variant` "sm" drops the words
 * and fine detail. Returns a webp data URL.
 */
export function render(id, size = 288, variant = "lg", fmt = "image/webp") {
  small = variant === "sm";
  group = new THREE.Group();
  const design = DESIGNS[id] ?? DESIGNS.default;
  const opts = design() ?? {};
  // fit: the badge's bounds, centred, filling `fill` of the frame
  const box = new THREE.Box3().setFromObject(group);
  const c = box.getCenter(new THREE.Vector3()), s = box.getSize(new THREE.Vector3());
  group.position.set(-c.x, -c.y, 0);
  const holder = new THREE.Group();
  holder.add(group);
  holder.rotation.set(opts.tiltX ?? -0.16, opts.tiltY ?? 0.0, 0);
  scene.add(holder);
  const fill = opts.fill ?? 0.86;
  const span = Math.max(s.x, s.y) / fill;
  const dist = span / 2 / Math.tan((camera.fov / 2) * Math.PI / 180) + 10;
  camera.position.set(0, 0, dist);
  camera.lookAt(0, 0, 0);
  camera.updateProjectionMatrix();
  renderer.render(scene, camera);

  // down to size, with a shadow under it
  const out = document.createElement("canvas");
  out.width = out.height = size;
  const x = out.getContext("2d");
  x.imageSmoothingQuality = "high";
  // step down for a cleaner result
  let src = renderer.domElement, w = W;
  while (w / 2 > size * 1.5) {
    const t = document.createElement("canvas"); t.width = t.height = Math.round(w / 2);
    const tx = t.getContext("2d"); tx.imageSmoothingQuality = "high"; tx.drawImage(src, 0, 0, t.width, t.height);
    src = t; w = t.width;
  }
  const k = size / 100;
  x.save();
  x.shadowColor = "rgba(0,0,0,.7)"; x.shadowBlur = 1.5 * k; x.shadowOffsetY = 0.9 * k;
  x.drawImage(src, 0, 0, size, size);
  x.restore();
  x.save();
  x.globalCompositeOperation = "destination-over";
  x.shadowColor = "rgba(0,0,0,.35)"; x.shadowBlur = 5 * k; x.shadowOffsetY = 2.6 * k;
  x.drawImage(src, 0, 0, size, size);
  x.restore();

  scene.remove(holder);
  for (const g of keep.splice(0)) g.dispose();
  return out.toDataURL(fmt, 0.92);
}
