import { PLATFORM, avatarImg, forumShareBody, isOnline, social, timeAgo, type Friend } from "@joanagame/shared";
import {
  ForumsUnavailable, POSTS_PER_PAGE, POST_MAX, THREADS_PER_PAGE, TITLE_MAX,
  amModerator, boardThreads, forumActivity, knownPeople, moreFromBoard, peopleActivity, popularThreads, postCounts, closeReport, countView, deletePost, editPost, firstNewPost, followThread, followedThreads, forumBoards,
  forumThread, forumsEnabled, latestThreads, likePost, loadDraft, markAnswer, moderateThread, newThread, openReports,
  pageOfPost, parsePost, postPreview, postSnippet, quoteOf, replyTo, reportPost, saveDraft, searchThreads, threadPosts, threadPulse,
  type Board, type ForumAuthor, type ForumDoing, type Inline, type Post, type Thread, type ThreadSort,
} from "@joanagame/shared/forums";
import { gameById, playUrl } from "../catalog/catalog";
import { playOnClick } from "../components/launch";
import { ROUTE_EVENT, link, navigate } from "../app/router";
import { avatar } from "../components/avatar";
import { openAuth } from "../components/authDialog";
import { Dialog } from "../components/dialog";
import { h, type Child } from "../components/dom";
import { icon } from "../components/icons";
import { sfx } from "../components/sound";
import { toast } from "../components/toast";
import { ghostRows } from "../components/ghost";
import { bg, empty, type RoutedPage, type View, type ViewContext } from "./parts";
import { profileLink } from "./social";
import { fillNameInsignia, insigniaSlot } from "./badges";

/**
 * The forums: boards (one per game, and general ones), each a list of threads, each thread a list
 * of posts. Anyone can read; signed-in players post, reply, like, quote, follow and report, and
 * moderators pin, lock, move and clear reports. Addresses:
 *   /forums                 the boards, what's new and what you follow
 *   /forums/<board>         a board's threads (?sort=, ?page=)
 *   /forums/t/<id>          a thread (?page=, ?post= to go to one post)
 *   /forums/new             start a thread (?board=)
 *   /forums/search?q=       threads with these words
 *   /forums/reports         moderators: reports to look at
 */

const SORTS: [ThreadSort, string][] = [["active", "active"], ["new", "newest"], ["top", "top"], ["replies", "most replies"], ["unanswered", "unanswered"]];
const ago = (iso: string): string => timeAgo(Date.parse(iso));
const fullDate = (iso: string): string => new Date(iso).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });
const plural = (n: number, one: string, many = `${one}s`): string => `${n.toLocaleString()} ${n === 1 ? one : many}`;
const joinedOn = (iso: string): string => new Date(iso).toLocaleDateString(undefined, { month: "short", year: "numeric" });

// ——— which boards have something new: when you last looked at each, kept on this device ———
const SEEN_KEY = "jweb.forum.seen";
function seenBoards(): Record<string, string> {
  try { return JSON.parse(localStorage.getItem(SEEN_KEY) ?? "{}") as Record<string, string>; } catch { return {}; }
}
function markSeen(ids: string[]): void {
  const seen = seenBoards();
  const now = new Date().toISOString();
  for (const id of ids) seen[id] = now;
  try { localStorage.setItem(SEEN_KEY, JSON.stringify(seen)); } catch { /* (private mode: no dots, nothing lost) */ }
}

/** Something that may fail: a message on the toast, and false. */
async function act(btn: HTMLButtonElement | null, work: () => Promise<unknown>, done?: string): Promise<boolean> {
  if (btn) btn.disabled = true;
  try {
    await work();
    if (done) toast(done, "good");
    return true;
  } catch (e) {
    sfx("error");
    toast((e as Error).message, "bad");
    return false;
  } finally {
    if (btn) btn.disabled = false;
  }
}

// ——— small pieces ———

function nameOf(a: ForumAuthor | null): Child {
  return a ? h("a", { class: "fm-name", href: profileLink(a.username), "data-sfx": "nav", "data-player": a.username }, a.display_name) : h("span", { class: "fm-name gone" }, "someone");
}

function badges(t: Thread): HTMLElement {
  return h("span", { class: "fm-badges" },
    t.pinned && h("span", { class: "fm-badge pin", title: "Pinned" }, icon("pin", 14)),
    t.locked && h("span", { class: "fm-badge lock", title: "Locked" }, icon("lock", 14)),
    t.answer && h("span", { class: "fm-badge answered", title: "Answered" }, icon("check", 14)));
}

/** A board's little square: the game's picture for a game's board, its icon for the others. */
function boardMark(b: { icon: string; game: string | null }): HTMLElement {
  const game = b.game ? gameById(b.game) : null;
  return game?.coverSmall
    ? h("span", { class: "fm-ic art", style: bg(game.coverSmall), "aria-hidden": "true" })
    : h("span", { class: "fm-ic", "aria-hidden": "true" }, icon(b.icon, 22));
}

function threadRow(t: Thread, boards?: Map<string, Board>): HTMLElement {
  const board = boards?.get(t.board);
  return h("a", { class: `fm-row${t.unread ? " unread" : ""}${t.pinned ? " pinned" : ""}`, href: link(`forums/t/${t.id}`), "data-sfx": "nav" },
    t.author ? avatar(t.author.pic, "sm") : h("span", { class: "avatar avatar-sm fm-noone" }),
    h("span", { class: "fm-main" },
      h("span", { class: "fm-title" }, badges(t), h("span", { class: "fm-title-text" }, t.title)),
      h("small", null, board && h("span", { class: "fm-in" }, board.title), `by ${t.author?.display_name ?? "someone"} · ${ago(t.createdAt)}`)),
    h("span", { class: "fm-num" }, h("b", null, t.replies.toLocaleString()), h("small", null, t.replies === 1 ? "reply" : "replies")),
    h("span", { class: "fm-num hide-phone" }, h("b", null, t.views.toLocaleString()), h("small", null, t.views === 1 ? "view" : "views")),
    h("span", { class: "fm-last" }, h("small", null, ago(t.lastPostAt)), h("small", null, t.lastPostBy ? `by ${t.lastPostBy.display_name}` : "")),
    t.unread && h("span", { class: "fm-dot", title: "New posts" }));
}

function threadList(threads: Thread[], boards?: Map<string, Board>, none?: HTMLElement): HTMLElement {
  return threads.length
    ? h("div", { class: "fm-list", role: "list" }, threads.map(t => { const r = threadRow(t, boards); r.setAttribute("role", "listitem"); return r; }))
    : none ?? empty("forum", "Nothing here yet", "Be the first to start a thread.");
}

/** Pages 1 … n, with the ones near this one; `href` makes each page's address. */
function pager(total: number, per: number, at: number, href: (n: number) => string): HTMLElement | null {
  const pages = Math.max(1, Math.ceil(total / per));
  if (pages <= 1) return null;
  const want = new Set([1, pages, at - 1, at, at + 1].filter(n => n >= 1 && n <= pages));
  const nums = [...want].sort((a, b) => a - b);
  const items: Child[] = [];
  nums.forEach((n, i) => {
    if (i && n - nums[i - 1]! > 1) items.push(h("span", { class: "fm-gap" }, "…"));
    items.push(h("a", { class: "fm-pg", href: href(n), "aria-current": n === at ? "page" : null, "aria-label": `Page ${n}` }, String(n)));
  });
  return h("nav", { class: "fm-pager", "aria-label": "Pages" },
    at > 1 ? h("a", { class: "fm-pg fm-step", href: href(at - 1), "aria-label": "Previous page" }, icon("chevronLeft", 16)) : null,
    items,
    at < pages ? h("a", { class: "fm-pg fm-step", href: href(at + 1), "aria-label": "Next page" }, icon("chevronRight", 16)) : null);
}

function withQuery(path: string, q: Record<string, string | number | null>): string {
  const p = new URLSearchParams();
  for (const [k, v] of Object.entries(q)) if (v !== null && v !== "" && !(k === "page" && v === 1) && !(k === "sort" && v === "active")) p.set(k, String(v));
  const s = p.toString();
  return s ? `${path}?${s}` : path;
}

// ——— what a post says ———

function inline(parts: Inline[]): Child[] {
  return parts.map(p => {
    switch (p.t) {
      case "text": return p.v;
      case "b": return h("strong", null, p.v);
      case "i": return h("em", null, p.v);
      case "code": return h("code", null, p.v);
      case "link": return h("a", { href: p.href, target: "_blank", rel: "noopener noreferrer nofollow ugc" }, p.v);
      case "mention": return h("a", { class: "fm-mention", href: profileLink(p.v) }, `@${p.v}`);
      case "spoiler": {
        const s = h("span", { class: "fm-spoiler", tabindex: "0", role: "button", "aria-label": "Spoiler: press to show" }, p.v);
        const show = () => { s.classList.add("shown"); s.removeAttribute("role"); s.removeAttribute("tabindex"); s.removeAttribute("aria-label"); };
        s.addEventListener("click", show);
        s.addEventListener("keydown", e => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); show(); } });
        return s;
      }
    }
  });
}

function lines(ls: Inline[][]): Child[] {
  return ls.flatMap((l, i) => (i ? [h("br"), ...inline(l)] : inline(l)));
}

export function postText(body: string): HTMLElement {
  return h("div", { class: "fm-text" }, parsePost(body).map(b =>
    b.t === "p" ? h("p", null, lines(b.lines))
      : b.t === "quote" ? h("blockquote", { class: "fm-quote" }, b.who && h("cite", null, `@${b.who} wrote`), h("p", null, lines(b.lines)))
        : h("pre", null, h("code", null, b.v))));
}

// ——— writing: a box with a few marks, a preview, and a draft kept on this device ———

interface Composer { el: HTMLElement; text: () => string; set: (t: string) => void; focus: () => void; clear: () => void }

function composer(o: { draft: string; initial?: string; placeholder: string; submit: string; onSubmit: (text: string, btn: HTMLButtonElement) => Promise<boolean>; onCancel?: () => void; extra?: HTMLElement }): Composer {
  const area = h("textarea", { class: "fm-area", rows: "6", maxlength: String(POST_MAX), placeholder: o.placeholder, "aria-label": o.placeholder });
  area.value = o.initial ?? loadDraft(o.draft);
  const count = h("span", { class: "fm-count", "aria-live": "polite" });
  const saved = h("span", { class: "fm-saved" }, icon("check", 14), "draft saved");
  const preview = h("div", { class: "fm-preview", hidden: true });
  const writeBtn = h("button", { type: "button", "aria-pressed": "true" }, "write");
  const previewBtn = h("button", { type: "button", "aria-pressed": "false" }, "preview");
  const recount = () => {
    const n = area.value.length;
    count.textContent = n > POST_MAX - 500 ? `${(POST_MAX - n).toLocaleString()} left` : "";
    send.disabled = !area.value.trim();
  };
  // ——— @name: people you might mean, as a row of names under the box (Tab takes the first)
  const suggest = h("div", { class: "fm-suggest", role: "listbox", "aria-label": "People to mention", hidden: true });
  let mention: { start: number; q: string } | null = null;
  let lookup = 0;
  const mentionHere = (): { start: number; q: string } | null => {
    const at = area.selectionStart;
    if (at !== area.selectionEnd) return null;
    const m = /(^|[\s(>])@([A-Za-z0-9_]{1,20})$/.exec(area.value.slice(Math.max(0, at - 24), at));
    return m ? { start: at - m[2]!.length - 1, q: m[2]! } : null;
  };
  const pickName = (username: string) => {
    if (!mention) return;
    area.setRangeText(`@${username} `, mention.start, area.selectionStart, "end");
    hideSuggest();
    area.focus();
    area.dispatchEvent(new Event("input"));
  };
  const hideSuggest = () => { suggest.hidden = true; suggest.replaceChildren(); mention = null; };
  const showSuggest = (people: { username: string; display_name: string }[]) => {
    const seen = new Set<string>();
    const list = people.filter(p => !seen.has(p.username.toLowerCase()) && seen.add(p.username.toLowerCase())).slice(0, 6);
    if (!list.length) { suggest.hidden = true; suggest.replaceChildren(); return; }
    suggest.hidden = false;
    suggest.replaceChildren(h("small", null, "mention"), ...list.map((p, i) => h("button", {
      class: "fm-chip", type: "button", role: "option", "aria-selected": String(i === 0), "data-sfx": "pick",
      onmousedown: (e: Event) => e.preventDefault(), onclick: () => pickName(p.username),
    }, h("b", null, `@${p.username}`), p.display_name.toLowerCase() !== p.username.toLowerCase() && h("span", null, p.display_name))));
  };
  const findPeople = () => {
    mention = mentionHere();
    window.clearTimeout(lookup);
    if (!mention) { hideSuggest(); return; }
    const q = mention.q.toLowerCase();
    const friends = social.state.friends.filter(f => f.status === "friend");
    const local = [...friends, ...knownPeople()].filter(p => p.username.toLowerCase().startsWith(q) || p.display_name.toLowerCase().startsWith(q));
    showSuggest(local);
    if (local.length < 3 && q.length >= 2) {
      const asked = mention;
      lookup = window.setTimeout(() => void social.search(q).then(found => { if (mention === asked) showSuggest([...local, ...found.filter(p => p.username.toLowerCase().includes(q) || p.display_name.toLowerCase().includes(q))]); }, () => undefined), 250);
    }
  };
  area.addEventListener("keydown", e => {
    if (suggest.hidden) return;
    if (e.key === "Tab" && !e.shiftKey) { const first = suggest.querySelector<HTMLButtonElement>(".fm-chip"); if (first) { e.preventDefault(); first.click(); } }
    else if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); hideSuggest(); }
  });
  area.addEventListener("click", findPeople);
  area.addEventListener("blur", () => window.setTimeout(() => { if (document.activeElement !== area && !suggest.contains(document.activeElement)) hideSuggest(); }, 150));

  let saveTimer = 0;
  area.addEventListener("input", () => {
    recount();
    findPeople();
    window.clearTimeout(saveTimer);
    saved.classList.remove("on");
    saveTimer = window.setTimeout(() => { saveDraft(o.draft, area.value); if (area.value.trim() && !o.initial) saved.classList.add("on"); }, 700);
  });
  const showPreview = (on: boolean) => {
    writeBtn.setAttribute("aria-pressed", String(!on));
    previewBtn.setAttribute("aria-pressed", String(on));
    area.hidden = on;
    tools.hidden = on;
    if (on) hideSuggest();
    preview.hidden = !on;
    if (on) preview.replaceChildren(area.value.trim() ? postText(area.value) : h("p", { class: "muted" }, "Nothing to show yet."));
    else area.focus();
  };
  writeBtn.addEventListener("click", () => showPreview(false));
  previewBtn.addEventListener("click", () => showPreview(true));

  /** Put marks around what's chosen (or `fill` when nothing is). */
  const wrap = (before: string, after: string, fill: string) => {
    const { selectionStart: a, selectionEnd: b, value } = area;
    const chosen = value.slice(a, b) || fill;
    area.setRangeText(before + chosen + after, a, b, "end");
    area.setSelectionRange(a + before.length, a + before.length + chosen.length);
    area.focus();
    area.dispatchEvent(new Event("input"));
  };
  /** Start each chosen line with "> ". */
  const quoteLines = () => {
    const { selectionStart: a, selectionEnd: b, value } = area;
    const from = value.lastIndexOf("\n", a - 1) + 1;
    const text = value.slice(from, b) || "quote";
    area.setRangeText(text.split("\n").map(l => `> ${l}`).join("\n"), from, b, "end");
    area.focus();
    area.dispatchEvent(new Event("input"));
  };
  const tool = (ic: string, label: string, run: () => void) =>
    h("button", { class: "fm-tool", type: "button", title: label, "aria-label": label, "data-sfx": "pick", onclick: run }, icon(ic, 17));
  const tools = h("div", { class: "fm-tools", role: "toolbar", "aria-label": "Formatting" },
    tool("bold", "Bold", () => wrap("**", "**", "bold")),
    tool("italic", "Italic", () => wrap("*", "*", "italic")),
    tool("code", "Code", () => wrap("`", "`", "code")),
    tool("spoiler", "Spoiler", () => wrap("||", "||", "spoiler")),
    tool("quote", "Quote", quoteLines),
    tool("link", "Link", () => wrap("", "", "https://")));

  const send = h("button", { class: "btn btn-accent", type: "submit" }, icon("send", 18), o.submit);
  const form = h("form", { class: "fm-compose" },
    o.extra,
    h("div", { class: "fm-compose-top" },
      h("div", { class: "segmented fm-mode", role: "group", "aria-label": "Write or preview" }, writeBtn, previewBtn),
      tools),
    area, suggest, preview,
    h("div", { class: "fm-compose-foot" },
      h("small", { class: "fm-hint hide-phone" }, "**bold**  *italic*  `code`  ||spoiler||  > quote  @name"),
      saved, count,
      o.onCancel && h("button", { class: "btn", type: "button", "data-sfx": "back", onclick: o.onCancel }, "Cancel"),
      send));
  form.addEventListener("submit", async e => {
    e.preventDefault();
    const text = area.value.trim();
    if (!text) return;
    if (await o.onSubmit(text, send)) {
      saveDraft(o.draft, "");
      area.value = "";
      saved.classList.remove("on");
      recount();
    }
  });
  // (Ctrl or ⌘ and Enter sends it)
  area.addEventListener("keydown", e => {
    if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) { e.preventDefault(); form.requestSubmit(); }
  });
  recount();
  return {
    el: form,
    text: () => area.value,
    set: t => { area.value = t; recount(); saveDraft(o.draft, t); },
    focus: () => { showPreview(false); area.focus(); area.setSelectionRange(area.value.length, area.value.length); },
    clear: () => { area.value = ""; recount(); },
  };
}

// ——— dialogs ———

function confirmBox(title: string, text: string, ok: string, run: (btn: HTMLButtonElement) => Promise<boolean>): void {
  const d = new Dialog(title, "confirm");
  d.set(h("h2", null, title), h("p", null, text),
    h("div", { class: "dialog-actions" },
      h("button", { class: "btn", type: "button", "data-sfx": "back", onclick: () => d.close() }, "Keep it"),
      h("button", { class: "btn btn-danger", type: "button", onclick: async (e: Event) => { if (await run(e.currentTarget as HTMLButtonElement)) d.close(); } }, icon("trash", 18), ok)));
  d.open();
}

const REASONS = ["Spam or advertising", "Rude or hurtful", "Not safe for everyone", "Sharing private details", "Something else"];

function reportBox(post: Post): void {
  const d = new Dialog("Report this post", "fm-report");
  const pick = h("select", { class: "select", "aria-label": "What's wrong" }, REASONS.map(r => h("option", { value: r }, r)));
  const more = h("textarea", { class: "fm-area", rows: "3", maxlength: "240", placeholder: "Anything the moderators should know (optional)" });
  d.set(h("h2", null, "Report this post"),
    h("p", null, "The moderators will look at it. Whoever wrote it won't know it was you."),
    h("label", { class: "fm-field" }, h("span", null, "What's wrong"), pick),
    h("label", { class: "fm-field" }, h("span", null, "More"), more),
    h("div", { class: "dialog-actions" },
      h("button", { class: "btn", type: "button", "data-sfx": "back", onclick: () => d.close() }, "Cancel"),
      h("button", {
        class: "btn btn-accent", type: "button",
        onclick: async (e: Event) => {
          const reason = more.value.trim() ? `${pick.value}: ${more.value.trim()}` : pick.value;
          if (await act(e.currentTarget as HTMLButtonElement, () => reportPost(post.id, reason), "Thanks. The moderators will take a look")) d.close();
        },
      }, icon("flag", 18), "Send report")));
  d.open();
}

function moveBox(t: Thread, boards: Board[], done: () => void): void {
  const d = new Dialog("Move this thread", "fm-move");
  const pick = h("select", { class: "select", "aria-label": "Board" }, boards.map(b => h("option", { value: b.id, selected: b.id === t.board }, b.title)));
  d.set(h("h2", null, "Move this thread"),
    h("label", { class: "fm-field" }, h("span", null, "To the board"), pick),
    h("div", { class: "dialog-actions" },
      h("button", { class: "btn", type: "button", "data-sfx": "back", onclick: () => d.close() }, "Cancel"),
      h("button", {
        class: "btn btn-accent", type: "button",
        onclick: async (e: Event) => {
          if (await act(e.currentTarget as HTMLButtonElement, () => moderateThread(t.id, { board: pick.value }), "Moved")) { d.close(); done(); }
        },
      }, icon("move", 18), "Move")));
  d.open();
}

/** Send a thread to a friend: it arrives in your chat with them as a card that opens it. */
function sendBox(t: Thread): void {
  const d = new Dialog("Send to a friend", "fm-send");
  const list = h("div", { class: "fm-send-list", role: "list" });
  const draw = () => {
    const friends = social.state.friends.filter(f => f.status === "friend")
      .sort((a, b) => Number(isOnline(b.lastSeen)) - Number(isOnline(a.lastSeen)) || a.display_name.localeCompare(b.display_name));
    list.replaceChildren(...(friends.length
      ? friends.map((f: Friend) => h("button", {
        class: "fm-send-row", type: "button", role: "listitem",
        onclick: (e: Event) => void act(e.currentTarget as HTMLButtonElement, () => social.send(f.id, forumShareBody(t.id, t.title)), `Sent to ${f.display_name}`).then(ok => { if (ok) { sfx("press"); d.close(); } }),
      }, avatar(f.pic, "sm"), h("span", null, h("b", null, f.display_name), h("small", null, `@${f.username}`)), h("i", isOnline(f.lastSeen) ? { class: "fm-online", title: "Online" } : { class: "fm-online off", "aria-hidden": "true" }), icon("send", 16)))
      : [empty("users", "No friends yet", "Add friends on the Social page, then share threads with them here.", h("a", { class: "btn btn-sm", href: link("social"), onclick: () => d.close() }, "Social"))]));
  };
  d.set(h("h2", null, "Send to a friend"), h("p", null, `“${t.title}” goes to your chat with them, as a card that opens it.`), list,
    h("div", { class: "dialog-actions" }, h("button", { class: "btn", type: "button", "data-sfx": "back", onclick: () => d.close() }, "Cancel")));
  draw();
  if (social.state.status !== "ready") void social.refresh().then(draw, () => undefined);
  d.open();
}

// ——— the page ———

function loading(): HTMLElement {
  return ghostRows(4, { className: "fm-loading" });
}

/**
 * On a phone the side panels sit under the boards: each folds to its title bar, with a button to
 * open it (Following starts open). On a wider screen the button isn't there and they all show.
 */
function foldOnPhone(side: Element | null): void {
  for (const card of side?.querySelectorAll<HTMLElement>(":scope > section.card") ?? []) {
    const title = card.querySelector(":scope > .card-title");
    if (!title) continue;
    const open = title.textContent === "Following";
    card.classList.add("fm-fold");
    card.classList.toggle("open", open);
    const btn = h("button", { class: "fm-fold-btn", type: "button", "aria-expanded": String(open), "aria-label": `Show ${title.textContent}`, "data-sfx": "pick" }, icon("down", 18));
    btn.addEventListener("click", () => {
      const now = !card.classList.contains("open");
      card.classList.toggle("open", now);
      btn.setAttribute("aria-expanded", String(now));
    });
    title.append(btn);
  }
}

/** The forums can't be shown: accounts off, not set up, or something went wrong. */
function trouble(e: unknown, retry: () => void): HTMLElement {
  if (e instanceof ForumsUnavailable) {
    return h("section", { class: "card fm-gate" },
      empty("forum", e.why === "off" ? "Forums are coming" : "Forums aren't set up yet",
        e.why === "off" ? "The forums need accounts, and accounts aren't switched on for this site yet." : "The site's database doesn't have the forums yet (supabase/migrations/0010_forums.sql)."));
  }
  return empty("info", "Couldn't load the forums", (e as Error)?.message ?? "Something went wrong.", h("button", { class: "btn btn-sm", type: "button", onclick: retry }, "Try again"));
}

function signInBox(what: string): HTMLElement {
  return h("div", { class: "card fm-signin" },
    h("span", { class: "fm-ic" }, icon("user", 22)),
    h("p", null, `Sign in ${what}.`),
    h("button", { class: "btn btn-accent", type: "button", onclick: () => openAuth("signin") }, "Sign in"),
    h("button", { class: "btn", type: "button", onclick: () => openAuth("signup") }, "Make an account"));
}

function searchForm(q = "", board?: string): HTMLFormElement {
  const input = h("input", { type: "search", value: q, placeholder: board ? "Search this board…" : "Search the forums…", "aria-label": "Search the forums", enterkeyhint: "search", autocomplete: "off" });
  const f = h("form", { class: "big-search fm-search", role: "search" }, icon("search", 20), input);
  f.addEventListener("submit", e => {
    e.preventDefault();
    const v = input.value.trim();
    if (v.length >= 2) navigate(withQuery("forums/search", { q: v, board: board ?? null }));
    else toast("Type at least two letters", "info");
  });
  return f;
}

export const ForumsView: View = first => {
  const page: RoutedPage = h("div", { class: "page forums-page", dataset: { section: "forums" } });
  const signedIn = first.account.status === "signed-in";
  if (!forumsEnabled()) {
    page.append(h("header", { class: "page-head" }, h("div", null, h("h1", null, "Forums"), h("p", null, "Talk games with everyone"))),
      trouble(new ForumsUnavailable("off"), () => undefined));
    return page;
  }
  let ctx = first;
  const draw = (): void => {
    const [, sub, arg] = ctx.route.parts;
    document.title = `Forums · ${PLATFORM.name}`;
    if (!sub) front(page, ctx, signedIn);
    else if (sub === "t" && arg && /^\d+$/.test(arg)) threadPage(page, ctx, Number(arg), signedIn, draw);
    else if (sub === "new") newThreadPage(page, ctx, signedIn);
    else if (sub === "search") searchPage(page, ctx);
    else if (sub === "reports") reportsPage(page, draw);
    else boardPage(page, ctx, sub, signedIn);
  };
  draw();
  // Moving about inside the forums (a board, a thread, another page) changes this page in place:
  // only going to another tab turns the page.
  page.reroute = route => {
    if ((route.parts[0] ?? "") !== "forums") return false;
    ctx = { ...ctx, route };
    if (!route.query.get("post")) window.scrollTo(0, 0);
    draw();
    return true;
  };
  return page;
};

// /forums
function front(page: HTMLElement, ctx: ViewContext, signedIn: boolean): void {
  const boardsBox = h("section", { class: "card fm-boards", "aria-label": "Boards" }, loading());
  const latestBox = h("div", null, loading());
  const followBox = h("div", null, loading());
  const popularBox = h("div", null, loading());
  const popular = h("section", { class: "card" }, h("h2", { class: "card-title" }, icon("trophy", 20), "Popular this week"), popularBox);
  const friendsBox = h("div", null, loading());
  const friends = signedIn ? h("section", { class: "card", hidden: true }, h("h2", { class: "card-title" }, icon("users", 20), "Your friends"), friendsBox) : null;
  const modSlot = h("div", { class: "fm-modslot" });
  page.replaceChildren(
    h("header", { class: "page-head fm-head" },
      h("div", null, h("h1", null, "Forums"), h("p", null, "Talk games with everyone: tips, questions, ideas and news")),
      h("div", { class: "head-tools" }, searchForm(),
        h("a", { class: "btn btn-accent btn-lg", href: link("forums/new"), "data-sfx": "nav" }, icon("plus", 20), "New thread"))),
    h("div", { class: "fm-front" },
      boardsBox,
      h("aside", { class: "fm-side" },
        modSlot,
        signedIn && h("section", { class: "card" }, h("h2", { class: "card-title" }, icon("bell", 20), "Following"), followBox),
        friends,
        popular,
        h("section", { class: "card" }, h("h2", { class: "card-title" }, icon("clock", 20), "Latest"), latestBox))));

  foldOnPhone(page.querySelector(".fm-side"));
  const retry = () => front(page, ctx, signedIn);
  void forumBoards().then(boards => {
    const map = new Map(boards.map(b => [b.id, b]));
    const total = boards.reduce((n, b) => n + b.posts, 0);
    // (a board you've never looked at starts from now, so a first visit isn't all dots)
    const seen = seenBoards();
    const fresh = boards.filter(b => !seen[b.id]).map(b => b.id);
    if (fresh.length) markSeen(fresh);
    const isNew = (b: Board) => !!b.last && !!seen[b.id] && b.last.by?.id !== ctx.account.userId && Date.parse(b.last.at) > Date.parse(seen[b.id]!);
    const rows = boards.map(b => h("a", { class: `fm-board${isNew(b) ? " unread" : ""}`, href: link(`forums/${b.id}`), role: "listitem", "data-sfx": "nav" },
        isNew(b) && h("span", { class: "fm-dot", title: "New posts" }),
        boardMark(b),
        h("span", { class: "fm-bt" }, h("b", null, b.title, b.modsOnly && h("span", { class: "fm-badge lock", title: "Only moderators start threads here" }, icon("lock", 12))), h("small", null, b.blurb)),
        h("span", { class: "fm-num hide-phone" }, h("b", null, b.threads.toLocaleString()), h("small", null, b.threads === 1 ? "thread" : "threads")),
        h("span", { class: "fm-num hide-phone" }, h("b", null, b.posts.toLocaleString()), h("small", null, b.posts === 1 ? "post" : "posts")),
        h("span", { class: `fm-last${b.last?.by ? " with-pic" : ""}` }, b.last
          ? [b.last.by && h("span", { class: "fm-last-pic", title: b.last.by.display_name }, avatarImg(b.last.by.pic, 32)),
            h("span", { class: "fm-last-text" }, h("small", { class: "fm-last-title" }, b.last.title), h("small", null, `${ago(b.last.at)}${b.last.by ? ` · ${b.last.by.display_name}` : ""}`))]
          : h("small", null, "no threads yet"))));
    const readAll = boards.some(isNew) && h("button", {
      class: "fm-readall", type: "button", "data-sfx": "pick",
      onclick: (e: Event) => {
        markSeen(boards.map(b => b.id));
        for (const r of rows) { r.classList.remove("unread"); r.querySelector(".fm-dot")?.remove(); }
        (e.currentTarget as HTMLElement).remove();
      },
    }, icon("check", 15), "mark all read");
    boardsBox.replaceChildren(
      h("div", { class: "fm-boards-head" }, h("span", null, "boards"), readAll, h("small", null, `${plural(boards.reduce((n, b) => n + b.threads, 0), "thread")} · ${plural(total, "post")}`)),
      h("div", { role: "list" }, rows));
    if (friends) {
      void friendIds().then(ids => ids.length ? peopleActivity(ids, 4) : []).then(ds => {
        if (!ds.length) { friends.remove(); return; }
        friendsBox.replaceChildren(forumDoings(ds));
        friends.hidden = false;
      }, () => friends.remove());
    }
    void popularThreads(5).then(ts => { if (ts.length) popularBox.replaceChildren(sideList(ts, map, "")); else popular.remove(); }, () => popular.remove());
    void latestThreads(8).then(ts => latestBox.replaceChildren(sideList(ts, map, "Nothing posted yet.")), e => latestBox.replaceChildren(trouble(e, retry)));
    if (signedIn) void followedThreads().then(ts => followBox.replaceChildren(sideList(ts, map, "Threads you start, reply to or follow show up here.")), () => followBox.replaceChildren());
    void amModerator().then(mod => {
      if (!mod) return;
      void openReports().then(rs => modSlot.replaceChildren(h("a", { class: `card fm-modlink${rs.length ? " hot" : ""}`, href: link("forums/reports"), "data-sfx": "nav" },
        icon("shield", 20), h("span", null, "Moderation"), h("b", null, rs.length ? plural(rs.length, "report") : "no reports"))), () => undefined);
    });
  }, e => { if (boardsBox.isConnected) page.querySelector(".fm-front")?.replaceWith(trouble(e, retry)); });
}

/**
 * Someone's forums, for their profile: how much they've posted, and their latest threads. It
 * leaves itself out when the forums aren't set up, or they've never posted.
 */
export function forumActivityCard(user: { id: string; display_name: string }): HTMLElement {
  const box = h("section", { class: "card card-pad fm-activity", "aria-label": `${user.display_name} on the forums` },
    h("h2", { class: "card-title" }, icon("forum", 20), "On the forums"), loading());
  // (gone, with the section it sits in)
  const drop = () => (box.parentElement?.matches(".section") ? box.parentElement : box).remove();
  if (!forumsEnabled()) { queueMicrotask(drop); return box; }
  void Promise.all([forumActivity(user.id), forumBoards()]).then(([a, boards]) => {
    if (!a.posts && !a.threads) { drop(); return; }
    box.replaceChildren(
      h("h2", { class: "card-title" }, icon("forum", 20), "On the forums",
        h("small", null, `${plural(a.posts, "post")} · ${plural(a.threads, "thread")}`)),
      a.latest.length ? sideList(a.latest, new Map(boards.map(b => [b.id, b])), "") : h("p", { class: "fm-none" }, `${user.display_name} hasn't started a thread yet.`));
  }, drop);
  return box;
}

/** Your friends' ids, once the friends list has loaded (none if it can't). */
function friendIds(): Promise<string[]> {
  return new Promise(done => {
    let off = () => {};
    const timer = window.setTimeout(() => { off(); done([]); }, 10_000);
    off = social.subscribe(s => {
      if (s.status === "loading") return;
      window.clearTimeout(timer);
      queueMicrotask(() => off());
      done(s.status === "ready" ? s.friends.map(f => f.id) : []);
    });
  });
}

/**
 * What friends have posted lately, one line each: who, whether they started the thread or replied,
 * the thread, and a little of what they said. Each goes straight to their post.
 */
export function forumDoings(ds: ForumDoing[], boards?: Map<string, Board>): HTMLElement {
  return h("div", { class: "fm-mini fm-doings", role: "list" }, ds.map(d => h("a", {
    class: "fm-mini-row fm-doing", href: link(`forums/t/${d.thread.id}?post=${d.post}`), role: "listitem", "data-sfx": "nav",
  },
  avatar(d.who.pic, "sm"),
  h("span", { class: "fm-doing-text" },
    h("small", null, h("b", null, d.who.display_name), d.started ? " started a thread" : " replied",
      boards?.get(d.thread.board) ? ` in ${boards.get(d.thread.board)!.title}` : "", ` · ${ago(d.at)}`),
    h("span", { class: "fm-title-text" }, d.thread.title),
    d.snippet && !d.started && h("small", { class: "fm-doing-say" }, `“${d.snippet}”`)))));
}

/** What friends have posted on the forums lately, for the Social page; null when the forums are off. */
export function friendsOnForums(ids: string[], into: (list: HTMLElement | null) => void): void {
  if (!forumsEnabled() || !ids.length) { into(null); return; }
  void Promise.all([peopleActivity(ids, 3), forumBoards()]).then(([ds, boards]) => into(ds.length ? forumDoings(ds, new Map(boards.map(b => [b.id, b]))) : null), () => into(null));
}

/** A short list of threads for the side of the front page. */
function sideList(ts: Thread[], boards: Map<string, Board>, none: string): HTMLElement {
  if (!ts.length) return h("p", { class: "fm-none" }, none);
  return h("div", { class: "fm-mini", role: "list" }, ts.map(t => h("a", { class: `fm-mini-row${t.unread ? " unread" : ""}`, href: link(`forums/t/${t.id}`), role: "listitem", "data-sfx": "nav" },
    h("span", { class: "fm-title" }, badges(t), h("span", { class: "fm-title-text" }, t.title)),
    h("small", null, `${boards.get(t.board)?.title ?? ""} · ${plural(t.replies, "reply", "replies")} · ${ago(t.lastPostAt)}`),
    t.unread && h("span", { class: "fm-dot", title: "New posts" }))));
}

// /forums/<board>
function boardPage(page: HTMLElement, ctx: ViewContext, id: string, signedIn: boolean): void {
  const sort = (SORTS.find(s => s[0] === ctx.route.query.get("sort"))?.[0]) ?? "active";
  const at = Math.max(1, Number(ctx.route.query.get("page")) || 1);
  const list = h("section", { class: "card fm-threads" }, loading());
  const title = h("h1", null, "…");
  const blurb = h("p", null, "");
  const newBtn = h("a", { class: "btn btn-accent btn-lg", href: link(withQuery("forums/new", { board: id })), "data-sfx": "nav" }, icon("plus", 20), "New thread");
  page.replaceChildren(
    h("a", { class: "back", href: link("forums"), "data-sfx": "back" }, icon("chevronLeft", 18), "forums"),
    h("header", { class: "page-head fm-head" }, h("div", null, title, blurb), h("div", { class: "head-tools" }, searchForm("", id), newBtn)),
    h("div", { class: "fm-sorts segmented", role: "group", "aria-label": "Order" },
      SORTS.map(([s, label]) => h("a", { href: link(withQuery(`forums/${id}`, { sort: s })), "aria-pressed": String(s === sort), "data-sfx": "pick", role: "button" }, label))),
    list);
  void Promise.all([forumBoards(), boardThreads(id, sort, at), amModerator()]).then(([boards, { threads, total }, mod]) => {
    if (!list.isConnected) return;
    const b = boards.find(x => x.id === id);
    if (!b) {
      page.replaceChildren(h("a", { class: "back", href: link("forums") }, icon("chevronLeft", 18), "forums"), empty("forum", "No board here", "It may have moved. Pick one from the forums.", h("a", { class: "btn btn-sm", href: link("forums") }, "All boards")));
      return;
    }
    document.title = `${b.title} · Forums · ${PLATFORM.name}`;
    markSeen([id]);
    title.textContent = b.title;
    blurb.textContent = b.blurb;
    // (a game's board: the game is one press away)
    const game = b.game ? gameById(b.game) : undefined;
    if (game) blurb.after(playOnClick(h("a", { class: "btn btn-sm fm-play", href: playUrl(game) }, icon("play", 15), `Play ${game.title}`), game));
    if (b.modsOnly && !mod) newBtn.remove();
    list.replaceChildren(
      h("div", { class: "fm-list-head" }, h("span", null, plural(total, "thread")), h("span", { class: "hide-phone" }, "replies"), h("span", { class: "hide-phone" }, "views"), h("span", { class: "hide-phone" }, "last post")),
      threadList(threads, undefined, empty("forum", sort === "unanswered" ? "Everything has an answer" : "No threads yet", sort === "unanswered" ? "Every thread here has a reply." : "Start the first one.")));
    const p = pager(total, THREADS_PER_PAGE, at, n => link(withQuery(`forums/${id}`, { sort, page: n })));
    if (p) list.after(p);
  }, e => list.replaceWith(trouble(e, () => boardPage(page, ctx, id, signedIn))));
}

// /forums/search?q=
function searchPage(page: HTMLElement, ctx: ViewContext): void {
  const q = ctx.route.query.get("q") ?? "";
  const board = ctx.route.query.get("board") ?? undefined;
  const list = h("section", { class: "card fm-threads" }, loading());
  page.replaceChildren(
    h("a", { class: "back", href: link(board ? `forums/${board}` : "forums"), "data-sfx": "back" }, icon("chevronLeft", 18), board ? "back to the board" : "forums"),
    h("header", { class: "page-head fm-head" }, h("div", null, h("h1", null, "Search"), h("p", null, q ? `Threads about “${q}”` : "Find a thread")), h("div", { class: "head-tools" }, searchForm(q, board))),
    list);
  if (q.trim().length < 2) { list.replaceChildren(empty("search", "What are you looking for?", "Type at least two letters.")); return; }
  void Promise.all([searchThreads(q, board), forumBoards()]).then(([ts, boards]) => {
    list.replaceChildren(threadList(ts, new Map(boards.map(b => [b.id, b])), empty("search", "Nothing found", "Try other words, or start a thread about it.", h("a", { class: "btn btn-sm", href: link(withQuery("forums/new", { board: board ?? null })) }, "New thread"))));
  }, e => list.replaceWith(trouble(e, () => searchPage(page, ctx))));
}

// /forums/new
function newThreadPage(page: HTMLElement, ctx: ViewContext, signedIn: boolean): void {
  const want = ctx.route.query.get("board") ?? "general";
  const box = h("section", { class: "card fm-new" }, loading());
  page.replaceChildren(
    h("a", { class: "back", href: link(want ? `forums/${want}` : "forums"), "data-sfx": "back" }, icon("chevronLeft", 18), "back"),
    h("header", { class: "page-head fm-head" }, h("div", null, h("h1", null, "New thread"), h("p", null, "Ask, share or start a conversation"))),
    box);
  if (!signedIn) { box.replaceWith(signInBox("to start a thread")); return; }
  void Promise.all([forumBoards(), amModerator()]).then(([boards, mod]) => {
    const open = boards.filter(b => mod || !b.modsOnly);
    const pick = h("select", { class: "select", "aria-label": "Board" }, open.map(b => h("option", { value: b.id, selected: b.id === want }, b.title)));
    const title = h("input", { class: "field fm-title-in", type: "text", maxlength: String(TITLE_MAX), placeholder: "A short title that says what it's about", "aria-label": "Title", value: loadDraft("new-title") });
    title.addEventListener("input", () => saveDraft("new-title", title.value));
    const c = composer({
      draft: "new", placeholder: "Write your post", submit: "Post thread",
      extra: h("div", { class: "fm-new-top" },
        h("label", { class: "fm-field" }, h("span", null, "Board"), pick),
        h("label", { class: "fm-field grow" }, h("span", null, "Title"), title)),
      onSubmit: async (text, btn) => {
        if (title.value.trim().length < 3) { sfx("error"); toast("Give your thread a title", "bad"); title.focus(); return false; }
        let id = 0;
        const ok = await act(btn, async () => { id = await newThread(pick.value, title.value, text); }, "Your thread is up");
        if (ok) { saveDraft("new-title", ""); sfx("yay"); navigate(`forums/t/${id}`); }
        return ok;
      },
    });
    box.replaceChildren(c.el);
    title.focus();
  }, e => box.replaceWith(trouble(e, () => newThreadPage(page, ctx, signedIn))));
}

// /forums/t/<id>
function threadPage(page: HTMLElement, ctx: ViewContext, id: number, signedIn: boolean, redraw: () => void): void {
  let goPost = Number(ctx.route.query.get("post")) || 0;
  const back = h("a", { class: "back", href: link("forums"), "data-sfx": "back" }, icon("chevronLeft", 18), "forums");
  const body = h("div", { class: "fm-thread" }, loading());
  page.replaceChildren(back, body);
  const me = ctx.account.userId;

  void (async () => {
    const [t, boards, mod] = await Promise.all([forumThread(id), forumBoards(), amModerator()]);
    if (!body.isConnected) return;
    if (!t) {
      body.replaceChildren(empty("forum", "This thread is gone", "It may have been deleted.", h("a", { class: "btn btn-sm", href: link("forums") }, "Back to the forums")));
      return;
    }
    // (coming back to a thread with new replies: pick up at the first one you haven't seen)
    const since = t.unread && t.readAt ? t.readAt : null;
    if (since && !goPost && !ctx.route.query.get("page")) goPost = (await firstNewPost(id, since)) ?? 0;
    // (going to one post: the page it's on)
    let at = Math.max(1, Number(ctx.route.query.get("page")) || 1);
    if (goPost && !ctx.route.query.get("page")) at = await pageOfPost(id, goPost);
    const { posts, total } = await threadPosts(id, at);
    if (!body.isConnected) return;
    void countView(id);
    const board = boards.find(b => b.id === t.board);
    back.href = link(`forums/${t.board}`);
    back.replaceChildren(icon("chevronLeft", 18), board?.title.toLowerCase() ?? "forums");
    document.title = `${t.title} · Forums · ${PLATFORM.name}`;
    const pageOf = (n: number) => link(withQuery(`forums/t/${id}`, { page: n }));

    // ——— the top: title, what it is, and what you can do with it
    let following = t.following;
    const followBtn = h("button", { class: "btn btn-sm", type: "button", "aria-pressed": String(following), "data-sfx": "" },
      icon("bell", 16), h("span", null, following ? "Following" : "Follow"));
    followBtn.addEventListener("click", () => {
      if (!signedIn) { openAuth("signin"); return; }
      void act(followBtn, () => followThread(id, !following)).then(ok => {
        if (!ok) return;
        following = !following;
        sfx(following ? "on" : "off");
        followBtn.setAttribute("aria-pressed", String(following));
        followBtn.lastElementChild!.textContent = following ? "Following" : "Follow";
        toast(following ? "You'll see new replies on the forums' front page" : "Not following any more", "info");
      });
    });
    const share = h("button", { class: "btn btn-sm", type: "button", onclick: () => copyLink(location.origin + link(`forums/t/${id}`)) }, icon("link", 16), "Copy link");
    const send = signedIn && h("button", { class: "btn btn-sm", type: "button", onclick: () => sendBox(t) }, icon("send", 16), "Send to a friend");
    const modTools = mod && h("div", { class: "fm-modtools" },
      h("button", { class: "btn btn-sm", type: "button", onclick: (e: Event) => void act(e.currentTarget as HTMLButtonElement, () => moderateThread(id, { pinned: !t.pinned }), t.pinned ? "Unpinned" : "Pinned").then(ok => ok && redraw()) }, icon("pin", 16), t.pinned ? "Unpin" : "Pin"),
      h("button", { class: "btn btn-sm", type: "button", onclick: (e: Event) => void act(e.currentTarget as HTMLButtonElement, () => moderateThread(id, { locked: !t.locked }), t.locked ? "Unlocked" : "Locked").then(ok => ok && redraw()) }, icon(t.locked ? "unlock" : "lock", 16), t.locked ? "Unlock" : "Lock"),
      h("button", { class: "btn btn-sm", type: "button", onclick: () => moveBox(t, boards, redraw) }, icon("move", 16), "Move"));

    const head = h("header", { class: "fm-thead card" },
      h("div", { class: "fm-thead-title" }, board && boardMark(board), h("h1", null, badges(t), t.title)),
      h("p", { class: "fm-meta" },
        h("span", null, "started by ", nameOf(t.author), ` · ${ago(t.createdAt)}`),
        h("span", null, icon("chat", 15), plural(t.replies, "reply", "replies")),
        h("span", null, icon("eye", 15), plural(t.views + 1, "view")),
        t.likes > 0 && h("span", null, icon("heart", 15), plural(t.likes, "like"))),
      h("div", { class: "fm-thead-acts" },
        !t.locked || mod ? h("button", { class: "btn btn-sm", type: "button", onclick: () => { if (!reply) { openAuth("signin"); return; } replyBox.scrollIntoView({ behavior: "smooth", block: "center" }); reply.focus(); } }, icon("reply", 16), "Reply") : null,
        followBtn, send, share, modTools));

    const answerNote = t.answer && h("a", { class: "fm-answer-note", href: link(withQuery(`forums/t/${id}`, { post: t.answer })) },
      icon("check", 18), h("span", null, "This thread has an answer"), h("b", null, "see it"));

    const list = h("div", { class: "fm-posts" });
    const pg = pager(total, POSTS_PER_PAGE, at, pageOf);

    // ——— replying (quotes put the quoted post's text in here)
    let replyingTo: number | null = null;
    const replyChip = h("div", { class: "fm-replying", hidden: true });
    const setReplying = (p: Post | null) => {
      replyingTo = p?.id ?? null;
      replyChip.hidden = !p;
      replyChip.replaceChildren(...(p ? [icon("reply", 16), h("span", null, `Replying to ${p.author?.display_name ?? "a post"}`), h("button", { class: "icon-btn", type: "button", "aria-label": "Don't reply to it", onclick: () => setReplying(null) }, icon("x", 16))] : []));
    };
    let reply: Composer | null = null;
    let replyBox: HTMLElement;
    if (t.locked && !mod) {
      replyBox = h("div", { class: "card fm-locked" }, icon("lock", 20), h("p", null, "This thread is locked: no more replies."));
    } else if (!signedIn) {
      replyBox = signInBox("to reply");
    } else {
      reply = composer({
        draft: `t${id}`, placeholder: "Write a reply", submit: "Reply",
        extra: replyChip,
        onSubmit: async (text, btn) => {
          let pid = 0;
          const ok = await act(btn, async () => { pid = await replyTo(id, text, replyingTo); });
          if (ok) {
            sfx("press");
            const last = Math.max(1, Math.ceil((total + 1) / POSTS_PER_PAGE));
            navigate(withQuery(`forums/t/${id}`, { page: last, post: pid }), { replace: at === last });
          }
          return ok;
        },
      });
      replyBox = h("section", { class: "card fm-reply", id: "reply" }, h("h2", { class: "card-title" }, icon("reply", 20), "Reply"), reply.el);
    }

    const postEl = (p: Post, n: number): HTMLElement => {
      const isOp = !!p.author && p.author.id === t.author?.id;
      const mine = !!me && p.author?.id === me;
      const el = h("article", { class: `fm-post card${p.id === t.answer ? " is-answer" : ""}${p.deleted ? " deleted" : ""}`, id: `p${p.id}`, "aria-label": `Post ${n} by ${p.author?.display_name ?? "someone"}` });
      const who = h("aside", { class: "fm-author" },
        p.author ? h("a", { href: profileLink(p.author.username), "aria-hidden": "true", tabindex: "-1", "data-player": p.author.username }, avatar(p.author.pic, "md")) : h("span", { class: "avatar avatar-md fm-noone" }),
        h("span", { class: "fm-who" }, nameOf(p.author), p.author && insigniaSlot(p.author.id), p.author && h("small", null, `@${p.author.username}`),
          p.author?.joined && h("small", { class: "fm-joined hide-phone" }, `joined ${joinedOn(p.author.joined)}`),
          p.author && h("small", { class: "fm-joined fm-pcount hide-phone", dataset: { who: p.author.id } })),
        h("span", { class: "fm-roles" },
          isOp && h("span", { class: "fm-role op" }, "starter"),
          p.author?.mod && h("span", { class: "fm-role mod" }, icon("shield", 12), "mod")));
      const stamp = h("header", { class: "fm-stamp" },
        h("time", { datetime: p.createdAt, title: fullDate(p.createdAt) }, ago(p.createdAt)),
        p.editedAt && !p.deleted && h("span", { title: `Edited ${fullDate(p.editedAt)}` }, "· edited"),
        p.id === t.answer && h("span", { class: "fm-answer-tag" }, icon("check", 14), "answer"),
        h("a", { class: "fm-perma", href: link(withQuery(`forums/t/${id}`, { post: p.id })), title: "Link to this post", onclick: (e: Event) => { e.preventDefault(); copyLink(location.origin + link(withQuery(`forums/t/${id}`, { post: p.id }))); } }, `#${n}`));
      const text: HTMLElement = p.deleted ? h("p", { class: "fm-gone" }, icon("trash", 16), "This post was deleted.") : postText(p.body);
      const replyRef = p.replyTo && !p.deleted ? h("a", { class: "fm-replyto", href: link(withQuery(`forums/t/${id}`, { post: p.replyTo })) }, icon("reply", 14), "in reply to…") : null;
      if (replyRef && p.replyTo) {
        const target = posts.find(x => x.id === p.replyTo);
        const say = (a: ForumAuthor | null, b: string) => replyRef.replaceChildren(icon("reply", 14), h("span", null, `in reply to ${a?.display_name ?? "a post"}`), b && h("q", null, postSnippet(b, 60)));
        if (target) say(target.author, target.body);
        else void postPreview(p.replyTo).then(x => x && say(x.author, x.body), () => undefined);
        // (on this page: glide to it instead of loading the page again)
        replyRef.addEventListener("click", e => {
          const there = document.getElementById(`p${p.replyTo}`);
          if (!there) return;
          e.preventDefault();
          flash(there);
        });
      }

      // ——— what you can do with it
      const acts = h("footer", { class: "fm-acts" });
      if (!p.deleted) {
        const like = h("button", { class: `fm-act fm-like${p.liked ? " on" : ""}`, type: "button", "aria-pressed": String(p.liked), "aria-label": `Like (${p.likes})`, "data-sfx": "" },
          icon("heart", 17), h("span", null, p.likes ? String(p.likes) : "like"));
        if (mine) { like.disabled = true; like.title = "Your post"; }
        like.addEventListener("click", () => {
          if (!signedIn) { openAuth("signin"); return; }
          const on = !p.liked;
          void act(like, () => likePost(p.id, on).then(n => { p.liked = on; p.likes = n; })).then(ok => {
            if (!ok) return;
            sfx(on ? "pick" : "off");
            like.classList.toggle("on", on);
            like.setAttribute("aria-pressed", String(on));
            like.setAttribute("aria-label", `Like (${p.likes})`);
            like.lastElementChild!.textContent = p.likes ? String(p.likes) : "like";
            if (on) { like.classList.remove("pop"); void like.offsetWidth; like.classList.add("pop"); }
          });
        });
        acts.append(like);
        if (reply) {
          acts.append(h("button", {
            class: "fm-act", type: "button",
            onclick: () => {
              reply!.set(reply!.text().trimEnd() ? `${reply!.text().trimEnd()}\n\n${quoteOf(p.author?.username ?? null, p.body)}` : quoteOf(p.author?.username ?? null, p.body));
              setReplying(p);
              replyBox.scrollIntoView({ behavior: "smooth", block: "center" });
              reply!.focus();
            },
          }, icon("quote", 17), h("span", null, "quote")));
        }
        if (!p.first && ((me && t.author?.id === me) || mod)) {
          const isAnswer = p.id === t.answer;
          acts.append(h("button", { class: `fm-act${isAnswer ? " on" : ""}`, type: "button", onclick: (e: Event) => void act(e.currentTarget as HTMLButtonElement, () => markAnswer(id, isAnswer ? null : p.id), isAnswer ? "Not the answer any more" : "Marked as the answer").then(ok => ok && redraw()) },
            icon("check", 17), h("span", null, isAnswer ? "answer" : "mark answer")));
        }
        const more: Child[] = [];
        if (mine || mod) {
          more.push(h("button", { class: "fm-act", type: "button", onclick: () => startEdit() }, icon("edit", 16), h("span", null, "edit")));
          more.push(h("button", {
            class: "fm-act danger", type: "button",
            onclick: () => confirmBox(p.first ? "Delete this thread?" : "Delete this post?", p.first ? "The whole thread goes, with every reply in it. This can't be undone." : "It's gone for everyone. This can't be undone.", "Delete",
              btn => act(btn, () => deletePost(p.id), p.first ? "Thread deleted" : "Post deleted").then(ok => { if (ok) { if (p.first) navigate(`forums/${t.board}`); else redraw(); } return ok; })),
          }, icon("trash", 16), h("span", null, "delete")));
        }
        if (signedIn && !mine) more.push(h("button", { class: "fm-act", type: "button", onclick: () => reportBox(p) }, icon("flag", 16), h("span", null, "report")));
        if (more.length) acts.append(h("span", { class: "fm-acts-end" }, more));
      }

      // ——— changing it, in place
      const startEdit = () => {
        const titleIn = p.first ? h("input", { class: "field fm-title-in", type: "text", maxlength: String(TITLE_MAX), value: t.title, "aria-label": "Title" }) : null;
        const ed = composer({
          draft: `edit${p.id}`, initial: p.body, placeholder: "Your post", submit: "Save",
          extra: titleIn ? h("label", { class: "fm-field grow" }, h("span", null, "Title"), titleIn) : undefined,
          onCancel: () => { ed.el.replaceWith(text); acts.hidden = false; },
          onSubmit: (body, btn) => act(btn, () => editPost(p.id, body, titleIn ? titleIn.value : null), "Saved").then(ok => { if (ok) redraw(); return ok; }),
        });
        text.replaceWith(ed.el);
        acts.hidden = true;
        ed.focus();
      };

      el.append(who, h("div", { class: "fm-pmain" }, stamp, replyRef, text, acts));
      return el;
    };

    list.append(...posts.map((p, i) => postEl(p, (at - 1) * POSTS_PER_PAGE + i + 1)));
    // (who's talking on this page, by their pictures, and how much each has posted)
    const here = [...new Map(posts.filter(p => p.author && !p.deleted).map(p => [p.author!.id, p.author!])).values()];
    if (here.length > 1) {
      head.querySelector(".fm-meta")!.append(h("span", { class: "fm-people", "aria-label": `In this thread: ${here.map(a => a.display_name).join(", ")}` },
        here.slice(0, 8).map(a => h("a", { href: profileLink(a.username), title: a.display_name, "aria-hidden": "true", tabindex: "-1" }, avatar(a.pic, "sm"))),
        here.length > 8 && h("small", null, `+${here.length - 8}`)));
    }
    fillNameInsignia(list, 24);
    void postCounts(here.map(a => a.id)).then(counts => {
      for (const el of list.querySelectorAll<HTMLElement>(".fm-pcount")) {
        const n = counts.get(el.dataset.who ?? "");
        if (n) el.textContent = plural(n, "post");
      }
    }, () => undefined);

    // (a line above the first post you haven't seen)
    const firstNew = since ? posts.find(p => Date.parse(p.createdAt) > Date.parse(since) && p.author?.id !== me) : undefined;
    if (firstNew) {
      list.querySelector(`#p${firstNew.id}`)?.before(h("div", { class: "fm-new-line", role: "separator" }, h("span", null, "new since your last visit")));
      // (and a way back to it from the top, once you've scrolled about)
      head.querySelector(".fm-thead-acts")?.prepend(h("button", { class: "btn btn-sm btn-accent", type: "button", "data-sfx": "nav",
        onclick: () => { const el = document.getElementById(`p${firstNew.id}`); if (el) flash(el); } }, icon("down", 16), "First new reply"));
    }

    // ——— reading: a thin bar along the top of the screen for how far through this page you are,
    // and, while the reply box is further down, a strip at the foot to start a reply from
    const progress = posts.length > 2 ? h("div", { class: "fm-progress", "aria-hidden": "true" }, h("i")) : null;
    let ticking = false;
    const along = () => {
      ticking = false;
      if (!list.isConnected) { window.removeEventListener("scroll", onScroll); progress?.remove(); return; }
      const r = list.getBoundingClientRect();
      const f = Math.min(1, Math.max(0, (window.innerHeight - r.top) / Math.max(1, r.height)));
      (progress?.firstChild as HTMLElement | undefined)?.style.setProperty("transform", `scaleX(${f})`);
    };
    const onScroll = () => { if (!ticking) { ticking = true; requestAnimationFrame(along); } };
    document.querySelectorAll(".fm-progress").forEach(el => el.remove());
    if (progress) {
      // (it lives on the body, clear of the page's slide; any change of page takes it away)
      document.body.append(progress);
      window.addEventListener("scroll", onScroll, { passive: true });
      window.addEventListener(ROUTE_EVENT, () => { progress.remove(); window.removeEventListener("scroll", onScroll); }, { once: true });
      requestAnimationFrame(along);
    }
    const dock = reply ? h("div", { class: "fm-dock", inert: true },
      h("button", { class: "fm-dock-btn", type: "button", "data-sfx": "nav", onclick: () => { replyBox.scrollIntoView({ behavior: "smooth", block: "center" }); reply!.focus(); } },
        icon("reply", 18), h("span", null, "Write a reply…")),
      h("button", { class: "fm-dock-top", type: "button", "aria-label": "Back to the top", title: "Back to the top", "data-sfx": "nav", onclick: () => window.scrollTo({ top: 0, behavior: "smooth" }) }, icon("up", 18))) : null;
    if (dock && "IntersectionObserver" in window) {
      // (shown once the thread's own buttons have scrolled away, while the reply box is still
      // below you; not once you've gone past it)
      let replyBelow = false, headGone = false;
      const io = new IntersectionObserver(entries => {
        if (!dock.isConnected) return io.disconnect();
        for (const e of entries) {
          if (e.target === replyBox) replyBelow = !e.isIntersecting && e.boundingClientRect.top > 0;
          else headGone = !e.isIntersecting && e.boundingClientRect.top < 0;
        }
        const show = replyBelow && headGone;
        dock.classList.toggle("on", show);
        dock.inert = !show;
      });
      requestAnimationFrame(() => { io.observe(replyBox); io.observe(head); });
    }

    // ——— replies that arrive while you read: a bar to see them (looked for every half minute)
    const newBar = h("button", { class: "fm-newbar", type: "button", hidden: true, "data-sfx": "nav" });
    const baseTitle = document.title;
    let waiting = 0;
    newBar.addEventListener("click", () => {
      void firstNewPost(id, t.lastPostAt).then(pid => {
        const last = Math.max(1, Math.ceil((t.replies + 1 + waiting) / POSTS_PER_PAGE));
        navigate(withQuery(`forums/t/${id}`, pid ? { post: pid } : { page: last }));
      }, () => redraw());
    });
    const poll = window.setInterval(() => {
      if (!body.isConnected) { window.clearInterval(poll); document.title = document.title.replace(/^\(\d+\) /, ""); return; }
      if (document.hidden) return;
      void threadPulse(id).then(p => {
        if (!p || !body.isConnected) return;
        const n = p.replies - t.replies;
        if (n <= 0 || n === waiting) return;
        waiting = n;
        newBar.hidden = false;
        newBar.replaceChildren(icon("chat", 17), h("span", null, `${plural(n, "new reply", "new replies")}`), h("b", null, "show"));
        document.title = `(${n}) ${baseTitle}`;
        sfx("notify");
      }, () => undefined);
    }, 30_000);

    // ——— under it all, on its last page: more to read from the same board
    const lastPage = at >= Math.ceil(total / POSTS_PER_PAGE);
    const more = lastPage ? h("section", { class: "card fm-more", "aria-label": "Keep reading" },
      h("h2", { class: "card-title" }, icon("forum", 20), "Keep reading", board && h("small", null, `in ${board.title}`)), loading()) : null;
    if (more) {
      void moreFromBoard(t.board, id, 4).then(ts => {
        if (!ts.length) { more.remove(); return; }
        more.lastElementChild!.replaceWith(sideList(ts, new Map(boards.map(b => [b.id, b])), ""));
        if (board) more.append(h("a", { class: "fm-more-all", href: link(`forums/${board.id}`), "data-sfx": "nav" }, `All of ${board.title}`, icon("chevronRight", 16)));
      }, () => more.remove());
    }

    body.replaceChildren(head, answerNote || "", pg ?? "", list, dock ?? "", newBar, pager(total, POSTS_PER_PAGE, at, pageOf) ?? "", replyBox, more ?? "");
    if (goPost) requestAnimationFrame(() => { const el = document.getElementById(`p${goPost}`); if (el) flash(el, "auto"); });
  })().catch(e => body.replaceWith(trouble(e, () => threadPage(page, ctx, id, signedIn, redraw))));
}

/** Bring a post into view and light it up for a moment. */
function flash(el: HTMLElement, behavior: ScrollBehavior = "smooth"): void {
  el.scrollIntoView({ behavior, block: "center" });
  el.classList.remove("flash");
  void el.offsetWidth;
  el.classList.add("flash");
}

function copyLink(url: string): void {
  if (!navigator.clipboard) { toast(url, "info", 6000); return; }
  void navigator.clipboard.writeText(url).then(() => toast("Link copied", "good"), () => toast(url, "info", 6000));
}

// /forums/reports (moderators)
function reportsPage(page: HTMLElement, redraw: () => void): void {
  const box = h("section", { class: "card fm-reports" }, loading());
  page.replaceChildren(
    h("a", { class: "back", href: link("forums"), "data-sfx": "back" }, icon("chevronLeft", 18), "forums"),
    h("header", { class: "page-head fm-head" }, h("div", null, h("h1", null, "Moderation"), h("p", null, "Posts people reported"))),
    box);
  void amModerator().then(async mod => {
    if (!mod) { box.replaceChildren(empty("shield", "For moderators", "Only the forums' moderators can see reports.")); return; }
    const rs = await openReports();
    if (!rs.length) { box.replaceChildren(empty("check", "All clear", "There are no reports to look at.")); return; }
    box.replaceChildren(h("div", { role: "list" }, rs.map(r => h("div", { class: "fm-report-row", role: "listitem" },
      h("div", { class: "fm-report-main" },
        h("b", null, r.reason),
        h("small", null, `reported by ${r.reporter?.display_name ?? "someone"} · ${ago(r.createdAt)}`),
        h("blockquote", { class: "fm-quote" }, h("cite", null, `${r.author?.display_name ?? "someone"} in “${r.threadTitle}”`), h("p", null, postSnippet(r.body, 220) || "(deleted)"))),
      h("div", { class: "fm-report-acts" },
        r.thread && h("a", { class: "btn btn-sm", href: link(withQuery(`forums/t/${r.thread}`, { post: r.post })) }, "See it"),
        h("button", { class: "btn btn-sm", type: "button", onclick: (e: Event) => void act(e.currentTarget as HTMLButtonElement, () => closeReport(r.id), "Closed").then(ok => ok && redraw()) }, icon("check", 16), "It's fine"),
        h("button", { class: "btn btn-sm btn-danger", type: "button", onclick: () => confirmBox("Delete this post?", "It's gone for everyone, and its reports close.", "Delete", btn => act(btn, () => deletePost(r.post), "Deleted").then(ok => { if (ok) redraw(); return ok; })) }, icon("trash", 16), "Delete"))))));
  }).catch(e => box.replaceWith(trouble(e, redraw)));
}
