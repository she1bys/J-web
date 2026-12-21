import * as THREE from "three";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/examples/jsm/libs/meshopt_decoder.module.js";
import { SMAAPass } from "three/examples/jsm/postprocessing/SMAAPass.js";
import type { Ball } from "../../core/physics";
import { CUP_DEPTH, CUP_TOP, HOLE_R, THROAT_R, dropStep, startDrop, type Fall } from "./pocketDrop";
import { Ribbon, circle } from "./ribbon";
import { lightBeam } from "./lightBeam";
import { LAMPS, buildLamps } from "./lamps";
import { TRAY_Y, buildReturnRail, railAt, rolled, slotAt } from "./returnRail";
import { PlayerCamera, playerFov, type CameraMode, type CameraShot } from "./camera";
import { Effects } from "./effects";
import { Racking } from "./racking";
import { refine } from "./refine";
import { TvCamera } from "./tvCamera";
import { Streaks } from "./streaks";
import { AimFlow } from "./aimFlow";
import { CUSHIONS, DIAMONDS, FOOT, H, HEAD_X, POCKETS, R, W, type Vec } from "../../core/table";
import { CLUB_ROOM, CUSH, RAIL, colorOf, toTable, type BallArt, type Guide, type Room, type View } from "../render";
import { CUE_LENGTH, buildCue, ballGeometry, ballMaterial, carpetTexture, clothWeave, floorTexture, cutPockets, feltTexture, orientBall, paintCue, woodGrain, type CueLook } from "./models";
import { FrameGate } from "./frameGate";

/**
 * The table in 3D, seen from straight above like a phone pool game: a wooden frame with real
 * depth, cushions you can see the height of, pockets you can look down into, glossy balls that
 * roll, a round cue lifted over the rail, and their shadows from the lamp.
 *
 * World axes: X along the table (table x), Z down the screen (table y), Y up. Centimetres.
 * The camera looks straight down, so the plane through the balls' centres is drawn at exactly
 * the scale and place the 2D view (render.ts) gives: taps and the HUD line up with it as before.
 */

/** How high a ball in hand is held off the cloth (cm). */
const LIFT = 2.5;
/** How long the camera takes to glide from the menu's circling view down over the table. */
const FLIGHT_MS = 1300;

export interface Cloth { cloth: string; dark: string }

export interface Scene3DState {
  balls: Ball[];
  arts: Map<number, BallArt>;
  drops: { ball: Ball; pocket: Vec; t: number }[];
  /** Potted balls in the return rail, oldest first; t is the time since each went in (s). */
  tray: { n: number; t: number }[];
  /** The ball in the player's (or the computer's) hand just now: lifted off the cloth. */
  held?: number | null;
  /** `pull` below 0: the tip past where the ball was (the follow-through); `alpha`: fading out. */
  cue: { at: Vec; angle: number; pull: number; spin: { x: number; y: number }; alpha?: number } | null;
  guide: Guide | null;
  kitchen: boolean;
  /** The pockets to call the black into; `sure` once the pocket has been picked (not just guessed from the aim). */
  /** Pockets lit for a call; `only`: just the called one shows. */
  pocketCall: { called: number | null; sure: boolean; only?: boolean } | null;
  hand: { at: Vec; ok: boolean } | null;
  /** A replay: the path each ball has rolled. */
  trails: { n: number; points: Vec[] }[] | null;
  /** Position drills: the ring the cue ball must stop in (`in`: it's there now). */
  target: { at: Vec; r: number; in: boolean } | null;
  time: number;
  /** For the player's-eye camera: what it should be doing (null: the view from above). */
  shot: CameraShot | null;
  /** A replay, shown as television would (tvCamera.ts): the shot, and the balls it pots into which pockets. */
  tv?: { at: Vec; angle: number; pots: ReadonlyMap<number, number> } | null;
}

/** How long a ball takes to drop out of sight in a pocket (s). */
export const DROP_TIME = 0.6;

const RAIL_TOP = 4.6; // the wood's top, above the cloth
const CUSHION_TOP = 3.7;
/**
 * The band round the table where the cushions and jaws can give (see cushionHit): from GIVE_IN
 * inside the cushion lines to GIVE_OUT outside them, round the cushions' noses. The
 * table model is split finely there (refine.ts), and nothing outside it moves.
 */
const GIVE_IN = 2, GIVE_OUT = CUSH + 1;
/** The rubber's top half (the model's cushion noses stand 2.5 to 4.7 cm off the cloth): what shows from above. */
const GIVE_LO = 2.2, GIVE_HI = 5.1;
const inGiveBand = (lo: THREE.Vector3, hi: THREE.Vector3): boolean =>
  hi.y > GIVE_LO && lo.y < GIVE_HI
  && hi.x > -GIVE_OUT && lo.x < W + GIVE_OUT && hi.z > -GIVE_OUT && lo.z < H + GIVE_OUT
  && !(lo.x > GIVE_IN && hi.x < W - GIVE_IN && lo.z > GIVE_IN && hi.z < H - GIVE_IN);
const APRON = 14; // the frame's depth below the cloth
const FLOOR = -78;
const CUE_LIFT = (5.5 * Math.PI) / 180; // the butt rises over the rail

const pocketCircles = POCKETS.map(pk => ({
  x: pk.corner ? pk.x - Math.sign(pk.x - W / 2) * 1.1 : pk.x,
  y: pk.corner ? pk.y - Math.sign(pk.y - H / 2) * 1.1 : pk.y + Math.sign(pk.y) * 0.6,
  r: pk.corner ? 5.6 : 4.8,
}));

const TAU = Math.PI * 2;

/*
 * The table model: "Pool Table Traditional" by fizyman (Sketchfab, CC BY 4.0), trimmed to the
 * table in public/models/pool-table.glb (README, Credits). Measured from a top-down render of it
 * (metres, glTF axes: x across, y up, z along): the cushion noses run x −0.566 … 0.567 and
 * z −1.122 … 1.127 and the cloth is at y 0.7605. It is an 8-foot table, and so is the game's
 * (core/table.ts), so it is used at its own size: its cushion noses and jaws lie on the game's
 * cushion lines, and its holes (about 10.5 cm across) on the game's pockets. Its pocket nets are
 * cut out of the file (README): each pocket is a dark cup instead (pocketCups).
 */
const MODEL = { x0: -0.566, x1: 0.567, z0: -1.122, z1: 1.127, cloth: 0.7605 };
const MODEL_ALONG = W / ((MODEL.z1 - MODEL.z0) * 100);
const MODEL_ACROSS = H / ((MODEL.x1 - MODEL.x0) * 100);
/** The middle of each of the model's holes (table cm): the game's pockets (checked against a render). */
const HOLES: Vec[] = POCKETS.map(pk => ({ x: pk.x, y: pk.y }));

let shadowGeo: THREE.PlaneGeometry | null = null;
const shadowGeometry = (): THREE.PlaneGeometry => (shadowGeo ??= new THREE.PlaneGeometry(R * 3, R * 3).rotateX(-Math.PI / 2));
let shadowTex: THREE.Texture | null = null;
/**
 * Where the balls' shadows on the cloth come from (world, cm) and how much of the light each
 * one is: the two lamps hanging over the table, and the low warm lights at either side.
 */
const SHADOW_LAMPS = [
  ...LAMPS.map(l => ({ x: l.x, y: l.y, z: l.z, share: 0.42 })),
];

/** A ball's shadow: dark under the ball, fading out just beyond its edge. One material per ball (its own fade). */
function shadowMaterial(): THREE.MeshBasicMaterial {
  if (!shadowTex) {
    const c = document.createElement("canvas");
    c.width = c.height = 128;
    const g = c.getContext("2d")!;
    const grad = g.createRadialGradient(64, 64, 0, 64, 64, 64);
    // the ball covers the middle two thirds; past its edge the shadow fades out
    grad.addColorStop(0, "rgba(0,0,0,0.85)");
    grad.addColorStop(0.55, "rgba(0,0,0,0.75)");
    grad.addColorStop(0.72, "rgba(0,0,0,0.35)");
    grad.addColorStop(1, "rgba(0,0,0,0)");
    g.fillStyle = grad;
    g.fillRect(0, 0, 128, 128);
    shadowTex = new THREE.CanvasTexture(c);
  }
  return new THREE.MeshBasicMaterial({ map: shadowTex, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
}


/**
 * Under each of the model's pocket holes, a dark cup: black at the bottom, a deep brown at the lip,
 * lit by nothing, so from above the pocket reads as a deep round hole. Wider than the hole, its
 * lip hides under the rails.
 */
function pocketCups(): THREE.Group {
  const g = new THREE.Group();
  // a funnel: as wide as the hole at the top, narrowing to a throat a little wider than a ball
  // (as the falling balls find it, pocketDrop.ts), dark leather at the lip falling to black
  const wall = new THREE.CylinderGeometry(HOLE_R + 0.05, THROAT_R, CUP_DEPTH, 48, 6, true);
  const pos = wall.getAttribute("position");
  const col = new Float32Array(pos.count * 3);
  const lip = new THREE.Color("#3a2618"), deep = new THREE.Color("#000000"), c = new THREE.Color();
  for (let i = 0; i < pos.count; i++) {
    const k = (pos.getY(i) + CUP_DEPTH / 2) / CUP_DEPTH; // 0 bottom … 1 lip
    c.copy(deep).lerp(lip, k * k);
    col.set([c.r, c.g, c.b], i * 3);
  }
  wall.setAttribute("color", new THREE.BufferAttribute(col, 3));
  const wallMat = new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide });
  const floor = new THREE.CircleGeometry(THROAT_R + 0.05, 40).rotateX(-Math.PI / 2);
  const floorMat = new THREE.MeshBasicMaterial({ color: "#000000" });
  for (const p of HOLES) {
    const w = new THREE.Mesh(wall, wallMat);
    w.position.set(p.x, CUP_TOP - CUP_DEPTH / 2, p.y);
    const f = new THREE.Mesh(floor, floorMat);
    f.position.set(p.x, CUP_TOP - CUP_DEPTH, p.y);
    g.add(w, f);
  }
  return g;
}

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

/** A ball's "going down a pocket" switch (see ballMaterial). */
const sinkOf = (m: THREE.Mesh): { value: number } => (m.material as THREE.Material).userData.sink as { value: number };
/** The hole that ball is going down: x, z and radius (see ballMaterial). */
const holeOf = (m: THREE.Mesh): { value: THREE.Vector3 } => (m.material as THREE.Material).userData.hole as { value: THREE.Vector3 };

const rollAxis = new THREE.Vector3();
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
  /** The balls going down a pocket, by number. */
  private readonly falling = new Map<number, Fall>();
  /** A soft dark shadow under each ball on the cloth, a little to the bottom right (away from the light). */
  private readonly ballShadows = new Map<number, THREE.Mesh>();
  private readonly cue: THREE.Group;
  /** How solid the cue is drawn: half see-through while it lies over a ball. */
  private cueAlpha = 1;
  /** The cue fading away after the follow-through. */
  private cueFade = 1;
  /** The soft beams of warm light falling on the table from each side (seen from a player's eye). */
  private readonly beams = new THREE.Group();
  private readonly aids = new THREE.Group();
  /** The aiming aids: thin white lines with a black outline (ribbon.ts). */
  private readonly aimLine = new Ribbon();
  private readonly objLine = new Ribbon();
  /** Replay trails, one per ball, made as they're needed. */
  private readonly trailLines: Ribbon[] = [];
  private readonly cueLine = new Ribbon();
  private readonly ghostRing = new Ribbon(0.16);
  /** Light running down the aiming line to the ghost ball (aimFlow.ts). */
  private readonly aimFlow = new AimFlow();
  private readonly ghostX: THREE.Group;
  private readonly kitchen: THREE.Mesh;
  private readonly rings: THREE.Mesh[] = [];
  private readonly hand: THREE.Group;
  private readonly target: THREE.Group;
  private readonly targetMat = new THREE.MeshBasicMaterial({ color: "#ffd36b", transparent: true, opacity: 0.85, depthWrite: false, toneMapped: false });
  private readonly targetFill = new THREE.MeshBasicMaterial({ color: "#ffd36b", transparent: true, opacity: 0.12, depthWrite: false, toneMapped: false });
  private readonly handMat = new THREE.MeshBasicMaterial({ color: "#ffffff" });
  private view: View | null = null;
  private size = { w: 1, h: 1 };
  /** Which camera: straight down over the table, or a player's eye behind the cue ball. */
  cameraMode: CameraMode = "top";
  /** Balls held up off the cloth, or falling back onto it: height (cm) and speed up (cm/s). */
  private readonly lifts = new Map<number, { y: number; v: number }>();
  /**
   * Cushions giving under a ball, and pockets' jaws shuddering on a rattle: moved in the table
   * model's vertex shader, up to four at once (`at`: the contact; `out`: away from the table).
   */
  private readonly dents: { at: Vec; out: Vec; t0: number; amp: number; shudder: boolean }[] = [];
  /** The table model's meshes, each with its own geometry and the finely split one (see loadModel). */
  private readonly give: { mesh: THREE.Mesh; plain: THREE.BufferGeometry; fine: THREE.BufferGeometry }[] = [];
  // (uDentK: how far each is pushed back now, cm, and its reach along the cushion)
  private readonly dentAt = { value: Array.from({ length: 4 }, () => new THREE.Vector4()) };
  private readonly dentK = { value: Array.from({ length: 4 }, () => new THREE.Vector4()) };
  /** The chalk off the tip and the flash of a hard first contact. */
  private readonly effects = new Effects();
  /** A new rack: the balls rolling in, in their triangle. */
  private readonly racking = new Racking();
  /** Reduced motion: markers on the cloth hold still, and the player's camera cuts rather than glides. */
  get calm(): boolean { return this.playerCam.cut; }
  set calm(on: boolean) { this.playerCam.cut = on; this.gate.invalidate(); }
  private readonly playerCam = new PlayerCamera();
  /** Whether the camera is the view from above right now (it is whenever there's no shot to follow). */
  private onTop = true;
  /** Where the table stands (`setRoom`), and the lights and carpet it colours. */
  private room: Room = CLUB_ROOM;
  private hemi!: THREE.HemisphereLight;
  private keyLight!: THREE.DirectionalLight;
  private poolLight!: THREE.SpotLight;
  private readonly sideLamps: THREE.SpotLight[] = [];
  private carpet!: THREE.Texture;
  private lastFrame = 0;
  /** Draws a frame only when the picture would change (see frameGate.ts). */
  readonly gate = new FrameGate();
  private readonly raycaster = new THREE.Raycaster();
  /**
   * SMAA antialiasing over the finished picture: the scene is drawn as before (tone mapped, in
   * sRGB, with the browser's own multisampling), copied into a texture, and SMAA smooths what
   * jagged edges are left (ball outlines, the aiming lines, highlights) back onto the screen. It
   * works on the picture as you see it, where its edge detection is meant to run, so dark edges
   * like the black ball on the cloth are caught too.
   */
  private readonly smaa = new SMAAPass();
  private frameTex: THREE.FramebufferTexture | null = null;
  /** The drawn table until the model arrives (and if it can't load). */
  private readonly builtTable = new THREE.Group();
  private model: THREE.Object3D | null = null;
  private readonly floorMesh: THREE.Mesh;
  /** The scene's shaders: not asked for yet (false), being made (null), ready (true). */
  private compiled: boolean | null = false;
  /** The model's cloth colour and the lamp, shared with its shader. */
  private readonly modelCloth = { value: new THREE.Color("#0d7468") };
  /** The balls on the table for the cloth's shadows: centre (world) and radius; radius 0 for none. */
  private readonly ballSpheres = { value: Array.from({ length: 16 }, () => new THREE.Vector4(0, -1000, 0, 0)) };

  constructor() {
    const r = new THREE.WebGLRenderer({ antialias: true, powerPreference: "high-performance" });
    r.outputColorSpace = THREE.SRGBColorSpace;
    r.toneMapping = THREE.ACESFilmicToneMapping;
    r.toneMappingExposure = 1.05;
    r.shadowMap.enabled = true;
    r.shadowMap.type = THREE.PCFShadowMap;
    this.renderer = r;
    const pmrem = new THREE.PMREMGenerator(r);
    this.scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    this.scene.environmentIntensity = 0.28;
    this.scene.background = new THREE.Color("#0b1233");

    this.lights();
    this.floorMesh = this.buildTable();
    this.loadModel();
    this.cue = buildCue({ shaft: "#e9d3a8", butt: "#1b1b1b", band: "#ffffff" });
    for (const m of Object.values(this.cue.userData.materials as Record<string, THREE.Material>)) m.transparent = true;
    this.scene.add(this.cue);
    this.scene.add(this.effects.group);
    this.scene.add(this.racking.group);
    this.scene.add(this.streaks.group);

    // ————— Aiming aids, as objects on the cloth —————
    this.aids.add(this.aimLine.group, this.objLine.group, this.cueLine.group, this.ghostRing.group, this.aimFlow.group);
    // A red cross in the ghost ball when the shot would hit the wrong ball first.
    this.ghostX = new THREE.Group();
    const barMat = new THREE.MeshBasicMaterial({ color: "#ff4d63", toneMapped: false });
    const edgeMat = new THREE.MeshBasicMaterial({ color: "#000000" });
    for (const a of [Math.PI / 4, -Math.PI / 4]) {
      const edge = new THREE.Mesh(new THREE.BoxGeometry(R * 1.5 + 0.5, 0.2, 1.15), edgeMat);
      edge.rotation.y = a;
      const bar = new THREE.Mesh(new THREE.BoxGeometry(R * 1.5, 0.2, 0.65), barMat);
      bar.rotation.y = a;
      bar.position.y = 0.05;
      this.ghostX.add(edge, bar);
    }
    this.aids.add(this.ghostX);
    // The kitchen, lit faintly while the cue ball must go behind the line.
    const kg = new THREE.PlaneGeometry(HEAD_X, H);
    kg.rotateX(-Math.PI / 2);
    this.kitchen = new THREE.Mesh(kg, new THREE.MeshBasicMaterial({ color: "#ffffff", transparent: true, opacity: 0.08, depthWrite: false }));
    this.kitchen.position.set(HEAD_X / 2, 0.11, H / 2);
    // and the head string, the line it must stay behind
    const lg = new THREE.PlaneGeometry(0.55, H);
    lg.rotateX(-Math.PI / 2);
    const headLine = new THREE.Mesh(lg, new THREE.MeshBasicMaterial({ color: "#ffffff", transparent: true, opacity: 0.6, depthWrite: false, toneMapped: false }));
    headLine.position.set(HEAD_X / 2, 0.02, 0);
    this.kitchen.add(headLine);
    // after the table (parts of the model are drawn with the see-through things)
    this.kitchen.renderOrder = 3;
    headLine.renderOrder = 3;
    this.aids.add(this.kitchen);
    // Rings over the pockets, for calling the black.
    for (const pk of pocketCircles) {
      const ring = new THREE.Mesh(new THREE.TorusGeometry(pk.r + 3.2, 0.6, 10, 56), new THREE.MeshBasicMaterial({ color: "#ffffff", transparent: true, toneMapped: false }));
      ring.rotation.x = Math.PI / 2;
      ring.position.set(pk.x, RAIL_TOP + 1.2, pk.y);
      this.rings.push(ring);
      this.aids.add(ring);
    }
    // Position drills: a gold ring on the cloth (made 1 cm across, and scaled), faintly filled.
    this.target = new THREE.Group();
    const tRing = new THREE.Mesh(new THREE.RingGeometry(0.88, 1, 64), this.targetMat);
    const tFill = new THREE.Mesh(new THREE.CircleGeometry(0.88, 64), this.targetFill);
    const tDot = new THREE.Mesh(new THREE.CircleGeometry(0.06, 24), this.targetMat);
    for (const m of [tRing, tFill, tDot]) { m.rotation.x = -Math.PI / 2; m.renderOrder = 3; this.target.add(m); }
    this.target.visible = false;
    this.aids.add(this.target);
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
    this.hemi = new THREE.HemisphereLight("#d8c9a8", "#120d06", 0.26);
    this.scene.add(this.hemi);
    // The lamp over the table: the shadows come from it.
    // a warm, yellow lamp, softer than daylight
    const key = new THREE.DirectionalLight("#ffd793", 1.8);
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
    this.keyLight = key;
    // A soft pool of light on the table, falling away into the room.
    const pool = new THREE.SpotLight("#ffcc6e", 1.35, 0, 0.62, 0.85, 0);
    pool.position.set(W / 2, 330, H / 2);
    pool.target.position.set(W / 2, 0, H / 2);
    this.scene.add(pool, pool.target);
    this.poolLight = pool;
    // Warm light slanting in from both long sides, as from low lamps or a window in the evening:
    // it catches the near rail, rakes across the cloth and fades before the far side. Gentle,
    // so the table stays lit by its lamp.
    const sides: [Vec, Vec][] = [
      [{ x: W * 0.28, y: -190 }, { x: W * 0.42, y: H * 0.62 }],
      [{ x: W * 0.72, y: H + 190 }, { x: W * 0.58, y: H * 0.38 }],
    ];
    for (const [from, to] of sides) {
      // real falloff with distance (decay 2): strongest on the near rail, fading across the cloth
      const lamp = new THREE.SpotLight("#ffb24e", 70000, 0, 0.55, 1, 2);
      lamp.position.set(from.x, 165, from.y);
      lamp.target.position.set(to.x, 0, to.y);
      // soft shadows, longer than the lamp's, falling away from each side as they would
      lamp.castShadow = true;
      lamp.shadow.mapSize.set(1024, 1024);
      lamp.shadow.radius = 7;
      lamp.shadow.blurSamples = 16;
      lamp.shadow.bias = -0.0006;
      lamp.shadow.normalBias = 0.03;
      lamp.shadow.camera.near = 80;
      lamp.shadow.camera.far = 600;
      this.scene.add(lamp, lamp.target);
      this.sideLamps.push(lamp);
    }
    // and the light itself, seen in the air from a player's eye: soft, wide shafts, parallel
    // like light through a tall window, slanting down from each side in the same direction as
    // that side's light, with slowly drifting dust in them; no visible source
    sides.forEach(([from, to], i) => {
      const dir = new THREE.Vector3(to.x - from.x, -165, to.y - from.y).normalize();
      const spots = i === 0 ? [[W * 0.2, 26], [W * 0.38, 18], [W * 0.52, 30]] : [[W * 0.5, 24], [W * 0.66, 32], [W * 0.82, 20]];
      for (const [x, w] of spots) {
        const land = new THREE.Vector3(x, -20, i === 0 ? H * 0.55 : H * 0.45);
        this.beams.add(lightBeam(land.clone().addScaledVector(dir, -460), land, w));
      }
    });
    // and the lamps over the table: their light only. The shades themselves (and their cones in the
    // air) are never drawn, as hanging that low they'd come between any camera and the table.
    const lamps = buildLamps();
    this.scene.add(...lamps.lights);
    this.beams.visible = false;
    this.scene.add(this.beams);
  }

  private buildTable(): THREE.Mesh {
    const table = this.builtTable;
    table.name = "table";

    // The bed: the cloth under the balls, with holes where the pockets are.
    const felt = feltTexture().clone();
    felt.needsUpdate = true;
    felt.repeat.set(8, 4);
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

    // The return rail (three/returnRail.ts), on its own so it stays when the model table loads.
    this.scene.add(buildReturnRail());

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
    this.carpet = carpet;
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(3000, 3000).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: "#2f3352", map: carpet, roughness: 1 }));
    floor.position.set(W / 2, FLOOR, H / 2);
    floor.receiveShadow = true;
    this.scene.add(floor);
    return floor;
  }

  // ————— The model table —————

  private loadModel(): void {
    const loader = new GLTFLoader();
    loader.setMeshoptDecoder(MeshoptDecoder);
    loader.loadAsync(new URL("models/pool-table.glb", document.baseURI).href).then(gltf => {
      const m = gltf.scene;
      // glTF z (along) → table x, glTF x (across) → table y; centimetres; cloth at y 0
      m.rotation.y = Math.PI / 2;
      m.scale.set(100 * MODEL_ACROSS, 100 * (MODEL_ALONG + MODEL_ACROSS) / 2, 100 * MODEL_ALONG);
      m.updateMatrix();
      const centre = new THREE.Vector3((MODEL.x0 + MODEL.x1) / 2, MODEL.cloth, (MODEL.z0 + MODEL.z1) / 2).applyMatrix4(m.matrix);
      m.position.set(W / 2 - centre.x, -centre.y, H / 2 - centre.z);
      m.updateMatrixWorld(true);
      const done = new Map<THREE.Material, THREE.Material>();
      const dress = (mat: THREE.Material) => {
        let d = done.get(mat);
        if (!d) { d = this.dressModel(mat as THREE.MeshStandardMaterial); done.set(mat, d); }
        return d;
      };
      const aniso = this.renderer.capabilities.getMaxAnisotropy();
      m.traverse(o => {
        const mesh = o as THREE.Mesh;
        if (!mesh.isMesh) return;
        // sharp at a slant, as the player's eye sees the rails and the cloth
        for (const mt of Array.isArray(mesh.material) ? mesh.material : [mesh.material]) {
          const sm = mt as THREE.MeshStandardMaterial;
          for (const t of [sm.map, sm.normalMap, sm.roughnessMap, sm.metalnessMap, sm.aoMap]) if (t) { t.anisotropy = aniso; t.needsUpdate = true; }
        }
        mesh.castShadow = true;
        mesh.receiveShadow = true;
        // the cushions and jaws split finely, so they can give under a ball: worked out once the
        // table is showing, and drawn only while a cushion is giving (it is ten times the vertices)
        const plain = mesh.geometry, at = mesh.matrixWorld.clone();
        window.setTimeout(() => this.give.push({ mesh, plain, fine: refine(plain, at, inGiveBand, 3) }), 400);
        mesh.material = Array.isArray(mesh.material) ? mesh.material.map(dress) : dress(mesh.material);
      });
      // its shaders made ready off the page's thread first (where the browser can), so the table
      // swapping in doesn't hold up a frame
      return this.renderer.compileAsync(m, this.camera, this.scene).catch(() => undefined).then(() => m);
    }).then(m => {
      this.scene.add(m);
      this.scene.add(pocketCups());
      this.model = m;
      this.gate.invalidate();
      this.builtTable.visible = false;
      for (const b of this.ballMeshes.values()) b.castShadow = false;
      // the floor under its feet
      const feet = new THREE.Box3().setFromObject(m).min.y;
      this.floorMesh.position.y = feet - 0.2;
    }).catch(e => console.warn("table model failed to load; keeping the drawn table", e));
  }

  /**
   * The model's one material, finished for the game: the cloth takes the chosen colour (the
   * felt's own light and dark kept), the lamp's pool of light falls on it, and the wood around
   * it darkens a little towards the edges as well.
   */
  private dressModel(src: THREE.MeshStandardMaterial): THREE.MeshStandardMaterial {
    // matte, oiled wood: no lacquer shine, just a soft sheen
    const mat = src;
    mat.envMapIntensity = 0.22;
    const cloth = this.modelCloth;
    const grain = woodGrain().clone();
    grain.colorSpace = THREE.NoColorSpace;
    grain.needsUpdate = true;
    mat.onBeforeCompile = shader => {
      shader.uniforms.uCloth = cloth;
      shader.uniforms.uWeave = { value: clothWeave() };
      shader.uniforms.uGrain = { value: grain };
      shader.vertexShader = shader.vertexShader
        .replace("#include <common>", "#include <common>\nvarying vec3 vWorld;\nvarying vec3 vWN;")
        .replace("#include <worldpos_vertex>", "#include <worldpos_vertex>\nvWorld = (modelMatrix * vec4(transformed, 1.0)).xyz;\nvWN = normalize(mat3(modelMatrix) * objectNormal);");
      shader.uniforms.uHoles = { value: HOLES.map(p => new THREE.Vector2(p.x, p.y)) };
      // a cushion's nose pushed back where a ball meets it, and a pocket's jaws shaking: only the
      // rubber and leather between the cloth and the cushion's top move, never the wood behind
      shader.uniforms.uDentAt = this.dentAt;
      shader.uniforms.uDentK = this.dentK;
      shader.vertexShader = shader.vertexShader
        .replace("#include <common>", `#include <common>\nuniform vec4 uDentAt[4];\nuniform vec4 uDentK[4];\n#define GIVE_LO ${GIVE_LO.toFixed(2)}\n#define GIVE_HI ${GIVE_HI.toFixed(2)}`)
        .replace("#include <begin_vertex>", `#include <begin_vertex>
        {
          vec3 wq = (modelMatrix * vec4(transformed, 1.0)).xyz;
          // (nothing outside the band refine() split finely, so nothing cracks: see GIVE_BAND)
          float hm = smoothstep(GIVE_LO, GIVE_LO + 0.7, wq.y) * (1.0 - smoothstep(GIVE_HI - 0.3, GIVE_HI, wq.y));
          hm *= step(${(-GIVE_OUT).toFixed(1)}, wq.x) * step(wq.x, ${(W + GIVE_OUT).toFixed(1)}) * step(${(-GIVE_OUT).toFixed(1)}, wq.z) * step(wq.z, ${(H + GIVE_OUT).toFixed(1)});
          hm *= 1.0 - step(${GIVE_IN.toFixed(1)}, wq.x) * step(wq.x, ${(W - GIVE_IN).toFixed(1)}) * step(${GIVE_IN.toFixed(1)}, wq.z) * step(wq.z, ${(H - GIVE_IN).toFixed(1)});
          vec2 dw = vec2(0.0);
          for (int i = 0; i < 4; i++) {
            vec4 u = uDentAt[i];
            vec4 k = uDentK[i];
            if (k.x == 0.0) continue;
            vec2 rel = wq.xz - u.xy;
            float depth = dot(rel, u.zw);
            vec2 lat = rel - depth * u.zw;
            dw += u.zw * k.x * exp(-dot(lat, lat) / (k.y * k.y)) * clamp(1.0 - depth / ${GIVE_OUT.toFixed(1)}, 0.0, 1.0) * step(-1.5, depth);
          }
          if (hm > 0.0) transformed += inverse(mat3(modelMatrix)) * vec3(dw.x * hm, 0.0, dw.y * hm);
        }`);
      shader.uniforms.uBalls = this.ballSpheres;
      shader.uniforms.uLamps = { value: SHADOW_LAMPS.map(l => new THREE.Vector4(l.x, l.y, l.z, l.share)) };
      shader.fragmentShader = shader.fragmentShader
        .replace("#include <common>", `#include <common>
          varying vec3 vWorld;
          varying vec3 vWN;
          #define vPlan vWorld.xz
          uniform vec3 uCloth;
          uniform sampler2D uWeave;
          uniform sampler2D uGrain;
          uniform vec2 uHoles[6];
          uniform vec4 uBalls[16];
          uniform vec4 uLamps[2];
          float gFelt = 0.0;
          float gHole = 0.0;
          vec3 gBump = vec3(0.0);`)
        .replace(
          "#include <map_fragment>",
          `#include <map_fragment>
          {
            vec3 c = diffuseColor.rgb;
            // the felt is the green in the texture (wood and leather are not), decided firmly so
            // the texture's compression blocks don't show; the bed inside the cushions is all cloth
            float felt = smoothstep(0.006, 0.022, c.g - max(c.r, c.b));
            if (abs(vWorld.y) < 0.4 && vPlan.x > -0.5 && vPlan.x < ${(W + 0.5).toFixed(2)} && vPlan.y > -0.5 && vPlan.y < ${(H + 0.5).toFixed(2)}) felt = 1.0;
            gFelt = felt;
            // the cloth: an even dye with the woven texture over it (the model's own felt is low
            // resolution and blotchy, so none of it is kept), sampled twice at different sizes and
            // angles so it never repeats
            // (on the steep faces of the cushions' noses and ends, the weave is laid on from the side,
            // so it doesn't smear into streaks)
            vec3 an = abs(normalize(vWN));
            vec2 pl = an.y > 0.55 ? vPlan : (an.x > an.z ? vWorld.zy : vWorld.xy);
            mat2 rot = mat2(0.8, -0.6, 0.6, 0.8);
            vec2 uv1 = pl / 22.0;
            vec2 uv2 = rot * pl / 31.0 + 0.37;
            float w1 = texture2D(uWeave, uv1).r;
            float w2 = texture2D(uWeave, uv2).r;
            float weave = 1.0 + (w1 + w2 - 1.0) * 1.6;
            // the threads' relief: the slope of the weave across the cloth (one texel each way; the
            // texture's own blur far off flattens it there, so it never shimmers)
            const float TX = 1.0 / 512.0;
            vec2 s1 = vec2(texture2D(uWeave, uv1 + vec2(TX, 0.0)).r - w1, texture2D(uWeave, uv1 + vec2(0.0, TX)).r - w1) / (TX * 22.0);
            vec2 s2 = (vec2(texture2D(uWeave, uv2 + vec2(TX, 0.0)).r - w2, texture2D(uWeave, uv2 + vec2(0.0, TX)).r - w2) / (TX * 31.0)) * rot;
            vec2 gp = (s1 + s2) * 0.5;
            gBump = an.y > 0.55 ? vec3(gp.x, 0.0, gp.y) : (an.x > an.z ? vec3(0.0, gp.y, gp.x) : vec3(gp.x, gp.y, 0.0));
            vec3 dyed = uCloth * 0.52 * weave;
            // The wood: the model's texture is soft close up, so a fine grain runs along each
            // board (along the table on the long rails, across it on the short ones, and the
            // same down the sides), in two sizes so it doesn't repeat; then warmed towards a deep,
            // rich walnut with a little more contrast.
            vec2 out2 = max(vec2(0.0), max(-vPlan, vPlan - vec2(${W.toFixed(2)}, ${H.toFixed(2)})));
            bool longRail = out2.y > out2.x;
            float along = longRail ? vPlan.x : vPlan.y;
            float across = (longRail ? vPlan.y : vPlan.x) + vWorld.y * 0.8;
            float g1 = texture2D(uGrain, vec2(along / 95.0, across / 23.0)).r;
            float g2 = texture2D(uGrain, vec2(along / 41.0 + 0.31, across / 9.0 + 0.17)).r;
            float grainK = 1.0 + (g1 - 0.5) * 1.5 + (g2 - 0.5) * 0.7;
            vec3 wood = pow(c, vec3(1.12)) * 1.12;
            vec3 warm = wood * vec3(0.96, 0.72, 0.52) * grainK;
            diffuseColor.rgb = mix(warm, dyed, felt);
            // two warm pools of light, one under each lamp, running together down the middle
            vec2 q = (vPlan - vec2(${(W / 2).toFixed(2)}, ${(H / 2).toFixed(2)})) / vec2(${(W * 0.66).toFixed(2)}, ${(H * 0.82).toFixed(2)});
            vec2 q1 = (vPlan - vec2(${(W * 0.3).toFixed(2)}, ${(H / 2).toFixed(2)})) / vec2(${(W * 0.42).toFixed(2)}, ${(H * 0.8).toFixed(2)});
            vec2 q2 = (vPlan - vec2(${(W * 0.7).toFixed(2)}, ${(H / 2).toFixed(2)})) / vec2(${(W * 0.42).toFixed(2)}, ${(H * 0.8).toFixed(2)});
            float lobes = max(1.0 - smoothstep(0.0, 1.0, length(q1)), 1.0 - smoothstep(0.0, 1.0, length(q2)));
            float pool = mix(mix(1.32, 0.42, smoothstep(0.05, 1.05, length(q))), mix(0.5, 1.36, lobes), 0.5);
            diffuseColor.rgb *= mix(mix(1.0, pool, 0.45), pool, felt);
            // The pockets: deep dark holes. The pocket liners, below the cloth and inside a hole,
            // are drawn solid and near black, a shade lighter at the rim so the hole has depth.
            // Any texel left from the nets' see-through strip (on the edge of a hole) goes dark too.
            float near = 1e5;
            for (int i = 0; i < 6; i++) near = min(near, distance(vPlan, uHoles[i]));
            bool liner = vWorld.y < -0.15 && vWorld.y > -30.0 && near < 10.0;
            if (liner || (diffuseColor.a < 0.97 && near < 14.0)) {
              // deep brown at the lip, black a few centimetres down, like the cups under them
              float k = clamp(1.0 + vWorld.y / 5.0, 0.0, 1.0);
              diffuseColor = vec4(mix(vec3(0.0), vec3(0.011, 0.0066, 0.0039), k * k), 1.0);
              gHole = 1.0;
            }
          }`,
        )
        // The balls' shadows on the cloth and cushions: a soft dark fade round where each ball
        // sits, darkest at the touch and dying away a ball's width out, leaning a touch away from
        // the lamps overhead. No hard edge or outline: just the ball keeping some light off.
        .replace("#include <opaque_fragment>", `{
          float shade = 1.0;
          if (gFelt > 0.5 && gHole < 0.5) {
            for (int i = 0; i < 16; i++) {
              vec4 s = uBalls[i];
              if (s.w <= 0.0) continue;
              vec3 d = vWorld - s.xyz;
              if (dot(d, d) > 400.0 * s.w * s.w) continue;
              // a little away from the nearer lamp, as its light comes in from above
              vec2 lamp = uLamps[0].xz;
              if (distance(s.xz, uLamps[1].xz) < distance(s.xz, lamp)) lamp = uLamps[1].xz;
              vec2 away = s.xz - lamp;
              vec2 lean = away * (0.22 * s.w / max(length(away), 40.0));
              vec3 c = s.xyz + vec3(lean.x, 0.0, lean.y);
              float r = max(0.0, length(vWorld - c) - s.w) / s.w;
              float fade = exp(-r * r * 1.15) * 0.55 + exp(-r * 6.0) * 0.18;
              shade *= 1.0 - fade;
            }
          }
          // felt's soft sheen: its fibres catch the light along the eye's grazing line
          if (gFelt > 0.5 && gHole < 0.5) {
            float graze = 1.0 - abs(dot(normal, normalize(vViewPosition)));
            outgoingLight += diffuseColor.rgb * pow(graze, 3.0) * 0.25;
          }
          outgoingLight *= shade;
        }
        #include <opaque_fragment>`)
        // the threads' relief: the felt's normal tipped along the weave's slope, so the lamp
        // catches the raised threads and the cloth reads as woven, not printed
        .replace("#include <normal_fragment_maps>", `#include <normal_fragment_maps>
        if (gFelt > 0.5 && gHole < 0.5) {
          vec3 nW = normalize(vWN);
          vec3 tilt = gBump - nW * dot(gBump, nW);
          vec3 bent = normalize(nW - tilt * 0.22);
          normal = normalize(normal + (mat3(viewMatrix) * bent - mat3(viewMatrix) * nW));
        }`)
        // satin wood rather than a mirror: from straight above the lamp's glare washed it out
        .replace("#include <roughnessmap_fragment>", "#include <roughnessmap_fragment>\nroughnessFactor = mix(mix(max(roughnessFactor, 0.78), 0.94, gFelt), 1.0, gHole);");
    };
    mat.customProgramCacheKey = () => "poolTableModelWood";
    mat.needsUpdate = true;
    return mat;
  }

  // ————— Setup —————

  setCloth(c: Cloth): void {
    this.gate.invalidate();
    this.modelCloth.value.set(c.cloth);
    for (const m of this.clothMats) m.color.set(c.cloth);
    for (const m of this.cushionMats) m.color.set(c.dark);
  }

  /** Stand the table in another room: its colours, carpet and lamps. */
  setRoom(room: Room): void {
    this.gate.invalidate();
    this.room = room;
    this.hemi.color.set(room.sky);
    this.hemi.groundColor.set(room.ground);
    this.keyLight.color.set(room.key);
    this.poolLight.color.set(room.pool);
    this.sideLamps.forEach((l, i) => l.color.set(room.side[i % 2]));
    const fm = this.floorMesh.material as THREE.MeshStandardMaterial;
    fm.color.set(room.floor);
    const p = room.pattern;
    const tex = p ? floorTexture(p.kind, p.base, p.line) : this.carpet;
    fm.map = tex;
    fm.emissiveMap = p ? tex : null;
    fm.emissive.set(p ? "#ffffff" : "#000000");
    fm.emissiveIntensity = p?.glow ?? 0;
    fm.needsUpdate = true;
    this.dressRoom();
  }

  setCue(look: CueLook): void {
    this.gate.invalidate();
    paintCue(this.cue, look);
  }

  /** Make a mesh for each ball (a new match). */
  setBalls(balls: Ball[]): void {
    this.gate.invalidate();
    for (const m of this.ballMeshes.values()) this.scene.remove(m);
    for (const m of this.ballShadows.values()) this.scene.remove(m);
    this.ballMeshes.clear();
    this.ballShadows.clear();
    for (const b of balls) {
      const sh = new THREE.Mesh(shadowGeometry(), shadowMaterial());
      sh.renderOrder = 1;
      this.ballShadows.set(b.n, sh);
      this.scene.add(sh);
      const m = new THREE.Mesh(ballGeometry(), ballMaterial(b.n));
      // (their shadows on the cloth are drawn by its shader, softer and truer than a shadow map's)
      m.castShadow = !this.model;
      m.receiveShadow = true;
      m.name = `ball${b.n}`;
      this.ballMeshes.set(b.n, m);
      this.scene.add(m);
    }
  }

  /** Size the picture and put the camera where the 2D view puts the table. */
  setView(v: View, width: number, height: number): void {
    this.gate.invalidate();
    this.view = v;
    this.size = { w: width, h: height };
    this.renderer.setPixelRatio(v.dpr);
    this.renderer.setSize(width, height, false);
    // the frame SMAA reads, at the drawing buffer's size
    const px = this.renderer.getDrawingBufferSize(new THREE.Vector2());
    if (!this.frameTex || this.frameTex.image.width !== px.x || this.frameTex.image.height !== px.y) {
      this.frameTex?.dispose();
      this.frameTex = new THREE.FramebufferTexture(px.x, px.y);
      // SMAA blends neighbouring pixels with bilinear reads
      this.frameTex.minFilter = this.frameTex.magFilter = THREE.LinearFilter;
      this.smaa.setSize(px.x, px.y);
    }
    if (this.onTop) this.topCamera();
    else this.playerLens();
  }

  /** Straight down over the table, lined up exactly with the 2D view's screen mapping. */
  private topCamera(): void {
    const v = this.view;
    if (!v) return;
    const { w: width, h: height } = this.size;
    const cmHigh = height / v.k; // the screen's height, in cm on the balls' plane
    const fov = 30;
    const dist = cmHigh / 2 / Math.tan((fov * Math.PI) / 360);
    const c = toTable(v, width / 2, height / 2);
    this.camera.fov = fov;
    this.camera.aspect = width / height;
    this.camera.clearViewOffset();
    this.camera.near = Math.max(5, dist - 200);
    this.camera.far = dist + 400;
    this.camera.position.set(c.x, R + dist, c.y);
    // screen up is −table y when flat, +table x when the table stands up
    this.camera.up.set(v.upright ? 1 : 0, 0, v.upright ? 0 : -1);
    this.camera.lookAt(c.x, R, c.y);
    this.camera.updateProjectionMatrix();
    this.camera.updateMatrixWorld();
  }

  /** The player's-eye lens: wide enough to see across the table on any screen. */
  private playerLens(): void {
    const { w, h } = this.size;
    // On a tall screen most of the picture would be the room above the table: draw the lower part
    // of a taller picture instead, so the horizon sits near the top and the table fills the screen.
    const tall = Math.max(0, Math.min(1, (1.1 - w / h) / 0.6));
    const extra = Math.round(h * 0.5 * tall);
    const aspect = w / (h + extra);
    this.camera.fov = playerFov(aspect);
    this.camera.aspect = aspect;
    if (extra > 0) this.camera.setViewOffset(w, h + extra, 0, extra, w, h);
    else this.camera.clearViewOffset();
    this.camera.near = 2;
    this.camera.far = 3000;
    this.camera.updateProjectionMatrix();
  }

  /**
   * The point on the table (in the plane through the balls' centres) under a screen point (css
   * px), for whichever camera is showing; null if it's above the horizon.
   */
  pick(x: number, y: number): Vec | null {
    if (this.onTop && this.view) return toTable(this.view, x, y);
    const ndc = new THREE.Vector2((x / this.size.w) * 2 - 1, 1 - (y / this.size.h) * 2);
    this.raycaster.setFromCamera(ndc, this.camera);
    const hit = new THREE.Vector3();
    if (!this.raycaster.ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0, 1, 0), -R), hit)) return null;
    return { x: hit.x, y: hit.z };
  }

  /**
   * The room for the camera showing. From a player's eye the room fades into darkness beyond the
   * table, and the return rail (whose balls the HUD shows anyway) is put away, as it would stand
   * between the player and the table at the foot end.
   */
  private dressRoom(): void {
    const top = this.onTop;
    this.scene.background = new THREE.Color(top ? this.room.bg : this.room.fog);
    this.scene.fog = top ? null : new THREE.Fog(this.room.fog, 560, 1400);
    const rail = this.scene.getObjectByName("returnRail");
    if (rail) rail.visible = top;
    this.beams.visible = !top;
    // From low down a ball can stand in front of the aiming lines: draw them over everything then.
    for (const g of [this.aimLine.group, this.objLine.group, this.cueLine.group, this.ghostRing.group, this.aimFlow.group, this.ghostX]) {
      g.traverse(o => {
        const m = (o as THREE.Mesh).material as THREE.Material | undefined;
        if (m) m.depthTest = top;
        if ((o as THREE.Mesh).isMesh) o.renderOrder = top ? o.renderOrder % 100 : (o.renderOrder % 100) + 100;
      });
    }
  }

  /**
   * Behind the main menu: the camera circles the table slowly, a little above it, in the room's
   * light, while the demo game plays on (not when calm: then it looks straight down as ever).
   */
  circling = false;
  private wasCircling = false;
  /** The replay's camera, and whether it's the one showing. */
  private readonly tvCam = new TvCamera();
  /** Streaks behind fast balls. */
  private readonly streaks = new Streaks();
  /** When the aiming lines last came on (ms), and whether they're still fading in. */
  private aidsFrom: number | null = null;
  private aidsFading = false;
  /** The pocket last called, when, and whether its ring is still popping. */
  private calledShown: number | null = null;
  private calledAt = 0;
  private callPopping = false;
  /** The camera gliding from the circling view down to the view from above (`fly`). */
  private flight: { t0: number; from: { p: THREE.Vector3; q: THREE.Quaternion; fov: number }; to: { p: THREE.Vector3; q: THREE.Quaternion; fov: number } } | null = null;

  /** The camera on its glide at `now` (ms): rising in an arc and turning to look straight down. */
  private fly(now: number): void {
    const f = this.flight!;
    const k = Math.min(1, (now - f.t0) / FLIGHT_MS);
    const e = k < 0.5 ? 4 * k * k * k : 1 - (-2 * k + 2) ** 3 / 2; // ease in and out
    const cam = this.camera;
    cam.position.lerpVectors(f.from.p, f.to.p, e);
    // (lifted a little on the way, so it swings up over the rail rather than through it)
    cam.position.y += Math.sin(Math.PI * e) * 60;
    cam.quaternion.slerpQuaternions(f.from.q, f.to.q, e);
    cam.fov = f.from.fov + (f.to.fov - f.from.fov) * e;
    cam.clearViewOffset();
    cam.aspect = this.size.w / this.size.h;
    cam.near = 2;
    cam.far = 3000;
    cam.updateProjectionMatrix();
    cam.updateMatrixWorld();
    if (k >= 1) {
      this.flight = null;
      this.topCamera();
      this.dressRoom();
    }
  }
  private tvOn = false;
  private circledAt = -Infinity;

  /**
   * The circling camera at `t` (s): once round in about a minute and a half. On a wide screen
   * the picture is moved right, so the table turns beside the menu rather than behind it.
   */
  private orbit(t: number): void {
    const a = t * 0.07 + 0.6;
    const r = 250;
    this.camera.up.set(0, 1, 0);
    this.camera.position.set(W / 2 + Math.cos(a) * r, 125 + Math.sin(a * 0.5) * 15, H / 2 + Math.sin(a) * r * 0.82);
    this.camera.lookAt(W / 2, -12, H / 2);
    this.camera.updateMatrixWorld();
    const { w, h } = this.size;
    if (w / h > 1.2) this.camera.setViewOffset(w, h, -w * 0.2, 0, w, h);
  }

  /** Whether the player's-eye camera is the one showing. */
  get playerView(): boolean {
    return !this.onTop;
  }

  /** A point on the cloth on screen, in css pixels across the canvas, as the camera sees it now. */
  project(p: Vec): Vec {
    const q = this.tmpV.set(p.x, 0, p.y).project(this.camera);
    return { x: ((q.x + 1) / 2) * this.size.w, y: ((1 - q.y) / 2) * this.size.h };
  }

  /**
   * Whether the cue, drawn from its tip at `tip` back along `back`, covers any ball other than the
   * cue ball on screen while lying in front of it. Checked at points along the cue.
   */
  private cueOverBall(tip: THREE.Vector3, back: THREE.Vector3): boolean {
    const cam = this.camera;
    const camPos = cam.position;
    const toScreen = (v: THREE.Vector3, out: THREE.Vector2): number => {
      const q = this.tmpV.copy(v).project(cam);
      out.set(((q.x + 1) / 2) * this.size.w, ((1 - q.y) / 2) * this.size.h);
      return q.z;
    };
    const pxPerCm = (dist: number) => this.size.h / (2 * dist * Math.tan((cam.fov * Math.PI) / 360));
    const balls: { c: THREE.Vector2; r: number; d: number }[] = [];
    for (const [n, m] of this.ballMeshes) {
      if (n === 0 || !m.visible || m.position.y < R * 0.5) continue;
      const d = m.position.distanceTo(camPos);
      const c = new THREE.Vector2();
      if (Math.abs(toScreen(m.position, c)) > 1) continue;
      balls.push({ c, r: R * pxPerCm(d), d });
    }
    if (!balls.length) return false;
    const pt = new THREE.Vector3(), sc = new THREE.Vector2();
    for (let x = R * 1.2; x <= CUE_LENGTH; x += 2.5) {
      pt.copy(tip).addScaledVector(back, x);
      const d = pt.distanceTo(camPos);
      const z = toScreen(pt, sc);
      if (z < -1 || z > 1 || d < cam.near * 2) continue;
      const half = 1.1 * pxPerCm(d); // about the cue's radius
      for (const b of balls) if (d < b.d && sc.distanceTo(b.c) < b.r + half) return true;
    }
    return false;
  }

  private readonly tmpV = new THREE.Vector3();

  /**
   * How high ball `n` is held off the cloth (cm): eased up while `held`; let go, it falls and
   * bounces a time or two on the cloth before it settles. Never with reduced motion.
   */
  private liftOf(n: number, held: boolean, dt: number): number {
    let l = this.lifts.get(n);
    if (held && !this.calm) {
      l ??= { y: 0, v: 0 };
      l.y += (LIFT - l.y) * (1 - Math.exp(-dt * 14));
      l.v = 0;
      this.lifts.set(n, l);
      return l.y;
    }
    if (!l) return 0;
    l.v -= 980 * dt;
    l.y += l.v * dt;
    if (l.y <= 0) {
      l.y = 0;
      l.v = -l.v * 0.45;
      if (l.v < 12) { this.lifts.delete(n); return 0; }
    }
    return l.y;
  }

  /** Rack these balls with a flourish: they roll in to where they sit, in a triangle that lifts away (not when calm). */
  rackIn(balls: { n: number; p: Vec; pocket: number | null }[]): void {
    this.racking.stop();
    if (this.calm) return;
    this.racking.start(balls.filter(b => b.n !== 0 && b.pocket === null), performance.now() / 1000);
    this.gate.invalidate();
  }

  /** The racking cut short: a shot is on its way. */
  stopRack(): void {
    if (this.racking.active) { this.racking.stop(); this.gate.invalidate(); }
  }

  /** Chalk off the tip as the cue strikes the cue ball at `at` along `angle` (none when calm). */
  puff(at: Vec, angle: number, power: number, spin: { x: number; y: number }): void {
    if (this.calm) return;
    const dir = new THREE.Vector2(Math.cos(angle), Math.sin(angle));
    const side = spin.x * R * 0.55;
    const tip = new THREE.Vector3(at.x - dir.x * R - dir.y * side, R + spin.y * R * 0.5, at.y - dir.y * R + dir.x * side);
    this.effects.puff(tip, dir, power, performance.now() / 1000);
    this.gate.invalidate();
  }

  /**
   * A ball meets a cushion at `at` (`n`: the cushion's normal, into the table) at `speed` cm/s:
   * the rubber gives and springs back, or, for a firm ball off a pocket's jaw, the jaw shudders. None when calm, or for a touch.
   */
  cushionHit(at: Vec, n: Vec, speed: number, jaw: boolean): void {
    if (this.calm || this.give.length === 0 || speed < 40) return;
    const t0 = performance.now() / 1000;
    const shudder = jaw && speed >= 110;
    const amp = shudder ? Math.min(1, (speed - 110) / 350) * 0.45 + 0.15 : Math.min(1, (speed - 40) / 450) * 0.75 + 0.08;
    this.dents.push({ at: { ...at }, out: { x: -n.x, y: -n.y }, t0, amp, shudder });
    while (this.dents.length > 4) this.dents.shift();
    this.gate.invalidate();
  }

  /** Each dent's give at `now` (s): pushed back, overshooting a little as it springs out, still. */
  private updateDents(now: number): void {
    for (let i = this.dents.length - 1; i >= 0; i--) if (now - this.dents[i].t0 > (this.dents[i].shudder ? 0.5 : 0.4)) this.dents.splice(i, 1);
    for (const g of this.give) g.mesh.geometry = this.dents.length > 0 ? g.fine : g.plain;
    for (let i = 0; i < 4; i++) {
      const d = this.dents[i];
      if (!d) { this.dentK.value[i].set(0, 1, 0, 0); continue; }
      const t = Math.max(0, now - d.t0);
      const v = d.shudder
        ? d.amp * Math.exp(-t / 0.13) * Math.cos(t * Math.PI * 2 / 0.1)
        : d.amp * Math.exp(-t / 0.08) * Math.cos(t * Math.PI * 2 / 0.22);
      this.dentAt.value[i].set(d.at.x, d.at.y, d.out.x, d.out.y);
      this.dentK.value[i].set(v === 0 ? 1e-6 : v, d.shudder ? 6 : 4.5, 0, 0);
    }
  }

  /** A ball gone into pocket `pk` at `speed` cm/s: light spreads out from it (none when calm). */
  potGlow(pk: { x: number; y: number; r: number }, speed: number): void {
    if (this.calm) return;
    this.effects.ring(new THREE.Vector3(pk.x, 0.35, pk.y), pk.r, Math.min(1, speed / 400), performance.now() / 1000);
    this.gate.invalidate();
  }

  /**
   * The camera jolted by a hard hit (a big break): a few cm of shake that dies away in a fifth of a
   * second (`strength` 0–1; none when calm).
   */
  shake(strength: number): void {
    if (this.calm || strength <= 0) return;
    this.shaking = { t0: performance.now() / 1000, amp: 0.4 + 1.1 * strength };
    this.gate.invalidate();
  }
  private shaking: { t0: number; amp: number } | null = null;
  private readonly shakeOff = new THREE.Vector3();

  /** A glow where balls at `a` and `b` meet, for a hard hit (`speed` cm/s; none when calm). */
  contact(a: Vec, b: Vec, speed: number): void {
    if (this.calm) return;
    const strength = Math.min(1, (speed - 350) / 450);
    if (strength <= 0) return;
    this.effects.flash(new THREE.Vector3((a.x + b.x) / 2, R, (a.y + b.y) / 2), strength, performance.now() / 1000);
    // and a really hard one (a big break) knocks the camera
    if (speed > 650) this.shake(Math.min(1, (speed - 650) / 600));
    this.gate.invalidate();
  }

  // ————— Each frame —————

  render(s: Scene3DState): void {
    if (!this.view) return;
    const now = performance.now();
    const dt = this.lastFrame ? Math.min(0.1, (now - this.lastFrame) / 1000) : 0;
    this.lastFrame = now;
    for (const b of this.beams.children) ((b as THREE.Mesh).material as THREE.ShaderMaterial).uniforms.uTime.value = now / 1000;
    this.effects.update(now / 1000, dt);
    this.racking.update(now / 1000);
    this.updateDents(now / 1000);
    // the camera
    const show = this.circling && !this.calm;
    const tv = !show && !this.calm && s.tv ? s.tv : null;
    const player = !show && !tv && this.cameraMode === "player" && s.shot !== null;
    if (!tv) this.tvOn = false;
    if (show || tv || player) this.flight = null;
    if (show) {
      if (this.onTop) { this.onTop = false; this.dressRoom(); }
      if (!this.wasCircling) { this.wasCircling = true; this.playerLens(); }
      this.orbit(now / 1000);
    } else if (tv) {
      if (this.onTop) { this.onTop = false; this.dressRoom(); }
      if (!this.tvOn) { this.tvOn = true; this.wasCircling = false; this.playerLens(); this.tvCam.start(tv.at, tv.angle); }
      this.tvCam.update(this.camera, s.balls, tv.pots, dt);
    } else if (player) {
      // (from circling: the lens back as it was, without the circling's offset)
      if (this.wasCircling) { this.wasCircling = false; this.playerLens(); }
      if (this.onTop) { this.onTop = false; this.playerLens(); this.dressRoom(); }
      this.playerCam.update(this.camera, s.shot!, dt);
    } else if (!this.onTop) {
      // from the menu's circling view the camera glides down into place over the table, the room
      // fading away only as it arrives (not when calm: then it cuts, as ever)
      const from = this.wasCircling && !this.calm
        ? { p: this.camera.position.clone(), q: this.camera.quaternion.clone(), fov: this.camera.fov } : null;
      this.onTop = true;
      this.wasCircling = false;
      this.playerCam.reset();
      this.topCamera();
      if (from) {
        this.flight = { t0: now, from, to: { p: this.camera.position.clone(), q: this.camera.quaternion.clone(), fov: this.camera.fov } };
        this.fly(now);
      } else this.dressRoom();
    } else if (this.flight) this.fly(now);
    // Balls on the table
    const shown = new Set<number>();
    for (const b of s.balls) {
      if (b.pocket !== null) continue;
      const m = this.ballMeshes.get(b.n);
      if (!m) continue;
      const lift = this.liftOf(b.n, s.held === b.n, dt);
      // still rolling into the rack: back along its way in, turned back by as far as it has to roll
      const rack = this.racking.active ? this.racking.offset(b.n, now / 1000) : null;
      m.position.set(b.p.x + (rack?.x ?? 0), R + lift, b.p.y + (rack?.y ?? 0));
      // (held up, it comes a little towards a camera looking down)
      m.scale.setScalar(1 + (lift / LIFT) * 0.07);
      const art = s.arts.get(b.n);
      if (art) orientBall(m, art.rot);
      if (rack && rack.left > 0) {
        const axis = new THREE.Vector3(-rack.y, 0, rack.x).normalize();
        m.quaternion.premultiply(new THREE.Quaternion().setFromAxisAngle(axis, -rack.left / R));
      }
      shown.add(b.n);
    }
    this.streaks.update(s.balls, this.calm, dt);
    // Balls dropping: each one carries on as it went in, rolls over the lip of the hole, falls,
    // knocks against the inside of the pocket and sinks into the dark (dropStep).
    const live = new Set<number>();
    for (const d of s.drops) {
      const m = this.ballMeshes.get(d.ball.n);
      if (!m) continue;
      live.add(d.ball.n);
      let f = this.falling.get(d.ball.n);
      if (!f) {
        f = startDrop(d.ball, this.model ? this.netFor(d.pocket) : d.pocket, m.quaternion);
        this.falling.set(d.ball.n, f);
        holeOf(m).value.set(f.hole.x, f.hole.y, HOLE_R);
      }
      dropStep(f, d.t);
      m.position.copy(f.p);
      m.quaternion.copy(f.q);
      // It stays solid all the way: below the cloth it is lit only through the hole, so the rim's
      // shadow comes across it as it sinks (the ball's shader), the hole's edge hides it as it goes
      // under, and it ends below the cup's floor, out of sight, well before the drop is over.
      sinkOf(m).value = 1;
      shown.add(d.ball.n);
    }
    for (const [n] of this.falling) {
      if (live.has(n)) continue;
      this.falling.delete(n);
      const m = this.ballMeshes.get(n);
      if (m) sinkOf(m).value = 0;
    }
    // Balls in the return rail: out from under the table's side, rolling gently along it to
    // their place in the line (numbers up once they stop).
    s.tray.forEach((b, i) => {
      if (b.t < DROP_TIME || !this.onTop) return;
      const m = this.ballMeshes.get(b.n);
      if (!m || shown.has(b.n)) return;
      const along = rolled(i, b.t - DROP_TIME);
      const p = railAt(along);
      m.position.set(p.x, TRAY_Y, p.z);
      // rolling: turned about the level axis across the way it goes
      rollAxis.set(p.dz, 0, -p.dx);
      trayTurn.setFromAxisAngle(rollAxis, (along - slotAt(i)) / R);
      m.quaternion.copy(trayTurn).multiply(NUMBER_UP);
      shown.add(b.n);
    });
    let k = 0;
    for (const [n, m] of this.ballMeshes) {
      m.visible = shown.has(n);
      // the shadow while the ball is on the cloth (or just going over the edge of a hole)
      const sh = this.ballShadows.get(n)!;
      const up = m.position.y / R;
      // (sinking, its shadow on the cloth round the hole fades by itself: the cloth is further away)
      const onCloth = m.visible && up > -2 && m.position.x > -RAIL && m.position.x < W + RAIL;
      // with the model, the cloth draws the shadows itself (see dressModel)
      if (k < 16) {
        const v = this.ballSpheres.value[k++];
        // held up off the cloth, its shadow falls further off and spreads (as if it were on the cloth, so it stays dark enough to read)
        const held = Math.max(0, m.position.y - R);
        if (onCloth && m.position.z > -RAIL && m.position.z < H + RAIL) v.set(m.position.x + held * 0.55, R, m.position.z + held * 0.5, R * (1 + held * 0.09));
        else v.set(0, -1000, 0, 0);
      }
      sh.visible = onCloth && up > 0.55 && !this.model;
      if (sh.visible) {
        // a ball held up casts a wider, fainter shadow
        const off = Math.max(0, up - 1);
        sh.position.set(m.position.x + R * (0.32 + off * 0.3), 0.05, m.position.z + R * (0.3 + off * 0.3));
        sh.scale.setScalar(1 + off * 0.35);
        (sh.material as THREE.MeshBasicMaterial).opacity = Math.min(1, (up - 0.55) / 0.45) * (1 - Math.min(0.5, off * 0.45));
      }
    }

    for (; k < 16; k++) this.ballSpheres.value[k].set(0, -1000, 0, 0);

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
      // half see-through while it lies over a ball, so the ball can be seen through it
      const want = this.cueOverBall(this.cue.position, back) ? 0.5 : 1;
      this.cueAlpha += (want - this.cueAlpha) * (1 - Math.exp(-dt * 14));
      if (Math.abs(this.cueAlpha - want) < 0.01) this.cueAlpha = want;
      this.cueFade = s.cue.alpha ?? 1;
      for (const m of Object.values(this.cue.userData.materials as Record<string, THREE.Material>)) m.opacity = this.cueAlpha * this.cueFade;
    } else this.cue.visible = false;

    // Aiming aids: the line to the ghost ball, its ring, and from there where the object ball and
    // the cue ball go (straight lines, from shotGuide)
    const g = s.guide;
    // the aiming lines fade in at the start of a turn rather than popping on (not when calm)
    if (!g) this.aidsFrom = null;
    else if (this.aidsFrom === null) this.aidsFrom = now;
    const aidsK = g && !this.calm ? Math.min(1, (now - this.aidsFrom!) / 260) : 1;
    for (const r of [this.aimLine, this.objLine, this.cueLine, this.ghostRing]) r.setOpacity(aidsK);
    this.aidsFading = aidsK < 1;
    this.aimLine.visible = this.objLine.visible = this.cueLine.visible = this.ghostRing.visible = this.ghostX.visible = false;
    if (!g) this.aimFlow.update(null, 0, 0);
    if (g) {
      // cm per screen pixel: fixed from above; in the player's view, as seen at the cue ball
      let px = this.view ? 1 / this.view.k : 0.25;
      if (!this.onTop) {
        const d = this.camera.position.distanceTo(new THREE.Vector3(g.from.x, R, g.from.y));
        px = (1.4 * 2 * d * Math.tan((this.camera.fov * Math.PI) / 360)) / this.size.h; // a little bolder: they lie at a slant
      }
      const dx = Math.cos(g.angle), dy = Math.sin(g.angle);
      this.aimFlow.update(this.calm || !g.legal ? null : { from: { x: g.from.x + dx * R, y: g.from.y + dy * R }, to: g.contact, r: R }, px, now / 1000);
      this.aimLine.draw([{ x: g.from.x + dx * R, y: g.from.y + dy * R }, { x: g.contact.x - dx * R, y: g.contact.y - dy * R }], px);
      this.ghostRing.setColor(g.legal ? "#ffffff" : "#ff4d63");
      this.ghostRing.draw(circle(g.contact, R - 1.4 * px, 48), px, 1.8, 1);
      this.ghostX.visible = !g.legal;
      this.ghostX.position.set(g.contact.x, 0.3, g.contact.y);
      // then short straight lines: where the object ball goes, and where the cue ball glances off
      if (g.legal && g.objLine) this.objLine.draw(g.objLine, px);
      if (g.legal && g.cueLine) this.cueLine.draw(g.cueLine, px);
    }
    this.kitchen.visible = s.kitchen;
    // a replay's trails, in each ball's colour (white for the cue ball)
    const trails = s.trails ?? [];
    for (let i = 0; i < Math.max(trails.length, this.trailLines.length); i++) {
      if (!this.trailLines[i]) {
        const r = new Ribbon(0.1);
        this.trailLines.push(r);
        this.aids.add(r.group);
      }
      const line = this.trailLines[i];
      const t = trails[i];
      if (!t) { line.visible = false; continue; }
      // (a long path keeps its shape with every other point)
      let pts = t.points;
      while (pts.length > 90) pts = pts.filter((_, k) => k % 2 === 0 || k === pts.length - 1);
      line.setColor(t.n === 0 ? "#ffffff" : colorOf(t.n));
      line.draw(pts, this.view ? 1 / this.view.k : 0.25, 1.7, 0.8);
    }
    this.target.visible = !!s.target;
    if (s.target) {
      this.target.position.set(s.target.at.x, 0.12, s.target.at.y);
      this.target.scale.setScalar(s.target.r);
      // breathing gently; bright green with the cue ball in it
      this.targetMat.color.set(s.target.in ? "#7dffa8" : "#ffd36b");
      this.targetFill.color.set(s.target.in ? "#7dffa8" : "#ffd36b");
      this.targetMat.opacity = s.target.in ? 1 : this.calm ? 0.9 : 0.8 + 0.2 * Math.sin(s.time * 3);
      this.targetFill.opacity = s.target.in ? 0.25 : 0.14;
    }
    this.callPopping = false;
    if (!s.pocketCall || s.pocketCall.called === null) this.calledShown = null;
    for (let i = 0; i < this.rings.length; i++) {
      const ring = this.rings[i];
      ring.visible = !!s.pocketCall && (!s.pocketCall.only || s.pocketCall.called === i);
      if (!s.pocketCall) continue;
      // the called pocket in bright gold; the one the aim suggests (not called yet) brighter
      // white; the rest faint
      const on = s.pocketCall.called === i;
      if (on && this.calledShown !== i) { this.calledShown = i; this.calledAt = now; }
      const mat = ring.material as THREE.MeshBasicMaterial;
      mat.color.set(on && s.pocketCall.sure ? "#ffd23f" : "#ffffff");
      const sure = on && s.pocketCall.sure;
      mat.opacity = sure ? 1 : on ? 0.7 : 0.32;
      ring.scale.setScalar(sure ? 1.08 + (this.calm ? 0 : Math.sin(s.time * 5) * 0.06) : 1);
      // just called: it pops out a little and settles
      if (on && !this.calm) {
        const k = Math.min(1, (now - this.calledAt) / 280);
        ring.scale.multiplyScalar(1 + 0.4 * (1 - k) * (1 - k));
        if (k < 1) this.callPopping = true;
      }
    }
    this.hand.visible = !!s.hand;
    if (s.hand) {
      this.hand.position.set(s.hand.at.x, 0.4, s.hand.at.y);
      this.hand.rotation.y = this.calm ? 0 : -s.time * 0.8;
      this.handMat.color.set(s.hand.ok ? "#ffffff" : "#ff6b81");
    }
    // Nothing changed since the last frame drawn: the canvas keeps showing it.
    // (circling, a frame every 50 ms is smooth enough, and kinder to a phone's battery)
    const animated = (show && now - this.circledAt >= 50) || !!tv || !!this.flight || this.aidsFading || this.callPopping || !!this.shaking || this.streaks.active || this.aimFlow.active || this.effects.active || this.racking.active || this.lifts.size > 0 || this.dents.length > 0 || !this.calm && ((!!s.target && !s.target.in) || !!s.hand
      || (!!s.pocketCall && s.pocketCall.called !== null && s.pocketCall.sure));
    // The first frame waits for the scene's shaders, made ready off the page's thread where the
    // browser can (drawn straight away they'd be made on it, holding up the menu coming in for a
    // second or more on a phone); then the table fades in behind the menu.
    if (this.compiled !== true) {
      if (this.compiled === false) {
        this.compiled = null;
        const c = this.renderer.domElement;
        c.style.opacity = "0";
        void this.renderer.compileAsync(this.scene, this.camera).catch(() => undefined).then(() => {
          this.compiled = true;
          this.gate.invalidate();
          requestAnimationFrame(() => {
            c.style.transition = "opacity 0.35s ease-out";
            c.style.opacity = "";
            window.setTimeout(() => { c.style.transition = ""; }, 400);
          });
        });
      }
      return;
    }
    if (!this.gate.shouldDraw(this.signature(s), animated, now)) return;
    if (show) this.circledAt = now;
    // the shake: the camera knocked off where it is by a little, for this frame only
    this.shakeOff.set(0, 0, 0);
    if (this.shaking) {
      const t = now / 1000 - this.shaking.t0;
      if (t > 0.35) this.shaking = null;
      else {
        const a = this.shaking.amp * Math.exp(-t / 0.09);
        this.shakeOff.set(Math.sin(t * 83) * a, Math.sin(t * 61 + 1.3) * a * 0.4, Math.sin(t * 97 + 2.1) * a);
        this.camera.position.add(this.shakeOff);
        this.camera.updateMatrixWorld();
      }
    }
    this.renderer.render(this.scene, this.camera);
    if (this.shakeOff.lengthSq() > 0) { this.camera.position.sub(this.shakeOff); this.camera.updateMatrixWorld(); }
    if (this.frameTex) {
      this.renderer.copyFramebufferToTexture(this.frameTex);
      this.smaa.renderToScreen = true;
      const frame = { texture: this.frameTex } as unknown as THREE.WebGLRenderTarget;
      this.smaa.render(this.renderer, null as unknown as THREE.WebGLRenderTarget, frame, 0, false);
    }
  }

  /** The numbers the picture depends on, for the frame gate. */
  private signature(s: Scene3DState): number[] {
    const c = this.camera, sig: number[] = [];
    sig.push(c.position.x, c.position.y, c.position.z, c.quaternion.x, c.quaternion.y, c.quaternion.z, c.quaternion.w, c.fov, c.zoom);
    for (const m of this.ballMeshes.values()) {
      if (!m.visible) { sig.push(-1); continue; }
      sig.push(m.position.x, m.position.y, m.position.z, m.quaternion.x, m.quaternion.y, m.quaternion.z, m.quaternion.w);
    }
    const q = this.cue;
    if (q.visible) sig.push(1, q.position.x, q.position.y, q.position.z, q.quaternion.x, q.quaternion.y, q.quaternion.z, q.quaternion.w, this.cueAlpha * this.cueFade);
    else sig.push(0);
    const g = s.guide;
    if (g) {
      sig.push(1, g.from.x, g.from.y, g.angle, g.contact.x, g.contact.y, g.legal ? 1 : 0, g.target?.n ?? -1);
      for (const line of [g.objLine, g.cueLine]) {
        if (!line) { sig.push(-1); continue; }
        sig.push(line.length);
        for (const p of line) sig.push(p.x, p.y);
      }
    } else sig.push(0);
    sig.push(s.kitchen ? 1 : 0);
    const trails = s.trails ?? [];
    sig.push(trails.length);
    for (const t of trails) {
      const end = t.points[t.points.length - 1];
      sig.push(t.n, t.points.length, end?.x ?? 0, end?.y ?? 0);
    }
    if (s.target) sig.push(1, s.target.at.x, s.target.at.y, s.target.r, s.target.in ? 1 : 0);
    else sig.push(0);
    const pc = s.pocketCall;
    if (pc) sig.push(1, pc.called ?? -1, pc.sure ? 1 : 0, pc.only ? 1 : 0);
    else sig.push(0);
    sig.push(s.hand ? 1 : 0, this.size.w, this.size.h);
    return sig;
  }

  /** The hole nearest a pocket's centre. */
  private netFor(p: Vec): Vec {
    let best = 0, bd = Infinity;
    POCKETS.forEach((pk, i) => {
      const d = Math.hypot(pk.x - p.x, pk.y - p.y);
      if (d < bd) { bd = d; best = i; }
    });
    return HOLES[best];
  }
}
