import { Vector3 } from 'three';
import type { Character } from '../character/Character.ts';
import { clamp, clamp01, damp, lerp, rng } from '../core/mathx.ts';
import type { Settings } from '../core/Settings.ts';
import type { Surface } from '../physics/surfaces.ts';
import type { PropDef, Spray } from '../world/kit.ts';
import { renderMuzak } from './Muzak.ts';
import { RATE, renderHall, renderRoomTone, renderSamples, type Samples } from './synth.ts';
import { lineSeconds, type Mood, Utterance, VOICES } from './Voice.ts';

type BusName = 'effects' | 'voices' | 'ambience' | 'music' | 'ui';

interface Line {
  who: Character;
  u: Utterance | null;
  gain: GainNode | null;
  pan: StereoPannerNode | null;
  wet: GainNode | null;
  t: number;
  length: number;
}

const UI = { click: ['tap', 0.7], hover: ['tick', 0.5], back: ['tick', 0.9], stamp: ['stamp', 0.9], medal: ['chime', 0.9], ding: ['ding', 0.8], deny: ['buzzer', 0.5], toggle: ['clunk', 0.35], paper: ['paper', 0.6] } as const;
export type UiSound = keyof typeof UI;

/**
 * The mixer. Plays synthesised samples in space with a shared hall reverb, runs the
 * gibberish voices, the room tone, and the radio. Silent until the first click, as
 * browsers require, and entirely optional: nothing breaks if audio is unavailable.
 */
export class Sound {
  private ctx: AudioContext | null = null;
  private readonly settings: Settings;
  private raw: Map<string, Samples[]> | null = null;
  private tone: [Samples, Samples] | null = null;
  private hall: [Samples, Samples] | null = null;
  private muzak: [Float32Array, Float32Array, number] | null = null;
  private readonly buffers = new Map<string, AudioBuffer[]>();
  private readonly bus = {} as Record<BusName, GainNode>;
  private master!: GainNode;
  private muffle!: BiquadFilterNode;
  private reverb!: GainNode;
  private noise!: AudioBuffer;
  private live = 0;
  private readonly recent = new Map<string, { t: number; g: number }>();
  private burst = 0;
  private burstTime = 0;
  private readonly lines: Line[] = [];
  private readonly ear = new Vector3();
  private readonly side = new Vector3(1, 0, 0);
  private slow = 0;
  private music: { src: AudioBufferSourceNode; out: GainNode; pan: StereoPannerNode; small: BiquadFilterNode; big: BiquadFilterNode } | null = null;
  private musicMode: 'off' | 'menu' | 'radio' = 'off';
  private readonly radioAt = new Vector3();
  private ambienceOn = false;
  private clank = 8;
  private charge: { o: OscillatorNode; g: GainNode } | null = null;
  private gas: { s: AudioBufferSourceNode; g: GainNode } | null = null;

  constructor(settings: Settings) {
    this.settings = settings;
    settings.onChange(() => this.mix());
  }

  /** Does the heavy synthesis during loading. No audio device is touched yet. */
  async load(onProgress?: (f: number) => void): Promise<void> {
    try {
      this.raw = await renderSamples((f) => onProgress?.(f * 0.8));
      this.tone = renderRoomTone();
      this.hall = renderHall();
      onProgress?.(0.9);
      this.muzak = await renderMuzak().catch(() => null);
      onProgress?.(1);
    } catch {
      this.raw = null;
    }
  }

  /** Call from a click or key press. */
  unlock(): void {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') void this.ctx.resume().catch(() => {});
      return;
    }
    if (!this.raw) return;
    try {
      this.ctx = new AudioContext({ latencyHint: 'interactive' });
      this.build(this.ctx);
      void this.ctx.resume().catch(() => {});
    } catch {
      this.ctx = null;
    }
  }

  suspend(on: boolean): void {
    if (!this.ctx) return;
    void (on ? this.ctx.suspend() : this.ctx.resume()).catch(() => {});
  }

  private build(c: AudioContext): void {
    const limit = c.createDynamicsCompressor();
    limit.threshold.value = -12;
    limit.knee.value = 9;
    limit.ratio.value = 8;
    limit.attack.value = 0.002;
    limit.release.value = 0.16;
    limit.connect(c.destination);
    this.master = c.createGain();
    this.master.connect(limit);
    this.muffle = c.createBiquadFilter();
    this.muffle.type = 'lowpass';
    this.muffle.frequency.value = 20000;
    this.muffle.Q.value = 0.4;
    this.muffle.connect(this.master);
    for (const b of ['effects', 'voices', 'ambience'] as const) {
      this.bus[b] = c.createGain();
      this.bus[b].connect(this.muffle);
    }
    for (const b of ['music', 'ui'] as const) {
      this.bus[b] = c.createGain();
      this.bus[b].connect(this.master);
    }
    const buf = (s: Samples[], rate = RATE): AudioBuffer => {
      const a = c.createBuffer(s.length, s[0]!.length, rate);
      s.forEach((d, i) => a.copyToChannel(d as Float32Array<ArrayBuffer>, i));
      return a;
    };
    const conv = c.createConvolver();
    conv.buffer = buf(this.hall!);
    this.reverb = c.createGain();
    this.reverb.gain.value = 0.55;
    this.reverb.connect(conv);
    conv.connect(this.muffle);
    for (const [k, list] of this.raw!) this.buffers.set(k, list.map((s) => buf([s])));
    const n = new Float32Array(RATE * 2);
    for (let i = 0; i < n.length; i++) n[i] = Math.random() * 2 - 1;
    this.noise = buf([n]);
    const amb = c.createBufferSource();
    amb.buffer = buf(this.tone!);
    amb.loop = true;
    amb.connect(this.bus.ambience);
    amb.start();
    if (this.muzak) {
      const src = c.createBufferSource();
      src.buffer = buf([this.muzak[0], this.muzak[1]], this.muzak[2]);
      src.loop = true;
      const small = c.createBiquadFilter();
      small.type = 'highpass';
      small.frequency.value = 20;
      const big = c.createBiquadFilter();
      big.type = 'lowpass';
      big.frequency.value = 18000;
      const pan = c.createStereoPanner();
      const out = c.createGain();
      out.gain.value = 0;
      src.connect(small).connect(big).connect(pan).connect(out).connect(this.bus.music);
      src.start();
      this.music = { src, out, pan, small, big };
    }
    // Raw copies are no longer needed.
    this.raw = null;
    this.tone = this.hall = null;
    this.muzak = null;
    this.mix();
  }

  private mix(): void {
    if (!this.ctx) return;
    const s = this.settings.data;
    const t = this.ctx.currentTime;
    const sq = (v: number): number => v * v;
    this.master.gain.setTargetAtTime(sq(s.master) * 1.25, t, 0.03);
    this.bus.effects.gain.setTargetAtTime(sq(s.effects), t, 0.03);
    this.bus.voices.gain.setTargetAtTime(sq(s.voices) * 0.9, t, 0.03);
    this.bus.ambience.gain.setTargetAtTime(this.ambienceOn ? sq(s.ambience) * 0.5 : 0, t, 0.4);
    this.bus.music.gain.setTargetAtTime(sq(s.music) * 1.5, t, 0.1);
    this.bus.ui.gain.setTargetAtTime(sq(s.interfaceSounds) * 0.8, t, 0.03);
  }

  // ------------------------------------------------------------------- playback

  private place(at: Vector3 | null): { gain: number; pan: number; d: number } {
    if (!at) return { gain: 1, pan: 0, d: 0 };
    _v.copy(at).sub(this.ear);
    const d = _v.length();
    return { gain: 1 / (1 + (d / 2.6) ** 1.35), pan: d > 0.05 ? clamp((_v.dot(this.side) / d) * 0.85 * Math.min(1, d), -0.9, 0.9) : 0, d };
  }

  play(name: string, o: { at?: Vector3 | null; gain?: number; rate?: number; jitter?: number; bus?: BusName; wet?: number; delay?: number; pan?: number } = {}): void {
    const c = this.ctx;
    if (!c || c.state !== 'running') return;
    const list = this.buffers.get(name);
    if (!list) return;
    const p = this.place(o.at ?? null);
    const g = (o.gain ?? 1) * p.gain;
    if (g < 0.006 || (this.live > 46 && g < 0.35)) return;
    const s = c.createBufferSource();
    s.buffer = rng.pick(list);
    const j = o.jitter ?? 0.08;
    s.playbackRate.value = (o.rate ?? 1) * (1 + rng.range(-j, j)) * (o.bus === 'ui' ? 1 : lerp(1, 0.42, this.slow));
    const gain = c.createGain();
    gain.gain.value = g;
    const pan = c.createStereoPanner();
    pan.pan.value = o.pan ?? p.pan;
    let head: AudioNode = s;
    if (p.d > 5) {
      // Air and distance take the edge off.
      const f = c.createBiquadFilter();
      f.type = 'lowpass';
      f.frequency.value = 16000 / (1 + (p.d - 5) * 0.35);
      s.connect(f);
      head = f;
    }
    head.connect(gain).connect(pan).connect(this.bus[o.bus ?? 'effects']);
    if (o.bus !== 'ui') {
      const wet = c.createGain();
      wet.gain.value = (o.gain ?? 1) * (o.wet ?? 0.2) * (0.5 + 0.5 * Math.min(1, p.d / 7)) * clamp01(this.settings.data.effects);
      pan.connect(wet).connect(this.reverb);
    }
    this.live++;
    s.onended = () => {
      this.live--;
      pan.disconnect();
      gain.disconnect();
    };
    s.start(c.currentTime + (o.delay ?? 0));
  }

  /** Drops near-simultaneous repeats, so a collapsing shelf is a crash and not a buzz. */
  private allow(key: string, gain: number, gap = 0.035): boolean {
    const c = this.ctx;
    if (!c) return false;
    const now = c.currentTime;
    if (now - this.burstTime > 0.06) {
      this.burstTime = now;
      this.burst = 0;
    }
    if (this.burst > 8) return false;
    const last = this.recent.get(key);
    if (last && now - last.t < gap * (1 + this.slow * 2) && gain < last.g * 1.5) return false;
    this.recent.set(key, { t: now, g: gain });
    this.burst++;
    return true;
  }

  // --------------------------------------------------------------------- impacts

  impact(surface: Surface, at: Vector3, power: number, mass: number, against: Surface, special?: PropDef['sound']): void {
    const p = clamp01(power);
    const g = p ** 0.7;
    if (special) {
      const floor = special === 'piano' ? 0.1 : special === 'squeak' ? 0.03 : 0.045;
      if (p > floor && this.allow(special, g, special === 'piano' ? 0.18 : 0.07)) {
        this.play(special, { at, gain: g * (special === 'pan' ? 0.9 : 0.75), jitter: special === 'pin' ? 0.12 : 0.05, wet: 0.3 });
        if (special !== 'pin') return;
      } else if (p <= floor) return;
    }
    const heavy = clamp((7 / Math.max(0.15, mass)) ** 0.2, 0.62, 1.55);
    let name: string;
    switch (surface) {
      case 'metal':
        name = mass < 0.8 ? 'tin' : mass > 14 ? 'drum' : 'metal';
        break;
      case 'flesh':
        name = 'body';
        break;
      case 'drywall':
        name = 'cardboard';
        break;
      case 'electronics':
        name = 'plastic';
        break;
      default:
        name = surface;
    }
    if (!this.allow(name, g)) return;
    // Something soft landing on it takes away the ring.
    const soft = against === 'flesh' || against === 'cardboard' || against === 'rubber';
    this.play(name, { at, gain: g * (soft ? 0.55 : 0.9), rate: heavy * (soft ? 0.9 : 1), jitter: 0.1, wet: 0.24 });
    if (surface === 'electronics' && p > 0.3) this.play('metal', { at, gain: g * 0.25, rate: 1.5 });
  }

  breakage(kinds: readonly Spray[], surface: Surface, at: Vector3, size: number): void {
    const g = clamp(0.45 + size * 0.4, 0.45, 1);
    const r = clamp(1.25 - size * 0.35, 0.72, 1.3);
    const seen = new Set<string>();
    const go = (n: string, gain: number, rate = r): void => {
      if (seen.has(n)) return;
      seen.add(n);
      this.play(n, { at, gain, rate, wet: 0.32 });
    };
    for (const k of kinds) {
      if (k === 'glass') go('shatter', g);
      else if (k === 'ceramic') go('crockery', g);
      else if (k === 'splinters') go('crack', g);
      else if (k === 'sparks') go('zap', 0.5 * g, 1);
      else if (k === 'plastic') go('crunch', g * 0.9);
      else if (k === 'paper') go('paper', g * 0.8);
      else if (k === 'water') go('water', g);
      else if (k === 'juice') go('splat', g * 1.2, 0.75);
      else if (k === 'soil') go('cardboard', g, 0.8);
      else if (k === 'gold') go('metal', g * 0.8, 1.3);
    }
    if (surface === 'wood') go('crack', g);
    else if (surface === 'metal' || surface === 'electronics') go('crunch', g);
    if (size > 0.9) go('wallop', 0.4, 0.8);
  }

  /** Fist, bat or floor meeting a person. */
  blow(at: Vector3, severity: number, withWhat: Surface): void {
    const s = clamp01(severity);
    if (s < 0.03) return;
    if (!this.allow(s > 0.5 ? 'wallop' : 'smack', s, 0.05)) return;
    if (s > 0.5) {
      this.play('wallop', { at, gain: 0.7 + 0.35 * s, wet: 0.3 });
      this.play('body', { at, gain: 0.5, rate: 0.85 });
    } else {
      this.play('smack', { at, gain: 0.35 + 0.8 * s, wet: 0.22 });
      if (s > 0.16) this.play('body', { at, gain: 0.35 });
    }
    if (withWhat === 'metal' && s > 0.2) this.play('metal', { at, gain: 0.12 + 0.12 * s, rate: 1.1 });
    if (withWhat === 'wood' && s > 0.2) this.play('wood', { at, gain: 0.3, rate: 1.2 });
    if (this.settings.data.splatter > 0 && s > 0.2) this.play('splat', { at, gain: 0.14 + 0.2 * s, delay: 0.02 });
  }

  /** What a deep hit sounds like underneath the thump. */
  wound(at: Vector3, severity: number, hard: number): void {
    const s = clamp01((severity - 0.35) * (0.5 + 0.5 * hard));
    if (s <= 0.03 || !this.allow('squelch', s, 0.06)) return;
    this.play('squelch', { at, gain: 0.2 + 0.7 * s, rate: 1.15 - 0.3 * s, delay: 0.015, wet: 0.16 });
    if (severity > 1 && hard > 0.4) this.play('bone', { at, gain: 0.25 + 0.4 * s, rate: 1.05, wet: 0.2 });
  }

  /** The bigger moments. */
  gore(kind: 'sever' | 'burst' | 'snap' | 'spurt' | 'step', at: Vector3, power: number): void {
    const p = clamp01(power);
    if (kind === 'sever') {
      this.play('rip', { at, gain: 0.9, wet: 0.24 });
      this.play('bone', { at, gain: 0.8, rate: 0.85, delay: 0.02 });
      this.play('squelch', { at, gain: 0.9, rate: 0.75, delay: 0.05 });
    } else if (kind === 'burst') {
      this.play('burst', { at, gain: 1, wet: 0.3 });
      this.play('bone', { at, gain: 0.9, rate: 0.7 });
      this.play('squelch', { at, gain: 0.8, rate: 0.6, delay: 0.09 });
    } else if (kind === 'snap') this.play('bone', { at, gain: 0.45 + 0.5 * p, rate: 0.95, wet: 0.24 });
    else if (kind === 'spurt') {
      if (this.allow('spurt', p, 0.2)) this.play('spurt', { at, gain: 0.12 + 0.2 * p, wet: 0.08 });
    } else if (this.allow('squelch', 0.2, 0.1)) this.play('squelch', { at, gain: 0.1 + 0.12 * p, rate: 1.7 });
  }

  body(at: Vector3, power: number, surface: Surface): void {
    const p = clamp01(power);
    if (p < 0.12 || !this.allow('body', p, 0.06)) return;
    this.play('body', { at, gain: 0.25 + 0.6 * p, wet: 0.24 });
    if (surface === 'metal' && p > 0.25) this.play('drum', { at, gain: 0.3 * p, rate: 1.2 });
    if (p < 0.4) this.play('rustle', { at, gain: 0.25 });
  }

  boom(at: Vector3, power: number, kind: 'fire' | 'foam'): void {
    if (kind === 'fire') {
      this.play('boom', { at, gain: 1.6 * lerp(0.6, 1, power), rate: lerp(1.25, 0.95, power), jitter: 0.04, wet: 0.7 });
      this.play('crunch', { at, gain: 0.6, rate: 0.7 });
    } else this.play('fizz', { at, gain: 1.1, wet: 0.5 });
  }

  zap(at: Vector3, gain: number): void {
    this.play('zap', { at, gain });
  }

  // --------------------------------------------------------------------- actions

  whoosh(power: number, heavy = 0.5): void {
    if (power < 0.3) this.play('swish', { gain: 0.24 + power * 0.3, rate: 1.1 });
    else this.play('whoosh', { gain: 0.24 + 0.32 * power, rate: lerp(1.35, 0.7, heavy) });
  }

  rustle(gain = 0.5): void {
    this.play('rustle', { gain });
  }

  footstep(surface: Surface, speed: number, left: boolean): void {
    const g = clamp(0.12 + speed * 0.045, 0.1, 0.42);
    const name = surface === 'metal' ? 'stepMetal' : surface === 'concrete' || surface === 'ceramic' ? 'stepHard' : 'stepSoft';
    this.play(name, { gain: g, pan: left ? -0.12 : 0.12, jitter: 0.09, wet: 0.16 });
  }

  staffStep(at: Vector3, urgency: number, metal: boolean): void {
    this.play(metal ? 'stepMetal' : 'stepHard', { at, gain: 0.16 + 0.3 * clamp01(urgency), rate: 1.12, wet: 0.16 });
  }

  land(surface: Surface, speed: number): void {
    const p = clamp01(speed / 9);
    this.play('body', { gain: 0.2 + 0.4 * p, rate: 1.1 });
    this.footstep(surface, 5 + p * 4, true);
    if (p > 0.5) this.play('rustle', { gain: 0.5 });
  }

  /** Rising strain while a big hit is being held back. */
  charging(level: number): void {
    const c = this.ctx;
    if (!c || c.state !== 'running') return;
    if (level <= 0) {
      if (this.charge) {
        const { o, g } = this.charge;
        g.gain.setTargetAtTime(0, c.currentTime, 0.02);
        o.stop(c.currentTime + 0.15);
        this.charge = null;
      }
      return;
    }
    if (!this.charge) {
      const o = c.createOscillator();
      o.type = 'triangle';
      const g = c.createGain();
      g.gain.value = 0;
      o.connect(g).connect(this.bus.effects);
      o.start();
      this.charge = { o, g };
    }
    this.charge.o.frequency.setTargetAtTime(70 + 95 * level, c.currentTime, 0.03);
    this.charge.g.gain.setTargetAtTime(0.05 * level, c.currentTime, 0.04);
  }

  /** Rushing gas, for as long as it is asked for every frame. */
  hiss(level: number): void {
    const c = this.ctx;
    if (!c || c.state !== 'running') return;
    if (!this.gas) {
      if (level <= 0) return;
      const s = c.createBufferSource();
      s.buffer = this.noise;
      s.loop = true;
      const f = c.createBiquadFilter();
      f.type = 'bandpass';
      f.frequency.value = 3400;
      f.Q.value = 0.6;
      const g = c.createGain();
      g.gain.value = 0;
      s.connect(f).connect(g).connect(this.bus.effects);
      s.start();
      this.gas = { s, g };
    }
    this.gas.g.gain.setTargetAtTime(level * 0.22, c.currentTime, level > 0 ? 0.02 : 0.05);
    if (level <= 0) {
      this.gas.s.stop(c.currentTime + 0.35);
      this.gas = null;
    }
  }

  ui(kind: UiSound): void {
    const [n, g] = UI[kind];
    this.play(n, { bus: 'ui', gain: g, jitter: 0.03 });
  }

  // --------------------------------------------------------------------- speech

  /** Starts a line of gibberish. Returns how long it lasts, in seconds. */
  speak(who: Character, text: string, mood: Mood): number {
    const spec = VOICES[who.look.id];
    if (!spec) return 1.4;
    for (const l of this.lines) {
      if (l.who === who) {
        l.u?.stop();
        l.length = 0;
      }
    }
    const seconds = lineSeconds(text, spec) * (mood === 'pain' ? 1.35 : 1);
    const c = this.ctx;
    let line: Line = { who, u: null, gain: null, pan: null, wet: null, t: 0, length: seconds };
    if (c && c.state === 'running' && this.settings.data.voices > 0.01) {
      const gain = c.createGain();
      gain.gain.value = 0;
      const pan = c.createStereoPanner();
      const wet = c.createGain();
      wet.gain.value = 0.22;
      gain.connect(pan).connect(this.bus.voices);
      pan.connect(wet).connect(this.reverb);
      const u = new Utterance(c, this.noise, text, spec, mood, gain);
      line = { who, u, gain, pan, wet, t: 0, length: u.end - c.currentTime };
    }
    this.lines.push(line);
    return seconds;
  }

  // ----------------------------------------------------------------------- music

  setMusic(mode: 'off' | 'menu' | 'radio', at?: Vector3): void {
    this.musicMode = mode;
    if (at) this.radioAt.copy(at);
  }

  setAmbience(on: boolean): void {
    if (on === this.ambienceOn) return;
    this.ambienceOn = on;
    this.mix();
  }

  // ---------------------------------------------------------------------- update

  update(dt: number, ear: Vector3, right: Vector3, slowness: number): void {
    this.ear.copy(ear);
    this.side.copy(right);
    this.slow = slowness;
    const c = this.ctx;
    for (let i = this.lines.length - 1; i >= 0; i--) {
      const l = this.lines[i]!;
      l.t += dt;
      const cutOff = l.who.removed || l.who.dead;
      if (l.t >= l.length || cutOff) {
        l.who.face.voice = 0;
        if (cutOff) l.u?.stop();
        this.lines.splice(i, 1);
        continue;
      }
      if (l.u && c) {
        const p = this.place(l.who.head.pos);
        l.gain!.gain.setTargetAtTime(p.gain * 0.85, c.currentTime, 0.03);
        l.pan!.pan.setTargetAtTime(p.pan, c.currentTime, 0.04);
        l.who.face.voice = l.u.openness();
      } else l.who.face.voice = clamp01(0.5 + 0.5 * Math.sin(l.t * 34)) * 0.8;
    }
    if (!c || c.state !== 'running') return;
    const t = c.currentTime;
    this.muffle.frequency.setTargetAtTime(20000 * Math.pow(0.05, slowness), t, 0.05);
    if (this.music) {
      const m = this.music;
      const radio = this.musicMode === 'radio';
      const p = radio ? this.place(this.radioAt) : { gain: 1, pan: 0 };
      const g = this.musicMode === 'off' ? 0 : radio ? 0.95 * p.gain : 0.6;
      m.out.gain.setTargetAtTime(g, t, 0.12);
      m.pan.pan.setTargetAtTime(p.pan, t, 0.05);
      m.small.frequency.setTargetAtTime(radio ? 380 : 25, t, 0.1);
      m.big.frequency.setTargetAtTime(radio ? 3600 : 15000, t, 0.1);
      m.src.playbackRate.setTargetAtTime(lerp(1, 0.45, slowness), t, 0.08);
    }
    // The building settles now and then.
    if (this.ambienceOn) {
      this.clank = damp(this.clank, this.clank, 1, dt) - dt;
      if (this.clank < 0) {
        this.clank = rng.range(9, 26);
        _p.set(rng.range(-14, 14), rng.range(4, 7), rng.range(-12, 12));
        this.play(rng.pick(['drum', 'metal', 'wood']), { at: _p, gain: 0.1 * this.settings.data.ambience, rate: rng.range(0.5, 0.8), wet: 1.4 });
      }
    }
  }
}

const _v = new Vector3();
const _p = new Vector3();
