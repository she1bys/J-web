import { h } from "./dom";

/**
 * The night sky behind the whole launcher: pure black, with small stars drawn on a canvas.
 * Stars sit at different depths (near ones are a touch bigger, brighter and move more), glow
 * softly and twinkle, drift very slowly, lean away from the pointer and the page scroll, and now
 * and then a faint shooting star crosses.
 */

interface Star { x: number; y: number; z: number; r: number; phase: number; speed: number; color: number }
interface Shooter { x: number; y: number; vx: number; vy: number; life: number; max: number }

/** Star colours: mostly white, a few faintly blue or warm. */
const COLORS = ["255,255,255", "255,255,255", "255,255,255", "255,255,255", "214,228,255", "255,240,220"];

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

export function space(): HTMLElement {
  const canvas = h("canvas", { class: "starfield" });
  const el = h("div", { class: "space", "aria-hidden": "true" }, canvas);

  const ctx = canvas.getContext("2d");
  if (!ctx) return el;
  const sprites = COLORS.map(glowSprite);
  let stars: Star[] = [];
  let shooters: Shooter[] = [];
  let w = 0, ht = 0;
  // Pointer lean (smoothed) and scroll depth.
  let px = 0, py = 0, tx = 0, ty = 0;
  let nextShooter = performance.now() + 6000;
  let raf = 0;
  let last = performance.now();
  let drift = 0;

  const seed = () => {
    const n = Math.min(560, Math.round((w * ht) / 3000));
    stars = Array.from({ length: n }, () => {
      const z = Math.random() ** 2.4; // most stars far away, a few close
      return {
        x: Math.random() * w,
        y: Math.random() * ht,
        z,
        r: 0.3 + z * 0.85,
        phase: Math.random() * Math.PI * 2,
        speed: 0.5 + Math.random() * 1.6,
        color: Math.floor(Math.random() * COLORS.length),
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
      const twinkle = 0.5 + 0.5 * Math.sin(t * s.speed + s.phase);
      const a = Math.min(1, (0.42 + s.z * 0.75) * (0.45 + twinkle * 0.55));

      // A small soft glow around the brighter stars: that's what makes them shine.
      if (s.z > 0.3) {
        const g = s.r * 10;
        ctx.globalAlpha = a * 0.75;
        ctx.drawImage(sprites[s.color], x - g / 2, y - g / 2, g, g);
      }
      ctx.globalAlpha = a;
      ctx.fillStyle = `rgb(${COLORS[s.color]})`;
      ctx.beginPath();
      ctx.arc(x, y, s.r, 0, Math.PI * 2);
      ctx.fill();
    }

    // Shooting stars
    if (now > nextShooter) {
      nextShooter = now + 12000 + Math.random() * 14000;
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
      grad.addColorStop(0, `rgba(255,255,255,${0.8 * fade})`);
      grad.addColorStop(0.3, `rgba(255,255,255,${0.25 * fade})`);
      grad.addColorStop(1, "rgba(255,255,255,0)");
      ctx.globalAlpha = 1;
      ctx.strokeStyle = grad;
      ctx.lineWidth = 1.2;
      ctx.lineCap = "round";
      ctx.beginPath();
      ctx.moveTo(s.x, s.y);
      ctx.lineTo(s.x - s.vx * tail, s.y - s.vy * tail);
      ctx.stroke();
      ctx.globalAlpha = fade;
      ctx.drawImage(sprites[0], s.x - 6, s.y - 6, 12, 12);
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
