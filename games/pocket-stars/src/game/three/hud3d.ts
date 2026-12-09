import * as THREE from "three";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { BALL_R, CUE_LENGTH, ballGeometry, ballMaterial, buildCue, feltTexture, paintCue, type CueLook, type Face } from "./models";

/**
 * The HUD's pictures, each one a small render of a 3D model rather than a flat shape: the balls
 * in the players' racks, the computer players' faces, the spin ball, the cue in the power bar,
 * the fine-aim roller and the cloth and cue swatches. One small renderer does them all, on demand;
 * still pictures are kept once made.
 */

let renderer: THREE.WebGLRenderer | null = null;
let env: THREE.Texture | null = null;

function gl(): THREE.WebGLRenderer {
  if (renderer) return renderer;
  const r = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
  r.outputColorSpace = THREE.SRGBColorSpace;
  r.toneMapping = THREE.ACESFilmicToneMapping;
  r.setClearColor(0x000000, 0);
  const pm = new THREE.PMREMGenerator(r);
  env = pm.fromScene(new RoomEnvironment(), 0.04).texture;
  renderer = r;
  return r;
}

function stage(): THREE.Scene {
  gl();
  const s = new THREE.Scene();
  s.environment = env;
  s.environmentIntensity = 0.55;
  s.add(new THREE.HemisphereLight("#dfe6ff", "#202848", 0.9));
  const key = new THREE.DirectionalLight("#fff4e6", 2.4);
  key.position.set(-3, 5, 6);
  s.add(key);
  return s;
}

/** Draw a scene at w × h device pixels and hand back the renderer's canvas. */
function shoot(scene: THREE.Scene, camera: THREE.Camera, w: number, h: number): HTMLCanvasElement {
  const r = gl();
  r.setPixelRatio(1);
  r.setSize(w, h, false);
  r.render(scene, camera);
  return r.domElement;
}

const stills = new Map<string, string>();
function still(key: string, make: () => HTMLCanvasElement): string {
  let url = stills.get(key);
  if (!url) {
    url = make().toDataURL("image/png");
    stills.set(key, url);
  }
  return url;
}

const dpr = () => Math.min(3, Math.max(1.5, window.devicePixelRatio || 1));

/** A ball seen from the front, number towards you (or its face, for the computer players). */
function ballShot(n: number, size: number, face?: Face): HTMLCanvasElement {
  const s = stage();
  const m = new THREE.Mesh(ballGeometry(), ballMaterial(n, face));
  // the number spot (the ball's +x, three's +X) turned to face the camera, tipped back a little
  m.rotation.set(-0.12, -Math.PI / 2, 0);
  s.add(m);
  const cam = new THREE.PerspectiveCamera(24, 1, 1, 100);
  cam.position.set(0, 0, BALL_R / Math.sin((12 * Math.PI) / 180) * 1.02);
  cam.lookAt(0, 0, 0);
  const c = shoot(s, cam, size, size);
  (m.material as THREE.Material).dispose();
  return c;
}

/** One ball, for the players' racks. */
export function ballImage(n: number): string {
  return still(`ball${n}`, () => ballShot(n, Math.round(40 * dpr())));
}

/** The computer players (and a friend with no character): a ball with a face. */
export function faceImage(who: "easy" | "normal" | "wild" | "hard" | "expert" | "friend" | "friend2", mood?: Face): string {
  const looks: Record<typeof who, [number, Face]> = {
    easy: [1, "smile"], normal: [2, "flat"], wild: [5, "smile"], hard: [8, "frown"], expert: [4, "flat"], friend: [3, "smile"], friend2: [6, "smile"],
  };
  const [n, own] = looks[who];
  // (`mood`: the same face for a moment pleased or put out, as a shot goes in or doesn't)
  const face = mood ?? own;
  return still(`face${who}${face === own ? "" : face}`, () => ballShot(n, Math.round(80 * dpr()), face));
}

// ————— The spin ball —————

let spin: { scene: THREE.Scene; cam: THREE.PerspectiveCamera; dot: THREE.Mesh } | null = null;
/**
 * The cue ball, big, with a red dot where the cue will hit it and two faint lines through the
 * middle, drawn into the given canvas (which keeps its own size).
 */
export function drawSpin(target: HTMLCanvasElement, x: number, y: number): void {
  if (!spin) {
    const scene = stage();
    const ball = new THREE.Mesh(ballGeometry(), new THREE.MeshPhysicalMaterial({ color: "#f6f3ea", roughness: 0.2, clearcoat: 1, clearcoatRoughness: 0.04 }));
    scene.add(ball);
    const lineMat = new THREE.MeshStandardMaterial({ color: "#9aa0b4", roughness: 0.6 });
    for (const rot of [0, Math.PI / 2]) {
      const ring = new THREE.Mesh(new THREE.TorusGeometry(BALL_R * 1.002, 0.03, 6, 96), lineMat);
      ring.rotation.set(0, Math.PI / 2, rot);
      scene.add(ring);
    }
    const dot = new THREE.Mesh(new THREE.SphereGeometry(BALL_R * 0.17, 24, 16), new THREE.MeshPhysicalMaterial({ color: "#e24058", roughness: 0.3, clearcoat: 1 }));
    dot.scale.set(1, 1, 0.45);
    scene.add(dot);
    const cam = new THREE.PerspectiveCamera(20, 1, 1, 100);
    cam.position.set(0, 0, BALL_R / Math.sin((10 * Math.PI) / 180) * 1.04);
    cam.lookAt(0, 0, 0);
    spin = { scene, cam, dot };
  }
  // the dot on the near side of the ball, at (x, y) of the way out to 80 % of its radius
  const px = x * 0.8, py = y * 0.8;
  const pz = Math.sqrt(Math.max(0, 1 - px * px - py * py));
  const n = new THREE.Vector3(px, py, pz).normalize();
  spin.dot.position.copy(n).multiplyScalar(BALL_R * 1.0);
  spin.dot.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), n);
  const src = shoot(spin.scene, spin.cam, target.width, target.height);
  const g = target.getContext("2d")!;
  g.clearRect(0, 0, target.width, target.height);
  g.drawImage(src, 0, 0);
}

// ————— The cue in the power bar —————

const cues = new Map<string, THREE.Group>();
/** The cue standing up, tip at the top, as a tall picture (w × h css px). */
export function cueImage(look: CueLook, w: number, h: number): string {
  return still(`cue${look.shaft}${look.butt}${look.band}${w}x${h}`, () => {
    const s = stage();
    let cue = cues.get("bar");
    if (!cue) { cue = buildCue(look); cues.set("bar", cue); }
    paintCue(cue, look);
    s.add(cue);
    cue.rotation.set(0, 0, -Math.PI / 2); // +x (tip to butt) → down
    cue.position.set(0, CUE_LENGTH / 2, 0);
    const k = dpr();
    const cam = new THREE.OrthographicCamera(-(CUE_LENGTH / h) * w / 2, (CUE_LENGTH / h) * w / 2, CUE_LENGTH / 2 + 1, -CUE_LENGTH / 2 - 1, 1, 100);
    cam.position.set(0, 0, 20);
    cam.lookAt(0, 0, 0);
    const c = shoot(s, cam, Math.round(w * k), Math.round(h * k));
    s.remove(cue);
    return c;
  });
}

/** A cue's butt, lying corner to corner, for the menu's cue swatches. */
export function cueSwatch(look: CueLook): string {
  return still(`cueSwatch${look.shaft}${look.butt}${look.band}`, () => {
    const s = stage();
    let cue = cues.get("swatch");
    if (!cue) { cue = buildCue(look); cues.set("swatch", cue); }
    paintCue(cue, look);
    s.add(cue);
    cue.rotation.set(0.5, 0, Math.PI / 4);
    // centre the joint and butt in the picture
    cue.position.set(-Math.cos(Math.PI / 4) * 105, -Math.sin(Math.PI / 4) * 105, 0);
    const cam = new THREE.OrthographicCamera(-9, 9, 9, -9, 1, 200);
    cam.position.set(0, 0, 50);
    const k = dpr();
    const c = shoot(s, cam, Math.round(36 * k), Math.round(36 * k));
    s.remove(cue);
    return c;
  });
}

/** A cue ball resting on a patch of the cloth, for the menu's cloth swatches. */
export function clothSwatch(color: string): string {
  return still(`cloth${color}`, () => {
    const s = stage();
    const felt = feltTexture().clone();
    felt.needsUpdate = true;
    felt.repeat.set(0.4, 0.4);
    const patch = new THREE.Mesh(new THREE.PlaneGeometry(30, 30).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color, map: felt, roughness: 0.92 }));
    s.add(patch);
    const ball = new THREE.Mesh(ballGeometry(), new THREE.MeshPhysicalMaterial({ color: "#f6f3ea", roughness: 0.2, clearcoat: 1 }));
    ball.position.y = BALL_R;
    s.add(ball);
    const cam = new THREE.PerspectiveCamera(30, 1, 1, 200);
    cam.position.set(0, 16, 12);
    cam.lookAt(0, BALL_R * 0.6, 0);
    const k = dpr();
    return shoot(s, cam, Math.round(36 * k), Math.round(36 * k));
  });
}

// ————— The fine-aim roller —————

let roller: { scene: THREE.Scene; cam: THREE.OrthographicCamera; wheel: THREE.Mesh; w: number; h: number } | null = null;
/**
 * A ridged roller in a tall slot, turned by `turn` radians: its axis runs across the slot, so
 * you see its rounded face and the ridges roll up and down. Drawn into the given canvas.
 */
export function drawRoller(target: HTMLCanvasElement, turn: number): void {
  const w = target.width, h = target.height;
  if (!roller || roller.w !== w || roller.h !== h) {
    const scene = stage();
    const ridges = document.createElement("canvas");
    ridges.width = 256;
    ridges.height = 4;
    const g = ridges.getContext("2d")!;
    for (let x = 0; x < 256; x++) {
      const k = (x % 16) / 16;
      const v = k < 0.5 ? 60 : k < 0.62 ? 170 : k < 0.75 ? 110 : 40;
      g.fillStyle = `rgb(${v},${v + 8},${v + 26})`;
      g.fillRect(x, 0, 1, 4);
    }
    const tex = new THREE.CanvasTexture(ridges);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.wrapS = THREE.RepeatWrapping;
    // a ridge every ~11 px round the roller
    tex.repeat.set(Math.max(1, (Math.PI * h) / (11 * 16)), 1);
    const wheel = new THREE.Mesh(new THREE.CylinderGeometry(h / 2, h / 2, w * 1.02, 128, 1), new THREE.MeshStandardMaterial({ map: tex, roughness: 0.5, color: "#d6dcf2" }));
    scene.add(wheel);
    const cam = new THREE.OrthographicCamera(-w / 2, w / 2, h / 2, -h / 2, 1, h * 4);
    cam.position.set(0, 0, h * 2);
    cam.lookAt(0, 0, 0);
    const key = scene.children.find(c => (c as THREE.DirectionalLight).isDirectionalLight) as THREE.DirectionalLight;
    key.position.set(-1, 4, 6).multiplyScalar(h);
    roller = { scene, cam, wheel, w, h };
  }
  roller.wheel.rotation.set(turn, 0, Math.PI / 2);
  const src = shoot(roller.scene, roller.cam, w, h);
  const g = target.getContext("2d")!;
  g.clearRect(0, 0, w, h);
  g.drawImage(src, 0, 0);
}
