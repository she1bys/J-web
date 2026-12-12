import { describe, expect, it } from "vitest";
import { ONLINE_MS, inviteBody, inviteGame, isOnline, sortFriends, type Friend } from "../src/social";

const friend = (display_name: string, online: boolean): Friend => ({
  id: display_name, username: display_name.toLowerCase(), display_name, pic: 1,
  link: 1, status: "friend", since: "2026-01-01T00:00:00Z", lastSeen: null, playing: null, online,
});

describe("social", () => {
  it("counts someone as online for a little while after they were last seen", () => {
    const now = Date.parse("2026-12-12T12:00:00Z");
    expect(isOnline(null, now)).toBe(false);
    expect(isOnline(new Date(now - 30_000).toISOString(), now)).toBe(true);
    expect(isOnline(new Date(now - ONLINE_MS - 1000).toISOString(), now)).toBe(false);
  });

  it("lists online friends first, then by name", () => {
    const list = sortFriends([friend("zed", false), friend("Bob", true), friend("amy", false), friend("Ann", true)]);
    expect(list.map(f => f.display_name)).toEqual(["Ann", "Bob", "amy", "zed"]);
  });

  it("reads a game invite back, and only a whole invite", () => {
    expect(inviteGame(inviteBody("pocket-stars"))).toBe("pocket-stars");
    expect(inviteGame("hi {{play:chess}}")).toBeNull();
    expect(inviteGame("{{play:../x}}")).toBeNull();
    expect(inviteGame("hello")).toBeNull();
  });
});
