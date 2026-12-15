import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { BADGES, BADGE_GROUPS, badgeInfo, topBadge, type PlayerBadge } from "../src/badges";

describe("badges", () => {
  it("are ranked in order, with unique ids the database accepts", () => {
    expect(BADGES.map(b => b.rank)).toEqual(BADGES.map((_, i) => i + 1));
    expect(new Set(BADGES.map(b => b.id)).size).toBe(BADGES.length);
    for (const b of BADGES) expect(b.id).toMatch(/^[a-z0-9]{2,8}$/);
    for (const g of BADGE_GROUPS) expect(BADGES.some(b => b.group === g.id)).toBe(true);
  });

  it("match the list give_badge checks in 0011_badges.sql", () => {
    const sql = readFileSync(new URL("../../../supabase/migrations/0011_badges.sql", import.meta.url), "utf8");
    const list = /p_badge not in \(([^)]*)\)/.exec(sql)?.[1] ?? "";
    const ids = [...list.matchAll(/'([a-z0-9]+)'/g)].map(m => m[1]);
    expect(ids).toEqual(BADGES.map(b => b.id));
  });

  it("show the senior one beside a name", () => {
    const held = (id: string, n: number): PlayerBadge => ({ id: n, badge: badgeInfo(id)!, note: "", givenBy: null, givenAt: "" });
    expect(topBadge([])).toBeNull();
    expect(topBadge(undefined)).toBeNull();
    expect(topBadge([held("sgt", 1), held("2lt", 2), held("csm", 3)])?.badge.id).toBe("2lt");
    expect(badgeInfo("nope")).toBeUndefined();
  });
});
