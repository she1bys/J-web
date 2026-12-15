import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { BADGES, BADGE_GROUPS, badgeInfo, badgeOrder, topBadge, topHonor, type PlayerBadge } from "../src/badges";

describe("badges", () => {
  it("are ranked in order, with unique ids the database accepts", () => {
    expect(BADGES.map(b => b.rank)).toEqual(BADGES.map((_, i) => i + 1));
    expect(new Set(BADGES.map(b => b.id)).size).toBe(BADGES.length);
    for (const b of BADGES) expect(b.id).toMatch(/^[a-z0-9]{2,8}$/);
    for (const g of BADGE_GROUPS) expect(BADGES.some(b => b.group === g.id)).toBe(true);
  });

  it("have ids give_badge in 0011_badges.sql accepts, and the SQL's note lists them all", () => {
    const sql = readFileSync(new URL("../../../supabase/migrations/0011_badges.sql", import.meta.url), "utf8");
    const pattern = /p_badge !~ '([^']+)'/.exec(sql)?.[1];
    expect(pattern).toBeTruthy();
    for (const b of BADGES) expect(b.id).toMatch(new RegExp(pattern!));
    const listed = [...sql.matchAll(/^--\s+(?:enlisted|warrant|officers|generals|honors)\s+(.+)$/gm)].flatMap(m => m[1]!.trim().split(/\s+/));
    expect(listed.sort()).toEqual(BADGES.map(b => b.id).sort());
  });

  it("say what each honor is for", () => {
    for (const b of BADGES) expect(!!b.about).toBe(b.group === "honor");
    for (const id of ["founder", "og", "contrib"]) expect(badgeInfo(id)?.group).toBe("honor");
  });

  it("show the senior one beside a name", () => {
    const held = (id: string, n: number): PlayerBadge => ({ id: n, badge: badgeInfo(id)!, note: "", givenBy: null, givenAt: "", place: null });
    expect(topBadge([])).toBeNull();
    expect(topBadge(undefined)).toBeNull();
    expect(topBadge([held("sgt", 1), held("2lt", 2), held("csm", 3)])?.badge.id).toBe("2lt");
    expect(topBadge([held("founder", 1), held("cw2", 2), held("sma", 3)])?.badge.id).toBe("cw2");
    expect(topHonor([held("founder", 1), held("og", 2), held("gen", 3)])?.badge.id).toBe("founder");
    expect(topHonor([held("gen", 3)])).toBeNull();
    expect(badgeInfo("nope")).toBeUndefined();
  });

  it("show a player's badges in their order, then the rest senior first", () => {
    const held = (id: string, place: number | null) => ({ badge: badgeInfo(id)!, place });
    const ids = (list: { badge: { id: string } }[]) => list.map(x => x.badge.id);
    expect(ids([held("sgt", null), held("founder", null), held("2lt", null)].sort(badgeOrder))).toEqual(["founder", "2lt", "sgt"]);
    expect(ids([held("sgt", 1), held("founder", 2), held("gen", null), held("2lt", 0)].sort(badgeOrder))).toEqual(["2lt", "sgt", "founder", "gen"]);
  });
});
