import './ui/fonts.css';
import { boot } from './core/Boot.ts';
import { Game } from './core/Game.ts';
import { type Quality, Settings } from './core/Settings.ts';
import { UI } from './ui/UI.ts';

const canvas = document.getElementById('view') as HTMLCanvasElement;
const curtain = document.getElementById('boot')!;
const line = curtain.querySelector('p')!;
const bar = curtain.querySelector('b')!;

/** What is really going on, more or less. */
const STAGES: [number, string][] = [
  [0, 'Loading the laws of physics'],
  [0.12, 'Pouring concrete'],
  [0.24, 'Unpacking the fragile things'],
  [0.4, 'Taping up your hands'],
  [0.5, 'Waking the staff'],
  [0.72, 'Recording some crashes'],
  [0.93, 'Turning on the lights'],
];

function progress(f: number): void {
  bar.style.transform = `scaleX(${f.toFixed(3)})`;
  let label = STAGES[0]![1];
  for (const [at, s] of STAGES) if (f >= at) label = s;
  if (line.textContent !== label) line.textContent = label;
}

function stuck(message: string): void {
  curtain.classList.add('stuck');
  line.textContent = message;
}

async function start(): Promise<void> {
  if (!document.createElement('canvas').getContext('webgl2')) {
    stuck('This game needs WebGL 2, and this browser does not offer it. Try a recent Chrome, Edge, Firefox or Safari, with hardware acceleration switched on.');
    return;
  }
  const settings = new Settings();
  // Handy for testing: ?q=low forces a quality level, ?dev exposes the game to the
  // console, and ?manual does too but leaves the clock stopped.
  const query = new URLSearchParams(location.search);
  const q = query.get('q');
  if (q && ['low', 'medium', 'high', 'ultra', 'auto'].includes(q)) settings.data.quality = q as Quality;

  let game: Game | null = null;
  let ui: UI | null = null;
  const systems = await boot(canvas, settings, { say: (c, t, b) => game?.say(c, t, b) ?? 1, note: (t) => ui?.hud.note(t) }, progress);
  game = new Game(systems);
  ui = new UI(game, document.getElementById('ui')!);
  await ui.thumbs.warm();
  progress(1);
  if (query.has('manual') || query.has('dev')) Object.assign(window, { game, ui });
  if (!query.has('manual')) game.start();
  ui.open();
  curtain.classList.add('done');
  setTimeout(() => curtain.remove(), 700);
}

start().catch((e: unknown) => {
  console.error(e);
  stuck('Something broke before you could break it. Reload the page to try again.');
});
