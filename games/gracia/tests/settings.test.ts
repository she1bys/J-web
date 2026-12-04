import { beforeEach, describe, expect, it } from "vitest";
import { DEFAULT_SETTINGS, loadSettings, saveSettings } from "../src/config/settings";
import { HAIR, SKIN, lookColors, lookPreviewSvg } from "../src/config/character";

/** A tiny in-memory localStorage for node. */
beforeEach(() => {
  const store = new Map<string, string>();
  (globalThis as { localStorage?: unknown }).localStorage = {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => void store.set(k, v),
    removeItem: (k: string) => void store.delete(k),
  };
});

describe("settings", () => {
  it("starts with retro pixels off", () => {
    expect(DEFAULT_SETTINGS.retro).toBe(false);
    expect(loadSettings().retro).toBe(false);
  });

  it("switches retro off once for players who saved it before", () => {
    localStorage.setItem("joana.settings", JSON.stringify({ retro: true, look: 7 }));
    const s = loadSettings();
    expect(s.retro).toBe(false);
    expect(s.look).toBe(7);
  });

  it("respects turning it back on afterwards", () => {
    saveSettings({ ...DEFAULT_SETTINGS, retro: true });
    expect(loadSettings().retro).toBe(true);
  });

  it("remembers the character's look, and old saves get the default", () => {
    expect(loadSettings().appearance).toEqual(DEFAULT_SETTINGS.appearance);
    saveSettings({ ...DEFAULT_SETTINGS, appearance: { skin: 2, hair: 4, outfit: 1, accent: 3 } });
    expect(loadSettings().appearance).toEqual({ skin: 2, hair: 4, outfit: 1, accent: 3 });
    expect(DEFAULT_SETTINGS.appearance.skin).toBe(0); // the default wasn't changed by loading
  });

  it("looks wrap around their colour lists", () => {
    const c = lookColors({ skin: SKIN.length + 1, hair: -1, outfit: 0, accent: 0 });
    expect(c.skin).toBe(SKIN[1].color);
    expect(c.hair).toBe(HAIR[HAIR.length - 1].color);
    expect(lookPreviewSvg({ skin: 0, hair: 0, outfit: 0, accent: 0 })).toContain("<svg");
  });
});
