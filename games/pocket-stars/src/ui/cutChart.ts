/**
 * The cut trainer's results: a column for each band of cut angle, as tall as the share of those
 * shots that went in this session, with a mark across it for your rate over every session.
 */
import { CUT_BANDS, bandName, type CutRecord } from "../core/cuts";

const NS = "http://www.w3.org/2000/svg";
const W = 360, H = 132, LEFT = 30, TOP = 16, BOTTOM = 20;

function svg<K extends keyof SVGElementTagNameMap>(tag: K, attrs: Record<string, string | number>): SVGElementTagNameMap[K] {
  const e = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, String(v));
  return e;
}

const rate = (r: { tries: number; made: number }) => (r.tries ? r.made / r.tries : null);

export function cutChart(session: CutRecord, all: CutRecord): HTMLElement {
  const wrap = document.createElement("div");
  wrap.className = "cut-chart";
  const legend = document.createElement("div");
  legend.className = "form-legend";
  legend.innerHTML = `<span><i class="cut-now"></i>This session</span><span><i class="cut-all"></i>Every session</span>`;
  const plot = svg("svg", { viewBox: `0 0 ${W} ${H}`, role: "img", "aria-label": "Pots by cut angle" });
  const base = H - BOTTOM, tall = base - TOP;
  for (const v of [0, 50, 100]) {
    const y = base - (v / 100) * tall;
    plot.append(svg("line", { x1: LEFT, x2: W, y1: y, y2: y, class: v ? "form-grid" : "form-axis" }));
    const t = svg("text", { x: LEFT - 6, y: y + 3.5, "text-anchor": "end", class: "form-tick" });
    t.textContent = `${v}%`;
    plot.append(t);
  }
  const slot = (W - LEFT) / CUT_BANDS.length;
  const bar = Math.min(34, slot - 14);
  CUT_BANDS.forEach((_, i) => {
    const x = LEFT + i * slot + (slot - bar) / 2;
    const s = session[i], now = rate(s), ever = rate(all[i]);
    const mark = ever === null ? Infinity : base - ever * tall;
    if (now !== null) {
      const h = Math.max(2, now * tall), top = base - h, r = Math.min(4, h);
      plot.append(svg("path", { class: "cut-now", style: `--i:${i}`, d: `M${x},${base}V${top + r}Q${x},${top} ${x + r},${top}H${x + bar - r}Q${x + bar},${top} ${x + bar},${top + r}V${base}Z` }));
      // (above the every-session mark when that's close over the column)
      const t = svg("text", { x: x + bar / 2, y: (Math.abs(mark - top) < 12 ? Math.min(top, mark) : top) - 4, "text-anchor": "middle", class: "form-value" });
      t.textContent = `${s.made}/${s.tries}`;
      plot.append(t);
    }
    if (ever !== null) {
      const y = base - ever * tall;
      plot.append(svg("line", { class: "cut-all", x1: x - 4, x2: x + bar + 4, y1: y, y2: y }));
    }
    const label = svg("text", { x: x + bar / 2, y: H - 5, "text-anchor": "middle", class: "form-tick" });
    label.textContent = bandName(i);
    plot.append(label);
    // the numbers for this band on hover
    const hit = svg("rect", { x: LEFT + i * slot, y: TOP, width: slot, height: tall, class: "form-hit" });
    const title = svg("title", {});
    const pc = (r: number | null) => (r === null ? "none yet" : `${Math.round(r * 100)}%`);
    title.textContent = `${bandName(i)} cuts: ${s.made} of ${s.tries} this session (${pc(now)}); ${all[i].made} of ${all[i].tries} in all (${pc(ever)})`;
    hit.append(title);
    plot.append(hit);
  });
  wrap.append(legend, plot);
  return wrap;
}
