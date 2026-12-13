import { defineConfig } from "vite";
import { avatarFiles, preloadMain, serviceWorker } from "@joanagame/shared/vite";

export default defineConfig({
  // Relative asset paths: served from games/pocket-stars/ inside the tuckzed site.
  base: "./",
  // One .env.local at the repository root serves every app.
  envDir: "../..",
  build: {
    target: "es2022",
    outDir: "../../dist/games/pocket-stars",
    emptyOutDir: true,
    rollupOptions: {
      output: {
        // three.js in a file of its own: it changes far less often than the game, so after an
        // update a returning player downloads only the game's code again, not the 3D engine.
        manualChunks: (id: string) => (/[\\/]node_modules[\\/]three[\\/]/.test(id) ? "three" : undefined),
      },
    },
  },
  plugins: [serviceWorker({ cachePrefix: "pocket-stars", label: "Pocket Stars" }), preloadMain(), avatarFiles({ root: "../../" })],
});
