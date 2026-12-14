// Trophies (the platform's, in @joanagame/shared/trophies): what a match earns, watched from the
// match's own stats and its end. Only matches count, not free play. Each new one shows the
// platform's "Trophy unlocked" pop-up.

import { countUp, earnTrophies, hasTrophy, startTrophySync } from '@joanagame/shared/trophies';
import type { Game } from './game.ts';
import type { MatchEvent } from './match.ts';
import type { Subsystem } from './systems.ts';

const GAME = 'kickoff';
const ALL_STAR = 0.9; // the bot level's skill (ui.ts BOT_LEVELS)

export class Trophies implements Subsystem {
  private seq = -1;
  private checkAt = 0;

  init(): void {
    startTrophySync();
  }

  onReset(): void {
    this.seq = -1;
  }

  frame(game: Game): void {
    const m = game.match;
    if (m.mode !== 'match' || !game.player) return;
    const now = performance.now();
    if (now < this.checkAt) return;
    this.checkAt = now + 250;
    const me = game.player.id;
    const ids: string[] = [];
    const st = m.stats.players[me];
    if (st) {
      if (st.goals >= 1) ids.push('first-goal');
      if (st.goals >= 3) ids.push('hat-trick');
      if (st.demos >= 1) ids.push('demolition');
    }
    // awards given since the last look (the match keeps the newest few, numbered)
    const s = m.stats;
    if (this.seq < 0) this.seq = s.seq;
    else if (s.seq !== this.seq) {
      for (const a of s.awards) {
        const d = (a.seq - this.seq) & 0xffff;
        if (d > 0 && d < 0x8000 && a.car === me && a.kind === 'epicSave') ids.push('epic-save');
      }
      this.seq = s.seq;
    }
    this.earn(ids);
  }

  onMatchEvent(e: MatchEvent, game: Game): void {
    if (e.type !== 'ended' || game.match.mode !== 'match' || !game.player) return;
    const m = game.match;
    const team = game.player.team;
    if (e.winner !== team) return;
    const online = !!game.net?.active;
    const ids = ['first-win'];
    if (m.score[team === 0 ? 1 : 0] === 0) ids.push('clean-sheet');
    if (m.overtime) ids.push('overtime');
    if (online) ids.push('online-win');
    else if (game.botSkill >= ALL_STAR) ids.push('all-star');
    if (m.mvp === game.player.id && game.world.cars.filter((c) => c.team === team).length >= 3) ids.push('mvp');
    if (countUp(GAME, 'wins') >= 10) ids.push('wins10');
    // after the full-time banner
    setTimeout(() => this.earn(ids), 2600);
  }

  private earn(ids: string[]): void {
    const fresh = ids.filter((id) => !hasTrophy(GAME, id));
    if (fresh.length) earnTrophies(GAME, fresh);
  }
}
