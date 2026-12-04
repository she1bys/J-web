/**
 * The multiplayer server on Cloudflare: a Worker that sends each room code to its own
 * Durable Object, which keeps that world's changes and relays players' messages.
 * Deploy with `npx wrangler deploy` from this folder (see docs/MULTIPLAYER.md).
 */
import { isRoomCode } from "../src/net/protocol.ts";
import { Room, type RoomStore } from "./room.ts";

// The few Cloudflare types this file uses (so the game's build doesn't need theirs).
interface DurableObjectStorage {
  get<T>(key: string): Promise<T | undefined>;
  put(entries: Record<string, unknown>): Promise<void>;
  list<T>(options: { prefix: string }): Promise<Map<string, T>>;
}
interface DurableObjectState { storage: DurableObjectStorage }
interface DurableObjectNamespace {
  idFromName(name: string): unknown;
  get(id: unknown): { fetch(req: Request): Promise<Response> };
}
interface Env { ROOMS: DurableObjectNamespace }
declare const WebSocketPair: { new (): { 0: WebSocket; 1: WebSocket } };
type ServerSocket = WebSocket & { accept(): void };

export default {
  async fetch(req: Request, env: Env): Promise<Response> {
    const url = new URL(req.url);
    const code = /^\/room\/([A-Z0-9]+)$/.exec(url.pathname)?.[1];
    if (code && isRoomCode(code)) {
      if (req.headers.get("Upgrade") !== "websocket") return new Response("Expected a WebSocket", { status: 426 });
      return env.ROOMS.get(env.ROOMS.idFromName(code)).fetch(req);
    }
    return new Response("Gracia multiplayer server\n", { headers: { "access-control-allow-origin": "*" } });
  },
};

export class WorldRoom {
  private room: Room;

  constructor(state: DurableObjectState) {
    const s = state.storage;
    const store: RoomStore = {
      get: k => s.get(k),
      put: e => s.put(e),
      list: prefix => s.list({ prefix }),
    };
    this.room = new Room(store);
  }

  async fetch(_req: Request): Promise<Response> {
    const pair = new WebSocketPair();
    const client = pair[0];
    const server = pair[1] as ServerSocket;
    server.accept();
    const conn = { send: (d: string) => server.send(d), close: (c?: number, r?: string) => server.close(c, r) };
    server.addEventListener("message", e => void this.room.message(conn, typeof e.data === "string" ? e.data : ""));
    server.addEventListener("close", () => this.room.leave(conn));
    server.addEventListener("error", () => this.room.leave(conn));
    return new Response(null, { status: 101, webSocket: client } as ResponseInit & { webSocket: WebSocket });
  }
}
