/** Table and cue: cloths, cues and rooms, bought with your winnings. */
import type { MenuItem } from "@joanagame/shared/menu";
import { PLATFORM } from "@joanagame/shared";
import { sfxCoins } from "../../ui/audio";
import { balance, money, spend } from "../wallet";
import {
  CLOTHS, CUES, ROOMS, roomOf, addOwned, owns, clothOf, cueOf, loadStars, type Cloth, type Cue,
  type RoomItem, type Settings,
} from "../store";
import type { App } from "../App";
import { TITLE } from "../common";

/**
 * Cloth and cue: the table behind the menu changes as you flick through them, ones you don't
 * have yet too (with their price, or the stars they need). A third row buys what you're trying.
 */
export function showLook(app: App, pick = { cloth: app.settings.cloth, cue: app.settings.cue, room: app.settings.room }, row = 0): void {
  const stars = loadStars().reduce((a, b) => a + b, 0);
  const have = balance();
  const cloth = clothOf(pick.cloth), cue = cueOf(pick.cue), room = roomOf(pick.room);
  const label = (it: Cloth | Cue | RoomItem, kind: "cloth" | "cue" | "room") => (owns(kind, it, stars) ? it.name : it.stars !== undefined ? `${it.name} · ★${it.stars}` : `${it.name} · ${money(it.price!)}`);
  const about = (it: Cloth | Cue | RoomItem, kind: "cloth" | "cue" | "room", what: string) => {
    if (owns(kind, it, stars)) return what;
    if (it.stars !== undefined) return `Won with ${it.stars} challenge stars: you have ${stars}.`;
    return have >= it.price! ? `${money(it.price!)} from your ${money(have)}. Buy it with the row below.` : `${money(it.price!)}: you have ${money(have)}. Win games against the computer to earn more.`;
  };
  app.applyLook(pick.cloth, pick.cue, pick.room);
  // the first thing being tried on that isn't yours, to buy
  const want = !owns("cloth", cloth, stars) ? { kind: "cloth" as const, it: cloth as Cloth | Cue | RoomItem }
    : !owns("cue", cue, stars) ? { kind: "cue" as const, it: cue as Cloth | Cue | RoomItem }
    : !owns("room", room, stars) ? { kind: "room" as const, it: room as Cloth | Cue | RoomItem } : null;
  const leave = () => { app.applyLook(); app.showMenu("Table and cue"); };
  const keep = () => {
    // only what's yours is kept
    const patch: Partial<Settings> = {};
    if (owns("cloth", cloth, stars)) patch.cloth = cloth.id;
    if (owns("cue", cue, stars)) patch.cue = cue.id;
    if (owns("room", room, stars)) patch.room = room.id;
    app.save(patch);
    leave();
  };
  const items: MenuItem[] = [
    {
      kind: "option", label: "Cloth", value: cloth.id,
      options: CLOTHS.map(c => ({ value: c.id, label: label(c, "cloth") })),
      desc: v => about(clothOf(v), "cloth", "The colour of the table's cloth."),
      change: v => showLook(app, { ...pick, cloth: v }, 0),
    },
    {
      kind: "option", label: "Cue", value: cue.id,
      options: CUES.map(c => ({ value: c.id, label: label(c, "cue") })),
      desc: v => about(cueOf(v), "cue", "Your cue, for every game."),
      change: v => showLook(app, { ...pick, cue: v }, 1),
    },
    {
      kind: "option", label: "Room", value: room.id,
      options: ROOMS.map(r => ({ value: r.id, label: label(r, "room") })),
      desc: v => about(roomOf(v), "room", roomOf(v).text),
      change: v => showLook(app, { ...pick, room: v }, 2),
    },
  ];
  if (want && want.it.price !== undefined) {
    const price = want.it.price;
    items.push({
      label: `Buy ${want.it.name} · ${money(price)}`, disabled: have < price,
      desc: have < price ? `You need ${money(price - have)} more.` : `${money(price)} from your ${money(have)}. It's yours for good.`,
      run: () => {
        if (!spend(price)) return;
        addOwned(want.kind, want.it.id);
        sfxCoins();
        app.save({ [want.kind]: want.it.id });
        showLook(app, pick, 3);
      },
    });
  }
  items.push({ label: "Done", desc: want ? "Keeps what's yours; the rest goes back." : undefined, run: keep });
  app.menu.show({
    kicker: PLATFORM.name, title: TITLE, subtitle: "Pool", head: "Table and cue",
    badge: app.purse(have),
    back: keep,
    items, selected: Math.min(row, items.length - 1),
  });
}
