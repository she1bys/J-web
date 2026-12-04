import { GAME } from "../../config/game";
import { readJSON, writeJSON, removeKey } from "../../core/storage";
import type { GameMode } from "../modes";
import type { WorldSize } from "../maps";
import type { SavedInventory } from "../items/Inventory";
import type { ProgressSave } from "../progress/Achievements";

/**
 * Saved worlds, kept in this browser. A small index lists every world (for the
 * world select screen); each world's contents are stored under their own key.
 */
export interface WorldMeta {
  id: string;
  name: string;
  /** Which map generator built it (see game/maps). */
  mapId: string;
  /** Mode the world was created in (can change in game with /gamemode). */
  mode: GameMode;
  seed: number;
  /** World size across (worlds made before sizes existed are "normal"). */
  size?: WorldSize;
  /** Room code when this world has been played online (so friends can use the same code). */
  room?: string;
  created: number;
  lastPlayed: number;
  /** Last change to the world or its details (for cloud sync). */
  modified?: number;
  /** The account the world belongs to; none for worlds made as a guest. */
  owner?: string;
  /** Cloud timestamp of the copy this device last uploaded or downloaded. */
  syncedAt?: number;
}

export interface WorldRules {
  keepInventory: boolean;
  dayCycle: boolean;
  /** Friendly animals appear. */
  animals: boolean;
  /** Night creatures appear (survival). */
  nightCreatures: boolean;
}

export interface WorldSave {
  v: 2;
  mode: GameMode;
  /** Player changes as a flat list: [index, blockId, index, blockId, ...] */
  edits: number[];
  player?: { x: number; y: number; z: number; yaw: number; pitch: number; flying?: boolean };
  /** Time of day, 0–1. */
  time?: number;
  inventory?: SavedInventory;
  vitals?: { health: number; hunger: number; air: number };
  spawn?: { x: number; y: number; z: number };
  rules?: WorldRules;
  selectedSlot?: number;
  /** Chest contents, keyed by block index. */
  chests?: Record<string, SavedInventory>;
  /** Achievements, counters and how far through the tips the player is. */
  progress?: ProgressSave;
}

export const DEFAULT_RULES: WorldRules = { keepInventory: false, dayCycle: true, animals: true, nightCreatures: true };

const INDEX = `${GAME.storagePrefix}.worlds`;
const dataKey = (id: string) => `${GAME.storagePrefix}.world.${id}`;

/** Whose worlds to show: the signed-in account's plus guest worlds (null when signed out). */
let currentOwner: string | null = null;
export function setWorldOwner(owner: string | null): void {
  currentOwner = owner;
}
export const worldOwner = (): string | null => currentOwner;

type WorldListener = (kind: "saved" | "deleted", meta: WorldMeta) => void;
const listeners = new Set<WorldListener>();
/** Hear about worlds being saved or deleted (cloud sync uses this). */
export function onWorldChange(fn: WorldListener): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}
const emit = (kind: "saved" | "deleted", meta: WorldMeta | undefined) => {
  if (meta) for (const fn of listeners) fn(kind, meta);
};

/** Options for writes made by cloud sync itself, which shouldn't count as new changes. */
export interface WriteOptions { quiet?: boolean }

/** Every world on this device, whoever it belongs to. */
export function allWorlds(): WorldMeta[] {
  const list = readJSON<WorldMeta[]>(INDEX, []);
  return (Array.isArray(list) ? list : []).sort((a, b) => b.lastPlayed - a.lastPlayed);
}

/** The worlds to show: guest worlds and the signed-in player's own. */
export function listWorlds(): WorldMeta[] {
  return allWorlds().filter(w => !w.owner || w.owner === currentOwner);
}

function writeIndex(list: WorldMeta[]): void {
  writeJSON(INDEX, list);
}

export function getWorld(id: string): WorldMeta | undefined {
  return allWorlds().find(w => w.id === id);
}

export function createWorld(fields: Pick<WorldMeta, "name" | "mapId" | "mode" | "seed" | "size">): WorldMeta {
  const now = Date.now();
  const meta: WorldMeta = {
    ...fields,
    name: fields.name.trim().slice(0, 32) || "New world",
    id: `${now.toString(36)}${Math.floor(Math.random() * 1e6).toString(36)}`,
    created: now,
    lastPlayed: now,
    modified: now,
    ...(currentOwner ? { owner: currentOwner } : {}),
  };
  writeIndex([meta, ...allWorlds()]);
  emit("saved", meta);
  return meta;
}

export function updateWorldMeta(id: string, patch: Partial<WorldMeta>, o: WriteOptions = {}): void {
  const stamp = o.quiet ? {} : { modified: Date.now() };
  writeIndex(allWorlds().map(w => (w.id === id ? { ...w, ...patch, ...stamp } : w)));
  if (!o.quiet) emit("saved", getWorld(id));
}

/** Add a world from elsewhere (the cloud) exactly as it is. */
export function putWorldMeta(meta: WorldMeta): void {
  writeIndex([meta, ...allWorlds().filter(w => w.id !== meta.id)]);
}

export function deleteWorld(id: string, o: WriteOptions = {}): void {
  const meta = getWorld(id);
  writeIndex(allWorlds().filter(w => w.id !== id));
  removeKey(dataKey(id));
  if (!o.quiet) emit("deleted", meta);
}

export function loadWorld(id: string): WorldSave | null {
  const s = readJSON<WorldSave | null>(dataKey(id), null);
  return s && s.v === 2 ? s : null;
}

export function saveWorld(id: string, save: WorldSave, o: WriteOptions = {}): void {
  writeJSON(dataKey(id), save);
  if (o.quiet) return;
  // Joined friends' worlds ("net-…") aren't in the list, so they never reach the cloud.
  if (getWorld(id)) updateWorldMeta(id, {});
}

/** Turn saves from the older one-save-per-map version into worlds, once. */
export function migrateLegacySaves(maps: readonly { id: string; name: string; seed: number }[]): void {
  const done = `${GAME.storagePrefix}.migrated`;
  if (readJSON(done, false)) return;
  for (const m of maps) {
    const key = `${GAME.storagePrefix}.map.${m.id}`;
    const old = readJSON<{ v: 1; edits: number[]; player?: WorldSave["player"]; letters: number[]; time?: number } | null>(key, null);
    if (!old || old.v !== 1) continue;
    const meta = createWorld({ name: m.name, mapId: m.id, mode: "creative", seed: m.seed });
    saveWorld(meta.id, { v: 2, mode: "creative", edits: old.edits, player: old.player, time: old.time });
    removeKey(key);
  }
  writeJSON(done, true);
}

export const randomSeed = (): number => Math.floor(Math.random() * 2_000_000_000);

/** Turn typed text into a seed: numbers are used as-is, words are hashed. */
export function seedFromText(text: string): number {
  const t = text.trim();
  if (!t) return randomSeed();
  if (/^-?\d+$/.test(t)) return Number(t) | 0;
  let h = 0;
  for (const ch of t) h = (Math.imul(h, 31) + ch.charCodeAt(0)) | 0;
  return h;
}
