import { existsSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { BADGES } from "@joanagame/shared/badges";

const dir = join(__dirname, "../public/badges");

describe("badge pictures", () => {
  it("has a full and a small picture of every badge", () => {
    const missing = BADGES.flatMap(b => [`${b.id}.webp`, `sm/${b.id}.webp`]).filter(f => !existsSync(join(dir, f)));
    expect(missing).toEqual([]);
  });
});
