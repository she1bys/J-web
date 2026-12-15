import { account, friendlyError, supabase } from "./account";
import { accountsEnabled } from "./config";

/**
 * Badges (0011_badges.sql): insignia that moderators give to players, in the style of the U.S.
 * Army's ranks: chevrons and rockers for the enlisted ranks, bars, oak leaves and an eagle for
 * officers, stars for generals. Anyone can see them; only forum moderators can give them or take
 * them away (the database checks, in give_badge and take_badge). A player can hold several; the
 * highest is the one shown beside their name.
 */

export type BadgeGroup = "enlisted" | "officer" | "general";

export interface BadgeInfo {
  id: string;
  /** "Staff Sergeant" */
  name: string;
  /** "SSG" */
  short: string;
  /** "E-6" */
  grade: string;
  group: BadgeGroup;
  /** higher is senior: the one shown beside a name is the highest */
  rank: number;
  /** what the insignia looks like */
  look: string;
}

const b = (id: string, name: string, short: string, grade: string, group: BadgeGroup, look: string): Omit<BadgeInfo, "rank"> => ({ id, name, short, grade, group, look });

/** Every badge, junior to senior. */
export const BADGES: readonly BadgeInfo[] = [
  b("pv2", "Private", "PV2", "E-2", "enlisted", "One chevron"),
  b("pfc", "Private First Class", "PFC", "E-3", "enlisted", "One chevron above a rocker"),
  b("cpl", "Corporal", "CPL", "E-4", "enlisted", "Two chevrons"),
  b("sgt", "Sergeant", "SGT", "E-5", "enlisted", "Three chevrons"),
  b("ssg", "Staff Sergeant", "SSG", "E-6", "enlisted", "Three chevrons above a rocker"),
  b("sfc", "Sergeant First Class", "SFC", "E-7", "enlisted", "Three chevrons above two rockers"),
  b("msg", "Master Sergeant", "MSG", "E-8", "enlisted", "Three chevrons above three rockers"),
  b("1sg", "First Sergeant", "1SG", "E-8", "enlisted", "Three chevrons and three rockers, with a diamond"),
  b("sgm", "Sergeant Major", "SGM", "E-9", "enlisted", "Three chevrons and three rockers, with a star"),
  b("csm", "Command Sergeant Major", "CSM", "E-9", "enlisted", "Three chevrons and three rockers, with a star in a wreath"),
  b("2lt", "Second Lieutenant", "2LT", "O-1", "officer", "A gold bar"),
  b("1lt", "First Lieutenant", "1LT", "O-2", "officer", "A silver bar"),
  b("cpt", "Captain", "CPT", "O-3", "officer", "Two silver bars"),
  b("maj", "Major", "MAJ", "O-4", "officer", "A gold oak leaf"),
  b("ltc", "Lieutenant Colonel", "LTC", "O-5", "officer", "A silver oak leaf"),
  b("col", "Colonel", "COL", "O-6", "officer", "A silver eagle"),
  b("bg", "Brigadier General", "BG", "O-7", "general", "One silver star"),
  b("mg", "Major General", "MG", "O-8", "general", "Two silver stars"),
  b("ltg", "Lieutenant General", "LTG", "O-9", "general", "Three silver stars"),
  b("gen", "General", "GEN", "O-10", "general", "Four silver stars"),
  b("ga", "General of the Army", "GA", "Special", "general", "Five silver stars in a ring"),
].map((x, i) => ({ ...x, rank: i + 1 }));

const byId = new Map(BADGES.map(x => [x.id, x]));
/** A badge by its id, or undefined for one this site doesn't know (yet). */
export const badgeInfo = (id: string): BadgeInfo | undefined => byId.get(id);

export const BADGE_GROUPS: readonly { id: BadgeGroup; title: string }[] = [
  { id: "enlisted", title: "Enlisted" },
  { id: "officer", title: "Officers" },
  { id: "general", title: "Generals" },
];

/** Longest note a moderator can give with a badge. */
export const BADGE_NOTE_MAX = 140;

/** A badge someone holds. */
export interface PlayerBadge {
  id: number;
  badge: BadgeInfo;
  note: string;
  /** who gave it (their display name), when they're still around */
  givenBy: string | null;
  givenAt: string;
}

/** The senior one of these (what's shown beside a name), or null. */
export const topBadge = (list: readonly PlayerBadge[] | undefined): PlayerBadge | null =>
  list?.length ? list.reduce((a, x) => (x.badge.rank > a.badge.rank ? x : a)) : null;

/** Whether badges can be had on this site at all (they need accounts). */
export const badgesEnabled = (): boolean => accountsEnabled();

const me = (): string | null => (account.state.status === "signed-in" ? account.state.userId : null);

async function db() {
  const c = await supabase();
  if (!c) throw new Error("Badges aren't available on this site");
  return c;
}

/** The database hasn't got badges yet (0011_badges.sql not run): no badges, and no errors. */
const missing = (e: { code?: string; message?: string } | null): boolean =>
  !!e && (e.code === "42P01" || e.code === "PGRST205" || e.code === "PGRST202" || /does not exist|could not find/i.test(e.message ?? ""));

interface Row { id: number; user_id: string; badge: string; note: string | null; given_by: string | null; created_at: string }

// ——— read once per player per visit, and kept (given or taken away here: read again)
const held = new Map<string, Promise<PlayerBadge[]>>();
const names = new Map<string, string>();

/** Each of these players' badges, senior first (none for a player who has none). */
export async function badgesOf(ids: readonly string[]): Promise<Map<string, PlayerBadge[]>> {
  const want = [...new Set(ids.filter(Boolean))].filter(id => !held.has(id));
  if (want.length) {
    const batch = (async () => {
      const c = await db();
      const { data, error } = await c.from("player_badges").select("id, user_id, badge, note, given_by, created_at").in("user_id", want);
      if (error) {
        if (missing(error)) return new Map<string, PlayerBadge[]>();
        throw new Error(friendlyError(error));
      }
      const rows = (data ?? []) as Row[];
      const givers = [...new Set(rows.map(r => r.given_by).filter((x): x is string => !!x && !names.has(x)))];
      if (givers.length) {
        const { data: ps } = await c.from("profiles").select("id, username, display_name").in("id", givers);
        for (const p of ps ?? []) names.set(p.id as string, (p.display_name as string) || (p.username as string));
      }
      const out = new Map<string, PlayerBadge[]>();
      for (const r of rows) {
        const info = badgeInfo(r.badge);
        if (!info) continue;
        const list = out.get(r.user_id) ?? [];
        list.push({ id: r.id, badge: info, note: r.note ?? "", givenBy: r.given_by ? names.get(r.given_by) ?? null : null, givenAt: r.created_at });
        out.set(r.user_id, list);
      }
      for (const list of out.values()) list.sort((a, x) => x.badge.rank - a.badge.rank);
      return out;
    })();
    for (const id of want) {
      const one = batch.then(m => m.get(id) ?? []);
      one.catch(() => held.delete(id));
      held.set(id, one);
    }
  }
  const out = new Map<string, PlayerBadge[]>();
  await Promise.all([...new Set(ids.filter(Boolean))].map(async id => out.set(id, await held.get(id)!)));
  return out;
}

/** One player's badges, senior first. */
export const playerBadges = async (id: string): Promise<PlayerBadge[]> => (await badgesOf([id])).get(id) ?? [];

/** Read this player's badges again next time (they've changed). */
export const forgetBadges = (id: string): void => void held.delete(id);

/** Moderators: give a player a badge (with a note, shown with it); giving one they hold updates the note. */
export async function giveBadge(user: string, badge: string, note = ""): Promise<void> {
  if (!badgeInfo(badge)) throw new Error("There's no such badge");
  const c = await db();
  const { error } = await c.rpc("give_badge", { p_user: user, p_badge: badge, p_note: note.trim().slice(0, BADGE_NOTE_MAX) });
  if (error) throw missing(error) ? new Error("Badges aren't set up on this site yet (0011_badges.sql)") : new Error(friendlyError(error));
  forgetBadges(user);
}

/** Moderators: take a badge away. */
export async function takeBadge(user: string, badge: string): Promise<void> {
  const c = await db();
  const { error } = await c.rpc("take_badge", { p_user: user, p_badge: badge });
  if (error) throw missing(error) ? new Error("Badges aren't set up on this site yet (0011_badges.sql)") : new Error(friendlyError(error));
  forgetBadges(user);
}

// ——— "You've been promoted": badges you hold that this device hasn't shown you yet
const SEEN_KEY = "jweb.badges.seen";

function seen(user: string): Set<string> | null {
  try {
    const all = JSON.parse(localStorage.getItem(SEEN_KEY) ?? "{}") as Record<string, string[]>;
    return all[user] ? new Set(all[user]) : null;
  } catch { return null; }
}

/** Remember that you've seen these (by their row id, so the same badge given again shows again). */
export function markBadgesSeen(user: string, list: readonly PlayerBadge[]): void {
  try {
    const all = JSON.parse(localStorage.getItem(SEEN_KEY) ?? "{}") as Record<string, string[]>;
    all[user] = list.map(x => String(x.id));
    localStorage.setItem(SEEN_KEY, JSON.stringify(all));
  } catch { /* private mode: they'll show again */ }
}

/**
 * Badges you've been given since this device last looked, senior first. The very first look on a
 * device only remembers what you have (no pop-up for badges from before), unless they're from the
 * last week.
 */
export async function newBadges(): Promise<PlayerBadge[]> {
  const id = me();
  if (!id || !badgesEnabled()) return [];
  forgetBadges(id);
  const list = await playerBadges(id);
  const before = seen(id);
  const fresh = before ? list.filter(x => !before.has(String(x.id))) : list.filter(x => Date.now() - Date.parse(x.givenAt) < 7 * 864e5);
  if (!before) markBadgesSeen(id, list);
  return fresh;
}

/**
 * Call `fn` when you're given a badge while the page is open (it reads your badges again first).
 * Returns a function that stops listening.
 */
export function onBadgeGiven(fn: () => void): () => void {
  const id = me();
  if (!id || !badgesEnabled()) return () => {};
  let stopped = false;
  const live = supabase().then(sb => {
    if (!sb || stopped) return null;
    const ch = sb
      .channel(`badges:${id}:${Date.now().toString(36)}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "player_badges", filter: `user_id=eq.${id}` }, () => {
        forgetBadges(id);
        if (!stopped) fn();
      })
      .subscribe();
    return { sb, ch };
  });
  return () => {
    stopped = true;
    void live.then(x => x && x.sb.removeChannel(x.ch));
  };
}
