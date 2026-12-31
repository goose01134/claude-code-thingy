import type { GoreLevel } from '../character/Injury.ts';
import { DEFAULT_TUNING, type RagdollTuning } from '../ragdoll/Ragdoll.ts';

export type Quality = 'auto' | 'low' | 'medium' | 'high' | 'ultra';
export type SplatterStyle = 'red' | 'ink' | 'slime' | 'gold';

export type Action =
  | 'forward'
  | 'back'
  | 'left'
  | 'right'
  | 'jump'
  | 'sprint'
  | 'crouch'
  | 'interact'
  | 'reset'
  | 'kick'
  | 'spawnMenu'
  | 'slowmo'
  | 'resetRoom'
  | 'freeze'
  | 'duplicate'
  | 'remove';

export const DEFAULT_KEYS: Record<Action, string> = {
  forward: 'KeyW',
  back: 'KeyS',
  left: 'KeyA',
  right: 'KeyD',
  jump: 'Space',
  sprint: 'ShiftLeft',
  crouch: 'ControlLeft',
  interact: 'KeyE',
  reset: 'KeyR',
  kick: 'KeyF',
  spawnMenu: 'Tab',
  slowmo: 'KeyQ',
  resetRoom: 'KeyT',
  freeze: 'KeyG',
  duplicate: 'KeyC',
  remove: 'KeyX',
};

export const ACTION_LABELS: Record<Action, string> = {
  forward: 'Move forward',
  back: 'Move back',
  left: 'Move left',
  right: 'Move right',
  jump: 'Jump',
  sprint: 'Sprint',
  crouch: 'Crouch',
  interact: 'Interact / pick up',
  reset: 'Reset ragdoll',
  kick: 'Kick',
  spawnMenu: 'Object menu',
  slowmo: 'Slow motion',
  resetRoom: 'Reset room',
  freeze: 'Freeze object (Creative)',
  duplicate: 'Copy object (Creative)',
  remove: 'Clear up a gadget, or delete (Creative)',
};

export interface SettingsData {
  // Controls
  sensitivity: number;
  invertY: boolean;
  toggleCrouch: boolean;
  keys: Record<Action, string>;
  // Camera
  fov: number;
  headBob: number;
  shake: number;
  // Graphics
  quality: Quality;
  resolution: number;
  showPerf: boolean;
  // Effects
  /** Off: a dab of paint. Mild: wounds and bruises. Full: everything, including coming apart. */
  gore: GoreLevel;
  splatter: number;
  splatterStyle: SplatterStyle;
  marks: number;
  dust: number;
  flashes: boolean;
  hitStop: boolean;
  // Sound
  master: number;
  effects: number;
  voices: number;
  ambience: number;
  music: number;
  interfaceSounds: number;
  subtitles: boolean;
  // Physics
  tuning: RagdollTuning;
  gravity: number;
  force: number;
}

export const DEFAULTS: SettingsData = {
  sensitivity: 1,
  invertY: false,
  toggleCrouch: false,
  keys: { ...DEFAULT_KEYS },
  fov: 96,
  headBob: 1,
  shake: 1,
  quality: 'auto',
  resolution: 1,
  showPerf: false,
  gore: 'full',
  splatter: 1,
  splatterStyle: 'red',
  marks: 90,
  dust: 1,
  flashes: true,
  hitStop: true,
  master: 0.8,
  effects: 1,
  voices: 0.9,
  ambience: 0.7,
  music: 0.45,
  interfaceSounds: 0.7,
  subtitles: true,
  tuning: { ...DEFAULT_TUNING },
  gravity: 1,
  force: 1,
};

const KEY = 'rage-room.settings.v1';

/** Storage can be blocked (private windows, sandboxed frames); the game must not care. */
export const store = {
  get<T>(key: string): T | null {
    try {
      const v = localStorage.getItem(key);
      return v ? (JSON.parse(v) as T) : null;
    } catch {
      return null;
    }
  },
  set(key: string, value: unknown): void {
    try {
      localStorage.setItem(key, JSON.stringify(value));
    } catch {
      /* session-only settings */
    }
  },
};

type Listener = (s: SettingsData) => void;

/** Player preferences: one typed object, persisted, with change notifications. */
export class Settings {
  readonly data: SettingsData;
  private readonly listeners = new Set<Listener>();
  private saveTimer = 0;

  constructor() {
    const saved = store.get<Partial<SettingsData>>(KEY) ?? {};
    this.data = { ...structuredClone(DEFAULTS) };
    // Take only known keys with the right type, so an old save can never break the game.
    for (const k of Object.keys(DEFAULTS) as (keyof SettingsData)[]) {
      const v = saved[k];
      if (v === undefined || typeof v !== typeof DEFAULTS[k]) continue;
      if (k === 'keys') Object.assign(this.data.keys, v);
      else if (k === 'tuning') Object.assign(this.data.tuning, v);
      else (this.data as unknown as Record<string, unknown>)[k] = v;
    }
  }

  set<K extends keyof SettingsData>(key: K, value: SettingsData[K]): void {
    this.data[key] = value;
    this.changed();
  }

  setTuning(key: keyof RagdollTuning, value: number): void {
    this.data.tuning[key] = value;
    this.changed();
  }

  bind(action: Action, code: string): void {
    // One key, one job: whatever held this key gets the old one back.
    const keys = this.data.keys;
    const old = keys[action];
    for (const a of Object.keys(keys) as Action[]) if (keys[a] === code) keys[a] = old;
    keys[action] = code;
    this.changed();
  }

  restoreDefaults(group: (keyof SettingsData)[]): void {
    for (const k of group) {
      if (k === 'tuning') Object.assign(this.data.tuning, DEFAULTS.tuning);
      else if (k === 'keys') Object.assign(this.data.keys, DEFAULT_KEYS);
      else (this.data as unknown as Record<string, unknown>)[k] = structuredClone(DEFAULTS[k]);
    }
    this.changed();
  }

  changed(): void {
    for (const l of this.listeners) l(this.data);
    clearTimeout(this.saveTimer);
    this.saveTimer = setTimeout(() => store.set(KEY, this.data), 250) as unknown as number;
  }

  onChange(l: Listener, now = true): () => void {
    this.listeners.add(l);
    if (now) l(this.data);
    return () => this.listeners.delete(l);
  }
}

const NAMES: Record<string, string> = {
  Space: 'Space',
  ShiftLeft: 'Shift',
  ShiftRight: 'Right Shift',
  ControlLeft: 'Ctrl',
  ControlRight: 'Right Ctrl',
  AltLeft: 'Alt',
  AltRight: 'Right Alt',
  Tab: 'Tab',
  Enter: 'Enter',
  Backquote: '`',
  ArrowUp: 'Up',
  ArrowDown: 'Down',
  ArrowLeft: 'Left',
  ArrowRight: 'Right',
  Minus: '-',
  Equal: '=',
  BracketLeft: '[',
  BracketRight: ']',
  Semicolon: ';',
  Quote: "'",
  Comma: ',',
  Period: '.',
  Slash: '/',
  Backslash: '\\',
};

/** Human-readable name of a physical key. */
export function keyName(code: string): string {
  if (NAMES[code]) return NAMES[code]!;
  if (code.startsWith('Key')) return code.slice(3);
  if (code.startsWith('Digit')) return code.slice(5);
  if (code.startsWith('Numpad')) return 'Num ' + code.slice(6);
  return code;
}
