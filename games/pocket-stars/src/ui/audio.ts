/**
 * Sounds. The table sounds are real recordings of pool balls, a cue, a cushion and a pocket
 * (public-domain recordings from Freesound, credited in the README), cut into one sprite,
 * `public/sounds/pool.mp3`. Each hit picks one of several takes and plays it louder, brighter and a
 * touch higher the harder it is. Until the sprite has loaded (or if it can't), the same sounds are
 * made on the spot with WebAudio, and the menu sounds always are.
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
  loadSprite(ctx);
}

/* ---------- recorded sounds ---------- */

/** Where each take sits in the sprite: [start, length] in seconds (see the README). */
const TAKES: Record<string, [number, number][]> = {
  clack: Array.from({ length: 13 }, (_, i) => [0.12 + i * 0.32, 0.2]),
  cue: Array.from({ length: 4 }, (_, i) => [4.28 + i * 0.42, 0.3]),
  cushion: [[5.96, 0.22]],
  pocket: Array.from({ length: 4 }, (_, i) => [6.3 + i * 0.87, 0.75]),
  drop: [[9.78, 0.4]],
};

let sprite: AudioBuffer | null = null;
const lastTake: Record<string, number> = {};

function loadSprite(c: AudioContext): void {
  fetch(new URL("sounds/pool.mp3", document.baseURI).href)
    .then(r => (r.ok ? r.arrayBuffer() : Promise.reject(new Error(String(r.status)))))
    // the callback form too, for older Safari
    .then(data => new Promise<AudioBuffer>((ok, fail) => {
      const p = c.decodeAudioData(data, ok, fail);
      if (p && typeof p.then === "function") p.then(ok, fail);
    }))
    .then(buf => { sprite = buf; })
    .catch(() => { /* keep the made-up sounds */ });
}

/**
 * Play one take of a recorded sound. `vol` 0..1+, `bright` 0..1 opens a low-pass filter (soft hits
 * are duller), `rate` shifts pitch, `pan` -1..1. False if the recordings aren't ready.
 */
function sample(c: AudioContext, kind: string, vol: number, bright = 1, rate = 1, pan = 0, at = c.currentTime): boolean {
  const takes = TAKES[kind];
  if (!sprite || !takes || !master) return false;
  // never the same take twice in a row
  let i = Math.floor(Math.random() * takes.length);
  if (takes.length > 1 && i === lastTake[kind]) i = (i + 1) % takes.length;
  lastTake[kind] = i;
  const [start, length] = takes[i]!;
  const src = c.createBufferSource();
  src.buffer = sprite;
  src.playbackRate.value = rate;
  const f = c.createBiquadFilter();
  f.type = "lowpass";
  f.frequency.value = 1800 + 16000 * bright * bright;
  f.Q.value = 0.5;
  const g = c.createGain();
  g.gain.value = vol;
  let out: AudioNode = src.connect(f).connect(g);
  if (pan && c.createStereoPanner) {
    const p = c.createStereoPanner();
    p.pan.value = pan;
    out = out.connect(p);
  }
  out.connect(master);
  src.start(at, start, length / rate);
  return true;
}

const vary = (amount: number) => 1 + (Math.random() * 2 - 1) * amount;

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

/** A damped ring at one pitch: the body of a hard ball or the wood of a rail. */
function ring(c: AudioContext, at: number, freq: number, decay: number, vol: number, pan = 0): void {
  const o = c.createOscillator();
  o.type = "sine";
  o.frequency.setValueAtTime(freq, at);
  const g = c.createGain();
  g.gain.setValueAtTime(0.0001, at);
  g.gain.linearRampToValueAtTime(vol, at + 0.0015);
  g.gain.exponentialRampToValueAtTime(0.0001, at + decay);
  const p = c.createStereoPanner ? c.createStereoPanner() : null;
  if (p) p.pan.value = pan;
  o.connect(g);
  (p ? g.connect(p) : g).connect(master!);
  o.start(at);
  o.stop(at + decay + 0.02);
}

/**
 * Two balls meeting: the crisp click of hard resin. A very short bright snap, then two or three
 * high, quickly-dying tones from the balls themselves, a little different each time.
 */
export function sfxClack(speed: number): void {
  const c = ready("clack", 0.01);
  if (!c) return;
  const v = level(speed, 520) ** 0.75;
  if (sample(c, "clack", 1.1 * v, 0.35 + 0.65 * v, vary(0.04) * (0.96 + v * 0.08), (Math.random() - 0.5) * 0.4)) return;
  const t = c.currentTime;
  const pan = (Math.random() - 0.5) * 0.5;
  const pitch = 0.94 + Math.random() * 0.12 + v * 0.06; // harder hits ring a touch higher
  burst(c, t, 0.012, 6500, 0.9, 1.1 * v, "highpass");
  burst(c, t, 0.02, 3400 * pitch, 3, 0.7 * v);
  ring(c, t, 2850 * pitch, 0.045 + v * 0.03, 0.32 * v, pan);
  ring(c, t, 4120 * pitch, 0.03 + v * 0.02, 0.2 * v, pan);
  ring(c, t, 6900 * pitch, 0.018, 0.12 * v, pan);
}

/** A ball off a cushion: a rubbery thump with a little knock from the wood behind it. */
export function sfxCushion(speed: number): void {
  const c = ready("cushion", 0.025);
  if (!c) return;
  const v = level(speed, 450);
  if (sample(c, "cushion", 1.1 * v, 0.5 + 0.5 * v, vary(0.06))) return;
  const t = c.currentTime;
  burst(c, t, 0.06, 520, 0.8, 0.75 * v, "lowpass");
  tone(c, t, 0.12, 125, 72, 0.5 * v);
  ring(c, t + 0.004, 640 + Math.random() * 60, 0.05, 0.12 * v);
}

/**
 * A ball dropping into a pocket: the knock on the pocket's lip, a hollow thud as it falls, and
 * the rumble of it rolling away under the table.
 */
export function sfxPocket(speed: number): void {
  const c = ready("pocket", 0.05);
  if (!c) return;
  const v = 0.5 + 0.5 * level(speed, 300);
  if (sample(c, "pocket", 0.9 * v, 0.7 + 0.3 * v, vary(0.03))) return;
  const t = c.currentTime;
  ring(c, t, 1900 + Math.random() * 200, 0.03, 0.18 * v);
  burst(c, t + 0.05, 0.09, 420, 2.2, 0.75 * v);
  tone(c, t + 0.05, 0.2, 140, 62, 0.7 * v);
  // rolling off down the ball run
  const src = c.createBufferSource();
  src.buffer = noise;
  src.loop = true;
  const f = c.createBiquadFilter();
  f.type = "lowpass";
  f.frequency.value = 340;
  const g = c.createGain();
  g.gain.setValueAtTime(0.0001, t + 0.12);
  g.gain.linearRampToValueAtTime(0.22 * v, t + 0.2);
  g.gain.exponentialRampToValueAtTime(0.0001, t + 0.55);
  src.connect(f).connect(g).connect(master!);
  src.start(t + 0.12);
  src.stop(t + 0.6);
}

/**
 * A potted ball coming out into the return rail: it rolls for `roll` seconds, getting louder as
 * it speeds up, then knocks into the line (or the end stop, for the first one).
 */
export function sfxTray(roll: number, first: boolean): void {
  const c = ready("tray", 0.04);
  if (!c) return;
  const t = c.currentTime;
  const src = c.createBufferSource();
  src.buffer = noise;
  src.loop = true;
  const f = c.createBiquadFilter();
  f.type = "bandpass";
  // a soft rattle along the wires, a little brighter and louder as it gathers speed
  f.frequency.setValueAtTime(560, t);
  f.frequency.linearRampToValueAtTime(1050, t + roll);
  f.Q.value = 0.8;
  const g = c.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(0.03, t + Math.min(0.2, roll * 0.3));
  g.gain.linearRampToValueAtTime(0.06, t + roll * 0.97);
  g.gain.exponentialRampToValueAtTime(0.0001, t + roll + 0.03);
  src.connect(f).connect(g).connect(master!);
  src.start(t);
  src.stop(t + roll + 0.05);
  const at = t + roll;
  if (first ? sample(c, "drop", 0.35, 0.6, vary(0.04), 0, at) : sample(c, "clack", 0.32, 0.45, vary(0.05) * 0.9, 0, at)) return;
  if (first) {
    // the metal stop at the end
    ring(c, at, 1250, 0.18, 0.16);
    ring(c, at, 3170, 0.09, 0.08);
  } else {
    burst(c, at, 0.012, 5200, 0.9, 0.5, "highpass");
    ring(c, at, 2600, 0.05, 0.22);
    ring(c, at, 3900, 0.03, 0.12);
  }
}

/** The cue's leather tip striking the cue ball: a soft, woody tock that brightens with power. */
export function sfxCue(power: number): void {
  const c = ready("cue", 0.05);
  if (!c) return;
  const v = 0.3 + 0.7 * power;
  if (sample(c, "cue", 1.0 * v, 0.45 + 0.55 * power, vary(0.03) * (0.97 + power * 0.06))) return;
  const t = c.currentTime;
  burst(c, t, 0.018, 1500 + power * 1600, 1.4, 0.9 * v);
  ring(c, t, 820 + power * 260, 0.05, 0.3 * v);
  tone(c, t, 0.06, 300, 160, 0.25 * v);
  ring(c, t + 0.002, 2700, 0.025, 0.14 * v);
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
