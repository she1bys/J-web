/**
 * Sounds, made on the spot with WebAudio: no recordings. A piece set down is a short wooden
 * knock; a capture knocks twice, the taken piece rattling away; check rings a small bell.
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
  src.playbackRate.value = 0.85 + Math.random() * 0.3;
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
  g.gain.setValueAtTime(0.0001, at);
  g.gain.exponentialRampToValueAtTime(vol, at + 0.004);
  g.gain.exponentialRampToValueAtTime(0.0001, at + length);
  o.connect(g).connect(master!);
  o.start(at);
  o.stop(at + length + 0.02);
}

/** A piece set down on the wooden board: a hollow knock with a felt-soft start. */
function knock(c: AudioContext, at: number, vol: number, pitch = 1): void {
  burst(c, at, 0.05, 1900 * pitch, 1.4, vol * 0.5);
  burst(c, at, 0.11, 520 * pitch, 3.5, vol * 0.9);
  tone(c, at, 0.09, 260 * pitch, 190 * pitch, vol * 0.55, "sine");
}

export function sfxMove(): void {
  const c = ready("move", 0.05);
  if (!c) return;
  knock(c, c.currentTime, 0.32, 0.95 + Math.random() * 0.1);
}

export function sfxCapture(): void {
  const c = ready("capture", 0.05);
  if (!c) return;
  const t = c.currentTime;
  knock(c, t, 0.4, 1.08);
  // the taken piece knocked over and rolling a little
  knock(c, t + 0.07, 0.16, 1.35);
  burst(c, t + 0.1, 0.16, 2600, 2, 0.05);
}

export function sfxCastle(): void {
  const c = ready("castle", 0.05);
  if (!c) return;
  knock(c, c.currentTime, 0.3, 0.95);
  knock(c, c.currentTime + 0.14, 0.26, 1.1);
}

export function sfxCheck(): void {
  const c = ready("check", 0.2);
  if (!c) return;
  const t = c.currentTime + 0.05;
  tone(c, t, 0.5, 1318, 1310, 0.09, "sine");
  tone(c, t, 0.35, 2636, 2630, 0.03, "sine");
}

export function sfxPromote(): void {
  const c = ready("promote", 0.2);
  if (!c) return;
  [784, 988, 1175].forEach((f, i) => tone(c, c.currentTime + 0.05 + i * 0.07, 0.25, f, f, 0.08, "triangle"));
}

/** Picking a piece up. */
export function sfxLift(): void {
  const c = ready("lift", 0.04);
  if (!c) return;
  burst(c, c.currentTime, 0.04, 3200, 1.2, 0.05);
}

export function sfxIllegal(): void {
  const c = ready("illegal", 0.15);
  if (!c) return;
  tone(c, c.currentTime, 0.12, 220, 180, 0.1, "triangle");
}

export function sfxTap(): void {
  const c = ready("tap", 0.04);
  if (!c) return;
  tone(c, c.currentTime, 0.05, 900, 700, 0.12, "triangle");
}

export function sfxResult(won: boolean | null): void {
  const c = ready("result", 0.5);
  if (!c) return;
  const notes = won === null ? [523, 523, 659] : won ? [523, 659, 784, 1047] : [440, 392, 330];
  notes.forEach((f, i) => tone(c, c.currentTime + i * 0.12, 0.28, f, f, 0.16, "triangle"));
}
