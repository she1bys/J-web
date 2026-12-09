/**
 * Recent form: your last games against the computer, newest last, for the chart in Your stats.
 * Each keeps whether you won, who against, which game, and how you potted. Kept on this device.
 */
import { PLATFORM, readJSON, writeJSON } from "@joanagame/shared";
import type { Level } from "../core/ai";
import type { Rack } from "./store";

const key = `${PLATFORM.storagePrefix}.pocket-stars.form`;
export const FORM_KEEP = 20;

export interface FormGame {
  at: number;
  won: boolean;
  level: Level;
  game: Rack;
  /** Your shots, the ones that potted a ball, and the balls you potted. */
  shots: number;
  scoring: number;
  potted: number;
}

const LEVELS: Level[] = ["easy", "normal", "wild", "hard", "expert"];
const count = (v: unknown): v is number => typeof v === "number" && Number.isInteger(v) && v >= 0;

function valid(g: unknown): g is FormGame {
  const f = g as FormGame;
  return !!f && typeof f === "object" && typeof f.at === "number" && typeof f.won === "boolean" &&
    LEVELS.includes(f.level) && (f.game === "eight" || f.game === "nine" || f.game === "ten" || f.game === "straight") &&
    count(f.shots) && count(f.scoring) && count(f.potted) && f.scoring <= f.shots;
}

/** The games kept, oldest first. */
export function loadForm(): FormGame[] {
  const list = readJSON<unknown[]>(key, []);
  return Array.isArray(list) ? list.filter(valid).slice(-FORM_KEEP) : [];
}

/** Keep a finished game; the oldest drops off past FORM_KEEP. */
export function addForm(g: FormGame, list = loadForm()): FormGame[] {
  const next = [...list, g].slice(-FORM_KEEP);
  writeJSON(key, next);
  return next;
}

/** Shots that potted a ball, in per cent, over some games (null with no shots). */
export function rateOf(games: FormGame[]): number | null {
  const shots = games.reduce((a, g) => a + g.shots, 0);
  return shots ? Math.round((games.reduce((a, g) => a + g.scoring, 0) / shots) * 100) : null;
}

/** "W W L W L": the last few results, newest last. */
export const streakText = (games: FormGame[], n = 5): string =>
  games.slice(-n).map(g => (g.won ? "W" : "L")).join(" ");
