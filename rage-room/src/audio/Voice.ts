import { clamp01, rng } from '../core/mathx.ts';

export interface VoiceSpec {
  /** Fundamental in Hz. */
  pitch: number;
  /** Vocal tract scale: below 1 is a bigger person. */
  size: number;
  /** Syllables per second. */
  rate: number;
  /** 0 = clear, 1 = croaky. */
  rasp: number;
  /** How much the melody wanders. */
  lilt: number;
  robot?: boolean;
}

export const VOICES: Record<string, VoiceSpec> = {
  gary: { pitch: 118, size: 0.94, rate: 6.4, rasp: 0.3, lilt: 0.8 },
  brenda: { pitch: 205, size: 1.12, rate: 7.4, rasp: 0.12, lilt: 1.1 },
  chad: { pitch: 104, size: 0.9, rate: 6.2, rasp: 0.2, lilt: 1.35 },
  kyle: { pitch: 158, size: 1.05, rate: 7.8, rasp: 0.1, lilt: 1.5 },
  sterling: { pitch: 92, size: 0.86, rate: 5.4, rasp: 0.42, lilt: 0.7 },
  dolores: { pitch: 176, size: 1.02, rate: 5.8, rasp: 0.62, lilt: 1 },
  dummy: { pitch: 132, size: 0.95, rate: 7, rasp: 0, lilt: 0, robot: true },
};

/** Formant centres (Hz) for an average adult, per spelled vowel. */
const VOWELS: Record<string, [number, number, number]> = {
  a: [760, 1250, 2550],
  e: [530, 1850, 2500],
  i: [330, 2250, 2950],
  o: [500, 880, 2450],
  u: [340, 950, 2300],
  y: [320, 2150, 2850],
};

interface Syllable {
  vowel: string;
  onset: 'plosive' | 'fricative' | 'nasal' | 'none';
  stress: number;
  pause: number;
}

/** Splits a written line into sung-ish syllables. It never says real words. */
export function syllables(text: string): Syllable[] {
  const out: Syllable[] = [];
  for (const word of text.toLowerCase().split(/\s+/)) {
    const m = word.match(/[^aeiouy]*[aeiouy]+/g);
    if (!m) continue;
    m.forEach((s, i) => {
      if (i === m.length - 1 && m.length > 1 && /[^aeiouy]e$/.test(s) && /e[.,!?]*$/.test(word)) return;
      const c = s.match(/^[^a-z]*([^aeiouy]*)/)?.[1] ?? '';
      const v = s.match(/[aeiouy]/)![0];
      out.push({
        vowel: v,
        onset: /[ptkbdgcqx]/.test(c) ? 'plosive' : /[sfzvhj]/.test(c) ? 'fricative' : /[mnlrw]/.test(c) ? 'nasal' : 'none',
        stress: i === 0 ? 1 : 0.72,
        pause: 0,
      });
    });
    const last = out[out.length - 1];
    if (last && /[.,!?]$/.test(word)) last.pause = /,$/.test(word) ? 0.1 : 0.2;
  }
  return out.slice(0, 26);
}

export function lineSeconds(text: string, v: VoiceSpec): number {
  let t = 0;
  for (const s of syllables(text)) t += 1 / v.rate + s.pause;
  return Math.max(0.35, t);
}

export type Mood = 'plain' | 'shout' | 'pain';

/** A line being spoken, exposing how open the mouth is right now. */
export class Utterance {
  readonly out: GainNode;
  private readonly start: number;
  private readonly marks: { t: number; d: number; open: number }[] = [];
  readonly end: number;
  private readonly ctx: BaseAudioContext;

  constructor(ctx: AudioContext, noise: AudioBuffer, text: string, v: VoiceSpec, mood: Mood, dest: AudioNode) {
    this.ctx = ctx;
    const t0 = ctx.currentTime + 0.02;
    this.start = t0;
    this.out = ctx.createGain();
    this.out.connect(dest);

    const list = syllables(text);
    if (!list.length) list.push({ vowel: 'a', onset: 'none', stress: 1, pause: 0 });
    const loud = mood === 'plain' ? 1 : mood === 'shout' ? 1.5 : 1.35;
    const lift = mood === 'plain' ? 1 : mood === 'shout' ? 1.32 : 1.5;
    const speed = v.rate * (mood === 'pain' ? 0.72 : mood === 'shout' ? 1.05 : 1);

    // Source: a buzzy glottal wave plus a little breath.
    const buzz = ctx.createOscillator();
    buzz.type = v.robot ? 'square' : 'sawtooth';
    const sub = ctx.createOscillator();
    sub.type = 'triangle';
    const rasp = ctx.createOscillator();
    rasp.type = 'sine';
    rasp.frequency.value = v.pitch * 0.5;
    const raspGain = ctx.createGain();
    raspGain.gain.value = v.pitch * 0.09 * v.rasp;
    rasp.connect(raspGain);
    raspGain.connect(buzz.frequency);
    const src = ctx.createGain();
    src.gain.value = 0;
    const g1 = ctx.createGain();
    g1.gain.value = 0.5;
    const g2 = ctx.createGain();
    g2.gain.value = 0.28;
    buzz.connect(g1).connect(src);
    sub.connect(g2).connect(src);

    const air = ctx.createBufferSource();
    air.buffer = noise;
    air.loop = true;
    air.playbackRate.value = 1;
    const airGain = ctx.createGain();
    airGain.gain.value = 0;
    air.connect(airGain);

    const mix = ctx.createGain();
    mix.gain.value = 1;
    const F: BiquadFilterNode[] = [];
    [1, 0.72, 0.32].forEach((amp, i) => {
      const f = ctx.createBiquadFilter();
      f.type = 'bandpass';
      f.Q.value = [6, 9, 10][i]!;
      const g = ctx.createGain();
      g.gain.value = amp * 2.6;
      src.connect(f);
      airGain.connect(f);
      f.connect(g).connect(mix);
      F.push(f);
    });
    // A touch of direct signal keeps the low voices warm.
    const body = ctx.createBiquadFilter();
    body.type = 'lowpass';
    body.frequency.value = 420 * v.size;
    const bodyGain = ctx.createGain();
    bodyGain.gain.value = 0.5;
    src.connect(body).connect(bodyGain).connect(mix);
    const cons = ctx.createBiquadFilter();
    cons.type = 'bandpass';
    cons.frequency.value = 3800;
    cons.Q.value = 0.8;
    const consGain = ctx.createGain();
    consGain.gain.value = 0;
    air.connect(cons).connect(consGain).connect(mix);
    mix.connect(this.out);

    let t = t0;
    const n = list.length;
    list.forEach((s, i) => {
      const d = (1 / speed) * (0.8 + rng.next() * 0.4) * (0.85 + 0.25 * s.stress);
      const f = VOWELS[s.vowel]!;
      F.forEach((flt, k) => flt.frequency.setTargetAtTime(f[k]! * v.size * (1 + rng.range(-0.03, 0.03)), t, 0.014));
      // Falling line, rising a little on stress, dropping hard on a yelp.
      const along = i / n;
      let p = v.pitch * lift * (1.12 - 0.22 * along) * (1 + (s.stress - 0.8) * 0.3 * v.lilt + rng.range(-0.07, 0.07) * v.lilt);
      if (v.robot) p = v.pitch * [1, 1, 1.12, 0.89][i % 4]!;
      buzz.frequency.setTargetAtTime(p, t, v.robot ? 0.001 : 0.018);
      sub.frequency.setTargetAtTime(p, t, v.robot ? 0.001 : 0.018);
      if (mood === 'pain' && i === 0) {
        buzz.frequency.setValueAtTime(p * 1.35, t);
        buzz.frequency.exponentialRampToValueAtTime(p * 0.72, t + d);
      }
      const on = s.onset === 'none' ? 0 : 0.028;
      if (s.onset === 'plosive' || s.onset === 'fricative') {
        const cd = s.onset === 'plosive' ? 0.014 : 0.045;
        consGain.gain.setValueAtTime(0, t);
        consGain.gain.linearRampToValueAtTime(s.onset === 'plosive' ? 0.24 : 0.12, t + 0.004);
        consGain.gain.setTargetAtTime(0, t + cd, 0.008);
      }
      const amp = loud * (0.55 + 0.45 * s.stress);
      src.gain.setTargetAtTime(s.onset === 'nasal' ? amp * 0.35 : 0, t, 0.006);
      src.gain.setTargetAtTime(amp, t + on, 0.014);
      src.gain.setTargetAtTime(amp * 0.2, t + d * 0.78, 0.018);
      airGain.gain.setTargetAtTime((0.05 + 0.12 * v.rasp) * amp, t + on, 0.02);
      this.marks.push({ t: t - t0, d, open: (s.vowel === 'a' ? 1 : s.vowel === 'o' ? 0.85 : s.vowel === 'e' ? 0.65 : 0.42) * Math.min(1.2, loud) });
      t += d;
      if (s.pause) {
        src.gain.setTargetAtTime(0, t, 0.012);
        airGain.gain.setTargetAtTime(0, t, 0.012);
        t += s.pause;
      }
    });
    src.gain.setTargetAtTime(0, t, 0.02);
    airGain.gain.setTargetAtTime(0, t, 0.02);
    this.end = t + 0.15;
    for (const o of [buzz, sub, rasp]) {
      o.start(t0);
      o.stop(this.end);
    }
    air.start(t0, rng.next());
    air.stop(this.end);
    buzz.onended = () => this.out.disconnect();
  }

  get done(): boolean {
    return this.ctx.currentTime >= this.end;
  }

  /** 0..1 mouth opening at this instant. */
  openness(): number {
    const t = this.ctx.currentTime - this.start;
    for (const m of this.marks) {
      if (t < m.t || t > m.t + m.d) continue;
      return clamp01(m.open * Math.sin((Math.PI * (t - m.t)) / m.d) ** 0.6);
    }
    return 0;
  }

  stop(): void {
    this.out.gain.setTargetAtTime(0, this.ctx.currentTime, 0.015);
  }
}
