/**
 * Music behind the dashboard: "Hypnotic Chill" by cynicmusic (CC0, OpenGameArt), quiet and looping.
 * Browsers keep sound off until the first click, key or touch, so it fades in then. It goes quiet
 * while the tab is hidden, fades out when a game starts in this tab, and follows the Sounds and
 * Music settings.
 */

export const MUSIC_CREDIT = { title: "Hypnotic Chill", by: "cynicmusic", licence: "CC0", url: "https://opengameart.org/content/hypnotic-chill-extended-4-minute-mix" };

const LEVEL = 0.32; // quiet: it's a backdrop
const FADE_IN = 2400;
const FADE_OUT = 700;

let el: HTMLAudioElement | null = null;
let wanted = false; // the settings allow it
let unlocked = false; // the page has had its first click, key or touch
let fadeRaf = 0;

function player(): HTMLAudioElement | null {
  if (el) return el;
  const a = new Audio();
  if (!a.canPlayType('audio/ogg; codecs="opus"')) return null;
  a.src = new URL("audio/hypnotic_chill.opus", document.baseURI).href;
  a.loop = true;
  a.preload = "auto";
  a.volume = 0;
  el = a;
  return a;
}

function fadeTo(target: number, ms: number, then?: () => void): void {
  const a = el;
  if (!a) return;
  cancelAnimationFrame(fadeRaf);
  const from = a.volume;
  const t0 = performance.now();
  const step = (now: number) => {
    const k = Math.min(1, (now - t0) / ms);
    a.volume = Math.max(0, Math.min(1, from + (target - from) * (1 - (1 - k) ** 2)));
    if (k < 1) fadeRaf = requestAnimationFrame(step);
    else then?.();
  };
  fadeRaf = requestAnimationFrame(step);
}

function update(): void {
  const play = wanted && unlocked && !document.hidden;
  if (play) {
    const a = player();
    if (!a) return;
    if (a.paused) a.play().then(() => fadeTo(LEVEL, FADE_IN), () => { unlocked = false; });
    else fadeTo(LEVEL, FADE_IN / 2);
  } else if (el && !el.paused) {
    fadeTo(0, FADE_OUT, () => { if (!(wanted && unlocked && !document.hidden)) el?.pause(); });
  }
}

/** Switch the music on or off (Sounds and Music both on). */
export function setMusicEnabled(on: boolean): void {
  wanted = on;
  update();
}

/** Fade out, for leaving the dashboard (a game starting in this tab). */
export function fadeOutMusic(): void {
  if (el && !el.paused) fadeTo(0, FADE_OUT);
}

/** Listen for the first press that lets sound play, and for the tab being hidden. */
export function startMusic(): void {
  const unlock = () => {
    if (unlocked) return;
    unlocked = true;
    update();
  };
  for (const type of ["pointerdown", "keydown", "touchend"] as const) window.addEventListener(type, unlock, { capture: true, passive: true });
  document.addEventListener("visibilitychange", update);
  // coming back to the dashboard with the browser's Back button after a game
  window.addEventListener("pageshow", e => { if (e.persisted) update(); });
}
