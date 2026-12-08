import { describe, expect, it } from "vitest";
import { AVATARS, avatarPic } from "../src/avatar";

describe("avatars", () => {
  it("are ten pictures, each with a name and a file", () => {
    expect(AVATARS).toHaveLength(10);
    for (const a of AVATARS) {
      expect(a.name).toBeTruthy();
      expect(a.url).toBeTruthy();
    }
  });

  it("keep the picture chosen", () => {
    expect(avatarPic({ pic: 7 })).toBe(7);
  });

  it("fall back to the first for nothing, or a number out of range", () => {
    expect(avatarPic(null)).toBe(1);
    expect(avatarPic({ pic: 0 })).toBe(1);
    expect(avatarPic({ pic: 11 })).toBe(1);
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
