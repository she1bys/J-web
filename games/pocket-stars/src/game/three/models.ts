import * as THREE from "three";
import { colorOf } from "../render";

/**
 * The 3D pieces shared by the table scene and the HUD's pictures: the balls (each one's colours,
 * stripe and number painted onto a sphere), the cue, and the generated wood, felt and carpet.
 * Everything is in centimetres.
 */

export const BALL_R = 2.86;

// ————— Balls —————

/** How big the number spot is, as an angle from its pole (as before, in 2D). */
const SPOT = 0.52;
const SPOT_SIN = Math.sin(SPOT), SPOT_COS = Math.cos(SPOT);
const CREAM = [246, 243, 234];

export type Face = "smile" | "flat" | "frown";

/** The white spot with the number (or a face) on it, as pixels. */
function decal(n: number, face?: Face): { data: Uint8ClampedArray; size: number } {
  const size = 160;
  const c = document.createElement("canvas");
  c.width = c.height = size;
  const g = c.getContext("2d")!;
  const m = size / 2;
  g.fillStyle = "#f8f6ef";
  g.beginPath();
  g.arc(m, m, m - 1, 0, Math.PI * 2);
  g.fill();
  g.fillStyle = "#111";
  g.strokeStyle = "#111";
  g.lineCap = "round";
  if (face) {
    g.beginPath();
    g.arc(m - 22, m - 12, 10, 0, Math.PI * 2);
    g.arc(m + 22, m - 12, 10, 0, Math.PI * 2);
    g.fill();
    g.lineWidth = 9;
    g.beginPath();
    if (face === "smile") g.arc(m, m + 8, 28, 0.2 * Math.PI, 0.8 * Math.PI);
    else { g.moveTo(m - 22, m + 32); g.lineTo(m + 22, m + 32); }
    g.stroke();
    if (face === "frown") {
      g.beginPath();
      g.moveTo(m - 40, m - 40); g.lineTo(m - 12, m - 28);
      g.moveTo(m + 40, m - 40); g.lineTo(m + 12, m - 28);
      g.stroke();
    }
  } else if (n > 0) {
    g.font = `700 ${n > 9 ? 74 : 90}px "Arial Rounded MT Bold", "Comic Sans MS", "Comic Neue", Arial, sans-serif`;
    g.textAlign = "center";
    g.textBaseline = "middle";
    g.fillText(String(n), m, m + 5);
    if (n === 6 || n === 9) g.fillRect(m - 22, m + 42, 44, 8);
  }
  return { data: g.getImageData(0, 0, size, size).data, size };
}

const hexRgb = (hex: string): [number, number, number] => [parseInt(hex.slice(1, 3), 16), parseInt(hex.slice(3, 5), 16), parseInt(hex.slice(5, 7), 16)];

const ballTextures = new Map<string, THREE.Texture>();

/**
 * One ball's colours wrapped round a sphere (three's sphere layout: u round the poles, v from
 * the top). In the ball's own frame the number spots sit on ±x and a stripe ball is white
 * towards ±z; on three's sphere that frame is x → +X, y → −Z, z → +Y.
 */
export function ballTexture(n: number, face?: Face): THREE.Texture {
  const key = `${n}|${face ?? ""}`;
  const cached = ballTextures.get(key);
  if (cached) return cached;
  const w = 1024, h = 512;
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  const g = c.getContext("2d")!;
  const img = g.createImageData(w, h);
  const d = img.data;
  const [cr, cg, cb] = n === 0 ? [246, 243, 234] : hexRgb(colorOf(n));
  const stripe = n > 8;
  const dec = n === 0 && !face ? null : decal(n, face);
  for (let py = 0; py < h; py++) {
    const theta = ((py + 0.5) / h) * Math.PI;
    const st = Math.sin(theta), ct = Math.cos(theta);
    for (let px = 0; px < w; px++) {
      const phi = ((px + 0.5) / w) * Math.PI * 2;
      // three's sphere direction, then the ball's own frame
      const X = -Math.cos(phi) * st, Y = ct, Z = Math.sin(phi) * st;
      const qx = X, qy = -Z, qz = Y;
      let r = cr, gg = cg, b = cb;
      if (n === 0 && !face) {
        // two small red dots, so you can see the cue ball spin
        if (Math.abs(qx) > 0.975) { r = 214; gg = 52; b = 70; }
      } else {
        if (stripe && Math.abs(qz) > 0.5) [r, gg, b] = CREAM;
        // the spot on +x only for a face, on both sides for a number
        const onSpot = face ? qx > SPOT_COS : Math.abs(qx) > SPOT_COS;
        if (onSpot && dec) {
          const sgn = qx > 0 ? 1 : -1;
          const tu = (sgn * qy) / SPOT_SIN, tv = -qz / SPOT_SIN;
          const fx = (tu * 0.5 + 0.5) * (dec.size - 1), fy = (tv * 0.5 + 0.5) * (dec.size - 1);
          const ix = Math.min(dec.size - 1, Math.max(0, Math.round(fx)));
          const iy = Math.min(dec.size - 1, Math.max(0, Math.round(fy)));
          const ti = (iy * dec.size + ix) * 4;
          const a = dec.data[ti + 3] / 255;
          if (a > 0) {
            r += (dec.data[ti] - r) * a;
            gg += (dec.data[ti + 1] - gg) * a;
            b += (dec.data[ti + 2] - b) * a;
          }
        }
      }
      const i = (py * w + px) * 4;
      d[i] = r; d[i + 1] = gg; d[i + 2] = b; d[i + 3] = 255;
    }
  }
  g.putImageData(img, 0, 0);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  ballTextures.set(key, t);
  return t;
}

/** A glossy phenolic ball: the colours under a hard clear coat. */
export function ballMaterial(n: number, face?: Face): THREE.MeshPhysicalMaterial {
  return new THREE.MeshPhysicalMaterial({
    map: ballTexture(n, face),
    roughness: 0.22,
    clearcoat: 1,
    clearcoatRoughness: 0.04,
    envMapIntensity: 0.9,
  });
}

let ballGeo: THREE.SphereGeometry | null = null;
export const ballGeometry = (): THREE.SphereGeometry => (ballGeo ??= new THREE.SphereGeometry(BALL_R, 48, 32));

/**
 * The fixed turn from the ball's own frame (x, y, z) to three's sphere (X, −Z, Y), so a ball's
 * rotation in table terms can be handed straight to its mesh.
 */
const toSphere = new THREE.Matrix4().set(1, 0, 0, 0, 0, 0, 1, 0, 0, -1, 0, 0, 0, 0, 0, 1);
const sphereToBody = toSphere.clone().invert();
/** Table axes (x right, y down the screen, z into the table) → world (X, Z, −Y). */
const tableToWorld = new THREE.Matrix4().set(1, 0, 0, 0, 0, 0, -1, 0, 0, 1, 0, 0, 0, 0, 0, 1);
const tmp = new THREE.Matrix4();

/** Set a ball mesh's turn from its body-to-table rotation (row major, as BallArt keeps it). */
export function orientBall(mesh: THREE.Object3D, rot: number[]): void {
  tmp.set(rot[0], rot[1], rot[2], 0, rot[3], rot[4], rot[5], 0, rot[6], rot[7], rot[8], 0, 0, 0, 0, 1);
  tmp.premultiply(tableToWorld).multiply(sphereToBody);
  mesh.quaternion.setFromRotationMatrix(tmp);
}

// ————— Cue —————

export interface CueLook { shaft: string; butt: string; band: string }

export const CUE_LENGTH = 148;

let grain: THREE.CanvasTexture | null = null;
/** Fine pale wood grain running along u, for the shaft and the rails. */
export function woodGrain(): THREE.CanvasTexture {
  if (grain) return grain;
  const c = document.createElement("canvas");
  c.width = 1024;
  c.height = 256;
  const g = c.getContext("2d")!;
  g.fillStyle = "#808080";
  g.fillRect(0, 0, c.width, c.height);
  let s = 11;
  const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  for (let i = 0; i < 220; i++) {
    const y = rnd() * c.height;
    const dark = rnd() < 0.55;
    g.strokeStyle = dark ? `rgba(40,25,10,${0.1 + rnd() * 0.25})` : `rgba(255,240,220,${0.05 + rnd() * 0.12})`;
    g.lineWidth = 0.6 + rnd() * 2.4;
    g.beginPath();
    const f = 0.004 + rnd() * 0.01, ph = rnd() * 10, amp = 1 + rnd() * 5;
    for (let x = 0; x <= c.width; x += 8) g.lineTo(x, y + Math.sin(x * f + ph) * amp + Math.sin(x * f * 3.1) * amp * 0.3);
    g.stroke();
  }
  grain = new THREE.CanvasTexture(c);
  grain.wrapS = grain.wrapT = THREE.RepeatWrapping;
  grain.colorSpace = THREE.SRGBColorSpace;
  grain.anisotropy = 8;
  return grain;
}

/**
 * A cue lying along +x from its tip (at the origin) to its butt: a round, tapered stick in
 * sections: chalked tip, ferrule, maple shaft, joint ring, butt with an inlaid band, rubber bumper.
 */
export function buildCue(look: CueLook): THREE.Group {
  const group = new THREE.Group();
  group.name = "cue";
  const radius = (x: number) => 0.62 + (1.5 - 0.62) * Math.pow(x / CUE_LENGTH, 1.15);
  const shaftMap = woodGrain().clone();
  shaftMap.needsUpdate = true;
  shaftMap.repeat.set(1, 2);
  const mats = {
    tip: new THREE.MeshStandardMaterial({ color: "#2f6bcc", roughness: 0.95 }),
    ferrule: new THREE.MeshPhysicalMaterial({ color: "#f4f1ea", roughness: 0.3, clearcoat: 0.6 }),
    shaft: new THREE.MeshPhysicalMaterial({ color: look.shaft, map: shaftMap, roughness: 0.42, clearcoat: 0.5, clearcoatRoughness: 0.2 }),
    band: new THREE.MeshPhysicalMaterial({ color: look.band, roughness: 0.25, metalness: 0.35, clearcoat: 1 }),
    butt: new THREE.MeshPhysicalMaterial({ color: look.butt, roughness: 0.3, clearcoat: 1, clearcoatRoughness: 0.08 }),
    bumper: new THREE.MeshStandardMaterial({ color: "#121212", roughness: 0.8 }),
  };
  const piece = (a: number, b: number, mat: THREE.Material, bulge = 0) => {
    const geo = new THREE.CylinderGeometry(radius(b) + bulge, radius(a) + bulge, b - a, 40, 1, false);
    geo.rotateZ(-Math.PI / 2); // +y (the top, at b) → +x
    const m = new THREE.Mesh(geo, mat);
    m.position.x = (a + b) / 2;
    m.castShadow = true;
    group.add(m);
  };
  piece(0, 1, mats.tip);
  piece(1, 3.2, mats.ferrule);
  piece(3.2, 92, mats.shaft);
  piece(92, 94.5, mats.band, 0.05);
  piece(94.5, 118, mats.butt);
  piece(118, 121, mats.band, 0.03);
  piece(121, 145, mats.butt);
  piece(145, CUE_LENGTH, mats.bumper);
  // rounded end of the bumper
  const cap = new THREE.Mesh(new THREE.SphereGeometry(radius(CUE_LENGTH), 24, 12, 0, Math.PI * 2, 0, Math.PI / 2), mats.bumper);
  cap.rotation.z = -Math.PI / 2;
  cap.position.x = CUE_LENGTH;
  group.add(cap);
  // rounded tip
  const dome = new THREE.Mesh(new THREE.SphereGeometry(radius(0), 20, 10, 0, Math.PI * 2, 0, Math.PI / 2), mats.tip);
  dome.rotation.z = Math.PI / 2;
  group.add(dome);
  group.userData.materials = mats;
  return group;
}

/** Change a built cue's colours. */
export function paintCue(cue: THREE.Group, look: CueLook): void {
  const m = cue.userData.materials as Record<string, THREE.MeshStandardMaterial>;
  m.shaft.color.set(look.shaft);
  m.butt.color.set(look.butt);
  m.band.color.set(look.band);
}

// ————— Surfaces —————

let feltTex: THREE.CanvasTexture | null = null;
/** Felt: a fine grey speckle, tinted by the cloth's colour. */
export function feltTexture(): THREE.CanvasTexture {
  if (feltTex) return feltTex;
  const size = 256;
  const c = document.createElement("canvas");
  c.width = c.height = size;
  const g = c.getContext("2d")!;
  const img = g.createImageData(size, size);
  for (let i = 0; i < img.data.length; i += 4) {
    let hh = Math.imul((i >> 2) ^ 0x9e3779b9, 0x85ebca6b);
    hh = Math.imul(hh ^ (hh >>> 13), 0xc2b2ae35);
    const v = ((hh ^ (hh >>> 16)) >>> 0) / 4294967296;
    const k = 236 + (v - 0.5) * 30;
    img.data[i] = img.data[i + 1] = img.data[i + 2] = k;
    img.data[i + 3] = 255;
  }
  g.putImageData(img, 0, 0);
  feltTex = new THREE.CanvasTexture(c);
  feltTex.wrapS = feltTex.wrapT = THREE.RepeatWrapping;
  feltTex.colorSpace = THREE.SRGBColorSpace;
  return feltTex;
}

let carpetTex: THREE.CanvasTexture | null = null;
/** The room's carpet: deep blue with a soft woven pattern. */
export function carpetTexture(): THREE.CanvasTexture {
  if (carpetTex) return carpetTex;
  const size = 512;
  const c = document.createElement("canvas");
  c.width = c.height = size;
  const g = c.getContext("2d")!;
  g.fillStyle = "#1a2660";
  g.fillRect(0, 0, size, size);
  // a soft diamond weave
  g.strokeStyle = "rgba(120,150,255,0.07)";
  g.lineWidth = 6;
  for (let i = -size; i < size * 2; i += 64) {
    g.beginPath(); g.moveTo(i, 0); g.lineTo(i + size, size); g.stroke();
    g.beginPath(); g.moveTo(i, size); g.lineTo(i + size, 0); g.stroke();
  }
  // pile
  const img = g.getImageData(0, 0, size, size);
  let s = 7;
  const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  for (let i = 0; i < img.data.length; i += 4) {
    const k = (rnd() - 0.5) * 26;
    img.data[i] += k; img.data[i + 1] += k; img.data[i + 2] += k * 1.2;
  }
  g.putImageData(img, 0, 0);
  carpetTex = new THREE.CanvasTexture(c);
  carpetTex.wrapS = carpetTex.wrapT = THREE.RepeatWrapping;
  carpetTex.colorSpace = THREE.SRGBColorSpace;
  carpetTex.anisotropy = 8;
  return carpetTex;
}

/**
 * Cut round holes in a surface where the pockets are: anything inside one of the circles (on
 * the table's plan, x and z in the world) isn't drawn, so the pocket's cup shows through.
 */
export function cutPockets(mat: THREE.Material, circles: { x: number; y: number; r: number }[]): void {
  const data = circles.map(c => new THREE.Vector3(c.x, c.y, c.r));
  mat.onBeforeCompile = shader => {
    shader.uniforms.uPockets = { value: data };
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\nvarying vec2 vPlan;")
      .replace("#include <worldpos_vertex>", "#include <worldpos_vertex>\nvPlan = (modelMatrix * vec4(transformed, 1.0)).xz;");
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", `#include <common>\nvarying vec2 vPlan;\nuniform vec3 uPockets[${data.length}];`)
      .replace("void main() {", `void main() {\n  for (int i = 0; i < ${data.length}; i++) if (distance(vPlan, uPockets[i].xy) < uPockets[i].z) discard;`);
  };
  mat.customProgramCacheKey = () => `pockets${data.length}`;
}
