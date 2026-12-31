import type { Game } from '../core/Game.ts';
import { type ChallengeMode, showScore } from '../modes/Challenge.ts';
import { h, icon, text, toggle } from './dom.ts';

/** Challenge brief, clock and score, clipped to the corner of the screen. */
export class TaskCard {
  readonly el = h('div', 'task');
  private readonly name = h('h3');
  private readonly note = h('p');
  private readonly clock = h('span');
  private readonly score = h('span');
  private readonly goals = h('div', 'goals');
  private mode: ChallengeMode | null = null;

  constructor() {
    this.el.append(this.name, this.note, h('div', 'nums', this.score, this.clock), this.goals);
    this.el.style.display = 'none';
  }

  show(mode: ChallengeMode | null): void {
    this.mode = mode;
    this.el.style.display = mode ? '' : 'none';
    if (!mode) return;
    text(this.name, mode.def.name);
    this.goals.replaceChildren(...mode.def.medals.map((m, i) => h('span', '', icon('medal', `medal m${i + 1}`), showScore(mode.def.unit, m).replace('.00 m', ' m').replace('.0 s', ' s'))));
  }

  update(game: Game): void {
    const m = this.mode;
    if (!m) return;
    const { def, round, clock, state } = m;
    this.el.style.visibility = game.phase === 'play' || game.phase === 'paused' ? '' : 'hidden';
    const before = state === 'ready' || state === 'count';
    text(this.note, before ? def.brief : (round?.note ?? ''));
    const score = round?.score ?? 0;
    // Where time is the score, one number is enough.
    const timed = def.unit === 'seconds';
    text(this.score, timed ? showScore('seconds', clock) : showScore(def.unit, score));
    const m2 = Math.floor(clock / 60);
    text(this.clock, timed ? '' : `${m2}:${String(Math.floor(clock % 60)).padStart(2, '0')}`);
    toggle(this.clock, 'late', !timed && clock < 10 && state === 'run');
    def.medals.forEach((at, i) => toggle(this.goals.children[i]!, 'met', timed && def.less ? clock <= at : (timed ? clock : score) >= at));
  }
}
