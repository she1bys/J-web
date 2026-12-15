import { timeAgo } from "@joanagame/shared";
import {
  TIER_NAME, TROPHY_POINTS, TROPHY_SETS, trophyDef, trophyProgress, trophySet, trophySvg, type EarnedTrophy,
} from "@joanagame/shared/trophies";
import { gameById } from "../catalog/catalog";
import { link } from "../app/router";
import { h } from "./dom";
import { icon } from "./icons";
import { bg } from "../views/parts";

const pic = (tier: Parameters<typeof trophySvg>[0], size: number, cls: string) => {
  const el = h("span", { class: cls, "aria-hidden": "true" });
  el.innerHTML = trophySvg(tier, size);
  return el;
};

/** The shelf of latest trophies: the newest few, each with its game and when. */
export function latestShelf(earned: EarnedTrophy[], max = 6): HTMLElement {
  return h("ul", { class: "tl-list", role: "list" }, earned.slice(0, max).map((e, i) => {
    const def = trophyDef(e.game, e.id)!;
    const game = gameById(e.game);
    return h("li", { style: { "--i": String(i) } },
      h("a", { class: `tl-item tt-${def.tier}`, href: link(`games/${e.game}`), "data-sfx": "nav", title: def.text },
        pic(def.tier, 40, "tl-pic"),
        h("span", { class: "tl-words" },
          h("b", null, def.name),
          h("small", null, `${game?.title ?? e.game} · ${timeAgo(e.at)}`)),
        h("span", { class: "tl-pts" }, `+${TROPHY_POINTS[def.tier]}`)));
  }));
}

/** How far along each game is: earned of all, and a bar by points. */
export function gameProgressList(earned: EarnedTrophy[]): HTMLElement {
  return h("ul", { class: "tg-list", role: "list" }, TROPHY_SETS.map(set => {
    const game = gameById(set.game);
    const p = trophyProgress(set.game, earned);
    const plat = earned.some(e => e.game === set.game && e.id === "platinum");
    return h("li", null,
      h("a", { class: `tg-row${plat ? " tg-plat" : ""}`, href: link(`games/${set.game}`), "data-sfx": "nav", "aria-label": `${set.title}: ${p.earned} of ${p.total} trophies` },
        h("span", { class: "thumb", style: game ? bg(game.coverSmall) : {} }),
        h("span", { class: "tg-words" },
          h("b", null, set.title),
          h("span", { class: "gs-bar", "aria-hidden": "true" }, h("i", { style: { width: `${Math.round(p.share * 100)}%` } }))),
        h("span", { class: "tg-count" }, plat && pic("platinum", 22, "tg-plat-pic"), h("b", null, String(p.earned)), `/${p.total}`)));
  }));
}

/** Every trophy of one game: earned ones lit with the day, the rest dimmed with how to win them. */
export function gameTrophies(gameId: string, earned: EarnedTrophy[]): HTMLElement | null {
  const set = trophySet(gameId);
  if (!set) return null;
  const got = new Map(earned.filter(e => e.game === gameId).map(e => [e.id, e.at]));
  const order = [...set.trophies].sort((a, b) => Number(got.has(b.id)) - Number(got.has(a.id)));
  const day = (t: number) => new Date(t).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" });
  return h("ul", { class: "tg-all", role: "list" }, order.map(t => {
    const at = got.get(t.id);
    return h("li", { class: `tg-t tt-${t.tier}${at ? " got" : ""}`, "data-id": t.id },
      pic(t.tier, 36, "tg-pic"),
      h("span", { class: "tg-t-words" },
        h("b", null, t.name),
        h("small", null, t.text),
        // (friends who have it: filled in by the game's page)
        h("span", { class: "tg-who", hidden: true })),
      h("span", { class: "tg-t-side" },
        h("span", { class: "tg-tier" }, `${TIER_NAME[t.tier]} · ${TROPHY_POINTS[t.tier]}`),
        at ? h("small", null, icon("check", 12), day(at)) : h("small", { class: "tg-locked" }, icon("lock", 12), "Locked")));
  }));
}
