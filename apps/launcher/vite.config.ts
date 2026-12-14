import { defineConfig } from "vite";
import { avatarFiles, hoverOnly, preloadMain, serviceWorker } from "@joanagame/shared/vite";
import { intro } from "./vite/intro";

export default defineConfig({
  // The site's root, from every page: pages have plain addresses (/social/maya), so a relative
  // path would be read from inside them (src/app/router.ts).
  base: "/",
  // One .env.local at the repository root (VITE_SUPABASE_URL, VITE_SUPABASE_ANON_KEY) serves every app.
  envDir: "../..",
  build: {
    target: "es2022",
    // The launcher is the site's root; games are built into dist/games/<id>/ after it.
    outDir: "../../dist",
    emptyOutDir: true,
  },
  // Hover effects only where there's a pointer that hovers: on iPhones a tap would leave them stuck on.
  css: { postcss: { plugins: [hoverOnly()] } },
  plugins: [intro(), serviceWorker({ cachePrefix: "launcher", label: "the tuckzed launcher", skip: ["games/", "download/", "presence/"] }), preloadMain(), avatarFiles({ emit: true, root: "/" })],
});
