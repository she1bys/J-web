/**
 * The room's sound: a quiet bed under the game, made on the spot (no recordings to load). The club
 * murmurs and somewhere another table clicks; Midnight hums; the neon bar's tubes buzz over a soft
 * chord; the terrace has a breeze and birds; the arctic hall, wind; the royal room, a fire. It
 * fades in and out, and between rooms, and goes quiet while the page is hidden.
 */
import { whenAudio } from "./audio";

/** The whole bed's level, under the table sounds. */
const LEVEL = 0.9;

interface Bed { stop(at: number): void }

let want: string | null = null;
let bus: GainNode | null = null;
let bed: Bed | null = null;
let playing: string | null = null;
let loop: AudioBuffer | null = null;

/** Play this room's sound (null: none). */
export function setAmbience(room: string | null): void {
  want = room;
  whenAudio((c, out) => apply(c, out));
}

function apply(c: AudioContext, out: AudioNode): void {
  if (!bus) {
    bus = c.createGain();
    bus.gain.value = 0;
    bus.connect(out);
    document.addEventListener("visibilitychange", () => {
      if (!bus) return;
      const t = c.currentTime;
      bus.gain.cancelScheduledValues(t);
      bus.gain.setTargetAtTime(document.hidden || !bed ? 0 : LEVEL, t, 0.3);
    });
  }
  if (want === playing) return;
  const t = c.currentTime;
  // the old one fades out as the new one fades in
  bed?.stop(t + 1.5);
  bed = null;
  playing = want;
  if (want) bed = makeBed(want, c, bus);
  bus.gain.cancelScheduledValues(t);
  bus.gain.setTargetAtTime(want && !document.hidden ? LEVEL : 0, t, 0.5);
}

/** Four seconds of soft (pinkish) noise, looped under everything. */
function noiseLoop(c: AudioContext): AudioBuffer {
  if (loop) return loop;
  loop = c.createBuffer(1, c.sampleRate * 4, c.sampleRate);
  const d = loop.getChannelData(0);
  let b0 = 0, b1 = 0, b2 = 0;
  for (let i = 0; i < d.length; i++) {
    const w = Math.random() * 2 - 1;
    b0 = 0.99765 * b0 + w * 0.099; b1 = 0.963 * b1 + w * 0.2965; b2 = 0.57 * b2 + w * 1.0527;
    d[i] = (b0 + b1 + b2 + w * 0.1848) * 0.2;
  }
  return loop;
}

function makeBed(kind: string, c: AudioContext, out: AudioNode): Bed {
  const own: AudioScheduledSourceNode[] = [];
  const timers: number[] = [];
  const mix = c.createGain();
  mix.gain.value = 0;
  mix.gain.setTargetAtTime(1, c.currentTime, 0.6);
  mix.connect(out);

  /** Filtered noise at a level, its loudness (or its filter) drifting slowly. */
  const wash = (type: BiquadFilterType, freq: number, q: number, level: number, drift = 0, rate = 0.1, sweep = 0) => {
    const src = c.createBufferSource();
    src.buffer = noiseLoop(c);
    src.loop = true;
    src.loopStart = Math.random() * 2;
    const f = c.createBiquadFilter();
    f.type = type; f.frequency.value = freq; f.Q.value = q;
    const g = c.createGain();
    g.gain.value = level;
    src.connect(f).connect(g).connect(mix);
    src.start(c.currentTime, Math.random() * 3);
    own.push(src);
    if (drift || sweep) {
      const lfo = c.createOscillator();
      lfo.frequency.value = rate;
      if (drift) { const d = c.createGain(); d.gain.value = drift; lfo.connect(d).connect(g.gain); }
      if (sweep) { const d = c.createGain(); d.gain.value = sweep; lfo.connect(d).connect(f.frequency); }
      lfo.start();
      own.push(lfo);
    }
  };
  /** A steady tone. */
  const tone = (type: OscillatorType, freq: number, level: number, through?: BiquadFilterNode) => {
    const o = c.createOscillator();
    o.type = type; o.frequency.value = freq;
    const g = c.createGain();
    g.gain.value = level;
    (through ? o.connect(through).connect(g) : o.connect(g)).connect(mix);
    o.start();
    own.push(o);
    return g;
  };
  /** Something now and then, every `min` to `max` seconds. */
  const every = (min: number, max: number, f: () => void) => {
    const next = () => { timers.push(window.setTimeout(() => { if (!document.hidden) f(); next(); }, (min + Math.random() * (max - min)) * 1000)); };
    next();
  };
  /** A short sound: a tone falling from f0 to f1, or a burst of noise, in a filter. */
  const blip = (at: number, f0: number, f1: number, dur: number, level: number) => {
    const o = c.createOscillator();
    o.frequency.setValueAtTime(f0, at);
    o.frequency.exponentialRampToValueAtTime(f1, at + dur);
    const g = c.createGain();
    g.gain.setValueAtTime(0.0001, at);
    g.gain.exponentialRampToValueAtTime(level, at + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0001, at + dur);
    o.connect(g).connect(mix);
    o.start(at); o.stop(at + dur + 0.02);
  };
  const crackle = (at: number, level: number) => {
    const src = c.createBufferSource();
    src.buffer = noiseLoop(c);
    const f = c.createBiquadFilter();
    f.type = "highpass"; f.frequency.value = 1400 + Math.random() * 1800;
    const g = c.createGain();
    g.gain.setValueAtTime(level, at);
    g.gain.exponentialRampToValueAtTime(0.0001, at + 0.015 + Math.random() * 0.03);
    src.connect(f).connect(g).connect(mix);
    src.start(at, Math.random() * 3, 0.06);
  };

  switch (kind) {
    case "midnight":
      // the building's hum, and air moving in the vents
      tone("sine", 55, 0.006); tone("sine", 110, 0.003);
      wash("lowpass", 170, 0.7, 0.035, 0.01, 0.05);
      break;
    case "neon": {
      // the tubes buzz; a soft chord hangs in the room
      const lp = c.createBiquadFilter(); lp.type = "lowpass"; lp.frequency.value = 380;
      tone("sawtooth", 120, 0.006, lp);
      const pad = [220, 261.63, 329.63].map(f => tone("triangle", f, 0.0035));
      const lfo = c.createOscillator(); lfo.frequency.value = 0.09;
      const d = c.createGain(); d.gain.value = 0.002;
      lfo.connect(d); for (const g of pad) d.connect(g.gain);
      lfo.start(); own.push(lfo);
      wash("lowpass", 260, 0.7, 0.03, 0.008, 0.07);
      break;
    }
    case "terrace":
      // a breeze, and birds now and then
      wash("bandpass", 600, 0.6, 0.05, 0.02, 0.06, 300);
      every(4, 11, () => {
        const t = c.currentTime;
        const n = 2 + Math.floor(Math.random() * 3);
        const base = 2600 + Math.random() * 900;
        for (let i = 0; i < n; i++) blip(t + i * 0.12, base, base * 1.35, 0.08, 0.012);
      });
      break;
    case "arctic":
      // wind against the hall, and a high hiss of snow
      wash("bandpass", 420, 0.8, 0.07, 0.035, 0.08, 220);
      wash("highpass", 3200, 0.5, 0.006, 0.003, 0.13);
      break;
    case "royal":
      // a fire crackling, and the low talk of the room
      wash("lowpass", 320, 0.6, 0.03, 0.008, 0.11);
      every(0.08, 0.45, () => crackle(c.currentTime, 0.004 + Math.random() * 0.014));
      break;
    default:
      // the club: people talking low, and another table's balls somewhere across the room
      wash("bandpass", 420, 0.7, 0.045, 0.014, 0.13);
      wash("bandpass", 950, 1.1, 0.014, 0.006, 0.21);
      every(5, 14, () => {
        const t = c.currentTime;
        blip(t, 1900, 1500, 0.04, 0.012);
        if (Math.random() < 0.5) blip(t + 0.18 + Math.random() * 0.3, 2100, 1600, 0.035, 0.008);
      });
  }

  return {
    stop(at: number) {
      for (const id of timers) clearTimeout(id);
      mix.gain.cancelScheduledValues(c.currentTime);
      mix.gain.setTargetAtTime(0, c.currentTime, 0.4);
      for (const s of own) { try { s.stop(at); } catch { /* already stopped */ } }
      window.setTimeout(() => mix.disconnect(), Math.max(0, (at - c.currentTime) * 1000) + 200);
    },
  };
}
