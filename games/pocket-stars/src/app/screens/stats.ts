/** Your stats: the career, recent form and the badges. */
import type { MenuItem } from "@joanagame/shared/menu";
import { PLATFORM } from "@joanagame/shared";
import { loadHighlights } from "../highlights";
import { LEVEL_PRIZE, levelOf, loadXp, titleOf } from "../xp";
import { ACHIEVEMENTS, loadAwards } from "../achievements";
import { TIER_NAME } from "@joanagame/shared/trophies";
import { CPU_NAMES } from "../../ui/avatars";
import { FORM_KEEP, loadForm, rateOf, streakText } from "../form";
import { LEVEL_RATING, START_RATING, ratingBand } from "../../core/rating";
import { bandName } from "../../core/cuts";
import { BANK_SHOTS } from "../../core/banks";
import { formChart } from "../../ui/formChart";
import { CHALLENGES } from "../../core/challenges";
import { money } from "../wallet";
import { loadStars, loadStats, loadCareer, dailyStreak, loadDaily, loadCutRecord } from "../store";
import type { App } from "../App";
import { LEVELS, TITLE, CUP, MASTERS } from "../common";
import { showHighlights } from "./reels";

/** Your career: games won, balls potted, best run, longest pot, practice and challenges. */
export function showStats(app: App): void {
  const c = loadCareer();
  const levels = loadStats();
  const pct = (a: number, b: number) => (b ? `${Math.round((a / b) * 100)}%` : "–");
  const won = c.eight.won + c.nine.won + c.ten.won + c.straight.won, played = c.eight.played + c.nine.played + c.ten.played + c.straight.played;
  const per = LEVELS.map(l => `${CPU_NAMES[l]} ${levels[l].won}/${levels[l].played}`).join(" · ");
  const stars = loadStars();
  const got = stars.reduce((a, b) => a + b, 0);
  const done = stars.filter(n => n > 0).length;
  const back = () => app.showMenu("Your stats");
  const row = (label: string, tag: string, desc: string): MenuItem => ({ label, tag, desc, run: () => undefined });
  app.menu.show({
    kicker: PLATFORM.name, title: TITLE, subtitle: "Pool", head: "Your stats", back,
    items: [
      (() => {
        const xp = loadXp(), l = levelOf(xp);
        return row("Level", `${l.level} · ${titleOf(l.level)}`, `${l.need - l.into} XP to level ${l.level + 1} (${xp} in all). XP comes from pots, wins, cleared racks, challenge stars and badges; each new level pays ${money(LEVEL_PRIZE)}.`);
      })(),
      row("Rating", c.rated ? `${c.rating} · ${ratingBand(c.rating)}` : "–", c.rated
        ? `From ${c.rated} game${c.rated === 1 ? "" : "s"} against the computer; your best was ${c.ratingBest}. Pip plays at ${LEVEL_RATING.easy}, Nova ${LEVEL_RATING.normal}, Blaze ${LEVEL_RATING.wild}, Orion ${LEVEL_RATING.hard}, Vega ${LEVEL_RATING.expert}.`
        : `Every game against the computer moves it, from ${START_RATING}: beat someone rated above you and it climbs fast. The Matched opponent plays at it.`),
      row("Games won", played ? `${won} of ${played}` : "None yet", played ? `Against the computer: ${pct(won, played)} won. ${per}. 8-ball ${c.eight.won}/${c.eight.played}, 9-ball ${c.nine.won}/${c.nine.played}, 10-ball ${c.ten.won}/${c.ten.played}, straight pool ${c.straight.won}/${c.straight.played}.` : "Play the computer to start your record."),
      row("Balls potted", String(c.potted), c.shots ? `Over ${c.shots} shot${c.shots === 1 ? "" : "s"}: ${pct(c.potShots, c.shots)} of your shots put a ball down.` : "Every ball you pot counts, in games, practice and challenges."),
      row("Best run", c.bestRun ? `${c.bestRun} ball${c.bestRun === 1 ? "" : "s"}` : "–", "The most balls you've potted in one visit to the table, without missing."),
      row("Longest pot", c.longest ? `${(c.longest / 100).toFixed(2)} m` : "–", "How far a ball you potted rolled to its pocket. The table is 2.24 m long."),
      row("Fouls", String(c.fouls), c.shots ? `${pct(c.fouls, c.shots)} of your shots. Scratches, misses and wrong balls first.` : "Scratches, misses and hitting the wrong ball first."),
      row("Time attack", c.timeBest ? `${c.timeBest} balls` : "–", c.timeBest ? `The most you've potted in three minutes.` : "Pot all you can in three minutes, from Practice."),
      (() => {
        const r = loadCutRecord(), tries = r.reduce((a, x) => a + x.tries, 0), made = r.reduce((a, x) => a + x.made, 0);
        const by = r.map((x, i) => (x.tries ? `${bandName(i)} ${Math.round((x.made / x.tries) * 100)}%` : "")).filter(Boolean).join(", ");
        return row("Cut trainer", tries ? `${Math.round((made / tries) * 100)}%` : "–", tries ? `${made} of ${tries} cuts potted: ${by}.` : "Twenty set cuts, from Practice: see which angles you make.");
      })(),
      row("Bank trainer", c.bankBest ? `${c.bankBest} of ${BANK_SHOTS}` : "–", c.bankBest ? "Your best run of ten banks off the far cushion." : "Ten one-cushion banks, from Practice."),
      row("3-ball", c.threeBest ? `Best ${c.threeBest}` : "–", c.threeBest ? "Your fewest strokes to clear three balls on your own." : "Clear three balls in as few strokes as you can, from Practice."),
      row("Practice", c.cleared ? `${c.cleared} cleared` : "–", c.cleared ? `Your fastest clearance: ${c.fewest} shots from the break.` : "Clear a whole rack in practice to set a time to beat."),
      row("Challenges", `★ ${got}/${CHALLENGES.length * 3}`, `${done} of ${CHALLENGES.length} cleared.`),
      row("Daily challenge", dailyStreak() ? `${dailyStreak()} in a row` : `${Object.values(loadDaily()).filter(n => n > 0).length} cleared`,
        `${Object.values(loadDaily()).filter(n => n > 0).length} days cleared in all. Clear it today to keep your streak going.`),
      row("Cups won", String(c.cups), c.cupBest ? (c.cups ? "Pip, Nova and Orion, all beaten in a row." : `Your best run: the ${CUP[c.cupBest - 1].name.toLowerCase()}.`) : "Enter the tournament from the main menu."),
      row("League titles", String(c.leagues), c.leagueBest ? `Your best finish: ${["1st", "2nd", "3rd", "4th", "5th", "6th"][c.leagueBest - 1]} of six.` : "A season against all five computer players, from Tournament."),
      ...(c.cups ? [row("Masters won", String(c.masters), c.mastersBest ? (c.masters ? "Blaze, Orion and Vega, all beaten in a row." : `Your best run: the ${MASTERS[c.mastersBest - 1].name.toLowerCase()}.`) : "You're invited: it's in Tournament.")] : []),
      (() => {
        const form = loadForm();
        return {
          label: "Recent form", tag: form.length ? streakText(form) : "–",
          desc: form.length ? `Your last ${form.length === 1 ? "game" : `${form.length} games`} against the computer, charted: who won, and how you potted.` : "Play the computer and your last games are charted here.",
          run: () => showForm(app),
        };
      })(),
      {
        label: "Highlights", tag: String(loadHighlights().length),
        desc: "Your best shots, to watch again: doubles, combinations, banks, kicks and long pots.", run: () => showHighlights(app),
      },
      {
        label: "Trophies", tag: `${Object.keys(loadAwards()).length} of ${ACHIEVEMENTS.length}`,
        desc: "Trophies for great shots, runs and wins, on your profile too. See them all.", run: () => showAwards(app),
      },
      { label: "Done", run: back },
    ],
  });
}

/** Your last games against the computer as a chart, with how your potting is going. */
export function showForm(app: App): void {
  const form = loadForm();
  const back = () => showStats(app);
  const won = form.filter(g => g.won).length;
  const recent = rateOf(form.slice(-5)), before = rateOf(form.slice(0, -5));
  const trend = recent === null ? "" : before === null ? ` ${recent}% of your shots potted a ball.`
    : ` ${recent}% of your shots potted a ball in the last five, ${before}% in the games before${recent > before + 2 ? ": you're on the up" : ""}.`;
  app.menu.show({
    kicker: PLATFORM.name, title: TITLE, subtitle: "Pool", head: "Recent form", back,
    badge: document.createTextNode(`${won}/${form.length}`),
    foot: form.length ? formChart(form) : undefined,
    items: [{
      label: "Done", run: back,
      desc: form.length ? `Won ${won} of your last ${form.length === 1 ? "game" : `${form.length} games`} ${form.length < FORM_KEEP ? ` (the last ${FORM_KEEP} are kept)` : ""}.${trend}` : "Play the computer and your last games are charted here.",
    }],
  });
}

/** Every badge: the ones won with the day, the rest with how to win them. */
export function showAwards(app: App): void {
  const got = loadAwards();
  const back = () => showStats(app);
  const day = (t: number) => new Date(t).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" });
  app.menu.show({
    kicker: PLATFORM.name, title: TITLE, subtitle: "Pool", head: "Trophies", back,
    badge: document.createTextNode(`${Object.keys(got).length}/${ACHIEVEMENTS.length}`),
    items: [
      ...ACHIEVEMENTS.map(a => ({
        label: a.name, tag: `${got[a.id] ? "★ " : ""}${TIER_NAME[a.tier]}`,
        desc: got[a.id] ? `${a.text} Won ${day(got[a.id])}.` : a.text, run: () => undefined,
      })),
      { label: "Done", run: back },
    ],
  });
}
