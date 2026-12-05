import * as THREE from "three";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import type { Ball } from "../../core/physics";
import { CUSHIONS, DIAMONDS, FOOT, H, HEAD_X, POCKETS, R, W, type Vec } from "../../core/table";
import { CUSH, RAIL, toTable, type BallArt, type Guide, type View } from "../render";
import { buildCue, ballGeometry, ballMaterial, carpetTexture, cutPockets, feltTexture, orientBall, paintCue, woodGrain, type CueLook } from "./models";

/**
 * The table in 3D, seen from straight above like a phone pool game: a wooden frame with real
 * depth, cushions you can see the height of, pockets you can look down into, glossy balls that
 * roll, a round cue lifted over the rail, and their shadows from the lamp.
 *
 * World axes: X along the table (table x), Z down the screen (table y), Y up. Centimetres.
 * The camera looks straight down, so the plane through the balls' centres is drawn at exactly
 * the scale and place the 2D view (render.ts) gives: taps and the HUD line up with it as before.
 */

export interface Cloth { cloth: string; dark: string }

export interface Scene3DState {
  balls: Ball[];
  arts: Map<number, BallArt>;
  drops: { ball: Ball; pocket: Vec; t: number }[];
  /** Potted balls in the return rail, oldest first; t is the time since each went in (s). */
  tray: { n: number; t: number }[];
  cue: { at: Vec; angle: number; pull: number; spin: { x: number; y: number } } | null;
  guide: Guide | null;
  kitchen: boolean;
  /** Rings round the pockets while calling one for the black. */
  pocketCall: { called: number | null } | null;
  hand: { at: Vec; ok: boolean } | null;
  time: number;
}

/** How long a ball takes to drop out of sight in a pocket (s). */
export const DROP_TIME = 0.5;
/** When a potted ball reaches its place in the return rail (s after it went in). */
export const TRAY_ARRIVE = 1.45;

const RAIL_TOP = 4.6; // the wood's top, above the cloth
const CUSHION_TOP = 3.7;
const APRON = 14; // the frame's depth below the cloth
const FLOOR = -78;
const CUE_LIFT = (5.5 * Math.PI) / 180; // the butt rises over the rail

const pocketCircles = POCKETS.map(pk => ({
  x: pk.corner ? pk.x - Math.sign(pk.x - W / 2) * 1.1 : pk.x,
  y: pk.corner ? pk.y - Math.sign(pk.y - H / 2) * 1.1 : pk.y + Math.sign(pk.y) * 0.6,
  r: pk.corner ? 5.6 : 4.8,
}));

const TAU = Math.PI * 2;

// The return rail beside the foot end: a chrome channel running the table's width, potted balls
// rolling down it and lining up from the far end.
const TRAY_X = W + RAIL + 2.2 + R; // its centre line
const TRAY_Y = RAIL_TOP - 3.2; // ball centres in it, below the rail top
const TRAY_TOP = -RAIL + 4;
const TRAY_END = H + RAIL - 4;
const traySlot = (i: number): number => TRAY_END - R - 0.3 - i * (R * 2 + 0.08);

/**
 * The lamp over the table, painted into the cloth: brightest in the middle, falling away to the
 * cushions, so the cloth glows like a lit table in a dark room. (Added after cutPockets, whose
 * vPlan it reads.)
 */
function lampPool(mat: THREE.Material, edge: number): void {
  const before = mat.onBeforeCompile;
  mat.onBeforeCompile = (shader, r) => {
    before.call(mat, shader, r);
    shader.fragmentShader = shader.fragmentShader.replace(
      "#include <map_fragment>",
      `#include <map_fragment>
      {
        vec2 q = (vPlan - vec2(${(W / 2).toFixed(2)}, ${(H / 2).toFixed(2)})) / vec2(${(W * 0.66).toFixed(2)}, ${(H * 0.82).toFixed(2)});
        float d = length(q);
        diffuseColor.rgb *= mix(1.32, ${edge.toFixed(2)}, smoothstep(0.05, 1.05, d));
      }`,
    );
  };
  const key = mat.customProgramCacheKey.bind(mat);
  mat.customProgramCacheKey = () => key() + "lamp" + edge;
}

const X_AXIS = new THREE.Vector3(1, 0, 0);
// a ball's number faces three's +X when it is not turned (hud3d.ts); a quarter turn brings it up
const NUMBER_UP = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), Math.PI / 2);
const trayTurn = new THREE.Quaternion();

export class Table3D {
  readonly renderer: THREE.WebGLRenderer;
  private readonly scene = new THREE.Scene();
  private readonly camera = new THREE.PerspectiveCamera(30, 1, 10, 2000);
  private readonly clothMats: THREE.MeshStandardMaterial[] = [];
  private readonly cushionMats: THREE.MeshStandardMaterial[] = [];
  private readonly ballMeshes = new Map<number, THREE.Mesh>();
  private readonly cue: THREE.Group;
  private readonly aids = new THREE.Group();
  private readonly aimLine: THREE.Mesh;
  private readonly objLine: THREE.Mesh;
  private readonly cueLine: THREE.Mesh;
  private readonly ghost: THREE.Mesh;
  private readonly ghostX: THREE.Group;
  private readonly kitchen: THREE.Mesh;
  private readonly rings: THREE.Mesh[] = [];
  private readonly hand: THREE.Group;
  private readonly lineMat = new THREE.MeshBasicMaterial({ color: "#ffffff", transparent: true, opacity: 0.92, depthWrite: false });
  private readonly faintMat = new THREE.MeshBasicMaterial({ color: "#ffffff", transparent: true, opacity: 0.5, depthWrite: false });
  private readonly ghostMat: THREE.ShaderMaterial;
  private readonly handMat = new THREE.MeshBasicMaterial({ color: "#ffffff" });
  private view: View | null = null;

  constructor() {
    const r = new THREE.WebGLRenderer({ antialias: true, powerPreference: "high-performance" });
    r.outputColorSpace = THREE.SRGBColorSpace;
    r.toneMapping = THREE.ACESFilmicToneMapping;
    r.toneMappingExposure = 1.05;
    r.shadowMap.enabled = true;
    r.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer = r;
    const pmrem = new THREE.PMREMGenerator(r);
    this.scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    this.scene.environmentIntensity = 0.45;
    this.scene.background = new THREE.Color("#0b1233");

    this.lights();
    this.buildTable();
    this.cue = buildCue({ shaft: "#e9d3a8", butt: "#1b1b1b", band: "#ffffff" });
    this.scene.add(this.cue);

    // ————— Aiming aids, as objects on the cloth —————
    const strip = (mat: THREE.Material) => {
      const g = new THREE.PlaneGeometry(1, 1);
      g.rotateX(-Math.PI / 2);
      const m = new THREE.Mesh(g, mat);
      m.renderOrder = 2;
      this.aids.add(m);
      return m;
    };
    this.aimLine = strip(this.lineMat);
    this.objLine = strip(this.lineMat);
    this.cueLine = strip(this.faintMat);
    // The ghost ball: a see-through sphere whose rim glows, where the cue ball will touch.
    this.ghostMat = new THREE.ShaderMaterial({
      uniforms: { uColor: { value: new THREE.Color("#ffffff") } },
      vertexShader: `varying vec3 vN; varying vec3 vV;
        void main() { vec4 mv = modelViewMatrix * vec4(position, 1.0); vN = normalize(normalMatrix * normal); vV = normalize(-mv.xyz); gl_Position = projectionMatrix * mv; }`,
      fragmentShader: `uniform vec3 uColor; varying vec3 vN; varying vec3 vV;
        void main() { float f = 1.0 - abs(dot(normalize(vN), normalize(vV))); float a = smoothstep(0.35, 0.95, f) * 0.95 + 0.08; gl_FragColor = vec4(uColor, a); }`,
      transparent: true,
      depthWrite: false,
    });
    this.ghost = new THREE.Mesh(new THREE.SphereGeometry(R, 40, 24), this.ghostMat);
    this.ghost.renderOrder = 3;
    this.aids.add(this.ghost);
    this.ghostX = new THREE.Group();
    const barMat = new THREE.MeshBasicMaterial({ color: "#ff6b81" });
    for (const a of [Math.PI / 4, -Math.PI / 4]) {
      const bar = new THREE.Mesh(new THREE.BoxGeometry(R * 1.6, 0.45, 0.45), barMat);
      bar.rotation.y = a;
      this.ghostX.add(bar);
    }
    this.ghost.add(this.ghostX);
    // The kitchen, lit faintly while the cue ball must go behind the line.
    const kg = new THREE.PlaneGeometry(HEAD_X, H);
    kg.rotateX(-Math.PI / 2);
    this.kitchen = new THREE.Mesh(kg, new THREE.MeshBasicMaterial({ color: "#ffffff", transparent: true, opacity: 0.07, depthWrite: false }));
    this.kitchen.position.set(HEAD_X / 2, 0.06, H / 2);
    this.aids.add(this.kitchen);
    // Rings over the pockets, for calling the black.
    for (const pk of pocketCircles) {
      const ring = new THREE.Mesh(new THREE.TorusGeometry(pk.r + 3.2, 0.42, 10, 56), new THREE.MeshBasicMaterial({ color: "#ffffff", transparent: true }));
      ring.rotation.x = Math.PI / 2;
      ring.position.set(pk.x, RAIL_TOP + 1.2, pk.y);
      this.rings.push(ring);
      this.aids.add(ring);
    }
    // Ball in hand: a ring of short arcs turning round the cue ball.
    this.hand = new THREE.Group();
    const arcs = 14;
    for (let i = 0; i < arcs; i++) {
      const arc = new THREE.Mesh(new THREE.TorusGeometry(R * 1.9, 0.32, 8, 10, (TAU / arcs) * 0.55), this.handMat);
      arc.rotation.x = Math.PI / 2;
      arc.rotation.z = (i / arcs) * TAU;
      this.hand.add(arc);
    }
    this.aids.add(this.hand);
    this.scene.add(this.aids);
  }

  // ————— Building —————

  private lights(): void {
    this.scene.add(new THREE.HemisphereLight("#c9d6ff", "#141a3a", 0.45));
    // The lamp over the table: the shadows come from it.
    const key = new THREE.DirectionalLight("#fff4e6", 3.0);
    key.position.set(W / 2 - 70, 320, H / 2 - 90);
    key.target.position.set(W / 2, 0, H / 2);
    key.castShadow = true;
    const s = key.shadow;
    s.mapSize.set(2048, 2048);
    s.camera.left = -170; s.camera.right = 170; s.camera.top = 110; s.camera.bottom = -110;
    s.camera.near = 150; s.camera.far = 520;
    s.bias = -0.0004;
    s.normalBias = 0.02;
    s.radius = 3;
    this.scene.add(key, key.target);
    // A soft pool of light on the table, falling away into the room.
    const pool = new THREE.SpotLight("#ffffff", 2.2, 0, 0.62, 0.85, 0);
    pool.position.set(W / 2, 330, H / 2);
    pool.target.position.set(W / 2, 0, H / 2);
    this.scene.add(pool, pool.target);
  }

  private buildTable(): void {
    const table = new THREE.Group();
    table.name = "table";

    // The bed: the cloth under the balls, with holes where the pockets are.
    const felt = feltTexture().clone();
    felt.needsUpdate = true;
    felt.repeat.set(14, 7);
    const bedMat = new THREE.MeshStandardMaterial({ color: "#0d7468", map: felt, roughness: 0.92 });
    cutPockets(bedMat, pocketCircles);
    lampPool(bedMat, 0.42);
    this.clothMats.push(bedMat);
    const bedGeo = new THREE.PlaneGeometry(W + CUSH * 2 + 1, H + CUSH * 2 + 1);
    bedGeo.rotateX(-Math.PI / 2);
    const bed = new THREE.Mesh(bedGeo, bedMat);
    bed.position.set(W / 2, 0, H / 2);
    bed.receiveShadow = true;
    table.add(bed);

    // Printed on the cloth: the head string and the two spots.
    const printMat = new THREE.MeshBasicMaterial({ color: "#ffffff", transparent: true, opacity: 0.16, depthWrite: false });
    for (let z = 1.1; z < H; z += 4.4) {
      const dash = new THREE.Mesh(new THREE.PlaneGeometry(0.28, 2.2).rotateX(-Math.PI / 2), printMat);
      dash.position.set(HEAD_X, 0.03, z);
      table.add(dash);
    }
    for (const p of [FOOT, { x: HEAD_X, y: H / 2 }]) {
      const spot = new THREE.Mesh(new THREE.CircleGeometry(0.6, 20).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: "#ffffff", transparent: true, opacity: 0.3, depthWrite: false }));
      spot.position.set(p.x, 0.04, p.y);
      table.add(spot);
    }

    // Cushions: each long one runs between its pocket jaws, rounded on top, covered in cloth.
    const cushionMat = new THREE.MeshStandardMaterial({ color: "#095449", map: felt, roughness: 0.9 });
    cutPockets(cushionMat, pocketCircles);
    lampPool(cushionMat, 0.5);
    this.cushionMats.push(cushionMat);
    const bevel = 0.55;
    const mains = CUSHIONS.filter(s => Math.hypot(s.b.x - s.a.x, s.b.y - s.a.y) > 20);
    for (const sg of mains) {
      const o = { x: -sg.n.x, y: -sg.n.y }; // outward
      const jawAt = (p: Vec): Vec => {
        // the jaw that starts where this cushion ends, followed back to the cushion's back line
        const jaw = CUSHIONS.find(j => j !== sg && Math.hypot(j.a.x - p.x, j.a.y - p.y) < 0.01 && Math.hypot(j.b.x - j.a.x, j.b.y - j.a.y) < 10);
        if (!jaw) return { x: p.x + o.x * CUSH, y: p.y + o.y * CUSH };
        const depth = (jaw.b.x - p.x) * o.x + (jaw.b.y - p.y) * o.y;
        const t = Math.min(1, CUSH / Math.max(0.01, depth));
        return { x: p.x + (jaw.b.x - p.x) * t, y: p.y + (jaw.b.y - p.y) * t };
      };
      const ja = jawAt(sg.a), jb = jawAt(sg.b);
      // pull the outline in by the bevel, so the rounded nose ends on the line balls bounce off
      const inset = (p: Vec): Vec => ({ x: p.x + o.x * bevel, y: p.y + o.y * bevel });
      const pts = [inset(sg.a), inset(sg.b), jb, ja];
      // (and pull the jaw ends in along the cushion too)
      const along = { x: sg.b.x - sg.a.x, y: sg.b.y - sg.a.y };
      const al = Math.hypot(along.x, along.y);
      const ux = along.x / al, uy = along.y / al;
      pts[0] = { x: pts[0].x + ux * bevel, y: pts[0].y + uy * bevel };
      pts[1] = { x: pts[1].x - ux * bevel, y: pts[1].y - uy * bevel };
      pts[2] = { x: pts[2].x - ux * bevel * 0.5, y: pts[2].y - uy * bevel * 0.5 };
      pts[3] = { x: pts[3].x + ux * bevel * 0.5, y: pts[3].y + uy * bevel * 0.5 };
      const shape = new THREE.Shape(pts.map(p => new THREE.Vector2(p.x, p.y)));
      const geo = new THREE.ExtrudeGeometry(shape, { depth: CUSHION_TOP - bevel * 2, bevelEnabled: true, bevelSize: bevel, bevelThickness: bevel, bevelSegments: 4, curveSegments: 4 });
      geo.rotateX(Math.PI / 2);
      geo.translate(0, CUSHION_TOP - bevel, 0);
      const m = new THREE.Mesh(geo, cushionMat);
      m.castShadow = true;
      m.receiveShadow = true;
      table.add(m);
    }

    // The frame: wood all round, rounded at the corners, with a deep apron below.
    const outer = new THREE.Shape();
    const x0 = -RAIL, y0 = -RAIL, x1 = W + RAIL, y1 = H + RAIL, rr = 7;
    outer.moveTo(x0 + rr, y0);
    outer.lineTo(x1 - rr, y0); outer.quadraticCurveTo(x1, y0, x1, y0 + rr);
    outer.lineTo(x1, y1 - rr); outer.quadraticCurveTo(x1, y1, x1 - rr, y1);
    outer.lineTo(x0 + rr, y1); outer.quadraticCurveTo(x0, y1, x0, y1 - rr);
    outer.lineTo(x0, y0 + rr); outer.quadraticCurveTo(x0, y0, x0 + rr, y0);
    const hole = new THREE.Path();
    hole.moveTo(-CUSH, -CUSH); hole.lineTo(-CUSH, H + CUSH); hole.lineTo(W + CUSH, H + CUSH); hole.lineTo(W + CUSH, -CUSH); hole.lineTo(-CUSH, -CUSH);
    outer.holes.push(hole);
    const fb = 0.9;
    const frameGeo = new THREE.ExtrudeGeometry(outer, { depth: RAIL_TOP + APRON - fb * 2, bevelEnabled: true, bevelSize: fb, bevelThickness: fb, bevelSegments: 4, curveSegments: 10 });
    frameGeo.rotateX(Math.PI / 2);
    frameGeo.translate(0, RAIL_TOP - fb, 0);
    const wood = woodGrain().clone();
    wood.needsUpdate = true;
    wood.repeat.set(1 / 110, 1 / 40);
    // walnut under a deep lacquer: the lamp and the room shine off it
    const frameMat = new THREE.MeshPhysicalMaterial({ color: "#5a2a14", map: wood, roughness: 0.5, clearcoat: 0.45, clearcoatRoughness: 0.2, envMapIntensity: 0.22 });
    cutPockets(frameMat, pocketCircles);
    const frame = new THREE.Mesh(frameGeo, frameMat);
    frame.castShadow = true;
    frame.receiveShadow = true;
    table.add(frame);

    // Pockets: a dark cup going down into the table, with a rounded leather rim.
    const cupMat = new THREE.MeshStandardMaterial({ color: "#09090b", roughness: 0.95, side: THREE.DoubleSide });
    const rimMat = new THREE.MeshPhysicalMaterial({ color: "#1d1a18", roughness: 0.45, clearcoat: 0.5 });
    for (const pk of pocketCircles) {
      const depth = RAIL_TOP + 11; // the floor sits above the body below, so they never fight
      const cup = new THREE.Mesh(new THREE.CylinderGeometry(pk.r, pk.r * 0.86, depth, 40, 1, true), cupMat);
      cup.position.set(pk.x, RAIL_TOP - depth / 2, pk.y);
      const floor = new THREE.Mesh(new THREE.CircleGeometry(pk.r * 0.86, 32).rotateX(-Math.PI / 2), cupMat);
      floor.position.set(pk.x, RAIL_TOP - depth, pk.y);
      const rim = new THREE.Mesh(new THREE.TorusGeometry(pk.r + 0.35, 0.75, 14, 48), rimMat);
      rim.rotation.x = Math.PI / 2;
      rim.position.set(pk.x, RAIL_TOP - 0.15, pk.y);
      rim.castShadow = true;
      table.add(cup, floor, rim);
    }

    // Brushed-steel caps round each pocket, over the wood: the outside half of a ring, wider at
    // the corners.
    const steel = new THREE.MeshPhysicalMaterial({ color: "#3f444d", metalness: 0.85, roughness: 0.38, clearcoat: 0.7, clearcoatRoughness: 0.15, envMapIntensity: 0.55 });
    POCKETS.forEach((pk, i) => {
      const c = pocketCircles[i];
      // outward from the cloth, in table coordinates
      const ox = pk.corner ? Math.sign(pk.x - W / 2) : 0, oy = pk.corner ? Math.sign(pk.y - H / 2) : Math.sign(pk.y - H / 2) || 1;
      const ol = Math.hypot(ox, oy);
      // the ring is built flat in x,y and laid down: its y becomes −z (table y), so angles flip
      const mid = Math.atan2(-oy / ol, ox / ol);
      const half = pk.corner ? Math.PI * 0.72 : Math.PI * 0.5;
      const inner = c.r + 0.9, outer = c.r + (pk.corner ? 3.4 : 2.6);
      const shape = new THREE.Shape();
      shape.absarc(0, 0, outer, mid - half, mid + half, false);
      shape.absarc(0, 0, inner, mid + half, mid - half, true);
      const geo = new THREE.ExtrudeGeometry(shape, { depth: 0.35, bevelEnabled: true, bevelSize: 0.35, bevelThickness: 0.3, bevelSegments: 3, curveSegments: 40 });
      geo.rotateX(-Math.PI / 2);
      const cap = new THREE.Mesh(geo, steel);
      cap.position.set(c.x, RAIL_TOP + 0.05, c.y);
      cap.castShadow = true;
      cap.receiveShadow = true;
      table.add(cap);
    });

    // The return rail: a dark channel with two chrome runners and a rounded stop at the far end.
    const chrome = new THREE.MeshPhysicalMaterial({ color: "#dfe4ec", metalness: 1, roughness: 0.14, envMapIntensity: 1.3 });
    const runner = R * 0.32;
    const len = TRAY_END - TRAY_TOP;
    for (const side of [-1, 1]) {
      const tube = new THREE.Mesh(new THREE.CylinderGeometry(runner, runner, len, 16), chrome);
      tube.rotation.x = Math.PI / 2;
      tube.position.set(TRAY_X + side * (R + runner * 0.6), TRAY_Y + R * 0.15, (TRAY_TOP + TRAY_END) / 2);
      tube.castShadow = true;
      table.add(tube);
    }
    const stop = new THREE.Mesh(new THREE.TorusGeometry(R + runner * 0.6, runner, 12, 32, Math.PI), chrome);
    stop.rotation.set(-Math.PI / 2, 0, Math.PI);
    stop.position.set(TRAY_X, TRAY_Y + R * 0.15, TRAY_END);
    table.add(stop);
    // where balls come out from under the table, at the top end
    const mouth = new THREE.Mesh(new THREE.TorusGeometry(R + runner * 0.6, runner, 12, 32, Math.PI), chrome);
    mouth.rotation.set(-Math.PI / 2, 0, 0);
    mouth.position.set(TRAY_X, TRAY_Y + R * 0.15, TRAY_TOP);
    table.add(mouth);
    const channel = new THREE.Mesh(new THREE.BoxGeometry(R * 2 + runner * 2, 1, len), new THREE.MeshStandardMaterial({ color: "#121318", roughness: 0.7 }));
    channel.position.set(TRAY_X, TRAY_Y - R - 0.5, (TRAY_TOP + TRAY_END) / 2);
    channel.receiveShadow = true;
    table.add(channel);
    // the bracket holding it to the frame
    const bracket = new THREE.Mesh(new THREE.BoxGeometry(TRAY_X - (W + RAIL) + 1, 1.2, len * 0.9), new THREE.MeshStandardMaterial({ color: "#26272d", roughness: 0.5, metalness: 0.6 }));
    bracket.position.set((W + RAIL + TRAY_X) / 2 - 0.5, TRAY_Y - R - 0.4, (TRAY_TOP + TRAY_END) / 2);
    table.add(bracket);

    // Mother-of-pearl diamonds set into the rails.
    const pearl = new THREE.MeshPhysicalMaterial({ color: "#f4ecdc", roughness: 0.25, iridescence: 0.7, iridescenceIOR: 1.4, clearcoat: 1 });
    const diaGeo = new THREE.OctahedronGeometry(1, 0);
    diaGeo.scale(0.78, 0.22, 1.1);
    const off = CUSH + (RAIL - CUSH) * 0.55;
    const dia = (x: number, z: number, along: boolean) => {
      const d = new THREE.Mesh(diaGeo, pearl);
      d.position.set(x, RAIL_TOP + 0.04, z);
      if (along) d.rotation.y = Math.PI / 2;
      table.add(d);
    };
    for (const f of DIAMONDS) { dia(f * W, -off, true); dia(f * W, H + off, true); }
    for (const f of [0.25, 0.5, 0.75]) { dia(-off, f * H, false); dia(W + off, f * H, false); }

    // Under it: the body and four turned legs down to the carpet.
    const bodyMat = new THREE.MeshStandardMaterial({ color: "#4a2814", roughness: 0.6 });
    const body = new THREE.Mesh(new THREE.BoxGeometry(W + RAIL * 2 - 8, 14, H + RAIL * 2 - 8), bodyMat);
    body.position.set(W / 2, -APRON - 7.5, H / 2);
    table.add(body);
    for (const [x, z] of [[-RAIL + 10, -RAIL + 10], [W + RAIL - 10, -RAIL + 10], [-RAIL + 10, H + RAIL - 10], [W + RAIL - 10, H + RAIL - 10]]) {
      const leg = new THREE.Mesh(new THREE.CylinderGeometry(6, 4.5, -FLOOR - APRON - 14, 24), bodyMat);
      leg.position.set(x, (FLOOR - APRON - 14) / 2, z);
      leg.castShadow = true;
      table.add(leg);
    }
    this.scene.add(table);

    // The room's carpet, and the table's shadow on it.
    const carpet = carpetTexture().clone();
    carpet.needsUpdate = true;
    carpet.repeat.set(14, 14);
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(3000, 3000).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: "#59639a", map: carpet, roughness: 1 }));
    floor.position.set(W / 2, FLOOR, H / 2);
    floor.receiveShadow = true;
    this.scene.add(floor);
  }

  // ————— Setup —————

  setCloth(c: Cloth): void {
    for (const m of this.clothMats) m.color.set(c.cloth);
    for (const m of this.cushionMats) m.color.set(c.dark);
  }

  setCue(look: CueLook): void {
    paintCue(this.cue, look);
  }

  /** Make a mesh for each ball (a new match). */
  setBalls(balls: Ball[]): void {
    for (const m of this.ballMeshes.values()) this.scene.remove(m);
    this.ballMeshes.clear();
    for (const b of balls) {
      const m = new THREE.Mesh(ballGeometry(), ballMaterial(b.n));
      m.castShadow = true;
      m.receiveShadow = true;
      m.name = `ball${b.n}`;
      this.ballMeshes.set(b.n, m);
      this.scene.add(m);
    }
  }

  /** Size the picture and put the camera where the 2D view puts the table. */
  setView(v: View, width: number, height: number): void {
    this.view = v;
    this.renderer.setPixelRatio(v.dpr);
    this.renderer.setSize(width, height, false);
    const cmHigh = height / v.k; // the screen's height, in cm on the balls' plane
    const fov = 30;
    const dist = cmHigh / 2 / Math.tan((fov * Math.PI) / 360);
    const c = toTable(v, width / 2, height / 2);
    this.camera.fov = fov;
    this.camera.aspect = width / height;
    this.camera.near = Math.max(5, dist - 200);
    this.camera.far = dist + 400;
    this.camera.position.set(c.x, R + dist, c.y);
    // screen up is −table y when flat, +table x when the table stands up
    this.camera.up.set(v.upright ? 1 : 0, 0, v.upright ? 0 : -1);
    this.camera.lookAt(c.x, R, c.y);
    this.camera.updateProjectionMatrix();
  }

  // ————— Each frame —————

  render(s: Scene3DState): void {
    if (!this.view) return;
    // Balls on the table
    const shown = new Set<number>();
    for (const b of s.balls) {
      if (b.pocket !== null) continue;
      const m = this.ballMeshes.get(b.n);
      if (!m) continue;
      m.position.set(b.p.x, R, b.p.y);
      const art = s.arts.get(b.n);
      if (art) orientBall(m, art.rot);
      shown.add(b.n);
    }
    // Balls dropping: slide over the hole, then fall into the cup.
    for (const d of s.drops) {
      const m = this.ballMeshes.get(d.ball.n);
      if (!m) continue;
      const k = Math.min(1, d.t / DROP_TIME);
      const slide = Math.min(1, k * 2.2);
      const e = slide * slide * (3 - 2 * slide);
      const fall = Math.max(0, k - 0.25) / 0.75;
      m.position.set(d.ball.p.x + (d.pocket.x - d.ball.p.x) * e, R - fall * fall * 13, d.ball.p.y + (d.pocket.y - d.ball.p.y) * e);
      shown.add(d.ball.n);
    }
    // Balls in the return rail: out from under the table at the top end, rolling down, faster as
    // they go, to their place in the line (numbers up once they stop).
    s.tray.forEach((b, i) => {
      if (b.t < DROP_TIME) return;
      const m = this.ballMeshes.get(b.n);
      if (!m || shown.has(b.n)) return;
      const slot = traySlot(i);
      const u = Math.min(1, (b.t - DROP_TIME) / (TRAY_ARRIVE - DROP_TIME));
      const z = TRAY_TOP + (slot - TRAY_TOP) * u * u;
      m.position.set(TRAY_X, TRAY_Y, z);
      trayTurn.setFromAxisAngle(X_AXIS, (slot - z) / R);
      m.quaternion.copy(trayTurn).multiply(NUMBER_UP);
      shown.add(b.n);
    });
    for (const [n, m] of this.ballMeshes) m.visible = shown.has(n);

    // The cue: tip just behind the cue ball, pointing along the aim, butt raised.
    if (s.cue) {
      const { at, angle, pull, spin } = s.cue;
      const back = new THREE.Vector3(-Math.cos(angle) * Math.cos(CUE_LIFT), Math.sin(CUE_LIFT), -Math.sin(angle) * Math.cos(CUE_LIFT));
      const start = R + 1.2 + pull;
      // spin moves where the tip meets the ball: sideways and up or down
      const side = new THREE.Vector3(-Math.sin(angle), 0, Math.cos(angle)).multiplyScalar(spin.x * R * 0.55);
      this.cue.position.set(at.x, R + spin.y * R * 0.5, at.y).addScaledVector(back, start).add(side);
      this.cue.quaternion.setFromUnitVectors(new THREE.Vector3(1, 0, 0), back);
      this.cue.visible = true;
    } else this.cue.visible = false;

    // Aiming aids
    const g = s.guide;
    this.aimLine.visible = this.objLine.visible = this.cueLine.visible = this.ghost.visible = false;
    if (g) {
      const dx = Math.cos(g.angle), dy = Math.sin(g.angle);
      this.place(this.aimLine, { x: g.from.x + dx * R, y: g.from.y + dy * R }, { x: g.contact.x - dx * R, y: g.contact.y - dy * R }, 0.38);
      this.ghost.visible = true;
      this.ghost.position.set(g.contact.x, R, g.contact.y);
      this.ghostMat.uniforms.uColor.value.set(g.legal ? "#ffffff" : "#ff6b81");
      this.ghostX.visible = !g.legal;
      if (g.legal && g.target) {
        const nx = g.target.p.x - g.contact.x, ny = g.target.p.y - g.contact.y;
        const nl = Math.hypot(nx, ny) || 1;
        const ux = nx / nl, uy = ny / nl;
        const cut = Math.max(0, dx * ux + dy * uy);
        const objLen = (g.long ? 44 : 16) * (0.35 + 0.65 * cut);
        this.place(this.objLine, { x: g.target.p.x + ux * R, y: g.target.p.y + uy * R }, { x: g.target.p.x + ux * (R + objLen), y: g.target.p.y + uy * (R + objLen) }, 0.38);
        let tx = dx - ux * cut, ty = dy - uy * cut;
        const tl = Math.hypot(tx, ty);
        if (tl > 0.05) {
          tx /= tl; ty /= tl;
          const len = (g.long ? 26 : 10) * Math.min(1, tl * 1.3);
          this.place(this.cueLine, { x: g.contact.x + tx * R, y: g.contact.y + ty * R }, { x: g.contact.x + tx * (R + len), y: g.contact.y + ty * (R + len) }, 0.38);
        }
      } else if (g.legal && g.long) {
        // off the cushion: the first bounce
        let rx = dx, ry = dy;
        if (g.contact.x <= R + 0.01 || g.contact.x >= W - R - 0.01) rx = -rx;
        if (g.contact.y <= R + 0.01 || g.contact.y >= H - R - 0.01) ry = -ry;
        this.place(this.cueLine, { x: g.contact.x + rx * R, y: g.contact.y + ry * R }, { x: g.contact.x + rx * 30, y: g.contact.y + ry * 30 }, 0.38);
      }
    }
    this.kitchen.visible = s.kitchen;
    for (let i = 0; i < this.rings.length; i++) {
      const ring = this.rings[i];
      ring.visible = !!s.pocketCall;
      if (!s.pocketCall) continue;
      const on = s.pocketCall.called === i;
      const mat = ring.material as THREE.MeshBasicMaterial;
      mat.opacity = on ? 1 : 0.42;
      ring.scale.setScalar(on ? 1 + Math.sin(s.time * 5) * 0.05 : 1);
    }
    this.hand.visible = !!s.hand;
    if (s.hand) {
      this.hand.position.set(s.hand.at.x, 0.4, s.hand.at.y);
      this.hand.rotation.y = -s.time * 0.8;
      this.handMat.color.set(s.hand.ok ? "#ffffff" : "#ff6b81");
    }
    this.renderer.render(this.scene, this.camera);
  }

  /** Lay a strip flat on the cloth from a to b. */
  private place(m: THREE.Mesh, a: Vec, b: Vec, width: number): void {
    const dx = b.x - a.x, dy = b.y - a.y;
    const len = Math.hypot(dx, dy);
    if (len < 0.05) return;
    m.visible = true;
    m.position.set((a.x + b.x) / 2, 0.09, (a.y + b.y) / 2);
    m.rotation.set(0, -Math.atan2(dy, dx), 0);
    m.scale.set(len, 1, width);
  }
}
