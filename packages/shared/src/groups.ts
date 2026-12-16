import type { RealtimeChannel, SupabaseClient } from "@supabase/supabase-js";
import { account, friendlyError, supabase } from "./account";
import { avatarPic } from "./avatar";
import { MESSAGE_MAX, type Message, type Player } from "./social";
import { typing } from "./typing";

/**
 * Group chats (0015_chat_groups_typing.sql): a chat for up to 20 people. Whoever makes a group
 * owns it; the owner and the admins they choose can add friends, remove people, choose admins and
 * change the group's name and picture. Being added is an invite until you accept it.
 *
 * A group's messages come back as `Message`s, with the group's id as `recipient` (and `kind`
 * "event" for a line about something that happened: see `groupEvent`).
 */

/** Most people in a group (invites included). */
export const GROUP_MAX = 20;
export const GROUP_NAME_MAX = 40;

export type GroupRole = "owner" | "admin" | "member";

export interface Group {
  id: string;
  name: string;
  /** the avatar picture it shows (when there's no uploaded picture, or it won't load) */
  pic: number;
  /** an uploaded picture's address, or null */
  image: string | null;
  role: GroupRole;
  /** false: you're invited, and haven't answered */
  joined: boolean;
  invitedBy: string | null;
  createdAt: string;
  lastAt: string;
  /** how many have joined */
  members: number;
  unread: number;
  /** the latest thing said (null for an invite, or before anything) */
  last: Message | null;
}

export interface GroupMember extends Player {
  role: GroupRole;
  /** false: invited, not joined yet */
  joined: boolean;
  invitedBy: string | null;
  joinedAt: string | null;
  readAt: string | null;
}

export interface GroupsState {
  /** "missing": the site's database doesn't have groups yet (0015 not run) */
  status: "off" | "loading" | "ready" | "missing" | "error";
  /** groups you're in, the newest chat first */
  groups: Group[];
  /** groups you're invited to */
  invites: Group[];
  error: string | null;
}

export const isAdmin = (role: GroupRole | null | undefined): boolean => role === "owner" || role === "admin";

const missingTable = (e: { code?: string; message?: string } | null): boolean =>
  !!e && (e.code === "42P01" || e.code === "42883" || e.code === "PGRST205" || e.code === "PGRST202" || /does not exist|could not find the (table|function)/i.test(e.message ?? ""));

const fail = (e: unknown): Error =>
  new Error(missingTable(e as { message?: string }) ? "Group chats aren't set up on this site yet" : friendlyError(e));

interface MessageRow {
  id: number; group_id: string; sender: string | null; kind: string; body: string; created_at: string;
  edited_at: string | null; deleted_at: string | null; reply_to: number | null; reactions: Record<string, string> | null;
}
const COLUMNS = "id, group_id, sender, kind, body, created_at, edited_at, deleted_at, reply_to, reactions";

const toMessage = (r: MessageRow): Message => ({
  id: r.id, sender: r.sender ?? "", recipient: r.group_id, body: r.body, created_at: r.created_at, read_at: null,
  edited_at: r.edited_at, deleted_at: r.deleted_at, reply_to: r.reply_to, reactions: r.reactions ?? {},
  kind: r.kind === "event" ? "event" : "text",
});

interface GroupRow {
  id: string; name: string; pic: number; image_url: string | null; role: GroupRole; joined: boolean; invited_by: string | null;
  created_at: string; last_at: string; members: number; unread: number;
  last_body: string | null; last_kind: string | null; last_sender: string | null; last_deleted: boolean | null; last_created: string | null;
}
const toGroup = (r: GroupRow): Group => ({
  id: r.id, name: r.name, pic: r.pic, image: r.image_url, role: r.role, joined: r.joined, invitedBy: r.invited_by,
  createdAt: r.created_at, lastAt: r.last_at, members: r.members, unread: r.unread,
  last: r.last_created ? {
    id: 0, sender: r.last_sender ?? "", recipient: r.id, body: r.last_body ?? "", created_at: r.last_created, read_at: null,
    deleted_at: r.last_deleted ? r.last_created : null, kind: r.last_kind === "event" ? "event" : "text",
  } : null,
});

/**
 * What a line about something that happened says. `name(id, start)`: a player's name ("You" or
 * "you" for you; `start` is whether it begins the sentence).
 */
export function groupEvent(body: string, actor: string, name: (id: string, start: boolean) => string): string {
  const [what, ...rest] = body.split(":");
  const arg = rest.join(":");
  const who = name(actor, true);
  switch (what) {
    case "created": return `${who} made the group "${arg}"`;
    case "invited": return `${who} invited ${name(arg, false)}`;
    case "joined": return `${who} joined`;
    case "left": return `${who} left`;
    case "removed": return `${who} removed ${name(arg, false)}`;
    case "renamed": return `${who} renamed the group "${arg}"`;
    case "pic": return `${who} changed the group's picture`;
    case "admin": return `${who} made ${name(arg, false)} an admin`;
    case "unadmin": return arg === actor ? `${who} stepped down as an admin` : `${who} removed ${name(arg, false)} as an admin`;
    case "owner": return `${name(arg, true)} ${name(arg, true) === "You" ? "are" : "is"} the group's owner now`;
    default: return "Something changed in the group";
  }
}

/** The players a line about something that happened is about (to know their names). */
export function groupEventPeople(m: Pick<Message, "sender" | "body">): string[] {
  const arg = m.body.split(":").slice(1).join(":");
  return [m.sender, ...(/^[0-9a-f-]{36}$/.test(arg) ? [arg] : [])].filter(Boolean);
}

/** A picture resized to a square of `px` (webp, or jpeg where webp can't be made), for uploading. */
export async function squarePicture(file: Blob, px = 256): Promise<Blob> {
  const bmp = await createImageBitmap(file).catch(() => null);
  if (!bmp) throw new Error("That file isn't a picture we can use");
  const side = Math.min(bmp.width, bmp.height);
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = px;
  const g = canvas.getContext("2d");
  if (!g) throw new Error("Couldn't read that picture");
  g.imageSmoothingQuality = "high";
  g.drawImage(bmp, (bmp.width - side) / 2, (bmp.height - side) / 2, side, side, 0, 0, px, px);
  bmp.close?.();
  const as = (type: string) => new Promise<Blob | null>(res => canvas.toBlob(res, type, 0.85));
  const out = (await as("image/webp")) ?? (await as("image/jpeg"));
  if (!out) throw new Error("Couldn't read that picture");
  return out;
}

class GroupStore {
  state: GroupsState = { status: "off", groups: [], invites: [], error: null };
  private listeners = new Set<(s: GroupsState) => void>();
  private messageListeners = new Set<(m: Message) => void>();
  private changeListeners = new Set<(m: Message) => void>();
  private memberListeners = new Set<(groupId: string, member: { user_id: string; read_at: string | null }) => void>();
  private me: string | null = null;
  private started = false;
  private channel: RealtimeChannel | null = null;
  private refreshing: Promise<void> | null = null;
  private again = 0;
  private names = new Map<string, Player>();

  start(): void {
    if (this.started) return;
    this.started = true;
    void account.init();
    typing.start();
    typing.onInbox("groups", () => this.soon());
    account.subscribe(s => {
      const id = s.status === "signed-in" ? s.userId : null;
      if (id === this.me) return;
      this.me = id;
      void this.stopLive();
      if (!id) {
        this.set({ status: "off", groups: [], invites: [], error: null });
        return;
      }
      this.set({ status: "loading", error: null });
      void this.refresh().then(() => this.live());
    });
    if (typeof document !== "undefined") {
      document.addEventListener("visibilitychange", () => {
        if (document.visibilityState === "visible" && this.me && this.state.status === "ready") void this.refresh();
      });
    }
  }

  subscribe(fn: (s: GroupsState) => void): () => void {
    this.listeners.add(fn);
    fn(this.state);
    return () => this.listeners.delete(fn);
  }
  /** Hear each new message in any of your groups, sent or received. */
  onMessage(fn: (m: Message) => void): () => void {
    this.messageListeners.add(fn);
    return () => this.messageListeners.delete(fn);
  }
  /** Hear when a message changes (edited, deleted, reacted to). */
  onChange(fn: (m: Message) => void): () => void {
    this.changeListeners.add(fn);
    return () => this.changeListeners.delete(fn);
  }
  /** Hear when someone in one of your groups reads it ("Seen by"). */
  onMember(fn: (groupId: string, member: { user_id: string; read_at: string | null }) => void): () => void {
    this.memberListeners.add(fn);
    return () => this.memberListeners.delete(fn);
  }

  get unreadTotal(): number {
    return this.state.groups.reduce((n, g) => n + g.unread, 0);
  }

  group(id: string): Group | undefined {
    return this.state.groups.find(g => g.id === id) ?? this.state.invites.find(g => g.id === id);
  }

  private set(patch: Partial<GroupsState>): void {
    this.state = { ...this.state, ...patch };
    for (const fn of this.listeners) fn(this.state);
  }

  private patchGroup(id: string, fn: (g: Group) => Group): void {
    const s = this.state;
    if (!s.groups.some(g => g.id === id)) return;
    const groups = s.groups.map(g => (g.id === id ? fn(g) : g)).sort((a, b) => Date.parse(b.lastAt) - Date.parse(a.lastAt));
    this.set({ groups });
  }

  private async client(): Promise<{ sb: SupabaseClient; me: string }> {
    const sb = await supabase();
    const me = account.state.userId;
    if (!sb || !me || account.state.status !== "signed-in") throw new Error("Sign in to chat in groups");
    return { sb, me };
  }

  refresh(): Promise<void> {
    this.refreshing ??= this.load().finally(() => (this.refreshing = null));
    return this.refreshing;
  }

  /** Read the groups again in a moment (once for a burst of changes). */
  private soon(): void {
    window.clearTimeout(this.again);
    this.again = window.setTimeout(() => void this.refresh(), 300);
  }

  private async load(): Promise<void> {
    let sb: SupabaseClient, me: string;
    try {
      ({ sb, me } = await this.client());
    } catch {
      return;
    }
    const { data, error } = await sb.rpc("my_groups");
    if (me !== this.me) return;
    if (error) {
      this.set(missingTable(error) ? { status: "missing", error: null } : { status: this.state.status === "ready" ? "ready" : "error", error: friendlyError(error) });
      return;
    }
    const all = ((data ?? []) as GroupRow[]).map(toGroup);
    this.set({ status: "ready", error: null, groups: all.filter(g => g.joined), invites: all.filter(g => !g.joined) });
  }

  private async live(): Promise<void> {
    const me = this.me;
    const sb = await supabase();
    if (!sb || !me || me !== this.me || this.channel || this.state.status !== "ready") return;
    const seen = new Set<number>();
    this.channel = sb
      .channel(`groups:${me}`)
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "group_messages" }, p => {
        const m = toMessage(p.new as MessageRow);
        if (seen.has(m.id)) return;
        seen.add(m.id);
        if (m.kind === "event") this.soon();
        this.patchGroup(m.recipient, g => ({
          ...g, lastAt: m.created_at, last: m,
          unread: g.unread + (m.kind === "text" && m.sender !== me ? 1 : 0),
        }));
        for (const fn of this.messageListeners) fn(m);
      })
      .on("postgres_changes", { event: "UPDATE", schema: "public", table: "group_messages" }, p => {
        const m = toMessage(p.new as MessageRow);
        for (const fn of this.changeListeners) fn(m);
      })
      .on("postgres_changes", { event: "*", schema: "public", table: "chat_group_members" }, p => {
        if (p.eventType === "DELETE") return;
        const row = p.new as { group_id: string; user_id: string; read_at: string | null; role: string; joined_at: string | null };
        if (row.user_id === me) {
          const g = this.group(row.group_id);
          // only a read mark (here, or on another device): the count goes down, nothing else changed
          if (g && g.joined === !!row.joined_at && g.role === row.role) {
            if (row.read_at && Date.parse(row.read_at) >= Date.parse(g.lastAt)) this.patchGroup(g.id, x => (x.unread ? { ...x, unread: 0 } : x));
            return;
          }
          // an invite, or your role changed
          this.soon();
          return;
        }
        for (const fn of this.memberListeners) fn(row.group_id, row);
      })
      .on("postgres_changes", { event: "UPDATE", schema: "public", table: "chat_groups" }, p => {
        const r = p.new as { id: string; name: string; pic: number; image_url: string | null };
        const patch = (g: Group) => ({ ...g, name: r.name, pic: r.pic, image: r.image_url });
        this.patchGroup(r.id, patch);
      })
      .subscribe();
  }

  private async stopLive(): Promise<void> {
    const ch = this.channel;
    this.channel = null;
    if (ch) await (await supabase())?.removeChannel(ch);
  }

  /** Make a group and invite friends to it. Returns its id. */
  async create(name: string, members: string[], pic: number): Promise<string> {
    const n = name.trim();
    if (!n) throw new Error("Give the group a name");
    if (n.length > GROUP_NAME_MAX) throw new Error(`Keep the name under ${GROUP_NAME_MAX} characters`);
    const { sb } = await this.client();
    const { data, error } = await sb.rpc("create_group", { p_name: n, p_members: members, p_pic: pic });
    if (error) throw fail(error);
    await this.refresh();
    return data as string;
  }

  private async call(fn: string, args: Record<string, unknown>): Promise<unknown> {
    const { sb } = await this.client();
    const { data, error } = await sb.rpc(fn, args);
    if (error) throw fail(error);
    return data;
  }

  async invite(group: string, members: string[]): Promise<number> {
    const n = (await this.call("invite_to_group", { p_group: group, p_members: members })) as number;
    this.soon();
    return n;
  }
  async answer(group: string, accept: boolean): Promise<void> {
    await this.call("answer_group_invite", { p_group: group, p_accept: accept });
    await this.refresh();
  }
  async leave(group: string): Promise<void> {
    await this.call("leave_group", { p_group: group });
    this.set({ groups: this.state.groups.filter(g => g.id !== group), invites: this.state.invites.filter(g => g.id !== group) });
    this.soon();
  }
  async remove(group: string, user: string): Promise<void> {
    await this.call("remove_from_group", { p_group: group, p_user: user });
    this.soon();
  }
  async setAdmin(group: string, user: string, admin: boolean): Promise<void> {
    await this.call("set_group_admin", { p_group: group, p_user: user, p_admin: admin });
    this.soon();
  }
  async rename(group: string, name: string): Promise<void> {
    const n = name.trim();
    if (!n) throw new Error("Give the group a name");
    if (n.length > GROUP_NAME_MAX) throw new Error(`Keep the name under ${GROUP_NAME_MAX} characters`);
    await this.call("rename_group", { p_group: group, p_name: n });
    this.patchGroup(group, g => ({ ...g, name: n }));
  }
  /** A picture from the avatar library (and no uploaded one). */
  async setPic(group: string, pic: number): Promise<void> {
    const was = this.group(group)?.image ?? null;
    await this.call("set_group_pic", { p_group: group, p_pic: pic, p_image: null });
    this.patchGroup(group, g => ({ ...g, pic, image: null }));
    void this.dropUpload(group, was);
  }
  /** Upload a picture for the group (made square and small first). */
  async uploadPic(group: string, file: Blob): Promise<void> {
    const { sb } = await this.client();
    const pic = await squarePicture(file);
    const path = `${group}/${Date.now().toString(36)}.${pic.type === "image/webp" ? "webp" : "jpg"}`;
    const up = await sb.storage.from("group-pics").upload(path, pic, { contentType: pic.type, upsert: false });
    if (up.error) throw new Error(/not found|bucket/i.test(up.error.message) ? "Uploading pictures isn't set up on this site yet" : friendlyError(up.error));
    const url = sb.storage.from("group-pics").getPublicUrl(path).data.publicUrl;
    const was = this.group(group)?.image ?? null;
    try {
      await this.call("set_group_pic", { p_group: group, p_pic: this.group(group)?.pic ?? 1, p_image: url });
    } catch (e) {
      void sb.storage.from("group-pics").remove([path]);
      throw e;
    }
    this.patchGroup(group, g => ({ ...g, image: url }));
    void this.dropUpload(group, was);
  }
  /** The picture uploaded before, once it's been replaced. */
  private async dropUpload(group: string, url: string | null): Promise<void> {
    const path = url?.split("/group-pics/")[1];
    if (!path?.startsWith(`${group}/`)) return;
    const { sb } = await this.client().catch(() => ({ sb: null }));
    await sb?.storage.from("group-pics").remove([path]).catch(() => {});
  }

  /** Who's in a group, and who's invited. */
  async members(group: string): Promise<GroupMember[]> {
    const data = (await this.call("group_members", { p_group: group })) as {
      user_id: string; username: string; display_name: string | null; avatar: unknown; role: GroupRole;
      invited_by: string | null; joined_at: string | null; read_at: string | null;
    }[];
    const out = (data ?? []).map(r => ({
      id: r.user_id, username: r.username, display_name: r.display_name || r.username, pic: avatarPic(r.avatar),
      role: r.role, joined: !!r.joined_at, invitedBy: r.invited_by, joinedAt: r.joined_at, readAt: r.read_at,
    }));
    for (const p of out) this.names.set(p.id, p);
    return out;
  }

  /** Players by id (for the names in lines about people who've left), kept once read. */
  async people(ids: string[]): Promise<Map<string, Player>> {
    const want = [...new Set(ids)].filter(id => id && !this.names.has(id));
    if (want.length) {
      const { sb } = await this.client();
      const { data } = await sb.from("profiles").select("id, username, display_name, avatar").in("id", want.slice(0, 100));
      for (const r of (data ?? []) as { id: string; username: string; display_name: string | null; avatar: unknown }[]) {
        this.names.set(r.id, { id: r.id, username: r.username, display_name: r.display_name || r.username, pic: avatarPic(r.avatar) });
      }
    }
    return new Map(ids.flatMap(id => (this.names.has(id) ? [[id, this.names.get(id)!] as const] : [])));
  }

  /** The latest messages in a group, oldest first (`before`: older than this time). */
  async conversation(group: string, before?: string, limit = 50): Promise<Message[]> {
    const { sb } = await this.client();
    let q = sb.from("group_messages").select(COLUMNS).eq("group_id", group)
      .order("created_at", { ascending: false }).order("id", { ascending: false }).limit(limit);
    if (before) q = q.lt("created_at", before);
    const { data, error } = await q;
    if (error) throw fail(error);
    return ((data ?? []) as MessageRow[]).map(toMessage).reverse();
  }

  async message(id: number): Promise<Message | null> {
    const { sb } = await this.client();
    const { data, error } = await sb.from("group_messages").select(COLUMNS).eq("id", id).maybeSingle();
    if (error) throw fail(error);
    return data ? toMessage(data as MessageRow) : null;
  }

  async search(group: string, query: string, limit = 30): Promise<Message[]> {
    const q = query.trim();
    if (!q) return [];
    const { sb } = await this.client();
    const like = `%${q.replace(/[%_\\]/g, c => `\\${c}`)}%`;
    const { data, error } = await sb.from("group_messages").select(COLUMNS).eq("group_id", group).eq("kind", "text")
      .is("deleted_at", null).ilike("body", like).order("created_at", { ascending: false }).limit(limit);
    if (error) throw fail(error);
    return ((data ?? []) as MessageRow[]).map(toMessage);
  }

  async send(group: string, body: string, replyTo?: number | null): Promise<Message> {
    const text = body.trim();
    if (!text) throw new Error("Write something first");
    if (text.length > MESSAGE_MAX) throw new Error(`Keep it under ${MESSAGE_MAX} characters`);
    const data = (await this.call("send_group_message", { p_group: group, p_body: text, p_reply_to: replyTo && replyTo > 0 ? replyTo : null })) as MessageRow;
    const m = toMessage(data);
    this.patchGroup(group, g => ({ ...g, lastAt: m.created_at, last: m, unread: 0 }));
    return m;
  }
  async editMessage(id: number, body: string): Promise<void> {
    const text = body.trim();
    if (!text) throw new Error("Write something first");
    if (text.length > MESSAGE_MAX) throw new Error(`Keep it under ${MESSAGE_MAX} characters`);
    await this.call("edit_group_message", { p_id: id, p_body: text });
  }
  async deleteMessage(id: number): Promise<void> {
    await this.call("delete_group_message", { p_id: id });
  }
  async react(id: number, emoji: string): Promise<void> {
    await this.call("react_group_message", { p_id: id, p_emoji: emoji });
  }
  /** You've read everything in a group. */
  async markRead(group: string): Promise<void> {
    this.patchGroup(group, g => (g.unread ? { ...g, unread: 0 } : g));
    const { sb } = await this.client().catch(() => ({ sb: null }));
    await sb?.rpc("group_mark_read", { p_group: group }).then(() => {}, () => {});
  }
}

export const groups = new GroupStore();
