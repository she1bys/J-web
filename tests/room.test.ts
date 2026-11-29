import { describe, expect, it } from "vitest";
import { Room, type Conn } from "../server/room.ts";
import { MemoryStore } from "../server/memoryStore.ts";
import { PROTOCOL_VERSION, cleanName, isRoomCode, randomRoomCode, type NetWorld, type ServerMessage } from "../src/net/protocol";

const WORLD: NetWorld = { mapId: "meadow", seed: 7, mode: "survival", sx: 80, sy: 40, sz: 80, time: 0.2, daySeconds: 600 };
const look = { skin: 0, hair: 0, outfit: 0, accent: 0 };

/** A fake connection that records what it's sent. */
function conn() {
  const got: ServerMessage[] = [];
  const c: Conn & { got: ServerMessage[]; closed: boolean } = {
    got,
    closed: false,
    send: d => void got.push(JSON.parse(d)),
    close: () => void (c.closed = true),
  };
  return c;
}
const hello = (extra: object = {}) => JSON.stringify({ t: "hello", v: PROTOCOL_VERSION, name: "Ana", look, ...extra });

describe("multiplayer room", () => {
  it("the host creates the world; a friend joins and gets it with the changes so far", async () => {
    const room = new Room(new MemoryStore());
    const host = conn();
    await room.message(host, hello({ world: WORLD, edits: [[1, 2, 3, 5]] }));
    expect(host.got[0]).toMatchObject({ t: "welcome", you: 1, world: { mapId: "meadow", seed: 7 } });

    await room.message(host, JSON.stringify({ t: "edit", cells: [[4, 5, 6, 0], [999, 0, 0, 1]] }));
    const friend = conn();
    await room.message(friend, hello({ name: "Bo" }));
    const welcome = friend.got[0];
    expect(welcome).toMatchObject({ t: "welcome", you: 2, edits: 2, players: [{ id: 1, name: "Ana" }] });
    const batch = friend.got[1] as Extract<ServerMessage, { t: "edits" }>;
    expect(batch.done).toBe(true);
    expect(batch.cells).toEqual(expect.arrayContaining([[1, 2, 3, 5], [4, 5, 6, 0]]));
    expect(batch.cells.length).toBe(2); // the out-of-bounds cell was dropped
    expect(host.got.at(-1)).toMatchObject({ t: "join", player: { id: 2, name: "Bo" } });
  });

  it("joining a code nobody has hosted fails", async () => {
    const room = new Room(new MemoryStore());
    const c = conn();
    await room.message(c, hello());
    expect(c.got[0]).toMatchObject({ t: "error" });
    expect(c.closed).toBe(true);
  });

  it("relays moves, edits and chat to everyone else, and says when someone leaves", async () => {
    const room = new Room(new MemoryStore());
    const a = conn(), b = conn();
    await room.message(a, hello({ world: WORLD }));
    await room.message(b, hello());
    a.got.length = b.got.length = 0;
    await room.message(a, JSON.stringify({ t: "move", x: 10, y: 20, z: 30, yaw: 1, pitch: 0 }));
    await room.message(a, JSON.stringify({ t: "edit", cells: [[1, 1, 1, 3]] }));
    await room.message(a, JSON.stringify({ t: "chat", text: "  hi\u0007 there " }));
    expect(a.got).toEqual([{ t: "chat", from: 1, name: "Ana", text: "hi there" }]);
    expect(b.got).toEqual([
      { t: "move", id: 1, x: 10, y: 20, z: 30, yaw: 1, pitch: 0 },
      { t: "edit", by: 1, cells: [[1, 1, 1, 3]] },
      { t: "chat", from: 1, name: "Ana", text: "hi there" },
    ]);
    room.leave(a);
    expect(b.got.at(-1)).toEqual({ t: "leave", id: 1 });
    room.leave(b);
  });

  it("keeps the world when everyone has left (saved in sections)", async () => {
    const store = new MemoryStore();
    const room = new Room(store);
    const a = conn();
    await room.message(a, hello({ world: WORLD }));
    await room.message(a, JSON.stringify({ t: "edit", cells: [[1, 1, 1, 3], [40, 30, 70, 7]] }));
    room.leave(a);
    await room.save();
    expect([...store.data.keys()].filter(k => k.startsWith("e:")).length).toBe(2);

    const again = new Room(store); // e.g. the server restarted
    const b = conn();
    await again.message(b, hello());
    expect(b.got[0]).toMatchObject({ t: "welcome", edits: 2 });
    again.leave(b);
  });

  it("refuses old clients and full rooms", async () => {
    const room = new Room(new MemoryStore());
    const old = conn();
    await room.message(old, JSON.stringify({ t: "hello", v: 0, name: "x", look, world: WORLD }));
    expect(old.closed).toBe(true);
    const conns = [];
    for (let i = 0; i < 9; i++) {
      const c = conn();
      await room.message(c, hello({ world: WORLD }));
      conns.push(c);
    }
    expect(conns[8].got[0]).toMatchObject({ t: "error" });
    for (const c of conns) room.leave(c);
  });

  it("codes and names are cleaned up", () => {
    const code = randomRoomCode();
    expect(isRoomCode(code)).toBe(true);
    expect(isRoomCode("ABC10O")).toBe(false);
    expect(cleanName("  <b>Jo</b>ana!!  ")).toBe("bJobana");
    expect(cleanName("")).toBe("Player");
  });
});
