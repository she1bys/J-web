import { createRequire } from "node:module";
import { test, expect, type Page } from "@playwright/test";
import { choose, open, pick, run } from "./table";

/**
 * Accessibility: axe finds nothing serious on the main screens (menus, the game, pause), and the
 * Motion setting calms the screen.
 */

const AXE = createRequire(import.meta.url).resolve("axe-core/axe.min.js");

async function audit(page: Page, where: string): Promise<void> {
  await page.addScriptTag({ path: AXE });
  const found = await page.evaluate(async () => {
    const axe = (window as unknown as { axe: { run: (c: Document, o: object) => Promise<{ violations: { id: string; impact: string; nodes: unknown[] }[] }> } }).axe;
    const r = await axe.run(document, { resultTypes: ["violations"] });
    return r.violations.filter(v => v.impact === "serious" || v.impact === "critical").map(v => `${v.id} (${v.nodes.length})`);
  });
  expect(found, where).toEqual([]);
}

test("axe: nothing serious on the menus, in a game or paused", async ({ page }) => {
  const errors = await open(page);
  await audit(page, "main menu");
  await pick(page, "Play the computer");
  await audit(page, "play the computer");
  await pick(page, "Start game");
  await run(page, 2);
  await audit(page, "in a game");
  await page.keyboard.press("Escape");
  await run(page, 0.3);
  await audit(page, "paused");
  await pick(page, "Settings and help");
  await audit(page, "settings");
  expect(errors).toEqual([]);
});

test("motion: Reduced calms the screen, and Full brings it back", async ({ page }) => {
  const errors = await open(page);
  const calm = () => page.evaluate(() => document.documentElement.classList.contains("calm"));
  await pick(page, "Settings and help");
  await choose(page, "Motion", "Reduced");
  expect(await calm()).toBe(true);
  await choose(page, "Motion", "Full");
  expect(await calm()).toBe(false);
  expect(errors).toEqual([]);
});
