import { expect, type Page } from "@playwright/test";

/**
 * Helpers for driving the game in a test.
 *
 * The page's clock is ours: requestAnimationFrame and performance.now only move when `run` says,
 * so a shot that takes five seconds on screen takes a fraction of that here, and every run is
 * the same. Real timers (the app's setTimeouts: a pause before the results, the computer's think)
 * still run in real time, so `until` turns the clock and waits a little in turn.
 */

const SETTINGS = "joanagame.pocket-stars.settings";

/** Open the game with the first-time coach done and the lighter graphics (software WebGL is slow). */
export async function open(page: Page, settings: Record<string, unknown> = {}): Promise<string[]> {
  const errors: string[] = [];
  page.on("pageerror", e => errors.push(e.message));
  page.on("console", m => { if (m.type() === "error") errors.push(m.text()); });
  if (process.env.CI) {
    page.on("console", m => { if (m.type() === "error" || m.type() === "warning") console.log("page", m.type(), m.text()); });
    page.on("crash", () => console.log("page crashed"));
    watchdog(page);
  }
  await page.addInitScript(() => {
    let now = 0;
    let queue: FrameRequestCallback[] = [];
    window.requestAnimationFrame = cb => { queue.push(cb); return queue.length; };
    window.cancelAnimationFrame = () => {};
    performance.now = () => now;
    (window as unknown as { __frame: (ms: number) => void }).__frame = ms => {
      now += ms;
      const due = queue;
      queue = [];
      for (const cb of due) cb(now);
    };
  });
  await page.addInitScript(([key, s]) => {
    if (!localStorage.getItem(key)) localStorage.setItem(key, JSON.stringify(s));
  }, [SETTINGS, { graphics: "smooth", coached: true, ...settings }] as const);
  await page.goto("./");
  // (on a timer: the page's animation frames are ours, and the game can start after the page's
  // load, once a signed-in player's data has come)
  await page.waitForFunction(() => !!(window as unknown as { pocketStars?: { game?: unknown } }).pocketStars?.game, undefined, { polling: 100 });
  // Software WebGL is most of a test's time: the table is still drawn, but one frame in eight
  // (the game itself runs every frame).
  await page.evaluate(() => {
    const gate = (window as unknown as { pocketStars: { game: { table3d: { gate: { shouldDraw: () => boolean } } } } }).pocketStars.game.table3d.gate;
    let frame = 0;
    gate.shouldDraw = () => ++frame % 8 === 0;
  });
  await run(page, 0.5);
  return errors;
}

/**
 * In CI, where a page has hung for minutes on end (a test's evaluate never coming back): every
 * 20 s check the page still answers, and each time it has stopped (up to six), pause its script
 * and log where it is, or that it never paused (stuck outside JavaScript, in the browser itself).
 * (A page that has only been slow to load answers again and is watched afresh.)
 */
function watchdog(page: Page): void {
  let told = false, times = 0;
  // (the debugger is switched on now: switching it on needs the page's thread, which a hung page
  // doesn't give; pausing it doesn't)
  let paused = false;
  const urls = new Map<string, string>();
  const cdp = page.context().newCDPSession(page).then(async s => {
    s.on("Debugger.scriptParsed", e => { urls.set((e as { scriptId: string }).scriptId, (e as { url: string }).url); });
    s.on("Debugger.paused", e => {
      paused = true;
      const frames = (e as { callFrames: { functionName: string; url: string; location: { scriptId: string; lineNumber: number; columnNumber?: number } }[] }).callFrames;
      console.log("watchdog: paused in\n" + frames.slice(0, 25).map(f => `  ${f.functionName || "(anon)"} ${(f.url || urls.get(f.location.scriptId) || "?").replace(/^.*\//, "")}:${f.location.lineNumber + 1}:${(f.location.columnNumber ?? 0) + 1}`).join("\n"));
      void s.send("Debugger.resume").catch(() => {});
    });
    await s.send("Debugger.enable");
    return s;
  }).catch(() => null);
  const timer = setInterval(async () => {
    if (told || page.isClosed() || times >= 6) return;
    told = true;
    const ok = await Promise.race([page.evaluate(() => true).catch(() => true), new Promise<false>(r => setTimeout(() => r(false), 15_000))]);
    if (ok || page.isClosed()) { told = false; return; }
    times++;
    // (watched again once it answers)
    void page.evaluate(() => true).then(() => { told = false; }, () => {});
    console.log("watchdog: the page has stopped answering; pausing it");
    try {
      const s = await cdp;
      if (!s) { console.log("watchdog: no debugger"); return; }
      void s.send("Debugger.pause").catch(e => console.log("watchdog: could not pause:", String(e)));
      setTimeout(() => { if (!paused) console.log("watchdog: no pause in 20 s: stuck outside the page's script"); }, 20_000);
    } catch (e) {
      console.log("watchdog: could not pause:", String(e));
    }
  }, 20_000);
  page.on("close", () => clearInterval(timer));
}

/** Turn the page's clock on by `sec` seconds, a frame (1/20 s) at a time. */
export async function run(page: Page, sec: number): Promise<void> {
  await page.evaluate(n => {
    const f = (window as unknown as { __frame: (ms: number) => void }).__frame;
    for (let i = 0; i < n; i++) f(50);
  }, Math.max(1, Math.round(sec * 20)));
}

/**
 * Turn the clock and wait, until `test` (run in the page) is true. Shots under way are played out
 * at once (software WebGL draws slowly, and a shot is the same shot either way).
 */
export async function until(page: Page, test: string, what: string, ms = 30_000): Promise<void> {
  const end = Date.now() + ms * (process.env.CI ? 2 : 1);
  for (;;) {
    if (await page.evaluate(test)) return;
    if (Date.now() > end) throw new Error(`timed out waiting for ${what}`);
    await run(page, 0.5);
    await page.evaluate(() => {
      const g = (window as unknown as { pocketStars: { game: { phase: string; finishNow: () => void } } }).pocketStars.game;
      if (g.phase === "shooting") g.finishNow();
    });
    await page.waitForTimeout(60);
  }
}

/** Pick a row of the menu on screen by its label. */
export async function pick(page: Page, label: string): Promise<void> {
  const row = page.locator(".ui-row", { has: page.locator(".ui-label", { hasText: new RegExp(`^${escape(label)}$`) }) });
  await expect(row).toBeVisible();
  await row.click();
  await run(page, 0.3);
}

/** Flick an option row of the menu on screen until it shows `value`. */
export async function choose(page: Page, label: string, value: string): Promise<void> {
  const row = page.locator(".ui-row", { has: page.locator(".ui-label", { hasText: new RegExp(`^${escape(label)}$`) }) });
  await expect(row).toBeVisible();
  for (let i = 0; i < 12; i++) {
    if ((await row.locator(".ui-value-text").textContent())?.trim() === value) return;
    await row.locator(".ui-arrow").last().click();
    await run(page, 0.1);
  }
  throw new Error(`no "${value}" for ${label}`);
}

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** The game's state, for tests. */
export const state = (page: Page) => page.evaluate(() => {
  const app = (window as unknown as { pocketStars: { game: { phase: string; humanTurn: boolean; match: { shots: number; rules: { turn: number; winner: number | null } } } } }).pocketStars;
  const g = app.game;
  return { phase: g.phase, human: g.humanTurn, shots: g.match.shots, turn: g.match.rules.turn, winner: g.match.rules.winner };
});

/** Wait for the player's turn: aiming, nothing moving, no menu or results in the way. */
export const yourTurn = (page: Page, ms = 60_000) =>
  until(page, `(() => { const a = window.pocketStars, g = a.game; return g.phase === "aim" && g.humanTurn && document.querySelector(".results").hidden; })()`, "your turn", ms);

/** A real shot: aim at ball `at` (0: whichever is on the table), or along `angle`; strike, and play it out. */
export async function shoot(page: Page, aim: { at?: number; angle?: number }, power: number): Promise<void> {
  await page.evaluate(([aim, power]) => {
    const g = (window as unknown as { pocketStars: { game: { aim: number; cueBall: { p: { x: number; y: number } }; match: { balls: { n: number; p: { x: number; y: number }; pocket: number | null }[] }; shoot: (p: number) => void } } }).pocketStars.game;
    if (aim.at !== undefined) {
      const t = g.match.balls.find(b => b.n !== 0 && (aim.at === 0 || b.n === aim.at) && b.pocket === null)!.p, c = g.cueBall.p;
      g.aim = Math.atan2(t.y - c.y, t.x - c.x);
    } else g.aim = aim.angle!;
    g.shoot(power);
  }, [aim, power] as const);
  await run(page, 0.3);
  await page.evaluate(() => (window as unknown as { pocketStars: { game: { finishNow: () => void } } }).pocketStars.game.finishNow());
  await run(page, 0.3);
}

/**
 * Set the table so the shooter has one ball left to win with, `n`, sitting by the top left
 * corner with the cue ball behind it, and pot it: a real shot, the real rules, the real end.
 * `others`: balls left on the table besides (out of the way), `rules`: anything else the
 * position needs (groups, points).
 */
export async function winWith(page: Page, n: number, opts: { others?: number[]; rules?: Record<string, unknown> } = {}): Promise<void> {
  // (in CI, where the page has hung here once: what the table was doing just before)
  if (process.env.CI) {
    console.log("winWith", n, await page.evaluate(() => {
      const g = (window as unknown as { pocketStars: { game: Record<string, unknown> & { match: { shots: number; balls: { n: number; pocket: number | null }[] } } } }).pocketStars.game;
      return JSON.stringify({ phase: g.phase, turn: g.turn, humanTurn: g.humanTurn, shots: g.match.shots, placing: g.placing, on: g.match.balls.filter(b => b.pocket === null).map(b => b.n) });
    }));
  }
  await page.evaluate(([n, others, rules]) => {
    const g = (window as unknown as { pocketStars: { game: {
      aim: number; cueBall: { p: { x: number; y: number }; pocket: number | null }; match: { balls: { n: number; p: { x: number; y: number }; pocket: number | null }[]; rules: Record<string, unknown> };
      callPocket: (id: number) => void; setSpin: (x: number, y: number) => void; shoot: (p: number) => void; onBlack: boolean;
    } } }).pocketStars.game;
    const spots = [{ x: 200, y: 90 }, { x: 180, y: 90 }, { x: 160, y: 90 }, { x: 200, y: 70 }, { x: 140, y: 90 }];
    let k = 0;
    for (const b of g.match.balls) {
      if (b.n === 0) continue;
      if (b.n === n) { b.p = { x: 12, y: 12 }; b.pocket = null; }
      else if (others.includes(b.n)) { b.p = spots[k++ % spots.length]; b.pocket = null; }
      else b.pocket = 1;
    }
    g.cueBall.p = { x: 50, y: 50 };
    g.cueBall.pocket = null;
    g.match.rules = { ...g.match.rules, breakShot: false, ballInHand: "none", ...rules };
    g.aim = Math.atan2(-38, -38);
    g.setSpin(0, -0.6);
    g.callPocket(0);
    g.shoot(0.3);
  }, [n, opts.others ?? [], opts.rules ?? {}] as const);
  await run(page, 0.3);
  await page.evaluate(() => (window as unknown as { pocketStars: { game: { finishNow: () => void } } }).pocketStars.game.finishNow());
  await run(page, 0.3);
}

/** The results screen, once it's up: its text. */
export async function results(page: Page): Promise<string> {
  await until(page, `!document.querySelector(".results").hidden`, "the results");
  // (as written, not as shown: the results set some of it in capitals)
  return ((await page.locator(".results").textContent()) ?? "").replace(/\s+/g, " ");
}
