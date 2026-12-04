import * as THREE from "three";
import type { Rng } from "../../core/random";
import type { AudioEngine } from "../../audio/AudioEngine";

export type WeatherKind = "clear" | "rain" | "storm";

/** How a map's weather behaves. */
export interface WeatherProfile {
  /** How often it turns wet, 0 (never) to 1 (often). */
  chance: number;
  /** Rain falls as snow (cold maps). */
  snow?: boolean;
}

const BOX = { x: 44, y: 28, z: 44 };
const RAIN_DROPS = 700;
const SNOW_FLAKES = 900;

/**
 * Rain, snow and thunderstorms: falling particles around the camera, a rain sound that's
 * muffled indoors, darker skies, and lightning followed by thunder.
 */
export class Weather {
  kind: WeatherKind = "clear";
  /** 0 = clear … 1 = full rain (eases in and out). */
  amount = 0;
  private timer: number;
  private flashTimer = 0;
  private flash = 0;
  private rain: THREE.LineSegments;
  private snow: THREE.Points;
  private drops: Float32Array;
  private flakes: Float32Array;
  private rainNodes: { gain: GainNode; src: AudioBufferSourceNode } | null = null;

  constructor(
    scene: THREE.Scene,
    private audio: AudioEngine,
    private profile: WeatherProfile,
    private rng: Rng,
  ) {
    this.timer = 120 + rng() * 240;

    this.drops = new Float32Array(RAIN_DROPS * 6);
    for (let i = 0; i < RAIN_DROPS; i++) this.placeDrop(i, Math.random() * BOX.y);
    const rg = new THREE.BufferGeometry();
    rg.setAttribute("position", new THREE.BufferAttribute(this.drops, 3));
    this.rain = new THREE.LineSegments(rg, new THREE.LineBasicMaterial({ color: 0xaecbe8, transparent: true, opacity: 0, depthWrite: false }));
    this.rain.frustumCulled = false;

    this.flakes = new Float32Array(SNOW_FLAKES * 3);
    for (let i = 0; i < SNOW_FLAKES; i++) {
      this.flakes[i * 3] = (Math.random() - 0.5) * BOX.x;
      this.flakes[i * 3 + 1] = Math.random() * BOX.y;
      this.flakes[i * 3 + 2] = (Math.random() - 0.5) * BOX.z;
    }
    const sg = new THREE.BufferGeometry();
    sg.setAttribute("position", new THREE.BufferAttribute(this.flakes, 3));
    this.snow = new THREE.Points(sg, new THREE.PointsMaterial({ color: 0xffffff, size: 4, sizeAttenuation: false, transparent: true, opacity: 0, depthWrite: false }));
    this.snow.frustumCulled = false;
    scene.add(this.rain, this.snow);
  }

  private placeDrop(i: number, y: number): void {
    const x = (Math.random() - 0.5) * BOX.x;
    const z = (Math.random() - 0.5) * BOX.z;
    const d = this.drops;
    d.set([x, y, z, x - 0.05, y - 0.6, z], i * 6);
  }

  /** Change the weather now, for `minutes` (or a random while). */
  set(kind: WeatherKind, minutes?: number): void {
    this.kind = kind;
    this.timer = (minutes ?? (kind === "clear" ? 4 + this.rng() * 6 : 1.5 + this.rng() * 3)) * 60;
    if (kind === "storm") this.flashTimer = 3 + this.rng() * 6;
  }

  get label(): string {
    if (this.kind === "clear") return "clear";
    return this.profile.snow ? (this.kind === "storm" ? "snowstorm" : "snow") : this.kind;
  }

  /**
   * Advance the weather. `covered` = the camera is under a roof (no rain indoors).
   * Returns how much to dim the sky (0–1) and a lightning flash amount (0–1).
   */
  update(dt: number, camera: THREE.Vector3, covered: boolean): { dim: number; flash: number } {
    this.timer -= dt;
    if (this.timer <= 0) {
      if (this.kind !== "clear") this.set("clear");
      else if (this.rng() < this.profile.chance) this.set(this.rng() < 0.3 ? "storm" : "rain");
      else this.set("clear");
    }
    const target = this.kind === "clear" ? 0 : this.kind === "storm" ? 1 : 0.75;
    this.amount += (target - this.amount) * Math.min(1, dt * 0.25);

    // Particles follow the camera; hidden when indoors.
    const show = covered ? 0 : this.amount;
    const snowy = !!this.profile.snow;
    (this.rain.material as THREE.LineBasicMaterial).opacity = snowy ? 0 : show * 0.55;
    (this.snow.material as THREE.PointsMaterial).opacity = snowy ? show * 0.9 : 0;
    this.rain.visible = !snowy && show > 0.01;
    this.snow.visible = snowy && show > 0.01;
    this.rain.position.set(camera.x, camera.y - BOX.y / 2, camera.z);
    this.snow.position.copy(this.rain.position);
    if (this.rain.visible) {
      const fall = 22 * dt;
      for (let i = 0; i < RAIN_DROPS; i++) {
        const o = i * 6;
        this.drops[o + 1] -= fall;
        this.drops[o + 4] -= fall;
        if (this.drops[o + 4] < 0) this.placeDrop(i, BOX.y);
      }
      this.rain.geometry.attributes.position.needsUpdate = true;
    }
    if (this.snow.visible) {
      const t = performance.now() / 1000;
      for (let i = 0; i < SNOW_FLAKES; i++) {
        const o = i * 3;
        this.flakes[o + 1] -= (1.6 + (i % 5) * 0.2) * dt;
        this.flakes[o] += Math.sin(t + i) * 0.4 * dt;
        if (this.flakes[o + 1] < 0) this.flakes[o + 1] = BOX.y;
      }
      this.snow.geometry.attributes.position.needsUpdate = true;
    }

    this.updateSound(covered);

    // Lightning, then thunder a moment later
    this.flash = Math.max(0, this.flash - dt * 3);
    if (this.kind === "storm" && !snowy && this.amount > 0.6) {
      this.flashTimer -= dt;
      if (this.flashTimer <= 0) {
        this.flashTimer = 8 + this.rng() * 18;
        this.flash = 1;
        const delay = 300 + this.rng() * 1500;
        setTimeout(() => this.audio.play("thunder", { volume: covered ? 0.6 : 1 }), delay);
      }
    }
    return { dim: this.amount * (this.kind === "storm" ? 0.5 : 0.35), flash: this.flash };
  }

  /** A steady rain hiss, quieter and duller under a roof. */
  private updateSound(covered: boolean): void {
    const ctx = this.audio.ctx;
    const out = this.audio.ambienceOutput;
    if (!ctx || !out || this.profile.snow) return;
    if (!this.rainNodes && this.amount > 0.02) {
      const len = ctx.sampleRate * 3;
      const buf = ctx.createBuffer(1, len, ctx.sampleRate);
      const d = buf.getChannelData(0);
      for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
      const src = ctx.createBufferSource();
      src.buffer = buf;
      src.loop = true;
      const hp = ctx.createBiquadFilter();
      hp.type = "highpass";
      hp.frequency.value = 450;
      const lp = ctx.createBiquadFilter();
      lp.type = "lowpass";
      lp.frequency.value = 5200;
      const gain = ctx.createGain();
      gain.gain.value = 0;
      src.connect(hp).connect(lp).connect(gain).connect(out);
      src.start();
      this.rainNodes = { gain, src };
    }
    if (this.rainNodes) {
      const level = this.amount * (covered ? 0.12 : 0.3);
      this.rainNodes.gain.gain.setTargetAtTime(level, ctx.currentTime, 0.5);
    }
  }

  dispose(): void {
    if (this.rainNodes && this.audio.ctx) {
      const { gain, src } = this.rainNodes;
      gain.gain.setTargetAtTime(0, this.audio.ctx.currentTime, 0.2);
      setTimeout(() => {
        try {
          src.stop();
        } catch {
          /* already stopped */
        }
        gain.disconnect();
      }, 600);
    }
    for (const o of [this.rain, this.snow]) {
      o.geometry.dispose();
      (o.material as THREE.Material).dispose();
      o.removeFromParent();
    }
  }
}
