import './ui/fonts.css';
import { boot } from './core/Boot.ts';
import { Game } from './core/Game.ts';
import { Settings } from './core/Settings.ts';

const canvas = document.getElementById('view') as HTMLCanvasElement;
const settings = new Settings();
let game: Game | null = null;
const q = new URLSearchParams(location.search);
if (q.has('q')) settings.data.quality = q.get('q') as never;
const systems = await boot(canvas, settings, { say: (c, t, b) => game?.say(c, t, b) ?? 1, note: (t) => console.log('note', t) }, (f) => console.log('boot', f.toFixed(2)));
game = new Game(systems);
Object.assign(window, { game });
if (!q.has('manual')) game.start();
document.title = 'ready';
