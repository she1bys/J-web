import type { RealtimeChannel } from "@supabase/supabase-js";
import { account, supabase } from "./account";
import { PLATFORM, accountsEnabled } from "./config";
import { readJSON, writeJSON } from "./storage";
import { getSave, putSave } from "./saves";

/**
 * Everything a game (or the launcher) keeps in the browser, kept in the player's account too.
 *
 * Each page names the localStorage keys that are the player's (progress, settings, unlocks…).
 * When signed in, those keys are mirrored to one row of `game_saves` (slot "device-data") per game:
 * on start the newer of each key wins, either way, and every change after that is sent up a moment
 * later. So the same account brings its progress and choices to any device. And it does so live:
 * when another device sends a change, this one hears of it at once (Supabase Realtime, from
 * 0005_live_settings.sql) and takes it in, and coming back to the page looks again, for changes
 * made while it was asleep. Guests, and sites with
 * accounts off, carry on exactly as before: nothing waits and nothing is sent.
 */

/** One key as the cloud keeps it: its text (null once deleted) and when it last changed. */
export interface SyncedValue {
  value: string | null;
  at: number;
}
export interface SyncedData {
  v: 1;
  keys: Record<string, SyncedValue>;
}

/** What this device knows: whose data it is, and when each key last changed here. */
interface SyncMeta {
  owner: string | null;
  at: Record<string, number>;
}

export interface SyncOptions {
  /** The game's id (`game_saves.game`), or "launcher". */
  game: string;
  /** Which localStorage keys are the player's, to keep in their account. */
  keys: (key: string) => boolean;
  /** How long a signed-in player's page waits for the cloud before starting anyway (ms). */
  wait?: number;
  /**
   * Newer data that arrives after the page started: "reload" starts the page again with it if you
   * haven't pressed anything yet (a game holds what it read), "event" only announces it.
   */
  late?: "reload" | "event";
  /** How long after a change here it's sent to the account (ms; 1500 by default). */
  delay?: number;
}

export const SYNC_SLOT = "device-data";
/** Sent on `window` when newer data arrived from the account after the page had started. */
export const CLOUD_DATA_EVENT = "jweb:cloud-data";
/** One value bigger than this stays on the device (a row holds 5 MB at most). */
const MAX_VALUE = 1_000_000;

/**
 * Merge this device's keys with the account's. The newer of each wins. A device that isn't the
 * account's (`trustLocal` false: another account used it, or it has never synced) only adds keys
 * the account doesn't have yet when the account has none at all.
 */
export function mergeSynced(
  local: Record<string, string | null>,
  localAt: Record<string, number>,
  cloud: SyncedData | null,
  trustLocal: boolean,
): { apply: Record<string, string | null>; data: SyncedData; changedCloud: boolean } {
  const keys: Record<string, SyncedValue> = { ...(cloud?.keys ?? {}) };
  const apply: Record<string, string | null> = {};
  let changedCloud = false;
  const cloudEmpty = !cloud || Object.keys(cloud.keys).length === 0;
  for (const k of new Set([...Object.keys(local), ...Object.keys(keys)])) {
    const mine = local[k] ?? null;
    const myAt = trustLocal ? localAt[k] ?? 0 : 0;
    const theirs = keys[k];
    if (theirs && theirs.at > myAt) {
      if (theirs.value !== mine) apply[k] = theirs.value;
    } else if (mine !== null && (trustLocal || cloudEmpty) && (!theirs || theirs.value !== mine)) {
      if (mine.length > MAX_VALUE) continue;
      keys[k] = { value: mine, at: Math.max(myAt, 1) };
      changedCloud = true;
    } else if (mine === null && theirs && theirs.value !== null && trustLocal && myAt > theirs.at) {
      keys[k] = { value: null, at: myAt };
      changedCloud = true;
    }
  }
  return { apply, data: { v: 1, keys }, changedCloud };
}

const syncers = new Map<string, Syncer>();
/** Anything pressed or tapped on this page yet (a late reload would throw that away). */
let pressed = false;
let hooked = false;
/** While we copy the account's values in, so they aren't counted as this device's changes. */
let applying = false;

/** Notice every change to localStorage on this page (from any code, ours or a game's). */
function hookStorage(): void {
  if (hooked || typeof Storage === "undefined") return;
  hooked = true;
  const proto = Storage.prototype;
  const set = proto.setItem;
  const remove = proto.removeItem;
  const clear = proto.clear;
  proto.setItem = function (this: Storage, key: string, value: string) {
    set.call(this, key, value);
    if (this === globalThis.localStorage) changed(key);
  };
  proto.removeItem = function (this: Storage, key: string) {
    remove.call(this, key);
    if (this === globalThis.localStorage) changed(key);
  };
  proto.clear = function (this: Storage) {
    const keys = this === globalThis.localStorage ? Object.keys(this) : [];
    clear.call(this);
    keys.forEach(changed);
  };
}

function changed(key: string): void {
  if (applying) return;
  for (const s of syncers.values()) s.touched(key);
}

/** A sign-in is remembered on this device (Supabase keeps it as "sb-<project>-auth-token"). */
function hasSession(): boolean {
  try {
    return Object.keys(localStorage).some(k => /^sb-.+-auth-token$/.test(k));
  } catch {
    return false;
  }
}

class Syncer {
  private metaKey: string;
  private timer: ReturnType<typeof setTimeout> | null = null;
  private busy: Promise<void> = Promise.resolve();
  private started = false;
  /** Listening for this account's changes from other devices. */
  private channel: RealtimeChannel | null = null;
  private channelFor: string | null = null;
  /** When this device last sent the data (to tell its own change from another device's). */
  private sentAt = 0;

  private o: SyncOptions;

  constructor(o: SyncOptions) {
    this.o = o;
    this.metaKey = `${PLATFORM.storagePrefix}.sync.${o.game}`;
  }

  /** One of this page's keys (never the sync's own bookkeeping). */
  private mine(key: string): boolean {
    return !key.startsWith(`${PLATFORM.storagePrefix}.sync.`) && this.o.keys(key);
  }

  private meta(): SyncMeta {
    const m = readJSON<SyncMeta>(this.metaKey, { owner: null, at: {} });
    return { owner: typeof m?.owner === "string" ? m.owner : null, at: m?.at && typeof m.at === "object" ? m.at : {} };
  }

  private local(): Record<string, string | null> {
    const out: Record<string, string | null> = {};
    try {
      for (let i = 0; i < localStorage.length; i++) {
        const k = localStorage.key(i);
        if (k && this.mine(k)) out[k] = localStorage.getItem(k);
      }
    } catch { /* storage blocked: nothing to sync */ }
    return out;
  }

  touched(key: string): void {
    if (!this.mine(key)) return;
    const m = this.meta();
    m.at[key] = Date.now();
    applyingMeta(() => writeJSON(this.metaKey, m));
    if (!this.started || account.state.status !== "signed-in") return;
    if (this.timer) clearTimeout(this.timer);
    this.timer = setTimeout(() => { this.timer = null; void this.sync(); }, this.o.delay ?? 1500);
  }

  /** Send anything waiting now (the page is being hidden or closed). */
  flush(): void {
    if (!this.timer) return;
    clearTimeout(this.timer);
    this.timer = null;
    void this.sync();
  }

  /** Bring the account's newer values here and send this device's newer ones there. */
  sync(): Promise<boolean> {
    let appliedAny = false;
    const run = this.busy.then(async () => {
      const userId = account.state.userId;
      if (account.state.status !== "signed-in" || !userId) return;
      const cloud = (await getSave<SyncedData>(this.o.game, SYNC_SLOT))?.data ?? null;
      const meta = this.meta();
      const trustLocal = meta.owner === userId;
      const { apply, data, changedCloud } = mergeSynced(this.local(), meta.at, cloud && cloud.v === 1 ? cloud : null, trustLocal);
      applying = true;
      try {
        for (const [k, v] of Object.entries(apply)) {
          try {
            if (v === null) localStorage.removeItem(k);
            else localStorage.setItem(k, v);
            appliedAny = true;
          } catch { /* full or blocked: keep going */ }
        }
      } finally {
        applying = false;
      }
      const at: Record<string, number> = {};
      for (const [k, sv] of Object.entries(data.keys)) at[k] = sv.at;
      writeJSON(this.metaKey, { owner: userId, at } satisfies SyncMeta);
      if (changedCloud) {
        const sent = new Date();
        this.sentAt = sent.getTime();
        await putSave(this.o.game, SYNC_SLOT, data, sent);
      }
    }).catch(() => { /* offline or refused: try again on the next change */ });
    this.busy = run;
    return run.then(() => appliedAny);
  }

  /** Set once the page has gone ahead without waiting any longer. */
  pageStarted = false;

  async start(): Promise<void> {
    await account.init();
    this.started = true;
    // Signing in (or into another account) later on: bring that account's data here.
    let last = account.state.userId;
    account.subscribe(s => {
      void this.listen(s.status === "signed-in" ? s.userId : null);
      if (s.status !== "signed-in" || s.userId === last) return;
      last = s.userId;
      void this.catchUp();
    });
    // Back to the page (a phone woken, a tab come back to): anything changed meanwhile.
    document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") void this.catchUp(); });
    addEventListener("online", () => void this.catchUp());
    if (account.state.status === "signed-in" && (await this.sync()) && this.pageStarted) this.arrivedLate();
  }

  /** Bring in what changed on another device, and put it to use. */
  private async catchUp(): Promise<void> {
    if (account.state.status !== "signed-in") return;
    if (await this.sync()) this.arrivedLate();
  }

  /** Hear this account's changes to this page's data from its other devices, as they're made. */
  private async listen(userId: string | null): Promise<void> {
    if (userId === this.channelFor) return;
    this.channelFor = userId;
    const sb = await supabase();
    const old = this.channel;
    this.channel = null;
    if (old) await sb?.removeChannel(old);
    if (!sb || !userId || userId !== this.channelFor) return;
    this.channel = sb
      .channel(`sync:${this.o.game}:${userId}:${Date.now().toString(36)}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "game_saves", filter: `user_id=eq.${userId}` }, p => {
        const row = (p.new ?? {}) as { game?: string; slot?: string; updated_at?: string };
        if (row.game !== this.o.game || row.slot !== SYNC_SLOT) return;
        // (this device's own change, coming back)
        if (row.updated_at && Date.parse(row.updated_at) === this.sentAt) return;
        void this.catchUp();
      })
      .subscribe();
  }

  private arrivedLate(): void {
    if (this.o.late === "reload" && !pressed) location.reload();
    else window.dispatchEvent(new CustomEvent(CLOUD_DATA_EVENT, { detail: this.o.game }));
  }
}

/** (the bookkeeping isn't a change of the player's) */
function applyingMeta(f: () => void): void {
  const was = applying;
  applying = true;
  try { f(); } finally { applying = was; }
}

/**
 * Keep this page's data in the player's account. Call it before reading saved data: for a signed-in
 * player it waits (a moment at most) for the account's newer values to arrive. Anything that comes
 * later than that is put in place and announced with `CLOUD_DATA_EVENT`.
 */
export function syncDeviceData(o: SyncOptions): Promise<void> {
  if (!accountsEnabled() || typeof window === "undefined" || syncers.has(o.game)) return Promise.resolve();
  hookStorage();
  const s = new Syncer(o);
  syncers.set(o.game, s);
  if (syncers.size === 1) {
    const flushAll = () => { for (const x of syncers.values()) x.flush(); };
    addEventListener("pagehide", flushAll);
    document.addEventListener("visibilitychange", () => { if (document.visibilityState === "hidden") flushAll(); });
  }
  if (syncers.size === 1) {
    const press = () => { pressed = true; };
    addEventListener("pointerdown", press, { capture: true, once: true });
    addEventListener("keydown", press, { capture: true, once: true });
  }
  const started = s.start().catch(() => {});
  const go = (): void => { s.pageStarted = true; };
  // Guests start straight away; a remembered sign-in waits a moment for the account's data.
  if (!hasSession()) return Promise.resolve().then(go);
  return Promise.race([started, new Promise<void>(r => setTimeout(r, o.wait ?? 4000))]).then(go);
}
