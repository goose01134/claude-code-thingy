import { Quaternion, Vector3 } from 'three';
import type { Game, Phase } from '../core/Game.ts';
import { rng } from '../core/mathx.ts';
import { type ChallengeDef, ChallengeMode, type Result } from '../modes/Challenge.ts';
import { CreativeMode } from '../modes/Creative.ts';
import { Layouts } from '../modes/Layouts.ts';
import { Ledger } from '../modes/Ledger.ts';
import { Records } from '../modes/Records.ts';
import { Chalk } from '../world/Chalk.ts';
import type { Prop } from '../world/Props.ts';
import { type BoardActions, Boards, type ModeId } from './Boards.ts';
import { Catalog } from './Catalog.ts';
import { btn, h, replay, useThumbs } from './dom.ts';
import { Hud } from './Hud.ts';
import { Perf } from './Perf.ts';
import { SettingsPanel } from './SettingsPanel.ts';
import { TaskCard } from './TaskCard.ts';
import { Thumbs } from './Thumbs.ts';
import { Touch } from './Touch.ts';
import './ui.css';

type UiSound = Parameters<Game['s']['sound']['ui']>[0];

/** Things that get thrown at Gary while nobody is playing. */
const WELCOME = ['basketball', 'melon', 'foam', 'chicken', 'yoga', 'cone', 'reams', 'tyre', 'keyboard', 'gnome', 'stool', 'bin'];

/** Connects the paperwork to the game: which form is up, what the buttons do, and when. */
export class UI implements BoardActions {
  readonly game: Game;
  readonly ledger: Ledger;
  readonly hud: Hud;
  readonly records = new Records();
  readonly layouts = new Layouts();
  readonly thumbs: Thumbs;
  private readonly root: HTMLElement;
  private readonly boards: Boards;
  private readonly chalk: Chalk;
  private readonly task = new TaskCard();
  private readonly perf: Perf;
  private readonly touch: Touch;
  private readonly catalog: Catalog;
  private board: HTMLElement | null = null;
  private mode: ModeId = 'sandbox';
  private readonly timers: { left: number; fn: () => void }[] = [];
  private welcome = 5;
  private readonly guests: Prop[] = [];
  private incident = '';
  private started = false;

  constructor(game: Game, root: HTMLElement) {
    this.game = game;
    this.root = root;
    const { s } = game;
    useThumbs(s.input.touch);
    this.ledger = new Ledger(s.bus, s.world, s.staff);
    this.hud = new Hud(game, this.ledger);
    this.thumbs = new Thumbs(s);
    this.chalk = new Chalk(s.renderer.scene);
    this.perf = new Perf(game);
    this.touch = new Touch(game);
    this.catalog = new Catalog(game, this.thumbs, this.layouts);
    this.catalog.onReset = () => this.resetRoom();
    this.catalog.onLoad = (i) => {
      game.setPhase('play');
      game.through(() => this.layouts.load(i, game));
    };
    this.boards = new Boards(this, s.settings, this.records, this.ledger);
    this.hud.el.append(this.task.el);
    this.hud.corner.append(this.perf.el);
    root.append(this.touch.el, this.hud.el);
    this.hud.el.classList.toggle('touching', s.input.touch);

    game.onPhase = (p, was) => this.phase(p, was);
    game.onFrame = (dt, real) => this.frame(dt, real);
    game.onStep = (dt) => this.ledger.step(dt);
    game.onMenuStep = (dt) => this.attract(dt);
    game.onNote = (t) => this.hud.note(t);
    this.listen();
  }

  get onTouch(): boolean {
    return this.game.s.input.touch;
  }

  // ---------------------------------------------------------------------- wiring

  private listen(): void {
    const { sound, input, settings } = this.game.s;
    // Browsers only allow sound after a click or a key.
    const wake = (): void => {
      sound.unlock();
      if (this.game.phase === 'menu') this.score();
    };
    window.addEventListener('pointerdown', wake, { capture: true });
    window.addEventListener('keydown', wake, { capture: true });

    this.root.addEventListener('click', (e) => {
      const b = (e.target as Element).closest<HTMLElement>('button[data-snd]');
      const k = b?.dataset.snd;
      if (k && k !== 'none') sound.ui(k as UiSound);
    });
    let over: Element | null = null;
    this.root.addEventListener('pointerover', (e) => {
      const b = (e.target as Element).closest('button');
      if (b && b !== over && e.pointerType === 'mouse') sound.ui('hover');
      over = b;
    });
    this.game.s.renderer.gl.domElement.addEventListener('pointerdown', () => {
      if (this.game.phase === 'browse') this.game.setPhase('play');
    });
    window.addEventListener('keydown', (e) => {
      if (e.repeat || input.onAnyKey) return;
      const { phase } = this.game;
      if (phase === 'browse' && e.code === settings.data.keys.spawnMenu) {
        e.preventDefault();
        this.game.setPhase('play');
      } else if (phase === 'menu' && e.code === 'Enter' && document.activeElement === document.body) this.play(this.boards.chosen);
    });
    input.onDragLook = () => this.hud.note('This page cannot hold the mouse. Hold a button and drag to look around.');
    this.game.s.bus.on('hit', (e) => e.byPlayer && this.happened());
    this.game.s.bus.on('break', (e) => e.byPlayer && this.happened());
  }

  /** The board on the wall was so close to a record. */
  private happened(): void {
    if (this.incident === '0' || !this.ledger.active) return;
    this.incident = '0';
    this.game.s.room.setIncident('0000');
    this.game.s.sound.play('clunk', { at: BOARD, gain: 0.8, rate: 1.2, wet: 0.5 });
  }

  private sayDays(): void {
    this.incident = '9';
    this.game.s.room.setIncident('0001');
  }

  /** Runs something later, on game frames rather than wall time. */
  private after(seconds: number, fn: () => void): void {
    this.timers.push({ left: seconds, fn });
  }

  // ---------------------------------------------------------------------- boards

  /** Puts a form on the clipboard, or takes the clipboard away. */
  private show(paper: HTMLElement | null, wide = false): void {
    const old = this.board;
    if (!paper) {
      if (!old) return;
      this.board = null;
      old.classList.add('left');
      old.inert = true;
      setTimeout(() => old.remove(), 420);
      return;
    }
    if (old) {
      old.classList.toggle('wide', wide);
      old.replaceChildren(paper);
      replay(paper, 'turn');
      return;
    }
    this.board = h('div', wide ? 'board wide' : 'board', paper);
    this.root.append(this.board);
  }

  private shut(): void {
    this.show(null);
    this.catalog.el.remove();
  }

  // ---------------------------------------------------------------------- phases

  /** First appearance, once everything is loaded. */
  open(): void {
    this.show(this.boards.title());
    this.score();
  }

  private score(): void {
    const { sound } = this.game.s;
    sound.setMusic(this.game.phase === 'menu' ? 'menu' : 'off');
  }

  private phase(p: Phase, was: Phase): void {
    if (p !== 'paused' && p !== 'report') this.shut();
    if (p === 'play') {
      if (was === 'menu') this.score();
      this.game.s.uses.scan(true);
    } else if (p === 'browse') {
      this.hud.step('menu');
      this.root.append(this.catalog.show());
      this.game.s.sound.ui('paper');
    } else if (p === 'paused') {
      this.catalog.el.remove();
      this.show(this.pausePaper());
    } else if (p === 'menu') {
      this.show(this.boards.title());
      this.score();
    }
  }

  private pausePaper(): HTMLElement {
    const m = this.game.mode;
    return this.boards.pause(this.mode, m instanceof ChallengeMode ? m.def : null);
  }

  // --------------------------------------------------------------------- actions

  play(mode: ModeId): void {
    if (mode === 'challenge') return this.challenges();
    const { game } = this;
    const again = game.phase !== 'menu';
    const begin = (): void => {
      if (again) game.resetRoom();
      this.enter(mode);
    };
    if (again) game.through(begin);
    else begin();
    game.setPhase('play');
    if (!again) this.after(2.2, () => game.greet());
  }

  private enter(mode: ModeId): void {
    const { game, ledger } = this;
    game.mode?.dispose?.();
    for (const p of this.guests.splice(0)) if (!p.removed && !p.held) game.s.props.remove(p);
    this.mode = mode;
    this.task.show(null);
    game.mode = mode === 'creative' ? new CreativeMode(game) : { id: 'sandbox' };
    game.placePlayer();
    ledger.reset();
    ledger.active = true;
    this.sayDays();
    this.hud.begin(mode === 'sandbox');
    if (mode === 'creative') this.after(1.6, () => this.hud.keys());
    this.started = true;
  }

  challenge(def: ChallengeDef): void {
    const { game } = this;
    const { sound } = game.s;
    game.mode?.dispose?.();
    this.timers.length = 0;
    const m = new ChallengeMode(game, this.ledger, this.chalk, def);
    this.mode = 'challenge';
    game.mode = m;
    m.onCount = (n) => {
      this.hud.shout(n ? String(n) : 'Go');
      sound.ui(n ? 'toggle' : 'ding');
    };
    m.onOver = (r) => this.over(m, r);
    game.setPhase('play');
    game.through(() => {
      m.prepare();
      this.guests.length = 0;
      this.sayDays();
      this.hud.begin(false);
      this.task.show(m);
      this.started = true;
    });
  }

  private over(m: ChallengeMode, r: Result): void {
    const worth = Number.isFinite(r.score) && (r.def.less || r.score > 0);
    const best = worth && this.records.submit(r.def.id, r.score, r.medal, !!r.def.less);
    this.hud.shout(r.medal === 3 ? 'Outstanding' : r.medal ? 'Well done' : 'Time');
    this.game.s.sound.ui(r.medal ? 'ding' : 'deny');
    this.after(1.6, () => {
      if (this.game.mode !== m) return;
      this.game.setPhase('report');
      this.task.show(null);
      this.show(this.boards.result(r, best));
      this.game.s.sound.ui(r.medal ? 'medal' : 'paper');
    });
  }

  challenges(): void {
    this.show(this.boards.list(this.game.phase === 'menu' ? 'title' : 'pause'), true);
  }

  title(): void {
    this.show(this.boards.title());
  }

  resume(): void {
    if (this.game.phase === 'paused') this.game.setPhase('play');
    else this.leave();
  }

  objects(): void {
    this.game.setPhase('browse');
  }

  resetRoom(): void {
    this.game.setPhase('play');
    this.game.through(() => this.game.resetRoom());
  }

  settings(): void {
    const { s } = this.game;
    const panel = new SettingsPanel(s.settings, s.input, s.renderer);
    this.show(h('div', 'paper', btn('back', '\u2190 Back', () => this.goBack(), 'back'), h('h2', '', 'Settings'), panel.el), true);
  }

  howTo(): void {
    this.show(this.boards.howTo(() => this.goBack()), true);
  }

  private goBack(): void {
    if (this.game.phase === 'paused') this.show(this.pausePaper());
    else this.show(this.boards.title());
  }

  end(): void {
    if (this.ledger.total === 0) return this.leave();
    this.ledger.active = false;
    this.game.setPhase('report');
    this.show(this.boards.report());
    this.after(0.78, () => this.game.s.sound.ui('stamp'));
  }

  /** Back to the title screen. */
  leave(): void {
    const { game } = this;
    this.show(null);
    this.timers.length = 0;
    game.through(() => {
      game.mode?.dispose?.();
      game.mode = null;
      this.ledger.active = false;
      this.task.show(null);
      game.setPhase('menu');
      game.resetRoom();
      game.placePlayer();
      game.gadgets.select(0);
      game.skipIntro();
      this.welcome = 6;
    });
  }

  fullscreen(): void {
    const d = document;
    if (d.fullscreenElement) void d.exitFullscreen().catch(() => {});
    else void d.documentElement.requestFullscreen({ navigationUI: 'hide' }).catch(() => this.hud.note('This browser does not allow full screen here.'));
  }

  // ------------------------------------------------------------------------ frame

  private frame(dt: number, real: number): void {
    for (let i = this.timers.length - 1; i >= 0; i--) {
      const t = this.timers[i]!;
      t.left -= real;
      if (t.left > 0) continue;
      this.timers.splice(i, 1);
      t.fn();
    }
    this.hud.update(dt, real);
    this.task.update(this.game);
    this.touch.update();
    this.perf.update(real);
    if (this.game.phase === 'browse') this.catalog.update();
  }

  // ---------------------------------------------------------------- title screen

  /** Something flies in from the left of the picture every now and then. */
  private attract(dt: number): void {
    const { props, staff, world } = this.game.s;
    const gary = staff.list[0];
    this.welcome -= dt;
    if (!gary || this.welcome > 0) return;
    if (gary.brain.state !== 'stand') {
      this.welcome = 1;
      return;
    }
    const home = gary.doll.com;
    if (Math.hypot(home.x - gary.spawn.x, home.z - gary.spawn.z) > 1.1) {
      staff.revive(gary);
      gary.reset();
      this.game.s.fx.poof(_v.copy(gary.doll.com), 0.8);
      this.welcome = 3;
      return;
    }
    gary.clean();
    while (this.guests.length > 5) {
      const old = this.guests.shift()!;
      if (!old.removed) props.remove(old);
    }
    const id = rng.pick(WELCOME);
    const from = new Vector3(rng.range(2.2, 4.4), rng.range(1, 1.9), rng.range(4.6, 5.4));
    if (rng.chance(0.4)) from.set(rng.range(-3.6, -2.4), rng.range(1, 2), rng.range(3.6, 4.6));
    const aim = _v.copy(rng.chance(0.55) ? gary.head.pos : gary.chest.pos).sub(from);
    const speed = rng.range(9.5, 13.5);
    const t = aim.length() / speed;
    aim.divideScalar(t);
    aim.y += 0.5 * -world.gravity.y * t;
    const p = props.spawn(id, from, _q.random().clone(), { velocity: aim.clone() });
    p.lastTouch = world.time;
    p.body.angularImpulse(_v.set(rng.range(-1, 1), rng.range(-1, 1), rng.range(-1, 1)).multiplyScalar(p.body.mass * 0.05));
    this.guests.push(p);
    this.game.s.sound.play('swish', { at: from, gain: 0.5 });
    this.welcome = rng.range(8, 12);
  }

  /** Whether any session has begun, for tests. */
  get running(): boolean {
    return this.started;
  }
}

const _v = new Vector3();
const _q = new Quaternion();
const BOARD = new Vector3(-1, 4.4, -4.4);
