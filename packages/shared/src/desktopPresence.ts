import { party, PARTY_MAX } from "./party";

/**
 * In tuckzed for Windows and Mac: what you're playing, in your Discord status ("Playing tuckzed:
 * KICKOFF, in a party (2 of 6), for 12 minutes", with the game's picture and a Play on tuckzed
 * button). The app talks to Discord (desktop/src-tauri/src/main.rs); this page says what to show,
 * from `startPresence` (social.ts) on the launcher and in every game. Nothing at all in a browser,
 * and nothing once it's turned off in Settings (`setDiscordStatus`).
 */

interface TauriBridge {
  invoke: (cmd: string, args?: Record<string, unknown>) => Promise<unknown>;
}
const tauri = (): TauriBridge | undefined => (globalThis as { __TAURI_INTERNALS__?: TauriBridge }).__TAURI_INTERNALS__;

/** The app can show it in Discord (from 1.3.0, once it has a Discord application). */
export const appCanDiscord = (): boolean =>
  typeof window !== "undefined" && !!(globalThis as { __TUCKZED_APP__?: { can?: readonly string[] } }).__TUCKZED_APP__?.can?.includes("discord") && !!tauri();

const KEY = "jg.discord";
/** Whether it's shown (on unless turned off). */
export function discordStatus(): boolean {
  try { return localStorage.getItem(KEY) !== "off"; } catch { return true; }
}
export function setDiscordStatus(on: boolean): void {
  try { localStorage.setItem(KEY, on ? "on" : "off"); } catch { /* private mode */ }
  send();
}

export interface DiscordPresence {
  details: string;
  state?: string;
  image?: string;
  image_text?: string;
  /** when you started, in seconds */
  start?: number;
  /** [in the party, at most] */
  party?: [number, number];
  link?: string;
}

/** What to show, for a game (its id and name) or the launcher (null). */
export function presenceFor(game: { id: string; title: string } | null, o: { origin: string; since: number; partySize: number }): DiscordPresence {
  return {
    details: game ? game.title : "Browsing games",
    state: o.partySize > 0 ? "In a party" : game ? "Playing on tuckzed" : "On the dashboard",
    image: `${o.origin}/presence/${game?.id ?? "tuckzed"}.jpg`,
    image_text: game ? game.title : "tuckzed.",
    start: Math.floor(o.since / 1000),
    party: o.partySize > 0 ? [o.partySize, PARTY_MAX] : undefined,
    link: game ? `${o.origin}/game/${game.id}` : `${o.origin}/`,
  };
}

let game: { id: string; title: string } | null = null;
let since = Date.now();
let listening = false;
let last = "";

function send(): void {
  const s = party.state;
  const partySize = s.status === "in" || s.status === "elsewhere" ? Math.max(1, s.members.length) : 0;
  const p = discordStatus() ? presenceFor(game, { origin: location.origin, since, partySize }) : null;
  const key = JSON.stringify(p);
  if (key === last) return;
  last = key;
  void tauri()!.invoke("discord_presence", { presence: p }).catch(() => {});
}

/** You're now in this game (its id), or on the launcher (null). */
export function showInDiscord(playing: string | null): void {
  if (!appCanDiscord()) return;
  // (a game's name is its page's title: "Midnight Chess"; KICKOFF's is in capitals)
  const title = playing ? document.title.split(/\s[·|–-]\s/)[0]!.trim() || playing : "";
  if (playing !== game?.id) since = Date.now();
  game = playing ? { id: playing, title } : null;
  if (!listening) {
    listening = true;
    party.subscribe(() => send());
  }
  send();
}
