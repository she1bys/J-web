import { badgeInfo, type BadgeGroup } from "@joanagame/shared/badges";

/**
 * The insignia, drawn in SVG, in the style of the U.S. Army's. On a cloth patch: gold chevrons and
 * rockers for the enlisted ranks (with a diamond, a star, a star in a wreath, or an eagle between
 * two stars at the top), the specialist's eagle, silver bars with black squares for warrant
 * officers, gold and silver bars, oak leaves and an eagle for officers, and silver stars on black
 * for generals. The honors borrow from the Army's badges and medals: a laurel wreath and scroll
 * (Founder), an Old Guard tab (OG), the Engineers' castle (Contributor), the Medal of Honor
 * (Legend), the Bronze Star (Champion), the Pathfinder's winged torch, the marksmanship cross, the
 * Purple Heart, and service stripes.
 *
 * Metal, not gloss: each piece has a raised rim, facets and a soft shadow on the cloth, no shine.
 * Small (28px and under) they're drawn simpler: no stitching, no scrolls or tabs, the device larger.
 */

const GOLD = ["#fff0c2", "#e8c062", "#b98a2e", "#6b4a12"] as const; // light, mid, dark, edge
const SILVER = ["#ffffff", "#d6dbe0", "#9aa2ab", "#4a5059"] as const;
type Patch = [top: string, bottom: string, border: string];
const PATCH: Record<BadgeGroup, Patch> = {
  enlisted: ["#46503a", "#2a3122", "#c7a756"],
  warrant: ["#3b4049", "#1c1f24", "#c8ccd2"],
  officer: ["#344157", "#1c2433", "#c7a756"],
  general: ["#26272a", "#0c0c0d", "#d4b15c"],
  honor: ["#3b2a2e", "#1b1214", "#d4b15c"],
};
/** Honors each have their own cloth. */
const PATCH_OF: Record<string, Patch> = {
  founder: ["#2b2519", "#0e0c08", "#e2bd62"],
  og: ["#25345a", "#111a30", "#d8c08a"],
  contrib: ["#8c2226", "#4f0f12", "#f0e6d6"],
  legend: ["#1f3554", "#0d1a2c", "#9fd0f0"],
  champ: ["#2c2f36", "#121418", "#d4b15c"],
  pathfind: ["#222427", "#0b0c0d", "#c8ccd2"],
  bughunt: ["#46503a", "#2a3122", "#c7a756"],
  sharp: ["#2f3b52", "#161d2b", "#c8ccd2"],
  heart: ["#3d2a4a", "#1d1226", "#d4b15c"],
  veteran: ["#46503a", "#2a3122", "#c7a756"],
};

let n = 0;

/** An insignia as SVG markup. `px`: its size; `label`: what a screen reader says (default: its name). */
export function insigniaSvg(id: string, px = 48, label?: string): string {
  const info = badgeInfo(id);
  const k = `ins${++n}`;
  const small = px <= 28;
  const group = info?.group ?? "enlisted";
  const [top, bottom, border] = PATCH_OF[id] ?? PATCH[group];
  const name = label ?? info?.name ?? "Badge";
  const formal = group === "general" || group === "honor";
  const defs = `<defs>
<linearGradient id="${k}p" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${top}"/><stop offset="1" stop-color="${bottom}"/></linearGradient>
<linearGradient id="${k}g" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${GOLD[0]}"/><stop offset=".45" stop-color="${GOLD[1]}"/><stop offset="1" stop-color="${GOLD[2]}"/></linearGradient>
<linearGradient id="${k}G" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${GOLD[2]}"/><stop offset="1" stop-color="${GOLD[1]}"/></linearGradient>
<linearGradient id="${k}s" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${SILVER[0]}"/><stop offset=".5" stop-color="${SILVER[1]}"/><stop offset="1" stop-color="${SILVER[2]}"/></linearGradient>
<linearGradient id="${k}S" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${SILVER[2]}"/><stop offset="1" stop-color="${SILVER[1]}"/></linearGradient>
${small ? "" : `<filter id="${k}f" x="-20%" y="-20%" width="140%" height="140%"><feDropShadow dx="0" dy="1.3" stdDeviation=".9" flood-color="#000" flood-opacity=".5"/></filter>`}
</defs>`;
  const patch = `<rect x="5" y="3" width="90" height="94" rx="15" fill="url(#${k}p)" stroke="#000" stroke-opacity=".45" stroke-width="2"/>`
    + (small
      ? `<rect x="9" y="7" width="82" height="86" rx="12" fill="none" stroke="${border}" stroke-opacity=".6" stroke-width="2.4"/>`
      : `<rect x="10" y="8" width="80" height="84" rx="11" fill="none" stroke="${border}" stroke-opacity=".75" stroke-width="1.6"${formal ? "" : ` stroke-dasharray="3.2 2.2"`}/>`
        + (formal ? `<rect x="13.5" y="11.5" width="73" height="77" rx="8" fill="none" stroke="${border}" stroke-opacity=".45" stroke-width="1"/>` : ""));
  const body = art(id, k, small);
  return `<svg class="insignia insignia-${group}" viewBox="0 0 100 100" width="${px}" height="${px}" role="img" aria-label="${esc(name)}"><title>${esc(name)}</title>${defs}${patch}`
    + (small ? body : `<g filter="url(#${k}f)">${body}</g>`) + `</svg>`;
}

const esc = (s: string): string => s.replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);

type Metal = { fill: string; rim: string; edge: string };
/** Gold or silver: its fill, its rim's fill, and its edge. */
const metal = (k: string, gold: boolean): Metal => ({ fill: `url(#${k}${gold ? "g" : "s"})`, rim: `url(#${k}${gold ? "G" : "S"})`, edge: gold ? GOLD[3] : SILVER[3] });

function art(id: string, k: string, small: boolean): string {
  switch (id) {
    case "pv2": return enlisted(k, 1, 0, small);
    case "pfc": return enlisted(k, 1, 1, small);
    case "spc": return specialist(k);
    case "cpl": return enlisted(k, 2, 0, small);
    case "sgt": return enlisted(k, 3, 0, small);
    case "ssg": return enlisted(k, 3, 1, small);
    case "sfc": return enlisted(k, 3, 2, small);
    case "msg": return enlisted(k, 3, 3, small);
    case "1sg": return enlisted(k, 3, 3, small, "diamond");
    case "sgm": return enlisted(k, 3, 3, small, "star");
    case "csm": return enlisted(k, 3, 3, small, "wreath");
    case "sma": return enlisted(k, 3, 3, small, "eagle");
    case "wo1": return warrant(k, 1);
    case "cw2": return warrant(k, 2);
    case "cw3": return warrant(k, 3);
    case "cw4": return warrant(k, 4);
    case "cw5": return warrant(k, 0);
    case "2lt": return bars(k, 1, true);
    case "1lt": return bars(k, 1, false);
    case "cpt": return bars(k, 2, false);
    case "maj": return oakLeaf(k, true);
    case "ltc": return oakLeaf(k, false);
    case "col": return `<g transform="translate(5 4) scale(.9)">${eagle(metal(k, false))}</g>`;
    case "bg": return starRow(k, 1);
    case "mg": return starRow(k, 2);
    case "ltg": return starRow(k, 3);
    case "gen": return starRow(k, 4);
    case "ga": return starRing(k);
    case "founder": return founder(k, small);
    case "og": return og(k, small);
    case "contrib": return contributor(k, small);
    case "legend": return legend(k, small);
    case "champ": return champion(k, small);
    case "pathfind": return pathfinder(k);
    case "bughunt": return bugHunter(k);
    case "sharp": return sharpshooter(k);
    case "heart": return kindHeart(k, small);
    case "veteran": return serviceStripes(k);
    default: return starRow(k, 1);
  }
}

const f = (x: number): string => (Math.round(x * 100) / 100).toString();

// ——— enlisted: chevrons (points up) above rockers (curving down), a device between them
type Device = "diamond" | "star" | "wreath" | "eagle";
function enlisted(k: string, chevrons: number, rockers: number, small: boolean, device?: Device): string {
  const t = 7.5, gap = 3.6, step = t + gap, x0 = 15, h = 25, d = 12;
  const g = metal(k, true);
  const parts: string[] = [];
  const seams: string[] = []; // the stitched line along the middle of each stripe
  for (let i = 0; i < chevrons; i++) {
    const y = i * step;
    parts.push(`M${x0} ${f(y + h)}L50 ${f(y)}L${100 - x0} ${f(y + h)}L${100 - x0} ${f(y + h + t)}L50 ${f(y + t)}L${x0} ${f(y + h + t)}Z`);
    seams.push(`M${x0 + 2} ${f(y + h + t / 2 - 1)}L50 ${f(y + t / 2)}L${98 - x0} ${f(y + h + t / 2 - 1)}`);
  }
  const lastApex = (chevrons - 1) * step;
  const r0 = lastApex + h + t + gap; // the top of the first rocker's ends
  for (let i = 0; i < rockers; i++) {
    const y = r0 + i * step;
    parts.push(`M${x0} ${f(y)}Q50 ${f(y + 2 * d)} ${100 - x0} ${f(y)}L${100 - x0} ${f(y + t)}Q50 ${f(y + 2 * d + t)} ${x0} ${f(y + t)}Z`);
    seams.push(`M${x0 + 2} ${f(y + t / 2 + 0.3)}Q50 ${f(y + 2 * d + t / 2)} ${98 - x0} ${f(y + t / 2 + 0.3)}`);
  }
  let height = lastApex + h + t;
  if (rockers) height = r0 + (rockers - 1) * step + d + t;
  // the device: in the space under the last chevron, above the first rocker
  let dev = "";
  if (device) {
    const cy = (lastApex + t + r0 + d) / 2 + 1;
    if (device === "diamond") dev = diamond(50, cy, 9, 12.5, g);
    if (device === "star") dev = star(50, cy, 11.5, g.fill, g.edge);
    if (device === "wreath") dev = wreath(50, cy + 1, 15, g) + star(50, cy - 0.5, 8.5, g.fill, g.edge);
    if (device === "eagle") {
      dev = `<g transform="translate(50 ${f(cy)}) scale(.31) translate(-50 -51)">${eagle(g)}</g>`
        + star(33, cy + 1, 5.6, g.fill, g.edge) + star(67, cy + 1, 5.6, g.fill, g.edge);
    }
  }
  // fit the whole group in the patch, centred
  const w = 100 - 2 * x0;
  const scale = Math.min(74 / height, 72 / w, 1.3);
  const ox = 50 - 50 * scale, oy = 50 - (height / 2) * scale;
  return `<g transform="translate(${f(ox)} ${f(oy)}) scale(${f(scale)})">`
    + `<path d="${parts.join("")}" fill="${g.fill}" stroke="${g.edge}" stroke-width="${f(1.3 / scale)}" stroke-linejoin="round"/>`
    + (small ? "" : `<path d="${seams.join("")}" fill="none" stroke="${g.edge}" stroke-opacity=".3" stroke-width="${f(0.7 / scale)}" stroke-dasharray="${f(1.6 / scale)} ${f(1.2 / scale)}"/>`)
    + dev + `</g>`;
}

/** A five-pointed star, point up, with each point in two facets (one lit, one in shade). */
function star(cx: number, cy: number, r: number, fill: string, edge: string, turn = 0): string {
  const pts: [number, number][] = [];
  for (let i = 0; i < 10; i++) {
    const a = ((turn - 90 + i * 36) * Math.PI) / 180;
    const rr = i % 2 ? r * 0.4 : r;
    pts.push([cx + rr * Math.cos(a), cy + rr * Math.sin(a)]);
  }
  const P = (p: [number, number]) => `${f(p[0])} ${f(p[1])}`;
  let shade = "";
  for (let i = 0; i < 10; i += 2) shade += `M${f(cx)} ${f(cy)}L${P(pts[i]!)}L${P(pts[(i + 1) % 10]!)}Z`;
  const ridges = pts.filter((_, i) => i % 2 === 0).map(p => `M${f(cx)} ${f(cy)}L${P(p)}`).join("");
  return `<polygon points="${pts.map(p => `${f(p[0])},${f(p[1])}`).join(" ")}" fill="${fill}"/>`
    + `<path d="${shade}" fill="#000" fill-opacity=".2"/>`
    + `<path d="${ridges}" stroke="${edge}" stroke-opacity=".35" stroke-width="${f(Math.max(0.5, r / 22))}"/>`
    + `<polygon points="${pts.map(p => `${f(p[0])},${f(p[1])}`).join(" ")}" fill="none" stroke="${edge}" stroke-width="1.1" stroke-linejoin="round"/>`;
}

/** A diamond with four facets. */
function diamond(cx: number, cy: number, w: number, h: number, g: Metal): string {
  const [l, r, t, b] = [`${f(cx - w)} ${f(cy)}`, `${f(cx + w)} ${f(cy)}`, `${f(cx)} ${f(cy - h)}`, `${f(cx)} ${f(cy + h)}`];
  const c = `${f(cx)} ${f(cy)}`;
  return `<path d="M${t}L${r}L${b}L${l}Z" fill="${g.fill}"/>`
    + `<path d="M${c}L${t}L${r}ZM${c}L${b}L${l}Z" fill="#000" fill-opacity=".2"/>`
    + `<path d="M${t}L${b}M${l}L${r}" stroke="${g.edge}" stroke-opacity=".35" stroke-width=".7"/>`
    + `<path d="M${t}L${r}L${b}L${l}Z" fill="none" stroke="${g.edge}" stroke-width="1.2" stroke-linejoin="round"/>`;
}

/**
 * A laurel wreath: two branches that rise from the bottom up either side, open at the top. The
 * leaves grow with the wreath.
 */
function wreath(cx: number, cy: number, r: number, g: { fill: string; edge: string }, leaves = 6): string {
  const from = 12, to = 148; // degrees round from the bottom
  const len = r * 0.44, wid = r * 0.13;
  let stems = "", fronds = "";
  for (const side of [-1, 1]) {
    const at = (deg: number) => {
      const a = (deg * Math.PI) / 180;
      return { x: cx + side * r * Math.sin(a), y: cy + r * Math.cos(a), t: [side * Math.cos(a), -Math.sin(a)], o: [side * Math.sin(a), Math.cos(a)] };
    };
    const s0 = at(from - 4), s1 = at(to);
    stems += `M${f(s0.x)} ${f(s0.y)}A${f(r)} ${f(r)} 0 0 ${side > 0 ? 0 : 1} ${f(s1.x)} ${f(s1.y)}`;
    const leaf = (deg: number, out: number, scale = 1) => {
      const p = at(deg);
      const k = Math.cos(0.62), q = Math.sin(0.62) * out; // ~35° off the branch
      const d = [p.t[0]! * k + p.o[0]! * q, p.t[1]! * k + p.o[1]! * q];
      const nrm = [-d[1]!, d[0]!];
      const L = len * scale, W = wid * scale;
      const tip = [p.x + d[0]! * L, p.y + d[1]! * L];
      const m = [p.x + d[0]! * L * 0.45, p.y + d[1]! * L * 0.45];
      fronds += `M${f(p.x)} ${f(p.y)}Q${f(m[0]! + nrm[0]! * W * 2)} ${f(m[1]! + nrm[1]! * W * 2)} ${f(tip[0]!)} ${f(tip[1]!)}Q${f(m[0]! - nrm[0]! * W * 2)} ${f(m[1]! - nrm[1]! * W * 2)} ${f(p.x)} ${f(p.y)}Z`;
    };
    const step = (to - from) / leaves;
    for (let i = 0; i < leaves; i++) {
      leaf(from + i * step, 1);
      leaf(from + (i + 0.5) * step, -1, 0.9);
    }
    leaf(to, 0, 0.85); // the one at the tip
  }
  return `<path d="${stems}" fill="none" stroke="${g.edge}" stroke-width="${f(Math.max(1, r / 13))}" stroke-linecap="round"/>`
    + `<path d="${fronds}" fill="${g.fill}" stroke="${g.edge}" stroke-width="${f(Math.max(0.6, r / 32))}" stroke-linejoin="round"/>`;
}

// ——— specialists: a gold eagle on an arched shield
function specialist(k: string): string {
  const g = metal(k, true);
  const outer = "M17 50Q50 8 83 50L83 78Q50 50 17 78Z";
  return `<path d="${outer}" fill="${g.fill}" stroke="${g.edge}" stroke-width="1.3" stroke-linejoin="round"/>`
    + `<g transform="translate(50 52) scale(.82) translate(-50 -52)"><path d="${outer}" fill="#3a4330" stroke="${g.edge}" stroke-width="1.2"/></g>`
    + `<g transform="translate(50 50) scale(.34) translate(-50 -50)">${eagle(g)}</g>`;
}

// ——— warrant officers: a silver bar with black squares (or, for CW5, a black line)
function warrant(k: string, squares: number): string {
  const m = metal(k, false);
  const w = 22, h = 64, x = 50 - w / 2, y = 18;
  let out = `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="2" fill="${m.fill}" stroke="${m.edge}" stroke-width="1.3"/>`
    + `<rect x="${x + 3}" y="${y + 3}" width="${w - 6}" height="${h - 6}" rx="1.2" fill="none" stroke="${m.edge}" stroke-opacity=".35" stroke-width=".8"/>`;
  if (!squares) return out + `<rect x="47.6" y="${y + 6}" width="4.8" height="${h - 12}" fill="#15171a"/>`;
  const s = 10, gap = 4.5;
  const total = squares * s + (squares - 1) * gap;
  for (let i = 0; i < squares; i++) {
    const sy = 50 - total / 2 + i * (s + gap);
    out += `<rect x="${50 - s / 2}" y="${f(sy)}" width="${s}" height="${s}" fill="#15171a"/>`;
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
  const veins = [[50, 70, 30, 74], [50, 70, 70, 74], [50, 55, 24, 54], [50, 55, 76, 54], [50, 40, 26, 34], [50, 40, 74, 34], [50, 26, 38, 18], [50, 26, 62, 18]]
    .map(([a, b, c, d]) => `M${a} ${b}L${c} ${d}`).join("");
  // (the right half a shade darker: a leaf pressed in metal, lit from the left)
  const clip = `${k}o`;
  return `<defs><clipPath id="${clip}"><rect x="50" y="0" width="50" height="100"/></clipPath></defs>`
    + `<path d="${path}" fill="${m.fill}"/>`
    + `<path d="${path}" fill="#000" fill-opacity=".14" clip-path="url(#${clip})"/>`
    + `<path d="${path}" fill="none" stroke="${m.edge}" stroke-width="1.4" stroke-linejoin="round"/>`
    + `<path d="M48 80L47 92L53 92L52 80Z" fill="${m.fill}" stroke="${m.edge}" stroke-width="1.2" stroke-linejoin="round"/>`
    + `<path d="M50 12V84" stroke="${m.edge}" stroke-opacity=".6" stroke-width="1.7" stroke-linecap="round"/>`
    + `<path d="${veins}" stroke="${m.edge}" stroke-opacity=".5" stroke-width="1.2" stroke-linecap="round" fill="none"/>`;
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

// ——— colonels (and the specialist's and Sergeant Major of the Army's devices): an eagle, wings
// raised, a shield on its breast, looking to its right
function eagle(m: Metal): string {
  const st = `stroke="${m.edge}" stroke-width="1.1" stroke-linejoin="round"`;
  // the right wing (as you look at it): raised, with five feathers along its lower edge; the left is its mirror
  const wing = "M55 47Q62 30 82 15Q85 13 85 17L84 25L90 27L85 33L91 37L84 42L89 48L81 50L84 57L75 55L74 62L66 57L57 60Z";
  const quills = "M60 51L80 24M60 54L83 36M61 56L81 46M62 58L73 52";
  const half = (t: string, shade: boolean) => `<g${t}><path d="${wing}" fill="${m.fill}" ${st}/>${shade ? `<path d="${wing}" fill="#000" fill-opacity=".1"/>` : ""}<path d="${quills}" stroke="${m.edge}" stroke-width=".8" stroke-opacity=".7" fill="none"/></g>`;
  const wings = half("", true) + half(` transform="translate(100 0) scale(-1 1)"`, false);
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
  return wings + tail + olive + arrows + shield + head;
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

// ——— honors

/** A gold scroll across the bottom with a word on it (as on a unit's crest). */
function scroll(k: string, word: string, y = 70, size = 8.5): string {
  const g = metal(k, true);
  const id = `${k}t`;
  const tail = (s: number) => {
    const x = (v: number) => f(50 + s * (v - 50));
    return `<path d="M${x(18)} ${y + 2}L${x(8)} ${y + 4}L${x(12.5)} ${y + 9}L${x(8)} ${y + 14}L${x(18)} ${y + 12.5}Z" fill="${g.rim}" stroke="${g.edge}" stroke-width="1" stroke-linejoin="round"/>`
      + `<path d="M${x(18)} ${y + 12.5}L${x(14)} ${y + 15.5}L${x(18)} ${y + 15}Z" fill="${GOLD[3]}"/>`;
  };
  return `<defs><path id="${id}" d="M18 ${y + 9.2}Q50 ${y + 3.2} 82 ${y + 9.2}"/></defs>`
    + tail(-1) + tail(1)
    + `<path d="M16 ${y}Q50 ${y - 6} 84 ${y}L84 ${y + 13}Q50 ${y + 7} 16 ${y + 13}Z" fill="${g.fill}" stroke="${g.edge}" stroke-width="1.2" stroke-linejoin="round"/>`
    + `<text font-size="${size}" font-weight="800" letter-spacing=".9" fill="#4a3208" text-anchor="middle"><textPath href="#${id}" startOffset="50%">${word}</textPath></text>`;
}

/** Founder: a gold star in a laurel wreath, over a scroll that says FOUNDER. */
function founder(k: string, small: boolean): string {
  const g = metal(k, true);
  const cy = small ? 50 : 41;
  const r = small ? 33 : 25;
  return wreath(50, cy, r, g, 7) + star(50, cy - 1, small ? 21 : 15.5, g.fill, g.edge)
    + (small ? "" : scroll(k, "FOUNDER", 68));
}

/** OG: an Old Guard tab over "OG" in a gold ring. */
function og(k: string, small: boolean): string {
  const g = metal(k, true);
  const cy = small ? 50 : 61, r = small ? 33 : 22;
  const ring = `<circle cx="50" cy="${cy}" r="${r}" fill="#0f1626" stroke="${g.fill}" stroke-width="${small ? 6 : 4}"/>`
    + `<circle cx="50" cy="${cy}" r="${r + (small ? 3 : 2)}" fill="none" stroke="${g.edge}" stroke-width="1"/>`
    + `<circle cx="50" cy="${cy}" r="${r - (small ? 3 : 2)}" fill="none" stroke="${g.edge}" stroke-width="1"/>`
    + (small ? "" : `<circle cx="50" cy="${cy}" r="${r - 4.5}" fill="none" stroke="${GOLD[1]}" stroke-opacity=".5" stroke-width=".8" stroke-dasharray="1.4 1.6"/>`);
  const letters = `<text x="50" y="${f(cy + (small ? 11.5 : 7.8))}" font-family="Georgia, 'Times New Roman', serif" font-size="${small ? 33 : 23}" font-weight="700" fill="${g.fill}" stroke="${g.edge}" stroke-width="${small ? 1 : 0.7}" text-anchor="middle">OG</text>`;
  if (small) return ring + letters;
  const id = `${k}t`;
  const tab = `<defs><path id="${id}" d="M19 34.5Q50 14 81 34.5"/></defs>`
    + `<path d="M14 31Q50 6 86 31L86 41Q50 17 14 41Z" fill="#141a2a" stroke="${g.fill}" stroke-width="2.4" stroke-linejoin="round"/>`
    + `<text font-size="7.6" font-weight="800" letter-spacing="1.2" fill="${GOLD[1]}" text-anchor="middle"><textPath href="#${id}" startOffset="50%">OLD GUARD</textPath></text>`;
  return tab + ring + letters;
}

/** Contributor: the Engineers' castle in gold, over a scroll that says CONTRIBUTOR. */
function contributor(k: string, small: boolean): string {
  const g = metal(k, true);
  /** a tower or wall with merlons along its top */
  const crenel = (x: number, y: number, w: number, h: number, merlons: number) => {
    const mw = w / (merlons * 2 - 1);
    let d = `M${f(x)} ${f(y + h)}V${f(y)}`;
    for (let i = 0; i < merlons; i++) {
      d += `H${f(x + mw * (2 * i + 1))}`;
      if (i < merlons - 1) d += `V${f(y + 3.6)}H${f(x + mw * (2 * i + 2))}V${f(y)}`;
    }
    return d + `V${f(y + h)}Z`;
  };
  const st = `fill="${g.fill}" stroke="${g.edge}" stroke-width="1.1" stroke-linejoin="round"`;
  const dark = "#3b0a0c";
  const castle = `<path d="${crenel(33, 33, 34, 25, 4)}" ${st}/>`
    + `<path d="${crenel(41, 16, 18, 18, 3)}" ${st}/>`
    + `<path d="${crenel(19, 23, 15, 35, 3)}" ${st}/>`
    + `<path d="${crenel(66, 23, 15, 35, 3)}" ${st}/>`
    + `<path d="M17 58H83V61H17Z" fill="${g.rim}" stroke="${g.edge}" stroke-width="1"/>`
    + `<path d="M45 58V50Q45 45 50 45Q55 45 55 50V58Z" fill="${dark}"/>`
    + `<path d="M24.5 33h4v7h-4zM71.5 33h4v7h-4zM48 22h4v6h-4zM24.5 45h4v6h-4zM71.5 45h4v6h-4z" fill="${dark}"/>`
    + `<path d="M34 40H66M34 47H44M56 47H66" stroke="${g.edge}" stroke-opacity=".3" stroke-width=".8"/>`;
  if (small) return `<g transform="translate(50 50) scale(1.2) translate(-50 -38.5)">${castle}</g>`;
  return `<g transform="translate(0 2)">${castle}</g>` + scroll(k, "CONTRIBUTOR", 70, 7.2);
}

/** Legend: after the Medal of Honor, a gold star in a green wreath under a blue ribbon of stars. */
function legend(k: string, small: boolean): string {
  const g = metal(k, true);
  const green = { fill: "#4f9a43", edge: "#1d4a18" };
  const cy = small ? 50 : 62, r = small ? 30 : 21;
  const medal = wreath(50, cy + 1, r + 2, green, 6) + star(50, cy, r, g.fill, g.edge, 180)
    + `<circle cx="50" cy="${cy}" r="${f(r * 0.3)}" fill="${g.rim}" stroke="${g.edge}" stroke-width="1"/>`
    + `<circle cx="50" cy="${cy}" r="${f(r * 0.17)}" fill="#2f5d86"/>`;
  if (small) return medal;
  let stars = "";
  for (const [x, y] of [[38, 18], [50, 18], [62, 18], [44, 25.5], [56, 25.5]] as const) stars += star(x, y, 3, "#fff", "#c9dbe8");
  const pad = `<rect x="29" y="12" width="42" height="20" rx="2.5" fill="#4e9fd6" stroke="#1d4f73" stroke-width="1.2"/>${stars}`
    + `<path d="M46 32V40M54 32V40" stroke="${g.edge}" stroke-width="1.2"/><rect x="40" y="35" width="20" height="5" rx="1" fill="${g.fill}" stroke="${g.edge}" stroke-width=".9"/>`;
  return pad + medal;
}

/** Champion: after the Bronze Star, a gold star hung from a red, white and blue ribbon. */
function champion(k: string, small: boolean): string {
  const g = metal(k, true);
  const cy = small ? 50 : 64, r = small ? 32 : 20;
  const medal = star(50, cy, r, g.fill, g.edge) + star(50, cy - r * 0.04, r * 0.3, g.rim, g.edge);
  if (small) return medal;
  const clip = `${k}c`;
  const drape = "M31 12H69V35L50 46L31 35Z";
  const ribbon = `<defs><clipPath id="${clip}"><path d="${drape}"/></clipPath></defs>`
    + `<g clip-path="url(#${clip})"><rect x="31" y="12" width="38" height="34" fill="#b3262e"/>`
    + `<rect x="31" y="12" width="3.4" height="34" fill="#f4f1ea"/><rect x="65.6" y="12" width="3.4" height="34" fill="#f4f1ea"/>`
    + `<rect x="45.5" y="12" width="9" height="34" fill="#f4f1ea"/><rect x="47.2" y="12" width="5.6" height="34" fill="#2b4b8c"/></g>`
    + `<path d="${drape}" fill="none" stroke="#3d0d10" stroke-width="1.2" stroke-linejoin="round"/>`
    + `<circle cx="50" cy="${cy - r - 1}" r="3" fill="none" stroke="${g.fill}" stroke-width="2"/>`;
  return ribbon + medal;
}

/** Pathfinder: a gold torch with silver wings. */
function pathfinder(k: string): string {
  const g = metal(k, true), s = metal(k, false);
  const wing = "M43 47C35 40 22 39 9 43C12 45 14 46.5 12 48.5C17 49.5 19 51 17 53C21 54 23 55.5 21.5 57.5C26 58.5 30 59.5 30 61.5C35 62 40 61 44 58Z";
  const quills = "M40 49L14 47M40 53L19 52M40 56L24 57";
  const half = (t: string) => `<g${t}><path d="${wing}" fill="${s.fill}" stroke="${s.edge}" stroke-width="1.1" stroke-linejoin="round"/><path d="${quills}" stroke="${s.edge}" stroke-opacity=".55" stroke-width=".8"/></g>`;
  const torch = `<path d="M45 46H55L52.5 84H47.5Z" fill="${g.fill}" stroke="${g.edge}" stroke-width="1.1" stroke-linejoin="round"/>`
    + `<path d="M46.4 56H53.6M46.9 66H53.1M47.3 76H52.7" stroke="${g.edge}" stroke-opacity=".45" stroke-width=".9"/>`
    + `<rect x="41" y="39" width="18" height="8" rx="2" fill="${g.rim}" stroke="${g.edge}" stroke-width="1.1"/>`
    + `<path d="M50 11C59 21 62 29 57 39H43C38 29 41 21 50 11Z" fill="${g.fill}" stroke="${g.edge}" stroke-width="1.1" stroke-linejoin="round"/>`
    + `<path d="M50 21C54 27 55 32 52.5 37H47.5C45 32 46 27 50 21Z" fill="${GOLD[0]}" stroke="${g.edge}" stroke-opacity=".5" stroke-width=".7"/>`;
  return half("") + half(` transform="translate(100 0) scale(-1 1)"`) + torch;
}

/** Bug Hunter: a gold beetle in a silver sight. */
function bugHunter(k: string): string {
  const g = metal(k, true), s = metal(k, false);
  const sight = `<circle cx="50" cy="50" r="31" fill="none" stroke="${s.fill}" stroke-width="4.5"/>`
    + `<circle cx="50" cy="50" r="33.4" fill="none" stroke="${s.edge}" stroke-width=".9"/><circle cx="50" cy="50" r="28.6" fill="none" stroke="${s.edge}" stroke-width=".9"/>`
    + `<path d="M50 13V27M50 73V87M13 50H27M73 50H87" stroke="${s.fill}" stroke-width="3.4" stroke-linecap="round"/>`
    + `<path d="M50 13V27M50 73V87M13 50H27M73 50H87" stroke="${s.edge}" stroke-width=".7" stroke-opacity=".6"/>`;
  const legs = "M42 46L33 41M41 53L31 53M42 60L33 66M58 46L67 41M59 53L69 53M58 60L67 66M47 37L42 30M53 37L58 30";
  const bug = `<path d="${legs}" stroke="${g.edge}" stroke-width="2.2" stroke-linecap="round"/>`
    + `<ellipse cx="50" cy="55" rx="10" ry="12.5" fill="${g.fill}" stroke="${g.edge}" stroke-width="1.2"/>`
    + `<path d="M50 43V67" stroke="${g.edge}" stroke-width="1.1"/><path d="M50 43Q43 50 44 64" fill="none" stroke="#000" stroke-opacity=".15" stroke-width="3"/>`
    + `<ellipse cx="50" cy="40" rx="6" ry="4.6" fill="${g.rim}" stroke="${g.edge}" stroke-width="1.1"/>`;
  return sight + bug;
}

/** Sharpshooter: a silver cross with a target at its heart (after the Army's marksmanship badge). */
function sharpshooter(k: string): string {
  const s = metal(k, false);
  const arm = "M44.5 44L55.5 44L65 13Q50 18.5 35 13Z";
  let cross = "";
  for (const a of [0, 90, 180, 270]) {
    const t = a ? ` transform="rotate(${a} 50 50)"` : "";
    cross += `<path d="${arm}" fill="${s.fill}" stroke="${s.edge}" stroke-width="1.2" stroke-linejoin="round"${t}/>`
      + `<path d="M50 44L65 13Q57.5 15.8 50 16.4Z" fill="#000" fill-opacity=".14"${t}/>`;
  }
  const target = `<circle cx="50" cy="50" r="13" fill="${s.fill}" stroke="${s.edge}" stroke-width="1.2"/>`
    + `<circle cx="50" cy="50" r="9.4" fill="#1d2433"/><circle cx="50" cy="50" r="6.2" fill="${s.fill}"/><circle cx="50" cy="50" r="3" fill="#1d2433"/>`;
  return cross + target;
}

/** Kind Heart: after the Purple Heart, a purple heart in a gold rim under a little shield. */
function kindHeart(k: string, small: boolean): string {
  const g = metal(k, true);
  const heart = "M50 86C30 72 16 60 16 46C16 35 25 28 34 28C42 28 47 33 50 38C53 33 58 28 66 28C75 28 84 35 84 46C84 60 70 72 50 86Z";
  const grad = `${k}h`;
  const shape = `<defs><linearGradient id="${grad}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#8e4bb5"/><stop offset="1" stop-color="#4b1f66"/></linearGradient></defs>`
    + `<path d="${heart}" fill="${g.fill}" stroke="${g.edge}" stroke-width="1.3" stroke-linejoin="round"/>`
    + `<g transform="translate(50 54) scale(.78) translate(-50 -54)"><path d="${heart}" fill="url(#${grad})" stroke="${g.edge}" stroke-width="1.3"/></g>`
    + `<path d="M50 44C46 39 39 39 37 45" fill="none" stroke="#fff" stroke-opacity=".18" stroke-width="2.4" stroke-linecap="round"/>`;
  if (small) return `<g transform="translate(50 52) scale(1.12) translate(-50 -57)">${shape}</g>`;
  const leaf = (x: number, y: number, r: number) => `<ellipse cx="${x}" cy="${y}" rx="2" ry="4" transform="rotate(${r} ${x} ${y})" fill="#4f9a43" stroke="#1d4a18" stroke-width=".7"/>`;
  const crest = leaf(39, 22, -60) + leaf(36, 27, -40) + leaf(61, 22, 60) + leaf(64, 27, 40)
    + `<path d="M43 13H57V22Q57 28 50 30Q43 28 43 22Z" fill="#f4f1ea" stroke="${g.edge}" stroke-width="1.1"/>`
    + `<path d="M43.6 19.5H56.4M43.6 23.5H56.4" stroke="#b3262e" stroke-width="2"/>`
    + `<circle cx="46.5" cy="16" r="1" fill="#b3262e"/><circle cx="50" cy="16" r="1" fill="#b3262e"/><circle cx="53.5" cy="16" r="1" fill="#b3262e"/>`;
  return `<g transform="translate(0 4)">${shape}</g>` + crest;
}

/** Veteran: four gold service stripes, on the slant. */
function serviceStripes(k: string): string {
  const g = metal(k, true);
  let d = "";
  for (let i = 0; i < 4; i++) {
    const x = 10 + i * 12;
    d += `M${x} 70L${x + 9} 70L${x + 41} 32L${x + 32} 32Z`;
  }
  return `<path d="${d}" fill="${g.fill}" stroke="${g.edge}" stroke-width="1.2" stroke-linejoin="round"/>`;
}

/** An insignia as an element (an <span> holding the SVG). */
export function insignia(id: string, px = 48, label?: string): HTMLElement {
  const el = document.createElement("span");
  el.className = "insignia-wrap";
  el.innerHTML = insigniaSvg(id, px, label);
  return el;
}
