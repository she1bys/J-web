// Tyre marks on the turf (Joana's Games): where a wheel slides across the floor it leaves a dark, soft-edged stripe of
// flattened grass that fades over several seconds. One pooled mesh of quads, written as a ring (the oldest piece is
// reused first), so nothing is created during play. Render axes, metres (y up).

import * as THREE from 'three';

const SEGMENTS = 2400; // pieces of mark alive at once (the oldest is reused)
const LIFE = 9; // seconds a mark lasts (it fades over the second half)
const STEP = 0.22; // metres of travel per piece
const LIFT = 0.012; // metres above the turf

const VERT = /* glsl */ `
attribute vec3 info; // across (-1 or 1), birth time, strength
uniform float uTime;
uniform float uLife;
varying float vAcross;
varying float vAlpha;
void main() {
  vAcross = info.x;
  float age = uTime - info.y;
  float fade = 1.0 - smoothstep(uLife * 0.35, uLife, age);
  vec4 world = modelMatrix * vec4(position, 1.0);
  // far away the haze covers the turf; let the marks go with it
  float far = 1.0 - smoothstep(45.0, 95.0, distance(world.xyz, cameraPosition));
  vAlpha = info.z * fade * far * step(0.0, age);
  gl_Position = projectionMatrix * viewMatrix * world;
}`;

const FRAG = /* glsl */ `
uniform vec3 uColor;
varying float vAcross;
varying float vAlpha;
void main() {
  // soft at both edges, darkest a little in from each (a tyre's tread presses hardest at its shoulders)
  float a = abs(vAcross);
  float edge = 1.0 - smoothstep(0.55, 1.0, a);
  float tread = 0.8 + 0.2 * smoothstep(0.15, 0.55, a);
  gl_FragColor = vec4(uColor, vAlpha * edge * tread);
}`;

type Track = { on: boolean; x: number; y: number; z: number; ax: number; az: number };

export class Skids {
  readonly mesh: THREE.Mesh;
  private pos: Float32Array;
  private info: Float32Array;
  private posAttr: THREE.BufferAttribute;
  private infoAttr: THREE.BufferAttribute;
  private mat: THREE.ShaderMaterial;
  private head = 0;
  private dirty = false;
  private tracks: Track[] = [];

  constructor(tracks: number) {
    for (let i = 0; i < tracks; i++) this.tracks.push({ on: false, x: 0, y: 0, z: 0, ax: 1, az: 0 });
    this.pos = new Float32Array(SEGMENTS * 4 * 3);
    this.info = new Float32Array(SEGMENTS * 4 * 3);
    for (let i = 0; i < SEGMENTS * 4; i++) this.info[i * 3 + 1] = -1e6; // long gone
    const index = new Uint32Array(SEGMENTS * 6);
    for (let s = 0; s < SEGMENTS; s++) {
      const v = s * 4;
      index.set([v, v + 2, v + 1, v + 1, v + 2, v + 3], s * 6);
    }
    const g = new THREE.BufferGeometry();
    this.posAttr = new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage);
    this.infoAttr = new THREE.BufferAttribute(this.info, 3).setUsage(THREE.DynamicDrawUsage);
    g.setAttribute('position', this.posAttr);
    g.setAttribute('info', this.infoAttr);
    g.setIndex(new THREE.BufferAttribute(index, 1));
    this.mat = new THREE.ShaderMaterial({
      vertexShader: VERT,
      fragmentShader: FRAG,
      uniforms: { uTime: { value: 0 }, uLife: { value: LIFE }, uColor: { value: new THREE.Color().setRGB(0.028, 0.034, 0.016) } },
      transparent: true,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -4,
    });
    this.mesh = new THREE.Mesh(g, this.mat);
    this.mesh.name = 'tyreMarks';
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = -2; // on the turf, under the dust and everything else that is see-through
  }

  /**
   * Feed one wheel's track for this frame. strength 0 lifts the wheel off (the next mark starts fresh).
   * (x, y, z) is where the tyre meets the turf; (ax, az) the car's right, flat on the ground; width in metres.
   */
  feed(track: number, x: number, y: number, z: number, ax: number, az: number, width: number, strength: number, time: number): void {
    const t = this.tracks[track];
    if (!t) return;
    if (strength <= 0.01) {
      t.on = false;
      return;
    }
    const al = Math.hypot(ax, az) || 1;
    ax /= al;
    az /= al;
    if (!t.on) {
      Object.assign(t, { on: true, x, y, z, ax, az });
      return;
    }
    const dx = x - t.x, dz = z - t.z;
    const d = Math.hypot(dx, dz);
    if (d < STEP) return;
    if (d > 3) {
      // a jump in place (a reset, a teleport): start again here
      Object.assign(t, { x, y, z, ax, az });
      return;
    }
    const s = this.head;
    this.head = (this.head + 1) % SEGMENTS;
    const hw = width / 2;
    const p = this.pos, f = this.info, v = s * 12;
    const y0 = t.y + LIFT, y1 = y + LIFT;
    p[v] = t.x - t.ax * hw; p[v + 1] = y0; p[v + 2] = t.z - t.az * hw;
    p[v + 3] = t.x + t.ax * hw; p[v + 4] = y0; p[v + 5] = t.z + t.az * hw;
    p[v + 6] = x - ax * hw; p[v + 7] = y1; p[v + 8] = z - az * hw;
    p[v + 9] = x + ax * hw; p[v + 10] = y1; p[v + 11] = z + az * hw;
    const a = Math.min(1, strength) * 0.42;
    for (let k = 0; k < 4; k++) {
      f[v + k * 3] = k % 2 ? 1 : -1;
      f[v + k * 3 + 1] = time;
      f[v + k * 3 + 2] = a;
    }
    Object.assign(t, { x, y, z, ax, az });
    this.dirty = true;
  }

  update(time: number): void {
    this.mat.uniforms.uTime.value = time;
    if (!this.dirty) return;
    this.dirty = false;
    this.posAttr.needsUpdate = true;
    this.infoAttr.needsUpdate = true;
  }

  /** Lift every wheel (after a reset or teleport): marks already down stay. */
  lift(): void {
    for (const t of this.tracks) t.on = false;
  }

  /** Clear the pitch (a new match). */
  clear(): void {
    this.lift();
    for (let i = 0; i < SEGMENTS * 4; i++) this.info[i * 3 + 1] = -1e6;
    this.infoAttr.needsUpdate = true;
  }
}
