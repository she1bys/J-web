/**
 * "Nice!": a friend's thumbs-up on your trophy, badge or forum post, from the activity feed. Only
 * friends can give one, and you see who did in your notifications (0014_cards_rarity_reactions.sql;
 * without it there are no buttons).
 */
import { account, friendlyError, supabase } from "./account";
import { accountsEnabled } from "./config";

/** What a reaction is on: "trophy:<game>:<id>", "badge:<id>" or "post:<id>". */
export type ReactionTarget = string;

export interface ReactionSum {
  count: number;
  mine: boolean;
  /** who (ids), for "Ruby and 2 more" */
  by: string[];
}

export interface ReactionToYou {
  from: string;
  target: ReactionTarget;
  at: string;
}

let there = true;
const missing = (e: { code?: string; message?: string } | null): boolean =>
  !!e && (e.code === "42P01" || e.code === "PGRST205" || e.code === "PGRST202" || /does not exist|could not find/i.test(e.message ?? ""));

export function reactionsEnabled(): boolean {
  return there && accountsEnabled();
}

export const reactionKey = (owner: string, target: ReactionTarget) => `${owner}|${target}`;

/** How many reacted to each of these, and whether you did (key: reactionKey(owner, target)). */
export async function reactionsOn(items: { owner: string; target: ReactionTarget }[]): Promise<Map<string, ReactionSum>> {
  const out = new Map<string, ReactionSum>();
  if (!items.length || !there) return out;
  const sb = await supabase();
  const me = account.state.userId;
  if (!sb || !me) return out;
  const { data, error } = await sb.from("reactions").select("user_id, owner, target")
    .in("owner", [...new Set(items.map(i => i.owner))]).in("target", [...new Set(items.map(i => i.target))]).limit(500);
  if (missing(error)) { there = false; return out; }
  if (error) return out;
  for (const r of (data ?? []) as { user_id: string; owner: string; target: string }[]) {
    const k = reactionKey(r.owner, r.target);
    const s = out.get(k) ?? { count: 0, mine: false, by: [] };
    s.count++;
    s.by.push(r.user_id);
    if (r.user_id === me) s.mine = true;
    out.set(k, s);
  }
  return out;
}

/** Give (or take back) your "nice!" on a friend's thing. */
export async function react(owner: string, target: ReactionTarget, on: boolean): Promise<void> {
  const sb = await supabase();
  if (!sb || !account.state.userId) throw new Error("Sign in first");
  const { error } = await sb.rpc("react", { p_owner: owner, p_target: target, p_on: on });
  if (missing(error)) { there = false; throw new Error("Reactions aren't set up on this site yet (0014_cards_rarity_reactions.sql)"); }
  if (error) throw new Error(friendlyError(error));
}

/** Reactions to your things since a time, newest first. */
export async function reactionsToMe(since: number, max = 20): Promise<ReactionToYou[]> {
  if (!there) return [];
  const sb = await supabase();
  const me = account.state.userId;
  if (!sb || !me) return [];
  const { data, error } = await sb.from("reactions").select("user_id, target, created_at")
    .eq("owner", me).gt("created_at", new Date(since).toISOString()).order("created_at", { ascending: false }).limit(max);
  if (missing(error)) { there = false; return []; }
  if (error) return [];
  return ((data ?? []) as { user_id: string; target: string; created_at: string }[]).map(r => ({ from: r.user_id, target: r.target, at: r.created_at }));
}
