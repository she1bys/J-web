/** The challenges: today's table, the chapters and their challenges. */
import type { MenuItem } from "@joanagame/shared/menu";
import { PLATFORM } from "@joanagame/shared";
import { sfxBack, unlockAudio } from "../../ui/audio";
import { CHALLENGES, CHAPTERS, DRILLS, dailyChallenge, dayKey } from "../../core/challenges";
import { money } from "../wallet";
import { challengeOpen, loadStars, dailyStreak, loadDaily } from "../store";
import type { App } from "../App";
import { TITLE, STAR_PRIZE } from "../common";
import { hideResults } from "./results";

/** Your challenge stars so far, for the menu. */
export function starTag(): string {
  const got = loadStars().reduce((a, b) => a + b, 0);
  return `★ ${got}/${CHALLENGES.length * 3}`;
}

/**
 * The challenges: today's table on top, then the chapters, each with its stars.
 * `focus`: -1 for today's, or a challenge's index to open its chapter on it.
 */
export function showChallenges(app: App, focus?: number, chapter?: number): void {
  if (focus !== undefined && focus >= 0) { showChapter(app, CHAPTERS.findIndex(c => focus >= c.from && focus < c.to), focus); return; }
  hideResults(app);
  app.hud.hidden = true;
  app.root.classList.remove("solo");
  const stars = loadStars();
  const day = dayKey();
  const today = dailyChallenge(day);
  const got = loadDaily()[day] ?? 0;
  const streak = dailyStreak();
  const items: MenuItem[] = [{
    label: `Today: ${today.name}`, tag: "★".repeat(got) + "☆".repeat(3 - got),
    desc: `A new layout every day, the same for everyone. ${today.text.replace("Today's layout: p", "P")} ${today.shots} shots.${streak ? ` You're on ${streak} day${streak === 1 ? "" : "s"} in a row.` : ""}`,
    run: () => { unlockAudio(); app.play({ kind: "challenge", id: -1, daily: day }, [app.myName(), ""]); },
  }];
  CHAPTERS.forEach((c, k) => {
    const open = challengeOpen(stars, c.from);
    let won = 0;
    for (let i = c.from; i < c.to; i++) won += stars[i] ?? 0;
    items.push({
      label: `${k + 1}. ${c.name}`,
      tag: open ? `★ ${won}/${(c.to - c.from) * 3}` : "Locked",
      desc: open ? `${c.text} ${c.to - c.from} challenges.` : `Clear challenge ${c.from === DRILLS ? 1 : c.from} to open this chapter.`,
      run: () => { if (!open) { sfxBack(); return; } showChapter(app, k); },
    });
  });
  // the chapter you're on: the first with an open challenge you haven't starred
  const first = stars.findIndex((n, i) => n === 0 && challengeOpen(stars, i));
  const on = chapter ?? Math.max(0, CHAPTERS.findIndex(c => first >= c.from && first < c.to));
  app.menu.show({
    kicker: PLATFORM.name, title: TITLE, subtitle: "Pool", head: "Challenges",
    badge: document.createTextNode(starTag()),
    back: () => app.showMenu("Challenges"),
    items, selected: focus === -1 || (chapter === undefined && got === 0) ? 0 : on + 1,
  });
}

/** One chapter's challenges, each with the stars you've won; the next one opens when you clear the last. */
export function showChapter(app: App, k: number, focus?: number): void {
  hideResults(app);
  app.hud.hidden = true;
  app.root.classList.remove("solo");
  const stars = loadStars();
  const c = CHAPTERS[k]!;
  const items: MenuItem[] = [];
  for (let i = c.from; i < c.to; i++) {
    const ch = CHALLENGES[i]!;
    const open = challengeOpen(stars, i);
    const got = stars[i] ?? 0;
    items.push({
      label: `${i + 1}. ${ch.name}`,
      tag: open ? "★".repeat(got) + "☆".repeat(3 - got) : "Locked",
      desc: open
        ? `${ch.target ? "Position drill. " : ""}${ch.text} ${ch.shots} shots; ${ch.par === 1 ? "one" : ch.par} for three stars. Each new star pays ${money(STAR_PRIZE)}.`
        : i === DRILLS ? "The position drills: clear challenge 1 to open them." : "Clear the challenge before this one to open it.",
      run: () => {
        if (!open) { sfxBack(); return; }
        unlockAudio();
        app.play({ kind: "challenge", id: i }, [app.myName(), ""]);
      },
    });
  }
  const first = items.findIndex((_, j) => (stars[c.from + j] ?? 0) === 0 && challengeOpen(stars, c.from + j));
  const at = focus !== undefined ? focus - c.from : first >= 0 ? first : 0;
  app.menu.show({
    kicker: PLATFORM.name, title: TITLE, subtitle: "Challenges", head: `${k + 1}. ${c.name}`,
    badge: document.createTextNode(starTag()),
    back: () => showChallenges(app, undefined, k),
    items, selected: Math.max(0, at),
  });
}
