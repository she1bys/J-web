/**
 * The Recent form chart: one column per game against the computer, oldest on the left, as tall as
 * the share of your shots that potted a ball, coloured by the result. Hover or tap a column for
 * the game.
 */
import { CPU_NAMES } from "./avatars";
import { FORM_KEEP, type FormGame } from "../app/form";
import { rackName } from "../app/store";

const NS = "http://www.w3.org/2000/svg";
const W = 420, H = 112, LEFT = 34, TOP = 14, BOTTOM = 6;

function svg<K extends keyof SVGElementTagNameMap>(tag: K, attrs: Record<string, string | number>): SVGElementTagNameMap[K] {
  const e = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, String(v));
  return e;
}

/** A column with its top corners rounded, standing on the baseline. */
function column(x: number, w: number, base: number, h: number): string {
  const r = Math.min(4, w / 2, h);
  const top = base - h;
  return `M${x},${base}V${top + r}Q${x},${top} ${x + r},${top}H${x + w - r}Q${x + w},${top} ${x + w},${top + r}V${base}Z`;
}

const pct = (g: FormGame) => (g.shots ? Math.round((g.scoring / g.shots) * 100) : 0);

export function formChart(games: FormGame[]): HTMLElement {
  const wrap = document.createElement("div");
  wrap.className = "form-chart";
  const legend = document.createElement("div");
  legend.className = "form-legend";
  legend.innerHTML = `<span><i class="form-won"></i>Won</span><span><i class="form-lost"></i>Lost</span><em>Shots that potted a ball, each game</em>`;
  const plot = svg("svg", { viewBox: `0 0 ${W} ${H}`, role: "img", "aria-label": "Your recent games against the computer" });
  const base = H - BOTTOM, tall = base - TOP;
  for (const v of [0, 50, 100]) {
    const y = base - (v / 100) * tall;
    plot.append(svg("line", { x1: LEFT, x2: W, y1: y, y2: y, class: v ? "form-grid" : "form-axis" }));
    const t = svg("text", { x: LEFT - 6, y: y + 3.5, "text-anchor": "end", class: "form-tick" });
    t.textContent = `${v}%`;
    plot.append(t);
  }
  const slot = (W - LEFT) / FORM_KEEP;
  const bar = Math.max(4, slot - 4);
  const tip = document.createElement("div");
  tip.className = "form-tip";
  tip.hidden = true;
  const day = (t: number) => new Date(t).toLocaleDateString(undefined, { day: "numeric", month: "short" });
  games.forEach((g, i) => {
    const x = LEFT + i * slot + (slot - bar) / 2;
    const p = pct(g);
    const h = Math.max(2, (p / 100) * tall);
    plot.append(svg("path", { d: column(x, bar, base, h), class: g.won ? "form-won" : "form-lost", style: `--i:${i}` }));
    // the newest game gets its number on top
    if (i === games.length - 1) {
      const t = svg("text", { x: x + bar / 2, y: base - h - 4, "text-anchor": "middle", class: "form-value" });
      t.textContent = `${p}%`;
      plot.append(t);
    }
    // a target the height of the plot, wider than the column
    const hit = svg("rect", { x: LEFT + i * slot, y: TOP, width: slot, height: tall, class: "form-hit" });
    const show = () => {
      tip.replaceChildren();
      const head = document.createElement("strong");
      head.textContent = `${g.won ? "Won" : "Lost"} against ${CPU_NAMES[g.level]}`;
      const line = document.createElement("span");
      line.textContent = `${rackName(g.game)} · ${day(g.at)} · ${p}% potting · ${g.potted} ball${g.potted === 1 ? "" : "s"}`;
      tip.append(head, line);
      tip.hidden = false;
      // kept inside the panel: near an edge it hangs from that side of the column
      const at = (x + bar / 2) / W;
      tip.style.left = at < 0.3 ? `${(x / W) * 100}%` : at > 0.7 ? "" : `${at * 100}%`;
      tip.style.right = at > 0.7 ? `${100 - ((x + bar) / W) * 100}%` : "";
      tip.style.transform = at < 0.3 || at > 0.7 ? "none" : "";
    };
    hit.addEventListener("pointerenter", show);
    hit.addEventListener("pointerdown", show);
    hit.addEventListener("pointerleave", () => { tip.hidden = true; });
    plot.append(hit);
  });
  const box = document.createElement("div");
  box.className = "form-plot";
  box.append(plot, tip);
  wrap.append(legend, box);
  return wrap;
}
