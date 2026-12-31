import type { Game } from '../core/Game.ts';
import { h, text, toggle } from './dom.ts';

const N = 75;

/** Frame rate, where the time goes, and what is on screen. */
export class Perf {
  readonly el: HTMLElement;
  private readonly game: Game;
  private readonly fps = h('b', '', '0');
  private readonly graph = h('canvas');
  private readonly cells: HTMLElement[] = [];
  private readonly times = new Float32Array(N);
  private i = 0;
  private wait = 0;
  private sum = 0;
  private n = 0;

  constructor(game: Game) {
    this.game = game;
    this.graph.width = N * 4;
    this.graph.height = 68;
    this.el = h('div', 'perf', h('div', '', h('span', '', this.fps, ' frames a second')), this.graph);
    for (const k of ['Frame', 'Physics and AI', 'Drawing', 'Draw calls', 'Triangles', 'Moving bodies', 'Objects', 'Quality']) {
      const v = h('span');
      this.cells.push(v);
      this.el.append(h('div', '', h('span', '', k), v));
    }
  }

  update(real: number): void {
    const s = this.game.s;
    const on = s.settings.data.showPerf;
    toggle(this.el, 'on', on);
    if (!on) return;
    this.times[this.i] = real * 1000;
    this.i = (this.i + 1) % N;
    this.sum += real;
    this.n++;
    this.wait -= real;
    if (this.wait > 0) return;
    this.wait = 0.25;
    const p = this.game.perf;
    const r = s.renderer;
    text(this.fps, String(Math.round(this.n / Math.max(0.001, this.sum))));
    this.sum = this.n = 0;
    const [w, hh] = r.resolution;
    const { calls, triangles } = r.stats;
    const v = [
      `${p.frame.toFixed(1)} ms`,
      `${p.sim.toFixed(1)} ms`,
      `${p.draw.toFixed(1)} ms`,
      String(calls),
      triangles > 1e6 ? `${(triangles / 1e6).toFixed(2)} M` : `${Math.round(triangles / 1000)} k`,
      `${s.world.activeCount} of ${s.world.movers.size}`,
      `${s.props.wholeCount} + ${s.props.looseCount} pieces`,
      `${r.preset}, ${Math.round(w)} × ${Math.round(hh)}${r.backup ? `, backup ${r.backup}` : ''}`,
    ];
    v.forEach((t, i) => text(this.cells[i]!, t));
    const g = this.graph.getContext('2d')!;
    g.clearRect(0, 0, N * 4, 68);
    // One faint line at 60 fps, bars for every frame.
    for (let k = 0; k < N; k++) {
      const ms = this.times[(this.i + k) % N]!;
      g.fillStyle = ms < 18 ? '#8fc7a4' : ms < 34 ? '#e0a72c' : '#e0593a';
      const t = Math.min(68, (ms / 50) * 68);
      g.fillRect(k * 4, 68 - t, 3, t);
    }
    g.fillStyle = 'rgba(255,255,255,.5)';
    g.fillRect(0, 68 - (16.7 / 50) * 68, N * 4, 1);
  }
}
