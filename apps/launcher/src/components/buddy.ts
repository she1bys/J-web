import { lookColors, type CharacterLook } from "@joanagame/shared";
import { h, trusted } from "./dom";
import { sfx } from "./sound";

const DEFAULT: CharacterLook = { skin: 1, hair: 1, outfit: 5, accent: 0 };
const hex = (c: number) => `#${c.toString(16).padStart(6, "0")}`;
const shade = (c: number, k: number) => {
  const r = Math.round(((c >> 16) & 255) * k), g = Math.round(((c >> 8) & 255) * k), b = Math.round((c & 255) * k);
  return (Math.min(255, r) << 16) | (Math.min(255, g) << 8) | Math.min(255, b);
};

/** The player's character drawn in parts, so it can blink, look around, wave and jump. */
function buddySvg(look: CharacterLook): string {
  const c = lookColors(look);
  const r = (x: number, y: number, w: number, hh: number, col: number | string, extra = "") =>
    `<rect x="${x}" y="${y}" width="${w}" height="${hh}" fill="${typeof col === "number" ? hex(col) : col}" ${extra}/>`;
  const legs = shade(c.outfit, 0.78);
  return `<svg class="buddy-svg" viewBox="-4 -2 24 36" shape-rendering="crispEdges" aria-hidden="true">
    <ellipse class="b-shadow" cx="8" cy="32.6" rx="6" ry="1.1" fill="rgba(0,0,0,.18)" shape-rendering="auto"/>
    <g class="b-all">
      <g class="b-legs">${r(4, 19, 4, 11, legs)}${r(8, 19, 4, 11, legs)}${r(4, 29, 4, 2, "#2a2438")}${r(8, 29, 4, 2, "#2a2438")}</g>
      <g class="b-arm b-arm-l">${r(1, 8, 3, 10, c.outfit)}${r(1, 18, 3, 2, c.skin)}</g>
      <g class="b-arm b-arm-r">${r(12, 8, 3, 10, c.outfit)}${r(12, 18, 3, 2, c.skin)}</g>
      <g class="b-body">${r(4, 8, 8, 11, c.outfit)}${r(7, 10, 2, 2, c.accent)}${r(4, 17, 8, 1, shade(c.outfit, 0.85))}</g>
      <g class="b-head">
        ${r(4, 0, 8, 8, c.skin)}${r(4, -0.5, 8, 2.5, c.hair)}${r(4, 2, 1, 3, c.hair)}${r(11, 2, 1, 3, c.hair)}
        <g class="b-look"><g class="b-eyes">${r(6, 3.6, 1, 2, "#1e1b2e")}${r(9, 3.6, 1, 2, "#1e1b2e")}</g></g>
        ${r(5, 5.6, 1, 0.8, "#ff7aa8", 'opacity=".55"')}${r(10, 5.6, 1, 0.8, "#ff7aa8", 'opacity=".55"')}
        <g class="b-mouth">${r(7, 6.2, 2, 0.6, "#7a2e3e")}</g>
        <g class="b-grin">${r(6.6, 6, 2.8, 0.7, "#7a2e3e")}${r(7, 6.7, 2, 0.6, "#7a2e3e")}</g>
      </g>
    </g>
  </svg>`;
}

const live = new Set<Buddy>();
let watching = false;
function watchPointer(): void {
  if (watching) return;
  watching = true;
  addEventListener("pointermove", e => {
    for (const b of live) {
      if (!b.el.isConnected) {
        live.delete(b);
        continue;
      }
      b.lookAt(e.clientX, e.clientY);
    }
  }, { passive: true });
}

export interface BuddyOptions {
  size?: "sm" | "md" | "lg" | "xl";
  /** Lines it says when poked (one picked at random). */
  lines?: () => string[];
  label?: string;
}

/** An interactive character. Poke it and it jumps and says something. */
export class Buddy {
  readonly el: HTMLButtonElement;
  private art: HTMLElement;
  private bubble: HTMLElement;
  private bubbleTimer = 0;
  private pokes = 0;

  constructor(look: CharacterLook | null | undefined, private o: BuddyOptions = {}) {
    this.art = h("span", { class: "buddy-art" }, trusted(buddySvg(look ?? DEFAULT)));
    this.bubble = h("span", { class: "bubble", "aria-live": "polite" });
    this.el = h("button", {
      type: "button", class: `buddy buddy-${o.size ?? "md"}`, "aria-label": o.label ?? "Your character: poke to say hi", "data-sfx": "",
    }, this.bubble, this.art);
    this.el.addEventListener("click", () => this.poke());
    live.add(this);
    watchPointer();
  }

  setLook(look: CharacterLook): void {
    this.art.replaceChildren(trusted(buddySvg(look)));
    this.react("wave");
  }

  /** Turn the eyes towards a point on the screen. */
  lookAt(x: number, y: number): void {
    const eyes = this.el.querySelector<SVGGElement>(".b-look");
    if (!eyes) return;
    const r = this.art.getBoundingClientRect();
    const cx = r.left + r.width / 2, cy = r.top + r.height * 0.15;
    const dx = Math.max(-1, Math.min(1, (x - cx) / 300)), dy = Math.max(-1, Math.min(1, (y - cy) / 300));
    eyes.setAttribute("transform", `translate(${(dx * 0.8).toFixed(2)} ${(dy * 0.6).toFixed(2)})`);
  }

  say(text: string, ms = 2600): void {
    clearTimeout(this.bubbleTimer);
    this.bubble.textContent = text;
    this.bubble.classList.remove("show");
    void this.bubble.offsetWidth;
    this.bubble.classList.add("show");
    this.bubbleTimer = window.setTimeout(() => this.bubble.classList.remove("show"), ms);
  }

  /** Play one of its moves: jump, wave or spin. */
  react(move: "jump" | "wave" | "spin"): void {
    this.el.classList.remove("jump", "wave", "spin");
    void this.el.offsetWidth;
    this.el.classList.add(move);
    setTimeout(() => this.el.classList.remove(move), 900);
  }

  poke(): void {
    this.pokes++;
    const moves = ["jump", "jump", "wave", "spin"] as const;
    const move = this.pokes % 7 === 0 ? "spin" : moves[Math.floor(Math.random() * 3)];
    this.react(move);
    sfx(move === "spin" ? "yay" : "boing");
    const lines = this.o.lines?.() ?? [];
    if (lines.length) this.say(lines[Math.floor(Math.random() * lines.length)]);
  }
}
