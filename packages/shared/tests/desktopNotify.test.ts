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
