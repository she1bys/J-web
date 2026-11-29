import {
  EDIT_BATCH, MAX_CELLS, MAX_CHAT, MAX_PLAYERS, PROTOCOL_VERSION, cleanName,
  type ClientMessage, type Look, type NetCell, type NetPlayer, type NetWorld, type ServerMessage,
} from "../src/net/protocol.ts";

/** A player's connection, whatever the transport (Cloudflare or Node WebSockets). */
export interface Conn {
  send(data: string): void;
  close(code?: number, reason?: string): void;
}

/** Durable key-value storage for one room (Durable Object storage, or a Map for local play). */
export interface RoomStore {
  get<T>(key: string): Promise<T | undefined>;
  put(entries: Record<string, unknown>): Promise<void>;
  list<T>(prefix: string): Promise<Map<string, T>>;
}

/** Block changes are stored in 16³ sections so no single stored value gets too big. */
const SECTION = 16;
const sectionKey = (x: number, y: number, z: number) =>
  `e:${Math.floor(x / SECTION)},${Math.floor(y / SECTION)},${Math.floor(z / SECTION)}`;

interface Member extends NetPlayer {
  conn: Conn;
  /** Rate limits: tokens refill every second. */
  editBudget: number;
  chatBudget: number;
}

const EDITS_PER_SECOND = 3000;
const CHATS_PER_SECOND = 4;
const SAVE_DELAY_MS = 2000;

const num = (v: unknown, fallback = 0) => (typeof v === "number" && Number.isFinite(v) ? v : fallback);
const int = (v: unknown) => (typeof v === "number" && Number.isInteger(v) ? v : NaN);

function cleanLook(l: unknown): Look {
  const o = (l ?? {}) as Partial<Look>;
  const pick = (v: unknown) => (Number.isInteger(v) && (v as number) >= 0 && (v as number) < 32 ? (v as number) : 0);
  return { skin: pick(o.skin), hair: pick(o.hair), outfit: pick(o.outfit), accent: pick(o.accent) };
}

function cleanWorld(w: unknown): NetWorld | null {
  const o = w as Partial<NetWorld> | undefined;
  if (!o || typeof o.mapId !== "string" || o.mapId.length > 40) return null;
  const dim = (v: unknown, max: number) => (Number.isInteger(v) && (v as number) > 0 && (v as number) <= max ? (v as number) : 0);
  const sx = dim(o.sx, 1024), sy = dim(o.sy, 256), sz = dim(o.sz, 1024);
  if (!sx || !sy || !sz) return null;
  return {
    mapId: o.mapId,
    seed: Math.floor(num(o.seed)),
    size: typeof o.size === "string" ? o.size.slice(0, 12) : undefined,
    mode: o.mode === "creative" ? "creative" : "survival",
    sx, sy, sz,
    time: ((num(o.time) % 1) + 1) % 1,
    daySeconds: Math.max(30, Math.min(7200, num(o.daySeconds, 600))),
  };
}

/**
 * One shared world. The first player to join (the host) brings the world: its map, seed and
 * the changes they'd made. After that the room keeps every block change, relays movement and
 * chat, and hands newcomers the world. It checks every message so a broken or cheating client
 * can't corrupt the world or flood the others.
 */
export class Room {
  private world: NetWorld | null = null;
  /** When `world.time` was true (ms). */
  private timeAt = 0;
  private edits = new Map<string, number>();
  private dirtySections = new Set<string>();
  private members = new Map<Conn, Member>();
  private nextId = 1;
  private loaded: Promise<void>;
  private saveTimer: ReturnType<typeof setTimeout> | null = null;
  private refill: ReturnType<typeof setInterval> | null = null;

  private store: RoomStore;
  private now: () => number;

  constructor(store: RoomStore, now: () => number = Date.now) {
    this.store = store;
    this.now = now;
    this.loaded = this.load();
  }

  get playerCount(): number {
    return [...this.members.values()].length;
  }

  private async load(): Promise<void> {
    const meta = await this.store.get<{ world: NetWorld; timeAt: number }>("world");
    if (!meta) return;
    this.world = meta.world;
    this.timeAt = meta.timeAt;
    for (const [, section] of await this.store.list<Record<string, number>>("e:")) {
      for (const [k, v] of Object.entries(section)) this.edits.set(k, v);
    }
  }

  /** Current time of day. */
  private timeNow(): number {
    const w = this.world!;
    return (w.time + (this.now() - this.timeAt) / 1000 / w.daySeconds) % 1;
  }

  private send(m: Member | Conn, msg: ServerMessage): void {
    const conn = "conn" in m ? m.conn : m;
    try {
      conn.send(JSON.stringify(msg));
    } catch {
      /* the connection is closing; `leave` will clean up */
    }
  }

  private broadcast(msg: ServerMessage, except?: Member): void {
    const data = JSON.stringify(msg);
    for (const m of this.members.values()) {
      if (m === except) continue;
      try {
        m.conn.send(data);
      } catch {
        /* closing */
      }
    }
  }

  private fail(conn: Conn, message: string): void {
    this.send(conn, { t: "error", message });
    conn.close(4000, message.slice(0, 100));
  }

  /** Handle one message from a connection. */
  async message(conn: Conn, raw: string): Promise<void> {
    await this.loaded;
    let msg: ClientMessage;
    try {
      msg = JSON.parse(raw);
    } catch {
      return;
    }
    if (!msg || typeof msg !== "object") return;
    const me = this.members.get(conn);
    if (!me) {
      if (msg.t === "hello") this.hello(conn, msg);
      return;
    }
    switch (msg.t) {
      case "move": {
        const w = this.world!;
        me.x = Math.max(-8, Math.min(w.sx + 8, num(msg.x, me.x)));
        me.y = Math.max(-64, Math.min(w.sy + 64, num(msg.y, me.y)));
        me.z = Math.max(-8, Math.min(w.sz + 8, num(msg.z, me.z)));
        me.yaw = num(msg.yaw, me.yaw);
        me.pitch = num(msg.pitch, me.pitch);
        this.broadcast({ t: "move", id: me.id, x: me.x, y: me.y, z: me.z, yaw: me.yaw, pitch: me.pitch }, me);
        break;
      }
      case "edit": {
        const cells = this.cleanCells(msg.cells, me);
        if (!cells.length) return;
        this.applyEdits(cells);
        this.broadcast({ t: "edit", by: me.id, cells }, me);
        break;
      }
      case "chat": {
        if (me.chatBudget <= 0 || typeof msg.text !== "string") return;
        me.chatBudget--;
        const text = msg.text.replace(/[\u0000-\u001f\u007f]/g, "").trim().slice(0, MAX_CHAT);
        if (text) this.broadcast({ t: "chat", from: me.id, name: me.name, text });
        break;
      }
    }
  }

  private hello(conn: Conn, msg: Extract<ClientMessage, { t: "hello" }>): void {
    if (msg.v !== PROTOCOL_VERSION) return this.fail(conn, "Please reload the game to get the latest version");
    if (this.members.size >= MAX_PLAYERS) return this.fail(conn, `This world is full (${MAX_PLAYERS} players)`);
    if (!this.world) {
      const world = cleanWorld(msg.world);
      if (!world) return this.fail(conn, "No world with that code");
      this.world = world;
      this.timeAt = this.now();
    }
    // The host's own changes join the room's (the room's copy wins where both changed a block).
    if (msg.world && Array.isArray(msg.edits)) {
      const fresh = this.cleanCells(msg.edits, null).filter(([x, y, z]) => !this.edits.has(`${x},${y},${z}`));
      this.applyEdits(fresh);
    }
    const w = this.world;
    const me: Member = {
      id: this.nextId++,
      name: cleanName(msg.name),
      look: cleanLook(msg.look),
      x: w.sx / 2, y: w.sy, z: w.sz / 2, yaw: 0, pitch: 0,
      conn,
      editBudget: EDITS_PER_SECOND,
      chatBudget: CHATS_PER_SECOND,
    };
    const others = [...this.members.values()].map(({ id, name, look, x, y, z, yaw, pitch }) => ({ id, name, look, x, y, z, yaw, pitch }));
    this.members.set(conn, me);
    this.send(me, { t: "welcome", you: me.id, world: w, time: this.timeNow(), players: others, edits: this.edits.size });
    // The saved changes, in batches.
    const all: NetCell[] = [];
    for (const [k, v] of this.edits) {
      const [x, y, z] = k.split(",").map(Number);
      all.push([x, y, z, v]);
    }
    for (let i = 0; i < all.length || i === 0; i += EDIT_BATCH) {
      this.send(me, { t: "edits", cells: all.slice(i, i + EDIT_BATCH), done: i + EDIT_BATCH >= all.length });
    }
    const { id, name, look, x, y, z, yaw, pitch } = me;
    this.broadcast({ t: "join", player: { id, name, look, x, y, z, yaw, pitch } }, me);
    this.refill ??= setInterval(() => {
      for (const m of this.members.values()) {
        m.editBudget = EDITS_PER_SECOND;
        m.chatBudget = CHATS_PER_SECOND;
      }
    }, 1000);
  }

  /** Keep only well-formed cells inside the world (and within the sender's rate limit). */
  private cleanCells(cells: unknown, by: Member | null): NetCell[] {
    if (!Array.isArray(cells) || !this.world) return [];
    const { sx, sy, sz } = this.world;
    const limit = by ? Math.min(MAX_CELLS, by.editBudget) : Infinity;
    const out: NetCell[] = [];
    for (const c of cells) {
      if (out.length >= limit) break;
      if (!Array.isArray(c) || c.length !== 4) continue;
      const [x, y, z, v] = c.map(int);
      if (!(x >= 0 && y >= 0 && z >= 0 && x < sx && y < sy && z < sz)) continue;
      if (!(v >= 0 && v < 256 * 16)) continue;
      out.push([x, y, z, v]);
    }
    if (by) by.editBudget -= out.length;
    return out;
  }

  private applyEdits(cells: NetCell[]): void {
    for (const [x, y, z, v] of cells) {
      this.edits.set(`${x},${y},${z}`, v);
      this.dirtySections.add(sectionKey(x, y, z));
    }
    if (cells.length) this.scheduleSave();
  }

  private scheduleSave(): void {
    if (this.saveTimer) return;
    this.saveTimer = setTimeout(() => void this.save(), SAVE_DELAY_MS);
  }

  /** Write the world and any changed sections to storage. */
  async save(): Promise<void> {
    if (this.saveTimer) clearTimeout(this.saveTimer);
    this.saveTimer = null;
    if (!this.world) return;
    const entries: Record<string, unknown> = { world: { world: { ...this.world, time: this.timeNow() }, timeAt: this.now() } };
    const sections = new Map<string, Record<string, number>>();
    for (const key of this.dirtySections) sections.set(key, {});
    this.dirtySections.clear();
    for (const [k, v] of this.edits) {
      const [x, y, z] = k.split(",").map(Number);
      const section = sections.get(sectionKey(x, y, z));
      if (section) section[k] = v;
    }
    for (const [key, section] of sections) entries[key] = section;
    // Storage takes at most 128 keys per write.
    const keys = Object.keys(entries);
    for (let i = 0; i < keys.length; i += 128) {
      await this.store.put(Object.fromEntries(keys.slice(i, i + 128).map(k => [k, entries[k]])));
    }
  }

  /** A connection closed. */
  leave(conn: Conn): void {
    const me = this.members.get(conn);
    if (!me) return;
    this.members.delete(conn);
    this.broadcast({ t: "leave", id: me.id });
    if (!this.members.size) {
      if (this.refill) clearInterval(this.refill);
      this.refill = null;
      void this.save();
    }
  }
}
