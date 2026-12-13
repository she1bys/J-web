import { describe, expect, it } from "vitest";
import { AVATARS, AVATAR_GROUPS, AVATAR_PACKS, avatarPic } from "../src/avatar";

describe("avatars", () => {
  it("are hundreds of pictures in packs, each with its own name, a file and a number in order", () => {
    expect(AVATARS.length).toBeGreaterThanOrEqual(480);
    AVATARS.forEach((a, i) => {
      expect(a.id).toBe(i + 1);
      expect(a.name).toBeTruthy();
      expect(a.url).toMatch(new RegExp(`avatar-${String(a.id).padStart(2, "0")}\\.svg$`));
    });
    expect(AVATAR_PACKS.length).toBeGreaterThanOrEqual(30);
    expect(AVATAR_PACKS.every(p => p.avatars.length >= 16)).toBe(true);
    expect(new Set(AVATARS.map(a => a.name)).size).toBe(AVATARS.length);
  });

  it("keep the first thirty where they were: Toon, Ink and Pop, ten each", () => {
    expect(AVATARS.slice(0, 30).map(a => a.pack)).toEqual([...Array(10).fill("Toon"), ...Array(10).fill("Ink"), ...Array(10).fill("Pop")]);
    expect(AVATARS[0]!.name).toBe("Max");
  });

  it("put every pack in a group, people first", () => {
    expect(AVATAR_GROUPS.map(g => g.name)).toEqual(["People", "Faces", "Robots & fun", "Patterns"]);
    expect(AVATAR_GROUPS.flatMap(g => g.packs)).toHaveLength(AVATAR_PACKS.length);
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
    expect(avatarPic({ pic: AVATARS.length })).toBe(AVATARS.length);
  });

  it("fall back to the first for nothing, or a number out of range", () => {
    expect(avatarPic(null)).toBe(1);
    expect(avatarPic({ pic: 0 })).toBe(1);
    expect(avatarPic({ pic: AVATARS.length + 1 })).toBe(1);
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
