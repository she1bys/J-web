/**
 * Little interface sounds, made from scratch with the Web Audio API (no audio files).
 * Like a console menu: every hover and press gets a short, soft response.
 */
export type Sfx = "hover" | "press" | "nav" | "on" | "off" | "play" | "boing" | "open" | "close" | "error" | "pick" | "yay";

let ctx: AudioContext | null = null;
let master: GainNode | null = null;
let enabled = true;
let lastHover = 0;

let volume = 0.5;

export function setSoundEnabled(on: boolean): void {
  enabled = on;
}
/** How loud, from 0 to 1. */
export function setSoundVolume(v: number): void {
  volume = v;
  if (master) master.gain.value = v;
}
export const soundEnabled = (): boolean => enabled;

function audio(): AudioContext | null {
  if (!enabled) return null;
  if (!ctx) {
    const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AC) return null;
    ctx = new AC();
    master = ctx.createGain();
    master.gain.value = volume;
    const comp = ctx.createDynamicsCompressor();
    master.connect(comp).connect(ctx.destination);
  }
  if (ctx.state === "suspended") void ctx.resume();
  return ctx;
}

/** A short tone that glides from one pitch to another. */
function tone(o: { from: number; to?: number; at?: number; dur: number; gain: number; type?: OscillatorType; vibrato?: number }): void {
  const c = audio();
  if (!c || !master) return;
  const t = c.currentTime + (o.at ?? 0);
  const osc = c.createOscillator();
  const g = c.createGain();
  osc.type = o.type ?? "sine";
  osc.frequency.setValueAtTime(o.from, t);
  if (o.to) osc.frequency.exponentialRampToValueAtTime(o.to, t + o.dur);
  if (o.vibrato) {
    const lfo = c.createOscillator();
    const depth = c.createGain();
    lfo.frequency.value = 18;
    depth.gain.value = o.vibrato;
    lfo.connect(depth).connect(osc.frequency);
    lfo.start(t);
    lfo.stop(t + o.dur + 0.05);
  }
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(o.gain, t + 0.008);
  g.gain.exponentialRampToValueAtTime(0.0001, t + o.dur);
  osc.connect(g).connect(master);
  osc.start(t);
  osc.stop(t + o.dur + 0.05);
}

/** A puff of filtered noise (whooshes). */
function noise(o: { at?: number; dur: number; gain: number; from: number; to: number }): void {
  const c = audio();
  if (!c || !master) return;
  const t = c.currentTime + (o.at ?? 0);
  const len = Math.ceil(c.sampleRate * o.dur);
  const buf = c.createBuffer(1, len, c.sampleRate);
  const d = buf.getChannelData(0);
  for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
  const src = c.createBufferSource();
  src.buffer = buf;
  const f = c.createBiquadFilter();
  f.type = "bandpass";
  f.Q.value = 1.2;
  f.frequency.setValueAtTime(o.from, t);
  f.frequency.exponentialRampToValueAtTime(o.to, t + o.dur);
  const g = c.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(o.gain, t + o.dur * 0.3);
  g.gain.exponentialRampToValueAtTime(0.0001, t + o.dur);
  src.connect(f).connect(g).connect(master);
  src.start(t);
}

export function sfx(name: Sfx): void {
  if (!enabled) return;
  switch (name) {
    case "hover": {
      const now = performance.now();
      if (now - lastHover < 70) return;
      lastHover = now;
      return tone({ from: 1500 + Math.random() * 120, dur: 0.035, gain: 0.035 });
    }
    case "press":
      return tone({ from: 620, to: 300, dur: 0.09, gain: 0.16, type: "triangle" });
    case "pick":
      return tone({ from: 880, to: 1320, dur: 0.08, gain: 0.12, type: "triangle" });
    case "nav":
      tone({ from: 660, dur: 0.07, gain: 0.08, type: "triangle" });
      return tone({ from: 990, dur: 0.1, gain: 0.08, type: "triangle", at: 0.06 });
    case "on":
      tone({ from: 520, dur: 0.06, gain: 0.1, type: "square" });
      return tone({ from: 780, dur: 0.08, gain: 0.08, type: "square", at: 0.06 });
    case "off":
      tone({ from: 780, dur: 0.06, gain: 0.08, type: "square" });
      return tone({ from: 520, dur: 0.08, gain: 0.08, type: "square", at: 0.06 });
    case "play":
      [523, 659, 784, 1047].forEach((f, i) => tone({ from: f, dur: 0.16, gain: 0.12, type: "triangle", at: i * 0.07 }));
      return noise({ dur: 0.45, gain: 0.05, from: 400, to: 4000, at: 0.05 });
    case "yay":
      [784, 988, 1175, 1568].forEach((f, i) => tone({ from: f, dur: 0.12, gain: 0.08, type: "sine", at: i * 0.05 }));
      return;
    case "boing":
      return tone({ from: 180, to: 520, dur: 0.28, gain: 0.18, type: "sine", vibrato: 30 });
    case "open":
      return noise({ dur: 0.22, gain: 0.08, from: 500, to: 2600 });
    case "close":
      return noise({ dur: 0.18, gain: 0.06, from: 2400, to: 500 });
    case "error":
      tone({ from: 220, dur: 0.1, gain: 0.12, type: "square" });
      return tone({ from: 180, dur: 0.14, gain: 0.12, type: "square", at: 0.11 });
  }
}

/**
 * Sounds for the whole page in one place: a tick when the pointer reaches anything you can
 * press, and a pop when you press it. Elements can choose another sound with data-sfx="…",
 * or none with data-sfx="".
 */
export function wireSounds(root: HTMLElement): void {
  let current: Element | null = null;
  const target = (e: Event) => (e.target as Element | null)?.closest?.("a[href], button, [role=tab], [role=radio], input[type=checkbox], .tilt") ?? null;
  root.addEventListener("pointerover", e => {
    if ((e as PointerEvent).pointerType !== "mouse") return;
    const t = target(e);
    if (t && t !== current && !(t as HTMLButtonElement).disabled) sfx((t as HTMLElement).dataset.hoverSfx as Sfx ?? "hover");
    current = t;
  });
  root.addEventListener("click", e => {
    const t = target(e) as HTMLElement | null;
    if (!t || (t as HTMLButtonElement).disabled) return;
    const name = t.dataset.sfx;
    if (name === "") return;
    sfx((name as Sfx) ?? "press");
  });
}
