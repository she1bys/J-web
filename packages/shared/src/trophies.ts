import { account, supabase } from "./account";
import { PLATFORM, accountsEnabled } from "./config";
import { readJSON, writeJSON } from "./storage";
import { TROPHY_POINTS, TROPHY_TIERS, trophySvg, type TrophyTier } from "./trophyArt";
import { TROPHY_SETS, trophyDef, trophyGoal, trophySet, type TrophyDef } from "./trophySets";

export * from "./trophyArt";
export * from "./trophySets";

/**
 * Trophies across the platform: every game earns them, and the launcher shows them.
 *
 * Each game's are kept on this device (localStorage `<prefix>.trophies.<game>`), with when each
 * was earned, and in the player's account when signed in (the `trophies` table, from
 * supabase/migrations/0008_trophies.sql): earning one sends it up at once, and signing in brings
 * the account's down and sends up any earned here first. Without that table (or as a guest) they
 * stay on the device and nothing complains. A game's platinum comes on its own with the last of the
 * others. Earning one shows the "Trophy unlocked" pop-up, with a chime, unless the game shows its
 * own.
 */

export interface EarnedTrophy {
  game: string;
  id: string;
  at: number;
}

interface Stored {
  /** Whose these are (the account they were last matched with; null as a guest). */
  owner: string | null;
  earned: Record<string, number>;
  /** Running totals some trophies count to (e.g. wins). */
  counts: Record<string, number>;
}

/** Sent on `window` when trophies were earned or arrived from the account (detail: { game?: string }). */
export const TROPHY_EVENT = "jweb:trophies";

const P = PLATFORM.storagePrefix;
const keyFor = (game: string) => `${P}.trophies.${game}`;

function load(game: string): Stored {
  const s = readJSON<Partial<Stored> | null>(keyFor(game), null);
  return {
    owner: typeof s?.owner === "string" ? s.owner : null,
    earned: s?.earned && typeof s.earned === "object" ? s.earned : {},
    counts: s?.counts && typeof s.counts === "object" ? s.counts : {},
  };
}

function store(game: string, s: Stored): void {
  writeJSON(keyFor(game), s);
}

function announce(game?: string): void {
  try {
    window.dispatchEvent(new CustomEvent(TROPHY_EVENT, { detail: { game } }));
  } catch {
    /* not in a page */
  }
}

/** Trophies earned (one game's, or every game's), newest first. */
export function earnedTrophies(game?: string): EarnedTrophy[] {
  const games = game ? [game] : TROPHY_SETS.map(s => s.game);
  const out: EarnedTrophy[] = [];
  for (const g of games) {
    const known = new Set(trophySet(g)?.trophies.map(t => t.id));
    for (const [id, at] of Object.entries(load(g).earned)) if (known.has(id) && typeof at === "number") out.push({ game: g, id, at });
  }
  return out.sort((a, b) => b.at - a.at);
}

export function hasTrophy(game: string, id: string): boolean {
  return !!load(game).earned[id];
}

/** How many of each metal (from a list of earned ones, or everything earned here). */
export function trophyCounts(list: { game: string; id: string }[] = earnedTrophies()): Record<TrophyTier, number> {
  const counts = Object.fromEntries(TROPHY_TIERS.map(t => [t.tier, 0])) as Record<TrophyTier, number>;
  for (const e of list) {
    const def = trophyDef(e.game, e.id);
    if (def) counts[def.tier]++;
  }
  return counts;
}

/** One game's progress: earned of all, and the share of the points (0–1). */
export function trophyProgress(game: string, list: { game: string; id: string }[] = earnedTrophies(game)): { earned: number; total: number; share: number } {
  const set = trophySet(game);
  if (!set) return { earned: 0, total: 0, share: 0 };
  const got = new Set(list.filter(e => e.game === game).map(e => e.id));
  const all = set.trophies.reduce((n, t) => n + TROPHY_POINTS[t.tier], 0);
  const have = set.trophies.reduce((n, t) => n + (got.has(t.id) ? TROPHY_POINTS[t.tier] : 0), 0);
  return { earned: set.trophies.filter(t => got.has(t.id)).length, total: set.trophies.length, share: all ? have / all : 0 };
}

export interface EarnOptions {
  /** Show the "Trophy unlocked" pop-up (default true). A game with its own notice passes false. */
  popup?: boolean;
  /** When it was earned (for ones won before trophies were counted). */
  at?: number;
}

/**
 * Earn a trophy. Returns what was newly earned: nothing if it was already, the trophy, and the
 * game's platinum too when that was the last one.
 */
export function earnTrophy(game: string, id: string, opts: EarnOptions = {}): TrophyDef[] {
  return earnTrophies(game, [id], opts);
}

/** Earn several at once (each shown in turn). */
export function earnTrophies(game: string, ids: string[], opts: EarnOptions = {}): TrophyDef[] {
  const set = trophySet(game);
  if (!set) return [];
  const s = load(game);
  const at = opts.at ?? Date.now();
  const won: TrophyDef[] = [];
  for (const id of ids) {
    const def = set.trophies.find(t => t.id === id && t.tier !== "platinum");
    if (!def || s.earned[id]) continue;
    s.earned[id] = at;
    won.push(def);
  }
  const plat = set.trophies.find(t => t.tier === "platinum");
  if (plat && !s.earned[plat.id] && set.trophies.every(t => t === plat || s.earned[t.id])) {
    s.earned[plat.id] = at;
    won.push(plat);
  }
  if (!won.length) return won;
  store(game, s);
  announce(game);
  if (opts.popup !== false) for (const def of won) showTrophyPopup(game, def);
  else if (plat && won.includes(plat)) showTrophyPopup(game, plat); // a game's own notices stop short of its platinum
  void upload(won.map(d => ({ game, id: d.id, at: s.earned[d.id] })));
  return won;
}

/** Add to a running total (e.g. wins) and return it. */
export function countUp(game: string, name: string, by = 1): number {
  const s = load(game);
  s.counts[name] = (s.counts[name] || 0) + by;
  store(game, s);
  return s.counts[name];
}

/** Set a running total the game keeps itself (a rating, a streak, wins it counts its own way). */
export function setCount(game: string, name: string, n: number): void {
  if (!Number.isFinite(n)) return;
  const s = load(game);
  if (s.counts[name] === n) return;
  s.counts[name] = n;
  store(game, s);
}

/** A running total as it stands on this device (0 when the game hasn't kept it). */
export function trophyCount(game: string, name: string): number {
  const n = load(game).counts[name];
  return typeof n === "number" && Number.isFinite(n) ? n : 0;
}

/** A trophy still to win, with how far along it you are where the game counts towards it. */
export interface NextTrophy {
  game: string;
  def: TrophyDef;
  /** 0–1 where the game counts towards it, else null */
  progress: number | null;
  /** e.g. "38 of 50", where it counts */
  have: string | null;
  /** share of players who have it (0–1), when known */
  rarity: number | null;
}

/**
 * The trophies to aim for next: ones under way first (the closest to done), then the most common
 * among players (when the share is known), then the lightest metals. Never the platinum.
 */
export function nextTrophies(o: { game?: string; max?: number; rarity?: TrophyRarity | null } = {}): NextTrophy[] {
  const games = o.game ? [o.game] : TROPHY_SETS.map(s => s.game);
  const out: NextTrophy[] = [];
  for (const g of games) {
    const set = trophySet(g);
    if (!set) continue;
    const s = load(g);
    for (const def of set.trophies) {
      if (def.tier === "platinum" || s.earned[def.id]) continue;
      const goal = trophyGoal(g, def.id);
      const n = goal ? trophyCount(g, goal.count) : 0;
      const progress = goal && n > 0 ? Math.min(0.99, n / goal.of) : null;
      out.push({ game: g, def, progress, have: progress !== null && goal ? `${Math.min(n, goal.of).toLocaleString()} of ${goal.of.toLocaleString()}` : null, rarity: o.rarity?.[g]?.[def.id] ?? null });
    }
  }
  const metal = (d: TrophyDef) => TROPHY_POINTS[d.tier];
  out.sort((a, b) =>
    (b.progress ?? -1) - (a.progress ?? -1)
    || (b.rarity ?? -1) - (a.rarity ?? -1)
    || metal(a.def) - metal(b.def));
  return out.slice(0, o.max ?? 3);
}

// ---------------------------------------------------------------------------------------------
// How rare each trophy is
// ---------------------------------------------------------------------------------------------

/** game → trophy → share of players who have it (0–1). */
export type TrophyRarity = Record<string, Record<string, number>>;

let rarityAsk: Promise<TrophyRarity | null> | null = null;
let rarityAt = 0;
const RARITY_KEY = `${P}.trophyRarity`;

/**
 * How many of the players of each game have each trophy (needs migration 0014; null without it,
 * or signed out). Kept for an hour, and on this device between visits.
 */
export function trophyRarity(): Promise<TrophyRarity | null> {
  if (rarityAsk && Date.now() - rarityAt < 60 * 60e3) return rarityAsk;
  rarityAt = Date.now();
  rarityAsk = (async () => {
    const kept = readJSON<{ at: number; data: TrophyRarity } | null>(RARITY_KEY, null);
    if (kept && Date.now() - kept.at < 60 * 60e3) return kept.data;
    const sb = await supabase();
    if (!sb || account.state.status !== "signed-in") return kept?.data ?? null;
    const { data, error } = await sb.rpc("trophy_rarity");
    if (error || !Array.isArray(data)) return kept?.data ?? null;
    const out: TrophyRarity = {};
    for (const r of data as { game: string; trophy: string; holders: number; players: number }[]) {
      if (!r.players) continue;
      (out[r.game] ??= {})[r.trophy] = Math.min(1, r.holders / r.players);
    }
    writeJSON(RARITY_KEY, { at: Date.now(), data: out });
    return out;
  })().catch(() => null).then(r => {
    // (nothing yet, signed out or offline: ask again next time rather than for the hour)
    if (!r) rarityAsk = null;
    return r;
  });
  return rarityAsk;
}

/** "Rare" and rarer, by the share of players who have it. */
export function rarityName(share: number): string | null {
  if (share <= 0.05) return "Ultra rare";
  if (share <= 0.15) return "Rare";
  return null;
}

/** "12% of players", "under 1% of players". */
export function rarityText(share: number): string {
  const pct = share * 100;
  return pct < 1 ? "under 1% of players" : `${pct < 10 ? pct.toFixed(1).replace(/\.0$/, "") : Math.round(pct)}% of players`;
}

// ---------------------------------------------------------------------------------------------
// The account's copy
// ---------------------------------------------------------------------------------------------

/** False once the account's table turned out to be missing (0008 not run): stop asking. */
let tableThere = true;

function missingTable(e: { code?: string; message?: string } | null): boolean {
  return !!e && (e.code === "42P01" || e.code === "PGRST205" || /trophies/.test(e.message ?? "") && /exist|schema cache/.test(e.message ?? ""));
}

async function upload(list: EarnedTrophy[]): Promise<void> {
  if (!list.length || !tableThere || account.state.status !== "signed-in" || !account.state.userId) return;
  const sb = await supabase();
  if (!sb) return;
  const user = account.state.userId;
  const rows = list.map(e => ({ user_id: user, game: e.game, trophy: e.id, tier: trophyDef(e.game, e.id)?.tier ?? "bronze", earned_at: new Date(e.at).toISOString() }));
  const { error } = await sb.from("trophies").upsert(rows, { onConflict: "user_id,game,trophy", ignoreDuplicates: true }).then(r => r, () => ({ error: null }));
  if (missingTable(error)) tableThere = false;
}

let syncedFor: string | null = null;
let syncing: Promise<void> | null = null;

/**
 * Bring the signed-in account's trophies to this device, and send up any earned here that it
 * hasn't got. Trophies earned as a guest go to the first account signed in; another account's
 * stay with that account.
 */
export function syncTrophies(): Promise<void> {
  const user = account.state.status === "signed-in" ? account.state.userId : null;
  if (!user || !tableThere || syncedFor === user) return syncing ?? Promise.resolve();
  syncedFor = user;
  syncing = (async () => {
    const sb = await supabase();
    if (!sb) return;
    const { data, error } = await sb.from("trophies").select("game, trophy, earned_at").eq("user_id", user).then(r => r, () => ({ data: null, error: null }));
    if (missingTable(error)) {
      tableThere = false;
      return;
    }
    if (!data) {
      syncedFor = null; // try again next time
      return;
    }
    const theirs = new Map<string, number>();
    for (const r of data as { game: string; trophy: string; earned_at: string }[]) theirs.set(`${r.game}:${r.trophy}`, Date.parse(r.earned_at) || Date.now());
    const send: EarnedTrophy[] = [];
    for (const set of TROPHY_SETS) {
      const s = load(set.game);
      const mine = s.owner === null || s.owner === user;
      const earned: Record<string, number> = mine ? { ...s.earned } : {};
      for (const t of set.trophies) {
        const at = theirs.get(`${set.game}:${t.id}`);
        if (at !== undefined) earned[t.id] = Math.min(at, earned[t.id] ?? at);
        else if (earned[t.id]) send.push({ game: set.game, id: t.id, at: earned[t.id] });
      }
      store(set.game, { owner: user, earned, counts: mine ? s.counts : {} });
    }
    await upload(send);
    announce();
  })().finally(() => {
    syncing = null;
  });
  return syncing;
}

/**
 * Pocket Stars' badges are its trophies: ones won before trophies were counted (or brought by
 * its own sync from another device) count here too, so the launcher shows them before the game
 * is next opened. (Gracia's are kept in each world; they count when the world is next played.)
 */
function importBadges(): void {
  const awards = readJSON<Record<string, number> | null>(`${P}.pocket-stars.awards`, null);
  if (!awards || typeof awards !== "object") return;
  const have = load("pocket-stars").earned;
  for (const [id, at] of Object.entries(awards)) if (typeof at === "number" && !have[id]) earnTrophy("pocket-stars", id, { popup: false, at });
}

let started = false;
/** Keep this page's trophies matched with the account from now on (safe to call more than once). */
export function startTrophySync(): void {
  if (started) return;
  started = true;
  importBadges();
  if (!accountsEnabled()) return;
  account.subscribe(s => {
    if (s.status === "signed-in") void syncTrophies();
    else if (s.status === "guest") syncedFor = null;
  });
}

/** Another player's trophies, from their account (null when they can't be read). */
export async function playerTrophies(userId: string): Promise<EarnedTrophy[] | null> {
  if (!tableThere) return null;
  const sb = await supabase();
  if (!sb) return null;
  const { data, error } = await sb.from("trophies").select("game, trophy, earned_at").eq("user_id", userId).then(r => r, () => ({ data: null, error: null }));
  if (missingTable(error)) tableThere = false;
  if (!data) return null;
  return (data as { game: string; trophy: string; earned_at: string }[])
    .filter(r => trophyDef(r.game, r.trophy))
    .map(r => ({ game: r.game, id: r.trophy, at: Date.parse(r.earned_at) || 0 }))
    .sort((a, b) => b.at - a.at);
}

// ---------------------------------------------------------------------------------------------
// "Trophy unlocked"
// ---------------------------------------------------------------------------------------------

const queue: { game: string; def: TrophyDef }[] = [];
let showing = false;

/** The pop-up at the bottom of the screen, one at a time, with a chime. */
export function showTrophyPopup(game: string, def: TrophyDef): void {
  if (typeof document === "undefined") return;
  queue.push({ game, def });
  if (!showing) next();
}

function next(): void {
  const item = queue.shift();
  if (!item) {
    showing = false;
    return;
  }
  showing = true;
  addStyle();
  const { def } = item;
  const plat = def.tier === "platinum";
  const el = document.createElement("div");
  el.className = `jg-tp jg-tp-${def.tier}`;
  el.setAttribute("role", "status");
  el.setAttribute("aria-live", "polite");
  const tierName = TROPHY_TIERS.find(t => t.tier === def.tier)?.name ?? "";
  el.innerHTML = `<div class="jg-tp-disc">${trophySvg(def.tier, 46)}</div>
    <div class="jg-tp-text"><span class="jg-tp-kick">${plat ? "Platinum unlocked" : "Trophy unlocked"}</span>
    <span class="jg-tp-name"></span><span class="jg-tp-tier">${tierName} · +${TROPHY_POINTS[def.tier]}</span></div>`;
  (el.querySelector(".jg-tp-name") as HTMLElement).textContent = def.name;
  el.title = def.text;
  document.body.append(el);
  chime(plat);
  const hold = plat ? 6500 : 4800;
  let left = hold;
  let since = performance.now();
  let timer = window.setTimeout(leave, hold);
  // pointing at it keeps it up, to read
  el.addEventListener("pointerenter", () => {
    window.clearTimeout(timer);
    left -= performance.now() - since;
  });
  el.addEventListener("pointerleave", () => {
    since = performance.now();
    timer = window.setTimeout(leave, Math.max(900, left));
  });
  function leave(): void {
    el.classList.add("out");
    window.setTimeout(() => {
      el.remove();
      next();
    }, 420);
  }
}

/** A bright rising chime (Web Audio, no files), as quiet or loud as the launcher's sounds; none when they're off. */
function chime(plat: boolean): void {
  const prefs = readJSON<{ sound?: boolean; volume?: string }>(`${P}.prefs`, {});
  if (prefs.sound === false) return;
  const vol = prefs.volume === "low" ? 0.05 : prefs.volume === "high" ? 0.16 : 0.1;
  try {
    const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AC) return;
    const ctx = (chime as { ctx?: AudioContext }).ctx ?? new AC();
    (chime as { ctx?: AudioContext }).ctx = ctx;
    if (ctx.state === "suspended") void ctx.resume();
    const t0 = ctx.currentTime + 0.03;
    const out = ctx.createGain();
    out.gain.value = vol;
    out.connect(ctx.destination);
    const notes = plat ? [659.25, 830.61, 987.77, 1318.5] : [783.99, 1174.66];
    notes.forEach((f, i) => {
      const at = t0 + i * (plat ? 0.11 : 0.12);
      for (const [type, mult, level] of [["sine", 1, 1], ["triangle", 2, 0.25]] as const) {
        const o = ctx.createOscillator();
        const g = ctx.createGain();
        o.type = type;
        o.frequency.value = f * mult;
        g.gain.setValueAtTime(0, at);
        g.gain.linearRampToValueAtTime(level, at + 0.012);
        g.gain.exponentialRampToValueAtTime(0.0008, at + (plat ? 1.4 : 1.1));
        o.connect(g).connect(out);
        o.start(at);
        o.stop(at + 1.5);
      }
    });
  } catch {
    /* no sound here */
  }
}

let styled = false;
function addStyle(): void {
  if (styled) return;
  styled = true;
  const css = document.createElement("style");
  css.textContent = `
.jg-tp{position:fixed;left:50%;bottom:calc(9vh + env(safe-area-inset-bottom,0px));z-index:2147483000;display:flex;align-items:center;gap:12px;
  min-width:0;max-width:min(92vw,420px);padding:6px 20px 6px 6px;border-radius:999px;color:#fff;pointer-events:auto;
  font:500 14px/1.2 "Barlow","Segoe UI",system-ui,sans-serif;
  background:linear-gradient(180deg,#5b5f66 0%,#2b2e33 48%,#17191c 52%,#24272b 100%);
  box-shadow:0 10px 32px rgba(0,0,0,.45),inset 0 1px 0 rgba(255,255,255,.35),inset 0 -1px 0 rgba(0,0,0,.5);
  transform:translateX(-50%);animation:jg-tp-in .5s cubic-bezier(.2,1.3,.4,1) both}
.jg-tp.out{animation:jg-tp-out .42s ease-in both}
.jg-tp-disc{flex:none;width:52px;height:52px;border-radius:50%;display:grid;place-items:center;
  background:radial-gradient(circle at 50% 35%,#4a4f57,#14161a 70%);box-shadow:inset 0 0 0 2px rgba(255,255,255,.18),0 0 0 2px rgba(0,0,0,.4);
  animation:jg-tp-disc .6s .05s cubic-bezier(.2,1.6,.4,1) both}
.jg-tp-gold .jg-tp-disc{box-shadow:inset 0 0 0 2px rgba(255,216,99,.55),0 0 18px rgba(255,200,60,.35)}
.jg-tp-platinum .jg-tp-disc{box-shadow:inset 0 0 0 2px rgba(214,228,255,.7),0 0 22px rgba(170,200,255,.55)}
.jg-tp-disc svg{display:block;filter:drop-shadow(0 1px 2px rgba(0,0,0,.5))}
.jg-tp-text{display:flex;flex-direction:column;min-width:0;animation:jg-tp-text .5s .22s ease-out both}
.jg-tp-kick{font-size:11px;letter-spacing:.12em;text-transform:uppercase;color:#a8e05f;font-weight:700;white-space:nowrap}
.jg-tp-platinum .jg-tp-kick{color:#cfe0ff}
.jg-tp-name{font-size:17px;font-weight:700;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.jg-tp-tier{font-size:12px;color:rgba(255,255,255,.72)}
.jg-tp .tr-sparkle path{animation:jg-tp-spark 1.6s ease-in-out infinite;transform-box:fill-box;transform-origin:center}
@keyframes jg-tp-in{from{opacity:0;transform:translate(-50%,26px) scale(.85)}to{opacity:1;transform:translate(-50%,0)}}
@keyframes jg-tp-out{to{opacity:0;transform:translate(-50%,18px) scale(.96)}}
@keyframes jg-tp-disc{from{transform:scale(.3) rotate(-40deg)}to{transform:none}}
@keyframes jg-tp-text{from{opacity:0;transform:translateX(-10px)}to{opacity:1;transform:none}}
@keyframes jg-tp-spark{0%,100%{opacity:.2;transform:scale(.6)}50%{opacity:1;transform:scale(1)}}
@media (prefers-reduced-motion:reduce){.jg-tp,.jg-tp.out,.jg-tp-disc,.jg-tp-text{animation-duration:.01s}}
html.calm .jg-tp,html.calm .jg-tp-disc,html.calm .jg-tp-text{animation-duration:.01s}
@media (max-width:520px){.jg-tp{bottom:calc(150px + env(safe-area-inset-bottom,0px))}.jg-tp-name{font-size:15px}}`;
  document.head.append(css);
}
