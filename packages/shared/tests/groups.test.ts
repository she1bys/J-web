import { beforeEach, describe, expect, it } from "vitest";
import { groupEvent, groupEventPeople, isAdmin } from "../src/groups";
import { typingShared, typingText } from "../src/typing";
import { setTypingShared } from "../src/chatPrefs";

beforeEach(() => {
  const store = new Map<string, string>();
  (globalThis as { localStorage?: unknown }).localStorage = {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => void store.set(k, v),
    removeItem: (k: string) => void store.delete(k),
  };
});

const ME = "11111111-1111-1111-1111-111111111111";
const RUBY = "22222222-2222-2222-2222-222222222222";
const LEO = "33333333-3333-3333-3333-333333333333";
const names: Record<string, string> = { [RUBY]: "Ruby", [LEO]: "Leo" };
const name = (id: string, start: boolean) => (id === ME ? (start ? "You" : "you") : names[id] ?? "Someone");

describe("lines about what happened in a group", () => {
  it("says who did what to whom", () => {
    expect(groupEvent("created:Squad", RUBY, name)).toBe('Ruby made the group "Squad"');
    expect(groupEvent(`invited:${LEO}`, RUBY, name)).toBe("Ruby invited Leo");
    expect(groupEvent(`invited:${ME}`, RUBY, name)).toBe("Ruby invited you");
    expect(groupEvent("joined", LEO, name)).toBe("Leo joined");
    expect(groupEvent(`removed:${LEO}`, ME, name)).toBe("You removed Leo");
    expect(groupEvent("renamed:Late: night", RUBY, name)).toBe('Ruby renamed the group "Late: night"');
    expect(groupEvent("pic", RUBY, name)).toBe("Ruby changed the group's picture");
    expect(groupEvent(`admin:${ME}`, RUBY, name)).toBe("Ruby made you an admin");
    expect(groupEvent(`unadmin:${RUBY}`, RUBY, name)).toBe("Ruby stepped down as an admin");
    expect(groupEvent(`unadmin:${LEO}`, RUBY, name)).toBe("Ruby removed Leo as an admin");
    expect(groupEvent(`owner:${ME}`, ME, name)).toBe("You are the group's owner now");
    expect(groupEvent(`owner:${LEO}`, LEO, name)).toBe("Leo is the group's owner now");
    expect(groupEvent("something-new", RUBY, name)).toBe("Something changed in the group");
  });

  it("knows who a line is about", () => {
    expect(groupEventPeople({ sender: RUBY, body: `removed:${LEO}` })).toEqual([RUBY, LEO]);
    expect(groupEventPeople({ sender: RUBY, body: "renamed:Squad" })).toEqual([RUBY]);
    expect(groupEventPeople({ sender: "", body: "left" })).toEqual([]);
  });

  it("knows who's an admin", () => {
    expect(isAdmin("owner")).toBe(true);
    expect(isAdmin("admin")).toBe(true);
    expect(isAdmin("member")).toBe(false);
    expect(isAdmin(null)).toBe(false);
  });
});

describe("is typing", () => {
  it("names who's typing", () => {
    expect(typingText([])).toBe("");
    expect(typingText(["Ruby"])).toBe("Ruby is typing");
    expect(typingText(["Ruby", "Leo"])).toBe("Ruby and Leo are typing");
    expect(typingText(["Ruby", "Leo", "Ana"])).toBe("Ruby and 2 others are typing");
  });

  it("shares that you're typing unless you turn it off", () => {
    expect(typingShared()).toBe(true);
    setTypingShared(false);
    expect(typingShared()).toBe(false);
    setTypingShared(true);
    expect(typingShared()).toBe(true);
  });
});
