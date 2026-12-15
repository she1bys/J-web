import { badgeInfo, type BadgeGroup } from "@joanagame/shared/badges";

/**
 * The insignia, drawn in SVG, in the style of the U.S. Army's: on a cloth patch, gold chevrons and
 * rockers for the enlisted ranks (with a diamond, a star, or a star in a wreath at the top), gold and
 * silver bars, oak leaves and an eagle for officers, and silver stars on black for generals. Metal,
 * not gloss: each piece has a raised rim and a little shading, no shine.
 */

const GOLD = ["#fff0c2", "#e8c062", "#b98a2e", "#6b4a12"] as const; // light, mid, dark, edge
const SILVER = ["#ffffff", "#d6dbe0", "#9aa2ab", "#4a5059"] as const;
const PATCH: Record<BadgeGroup, [string, string, string]> = {
  // top, bottom, border
  enlisted: ["#46503a", "#2a3122", "#c7a756"],
  officer: ["#344157", "#1c2433", "#c7a756"],
  general: ["#26272a", "#0c0c0d", "#d4b15c"],
};

let n = 0;

/** An insignia as SVG markup. `px`: its size; `label`: what a screen reader says (default: its name). */
export function insigniaSvg(id: string, px = 48, label?: string): string {
  const info = badgeInfo(id);
  const k = `ins${++n}`;
  const group = info?.group ?? "enlisted";
  const [top, bottom, border] = PATCH[group];
  const name = label ?? info?.name ?? "Badge";
  const defs = `<defs>
<linearGradient id="${k}p" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${top}"/><stop offset="1" stop-color="${bottom}"/></linearGradient>
<linearGradient id="${k}g" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${GOLD[0]}"/><stop offset=".45" stop-color="${GOLD[1]}"/><stop offset="1" stop-color="${GOLD[2]}"/></linearGradient>
<linearGradient id="${k}G" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${GOLD[2]}"/><stop offset="1" stop-color="${GOLD[1]}"/></linearGradient>
<linearGradient id="${k}s" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${SILVER[0]}"/><stop offset=".5" stop-color="${SILVER[1]}"/><stop offset="1" stop-color="${SILVER[2]}"/></linearGradient>
<linearGradient id="${k}S" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${SILVER[2]}"/><stop offset="1" stop-color="${SILVER[1]}"/></linearGradient>
</defs>`;
  const patch = `<rect x="5" y="3" width="90" height="94" rx="15" fill="url(#${k}p)" stroke="#000" stroke-opacity=".45" stroke-width="2"/>`
    + `<rect x="10" y="8" width="80" height="84" rx="11" fill="none" stroke="${border}" stroke-opacity=".75" stroke-width="1.6"${group === "general" ? "" : ` stroke-dasharray="3.2 2.2"`}/>`
    + (group === "general" ? `<rect x="13.5" y="11.5" width="73" height="77" rx="8" fill="none" stroke="${border}" stroke-opacity=".45" stroke-width="1"/>` : "");
  return `<svg class="insignia insignia-${group}" viewBox="0 0 100 100" width="${px}" height="${px}" role="img" aria-label="${esc(name)}"><title>${esc(name)}</title>${defs}${patch}${art(id, k)}</svg>`;
}

const esc = (s: string): string => s.replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);

/** Gold or silver: its fill, its rim's fill, and its edge. */
const metal = (k: string, gold: boolean) => ({ fill: `url(#${k}${gold ? "g" : "s"})`, rim: `url(#${k}${gold ? "G" : "S"})`, edge: gold ? GOLD[3] : SILVER[3] });

function art(id: string, k: string): string {
  switch (id) {
    case "pv2": return enlisted(k, 1, 0);
    case "pfc": return enlisted(k, 1, 1);
    case "cpl": return enlisted(k, 2, 0);
    case "sgt": return enlisted(k, 3, 0);
    case "ssg": return enlisted(k, 3, 1);
    case "sfc": return enlisted(k, 3, 2);
    case "msg": return enlisted(k, 3, 3);
    case "1sg": return enlisted(k, 3, 3, "diamond");
    case "sgm": return enlisted(k, 3, 3, "star");
    case "csm": return enlisted(k, 3, 3, "wreath");
    case "2lt": return bars(k, 1, true);
    case "1lt": return bars(k, 1, false);
    case "cpt": return bars(k, 2, false);
    case "maj": return oakLeaf(k, true);
    case "ltc": return oakLeaf(k, false);
    case "col": return eagle(k);
    case "bg": return starRow(k, 1);
    case "mg": return starRow(k, 2);
    case "ltg": return starRow(k, 3);
    case "gen": return starRow(k, 4);
    case "ga": return starRing(k);
    default: return starRow(k, 1);
  }
}

const f = (x: number): string => (Math.round(x * 100) / 100).toString();

// ——— enlisted: chevrons (points up) above rockers (curving down), a device between them
function enlisted(k: string, chevrons: number, rockers: number, device?: "diamond" | "star" | "wreath"): string {
  const t = 7.5, gap = 3.6, step = t + gap, x0 = 15, h = 25, d = 12;
  const g = metal(k, true);
  const parts: string[] = [];
  for (let i = 0; i < chevrons; i++) {
    const y = i * step;
    parts.push(`M${x0} ${f(y + h)}L50 ${f(y)}L${100 - x0} ${f(y + h)}L${100 - x0} ${f(y + h + t)}L50 ${f(y + t)}L${x0} ${f(y + h + t)}Z`);
  }
  const lastApex = (chevrons - 1) * step;
  const r0 = lastApex + h + t + gap; // the top of the first rocker's ends
  for (let i = 0; i < rockers; i++) {
    const y = r0 + i * step;
    parts.push(`M${x0} ${f(y)}Q50 ${f(y + 2 * d)} ${100 - x0} ${f(y)}L${100 - x0} ${f(y + t)}Q50 ${f(y + 2 * d + t)} ${x0} ${f(y + t)}Z`);
  }
  let height = lastApex + h + t;
  if (rockers) height = r0 + (rockers - 1) * step + d + t;
  // the device: in the space under the last chevron, above the first rocker
  let dev = "";
  if (device) {
    const cy = (lastApex + t + r0 + d) / 2 + 1;
    if (device === "diamond") dev = `<path d="M50 ${f(cy - 12.5)}L59 ${f(cy)}L50 ${f(cy + 12.5)}L41 ${f(cy)}Z" fill="${g.fill}" stroke="${g.edge}" stroke-width="1.2" stroke-linejoin="round"/>`;
    if (device === "star") dev = star(50, cy, 11.5, g.fill, g.edge);
    if (device === "wreath") dev = wreath(50, cy + 1, 15, g) + star(50, cy - 0.5, 8.5, g.fill, g.edge);
  }
  // fit the whole group in the patch, centred
  const w = 100 - 2 * x0;
  const scale = Math.min(74 / height, 72 / w, 1.3);
  const ox = 50 - 50 * scale, oy = 50 - (height / 2) * scale;
  return `<g transform="translate(${f(ox)} ${f(oy)}) scale(${f(scale)})">`
    + `<path d="${parts.join("")}" fill="${g.fill}" stroke="${g.edge}" stroke-width="${f(1.3 / scale)}" stroke-linejoin="round"/>`
    + dev + `</g>`;
}

/** A five-pointed star, point up. */
function star(cx: number, cy: number, r: number, fill: string, edge: string, turn = 0): string {
  const pts: string[] = [];
  for (let i = 0; i < 10; i++) {
    const a = ((turn - 90 + i * 36) * Math.PI) / 180;
    const rr = i % 2 ? r * 0.4 : r;
    pts.push(`${f(cx + rr * Math.cos(a))},${f(cy + rr * Math.sin(a))}`);
  }
  return `<polygon points="${pts.join(" ")}" fill="${fill}" stroke="${edge}" stroke-width="1.1" stroke-linejoin="round"/>`;
}

/** Two branches of laurel leaves, around a star. */
function wreath(cx: number, cy: number, r: number, g: { fill: string; edge: string }): string {
  let out = "";
  for (const side of [-1, 1]) {
    out += `<path d="M${f(cx + side * 3)} ${f(cy + r)}Q${f(cx + side * (r + 3))} ${f(cy + r * 0.4)} ${f(cx + side * r * 0.75)} ${f(cy - r * 0.85)}" fill="none" stroke="${g.edge}" stroke-width="1.4"/>`;
    for (let i = 0; i < 6; i++) {
      const a = ((100 - i * 33) * Math.PI) / 180; // from the bottom round to the top
      const x = cx + side * r * Math.sin(a) * 0.95;
      const y = cy + r * Math.cos(a) * 0.95;
      out += `<ellipse cx="${f(x)}" cy="${f(y)}" rx="2.4" ry="5" transform="rotate(${f(side * (10 + i * 33))} ${f(x)} ${f(y)})" fill="${g.fill}" stroke="${g.edge}" stroke-width=".8"/>`;
    }
  }
  return out;
}

// ——— officers: bars
function bars(k: string, count: number, gold: boolean): string {
  const m = metal(k, gold);
  const w = 15, h = 58, y = 21;
  const xs = count === 1 ? [50 - w / 2] : [50 - w - 4.5, 50 + 4.5];
  let out = "";
  if (count === 2) {
    // the links that hold a captain's bars together
    for (const ly of [y + 8, y + h - 11]) out += `<rect x="${f(xs[0]! + w - 1)}" y="${ly}" width="${f(xs[1]! - xs[0]! - w + 2)}" height="3" fill="${m.rim}" stroke="${m.edge}" stroke-width=".8"/>`;
  }
  for (const x of xs) {
    out += `<rect x="${f(x)}" y="${y}" width="${w}" height="${h}" rx="1.6" fill="${m.fill}" stroke="${m.edge}" stroke-width="1.3"/>`
      + `<rect x="${f(x + 3.2)}" y="${y + 3.2}" width="${f(w - 6.4)}" height="${h - 6.4}" rx="1" fill="${m.rim}" opacity=".55"/>`
      + `<rect x="${f(x + 4.4)}" y="${y + 4.4}" width="${f(w - 8.8)}" height="${h - 8.8}" rx=".8" fill="${m.fill}"/>`;
  }
  return out;
}

// ——— majors and lieutenant colonels: an oak leaf
function oakLeaf(k: string, gold: boolean): string {
  const m = metal(k, gold);
  // the left half, bottom to top: lobes out, notches in; the right is its mirror
  const left: [number, number][] = [[46, 80], [31, 77], [26, 70], [33, 65], [41, 63], [26, 59], [19, 51], [25, 45], [38, 44], [25, 39], [22, 31], [29, 27], [40, 27], [33, 21], [37, 14], [44, 12], [50, 8]];
  const pts = [...left, ...left.slice(0, -1).reverse().map(([x, y]) => [100 - x, y] as [number, number])];
  const path = smooth(pts);
  const veins = [[50, 14, 50, 84], [50, 70, 30, 74], [50, 70, 70, 74], [50, 55, 24, 54], [50, 55, 76, 54], [50, 40, 26, 34], [50, 40, 74, 34], [50, 26, 38, 18], [50, 26, 62, 18]]
    .map(([a, b, c, d]) => `M${a} ${b}L${c} ${d}`).join("");
  return `<path d="${path}" fill="${m.fill}" stroke="${m.edge}" stroke-width="1.4" stroke-linejoin="round"/>`
    + `<path d="M48 80L47 92L53 92L52 80Z" fill="${m.fill}" stroke="${m.edge}" stroke-width="1.2" stroke-linejoin="round"/>`
    + `<path d="${veins}" stroke="${m.edge}" stroke-opacity=".55" stroke-width="1.3" stroke-linecap="round" fill="none"/>`;
}

/** A closed, smooth curve through these points (Catmull-Rom). */
function smooth(p: [number, number][]): string {
  const at = (i: number) => p[(i + p.length) % p.length]!;
  let d = `M${f(p[0]![0])} ${f(p[0]![1])}`;
  for (let i = 0; i < p.length; i++) {
    const [p0, p1, p2, p3] = [at(i - 1), at(i), at(i + 1), at(i + 2)];
    const c1 = [p1[0] + (p2[0] - p0[0]) / 6, p1[1] + (p2[1] - p0[1]) / 6];
    const c2 = [p2[0] - (p3[0] - p1[0]) / 6, p2[1] - (p3[1] - p1[1]) / 6];
    d += `C${f(c1[0]!)} ${f(c1[1]!)} ${f(c2[0]!)} ${f(c2[1]!)} ${f(p2[0])} ${f(p2[1])}`;
  }
  return d + "Z";
}

// ——— colonels: a silver eagle, wings raised, a shield on its breast, looking to its right
function eagle(k: string): string {
  const m = metal(k, false);
  const st = `stroke="${m.edge}" stroke-width="1.1" stroke-linejoin="round"`;
  // the right wing (as you look at it): raised, with five feathers along its lower edge; the left is its mirror
  const wing = "M55 47Q62 30 82 15Q85 13 85 17L84 25L90 27L85 33L91 37L84 42L89 48L81 50L84 57L75 55L74 62L66 57L57 60Z";
  const quills = "M60 51L80 24M60 54L83 36M61 56L81 46M62 58L73 52";
  const half = (t: string) => `<g${t}><path d="${wing}" fill="${m.fill}" ${st}/><path d="${quills}" stroke="${m.edge}" stroke-width=".8" stroke-opacity=".7" fill="none"/></g>`;
  const wings = half("") + half(` transform="translate(100 0) scale(-1 1)"`);
  const tail = `<path d="M44 68L39 84L45 81L47 86L50 82L53 86L55 81L61 84L56 68Z" fill="${m.fill}" ${st}/><path d="M48 72L46 82M52 72L54 82" stroke="${m.edge}" stroke-width=".8" stroke-opacity=".7"/>`;
  // olive branch in its right talon (on your left), arrows in its left; its head turns to the olive branch
  const leaf = (x: number, y: number, r: number) => `<ellipse cx="${x}" cy="${y}" rx="1.7" ry="3.4" transform="rotate(${r} ${x} ${y})" fill="${m.fill}" stroke="${m.edge}" stroke-width=".7"/>`;
  const olive = `<path d="M42 70Q34 74 27 80" stroke="${m.edge}" stroke-width="1.3" fill="none" stroke-linecap="round"/>` + leaf(36, 71, 50) + leaf(33, 77, 30) + leaf(29, 74, 55);
  const arrows = `<path d="M58 70L73 82M58 72L70 85M60 69L76 78" stroke="${m.edge}" stroke-width="1.3" stroke-linecap="round"/>`
    + `<path d="M73 82l2.6 .6l-.9-2.5zM70 85l2.4 1.1l-.4-2.6zM76 78l2.6 .2l-1.2-2.4z" fill="${m.edge}"/>`;
  const shield = `<path d="M42 47H58V60Q58 68 50 71Q42 68 42 60Z" fill="${m.fill}" ${st}/>`
    + `<path d="M42.6 47.6H57.4V52.5H42.6Z" fill="${m.rim}"/><path d="M42 52.5H58" stroke="${m.edge}" stroke-width=".9"/>`
    + `<path d="M45.2 52.5V66.5M48.4 52.5V70M51.6 52.5V70M54.8 52.5V66.5" stroke="${m.edge}" stroke-width="1"/>`;
  const head = `<path d="M54 47Q55 38 51 32Q47 28 42 30L35.5 32.5L41 34.5Q44 38 46 47Z" fill="${m.fill}" ${st}/>`
    + `<path d="M35.5 32.5L41 34.5L39 31.4Z" fill="${m.rim}" stroke="${m.edge}" stroke-width=".7" stroke-linejoin="round"/><circle cx="44" cy="32.8" r="1.15" fill="${m.edge}"/>`;
  return `<g transform="translate(5 4) scale(.9)">${wings + tail + olive + arrows + shield + head}</g>`;
}

// ——— generals: silver stars
function starRow(k: string, count: number): string {
  const m = metal(k, false);
  const r = [0, 22, 16, 12.5, 10][count]!;
  const gap = r * 2.05;
  const x0 = 50 - ((count - 1) * gap) / 2;
  let out = "";
  for (let i = 0; i < count; i++) out += star(x0 + i * gap, 51, r, m.fill, m.edge);
  return out;
}

/** The General of the Army's five stars, in a ring with their points touching. */
function starRing(k: string): string {
  const m = metal(k, false);
  let out = "";
  for (let i = 0; i < 5; i++) {
    const a = -90 + i * 72;
    const rad = (a * Math.PI) / 180;
    out += star(50 + Math.cos(rad) * 21, 51 + Math.sin(rad) * 21, 13, m.fill, m.edge, a + 90 + 180);
  }
  return out;
}

/** An insignia as an element (an <span> holding the SVG). */
export function insignia(id: string, px = 48, label?: string): HTMLElement {
  const el = document.createElement("span");
  el.className = "insignia-wrap";
  el.innerHTML = insigniaSvg(id, px, label);
  return el;
}
