import * as THREE from "three";
import { R, type Vec } from "../../core/table";
import { colorOf } from "../render";

/**
 * Fast balls leave a faint streak of their own colour behind them, as a camera sees a quick ball
 * blur: from the ball's middle back along its way, longer and brighter the faster it goes, gone
 * below a firm roll. (The cue ball's is white.)
 */
const FROM = 170, FULL = 520; // cm/s: none below, all of it above

const VERT = `
varying vec2 vUv;
void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;
const FRAG = `
uniform vec3 uColor;
uniform float uAlpha;
varying vec2 vUv;
void main() {
  float across = 1.0 - pow(abs(vUv.y * 2.0 - 1.0), 2.0);
  float along = pow(1.0 - vUv.x, 1.6);
  gl_FragColor = vec4(uColor, uAlpha * along * across);
}`;

export class Streaks {
  readonly group = new THREE.Group();
  private readonly geo = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2).translate(0.5, 0, 0);
  private readonly meshes = new Map<number, THREE.Mesh>();

  /** Each ball as it is now (`calm`: none at all). Hides the streaks of balls not given. */
  update(balls: readonly { n: number; p: Vec; v: Vec; pocket: number | null }[], calm: boolean): void {
    const seen = new Set<number>();
    if (!calm) for (const b of balls) {
      if (b.pocket !== null) continue;
      const sp = Math.hypot(b.v.x, b.v.y);
      if (sp < FROM) continue;
      const k = Math.min(1, (sp - FROM) / (FULL - FROM));
      const m = this.mesh(b.n);
      m.position.set(b.p.x, R * 0.55, b.p.y);
      m.rotation.y = -Math.atan2(-b.v.y, -b.v.x);
      m.scale.set(R * (1.2 + 3.2 * k), 1, R * 1.7);
      (m.material as THREE.ShaderMaterial).uniforms.uAlpha.value = 0.12 + 0.3 * k;
      m.visible = true;
      seen.add(b.n);
    }
    for (const [n, m] of this.meshes) if (!seen.has(n)) m.visible = false;
  }

  /** Whether any streak shows. */
  get active(): boolean {
    for (const m of this.meshes.values()) if (m.visible) return true;
    return false;
  }

  private mesh(n: number): THREE.Mesh {
    let m = this.meshes.get(n);
    if (!m) {
      const mat = new THREE.ShaderMaterial({
        vertexShader: VERT, fragmentShader: FRAG, transparent: true, depthWrite: false,
        uniforms: { uColor: { value: new THREE.Color(n === 0 ? "#fffbf0" : colorOf(n)) }, uAlpha: { value: 0 } },
      });
      m = new THREE.Mesh(this.geo, mat);
      m.renderOrder = 2;
      this.meshes.set(n, m);
      this.group.add(m);
    }
    return m;
  }
}
