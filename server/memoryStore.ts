import type { RoomStore } from "./room.ts";

/** Room storage kept in memory (local play and tests). Values are copied like real storage would. */
export class MemoryStore implements RoomStore {
  readonly data = new Map<string, string>();

  async get<T>(key: string): Promise<T | undefined> {
    const v = this.data.get(key);
    return v === undefined ? undefined : (JSON.parse(v) as T);
  }

  async put(entries: Record<string, unknown>): Promise<void> {
    for (const [k, v] of Object.entries(entries)) this.data.set(k, JSON.stringify(v));
  }

  async list<T>(prefix: string): Promise<Map<string, T>> {
    const out = new Map<string, T>();
    for (const [k, v] of this.data) if (k.startsWith(prefix)) out.set(k, JSON.parse(v) as T);
    return out;
  }
}
