import type { Plugin } from "vite";
import { createHash } from "node:crypto";
import { existsSync, readdirSync, statSync } from "node:fs";
import { join, relative, sep } from "node:path";

/**
 * Generates `sw.js`, the service worker that lets an app run offline: it lists every built file
 * plus everything in public/, so they're stored on the device on first visit. Each app has its
 * own cache name prefix (so the launcher and the games never delete each other's copies), and the
 * name includes a hash of the file list, so each deploy replaces the old copy.
 */
export function serviceWorker(opts: { cachePrefix: string; label: string; publicDir?: string }): Plugin {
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
      const files = [...Object.keys(bundle), ...publicFiles(publicDir)]
        .filter(f => f !== "sw.js" && !f.endsWith(".map"))
        .map(f => `./${f}`);
      const precache = ["./", ...new Set(files)].sort();
      const version = createHash("sha256").update(precache.join("\n")).digest("hex").slice(0, 12);
      this.emitFile({ type: "asset", fileName: "sw.js", source: swSource(opts.cachePrefix, opts.label, version, precache) });
    },
  };
}

const swSource = (prefix: string, label: string, version: string, precache: string[]) => `// Generated at build time. Keeps ${label} working offline.
const CACHE = "${prefix}-${version}";
const PRECACHE = ${JSON.stringify(precache, null, 2)};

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
  // Only this app's own files (a game in a sub-folder has its own service worker).
  const scope = new URL(self.registration.scope);
  if (!url.pathname.startsWith(scope.pathname)) return;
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
