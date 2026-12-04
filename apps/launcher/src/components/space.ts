import { h } from "./dom";

/**
 * The night sky behind the whole launcher: thousands of years of starlight, drawn on a canvas.
 * Stars sit at different depths (near ones are bigger, brighter and move more), twinkle, drift
 * slowly, lean away from the pointer and the page scroll, and now and then a shooting star
 * crosses. Behind them, a soft nebula; on top, the colours of the game you're looking at.
 */

interface Star { x: number; y: number; z: number; r: number; phase: number; speed: number; color: number; flare: boolean }
interface Shooter { x: number; y: number; vx: number; vy: number; life: number; max: number }

/** Star colours: mostly white, some blue, warm and pink ones. */
const COLORS = ["255,255,255", "255,255,255", "255,255,255", "200,220,255", "255,231,196", "255,196,226", "214,196,255"];

const reducedMotion = () => matchMedia("(prefers-reduced-motion: reduce)").matches;

/** A soft round glow, drawn once per colour and reused for every bright star. */
function glowSprite(rgb: string): HTMLCanvasElement {
  const c = document.createElement("canvas");
  c.width = c.height = 64;
  const g = c.getContext("2d")!;
  const grad = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  grad.addColorStop(0, `rgba(${rgb},0.9)`);
  grad.addColorStop(0.18, `rgba(${rgb},0.35)`);
  grad.addColorStop(0.45, `rgba(${rgb},0.08)`);
  grad.addColorStop(1, `rgba(${rgb},0)`);
  g.fillStyle = grad;
  g.fillRect(0, 0, 64, 64);
  return c;
}

let ambientLayers: HTMLElement[] = [];
let ambientOn = -1;
let ambientUrl = "";
let ambientDefault = "";

/** Tint the sky with a game's picture (blurred far behind the stars). Empty = no tint. */
export function setAmbient(url: string): void {
  if (url === ambientUrl || !ambientLayers.length) return;
  ambientUrl = url;
  ambientLayers[ambientOn]?.classList.remove("on");
  if (!url) {
    ambientOn = -1;
    return;
  }
  ambientOn = ambientOn === 0 ? 1 : 0;
  const layer = ambientLayers[ambientOn];
  layer.style.backgroundImage = `url("${url}")`;
  // Wait a frame so the new picture fades in rather than popping.
  requestAnimationFrame(() => layer.classList.add("on"));
}

/** The picture a page wants when nothing is highlighted. */
export function setAmbientDefault(url: string): void {
  ambientDefault = url;
  setAmbient(url);
}

export const resetAmbient = (): void => setAmbient(ambientDefault);

export function space(): HTMLElement {
  const canvas = h("canvas", { class: "starfield" });
  ambientLayers = [h("i"), h("i")];
  const el = h("div", { class: "space", "aria-hidden": "true" },
    h("div", { class: "ambient" }, ambientLayers),
    h("div", { class: "nebula" }),
    canvas);

  const ctx = canvas.getContext("2d");
  if (!ctx) return el;
  const sprites = COLORS.map(glowSprite);
  let stars: Star[] = [];
  let shooters: Shooter[] = [];
  let w = 0, ht = 0;
  // Pointer lean (smoothed) and scroll depth.
  let px = 0, py = 0, tx = 0, ty = 0;
  let nextShooter = performance.now() + 3000;
  let raf = 0;
  let last = performance.now();
  let drift = 0;

  const seed = () => {
    const n = Math.min(520, Math.round((w * ht) / 3300));
    stars = Array.from({ length: n }, () => {
      const z = Math.random() ** 2.2; // most stars far away, a few close
      return {
        x: Math.random() * w,
        y: Math.random() * ht,
        z,
        r: 0.35 + z * 1.5,
        phase: Math.random() * Math.PI * 2,
        speed: 0.6 + Math.random() * 1.8,
        color: Math.floor(Math.random() * COLORS.length),
        flare: z > 0.78 && Math.random() < 0.55,
      };
    });
  };

  const resize = () => {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    w = window.innerWidth;
    ht = window.innerHeight;
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(ht * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    seed();
    if (reducedMotion()) draw(performance.now(), 0);
  };

  const draw = (now: number, dt: number) => {
    ctx.clearRect(0, 0, w, ht);
    px += (tx - px) * Math.min(1, dt * 2.5);
    py += (ty - py) * Math.min(1, dt * 2.5);
    drift += dt * 6;
    const scroll = window.scrollY;
    const t = now / 1000;

    for (const s of stars) {
      // Near stars drift and lean more than far ones: that's what gives the depth.
      const depth = 0.15 + s.z;
      let x = (s.x - drift * depth - px * 26 * depth) % w;
      let y = (s.y - scroll * 0.12 * depth - py * 18 * depth) % ht;
      if (x < 0) x += w;
      if (y < 0) y += ht;
      const twinkle = 0.55 + 0.45 * Math.sin(t * s.speed + s.phase);
      const a = (0.35 + s.z * 0.65) * twinkle;
      const rgb = COLORS[s.color];

      if (s.z > 0.45) {
        const g = s.r * (s.flare ? 16 : 9) * (0.8 + twinkle * 0.3);
        ctx.globalAlpha = a * (s.flare ? 0.9 : 0.6);
        ctx.drawImage(sprites[s.color], x - g / 2, y - g / 2, g, g);
      }
      ctx.globalAlpha = Math.min(1, a + 0.15);
      ctx.fillStyle = `rgb(${rgb})`;
      ctx.beginPath();
      ctx.arc(x, y, s.r, 0, Math.PI * 2);
      ctx.fill();

      if (s.flare) {
        // A soft four-pointed sparkle on the brightest stars.
        const len = s.r * 9 * twinkle;
        ctx.globalAlpha = a * 0.55;
        ctx.strokeStyle = `rgb(${rgb})`;
        ctx.lineWidth = 0.8;
        ctx.beginPath();
        ctx.moveTo(x - len, y);
        ctx.lineTo(x + len, y);
        ctx.moveTo(x, y - len);
        ctx.lineTo(x, y + len);
        ctx.stroke();
      }
    }

    // Shooting stars
    if (now > nextShooter) {
      nextShooter = now + 5000 + Math.random() * 9000;
      const fromLeft = Math.random() < 0.5;
      const speed = 900 + Math.random() * 500;
      const angle = (fromLeft ? 0.35 : Math.PI - 0.35) + (Math.random() - 0.5) * 0.3;
      shooters.push({ x: fromLeft ? Math.random() * w * 0.5 : w * 0.5 + Math.random() * w * 0.5, y: Math.random() * ht * 0.4, vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed, life: 0, max: 0.9 });
    }
    shooters = shooters.filter(s => s.life < s.max);
    for (const s of shooters) {
      s.life += dt;
      s.x += s.vx * dt;
      s.y += s.vy * dt;
      const fade = Math.sin((s.life / s.max) * Math.PI);
      const tail = 0.12;
      const grad = ctx.createLinearGradient(s.x, s.y, s.x - s.vx * tail, s.y - s.vy * tail);
      grad.addColorStop(0, `rgba(255,255,255,${0.95 * fade})`);
      grad.addColorStop(0.3, `rgba(214,196,255,${0.45 * fade})`);
      grad.addColorStop(1, "rgba(214,196,255,0)");
      ctx.globalAlpha = 1;
      ctx.strokeStyle = grad;
      ctx.lineWidth = 2;
      ctx.lineCap = "round";
      ctx.beginPath();
      ctx.moveTo(s.x, s.y);
      ctx.lineTo(s.x - s.vx * tail, s.y - s.vy * tail);
      ctx.stroke();
      ctx.globalAlpha = fade;
      ctx.drawImage(sprites[6], s.x - 10, s.y - 10, 20, 20);
    }
    ctx.globalAlpha = 1;
  };

  const frame = (now: number) => {
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    draw(now, dt);
    raf = requestAnimationFrame(frame);
  };

  const start = () => {
    cancelAnimationFrame(raf);
    if (reducedMotion() || document.hidden) return;
    last = performance.now();
    raf = requestAnimationFrame(frame);
  };

  window.addEventListener("resize", resize);
  window.addEventListener("pointermove", e => {
    if (e.pointerType !== "mouse") return;
    tx = e.clientX / w - 0.5;
    ty = e.clientY / ht - 0.5;
  }, { passive: true });
  window.addEventListener("scroll", () => {
    if (reducedMotion()) draw(performance.now(), 0);
  }, { passive: true });
  document.addEventListener("visibilitychange", start);
  matchMedia("(prefers-reduced-motion: reduce)").addEventListener("change", () => {
    start();
    draw(performance.now(), 0);
  });

  // Size once the canvas is on the page.
  requestAnimationFrame(() => {
    resize();
    start();
  });
  return el;
}
