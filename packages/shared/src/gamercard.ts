/**
 * Gamercards: what a player says about themselves on their card, beside their picture and name: a
 * short motto, a favourite game, and the colour of the card (one of the dashboard's themes). They
 * live on the player's row in `profiles` (0014_cards_rarity_reactions.sql); without that, every
 * card is plain and saving says so.
 */
import { account, friendlyError, supabase } from "./account";
import { accountsEnabled } from "./config";

export interface CardInfo {
  motto: string | null;
  favGame: string | null;
  color: string | null;
}

export const EMPTY_CARD: CardInfo = { motto: null, favGame: null, color: null };
/** The longest a motto can be. */
export const MOTTO_MAX = 60;

/** The card colours on offer: a name, and the two ends of its gradient. */
export const CARD_COLORS: { id: string; name: string; from: string; to: string }[] = [
  { id: "green", name: "Green", from: "#6cc02a", to: "#2f7d14" },
  { id: "blue", name: "Blue", from: "#3fa3e8", to: "#1d5f9a" },
  { id: "orange", name: "Orange", from: "#f39a2b", to: "#c4561a" },
  { id: "purple", name: "Purple", from: "#9b6be0", to: "#5a3699" },
  { id: "red", name: "Red", from: "#e2574c", to: "#9b2620" },
  { id: "pink", name: "Pink", from: "#ef7fb5", to: "#b23d79" },
  { id: "teal", name: "Teal", from: "#35c2b0", to: "#17766b" },
  { id: "silver", name: "Silver", from: "#9aa3a9", to: "#5b6368" },
  { id: "black", name: "Black", from: "#4a5257", to: "#1c2124" },
];

export function cardColor(id: string | null | undefined): (typeof CARD_COLORS)[number] | null {
  return CARD_COLORS.find(c => c.id === id) ?? null;
}

/** False once the columns turned out to be missing (0014 not run): stop asking. */
let there = true;
const noColumn = (e: { code?: string; message?: string } | null): boolean =>
  !!e && (e.code === "42703" || e.code === "PGRST204" || /column .* does not exist|could not find .* column/i.test(e.message ?? ""));

const kept = new Map<string, { at: number; card: CardInfo }>();
const KEEP_MS = 2 * 60e3;

interface Row { id: string; motto: string | null; fav_game: string | null; card_color: string | null }
const toCard = (r: Row): CardInfo => ({ motto: r.motto?.trim() || null, favGame: r.fav_game || null, color: r.card_color || null });

/** Gamercards for these players (plain ones when the database hasn't got them). */
export async function cardsOf(ids: string[], fresh = false): Promise<Map<string, CardInfo>> {
  const out = new Map<string, CardInfo>();
  const want: string[] = [];
  for (const id of new Set(ids)) {
    const k = kept.get(id);
    if (k && !fresh && Date.now() - k.at < KEEP_MS) out.set(id, k.card);
    else want.push(id);
  }
  if (!want.length || !there || !accountsEnabled()) {
    for (const id of want) out.set(id, EMPTY_CARD);
    return out;
  }
  const sb = await supabase();
  if (!sb) return out;
  const { data, error } = await sb.from("profiles").select("id, motto, fav_game, card_color").in("id", want.slice(0, 100));
  if (noColumn(error)) there = false;
  const rows = error ? [] : ((data ?? []) as Row[]);
  for (const id of want) {
    const r = rows.find(x => x.id === id);
    const card = r ? toCard(r) : EMPTY_CARD;
    if (!error) kept.set(id, { at: Date.now(), card });
    out.set(id, card);
  }
  return out;
}

export async function cardOf(id: string, fresh = false): Promise<CardInfo> {
  return (await cardsOf([id], fresh)).get(id) ?? EMPTY_CARD;
}

/** Change your own card (only what's given). */
export async function saveCard(patch: Partial<CardInfo>): Promise<void> {
  const sb = await supabase();
  const id = account.state.userId;
  if (!sb || !id) throw new Error("Sign in first");
  const row: Record<string, string | null> = {};
  if (patch.motto !== undefined) row.motto = patch.motto?.trim().slice(0, MOTTO_MAX) || null;
  if (patch.favGame !== undefined) row.fav_game = patch.favGame || null;
  if (patch.color !== undefined) row.card_color = patch.color || null;
  const { error } = await sb.from("profiles").update(row).eq("id", id);
  if (noColumn(error)) {
    there = false;
    throw new Error("Gamercards aren't set up on this site yet (0014_cards_rarity_reactions.sql)");
  }
  if (error) throw new Error(friendlyError(error));
  there = true;
  const was = kept.get(id)?.card ?? EMPTY_CARD;
  kept.set(id, { at: Date.now(), card: { ...was, ...patch, motto: row.motto !== undefined ? row.motto : was.motto } });
  if (typeof window !== "undefined") window.dispatchEvent(new CustomEvent(CARD_EVENT, { detail: { id } }));
}

/** Sent on `window` when you change your card. */
export const CARD_EVENT = "jweb:card";

/** Whether cards can be saved here (false once the database said it hasn't got them). */
export function cardsReady(): boolean {
  return there && accountsEnabled();
}
