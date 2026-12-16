import {
  PARTY_MAX, account, accountsEnabled, avatarImg, avatarPic, party, social, timeAgo,
  type AccountState, type Friend, type SocialState,
} from "@joanagame/shared";
import { badgesOf, playerBadges, type PlayerBadge } from "@joanagame/shared/badges";
import { cardColor, cardOf, type CardInfo } from "@joanagame/shared/gamercard";
import { react, reactionKey, reactionsEnabled, reactionsOn } from "@joanagame/shared/reactions";
import { boardThreads, followedThreads, forumActivity, forumsEnabled, peopleActivity, type Thread } from "@joanagame/shared/forums";
import { TROPHY_EVENT, TROPHY_TIERS, earnedTrophies, playerTrophies, trophyCounts, trophyDef, trophyProgress, trophyScore, trophySet, trophySvg } from "@joanagame/shared/trophies";
import { GAMES, formatDate, gameById } from "../catalog/catalog";
import { link } from "../app/router";
import { openAuth } from "../components/authDialog";
import { myAvatarFrame } from "../components/avatar";
import { h, type Child } from "../components/dom";
import { icon } from "../components/icons";
import { insignia } from "../components/insignia";
import { sfx } from "../components/sound";
import { toast } from "../components/toast";
import { bg, greetingWord } from "./parts";

/*
 * The home dashboard's live tiles, like the Xbox 360's: your gamercard, who's on, the forums, and
 * under the tiles what your friends have been up to and what's new in the games.
 */

const signedIn = (s: AccountState): boolean => s.status === "signed-in" || (s.status === "loading" && !!s.profile);

/** A small gamerpic, with a light when they're online. */
/** Mark a picture as a player's: resting on it opens their mini gamercard (components/playerCard.ts). */
function withPlayer(el: HTMLElement, username: string | undefined): HTMLElement {
  if (username) el.dataset.player = username;
  return el;
}

function pic(n: number, px: number, online?: boolean): HTMLElement {
  return h("span", { class: `gpic${online ? " on" : ""}`, style: { "--px": `${px}px` }, "aria-hidden": "true" }, avatarImg(n, px), online !== undefined && h("i", { class: "gpic-dot" }));
}

const chatLink = (username: string): string => link(`social/${encodeURIComponent(username)}`);
const threadLink = (t: Thread): string => link(`forums/t/${t.id}`);
const ago = (iso: string | number): string => timeAgo(typeof iso === "number" ? iso : Date.parse(iso));

// ——— Your gamercard ———

/** The most badges a gamercard shows (the rest are counted). */
const CARD_BADGES = 10;

/**
 * You, like a gamercard: your picture and name, your badges, your trophy score and how far you are
 * to the next level. Opens your page (or, as a guest, signing in).
 */
export function gamercard(acc: AccountState): HTMLElement {
  const me = signedIn(acc);
  const canJoin = !me && accountsEnabled();
  const badges = h("span", { class: "gc-badges", hidden: true });
  const stats = h("span", { class: "gc-stats" });
  const bar = h("i");
  const barBox = h("span", { class: "gc-bar", role: "progressbar", "aria-valuemin": "0", "aria-valuemax": "100" }, bar);
  const levelHead = h("span", { class: "gc-level-head" });
  const tiers = h("span", { class: "gc-tiers" });

  const drawScore = () => {
    const counts = trophyCounts();
    const sc = trophyScore(counts);
    const got = Object.values(counts).reduce((a, b) => a + b, 0);
    tiers.replaceChildren(...TROPHY_TIERS.map(({ tier, name }) => {
      const cup = h("span", { class: "gc-tier", title: `${counts[tier] || 0} ${name.toLowerCase()}` });
      cup.innerHTML = trophySvg(tier, 22);
      cup.append(h("b", null, String(counts[tier] || 0)));
      return cup;
    }));
    tiers.setAttribute("aria-label", TROPHY_TIERS.map(({ tier, name }) => `${counts[tier] || 0} ${name.toLowerCase()}`).join(", "));
    stats.replaceChildren(
      h("span", { "aria-label": `Trophy score ${sc.score}, ${got} ${got === 1 ? "trophy" : "trophies"}` }, icon("trophy", 14), h("b", null, String(sc.score)), h("small", null, "trophy score")));
    levelHead.replaceChildren(h("b", null, `level ${sc.level}`), h("small", null, `${sc.toNext} to level ${sc.level + 1}`));
    bar.style.setProperty("--along", String(Math.max(0.03, sc.along)));
    barBox.setAttribute("aria-valuenow", String(Math.round(sc.along * 100)));
    barBox.setAttribute("aria-label", `Level ${sc.level}: ${Math.round(sc.along * 100)}% of the way to level ${sc.level + 1}`);
  };
  drawScore();

  const name = me ? account.displayName : "guest";
  const handle = me && acc.profile?.username ? `@${acc.profile.username}` : canJoin ? "sign in to keep your trophies" : "playing on this device";
  const body: Child[] = [
    h("span", { class: "dt-kicker" }, greetingWord().toLowerCase()),
    h("span", { class: "gc-in" },
      h("span", { class: "gc-pic" }, myAvatarFrame("md")),
      h("span", { class: "gc-who" }, h("b", { class: "gc-name" }, name), h("small", null, handle)),
      badges,
      tiers,
      h("span", { class: "gc-level" }, levelHead, barBox),
      stats),
  ];
  const card = canJoin
    ? h("button", { class: "dt dt-gc", type: "button", "aria-label": "Your gamercard: sign in", "data-sfx": "open", onclick: () => openAuth("signin") }, body)
    : h("a", { class: "dt dt-gc", href: link("profile"), "data-sfx": "nav", "aria-label": `Your gamercard: ${name}` }, body);

  // your card colour, if you've picked one (Me → Edit card)
  const tint = (c: CardInfo) => {
    const col = cardColor(c.color);
    if (!col) { delete card.dataset.cardColor; return; }
    card.dataset.cardColor = col.id;
    card.style.setProperty("--gc-a", col.from);
    card.style.setProperty("--gc-b", col.to);
  };
  if (me && acc.userId) void cardOf(acc.userId).then(tint);
  if (me && acc.userId) {
    void playerBadges(acc.userId).then(list => {
      if (!list.length) return;
      const shown = list.slice(0, CARD_BADGES);
      badges.replaceChildren(...shown.map(x => insignia(x.badge.id, 26, x.badge.name)));
      if (list.length > shown.length) badges.append(h("span", { class: "gc-more" }, `+${list.length - shown.length}`));
      badges.setAttribute("aria-label", `Badges: ${list.map(x => x.badge.name).join(", ")}`);
      badges.setAttribute("role", "img");
      badges.hidden = false;
    }, () => undefined);
  }
  const onTrophies = () => { if (!card.isConnected) return void window.removeEventListener(TROPHY_EVENT, onTrophies); drawScore(); };
  window.addEventListener(TROPHY_EVENT, onTrophies);
  return card;
}

// ——— Jump back in: how far along you are ———

/** "4 of 18 trophies", with a bar, for a game you've played (null if it has no trophies). */
export function trophyLine(game: string): HTMLElement | null {
  if (!trophySet(game)) return null;
  const p = trophyProgress(game);
  if (!p.total) return null;
  return h("span", { class: "jb-trophies", "aria-label": `${p.earned} of ${p.total} trophies` },
    h("span", { class: "jb-trophies-text" }, icon("trophy", 12), `${p.earned} / ${p.total}`),
    h("span", { class: "jb-bar", "aria-hidden": "true" }, h("i", { style: { "--along": String(Math.max(0.03, p.share)) } })));
}

// ——— Friends ———

/** The most friends the tile lists. */
const FRIEND_ROWS = 5;

/** "playing kickoff", "online", "3 hours ago". */
function friendStatus(f: Friend): string {
  if (f.online) {
    const g = f.playing ? gameById(f.playing) : undefined;
    return g ? `playing ${g.title.toLowerCase()}` : "online";
  }
  return f.lastSeen ? ago(f.lastSeen) : "offline";
}

/** Online first (those in a game first of all), then whoever was on most lately. */
function friendOrder(a: Friend, b: Friend): number {
  return Number(b.online) - Number(a.online)
    || Number(!!b.playing && b.online) - Number(!!a.playing && a.online)
    || (Date.parse(b.lastSeen ?? "") || 0) - (Date.parse(a.lastSeen ?? "") || 0)
    || a.display_name.localeCompare(b.display_name);
}

/**
 * Who's on, like the old friends tile: online friends first with what they're playing, each a
 * press away from a chat, and a party invite for those who are on. As a guest: sign in.
 */
export function friendsTile(acc: AccountState): HTMLElement {
  const box = h("section", { class: "dt-panel dt-friends", "aria-label": "Friends" });
  const head = (extra?: Child) => h("a", { class: "fr-head", href: link("social"), "data-sfx": "nav" },
    h("span", { class: "fr-title" }, icon("users", 16), "friends"), extra, icon("chevronRight", 16));

  if (!signedIn(acc)) {
    box.append(head(),
      h("span", { class: "fr-empty" },
        h("span", { class: "fr-faces", "aria-hidden": "true" }, [3, 15, 26].map(n => pic(n, 34))),
        h("b", null, "Play together"),
        h("small", null, "Sign in to see who's on and what they're playing."),
        h("button", { class: "fr-btn", type: "button", "data-sfx": "open", onclick: () => openAuth("signin") }, icon("user", 16), "sign in")));
    return box;
  }

  const inviteBtn = (f: Friend) => h("button", {
    class: "fr-invite", type: "button", title: `Invite ${f.display_name} to a voice party`, "aria-label": `Invite ${f.display_name} to a voice party`, "data-sfx": "",
    onclick: (e: Event) => {
      const b = e.currentTarget as HTMLButtonElement;
      b.setAttribute("aria-busy", "true");
      void party.invite(f.id).then(() => { sfx("pick"); toast(`Invited ${f.display_name} to your party`, "good"); }, err => { sfx("error"); toast((err as Error).message, "bad"); })
        .finally(() => b.removeAttribute("aria-busy"));
    },
  }, icon("headphones", 16));

  let key = "";
  const draw = (s: SocialState) => {
    const list = [...s.friends].sort(friendOrder);
    const online = list.filter(f => f.online).length;
    const canParty = party.state.status !== "off" && party.state.members.length < PARTY_MAX;
    const inParty = new Set(party.state.members.map(m => m.id));
    const rows = list.slice(0, FRIEND_ROWS);
    // (redraw only when something you'd see changed: presence ticks over every minute)
    const next = [s.status, online, canParty, ...rows.map(f => `${f.id}:${f.online}:${f.playing}:${friendStatus(f)}:${s.unread[f.id] ?? 0}:${inParty.has(f.id)}`)].join("|");
    if (next === key) return;
    key = next;
    const count = s.status === "ready" && list.length ? h("small", { class: "fr-count" }, online ? `${online} online` : `${list.length}`) : null;
    let content: HTMLElement;
    if (s.status === "loading" || (s.status === "off" && !list.length)) {
      content = h("span", { class: "fr-list", "aria-busy": "true" }, [0, 1, 2].map(() => h("span", { class: "fr-row fr-ghost", "aria-hidden": "true" }, h("i"), h("span", null, h("i"), h("i")))));
    } else if (s.status === "missing" || s.status === "error") {
      content = s.status === "error"
        ? h("span", { class: "fr-empty" }, h("b", null, "Can't reach your friends"), h("small", null, "Reconnecting… (the strip at the top tries again)"))
        : h("span", { class: "fr-empty" }, h("b", null, "Friends aren't on yet"), h("small", null, "This site isn't set up for friends yet."));
    } else if (!list.length) {
      content = h("span", { class: "fr-empty" },
        h("span", { class: "fr-faces", "aria-hidden": "true" }, [3, 15, 26].map(n => pic(n, 34))),
        h("b", null, "No friends yet"),
        h("small", null, "Add friends by their username to chat and play together."),
        h("a", { class: "fr-btn", href: link("social"), "data-sfx": "nav" }, icon("userPlus", 16), "add a friend"));
    } else {
      content = h("ul", { class: "fr-list", role: "list" }, rows.map(f => {
        const unread = s.unread[f.id] ?? 0;
        return h("li", { class: `fr-item${f.online ? " on" : ""}` },
          h("a", { class: "fr-row", href: chatLink(f.username), "data-sfx": "nav", "aria-label": `${f.display_name}, ${friendStatus(f)}${unread ? `, ${unread} unread` : ""}: chat` },
            withPlayer(pic(f.pic, 34, f.online), f.username),
            h("span", { class: "fr-text" }, h("b", null, f.display_name), h("small", null, friendStatus(f))),
            unread ? h("span", { class: "fr-unread", "aria-hidden": "true" }, String(Math.min(unread, 99))) : null),
          f.online && canParty && !inParty.has(f.id) ? inviteBtn(f) : null);
      }), list.length > rows.length ? h("li", { class: "fr-more" }, h("a", { href: link("social"), "data-sfx": "nav" }, `+${list.length - rows.length} more`)) : null);
    }
    const foot = s.status === "ready" && list.length ? h("a", { class: "fr-foot", href: link("social"), "data-sfx": "nav" }, icon("userPlus", 15), "add a friend") : null;
    box.replaceChildren(head(count), content);
    if (foot) box.append(foot);
  };
  // (both stop listening once the tile has gone: the page was left)
  const stops: (() => void)[] = [];
  let shown = false;
  const gone = () => {
    if (box.isConnected) return !(shown = true);
    if (!shown) return false;
    queueMicrotask(() => stops.forEach(f => f()));
    return true;
  };
  stops.push(social.subscribe(s => { if (!gone()) draw(s); }));
  stops.push(party.subscribe(() => { if (!gone()) draw(social.state); }));
  return box;
}

// ——— The forums ———

/**
 * The forums: replies waiting in the threads you follow, or else the latest announcement. Filled in
 * a moment after the page opens (until then it's just the forums).
 */
export function forumsTile(acc: AccountState): HTMLElement {
  const tile = h("a", { class: "dt dt-forum", href: link("forums"), "data-sfx": "nav", "aria-label": "Forums" },
    h("span", { class: "dt-kicker" }, "forums"),
    h("span", { class: "dt-icon" }, icon("forum", 40)),
    h("span", { class: "dt-label" }, "forums", h("small", null, "talk about the games")));
  if (!forumsEnabled()) return tile;
  void (async () => {
    const mine = signedIn(acc) ? await followedThreads(12).catch(() => [] as Thread[]) : [];
    const waiting = mine.filter(t => t.unread);
    if (waiting.length) {
      const t = waiting[0]!;
      tile.href = threadLink(t);
      tile.setAttribute("aria-label", `Forums: new replies in ${waiting.length} thread${waiting.length === 1 ? "" : "s"} you follow. Latest: ${t.title}`);
      tile.classList.add("dt-forum-live");
      tile.replaceChildren(
        h("span", { class: "dt-kicker" }, "forums"),
        h("span", { class: "fo-count" }, h("b", null, String(waiting.length)), h("small", null, waiting.length === 1 ? "thread with new replies" : "threads with new replies")),
        h("span", { class: "fo-title" }, t.title),
        h("span", { class: "dt-label" }, h("small", null, t.lastPostBy ? `${t.lastPostBy.display_name} · ${ago(t.lastPostAt)}` : ago(t.lastPostAt))));
      return;
    }
    const news = (await boardThreads("announcements", "new", 1).catch(() => ({ threads: [] as Thread[] }))).threads[0];
    if (!news) return;
    tile.href = threadLink(news);
    tile.setAttribute("aria-label", `Forums: the latest announcement, ${news.title}`);
    tile.classList.add("dt-forum-live");
    tile.replaceChildren(
      h("span", { class: "dt-kicker" }, icon("megaphone", 13), "announcement"),
      h("span", { class: "fo-title" }, news.title),
      h("span", { class: "dt-label" }, h("small", null, `${news.author?.display_name ?? "tuckzed"} · ${ago(news.createdAt)}`)));
  })();
  return tile;
}

// ——— Under the tiles: what friends have been up to, and what's new ———

interface FeedItem {
  at: number;
  /** a forum thread it's about (one line per thread) */
  thread?: number;
  who?: { name: string; pic: number; online?: boolean; username?: string };
  text: Child[];
  badge?: HTMLElement;
  href: string;
  label: string;
  /** a friend's thing you can say "nice!" to */
  react?: { owner: string; target: string };
}

/** How long back the feed looks. */
const FEED_DAYS = 30;
const FEED_MAX = 7;

const quote = (s: string): HTMLElement => h("q", null, s);

async function feedItems(acc: AccountState, friends: Friend[]): Promise<FeedItem[]> {
  const since = Date.now() - FEED_DAYS * 864e5;
  const items: FeedItem[] = [];
  const byId = new Map(friends.map(f => [f.id, f]));
  const who = (f: Friend) => ({ name: f.display_name, pic: f.pic, online: f.online, username: f.username });
  const ids = friends.map(f => f.id);

  // friends in a game right now
  for (const f of friends) {
    const g = f.online && f.playing ? gameById(f.playing) : undefined;
    if (g) items.push({ at: Date.now(), who: who(f), text: [h("b", null, f.display_name), " is playing ", h("b", null, g.title)], href: link(`games/${g.id}`), label: `${f.display_name} is playing ${g.title}` });
  }

  const jobs: Promise<void>[] = [];
  // what they've posted on the forums
  if (forumsEnabled() && ids.length) {
    jobs.push(peopleActivity(ids, 5).then(list => {
      for (const d of list) {
        const f = byId.get(d.who.id);
        const at = Date.parse(d.at);
        if (!f || at < since) continue;
        items.push({
          at, thread: d.thread.id, who: who(f), href: link(`forums/t/${d.thread.id}?post=${d.post}`), react: { owner: f.id, target: `post:${d.post}` },
          text: [h("b", null, f.display_name), d.started ? " started " : " replied in ", quote(d.thread.title)],
          label: `${f.display_name} ${d.started ? "started" : "replied in"} ${d.thread.title}`,
        });
      }
    }, () => undefined));
  }
  // the badges they've been given
  if (ids.length) {
    jobs.push(badgesOf(ids).then(map => {
      for (const [id, list] of map) {
        const f = byId.get(id);
        if (!f) continue;
        for (const b of list as PlayerBadge[]) {
          const at = Date.parse(b.givenAt);
          if (at < since) continue;
          items.push({
            at, who: who(f), href: link(`players/${encodeURIComponent(f.username)}`), badge: insignia(b.badge.id, 28, b.badge.name), react: { owner: f.id, target: `badge:${b.badge.id}` },
            text: [h("b", null, f.display_name), " earned ", h("b", null, b.badge.name)], label: `${f.display_name} earned the ${b.badge.name} badge`,
          });
        }
      }
    }, () => undefined));
  }
  // the trophies they've unlocked (the friends who were on most lately)
  const recent = [...friends].filter(f => f.lastSeen && Date.parse(f.lastSeen) > since)
    .sort((a, b) => Date.parse(b.lastSeen!) - Date.parse(a.lastSeen!)).slice(0, 6);
  for (const f of recent) {
    jobs.push(playerTrophies(f.id).then(list => {
      for (const t of (list ?? []).slice(0, 3)) {
        const def = trophyDef(t.game, t.id);
        const g = gameById(t.game);
        if (!def || !g || t.at < since) continue;
        items.push({
          at: t.at, who: who(f), href: link(`players/${encodeURIComponent(f.username)}`), badge: trophyIcon(def.tier), react: { owner: f.id, target: `trophy:${t.game}:${t.id}` },
          text: [h("b", null, f.display_name), " unlocked ", h("b", null, def.name), ` in ${g.title}`], label: `${f.display_name} unlocked ${def.name} in ${g.title}`,
        });
      }
    }, () => undefined));
  }
  // replies waiting for you
  if (forumsEnabled() && signedIn(acc)) {
    jobs.push(followedThreads(12).then(list => {
      for (const t of list.filter(x => x.unread)) {
        const by = t.lastPostBy && t.lastPostBy.id !== acc.userId ? t.lastPostBy : null;
        items.push({
          at: Date.parse(t.lastPostAt), thread: t.id, who: by ? { name: by.display_name, pic: by.pic, username: by.username } : undefined, href: link(`forums/t/${t.id}`),
          text: [by ? h("b", null, by.display_name) : "Someone", " replied in ", quote(t.title)], label: `New replies in ${t.title}`,
        });
      }
    }, () => undefined));
  }
  await Promise.all(jobs);
  // your own latest trophies, so the feed has you in it too
  const mine = acc.profile ? { name: "You", pic: avatarPic(acc.profile.avatar) } : undefined;
  for (const t of earnedTrophies().filter(x => x.at > since).sort((a, b) => b.at - a.at).slice(0, 3)) {
    const def = trophyDef(t.game, t.id);
    const g = gameById(t.game);
    if (!def || !g) continue;
    items.push({ at: t.at, who: mine, badge: trophyIcon(def.tier), href: link(`games/${t.game}?tab=trophies`), text: [h("b", null, "You"), " unlocked ", h("b", null, def.name), ` in ${g.title}`], label: `You unlocked ${def.name} in ${g.title}` });
  }
  const threads = new Set<number>();
  return items.sort((a, b) => b.at - a.at)
    .filter(x => x.thread === undefined || (!threads.has(x.thread) && !!threads.add(x.thread)))
    .slice(0, FEED_MAX);
}

function trophyIcon(tier: Parameters<typeof trophySvg>[0]): HTMLElement {
  const s = h("span", { class: "hf-trophy", "aria-hidden": "true" });
  s.innerHTML = trophySvg(tier, 28);
  return s;
}

function feedRow(x: FeedItem, i: number): HTMLElement {
  const now = Date.now() - x.at < 60_000;
  return h("li", { style: { "--i": String(i) }, class: x.react ? "hf-can-react" : undefined, "data-react": x.react ? reactionKey(x.react.owner, x.react.target) : null },
    h("a", { class: "hf-row", href: x.href, "data-sfx": "nav", "aria-label": `${x.label}, ${now ? "now" : ago(x.at)}` },
      x.who ? withPlayer(pic(x.who.pic, 36, x.who.online), x.who.username) : h("span", { class: "hf-dot", "aria-hidden": "true" }, icon("forum", 18)),
      h("span", { class: "hf-text" }, h("span", null, ...x.text), h("small", null, now ? "now" : ago(x.at))),
      x.badge ?? null));
}

/**
 * "Nice!" on each friend's trophy, badge and post in the feed: how many said it, and a press to
 * say it too (or take it back). Only with reactions set up (0014).
 */
function addReactions(list: HTMLElement, items: FeedItem[]): void {
  const can = items.filter((x): x is FeedItem & { react: { owner: string; target: string } } => !!x.react);
  if (!can.length || !reactionsEnabled()) return;
  void reactionsOn(can.map(x => x.react)).then(sums => {
    if (!reactionsEnabled()) return;
    for (const x of can) {
      const li = list.querySelector<HTMLElement>(`li[data-react="${CSS.escape(reactionKey(x.react.owner, x.react.target))}"]`);
      if (!li) continue;
      const sum = sums.get(reactionKey(x.react.owner, x.react.target)) ?? { count: 0, mine: false, by: [] };
      let mine = sum.mine;
      let count = sum.count;
      const who = x.who?.name ?? "them";
      const btn = h("button", { class: "hf-nice", type: "button", "data-sfx": "" }) as HTMLButtonElement;
      const draw = () => {
        btn.setAttribute("aria-pressed", String(mine));
        btn.setAttribute("aria-label", mine ? `You said nice to ${who}${count > 1 ? ` (${count} in all)` : ""}: take it back` : `Say nice to ${who}${count ? ` (${count} so far)` : ""}`);
        btn.title = mine ? "Take back your nice" : "Nice!";
        btn.replaceChildren(icon("thumb", 16), h("span", null, count ? String(count) : "nice"));
      };
      btn.addEventListener("click", async () => {
        mine = !mine;
        count += mine ? 1 : -1;
        draw();
        if (mine) { sfx("pick"); btn.classList.remove("pop"); void btn.offsetWidth; btn.classList.add("pop"); }
        try {
          await react(x.react.owner, x.react.target, mine);
        } catch (e) {
          mine = !mine;
          count += mine ? 1 : -1;
          draw();
          toast((e as Error).message, "bad");
        }
      });
      draw();
      li.append(btn);
    }
  });
}

/** What your friends have been up to: playing, posting, badges and trophies, the latest first. */
function activityPanel(acc: AccountState): HTMLElement {
  const list = h("ul", { class: "hf-list", role: "list", "aria-busy": "true" }, [0, 1, 2].map(() => h("li", { class: "hf-ghost", "aria-hidden": "true" }, h("i"), h("span", null, h("i"), h("i")))));
  const panel = h("section", { class: "card card-pad dash-panel dash-activity", "aria-label": "Activity" },
    h("h2", { class: "card-title" }, icon("spark", 20), "activity",
      signedIn(acc) && h("a", { class: "dp-more", href: link("social"), "data-sfx": "nav" }, "friends", icon("chevronRight", 14))),
    list);
  const empty = (title: string, text: string, action?: Child) => {
    list.removeAttribute("aria-busy");
    list.replaceChildren(h("li", { class: "hf-empty" }, icon("users", 28), h("b", null, title), h("span", null, text), action));
  };
  if (!signedIn(acc)) {
    empty("See what your friends are up to", "Sign in, add friends, and their games, posts, badges and trophies show up here.",
      h("button", { class: "fr-btn", type: "button", "data-sfx": "open", onclick: () => openAuth("signin") }, icon("user", 16), "sign in"));
    return panel;
  }
  let started = false;
  const off = social.subscribe(s => {
    // (wait for the friends list: "off" until the account is known, then "loading")
    if (started || s.status === "off" || s.status === "loading") return;
    started = true;
    queueMicrotask(() => off());
    void feedItems(acc, s.friends).then(items => {
      if (!items.length) {
        empty(s.friends.length ? "All quiet for now" : "No friends yet",
          s.friends.length ? "When your friends play, post, or earn badges and trophies, it shows up here." : "Add friends by their username, and what they get up to shows up here.",
          !s.friends.length && h("a", { class: "fr-btn", href: link("social"), "data-sfx": "nav" }, icon("userPlus", 16), "add a friend"));
        return;
      }
      list.removeAttribute("aria-busy");
      list.replaceChildren(...items.map(feedRow));
      addReactions(list, items);
    });
  });
  return panel;
}

/** The games' own update notes, newest first. */
function newsPanel(): HTMLElement {
  const notes = GAMES.flatMap(g => g.news.map(n => ({ ...n, game: g }))).sort((a, b) => b.date.localeCompare(a.date)).slice(0, 4);
  return h("section", { class: "card card-pad dash-panel dash-news", "aria-label": "What's new" },
    h("h2", { class: "card-title" }, icon("megaphone", 20), "what's new"),
    notes.length
      ? h("ul", { class: "nw-list", role: "list" }, notes.map((n, i) => h("li", { style: { "--i": String(i) } },
        h("a", { class: "nw-row", href: link(`games/${n.game.id}`), "data-sfx": "nav" },
          h("span", { class: "nw-art", style: bg(n.game.coverSmall), "aria-hidden": "true" }),
          h("span", { class: "nw-text" },
            h("small", null, `${n.game.title.toLowerCase()} · ${formatDate(n.date)}`),
            h("b", null, n.title),
            h("span", null, n.text))))))
      : h("p", { class: "nw-none" }, "Nothing new right now."));
}

/** Under the tiles: friends' activity beside the games' news (just the news without accounts). */
export function spotlight(acc: AccountState): HTMLElement {
  return h("div", { class: `dash-spot${accountsEnabled() ? "" : " solo"}` }, accountsEnabled() && activityPanel(acc), newsPanel());
}

/**
 * For a new account, a strip of four first steps over the activity: pick an avatar, add a friend,
 * win a trophy, post in the forums. Each ticks itself off as it's done; with all four done it says
 * so once and goes for good. The × puts it away for good too.
 */
export function checklist(acc: AccountState): HTMLElement | null {
  if (!accountsEnabled() || acc.status !== "signed-in" || !acc.userId) return null;
  const key = `joanagame.checklist.${acc.userId}`;
  try { if (localStorage.getItem(key)) return null; } catch { return null; }
  const forget = (why: string) => { try { localStorage.setItem(key, why); } catch { /* private mode */ } };
  const me = acc.userId;

  const done = { avatar: false, friend: false, trophy: earnedTrophies().length > 0, post: !forumsEnabled() };
  const steps = h("ol", { class: "ck-steps", role: "list" });
  const count = h("span", { class: "ck-count" });
  const bar = h("span", { class: "ck-bar", "aria-hidden": "true" }, h("i"));
  const box = h("section", { class: "card card-pad ck-card", "aria-label": "Getting started" },
    h("h2", { class: "card-title" }, icon("flag", 18), "getting started", count,
      h("button", { class: "ck-hide", type: "button", "aria-label": "Put away the first steps", title: "Put away", "data-sfx": "close", onclick: () => { forget("hidden"); box.remove(); } }, icon("x", 16))),
    bar, steps);

  let finished = false;
  const draw = () => {
    if (!box.isConnected && shown) return stop();
    if (finished) return;
    const list = [
      { id: "avatar", ic: "palette", title: "Pick your avatar", hint: "hundreds to choose from", href: link("profile"), ok: done.avatar },
      { id: "friend", ic: "userPlus", title: "Add a friend", hint: "by their username", href: link("social"), ok: done.friend },
      { id: "trophy", ic: "trophy", title: "Win a trophy", hint: "every game has them", href: link("games"), ok: done.trophy },
      ...(forumsEnabled() ? [{ id: "post", ic: "forum", title: "Say hello in the forums", hint: "start a thread or reply", href: link("forums"), ok: done.post }] : []),
    ];
    const n = list.filter(s => s.ok).length;
    count.textContent = `${n} of ${list.length}`;
    (bar.firstChild as HTMLElement).style.width = `${Math.round((n / list.length) * 100)}%`;
    steps.replaceChildren(...list.map((s, i) => h("li", null,
      h("a", { class: `ck-step${s.ok ? " done" : ""}`, href: s.href, "data-sfx": "nav", "aria-label": `${s.title}${s.ok ? ": done" : ""}` },
        h("span", { class: "ck-mark", "aria-hidden": "true" }, s.ok ? icon("check", 16) : String(i + 1)),
        h("span", { class: "ck-text" }, h("b", null, s.title), h("small", null, s.ok ? "done" : s.hint)),
        !s.ok && icon(s.ic, 20)))));
    if (n === list.length) {
      finished = true;
      forget("done");
      box.classList.add("ck-all");
      steps.replaceChildren(h("li", { class: "ck-done" }, icon("check", 20), h("b", null, "All set: you know your way around. Have fun!")));
      window.setTimeout(() => box.remove(), 6000);
    }
  };
  let shown = false;
  const offs: (() => void)[] = [];
  const stop = () => { for (const f of offs.splice(0)) f(); };
  const check = () => { if (box.isConnected) shown = true; draw(); };
  offs.push(account.subscribe(s => { done.avatar = avatarPic(s.profile?.avatar) !== 1; check(); }));
  offs.push(social.subscribe(s => { done.friend = s.friends.length + s.outgoing.length > 0; check(); }));
  const onTrophy = () => { done.trophy = earnedTrophies().length > 0; check(); };
  window.addEventListener(TROPHY_EVENT, onTrophy);
  offs.push(() => window.removeEventListener(TROPHY_EVENT, onTrophy));
  if (forumsEnabled()) void forumActivity(me, 1).then(f => { done.post = f.posts + f.threads > 0; check(); }, () => undefined);
  return box;
}
