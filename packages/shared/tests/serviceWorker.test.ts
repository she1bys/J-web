import { describe, expect, it } from "vitest";
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { serviceWorker, swSource } from "../vite/serviceWorker";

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

  it("keeps skipped folders out of what it downloads ahead (the Windows installer, other apps)", () => {
    const pub = mkdtempSync(join(tmpdir(), "sw-"));
    mkdirSync(join(pub, "download"));
    mkdirSync(join(pub, "icons"));
    writeFileSync(join(pub, "download", "setup.exe"), "x");
    writeFileSync(join(pub, "icons", "icon.png"), "x");
    let out = "";
    const plugin = serviceWorker({ cachePrefix: "t", label: "t", publicDir: pub, skip: ["games/", "download/"] });
    const emit = { emitFile: (f: { source: string }) => { out = f.source; } };
    (plugin.generateBundle as unknown as (this: typeof emit, o: unknown, b: Record<string, unknown>) => void)
      .call(emit, {}, { "assets/main.js": {}, "games/x/index.html": {} });
    expect(out).toContain('"./icons/icon.png"');
    expect(out).toContain('"./assets/main.js"');
    expect(out).not.toContain("setup.exe");
    expect(out).not.toContain('"./games/x/index.html"');
  });
});
