import { defineConfig } from "vite";
import { avatarFiles, preloadMain, serviceWorker } from "@joanagame/shared/vite";

export default defineConfig({
  // Relative asset paths: Gracia is served from games/gracia/ inside the tuckzed site.
  base: "./",
  // One .env.local at the repository root (VITE_SUPABASE_URL, VITE_SUPABASE_ANON_KEY) serves every app.
  envDir: "../..",
  build: {
    target: "es2022",
    chunkSizeWarningLimit: 900,
    // Built into the site's folder for this game (see the root build script).
    outDir: "../../dist/games/gracia",
    emptyOutDir: true,
  },
  plugins: [serviceWorker({ cachePrefix: "gracia", label: "Gracia" }), preloadMain(), avatarFiles({ root: "../../" })],
});
