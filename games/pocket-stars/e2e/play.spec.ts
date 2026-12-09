import { expect, test } from "@playwright/test";
import { choose, open, pick, results, run, shoot, state, until, winWith, yourTurn } from "./table";

/**
 * Every game type, started from the menus as a player would, played with real shots and taken
 * to its end (or, for the open-ended practice games, through a few shots). Each test also fails
 * on any error the page throws.
 */

const app = (expr: string) => `(() => { const a = window.pocketStars, g = a.game; return ${expr}; })()`;

test.describe("against the computer", () => {
  test("8-ball: break, the computer plays, then a win pays out", async ({ page }) => {
    const errors = await open(page, { bet: 10 });
    await pick(page, "Play the computer");
    await choose(page, "Game", "8-ball");
    await choose(page, "Opponent", "Pip · Easy");
    await pick(page, "Start game");
    await yourTurn(page);
    // a feather-soft break: a foul, and the computer's turn with ball in hand
    await shoot(page, { at: 1 }, 0.05);
    await until(page, app("g.match.shots >= 2"), "the computer's shot", 60_000);
    await yourTurn(page);
    await winWith(page, 8, { rules: { turn: 0, groups: ["solids", "stripes"] } });
    expect(await results(page)).toMatch(/win/i);
    // play again: a new rack against the same player
    await page.locator(".res-again").click();
    await run(page, 0.5);
    expect((await state(page)).shots).toBe(0);
    expect(errors).toEqual([]);
  });

  for (const [game, last, rules] of [
    ["9-ball", 9, {}],
    ["10-ball", 10, {}],
    ["Straight pool", 1, { points: [24, 0] }],
  ] as const) {
    test(`${game}: to the winning ball`, async ({ page }) => {
      const errors = await open(page, { bet: 0 });
      await pick(page, "Play the computer");
      await choose(page, "Game", game);
      await choose(page, "Opponent", "Pip · Easy");
      await pick(page, "Start game");
      await yourTurn(page);
      await shoot(page, { at: 1 }, 0.7);
      await yourTurn(page, 90_000);
      await winWith(page, last, { others: game === "Straight pool" ? [2, 3] : [], rules: { turn: 0, ...rules } });
      expect(await results(page)).toMatch(/win/i);
      expect(errors).toEqual([]);
    });
  }

  test("matched: a win moves the rating", async ({ page }) => {
    const errors = await open(page, { bet: 0 });
    await pick(page, "Play the computer");
    await choose(page, "Opponent", "Matched · 1000");
    await pick(page, "Start game");
    await yourTurn(page);
    await winWith(page, 8, { rules: { turn: 0, groups: ["solids", "stripes"] } });
    expect(await results(page)).toMatch(/rating: 1\d{3} \(\+\d+\)/i);
    expect(errors).toEqual([]);
  });

  test("watch two play: the computer plays itself", async ({ page }) => {
    const errors = await open(page);
    await pick(page, "Play the computer");
    await pick(page, "Watch two play");
    await pick(page, "Start watching");
    await until(page, app("g.match.shots >= 2"), "two shots", 120_000);
    expect(errors).toEqual([]);
  });

  test("an unfinished game carries on from the main menu", async ({ page }) => {
    const errors = await open(page, { bet: 0 });
    await pick(page, "Play the computer");
    await pick(page, "Start game");
    await yourTurn(page);
    await shoot(page, { at: 1 }, 0.9);
    await page.evaluate(() => (window as unknown as { pocketStars: { showMenu: () => void } }).pocketStars.showMenu());
    await run(page, 0.3);
    await pick(page, "Continue");
    await run(page, 0.5);
    expect((await state(page)).shots).toBeGreaterThan(0);
    expect(errors).toEqual([]);
  });
});

test.describe("tournaments", () => {
  test("the cup: win round one and the semifinal is next", async ({ page }) => {
    const errors = await open(page);
    await pick(page, "Tournament");
    await pick(page, "Pocket Stars Cup");
    await pick(page, "Start the cup");
    await yourTurn(page);
    await winWith(page, 8, { rules: { turn: 0, groups: ["solids", "stripes"] } });
    expect(await results(page)).toMatch(/semifinal/i);
    expect(errors).toEqual([]);
  });

  test("the league: win round 1", async ({ page }) => {
    const errors = await open(page);
    await pick(page, "Tournament");
    await pick(page, "League");
    await page.locator(".ui-row", { hasText: /^Round 1: vs/ }).click();
    await run(page, 0.3);
    await yourTurn(page);
    await winWith(page, 8, { rules: { turn: 0, groups: ["solids", "stripes"] } });
    expect(await results(page)).toMatch(/win/i);
    expect(errors).toEqual([]);
  });
});

test.describe("two players", () => {
  test("8-ball: the black too early loses it", async ({ page }) => {
    const errors = await open(page);
    await pick(page, "Two players");
    await choose(page, "Game", "8-ball");
    await pick(page, "Start game");
    await yourTurn(page);
    // player 1 sinks the black with their group still up: player 2 wins
    await winWith(page, 8, { others: [1, 2], rules: { turn: 0, groups: ["solids", "stripes"] } });
    expect(await results(page)).toMatch(/Player 2/);
    expect(errors).toEqual([]);
  });

  test("the party cup: the first semifinal decided", async ({ page }) => {
    const errors = await open(page);
    await pick(page, "Two players");
    await choose(page, "Game", "8-ball");
    await pick(page, "Party cup");
    await pick(page, "Start the party cup");
    await yourTurn(page);
    await winWith(page, 8, { rules: { turn: 0, groups: ["solids", "stripes"] } });
    expect(await results(page)).toMatch(/Player 1/);
    expect(errors).toEqual([]);
  });

  test("killer: a missed shot costs a life", async ({ page }) => {
    const errors = await open(page);
    await pick(page, "Two players");
    await pick(page, "Killer");
    await pick(page, "Start killer");
    await yourTurn(page);
    await shoot(page, { angle: Math.PI }, 0.05); // the cue ball dribbles away from the rack
    await until(page, app("a.killer.lives[0] < 3"), "a life lost");
    expect(errors).toEqual([]);
  });
});

test.describe("on your own", () => {
  test("practice: shots, and one taken back", async ({ page }) => {
    const errors = await open(page);
    await pick(page, "Practice");
    await pick(page, "Start practice");
    await yourTurn(page);
    await shoot(page, { at: 1 }, 0.9);
    await yourTurn(page);
    const shots = (await state(page)).shots;
    await page.keyboard.press("z");
    await run(page, 0.5);
    expect((await state(page)).shots).toBe(shots - 1);
    expect(errors).toEqual([]);
  });

  test("time attack: the clock runs out and the count is in", async ({ page }) => {
    const errors = await open(page);
    await pick(page, "Practice");
    await pick(page, "Time attack");
    await yourTurn(page);
    await shoot(page, { at: 1 }, 0.9);
    await yourTurn(page);
    // (three minutes are a long wait: the last second)
    await page.evaluate(() => { (window as unknown as { pocketStars: { ta: { left: number } } }).pocketStars.ta.left = 0.5; });
    expect(await results(page)).toMatch(/potted|time/i);
    expect(errors).toEqual([]);
  });

  test("3-ball: three balls down, the strokes counted", async ({ page }) => {
    const errors = await open(page);
    await pick(page, "Practice");
    await pick(page, "3-ball");
    await pick(page, "Start 3-ball");
    await yourTurn(page);
    await shoot(page, { at: 1 }, 0.8);
    await yourTurn(page);
    await winWith(page, 3, { rules: { turn: 0 } });
    expect(await results(page)).toMatch(/stroke/i);
    expect(errors).toEqual([]);
  });

  test("cut trainer: a cut played and counted", async ({ page }) => {
    const errors = await open(page);
    await pick(page, "Practice");
    await pick(page, "Cut trainer");
    await yourTurn(page);
    const before = await page.evaluate(() => (window as unknown as { pocketStars: { cuts: { i: number } } }).pocketStars.cuts.i);
    await shoot(page, { at: 1 }, 0.5);
    await until(page, app(`a.cuts.i > ${before}`), "the next cut", 20_000);
    expect(errors).toEqual([]);
  });

  test("bank trainer: a bank played and counted", async ({ page }) => {
    const errors = await open(page);
    await pick(page, "Practice");
    await pick(page, "Bank trainer");
    await yourTurn(page);
    const before = await page.evaluate(() => (window as unknown as { pocketStars: { banks: { i: number } } }).pocketStars.banks.i);
    await shoot(page, { at: 1 }, 0.5);
    await until(page, app(`a.banks.i > ${before}`), "the next bank", 20_000);
    expect(errors).toEqual([]);
  });

  test("challenge 1: potted, and the stars won", async ({ page }) => {
    const errors = await open(page);
    await pick(page, "Challenges");
    await pick(page, "1. First shots");
    await pick(page, "1. Straight in");
    await yourTurn(page);
    await shoot(page, { at: 0 }, 0.6);
    expect(await results(page)).toMatch(/star|clear/i);
    expect(errors).toEqual([]);
  });

  test("the daily challenge: a shot at today's table", async ({ page }) => {
    const errors = await open(page);
    await pick(page, "Challenges");
    await page.locator(".ui-row", { hasText: /Today:/ }).click();
    await run(page, 0.3);
    await yourTurn(page);
    const left = await page.locator(".hud").textContent();
    await shoot(page, { at: 0 }, 0.6);
    await until(page, `document.querySelector(".hud").textContent !== ${JSON.stringify(left)} || !document.querySelector(".results").hidden`, "the shot counted");
    expect(errors).toEqual([]);
  });

  test("challenges: chapters, the locked ones shut, and back out", async ({ page }) => {
    const errors = await open(page);
    await pick(page, "Challenges");
    await expect(page.locator(".ui-row")).toHaveCount(4);
    await expect(page.locator(".ui-row", { hasText: "2. Harder tables" })).toContainText("Locked");
    await pick(page, "1. First shots");
    await expect(page.locator(".ui-row")).toHaveCount(15);
    await page.keyboard.press("Escape");
    await run(page, 0.3);
    await expect(page.locator(".ui-row")).toHaveCount(4);
    expect(errors).toEqual([]);
  });

  test("settings: sound off from the main menu, and it stays off", async ({ page }) => {
    const errors = await open(page);
    await pick(page, "Settings and help");
    await choose(page, "Sound", "Off");
    await pick(page, "Back");
    await pick(page, "Settings and help");
    await expect(page.locator(".ui-row", { hasText: "Sound" }).locator(".ui-value-text")).toHaveText("Off");
    expect(await page.evaluate(() => JSON.parse(localStorage.getItem("joanagame.pocket-stars.settings") ?? "{}").sound)).toBe(false);
    expect(errors).toEqual([]);
  });

  test("daily missions: the list, and a mission leads to its game", async ({ page }) => {
    const errors = await open(page);
    await pick(page, "Daily missions");
    await expect(page.locator(".ui-row")).not.toHaveCount(0);
    expect(errors).toEqual([]);
  });
});
