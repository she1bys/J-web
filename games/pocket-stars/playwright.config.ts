import { defineConfig, devices } from "@playwright/test";

/**
 * Play-through tests: every game type, started from the menus, played with real shots on the
 * real page and taken to its end. `npm run e2e` (from this folder, or `-w games/pocket-stars`)
 * builds the game, serves the build and runs them in Chromium.
 */
const PORT = 5190;

export default defineConfig({
  testDir: "e2e",
  // GitHub's runners are about three times slower than a desktop: twice the time there
  timeout: process.env.CI ? 360_000 : 180_000,
  expect: { timeout: process.env.CI ? 30_000 : 15_000 },
  fullyParallel: true,
  workers: process.env.CI ? 2 : 3,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [["list"], ["github"]] : "list",
  use: {
    baseURL: `http://localhost:${PORT}/`,
    ...devices["Desktop Chrome"],
    // (small: software WebGL draws every pixel on the processor)
    viewport: { width: 800, height: 450 },
    trace: "off",
    // (software WebGL, so it runs on machines without a graphics chip, CI included)
    launchOptions: { args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"] },
  },
  webServer: {
    command: `npx vite build && npx vite preview --port ${PORT} --strictPort`,
    port: PORT,
    reuseExistingServer: !process.env.CI,
    timeout: 120_000,
  },
});
