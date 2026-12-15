import { account, supabase } from "./account";
import { PLATFORM } from "./config";
import { readJSON, writeJSON } from "./storage";

/** Something you played recently, shown under "Continue playing" in the launcher. */
export interface Activity {
  game: string;
  /** e.g. the world's name */
  title: string;
  /** e.g. "Meadow · Survival" */
  detail: string;
  /** Opens straight back into it (relative to the game's folder), e.g. "?world=abc" */
  resume?: string;
  at: number;
}

/** Play time per game. */
export interface GameStats {
  game: string;
  play_seconds: number;
  sessions: number;
  last_played: string | null;
}

const ACTIVITY_KEY = `${PLATFORM.storagePrefix}.activity`;
const STATS_KEY = `${PLATFORM.storagePrefix}.stats`;
const MAX_ACTIVITY = 12;

/** Note what was just played (most recent first, one entry per thing). */
export function recordActivity(a: Omit<Activity, "at">, at = Date.now()): void {
  const list = recentActivity().filter(x => !(x.game === a.game && x.resume === a.resume && x.title === a.title));
  writeJSON(ACTIVITY_KEY, [{ ...a, at }, ...list].slice(0, MAX_ACTIVITY));
}

export function recentActivity(): Activity[] {
  const list = readJSON<Activity[]>(ACTIVITY_KEY, []);
  return Array.isArray(list) ? list.filter(a => a && typeof a.game === "string" && typeof a.at === "number") : [];
}

export function forgetActivity(game: string, resume?: string): void {
  writeJSON(ACTIVITY_KEY, recentActivity().filter(a => !(a.game === game && (resume === undefined || a.resume === resume))));
}

/** Play time on this device (kept for guests, and shown until the account's arrives). */
export function localStats(): Record<string, GameStats> {
  return readJSON<Record<string, GameStats>>(STATS_KEY, {});
}

/**
 * Add play time for a game: always on this device, and to the account when signed in.
 * `newSession` counts a new play session.
 */
export async function addPlayTime(game: string, seconds: number, newSession = false): Promise<void> {
  const s = Math.max(0, Math.round(seconds));
  if (!s && !newSession) return;
  const all = localStats();
  const cur = all[game] ?? { game, play_seconds: 0, sessions: 0, last_played: null };
  all[game] = { ...cur, play_seconds: cur.play_seconds + s, sessions: cur.sessions + (newSession ? 1 : 0), last_played: new Date().toISOString() };
  writeJSON(STATS_KEY, all);
  if (account.state.status !== "signed-in") return;
  const sb = await supabase();
  await sb?.rpc("add_play_time", { p_game: game, p_seconds: s, p_new_session: newSession }).then(() => {}, () => {});
}

/** The signed-in player's play time for every game (falls back to this device's). */
export async function accountStats(): Promise<Record<string, GameStats>> {
  const sb = await supabase();
  if (!sb || account.state.status !== "signed-in") return withActivity(localStats());
  const { data, error } = await sb.from("game_stats").select("game, play_seconds, sessions, last_played");
  if (error || !data) return withActivity(localStats());
  return withActivity(Object.fromEntries(data.map(r => [r.game, { ...(r as GameStats) }])), localStats());
}

/**
 * The account's numbers, made to agree with this device: a game played here but not counted yet
 * (offline, or before signing in) keeps the higher time, and a game in the recent list always has
 * a last-played time and at least one session.
 */
export function withActivity(stats: Record<string, GameStats>, local: Record<string, GameStats> = {}, recent: Activity[] = recentActivity()): Record<string, GameStats> {
  const out: Record<string, GameStats> = {};
  for (const [g, s] of Object.entries(stats)) out[g] = { ...s };
  const later = (a: string | null, b: string | null) => (!a ? b : !b ? a : Date.parse(a) >= Date.parse(b) ? a : b);
  for (const [g, l] of Object.entries(local)) {
    const c = out[g];
    out[g] = c
      ? { game: g, play_seconds: Math.max(c.play_seconds, l.play_seconds), sessions: Math.max(c.sessions, l.sessions), last_played: later(c.last_played, l.last_played) }
      : { ...l };
  }
  for (const a of recent) {
    const at = new Date(a.at).toISOString();
    const c = out[a.game] ?? (out[a.game] = { game: a.game, play_seconds: 0, sessions: 0, last_played: null });
    c.sessions = Math.max(1, c.sessions);
    c.last_played = later(c.last_played, at);
  }
  return out;
}

/** "3 h 20 min", "45 min", "under a minute". `played`: it has been played, even if no time is counted yet. */
export function formatPlayTime(seconds: number, played = false): string {
  const m = Math.floor(seconds / 60);
  if (m < 1) return seconds > 0 || played ? "under a minute" : "not played yet";
  const h = Math.floor(m / 60);
  if (!h) return `${m} min`;
  return m % 60 ? `${h} h ${m % 60} min` : `${h} h`;
}

/** "just now", "5 minutes ago", "yesterday", "3 days ago", or a date. */
export function timeAgo(at: number, now = Date.now()): string {
  const s = Math.max(0, (now - at) / 1000);
  if (s < 60) return "just now";
  const m = Math.floor(s / 60);
  if (m < 60) return `${m} minute${m === 1 ? "" : "s"} ago`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h} hour${h === 1 ? "" : "s"} ago`;
  const d = Math.floor(h / 24);
  if (d === 1) return "yesterday";
  if (d < 30) return `${d} days ago`;
  return new Date(at).toLocaleDateString(undefined, { year: "numeric", month: "short", day: "numeric" });
}
