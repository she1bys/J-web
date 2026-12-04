import { defineConfig } from "vite";
import { serviceWorker } from "@joanagame/shared/vite";

export default defineConfig({
  // Relative asset paths: served from games/pocket-stars/ inside the Joana's Games site.
  base: "./",
  // One .env.local at the repository root serves every app.
  envDir: "../..",
  build: {
    target: "es2022",
    outDir: "../../dist/games/pocket-stars",
    emptyOutDir: true,
  },
  plugins: [serviceWorker({ cachePrefix: "pocket-stars", label: "Pocket Stars" })],
});
