import type { Game } from '../core/Game.ts';
import type { Action } from '../core/Settings.ts';
import { h, toggle } from './dom.ts';

/** Thumb controls for phones and tablets: move left, look right, buttons in the corner. */
export class Touch {
  readonly el: HTMLElement;
  private readonly build: HTMLElement;
  private readonly game: Game;

  constructor(game: Game) {
    this.game = game;
    const { input } = game.s;
    const nub = h('div', 'nub', h('i'));
    const pad = h('div', 'pad', nub);
    const look = h('div', 'look');

    let id = -1;
    let ox = 0;
    let oy = 0;
    pad.addEventListener('pointerdown', (e) => {
      if (id >= 0) return;
      id = e.pointerId;
      pad.setPointerCapture(id);
      const r = pad.getBoundingClientRect();
      ox = e.clientX;
      oy = e.clientY;
      nub.style.display = 'block';
      nub.style.left = `${ox - r.left}px`;
      nub.style.top = `${oy - r.top}px`;
    });
    pad.addEventListener('pointermove', (e) => {
      if (e.pointerId !== id) return;
      const R = nub.offsetWidth * 0.5 || 60;
      let x = (e.clientX - ox) / R;
      let y = (e.clientY - oy) / R;
      const l = Math.hypot(x, y);
      if (l > 1) {
        x /= l;
        y /= l;
      }
      input.stick.x = x;
      input.stick.y = -y;
      // Push all the way forward to run.
      input.setVirtual('sprint', l > 1.35 && y < -0.7);
      (nub.firstElementChild as HTMLElement).style.transform = `translate(${x * R}px,${y * R}px)`;
    });
    const drop = (e: PointerEvent): void => {
      if (e.pointerId !== id) return;
      id = -1;
      input.stick.x = input.stick.y = 0;
      input.setVirtual('sprint', false);
      nub.style.display = 'none';
      (nub.firstElementChild as HTMLElement).style.transform = '';
    };
    pad.addEventListener('pointerup', drop);
    pad.addEventListener('pointercancel', drop);

    const at = new Map<number, { x: number; y: number }>();
    look.addEventListener('pointerdown', (e) => {
      at.set(e.pointerId, { x: e.clientX, y: e.clientY });
      look.setPointerCapture(e.pointerId);
    });
    look.addEventListener('pointermove', (e) => {
      const p = at.get(e.pointerId);
      if (!p) return;
      input.addLook((e.clientX - p.x) * 2.3, (e.clientY - p.y) * 2.1);
      p.x = e.clientX;
      p.y = e.clientY;
    });
    const end = (e: PointerEvent): void => void at.delete(e.pointerId);
    look.addEventListener('pointerup', end);
    look.addEventListener('pointercancel', end);

    const key = (label: string, press: (on: boolean) => void, cls = ''): HTMLElement => {
      const b = h('button', cls, label);
      b.type = 'button';
      b.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        b.setPointerCapture(e.pointerId);
        press(true);
      });
      const off = (): void => press(false);
      b.addEventListener('pointerup', off);
      b.addEventListener('pointercancel', off);
      return b;
    };
    const act = (a: Action) => (on: boolean): void => input.setVirtual(a, on);
    let grip = false;
    const keys = h(
      'div',
      'keys',
      key('Kick', act('kick')),
      key('Use', act('interact')),
      // Grab is a toggle here: thumbs have other things to do.
      key('Grab', (on) => {
        if (!on) return;
        grip = !!game.s.hands.hold || game.s.hands.gadget ? false : !grip;
        input.setButton('secondary', grip || !!game.s.hands.gadget);
        if (!grip) setTimeout(() => input.setButton('secondary', false), 60);
      }),
      key('Jump', act('jump')),
      key('Tool', (on) => {
        if (!on) return;
        const g = game.gadgets;
        for (let k = 1; k < g.belt.length; k++) if (g.select((g.index + k) % g.belt.length)) break;
      }),
      key('Hit', (on) => input.setButton('primary', on), 'hot'),
    );
    const top = h(
      'div',
      'top',
      key('Slow', act('slowmo')),
      key('Help', act('reset')),
      key('Objects', act('spawnMenu')),
      key('Menu', (on) => on && game.setPhase('paused')),
    );
    this.build = h('div', 'top build', key('Freeze', act('freeze')), key('Copy', act('duplicate')), key('Delete', act('remove')));
    this.el = h('div', 'touch', pad, look, keys, top, this.build);
  }

  update(): void {
    toggle(this.build, 'on', this.game.mode?.id === 'creative');
    toggle(this.el, 'on', this.game.s.input.touch && this.game.phase === 'play');
  }
}
