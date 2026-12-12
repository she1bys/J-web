/**
 * Little interface sounds, made from scratch with the Web Audio API (no audio files).
 * Like a console dashboard: glassy ticks as you move, a bell-like chime when you choose, a softer
 * falling pair when you go back, an airy whoosh between pages, all in a small, soft room.
 */
export type Sfx = "hover" | "press" | "nav" | "back" | "tab" | "on" | "off" | "play" | "boing" | "open" | "close" | "guide" | "guideClose" | "bump" | "error" | "pick" | "yay";

let ctx: AudioContext | null = null;
let master: GainNode | null = null;
let room: GainNode | null = null;
let enabled = true;
let lastHover = 0;
let hoverStep = 0;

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

/** A short, soft room: decaying noise, a little brighter on the left than the right. */
function impulse(c: AudioContext, seconds: number): AudioBuffer {
  const len = Math.ceil(c.sampleRate * seconds);
  const buf = c.createBuffer(2, len, c.sampleRate);
  for (let ch = 0; ch < 2; ch++) {
    const d = buf.getChannelData(ch);
    for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 3.2);
  }
  return buf;
}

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
    // the room: every sound sends a little into it
    room = ctx.createGain();
    room.gain.value = 0.28;
    const verb = ctx.createConvolver();
    verb.buffer = impulse(ctx, 1.1);
    const dark = ctx.createBiquadFilter();
    dark.type = "lowpass";
    dark.frequency.value = 5200;
    room.connect(verb).connect(dark).connect(master);
  }
  if (ctx.state === "suspended") void ctx.resume();
  return ctx;
}

/** Send a voice to the speakers, and some of it into the room. */
function out(c: AudioContext, node: AudioNode, wet = 1): void {
  node.connect(master!);
  if (room && wet > 0) {
    const send = c.createGain();
    send.gain.value = wet;
    node.connect(send).connect(room);
  }
}

/** A short tone that glides from one pitch to another. */
function tone(o: { from: number; to?: number; at?: number; dur: number; gain: number; type?: OscillatorType; vibrato?: number; wet?: number }): void {
  const c = audio();
  if (!c || !master) return;
  const t = c.currentTime + (o.at ?? 0);
  const osc = c.createOscillator();
  const g = c.createGain();
  // silent from the start: a gain is 1 until its first change, and a voice can begin a fraction
  // of a sample before that change, which is heard as a sharp click
  g.gain.value = 0;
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
  g.gain.exponentialRampToValueAtTime(o.gain, t + 0.006);
  g.gain.exponentialRampToValueAtTime(0.0001, t + o.dur);
  osc.connect(g);
  out(c, g, o.wet ?? 0.6);
  osc.start(t);
  osc.stop(t + o.dur + 0.05);
}

/** A glassy bell: a pure note with two faint, slightly out-of-tune overtones that die away first. */
function chime(freq: number, o: { at?: number; dur?: number; gain: number; wet?: number }): void {
  const dur = o.dur ?? 0.32;
  tone({ from: freq, at: o.at, dur, gain: o.gain, wet: o.wet ?? 1 });
  tone({ from: freq * 2.01, at: o.at, dur: dur * 0.55, gain: o.gain * 0.32, wet: o.wet ?? 1 });
  tone({ from: freq * 3.98, at: o.at, dur: dur * 0.25, gain: o.gain * 0.12, wet: o.wet ?? 1 });
}

/** A puff of filtered noise (whooshes and clicks). */
function noise(o: { at?: number; dur: number; gain: number; from: number; to: number; q?: number; attack?: number; wet?: number; type?: BiquadFilterType }): void {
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
  f.type = o.type ?? "bandpass";
  f.Q.value = o.q ?? 1.2;
  f.frequency.setValueAtTime(o.from, t);
  f.frequency.exponentialRampToValueAtTime(o.to, t + o.dur);
  const g = c.createGain();
  g.gain.value = 0;
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(o.gain, t + Math.max(0.002, o.dur * (o.attack ?? 0.3)));
  g.gain.exponentialRampToValueAtTime(0.0001, t + o.dur);
  src.connect(f).connect(g);
  out(c, g, o.wet ?? 0.5);
  src.start(t);
}

/** The tiny bright click at the front of a press. */
const click = (gain: number, at = 0) => noise({ at, dur: 0.012, gain, from: 5200, to: 4200, q: 0.8, attack: 0.05, wet: 0.2, type: "highpass" });

export function sfx(name: Sfx): void {
  if (!enabled) return;
  switch (name) {
    case "hover": {
      // moving: a glassy tick, stepping between two close notes so a run of moves doesn't drone
      const now = performance.now();
      if (now - lastHover < 55) return;
      lastHover = now;
      hoverStep ^= 1;
      click(0.08);
      return tone({ from: hoverStep ? 2637 : 2794, dur: 0.07, gain: 0.055, wet: 0.7 });
    }
    case "press":
      // choosing (A): a soft thump under a two-note bell
      click(0.09);
      tone({ from: 240, to: 120, dur: 0.07, gain: 0.12, wet: 0 });
      chime(1319, { gain: 0.08, dur: 0.3 });
      return chime(1976, { at: 0.035, gain: 0.06, dur: 0.36 });
    case "pick":
      // a choice in a row (a chip, an option, a key)
      click(0.07);
      return chime(1568, { gain: 0.09, dur: 0.24 });
    case "nav":
      // into something: the choose chime with a short breath of air
      click(0.08);
      noise({ dur: 0.2, gain: 0.035, from: 900, to: 3800, q: 0.9 });
      chime(1175, { gain: 0.08, dur: 0.28 });
      return chime(1760, { at: 0.05, gain: 0.07, dur: 0.34 });
    case "back":
      // back out (B): the same bell, falling and quieter
      click(0.06);
      chime(1568, { gain: 0.06, dur: 0.2 });
      return chime(1047, { at: 0.06, gain: 0.07, dur: 0.3 });
    case "tab":
      // to the next page: an airy whoosh and a light tick as it lands
      noise({ dur: 0.26, gain: 0.07, from: 600, to: 3600, q: 0.7, attack: 0.55 });
      click(0.05, 0.16);
      return tone({ from: 2349, at: 0.16, dur: 0.08, gain: 0.03 });
    case "bump":
      // nowhere further to go: a dull, quiet knock
      return tone({ from: 160, to: 110, dur: 0.07, gain: 0.05, type: "triangle", wet: 0.1 });
    case "on":
      click(0.06);
      chime(988, { gain: 0.06, dur: 0.16 });
      return chime(1480, { at: 0.06, gain: 0.07, dur: 0.24 });
    case "off":
      click(0.06);
      chime(1480, { gain: 0.06, dur: 0.14 });
      return chime(988, { at: 0.06, gain: 0.06, dur: 0.2 });
    case "play":
      // starting a game: a rising, ringing chord on a swell of air
      noise({ dur: 0.6, gain: 0.06, from: 300, to: 4800, q: 0.7, attack: 0.7 });
      [523, 659, 784, 1047, 1319].forEach((f, i) => chime(f, { at: 0.04 + i * 0.06, gain: 0.07, dur: 0.6 }));
      return;
    case "yay":
      [784, 988, 1175, 1568].forEach((f, i) => chime(f, { at: i * 0.05, gain: 0.06, dur: 0.32 }));
      return;
    case "boing":
      return tone({ from: 180, to: 520, dur: 0.28, gain: 0.18, type: "sine", vibrato: 30 });
    case "open":
      // a panel comes up
      noise({ dur: 0.22, gain: 0.06, from: 500, to: 2800, q: 0.9, attack: 0.5 });
      return chime(1760, { at: 0.1, gain: 0.05, dur: 0.26 });
    case "close":
      noise({ dur: 0.18, gain: 0.05, from: 2600, to: 500, q: 0.9 });
      return tone({ from: 1319, to: 880, dur: 0.12, gain: 0.03 });
    case "guide":
      // the guide: a quick rising shimmer, then a bright chord
      noise({ dur: 0.3, gain: 0.07, from: 400, to: 5200, q: 0.8, attack: 0.6 });
      [1047, 1568, 2093].forEach((f, i) => chime(f, { at: 0.08 + i * 0.035, gain: 0.05, dur: 0.42 }));
      return;
    case "guideClose":
      noise({ dur: 0.22, gain: 0.05, from: 4200, to: 500, q: 0.8 });
      chime(1568, { gain: 0.04, dur: 0.16 });
      return chime(1047, { at: 0.05, gain: 0.04, dur: 0.22 });
    case "error":
      tone({ from: 330, dur: 0.1, gain: 0.1, type: "triangle", wet: 0.2 });
      return tone({ from: 247, dur: 0.16, gain: 0.1, type: "triangle", at: 0.1, wet: 0.2 });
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
