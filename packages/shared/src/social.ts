import type { RealtimeChannel, SupabaseClient } from "@supabase/supabase-js";
import { account, friendlyError, supabase } from "./account";
import { avatarPic } from "./avatar";

/** Another player, as friends and search results show them. */
export interface Player {
  id: string;
  username: string;
  display_name: string;
  /** avatar picture number */
  pic: number;
}

/** A friend (or a friend request), with whether they're around right now. */
export interface Friend extends Player {
  /** the friendship's id (for accepting or removing it) */
  link: number;
  status: "friend" | "incoming" | "outgoing";
  since: string;
  /** when they were last around (null: never, or not friends yet) */
  lastSeen: string | null;
  /** the game they're in (its id), or null in the launcher */
  playing: string | null;
  online: boolean;
}

export interface Message {
  id: number;
  sender: string;
  recipient: string;
  body: string;
  created_at: string;
  read_at: string | null;
}

export interface SocialState {
  /** "off": accounts aren't on, or you're a guest. "missing": the database isn't set up for it yet. */
  status: "off" | "loading" | "ready" | "missing" | "error";
  friends: Friend[];
  incoming: Friend[];
  outgoing: Friend[];
  /** unread messages per friend id */
  unread: Record<string, number>;
  error: string | null;
}

/** Longest chat message. */
export const MESSAGE_MAX = 1000;
/** Someone counts as online if they were around in the last this-many milliseconds. */
export const ONLINE_MS = 150_000;
const HEARTBEAT_MS = 60_000;

const PLAYER_COLUMNS = "id, username, display_name, avatar";

const missingTable = (e: { code?: string; message?: string } | null): boolean =>
  !!e && (e.code === "42P01" || e.code === "PGRST205" || e.code === "PGRST202" || /does not exist|could not find the (table|function)/i.test(e.message ?? ""));

const fail = (e: unknown): Error =>
  new Error(missingTable(e as { message?: string }) ? "Friends and chat aren't set up on this site yet" : friendlyError(e));

const toPlayer = (r: { id: string; username: string; display_name: string | null; avatar: unknown }): Player => ({
  id: r.id,
  username: r.username,
  display_name: r.display_name || r.username,
  pic: avatarPic(r.avatar),
});

/** A message that invites a friend to play a game: the whole message is `{{play:<game id>}}`. */
export const inviteBody = (game: string): string => `{{play:${game}}}`;
/** The game a message invites to play, or null for an ordinary message. */
export function inviteGame(body: string): string | null {
  return /^\{\{play:([a-z0-9-]{1,40})\}\}$/.exec(body.trim())?.[1] ?? null;
}

/** Whether a "last seen" time counts as online now. */
export const isOnline = (lastSeen: string | null, now = Date.now()): boolean =>
  !!lastSeen && now - Date.parse(lastSeen) < ONLINE_MS;

/** Friends first by online, then by name. */
export function sortFriends(list: Friend[]): Friend[] {
  return [...list].sort((a, b) => Number(b.online) - Number(a.online) || a.display_name.localeCompare(b.display_name, undefined, { sensitivity: "base" }));
}

/**
 * Friends, friend requests and chat for the signed-in player. Starts by itself when someone signs
 * in (call `social.start()` once); subscribe to hear about changes.
 */
class SocialStore {
  state: SocialState = { status: "off", friends: [], incoming: [], outgoing: [], unread: {}, error: null };
  private listeners = new Set<(s: SocialState) => void>();
  private messageListeners = new Set<(m: Message) => void>();
  private readListeners = new Set<(m: Message) => void>();
  private channel: RealtimeChannel | null = null;
  private me: string | null = null;
  private started = false;
  private refreshing: Promise<void> | null = null;

  /**
   * Follow the account: load friends when signed in, forget them when signed out. `poll`: look
   * again every minute for who's online (the launcher does; a game only needs new messages).
   */
  start(o: { poll?: boolean } = {}): void {
    if (this.started) return;
    this.started = true;
    void account.init();
    account.subscribe(s => {
      const id = s.status === "signed-in" ? s.userId : null;
      if (id === this.me) return;
      this.me = id;
      void this.stopLive();
      if (!id) {
        this.set({ status: "off", friends: [], incoming: [], outgoing: [], unread: {}, error: null });
        return;
      }
      this.set({ status: "loading", error: null });
      void this.refresh().then(() => this.live());
    });
    if (typeof document !== "undefined") {
      document.addEventListener("visibilitychange", () => {
        if (document.visibilityState === "visible" && this.me) void this.refresh();
      });
    }
    // Who's online changes without anyone telling us: look again every minute.
    if (typeof window !== "undefined" && o.poll !== false) {
      window.setInterval(() => {
        if (this.me && this.state.status === "ready" && document.visibilityState === "visible") void this.refresh();
      }, HEARTBEAT_MS);
    }
  }

  subscribe(fn: (s: SocialState) => void): () => void {
    this.listeners.add(fn);
    fn(this.state);
    return () => this.listeners.delete(fn);
  }

  /** Hear each new message, sent or received, as it arrives. */
  onMessage(fn: (m: Message) => void): () => void {
    this.messageListeners.add(fn);
    return () => this.messageListeners.delete(fn);
  }

  /** Hear when a friend has read a message you sent. */
  onRead(fn: (m: Message) => void): () => void {
    this.readListeners.add(fn);
    return () => this.readListeners.delete(fn);
  }

  /** All unread messages. */
  get unreadTotal(): number {
    return Object.values(this.state.unread).reduce((a, b) => a + b, 0);
  }

  private set(patch: Partial<SocialState>): void {
    this.state = { ...this.state, ...patch };
    for (const fn of this.listeners) fn(this.state);
  }

  private async client(): Promise<{ sb: SupabaseClient; me: string }> {
    const sb = await supabase();
    const me = account.state.userId;
    if (!sb || !me || account.state.status !== "signed-in") throw new Error("Sign in to see your friends");
    return { sb, me };
  }

  /** Load friends, requests, who's online and unread messages again. */
  refresh(): Promise<void> {
    this.refreshing ??= this.load().finally(() => (this.refreshing = null));
    return this.refreshing;
  }

  private async load(): Promise<void> {
    let sb: SupabaseClient, me: string;
    try {
      ({ sb, me } = await this.client());
    } catch {
      return;
    }
    const links = await sb.from("friendships").select("id, requester, addressee, status, created_at, accepted_at");
    if (links.error) {
      this.set(missingTable(links.error) ? { status: "missing", error: null } : { status: this.state.status === "ready" ? "ready" : "error", error: friendlyError(links.error) });
      return;
    }
    const rows = links.data ?? [];
    const otherOf = (r: { requester: string; addressee: string }) => (r.requester === me ? r.addressee : r.requester);
    const ids = [...new Set(rows.map(otherOf))];
    const [profiles, presence, unread] = await Promise.all([
      ids.length ? sb.from("profiles").select(PLAYER_COLUMNS).in("id", ids) : Promise.resolve({ data: [], error: null }),
      ids.length ? sb.from("presence").select("user_id, last_seen, playing").in("user_id", ids) : Promise.resolve({ data: [], error: null }),
      sb.from("messages").select("sender").eq("recipient", me).is("read_at", null).limit(500),
    ]);
    if (me !== this.me) return; // signed out (or in as someone else) meanwhile
    const people = new Map((profiles.data ?? []).map(p => [p.id as string, toPlayer(p as Parameters<typeof toPlayer>[0])]));
    const seen = new Map((presence.data ?? []).map(p => [p.user_id as string, p as { last_seen: string; playing: string | null }]));
    const now = Date.now();
    const all: Friend[] = [];
    for (const r of rows) {
      const p = people.get(otherOf(r));
      if (!p) continue;
      const here = seen.get(p.id);
      const status = r.status === "accepted" ? "friend" : r.addressee === me ? "incoming" : "outgoing";
      all.push({
        ...p,
        link: r.id as number,
        status,
        since: (r.accepted_at as string | null) ?? (r.created_at as string),
        lastSeen: here?.last_seen ?? null,
        playing: here?.playing ?? null,
        online: status === "friend" && isOnline(here?.last_seen ?? null, now),
      });
    }
    const counts: Record<string, number> = {};
    for (const m of unread.data ?? []) counts[m.sender as string] = (counts[m.sender as string] ?? 0) + 1;
    const byTime = (a: Friend, b: Friend) => Date.parse(b.since) - Date.parse(a.since);
    this.set({
      status: "ready",
      error: null,
      friends: sortFriends(all.filter(f => f.status === "friend")),
      incoming: all.filter(f => f.status === "incoming").sort(byTime),
      outgoing: all.filter(f => f.status === "outgoing").sort(byTime),
      unread: counts,
    });
  }

  /** New messages and requests, as they happen. */
  private async live(): Promise<void> {
    const me = this.me;
    const sb = await supabase();
    if (!sb || !me || me !== this.me || this.channel || this.state.status !== "ready") return;
    const onFriendship = () => void this.refresh();
    const seen = new Set<number>();
    const onMessage = (m: Message) => {
      if (seen.has(m.id)) return; // (each only once, however it reached us)
      seen.add(m.id);
      if (m.recipient === me && !m.read_at) this.set({ unread: { ...this.state.unread, [m.sender]: (this.state.unread[m.sender] ?? 0) + 1 } });
      for (const fn of this.messageListeners) fn(m);
    };
    this.channel = sb
      .channel(`social:${me}`)
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "messages", filter: `recipient=eq.${me}` }, p => onMessage(p.new as Message))
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "messages", filter: `sender=eq.${me}` }, p => onMessage(p.new as Message))
      // a friend read what you sent (they mark it read)
      .on("postgres_changes", { event: "UPDATE", schema: "public", table: "messages", filter: `sender=eq.${me}` }, p => {
        const m = p.new as Message;
        if (m.read_at) for (const fn of this.readListeners) fn(m);
      })
      .on("postgres_changes", { event: "*", schema: "public", table: "friendships", filter: `requester=eq.${me}` }, onFriendship)
      .on("postgres_changes", { event: "*", schema: "public", table: "friendships", filter: `addressee=eq.${me}` }, onFriendship)
      // Removed friendships can't be filtered: refresh if it was one of ours.
      .on("postgres_changes", { event: "DELETE", schema: "public", table: "friendships" }, p => {
        const id = (p.old as { id?: number }).id;
        const s = this.state;
        if ([...s.friends, ...s.incoming, ...s.outgoing].some(f => f.link === id)) void this.refresh();
      })
      .subscribe();
  }

  private async stopLive(): Promise<void> {
    const ch = this.channel;
    this.channel = null;
    if (ch) await (await supabase())?.removeChannel(ch);
  }

  /** Players whose username or name starts with `query` (not you). */
  async search(query: string): Promise<Player[]> {
    // (characters that mean something to the filter below are left out)
    const q = query.trim().replace(/^@/, "").replace(/[,()"\\:*]/g, "");
    if (q.length < 2) return [];
    const { sb, me } = await this.client();
    const like = `${q.replace(/[%_]/g, c => `\\${c}`)}%`;
    const { data, error } = await sb.from("profiles").select(PLAYER_COLUMNS).or(`username.ilike.${like},display_name.ilike.${like}`).neq("id", me).limit(12);
    if (error) throw fail(error);
    return (data ?? []).map(r => toPlayer(r as Parameters<typeof toPlayer>[0]));
  }

  /** Ask a player to be your friend (or accept, if they already asked you). */
  async add(username: string): Promise<"requested" | "accepted" | "already-friends" | "already-requested"> {
    const { sb } = await this.client();
    const { data, error } = await sb.rpc("add_friend", { p_username: username });
    if (error) throw fail(error);
    await this.refresh();
    return data as "requested" | "accepted" | "already-friends" | "already-requested";
  }

  async accept(link: number): Promise<void> {
    const { sb } = await this.client();
    const { error } = await sb.rpc("accept_friend", { p_id: link });
    if (error) throw fail(error);
    await this.refresh();
  }

  /** Decline a request, cancel one you sent, or stop being friends. */
  async remove(link: number): Promise<void> {
    const { sb } = await this.client();
    const { error } = await sb.rpc("remove_friend", { p_id: link });
    if (error) throw fail(error);
    const gone = (l: Friend[]) => l.filter(f => f.link !== link);
    this.set({ friends: gone(this.state.friends), incoming: gone(this.state.incoming), outgoing: gone(this.state.outgoing) });
    await this.refresh();
  }

  /** The latest messages with a friend, oldest first (`before`: older than this time). */
  async conversation(friend: string, before?: string, limit = 50): Promise<Message[]> {
    const { sb, me } = await this.client();
    let q = sb
      .from("messages")
      .select("id, sender, recipient, body, created_at, read_at")
      .or(`and(sender.eq.${me},recipient.eq.${friend}),and(sender.eq.${friend},recipient.eq.${me})`)
      .order("created_at", { ascending: false })
      .order("id", { ascending: false })
      .limit(limit);
    if (before) q = q.lt("created_at", before);
    const { data, error } = await q;
    if (error) throw fail(error);
    return ((data ?? []) as Message[]).reverse();
  }

  async send(friend: string, body: string): Promise<Message> {
    const text = body.trim();
    if (!text) throw new Error("Write something first");
    if (text.length > MESSAGE_MAX) throw new Error(`Keep it under ${MESSAGE_MAX} characters`);
    const { sb, me } = await this.client();
    const { data, error } = await sb.from("messages").insert({ sender: me, recipient: friend, body: text }).select("id, sender, recipient, body, created_at, read_at").single();
    if (error) throw /row-level security/i.test(error.message) ? new Error("You can only message friends") : fail(error);
    return data as Message;
  }

  /** You've seen everything a friend sent. */
  async markRead(friend: string): Promise<void> {
    if (!this.state.unread[friend]) return;
    const { [friend]: _, ...rest } = this.state.unread;
    this.set({ unread: rest });
    const { sb } = await this.client();
    await sb.rpc("mark_read", { p_friend: friend }).then(() => {}, () => {});
  }
}

export const social = new SocialStore();

let beating: string | null | undefined;
let noServer = false;

/**
 * Tell friends you're here (and in which game: its id, or null in the launcher), now and every
 * minute while the page is open and visible. Safe to call again with another game.
 */
export function startPresence(playing: string | null): void {
  if (typeof window === "undefined") return;
  const first = beating === undefined;
  beating = playing;
  const beat = async () => {
    if (noServer || document.visibilityState !== "visible" || account.state.status !== "signed-in") return;
    const sb = await supabase();
    const res = await sb?.rpc("heartbeat", { p_playing: beating }).then(r => r, () => null);
    // (the database isn't set up for friends yet: don't keep asking)
    if (res?.error && missingTable(res.error)) noServer = true;
  };
  if (first) {
    void account.init();
    account.subscribe(s => s.status === "signed-in" && void beat());
    document.addEventListener("visibilitychange", () => void beat());
    window.setInterval(() => void beat(), HEARTBEAT_MS);
  } else void beat();
}
