import type { RealtimeChannel, SupabaseClient } from "@supabase/supabase-js";
import { account, friendlyError, supabase } from "./account";
import { SUPABASE } from "./config";
import { avatarPic } from "./avatar";
import type { GameStats } from "./activity";

/** Another player, as friends and search results show them. */
export interface Player {
  id: string;
  username: string;
  display_name: string;
  /** avatar picture number */
  pic: number;
}

/** A player's public card: who they are and when they joined. */
export interface PlayerCard extends Player {
  joined: string;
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
  /** when the sender last changed the text (0006_chat_options.sql) */
  edited_at?: string | null;
  /** the sender deleted it for both of you: the text is gone */
  deleted_at?: string | null;
  /** the message this one answers */
  reply_to?: number | null;
  /** one emoji per player: { [player id]: emoji } */
  reactions?: Record<string, string> | null;
  /** in a group: "event" is a line about something that happened (groups.ts) */
  kind?: "text" | "event";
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
/** With live presence (0003_realtime.sql), reading everything again is only a safety net. */
const SAFETY_MS = 5 * 60_000;

/** A presence row: `online` is false once they've closed the site (null before 0003). */
interface PresenceRow { user_id: string; last_seen: string; playing: string | null; online?: boolean | null }
const presentNow = (p: PresenceRow | undefined, now = Date.now()): boolean => !!p && p.online !== false && isOnline(p.last_seen, now);

const PLAYER_COLUMNS = "id, username, display_name, avatar";
const MESSAGE_BASIC = "id, sender, recipient, body, created_at, read_at";
const MESSAGE_COLUMNS = `${MESSAGE_BASIC}, edited_at, deleted_at, reply_to, reactions`;
/** The quick reactions offered on every message. */
export const REACTIONS = ["❤️", "😂", "👍", "😮", "😢", "🔥"] as const;

/** a column the site's database doesn't have yet (0006_chat_options.sql not run) */
const missingColumn = (e: { code?: string; message?: string } | null): boolean =>
  !!e && (e.code === "42703" || e.code === "PGRST204" || /column .* does not exist|could not find the .* column/i.test(e.message ?? ""));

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

/**
 * A message that invites a friend to play a game: the whole message is `{{play:<game id>}}`, or
 * `{{play:<game id>:<what to join>}}` for a particular game (e.g. an online chess game's id).
 */
export const inviteBody = (game: string, join?: string): string => `{{play:${game}${join ? `:${join}` : ""}}}`;
const INVITE = /^\{\{play:([a-z0-9-]{1,40})(?::([A-Za-z0-9-]{1,64}))?\}\}$/;
/** The game a message invites to play, or null for an ordinary message. */
export function inviteGame(body: string): string | null {
  return INVITE.exec(body.trim())?.[1] ?? null;
}
/** What a game invite asks to join (its game's own id for it), or null. */
export function inviteJoin(body: string): string | null {
  return INVITE.exec(body.trim())?.[2] ?? null;
}

/** A message that invites a friend to your party: the whole message is `{{party:<party id>}}`. */
export const partyBody = (party: string): string => `{{party:${party}}}`;
/** The party a message invites to, or null. */
export function partyInvite(body: string): string | null {
  return /^\{\{party:([0-9a-f-]{36})\}\}$/.exec(body.trim())?.[1] ?? null;
}

/**
 * A message that shares a forum thread: the whole message is `{{forum:<thread id>:<its title>}}`
 * (the title encoded, so the card can say what it is without looking it up).
 */
export const forumShareBody = (thread: number, title: string): string => `{{forum:${thread}:${encodeURIComponent(title.trim().slice(0, 120))}}}`;
const FORUM_SHARE = /^\{\{forum:(\d{1,12}):([^{}\s]{0,480})\}\}$/;
/** The thread a message shares, or null. */
export function forumShare(body: string): { thread: number; title: string } | null {
  const m = FORUM_SHARE.exec(body.trim());
  if (!m) return null;
  let title = "";
  try { title = decodeURIComponent(m[2] ?? ""); } catch { /* (a broken title: the card says what it is anyway) */ }
  return { thread: Number(m[1]), title: title || "A forum thread" };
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
  private changeListeners = new Set<(m: Message) => void>();
  /**
   * Whether the database has the chat options (edit, delete, reply, react: 0006_chat_options.sql).
   * null until the first conversation has been read.
   */
  chatOptions: boolean | null = null;
  private recount = 0;
  private channel: RealtimeChannel | null = null;
  /** live changes to friends' profiles and presence; made again when the people in the list change */
  private people: RealtimeChannel | null = null;
  private peopleKey = "";
  /** the database sends presence live (0003_realtime.sql is in) */
  private livePresence = false;
  private loadedAt = 0;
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
    // Who's online arrives live; without 0003 (or as a safety net) look again every so often.
    if (typeof window !== "undefined" && o.poll !== false) {
      window.setInterval(() => {
        if (!this.me || this.state.status !== "ready" || document.visibilityState !== "visible") return;
        if (!this.livePresence || Date.now() - this.loadedAt > SAFETY_MS) void this.refresh();
      }, HEARTBEAT_MS);
    }
    // Someone who stops sending "I'm here" (their phone slept, say) drops to offline on time.
    if (typeof window !== "undefined") window.setInterval(() => this.retime(), 15_000);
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

  /**
   * Hear when a message changes: edited, deleted or reacted to (by either of you, on any device).
   * Gets the whole message as it is now.
   */
  onChange(fn: (m: Message) => void): () => void {
    this.changeListeners.add(fn);
    return () => this.changeListeners.delete(fn);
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
    if (!sb || !me || account.state.status !== "signed-in") throw new Error("Sign in to see your friends and other players");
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
      // (every column: `online` only exists once 0003_realtime.sql has run)
      ids.length ? sb.from("presence").select("*").in("user_id", ids) : Promise.resolve({ data: [], error: null }),
      sb.from("messages").select("sender").eq("recipient", me).is("read_at", null).limit(500),
    ]);
    if (me !== this.me) return; // signed out (or in as someone else) meanwhile
    const people = new Map((profiles.data ?? []).map(p => [p.id as string, toPlayer(p as Parameters<typeof toPlayer>[0])]));
    const seen = new Map(((presence.data ?? []) as PresenceRow[]).map(p => [p.user_id, p]));
    if ((presence.data ?? []).some(p => "online" in p)) this.livePresence = true;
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
        online: status === "friend" && presentNow(here, now),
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
    this.loadedAt = Date.now();
    void this.watchPeople();
  }

  /** Change one person everywhere they're listed (friends stay sorted online first). */
  private patchPerson(id: string, patch: (f: Friend) => Friend): void {
    const s = this.state;
    if (![...s.friends, ...s.incoming, ...s.outgoing].some(f => f.id === id)) return;
    const map = (l: Friend[]) => l.map(f => (f.id === id ? patch(f) : f));
    this.set({ friends: sortFriends(map(s.friends)), incoming: map(s.incoming), outgoing: map(s.outgoing) });
  }

  /** A friend's new picture or name, as they change it. */
  private applyProfile(row: Parameters<typeof toPlayer>[0]): void {
    const p = toPlayer(row);
    this.patchPerson(p.id, f => (f.pic === p.pic && f.display_name === p.display_name && f.username === p.username ? f : { ...f, ...p }));
  }

  /** A friend came online, started a game or left. */
  private applyPresence(row: PresenceRow): void {
    this.livePresence ||= "online" in row;
    this.patchPerson(row.user_id, f => ({
      ...f, lastSeen: row.last_seen, playing: row.playing, online: f.status === "friend" && presentNow(row),
    }));
  }

  /** Online is "seen in the last few minutes": as time passes, people quietly drop off. */
  private retime(): void {
    if (this.state.status !== "ready") return;
    const now = Date.now();
    const s = this.state;
    if (!s.friends.some(f => f.online && !isOnline(f.lastSeen, now))) return;
    this.set({ friends: sortFriends(s.friends.map(f => (f.online && !isOnline(f.lastSeen, now) ? { ...f, online: false } : f))) });
  }

  /** Hear about the people in the list: their profile and presence. Made again when they change. */
  private async watchPeople(): Promise<void> {
    const me = this.me;
    const s = this.state;
    const ids = [...new Set([...s.friends, ...s.incoming, ...s.outgoing].map(f => f.id))].sort();
    const key = `${me}|${ids.join(",")}`;
    if (key === this.peopleKey) return;
    this.peopleKey = key;
    const sb = await supabase();
    const old = this.people;
    this.people = null;
    if (old) await sb?.removeChannel(old);
    if (!sb || !me || me !== this.me || !ids.length || key !== this.peopleKey) return;
    let ch = sb.channel(`people:${me}:${Date.now().toString(36)}`);
    // (a filter takes at most 100 values)
    for (let i = 0; i < ids.length; i += 90) {
      const list = `in.(${ids.slice(i, i + 90).join(",")})`;
      ch = ch
        .on("postgres_changes", { event: "UPDATE", schema: "public", table: "profiles", filter: `id=${list}` }, p => this.applyProfile(p.new as Parameters<typeof toPlayer>[0]))
        .on("postgres_changes", { event: "*", schema: "public", table: "presence", filter: `user_id=${list}` }, p => {
          if (p.eventType !== "DELETE") this.applyPresence(p.new as PresenceRow);
        });
    }
    this.people = ch.subscribe();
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
      // (and every other change to what you sent: edited, deleted, reacted to)
      .on("postgres_changes", { event: "UPDATE", schema: "public", table: "messages", filter: `sender=eq.${me}` }, p => {
        const m = p.new as Message;
        if (m.read_at) for (const fn of this.readListeners) fn(m);
        for (const fn of this.changeListeners) fn(m);
      })
      // you read a message on another device (or tab): the count here goes down too. (An update is
      // also an edit or a reaction, which says nothing about reading, so the count is read again.)
      .on("postgres_changes", { event: "UPDATE", schema: "public", table: "messages", filter: `recipient=eq.${me}` }, p => {
        const m = p.new as Message;
        for (const fn of this.changeListeners) fn(m);
        if (m.read_at && this.state.unread[m.sender]) this.countUnread(m.sender);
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
    const chs = [this.channel, this.people];
    this.channel = this.people = null;
    this.peopleKey = "";
    const sb = await supabase();
    for (const ch of chs) if (ch) await sb?.removeChannel(ch);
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

  /** A player's card by username (any capitals), or null if there's nobody by that name. */
  async player(username: string): Promise<PlayerCard | null> {
    const name = username.trim().replace(/^@/, "");
    if (!/^[A-Za-z0-9_]{3,20}$/.test(name)) return null;
    const { sb } = await this.client();
    const { data, error } = await sb.from("profiles").select(`${PLAYER_COLUMNS}, created_at`)
      .ilike("username", name.replace(/_/g, "\\_")).limit(1).maybeSingle();
    if (error) throw fail(error);
    if (!data) return null;
    const r = data as Parameters<typeof toPlayer>[0] & { created_at: string };
    return { ...toPlayer(r), joined: r.created_at };
  }

  /**
   * A player's games and play time, most played first. null when the site's database doesn't
   * offer it yet (0004_player_profiles.sql not run).
   */
  async playerStats(id: string): Promise<GameStats[] | null> {
    const { sb } = await this.client();
    const { data, error } = await sb.rpc("player_stats", { p_user: id });
    if (missingTable(error)) return null;
    if (error) throw fail(error);
    return (data ?? []) as GameStats[];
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

  /** How many messages from a friend you haven't read, asked again (a moment later, once for a burst). */
  private countUnread(friend: string): void {
    window.clearTimeout(this.recount);
    this.recount = window.setTimeout(async () => {
      const { sb, me } = await this.client().catch(() => ({ sb: null, me: null }));
      if (!sb || !me) return;
      const { count, error } = await sb.from("messages").select("id", { count: "exact", head: true })
        .eq("recipient", me).eq("sender", friend).is("read_at", null);
      if (error || me !== this.me) return;
      const { [friend]: _, ...rest } = this.state.unread;
      this.set({ unread: count ? { ...rest, [friend]: count } : rest });
    }, 400);
  }

  private columns(): string {
    return this.chatOptions === false ? MESSAGE_BASIC : MESSAGE_COLUMNS;
  }

  /** The latest messages with a friend, oldest first (`before`: older than this time). */
  async conversation(friend: string, before?: string, limit = 50): Promise<Message[]> {
    const { sb, me } = await this.client();
    const ask = (cols: string) => {
      let q = sb
        .from("messages")
        .select(cols)
        .or(`and(sender.eq.${me},recipient.eq.${friend}),and(sender.eq.${friend},recipient.eq.${me})`)
        .order("created_at", { ascending: false })
        .order("id", { ascending: false })
        .limit(limit);
      if (before) q = q.lt("created_at", before);
      return q;
    };
    let { data, error } = await ask(this.columns());
    if (error && this.chatOptions !== false && missingColumn(error)) {
      // the site's database hasn't got the chat options yet: plain messages, as before
      this.chatOptions = false;
      ({ data, error } = await ask(MESSAGE_BASIC));
    } else if (!error && this.chatOptions === null) this.chatOptions = true;
    if (error) throw fail(error);
    return ((data ?? []) as unknown as Message[]).reverse();
  }

  /** Your latest message with each person you've talked to, the newest chat first ("Recent chats"). */
  async recentChats(limit = 6): Promise<Message[]> {
    const { sb, me } = await this.client();
    const { data, error } = await sb.from("messages").select(this.chatOptions ? MESSAGE_COLUMNS : MESSAGE_BASIC)
      .or(`sender.eq.${me},recipient.eq.${me}`)
      .order("created_at", { ascending: false }).order("id", { ascending: false }).limit(200);
    if (error) throw fail(error);
    const seen = new Set<string>();
    const out: Message[] = [];
    for (const m of (data ?? []) as unknown as Message[]) {
      const other = m.sender === me ? m.recipient : m.sender;
      if (seen.has(other)) continue;
      seen.add(other);
      out.push(m);
      if (out.length >= limit) break;
    }
    return out;
  }

  /** One message by its id (one of yours or a friend's to you), or null. */
  async message(id: number): Promise<Message | null> {
    const { sb } = await this.client();
    const { data, error } = await sb.from("messages").select(this.columns()).eq("id", id).maybeSingle();
    if (error) throw fail(error);
    return (data as unknown as Message | null) ?? null;
  }

  /** Messages with a friend whose text has `query` in it, newest first. */
  async searchConversation(friend: string, query: string, limit = 30): Promise<Message[]> {
    const q = query.trim();
    if (!q) return [];
    const { sb, me } = await this.client();
    const like = `%${q.replace(/[%_\\]/g, c => `\\${c}`)}%`;
    let ask = sb
      .from("messages")
      .select(this.columns())
      .or(`and(sender.eq.${me},recipient.eq.${friend}),and(sender.eq.${friend},recipient.eq.${me})`)
      .ilike("body", like)
      .order("created_at", { ascending: false })
      .limit(limit);
    if (this.chatOptions) ask = ask.is("deleted_at", null);
    const { data, error } = await ask;
    if (error) throw fail(error);
    return (data ?? []) as unknown as Message[];
  }

  /** Send a message (`replyTo`: the message it answers, when the chat options are in). */
  async send(friend: string, body: string, replyTo?: number | null): Promise<Message> {
    const text = body.trim();
    if (!text) throw new Error("Write something first");
    if (text.length > MESSAGE_MAX) throw new Error(`Keep it under ${MESSAGE_MAX} characters`);
    const { sb, me } = await this.client();
    const row: Record<string, unknown> = { sender: me, recipient: friend, body: text };
    if (replyTo && replyTo > 0 && this.chatOptions) row.reply_to = replyTo;
    const { data, error } = await sb.from("messages").insert(row).select(this.columns()).single();
    if (error) throw /row-level security/i.test(error.message) ? new Error("You can only message friends") : fail(error);
    return data as unknown as Message;
  }

  private async options(): Promise<SupabaseClient> {
    if (this.chatOptions === false) throw new Error("Editing and deleting messages isn't set up on this site yet");
    return (await this.client()).sb;
  }
  private optionFail = (e: { code?: string; message?: string }): Error => {
    if (missingTable(e)) {
      this.chatOptions = false;
      return new Error("Editing and deleting messages isn't set up on this site yet");
    }
    return new Error(friendlyError(e));
  };

  /** Change the text of a message you sent. */
  async editMessage(id: number, body: string): Promise<void> {
    const text = body.trim();
    if (!text) throw new Error("Write something first");
    if (text.length > MESSAGE_MAX) throw new Error(`Keep it under ${MESSAGE_MAX} characters`);
    const sb = await this.options();
    const { error } = await sb.rpc("edit_message", { p_id: id, p_body: text });
    if (error) throw this.optionFail(error);
  }

  /** Delete a message you sent, for both of you. */
  async deleteMessage(id: number): Promise<void> {
    const sb = await this.options();
    const { error } = await sb.rpc("delete_message", { p_id: id });
    if (error) throw this.optionFail(error);
  }

  /** React to a message with an emoji ("" takes your reaction away). */
  async react(id: number, emoji: string): Promise<void> {
    const sb = await this.options();
    const { error } = await sb.rpc("react_message", { p_id: id, p_emoji: emoji });
    if (error) throw this.optionFail(error);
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
/** the signed-in player's token, kept for saying goodbye as the page closes (no time to ask then) */
let token: string | null = null;

/** Other pages of the site in this browser: one closing doesn't mean you've gone. */
const pages = typeof BroadcastChannel !== "undefined" ? new BroadcastChannel("tuckzed-presence") : null;

/**
 * Tell friends you're here (and in which game: its id, or null in the launcher), now and every
 * minute while the page is open and visible, and that you've gone when it closes. Safe to call
 * again with another game.
 */
export function startPresence(playing: string | null): void {
  if (typeof window === "undefined") return;
  const first = beating === undefined;
  beating = playing;
  // In the desktop app: what you're playing, in your Discord status too.
  if ((globalThis as { __TUCKZED_APP__?: { can?: readonly string[] } }).__TUCKZED_APP__?.can?.includes("discord")) {
    void import("./desktopPresence").then(m => m.showInDiscord(playing), () => {});
  }
  const beat = async () => {
    if (noServer || document.visibilityState !== "visible" || account.state.status !== "signed-in") return;
    const sb = await supabase();
    if (!sb) return;
    token = (await sb.auth.getSession().then(r => r.data.session?.access_token, () => null)) ?? null;
    const res = await sb.rpc("heartbeat", { p_playing: beating }).then(r => r, () => null);
    // (the database isn't set up for friends yet: don't keep asking)
    if (res?.error && missingTable(res.error)) noServer = true;
  };
  if (first) {
    void account.init();
    account.subscribe(s => {
      if (s.status === "signed-in") void beat();
      else token = null;
    });
    document.addEventListener("visibilitychange", () => void beat());
    window.setInterval(() => void beat(), HEARTBEAT_MS);
    // Leaving the page: say you've gone (with keepalive, so it's sent as the page goes). Any other
    // page of the site still open and in view says you're here again straight after, and so does
    // this one if the browser brings it back.
    window.addEventListener("pagehide", () => {
      if (noServer || !token || !SUPABASE.url) return;
      void fetch(`${SUPABASE.url}/rest/v1/rpc/sign_off`, {
        method: "POST", keepalive: true, body: "{}",
        headers: { "Content-Type": "application/json", apikey: SUPABASE.anonKey, Authorization: `Bearer ${token}` },
      }).catch(() => {});
      pages?.postMessage("left");
    });
    if (pages) pages.onmessage = () => window.setTimeout(() => void beat(), 1500);
    // (back from the browser's back/forward cache: here again)
    window.addEventListener("pageshow", e => e.persisted && void beat());
  } else void beat();
}
