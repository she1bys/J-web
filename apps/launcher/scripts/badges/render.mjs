// Renders every badge to apps/launcher/public/badges/: <id>.webp (288px, the full design, for 64px
// and up) and sm/<id>.webp (128px, without the words and fine detail, for smaller). The pictures
// are committed; run this again only after changing a design (designs.js).
//
//   npm i --no-save opentype.js     (once: reads the fonts for the words on the banners)
//   npm run badges -w apps/launcher [-- id1,id2]
//
// It drives the pages in a headless Chromium (Playwright) that draws with WebGL. The fonts are
// Inter Black and DejaVu Serif Bold; BADGE_FONTS names a folder holding Inter-Black.otf and
// DejaVuSerif-Bold.ttf if they aren't in the usual Linux places.
import { createServer } from "node:http";
import { readFile, mkdir, writeFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, extname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const require = createRequire(import.meta.url);
const out = resolve(here, "../../public/badges");

let opentype;
try { opentype = require.resolve("opentype.js/dist/opentype.module.js"); } catch {
  console.error("opentype.js isn't installed: run `npm i --no-save opentype.js` first.");
  process.exit(1);
}
const three = dirname(dirname(require.resolve("three")));
const fontFiles = {
  "Inter-Black.otf": ["/usr/share/fonts/opentype/inter/Inter-Black.otf"],
  "DejaVuSerif-Bold.ttf": ["/usr/share/fonts/truetype/dejavu/DejaVuSerif-Bold.ttf"],
};
const fontPath = name => [process.env.BADGE_FONTS && join(process.env.BADGE_FONTS, name), ...fontFiles[name]].find(p => p && existsSync(p));
for (const name of Object.keys(fontFiles)) if (!fontPath(name)) { console.error(`Can't find ${name}: set BADGE_FONTS.`); process.exit(1); }

const types = { ".js": "text/javascript", ".html": "text/html", ".otf": "font/otf", ".ttf": "font/ttf" };
const server = createServer(async (req, res) => {
  const url = decodeURIComponent(new URL(req.url, "http://x").pathname);
  const file = url.startsWith("/three/") ? join(three, url.slice(7))
    : url === "/opentype.module.js" ? opentype
    : url.startsWith("/fonts/") ? fontPath(url.slice(7))
    : join(here, url.slice(1));
  try {
    const body = await readFile(file);
    res.writeHead(200, { "content-type": types[extname(file)] ?? "application/octet-stream" }).end(body);
  } catch { res.writeHead(404).end(); }
});
await new Promise(ok => server.listen(0, "127.0.0.1", ok));
const port = server.address().port;

const { chromium } = await import("playwright");
const browser = await chromium.launch({ args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"] });
try {
  const page = await browser.newPage();
  page.on("pageerror", e => console.error("page:", e.message));
  await page.goto(`http://127.0.0.1:${port}/render.html`);
  await page.waitForFunction(() => window.ready || window.err, null, { timeout: 60_000 });
  const err = await page.evaluate(() => window.err);
  if (err) throw new Error(err);
  await page.evaluate(() => R.loadFonts());
  const all = await page.evaluate(() => R.ids());
  const ids = process.argv[2] ? process.argv[2].split(",") : all;
  await mkdir(join(out, "sm"), { recursive: true });
  for (const id of ids) {
    for (const [size, variant, file] of [[288, "lg", join(out, `${id}.webp`)], [128, "sm", join(out, "sm", `${id}.webp`)]]) {
      const url = await page.evaluate(([i, s, v]) => R.render(i, s, v), [id, size, variant]);
      await writeFile(file, Buffer.from(url.split(",")[1], "base64"));
    }
    console.log(id);
  }
} finally {
  await browser.close();
  server.close();
}
