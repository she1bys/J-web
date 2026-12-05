// The crowd gets to its feet and jumps on goals and stirs a little the rest of the time. The people themselves
// are drawn by the stadium's crowd material (./pitch/stadium.ts); this only moves its three numbers.
import type { Game } from '../game/game.ts';
import type { MatchEvent } from '../game/match.ts';
import type { Subsystem } from '../game/systems.ts';
import { crowdUniforms, setCrowdDetail, setStadiumDetail } from './pitch/stadium.ts';

const QUIET = 0.04;

export class CrowdLife implements Subsystem {
  private cheer = QUIET;
  private target = QUIET;
  private hold = 0;

  onMatchEvent(e: MatchEvent, game: Game): void {
    if (e.type === 'goal') {
      this.target = 1;
      this.hold = game.replaying ? 1.2 : 4.5;
      // team 0 (blue) scores in the +z goal: its fans sit at the blue (-z) end
      crowdUniforms.uEnd.value = e.team === 0 ? -1 : 1;
    } else if (e.type === 'ended' || e.type === 'overtime') {
      this.target = 0.8;
      this.hold = 4;
      crowdUniforms.uEnd.value = 0;
    } else if (e.type === 'countdown' && e.n === 0) {
      this.target = 0.35;
      this.hold = 1.5;
      crowdUniforms.uEnd.value = 0;
    }
  }

  frame(game: Game, dt: number): void {
    // the 'low' tier draws a cheaper crowd that only moves for goals
    setCrowdDetail(game.bundle.quality !== 'low');
    setStadiumDetail(game.bundle.quality);
    if (game.paused) return;
    crowdUniforms.uTime.value += dt;
    crowdUniforms.uHalfH.value = game.bundle.renderer.getContext().drawingBufferHeight * 0.5;
    if (this.hold > 0) {
      this.hold -= dt;
      if (this.hold <= 0) {
        this.target = QUIET;
        crowdUniforms.uEnd.value = 0;
      }
    }
    const k = 1 - Math.exp(-(this.target > this.cheer ? 9 : 1.6) * dt);
    this.cheer += (this.target - this.cheer) * k;
    crowdUniforms.uCheer.value = this.cheer;
  }
}
