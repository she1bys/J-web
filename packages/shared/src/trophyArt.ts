/**
 * Trophies: platinum, gold, silver and bronze. Drawn here as SVG (no picture files), each in its
 * own polished metal, with its own mark on the cup so the four tell apart without colour too:
 * bronze a medal, silver a star, gold a star in a ring of light, platinum a cut gem and sparkles.
 */

export type TrophyTier = "platinum" | "gold" | "silver" | "bronze";

export const TROPHY_TIERS: { tier: TrophyTier; name: string }[] = [
  { tier: "platinum", name: "Platinum" },
  { tier: "gold", name: "Gold" },
  { tier: "silver", name: "Silver" },
  { tier: "bronze", name: "Bronze" },
];

export const TIER_NAME: Record<TrophyTier, string> = { platinum: "Platinum", gold: "Gold", silver: "Silver", bronze: "Bronze" };

/** What each kind adds to your trophy score (like a console's gamerscore). */
export const TROPHY_POINTS: Record<TrophyTier, number> = { platinum: 300, gold: 90, silver: 30, bronze: 15 };
/** Points from one trophy level to the next. */
export const LEVEL_POINTS = 250;

/** Your trophy score, and the level it makes (from 1), with how far along to the next one (0–1). */
export function trophyScore(counts: Record<TrophyTier, number>): { score: number; level: number; along: number; toNext: number } {
  const score = TROPHY_TIERS.reduce((sum, { tier }) => sum + (counts[tier] || 0) * TROPHY_POINTS[tier], 0);
  const into = score % LEVEL_POINTS;
  return { score, level: 1 + Math.floor(score / LEVEL_POINTS), along: into / LEVEL_POINTS, toNext: LEVEL_POINTS - into };
}

/** Each metal, darkest to lightest: shadow, deep, body, light, shine. */
const METAL: Record<TrophyTier, [string, string, string, string, string]> = {
  platinum: ["#37415e", "#6c7ba6", "#b5c3e8", "#e3e9fb", "#ffffff"],
  gold: ["#6b4206", "#a86f12", "#e2a92c", "#ffd863", "#fff6c9"],
  silver: ["#4b525b", "#848c96", "#c2c8cf", "#e6e9ec", "#ffffff"],
  bronze: ["#4a230b", "#8a4a1d", "#c47a3d", "#e8a874", "#ffe0c2"],
};

let uid = 0;

/** A trophy as SVG markup (a string, made only from the fixed shapes above). */
export function trophySvg(tier: TrophyTier, size = 64): string {
  const [shadow, deep, body, light, shine] = METAL[tier];
  const id = `tr${++uid}`;
  const g = (name: string) => `url(#${id}-${name})`;

  const mark: Record<TrophyTier, string> = {
    bronze: `<circle cx="32" cy="21.5" r="5.2" fill="${g("mark")}" stroke="${shine}" stroke-opacity=".55" stroke-width=".8"/>
      <circle cx="32" cy="21.5" r="2.6" fill="none" stroke="${shadow}" stroke-opacity=".55" stroke-width=".9"/>`,
    silver: `<path d="${star(32, 21.5, 6.4, 2.7)}" fill="${g("mark")}" stroke="${shine}" stroke-opacity=".6" stroke-width=".7" stroke-linejoin="round"/>`,
    gold: `<circle cx="32" cy="21.5" r="7.4" fill="none" stroke="${shadow}" stroke-opacity=".45" stroke-width="1"/>
      <circle cx="32" cy="21.5" r="7.4" fill="none" stroke="${shine}" stroke-opacity=".55" stroke-width=".6" stroke-dasharray="1.2 1.6"/>
      <path d="${star(32, 21.5, 5.6, 2.4)}" fill="${g("mark")}" stroke="${shine}" stroke-opacity=".65" stroke-width=".7" stroke-linejoin="round"/>`,
    platinum: `<path d="M27.2 19.2 29.6 16.6h4.8l2.4 2.6L32 26.6z" fill="${g("gem")}" stroke="${shine}" stroke-width=".7" stroke-linejoin="round"/>
      <path d="M27.2 19.2h9.6M29.6 16.6 31 19.2 32 26.6 33 19.2 34.4 16.6" fill="none" stroke="${shine}" stroke-opacity=".75" stroke-width=".55" stroke-linejoin="round"/>`,
  };
  const plat = tier === "platinum";
  const iris = plat ? `<path d="M15.5 11.5h33c0 13.5-6.2 22.6-14 25.2h-5c-7.8-2.6-14-11.7-14-25.2z" fill="${g("iris")}"/>` : "";
  const wreath = plat ? laurel(g("body"), shine) : "";
  const sparkles = plat
    ? `<g class="tr-sparkle" fill="#fff"><path d="${star(52, 8, 3.4, 0.7, 4)}"/><path d="${star(11.5, 33, 2.4, 0.5, 4)}" style="animation-delay:.9s"/><path d="${star(54.5, 37, 1.9, 0.45, 4)}" style="animation-delay:1.6s"/></g>`
    : "";

  return `<svg class="trophy trophy-${tier}" viewBox="0 0 64 64" width="${size}" height="${size}" aria-hidden="true" focusable="false">
  <defs>
    <linearGradient id="${id}-body" x1="0" x2="1" y1="0" y2="0">
      <stop offset="0" stop-color="${shadow}"/><stop offset=".16" stop-color="${deep}"/><stop offset=".34" stop-color="${light}"/>
      <stop offset=".44" stop-color="${shine}"/><stop offset=".58" stop-color="${body}"/><stop offset=".84" stop-color="${deep}"/><stop offset="1" stop-color="${shadow}"/>
    </linearGradient>
    <linearGradient id="${id}-iris" x1="0" x2="1" y1="0" y2="1">
      <stop offset="0" stop-color="#9fe7ff" stop-opacity=".35"/><stop offset=".5" stop-color="#fff" stop-opacity="0"/><stop offset="1" stop-color="#d6b8ff" stop-opacity=".4"/>
    </linearGradient>
    <linearGradient id="${id}-shade" x1="0" x2="0" y1="0" y2="1">
      <stop offset="0" stop-color="#fff" stop-opacity=".18"/><stop offset=".55" stop-color="#fff" stop-opacity="0"/><stop offset="1" stop-color="${shadow}" stop-opacity=".45"/>
    </linearGradient>
    <linearGradient id="${id}-rim" x1="0" x2="0" y1="0" y2="1">
      <stop offset="0" stop-color="${shine}"/><stop offset=".5" stop-color="${body}"/><stop offset="1" stop-color="${deep}"/>
    </linearGradient>
    <linearGradient id="${id}-mark" x1="0" x2="0" y1="0" y2="1">
      <stop offset="0" stop-color="${deep}"/><stop offset="1" stop-color="${shadow}"/>
    </linearGradient>
    <linearGradient id="${id}-gem" x1="0" x2="1" y1="0" y2="1">
      <stop offset="0" stop-color="#ffffff"/><stop offset=".35" stop-color="#cfe6ff"/><stop offset=".65" stop-color="#9fc2f0"/><stop offset="1" stop-color="#e5d4ff"/>
    </linearGradient>
    <linearGradient id="${id}-base" x1="0" x2="0" y1="0" y2="1">
      <stop offset="0" stop-color="#3a3f46"/><stop offset="1" stop-color="#16181b"/>
    </linearGradient>
    <radialGradient id="${id}-floor" cx=".5" cy=".5" r=".5">
      <stop offset="0" stop-color="#000" stop-opacity=".32"/><stop offset="1" stop-color="#000" stop-opacity="0"/>
    </radialGradient>
  </defs>
  <ellipse cx="32" cy="60.5" rx="19" ry="2.6" fill="${g("floor")}"/>
  ${wreath}
  <!-- handles -->
  <path d="M16 14.5C7.5 14.5 7.5 28 18.5 29.5" fill="none" stroke="${g("body")}" stroke-width="3.4" stroke-linecap="round"/>
  <path d="M48 14.5C56.5 14.5 56.5 28 45.5 29.5" fill="none" stroke="${g("body")}" stroke-width="3.4" stroke-linecap="round"/>
  <!-- cup -->
  <path d="M15.5 11.5h33c0 13.5-6.2 22.6-14 25.2h-5c-7.8-2.6-14-11.7-14-25.2z" fill="${g("body")}"/>
  <path d="M15.5 11.5h33c0 13.5-6.2 22.6-14 25.2h-5c-7.8-2.6-14-11.7-14-25.2z" fill="${g("shade")}"/>
  ${iris}
  <path d="M19.4 14c.2 7.6 2.6 13.4 6.6 17.4-2.6-4.4-3.8-9.8-3.9-17.4z" fill="#fff" opacity=".5"/>
  ${mark[tier]}
  <!-- rim -->
  <rect x="13.5" y="7.5" width="37" height="5" rx="2.2" fill="${g("rim")}"/>
  <ellipse cx="32" cy="9.4" rx="16.4" ry="1.05" fill="${shadow}" opacity=".55"/>
  <path d="M15.6 8.2h32.8" stroke="${shine}" stroke-width=".7" stroke-linecap="round" opacity=".9"/>
  <!-- stem -->
  <path d="M29.5 36.5h5l-1 7.6h-3z" fill="${g("body")}"/>
  <ellipse cx="32" cy="39.6" rx="4" ry="1.7" fill="${g("body")}"/>
  <rect x="24.5" y="43.6" width="15" height="3.2" rx="1.2" fill="${g("body")}"/>
  <!-- plinth -->
  <path d="M20.5 46.6h23l1.8 7.4H18.7z" fill="${g("base")}"/>
  <path d="M21.3 47.4h21.4" stroke="#fff" stroke-opacity=".22" stroke-width=".7"/>
  <rect x="24.6" y="49.2" width="14.8" height="2.6" rx=".6" fill="${g("rim")}"/>
  <rect x="16.5" y="54" width="31" height="4.6" rx="1.4" fill="${g("base")}"/>
  <path d="M17.6 54.7h28.8" stroke="#fff" stroke-opacity=".16" stroke-width=".7"/>
  ${sparkles}
</svg>`;
}

/** Two laurel branches curving up either side of the stem and cup (platinum's). */
function laurel(fill: string, edge: string): string {
  const LEAF = "M0 0C1.7-1.7 1.8-4.4 0-6.4-1.8-4.4-1.7-1.7 0 0z";
  const parts: string[] = [];
  for (const side of [-1, 1]) {
    const pt = (deg: number) => {
      const r = (deg * Math.PI) / 180;
      return [32 + side * -(18 * Math.cos(Math.PI - r)), 38 + 18 * Math.sin(r)] as const;
    };
    const [x0, y0] = pt(118), [x1, y1] = pt(160), [x2, y2] = pt(204);
    parts.push(`<path d="M${x0.toFixed(2)} ${y0.toFixed(2)}Q${(x1 + side * -2.2).toFixed(2)} ${y1.toFixed(2)} ${x2.toFixed(2)} ${y2.toFixed(2)}" fill="none" stroke="${fill}" stroke-width="1.1" stroke-linecap="round"/>`);
    for (let i = 0; i < 6; i++) {
      const deg = 124 + i * 14.5;
      const [x, y] = pt(deg);
      // the way along the branch (upwards), as an angle, then each leaf to one side of it
      const r = (deg * Math.PI) / 180;
      const tx = side * -Math.sin(r), ty = Math.cos(r);
      const along = (Math.atan2(ty, tx) * 180) / Math.PI + 90;
      for (const k of [-1, 1]) parts.push(`<path d="${LEAF}" transform="translate(${x.toFixed(2)} ${y.toFixed(2)}) rotate(${(along + k * 38).toFixed(1)})"/>`);
    }
    const [tx, ty] = pt(206);
    const r = (206 * Math.PI) / 180;
    const along = (Math.atan2(Math.cos(r), side * -Math.sin(r)) * 180) / Math.PI + 90;
    parts.push(`<path d="${LEAF}" transform="translate(${tx.toFixed(2)} ${ty.toFixed(2)}) rotate(${along.toFixed(1)})"/>`);
  }
  return `<g fill="${fill}" stroke="${edge}" stroke-opacity=".55" stroke-width=".3">${parts.join("")}</g>`;
}

/** A star's outline: `points` tips between radius r (outer) and ri (inner), point up. */
function star(cx: number, cy: number, r: number, ri: number, points = 5): string {
  let d = "";
  for (let i = 0; i < points * 2; i++) {
    const a = -Math.PI / 2 + (i * Math.PI) / points;
    const rad = i % 2 ? ri : r;
    d += `${i ? "L" : "M"}${(cx + Math.cos(a) * rad).toFixed(2)} ${(cy + Math.sin(a) * rad).toFixed(2)}`;
  }
  return `${d}Z`;
}
