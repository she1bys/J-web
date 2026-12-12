import * as THREE from "three";

/**
 * Small, short-lived touches on the table: a puff of blue chalk off the cue tip as it strikes,
 * and a quick glow where the first two balls meet on a hard shot (a break). World axes as in
 * table3d.ts: X = table x, Z = table y, Y up, centimetres. Each lives under a second.
 */

const PUFF_LIFE = 0.7; // s
const PUFF_N = 40;
const FLASH_LIFE = 0.28;

interface Puff { pts: THREE.Points; vel: Float32Array; born: number }
interface Flash { sprite: THREE.Sprite; born: number; size: number; strength: number }
interface Ring { waves: THREE.Mesh[]; glow: THREE.Sprite; sparks: THREE.Points | null; vel: Float32Array; born: number; r: number; strength: number }
const RING_LIFE = 0.9;
/** A soft band of light (a shockwave on the cloth): bright at its middle, feathered both ways. */
const WAVE_VERT = `
varying vec2 vUv;
void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;
const WAVE_FRAG = `
uniform vec3 uColor;
uniform float uAlpha;
uniform float uWidth;
varying vec2 vUv;
void main() {
  float d = length(vUv * 2.0 - 1.0);
  float x = (d - 0.78) / uWidth;
  float band = exp(-x * x) * smoothstep(1.0, 0.92, d);
  // and a faint warmth filling in behind the wave
  float fill = 0.18 * smoothstep(0.8, 0.0, d);
  gl_FragColor = vec4(uColor, uAlpha * (band + fill));
}`;

let dotTex: THREE.Texture | null = null;
let glowTex: THREE.Texture | null = null;
let waveGeo: THREE.PlaneGeometry | null = null;

/** A soft round speck (the chalk) and a soft glow (the flash), drawn once. */
function radial(stops: [number, string][]): THREE.Texture {
  const c = document.createElement("canvas");
  c.width = c.height = 64;
  const g = c.getContext("2d")!;
  const grad = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  for (const [at, col] of stops) grad.addColorStop(at, col);
  g.fillStyle = grad;
  g.fillRect(0, 0, 64, 64);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export class Effects {
  readonly group = new THREE.Group();
  private puffs: Puff[] = [];
  private flashes: Flash[] = [];
  private rings: Ring[] = [];

  /** Anything still showing (the table must keep being drawn). */
  get active(): boolean {
    return this.puffs.length > 0 || this.flashes.length > 0 || this.rings.length > 0;
  }

  /**
   * Chalk off the tip: `at` where the tip met the ball, `dir` the way the cue was going (unit,
   * on the table), `power` 0–1 (a harder strike throws more, further).
   */
  puff(at: THREE.Vector3, dir: THREE.Vector2, power: number, now: number, random: () => number = Math.random): void {
    dotTex ??= radial([[0, "rgba(255,255,255,1)"], [0.45, "rgba(255,255,255,.55)"], [1, "rgba(255,255,255,0)"]]);
    const n = Math.round(PUFF_N * (0.5 + 0.5 * Math.min(1, power * 1.5)));
    const pos = new Float32Array(n * 3);
    const vel = new Float32Array(n * 3);
    const col = new Float32Array(n * 3);
    const blue = new THREE.Color("#6f9fff"), pale = new THREE.Color("#eef4ff"), c = new THREE.Color();
    for (let i = 0; i < n; i++) {
      pos.set([at.x, at.y, at.z], i * 3);
      // mostly back off the ball and up, spread sideways: the tip bounces the dust out of the contact
      const side = (random() - 0.5) * 2.6, up = 0.2 + random() * 0.7, back = -0.1 - random() * 0.6;
      const speed = (10 + 26 * random()) * (0.6 + power);
      const vx = dir.x * back - dir.y * side, vz = dir.y * back + dir.x * side;
      const l = Math.hypot(vx, up, vz) || 1;
      vel.set([(vx / l) * speed, (up / l) * speed, (vz / l) * speed], i * 3);
      c.copy(blue).lerp(pale, random() * 0.7);
      col.set([c.r, c.g, c.b], i * 3);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    geo.setAttribute("color", new THREE.BufferAttribute(col, 3));
    const mat = new THREE.PointsMaterial({ size: 2.2, map: dotTex, vertexColors: true, transparent: true, depthWrite: false, opacity: 0.95 });
    const pts = new THREE.Points(geo, mat);
    pts.frustumCulled = false;
    this.group.add(pts);
    this.puffs.push({ pts, vel, born: now });
  }

  /** A glow where two balls meet: `strength` 0–1 sizes and brightens it. */
  flash(at: THREE.Vector3, strength: number, now: number): void {
    glowTex ??= radial([[0, "rgba(255,252,240,1)"], [0.2, "rgba(255,240,210,.85)"], [0.5, "rgba(255,226,180,.3)"], [1, "rgba(255,220,170,0)"]]);
    const mat = new THREE.SpriteMaterial({ map: glowTex, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, depthTest: false, opacity: 0 });
    const sprite = new THREE.Sprite(mat);
    sprite.renderOrder = 10; // over the balls it lights
    sprite.position.copy(at);
    this.group.add(sprite);
    this.flashes.push({ sprite, born: now, size: 10 + 16 * strength, strength: 0.75 + 0.25 * strength });
  }

  /**
   * A ball gone in: a ring of warm light spreads out over the cloth from the pocket at `at`
   * (radius `r`), with a glow in the hole, and fades (`strength` 0–1: brighter for a firm pot).
   */
  ring(at: THREE.Vector3, r: number, strength: number, now: number): void {
    glowTex ??= radial([[0, "rgba(255,252,240,1)"], [0.2, "rgba(255,240,210,.85)"], [0.5, "rgba(255,226,180,.3)"], [1, "rgba(255,220,170,0)"]]);
    // two waves, the second a beat behind and narrower, like a ripple's echo
    const waves = [0.16, 0.09].map(width => {
      const w = new THREE.Mesh(waveGeo ??= new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2), new THREE.ShaderMaterial({
        vertexShader: WAVE_VERT, fragmentShader: WAVE_FRAG, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
        uniforms: { uColor: { value: new THREE.Color("#ffb85c") }, uAlpha: { value: 0 }, uWidth: { value: width } },
      }));
      w.position.copy(at);
      w.renderOrder = 9;
      w.scale.setScalar(0.001);
      return w;
    });
    const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, color: "#ffc070", transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, opacity: 0 }));
    glow.position.copy(at).setY(at.y + 1);
    glow.renderOrder = 9;
    this.group.add(...waves, glow);
    // a firm pot throws a few gold sparks up out of the pocket, which arc and fall back
    let sparks: THREE.Points | null = null;
    const n = strength > 0.35 ? Math.round(6 + 12 * strength) : 0;
    const vel = new Float32Array(n * 3);
    if (n) {
      dotTex ??= radial([[0, "rgba(255,255,255,1)"], [0.45, "rgba(255,255,255,.55)"], [1, "rgba(255,255,255,0)"]]);
      const pos = new Float32Array(n * 3);
      for (let i = 0; i < n; i++) {
        const a = Math.random() * Math.PI * 2, out = 8 + Math.random() * 22;
        pos.set([at.x, at.y + 1, at.z], i * 3);
        vel.set([Math.cos(a) * out, 30 + Math.random() * 45 * (0.5 + strength), Math.sin(a) * out], i * 3);
      }
      const geo = new THREE.BufferGeometry();
      geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
      sparks = new THREE.Points(geo, new THREE.PointsMaterial({ size: 1.6, map: dotTex, color: "#ffd27a", transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 1 }));
      sparks.frustumCulled = false;
      sparks.renderOrder = 10;
      this.group.add(sparks);
    }
    this.rings.push({ waves, glow, sparks, vel, born: now, r, strength: 0.6 + 0.4 * strength });
  }

  /** Move them on to `now` (seconds); `dt` since the last frame. */
  update(now: number, dt: number): void {
    for (const p of this.puffs) {
      const age = now - p.born;
      const pos = p.pts.geometry.getAttribute("position") as THREE.BufferAttribute;
      const drag = Math.exp(-dt * 4);
      for (let i = 0; i < p.vel.length; i += 3) {
        p.vel[i] *= drag; p.vel[i + 2] *= drag;
        p.vel[i + 1] = p.vel[i + 1] * drag - 6 * dt; // settling slowly
        pos.array[i] += p.vel[i] * dt;
        pos.array[i + 1] = Math.max(0.2, pos.array[i + 1] + p.vel[i + 1] * dt);
        pos.array[i + 2] += p.vel[i + 2] * dt;
      }
      pos.needsUpdate = true;
      const k = Math.min(1, age / PUFF_LIFE);
      const mat = p.pts.material as THREE.PointsMaterial;
      mat.opacity = 0.95 * (1 - k) * (1 - k);
      mat.size = 2.2 + 3.3 * k; // spreading as it thins
    }
    for (const f of this.flashes) {
      const k = Math.min(1, (now - f.born) / FLASH_LIFE);
      const s = f.size * (0.5 + 0.8 * Math.sqrt(k));
      f.sprite.scale.set(s, s, 1);
      (f.sprite.material as THREE.SpriteMaterial).opacity = f.strength * (k < 0.15 ? k / 0.15 : (1 - k) / 0.85);
    }
    for (const g of this.rings) {
      const k = Math.min(1, (now - g.born) / RING_LIFE);
      g.waves.forEach((w, i) => {
        const kk = Math.max(0, Math.min(1, (now - g.born - i * 0.12) / (RING_LIFE - i * 0.12)));
        const out = 1 - (1 - kk) ** 3; // quick, then easing
        const s = g.r * (0.8 + (2.6 - i * 0.7) * out);
        w.scale.set(s, 1, s);
        (w.material as THREE.ShaderMaterial).uniforms.uAlpha.value = kk === 0 ? 0 : g.strength * (i ? 0.55 : 0.95) * (kk < 0.08 ? kk / 0.08 : (1 - kk) ** 1.6);
      });
      if (g.sparks) {
        const pos = g.sparks.geometry.getAttribute("position") as THREE.BufferAttribute;
        for (let i = 0; i < g.vel.length; i += 3) {
          g.vel[i + 1] -= 160 * dt;
          pos.array[i] += g.vel[i] * dt;
          pos.array[i + 1] = Math.max(0.3, pos.array[i + 1] + g.vel[i + 1] * dt);
          pos.array[i + 2] += g.vel[i + 2] * dt;
        }
        pos.needsUpdate = true;
        const m = g.sparks.material as THREE.PointsMaterial;
        m.opacity = (1 - k) ** 1.3;
        m.size = 1.6 * (1 - 0.5 * k);
      }
      const out = 1 - (1 - k) ** 3;
      const gs = g.r * (2.2 + 1.2 * out);
      g.glow.scale.set(gs, gs, 1);
      (g.glow.material as THREE.SpriteMaterial).opacity = g.strength * 0.55 * (k < 0.1 ? k / 0.1 : (1 - k) ** 2);
    }
    this.rings = this.rings.filter(g => {
      if (now - g.born < RING_LIFE) return true;
      this.group.remove(...g.waves, g.glow);
      for (const w of g.waves) (w.material as THREE.Material).dispose();
      g.glow.material.dispose();
      if (g.sparks) { this.group.remove(g.sparks); g.sparks.geometry.dispose(); (g.sparks.material as THREE.Material).dispose(); }
      return false;
    });
    this.puffs = this.puffs.filter(p => {
      if (now - p.born < PUFF_LIFE) return true;
      this.group.remove(p.pts);
      p.pts.geometry.dispose();
      (p.pts.material as THREE.Material).dispose();
      return false;
    });
    this.flashes = this.flashes.filter(f => {
      if (now - f.born < FLASH_LIFE) return true;
      this.group.remove(f.sprite);
      f.sprite.material.dispose();
      return false;
    });
  }
}
