import type { Connect, Plugin } from "vite";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

/** packages/shared/avatars: the pictures, made by scripts/avatars.mjs. */
const DIR = fileURLToPath(new URL("../avatars/", import.meta.url));
const TYPES: Record<string, string> = { png: "image/png", webp: "image/webp", jpg: "image/jpeg", jpeg: "image/jpeg", svg: "image/svg+xml" };
/** A picture beats the drawing of the same number. */
const RANK: Record<string, number> = { png: 0, webp: 0, jpg: 0, jpeg: 0, svg: 1 };
const NAME = /^avatar-(\d+)\.(png|webp|jpe?g|svg)$/i;

/** Each avatar's file: the best of avatar-NN.png / .webp / .jpg / .svg. */
function chosenFiles(): Map<number, string> {
  const best = new Map<number, string>();
  for (const file of existsSync(DIR) ? readdirSync(DIR) : []) {
    const m = NAME.exec(file);
    if (!m) continue;
    const id = Number(m[1]);
    const now = best.get(id);
    const rank = (f: string) => RANK[f.split(".").pop()!.toLowerCase()] ?? 2;
    if (!now || rank(file) < rank(now)) best.set(id, file);
  }
  return best;
}

/**
 * The avatar pictures, as files of their own instead of inside every app's code: there are
 * hundreds, and a page only downloads the ones it shows (the browser keeps them after that).
 *
 * The launcher puts them in the site's `avatars/` folder (`{ emit: true }`). Games use that same
 * folder (`{ root: "../../" }`, the way back to the site from `games/<id>/`), so a picture comes
 * down once for the whole site. While developing, and in `vite preview`, each app serves the
 * folder itself at `/avatars/`.
 *
 * Tells `@joanagame/shared/avatar` where they are through `__AVATARS__`.
 */
export function avatarFiles(opts: { emit?: boolean; root?: string } = {}): Plugin {
  const root = opts.root ?? "./";
  const serve: Connect.NextHandleFunction = (req, res, next) => {
    const name = decodeURIComponent((req.url ?? "").split("?")[0]!).replace(/^\/+/, "");
    const m = NAME.exec(name);
    const file = join(DIR, name);
    if (!m || !existsSync(file)) return next();
    res.setHeader("Content-Type", TYPES[m[2]!.toLowerCase()]!);
    res.setHeader("Cache-Control", "no-cache");
    res.end(readFileSync(file));
  };
  return {
    name: "avatar-files",
    config(_config, env) {
      const ext: Record<number, string> = {};
      for (const [id, file] of chosenFiles()) if (!file.endsWith(".svg")) ext[id] = file.split(".").pop()!;
      const base = env.command === "serve" ? "/avatars/" : `${root}avatars/`;
      return { define: { __AVATARS__: JSON.stringify({ base, ext }) } };
    },
    configureServer(server) { server.middlewares.use("/avatars/", serve); },
    configurePreviewServer(server) { server.middlewares.use("/avatars/", serve); },
    generateBundle() {
      if (!opts.emit) return;
      for (const file of chosenFiles().values()) {
        this.emitFile({ type: "asset", fileName: `avatars/${file}`, source: readFileSync(join(DIR, file)) });
      }
    },
  };
}
