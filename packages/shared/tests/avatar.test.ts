import { describe, expect, it } from "vitest";
import { AVATARS, AVATAR_PACKS, avatarPic } from "../src/avatar";

describe("avatars", () => {
  it("are thirty pictures in three packs of ten, each with a name, a file and a number in order", () => {
    expect(AVATARS).toHaveLength(30);
    AVATARS.forEach((a, i) => {
      expect(a.id).toBe(i + 1);
      expect(a.name).toBeTruthy();
      expect(a.url).toBeTruthy();
    });
    expect(AVATAR_PACKS.map(p => p.avatars.length)).toEqual([10, 10, 10]);
    expect(new Set(AVATARS.map(a => a.name)).size).toBe(30);
  });

  it("credit every pack's illustrator and licence", () => {
    for (const p of AVATAR_PACKS) {
      expect(p.credit.by).toBeTruthy();
      expect(p.credit.license).toBeTruthy();
      expect(p.credit.url).toMatch(/^https:\/\//);
    }
  });

  it("keep the picture chosen", () => {
    expect(avatarPic({ pic: 7 })).toBe(7);
    expect(avatarPic({ pic: 30 })).toBe(30);
  });

  it("fall back to the first for nothing, or a number out of range", () => {
    expect(avatarPic(null)).toBe(1);
    expect(avatarPic({ pic: 0 })).toBe(1);
    expect(avatarPic({ pic: 31 })).toBe(1);
    expect(avatarPic({ pic: 2.5 })).toBe(1);
  });

  it("give a look from before pictures one picture, always the same", () => {
    const old = { skin: 3, hair: 2, outfit: 5, accent: 1 };
    const pic = avatarPic(old);
    expect(pic).toBeGreaterThanOrEqual(1);
    expect(pic).toBeLessThanOrEqual(10);
    expect(avatarPic({ ...old })).toBe(pic);
  });
});
