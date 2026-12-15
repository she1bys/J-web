import { piece, facetted, starPts, ptsPath, words, circle, ring, rect, rrect, mirror, smooth, taper, f, isSmall } from "/engine.js";

// ——— drawing inside a transform: pieces, points and heights follow it
let M = new DOMMatrix(), Z = 0, K = 1;
function within(m, z, draw) {
  const was = [M, Z, K];
  M = M.multiply(m); Z += z * K; K = Math.sqrt(Math.abs(M.a * M.d - M.b * M.c));
  try { draw(); } finally { [M, Z, K] = was; }
}
/** Translate to (x, y), scale by s, with (ox, oy) of the drawing at that point. */
const at = (x, y, s, ox = 50, oy = 50) => new DOMMatrix().translate(x, y).scale(s).translate(-ox, -oy);
const H = k => Math.pow(K, 0.7) * k; // heights shrink more slowly than widths, so small parts keep their heft
const T = () => `matrix(${M.a} ${M.b} ${M.c} ${M.d} ${M.e} ${M.f})`;
const pt = ([x, y]) => { const q = M.transformPoint({ x, y }); return [q.x, q.y]; };

/** A piece: `z` is where it sits, `depth` how thick it is. */
function P(d, mat, o = {}) {
  return piece(d, mat, {
    ...o, transform: T(), z: Z + H(o.z ?? 0), depth: H(o.depth ?? 3),
    bevel: (o.bevel ?? 0.9) * K, bt: o.bt != null ? H(o.bt) : undefined,
  });
}
/** A faceted star. */
function S(cx, cy, r, mat, o = {}) {
  const pts = starPts(cx, cy, r, o.turn ?? 0, o.inner ?? 0.4).map(pt);
  const [x, y] = pt([cx, cy]);
  const base = H(o.base ?? Math.max(0.6, r * 0.07));
  const z = Z + H(o.z ?? 0);
  piece(ptsPath(pts), mat, { z, depth: base, bevel: Math.min(0.45, r * K * 0.03), seg: 2 });
  return facetted(pts, x, y, mat, { z: z + base * 0.98, depth: 0.001, h: H(o.h ?? r * 0.2) });
}
/** A faceted polygon (diamonds and the like). */
function F(pts, cx, cy, mat, o = {}) {
  const [x, y] = pt([cx, cy]);
  return facetted(pts.map(pt), x, y, mat, { z: Z + H(o.z ?? 0), depth: H(o.depth ?? 1.2), h: H(o.h ?? 2) });
}

// ——— enlisted: ridged chevrons above rockers, a device between them
function chevrons(mat, n, rockers, device) {
  const t = 10, gap = 3.2, step = t + gap, x0 = 10, h = 26, d = 11;
  let path = "";
  for (let i = 0; i < n; i++) {
    const y = i * step;
    path += `M${x0} ${f(y + h)}L50 ${f(y)}L${100 - x0} ${f(y + h)}L${100 - x0} ${f(y + h + t)}L50 ${f(y + t)}L${x0} ${f(y + h + t)}Z`;
  }
  const lastApex = (n - 1) * step, r0 = lastApex + h + t + gap;
  for (let i = 0; i < rockers; i++) {
    const y = r0 + i * step;
    path += `M${x0} ${f(y)}Q50 ${f(y + 2 * d)} ${100 - x0} ${f(y)}L${100 - x0} ${f(y + t)}Q50 ${f(y + 2 * d + t)} ${x0} ${f(y + t)}Z`;
  }
  P(path, mat, { depth: 4.4, bevel: 3.3, bt: 2.5, seg: 2 });
  if (!device) return;
  const cy = (lastApex + t + r0 + d) / 2 + 1.5;
  if (device === "diamond") {
    P(`M50 ${f(cy - 14)}L61 ${f(cy)}L50 ${f(cy + 14)}L39 ${f(cy)}Z`, "gold", { z: 0.6, depth: 3.4, bevel: 0.9, seg: 3, holes: `M50 ${f(cy - 9)}L43.8 ${f(cy)}L50 ${f(cy + 9)}L56.2 ${f(cy)}Z` });
    F([[50, cy - 9], [56.2, cy], [50, cy + 9], [43.8, cy]], 50, cy, "red", { z: 0.6, depth: 1.8, h: 1.6 });
  }
  if (device === "star") S(50, cy, 13, "gold", { z: 0.8 });
  if (device === "wreath") { wreath(50, cy + 1.5, 15, "gold", 5, 0.8); S(50, cy - 0.5, 9.5, "gold", { z: 1.4 }); }
  if (device === "eagle") {
    within(at(50, cy, 0.3, 50, 52), 0.8, () => eagle("gold"));
    S(31.5, cy + 1.5, 6.4, "gold", { z: 0.8 });
    S(68.5, cy + 1.5, 6.4, "gold", { z: 0.8 });
  }
}

/** Laurel: two branches rising either side, open at the top; ridged leaves. */
function wreath(cx, cy, r, mat, leaves = 6, z = 0, o = {}) {
  const from = o.from ?? 14, to = o.to ?? 150;
  const len = r * (o.len ?? 0.46), wid = r * (o.wid ?? 0.11);
  for (const side of [-1, 1]) {
    const point = deg => {
      const a = (deg * Math.PI) / 180;
      return { x: cx + side * r * Math.sin(a), y: cy + r * Math.cos(a), t: [side * Math.cos(a), -Math.sin(a)], o: [side * Math.sin(a), Math.cos(a)] };
    };
    const stem = [];
    for (let k = from - 6; k <= to + 0.1; k += 4) { const p = point(k); stem.push([p.x, p.y]); }
    P(taper(stem, Math.max(1.6, r * 0.075), Math.max(0.8, r * 0.03)), mat, { z, depth: 1.6, bevel: Math.max(0.3, r * 0.02), seg: 3 });
    let fronds = "";
    const leaf = (deg, out, scale = 1) => {
      const p = point(deg);
      const k = Math.cos(0.6), q = Math.sin(0.6) * out;
      const dir = [p.t[0] * k + p.o[0] * q, p.t[1] * k + p.o[1] * q];
      const nrm = [-dir[1], dir[0]];
      const L = len * scale, Wd = wid * scale;
      const tip = [p.x + dir[0] * L, p.y + dir[1] * L];
      const m = [p.x + dir[0] * L * 0.42, p.y + dir[1] * L * 0.42];
      fronds += `M${f(p.x)} ${f(p.y)}Q${f(m[0] + nrm[0] * Wd * 2)} ${f(m[1] + nrm[1] * Wd * 2)} ${f(tip[0])} ${f(tip[1])}Q${f(m[0] - nrm[0] * Wd * 2)} ${f(m[1] - nrm[1] * Wd * 2)} ${f(p.x)} ${f(p.y)}Z`;
    };
    const step = (to - from) / leaves;
    for (let i = 0; i < leaves; i++) {
      leaf(from + i * step, 1);
      leaf(from + (i + 0.5) * step, -1, 0.9);
    }
    leaf(to, 0, 0.85);
    // every leaf its own piece, so their ridges overlap cleanly
    for (const one of fronds.split("M").filter(Boolean)) P("M" + one, mat, { z: z + 0.4, depth: Math.max(1.4, r * 0.09), bevel: wid * 0.9, bt: Math.max(1, r * 0.06), seg: 1 });
  }
}

// ——— the eagle
const WING = "M55 47Q62 30 82 15Q85 13 85 17L84 25L90 27L85 33L91 37L84 42L89 48L81 50L84 57L75 55L74 62L66 57L57 60Z";
const QUILLS = [[[60, 51], [80, 24]], [[60, 54], [83, 36]], [[61, 56], [81, 46]], [[62, 58], [73, 52]]];
function eagle(mat) {
  const deep = mat === "gold" ? "gold2" : "silver2";
  P(WING + mirror(WING), mat, { depth: 3, bevel: 1, seg: 4 });
  for (const q of QUILLS) for (const s of [1, -1]) {
    const pts = q.map(([x, y]) => [s > 0 ? x : 100 - x, y]);
    P(taper(pts, 1.8, 0.6), mat, { z: 2.4, depth: 1.1, bevel: 0.45, seg: 2 });
  }
  P("M44 68L39 84L45 81L47 86L50 82L53 86L55 81L61 84L56 68Z", mat, { depth: 3, bevel: 0.9 });
  // the shield on its breast: a blue chief over red and white stripes
  P("M42 47H58V60Q58 68 50 71Q42 68 42 60Z", mat, { z: 0.6, depth: 3.4, bevel: 0.8 });
  P("M43.6 48.6H56.4V53.4H43.6Z", "blue", { z: 3.4, depth: 0.9, bevel: 0.3 });
  for (const [x, wd] of [[44.2, 1.9], [47.4, 1.9], [50.6, 1.9], [53.8, 1.9]]) P(rect(x, 54.6, wd, 12), "red", { z: 3.4, depth: 0.9, bevel: 0.3 });
  P("M54 47Q55 38 51 32Q47 28 42 30L35.5 32.5L41 34.5Q44 38 46 47Z", mat, { z: 0.6, depth: 3.4, bevel: 1, seg: 4 });
  P(circle(44, 32.6, 1.3), "black", { z: 3.6, depth: 0.6, bevel: 0.2 });
  P("M35.5 32.5L41 34.5L39 31.4Z", deep, { z: 0.6, depth: 3, bevel: 0.2 });
}

// ——— specialists: an eagle on an arched shield
function specialist() {
  const outer = "M12 52Q50 2 88 52L88 82Q50 50 12 82Z";
  const inner = "M17.5 54Q50 11 82.5 54L82.5 73.5Q50 46 17.5 73.5Z";
  P(outer, "bronze", { depth: 4.6, bevel: 1.3, seg: 4, holes: inner });
  P(inner, "black", { depth: 2.6, bevel: 0.4 });
  within(at(50, 47, 0.5, 50, 52), 2.6, () => eagle("gold"));
}

// ——— warrant officers: a silver bar with black enamel squares (CW5: a line)
function warrant(squares) {
  const w = 28, h = 80, x = 50 - w / 2, y = 10;
  let holes = "";
  if (!squares) holes = rrect(46.3, y + 9, 7.4, h - 18, 1);
  else {
    const s = 12.5, gap = 5;
    const total = squares * s + (squares - 1) * gap;
    for (let i = 0; i < squares; i++) holes += rrect(50 - s / 2, 50 - total / 2 + i * (s + gap), s, s, 1.2);
  }
  P(rrect(x, y, w, h, 3), "silver", { depth: 4.4, bevel: 1.6, seg: 4, holes });
  P(holes, "black", { depth: 3.2, bevel: 0.3 });
}

// ——— lieutenants and captains: bars with a sunken, brushed middle
function bars(n, mat) {
  const w = n === 1 ? 24 : 19, h = 78, y = 11;
  const xs = n === 1 ? [50 - w / 2] : [50 - w - 4, 54];
  for (const x of xs) {
    const inner = rrect(x + 4.4, y + 4.4, w - 8.8, h - 8.8, 0.6);
    P(rrect(x, y, w, h, 3), mat, { depth: 4.6, bevel: 1.7, seg: 4, holes: inner });
    P(inner, mat === "gold" ? "gold2" : "silver2", { depth: 3.1, bevel: 0.3 });
  }
  if (n === 2) P(rect(xs[0] + w - 1, y + 14, 10, 5) + rect(xs[0] + w - 1, y + h - 19, 10, 5), mat === "gold" ? "gold2" : "silver2", { depth: 2.2, bevel: 0.6 });
}

// ——— majors and lieutenant colonels: an oak leaf with raised veins
function oakLeaf(mat) {
  const left = [[46, 80], [31, 77], [26, 70], [33, 65], [41, 63], [26, 59], [19, 51], [25, 45], [38, 44], [25, 39], [22, 31], [29, 27], [40, 27], [33, 21], [37, 14], [44, 12], [50, 7]];
  const pts = [...left, ...left.slice(0, -1).reverse().map(([x, y]) => [100 - x, y])];
  P("M47.5 78L46.5 93L53.5 93L52.5 78Z", mat, { depth: 3, bevel: 0.8 });
  P(smooth(pts), mat, { depth: 3.6, bevel: 1.8, bt: 1.4, seg: 5 });
  P(taper([[50, 80], [50, 55], [50, 30], [50, 14]], 2.6, 1), mat, { z: 2.6, depth: 1.6, bevel: 0.8, seg: 1 });
  for (const [a, b, x, y] of [[50, 72, 32, 73], [50, 58, 25, 53], [50, 43, 27, 34], [50, 29, 38, 19]]) {
    for (const s of [1, -1]) {
      const px = v => (s > 0 ? v : 100 - v);
      P(taper([[px(a), b], [px((a + x) / 2), (b + y) / 2 + 1.2], [px(x), y]], 1.7, 0.5), mat, { z: 2.6, depth: 1.2, bevel: 0.6, seg: 1 });
    }
  }
}

// ——— generals: stars
function starRow(n, mat = "silver") {
  if (isSmall() && n > 2) {
    // small, a row of three or four is a line of dots: draw them in a tight cluster instead
    const spots = n === 3 ? [[50, 29], [28, 66], [72, 66]] : [[50, 20], [25, 50], [75, 50], [50, 80]];
    for (const [x, y] of spots) S(x, y, n === 3 ? 21 : 17.5, mat);
    return;
  }
  const r = [0, 38, 24, 16.4, 12.6][n];
  const gap = r * 2, x0 = 50 - ((n - 1) * gap) / 2;
  for (let i = 0; i < n; i++) S(x0 + i * gap, 53, r, mat);
}
function starRing() {
  for (let i = 0; i < 5; i++) {
    const a = ((-90 + i * 72) * Math.PI) / 180;
    S(50 + Math.cos(a) * 26.5, 53 + Math.sin(a) * 26.5, 17, "gold", { turn: i * 72 + 180 });
  }
}

// ——— honors

/** A banner across the bottom, with tails folded behind, and a word raised on it. */
function banner(word, y, size, o = {}) {
  const x0 = o.x0 ?? 13, sag = o.sag ?? 6, hgt = o.h ?? 15, mat = o.mat ?? "dark", ink = o.ink ?? "gold";
  const z = o.z ?? 6;
  const tail = `M${x0 + 5} ${y + 3}L${x0 - 9} ${y + 5}L${x0 - 3} ${y + 11.5}L${x0 - 9} ${y + 18}L${x0 + 5} ${y + 16}Z`;
  P(tail + mirror(tail), mat === "dark" ? "steel" : mat, { z: z - 1.4, depth: 2, bevel: 0.6, seg: 3 });
  const band = `M${x0} ${y}Q50 ${y - 2 * sag} ${100 - x0} ${y}L${100 - x0} ${y + hgt}Q50 ${y + hgt - 2 * sag} ${x0} ${y + hgt}Z`;
  P(band, ink, { z, depth: 2.6, bevel: 0.7, seg: 3 });
  const inset = `M${x0 + 1.4} ${y + 1.4}Q50 ${y + 1.4 - 2 * sag} ${100 - x0 - 1.4} ${y + 1.4}L${100 - x0 - 1.4} ${y + hgt - 1.4}Q50 ${y + hgt - 1.4 - 2 * sag} ${x0 + 1.4} ${y + hgt - 1.4}Z`;
  P(inset, mat, { z: z + 0.8, depth: 2.2, bevel: 0.3 });
  if (word) {
    // the words follow the banner's curve (a circle through its ends and middle)
    const half = 50 - x0, mid = y + hgt / 2 - sag;
    const R = (half * half + sag * sag) / (2 * sag);
    P(words(word, { size, arc: { cx: 50, cy: mid + R, r: R }, squash: o.squash ?? 0.9, track: o.track ?? 0.1 }), ink, { z: z + 2.6, depth: 1.1, bevel: 0.22, seg: 2 });
  }
}

/** Founder: a gold star on red enamel in a laurel wreath, over a banner that says FOUNDER. */
function founder() {
  const small = isSmall();
  const cy = small ? 48 : 40, r = small ? 37 : 31;
  wreath(50, cy + 2, r, "gold", 6, 0, { from: 18, to: 146 });
  const d = small ? 26 : 21;
  P(ring(50, cy, d, d - 3.2), "gold", { z: 0.5, depth: 4.4, bevel: 0.9, seg: 4 });
  P(circle(50, cy, d - 3), "red", { z: 0.5, depth: 2.6, bevel: 0.3 });
  S(50, cy, d - 4.2, "gold", { z: 2.4, inner: 0.42 });
  if (!small) banner("FOUNDER", 72, 9.6, { h: 16, sag: 5 });
}

/** OG: OG on a blue medallion, in a dark ring that says OLD GUARD between gold rims. */
function og() {
  const small = isSmall();
  const R = small ? 46 : 47, band = small ? 9 : 15, cy = 50;
  const inner = R - band;
  P(ring(50, cy, R, R - 2.6) + ring(50, cy, inner + 2.6, inner), "gold", { z: 0.5, depth: 4.6, bevel: 0.9, seg: 4 });
  P(ring(50, cy, R - 2.4, inner + 2.4), "dark", { depth: 3.4, bevel: 0.4 });
  P(circle(50, cy, inner + 0.2), "blue", { depth: 2.4, bevel: 0.3 });
  if (!small) {
    P(words("OLD GUARD", { size: 8.6, arc: { cx: 50, cy, r: R - band / 2 - 0.2 }, squash: 0.92, track: 0.16 }), "gold", { z: 3.2, depth: 1.1, bevel: 0.2, seg: 2 });
    for (const a of [-0.48, 0, 0.48]) S(50 + Math.sin(a) * (R - band / 2), cy + Math.cos(a) * (R - band / 2), 3.2, "gold", { z: 3, turn: -a * 57.3 + 180, h: 1 });
  }
  const size = small ? 40 : 32;
  P(words("OG", { font: "serif", size, x: 50, y: cy + size * 0.02, squash: 0.94, track: -0.02, lift: 0.36 }), "gold", { z: 2.2, depth: 2.4, bevel: 0.45, seg: 3 });
}

/** Contributor: a silver castle on a red shield edged in gold, over a banner. */
function contributor() {
  const small = isSmall();
  const shield = "M12 6H88V44Q88 74 50 93Q12 74 12 44Z";
  const field = "M18.5 12.5H81.5V44Q81.5 69 50 85.5Q18.5 69 18.5 44Z";
  P(shield, "gold", { depth: 4.6, bevel: 1.2, seg: 4, holes: field });
  P(field, "red", { depth: 2.6, bevel: 0.3 });
  const crenel = (x, y, w, h, merlons) => {
    const mw = w / (merlons * 2 - 1);
    let d = `M${f(x)} ${f(y + h)}V${f(y)}`;
    for (let i = 0; i < merlons; i++) {
      d += `H${f(x + mw * (2 * i + 1))}`;
      if (i < merlons - 1) d += `V${f(y + 3.6)}H${f(x + mw * (2 * i + 2))}V${f(y)}`;
    }
    return d + `V${f(y + h)}Z`;
  };
  const holes = `M45 58V50Q45 45 50 45Q55 45 55 50V58Z` + rect(24.5, 33, 4, 7) + rect(71.5, 33, 4, 7) + rect(48, 22, 4, 6) + rect(24.5, 45, 4, 6) + rect(71.5, 45, 4, 6);
  within(at(50, small ? 47 : 40, small ? 0.78 : 0.66, 50, 37), 2.6, () => {
    P(crenel(41, 16, 18, 18, 3), "silver", { depth: 2.6, bevel: 0.6, seg: 3 });
    P(crenel(19, 23, 15, 35, 3) + crenel(66, 23, 15, 35, 3), "silver", { depth: 3.2, bevel: 0.6, seg: 3 });
    P(crenel(33, 33, 34, 25, 4), "silver", { z: 0.2, depth: 2.8, bevel: 0.6, seg: 3 });
    P(holes, "black", { z: 0.2, depth: 3.4, bevel: 0.2 });
  });
  if (!small) banner("CONTRIBUTOR", 70, 7.4, { x0: 8, h: 15, sag: 5, z: 6, squash: 0.84, track: 0.06 });
}

/** Legend: an inverted gold star in a green enamel laurel, hung from a blue pad of white stars. */
function legend() {
  const small = isSmall();
  const cy = small ? 50 : 62, r = small ? 36 : 28;
  wreath(50, cy + 1.5, r + 2, "green", 6, 0, { from: 26, to: 150 });
  S(50, cy, r, "gold", { z: 1.5, turn: 180, inner: 0.44 });
  P(circle(50, cy, r * 0.3), "gold", { z: 1.5 + r * 0.34 * 0.7, depth: 2, bevel: 0.5 });
  P(circle(50, cy, r * 0.22), "blue", { z: 2.5 + r * 0.34 * 0.7, depth: 1.3, bevel: 0.25 });
  if (small) return;
  P(rrect(25, 3, 50, 25, 2.5), "gold", { depth: 4, bevel: 0.9, seg: 4, holes: rrect(29, 7, 42, 17, 1) });
  P(rrect(29, 7, 42, 17, 1), "blue", { depth: 2.4, bevel: 0.25 });
  for (const [x, y] of [[38.5, 12.5], [50, 12.5], [61.5, 12.5], [44.25, 19], [55.75, 19]]) S(x, y, 3.6, "white", { z: 2.2, h: 0.8, base: 0.4 });
  P(rrect(44, 27, 12, 9, 1), "gold2", { depth: 2.2, bevel: 0.5 });
}

/** Champion: a gold star hung from a red, white and blue ribbon. */
function champion() {
  const small = isSmall();
  const cy = small ? 52 : 63, r = small ? 42 : 29;
  if (!small) {
    // the drape, stripe by stripe, its bottom in a V
    const bottom = x => 30 + 12 * (1 - Math.abs(x - 50) / 24);
    const stripe = (a, b, mat) => {
      const xs = [a, ...(a < 50 && b > 50 ? [50] : []), b];
      const pts = [[a, 3], [b, 3], ...xs.reverse().map(x => [x, bottom(x)])];
      P(ptsPath(pts), mat, { depth: 2.6, bevel: 0.3 });
    };
    const bands = [[26, 31, "red"], [31, 34, "white"], [34, 44, "red"], [44, 46.5, "white"], [46.5, 53.5, "blue"], [53.5, 56, "white"], [56, 66, "red"], [66, 69, "white"], [69, 74, "red"]];
    for (const [a, b, m] of bands) stripe(a, b, m);
    P(rrect(23, 0, 54, 6, 1.5), "gold", { z: 0.4, depth: 3.6, bevel: 0.7 });
    P(ring(50, cy - r - 1.6, 4.4, 2.2), "gold", { z: 0.6, depth: 2.6, bevel: 0.5 });
  }
  S(50, cy, r, "gold", { z: 1, inner: 0.42 });
  P(ring(50, cy - r * 0.02, r * 0.3, r * 0.22), "gold2", { z: 1 + r * 0.34 * 0.55, depth: 1.6, bevel: 0.3 });
  S(50, cy - r * 0.02, r * 0.21, "gold", { z: 1.6 + r * 0.34 * 0.6, h: 2 });
}

/** Pathfinder: a gold torch with silver wings. */
function pathfinder() {
  const wing = "M42 44C33 36 18 34 4 39C8 41.5 10 43 8 45.5C14 46.5 16.5 48.5 14 51C19 52 21.5 54 19.5 56.5C25 57.5 29 59 29 61.5C34 62 39 61 43 57Z";
  P(wing + mirror(wing), "silver", { depth: 3, bevel: 1, seg: 4 });
  for (const q of [[[38, 47], [11, 43]], [[38, 51], [16, 49]], [[38, 55], [22, 55]]]) for (const s of [1, -1]) {
    P(taper(q.map(([x, y]) => [s > 0 ? x : 100 - x, y]), 1.6, 0.5), "silver", { z: 2.4, depth: 1, bevel: 0.4, seg: 2 });
  }
  P("M44 46H56L53 93H47Z", "gold", { z: 0.6, depth: 3.4, bevel: 1.2, seg: 3 });
  for (const y of [58, 70, 82]) P(rect(44.5, y, 11, 1.8), "gold2", { z: 0.6, depth: 3.9, bevel: 0.3 });
  P(rrect(38.5, 35, 23, 12, 2.5), "gold", { z: 0.8, depth: 3.8, bevel: 1, seg: 4 });
  P("M50 3C61 14 65 24 59 35H41C35 24 39 14 50 3Z", "gold", { z: 0.6, depth: 4, bevel: 0.9, seg: 4, holes: "M50 14C55 20 57 27 54 33H46C43 27 45 20 50 14Z" });
  P("M50 14C55 20 57 27 54 33H46C43 27 45 20 50 14Z", "red", { z: 0.6, depth: 2.6, bevel: 0.3 });
}

/** Bug Hunter: a gold beetle in a silver sight. */
function bugHunter() {
  P(ring(50, 50, 41, 34), "silver", { depth: 4, bevel: 1.1, seg: 4 });
  P(ring(50, 50, 34.2, 31.5), "dark", { depth: 2, bevel: 0.3 });
  P(rect(47.5, 3, 5, 16) + rect(47.5, 81, 5, 16) + rect(3, 47.5, 16, 5) + rect(81, 47.5, 16, 5), "silver", { z: 0.3, depth: 4.2, bevel: 0.7, seg: 3 });
  for (const [a, b] of [[[41, 46], [30, 40]], [[40, 54], [28, 54]], [[41, 62], [31, 69]], [[46, 35], [41, 27]]]) for (const s of [1, -1]) {
    const pts = [a, b].map(([x, y]) => [s > 0 ? x : 100 - x, y]);
    P(taper(pts, 2.6, 1.6), "steel", { z: 0.4, depth: 2, bevel: 0.5, seg: 2 });
  }
  P("M50 41C59 41 63 49 63 57C63 66 57 73 50 73C43 73 37 66 37 57C37 49 41 41 50 41Z", "gold", { z: 0.6, depth: 4.6, bevel: 3.2, bt: 3, seg: 6 });
  P(rect(49.4, 42, 1.2, 30), "gold2", { z: 4, depth: 1.3, bevel: 0.2 });
  P("M50 30C55 30 57 33 57 36.5C57 40 54 42 50 42C46 42 43 40 43 36.5C43 33 45 30 50 30Z", "steel", { z: 0.6, depth: 3.6, bevel: 1.6, seg: 5 });
}

/** Sharpshooter: a silver cross with a target at its heart. */
function sharpshooter() {
  let cross = "";
  for (const a of [0, 90, 180, 270]) {
    const rad = (a * Math.PI) / 180, cs = Math.cos(rad), sn = Math.sin(rad);
    const p = (x, y) => `${f(50 + (x - 50) * cs - (y - 50) * sn)} ${f(50 + (x - 50) * sn + (y - 50) * cs)}`;
    cross += `M${p(43, 40)}L${p(57, 40)}L${p(69, 5)}Q${p(50, 11)} ${p(31, 5)}Z`;
  }
  P(cross, "silver", { depth: 4, bevel: 1.8, bt: 1.4, seg: 2 });
  P(circle(50, 50, 13), "silver", { depth: 4 });
  P(ring(50, 50, 17.5, 14.5), "gold", { z: 1, depth: 4.2, bevel: 0.8, seg: 4 });
  P(circle(50, 50, 14.7), "blue", { z: 1, depth: 2.6, bevel: 0.3 });
  P(ring(50, 50, 11, 6.6), "white", { z: 3.4, depth: 0.9, bevel: 0.3 });
  P(circle(50, 50, 3.6), "red", { z: 3.4, depth: 1.6, bevel: 0.6, seg: 4 });
}

/** Kind Heart: a purple enamel heart in a gold rim. */
function kindHeart() {
  const heart = "M50 90C27 74 10 60 10 43C10 30 20 21 31 21C40 21 46 26 50 32C54 26 60 21 69 21C80 21 90 30 90 43C90 60 73 74 50 90Z";
  const inner = "M50 81C31 68 17 57 17 43.5C17 34 24 27.5 31.5 27.5C39 27.5 44.5 32 50 40C55.5 32 61 27.5 68.5 27.5C76 27.5 83 34 83 43.5C83 57 69 68 50 81Z";
  P(heart, "gold", { depth: 4.8, bevel: 1.4, seg: 5, holes: inner });
  P(inner, "purple", { depth: 2.8, bevel: 0.3 });
  const small = "M50 69C40 62 32 56 32 48C32 43 36 39 40.5 39C44.5 39 47.5 41.5 50 45C52.5 41.5 55.5 39 59.5 39C64 39 68 43 68 48C68 56 60 62 50 69Z";
  P(small, "gold", { z: 2.4, depth: 2.6, bevel: 1.8, bt: 1.6, seg: 5 });
}

/** Veteran: four gold service stripes, on the slant. */
function serviceStripes() {
  let d = "";
  for (let i = 0; i < 4; i++) { const x = 6 + i * 14.2; d += `M${x} 82L${x + 11} 82L${x + 46} 18L${x + 35} 18Z`; }
  P(d, "gold", { depth: 4.4, bevel: 3, bt: 2.2, seg: 2 });
}

export const DESIGNS = {
  pv2: () => chevrons("bronze", 1, 0),
  pfc: () => chevrons("bronze", 1, 1),
  spc: () => specialist(),
  cpl: () => chevrons("bronze", 2, 0),
  sgt: () => chevrons("silver", 3, 0),
  ssg: () => chevrons("silver", 3, 1),
  sfc: () => chevrons("silver", 3, 2),
  msg: () => chevrons("silver", 3, 3),
  "1sg": () => chevrons("gold", 3, 3, "diamond"),
  sgm: () => chevrons("gold", 3, 3, "star"),
  csm: () => chevrons("gold", 3, 3, "wreath"),
  sma: () => chevrons("gold", 3, 3, "eagle"),
  wo1: () => warrant(1), cw2: () => warrant(2), cw3: () => warrant(3), cw4: () => warrant(4), cw5: () => warrant(0),
  "2lt": () => bars(1, "gold"), "1lt": () => bars(1, "silver"), cpt: () => bars(2, "silver"),
  maj: () => oakLeaf("gold"), ltc: () => oakLeaf("silver"),
  col: () => eagle("silver"),
  bg: () => starRow(1), mg: () => starRow(2), ltg: () => starRow(3), gen: () => starRow(4), ga: () => starRing(),
  founder, og, contrib: contributor, legend, champ: champion, pathfind: pathfinder, bughunt: bugHunter, sharp: sharpshooter, heart: kindHeart, veteran: serviceStripes,
  default: () => starRow(1),
};
