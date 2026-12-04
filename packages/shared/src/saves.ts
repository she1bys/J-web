import { account, friendlyError, supabase } from "./account";

/** One saved thing in the cloud: a game's world, settings, progress… (`game_saves` table). */
export interface CloudSave<T = unknown> {
  game: string;
  slot: string;
  data: T;
  updated_at: string;
}

/** Cloud saves need an account; this says whether they're available right now. */
export const cloudSavesReady = (): boolean => account.state.status === "signed-in";

async function client() {
  const sb = await supabase();
  if (!sb || !account.state.userId) throw new Error("Sign in to save to the cloud");
  return { sb, userId: account.state.userId };
}

/** Every save for a game (without their contents, which can be big). */
export async function listSaves(game: string): Promise<Omit<CloudSave, "data">[]> {
  const { sb } = await client();
  const { data, error } = await sb.from("game_saves").select("game, slot, updated_at").eq("game", game).order("updated_at", { ascending: false });
  if (error) throw new Error(friendlyError(error));
  return data ?? [];
}

export async function getSave<T>(game: string, slot: string): Promise<CloudSave<T> | null> {
  const { sb } = await client();
  const { data, error } = await sb.from("game_saves").select("game, slot, data, updated_at").eq("game", game).eq("slot", slot).maybeSingle();
  if (error) throw new Error(friendlyError(error));
  return (data as CloudSave<T> | null) ?? null;
}

/** Store (or replace) a save. Returns its new timestamp. */
export async function putSave(game: string, slot: string, data: unknown, updatedAt = new Date()): Promise<string> {
  const { sb, userId } = await client();
  const updated_at = updatedAt.toISOString();
  const { error } = await sb.from("game_saves").upsert({ user_id: userId, game, slot, data, updated_at }, { onConflict: "user_id,game,slot" });
  if (error) throw new Error(friendlyError(error));
  return updated_at;
}

export async function deleteSave(game: string, slot: string): Promise<void> {
  const { sb } = await client();
  const { error } = await sb.from("game_saves").delete().eq("game", game).eq("slot", slot);
  if (error) throw new Error(friendlyError(error));
}
