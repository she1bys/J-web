import { beforeEach, describe, expect, it } from "vitest";

// a stand-in for the browser's localStorage
const mem = new Map<string, string>();
(globalThis as { localStorage?: unknown }).localStorage = {
  getItem: (k: string) => mem.get(k) ?? null,
  setItem: (k: string, v: string) => void mem.set(k, v),
  removeItem: (k: string) => void mem.delete(k),
};

const { START_MONEY, PAYOUT, balance, betChoices, earn, money, onWallet, spend } = await import("../src/app/wallet");

describe("wallet", () => {
  beforeEach(() => mem.clear());

  it("starts with $100", () => {
    expect(START_MONEY).toBe(100);
    expect(balance()).toBe(100);
  });

  it("takes a bet and pays double on a win", () => {
    expect(spend(25)).toBe(true);
    expect(balance()).toBe(75);
    earn(25 * PAYOUT);
    expect(balance()).toBe(125);
  });

  it("loses the bet on a loss", () => {
    spend(50);
    expect(balance()).toBe(50);
  });

  it("won't take more than you have", () => {
    expect(spend(101)).toBe(false);
    expect(balance()).toBe(100);
  });

  it("offers no bet plus only the bets you can afford", () => {
    expect(betChoices(100)).toEqual([0, 5, 10, 25, 50, 100]);
    expect(betChoices(3)).toEqual([0]);
  });

  it("repairs a broken wallet", () => {
    localStorage.setItem("joanagame.pocket-stars.wallet", JSON.stringify({ money: -5 }));
    expect(balance()).toBe(100);
  });

  it("tells listeners about changes", () => {
    const seen: number[] = [];
    const stop = onWallet(m => seen.push(m));
    spend(10);
    earn(20);
    stop();
    spend(5);
    expect(seen).toEqual([90, 110]);
  });

  it("writes money as dollars", () => {
    expect(money(1250)).toBe("$1,250");
  });
});
