import { PLATFORM, readJSON, writeJSON } from "@joanagame/shared";

/**
 * Your money in Pocket Stars. You put some of it on a game against the computer: it leaves the
 * wallet when the game starts, and a win pays back double. Kept on this device for now; it moves to
 * your account once accounts store game data.
 */

const KEY = `${PLATFORM.storagePrefix}.pocket-stars.wallet`;

/** What a new wallet holds. */
export const START_MONEY = 100;

/** The bets on offer (only those you can afford are shown). */
export const BETS = [5, 10, 25, 50, 100, 250, 500, 1000, 2500, 5000, 10000];

/** A win pays back this many times the bet. */
export const PAYOUT = 2;

interface Saved { money: number }

const listeners = new Set<(money: number) => void>();

export function balance(): number {
  const w = readJSON<Saved | null>(KEY, null);
  if (!w || typeof w.money !== "number" || !Number.isFinite(w.money) || w.money < 0) {
    writeJSON(KEY, { money: START_MONEY });
    return START_MONEY;
  }
  return Math.floor(w.money);
}

function set(money: number): void {
  writeJSON(KEY, { money });
  for (const fn of listeners) fn(money);
}

/** Take a bet out of the wallet; false (and nothing taken) if there isn't enough. */
export function spend(amount: number): boolean {
  const have = balance();
  if (amount <= 0) return true;
  if (amount > have) return false;
  set(have - amount);
  return true;
}

export function earn(amount: number): void {
  if (amount > 0) set(balance() + amount);
}

/** Hear about every change; returns a function that stops listening. */
export function onWallet(fn: (money: number) => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

/** "$1,250" */
export const money = (n: number): string => `$${Math.floor(n).toLocaleString("en-US")}`;

/** The bets you can make with what you have: no bet, then every amount up to your balance. */
export function betChoices(have: number): number[] {
  return [0, ...BETS.filter(b => b <= have)];
}

/** The money mark: a bold green dollar sign with a thick dark outline. */
export function moneyIcon(size = 20): string {
  const s = "M17.2 9.6C16.4 7.3 14.4 6 12 6c-3 0-5.2 1.6-5.2 4.1 0 2.6 2.4 3.4 5.2 4.1 2.9.7 5.3 1.6 5.3 4.4 0 2.6-2.3 4.4-5.3 4.4-2.6 0-4.7-1.3-5.5-3.6";
  const bar = "M12 2.6v3.6M12 22.9v4.5";
  const path = `<path d="${s}"/><path d="${bar}"/>`;
  return `<svg class="money-icon" width="${Math.round(size * 0.75)}" height="${size}" viewBox="0 0 24 30" fill="none" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">`
    + `<g stroke="#15171c" stroke-width="9.5">${path}</g>`
    + `<g stroke="#3fdd8a" stroke-width="5">${path}</g>`
    + `<g stroke="#8ff0bb" stroke-width="1.4" transform="translate(-0.9 -0.9)" opacity="0.55">${path}</g>`
    + `</svg>`;
}
