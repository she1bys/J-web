import { describe, expect, it } from "vitest";
import { ONLINE_MS, inviteBody, inviteGame, inviteJoin, isOnline, sortFriends, type Friend } from "../src/social";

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
    const id = "0b5c8a5e-3f1d-4c7a-9e2b-1a2b3c4d5e6f";
    expect(inviteGame(inviteBody("chess", id))).toBe("chess");
    expect(inviteJoin(inviteBody("chess", id))).toBe(id);
    expect(inviteJoin(inviteBody("chess"))).toBeNull();
    expect(inviteGame("{{play:chess:bad id}}")).toBeNull();
    expect(inviteGame("hi {{play:chess}}")).toBeNull();
    expect(inviteGame("{{play:../x}}")).toBeNull();
    expect(inviteGame("hello")).toBeNull();
  });
});

describe("forum shares", () => {
  it("carries the thread and its title through a chat message", async () => {
    const { forumShare, forumShareBody } = await import("../src/social");
    const body = forumShareBody(42, "How do you beat {Orion} in the Cup? 100% sure");
    expect(body).not.toMatch(/\s/);
    expect(forumShare(body)).toEqual({ thread: 42, title: "How do you beat {Orion} in the Cup? 100% sure" });
    expect(forumShare("{{forum:7:%E0%A4%A}}")).toEqual({ thread: 7, title: "A forum thread" });
    expect(forumShare("look at {{forum:7:x}}")).toBeNull();
    expect(forumShare("{{play:chess}}")).toBeNull();
  });
});
