import { defineConfig } from "vite";
import { avatarFiles, preloadMain, serviceWorker } from "@joanagame/shared/vite";

export default defineConfig({
  // Relative asset paths: served from games/chess/ inside the tuckzed site.
  base: "./",
  // One .env.local at the repository root serves every app.
  envDir: "../..",
  build: {
    target: "es2022",
    outDir: "../../dist/games/chess",
    emptyOutDir: true,
  },
  plugins: [serviceWorker({ cachePrefix: "chess", label: "Midnight Chess" }), preloadMain(), avatarFiles({ root: "../../" })],
});
