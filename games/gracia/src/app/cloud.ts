import { account, deleteSave, getSave, listSaves, putSave } from "@joanagame/shared";
import {
  allWorlds, deleteWorld, getWorld, loadWorld, onWorldChange, putWorldMeta, saveWorld, setWorldOwner, updateWorldMeta,
  type WorldMeta, type WorldSave,
} from "../game/world/WorldStore";

/** The id this game uses on the platform (cloud saves, play time, recent activity). */
export const GAME_ID = "gracia";

/** What one cloud save slot holds: a world's details and its contents. */
interface CloudWorld {
  meta: WorldMeta;
  save: WorldSave | null;
}

export type SyncStatus = "off" | "syncing" | "synced" | "offline" | "error";

/** While playing, upload at most this often; leaving the game uploads straight away. */
const UPLOAD_DELAY = 20_000;

const changedSinceSync = (w: WorldMeta) => (w.modified ?? w.lastPlayed) > (w.syncedAt ?? 0);
/** Strip the fields that only make sense on this device. */
const portable = ({ owner: _o, syncedAt: _s, ...meta }: WorldMeta): WorldMeta => meta;

/**
 * Keeps the signed-in player's worlds in their account (one cloud slot per world), so they
 * show up on every device. Guest worlds join the account the first time someone signs in here.
 * Everything still works offline: changes wait on this device and go up on the next sync.
 */
export class CloudSync {
  status: SyncStatus = "off";
  onChange: (() => void) | null = null;
  private user: string | null = null;
  private pending = new Set<string>();
  private timer = 0;
  private running: Promise<void> | null = null;

  constructor() {
    onWorldChange((kind, meta) => {
      if (!this.user || (meta.owner && meta.owner !== this.user)) return;
      if (kind === "deleted") {
        this.pending.delete(meta.id);
        if (meta.syncedAt) void deleteSave(GAME_ID, meta.id).catch(() => {});
        return;
      }
      this.pending.add(meta.id);
      if (!this.timer) this.timer = window.setTimeout(() => void this.flush(), UPLOAD_DELAY);
    });
    addEventListener("online", () => void this.sync());
    // Last chance to upload when the page is hidden or closed.
    document.addEventListener("visibilitychange", () => {
      if (document.visibilityState === "hidden") void this.flush();
    });
  }

  /** Follow the account: sync when someone signs in, stop when they sign out. */
  setUser(userId: string | null): void {
    if (userId === this.user) return;
    this.user = userId;
    setWorldOwner(userId);
    clearTimeout(this.timer);
    this.timer = 0;
    this.pending.clear();
    if (userId) void this.sync();
    else this.setStatus("off");
  }

  private setStatus(s: SyncStatus): void {
    this.status = s;
    this.onChange?.();
  }

  /** Bring this device and the cloud up to date, both ways. */
  sync(): Promise<void> {
    if (!this.user) return Promise.resolve();
    this.running ??= this.run().finally(() => (this.running = null));
    return this.running;
  }

  private async run(): Promise<void> {
    const user = this.user!;
    if (!navigator.onLine) return this.setStatus("offline");
    this.setStatus("syncing");
    try {
      const cloud = await listSaves(GAME_ID);
      const cloudTimes = new Map(cloud.map(c => [c.slot, Date.parse(c.updated_at)]));
      const local = allWorlds().filter(w => !w.owner || w.owner === user);

      // Newer in the cloud: download.
      for (const [id, at] of cloudTimes) {
        const here = local.find(w => w.id === id);
        if (here && (here.syncedAt ?? 0) >= at) continue;
        if (here && changedSinceSync(here) && (here.modified ?? 0) > at) continue; // ours is newer: it goes up below
        const c = await getSave<CloudWorld>(GAME_ID, id);
        if (!c?.data?.meta || this.user !== user) continue;
        if (c.data.save) saveWorld(id, c.data.save, { quiet: true });
        putWorldMeta({ ...portable(c.data.meta), id, owner: user, syncedAt: Date.parse(c.updated_at) });
      }

      // Re-read: downloads above changed the list.
      for (const w of allWorlds().filter(x => !x.owner || x.owner === user)) {
        if (!cloudTimes.has(w.id) && w.owner === user && w.syncedAt && !changedSinceSync(w)) {
          // Deleted on another device.
          deleteWorld(w.id, { quiet: true });
        } else if (!cloudTimes.has(w.id) || changedSinceSync(w)) {
          this.pending.add(w.id);
        }
      }
      await this.flush();
      this.setStatus("synced");
    } catch {
      this.setStatus(navigator.onLine ? "error" : "offline");
    }
  }

  /** Upload every world changed since the last upload. */
  async flush(): Promise<void> {
    clearTimeout(this.timer);
    this.timer = 0;
    const user = this.user;
    if (!user || !navigator.onLine) return;
    const ids = [...this.pending];
    this.pending.clear();
    for (const id of ids) {
      const meta = getWorld(id);
      if (!meta || (meta.owner && meta.owner !== user)) continue;
      try {
        const data: CloudWorld = { meta: portable(meta), save: loadWorld(id) };
        const at = await putSave(GAME_ID, id, data, new Date(meta.modified ?? meta.lastPlayed));
        updateWorldMeta(id, { owner: user, syncedAt: Date.parse(at) }, { quiet: true });
      } catch {
        this.pending.add(id); // try again next time
      }
    }
  }
}

/** True when a world is saved to the signed-in account. */
export const isInCloud = (w: WorldMeta): boolean => !!w.owner && w.owner === account.state.userId && !!w.syncedAt;
