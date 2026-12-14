import { defineConfig } from "vite";
import { avatarFiles, hoverOnly, preloadMain, serviceWorker } from "@joanagame/shared/vite";

export default defineConfig({
  // Relative paths, so the site works at a domain root or in a sub-folder (GitHub Pages).
  base: "./",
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
  plugins: [serviceWorker({ cachePrefix: "launcher", label: "the tuckzed launcher", skip: ["games/", "download/"] }), preloadMain(), avatarFiles({ emit: true })],
});
