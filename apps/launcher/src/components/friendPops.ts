/**
 * Pop-ups like the old console's: a dark capsule rises at the foot of the screen with a friend's
 * picture when they come online, start a game, or win a trophy (looked for every few minutes, for
 * friends who are on), with a chime. Pressing it opens your chat. Muted friends never pop up, and
 * Settings (Playing) turns them all off. They share the toasts' stack, so they never overlap.
 */
import { avatarImg, isMuted, social, type Friend } from "@joanagame/shared";
import { TIER_NAME, trophyDef } from "@joanagame/shared/trophies";
import { gameById } from "../catalog/catalog";
import { link } from "../app/router";
import { h } from "./dom";
import { friendTrophies } from "./friendData";
import { icon } from "./icons";
import { sfx } from "./sound";
import { popIn } from "./toast";

const TROPHY_LOOK_MS = 4 * 60e3;
/** Nothing pops up in the first moments of a visit, while the lists are still arriving. */
const SETTLE_MS = 6000;
/** At most this many in a row; the rest wait their turn. */
const AT_ONCE = 2;

let queue: { f: Friend; text: string; detail: string; ic: string }[] = [];
let showing = 0;

function next(): void {
  while (showing < AT_ONCE && queue.length) {
    const { f, text, detail, ic } = queue.shift()!;
    showing++;
    let out = () => {};
    const el = h("a", { class: "fpop", href: link(`social/${encodeURIComponent(f.username)}`), "data-sfx": "nav", onclick: () => out() },
      h("span", { class: "fpop-pic" }, avatarImg(f.pic, 44)),
      h("span", { class: "fpop-text" }, h("b", null, text), h("small", null, icon(ic, 13), detail)));
    out = popIn(el, 5500);
    sfx("notify");
    window.setTimeout(() => { showing--; next(); }, 5800);
  }
}

function pop(f: Friend, text: string, detail: string, ic: string): void {
  if (isMuted(f.id)) return;
  // (one at a time per friend: their newest news replaces what's waiting)
  queue = queue.filter(q => q.f.id !== f.id);
  queue.push({ f, text, detail, ic });
  next();
}

/** Start watching. `on` says whether they're wanted right now (the setting). */
export function startFriendPops(on: () => boolean): void {
  const started = Date.now();
  const was = new Map<string, { online: boolean; playing: string | null }>();
  social.subscribe(s => {
    if (s.status !== "ready") { if (s.status === "off") was.clear(); return; }
    const settled = Date.now() - started > SETTLE_MS && was.size > 0;
    for (const f of s.friends) {
      if (f.status !== "friend") continue;
      const before = was.get(f.id);
      const playing = f.online ? f.playing : null;
      was.set(f.id, { online: f.online, playing });
      if (!settled || !before || !on()) continue;
      const game = playing ? gameById(playing) : undefined;
      if (playing && playing !== before.playing) pop(f, `${f.display_name} is playing`, game?.title ?? "a game", "gamepad");
      else if (f.online && !before.online) pop(f, `${f.display_name} is online`, "say hello", "users");
    }
  });

  // Friends' new trophies: their lists, looked at again every few minutes while the page is seen.
  const known = new Map<string, Set<string>>();
  const look = async () => {
    if (document.visibilityState !== "visible" || social.state.status !== "ready") return;
    const on$ = social.state.friends.filter(f => f.status === "friend" && f.online).slice(0, 8);
    for (const f of on$) {
      const list = await friendTrophies(f.id, true);
      if (!list) continue;
      const keys = new Set(list.map(t => `${t.game}:${t.id}`));
      const before = known.get(f.id);
      known.set(f.id, keys);
      if (!before || !on()) continue;
      const fresh = list.filter(t => !before.has(`${t.game}:${t.id}`) && t.at > started).sort((a, b) => b.at - a.at);
      const t = fresh[0];
      const def = t && trophyDef(t.game, t.id);
      if (t && def) pop(f, `${f.display_name} won ${def.name}`, `${TIER_NAME[def.tier]} trophy · ${gameById(t.game)?.title ?? t.game}`, "trophy");
    }
  };
  window.setTimeout(() => { void look(); window.setInterval(() => void look(), TROPHY_LOOK_MS); }, SETTLE_MS);
}
