import { beforeEach, describe, expect, it, vi } from "vitest";

// A pretend cloud: slot → { data, updated_at }.
const cloud = new Map<string, { data: unknown; updated_at: string }>();
vi.mock("@joanagame/shared", () => ({
  account: { state: { userId: "u1" } },
  listSaves: async () => [...cloud].map(([slot, c]) => ({ game: "gracia", slot, updated_at: c.updated_at })),
  getSave: async (_g: string, slot: string) => (cloud.has(slot) ? { game: "gracia", slot, ...cloud.get(slot)! } : null),
  putSave: async (_g: string, slot: string, data: unknown, at: Date) => {
    const updated_at = new Date(Math.max(at.getTime(), Date.now())).toISOString();
    cloud.set(slot, { data: JSON.parse(JSON.stringify(data)), updated_at });
    return updated_at;
  },
  deleteSave: async (_g: string, slot: string) => void cloud.delete(slot),
}));

const { CloudSync } = await import("../src/app/cloud");
const WS = await import("../src/game/world/WorldStore");

function freshDevice(): void {
  const store = new Map<string, string>();
  (globalThis as Record<string, unknown>).localStorage = {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => void store.set(k, v),
    removeItem: (k: string) => void store.delete(k),
  };
  WS.setWorldOwner(null);
}

beforeEach(() => {
  Object.assign(globalThis, {
    window: globalThis,
    addEventListener: () => {},
    document: { addEventListener: () => {}, visibilityState: "visible" },
  });
  Object.defineProperty(globalThis, "navigator", { value: { onLine: true }, configurable: true });
  cloud.clear();
  freshDevice();
});

describe("world owners", () => {
  it("shows guest worlds and the signed-in player's, but hides other accounts' worlds", () => {
    const guest = WS.createWorld({ name: "Guest", mapId: "meadow", mode: "survival", seed: 1 });
    WS.setWorldOwner("u1");
    const mine = WS.createWorld({ name: "Mine", mapId: "meadow", mode: "survival", seed: 2 });
    expect(mine.owner).toBe("u1");
    expect(WS.listWorlds().map(w => w.name).sort()).toEqual(["Guest", "Mine"]);
    WS.setWorldOwner("u2");
    expect(WS.listWorlds().map(w => w.id)).toEqual([guest.id]);
    WS.setWorldOwner(null);
    expect(WS.listWorlds().map(w => w.id)).toEqual([guest.id]);
    expect(WS.allWorlds()).toHaveLength(2);
  });

  it("reports saves and deletes, except quiet ones", () => {
    const seen: string[] = [];
    const off = WS.onWorldChange((kind, m) => seen.push(`${kind}:${m.name}`));
    const w = WS.createWorld({ name: "A", mapId: "meadow", mode: "survival", seed: 1 });
    WS.saveWorld(w.id, { v: 2, mode: "survival", edits: [] });
    WS.saveWorld(w.id, { v: 2, mode: "survival", edits: [] }, { quiet: true });
    WS.saveWorld("net-ABC234", { v: 2, mode: "survival", edits: [] }); // a friend's world: not ours
    WS.deleteWorld(w.id);
    off();
    expect(seen).toEqual(["saved:A", "saved:A", "deleted:A"]);
  });
});

describe("cloud sync", () => {
  it("uploads guest worlds on sign-in and brings them to another device", async () => {
    const w = WS.createWorld({ name: "Castle", mapId: "desert", mode: "creative", seed: 7 });
    WS.saveWorld(w.id, { v: 2, mode: "creative", edits: [1, 2, 3, 4] });
    const a = new CloudSync();
    a.setUser("u1");
    await a.sync();
    expect(cloud.has(w.id)).toBe(true);
    expect(WS.getWorld(w.id)?.owner).toBe("u1");
    expect(a.status).toBe("synced");

    freshDevice();
    const b = new CloudSync();
    b.setUser("u1");
    await b.sync();
    expect(WS.listWorlds().map(x => x.name)).toEqual(["Castle"]);
    expect(WS.loadWorld(w.id)?.edits).toEqual([1, 2, 3, 4]);
    // Nothing changed here, so nothing goes back up.
    const before = cloud.get(w.id)!.updated_at;
    await b.sync();
    expect(cloud.get(w.id)!.updated_at).toBe(before);
  });

  it("removes a world deleted on another device, and deletes from the cloud when deleted here", async () => {
    const a = new CloudSync();
    a.setUser("u1");
    const w = WS.createWorld({ name: "Old", mapId: "meadow", mode: "survival", seed: 3 });
    await a.sync();
    expect(cloud.has(w.id)).toBe(true);
    cloud.delete(w.id); // deleted elsewhere
    await a.sync();
    expect(WS.getWorld(w.id)).toBeUndefined();

    const v = WS.createWorld({ name: "New", mapId: "meadow", mode: "survival", seed: 4 });
    await a.sync();
    WS.deleteWorld(v.id);
    await Promise.resolve();
    expect(cloud.has(v.id)).toBe(false);
  });

  it("keeps a world changed here while offline and uploads it later", async () => {
    const a = new CloudSync();
    a.setUser("u1");
    const w = WS.createWorld({ name: "Trip", mapId: "meadow", mode: "survival", seed: 5 });
    await a.sync();
    (navigator as { onLine: boolean }).onLine = false;
    await new Promise(r => setTimeout(r, 5));
    WS.saveWorld(w.id, { v: 2, mode: "survival", edits: [9, 9] });
    await a.sync();
    expect(a.status).toBe("offline");
    (navigator as { onLine: boolean }).onLine = true;
    await a.sync();
    expect((cloud.get(w.id)!.data as { save: { edits: number[] } }).save.edits).toEqual([9, 9]);
  });
});
