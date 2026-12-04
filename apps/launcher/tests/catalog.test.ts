import { describe, expect, it } from "vitest";
import { GAMES, gameById, playUrl } from "../src/catalog/catalog";
import { shortTime } from "../src/views/parts";

describe("game catalog", () => {
  it("finds every game in games/ with a complete store page", () => {
    expect(GAMES.length).toBeGreaterThan(0);
    for (const g of GAMES) {
      expect(g.id).toMatch(/^[a-z0-9-]+$/);
      expect(g.path).toBe(`games/${g.id}/`);
      expect(g.coverUrl, `${g.id} cover`).not.toBe("");
      expect(g.shots.length, `${g.id} screenshots`).toBe(g.screenshots.length);
      expect(g.description.length).toBeGreaterThan(0);
      for (const d of [g.released, g.updated, ...g.news.map(n => n.date)]) expect(d).toMatch(/^\d{4}-\d{2}-\d{2}$/);
      for (const r of g.howToPlay) for (const c of g.controls) expect(r[c], `${g.id} ${r.action} ${c}`).toBeTruthy();
    }
  });

  it("opens Gracia, and can resume a world", () => {
    const g = gameById("gracia")!;
    expect(g.title).toBe("Gracia");
    // In development the game runs on its own server; built, it sits next to the launcher.
    expect(playUrl(g, "?world=abc")).toBe(`${import.meta.env.DEV ? g.devUrl : g.path}?world=abc`);
  });
});

describe("short play time", () => {
  it("formats minutes and hours", () => {
    expect(shortTime(0)).toBe("0m");
    expect(shortTime(45 * 60)).toBe("45m");
    expect(shortTime(3 * 3600)).toBe("3h");
    expect(shortTime(3 * 3600 + 20 * 60)).toBe("3h 20m");
  });
});
