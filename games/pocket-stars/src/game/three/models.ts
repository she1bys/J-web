import * as THREE from "three";
import { R } from "../../core/table";
import { colorOf } from "../render";
import { LAMPS } from "./lamps";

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
  const n = dec.size - 1, d = dec.data, size = dec.size;
  const x0 = Math.min(n, Math.max(0, Math.floor(fx))), y0 = Math.min(n, Math.max(0, Math.floor(fy)));
  const x1 = Math.min(n, x0 + 1), y1 = Math.min(n, y0 + 1);
  const tx = Math.min(1, Math.max(0, fx - x0)), ty = Math.min(1, Math.max(0, fy - y0));
  let r = 0, g = 0, b = 0, a = 0;
  // the four pixels round the point, in this order, each by its share (no arrays: it runs for
  // every pixel of every number spot)
  const tap = (x: number, y: number, w: number) => {
    const i = (y * size + x) * 4, al = d[i + 3] / 255;
    r += d[i] * al * w; g += d[i + 1] * al * w; b += d[i + 2] * al * w; a += al * w;
  };
  tap(x0, y0, (1 - tx) * (1 - ty));
  tap(x1, y0, tx * (1 - ty));
  tap(x0, y1, (1 - tx) * ty);
  tap(x1, y1, tx * ty);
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
  const cosPhi = new Float32Array(w), sinPhi = new Float32Array(w);
  for (let px = 0; px < w; px++) {
    const phi = ((px + 0.5) / w) * Math.PI * 2;
    cosPhi[px] = Math.cos(phi);
    sinPhi[px] = Math.sin(phi);
  }
  // Each row is one colour (the ball's, or cream across a stripe ball's white bands) except near
  // the number spots (or the cue ball's red dots): fill the row at once, then work out only the
  // pixels round the spots. (1024 × 512 per ball, sharp even at the size the HUD draws a ball, and
  // a quarter of the memory on the graphics card that 2048 × 1024 took: 16 balls of those were
  // 170 MB, and drawn pixel by pixel took a second.)
  const u32 = new Uint32Array(d.buffer);
  const px8 = new Uint8ClampedArray(4), px32 = new Uint32Array(px8.buffer);
  const pack = (r: number, gg: number, b: number) => { px8[0] = r; px8[1] = gg; px8[2] = b; px8[3] = 255; return px32[0]; };
  const cue = n === 0 && !face;
  // a pixel is near a spot when |qx| = |cos φ|·sin θ passes this
  const near = cue ? 0.975 : SPOT_COS;
  for (let py = 0; py < h; py++) {
    const theta = ((py + 0.5) / h) * Math.PI;
    const st = Math.sin(theta), ct = Math.cos(theta);
    // (the stripe test is on qz, which is the row's own cos θ)
    const [br, bgc, bb] = !cue && stripe && Math.abs(ct) > 0.5 ? CREAM : [cr, cg, cb];
    u32.fill(pack(br, bgc, bb), py * w, py * w + w);
    if ((!cue && !dec) || st * 1.001 < near) continue;
    // the columns that can be near a spot: round φ = 0 and φ = π (a couple of pixels' margin;
    // the exact test is below)
    const half = Math.ceil((Math.acos(Math.min(1, near / (st * 1.001))) / (Math.PI * 2)) * w) + 2;
    const spans: [number, number][] = [[0, half], [w - half, w], [w / 2 - half, w / 2 + half]];
    for (const [from, to] of spans) for (let px = Math.max(0, from); px < Math.min(w, to); px++) {
      // three's sphere direction, then the ball's own frame
      const X = -cosPhi[px] * st, Y = ct, Z = sinPhi[px] * st;
      const qx = X, qy = -Z, qz = Y;
      let r = br, gg = bgc, b = bb;
      if (cue) {
        // two small red dots, so you can see the cue ball spin
        if (Math.abs(qx) > 0.975) { r = 214; gg = 52; b = 70; }
      } else {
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
  t.anisotropy = 16;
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
  // While the ball is going down a pocket (set by table3d): sink 1, and the hole it is going down
  // (x, z, radius). See the end of the shading below.
  const sink = { value: 0 };
  const hole = { value: new THREE.Vector3(0, 0, 1) };
  mat.userData.sink = sink;
  mat.userData.hole = hole;
  mat.onBeforeCompile = shader => {
    shader.uniforms.uBallLight = { value: BALL_LIGHT };
    shader.uniforms.uSink = sink;
    shader.uniforms.uHole = hole;
    shader.uniforms.uLamps = { value: LAMPS };
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\nvarying vec3 vSinkW;")
      .replace("#include <project_vertex>", "#include <project_vertex>\nvSinkW = (modelMatrix * vec4(transformed, 1.0)).xyz;");
    shader.fragmentShader = shader.fragmentShader
      .replace(
        "#include <common>",
        `#include <common>\nuniform vec3 uBallLight;\nuniform float uSink;\nuniform vec3 uHole;\nuniform vec3 uLamps[${LAMPS.length}];\nvarying vec3 vSinkW;`,
      )
      .replace(
        "#include <opaque_fragment>",
        `{
          // how dark the far side gets, how bright the near side (1: the ball's own colour, so
          // white parts are never blown out), the darker rim, and the faint, soft hint of the lamp
          const float DARK = 0.38, BRIGHT = 0.98, EDGE = 0.72, SHARP = 420.0, SHINE = 0.42;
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
          // polished phenolic: a small, crisp reflection of the lamp, a broad faint sheen
          // round it, and the warm room caught very faintly at the rim
          float sheen = pow(max(dot(N, normalize(L + V)), 0.0), 22.0);
          float rim = pow(1.0 - max(dot(N, V), 0.0), 4.0);
          vec3 lampHint = vec3(1.0, 0.95, 0.86) * (smoothstep(0.35, 0.75, sp) * SHINE + sheen * 0.045);
          outgoingLight += (lampHint + vec3(1.0, 0.8, 0.55) * rim * 0.06) * diffuse.g;
          // Going down a pocket. Below the cloth a point of the ball sees a lamp only through the
          // hole: where its line to the lamp crosses the cloth's level inside the hole it is lit,
          // outside it the rim shades it, with a soft edge (the shades are broad) that blurs the
          // deeper it is. So as the ball sinks the rim's shadow comes across it from the lamps'
          // side, and the lit cap shrinks to nothing. What reaches it otherwise is the little
          // light let in by the opening (less the deeper it is), warmed by the leather.
          float depth = -vSinkW.y;
          if (uSink > 0.5 && depth > 0.0) {
            vec2 at0 = vSinkW.xz - uHole.xy;
            float soft = 0.35 + depth * 0.3;
            float sees = 0.0;
            for (int i = 0; i < ${LAMPS.length}; i++) {
              vec3 toLamp = uLamps[i] - vSinkW;
              float r = length(at0 + toLamp.xz * (depth / toLamp.y));
              sees += 1.0 - smoothstep(uHole.z - soft, uHole.z + soft * 0.5, r);
            }
            sees /= float(${LAMPS.length});
            float open = uHole.z * uHole.z / (uHole.z * uHole.z + depth * depth);
            open *= open;
            vec3 base = outgoingLight;
            vec3 shaded = base * (0.82 * sees + 0.12 * open) + base * vec3(0.55, 0.36, 0.22) * 0.08 * open;
            // (eased in over the first centimetre: the edge is rounded, there is no line at the cloth)
            outgoingLight = mix(base, shaded, smoothstep(0.0, 1.0, depth));
          }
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
  grain.anisotropy = 16;
  return grain;
}

// The cue's surfaces, drawn into canvases. A cylinder's texture runs round it in u and along it
// in v; v = 1 is the end towards the butt, which is the top row of the canvas.

const seeded = (seed: number) => {
  let s = seed;
  return () => ((s = (s * 16807) % 2147483647) / 2147483647);
};

/** Hard rock maple: pale and even, with a very fine straight grain and the odd soft streak. */
function mapleShaft(): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = 256;
  c.height = 2048;
  const g = c.getContext("2d")!;
  g.fillStyle = "#f3f0ea";
  g.fillRect(0, 0, c.width, c.height);
  const rnd = seeded(7);
  for (let i = 0; i < 160; i++) {
    const x = rnd() * c.width;
    const dark = rnd() < 0.7;
    g.strokeStyle = dark ? `rgba(120,84,40,${0.05 + rnd() * 0.12})` : `rgba(255,255,250,${0.1 + rnd() * 0.2})`;
    g.lineWidth = 0.5 + rnd() * 1.6;
    g.beginPath();
    const amp = rnd() * 2.5, f = 0.002 + rnd() * 0.004, ph = rnd() * 6;
    for (let y = 0; y <= c.height; y += 16) g.lineTo(x + Math.sin(y * f + ph) * amp, y);
    g.stroke();
  }
  // a few long, soft colour streaks, as maple has
  for (let i = 0; i < 8; i++) {
    const x = rnd() * c.width, w = 8 + rnd() * 24;
    const grad = g.createLinearGradient(x - w, 0, x + w, 0);
    grad.addColorStop(0, "rgba(200,160,100,0)");
    grad.addColorStop(0.5, `rgba(200,160,100,${0.05 + rnd() * 0.06})`);
    grad.addColorStop(1, "rgba(200,160,100,0)");
    g.fillStyle = grad;
    g.fillRect(x - w, 0, w * 2, c.height);
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = THREE.RepeatWrapping;
  t.anisotropy = 16;
  return t;
}

/** Fine wavy grain lines down a canvas, for figured wood. */
function grainLines(g: CanvasRenderingContext2D, w: number, h: number, rnd: () => number, n: number, dark: string, light: string): void {
  for (let i = 0; i < n; i++) {
    const x = rnd() * w;
    g.strokeStyle = rnd() < 0.65 ? dark.replace("A", (0.06 + rnd() * 0.16).toFixed(3)) : light.replace("A", (0.04 + rnd() * 0.1).toFixed(3));
    g.lineWidth = 0.6 + rnd() * 2.2;
    g.beginPath();
    const amp = 2 + rnd() * 9, f = 0.004 + rnd() * 0.01, ph = rnd() * 6;
    for (let y = 0; y <= h; y += 8) g.lineTo(x + Math.sin(y * f + ph) * amp + Math.sin(y * f * 2.7) * amp * 0.3, y);
    g.stroke();
  }
}

/**
 * The forearm: the cue's colour, lacquered over a faint grain, with four long inlaid points of
 * maple rising from the wrap towards the joint, each edged with veneers (the band's colour, then
 * black), the classic sign of a hand-made cue.
 */
function forearm(look: CueLook): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = 1024;
  c.height = 1024;
  const g = c.getContext("2d")!;
  g.fillStyle = look.butt;
  g.fillRect(0, 0, c.width, c.height);
  const rnd = seeded(23);
  grainLines(g, c.width, c.height, rnd, 140, "rgba(0,0,0,A)", "rgba(255,255,255,A)");
  const point = (cx: number, half: number, tip: number, fill: string | CanvasGradient) => {
    g.fillStyle = fill;
    g.beginPath();
    g.moveTo(cx - half, 0);
    g.lineTo(cx + half, 0);
    g.lineTo(cx, tip);
    g.closePath();
    g.fill();
  };
  for (let i = 0; i < 4; i++) {
    for (const off of [0, c.width]) {
      const cx = (i + 0.5) * (c.width / 4) + (off ? -c.width : 0);
      if (cx < -200) continue;
      const h = c.height;
      point(cx, 78, h * 0.84, "#0b0b0c");
      point(cx, 70, h * 0.82, look.band);
      point(cx, 62, h * 0.8, "#0b0b0c");
      const maple = g.createLinearGradient(cx - 56, 0, cx + 56, 0);
      maple.addColorStop(0, "#d9bb87");
      maple.addColorStop(0.5, "#ecd6ab");
      maple.addColorStop(1, "#d4b47d");
      point(cx, 56, h * 0.78, maple);
    }
  }
  // the maple's own grain over the points
  g.save();
  g.globalCompositeOperation = "multiply";
  grainLines(g, c.width, c.height, rnd, 60, "rgba(150,110,60,A)", "rgba(255,250,240,A)");
  g.restore();
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 16;
  return t;
}

/** Irish linen wrap: tight black thread wound round and round, with a fine twist. */
function linen(look: CueLook): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = 512;
  c.height = 512;
  const g = c.getContext("2d")!;
  g.fillStyle = "#151515";
  g.fillRect(0, 0, c.width, c.height);
  const rnd = seeded(5);
  // the thread runs round the cue: rows across the canvas, each one rounded and twisted
  for (let y = 0; y < c.height; y += 4) {
    g.fillStyle = `rgba(255,255,255,${0.035 + rnd() * 0.03})`;
    g.fillRect(0, y, c.width, 1.2);
    g.fillStyle = "rgba(0,0,0,0.35)";
    g.fillRect(0, y + 3, c.width, 1);
    for (let x = (y / 4) % 2 ? 0 : 3; x < c.width; x += 6) {
      g.fillStyle = `rgba(255,255,255,${0.03 + rnd() * 0.05})`;
      g.fillRect(x, y + 1, 2, 1.5);
    }
  }
  // a few threads in the cue's colour, flecked through it
  g.fillStyle = look.butt;
  g.globalAlpha = 0.35;
  for (let i = 0; i < 260; i++) g.fillRect(rnd() * c.width, Math.floor(rnd() * 128) * 4 + 1, 3 + rnd() * 6, 1.5);
  g.globalAlpha = 1;
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(2, 6);
  t.anisotropy = 16;
  return t;
}

/** The tip: layered leather with blue chalk rubbed into it, patchy and powdery. */
function chalkedTip(): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = c.height = 128;
  const g = c.getContext("2d")!;
  g.fillStyle = "#3a73cf";
  g.fillRect(0, 0, 128, 128);
  const rnd = seeded(3);
  for (let i = 0; i < 900; i++) {
    const v = rnd();
    g.fillStyle = v < 0.5 ? `rgba(20,50,120,${0.2 + rnd() * 0.3})` : `rgba(170,200,255,${0.15 + rnd() * 0.25})`;
    g.fillRect(rnd() * 128, rnd() * 128, 1 + rnd() * 2, 1 + rnd() * 2);
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/** Fine lathe marks round a lacquered sleeve, with thin rings in the band's colour near each end. */
function sleeve(look: CueLook): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = 64;
  c.height = 512;
  const g = c.getContext("2d")!;
  g.fillStyle = look.butt;
  g.fillRect(0, 0, c.width, c.height);
  for (const y of [40, 56, 456, 472]) {
    g.fillStyle = "#0b0b0c";
    g.fillRect(0, y - 3, c.width, 10);
    g.fillStyle = look.band;
    g.fillRect(0, y, c.width, 4);
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/**
 * A cue lying along +x from its tip (at the origin) to its butt, made the way a good cue is: a
 * chalked leather tip, a white ferrule, a long maple shaft, a steel joint collar, a lacquered
 * forearm with four inlaid points, a linen wrap, a sleeve with rings, and a rubber bumper.
 */
export function buildCue(look: CueLook): THREE.Group {
  const group = new THREE.Group();
  group.name = "cue";
  const radius = (x: number) => 0.62 + (1.5 - 0.62) * Math.pow(x / CUE_LENGTH, 1.15);
  const lacquer = { roughness: 0.32, clearcoat: 1, clearcoatRoughness: 0.05 };
  const mats = {
    tip: new THREE.MeshStandardMaterial({ map: chalkedTip(), roughness: 0.95 }),
    ferrule: new THREE.MeshPhysicalMaterial({ color: "#f6f2e8", roughness: 0.28, clearcoat: 0.6 }),
    shaft: new THREE.MeshPhysicalMaterial({ color: look.shaft, map: mapleShaft(), roughness: 0.38, clearcoat: 0.35, clearcoatRoughness: 0.18 }),
    joint: new THREE.MeshStandardMaterial({ color: "#d9dade", metalness: 1, roughness: 0.22 }),
    band: new THREE.MeshPhysicalMaterial({ color: look.band, ...lacquer }),
    forearm: new THREE.MeshPhysicalMaterial({ map: forearm(look), ...lacquer }),
    wrap: new THREE.MeshStandardMaterial({ map: linen(look), roughness: 0.92 }),
    sleeve: new THREE.MeshPhysicalMaterial({ map: sleeve(look), ...lacquer }),
    bumper: new THREE.MeshStandardMaterial({ color: "#121212", roughness: 0.8 }),
  };
  const piece = (a: number, b: number, mat: THREE.Material, bulge = 0) => {
    const geo = new THREE.CylinderGeometry(radius(b) + bulge, radius(a) + bulge, b - a, 48, 1, false);
    geo.rotateZ(-Math.PI / 2); // +y (the top, at b) → +x
    const m = new THREE.Mesh(geo, mat);
    m.position.x = (a + b) / 2;
    m.castShadow = true;
    group.add(m);
  };
  piece(0, 1, mats.tip);
  piece(1, 3.2, mats.ferrule);
  piece(3.2, 92, mats.shaft);
  piece(92, 94.5, mats.joint, 0.06);
  piece(94.5, 95.6, mats.band, 0.02);
  piece(95.6, 117, mats.forearm);
  piece(117, 118, mats.band, 0.02);
  piece(118, 138, mats.wrap, -0.03);
  piece(138, 145, mats.sleeve);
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
  group.userData.look = `${look.shaft}${look.butt}${look.band}`;
  return group;
}

/** Change a built cue's look. */
export function paintCue(cue: THREE.Group, look: CueLook): void {
  const key = `${look.shaft}${look.butt}${look.band}`;
  if (cue.userData.look === key) return;
  cue.userData.look = key;
  const m = cue.userData.materials as Record<string, THREE.MeshPhysicalMaterial>;
  m.shaft.color.set(look.shaft);
  m.band.color.set(look.band);
  for (const [k, make] of [["forearm", forearm], ["wrap", linen], ["sleeve", sleeve]] as const) {
    m[k].map?.dispose();
    m[k].map = make(look);
    m[k].needsUpdate = true;
  }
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
  weaveTex.anisotropy = 16;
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
  feltTex.anisotropy = 16;
  return feltTex;
}

let carpetTex: THREE.CanvasTexture | null = null;
/** The room's carpet: deep blue with a soft woven pattern. */
/** A floor for a room (`Room.pattern` in ../render.ts), drawn once per room. */
const floorTexs = new Map<string, THREE.CanvasTexture>();
export function floorTexture(kind: "carpet" | "tiles" | "grid" | "boards", base: string, line: string): THREE.CanvasTexture {
  const id = `${kind}|${base}|${line}`;
  const had = floorTexs.get(id);
  if (had) return had;
  const size = 512;
  const c = document.createElement("canvas");
  c.width = c.height = size;
  const g = c.getContext("2d")!;
  g.fillStyle = base;
  g.fillRect(0, 0, size, size);
  let s = 11;
  const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  if (kind === "carpet") {
    // a diamond weave, as the club's
    g.strokeStyle = line;
    g.lineWidth = 6;
    for (let i = -size; i < size * 2; i += 64) {
      g.beginPath(); g.moveTo(i, 0); g.lineTo(i + size, size); g.stroke();
      g.beginPath(); g.moveTo(i, size); g.lineTo(i + size, 0); g.stroke();
    }
  } else if (kind === "tiles") {
    // stone or clay squares, each a shade apart, with grout between
    const n = 4, t = size / n;
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
      g.fillStyle = `rgba(${rnd() < 0.5 ? "255,255,255" : "0,0,0"},${(rnd() * 0.08).toFixed(3)})`;
      g.fillRect(x * t, y * t, t, t);
    }
    g.strokeStyle = line;
    g.lineWidth = 5;
    for (let i = 0; i <= n; i++) {
      g.beginPath(); g.moveTo(i * t, 0); g.lineTo(i * t, size); g.stroke();
      g.beginPath(); g.moveTo(0, i * t); g.lineTo(size, i * t); g.stroke();
    }
  } else if (kind === "grid") {
    // dark, with lines that glow
    g.strokeStyle = line;
    g.shadowColor = line;
    g.shadowBlur = 14;
    g.lineWidth = 3;
    for (let i = 0; i <= size; i += 128) {
      g.beginPath(); g.moveTo(i, 0); g.lineTo(i, size); g.stroke();
      g.beginPath(); g.moveTo(0, i); g.lineTo(size, i); g.stroke();
    }
    g.shadowBlur = 0;
  } else {
    // boards, staggered
    const rows = 8, h = size / rows;
    for (let r = 0; r < rows; r++) {
      const off = (r % 2) * 160 + rnd() * 40;
      g.fillStyle = `rgba(255,255,255,${(rnd() * 0.07).toFixed(3)})`;
      g.fillRect(0, r * h, size, h);
      g.strokeStyle = line;
      g.lineWidth = 3;
      g.beginPath(); g.moveTo(0, r * h); g.lineTo(size, r * h); g.stroke();
      for (let x = off; x < size; x += 320) { g.beginPath(); g.moveTo(x, r * h); g.lineTo(x, r * h + h); g.stroke(); }
    }
  }
  // grain
  const img = g.getImageData(0, 0, size, size);
  for (let i = 0; i < img.data.length; i += 4) {
    const k = (rnd() - 0.5) * 16;
    img.data[i] += k; img.data[i + 1] += k; img.data[i + 2] += k;
  }
  g.putImageData(img, 0, 0);
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  tex.repeat.set(14, 14);
  floorTexs.set(id, tex);
  return tex;
}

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
