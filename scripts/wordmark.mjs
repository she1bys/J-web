#!/usr/bin/env node
/**
 * Make the tuckzed wordmark and icons from the Quicksand typeface (SIL Open Font Licence):
 *
 *   apps/launcher/src/components/wordmark.ts   each letter of "tuckzed." as an SVG path, so the
 *                                               logo needs no font and every letter can move
 *   apps/launcher/public/favicon.svg            the tab icon: "t." on white
 *   apps/launcher/public/icons/*.png            the app icons (needs Playwright, which the repo has)
 *
 *     node scripts/wordmark.mjs
 */
import { readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import opentype from "opentype.js";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const require = createRequire(import.meta.url);
const FONT_FILE = join(dirname(require.resolve("@fontsource/quicksand/package.json")), "files", "quicksand-latin-700-normal.woff");
const font = opentype.parse(readFileSync(FONT_FILE).buffer);

const WORD = "tuckzed.";
const SIZE = 100;
/** Letters sit a touch closer than the font has them (a wordmark, not a sentence). */
const TRACK = -2;
const INK = "#111214";

const round = n => Math.round(n * 10) / 10;

/** Each glyph's outline at `x`, with the baseline at y = 0 (up is negative). */
function shapes(text, startX = 0) {
  let x = startX;
  const out = [];
  for (const ch of text) {
    const glyph = font.charToGlyph(ch);
    const path = glyph.getPath(x, 0, SIZE);
    const box = path.getBoundingBox();
    out.push({ ch, d: path.toPathData(1), box });
    x += (glyph.advanceWidth / font.unitsPerEm) * SIZE + TRACK;
  }
  return out;
}

// ——— the wordmark
const letters = shapes(WORD);
const minX = Math.min(...letters.map(l => l.box.x1)), maxX = Math.max(...letters.map(l => l.box.x2));
const minY = Math.min(...letters.map(l => l.box.y1)), maxY = Math.max(...letters.map(l => l.box.y2));
const pad = 2;
const view = [round(minX - pad), round(minY - pad), round(maxX - minX + pad * 2), round(maxY - minY + pad * 2)];
const ts = `// Made by scripts/wordmark.mjs from Quicksand Bold (SIL Open Font Licence). Don't edit by hand.

/** The tuckzed wordmark: each letter's outline, with where it sits (for moving letters on their own). */
export const WORDMARK = {
  viewBox: "${view.join(" ")}",
  /** Width over height, to size it from a letter height. */
  aspect: ${round(view[2] / view[3] * 1000) / 1000},
  letters: [
${letters.map(l => `    { ch: ${JSON.stringify(l.ch)}, cx: ${round((l.box.x1 + l.box.x2) / 2)}, d: ${JSON.stringify(l.d)} },`).join("\n")}
  ],
} as const;
`;
writeFileSync(join(ROOT, "apps/launcher/src/components/wordmark.ts"), ts);

// ——— the icon: "t." centred on white
function iconSvg(size, inset, radius) {
  const mark = shapes("t.");
  const x1 = Math.min(...mark.map(l => l.box.x1)), x2 = Math.max(...mark.map(l => l.box.x2));
  const y1 = Math.min(...mark.map(l => l.box.y1)), y2 = Math.max(...mark.map(l => l.box.y2));
  const room = size * (1 - inset * 2);
  const k = room / Math.max(x2 - x1, y2 - y1);
  const tx = (size - (x2 - x1) * k) / 2 - x1 * k, ty = (size - (y2 - y1) * k) / 2 - y1 * k;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${size} ${size}" width="${size}" height="${size}">`
    + `<rect width="${size}" height="${size}" rx="${radius}" fill="#fff"/>`
    + `<g transform="translate(${round(tx)} ${round(ty)}) scale(${round(k * 1000) / 1000})" fill="${INK}">${mark.map(l => `<path d="${l.d}"/>`).join("")}</g></svg>\n`;
}
writeFileSync(join(ROOT, "apps/launcher/public/favicon.svg"), iconSvg(64, 0.14, 14));

// ——— the app icons, drawn from the same shapes
let chromium;
try {
  ({ chromium } = require("playwright"));
} catch {
  console.log("Playwright isn't installed: the PNG app icons were left as they were.");
}
if (chromium) {
  const browser = await chromium.launch();
  for (const [file, size, inset] of [["apple-touch-icon.png", 180, 0.2], ["icon-192.png", 192, 0.2], ["icon-512.png", 512, 0.2], ["icon-maskable-512.png", 512, 0.3]]) {
    const page = await browser.newPage({ viewport: { width: size, height: size } });
    await page.setContent(`<body style="margin:0">${iconSvg(size, inset, 0)}</body>`);
    await page.screenshot({ path: join(ROOT, "apps/launcher/public/icons", file) });
    await page.close();
  }
  await browser.close();
}
console.log(`Wordmark (${letters.length} letters) and icons written.`);
