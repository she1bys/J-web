import { badgeInfo } from "@joanagame/shared/badges";

/**
 * The badges, drawn in SVG as solid 3D emblems on a clear background, in the manner of a shooter's
 * rank badges: thick metal pieces with a bevelled edge, a side you can see below the face, a dark
 * outline and a soft shadow. The designs follow the U.S. Army's: chevrons and rockers (bronze for
 * the junior ranks, silver for the sergeants, gold for the senior ones), bars, oak leaves, an eagle
 * and stars for officers, and for the honors a laurel wreath, the Engineers' castle, the Medal of
 * Honor, the Bronze Star, the Pathfinder's torch, the marksmanship cross, the Purple Heart and
 * service stripes.
 *
 * Every piece is a `slab`: one shape drawn as its side (pushed down), its face (lit from above),
 * a light bevel along its top edges and a dark one along its bottom edges, and an outline.
 * Small (28px and under) they're drawn without words or shadow.
 */

type Mat = "gold" | "silver" | "bronze" | "red" | "blue" | "green" | "purple" | "black" | "white";
interface Material { face: [string, string, string, string]; side: string; line: string; hi: string; lo: string }
const MAT: Record<Mat, Material> = {
  gold: { face: ["#fff7d6", "#ffd660", "#e3a636", "#b77d1f"], side: "#6e4710", line: "#2b1903", hi: "#fffdf0", lo: "#8a560c" },
  silver: { face: ["#ffffff", "#e6ebf0", "#b9c2cc", "#8a949f"], side: "#434a53", line: "#171b20", hi: "#ffffff", lo: "#56606b" },
  bronze: { face: ["#ffe6cc", "#eda66a", "#c27538", "#8d4c1e"], side: "#55290c", line: "#221004", hi: "#fff5ea", lo: "#7a3c12" },
  red: { face: ["#ff9a96", "#e1343b", "#a3151f", "#6a0a12"], side: "#46060b", line: "#210307", hi: "#ffd8d6", lo: "#58090f" },
  blue: { face: ["#a8d0ff", "#3f80dc", "#1d4d9e", "#102c60"], side: "#0b1f45", line: "#050f24", hi: "#dcebff", lo: "#0c285a" },
  green: { face: ["#c2f3ac", "#55b244", "#2b7b26", "#164a14"], side: "#0e3a0c", line: "#051d05", hi: "#e6ffdb", lo: "#0f430d" },
  purple: { face: ["#e7c2ff", "#a057d6", "#6b2b9e", "#3e1460"], side: "#2a0c44", line: "#140522", hi: "#f6e8ff", lo: "#371059" },
  black: { face: ["#5d636b", "#30353c", "#1b1e23", "#0c0d10"], side: "#050607", line: "#000000", hi: "#8f98a3", lo: "#000000" },
  white: { face: ["#ffffff", "#f3f5f7", "#d6dbe0", "#aeb5bd"], side: "#646c75", line: "#2f353c", hi: "#ffffff", lo: "#8a929b" },
};

/** One drawing: its ids, the materials it used, its clip paths, and the scale it's drawing at. */
class Ctx {
  n = 0;
  u = 1; // how much to thicken lines and bevels (inside a group that's scaled down)
  readonly used = new Set<Mat>();
  readonly defs: string[] = [];
  constructor(readonly k: string, readonly small: boolean) {}
  id(): string { return `${this.k}c${++this.n}`; }
  /** Draw at a scale (lines and bevels stay the same thickness on screen). */
  scaled(s: number, draw: () => string): string {
    const before = this.u;
    this.u = before / s;
    try { return draw(); } finally { this.u = before; }
  }
}

let count = 0;

/** A badge as SVG markup. `px`: its size; `label`: what a screen reader says (default: its name). */
export function insigniaSvg(id: string, px = 48, label?: string): string {
  const info = badgeInfo(id);
  const k = `ins${++count}`;
  const c = new Ctx(k, px <= 28);
  const name = label ?? info?.name ?? "Badge";
  const body = art(id, c);
  const grads = [...c.used].map(m => {
    const [a, b, d, e] = MAT[m].face;
    return `<linearGradient id="${k}-${m}" x1="0" y1="0" x2=".3" y2="1"><stop offset="0" stop-color="${a}"/><stop offset=".3" stop-color="${b}"/><stop offset=".85" stop-color="${d}"/><stop offset="1" stop-color="${e}"/></linearGradient>`;
  }).join("");
  const shadow = c.small ? "" : `<filter id="${k}f" x="-20%" y="-20%" width="140%" height="150%"><feDropShadow dx="0" dy="2.2" stdDeviation="1.8" flood-color="#000" flood-opacity=".42"/></filter>`;
  return `<svg class="insignia insignia-${info?.group ?? "enlisted"}" viewBox="0 0 100 100" width="${px}" height="${px}" role="img" aria-label="${esc(name)}"><title>${esc(name)}</title>`
    + `<defs>${grads}${shadow}${c.defs.join("")}</defs>`
    + (c.small ? body : `<g filter="url(#${k}f)">${body}</g>`) + `</svg>`;
}

const esc = (s: string): string => s.replace(/[&<>"]/g, ch => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[ch]!);
const f = (x: number): string => (Math.round(x * 100) / 100).toString();

/**
 * A shape as a solid piece: its side, its face, its bevels and its outline. `inner` is drawn on
 * the face (facets, veins, inlays), under the bevel.
 */
function slab(c: Ctx, d: string, mat: Mat, o: { depth?: number; bevel?: number; line?: number; inner?: string } = {}): string {
  c.used.add(mat);
  const M = MAT[mat];
  const u = c.u;
  const depth = (o.depth ?? 3.2) * u, bevel = (o.bevel ?? 1.9) * u, line = (o.line ?? 1.3) * u;
  const clip = c.id();
  c.defs.push(`<clipPath id="${clip}"><path d="${d}"/></clipPath>`);
  const join = `stroke-linejoin="round"`;
  return `<path d="${d}" transform="translate(0 ${f(depth)})" fill="${M.side}" stroke="${M.line}" stroke-width="${f(line)}" ${join}/>`
    + `<path d="${d}" transform="translate(0 ${f(depth / 2)})" fill="${M.side}"/>`
    + `<path d="${d}" fill="url(#${c.k}-${mat})"/>`
    + `<g clip-path="url(#${clip})">${o.inner ?? ""}`
    + `<path d="${d}" fill="none" stroke="${M.hi}" stroke-opacity=".9" stroke-width="${f(bevel * 2)}" transform="translate(${f(bevel * 0.3)} ${f(bevel)})" ${join}/>`
    + `<path d="${d}" fill="none" stroke="${M.lo}" stroke-opacity=".6" stroke-width="${f(bevel * 2)}" transform="translate(${f(-bevel * 0.3)} ${f(-bevel)})" ${join}/>`
    + `</g>`
    + `<path d="${d}" fill="none" stroke="${M.line}" stroke-width="${f(line)}" ${join}/>`;
}

/** Words pressed into metal (dark, with a light edge below). */
function engraved(c: Ctx, text: string, size: number, pathId: string | null, x = 50, y = 50, color = "#3a2405"): string {
  const body = pathId ? `<textPath href="#${pathId}" startOffset="50%">${text}</textPath>` : text;
  const at = pathId ? "" : ` x="${f(x)}" y="${f(y)}"`;
  const style = `font-size="${f(size)}" font-weight="900" letter-spacing="${f(size * 0.1)}" text-anchor="middle" font-family="'Arial Black', 'Helvetica Neue', Arial, sans-serif"`;
  return `<text${at} ${style} fill="#fff" fill-opacity=".55" transform="translate(0 ${f(0.7 * c.u)})">${body}</text><text${at} ${style} fill="${color}">${body}</text>`;
}

// ——— shapes

/** A five-pointed star (point up, unless turned). */
function starPath(cx: number, cy: number, r: number, turn = 0, inner = 0.42): string {
  let d = "";
  for (let i = 0; i < 10; i++) {
    const a = ((turn - 90 + i * 36) * Math.PI) / 180;
    const rr = i % 2 ? r * inner : r;
    d += `${i ? "L" : "M"}${f(cx + rr * Math.cos(a))} ${f(cy + rr * Math.sin(a))}`;
  }
  return d + "Z";
}

/** The star's facets: each point half in shade. */
function facets(cx: number, cy: number, r: number, turn = 0, inner = 0.42): string {
  let dark = "", light = "";
  const p = (i: number) => {
    const a = ((turn - 90 + i * 36) * Math.PI) / 180;
    const rr = i % 2 ? r * inner : r;
    return `${f(cx + rr * Math.cos(a))} ${f(cy + rr * Math.sin(a))}`;
  };
  for (let i = 0; i < 10; i += 2) {
    dark += `M${f(cx)} ${f(cy)}L${p(i)}L${p(i + 1)}Z`;
    light += `M${f(cx)} ${f(cy)}L${p(i)}L${p(i + 9)}Z`;
  }
  return `<path d="${dark}" fill="#000" fill-opacity=".22"/><path d="${light}" fill="#fff" fill-opacity=".14"/>`;
}

function star(c: Ctx, cx: number, cy: number, r: number, mat: Mat, turn = 0, o: { depth?: number } = {}): string {
  return slab(c, starPath(cx, cy, r, turn), mat, { inner: facets(cx, cy, r, turn), bevel: Math.min(2.3, r / 6), depth: o.depth ?? Math.min(3.2, r / 4.5) });
}

/** A circle as a path (clockwise, or anticlockwise to cut a hole in another). */
function circle(cx: number, cy: number, r: number, ccw = false): string {
  const s = ccw ? 0 : 1;
  return `M${f(cx - r)} ${f(cy)}A${f(r)} ${f(r)} 0 1 ${s} ${f(cx + r)} ${f(cy)}A${f(r)} ${f(r)} 0 1 ${s} ${f(cx - r)} ${f(cy)}Z`;
}
const ring = (cx: number, cy: number, r1: number, r2: number): string => circle(cx, cy, r1) + circle(cx, cy, r2, true);

/** A path with every x mirrored about the middle (absolute commands only). */
function mirror(d: string): string {
  let i = 0;
  return d.replace(/[A-Za-z]|-?\d*\.?\d+/g, t => {
    if (/[A-Za-z]/.test(t)) { i = 0; return t; }
    return (i++ % 2 === 0 ? f(100 - Number(t)) : t);
  });
}

/** A closed, smooth curve through these points (Catmull-Rom). */
function smooth(p: [number, number][]): string {
  const at = (i: number) => p[(i + p.length) % p.length]!;
  let d = `M${f(p[0]![0])} ${f(p[0]![1])}`;
  for (let i = 0; i < p.length; i++) {
    const [p0, p1, p2, p3] = [at(i - 1), at(i), at(i + 1), at(i + 2)];
    d += `C${f(p1[0] + (p2[0] - p0[0]) / 6)} ${f(p1[1] + (p2[1] - p0[1]) / 6)} ${f(p2[0] - (p3[0] - p1[0]) / 6)} ${f(p2[1] - (p3[1] - p1[1]) / 6)} ${f(p2[0])} ${f(p2[1])}`;
  }
  return d + "Z";
}

const rect = (x: number, y: number, w: number, h: number): string => `M${f(x)} ${f(y)}H${f(x + w)}V${f(y + h)}H${f(x)}Z`;

// ——— which is which

function art(id: string, c: Ctx): string {
  switch (id) {
    case "pv2": return enlisted(c, "bronze", 1, 0);
    case "pfc": return enlisted(c, "bronze", 1, 1);
    case "spc": return specialist(c);
    case "cpl": return enlisted(c, "bronze", 2, 0);
    case "sgt": return enlisted(c, "silver", 3, 0);
    case "ssg": return enlisted(c, "silver", 3, 1);
    case "sfc": return enlisted(c, "silver", 3, 2);
    case "msg": return enlisted(c, "silver", 3, 3);
    case "1sg": return enlisted(c, "gold", 3, 3, "diamond");
    case "sgm": return enlisted(c, "gold", 3, 3, "star");
    case "csm": return enlisted(c, "gold", 3, 3, "wreath");
    case "sma": return enlisted(c, "gold", 3, 3, "eagle");
    case "wo1": return warrant(c, 1);
    case "cw2": return warrant(c, 2);
    case "cw3": return warrant(c, 3);
    case "cw4": return warrant(c, 4);
    case "cw5": return warrant(c, 0);
    case "2lt": return bars(c, 1, "gold");
    case "1lt": return bars(c, 1, "silver");
    case "cpt": return bars(c, 2, "silver");
    case "maj": return oakLeaf(c, "gold");
    case "ltc": return oakLeaf(c, "silver");
    case "col": return `<g transform="translate(50 50) scale(1.08) translate(-50 -50)">${c.scaled(1.08, () => eagle(c, "silver"))}</g>`;
    case "bg": return starRow(c, 1);
    case "mg": return starRow(c, 2);
    case "ltg": return starRow(c, 3);
    case "gen": return starRow(c, 4);
    case "ga": return starRing(c);
    case "founder": return founder(c);
    case "og": return og(c);
    case "contrib": return contributor(c);
    case "legend": return legend(c);
    case "champ": return champion(c);
    case "pathfind": return pathfinder(c);
    case "bughunt": return bugHunter(c);
    case "sharp": return sharpshooter(c);
    case "heart": return kindHeart(c);
    case "veteran": return serviceStripes(c);
    default: return starRow(c, 1);
  }
}

// ——— enlisted: chevrons (points up) above rockers (curving down), a device between them

type Device = "diamond" | "star" | "wreath" | "eagle";
function enlisted(c: Ctx, mat: Mat, chevrons: number, rockers: number, device?: Device): string {
  const t = 9, gap = 3.6, step = t + gap, x0 = 12, h = 24, d = 11;
  let path = "";
  for (let i = 0; i < chevrons; i++) {
    const y = i * step;
    path += `M${x0} ${f(y + h)}L50 ${f(y)}L${100 - x0} ${f(y + h)}L${100 - x0} ${f(y + h + t)}L50 ${f(y + t)}L${x0} ${f(y + h + t)}Z`;
  }
  const lastApex = (chevrons - 1) * step;
  const r0 = lastApex + h + t + gap; // the top of the first rocker's ends
  for (let i = 0; i < rockers; i++) {
    const y = r0 + i * step;
    path += `M${x0} ${f(y)}Q50 ${f(y + 2 * d)} ${100 - x0} ${f(y)}L${100 - x0} ${f(y + t)}Q50 ${f(y + 2 * d + t)} ${x0} ${f(y + t)}Z`;
  }
  const height = rockers ? r0 + (rockers - 1) * step + d + t : lastApex + h + t;
  const w = 100 - 2 * x0;
  const s = Math.min(84 / height, 86 / w, 1.25);
  const ox = 50 - 50 * s, oy = 48 - (height / 2) * s;
  return `<g transform="translate(${f(ox)} ${f(oy)}) scale(${f(s)})">` + c.scaled(s, () => {
    let out = slab(c, path, mat, { depth: 3, bevel: 1.5 });
    if (device) {
      const cy = (lastApex + t + r0 + d) / 2 + 1.5;
      if (device === "diamond") {
        out += slab(c, `M50 ${f(cy - 13)}L60 ${f(cy)}L50 ${f(cy + 13)}L40 ${f(cy)}Z`, "gold", { depth: 2.4, bevel: 1.8 })
          + slab(c, `M50 ${f(cy - 7.5)}L55.8 ${f(cy)}L50 ${f(cy + 7.5)}L44.2 ${f(cy)}Z`, "red", { depth: 0.8, bevel: 1.2, line: 1 });
      }
      if (device === "star") out += star(c, 50, cy, 12.5, "gold");
      if (device === "wreath") out += wreath(c, 50, cy + 1, 14, "gold", 5) + star(c, 50, cy - 0.5, 8.5, "gold");
      if (device === "eagle") {
        out += `<g transform="translate(50 ${f(cy)}) scale(.3) translate(-50 -52)">${c.scaled(0.3, () => eagle(c, "gold"))}</g>`
          + star(c, 32, cy + 1, 5.8, "gold") + star(c, 68, cy + 1, 5.8, "gold");
      }
    }
    return out;
  }) + `</g>`;
}

/** Laurel: two branches rising from the bottom up either side, open at the top. */
function wreath(c: Ctx, cx: number, cy: number, r: number, mat: Mat, leaves = 6): string {
  const from = 12, to = 148;
  const len = r * 0.46, wid = r * 0.14;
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
      const k = Math.cos(0.62), q = Math.sin(0.62) * out;
      const dir = [p.t[0]! * k + p.o[0]! * q, p.t[1]! * k + p.o[1]! * q];
      const nrm = [-dir[1]!, dir[0]!];
      const L = len * scale, W = wid * scale;
      const tip = [p.x + dir[0]! * L, p.y + dir[1]! * L];
      const m = [p.x + dir[0]! * L * 0.45, p.y + dir[1]! * L * 0.45];
      fronds += `M${f(p.x)} ${f(p.y)}Q${f(m[0]! + nrm[0]! * W * 2)} ${f(m[1]! + nrm[1]! * W * 2)} ${f(tip[0]!)} ${f(tip[1]!)}Q${f(m[0]! - nrm[0]! * W * 2)} ${f(m[1]! - nrm[1]! * W * 2)} ${f(p.x)} ${f(p.y)}Z`;
    };
    const step = (to - from) / leaves;
    for (let i = 0; i < leaves; i++) {
      leaf(from + i * step, 1);
      leaf(from + (i + 0.5) * step, -1, 0.9);
    }
    leaf(to, 0, 0.85);
  }
  const M = MAT[mat];
  return `<path d="${stems}" fill="none" stroke="${M.line}" stroke-width="${f(Math.max(2.6, r / 6) * c.u)}" stroke-linecap="round"/>`
    + `<path d="${stems}" fill="none" stroke="${M.face[2]}" stroke-width="${f(Math.max(1.2, r / 13) * c.u)}" stroke-linecap="round"/>`
    + slab(c, fronds, mat, { depth: Math.min(2.4, r / 10), bevel: Math.min(1.6, r / 16), line: 1 });
}

// ——— the eagle (colonels; the specialist's and Sergeant Major of the Army's devices)
const WING = "M55 47Q62 30 82 15Q85 13 85 17L84 25L90 27L85 33L91 37L84 42L89 48L81 50L84 57L75 55L74 62L66 57L57 60Z";
const QUILLS = "M60 51L80 24M60 54L83 36M61 56L81 46M62 58L73 52";
function eagle(c: Ctx, mat: Mat): string {
  const M = MAT[mat];
  const quills = `<path d="${QUILLS + mirror(QUILLS)}" stroke="${M.lo}" stroke-opacity=".7" stroke-width="${f(1.1 * c.u)}" fill="none"/>`;
  const shield = "M42 47H58V60Q58 68 50 71Q42 68 42 60Z";
  return slab(c, WING + mirror(WING), mat, { inner: quills })
    + slab(c, "M44 68L39 84L45 81L47 86L50 82L53 86L55 81L61 84L56 68Z", mat, { bevel: 1.6 })
    + slab(c, shield, mat, {
      bevel: 1.6,
      inner: `<path d="M42 47H58V53H42Z" fill="${MAT.blue.face[2]}"/><path d="M45.2 53V68M48.4 53V71M51.6 53V71M54.8 53V68" stroke="${MAT.red.face[2]}" stroke-width="${f(1.6 * c.u)}"/>`,
    })
    + slab(c, "M54 47Q55 38 51 32Q47 28 42 30L35.5 32.5L41 34.5Q44 38 46 47Z", mat, { bevel: 1.5, inner: `<circle cx="44" cy="32.8" r="1.4" fill="${M.line}"/>` })
    + slab(c, "M35.5 32.5L41 34.5L39 31.4Z", "gold", { depth: 1, bevel: 0.6, line: 0.8 });
}

// ——— specialists: an eagle on an arched shield
function specialist(c: Ctx): string {
  const outer = "M12 52Q50 2 88 52L88 82Q50 50 12 82Z";
  const inner = "M20 54Q50 16 80 54L80 70Q50 46 20 70Z";
  return slab(c, outer, "bronze", { depth: 3.6 })
    + slab(c, inner, "black", { depth: 0.8, bevel: 1.4, line: 1 })
    + `<g transform="translate(50 49) scale(.4) translate(-50 -52)">${c.scaled(0.4, () => eagle(c, "gold"))}</g>`;
}

// ——— warrant officers: a silver bar with black squares (CW5: a black line)
function warrant(c: Ctx, squares: number): string {
  const w = 28, h = 78, x = 50 - w / 2, y = 9;
  const bar = `M${x + 3} ${y}H${x + w - 3}Q${x + w} ${y} ${x + w} ${y + 3}V${y + h - 3}Q${x + w} ${y + h} ${x + w - 3} ${y + h}H${x + 3}Q${x} ${y + h} ${x} ${y + h - 3}V${y + 3}Q${x} ${y} ${x + 3} ${y}Z`;
  let marks = "";
  if (!squares) marks = rect(46.5, y + 8, 7, h - 16);
  else {
    const s = 12, gap = 4.5;
    const total = squares * s + (squares - 1) * gap;
    for (let i = 0; i < squares; i++) marks += rect(50 - s / 2, 48 - total / 2 + i * (s + gap), s, s);
  }
  return slab(c, bar, "silver", { depth: 3.8 }) + slab(c, marks, "black", { depth: 0.6, bevel: 1.2, line: 0.9 });
}

// ——— lieutenants and captains: bars
function bars(c: Ctx, n: number, mat: Mat): string {
  const w = n === 1 ? 24 : 20, h = 76, y = 10;
  const xs = n === 1 ? [50 - w / 2] : [50 - w - 4, 54];
  const one = (x: number) => `M${x + 3} ${y}H${x + w - 3}Q${x + w} ${y} ${x + w} ${y + 3}V${y + h - 3}Q${x + w} ${y + h} ${x + w - 3} ${y + h}H${x + 3}Q${x} ${y + h} ${x} ${y + h - 3}V${y + 3}Q${x} ${y} ${x + 3} ${y}Z`;
  const groove = xs.map(x => `<path d="M${x + 5} ${y + 6}V${y + h - 6}M${x + w - 5} ${y + 6}V${y + h - 6}" stroke="${MAT[mat].lo}" stroke-opacity=".45" stroke-width="1.2"/>`).join("");
  const links = n === 2 ? slab(c, rect(xs[0]! + w - 1, y + 12, 10, 5) + rect(xs[0]! + w - 1, y + h - 17, 10, 5), mat, { depth: 1.6, bevel: 1 }) : "";
  return links + slab(c, xs.map(one).join(""), mat, { depth: 3.8, inner: groove });
}

// ——— majors and lieutenant colonels: an oak leaf
function oakLeaf(c: Ctx, mat: Mat): string {
  const left: [number, number][] = [[46, 80], [31, 77], [26, 70], [33, 65], [41, 63], [26, 59], [19, 51], [25, 45], [38, 44], [25, 39], [22, 31], [29, 27], [40, 27], [33, 21], [37, 14], [44, 12], [50, 8]];
  const pts = [...left, ...left.slice(0, -1).reverse().map(([x, y]) => [100 - x, y] as [number, number])];
  const leaf = smooth(pts);
  const M = MAT[mat];
  const veins = [[50, 70, 30, 74], [50, 70, 70, 74], [50, 55, 24, 54], [50, 55, 76, 54], [50, 40, 26, 34], [50, 40, 74, 34], [50, 26, 38, 18], [50, 26, 62, 18]]
    .map(([a, b, x, y]) => `M${a} ${b}L${x} ${y}`).join("");
  const inner = `<path d="M50 0H100V100H50Z" fill="#000" fill-opacity=".12"/>`
    + `<path d="M50 12V82" stroke="${M.lo}" stroke-opacity=".7" stroke-width="2.2" stroke-linecap="round"/>`
    + `<path d="${veins}" stroke="${M.lo}" stroke-opacity=".55" stroke-width="1.5" stroke-linecap="round"/>`;
  return `<g transform="translate(50 50) scale(1.08) translate(-50 -51)">` + c.scaled(1.08, () =>
    slab(c, "M47.5 78L46.5 92L53.5 92L52.5 78Z", mat, { bevel: 1 }) + slab(c, leaf, mat, { inner, depth: 3.6 })) + `</g>`;
}

// ——— generals: stars
function starRow(c: Ctx, n: number): string {
  const r = [0, 34, 22, 15.5, 12][n]!;
  const gap = r * 2.04;
  const x0 = 50 - ((n - 1) * gap) / 2;
  let out = "";
  for (let i = 0; i < n; i++) out += star(c, x0 + i * gap, 51, r, "silver");
  return out;
}

/** The General of the Army: five gold stars in a ring. */
function starRing(c: Ctx): string {
  let out = "";
  for (let i = 0; i < 5; i++) {
    const a = -90 + i * 72;
    const rad = (a * Math.PI) / 180;
    out += star(c, 50 + Math.cos(rad) * 25, 52 + Math.sin(rad) * 25, 16, "gold", a + 90 + 180);
  }
  return out;
}

// ——— honors

/** A scroll across the bottom with a word on it. */
function scroll(c: Ctx, word: string, y: number, size: number): string {
  const id = c.id();
  const tails = `M18 ${y + 2}L6 ${y + 4}L11 ${y + 9.5}L6 ${y + 15}L18 ${y + 13}Z` + mirror(`M18 ${y + 2}L6 ${y + 4}L11 ${y + 9.5}L6 ${y + 15}L18 ${y + 13}Z`);
  c.defs.push(`<path id="${id}" d="M17 ${y + 10}Q50 ${y + 3.6} 83 ${y + 10}"/>`);
  return slab(c, tails, "gold", { depth: 2, bevel: 1.4 })
    + slab(c, `M14 ${y}Q50 ${y - 7} 86 ${y}L86 ${y + 14}Q50 ${y + 7} 14 ${y + 14}Z`, "gold", { depth: 2.6, bevel: 1.6 })
    + engraved(c, word, size, id);
}

/** Founder: a gold star in a laurel wreath, over a scroll that says FOUNDER. */
function founder(c: Ctx): string {
  if (c.small) return wreath(c, 50, 50, 36, "gold", 6) + star(c, 50, 48, 25, "gold");
  return wreath(c, 50, 40, 30, "gold", 6) + star(c, 50, 38, 19, "gold") + scroll(c, "FOUNDER", 70, 9);
}

/** OG: "OG" on a blue medallion in a gold ring, under an Old Guard tab. */
function og(c: Ctx): string {
  const cy = c.small ? 50 : 60, R = c.small ? 42 : 30, r = R - (c.small ? 8 : 6);
  const letters = (size: number, y: number) => {
    const style = `x="50" y="${f(y)}" font-family="Georgia, 'Times New Roman', serif" font-size="${size}" font-weight="700" text-anchor="middle"`;
    c.used.add("gold");
    return `<text ${style} fill="${MAT.gold.side}" stroke="${MAT.gold.line}" stroke-width="1" transform="translate(0 2)">OG</text>`
      + `<text ${style} fill="url(#${c.k}-gold)" stroke="${MAT.gold.line}" stroke-width=".9">OG</text>`;
  };
  const medal = slab(c, circle(50, cy, r + 0.5), "blue", { depth: 0.5, bevel: 1.6 })
    + slab(c, ring(50, cy, R, r), "gold", { depth: 3.6 })
    + letters(c.small ? 34 : 25, cy + (c.small ? 12 : 8.8));
  if (c.small) return medal;
  const id = c.id();
  c.defs.push(`<path id="${id}" d="M17 27Q50 2 83 27"/>`);
  return slab(c, "M8 24Q50 -8 92 24L86 33Q50 6 14 33Z", "gold", { depth: 3 }) + engraved(c, "OLD GUARD", 8.4, id) + medal;
}

/** Contributor: a silver castle on a red shield in gold, over a scroll that says CONTRIBUTOR. */
function contributor(c: Ctx): string {
  const crenel = (x: number, y: number, w: number, h: number, merlons: number) => {
    const mw = w / (merlons * 2 - 1);
    let d = `M${f(x)} ${f(y + h)}V${f(y)}`;
    for (let i = 0; i < merlons; i++) {
      d += `H${f(x + mw * (2 * i + 1))}`;
      if (i < merlons - 1) d += `V${f(y + 3.6)}H${f(x + mw * (2 * i + 2))}V${f(y)}`;
    }
    return d + `V${f(y + h)}Z`;
  };
  const castle = (dy: number) => {
    const walls = crenel(33, 33 + dy, 34, 25, 4) + crenel(41, 16 + dy, 18, 18, 3) + crenel(19, 23 + dy, 15, 35, 3) + crenel(66, 23 + dy, 15, 35, 3);
    const holes = `M45 ${58 + dy}V${50 + dy}Q45 ${45 + dy} 50 ${45 + dy}Q55 ${45 + dy} 55 ${50 + dy}V${58 + dy}Z`
      + rect(24.5, 33 + dy, 4, 7) + rect(71.5, 33 + dy, 4, 7) + rect(48, 22 + dy, 4, 6) + rect(24.5, 45 + dy, 4, 6) + rect(71.5, 45 + dy, 4, 6);
    return slab(c, walls, "silver", { depth: 2.6, bevel: 1.6, inner: `<path d="${holes}" fill="${MAT.red.side}"/>` });
  };
  const shield = "M12 8H88V46Q88 76 50 94Q12 76 12 46Z";
  const field = "M19 15H81V46Q81 70 50 86Q19 70 19 46Z";
  const badge = slab(c, shield, "gold", { depth: 3.8 }) + slab(c, field, "red", { depth: 0.6, bevel: 1.6, line: 1 });
  if (c.small) return badge + `<g transform="translate(50 47) scale(.78) translate(-50 -40)">${c.scaled(0.78, () => castle(0))}</g>`;
  return badge + `<g transform="translate(50 37) scale(.62) translate(-50 -40)">${c.scaled(0.62, () => castle(0))}</g>` + scroll(c, "CONTRIBUTOR", 66, 7.4);
}

/** Legend: after the Medal of Honor, a gold star in a green wreath under a blue pad of stars. */
function legend(c: Ctx): string {
  const cy = c.small ? 50 : 63, r = c.small ? 34 : 24;
  const medal = wreath(c, 50, cy + 1, r + 3, "green", 6) + star(c, 50, cy, r, "gold", 180)
    + slab(c, circle(50, cy, r * 0.3), "blue", { depth: 1, bevel: 1.2 }) + slab(c, ring(50, cy, r * 0.34, r * 0.24), "gold", { depth: 1.4, bevel: 0.8, line: 0.9 });
  if (c.small) return medal;
  let stars = "";
  for (const [x, y] of [[39, 14], [50, 14], [61, 14], [44.5, 22], [55.5, 22]] as const) stars += starPath(x, y, 3.4);
  return slab(c, rect(26, 5, 48, 25), "gold", { depth: 3 })
    + slab(c, rect(29.5, 8.5, 41, 18), "blue", { depth: 0.6, bevel: 1.2, line: 1, inner: `<path d="${stars}" fill="#fff"/>` })
    + slab(c, rect(44, 30, 12, 8), "gold", { depth: 1.6, bevel: 1 }) + medal;
}

/** Champion: after the Bronze Star, a gold star hung from a red, white and blue ribbon. */
function champion(c: Ctx): string {
  const cy = c.small ? 50 : 65, r = c.small ? 40 : 25;
  const medal = star(c, 50, cy, r, "gold") + star(c, 50, cy - r * 0.04, r * 0.32, "gold", 0, { depth: 1.2 });
  if (c.small) return medal;
  const stripes = `<path d="${rect(26, 0, 5, 60) + rect(69, 0, 5, 60) + rect(44, 0, 12, 60)}" fill="#f4f1ea"/><path d="${rect(46.5, 0, 7, 60)}" fill="${MAT.blue.face[2]}"/>`;
  return slab(c, "M26 4H74V30L50 42L26 30Z", "red", { depth: 2.4, inner: stripes })
    + slab(c, ring(50, cy - r - 2, 4.4, 2.2), "gold", { depth: 1.4, bevel: 0.9 }) + medal;
}

/** Pathfinder: a gold torch with silver wings. */
function pathfinder(c: Ctx): string {
  const wing = "M42 44C33 36 18 34 4 39C8 41.5 10 43 8 45.5C14 46.5 16.5 48.5 14 51C19 52 21.5 54 19.5 56.5C25 57.5 29 59 29 61.5C34 62 39 61 43 57Z";
  const quills = "M38 47L10 43M38 51L15 49M38 55L21 55";
  const M = MAT.silver;
  return slab(c, wing + mirror(wing), "silver", { inner: `<path d="${quills + mirror(quills)}" stroke="${M.lo}" stroke-opacity=".6" stroke-width="1.1"/>` })
    + slab(c, "M44 46H56L53 92H47Z", "gold", { bevel: 1.6, inner: `<path d="M45 58H55M45.6 70H54.4M46.2 82H53.8" stroke="${MAT.gold.lo}" stroke-opacity=".5" stroke-width="1.2"/>` })
    + slab(c, "M39 38Q39 35 42 35H58Q61 35 61 38V44Q61 47 58 47H42Q39 47 39 44Z", "gold", { bevel: 1.5 })
    + slab(c, "M50 4C61 15 65 24 59 35H41C35 24 39 15 50 4Z", "gold", { bevel: 1.8 })
    + slab(c, "M50 15C55 21 57 27 54 33H46C43 27 45 21 50 15Z", "red", { depth: 0.6, bevel: 1.2, line: 0.9 });
}

/** Bug Hunter: a gold beetle in a silver sight. */
function bugHunter(c: Ctx): string {
  const G = MAT.gold;
  const legs = "M41 46L30 40M40 54L28 54M41 62L31 69M59 46L70 40M60 54L72 54M59 62L69 69M46 35L41 27M54 35L59 27";
  const ticks = rect(47.5, 4, 5, 15) + rect(47.5, 81, 5, 15) + rect(4, 47.5, 15, 5) + rect(81, 47.5, 15, 5);
  return slab(c, ring(50, 50, 40, 33), "silver", { depth: 3.4 })
    + slab(c, ticks, "silver", { depth: 2.6, bevel: 1.4 })
    + `<path d="${legs}" stroke="${G.line}" stroke-width="4.6" stroke-linecap="round"/><path d="${legs}" stroke="${G.face[1]}" stroke-width="2.4" stroke-linecap="round"/>`
    + slab(c, "M50 41C59 41 63 49 63 57C63 66 57 73 50 73C43 73 37 66 37 57C37 49 41 41 50 41Z", "gold", {
      inner: `<path d="M50 41V73" stroke="${G.line}" stroke-width="1.3"/>`,
    })
    + slab(c, "M50 31C55 31 57 34 57 37C57 40 54 42 50 42C46 42 43 40 43 37C43 34 45 31 50 31Z", "gold", { bevel: 1.4 });
}

/** Sharpshooter: a silver cross with a target at its heart (after the Army's marksmanship badge). */
function sharpshooter(c: Ctx): string {
  let cross = "";
  for (const a of [0, 90, 180, 270]) {
    const rad = (a * Math.PI) / 180, cs = Math.cos(rad), sn = Math.sin(rad);
    const p = (x: number, y: number) => `${f(50 + (x - 50) * cs - (y - 50) * sn)} ${f(50 + (x - 50) * sn + (y - 50) * cs)}`;
    cross += `M${p(44, 42)}L${p(56, 42)}L${p(68, 6)}Q${p(50, 12)} ${p(32, 6)}Z`;
  }
  return slab(c, cross + circle(50, 50, 12), "silver", { depth: 3.6 })
    + slab(c, circle(50, 50, 15), "blue", { depth: 1.6, bevel: 1.6 })
    + slab(c, ring(50, 50, 10.5, 6.5), "white", { depth: 1, bevel: 1, line: 1 })
    + slab(c, circle(50, 50, 3.6), "red", { depth: 0.8, bevel: 0.9, line: 0.9 });
}

/** Kind Heart: after the Purple Heart, a purple heart in a gold rim. */
function kindHeart(c: Ctx): string {
  const heart = "M50 90C27 74 10 60 10 43C10 30 20 21 31 21C40 21 46 26 50 32C54 26 60 21 69 21C80 21 90 30 90 43C90 60 73 74 50 90Z";
  return slab(c, heart, "gold", { depth: 4 })
    + `<g transform="translate(50 53) scale(.74) translate(-50 -53)">${c.scaled(0.74, () => slab(c, heart, "purple", { depth: 0.8, bevel: 2 }))}</g>`;
}

/** Veteran: four gold service stripes, on the slant. */
function serviceStripes(c: Ctx): string {
  let d = "";
  for (let i = 0; i < 4; i++) {
    const x = 6 + i * 14;
    d += `M${x} 80L${x + 11} 80L${x + 46} 20L${x + 35} 20Z`;
  }
  return slab(c, d, "gold", { depth: 4 });
}

/** A badge as an element (an <span> holding the SVG). */
export function insignia(id: string, px = 48, label?: string): HTMLElement {
  const el = document.createElement("span");
  el.className = "insignia-wrap";
  el.innerHTML = insigniaSvg(id, px, label);
  return el;
}
