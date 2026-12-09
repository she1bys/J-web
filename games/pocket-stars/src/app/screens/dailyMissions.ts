/** Daily missions: the list, and each mission's way to its game. */
import { PLATFORM } from "@joanagame/shared";
import { MISSION_BONUS, loadMissions, missionsFor, progressOf } from "../missions";
import { money } from "../wallet";
import type { Rack } from "../store";
import type { App } from "../App";
import { TITLE } from "../common";
import { showChallenges } from "./challenges";
import { showCpu, showPractice } from "./menus";

/** Off to where a mission can be done. */
export function goDo(app: App, id: string): void {
  const rack: Record<string, Rack> = { win9: "nine", win10: "ten", win14: "straight" };
  if (rack[id]) { app.save({ rack: rack[id], matched: false }); showCpu(app); }
  else if (id === "matched") { app.save({ matched: true }); showCpu(app); }
  else if (id.startsWith("win") || id === "clean") showCpu(app);
  else if (id === "stars3") showChallenges(app);
  else showPractice(app);
}

/** Today's three missions, how far along each is, and what they pay. */
export function showMissions(app: App): void {
  const s = loadMissions(), todays = missionsFor(s.day);
  const done = todays.filter(m => progressOf(s, m) >= m.target).length;
  const back = () => app.showMenu("Daily missions");
  app.menu.show({
    kicker: PLATFORM.name, title: TITLE, subtitle: "Pool", head: "Daily missions", back, badge: app.purse(),
    items: [
      ...todays.map(m => {
        const p = progressOf(s, m), fin = p >= m.target;
        return {
          label: m.text, tag: fin ? "✓ Done" : `${m.target > 1 ? `${p}/${m.target} · ` : ""}${money(m.reward)}`,
          desc: fin ? `Done: ${money(m.reward)} paid into your wallet.` : `Pays ${money(m.reward)}. ${m.target > 1 ? `${p} of ${m.target} so far. ` : ""}Select to go and do it.`,
          run: () => (fin ? undefined : goDo(app, m.id)),
        };
      }),
      {
        label: "All three", tag: s.bonus ? "✓ Done" : `${done}/${todays.length}`,
        desc: s.bonus ? `Done: the ${money(MISSION_BONUS)} bonus is yours. New missions tomorrow.` : `Finish all three today for a ${money(MISSION_BONUS)} bonus. New missions every day.`,
        run: () => undefined,
      },
      { label: "Done", run: back },
    ],
  });
}
