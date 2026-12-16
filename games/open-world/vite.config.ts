import { defineConfig } from "vite";

export default defineConfig({
  // Relative asset paths: served from games/open-world/ inside the tuckzed site.
  base: "./",
  envDir: "../..",
  build: {
    target: "es2022",
    outDir: "../../dist/games/open-world",
    emptyOutDir: true,
  },
});
