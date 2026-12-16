import type { SupabaseClient } from "@supabase/supabase-js";
import { account, friendlyError, supabase } from "./account";
import { accountsEnabled } from "./config";
import { avatarPic } from "./avatar";

/**
 * The forums (0010_forums.sql): boards of threads that anyone can read and signed-in players can
 * post in. Everything that changes something goes through the database's functions, which check
 * who's asking; this file only reads tables and calls them.
 */

/** Someone who posted, as the forums show them. */
export interface ForumAuthor {
  id: string;
  username: string;
  display_name: string;
  pic: number;
  /** a forum moderator (their posts carry a badge) */
  mod: boolean;
  /** when they made their account */
  joined: string | null;
}

export interface Board {
  id: string;
  title: string;
  blurb: string;
  icon: string;
  /** the game it's about (its id), or null */
  game: string | null;
  /** only moderators start threads here */
  modsOnly: boolean;
  threads: number;
  posts: number;
  /** its latest thread */
  last: { thread: number; title: string; at: string; by: ForumAuthor | null } | null;
}

export interface Thread {
  id: number;
  board: string;
  author: ForumAuthor | null;
  title: string;
  createdAt: string;
  lastPostAt: string;
  lastPostBy: ForumAuthor | null;
  replies: number;
  views: number;
  likes: number;
  pinned: boolean;
  locked: boolean;
  /** the reply marked as the answer */
  answer: number | null;
  /** you follow it */
  following: boolean;
  /** something was posted since you last read it (only for threads you've opened) */
  unread: boolean;
  /** when you last read it (null: never, or signed out) */
  readAt: string | null;
}

export interface Post {
  id: number;
  thread: number;
  author: ForumAuthor | null;
  body: string;
  createdAt: string;
  editedAt: string | null;
  deleted: boolean;
  replyTo: number | null;
  likes: number;
  /** you like it */
  liked: boolean;
  /** the thread's opening post */
  first: boolean;
}

export interface Report {
  id: number;
  post: number;
  reason: string;
  createdAt: string;
  reporter: ForumAuthor | null;
  thread: number | null;
  threadTitle: string;
  body: string;
  author: ForumAuthor | null;
}

/** How a board's threads are put in order. */
export type ThreadSort = "active" | "new" | "top" | "replies" | "unanswered";

export const TITLE_MAX = 120;
export const POST_MAX = 10000;
export const THREADS_PER_PAGE = 20;
export const POSTS_PER_PAGE = 15;

/** The forums can't be reached: accounts are off, or the database doesn't have them yet. */
export class ForumsUnavailable extends Error {
  constructor(readonly why: "off" | "missing") {
    super(why === "off" ? "The forums need accounts, and they aren't on for this site yet" : "The forums aren't set up on this site yet");
  }
}

const missingTable = (e: { code?: string; message?: string } | null): boolean =>
  !!e && (e.code === "42P01" || e.code === "PGRST205" || e.code === "PGRST202" || /could not find the (table|function)|relation .* does not exist|function .* does not exist/i.test(e.message ?? ""));

function fail(e: unknown): Error {
  if (missingTable(e as { message?: string })) return new ForumsUnavailable("missing");
  return new Error(friendlyError(e));
}

async function db(): Promise<SupabaseClient> {
  if (!accountsEnabled()) throw new ForumsUnavailable("off");
  const c = await supabase();
  if (!c) throw new ForumsUnavailable("off");
  return c;
}

/** Whether the forums can be used on this site at all (reading them needs no account). */
export const forumsEnabled = (): boolean => accountsEnabled();

/** The signed-in player's id, or null. */
const me = (): string | null => (account.state.status === "signed-in" ? account.state.userId : null);

// ——— people: read once and kept, with who the moderators are ———
const people = new Map<string, ForumAuthor>();
let mods: Promise<Set<string>> | null = null;

function modList(c: SupabaseClient): Promise<Set<string>> {
  mods ??= Promise.resolve(c.from("forum_mods").select("user_id")).then(({ data }) => new Set((data ?? []).map(r => r.user_id as string)), () => new Set<string>());
  return mods;
}

async function authors(c: SupabaseClient, ids: (string | null | undefined)[]): Promise<void> {
  const want = [...new Set(ids.filter((x): x is string => !!x && !people.has(x)))];
  const modSet = await modList(c);
  if (!want.length) return;
  const { data, error } = await c.from("profiles").select("id, username, display_name, avatar, created_at").in("id", want);
  if (error) throw fail(error);
  for (const r of data ?? []) {
    people.set(r.id, { id: r.id, username: r.username, display_name: r.display_name || r.username, pic: avatarPic(r.avatar), mod: modSet.has(r.id), joined: r.created_at ?? null });
  }
}
const who = (id: string | null | undefined): ForumAuthor | null => (id ? people.get(id) ?? null : null);

/** Whether you're a forum moderator. */
export async function amModerator(): Promise<boolean> {
  const id = me();
  if (!id) return false;
  try { return (await modList(await db())).has(id); } catch { return false; }
}

// ——— reading ———

/** The boards, with their counts and latest thread. */
export async function forumBoards(): Promise<Board[]> {
  const c = await db();
  const { data, error } = await c.rpc("forum_overview");
  if (error) throw fail(error);
  const rows = (data ?? []) as {
    id: string; title: string; blurb: string; icon: string; game: string | null; mods_only: boolean;
    threads: number; posts: number; last_thread: number | null; last_title: string | null; last_at: string | null; last_by: string | null;
  }[];
  await authors(c, rows.map(r => r.last_by));
  return rows.map(r => ({
    id: r.id, title: r.title, blurb: r.blurb, icon: r.icon, game: r.game, modsOnly: r.mods_only,
    threads: Number(r.threads) || 0, posts: Number(r.posts) || 0,
    last: r.last_thread ? { thread: r.last_thread, title: r.last_title ?? "", at: r.last_at ?? "", by: who(r.last_by) } : null,
  }));
}

interface ThreadRow {
  id: number; board: string; author: string | null; title: string; created_at: string; last_post_at: string; last_post_by: string | null;
  reply_count: number; view_count: number; like_count: number; pinned: boolean; locked: boolean; answer: number | null; deleted_at: string | null;
}
const THREAD_COLUMNS = "id, board, author, title, created_at, last_post_at, last_post_by, reply_count, view_count, like_count, pinned, locked, answer, deleted_at";

/** Threads as the pages show them: their people read, and (signed in) followed and unread. */
async function toThreads(c: SupabaseClient, rows: ThreadRow[]): Promise<Thread[]> {
  rows = rows.filter(r => !r.deleted_at);
  await authors(c, rows.flatMap(r => [r.author, r.last_post_by]));
  const marks = new Map<number, { following: boolean; read_at: string | null }>();
  const id = me();
  if (id && rows.length) {
    const { data } = await c.from("forum_marks").select("thread, following, read_at").eq("user_id", id).in("thread", rows.map(r => r.id));
    for (const m of data ?? []) marks.set(m.thread as number, { following: !!m.following, read_at: m.read_at as string | null });
  }
  return rows.map(r => {
    const m = marks.get(r.id);
    return {
      id: r.id, board: r.board, author: who(r.author), title: r.title, createdAt: r.created_at, lastPostAt: r.last_post_at,
      lastPostBy: who(r.last_post_by), replies: r.reply_count, views: r.view_count, likes: r.like_count,
      pinned: r.pinned, locked: r.locked, answer: r.answer,
      following: !!m?.following,
      unread: !!m?.read_at && Date.parse(r.last_post_at) > Date.parse(m.read_at) + 1000,
      readAt: m?.read_at ?? null,
    };
  });
}

/** A board's threads, one page at a time (pinned ones first, except by top and by replies). */
export async function boardThreads(board: string, sort: ThreadSort = "active", page = 1): Promise<{ threads: Thread[]; total: number }> {
  const c = await db();
  let q = c.from("forum_threads").select(THREAD_COLUMNS, { count: "exact" }).eq("board", board).is("deleted_at", null);
  if (sort === "unanswered") q = q.eq("reply_count", 0);
  if (sort === "active" || sort === "new") q = q.order("pinned", { ascending: false });
  if (sort === "top") q = q.order("like_count", { ascending: false });
  if (sort === "replies") q = q.order("reply_count", { ascending: false });
  q = q.order(sort === "new" || sort === "unanswered" ? "created_at" : "last_post_at", { ascending: false });
  const from = (Math.max(1, page) - 1) * THREADS_PER_PAGE;
  const { data, error, count } = await q.range(from, from + THREADS_PER_PAGE - 1);
  if (error) throw fail(error);
  return { threads: await toThreads(c, (data ?? []) as ThreadRow[]), total: count ?? data?.length ?? 0 };
}

/** The latest threads from every board. */
export async function latestThreads(limit = 8): Promise<Thread[]> {
  const c = await db();
  const { data, error } = await c.from("forum_threads").select(THREAD_COLUMNS).is("deleted_at", null).order("last_post_at", { ascending: false }).limit(limit);
  if (error) throw fail(error);
  return toThreads(c, (data ?? []) as ThreadRow[]);
}

/** The threads you follow, the latest first. */
export async function followedThreads(limit = 12): Promise<Thread[]> {
  const id = me();
  if (!id) return [];
  const c = await db();
  const { data: marks, error } = await c.from("forum_marks").select("thread").eq("user_id", id).eq("following", true);
  if (error) throw fail(error);
  const ids = (marks ?? []).map(m => m.thread as number);
  if (!ids.length) return [];
  const { data, error: e2 } = await c.from("forum_threads").select(THREAD_COLUMNS).in("id", ids).is("deleted_at", null).order("last_post_at", { ascending: false }).limit(limit);
  if (e2) throw fail(e2);
  return toThreads(c, (data ?? []) as ThreadRow[]);
}

/** Threads with these words in their title or posts (in one board, or all). */
export async function searchThreads(query: string, board?: string): Promise<Thread[]> {
  if (query.trim().length < 2) return [];
  const c = await db();
  const { data, error } = await c.rpc("forum_search", { p_query: query.trim(), p_board: board ?? null });
  if (error) throw fail(error);
  return toThreads(c, (data ?? []) as ThreadRow[]);
}

/** One thread, or null if it's gone. */
export async function forumThread(id: number): Promise<Thread | null> {
  const c = await db();
  const { data, error } = await c.from("forum_threads").select(THREAD_COLUMNS).eq("id", id).maybeSingle();
  if (error) throw fail(error);
  if (!data) return null;
  return (await toThreads(c, [data as ThreadRow]))[0] ?? null;
}

/** A thread's posts, one page at a time, oldest first. */
export async function threadPosts(thread: number, page = 1): Promise<{ posts: Post[]; total: number }> {
  const c = await db();
  const from = (Math.max(1, page) - 1) * POSTS_PER_PAGE;
  const { data, error, count } = await c.from("forum_posts")
    .select("id, thread, author, body, created_at, edited_at, deleted_at, reply_to, like_count, first", { count: "exact" })
    .eq("thread", thread).order("id", { ascending: true }).range(from, from + POSTS_PER_PAGE - 1);
  if (error) throw fail(error);
  const rows = (data ?? []) as { id: number; thread: number; author: string | null; body: string; created_at: string; edited_at: string | null; deleted_at: string | null; reply_to: number | null; like_count: number; first: boolean }[];
  await authors(c, rows.map(r => r.author));
  const liked = new Set<number>();
  const id = me();
  if (id && rows.length) {
    const { data: likes } = await c.from("forum_likes").select("post").eq("user_id", id).in("post", rows.map(r => r.id));
    for (const l of likes ?? []) liked.add(l.post as number);
  }
  return {
    total: count ?? rows.length,
    posts: rows.map(r => ({
      id: r.id, thread: r.thread, author: who(r.author), body: r.deleted_at ? "" : r.body, createdAt: r.created_at, editedAt: r.edited_at,
      deleted: !!r.deleted_at, replyTo: r.reply_to, likes: r.like_count, liked: liked.has(r.id), first: r.first,
    })),
  };
}

/** Which page of its thread a post is on (1 if it can't be found). */
export async function pageOfPost(thread: number, post: number): Promise<number> {
  const c = await db();
  const { count, error } = await c.from("forum_posts").select("id", { count: "exact", head: true }).eq("thread", thread).lte("id", post);
  if (error || !count) return 1;
  return Math.ceil(count / POSTS_PER_PAGE);
}

/** The first post in a thread written after `since` by someone else (where to pick up reading), or null. */
export async function firstNewPost(thread: number, since: string): Promise<number | null> {
  const c = await db();
  let q = c.from("forum_posts").select("id").eq("thread", thread).is("deleted_at", null).gt("created_at", since);
  const id = me();
  if (id) q = q.neq("author", id);
  const { data } = await q.order("id", { ascending: true }).limit(1);
  return (data?.[0]?.id as number | undefined) ?? null;
}

/** A thread's reply count and latest post time, read cheaply (to notice new replies while reading). */
export async function threadPulse(thread: number): Promise<{ replies: number; lastPostAt: string } | null> {
  const c = await db();
  const { data } = await c.from("forum_threads").select("reply_count, last_post_at, deleted_at").eq("id", thread).maybeSingle();
  if (!data || data.deleted_at) return null;
  return { replies: Number(data.reply_count) || 0, lastPostAt: String(data.last_post_at) };
}

/** How many posts each of these people has written (still there), read once each per visit. */
const postTally = new Map<string, Promise<number>>();
export async function postCounts(ids: string[]): Promise<Map<string, number>> {
  const c = await db();
  for (const id of new Set(ids)) {
    if (postTally.has(id)) continue;
    postTally.set(id, Promise.resolve(c.from("forum_posts").select("id", { count: "exact", head: true }).eq("author", id).is("deleted_at", null))
      .then(({ count }) => count ?? 0, () => 0));
  }
  const out = new Map<string, number>();
  await Promise.all([...new Set(ids)].map(async id => out.set(id, await postTally.get(id)!)));
  return out;
}

/** Someone's time on the forums: how many posts and threads, and their latest threads. */
export async function forumActivity(user: string, limit = 5): Promise<{ posts: number; threads: number; latest: Thread[] }> {
  const c = await db();
  const [posts, threads, latest] = await Promise.all([
    c.from("forum_posts").select("id", { count: "exact", head: true }).eq("author", user).is("deleted_at", null),
    c.from("forum_threads").select("id", { count: "exact", head: true }).eq("author", user).is("deleted_at", null),
    c.from("forum_threads").select(THREAD_COLUMNS).eq("author", user).is("deleted_at", null).order("last_post_at", { ascending: false }).limit(limit),
  ]);
  if (latest.error) throw fail(latest.error);
  return { posts: posts.count ?? 0, threads: threads.count ?? 0, latest: await toThreads(c, (latest.data ?? []) as ThreadRow[]) };
}

/** The week's busiest threads: the most liked, then the most replied to, of those with a post in the last 7 days. */
export async function popularThreads(limit = 5): Promise<Thread[]> {
  const c = await db();
  const since = new Date(Date.now() - 7 * 864e5).toISOString();
  const { data, error } = await c.from("forum_threads").select(THREAD_COLUMNS).is("deleted_at", null).gt("last_post_at", since)
    .order("like_count", { ascending: false }).order("reply_count", { ascending: false }).limit(limit * 2);
  if (error) throw fail(error);
  // (a thread nobody has liked or answered isn't popular yet)
  const rows = ((data ?? []) as ThreadRow[]).filter(r => r.like_count + r.reply_count > 0).slice(0, limit);
  return toThreads(c, rows);
}

/** Something one of these people posted: which thread, whether they started it, and a little of what they said. */
export interface ForumDoing { who: ForumAuthor; thread: Thread; post: number; started: boolean; at: string; snippet: string }

/** What these people (your friends) have posted lately: their latest post in each thread, the newest first. */
export async function peopleActivity(ids: string[], limit = 5): Promise<ForumDoing[]> {
  const want = [...new Set(ids)].slice(0, 100);
  if (!want.length) return [];
  const c = await db();
  const { data, error } = await c.from("forum_posts").select("id, thread, author, body, created_at, first")
    .in("author", want).is("deleted_at", null).order("created_at", { ascending: false }).limit(40);
  if (error) throw fail(error);
  const rows = (data ?? []) as { id: number; thread: number; author: string; body: string; created_at: string; first: boolean }[];
  const pick: typeof rows = [];
  const seen = new Set<number>();
  for (const r of rows) {
    if (seen.has(r.thread)) continue;
    seen.add(r.thread);
    pick.push(r);
    if (pick.length >= limit) break;
  }
  if (!pick.length) return [];
  const { data: ts, error: e2 } = await c.from("forum_threads").select(THREAD_COLUMNS).in("id", pick.map(r => r.thread));
  if (e2) throw fail(e2);
  const threads = new Map((await toThreads(c, (ts ?? []) as ThreadRow[])).map(t => [t.id, t]));
  await authors(c, pick.map(r => r.author));
  return pick.flatMap(r => {
    const t = threads.get(r.thread);
    const w = who(r.author);
    return t && w ? [{ who: w, thread: t, post: r.id, started: r.first, at: r.created_at, snippet: postSnippet(r.body, 90) }] : [];
  });
}

/** Other threads from the same board, the most active first (for "keep reading" under a thread). */
export async function moreFromBoard(board: string, not: number, limit = 4): Promise<Thread[]> {
  const c = await db();
  const { data, error } = await c.from("forum_threads").select(THREAD_COLUMNS).eq("board", board).neq("id", not).is("deleted_at", null)
    .order("last_post_at", { ascending: false }).limit(limit);
  if (error) throw fail(error);
  return toThreads(c, (data ?? []) as ThreadRow[]);
}

/** Everyone the forums have shown so far on this visit (to suggest when writing @name). */
export const knownPeople = (): ForumAuthor[] => [...people.values()];

/** A post's author and a little of what it says (for "in reply to"), whatever page it's on. */
export async function postPreview(post: number): Promise<{ author: ForumAuthor | null; body: string; deleted: boolean } | null> {
  const c = await db();
  const { data } = await c.from("forum_posts").select("author, body, deleted_at").eq("id", post).maybeSingle();
  if (!data) return null;
  await authors(c, [data.author as string | null]);
  return { author: who(data.author as string | null), body: data.deleted_at ? "" : String(data.body), deleted: !!data.deleted_at };
}

/** Count a visit to a thread (once per thread each time the site is open), and mark it read. */
const viewed = new Set<number>();
export async function countView(thread: number): Promise<void> {
  const c = await db();
  if (viewed.has(thread)) {
    // (already counted: only mark it read again)
    if (me()) await c.rpc("forum_view", { p_thread: thread }).then(() => undefined, () => undefined);
    return;
  }
  viewed.add(thread);
  await c.rpc("forum_view", { p_thread: thread }).then(() => undefined, () => undefined);
}

/**
 * Mark threads read without opening them (0013_forum_mark_read.sql). False when the site doesn't
 * have that yet: the caller can remember them on this device instead.
 */
export async function markThreadsRead(threads: number[]): Promise<boolean> {
  if (!threads.length) return true;
  try {
    await call<void>("forum_mark_read", { p_threads: threads });
    return true;
  } catch (e) {
    if (e instanceof ForumsUnavailable) return false;
    throw e;
  }
}

// ——— writing ———

async function call<T>(fn: string, args: Record<string, unknown>): Promise<T> {
  if (!me()) throw new Error("Sign in first");
  const c = await db();
  const { data, error } = await c.rpc(fn, args);
  if (error) throw fail(error);
  return data as T;
}

/** Start a thread. Returns its id. */
export const newThread = (board: string, title: string, body: string): Promise<number> =>
  call<number>("forum_new_thread", { p_board: board, p_title: title, p_body: body });

/** Reply to a thread, quoting or answering one of its posts. Returns the new post's id. */
export const replyTo = (thread: number, body: string, replyToPost: number | null = null): Promise<number> =>
  call<number>("forum_reply", { p_thread: thread, p_body: body, p_reply_to: replyToPost });

/** Change a post (and, for the opening post, the thread's title). */
export const editPost = (post: number, body: string, title: string | null = null): Promise<void> =>
  call<void>("forum_edit_post", { p_post: post, p_body: body, p_title: title });

/** Delete a post; the opening post takes its thread with it. */
export const deletePost = (post: number): Promise<void> => call<void>("forum_delete_post", { p_post: post });

/** Like a post or take the like back. Returns its likes now. */
export const likePost = (post: number, on: boolean): Promise<number> => call<number>("forum_like", { p_post: post, p_on: on });

export const followThread = (thread: number, on: boolean): Promise<void> => call<void>("forum_follow", { p_thread: thread, p_on: on });

/** Mark a reply as the thread's answer (null: no answer). */
export const markAnswer = (thread: number, post: number | null): Promise<void> => call<void>("forum_answer", { p_thread: thread, p_post: post });

export const reportPost = (post: number, reason: string): Promise<void> => call<void>("forum_report", { p_post: post, p_reason: reason });

/** Moderators: pin, lock or move a thread. */
export const moderateThread = (thread: number, o: { pinned?: boolean; locked?: boolean; board?: string }): Promise<void> =>
  call<void>("forum_moderate", { p_thread: thread, p_pinned: o.pinned ?? null, p_locked: o.locked ?? null, p_board: o.board ?? null });

/** Moderators: the reports still open, the oldest first. */
export async function openReports(): Promise<Report[]> {
  const c = await db();
  const { data, error } = await c.from("forum_reports").select("id, post, reason, created_at, reporter").is("closed_at", null).order("id", { ascending: true }).limit(50);
  if (error) throw fail(error);
  const rows = (data ?? []) as { id: number; post: number; reason: string; created_at: string; reporter: string }[];
  if (!rows.length) return [];
  const { data: posts } = await c.from("forum_posts").select("id, thread, author, body").in("id", rows.map(r => r.post));
  const byId = new Map((posts ?? []).map(p => [p.id as number, p as { id: number; thread: number; author: string | null; body: string }]));
  const threadIds = [...new Set([...byId.values()].map(p => p.thread))];
  const { data: threads } = threadIds.length ? await c.from("forum_threads").select("id, title").in("id", threadIds) : { data: [] };
  const titles = new Map((threads ?? []).map(t => [t.id as number, t.title as string]));
  await authors(c, [...rows.map(r => r.reporter), ...[...byId.values()].map(p => p.author)]);
  return rows.map(r => {
    const p = byId.get(r.post);
    return {
      id: r.id, post: r.post, reason: r.reason, createdAt: r.created_at, reporter: who(r.reporter),
      thread: p?.thread ?? null, threadTitle: p ? titles.get(p.thread) ?? "" : "", body: p?.body ?? "", author: who(p?.author),
    };
  });
}

export const closeReport = (report: number): Promise<void> => call<void>("forum_close_report", { p_report: report });

// ——— drafts: what you were writing, kept on this device until it's posted ———
const DRAFT_KEY = "jweb.forum.draft.";
export function loadDraft(key: string): string {
  try { return localStorage.getItem(DRAFT_KEY + key) ?? ""; } catch { return ""; }
}
export function saveDraft(key: string, text: string): void {
  try {
    if (text.trim()) localStorage.setItem(DRAFT_KEY + key, text);
    else localStorage.removeItem(DRAFT_KEY + key);
  } catch { /* private mode */ }
}

// ——— what a post says: a few marks, drawn safely (never as HTML) ———

/** A piece of a post's text. */
export type Inline =
  | { t: "text"; v: string }
  | { t: "b" | "i" | "code" | "spoiler"; v: string }
  | { t: "link"; v: string; href: string }
  | { t: "mention"; v: string };

/** A block of a post: a paragraph, a quote (with who wrote it, if said), or a code block. */
export type Block =
  | { t: "p"; lines: Inline[][] }
  | { t: "quote"; who: string | null; lines: Inline[][] }
  | { t: "code"; v: string };

const INLINE = /(`[^`\n]+`)|(\*\*[^*\n]+\*\*)|(\*[^*\n]+\*|_[^_\n]+_)|(\|\|[^|\n]+\|\|)|(https?:\/\/[^\s<>()]+[^\s<>().,!?;:'"])|(@[A-Za-z0-9_]{3,20})/g;

/** A line of text, split into plain words, bold, italic, code, spoilers, links and @names. */
export function parseInline(line: string): Inline[] {
  const out: Inline[] = [];
  let at = 0;
  for (const m of line.matchAll(INLINE)) {
    const i = m.index ?? 0;
    if (i > at) out.push({ t: "text", v: line.slice(at, i) });
    const s = m[0];
    if (m[1]) out.push({ t: "code", v: s.slice(1, -1) });
    else if (m[2]) out.push({ t: "b", v: s.slice(2, -2) });
    else if (m[3]) out.push({ t: "i", v: s.slice(1, -1) });
    else if (m[4]) out.push({ t: "spoiler", v: s.slice(2, -2) });
    else if (m[5]) out.push({ t: "link", v: s, href: s });
    else if (m[6]) {
      // (an email address isn't a mention)
      if (i > 0 && /[A-Za-z0-9.]/.test(line[i - 1]!)) out.push({ t: "text", v: s });
      else out.push({ t: "mention", v: s.slice(1) });
    }
    at = i + s.length;
  }
  if (at < line.length) out.push({ t: "text", v: line.slice(at) });
  // (plain pieces side by side become one)
  return out.reduce<Inline[]>((all, x) => {
    const prev = all[all.length - 1];
    if (prev?.t === "text" && x.t === "text") prev.v += x.v;
    else all.push(x);
    return all;
  }, []);
}

/** A post's text as blocks: paragraphs, "> " quotes ("> @name wrote:" first says whose) and ``` code. */
export function parsePost(body: string): Block[] {
  const lines = body.replace(/\r\n?/g, "\n").split("\n");
  const blocks: Block[] = [];
  let para: string[] = [];
  const flush = () => {
    if (para.length) blocks.push({ t: "p", lines: para.map(parseInline) });
    para = [];
  };
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]!;
    if (line.trim().startsWith("```")) {
      flush();
      const code: string[] = [];
      i++;
      while (i < lines.length && !lines[i]!.trim().startsWith("```")) code.push(lines[i++]!);
      blocks.push({ t: "code", v: code.join("\n") });
      continue;
    }
    if (/^>\s?/.test(line)) {
      flush();
      const quoted: string[] = [];
      while (i < lines.length && /^>\s?/.test(lines[i]!)) quoted.push(lines[i++]!.replace(/^>\s?/, ""));
      i--;
      const head = /^@([A-Za-z0-9_]{3,20}) wrote:$/.exec(quoted[0]?.trim() ?? "");
      blocks.push({ t: "quote", who: head ? head[1]! : null, lines: (head ? quoted.slice(1) : quoted).map(parseInline) });
      continue;
    }
    if (!line.trim()) { flush(); continue; }
    para.push(line);
  }
  flush();
  return blocks;
}

/** A post quoted to answer it: "> @name wrote:" and its text (without the quotes it had itself). */
export function quoteOf(author: string | null, body: string): string {
  const own = body.split("\n").filter(l => !/^>\s?/.test(l)).join("\n").trim();
  const short = own.length > 400 ? `${own.slice(0, 400).trimEnd()}…` : own;
  return `${author ? `> @${author} wrote:\n` : ""}${short.split("\n").map(l => `> ${l}`).join("\n")}\n\n`;
}

/** A short plain version of a post (for previews and reports). */
export function postSnippet(body: string, max = 140): string {
  const plain = body.split("\n").filter(l => !/^>\s?/.test(l) && !l.trim().startsWith("```")).join(" ")
    .replace(/\*\*|\|\||`|(^|\s)[*_]|[*_](\s|$)/g, "$1$2").replace(/\s+/g, " ").trim();
  return plain.length > max ? `${plain.slice(0, max).trimEnd()}…` : plain;
}

/** How many posts someone wrote between two times (for the weekly recap). */
export async function postCount(author: string, from: number, to: number): Promise<number> {
  const c = await db();
  const { count, error } = await c.from("forum_posts").select("id", { count: "exact", head: true })
    .eq("author", author).is("deleted_at", null).gte("created_at", new Date(from).toISOString()).lt("created_at", new Date(to).toISOString());
  if (error) throw fail(error);
  return count ?? 0;
}
