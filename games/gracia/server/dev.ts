/**
 * Multiplayer server for playing on your own network (or testing): `npm run server`.
 * Worlds live in memory and are lost when it stops. For a real server use the Cloudflare
 * version (server/worker.ts, see docs/MULTIPLAYER.md).
 */
import { createServer } from "node:http";
import { WebSocketServer, type WebSocket } from "ws";
import { isRoomCode } from "../src/net/protocol.ts";
import { MemoryStore } from "./memoryStore.ts";
import { Room } from "./room.ts";

const PORT = Number(process.env.PORT ?? 8787);
const rooms = new Map<string, Room>();

const http = createServer((_req, res) => {
  res.writeHead(200, { "content-type": "text/plain", "access-control-allow-origin": "*" });
  res.end("Gracia multiplayer server\n");
});
const wss = new WebSocketServer({ noServer: true, maxPayload: 1 << 20 });

http.on("upgrade", (req, socket, head) => {
  const code = /^\/room\/([A-Z0-9]+)$/.exec(new URL(req.url ?? "/", "http://x").pathname)?.[1] ?? "";
  if (!isRoomCode(code)) {
    socket.destroy();
    return;
  }
  wss.handleUpgrade(req, socket, head, (ws: WebSocket) => {
    let room = rooms.get(code);
    if (!room) rooms.set(code, (room = new Room(new MemoryStore())));
    const conn = { send: (d: string) => ws.send(d), close: (c?: number, r?: string) => ws.close(c, r) };
    ws.on("message", data => void room.message(conn, data.toString()));
    ws.on("close", () => room.leave(conn));
  });
});

http.listen(PORT, () => {
  console.log(`Gracia multiplayer server on ws://localhost:${PORT}`);
  console.log(`In the game: Play → Join a friend → Server: ws://<this computer's address>:${PORT}`);
});
