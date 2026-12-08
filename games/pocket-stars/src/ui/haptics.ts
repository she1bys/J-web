/**
 * A buzz in the hand on phones that can (navigator.vibrate): the strike, a ball dropping, a foul,
 * a win. Off where the browser has no vibration, or the player turned it off.
 */
let on = true;

export const canBuzz = (): boolean => typeof navigator !== "undefined" && typeof navigator.vibrate === "function";

export function setHaptics(enabled: boolean): void {
  on = enabled;
}

function buzz(pattern: number | number[]): void {
  if (!on || !canBuzz()) return;
  try { navigator.vibrate(pattern); } catch { /* not allowed yet (no tap so far): no matter */ }
}

/** The tip meets the ball: harder shots, a firmer tap. */
export const buzzStrike = (power: number): void => buzz(Math.round(6 + 18 * Math.max(0, Math.min(1, power))));
/** A ball drops. */
export const buzzPot = (): void => buzz(22);
/** A foul: two short knocks. */
export const buzzFoul = (): void => buzz([35, 70, 35]);
/** The game is won. */
export const buzzWin = (): void => buzz([40, 60, 40, 60, 120]);
