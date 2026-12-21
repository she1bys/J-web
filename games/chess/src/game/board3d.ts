import * as THREE from "three";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/examples/jsm/libs/meshopt_decoder.module.js";
import { SMAAPass } from "three/examples/jsm/postprocessing/SMAAPass.js";
import { BISHOP, KING, KNIGHT, PAWN, QUEEN, ROOK } from "../core/chess";

/**
 * The board in 3D: the carved wooden set on a table under a lamp in a dark room, seen from a
 * player's chair, tilted down over the board. Pieces slide (knights hop), taken pieces stand in a
 * row beside the board, and the squares light up for the last move, the picked piece, its moves
 * and a king in check.
 *
 * World axes: one square = 1 unit, the board's middle at the origin, its top at y = 0. White sits
 * at +z, the a-file is at −x. Square (file f, rank r) is at x = f − 3.5, z = 3.5 − r.
 *
 * The set is "Chess Set" by Maxime Gerardin (Sketchfab, Free Standard licence), simplified for the
 * web (README, Credits). Its licence forbids handing the model out on its own, so it is served
 * packed (public/models/set.bin) and only unpacked in memory here.
 */

export const NAMES = ["", "pawn", "knight", "bishop", "rook", "queen", "king"];
export const sqX = (sq: number): number => (sq & 7) - 3.5;
export const sqZ = (sq: number): number => 3.5 - (sq >> 3);

/** Undo the packing of the model file (an XOR with a fixed keystream). */
export function unpack(data: Uint8Array): Uint8Array {
  let s = 0x6d43a7f1;
  for (let i = 0; i < data.length; i++) {
    s ^= s << 13; s ^= s >>> 17; s ^= s << 5;
    data[i] ^= (s >>> ((i & 3) * 8)) & 255;
  }
  return data;
}

export interface Marks {
  selected: number;
  /** Where the picked piece can go; capture: the square has a piece to take. */
  targets: { sq: number; capture: boolean }[];
  last: [number, number] | null;
  check: number;
  /** The square under a dragged piece, if it can go there. */
  hover: number;
}

export interface MoveAnim {
  from: number;
  to: number;
  /** The square of the piece taken (differs from `to` en passant), or −1. */
  taken: number;
  rook: [number, number] | null;
  /** The piece standing on `to` afterwards (a promoted pawn becomes its new piece). */
  becomes: number;
}

interface Piece {
  obj: THREE.Object3D;
  p: number;
  sq: number;
  /** A glide from one place to another: the height eases from where it was down to the board, plus `hop` at the middle. */
  slide: { from: THREE.Vector3; to: THREE.Vector3; t: number; dur: number; hop: number; soft?: boolean } | null;
  then: (() => void) | null;
}

const ease = (t: number) => (t >= 1 ? 1 : t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
/** Quick to start, slow to land: for setting a held piece down. */
const easeOut = (t: number) => (t >= 1 ? 1 : 1 - Math.pow(1 - t, 3));
/** How high a dragged piece floats, and a picked-up one rises. */
const DRAG_LIFT = 0.42;
const PICK_LIFT = 0.16;
const BOARD_HALF = 5.2; // the board's edge, borders included
const TAKEN_X = 6.05;
const TAKEN_SCALE = 0.62;
const TAKEN_STEP = 0.78;
// how steeply the camera looks down at the board: steeper on a tall screen, which has the room
const TILT_WIDE = (47 * Math.PI) / 180;
const TILT_TALL = (53 * Math.PI) / 180;
const FOV = 28;
/** How much of the free space the board may fill: the rest is a margin around it (a phone has none to spare). */
const ROOM_WIDE = 0.86;
const ROOM_TALL = 0.95;
const KNIGHT_TURN = (62 * Math.PI) / 180;

function canvasTexture(size: number, draw: (g: CanvasRenderingContext2D, s: number) => void): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = c.height = size;
  draw(c.getContext("2d")!, size);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

export class Board3D {
  readonly canvas: HTMLCanvasElement;
  readonly renderer: THREE.WebGLRenderer;
  readonly ready: Promise<void>;
  loaded = false;
  private readonly scene = new THREE.Scene();
  private readonly camera = new THREE.PerspectiveCamera(FOV, 1, 0.5, 200);
  private readonly smaa = new SMAAPass();
  private frameTex: THREE.FramebufferTexture | null = null;
  private readonly templates = new Map<number, THREE.Object3D>();
  private readonly pieces: Piece[] = [];
  private readonly taken: Piece[] = [];
  private readonly ray = new THREE.Raycaster();
  private readonly plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  private size = { w: 1, h: 1 };
  private inset = { top: 0, right: 0, bottom: 0, left: 0 };
  private yaw = 0;
  private yawFrom = 0;
  private yawTo = 0;
  private yawT = 1;
  private dist = 18;
  private offsetY = 0;
  private dragged: { piece: Piece; at: THREE.Vector3 } | null = null;
  /** The square of the picked-up piece, which rises a little (−1: none). */
  private lifted = -1;
  private readonly liftPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -DRAG_LIFT);
  /** A tall (portrait) screen: taken pieces line up behind each player instead of beside the board. */
  private tall = false;
  private tilt = TILT_WIDE;

  // the square highlights
  private readonly markGroup = new THREE.Group();
  private readonly squareGeo = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
  private readonly lastMats: THREE.MeshBasicMaterial;
  private readonly selMat: THREE.MeshBasicMaterial;
  private readonly hoverMat: THREE.MeshBasicMaterial;
  private readonly dotMat: THREE.MeshBasicMaterial;
  private readonly ringMat: THREE.MeshBasicMaterial;
  private readonly checkMat: THREE.MeshBasicMaterial;
  private marksKey = "";

  constructor(modelUrl: string) {
    const r = new THREE.WebGLRenderer({ antialias: true, powerPreference: "high-performance" });
    r.outputColorSpace = THREE.SRGBColorSpace;
    r.toneMapping = THREE.ACESFilmicToneMapping;
    r.toneMappingExposure = 1.0;
    r.shadowMap.enabled = true;
    r.shadowMap.type = THREE.PCFShadowMap;
    this.renderer = r;
    this.canvas = r.domElement;
    this.canvas.className = "board-canvas";
    const pmrem = new THREE.PMREMGenerator(r);
    this.scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    this.scene.environmentIntensity = 0.42;
    this.scene.background = new THREE.Color("#05071a");
    this.scene.fog = new THREE.Fog("#05071a", 26, 60);

    this.addLights();
    this.scene.add(this.tableTop());

    const flat = (color: string, opacity: number, map?: THREE.Texture) => new THREE.MeshBasicMaterial({
      color, map: map ?? null, transparent: true, opacity, depthWrite: false, toneMapped: false,
      polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4,
    });
    const soft = canvasTexture(128, (g, s) => {
      // a square with softly rounded, slightly glowing edges
      g.fillStyle = "#fff";
      g.globalAlpha = 1;
      const r0 = s * 0.08;
      g.beginPath(); g.roundRect(r0 * 0.4, r0 * 0.4, s - r0 * 0.8, s - r0 * 0.8, r0); g.fill();
    });
    this.lastMats = flat("#ffd24a", 0.36, soft);
    this.selMat = flat("#ffd24a", 0.62, soft);
    this.hoverMat = flat("#ffffff", 0.32, soft);
    this.dotMat = flat("#ffffff", 0.95, canvasTexture(128, (g, s) => {
      g.fillStyle = "rgba(12, 16, 40, 0.5)";
      g.beginPath(); g.arc(s / 2, s / 2, s * 0.16, 0, Math.PI * 2); g.fill();
      g.strokeStyle = "rgba(255, 255, 255, 0.55)"; g.lineWidth = s * 0.025;
      g.beginPath(); g.arc(s / 2, s / 2, s * 0.16, 0, Math.PI * 2); g.stroke();
    }));
    this.ringMat = flat("#ffffff", 0.95, canvasTexture(128, (g, s) => {
      g.strokeStyle = "rgba(255, 95, 120, 0.85)"; g.lineWidth = s * 0.07;
      g.beginPath(); g.arc(s / 2, s / 2, s * 0.43, 0, Math.PI * 2); g.stroke();
    }));
    this.checkMat = flat("#ffffff", 1, canvasTexture(128, (g, s) => {
      const grad = g.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2);
      grad.addColorStop(0, "rgba(255, 40, 60, 0.95)");
      grad.addColorStop(0.45, "rgba(255, 40, 60, 0.55)");
      grad.addColorStop(1, "rgba(255, 40, 60, 0)");
      g.fillStyle = grad; g.fillRect(0, 0, s, s);
    }));
    this.markGroup.position.y = 0.004;
    this.scene.add(this.markGroup);

    this.ready = this.load(modelUrl);
  }

  private addLights(): void {
    this.scene.add(new THREE.HemisphereLight("#c9d2ff", "#1a1206", 0.55));
    // the lamp over the table: warm, from a little to white's left
    const key = new THREE.DirectionalLight("#fff1dc", 2.6);
    key.position.set(-5, 14, 6);
    key.castShadow = true;
    key.shadow.mapSize.set(2048, 2048);
    const sc = key.shadow.camera;
    sc.left = sc.bottom = -8.5; sc.right = sc.top = 8.5; sc.near = 4; sc.far = 32;
    key.shadow.bias = -0.0004;
    key.shadow.normalBias = 0.02;
    key.shadow.radius = 3;
    this.scene.add(key);
    // a cool rim from behind, so dark pieces keep their outline
    const rim = new THREE.DirectionalLight("#9fb4ff", 0.9);
    rim.position.set(6, 7, -9);
    this.scene.add(rim);
  }

  /** The table under the board: dark walnut, lit in a pool under the lamp, falling to black. */
  private tableTop(): THREE.Mesh {
    const tex = canvasTexture(1024, (g, s) => {
      g.fillStyle = "#2a1a0f";
      g.fillRect(0, 0, s, s);
      // wood grain: long faint stripes with a little wander
      for (let i = 0; i < 260; i++) {
        const y = Math.random() * s;
        g.strokeStyle = `rgba(${Math.random() < 0.5 ? "0,0,0" : "120,80,45"},${0.05 + Math.random() * 0.08})`;
        g.lineWidth = 1 + Math.random() * 3;
        g.beginPath();
        g.moveTo(0, y);
        for (let x = 0; x <= s; x += 64) g.lineTo(x, y + Math.sin(x / 140 + i) * 4);
        g.stroke();
      }
      const grad = g.createRadialGradient(s / 2, s / 2, s * 0.12, s / 2, s / 2, s / 2);
      grad.addColorStop(0, "rgba(0,0,0,0)");
      grad.addColorStop(0.6, "rgba(0,0,0,0.55)");
      grad.addColorStop(1, "rgba(0,0,0,1)");
      g.fillStyle = grad;
      g.fillRect(0, 0, s, s);
    });
    const m = new THREE.Mesh(new THREE.PlaneGeometry(44, 44).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ map: tex, roughness: 0.62, metalness: 0 }));
    m.receiveShadow = true;
    m.position.y = -0.25;
    m.name = "table";
    return m;
  }

  private async load(url: string): Promise<void> {
    const res = await fetch(url);
    if (!res.ok) throw new Error(`Couldn't load the chess set (${res.status})`);
    const data = unpack(new Uint8Array(await res.arrayBuffer()));
    const gltf = await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).parseAsync(data.buffer as ArrayBuffer, "");
    const root = gltf.scene;
    root.updateMatrixWorld(true);
    const types = [0, PAWN, KNIGHT, BISHOP, ROOK, QUEEN, KING];
    for (const t of types.slice(1)) {
      for (const [side, sign] of [["white", 1], ["black", -1]] as const) {
        const node = root.getObjectByName(`${side}-${NAMES[t]}`);
        if (!node) throw new Error(`The chess set is missing its ${side} ${NAMES[t]}`);
        node.traverse(o => {
          if ((o as THREE.Mesh).isMesh) { o.castShadow = true; o.receiveShadow = true; }
        });
        this.templates.set(t * sign, node);
      }
    }
    // the finish: both sides a soft matte, like turned wood; the dark pieces would otherwise shine
    // like glass, as every highlight shows on black
    root.traverse(o => {
      const mesh = o as THREE.Mesh;
      if (!mesh.isMesh) return;
      const mat = mesh.material as THREE.MeshStandardMaterial;
      if (mat.name === "white") mat.envMapIntensity = 1.1;
      if (mat.name === "black") {
        mat.roughnessMap = null;
        mat.roughness = 0.82;
        mat.envMapIntensity = 0.75;
        mat.needsUpdate = true;
      }
    });
    // the set's shaders made ready off the page's thread first (where the browser can), so the
    // board and pieces arriving don't freeze the menu for a moment while they're made
    await this.renderer.compileAsync(root, this.camera, this.scene).catch(() => undefined);
    const board = root.getObjectByName("board");
    if (!board) throw new Error("The chess set is missing its board");
    board.traverse(o => { if ((o as THREE.Mesh).isMesh) { o.receiveShadow = true; o.castShadow = true; } });
    board.removeFromParent();
    this.scene.add(board);
    // the table sits just under the board
    const box = new THREE.Box3().setFromObject(board);
    const table = this.scene.getObjectByName("table");
    if (table) table.position.y = box.min.y - 0.002;
    this.loaded = true;
  }

  // ————— the view —————

  setInset(inset: { top: number; right: number; bottom: number; left: number }): void {
    this.inset = inset;
    this.fit();
  }

  resize(w: number, h: number, dpr: number): void {
    this.size = { w, h };
    this.renderer.setPixelRatio(dpr);
    this.renderer.setSize(w, h, false);
    const px = this.renderer.getDrawingBufferSize(new THREE.Vector2());
    if (!this.frameTex || this.frameTex.image.width !== px.x || this.frameTex.image.height !== px.y) {
      this.frameTex?.dispose();
      this.frameTex = new THREE.FramebufferTexture(px.x, px.y);
      this.frameTex.minFilter = this.frameTex.magFilter = THREE.LinearFilter;
      this.smaa.setSize(px.x, px.y);
    }
    this.fit();
  }

  /** Turn the view to a side's chair: white (1) or black (−1). */
  setSide(side: 1 | -1, instant = false): void {
    const to = side > 0 ? 0 : Math.PI;
    if (Math.abs(to - this.yawTo) < 1e-6 && !instant) return;
    this.yawFrom = this.yaw;
    this.yawTo = to;
    this.yawT = instant ? 1 : 0;
    if (instant) this.yaw = to;
  }

  /**
   * Back the camera off until the board and the taken pieces fit the space the HUD leaves, then
   * slide the picture into the middle of that space.
   */
  private fit(): void {
    const { w, h } = this.size;
    const { top, bottom, left, right } = this.inset;
    this.camera.aspect = w / h;
    this.camera.clearViewOffset();
    this.camera.updateProjectionMatrix();
    const tall = w / h < 0.9;
    const room = tall ? ROOM_TALL : ROOM_WIDE;
    const ax = Math.max(0.2, (w - 2 * Math.max(left, right)) / w) * room;
    const ay = Math.max(0.2, (h - top - bottom) / h) * room;
    if (tall !== this.tall) {
      this.tall = tall;
      this.lineUpTaken();
    }
    this.tilt = tall ? TILT_TALL : TILT_WIDE;
    const pts: THREE.Vector3[] = [];
    // on a tall screen the squares matter more than the wooden border, which may run off the sides
    const reachX = tall ? 4.55 : TAKEN_X + 0.6;
    const reachZ = tall ? BOARD_HALF + 1.1 : BOARD_HALF;
    for (const x of [-reachX, reachX]) for (const z of [-reachZ, reachZ]) for (const y of [0, 1.4]) pts.push(new THREE.Vector3(x, y, z));
    const v = new THREE.Vector3();
    const measure = (d: number) => {
      this.place(d, 0);
      this.camera.updateMatrixWorld();
      let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
      for (const p of pts) {
        v.copy(p).project(this.camera);
        x0 = Math.min(x0, v.x); x1 = Math.max(x1, v.x); y0 = Math.min(y0, v.y); y1 = Math.max(y1, v.y);
      }
      return { x0, x1, y0, y1 };
    };
    let lo = 4, hi = 120;
    for (let i = 0; i < 40; i++) {
      const mid = (lo + hi) / 2;
      const m = measure(mid);
      if ((m.x1 - m.x0) / 2 <= ax && (m.y1 - m.y0) / 2 <= ay) hi = mid; else lo = mid;
    }
    this.dist = hi;
    // the room fades into the dark a little way beyond the board, however far back the camera is
    const fog = this.scene.fog as THREE.Fog;
    fog.near = hi * 1.15;
    fog.far = hi * 2.8;
    const m = measure(hi);
    const yc = (m.y0 + m.y1) / 2;
    this.offsetY = -(yc * h / 2 + (top - bottom) / 2);
  }

  /** The camera at a distance, turned by the yaw on top of `extra`. */
  private place(d: number, extra: number): void {
    const yaw = this.yaw + extra;
    const flatD = Math.cos(this.tilt) * d;
    this.camera.position.set(Math.sin(yaw) * flatD, Math.sin(this.tilt) * d, Math.cos(yaw) * flatD);
    this.camera.lookAt(0, 0, 0);
  }

  // ————— the pieces —————

  private make(p: number): THREE.Object3D {
    // A holder stands on the square; inside it the model keeps its own placement (the compressed
    // meshes carry an offset that lifts each piece's base to the holder's floor).
    const obj = new THREE.Group();
    const t = this.templates.get(p);
    if (t) {
      const inner = t.clone();
      t.matrixWorld.decompose(inner.position, inner.quaternion, inner.scale);
      obj.add(inner);
    }
    // black's pieces face white; knights turn their heads aside a little, so from a player's
    // chair you see the horse's face three-quarters on rather than a thin sliver
    obj.rotation.y = (p < 0 ? Math.PI : 0) + (Math.abs(p) === KNIGHT ? KNIGHT_TURN : 0);
    return obj;
  }

  /** Put every piece where the board says, at once (a new game, or one picked up again). */
  setPieces(board: ArrayLike<number>, takenByWhite: number[], takenByBlack: number[]): void {
    for (const pc of [...this.pieces, ...this.taken]) pc.obj.removeFromParent();
    this.pieces.length = 0;
    this.taken.length = 0;
    this.dragged = null;
    for (let sq = 0; sq < 64; sq++) {
      const p = board[sq];
      if (!p) continue;
      const obj = this.make(p);
      obj.position.set(sqX(sq), 0, sqZ(sq));
      this.scene.add(obj);
      this.pieces.push({ obj, p, sq, slide: null, then: null });
    }
    for (const p of takenByWhite) this.addTaken(p, true);
    for (const p of takenByBlack) this.addTaken(p, true);
  }

  /** Where the i-th piece taken from a side stands, beside the board (behind its taker on a tall screen). */
  private takenSpot(p: number, i: number): THREE.Vector3 {
    // white's prizes (black pieces) stand on white's side; black's on the other
    const dir = p < 0 ? 1 : -1;
    if (this.tall) {
      const row = Math.floor(i / 10), col = i % 10;
      return new THREE.Vector3(dir * (-4.05 + col * 0.9), 0, dir * (BOARD_HALF + 0.55 + row * 0.7));
    }
    // on white's right, starting nearest white
    const col = Math.floor(i / 9), row = i % 9;
    return new THREE.Vector3(dir * (TAKEN_X + col * 0.7), 0, dir * (4.2 - row * TAKEN_STEP * 1.2));
  }

  /** Put the taken pieces back in their lines (after the screen changes shape). */
  private lineUpTaken(): void {
    const count = { w: 0, b: 0 };
    for (const t of this.taken) {
      const i = t.p > 0 ? count.w++ : count.b++;
      const spot = this.takenSpot(t.p, i);
      if (t.slide) t.slide.to.copy(spot);
      else t.obj.position.copy(spot);
    }
  }

  private addTaken(p: number, instant: boolean, from?: THREE.Object3D): void {
    const same = this.taken.filter(t => Math.sign(t.p) === Math.sign(p)).length;
    const spot = this.takenSpot(p, same);
    const obj = from ?? this.make(p);
    obj.scale.setScalar(TAKEN_SCALE);
    const piece: Piece = { obj, p, sq: -1, slide: null, then: null };
    if (instant || !from) obj.position.copy(spot);
    else piece.slide = { from: obj.position.clone(), to: spot, t: 0, dur: 0.55, hop: 1.4 };
    if (!obj.parent) this.scene.add(obj);
    this.taken.push(piece);
  }

  private at(sq: number): Piece | undefined {
    return this.pieces.find(pc => pc.sq === sq);
  }

  /** Animate a move; resolves when the moving piece has landed. */
  move(a: MoveAnim): Promise<void> {
    const pc = this.at(a.from);
    if (this.dragged) this.dragged = null;
    return new Promise(resolve => {
      if (!pc) { resolve(); return; }
      const victim = a.taken >= 0 ? this.at(a.taken) : undefined;
      const to = new THREE.Vector3(sqX(a.to), 0, sqZ(a.to));
      const knight = Math.abs(pc.p) === KNIGHT;
      const flat = Math.hypot(pc.obj.position.x - to.x, pc.obj.position.z - to.z);
      const held = pc.obj.position.y > 0.05; // dropped from a drag, or lifted when picked
      const dur = held && flat < 0.6 ? 0.2 : Math.min(0.5, 0.18 + flat * 0.05);
      pc.slide = { from: pc.obj.position.clone(), to, t: 0, dur, hop: held ? 0 : knight ? 0.9 : flat > 0.3 ? 0.12 : 0, soft: held };
      if (this.lifted === a.from) this.lifted = -1;
      pc.sq = a.to;
      if (victim) {
        // the taken piece steps off just as the mover arrives
        victim.sq = -2;
        window.setTimeout(() => {
          const i = this.pieces.indexOf(victim);
          if (i >= 0) this.pieces.splice(i, 1);
          victim.obj.scale.setScalar(1);
          this.addTaken(victim.p, false, victim.obj);
        }, dur * 1000 * 0.75);
      }
      if (a.rook) {
        const rook = this.at(a.rook[0]);
        if (rook) {
          rook.sq = a.rook[1];
          const rTo = new THREE.Vector3(sqX(a.rook[1]), 0, sqZ(a.rook[1]));
          rook.slide = { from: rook.obj.position.clone(), to: rTo, t: -0.12, dur, hop: 0.5 };
        }
      }
      pc.then = () => {
        if (a.becomes !== pc.p) {
          // promotion: the pawn becomes its new piece where it stands
          const obj = this.make(a.becomes);
          obj.position.copy(pc.obj.position);
          pc.obj.removeFromParent();
          this.scene.add(obj);
          pc.obj = obj;
          pc.p = a.becomes;
        }
        resolve();
      };
    });
  }

  /** While a piece is dragged, it floats over the board under the pointer (null: let it go). */
  drag(sq: number, point: THREE.Vector3 | null): void {
    if (point === null) {
      if (this.dragged) {
        const d = this.dragged.piece;
        if (d.sq >= 0) d.slide = { from: d.obj.position.clone(), to: new THREE.Vector3(sqX(d.sq), 0, sqZ(d.sq)), t: 0, dur: 0.24, hop: 0, soft: true };
      }
      this.dragged = null;
      return;
    }
    const pc = this.dragged?.piece.sq === sq ? this.dragged.piece : this.at(sq);
    if (!pc) return;
    pc.slide = null;
    this.dragged = { piece: pc, at: point.clone() };
  }

  /** Raise the piece on a square a little (it's been picked up), or none (−1). */
  lift(sq: number): void {
    this.lifted = sq;
  }

  /** Where a point on the screen meets the height a dragged piece floats at, so it stays under the finger. */
  dragPoint(clientX: number, clientY: number): THREE.Vector3 | null {
    this.aim(clientX, clientY);
    const out = new THREE.Vector3();
    const p = this.ray.ray.intersectPlane(this.liftPlane, out);
    if (p) p.y = 0;
    return p;
  }

  /** The square under a point on the screen: the piece hit first (its body may stand over the square behind), or the board. */
  squareAt(clientX: number, clientY: number, piecesFirst = true): number {
    this.aim(clientX, clientY);
    if (piecesFirst) {
      const objs = this.pieces.filter(p => p.sq >= 0 && p !== this.dragged?.piece).map(p => p.obj);
      const hit = this.ray.intersectObjects(objs, true)[0];
      if (hit) {
        let o: THREE.Object3D | null = hit.object;
        while (o && !objs.includes(o)) o = o.parent;
        const pc = this.pieces.find(p => p.obj === o);
        if (pc) return pc.sq;
      }
    }
    const p = this.boardPoint(clientX, clientY);
    if (!p) return -1;
    const f = Math.floor(p.x + 4), r = Math.floor(4 - p.z);
    return f >= 0 && f < 8 && r >= 0 && r < 8 ? r * 8 + f : -1;
  }

  /** Where a square's middle is on the screen (client pixels), for tests. */
  screenOf(sq: number, y = 0): { x: number; y: number } {
    const v = new THREE.Vector3(sqX(sq), y, sqZ(sq)).project(this.camera);
    const r = this.canvas.getBoundingClientRect();
    return { x: r.left + ((v.x + 1) / 2) * r.width, y: r.top + ((1 - v.y) / 2) * r.height };
  }

  /** Where a point on the screen meets the board's surface. */
  boardPoint(clientX: number, clientY: number): THREE.Vector3 | null {
    this.aim(clientX, clientY);
    const out = new THREE.Vector3();
    return this.ray.ray.intersectPlane(this.plane, out);
  }

  private aim(clientX: number, clientY: number): void {
    const r = this.canvas.getBoundingClientRect();
    const x = ((clientX - r.left) / r.width) * 2 - 1;
    const y = -((clientY - r.top) / r.height) * 2 + 1;
    this.camera.updateMatrixWorld();
    this.ray.setFromCamera(new THREE.Vector2(x, y), this.camera);
  }

  // ————— the highlights —————

  setMarks(m: Marks): void {
    const key = JSON.stringify(m);
    if (key === this.marksKey) return;
    this.marksKey = key;
    this.markGroup.clear();
    const put = (sq: number, mat: THREE.Material, scale = 1, lift = 0) => {
      const mesh = new THREE.Mesh(this.squareGeo, mat);
      mesh.position.set(sqX(sq), lift, sqZ(sq));
      mesh.scale.setScalar(scale);
      mesh.renderOrder = 2;
      this.markGroup.add(mesh);
    };
    if (m.last) for (const sq of m.last) put(sq, this.lastMats);
    if (m.check >= 0) put(m.check, this.checkMat, 1.5, 0.001);
    if (m.selected >= 0) put(m.selected, this.selMat);
    if (m.hover >= 0) put(m.hover, this.hoverMat);
    for (const t of m.targets) put(t.sq, t.capture ? this.ringMat : this.dotMat, 1, 0.002);
  }

  // ————— each frame —————

  render(dt: number): void {
    if (this.yawT < 1) {
      this.yawT = Math.min(1, this.yawT + dt / 1.1);
      this.yaw = this.yawFrom + (this.yawTo - this.yawFrom) * ease(this.yawT);
    }
    for (const pc of [...this.pieces, ...this.taken]) {
      const s = pc.slide;
      if (!s) continue;
      s.t += dt / s.dur;
      const t = Math.max(0, Math.min(1, s.t));
      const k = s.soft ? easeOut(t) : ease(t);
      pc.obj.position.lerpVectors(s.from, s.to, k);
      // from its height (a held piece starts in the air) down to the board, with the hop on top
      pc.obj.position.y = s.from.y * (1 - k) + s.to.y * k + Math.sin(Math.PI * k) * s.hop;
      if (s.t >= 1) {
        pc.slide = null;
        pc.obj.position.copy(s.to);
        const then = pc.then;
        pc.then = null;
        then?.();
      }
    }
    // resting pieces: the picked-up one rises a little, the rest settle (smoothly, whatever the frame rate)
    const settle = 1 - Math.exp(-dt * 16);
    for (const pc of this.pieces) {
      if (pc.slide || pc === this.dragged?.piece) continue;
      const y = pc.sq === this.lifted ? PICK_LIFT : 0;
      const o = pc.obj.position;
      if (Math.abs(o.y - y) > 1e-4) o.y += (y - o.y) * settle;
      else o.y = y;
    }
    if (this.dragged) {
      // follow the finger closely but without jitter: a short exponential glide each frame
      const o = this.dragged.piece.obj.position;
      const target = this.dragged.at;
      const follow = 1 - Math.exp(-dt * 30);
      o.x += (target.x - o.x) * follow;
      o.z += (target.z - o.z) * follow;
      o.y += (DRAG_LIFT - o.y) * (1 - Math.exp(-dt * 18));
    }

    const { w, h } = this.size;
    this.place(this.dist, 0);
    this.camera.setViewOffset(w, h, 0, -this.offsetY, w, h);
    this.renderer.render(this.scene, this.camera);
    if (this.frameTex) {
      this.renderer.copyFramebufferToTexture(this.frameTex);
      this.smaa.renderToScreen = true;
      const frame = { texture: this.frameTex } as unknown as THREE.WebGLRenderTarget;
      this.smaa.render(this.renderer, null as unknown as THREE.WebGLRenderTarget, frame, 0, false);
    }
  }

  /** Is anything still moving? (The game waits for the board to settle.) */
  get busy(): boolean {
    return this.yawT < 1 || this.pieces.some(p => p.slide) || this.taken.some(p => p.slide);
  }

  // ————— pictures of the pieces, for the HUD —————

  private shots = new Map<string, string>();
  private shotRenderer: THREE.WebGLRenderer | null = null;

  /** A picture of a piece (white > 0, black < 0), standing, seen a little from above. */
  pieceImage(p: number, size = 64): string {
    const key = `${p}:${size}`;
    const have = this.shots.get(key);
    if (have) return have;
    const t = this.templates.get(p);
    if (!t) return "";
    let r = this.shotRenderer;
    if (!r) {
      r = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
      r.outputColorSpace = THREE.SRGBColorSpace;
      r.toneMapping = THREE.ACESFilmicToneMapping;
      r.setClearColor(0x000000, 0);
      this.shotRenderer = r;
    }
    const s = new THREE.Scene();
    const pm = new THREE.PMREMGenerator(r);
    s.environment = pm.fromScene(new RoomEnvironment(), 0.04).texture;
    s.environmentIntensity = 0.5;
    s.add(new THREE.HemisphereLight("#dfe6ff", "#202848", 0.9));
    const key2 = new THREE.DirectionalLight("#fff4e6", 2.4);
    key2.position.set(-3, 5, 6);
    s.add(key2);
    const obj = this.make(p);
    // the knight shows its profile
    obj.rotation.y = Math.abs(p) === KNIGHT ? (p > 0 ? -Math.PI / 2 : Math.PI / 2) : 0;
    s.add(obj);
    const box = new THREE.Box3().setFromObject(obj);
    const c = box.getCenter(new THREE.Vector3());
    const hgt = box.max.y - box.min.y;
    const cam = new THREE.PerspectiveCamera(22, 1, 0.1, 100);
    const d = (hgt * 0.62) / Math.tan((11 * Math.PI) / 180);
    cam.position.set(0, c.y + d * 0.2, d);
    cam.lookAt(0, c.y, 0);
    r.setPixelRatio(1);
    r.setSize(size, size, false);
    r.render(s, cam);
    const url = r.domElement.toDataURL("image/png");
    s.environment?.dispose();
    pm.dispose();
    this.shots.set(key, url);
    return url;
  }
}
