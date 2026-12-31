import { ACTION_LABELS, type Action, DEFAULTS, keyName, type Settings, type SettingsData } from '../core/Settings.ts';
import type { RagdollTuning } from '../ragdoll/Ragdoll.ts';
import type { GameRenderer } from '../render/Renderer.ts';
import type { Input } from '../core/Input.ts';
import { btn, h } from './dom.ts';

type Tab = 'Controls' | 'Picture' | 'Effects' | 'Sound' | 'Ragdolls';

type NumKey = { [K in keyof SettingsData]: SettingsData[K] extends number ? K : never }[keyof SettingsData];
type BoolKey = { [K in keyof SettingsData]: SettingsData[K] extends boolean ? K : never }[keyof SettingsData];

const percent = (v: number): string => `${Math.round(v * 100)}%`;

/** The settings folder. Every change applies at once; there is no "Apply" button to forget. */
export class SettingsPanel {
  readonly el: HTMLElement;
  private readonly settings: Settings;
  private readonly input: Input;
  private readonly renderer: GameRenderer;
  private readonly tabs = h('div', 'tabs');
  private readonly body = h('div', 'fields');
  private tab: Tab = 'Controls';

  constructor(settings: Settings, input: Input, renderer: GameRenderer) {
    this.settings = settings;
    this.input = input;
    this.renderer = renderer;
    this.tabs.setAttribute('role', 'tablist');
    for (const t of ['Controls', 'Picture', 'Effects', 'Sound', 'Ragdolls'] as Tab[]) {
      const b = btn('', t, () => this.open(t), 'paper');
      b.setAttribute('role', 'tab');
      this.tabs.append(b);
    }
    this.el = h('div', '', this.tabs, this.body);
    this.open('Controls');
  }

  open(t: Tab): void {
    this.tab = t;
    for (const b of this.tabs.children) b.setAttribute('aria-selected', String(b.textContent === t));
    this.body.replaceChildren(...this.fields(t));
  }

  private fields(t: Tab): HTMLElement[] {
    const s = this.settings;
    if (t === 'Controls') {
      return [
        this.range('sensitivity', 'Mouse sensitivity', '', 0.1, 4, 0.05, (v) => v.toFixed(2)),
        this.switch('invertY', 'Invert up and down'),
        this.switch('toggleCrouch', 'Crouch stays on', 'Press once to crouch, again to stand.'),
        ...(Object.keys(ACTION_LABELS) as Action[]).map((a) => this.bind(a)),
        this.restore(['sensitivity', 'invertY', 'toggleCrouch', 'keys']),
      ];
    }
    if (t === 'Picture') {
      return [
        this.pick('quality', 'Quality', 'Automatic keeps the game smooth on this machine.', [
          ['auto', 'Automatic'],
          ['low', 'Low'],
          ['medium', 'Medium'],
          ['high', 'High'],
          ['ultra', 'Ultra'],
        ]),
        this.range('resolution', 'Render resolution', '', 0.5, 1.5, 0.05, percent),
        this.range('fov', 'Field of view', '', 70, 120, 1, (v) => `${v}°`),
        this.range('headBob', 'Head bob', '', 0, 1.5, 0.05, percent),
        this.range('shake', 'Camera shake', '', 0, 1.5, 0.05, percent),
        this.switch('showPerf', 'Performance panel', 'Frame rate, physics time and what is being drawn.'),
        this.restore(['quality', 'resolution', 'fov', 'headBob', 'shake', 'showPerf']),
      ];
    }
    if (t === 'Effects') {
      return [
        this.pick('gore', 'Gore', 'Full: open wounds, broken bones, lost limbs, death. Mild: wounds and bruises only. Off: a dab of paint.', [
          ['off', 'Off'],
          ['mild', 'Mild'],
          ['full', 'Full'],
        ]),
        this.range('splatter', 'Splatter amount', 'Turn it down to zero for a dry workplace.', 0, 2, 0.05, percent),
        this.pick('splatterStyle', 'Splatter style', '', [
          ['red', 'Red'],
          ['ink', 'Blue ink'],
          ['slime', 'Green slime'],
          ['gold', 'Gold paint'],
        ]),
        this.range('marks', 'Stains fade after', '', 10, 300, 5, (v) => (v >= 300 ? 'Never' : `${v} s`)),
        this.range('dust', 'Dust and debris', '', 0, 2, 0.05, percent),
        this.switch('flashes', 'Impact flashes', 'Bright flashes on heavy hits and explosions.'),
        this.switch('hitStop', 'Hit pause', 'A tiny freeze when a big blow lands.'),
        this.restore(['gore', 'splatter', 'splatterStyle', 'marks', 'dust', 'flashes', 'hitStop']),
      ];
    }
    if (t === 'Sound') {
      return [
        this.range('master', 'Everything', '', 0, 1, 0.01, percent),
        this.range('effects', 'Impacts and objects', '', 0, 1, 0.01, percent),
        this.range('voices', 'Colleagues', '', 0, 1, 0.01, percent),
        this.range('ambience', 'Room noise', '', 0, 1, 0.01, percent),
        this.range('music', 'Music', '', 0, 1, 0.01, percent),
        this.range('interfaceSounds', 'Menus', '', 0, 1, 0.01, percent),
        this.switch('subtitles', 'Speech bubbles'),
        this.restore(['master', 'effects', 'voices', 'ambience', 'music', 'interfaceSounds', 'subtitles']),
      ];
    }
    const tune = (key: keyof RagdollTuning, label: string, note: string, min: number, max: number): HTMLElement =>
      this.slider(label, note, min, max, 0.05, percent, () => s.data.tuning[key], (v) => s.setTuning(key, v));
    return [
      tune('strength', 'Muscle strength', 'How hard they can push back.', 0, 2),
      tune('balance', 'Balance', 'At zero, a strong opinion knocks them over.', 0, 2),
      tune('stiffness', 'Posture', 'Loose limbs or good ergonomics.', 0.2, 2.5),
      tune('limpness', 'Joint friction when limp', 'Wet noodle to stuffed toy.', 0, 3),
      tune('mass', 'Body weight', '', 0.4, 2.5),
      tune('bounce', 'Bounciness', '', 0, 4),
      tune('recovery', 'Recovery speed', 'How soon they get back up.', 0.25, 3),
      this.range('gravity', 'Gravity', '', 0.1, 2, 0.05, percent),
      this.range('force', 'Your strength', 'Punches, throws and blasts.', 0.25, 3, 0.05, percent),
      this.restore(['tuning', 'gravity', 'force']),
    ];
  }

  // -------------------------------------------------------------------- widgets

  private row(label: string, note: string, value: HTMLElement[]): HTMLElement {
    return h('div', 'field', h('div', '', label, note ? h('small', '', note) : null), h('div', 'value', ...value));
  }

  private slider(label: string, note: string, min: number, max: number, step: number, show: (v: number) => string, get: () => number, set: (v: number) => void): HTMLElement {
    const i = h('input');
    i.type = 'range';
    i.min = String(min);
    i.max = String(max);
    i.step = String(step);
    i.setAttribute('aria-label', label);
    const out = h('output');
    const paint = (v: number): void => {
      i.style.setProperty('--at', `${((v - min) / (max - min)) * 100}%`);
      out.textContent = show(v);
    };
    i.value = String(get());
    paint(get());
    i.addEventListener('input', () => {
      const v = Number(i.value);
      paint(v);
      set(v);
    });
    return this.row(label, note, [i, out]);
  }

  private range(key: NumKey, label: string, note: string, min: number, max: number, step: number, show: (v: number) => string): HTMLElement {
    return this.slider(label, note, min, max, step, show, () => this.settings.data[key], (v) => this.settings.set(key, v));
  }

  private switch(key: BoolKey, label: string, note = ''): HTMLElement {
    const b = btn('switch', '', () => {
      this.settings.set(key, !this.settings.data[key]);
      b.setAttribute('aria-checked', String(this.settings.data[key]));
    }, 'toggle');
    b.setAttribute('role', 'switch');
    b.setAttribute('aria-label', label);
    b.setAttribute('aria-checked', String(this.settings.data[key]));
    return this.row(label, note, [b]);
  }

  private pick<K extends 'quality' | 'splatterStyle' | 'gore'>(key: K, label: string, note: string, options: [SettingsData[K], string][]): HTMLElement {
    const seg = h('div', 'seg');
    seg.setAttribute('role', 'radiogroup');
    seg.setAttribute('aria-label', label);
    const paint = (): void => {
      options.forEach(([v], i) => seg.children[i]!.setAttribute('aria-checked', String(v === this.settings.data[key])));
    };
    for (const [v, name] of options) {
      const b = btn('', name, () => {
        this.settings.set(key, v);
        paint();
      }, 'toggle');
      b.setAttribute('role', 'radio');
      seg.append(b);
    }
    paint();
    return this.row(label, key === 'quality' && this.settings.data.quality === 'auto' ? `${note} Currently ${this.renderer.preset}.` : note, [seg]);
  }

  private bind(a: Action): HTMLElement {
    const b = btn('bind', keyName(this.settings.data.keys[a]), () => {
      b.textContent = 'Press a key';
      b.classList.add('wait');
      this.input.onAnyKey = (code) => {
        b.classList.remove('wait');
        if (code !== 'Escape') this.settings.bind(a, code);
        this.open(this.tab);
      };
    }, 'toggle');
    return this.row(ACTION_LABELS[a], '', [b]);
  }

  private restore(keys: (keyof SettingsData)[]): HTMLElement {
    const b = btn('link', 'Put these back to normal', () => {
      this.settings.restoreDefaults(keys);
      this.open(this.tab);
    }, 'paper');
    b.disabled = keys.every((k) => JSON.stringify(this.settings.data[k]) === JSON.stringify(DEFAULTS[k]));
    return h('div', 'foot', b);
  }
}
