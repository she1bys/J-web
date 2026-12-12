import * as THREE from "three";
import { R, type Vec } from "../../core/table";
import { colorOf } from "../render";

/**
 * Fast balls leave a soft trail of their own colour behind them, as a camera sees a quick ball
 * blur: it follows the way the ball really came (round a cushion, along a curve), tapers to
 * nothing at its tail, and is longer and brighter the faster the ball goes. As a ball slows the
 * trail draws in after it rather than vanishing. (The cue ball's is white.)
 */
const FROM = 170, FULL = 520; // cm/s: no trail below, all of it above
const MAX = 28; // points kept per trail
const VERT = `
attribute float aT;
attribute float aSide;
varying float vT;
varying float vSide;
void main() { vT = aT; vSide = aSide; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;
const FRAG = `
uniform vec3 uColor;
uniform float uAlpha;
varying float vT;
varying float vSide;
void main() {
  float across = 1.0 - vSide * vSide;
  float along = pow(1.0 - vT, 1.5);
  // a brighter, whiter core near the ball
  vec3 c = mix(uColor, vec3(1.0), 0.35 * (1.0 - vT) * across);
  gl_FragColor = vec4(c, uAlpha * along * across * across);
}`;

interface Trail {
  mesh: THREE.Mesh;
  pts: Vec[];
  /** Its length now (cm), easing towards what the ball's speed asks for. */
  len: number;
  alpha: number;
}

export class Streaks {
  readonly group = new THREE.Group();
  private readonly trails = new Map<number, Trail>();

  /** Each ball as it is now (`calm`: none at all), `dt` s since the last call. */
  update(balls: readonly { n: number; p: Vec; v: Vec; pocket: number | null }[], calm: boolean, dt = 1 / 60): void {
    const on = new Set<number>();
    if (!calm) for (const b of balls) {
      const t = this.trails.get(b.n);
      if (b.pocket !== null) { if (t) this.clear(t); continue; }
      const sp = Math.hypot(b.v.x, b.v.y);
      if (sp < FROM && (!t || t.len < 0.5)) { if (t) this.clear(t); continue; }
      const k = Math.max(0, Math.min(1, (sp - FROM) / (FULL - FROM)));
      const trail = t ?? this.trail(b.n);
      const last = trail.pts[0];
      // (a ball put somewhere else, by an undo or by hand: start again)
      if (last && Math.hypot(b.p.x - last.x, b.p.y - last.y) > 40) trail.pts.length = 0;
      if (!last || Math.hypot(b.p.x - last.x, b.p.y - last.y) > 0.6) trail.pts.unshift({ x: b.p.x, y: b.p.y });
      else trail.pts[0] = { x: b.p.x, y: b.p.y };
      const want = sp < FROM ? 0 : R * (1.6 + 5 * k);
      trail.len += (want - trail.len) * (1 - Math.exp(-dt * (want > trail.len ? 30 : 9)));
      trail.alpha += ((sp < FROM ? 0 : 0.16 + 0.34 * k) - trail.alpha) * (1 - Math.exp(-dt * 12));
      this.build(trail);
      on.add(b.n);
    }
    for (const [n, t] of this.trails) if (!on.has(n)) this.clear(t);
  }

  /** Whether any trail shows. */
  get active(): boolean {
    for (const t of this.trails.values()) if (t.mesh.visible) return true;
    return false;
  }

  private clear(t: Trail): void {
    t.mesh.visible = false;
    t.pts.length = 0;
    t.len = 0;
    t.alpha = 0;
  }

  /** The strip along the trail's points, cut to its length, wider at the ball and tapering. */
  private build(t: Trail): void {
    // walk back from the ball until the length is used up
    const path: Vec[] = [t.pts[0]];
    let left = t.len;
    for (let i = 1; i < t.pts.length && left > 0; i++) {
      const a = t.pts[i - 1], b = t.pts[i];
      const d = Math.hypot(b.x - a.x, b.y - a.y);
      if (d >= left) { const u = left / d; path.push({ x: a.x + (b.x - a.x) * u, y: a.y + (b.y - a.y) * u }); left = 0; }
      else { path.push(b); left -= d; }
    }
    t.pts.length = Math.min(t.pts.length, Math.max(path.length + 1, 2), MAX);
    if (path.length < 2 || t.len < 0.5) { t.mesh.visible = false; return; }
    const geo = t.mesh.geometry as THREE.BufferGeometry;
    const pos = geo.getAttribute("position") as THREE.BufferAttribute;
    const at = geo.getAttribute("aT") as THREE.BufferAttribute;
    let total = 0;
    for (let i = 1; i < path.length; i++) total += Math.hypot(path[i].x - path[i - 1].x, path[i].y - path[i - 1].y);
    let run = 0;
    for (let i = 0; i < path.length; i++) {
      if (i) run += Math.hypot(path[i].x - path[i - 1].x, path[i].y - path[i - 1].y);
      const p = path[i], q = path[Math.min(i + 1, path.length - 1)], o = path[Math.max(i - 1, 0)];
      let dx = q.x - o.x, dy = q.y - o.y;
      const l = Math.hypot(dx, dy) || 1;
      dx /= l; dy /= l;
      const u = total > 0 ? run / total : 0;
      const half = R * 0.85 * (1 - 0.55 * u);
      pos.setXYZ(i * 2, p.x - dy * half, 0, p.y + dx * half);
      pos.setXYZ(i * 2 + 1, p.x + dy * half, 0, p.y - dx * half);
      at.setX(i * 2, u); at.setX(i * 2 + 1, u);
    }
    pos.needsUpdate = at.needsUpdate = true;
    geo.setDrawRange(0, (path.length - 1) * 6);
    (t.mesh.material as THREE.ShaderMaterial).uniforms.uAlpha.value = t.alpha;
    t.mesh.visible = true;
  }

  private trail(n: number): Trail {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(new Float32Array(MAX * 2 * 3), 3).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute("aT", new THREE.BufferAttribute(new Float32Array(MAX * 2), 1).setUsage(THREE.DynamicDrawUsage));
    const side = new Float32Array(MAX * 2);
    for (let i = 0; i < MAX; i++) { side[i * 2] = -1; side[i * 2 + 1] = 1; }
    geo.setAttribute("aSide", new THREE.BufferAttribute(side, 1));
    const index: number[] = [];
    for (let i = 0; i + 1 < MAX; i++) { const a = i * 2; index.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
    geo.setIndex(index);
    const mat = new THREE.ShaderMaterial({
      vertexShader: VERT, fragmentShader: FRAG, transparent: true, depthWrite: false, side: THREE.DoubleSide,
      uniforms: { uColor: { value: new THREE.Color(n === 0 ? "#fffbf0" : colorOf(n)) }, uAlpha: { value: 0 } },
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.y = R * 0.5;
    mesh.renderOrder = 2;
    mesh.frustumCulled = false;
    mesh.visible = false;
    this.group.add(mesh);
    const t: Trail = { mesh, pts: [], len: 0, alpha: 0 };
    this.trails.set(n, t);
    return t;
  }
}
