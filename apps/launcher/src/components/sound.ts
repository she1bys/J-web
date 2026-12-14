/**
 * Little interface sounds, made from scratch with the Web Audio API (no audio files).
 * Calm and warm, like an old console dashboard: soft felt-mallet notes in one key (C major,
 * pentatonic), gentle starts, no bright edges, a slow chord that blooms for the bigger moments,
 * all in a dark, quiet room.
 */
export type Sfx = "glide" | "hover" | "press" | "nav" | "back" | "tab" | "on" | "off" | "play" | "boing" | "open" | "close" | "guide" | "guideClose" | "bump" | "error" | "pick" | "yay" | "notify";

let ctx: AudioContext | null = null;
let master: GainNode | null = null;
let room: GainNode | null = null;
let enabled = true;
let lastHover = 0;

let volume = 0.5;
/** The volume setting's levels, from 0 to 1. */
export const VOLUMES = { low: 0.22, medium: 0.5, high: 0.85 } as const;

export function setSoundEnabled(on: boolean): void {
  enabled = on;
}
/** How loud, from 0 to 1. */
export function setSoundVolume(v: number): void {
  volume = v;
  if (master) master.gain.value = v;
}
export const soundEnabled = (): boolean => enabled;

// the notes (Hz)
const C4 = 261.63, E4 = 329.63, G4 = 392, A4 = 440, C5 = 523.25, D5 = 587.33, E5 = 659.25, G5 = 783.99, A5 = 880, C6 = 1046.5;

/** A quiet, dark room: decaying noise. */
function impulse(c: AudioContext, seconds: number): AudioBuffer {
  const len = Math.ceil(c.sampleRate * seconds);
  const buf = c.createBuffer(2, len, c.sampleRate);
  for (let ch = 0; ch < 2; ch++) {
    const d = buf.getChannelData(ch);
    for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 4);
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
    // everything through a soft top: nothing bright or sharp gets out
    const soft = ctx.createBiquadFilter();
    soft.type = "lowpass";
    soft.frequency.value = 3200;
    soft.Q.value = 0.5;
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -20;
    comp.ratio.value = 3;
    master.connect(soft).connect(comp).connect(ctx.destination);
    room = ctx.createGain();
    room.gain.value = 0.22;
    const verb = ctx.createConvolver();
    verb.buffer = impulse(ctx, 1.6);
    const dark = ctx.createBiquadFilter();
    dark.type = "lowpass";
    dark.frequency.value = 1800;
    room.connect(verb).connect(dark).connect(master);
  }
  // (iPhones also leave it "interrupted" after a call or switching apps)
  if (ctx.state !== "running" && ctx.state !== "closed") void ctx.resume();
  return ctx;
}

/** Send a voice to the speakers, and some of it into the room. */
function out(c: AudioContext, node: AudioNode, wet: number): void {
  node.connect(master!);
  if (room && wet > 0) {
    const send = c.createGain();
    send.gain.value = wet;
    node.connect(send).connect(room);
  }
}

/** One sine voice: a gentle rise, then a long, soft fade. */
function tone(o: { from: number; to?: number; at?: number; dur: number; gain: number; attack?: number; type?: OscillatorType; vibrato?: number; wet?: number }): void {
  const c = audio();
  if (!c || !master) return;
  const t = c.currentTime + (o.at ?? 0);
  const osc = c.createOscillator();
  const g = c.createGain();
  // silent from the start: a gain is 1 until its first change, and a voice can begin a fraction
  // of a sample before that change, which is heard as a click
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
  g.gain.exponentialRampToValueAtTime(o.gain, t + (o.attack ?? 0.012));
  g.gain.exponentialRampToValueAtTime(0.0001, t + o.dur);
  osc.connect(g);
  out(c, g, o.wet ?? 0.5);
  osc.start(t);
  osc.stop(t + o.dur + 0.05);
}

/** A soft felt mallet: a round note with a faint, quickly gone woody overtone. */
function mallet(freq: number, o: { at?: number; dur?: number; gain: number; wet?: number }): void {
  const dur = o.dur ?? 0.4;
  tone({ from: freq, at: o.at, dur, gain: o.gain, attack: 0.01, wet: o.wet ?? 0.6 });
  tone({ from: freq * 4, at: o.at, dur: Math.min(0.06, dur * 0.3), gain: o.gain * 0.07, attack: 0.006, wet: 0 });
}

/** A warm chord that blooms slowly and lingers (the guide, starting a game). */
function bloom(notes: number[], o: { at?: number; spread?: number; dur?: number; gain: number }): void {
  notes.forEach((f, i) => {
    const at = (o.at ?? 0) + i * (o.spread ?? 0.05);
    tone({ from: f, at, dur: o.dur ?? 1.1, gain: o.gain, attack: 0.06, wet: 0.9 });
    // a second voice a hair out of tune: the slow shimmer of an old synth pad
    tone({ from: f * 1.003, at, dur: (o.dur ?? 1.1) * 0.9, gain: o.gain * 0.5, attack: 0.08, wet: 0.9 });
  });
}

/** A low, soft breath of air (moving between pages, panels coming and going). */
function air(o: { at?: number; dur: number; gain: number; from: number; to: number }): void {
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
  f.type = "lowpass";
  f.Q.value = 0.7;
  f.frequency.setValueAtTime(o.from, t);
  f.frequency.exponentialRampToValueAtTime(o.to, t + o.dur);
  const g = c.createGain();
  g.gain.value = 0;
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(o.gain, t + o.dur * 0.45);
  g.gain.exponentialRampToValueAtTime(0.0001, t + o.dur);
  src.connect(f).connect(g);
  out(c, g, 0.6);
  src.start(t);
}

/**
 * The intro's chime (vite/intro.ts): a soft note as each letter of the wordmark rises, a chord
 * that blooms as the full stop lands, and a glint as the shine reaches it. Timed against the
 * intro's own animation, so it keeps with the letters however late this is loaded; silent where
 * the browser won't play sound before you've pressed something (the desktop app always can).
 */
export async function introChime(): Promise<void> {
  const c = audio();
  if (!c) return;
  if (c.state !== "running") await Promise.race([c.resume(), new Promise(r => setTimeout(r, 150))]);
  if (c.state !== "running") return;
  // when the letters' animation began, on the page's clock (seconds)
  const begun = document.querySelector("#intro .in-l")?.getAnimations()[0]?.startTime;
  const zero = (typeof begun === "number" ? begun : 0) / 1000;
  const at = (t: number) => zero + t - performance.now() / 1000;
  [C4, E4, G4, A4, C5, D5, E5].forEach((f, i) => {
    const t = at(0.36 + i * 0.06);
    if (t >= 0) mallet(f, { at: t, gain: 0.05, dur: 0.7 });
  });
  const land = at(1.14);
  if (land < -0.1) return;
  air({ at: Math.max(0, land - 0.35), dur: 0.6, gain: 0.03, from: 220, to: 1300 });
  bloom([C4, G4, E5], { at: Math.max(0, land), spread: 0.03, dur: 2.4, gain: 0.028 });
  mallet(C5, { at: Math.max(0, land), gain: 0.07, dur: 0.9 });
  const glint = at(1.66);
  mallet(G5, { at: Math.max(0, glint), gain: 0.035, dur: 0.6 });
  mallet(C6, { at: Math.max(0, glint) + 0.08, gain: 0.03, dur: 0.8 });
}

let lastSound = 0;

export function sfx(name: Sfx): void {
  if (!enabled) return;
  const now = performance.now();
  // (a notification right after another sound, such as the one for what you just did, stays quiet)
  if (name === "notify" && now - lastSound < 250) return;
  if (name !== "hover") lastSound = now;
  switch (name) {
    case "notify":
      // a message slides up: two warm notes, rising, and a soft bloom under them
      mallet(A5, { gain: 0.05, dur: 0.4 });
      mallet(E5 * 2, { at: 0.09, gain: 0.04, dur: 0.6 });
      return bloom([A4, E5], { at: 0.05, spread: 0.03, dur: 0.9, gain: 0.02 });
    case "glide":
      // the intro's wordmark gliding to its corner: a breath of air, one note as it lands
      air({ dur: 0.6, gain: 0.03, from: 900, to: 260 });
      return mallet(E5, { at: 0.55, gain: 0.04, dur: 0.5 });
    case "hover": {
      // moving: a small, soft "tup"
      const now = performance.now();
      if (now - lastHover < 60) return;
      lastHover = now;
      return tone({ from: E5, to: E5 * 0.97, dur: 0.1, gain: 0.05, attack: 0.008, wet: 0.35 });
    }
    case "press":
      // choosing (A): two soft notes up a fifth
      mallet(C5, { gain: 0.1, dur: 0.35 });
      return mallet(G5, { at: 0.06, gain: 0.08, dur: 0.45 });
    case "pick":
      return mallet(G5, { gain: 0.08, dur: 0.3 });
    case "nav":
      // into something: up a fifth, with a little air
      air({ dur: 0.3, gain: 0.025, from: 300, to: 1200 });
      mallet(D5, { gain: 0.09, dur: 0.35 });
      return mallet(A5, { at: 0.07, gain: 0.07, dur: 0.5 });
    case "back":
      // back out (B): the same two notes, falling, quieter
      mallet(G5, { gain: 0.07, dur: 0.3 });
      return mallet(C5, { at: 0.07, gain: 0.08, dur: 0.45 });
    case "tab":
      // to the next page: a slow breath and one round note as it lands
      air({ dur: 0.34, gain: 0.04, from: 250, to: 1100 });
      return mallet(E5, { at: 0.14, gain: 0.05, dur: 0.35 });
    case "bump":
      // nowhere further to go: a low, muffled knock
      return tone({ from: 150, to: 120, dur: 0.09, gain: 0.05, attack: 0.006, wet: 0.1 });
    case "on":
      mallet(E5, { gain: 0.07, dur: 0.25 });
      return mallet(A5, { at: 0.06, gain: 0.06, dur: 0.35 });
    case "off":
      mallet(A5, { gain: 0.05, dur: 0.25 });
      return mallet(E5, { at: 0.06, gain: 0.06, dur: 0.35 });
    case "play":
      // starting a game: a rising arpeggio over a chord that blooms
      air({ dur: 0.8, gain: 0.04, from: 200, to: 1400 });
      [C4, E4, G4, C5, E5].forEach((f, i) => mallet(f, { at: i * 0.07, gain: 0.08, dur: 0.7 }));
      return bloom([C4, G4, E5], { at: 0.05, spread: 0.02, dur: 1.4, gain: 0.035 });
    case "yay":
      [E5, G5, C6].forEach((f, i) => mallet(f, { at: i * 0.08, gain: 0.07, dur: 0.5 }));
      return;
    case "boing":
      return tone({ from: 180, to: 520, dur: 0.28, gain: 0.14, vibrato: 30 });
    case "open":
      // a panel comes up
      air({ dur: 0.3, gain: 0.035, from: 250, to: 1000 });
      return mallet(G5, { at: 0.1, gain: 0.05, dur: 0.4 });
    case "close":
      air({ dur: 0.26, gain: 0.03, from: 1000, to: 250 });
      return mallet(C5, { at: 0.04, gain: 0.04, dur: 0.3 });
    case "guide":
      // the guide: a soft breath and a warm chord that blooms
      air({ dur: 0.45, gain: 0.04, from: 200, to: 1200 });
      return bloom([C4, G4, C5, E5], { at: 0.04, spread: 0.045, dur: 1.2, gain: 0.04 });
    case "guideClose":
      air({ dur: 0.3, gain: 0.03, from: 1000, to: 200 });
      mallet(E5, { gain: 0.045, dur: 0.3 });
      return mallet(C5, { at: 0.07, gain: 0.05, dur: 0.4 });
    case "error":
      // a soft, low "uh-uh"
      tone({ from: A4, dur: 0.16, gain: 0.08, attack: 0.01, wet: 0.3 });
      return tone({ from: E4, dur: 0.26, gain: 0.08, attack: 0.01, at: 0.13, wet: 0.3 });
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
