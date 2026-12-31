import type { Action, Settings } from '../core/Settings.ts';
import { keyName } from '../core/Settings.ts';

export type Child = Node | string | number | null | undefined | false;

/** `h('p', 'note big', 'Hello')`. No framework, no templates, no surprises. */
export function h<K extends keyof HTMLElementTagNameMap>(tag: K, cls = '', ...kids: Child[]): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  put(e, ...kids);
  return e;
}

export function put(e: Element, ...kids: Child[]): void {
  for (const k of kids) if (k !== null && k !== undefined && k !== false) e.append(k instanceof Node ? k : String(k));
}

/** `sound` names what the interface plays when it is pressed. */
export function btn(cls: string, label: Child | Child[], press: (e: MouseEvent) => void, sound = 'click'): HTMLButtonElement {
  const b = h('button', cls, ...(Array.isArray(label) ? label : [label]));
  b.type = 'button';
  b.dataset.snd = sound;
  b.addEventListener('click', press);
  return b;
}

const NS = 'http://www.w3.org/2000/svg';
/** Inline drawing from trusted, static markup. */
export function svg(box: string, inner: string, cls = ''): SVGSVGElement {
  const s = document.createElementNS(NS, 'svg');
  s.setAttribute('viewBox', box);
  s.setAttribute('aria-hidden', 'true');
  if (cls) s.setAttribute('class', cls);
  s.innerHTML = inner;
  return s;
}

/** Restarts a CSS animation carried by a class. */
export function replay(e: Element, cls: string): void {
  e.classList.remove(cls);
  void (e as HTMLElement).offsetWidth;
  e.classList.add(cls);
}

export function text(e: Element, value: string): void {
  if (e.textContent !== value) e.textContent = value;
}

export function toggle(e: Element, cls: string, on: boolean): void {
  if (e.classList.contains(cls) !== on) e.classList.toggle(cls, on);
}

// ------------------------------------------------------------------------- icons

const line = (d: string, w = 2): string => `<path d="${d}" fill="none" stroke="currentColor" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round"/>`;
const fill = (d: string): string => `<path d="${d}" fill="currentColor"/>`;

export const ICONS = {
  logo: line('M42.6 9.5 A21 21 0 1 0 50.5 25.8', 6) + line('M41 7 L33.5 21.5 L39 26.5 L27.5 40', 3.4),
  tick: line('M4 14 C7 17 9 20 11 24 C15 14 20 8 28 2', 3.6),
  hand: line('M8 18 V9 a2 2 0 0 1 4 0 V15 M12 14 V6.5 a2 2 0 0 1 4 0 V14 M16 14 V7.5 a2 2 0 0 1 4 0 V15 M20 15 V10.5 a2 2 0 0 1 4 0 V19 c0 6 -3 9 -8 9 c-5 0 -7 -2.5 -9 -6 L4 17.5 a2 2 0 0 1 3.4 -2 L9 18'),
  glove: line('M10 28 V21 L6 15 a2.4 2.4 0 0 1 4 -2.6 L13 16 V7.5 a2 2 0 0 1 4 0 V13 M17 13 V6 a2 2 0 0 1 4 0 V13 M21 13.5 V8 a2 2 0 0 1 4 0 V19 L22 28 Z') + line('M28 3 l1.5 3 M30 10 h2 M24.5 1 l-.5 1.5', 1.6),
  balloon: line('M16 3 c5 0 8.4 4 8.4 9 c0 5 -4.6 9.6 -8.4 9.6 c-3.800 -4.6 -8.400 -4.6 -8.400 -9.6 c0 -5 3.400 -9 8.400 -9 Z M14.500 23.800 h3 l-1.500 -2.200 Z') + line('M16 24 c-3 2.500 2.500 4 0 7', 1.6) + line('M12 9 c.6 -1.500 1.600 -2.200 2.800 -2.500', 1.6),
  rope: line('M8 11 c0 -4 16 -4 16 0 s-16 4 -16 0 M8 11 v10 c0 4 16 4 16 0 v-10 M8 16 c0 4 16 4 16 0') + line('M24 21 c3 1 4 4 5 7', 2),
  charge: line('M5 21 h22 l-2.500 5 h-17 Z M9 21 c0 -5 3 -7.500 7 -7.500 s7 2.500 7 7.500') + fill('M16 9.500 m-2.200 0 a2.200 2.200 0 1 0 4.400 0 a2.200 2.200 0 1 0 -4.400 0') + line('M16 4 V2 M21 6 l1.500 -1.500 M11 6 L9.500 4.500', 1.6),
  lmb: line('M7 12 a9 9 0 0 1 18 0 v8 a9 9 0 0 1 -18 0 Z M7 13.500 h18 M16 3.500 v10') + fill('M8 12.500 v-1 a8 7.500 0 0 1 7 -7.500 v8.500 Z'),
  rmb: line('M7 12 a9 9 0 0 1 18 0 v8 a9 9 0 0 1 -18 0 Z M7 13.500 h18 M16 3.500 v10') + fill('M24 12.500 v-1 a8 7.500 0 0 0 -7 -7.500 v8.500 Z'),
  wheel: line('M7 12 a9 9 0 0 1 18 0 v8 a9 9 0 0 1 -18 0 Z') + fill('M14.500 8 h3 v7 h-3 Z'),
  close: line('M7 7 L25 25 M25 7 L7 25', 3),
  medal: line('M11 3 L16 13 M21 3 L16 13') + '<circle cx="16" cy="21" r="8" fill="currentColor"/>',
  clock: '<circle cx="16" cy="17" r="11" fill="none" stroke="currentColor" stroke-width="2.4"/>' + line('M16 10.500 V17 l4.500 3 M13 2.500 h6', 2.4),
  snow: line('M16 3 V29 M4.700 9.500 L27.300 22.500 M27.300 9.500 L4.700 22.500 M12.500 5 L16 8 L19.500 5 M12.500 27 L16 24 L19.500 27'),
} as const;
export type IconName = keyof typeof ICONS;

export function icon(name: IconName, cls = 'icon'): SVGSVGElement {
  return svg(name === 'logo' ? '0 0 52 52' : name === 'tick' ? '0 0 32 27' : '0 0 32 32', ICONS[name], cls);
}

/** What the on-screen buttons are called, for hints on phones and tablets. */
const THUMBS: Record<string, string> = {
  primary: 'Hit',
  secondary: 'Grab',
  interact: 'Use',
  kick: 'Kick',
  jump: 'Jump',
  wheel: 'Tool',
  slowmo: 'Slow',
  reset: 'Help',
  spawnMenu: 'Objects',
  freeze: 'Freeze',
  duplicate: 'Copy',
  remove: 'Delete',
};
let thumbs = false;
export function useThumbs(on: boolean): void {
  thumbs = on;
}

/** A key cap, a little mouse for mouse buttons, or the name of a button on a touch screen. */
export function cap(settings: Settings, key: Action | 'primary' | 'secondary' | 'wheel' | string): HTMLElement {
  if (thumbs && THUMBS[key]) return h('kbd', 'thumb', THUMBS[key]);
  if (key === 'primary') return h('kbd', 'mouse', icon('lmb'));
  if (key === 'secondary') return h('kbd', 'mouse', icon('rmb'));
  if (key === 'wheel') return h('kbd', 'mouse', icon('wheel'));
  const code = (settings.data.keys as Record<string, string>)[key];
  return h('kbd', '', code ? keyName(code) : key);
}
