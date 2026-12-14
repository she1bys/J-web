import { describe, expect, it } from "vitest";
import { appCanNotify, notificationText } from "../src/desktopNotify";

describe("the desktop app's notifications", () => {
  it("say what a message is, in one line", () => {
    expect(notificationText("gg, rematch?")).toBe("gg, rematch?");
    expect(notificationText("line one\n\n  line two")).toBe("line one line two");
    expect(notificationText("x".repeat(300))).toHaveLength(140);
    expect(notificationText("x".repeat(300)).endsWith("…")).toBe(true);
  });

  it("turn invites into words", () => {
    expect(notificationText("{{party:123e4567-e89b-12d3-a456-426614174000}}")).toBe("Invited you to their party");
    expect(notificationText("{{play:pocket-stars}}")).toBe("Invited you to play Pocket Stars");
    expect(notificationText("{{play:chess}}", id => (id === "chess" ? "Midnight Chess" : undefined))).toBe("Invited you to play Midnight Chess");
  });

  it("are off outside the app", () => {
    expect(appCanNotify()).toBe(false);
  });
});

describe("Discord's status from the desktop app", () => {
  const o = { origin: "https://www.tuckzed.com", since: 1_700_000_000_500, partySize: 0 };

  it("shows the game, its picture, since when, and a link to play it", async () => {
    const { presenceFor } = await import("../src/desktopPresence");
    expect(presenceFor({ id: "kickoff", title: "KICKOFF" }, o)).toEqual({
      details: "KICKOFF", state: "Playing on tuckzed",
      image: "https://www.tuckzed.com/presence/kickoff.jpg", image_text: "KICKOFF",
      start: 1_700_000_000, party: undefined, link: "https://www.tuckzed.com/game/kickoff",
    });
  });

  it("shows the party, and the dashboard between games", async () => {
    const { presenceFor } = await import("../src/desktopPresence");
    const p = presenceFor(null, { ...o, partySize: 2 });
    expect(p.details).toBe("Browsing games");
    expect(p.state).toBe("In a party");
    expect(p.party).toEqual([2, 6]);
    expect(p.image).toBe("https://www.tuckzed.com/presence/tuckzed.jpg");
  });
});
