import * as THREE from "three";
import { R } from "../../core/table";
import { colorOf } from "../render";

/**
 * The 3D pieces shared by the table scene and the HUD's pictures: the balls (each one's colours,
 * stripe and number painted onto a sphere), the cue, and the generated wood, felt and carpet.
 * Everything is in centimetres.
 */

/** The balls' radius: the game's (core/table.ts). */
export const BALL_R = R;

// ————— Balls —————

/** How big the number spot is, as an angle from its pole (as before, in 2D). */
const SPOT = 0.52;
const SPOT_SIN = Math.sin(SPOT), SPOT_COS = Math.cos(SPOT);
const CREAM = [246, 243, 234];

export type Face = "smile" | "flat" | "frown";

/** The white spot with the number (or a face) on it, as pixels. */
function decal(n: number, face?: Face): { data: Uint8ClampedArray; size: number } {
  const size = 320;
  const k = size / 160; // drawn at twice the old size: the numbers stay sharp close up
  const c = document.createElement("canvas");
  c.width = c.height = size;
  const g = c.getContext("2d")!;
  g.scale(k, k);
  const s0 = 80; // the centre, in the 160-px drawing below
  g.fillStyle = "#f8f6ef";
  g.beginPath();
  g.arc(s0, s0, s0 - 1, 0, Math.PI * 2);
  g.fill();
  g.fillStyle = "#111";
  g.strokeStyle = "#111";
  g.lineCap = "round";
  if (face) {
    g.beginPath();
    g.arc(s0 - 22, s0 - 12, 10, 0, Math.PI * 2);
    g.arc(s0 + 22, s0 - 12, 10, 0, Math.PI * 2);
    g.fill();
    g.lineWidth = 9;
    g.beginPath();
    if (face === "smile") g.arc(s0, s0 + 8, 28, 0.2 * Math.PI, 0.8 * Math.PI);
    else { g.moveTo(s0 - 22, s0 + 32); g.lineTo(s0 + 22, s0 + 32); }
    g.stroke();
    if (face === "frown") {
      g.beginPath();
      g.moveTo(s0 - 40, s0 - 40); g.lineTo(s0 - 12, s0 - 28);
      g.moveTo(s0 + 40, s0 - 40); g.lineTo(s0 + 12, s0 - 28);
      g.stroke();
    }
  } else if (n > 0) {
    g.font = `700 ${n > 9 ? 74 : 90}px "Arial Rounded MT Bold", "Comic Sans MS", "Comic Neue", Arial, sans-serif`;
    g.textAlign = "center";
    g.textBaseline = "middle";
    g.fillText(String(n), s0, s0 + 5);
    if (n === 6 || n === 9) g.fillRect(s0 - 22, s0 + 42, 44, 8);
  }
  return { data: g.getImageData(0, 0, size, size).data, size };
}

/** The decal's colour at a fractional pixel (bilinear; alpha 0…1, colour premultiplied back out). */
function sample(dec: { data: Uint8ClampedArray; size: number }, fx: number, fy: number): [number, number, number, number] {
  const n = dec.size - 1;
  const x0 = Math.min(n, Math.max(0, Math.floor(fx))), y0 = Math.min(n, Math.max(0, Math.floor(fy)));
  const x1 = Math.min(n, x0 + 1), y1 = Math.min(n, y0 + 1);
  const tx = Math.min(1, Math.max(0, fx - x0)), ty = Math.min(1, Math.max(0, fy - y0));
  let r = 0, g = 0, b = 0, a = 0;
  for (const [x, y, w] of [[x0, y0, (1 - tx) * (1 - ty)], [x1, y0, tx * (1 - ty)], [x0, y1, (1 - tx) * ty], [x1, y1, tx * ty]] as const) {
    const i = (y * dec.size + x) * 4, al = dec.data[i + 3] / 255;
    r += dec.data[i] * al * w; g += dec.data[i + 1] * al * w; b += dec.data[i + 2] * al * w; a += al * w;
  }
  return a > 0 ? [r / a, g / a, b / a, a] : [0, 0, 0, 0];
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
  const w = 2048, h = 1024;
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  const g = c.getContext("2d")!;
  const img = g.createImageData(w, h);
  const d = img.data;
  const [cr, cg, cb] = n === 0 ? [246, 243, 234] : hexRgb(colorOf(n));
  const stripe = n > 8;
  const dec = n === 0 && !face ? null : decal(n, face);
  const cosPhi = new Float32Array(w), sinPhi = new Float32Array(w);
  for (let px = 0; px < w; px++) {
    const phi = ((px + 0.5) / w) * Math.PI * 2;
    cosPhi[px] = Math.cos(phi);
    sinPhi[px] = Math.sin(phi);
  }
  for (let py = 0; py < h; py++) {
    const theta = ((py + 0.5) / h) * Math.PI;
    const st = Math.sin(theta), ct = Math.cos(theta);
    for (let px = 0; px < w; px++) {
      // three's sphere direction, then the ball's own frame
      const X = -cosPhi[px] * st, Y = ct, Z = sinPhi[px] * st;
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
          // sampled smoothly between the decal's pixels, so the numbers' edges are clean
          const [dr, dg, db, a] = sample(dec, fx, fy);
          if (a > 0) {
            r += (dr - r) * a;
            gg += (dg - gg) * a;
            b += (db - b) * a;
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
  t.anisotropy = 8;
  ballTextures.set(key, t);
  return t;
}

/** Where the balls' light comes from, in the camera's frame: from the viewer, up and to the left on screen. */
const BALL_LIGHT = new THREE.Vector3(-0.5, 0.45, 1).normalize();

/**
 * A phenolic ball, shaded like a ball in a top-down pool game: true colours, lit from the top left
 * and falling off gently to a darker edge at the bottom right, so it looks round, with a satin
 * finish that doesn't shine: only a faint, soft hint of the lamp, no bright spot. The scene's
 * lights only give its diffuse colour: no reflections of the room, no specular glare (which from
 * several lights read as a glow); the shading and that hint are drawn here.
 */
export function ballMaterial(n: number, face?: Face): THREE.MeshPhysicalMaterial {
  const mat = new THREE.MeshPhysicalMaterial({
    map: ballTexture(n, face),
    roughness: 1,
    metalness: 0,
    specularIntensity: 0,
    envMapIntensity: 0,
  });
  mat.onBeforeCompile = shader => {
    shader.uniforms.uBallLight = { value: BALL_LIGHT };
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", "#include <common>\nuniform vec3 uBallLight;")
      .replace(
        "#include <opaque_fragment>",
        `{
          // how dark the far side gets, how bright the near side (1: the ball's own colour, so
          // white parts are never blown out), the darker rim, and the faint, soft hint of the lamp
          const float DARK = 0.38, BRIGHT = 0.98, EDGE = 0.72, SHARP = 140.0, SHINE = 0.16;
          vec3 L = uBallLight;
          vec3 V = normalize(vViewPosition);
          vec3 N = normalize(normal);
          // round: full light facing the lamp, down to DARK at the far edge
          float lit = smoothstep(-0.35, 0.9, dot(N, L));
          outgoingLight *= mix(DARK, BRIGHT, lit);
          // the edge all round a touch darker still, so the ball sits on the cloth
          outgoingLight *= mix(EDGE, 1.0, smoothstep(0.0, 0.55, dot(N, V)));
          // the lamp's hint
          float sp = pow(max(dot(N, normalize(L + V)), 0.0), SHARP);
          // (the material's colour is turned down as a ball sinks into a pocket: the highlight goes too)
          outgoingLight += vec3(1.0, 0.97, 0.9) * sp * SHINE * diffuse.g;
        }
        #include <opaque_fragment>`,
      );
  };
  mat.customProgramCacheKey = () => "ballShade";
  return mat;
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

let weaveCanvas: HTMLCanvasElement | null = null;
/**
 * Billiard cloth, close up (512 px, tiles seamlessly; grey, 128 is "as is"): a fine 2/2 twill
 * weave of 3-px threads, each thread rounded across, fibre grain over it, a soft fuzz, and loose
 * fibres lying every way. No large blotches: the cloth reads even, like a new table's.
 */
function weaveImage(): HTMLCanvasElement {
  if (weaveCanvas) return weaveCanvas;
  const N = 512, T = 3;
  const hash = (i: number, seed: number): number => {
    let h = Math.imul(i ^ seed, 0x85ebca6b);
    h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
    return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
  };
  const v = new Float32Array(N * N);
  // fuzz: noise blurred over a few pixels (wrapping round the edges)
  const raw = new Float32Array(N * N);
  for (let i = 0; i < N * N; i++) raw[i] = hash(i, 0x1234567) - 0.5;
  const fuzz = new Float32Array(N * N);
  const B = 2;
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    let sum = 0;
    for (let dy = -B; dy <= B; dy++) for (let dx = -B; dx <= B; dx++) sum += raw[((y + dy + N) % N) * N + ((x + dx + N) % N)];
    fuzz[y * N + x] = sum / ((2 * B + 1) * (2 * B + 1));
  }
  const profile = [0.9, 1, 0.9];
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const cx = Math.floor(x / T), cy = Math.floor(y / T);
    // 2/2 twill: the warp is on top for two cells, then the weft, stepping one cell per row
    const warpUp = (cx + cy) % 4 < 2;
    const across = warpUp ? x % T : y % T;
    const thread = (warpUp ? 1 : 0.94) * profile[across];
    const i = y * N + x;
    v[i] = 0.5 * thread + (hash(i, 0x7f4a7c15) - 0.5) * 0.11 + fuzz[i] * 0.55;
  }
  let mean = 0;
  for (let i = 0; i < N * N; i++) mean += v[i];
  mean /= N * N;
  const c = document.createElement("canvas");
  c.width = c.height = N;
  const g = c.getContext("2d")!;
  const img = g.createImageData(N, N);
  for (let i = 0; i < N * N; i++) {
    const k = Math.max(0, Math.min(255, 128 + (v[i] - mean) * 255));
    img.data[i * 4] = img.data[i * 4 + 1] = img.data[i * 4 + 2] = k;
    img.data[i * 4 + 3] = 255;
  }
  g.putImageData(img, 0, 0);
  // loose fibres, light and dark, drawn again across the edges so the tile stays seamless
  g.lineWidth = 1;
  g.lineCap = "round";
  for (let f = 0; f < 2600; f++) {
    const x = hash(f, 11) * N, y = hash(f, 12) * N, a = hash(f, 13) * Math.PI, l = 3 + hash(f, 14) * 11;
    const bend = (hash(f, 15) - 0.5) * 6;
    g.strokeStyle = hash(f, 16) < 0.5 ? "rgba(255,255,255,0.07)" : "rgba(0,0,0,0.07)";
    for (const ox of [-N, 0, N]) for (const oy of [-N, 0, N]) {
      const x0 = x + ox, y0 = y + oy;
      if (x0 < -20 || x0 > N + 20 || y0 < -20 || y0 > N + 20) continue;
      g.beginPath();
      g.moveTo(x0, y0);
      g.quadraticCurveTo(x0 + Math.cos(a) * l * 0.5 - Math.sin(a) * bend, y0 + Math.sin(a) * l * 0.5 + Math.cos(a) * bend, x0 + Math.cos(a) * l, y0 + Math.sin(a) * l);
      g.stroke();
    }
  }
  weaveCanvas = c;
  return c;
}

let weaveTex: THREE.CanvasTexture | null = null;
/** The cloth's weave as a multiplier (0.5 is "as is"), for the model table's shader. */
export function clothWeave(): THREE.CanvasTexture {
  if (weaveTex) return weaveTex;
  weaveTex = new THREE.CanvasTexture(weaveImage());
  weaveTex.colorSpace = THREE.NoColorSpace;
  weaveTex.wrapS = weaveTex.wrapT = THREE.RepeatWrapping;
  weaveTex.anisotropy = 4;
  return weaveTex;
}

let feltTex: THREE.CanvasTexture | null = null;
/** The weave, light, for multiplying into a cloth colour (the drawn table, the menu's swatches). */
export function feltTexture(): THREE.CanvasTexture {
  if (feltTex) return feltTex;
  const N = 512;
  const c = document.createElement("canvas");
  c.width = c.height = N;
  const g = c.getContext("2d")!;
  g.fillStyle = "#e6e6e6";
  g.fillRect(0, 0, N, N);
  g.globalCompositeOperation = "overlay";
  g.globalAlpha = 0.55;
  g.drawImage(weaveImage(), 0, 0);
  feltTex = new THREE.CanvasTexture(c);
  feltTex.wrapS = feltTex.wrapT = THREE.RepeatWrapping;
  feltTex.colorSpace = THREE.SRGBColorSpace;
  feltTex.anisotropy = 4;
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
