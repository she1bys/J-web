import {
  PROTOCOL_VERSION, type ClientMessage, type Look, type NetCell, type NetPlayer, type NetWorld, type ServerMessage,
} from "./protocol";

export interface JoinOptions {
  /** Server address, e.g. wss://gracia-server.you.workers.dev */
  server: string;
  code: string;
  name: string;
  look: Look;
  /** Hosting: the world to share (used if the room is new) and its changes so far. */
  world?: NetWorld;
  edits?: NetCell[];
}

type Handlers = {
  edit: (by: number, cells: NetCell[]) => void;
  join: (p: NetPlayer) => void;
  leave: (id: number) => void;
  move: (m: Extract<ServerMessage, { t: "move" }>) => void;
  chat: (name: string, text: string, from: number) => void;
  closed: (reason: string) => void;
};

/** Turn what a person typed into a WebSocket URL ("my-server.dev" → "wss://my-server.dev"). */
export function serverUrl(input: string): string {
  let s = input.trim().replace(/\/+$/, "");
  if (/^https?:\/\//i.test(s)) s = s.replace(/^http/i, "ws");
  else if (!/^wss?:\/\//i.test(s)) s = (/^(localhost|127\.|192\.168\.|10\.)/.test(s) ? "ws://" : "wss://") + s;
  return s;
}

/**
 * A connection to a shared world. `connect` resolves once the server has sent the world and
 * all its changes; after that, set handlers with `on` and send with `move`, `edit`, `chat`.
 */
export class NetSession {
  readonly you: number;
  readonly world: NetWorld;
  /** Time of day when we joined. */
  readonly time: number;
  readonly players: NetPlayer[];
  /** The world's saved changes, as received. */
  readonly edits: NetCell[];
  readonly code: string;
  private handlers: Partial<Handlers> = {};
  private lastMove = 0;
  private open = true;
  /** Edits made before the game had set up its handlers. */
  private early: Extract<ServerMessage, { t: "edit" }>[] = [];

  private constructor(private ws: WebSocket, code: string, welcome: Extract<ServerMessage, { t: "welcome" }>, edits: NetCell[]) {
    this.code = code;
    this.you = welcome.you;
    this.world = welcome.world;
    this.time = welcome.time;
    this.players = welcome.players;
    this.edits = edits;
    ws.onmessage = e => this.receive(JSON.parse(String(e.data)) as ServerMessage);
    ws.onclose = e => {
      this.open = false;
      this.handlers.closed?.(e.reason || "Disconnected from the server");
    };
  }

  static connect(o: JoinOptions, timeoutMs = 15000): Promise<NetSession> {
    return new Promise((resolve, reject) => {
      let ws: WebSocket;
      try {
        ws = new WebSocket(`${serverUrl(o.server)}/room/${o.code}`);
      } catch {
        reject(new Error("That server address doesn't look right"));
        return;
      }
      let welcome: Extract<ServerMessage, { t: "welcome" }> | null = null;
      const edits: NetCell[] = [];
      const done = (err?: string) => {
        clearTimeout(timer);
        if (err) {
          ws.onclose = ws.onerror = ws.onmessage = null;
          try {
            ws.close();
          } catch {
            /* already closed */
          }
          reject(new Error(err));
        }
      };
      const timer = setTimeout(() => done("The server didn't answer"), timeoutMs);
      ws.onopen = () => {
        const hello: ClientMessage = { t: "hello", v: PROTOCOL_VERSION, name: o.name, look: o.look, world: o.world, edits: o.edits };
        ws.send(JSON.stringify(hello));
      };
      ws.onerror = () => done("Couldn't reach the server");
      ws.onclose = e => done(e.reason || "Couldn't reach the server");
      ws.onmessage = e => {
        const msg = JSON.parse(String(e.data)) as ServerMessage;
        if (msg.t === "error") return done(msg.message);
        if (msg.t === "welcome") welcome = msg;
        else if (msg.t === "edits" && welcome) {
          for (const c of msg.cells) edits.push(c);
          if (msg.done) {
            done();
            resolve(new NetSession(ws, o.code, welcome, edits));
          }
        }
      };
    });
  }

  get connected(): boolean {
    return this.open;
  }

  on<K extends keyof Handlers>(event: K, fn: Handlers[K]): void {
    this.handlers[event] = fn;
    if (event === "edit") for (const m of this.early.splice(0)) this.handlers.edit?.(m.by, m.cells);
  }

  private receive(msg: ServerMessage): void {
    const h = this.handlers;
    switch (msg.t) {
      case "edit":
        if (h.edit) h.edit(msg.by, msg.cells);
        else this.early.push(msg);
        break;
      case "join":
        this.players.push(msg.player);
        h.join?.(msg.player);
        break;
      case "leave": {
        const i = this.players.findIndex(p => p.id === msg.id);
        if (i >= 0) this.players.splice(i, 1);
        h.leave?.(msg.id);
        break;
      }
      case "move":
        h.move?.(msg);
        break;
      case "chat":
        h.chat?.(msg.name, msg.text, msg.from);
        break;
    }
  }

  private send(m: ClientMessage): void {
    if (this.open && this.ws.readyState === WebSocket.OPEN) this.ws.send(JSON.stringify(m));
  }

  /** Where you are (sent at most 10 times a second). */
  move(x: number, y: number, z: number, yaw: number, pitch: number, now = performance.now()): void {
    if (now - this.lastMove < 100) return;
    this.lastMove = now;
    const r = (v: number) => Math.round(v * 100) / 100;
    this.send({ t: "move", x: r(x), y: r(y), z: r(z), yaw: r(yaw), pitch: r(pitch) });
  }

  edit(cells: NetCell[]): void {
    for (let i = 0; i < cells.length; i += 4096) this.send({ t: "edit", cells: cells.slice(i, i + 4096) });
  }

  chat(text: string): void {
    this.send({ t: "chat", text });
  }

  close(): void {
    this.open = false;
    this.ws.onclose = null;
    this.ws.close();
  }
}
