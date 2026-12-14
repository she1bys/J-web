import { account, accountsEnabled, avatarPic, inviteBody, social, supabase, type Friend } from "@joanagame/shared";
import type { Color } from "../core/chess";

/**
 * Online chess against a friend (supabase/migrations/0009_chess_online.sql). A game is one row:
 * the two players, the moves so far and how it ended; the moves reach the other player live
 * (Realtime), with a look every so often as well in case a message is missed. A challenge goes to
 * the friend as a chat message they can join from (`{{play:chess:<game id>}}`).
 */

export type OnlineStatus = "invited" | "playing" | "over" | "declined";

export interface OnlineGame {
  id: string;
  white: string;
  black: string;
  created_by: string;
  moves: string[];
  status: OnlineStatus;
  result: "white" | "black" | "draw" | null;
  reason: string | null;
  draw_offer: string | null;
  rematch_of: string | null;
  updated_at: string;
}

export interface Opponent {
  id: string;
  name: string;
  username: string;
  pic: number;
}

const COLUMNS = "id, white, black, created_by, moves, status, result, reason, draw_offer, rematch_of, updated_at";

/** Whether online play can be offered at all here (accounts on), and whether you're signed in. */
export function onlineState(): "off" | "guest" | "ready" {
  if (!accountsEnabled()) return "off";
  return account.state.status === "signed-in" && account.state.userId ? "ready" : "guest";
}

export const me = (): string | null => account.state.userId;

/** Your colour in a game (0 if it isn't yours). */
export function sideOf(g: OnlineGame, user = me()): Color | 0 {
  return g.white === user ? 1 : g.black === user ? -1 : 0;
}

export const opponentId = (g: OnlineGame, user = me()): string => (g.white === user ? g.black : g.white);

/** Friends who can be challenged: online first, then by name. */
export function friends(): Friend[] {
  social.start({ poll: false });
  return social.state.friends.filter(f => f.status === "friend");
}

async function client() {
  const sb = await supabase();
  if (!sb) throw new Error("Online play isn't set up on this site");
  return sb;
}

/** A Postgres error, in words a player can act on. */
function words(e: { message?: string; code?: string } | null): Error {
  const m = e?.message ?? "";
  if (/chess_|schema cache|does not exist/.test(m) && !/Not your move|has ended|has gone/.test(m)) return new Error("Online chess isn't set up yet on this site");
  return new Error(m || "Couldn't reach the server");
}

/** Challenge a friend; returns the new game's id. The friend gets a chat message to join from. */
export async function challenge(friend: string, color: "white" | "black" | "random", rematch?: string): Promise<string> {
  const sb = await client();
  const { data, error } = await sb.rpc("chess_challenge", { p_friend: friend, p_color: color, p_rematch: rematch ?? null });
  if (error || typeof data !== "string") throw words(error);
  // (the message goes in its own time: the game is in their list of games either way)
  void social.send(friend, inviteBody("chess", data)).catch(() => undefined);
  return data;
}

export async function answer(id: string, accept: boolean): Promise<void> {
  const sb = await client();
  const { error } = await sb.rpc("chess_answer", { p_game: id, p_accept: accept });
  if (error) throw words(error);
}

export async function sendMove(id: string, ply: number, move: string): Promise<void> {
  const sb = await client();
  const { error } = await sb.rpc("chess_move", { p_game: id, p_ply: ply, p_move: move });
  if (error) throw words(error);
}

/** Resign, offer (or agree to) a draw, or say how the last move ended the game. */
export async function endGame(id: string, reason: string, result?: "white" | "black" | "draw"): Promise<void> {
  const sb = await client();
  const { error } = await sb.rpc("chess_end", { p_game: id, p_reason: reason, p_result: result ?? null });
  if (error) throw words(error);
}

export async function loadOnline(id: string): Promise<OnlineGame | null> {
  const sb = await client();
  const { data, error } = await sb.from("chess_games").select(COLUMNS).eq("id", id).maybeSingle();
  if (error) throw words(error);
  return (data as OnlineGame | null) ?? null;
}

/** Your games still going or waiting for an answer, newest first. */
export async function myOnlineGames(): Promise<OnlineGame[]> {
  const user = me();
  if (!user) return [];
  const sb = await client();
  const { data, error } = await sb.from("chess_games").select(COLUMNS)
    .or(`white.eq.${user},black.eq.${user}`).in("status", ["invited", "playing"])
    .order("updated_at", { ascending: false }).limit(20);
  if (error) throw words(error);
  return (data as OnlineGame[]) ?? [];
}

const people = new Map<string, Opponent>();
/** A player's name and picture (friends from Social, anyone else from their profile). */
export async function opponent(id: string): Promise<Opponent> {
  const f = social.state.friends.find(x => x.id === id);
  if (f) return { id, name: f.display_name, username: f.username, pic: f.pic };
  const known = people.get(id);
  if (known) return known;
  const sb = await client();
  const { data } = await sb.from("profiles").select("id, username, display_name, avatar").eq("id", id).maybeSingle();
  const r = data as { username: string; display_name: string | null; avatar: unknown } | null;
  const o = { id, name: r?.display_name || r?.username || "Your friend", username: r?.username ?? "", pic: avatarPic(r?.avatar) };
  people.set(id, o);
  return o;
}

/** Is a friend around right now (in the launcher or a game)? */
export function isAround(id: string): boolean | null {
  const f = social.state.friends.find(x => x.id === id);
  return f ? f.online : null;
}

/**
 * Follow one game: `change` is told each new state (live, and from a look every 15 seconds and
 * whenever the page comes back to the front). Returns a function that stops following.
 */
export function watch(id: string, change: (g: OnlineGame) => void): () => void {
  let stopped = false;
  let last = "";
  const tell = (g: OnlineGame | null) => {
    if (stopped || !g) return;
    const key = `${g.status}|${g.moves.length}|${g.draw_offer ?? ""}|${g.updated_at}`;
    if (key === last) return;
    last = key;
    change(g);
  };
  const look = () => void loadOnline(id).then(tell, () => undefined);
  let unsub: (() => void) | null = null;
  void supabase().then(sb => {
    if (!sb || stopped) return;
    const ch = sb.channel(`chess:${id}:${Date.now().toString(36)}`)
      .on("postgres_changes", { event: "UPDATE", schema: "public", table: "chess_games", filter: `id=eq.${id}` }, p => tell(p.new as OnlineGame))
      .subscribe(s => { if (s === "SUBSCRIBED") look(); });
    unsub = () => void sb.removeChannel(ch);
  });
  const timer = window.setInterval(() => { if (document.visibilityState === "visible") look(); }, 15_000);
  const vis = () => { if (document.visibilityState === "visible") look(); };
  document.addEventListener("visibilitychange", vis);
  look();
  return () => {
    stopped = true;
    window.clearInterval(timer);
    document.removeEventListener("visibilitychange", vis);
    unsub?.();
  };
}
