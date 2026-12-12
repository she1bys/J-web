// Your character in Gracia: the colours of the blocky figure you walk around as (kept with this
// game's settings). Your picture in every tuckzed game is your avatar, chosen in the launcher.
export interface Swatch { name: string; color: number }

export const SKIN: Swatch[] = [
  { name: "Porcelain", color: 0xf6f2ee },
  { name: "Peach", color: 0xf1c9a5 },
  { name: "Honey", color: 0xd9a066 },
  { name: "Bronze", color: 0xa86b3c },
  { name: "Umber", color: 0x6b4226 },
  { name: "Deep", color: 0x3d2617 },
];

export const HAIR: Swatch[] = [
  { name: "Black", color: 0x111111 },
  { name: "Brown", color: 0x5a3825 },
  { name: "Blonde", color: 0xe0c068 },
  { name: "Auburn", color: 0xa8432a },
  { name: "Pink", color: 0xff7fb0 },
  { name: "Silver", color: 0xdcdcdc },
  { name: "Blue", color: 0x3a6fd8 },
];

export const OUTFIT: Swatch[] = [
  { name: "Ink", color: 0x1a1a1a },
  { name: "Navy", color: 0x23345e },
  { name: "Forest", color: 0x2f5a35 },
  { name: "Wine", color: 0x6e2135 },
  { name: "Sand", color: 0xc8b38a },
  { name: "Sky", color: 0x5aa0d8 },
  { name: "Snow", color: 0xe9e9e9 },
];

export const ACCENT: Swatch[] = [
  { name: "Pink", color: 0xff5c9a },
  { name: "Red", color: 0xe03a3a },
  { name: "Gold", color: 0xf3c33c },
  { name: "Mint", color: 0x5fd3a0 },
  { name: "Sky", color: 0x6cc4ff },
  { name: "White", color: 0xffffff },
];

export interface CharacterLook { skin: number; hair: number; outfit: number; accent: number }

const pick = (list: Swatch[], i: number) => list[((i % list.length) + list.length) % list.length].color;

/** The colours for a look (indexes wrap, so old or odd saves still work). */
export function lookColors(l: CharacterLook): { skin: number; hair: number; outfit: number; accent: number } {
  return { skin: pick(SKIN, l.skin), hair: pick(HAIR, l.hair), outfit: pick(OUTFIT, l.outfit), accent: pick(ACCENT, l.accent) };
}

const hex = (c: number) => `#${c.toString(16).padStart(6, "0")}`;

/** A small front view of the character as SVG, for the menu. */
export function lookPreviewSvg(l: CharacterLook): string {
  const c = lookColors(l);
  const r = (x: number, y: number, w: number, h: number, col: number) =>
    `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${hex(col)}"/>`;
  return `<svg class="look-preview" viewBox="0 0 16 32" width="64" height="128" shape-rendering="crispEdges" aria-hidden="true">` +
    r(4, 0, 8, 8, c.skin) + r(4, 0, 8, 2, c.hair) + r(4, 2, 1, 3, c.hair) + r(11, 2, 1, 3, c.hair) +
    r(6, 4, 1, 2, 0x111111) + r(9, 4, 1, 2, 0x111111) +
    r(4, 8, 8, 11, c.outfit) + r(7, 10, 2, 2, c.accent) +
    r(1, 8, 3, 10, c.outfit) + r(12, 8, 3, 10, c.outfit) + r(1, 18, 3, 2, c.skin) + r(12, 18, 3, 2, c.skin) +
    r(4, 19, 4, 12, c.outfit) + r(8, 19, 4, 12, c.outfit) + r(7.8, 19, 0.4, 12, 0x000000) +
    `</svg>`;
}
