import { describe, expect, it } from "vitest";
import { swSource } from "../vite/serviceWorker";

describe("service worker source", () => {
  const src = swSource("test", "a test app", "abc123", ["./", "./assets/main.js"], ["games/"]);

  it("is valid JavaScript (a syntax error stops it from ever registering)", () => {
    expect(() => new Function(src)).not.toThrow();
  });

  it("knows an avatar picture when it sees one", () => {
    const line = src.split("\n").find(l => l.includes("const avatar ="))!;
    const re = new Function(`return ${line.slice(line.indexOf("/"), line.indexOf(".test("))};`)() as RegExp;
    expect(re.test("/avatars/avatar-12.webp")).toBe(true);
    expect(re.test("/assets/main.js")).toBe(false);
  });

  it("names its cache, its files and the folders it leaves alone", () => {
    expect(src).toContain('const CACHE = "test-abc123"');
    expect(src).toContain('"./assets/main.js"');
    expect(src).toContain('const SKIP = ["games/"]');
  });
});
