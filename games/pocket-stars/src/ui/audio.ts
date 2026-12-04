/**
 * Sounds, made on the spot with WebAudio: no recordings. Ball clicks are short bright noise
 * bursts, cushions a soft thud, pockets a low drop and a rattle.
 */

let ctx: AudioContext | null = null;
let master: GainNode | null = null;
let noise: AudioBuffer | null = null;
let enabled = true;
const last: Record<string, number> = {};

export function setSound(on: boolean): void {
  enabled = on;
}

/** Browsers only allow sound after a tap or key press; call this from one. */
export function unlockAudio(): void {
  if (ctx) {
    if (ctx.state === "suspended") void ctx.resume();
    return;
  }
  const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AC) return;
  ctx = new AC();
  master = ctx.createGain();
  master.gain.value = 0.7;
  const comp = ctx.createDynamicsCompressor();
  master.connect(comp).connect(ctx.destination);
  noise = ctx.createBuffer(1, ctx.sampleRate * 0.5, ctx.sampleRate);
  const d = noise.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
}

function ready(kind: string, gap: number): AudioContext | null {
  if (!enabled || !ctx || !master || ctx.state !== "running") return null;
  const now = ctx.currentTime;
  if (now - (last[kind] ?? -1) < gap) return null;
  last[kind] = now;
  return ctx;
}

function burst(c: AudioContext, at: number, length: number, freq: number, q: number, vol: number, type: BiquadFilterType = "bandpass"): void {
  const src = c.createBufferSource();
  src.buffer = noise;
  src.playbackRate.value = 0.8 + Math.random() * 0.4;
  const f = c.createBiquadFilter();
  f.type = type;
  f.frequency.value = freq;
  f.Q.value = q;
  const g = c.createGain();
  g.gain.setValueAtTime(vol, at);
  g.gain.exponentialRampToValueAtTime(0.0001, at + length);
  src.connect(f).connect(g).connect(master!);
  src.start(at, Math.random() * 0.3, length + 0.02);
}

function tone(c: AudioContext, at: number, length: number, from: number, to: number, vol: number, type: OscillatorType = "sine"): void {
  const o = c.createOscillator();
  o.type = type;
  o.frequency.setValueAtTime(from, at);
  o.frequency.exponentialRampToValueAtTime(to, at + length);
  const g = c.createGain();
  g.gain.setValueAtTime(vol, at);
  g.gain.exponentialRampToValueAtTime(0.0001, at + length);
  o.connect(g).connect(master!);
  o.start(at);
  o.stop(at + length + 0.02);
}

const level = (speed: number, full: number) => Math.min(1, Math.max(0.04, speed / full));

/** Two balls meeting. */
export function sfxClack(speed: number): void {
  const c = ready("clack", 0.012);
  if (!c) return;
  const v = level(speed, 500) ** 0.8;
  const t = c.currentTime;
  burst(c, t, 0.035, 3600 + Math.random() * 900, 2.2, 0.9 * v);
  tone(c, t, 0.05, 2300 + Math.random() * 300, 1700, 0.25 * v, "triangle");
}

/** A ball off a cushion. */
export function sfxCushion(speed: number): void {
  const c = ready("cushion", 0.03);
  if (!c) return;
  const v = level(speed, 450);
  const t = c.currentTime;
  burst(c, t, 0.09, 380, 0.9, 0.7 * v, "lowpass");
  tone(c, t, 0.1, 150, 80, 0.45 * v);
}

/** A ball dropping into a pocket. */
export function sfxPocket(speed: number): void {
  const c = ready("pocket", 0.05);
  if (!c) return;
  const v = 0.45 + 0.55 * level(speed, 300);
  const t = c.currentTime;
  tone(c, t, 0.22, 210, 70, 0.6 * v);
  burst(c, t, 0.12, 260, 0.8, 0.5 * v, "lowpass");
  for (let i = 0; i < 3; i++) burst(c, t + 0.07 + i * 0.05 + Math.random() * 0.02, 0.03, 1100 - i * 150, 3, 0.25 * v * (1 - i * 0.25));
}

/** The cue tip striking the cue ball. */
export function sfxCue(power: number): void {
  const c = ready("cue", 0.05);
  if (!c) return;
  const v = 0.25 + 0.75 * power;
  const t = c.currentTime;
  burst(c, t, 0.03, 2600, 1.6, 0.8 * v);
  tone(c, t, 0.06, 520, 240, 0.3 * v, "triangle");
}

/** A button. */
export function sfxTap(): void {
  const c = ready("tap", 0.04);
  if (!c) return;
  tone(c, c.currentTime, 0.05, 900, 700, 0.12, "triangle");
}

/** A win (rising notes) or a loss (falling). */
export function sfxResult(won: boolean): void {
  const c = ready("result", 0.5);
  if (!c) return;
  const notes = won ? [523, 659, 784, 1047] : [440, 392, 330];
  notes.forEach((f, i) => tone(c, c.currentTime + i * 0.12, 0.28, f, f, 0.18, "triangle"));
}
