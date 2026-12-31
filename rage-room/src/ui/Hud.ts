import { type PerspectiveCamera, Vector3 } from 'three';
import type { Character } from '../character/Character.ts';
import type { Game } from '../core/Game.ts';
import { clamp, clamp01, damp } from '../core/mathx.ts';
import { store } from '../core/Settings.ts';
import { type Entry, type Ledger, money } from '../modes/Ledger.ts';
import { cap, h, icon, type IconName, replay, svg, text, toggle } from './dom.ts';

const BELT: { icon: IconName; label: string }[] = [
  { icon: 'hand', label: 'Hands' },
  { icon: 'glove', label: 'Force glove' },
  { icon: 'balloon', label: 'Balloons' },
  { icon: 'rope', label: 'Rope' },
  { icon: 'charge', label: 'Charges' },
];

const PRICES = 16;
const BUBBLES = 5;
const DONE_KEY = 'rage-room.first-day.v1';

interface Row {
  el: HTMLElement;
  amount: HTMLElement;
  label: HTMLElement;
  age: number;
  e: Entry;
}

/** Everything drawn over the game while playing. Only touches the page when something changed. */
export class Hud {
  readonly el: HTMLElement;
  private readonly game: Game;
  private readonly ledger: Ledger;

  private readonly cross: SVGSVGElement;
  private readonly charge: SVGCircleElement;
  private readonly hitMark: SVGGElement;
  private readonly focus = h('div', 'focus');
  private focusKey = '';
  private readonly belt = h('div', 'belt');
  private readonly slots: HTMLElement[] = [];
  private beltTime = 0;
  private readonly bill = h('div', 'bill');
  private readonly sum = h('b', '', '$0');
  private readonly list = h('ul');
  private readonly rows: Row[] = [];
  private shown = 0;
  private quiet = 99;
  private readonly chain = h('div', 'chain');
  private readonly notes = h('div', 'notes');
  private readonly bubbles: HTMLElement[] = [];
  private readonly captions = h('div', 'captions');
  private captionKey = '';
  private readonly prices: { el: HTMLElement; label: HTMLElement; at: Vector3; left: number; key: string }[] = [];
  private readonly slow = h('div', 'slow', 'Slow motion');
  private readonly clickMe = h('div', 'click-me', 'Click to take control');
  private readonly sticky = h('div', 'sticky');
  private readonly steps: { id: string; el: HTMLElement; done: boolean }[] = [];
  private stickyOn = false;
  readonly count = h('div', 'count');
  private readonly strip = h('div', 'strip');
  /** Bottom right corner: how the tool in hand works, then the performance panel. */
  readonly corner = h('div', 'corner');
  private readonly tool = h('div', 'tool');
  private toolKey = '';
  private toolTime = 0;

  constructor(game: Game, ledger: Ledger) {
    this.game = game;
    this.ledger = ledger;
    this.cross = svg(
      '0 0 54 54',
      `<circle class="ring" cx="27" cy="27" r="13"/><circle class="charge" cx="27" cy="27" r="20"/>
       <circle class="dot" cx="27" cy="27" r="2.7"/>
       <g class="hit"><path d="M14 14 l7 7 M40 14 l-7 7 M14 40 l7 -7 M40 40 l-7 -7" fill="none"/></g>`,
      'cross',
    );
    this.charge = this.cross.querySelector('.charge')!;
    this.hitMark = this.cross.querySelector('.hit')!;
    for (let i = 0; i < BELT.length; i++) {
      const d = h('div', '', icon(BELT[i]!.icon), h('span', '', BELT[i]!.label));
      d.dataset.key = String(i + 1);
      this.slots.push(d);
      this.belt.append(d);
    }
    this.corner.append(this.tool);
    this.bill.append(h('div', 'sum', h('span', '', 'Damages'), this.sum), this.list);
    for (let i = 0; i < BUBBLES; i++) {
      const b = h('div', 'bubble');
      b.style.visibility = 'hidden';
      this.bubbles.push(b);
    }
    for (let i = 0; i < PRICES; i++) {
      const label = h('span');
      const el = h('div', 'price', label);
      this.prices.push({ el, label, at: new Vector3(), left: 0, key: '' });
    }
    this.el = h(
      'div',
      'hud',
      ...this.prices.map((p) => p.el),
      ...this.bubbles,
      this.cross,
      this.focus,
      this.belt,
      this.bill,
      this.chain,
      this.captions,
      this.notes,
      this.slow,
      this.sticky,
      this.count,
      this.strip,
      this.corner,
      this.clickMe,
    );

    ledger.onEntry = (e) => this.entry(e);
    ledger.onChain = (n, name, bonus) => {
      this.chain.replaceChildren(h('b', '', name), h('span', '', `${n} in a row, ${money(bonus)} bonus`));
      replay(this.chain, 'on');
      game.s.sound.ui('ding');
    };
    game.gadgets.onChange = (i) => {
      this.beltTime = 2.4;
      this.slots.forEach((s, k) => toggle(s, 'on', k === i));
      if (i > 0) this.step('gadget');
    };
    const { bus } = game.s;
    bus.on('hit', (e) => {
      if (!e.byPlayer || e.severity < 0.1) return;
      this.mark(false);
      if (e.source === 'player') this.step('punch');
    });
    bus.on('knockout', (e) => e.byPlayer && this.mark(true));
    bus.on('grab', () => this.step('grab'));
    bus.on('throw', () => this.step('throw'));
    bus.on('machine', () => this.step('button'));
    this.buildSticky();
  }

  // ------------------------------------------------------------------- moments

  private mark(ko: boolean): void {
    if (this.game.phase !== 'play') return;
    if (ko) this.hitMark.classList.add('ko');
    else if (!this.hitMark.classList.contains('go1')) this.hitMark.classList.remove('ko');
    this.hitMark.classList.remove('go1');
    void this.hitMark.getBBox();
    this.hitMark.classList.add('go1');
  }

  note(message: string): void {
    const p = h('p', '', message);
    this.notes.append(p);
    while (this.notes.children.length > 3) this.notes.firstChild!.remove();
    p.addEventListener('animationend', () => p.remove());
  }

  /** Reminder of the building keys, for a while. */
  keys(): void {
    const s = this.game.s.settings;
    const row = (a: Parameters<typeof cap>[1], label: string): HTMLElement => h('span', '', cap(s, a), label);
    this.strip.replaceChildren(row('freeze', 'Freeze'), row('duplicate', 'Copy'), row('remove', 'Delete'), row('spawnMenu', 'Object menu'));
  }

  /** Big short word in the middle: countdowns and verdicts. */
  shout(message: string): void {
    text(this.count, message);
    replay(this.count, 'pop');
  }

  private entry(e: Entry): void {
    this.quiet = 0;
    let row = this.rows.find((r) => r.e === e);
    if (!row) {
      const label = h('span');
      const amount = h('b');
      row = { el: h('li', e.kind, label, amount), label, amount, age: 0, e };
      this.rows.unshift(row);
      this.list.prepend(row.el);
      while (this.rows.length > 5) this.rows.pop()!.el.remove();
    }
    row.age = 0;
    row.el.classList.remove('old');
    text(row.label, e.count > 1 && e.kind === 'thing' ? `${e.count} × ${e.text}` : e.text);
    text(row.amount, money(e.amount));
    this.price(e);
  }

  /** A price tag floats up from whatever just got expensive. */
  private price(e: Entry): void {
    let p = this.prices.find((x) => x.left > 0.75 && x.key === e.key);
    const fresh = !p;
    if (!p) {
      p = this.prices.reduce((a, b) => (b.left < a.left ? b : a));
      p.key = e.key;
      p.left = 1.05;
      p.at.copy(e.at);
    }
    text(p.label, money(e.amount));
    toggle(p.el, 'big', e.amount >= 300);
    if (fresh) replay(p.el, 'on');
  }

  // ------------------------------------------------------------------ checklist

  private buildSticky(): void {
    const s = this.game.s.settings;
    const done = new Set(store.get<string[]>(DONE_KEY) ?? []);
    const add = (id: string, ...kids: Parameters<typeof h>[2][]): void => {
      const li = h('li', done.has(id) ? 'done' : '', h('i', '', icon('tick')), h('span', '', ...kids));
      this.steps.push({ id, el: li, done: done.has(id) });
    };
    add('punch', 'Punch someone ', cap(s, 'primary'));
    add('grab', 'Pick something up ', cap(s, 'secondary'));
    add('throw', 'Throw it ', cap(s, 'primary'));
    add('button', 'Press a big red button ', cap(s, 'interact'));
    if (this.game.s.input.touch) add('gadget', 'Try a gadget ', cap(s, 'wheel'));
    else add('gadget', 'Try a gadget ', h('kbd', '', '1'), ' to ', h('kbd', '', '5'));
    add('menu', 'Order more things ', cap(s, 'spawnMenu'));
    this.sticky.append(h('b', '', 'First day checklist'), h('ul', '', ...this.steps.map((x) => x.el)));
    this.stickyOn = this.steps.some((x) => !x.done);
    this.sticky.style.display = 'none';
  }

  step(id: string): void {
    if (!this.stickyOn || !this.ledger.active || this.sticky.style.display === 'none') return;
    const s = this.steps.find((x) => x.id === id);
    if (!s || s.done) return;
    s.done = true;
    s.el.classList.add('done');
    this.game.s.sound.ui('paper');
    store.set(DONE_KEY, this.steps.filter((x) => x.done).map((x) => x.id));
    if (this.steps.every((x) => x.done)) {
      this.stickyOn = false;
      setTimeout(() => this.sticky.classList.add('gone'), 1300);
      setTimeout(() => (this.sticky.style.display = 'none'), 2200);
    }
  }

  // ---------------------------------------------------------------------- setup

  /** Fresh session: clean receipt, checklist if there is anything left to learn. */
  begin(checklist: boolean): void {
    for (const r of this.rows.splice(0)) r.el.remove();
    for (const p of this.prices) {
      p.left = 0;
      p.el.classList.remove('on');
    }
    this.shown = 0;
    this.quiet = 99;
    text(this.sum, '$0');
    this.notes.replaceChildren();
    this.strip.replaceChildren();
    this.count.classList.remove('pop');
    this.sticky.style.display = checklist && this.stickyOn ? '' : 'none';
    const allowed = this.game.gadgets.allowed;
    this.slots.forEach((s, i) => {
      const g = this.game.gadgets.belt[i];
      toggle(s, 'off', !!g && !!allowed && !allowed.has(g.id));
      toggle(s, 'on', i === this.game.gadgets.index);
    });
  }

  // ---------------------------------------------------------------------- frame

  update(dt: number, real: number): void {
    const g = this.game;
    const phase = g.phase;
    const live = phase === 'play' || phase === 'browse';
    toggle(this.el, 'on', phase !== 'report');
    toggle(this.el, 'dim', phase !== 'play');
    this.talk(g.s.renderer.camera);
    this.floating(g.s.renderer.camera, dt);
    if (phase === 'menu') {
      toggle(this.bill, 'on', false);
      this.sticky.style.visibility = 'hidden';
      toggle(this.slow, 'on', false);
      toggle(this.clickMe, 'on', false);
      return;
    }
    this.sticky.style.visibility = '';
    if (phase === 'play') this.reticle();
    const { input, clock } = g.s;
    toggle(this.clickMe, 'on', phase === 'play' && !input.locked && !input.dragLook && !input.touch);
    toggle(this.slow, 'on', clock.slowmo && live);

    this.toolHint(real);
    this.beltTime -= real;
    toggle(this.belt, 'on', this.beltTime > 0);

    // Receipt: rolls out when it has news, tucks itself away when it does not.
    this.quiet += real;
    const total = this.ledger.total;
    toggle(this.bill, 'on', this.quiet < 7 || (phase === 'paused' && total > 0));
    if (this.shown !== total) {
      this.shown = Math.abs(total - this.shown) < 3 ? total : damp(this.shown, total, 11, real);
      text(this.sum, money(this.shown));
    }
    for (const r of this.rows) {
      r.age += real;
      if (r.age > 3.5) toggle(r.el, 'old', true);
    }
  }

  private toolHint(real: number): void {
    const { hands, settings } = this.game.s;
    const g = hands.hold ? null : hands.gadget;
    const key = g ? `${g.id}|${g.sweep ?? ''}` : '';
    this.toolTime -= real;
    if (key !== this.toolKey) {
      this.toolKey = key;
      this.toolTime = 7;
      if (g) {
        const row = (k: Parameters<typeof cap>[1], label: string): HTMLElement => h('span', '', label, cap(settings, k));
        this.tool.replaceChildren(h('b', '', g.label), row('primary', g.primary), row('secondary', g.secondary), ...(g.sweep ? [row('remove', g.sweep)] : []));
      }
    }
    toggle(this.tool, 'on', !!g);
    toggle(this.tool, 'faint', this.toolTime < 0);
  }

  private reticle(): void {
    const hands = this.game.s.hands;
    const f = hands.focus;
    const aim = f.kind === 'prop' || f.kind === 'person' || f.kind === 'switch';
    toggle(this.cross as unknown as Element, 'aim', aim && !hands.hold);
    toggle(this.cross as unknown as Element, 'use', f.kind === 'switch');
    const c = hands.charge;
    this.charge.style.strokeDashoffset = c > 0.03 ? String(126 * (1 - clamp01(c))) : '126';
    toggle(this.charge, 'full', c > 0.97);

    // Name and prompts of whatever the crosshair is on.
    const d = hands.describe();
    const gadget = hands.gadget;
    const status = gadget && !hands.hold ? (gadget.status ?? '') : '';
    const key = `${d.title}|${d.note}|${status}|${d.prompts.map((p) => p.key + p.text).join('|')}`;
    if (key === this.focusKey) return;
    this.focusKey = key;
    const s = this.game.s.settings;
    this.focus.replaceChildren();
    if (d.title) this.focus.append(h('b', '', d.title));
    if (d.note) this.focus.append(h('i', '', d.note));
    if (status) this.focus.append(h('i', '', status));
    if (d.prompts.length) this.focus.append(h('div', 'prompts', ...d.prompts.map((p) => h('span', '', cap(s, p.key), p.text))));
  }

  /** World position to screen, or null when behind the camera. */
  private project(at: Vector3, cam: PerspectiveCamera): { x: number; y: number; d: number } | null {
    _v.copy(at).applyMatrix4(cam.matrixWorldInverse);
    const d = -_v.z;
    if (d < 0.1) return null;
    _v.applyMatrix4(cam.projectionMatrix);
    return { x: (_v.x * 0.5 + 0.5) * innerWidth, y: (0.5 - _v.y * 0.5) * innerHeight, d };
  }

  private floating(cam: PerspectiveCamera, dt: number): void {
    for (const p of this.prices) {
      if (p.left <= 0) continue;
      p.left -= dt;
      const at = p.left > 0 ? this.project(p.at, cam) : null;
      if (!at) {
        p.left = 0;
        p.el.classList.remove('on');
        continue;
      }
      const s = clamp(3.4 / at.d, 0.5, 1.15);
      p.el.style.transform = `translate3d(${at.x.toFixed(1)}px,${at.y.toFixed(1)}px,0) scale(${s.toFixed(2)})`;
    }
  }

  private talk(cam: PerspectiveCamera): void {
    const lines = this.game.s.settings.data.subtitles ? this.game.lines : [];
    const off: { who: Character; text: string }[] = [];
    let used = 0;
    for (const l of lines) {
      l.who.headPosition(_h);
      _h.y += 0.3;
      const at = this.project(_h, cam);
      const inside = at && at.x > 40 && at.x < innerWidth - 40 && at.y > 24 && at.y < innerHeight - 30 && at.d < 16;
      if (!inside) {
        off.push(l);
        continue;
      }
      if (used >= BUBBLES) continue;
      const b = this.bubbles[used++]!;
      text(b, l.text);
      const pain = l.bark === 'hurtBad' || l.bark === 'hurt' || l.bark === 'thrown' || l.bark === 'blast';
      toggle(b, 'pain', pain);
      toggle(b, 'shout', l.bark === 'scared' || l.bark === 'fall' || pain);
      const grow = Math.min(1, l.age / 0.12);
      const pop = grow < 1 ? 0.5 + 0.5 * grow : 1 + 0.08 * Math.max(0, 1 - (l.age - 0.12) / 0.1);
      const s = clamp(3.6 / at.d, 0.62, 1.12) * pop;
      const wobble = pain ? Math.sin(l.age * 40) * 3 * Math.max(0, 1 - l.age * 2.2) : 0;
      const x = clamp(at.x, 110, innerWidth - 110);
      const y = Math.max(at.y, 70);
      b.style.visibility = 'visible';
      b.style.opacity = String(clamp01(l.left / 0.18));
      b.style.transform = `translate3d(${x.toFixed(1)}px,${y.toFixed(1)}px,0) translate(-50%,-100%) translateY(-.6em) rotate(${wobble.toFixed(2)}deg) scale(${s.toFixed(3)})`;
    }
    for (let i = used; i < BUBBLES; i++) if (this.bubbles[i]!.style.visibility !== 'hidden') this.bubbles[i]!.style.visibility = 'hidden';
    // People out of view are captioned at the edge instead.
    const show = this.game.phase === 'play' ? off.slice(-3) : [];
    const key = show.map((l) => l.who.name + l.text).join('|');
    if (key === this.captionKey) return;
    this.captionKey = key;
    this.captions.replaceChildren(...show.map((l) => h('p', '', h('b', '', l.who.name), l.text)));
  }
}

const _v = new Vector3();
const _h = new Vector3();
