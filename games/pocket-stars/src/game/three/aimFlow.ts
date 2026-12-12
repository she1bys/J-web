import * as THREE from "three";
import type { Vec } from "../../core/table";

/**
 * Light along the aiming line: a soft pulse runs from the cue ball down the line to the ghost
 * ball, and as it arrives the ghost ball's ring lights up and swells a touch; then the next. It
 * runs for a few seconds after the aim last moved, then the table goes still again (so a table
 * left alone isn't redrawn: see FrameGate).
 */
const SPEED = 50; // cm/s along the line: an unhurried glide, a few seconds down a long line
const GAP = 25; // cm of quiet after each pulse arrives (half a second)
const RUN = 6; // s it keeps going after the aim moves (long enough to reach the end of a long line)

const VERT = `
varying vec2 vUv;
void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;
const PULSE = `
uniform float uAlpha;
varying vec2 vUv;
void main() {
  vec2 q = vUv * 2.0 - 1.0;
  float a = exp(-q.x * q.x * 3.0) * exp(-q.y * q.y * 6.0);
  float core = exp(-q.x * q.x * 6.0) * exp(-q.y * q.y * 40.0);
  gl_FragColor = vec4(mix(vec3(0.6, 0.88, 1.0), vec3(1.0), core), uAlpha * (0.75 * a + core));
}`;

export class AimFlow {
  readonly group = new THREE.Group();
  private readonly pulse: THREE.Mesh;
  private readonly ring: THREE.Mesh;
  private key = "";
  private movedAt = -Infinity;
  private startAt = 0;

  constructor() {
    this.pulse = new THREE.Mesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), new THREE.ShaderMaterial({
      vertexShader: VERT, fragmentShader: PULSE, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      uniforms: { uAlpha: { value: 0 } },
    }));
    this.pulse.renderOrder = 6;
    this.ring = new THREE.Mesh(new THREE.RingGeometry(0.84, 1.04, 48).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({ color: "#d6f4ff", transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0 }));
    this.ring.renderOrder = 6;
    this.group.add(this.pulse, this.ring);
    this.group.visible = false;
  }

  /** Whether it's moving (and so wants frames drawn). */
  active = false;

  /**
   * This frame's aim (`null`: no line shown, or calm): the line from `from` to `to` (the ghost
   * ball's centre, radius `r`), at `now` s; `px`: cm per screen pixel.
   */
  update(line: { from: Vec; to: Vec; r: number } | null, px: number, now: number): void {
    this.active = false;
    if (!line) { this.group.visible = false; this.key = ""; return; }
    const key = `${line.from.x.toFixed(2)},${line.from.y.toFixed(2)},${line.to.x.toFixed(2)},${line.to.y.toFixed(2)}`;
    if (key !== this.key) {
      // aimed somewhere new: start a pulse now, unless one is already on its way
      if (now - this.movedAt > RUN) this.startAt = now;
      this.key = key;
      this.movedAt = now;
    }
    const since = now - this.movedAt;
    if (since > RUN + 1) { this.group.visible = false; return; }
    this.active = true;
    this.group.visible = true;
    const dx = line.to.x - line.from.x, dy = line.to.y - line.from.y;
    const len = Math.hypot(dx, dy);
    const cycle = len + GAP;
    const d = ((now - this.startAt) * SPEED) % cycle;
    // the last pulse dies away gently after the aim stops moving
    const fade = since < RUN ? 1 : Math.max(0, 1 - (since - RUN));
    const mat = this.pulse.material as THREE.ShaderMaterial;
    if (d < len && len > 1) {
      const u = d / len;
      this.pulse.visible = true;
      this.pulse.position.set(line.from.x + dx * u, 0.2, line.from.y + dy * u);
      this.pulse.rotation.y = -Math.atan2(dy, dx);
      this.pulse.scale.set(Math.min(len * 0.6, 80 * px), 1, 16 * px);
      // (in and out softly at the ends of the line)
      mat.uniforms.uAlpha.value = fade * Math.min(1, d / 10, (len - d) / 6 + 0.35);
    } else this.pulse.visible = false;
    // arriving: the ring lights up and swells, then settles
    const after = d - len;
    const k = after >= 0 ? Math.exp(-after / 14) : 0;
    this.ring.position.set(line.to.x, 0.22, line.to.y);
    const s = line.r * (1 + 0.28 * (1 - k)) ;
    this.ring.scale.set(s, 1, s);
    (this.ring.material as THREE.MeshBasicMaterial).opacity = 0.9 * k * fade;
  }
}
