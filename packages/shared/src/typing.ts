import type { RealtimeChannel, SupabaseClient } from "@supabase/supabase-js";
import { account, supabase } from "./account";
import { chatPrefs } from "./chatPrefs";

/**
 * "Is typing…" (0015_chat_groups_typing.sql). Nothing typed is sent, only that you're typing.
 *
 * Each player hears on a private Realtime channel of their own, "inbox:<id>", which only their
 * friends may send to: a friend typing to you says so there, every couple of seconds while they
 * type, and "stopped" when they send or clear the box. The same channel brings news about your
 * groups from the database (an invite, being removed). In a group, everyone in it shares the
 * group's channel, "group:<id>", while its chat is open.
 *
 * Turning off "Show when I'm typing" (chatPrefs `typingOff`) stops yours being sent; you still see
 * others typing.
 */

/** Someone counts as typing for this long after they last said so. */
export const TYPING_TTL = 6000;
/** You say you're typing at most this often. */
const TELL_EVERY = 2500;

export const typingShared = (): boolean => !chatPrefs().typingOff;

type InboxFn = (payload: Record<string, unknown>) => void;

/** Who's typing in one group's chat, and telling them you are. */
export interface GroupTyping {
  /** the people typing there now (not you) */
  readonly who: string[];
  /** hear when that changes */
  onChange(fn: (who: string[]) => void): () => void;
  /** you're typing (true) or stopped (false) */
  tell(typing: boolean): void;
  /** stop listening (the chat closed) */
  leave(): void;
}

class TypingStore {
  private me: string | null = null;
  private started = false;
  private inbox: RealtimeChannel | null = null;
  /** friend id -> when their "typing" runs out */
  private until = new Map<string, number>();
  private timer = 0;
  private listeners = new Set<() => void>();
  private inboxFns = new Map<string, Set<InboxFn>>();
  /** friends' inboxes, kept to send to (never joined: sent over HTTP) */
  private outboxes = new Map<string, RealtimeChannel>();
  /** friend id -> when you last told them you're typing */
  private told = new Map<string, number>();

  /** Follow the account: hear your inbox while signed in. */
  start(): void {
    if (this.started || typeof window === "undefined") return;
    this.started = true;
    void account.init();
    account.subscribe(s => {
      const id = s.status === "signed-in" ? s.userId : null;
      if (id === this.me) return;
      this.me = id;
      void this.stop();
      if (id) void this.listen(id);
    });
  }

  private async listen(me: string): Promise<void> {
    const sb = await supabase();
    if (!sb || me !== this.me) return;
    await sb.realtime.setAuth().catch(() => {});
    this.inbox = sb
      .channel(`inbox:${me}`, { config: { private: true } })
      .on("broadcast", { event: "typing" }, ({ payload }) => this.heard(payload as { from?: unknown; stop?: unknown }))
      .on("broadcast", { event: "groups" }, ({ payload }) => {
        for (const fn of this.inboxFns.get("groups") ?? []) fn(payload as Record<string, unknown>);
      })
      .subscribe();
  }

  private async stop(): Promise<void> {
    const sb = await supabase();
    const chs = [this.inbox, ...this.outboxes.values()];
    this.inbox = null;
    this.outboxes.clear();
    this.told.clear();
    this.until.clear();
    this.changed();
    for (const ch of chs) if (ch) await sb?.removeChannel(ch).catch(() => {});
  }

  private heard(p: { from?: unknown; stop?: unknown }): void {
    if (typeof p.from !== "string" || p.from === this.me) return;
    if (p.stop) this.until.delete(p.from);
    else this.until.set(p.from, Date.now() + TYPING_TTL);
    this.changed();
  }

  private changed(): void {
    window.clearTimeout(this.timer);
    const now = Date.now();
    for (const [who, t] of this.until) if (t <= now) this.until.delete(who);
    if (this.until.size) this.timer = window.setTimeout(() => this.changed(), Math.min(...this.until.values()) - now + 50);
    for (const fn of this.listeners) fn();
  }

  /** Hear when anyone starts or stops typing to you. */
  subscribe(fn: () => void): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  /** Whether a friend is typing to you right now. */
  isTyping(friend: string): boolean {
    return (this.until.get(friend) ?? 0) > Date.now();
  }

  /** Hear news the database sends to your inbox ("groups": something changed in your groups). */
  onInbox(event: "groups", fn: InboxFn): () => void {
    let set = this.inboxFns.get(event);
    if (!set) this.inboxFns.set(event, (set = new Set()));
    set.add(fn);
    return () => set!.delete(fn);
  }

  /**
   * You're typing to a friend (or stopped: sent, or the box is empty). Said at most every couple
   * of seconds; "stopped" only if they were told you were typing.
   */
  tell(friend: string, typing: boolean): void {
    const me = this.me;
    if (!me) return;
    const last = this.told.get(friend) ?? 0;
    if (typing) {
      if (!typingShared() || Date.now() - last < TELL_EVERY) return;
      this.told.set(friend, Date.now());
    } else {
      if (!last) return;
      this.told.delete(friend);
    }
    void this.send(friend, typing ? { from: me } : { from: me, stop: true });
  }

  private async send(friend: string, payload: Record<string, unknown>): Promise<void> {
    const sb = await supabase();
    if (!sb) return;
    let ch = this.outboxes.get(friend);
    if (!ch) this.outboxes.set(friend, (ch = sb.channel(`inbox:${friend}`, { config: { private: true } })));
    await ch.httpSend("typing", payload).catch(() => {});
  }

  /** Typing in a group's chat, while it's open. */
  group(id: string): GroupTyping {
    const until = new Map<string, number>();
    const fns = new Set<(who: string[]) => void>();
    let timer = 0, lastTold = 0, gone = false;
    let ch: RealtimeChannel | null = null;
    let client: SupabaseClient | null = null;
    const now = () => [...until].filter(([, t]) => t > Date.now()).map(([w]) => w);
    const changed = () => {
      window.clearTimeout(timer);
      const t = Date.now();
      for (const [w, u] of until) if (u <= t) until.delete(w);
      if (until.size) timer = window.setTimeout(changed, Math.min(...until.values()) - t + 50);
      const who = now();
      for (const fn of fns) fn(who);
    };
    void supabase().then(async sb => {
      if (!sb || gone) return;
      client = sb;
      await sb.realtime.setAuth().catch(() => {});
      if (gone) return;
      ch = sb
        .channel(`group:${id}`, { config: { private: true, broadcast: { self: false } } })
        .on("broadcast", { event: "typing" }, ({ payload }) => {
          const p = payload as { from?: unknown; stop?: unknown };
          if (typeof p.from !== "string" || p.from === this.me) return;
          if (p.stop) until.delete(p.from);
          else until.set(p.from, Date.now() + TYPING_TTL);
          changed();
        })
        .subscribe();
    });
    return {
      get who() { return now(); },
      onChange: fn => { fns.add(fn); return () => fns.delete(fn); },
      tell: typing => {
        const me = this.me;
        if (!me || !ch) return;
        if (typing) {
          if (!typingShared() || Date.now() - lastTold < TELL_EVERY) return;
          lastTold = Date.now();
        } else {
          if (!lastTold) return;
          lastTold = 0;
        }
        void ch.send({ type: "broadcast", event: "typing", payload: typing ? { from: me } : { from: me, stop: true } }).catch(() => {});
      },
      leave: () => {
        gone = true;
        window.clearTimeout(timer);
        fns.clear();
        if (ch) void client?.removeChannel(ch).catch(() => {});
        ch = null;
      },
    };
  }
}

export const typing = new TypingStore();

/** "Ruby is typing", "Ruby and Leo are typing", "Ruby and 2 others are typing". */
export function typingText(names: string[]): string {
  if (!names.length) return "";
  if (names.length === 1) return `${names[0]} is typing`;
  if (names.length === 2) return `${names[0]} and ${names[1]} are typing`;
  return `${names[0]} and ${names.length - 1} others are typing`;
}
