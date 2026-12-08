/**
 * Sounds. The table sounds are real recordings of pool balls, a cue, a cushion and a pocket
 * (public-domain recordings from Freesound, credited in the README), cut into one sprite,
 * `public/sounds/pool-2.mp3`. Each hit picks one of several takes and plays it louder, brighter and a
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
  room = makeRoom(ctx, comp);
  loadSprite(ctx);
}

/* ---------- recorded sounds ---------- */

/** Where each take sits in the sprite: [start, length] in seconds (see the README). */
const TAKES: Record<string, [number, number][]> = {
  clack: Array.from({ length: 13 }, (_, i) => [0.12 + i * 0.32, 0.2]),
  cue: Array.from({ length: 4 }, (_, i) => [4.28 + i * 0.42, 0.3]),
  cushion: [[5.96, 0.22]],
  pocket: [[6.3, 0.54]],
};

let sprite: AudioBuffer | null = null;
/** A little of a small room, shared by every recording, so they sound like one table in one room. */
let room: AudioNode | null = null;

function makeRoom(c: AudioContext, out: AudioNode): AudioNode {
  const len = Math.floor(c.sampleRate * 0.7);
  const ir = c.createBuffer(2, len, c.sampleRate);
  for (let ch = 0; ch < 2; ch++) {
    const d = ir.getChannelData(ch);
    let lp = 0;
    for (let i = 0; i < len; i++) {
      const t = i / c.sampleRate;
      lp += (Math.random() * 2 - 1 - lp) * 0.35; // soften it: rooms swallow the highs
      d[i] = lp * Math.exp(-t / 0.13) * (t < 0.012 ? t / 0.012 : 1);
    }
  }
  const conv = c.createConvolver();
  conv.buffer = ir;
  const wet = c.createGain();
  wet.gain.value = 0.16;
  conv.connect(wet).connect(out);
  return conv;
}
const lastTake: Record<string, number> = {};

function loadSprite(c: AudioContext): void {
  fetch(new URL("sounds/pool-2.mp3", document.baseURI).href)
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
  if (room) out.connect(room);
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
  // the ball dropping into the pocket: a soft, low thunk and a bounce or two
  if (sample(c, "pocket", 0.95 * v, 0.45 + 0.35 * v, vary(0.06))) return;
  const t = c.currentTime;
  ring(c, t, 1900 + Math.random() * 200, 0.03, 0.18 * v);
  burst(c, t + 0.05, 0.09, 420, 2.2, 0.75 * v);
  tone(c, t + 0.05, 0.2, 140, 62, 0.7 * v);
}

/**
 * A potted ball reaching its place in the ball return, `roll` seconds from now: a soft knock
 * against the ball in front of it (or, for the first, a duller one against the end stop). The
 * roll itself is near silent, as it is on a real table.
 */
export function sfxTray(roll: number, first: boolean): void {
  const c = ready("tray", 0.04);
  if (!c) return;
  const at = c.currentTime + roll;
  if (sample(c, "clack", first ? 0.2 : 0.26, first ? 0.15 : 0.3, first ? 0.72 : vary(0.04) * 0.86, 0.15, at)) return;
  ring(c, at, first ? 1300 : 2600, 0.04, 0.08);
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

// ————— The menus and moments: a soft wooden mallet in a warm room —————

let hall: AudioNode | null = null;
/** A longer, darker room than the table's, for the interface's few notes to bloom in. */
function uiRoom(c: AudioContext): AudioNode {
  if (hall) return hall;
  const len = Math.floor(c.sampleRate * 1.6);
  const ir = c.createBuffer(2, len, c.sampleRate);
  for (let ch = 0; ch < 2; ch++) {
    const d = ir.getChannelData(ch);
    let lp = 0;
    for (let i = 0; i < len; i++) {
      const t = i / c.sampleRate;
      lp += (Math.random() * 2 - 1 - lp) * 0.18;
      d[i] = lp * Math.exp(-t / 0.42) * (t < 0.02 ? t / 0.02 : 1);
    }
  }
  const conv = c.createConvolver();
  conv.buffer = ir;
  const wet = c.createGain();
  wet.gain.value = 0.28;
  conv.connect(wet).connect(master!);
  hall = conv;
  return conv;
}

/**
 * One soft note, struck like a wooden bar with a felt mallet: a round tone with a faint bright
 * overtone that dies first, no click, a little of the warm room after it.
 */
function mallet(c: AudioContext, at: number, freq: number, decay: number, vol: number, pan = 0): void {
  const out = c.createGain();
  out.gain.value = 1;
  const tone1 = c.createOscillator(), tone4 = c.createOscillator();
  tone1.type = "sine";
  tone4.type = "sine";
  tone1.frequency.value = freq;
  tone4.frequency.value = freq * 3.98; // a bar's overtone, a shade under two octaves up
  const g1 = c.createGain(), g4 = c.createGain();
  g1.gain.setValueAtTime(0.0001, at);
  g1.gain.linearRampToValueAtTime(vol, at + 0.006);
  g1.gain.exponentialRampToValueAtTime(0.0001, at + decay);
  g4.gain.setValueAtTime(0.0001, at);
  g4.gain.linearRampToValueAtTime(vol * 0.14, at + 0.003);
  g4.gain.exponentialRampToValueAtTime(0.0001, at + decay * 0.3);
  const soft = c.createBiquadFilter();
  soft.type = "lowpass";
  soft.frequency.value = 5200;
  tone1.connect(g1).connect(soft);
  tone4.connect(g4).connect(soft);
  let node: AudioNode = soft.connect(out);
  if (pan && c.createStereoPanner) {
    const p = c.createStereoPanner();
    p.pan.value = pan;
    node = node.connect(p);
  }
  node.connect(master!);
  node.connect(uiRoom(c));
  for (const o of [tone1, tone4]) { o.start(at); o.stop(at + decay + 0.05); }
}

/** Moving through a menu: the lightest tick. */
export function sfxMove(): void {
  const c = ready("move", 0.03);
  if (!c) return;
  mallet(c, c.currentTime, 1318.5, 0.09, 0.05);
}

/** A button or a choice: a soft knock. */
export function sfxTap(): void {
  const c = ready("tap", 0.04);
  if (!c) return;
  mallet(c, c.currentTime, 880, 0.22, 0.1);
}

/** Going back: the same knock, a fourth lower. */
export function sfxBack(): void {
  const c = ready("back", 0.04);
  if (!c) return;
  mallet(c, c.currentTime, 659.3, 0.2, 0.09);
}

/** A chat bubble popping up: a tiny two-note pop, a little lower for the other player. */
export function sfxChat(mine: boolean): void {
  const c = ready("chat", 0.15);
  if (!c) return;
  const t = c.currentTime, f = mine ? 1046.5 : 880;
  mallet(c, t, f, 0.12, 0.06, mine ? -0.25 : 0.25);
  mallet(c, t + 0.06, f * 1.25, 0.16, 0.05, mine ? -0.25 : 0.25);
}

/** Money coming in: two small bright notes. */
export function sfxCoins(): void {
  const c = ready("coins", 0.3);
  if (!c) return;
  const t = c.currentTime;
  mallet(c, t, 1568, 0.35, 0.07, -0.2);
  mallet(c, t + 0.085, 2093, 0.5, 0.07, 0.2);
}

/** A win: a warm rising chord, note by note. A loss: two quiet notes falling, kindly. */
export function sfxResult(won: boolean): void {
  const c = ready("result", 0.5);
  if (!c) return;
  const t = c.currentTime;
  if (won) {
    // C major with a ninth on top, then the octave
    [523.3, 659.3, 784, 1174.7, 1046.5].forEach((f, i) => mallet(c, t + i * 0.11, f, i === 4 ? 1.6 : 0.9, 0.11, (i - 2) * 0.15));
  } else {
    mallet(c, t, 440, 0.9, 0.1, -0.1);
    mallet(c, t + 0.22, 349.2, 1.3, 0.1, 0.1);
  }
}
