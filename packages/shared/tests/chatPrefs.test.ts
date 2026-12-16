import { beforeEach, describe, expect, it } from "vitest";
import { CHAT_PREFS_KEY, chatPrefs, clearChat, clearedAt, hiddenMessages, hideMessage, isMuted, pinnedMessage, setMuted, setPinned } from "../src/chatPrefs";

beforeEach(() => {
  const store = new Map<string, string>();
  (globalThis as { localStorage?: unknown }).localStorage = {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => void store.set(k, v),
    removeItem: (k: string) => void store.delete(k),
  };
});

describe("your chat choices", () => {
  it("mutes and unmutes a friend", () => {
    expect(isMuted("a")).toBe(false);
    setMuted("a", true);
    setMuted("a", true);
    expect(chatPrefs().muted).toEqual(["a"]);
    setMuted("a", false);
    expect(isMuted("a")).toBe(false);
  });

  it("pins one message a chat, and clearing the chat takes the pin away", () => {
    setPinned("a", 12);
    setPinned("b", 30);
    expect(pinnedMessage("a")).toBe(12);
    clearChat("a");
    expect(pinnedMessage("a")).toBeNull();
    expect(pinnedMessage("b")).toBe(30);
    expect(Date.parse(clearedAt("a")!)).toBeGreaterThan(0);
    expect(clearedAt("b")).toBeNull();
  });

  it("remembers messages removed for you, the latest 2000", () => {
    hideMessage(5);
    hideMessage(5);
    expect([...hiddenMessages()]).toEqual([5]);
    for (let i = 0; i < 2100; i++) hideMessage(1000 + i);
    const h = hiddenMessages();
    expect(h.size).toBe(2000);
    expect(h.has(5)).toBe(false);
    expect(h.has(3099)).toBe(true);
  });

  it("reads anything odd as nothing chosen", () => {
    localStorage.setItem(CHAT_PREFS_KEY, JSON.stringify({ muted: "x", hidden: [1, "2"], pinned: null }));
    expect(chatPrefs()).toEqual({ muted: [], cleared: {}, hidden: [1], pinned: {}, favourites: [], typingOff: false });
  });
});
