import type { Plugin } from "vite";
import { createHash } from "node:crypto";
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative, sep } from "node:path";

/**
 * Generates `sw.js`, the service worker that lets an app run offline: it lists every built file
 * plus everything in public/, so they're stored on the device on first visit. Each app has its
 * own cache name prefix (so the launcher and the games never delete each other's copies), and the
 * name includes a hash of the file list and of public/'s contents, so each deploy that changes
 * anything replaces the old copy.
 *
 * `lazyPublic`: public/ is big (a game's songs and models), so its files aren't all fetched on the
 * first visit: each is kept as the game first uses it. `skip`: sub-folders that are apps of their
 * own, with their own service worker (the launcher's games/), which this one leaves alone.
 * Register it with `registerOffline()` from @joanagame/shared/offline.
 */
export function serviceWorker(opts: { cachePrefix: string; label: string; publicDir?: string; lazyPublic?: boolean; skip?: string[] }): Plugin {
  const publicDir = opts.publicDir ?? "public";
  const publicFiles = (dir: string): string[] =>
    !existsSync(dir) ? [] : readdirSync(dir).flatMap(name => {
      const full = join(dir, name);
      return statSync(full).isDirectory() ? publicFiles(full) : [relative(publicDir, full).split(sep).join("/")];
    });

  return {
    name: `${opts.cachePrefix}-service-worker`,
    apply: "build",
    enforce: "post",
    generateBundle(_options, bundle) {
      const pub = publicFiles(publicDir);
      const files = [...Object.keys(bundle), ...(opts.lazyPublic ? [] : pub)]
        // (not the avatar or badge pictures: many, and each page needs a few; they're kept as they're shown)
        // (nor anything under a skipped folder: another app's, or a download like the Windows app)
        .filter(f => f !== "sw.js" && !f.endsWith(".map") && !f.startsWith("avatars/") && !f.startsWith("badges/") && !(opts.skip ?? []).some(p => f.startsWith(p)))
        .map(f => `./${f}`);
      const precache = ["./", ...new Set(files)].sort();
      // (the built files' names carry their own hash; public/'s don't, so their contents count)
      const hash = createHash("sha256").update(precache.join("\n"));
      for (const f of pub.sort()) hash.update(f).update(readFileSync(join(publicDir, f)));
      const version = hash.digest("hex").slice(0, 12);
      this.emitFile({ type: "asset", fileName: "sw.js", source: swSource(opts.cachePrefix, opts.label, version, precache, opts.skip ?? []) });
    },
  };
}

export const swSource = (prefix: string, label: string, version: string, precache: string[], skip: string[]) => `// Generated at build time. Keeps ${label} working offline.
const CACHE = "${prefix}-${version}";
const PRECACHE = ${JSON.stringify(precache, null, 2)};
const SKIP = ${JSON.stringify(skip)};

self.addEventListener("install", event => {
  event.waitUntil(
    caches.open(CACHE)
      .then(cache => Promise.all(PRECACHE.map(url => cache.add(url).catch(() => {}))))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener("activate", event => {
  event.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(k => k.startsWith("${prefix}-") && k !== CACHE).map(k => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("fetch", event => {
  const req = event.request;
  const url = new URL(req.url);
  if (req.method !== "GET" || url.origin !== self.location.origin) return;
  // Only this app's own files (a game in a sub-folder has its own service worker), and the
  // avatar pictures, which every app shows from the site's avatars/ folder.
  const scope = new URL(self.registration.scope);
  const avatar = /\\/avatars\\/avatar-\\d+\\.\\w+$/.test(url.pathname);
  if (!url.pathname.startsWith(scope.pathname) && !avatar) return;
  // (sub-folders that are apps of their own, with their own service worker)
  if (SKIP.some(p => url.pathname.startsWith(scope.pathname + p))) return;
  if (req.mode === "navigate") {
    // Pages: try the network first so updates arrive; fall back to the saved copy offline.
    event.respondWith(
      fetch(req)
        .then(res => {
          if (res.ok && url.pathname === scope.pathname) {
            const copy = res.clone();
            caches.open(CACHE).then(c => c.put("./", copy));
          }
          return res;
        })
        .catch(() => caches.match(req, { ignoreVary: true }).then(hit => hit || caches.match("./", { ignoreVary: true }))),
    );
    return;
  }
  // Files (scripts, styles, icons, songs): use the saved copy, fetch and save anything new.
  event.respondWith(
    // ignoreVary: the saved copy was fetched with different headers than a module import sends.
    caches.match(req, { ignoreVary: true }).then(hit => hit || fetch(req).then(res => {
      if (res.ok) {
        const copy = res.clone();
        caches.open(CACHE).then(c => c.put(req, copy));
      }
      return res;
    })),
  );
});
`;

/**
 * Each app starts from src/boot.ts, which brings a signed-in player's data first and then imports
 * src/main.ts. Left alone, the browser only learns about main (and its styles and fonts) once boot
 * has run: a chain of round trips before anything shows. This puts them in the page's head as
 * preloads, so they all download at once, alongside boot. (Fonts are left out on purpose: they swap in
 * without holding text back, and preloading them slowed a phone on 4G by competing with the code.)
 */
export function preloadMain(): Plugin {
  // (the app's base: "./" for a game in its folder, "/" for the launcher, whose pages have addresses of their own)
  let base = "./";
  return {
    name: "preload-main",
    apply: "build",
    configResolved(config) {
      base = config.base.endsWith("/") ? config.base : `${config.base}/`;
    },
    transformIndexHtml: {
      order: "post",
      handler(html, ctx) {
        const bundle = ctx.bundle;
        if (!bundle) return html;
        const main = Object.values(bundle).find(c => c.type === "chunk" && c.isDynamicEntry && /\/src\/main\.ts$/.test(c.facadeModuleId ?? ""));
        if (!main || main.type !== "chunk") return html;
        const js = new Set<string>(), css = new Set<string>();
        const walk = (file: string) => {
          const c = bundle[file];
          if (!c || c.type !== "chunk" || js.has(file)) return;
          js.add(file);
          c.viteMetadata?.importedCss.forEach(f => css.add(f));
          c.imports.forEach(walk);
        };
        walk(main.fileName);
        const href = (f: string) => `${base}${f}`;
        // (crossorigin on both: Vite loads the CSS and the modules with it, and a preload only counts when it matches)
        const tags = [
          ...[...css].map(f => ({ tag: "link", attrs: { rel: "preload", as: "style", crossorigin: true, href: href(f) }, injectTo: "head" as const })),
          ...[...js].filter(f => !html.includes(f)).map(f => ({ tag: "link", attrs: { rel: "modulepreload", crossorigin: true, href: href(f) }, injectTo: "head" as const })),
        ];
        return { html, tags };
      },
    },
  };
}

export { hoverOnly } from "./hoverOnly.ts";
export { avatarFiles } from "./avatarFiles.ts";
