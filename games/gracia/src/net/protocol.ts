/**
 * Messages between the game and the multiplayer server, as JSON. Shared by both sides,
 * so keep this file free of browser and server code.
 */

/** Bump when messages change in a way old clients can't understand. */
export const PROTOCOL_VERSION = 1;
export const MAX_PLAYERS = 8;
export const MAX_NAME = 16;
export const MAX_CHAT = 200;
/** Edited cells per "edit" message, and per batch of edits sent to someone joining. */
export const MAX_CELLS = 4096;
export const EDIT_BATCH = 20000;

export interface Look { skin: number; hair: number; outfit: number; accent: number }

/** What everyone needs to build the same world: the rest comes from the seed. */
export interface NetWorld {
  mapId: string;
  seed: number;
  size?: string;
  mode: "survival" | "creative";
  sx: number; sy: number; sz: number;
  /** Time of day (0–1) when `timeAt` (ms since 1970) was recorded, and the length of a day. */
  time: number;
  daySeconds: number;
}

/** One changed block: x, y, z, id + meta × 256. */
export type NetCell = [number, number, number, number];

export interface NetPlayer {
  id: number;
  name: string;
  look: Look;
  x: number; y: number; z: number;
  yaw: number; pitch: number;
}

export type ClientMessage =
  /** First message. The world is only used when the room doesn't exist yet (the host creates it). */
  | { t: "hello"; v: number; name: string; look: Look; world?: NetWorld; edits?: NetCell[] }
  | { t: "move"; x: number; y: number; z: number; yaw: number; pitch: number }
  | { t: "edit"; cells: NetCell[] }
  | { t: "chat"; text: string };

export type ServerMessage =
  | { t: "welcome"; you: number; world: NetWorld; time: number; players: NetPlayer[]; edits: number }
  /** Saved block changes for someone joining, in batches; `done` on the last one. */
  | { t: "edits"; cells: NetCell[]; done: boolean }
  | { t: "join"; player: NetPlayer }
  | { t: "leave"; id: number }
  | { t: "move"; id: number; x: number; y: number; z: number; yaw: number; pitch: number }
  | { t: "edit"; by: number; cells: NetCell[] }
  | { t: "chat"; from: number; name: string; text: string }
  | { t: "error"; message: string };

/** Room codes: 6 letters and digits, without ones that look alike (0/O, 1/I/L). */
export const CODE_CHARS = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
export const isRoomCode = (s: string): boolean => new RegExp(`^[${CODE_CHARS}]{6}$`).test(s);

export function randomRoomCode(rand: () => number = Math.random): string {
  let s = "";
  for (let i = 0; i < 6; i++) s += CODE_CHARS[Math.floor(rand() * CODE_CHARS.length)];
  return s;
}

/** Clean up a display name: printable characters only, trimmed, not too long. */
export function cleanName(name: unknown): string {
  const s = typeof name === "string" ? name.replace(/[^\p{L}\p{N} _.\-']/gu, "").trim().slice(0, MAX_NAME) : "";
  return s || "Player";
}
