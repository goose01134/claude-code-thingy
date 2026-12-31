import { type ChallengeDef, type Result, showScore } from '../modes/Challenge.ts';
import { CHALLENGES } from '../modes/challenges/index.ts';
import { type Ledger, money } from '../modes/Ledger.ts';
import type { Records } from '../modes/Records.ts';
import type { Settings } from '../core/Settings.ts';
import { btn, cap, type Child, h, icon, replay } from './dom.ts';

export type ModeId = 'sandbox' | 'challenge' | 'creative';

/** What the paperwork can ask the game to do. */
export interface BoardActions {
  play(mode: ModeId): void;
  challenge(def: ChallengeDef): void;
  settings(): void;
  howTo(): void;
  challenges(): void;
  title(): void;
  resume(): void;
  objects(): void;
  resetRoom(): void;
  /** Closes the session: shows the report, or goes back to the menu. */
  end(): void;
  leave(): void;
  fullscreen(): void;
  /** Playing with thumbs rather than keys. */
  readonly onTouch: boolean;
}

const MODES: { id: ModeId; name: string; note: string }[] = [
  { id: 'sandbox', name: 'Sandbox', note: 'Do whatever you like for as long as you like.' },
  { id: 'challenge', name: 'Challenges', note: 'Eight short tasks, each with three medals.' },
  { id: 'creative', name: 'Creative', note: 'Order, arrange, freeze and save anything.' },
];

const medal = (m: number): SVGSVGElement => icon('medal', `medal m${m}`);
const MEDAL = ['No medal', 'Bronze', 'Silver', 'Gold'];

const letterhead = (form: string): HTMLElement => h('div', 'letterhead', icon('logo'), h('span', '', 'Serenity Solutions'), h('span', '', form));

/** Builds the forms. Stateless apart from which mode is ticked. */
export class Boards {
  private readonly a: BoardActions;
  private readonly settings: Settings;
  private readonly records: Records;
  private readonly ledger: Ledger;
  chosen: ModeId = 'sandbox';

  constructor(a: BoardActions, settings: Settings, records: Records, ledger: Ledger) {
    this.a = a;
    this.settings = settings;
    this.records = records;
    this.ledger = ledger;
  }

  private back(label: string, go: () => void): HTMLElement {
    return btn('back', `\u2190 ${label}`, go, 'back');
  }

  // ------------------------------------------------------------------ title form

  title(): HTMLElement {
    const go = btn('go', 'Play', () => this.a.play(this.chosen), 'stamp');
    const choices = MODES.map((m) => {
      const b = btn('choice', [h('span', 'box', icon('tick')), h('span', '', h('b', '', m.name), h('small', '', m.note))], () => {
        // A second click on the ticked box is as good as pressing Play.
        if (this.chosen === m.id) return go.click();
        this.chosen = m.id;
        paint();
      }, 'toggle');
      b.setAttribute('role', 'radio');
      return b;
    });
    const paint = (): void => {
      choices.forEach((b, i) => b.setAttribute('aria-checked', String(MODES[i]!.id === this.chosen)));
      go.textContent = this.chosen === 'challenge' ? 'Choose one' : 'Play';
    };
    paint();
    const group = h('div', '', ...choices);
    group.setAttribute('role', 'radiogroup');
    group.setAttribute('aria-label', 'Game mode');
    const name = h('h1', 'title', h('span', 'up', 'Rage Room'), h('span', 'dn', 'Rage Room'));
    name.lastElementChild!.setAttribute('aria-hidden', 'true');
    return h(
      'div',
      'paper',
      letterhead('Form 7-B'),
      name,
      h('p', 'lead', this.settings.data.gore === 'off' ? 'Voluntary participation waiver' : 'Voluntary participation waiver. Contains gore.'),
      h('hr', 'rule'),
      h('p', 'ask', 'Today I would like to try'),
      group,
      h('div', 'sign', h('div', 'line', 'Me, again', h('small', '', 'Signature')), go),
      h('div', 'links', btn('link', 'Settings', () => this.a.settings(), 'paper'), btn('link', 'How to play', () => this.a.howTo(), 'paper'), document.fullscreenEnabled && btn('link', 'Full screen', () => this.a.fullscreen(), 'paper')),
    );
  }

  // ------------------------------------------------------------------ challenges

  list(from: 'title' | 'pause'): HTMLElement {
    const rows = CHALLENGES.map((d) => {
      const b = this.records.get(d.id);
      return btn(
        'job',
        [
          h('span', '', h('b', '', d.name), h('small', '', d.brief)),
          h('span', 'best', b ? showScore(d.unit, b.score) : ''),
          medal(b?.medal ?? 0),
        ],
        () => this.a.challenge(d),
        'stamp',
      );
    });
    rows.forEach((r, i) => r.setAttribute('aria-label', `${CHALLENGES[i]!.name}. ${CHALLENGES[i]!.brief} ${MEDAL[this.records.get(CHALLENGES[i]!.id)?.medal ?? 0]}`));
    return h(
      'div',
      'paper',
      this.back('Back', () => (from === 'title' ? this.a.title() : this.a.resume())),
      h('h2', '', 'Challenges'),
      h('p', 'lead', 'The room is reset before each one. Your best results are kept in this browser.'),
      h('div', 'jobs', ...rows),
    );
  }

  // ----------------------------------------------------------------------- pause

  pause(mode: ModeId, challenge: ChallengeDef | null): HTMLElement {
    const key = (a: 'spawnMenu' | 'resetRoom'): HTMLElement => h('small', '', cap(this.settings, a));
    const items: Child[] = [btn('', 'Resume', () => this.a.resume(), 'click')];
    if (challenge) {
      items.push(btn('', 'Start again', () => this.a.challenge(challenge), 'stamp'), btn('', 'Other challenges', () => this.a.challenges(), 'paper'));
    } else {
      items.push(btn('', ['Object menu', key('spawnMenu')], () => this.a.objects(), 'paper'), btn('', ['Reset room', key('resetRoom')], () => this.a.resetRoom(), 'stamp'));
    }
    items.push(
      btn('', 'Settings', () => this.a.settings(), 'paper'),
      btn('', 'How to play', () => this.a.howTo(), 'paper'),
      btn('danger', challenge ? 'Give up' : 'End session', () => (challenge ? this.a.leave() : this.a.end()), 'back'),
    );
    const where = challenge ? challenge.name : mode === 'creative' ? 'Creative' : 'Sandbox';
    return h('div', 'paper', letterhead(where), h('h2', '', 'Paused'), h('p', 'lead', challenge ? challenge.brief : 'Everybody is holding perfectly still.'), h('div', 'menu', ...items));
  }

  // ------------------------------------------------------------------ how to play

  howTo(back: () => void): HTMLElement {
    const s = this.settings;
    const row = (label: string, ...keys: Parameters<typeof cap>[1][]): HTMLElement => h('div', '', h('span', 'caps', ...keys.map((k) => cap(s, k))), h('span', '', label));
    const say = (what: string, label: string): HTMLElement => h('div', '', h('span', 'caps', h('kbd', 'thumb', what)), h('span', '', label));
    const thumbs = h(
      'div',
      'howto',
      say('Left thumb', 'Walk. Push all the way to run'),
      say('Right thumb', 'Look around'),
      row('Punch, or throw what you hold', 'primary'),
      row('Grab, tap again to let go', 'secondary'),
      row('Pick up, put down, press', 'interact'),
      row('Kick', 'kick'),
      row('Next gadget', 'wheel'),
      row('Put someone back on their feet', 'reset'),
      row('Slow motion', 'slowmo'),
      row('Object menu', 'spawnMenu'),
    );
    return h(
      'div',
      'paper',
      this.back('Back', back),
      h('h2', '', 'How to play'),
      this.a.onTouch ? thumbs : h(
        'div',
        'howto',
        row('Move', 'forward', 'left', 'back', 'right'),
        row('Punch, or swing what you hold', 'primary'),
        row('Jump', 'jump'),
        row('Grab a person or object', 'secondary'),
        row('Run', 'sprint'),
        row('Pick up, put down, press', 'interact'),
        row('Crouch', 'crouch'),
        row('Kick', 'kick'),
        row('Object menu', 'spawnMenu'),
        row('Put someone back on their feet', 'reset'),
        row('Slow motion', 'slowmo'),
        row('Reset the room', 'resetRoom'),
        row('Hands and gadgets', '1', '5'),
        row('Next gadget, or distance', 'wheel'),
        row('Creative: freeze, copy, delete', 'freeze', 'duplicate', 'remove'),
        row('Pause', 'Esc'),
      ),
      h('hr', 'rule'),
      h(
        'ul',
        'tips',
        h('li', '', 'Hold a button to hit or throw harder.'),
        h('li', '', 'Nobody in this building stays down for long. They are professionals.'),
        h('li', '', 'Everything that breaks has a price, and the price is your score.'),
        h('li', '', 'The red buttons do what they say.'),
      ),
    );
  }

  // ---------------------------------------------------------------------- report

  report(): HTMLElement {
    const l = this.ledger;
    const rank = l.rank;
    const row = (k: string, v: string, big = false): HTMLElement => h('div', '', h('dt', '', k), h('dd', big ? 'big' : '', v));
    const top = [...l.brokenBy].sort((a, b) => b[1] - a[1])[0];
    const mins = Math.floor(l.time / 60);
    const secs = Math.floor(l.time % 60);
    return h(
      'div',
      'paper report',
      letterhead('Form 7-C'),
      h('h2', '', 'Incident report'),
      h(
        'dl',
        '',
        row('Total damages', money(l.total), true),
        row('Things broken', top ? `${l.broken}, mostly ${plural(top[0])}` : 'none, surprisingly'),
        row('Colleagues knocked out', String(l.knockouts)),
        l.deaths ? row('Positions eliminated', String(l.deaths)) : null,
        l.severed ? row('Severance packages', String(l.severed)) : null,
        row('Longest flight', l.flight > 0 ? `${l.flight.toFixed(1)} m, by ${l.flightWho}` : 'nobody left the ground'),
        row('Best streak', l.bestChain > 1 ? `${l.bestChain} incidents in a row` : 'no streak to speak of'),
        row('Took it personally', l.favourite || 'nobody'),
        row('Time spent', mins ? `${mins} min ${secs} s` : `${secs} s`),
      ),
      h('div', 'stamp', rank.name, h('small', '', rank.line)),
      h('div', 'foot', btn('go small', 'Back to the menu', () => this.a.leave(), 'click'), btn('link', 'Go again', () => this.a.play(this.chosen === 'challenge' ? 'sandbox' : this.chosen), 'paper')),
    );
  }

  /** After a challenge. */
  result(r: Result, best: boolean): HTMLElement {
    const { def, score, medal: m } = r;
    const next = m < 3 ? `${MEDAL[m + 1]} needs ${showScore(def.unit, def.medals[m]!)}${def.less ? ' or less' : ''}.` : 'There is nothing above gold. Management checked.';
    const i = CHALLENGES.indexOf(def);
    const following = CHALLENGES[(i + 1) % CHALLENGES.length]!;
    const old = this.records.get(def.id);
    const again = btn('go small', 'Try again', () => this.a.challenge(def), 'stamp');
    const el = h(
      'div',
      'paper report result',
      letterhead('Performance review'),
      h('h2', '', def.name),
      h(
        'dl',
        '',
        h('div', '', h('dt', '', 'Result'), h('dd', 'big', showScore(def.unit, score))),
        h('div', '', h('dt', '', 'Your best'), h('dd', '', old ? showScore(def.unit, old.score) + (best ? ', just now' : '') : 'none yet')),
      ),
      h('div', 'verdict', medal(m), h('div', '', h('b', '', MEDAL[m]!), h('p', '', next))),
      h('div', 'foot', again, btn('link', `Next: ${following.name}`, () => this.a.challenge(following), 'stamp')),
      h('div', 'links', btn('link', 'All challenges', () => this.a.challenges(), 'paper'), btn('link', 'Back to the menu', () => this.a.leave(), 'back')),
    );
    if (m) setTimeout(() => replay(el.querySelector('.verdict')!, 'won'), 380);
    return el;
  }
}

/** "Coffee mug" becomes "coffee mugs". Good enough for the catalogue. */
function plural(label: string): string {
  const s = label.charAt(0).toLowerCase() + label.slice(1);
  if (/(s|sh|ch|x)$/.test(s)) return `${s}es`;
  if (/[^aeiou]y$/.test(s)) return `${s.slice(0, -1)}ies`;
  if (/shelf$/.test(s)) return s.replace(/shelf$/, 'shelves');
  return `${s}s`;
}
