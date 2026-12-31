import type { Game } from '../core/Game.ts';
import { CreativeMode } from '../modes/Creative.ts';
import { type Layouts, SLOTS } from '../modes/Layouts.ts';
import { money } from '../modes/Ledger.ts';
import { CATALOG, GROUPS } from '../world/catalog.ts';
import { btn, cap, h, text } from './dom.ts';
import type { Thumbs } from './Thumbs.ts';

type Tab = (typeof GROUPS)[number] | 'Staff' | 'Room';
const TABS: Tab[] = [...GROUPS, 'Staff', 'Room'];

/** The object menu: a mail-order catalogue for things that should not be mailed. */
export class Catalog {
  readonly el: HTMLElement;
  private readonly game: Game;
  private readonly thumbs: Thumbs;
  private readonly layouts: Layouts;
  private readonly tabs = h('div', 'tabs');
  private readonly body = h('div', 'shelf');
  private readonly about = h('div', 'about');
  private readonly acts = h('div', 'acts');
  private tab: Tab = 'Office';
  /** Asks the interface to do something that needs the curtain. */
  onReset: () => void = () => {};
  onLoad: (slot: number) => void = () => {};

  constructor(game: Game, thumbs: Thumbs, layouts: Layouts) {
    this.game = game;
    this.thumbs = thumbs;
    this.layouts = layouts;
    this.tabs.setAttribute('role', 'tablist');
    for (const t of TABS) {
      const b = btn('', t, () => this.open(t), 'paper');
      b.setAttribute('role', 'tab');
      this.tabs.append(b);
    }
    this.el = h('section', 'catalog');
    this.el.setAttribute('aria-label', 'Object menu');
  }

  /** Rebuilds the page and returns it. */
  show(): HTMLElement {
    this.el.replaceChildren(
      h(
        'header',
        '',
        h('div', '', h('h2', '', 'Requisitions'), h('p', '', 'Everything is free. Somebody else signs for it.')),
        btn('shut', ['Close', cap(this.game.s.settings, 'spawnMenu')], () => this.game.setPhase('play'), 'back'),
      ),
      this.tabs,
      this.body,
      h('footer', '', this.about, this.acts),
    );
    this.open(this.tab);
    return this.el;
  }

  /** Called every frame while open: develops the pictures. */
  update(): void {
    this.thumbs.update();
  }

  private say(title: string, note: string): void {
    this.about.replaceChildren(h('b', '', title), h('br'), note);
  }

  private usual(): void {
    const touch = this.game.s.input.touch;
    this.say(touch ? 'Tap to drop something in front of you.' : 'Click to drop something in front of you.', touch ? 'Close the menu to carry on.' : 'Hold Shift to take it straight into your hands. Click the room to carry on.');
  }

  private open(t: Tab): void {
    this.tab = t;
    for (const b of this.tabs.children) b.setAttribute('aria-selected', String(b.textContent === t));
    this.acts.replaceChildren();
    this.usual();
    if (t === 'Room') {
      this.body.className = 'slots';
      this.body.replaceChildren(...this.room());
    } else {
      this.body.className = 'shelf';
      this.body.replaceChildren(...(t === 'Staff' ? this.staff() : this.goods(t)));
    }
    this.body.scrollTop = 0;
  }

  private card(photo: HTMLCanvasElement, name: string, cost: string, note: string, press: (e: MouseEvent) => void): HTMLElement {
    const b = btn('card', [photo, h('b', '', name), h('span', 'cost', cost)], press, 'none');
    b.addEventListener('pointerenter', () => this.say(name, note));
    b.addEventListener('focus', () => this.say(name, note));
    b.addEventListener('pointerleave', () => this.usual());
    return b;
  }

  private goods(group: string): HTMLElement[] {
    return CATALOG.filter((d) => d.group === group && !d.fixture).map((d) =>
      this.card(this.thumbs.prop(d.id), d.label, money(d.price), d.note, (e) => {
        this.game.spawnProp(d.id, e.shiftKey);
        // With something in hand there is nothing more to order.
        if (e.shiftKey && this.game.s.hands.hold) this.game.setPhase('play');
      }),
    );
  }

  private staff(): HTMLElement[] {
    return this.game.s.staff.looks.map((l) => this.card(this.thumbs.person(l.id), l.name, l.role, `On loan from ${l.role}. No return date.`, () => void this.game.spawnPerson(l.id)));
  }

  // ------------------------------------------------------------------------ room

  private room(): HTMLElement[] {
    const { game } = this;
    const { settings, clock, fx, staff, props, bleeding } = game.s;
    const creative = game.mode instanceof CreativeMode ? game.mode : null;
    const row = (title: string, note: string, ...acts: HTMLElement[]): HTMLElement => h('div', 'slot', h('div', '', h('b', '', title), h('small', '', note)), h('span'), h('div', 'acts', ...acts));
    const link = (label: string, press: () => void, snd = 'click'): HTMLButtonElement => btn('link', label, press, snd);
    const flip = (get: () => boolean, set: (on: boolean) => void, label: string): HTMLElement => {
      const b = btn('switch', '', () => {
        set(!get());
        b.setAttribute('aria-checked', String(get()));
      }, 'toggle');
      b.setAttribute('role', 'switch');
      b.setAttribute('aria-label', label);
      b.setAttribute('aria-checked', String(get()));
      return b;
    };
    const g = h('input');
    g.type = 'range';
    g.min = '0.1';
    g.max = '2';
    g.step = '0.05';
    g.setAttribute('aria-label', 'Gravity');
    const out = h('output');
    const paint = (): void => {
      const v = settings.data.gravity;
      g.value = String(v);
      g.style.setProperty('--at', `${((v - 0.1) / 1.9) * 100}%`);
      text(out, `${Math.round(v * 100)}%`);
    };
    paint();
    g.addEventListener('input', () => {
      settings.set('gravity', Number(g.value));
      paint();
    });

    const rows = [
      row('Reset room', 'Everything and everybody back where they started.', link('Reset', () => this.onReset(), 'stamp')),
      row('Mop up', 'Removes stains, scorch marks and loose pieces.', link('Mop', () => {
        fx.clear();
        bleeding.clear();
        props.wash();
        for (const c of staff.list) c.clean();
        for (const p of [...game.s.props.list]) if (p.loose && !p.held) game.s.props.remove(p);
      })),
      row('Help everybody up', 'A hand for the whole team.', link('Help', () => {
        for (const c of [...staff.list]) staff.revive(c);
      }, 'ding')),
      row('Slow motion', 'Quarter speed. Also on a key while playing.', flip(() => clock.slowmo, (on) => (clock.slowmo = on), 'Slow motion')),
      h('div', 'slot field', h('div', '', h('b', '', 'Gravity'), h('small', '', 'Low is fun. High is a statement.')), h('div', 'value', g, out)),
    ];
    if (creative) {
      rows.push(
        row('Nothing breaks', 'Objects survive anything.', flip(() => creative.unbreakable, (on) => (creative.unbreakable = on), 'Nothing breaks')),
        row('Everything at once', 'Hold the whole room still, or let it all go.', link('Freeze all', () => creative.freezeAll(true)), link('Release all', () => creative.freezeAll(false))),
        row('Empty room', 'Removes every object and person.', link('Empty', () => this.empty(), 'stamp')),
      );
      for (let i = 0; i < SLOTS; i++) rows.push(this.slot(i));
    }
    return rows;
  }

  private empty(): void {
    this.game.through(() => this.game.resetRoom({ props: false, staff: false }));
  }

  private slot(i: number): HTMLElement {
    const l = this.layouts.slots[i];
    const again = (): void => el.replaceWith(this.slot(i));
    const pic = l?.shot ? h('img') : h('span');
    if (pic instanceof HTMLImageElement) {
      pic.src = l!.shot;
      pic.alt = '';
    }
    const save = btn('link', l ? 'Save over' : 'Save here', () => {
      this.layouts.save(i, this.game);
      again();
    }, 'stamp');
    const el = h(
      'div',
      'slot layout',
      h('div', '', h('b', '', `Layout ${i + 1}`), h('small', '', l ? `${l.props.length} objects, ${l.staff.length} staff. Saved ${new Date(l.when).toLocaleDateString(undefined, { day: 'numeric', month: 'long' })}.` : 'Empty')),
      pic,
      h('div', 'acts', l ? btn('link', 'Load', () => this.onLoad(i), 'stamp') : null, save),
    );
    return el;
  }
}
