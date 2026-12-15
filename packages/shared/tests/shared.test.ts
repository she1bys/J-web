import { beforeEach, describe, expect, it } from "vitest";
import { usernameProblem, passwordProblem, emailProblem, cleanDisplayName } from "../src/validation";
import { addPlayTime, formatPlayTime, localStats, recentActivity, recordActivity, forgetActivity, timeAgo, withActivity } from "../src/activity";
import { accountsEnabled } from "../src/config";
import { account } from "../src/account";

beforeEach(() => {
  const store = new Map<string, string>();
  (globalThis as { localStorage?: unknown }).localStorage = {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => void store.set(k, v),
    removeItem: (k: string) => void store.delete(k),
  };
});

describe("account details", () => {
  it("checks usernames, passwords and emails", () => {
    expect(usernameProblem("ab")).toMatch(/3/);
    expect(usernameProblem("ana_22")).toBeNull();
    expect(usernameProblem("ana jo")).toMatch(/Letters/);
    expect(passwordProblem("short1")).toMatch(/8/);
    expect(passwordProblem("onlyletters")).toMatch(/numbers/);
    expect(passwordProblem("letters123")).toBeNull();
    expect(emailProblem("a@b.co")).toBeNull();
    expect(emailProblem("nope")).not.toBeNull();
    expect(cleanDisplayName("  <Ana>\u0007 ")).toBe("Ana");
  });

  it("without a Supabase project, accounts are off and everyone is a guest", async () => {
    expect(accountsEnabled()).toBe(false);
    await account.init();
    expect(account.state.status).toBe("disabled");
    expect(account.displayName).toBe("Guest");
  });
});

describe("activity and play time", () => {
  it("keeps recent things newest first, without repeats", () => {
    recordActivity({ game: "gracia", title: "World 1", detail: "Meadow", resume: "?world=a" }, 1);
    recordActivity({ game: "gracia", title: "World 2", detail: "Desert", resume: "?world=b" }, 2);
    recordActivity({ game: "gracia", title: "World 1", detail: "Meadow", resume: "?world=a" }, 3);
    expect(recentActivity().map(a => a.title)).toEqual(["World 1", "World 2"]);
    forgetActivity("gracia", "?world=b");
    expect(recentActivity().length).toBe(1);
  });

  it("adds up play time on the device for guests", async () => {
    await addPlayTime("gracia", 90, true);
    await addPlayTime("gracia", 30);
    expect(localStats().gracia).toMatchObject({ play_seconds: 120, sessions: 1 });
  });

  it("makes the account's numbers agree with this device", () => {
    const cloud = { gracia: { game: "gracia", play_seconds: 60, sessions: 1, last_played: "2026-01-01T00:00:00.000Z" } };
    const local = { gracia: { game: "gracia", play_seconds: 300, sessions: 3, last_played: "2025-12-01T00:00:00.000Z" } };
    const at = Date.parse("2026-02-01T00:00:00.000Z");
    const out = withActivity(cloud, local, [{ game: "gracia", title: "W", detail: "", at }, { game: "chess", title: "Game", detail: "", at }]);
    expect(out.gracia).toEqual({ game: "gracia", play_seconds: 300, sessions: 3, last_played: "2026-02-01T00:00:00.000Z" });
    expect(out.chess).toMatchObject({ play_seconds: 0, sessions: 1, last_played: "2026-02-01T00:00:00.000Z" });
    expect(cloud.gracia.play_seconds).toBe(60);
  });

  it("formats times for people", () => {
    expect(formatPlayTime(0)).toBe("not played yet");
    expect(formatPlayTime(0, true)).toBe("under a minute");
    expect(formatPlayTime(30)).toBe("under a minute");
    expect(formatPlayTime(45 * 60)).toBe("45 min");
    expect(formatPlayTime(200 * 60)).toBe("3 h 20 min");
    expect(timeAgo(1000, 1000 + 5 * 60_000)).toBe("5 minutes ago");
    expect(timeAgo(0, 86_400_000 * 1.5)).toBe("yesterday");
  });
});
