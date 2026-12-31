import { Rng } from '../core/mathx.ts';

/**
 * Offline sound design. Every sample in the game is computed here from decaying
 * resonances and shaped noise, once, while loading. No audio files.
 */
export const RATE = 44100;
const TAU = Math.PI * 2;

export type Samples = Float32Array;

const make = (seconds: number): Samples => new Float32Array(Math.ceil(seconds * RATE));

/** One ringing resonance: a decaying sine computed by recurrence. */
function ring(out: Samples, freq: number, amp: number, decay: number, start = 0): void {
  if (freq > RATE * 0.45) return;
  const w = (TAU * freq) / RATE;
  const r = Math.exp(-1 / (decay * RATE));
  const k = 2 * r * Math.cos(w);
  const r2 = r * r;
  let y1 = 0;
  let y2 = -Math.sin(w) * amp;
  const s = Math.floor(start * RATE);
  const n = Math.min(out.length, s + Math.ceil(decay * 7 * RATE));
  for (let i = s; i < n; i++) {
    const y = k * y1 - r2 * y2;
    out[i] = out[i]! + y;
    y2 = y1;
    y1 = y;
  }
}

/** Filtered noise burst. `lo`/`hi` are the band edges in Hz; attack and decay in seconds. */
function hiss(out: Samples, r: Rng, o: { amp: number; lo: number; hi: number; attack?: number; decay: number; start?: number; hold?: number; hi2?: number }): void {
  const s = Math.floor((o.start ?? 0) * RATE);
  const att = Math.max(1, (o.attack ?? 0.0005) * RATE);
  const hold = (o.hold ?? 0) * RATE;
  const n = Math.min(out.length, s + Math.ceil(att + hold + o.decay * 7 * RATE));
  const kh = 1 - Math.exp((-TAU * o.lo) / RATE);
  let l1 = 0;
  let l2 = 0;
  let h1 = 0;
  let h2 = 0;
  for (let i = s; i < n; i++) {
    const t = i - s;
    const hi = o.hi2 ? o.hi * Math.pow(o.hi2 / o.hi, Math.min(1, t / (n - s))) : o.hi;
    const kl = 1 - Math.exp((-TAU * hi) / RATE);
    const x = r.next() * 2 - 1;
    l1 += kl * (x - l1);
    l2 += kl * (l1 - l2);
    h1 += kh * (l2 - h1);
    h2 += kh * (l2 - h1 - h2);
    const e = t < att ? t / att : t < att + hold ? 1 : Math.exp(-(t - att - hold) / (o.decay * RATE));
    out[i] = out[i]! + (l2 - h1 - h2) * e * o.amp;
  }
}

/** Sine whose pitch falls: the body of every thump. */
function thump(out: Samples, from: number, to: number, amp: number, drop: number, decay: number, start = 0, attack = 0.002): void {
  const s = Math.floor(start * RATE);
  const n = Math.min(out.length, s + Math.ceil(decay * 7 * RATE));
  let ph = 0;
  for (let i = s; i < n; i++) {
    const t = (i - s) / RATE;
    const f = to + (from - to) * Math.exp(-t / drop);
    ph += (TAU * f) / RATE;
    out[i] = out[i]! + Math.sin(ph) * amp * Math.min(1, t / attack) * Math.exp(-t / decay);
  }
}

function drive(out: Samples, amount: number): void {
  const n = Math.tanh(amount);
  for (let i = 0; i < out.length; i++) out[i] = Math.tanh(out[i]! * amount) / n;
}

function finish(out: Samples, peak = 0.9): Samples {
  let m = 0;
  for (let i = 0; i < out.length; i++) m = Math.max(m, Math.abs(out[i]!));
  const g = m > 0 ? peak / m : 1;
  const fade = Math.min(out.length, 600);
  for (let i = 0; i < out.length; i++) {
    const left = out.length - i;
    out[i] = out[i]! * g * (left < fade ? left / fade : 1);
  }
  return out;
}

type Make = (r: Rng) => Samples;

const cluster = (out: Samples, r: Rng, n: number, spread: number, lo: number, hi: number, amp: number, dlo: number, dhi: number): void => {
  for (let i = 0; i < n; i++) {
    const t = spread * r.next() ** 1.9;
    const f = lo * Math.pow(hi / lo, r.next());
    const a = amp * r.range(0.25, 1) * Math.exp(-t * 3.4);
    ring(out, f, a, r.range(dlo, dhi), t);
    ring(out, f * r.range(1.45, 1.9), a * 0.5, r.range(dlo, dhi) * 0.6, t);
  }
};

const SPEC: Record<string, { n: number; make: Make }> = {
  // ------------------------------------------------------------------- impacts
  metal: {
    n: 4,
    make: (r) => {
      const o = make(0.9);
      const f = r.range(410, 640);
      [1, 1.83, 2.61, 3.72, 5.03, 6.61, 8.2].forEach((m, i) => ring(o, f * m * r.range(0.97, 1.03), 1 / (1 + i * 0.55), 0.24 / (1 + i * 0.42)));
      hiss(o, r, { amp: 1.6, lo: 900, hi: 9000, decay: 0.006 });
      thump(o, 220, 130, 0.5, 0.02, 0.04);
      return finish(o);
    },
  },
  drum: {
    n: 3,
    make: (r) => {
      const o = make(1.5);
      const f = r.range(82, 104);
      [1, 1.59, 2.14, 2.65, 3.5, 4.1, 5.2, 7.1].forEach((m, i) => ring(o, f * m * r.range(0.98, 1.02), 1 / (1 + i * 0.4), 0.46 / (1 + i * 0.35)));
      hiss(o, r, { amp: 1.3, lo: 250, hi: 4200, decay: 0.012 });
      return finish(o);
    },
  },
  tin: {
    n: 3,
    make: (r) => {
      const o = make(0.35);
      const f = r.range(1350, 1900);
      [1, 1.52, 2.28, 3.1, 4.3].forEach((m, i) => ring(o, f * m * r.range(0.96, 1.04), 1 / (1 + i * 0.4), 0.05 / (1 + i * 0.25)));
      hiss(o, r, { amp: 1.4, lo: 1800, hi: 11000, decay: 0.008 });
      return finish(o);
    },
  },
  wood: {
    n: 4,
    make: (r) => {
      const o = make(0.4);
      const f = r.range(165, 235);
      [1, 2.4, 3.9, 5.6, 8.1].forEach((m, i) => ring(o, f * m * r.range(0.94, 1.06), 1 / (1 + i * 0.7), 0.055 / (1 + i * 0.3)));
      hiss(o, r, { amp: 1.4, lo: 180, hi: 2600, decay: 0.012 });
      thump(o, 160, 90, 0.7, 0.02, 0.05);
      return finish(o);
    },
  },
  crack: {
    n: 3,
    make: (r) => {
      const o = make(0.7);
      for (let i = 0; i < 9; i++) {
        const t = 0.16 * r.next() ** 1.6;
        hiss(o, r, { amp: r.range(0.7, 2), lo: 500, hi: r.range(2600, 7000), decay: r.range(0.004, 0.014), start: t });
        ring(o, r.range(260, 1150), r.range(0.2, 0.6), r.range(0.015, 0.05), t);
      }
      thump(o, 190, 80, 1.1, 0.03, 0.07);
      return finish(o);
    },
  },
  glass: {
    n: 4,
    make: (r) => {
      const o = make(0.7);
      const f = r.range(1900, 3100);
      [1, 1.61, 2.32, 3.14, 4.2].forEach((m, i) => ring(o, f * m * r.range(0.97, 1.03), 1 / (1 + i * 0.5), 0.13 / (1 + i * 0.35)));
      hiss(o, r, { amp: 0.7, lo: 3000, hi: 12000, decay: 0.004 });
      return finish(o, 0.7);
    },
  },
  shatter: {
    n: 4,
    make: (r) => {
      const o = make(1.5);
      hiss(o, r, { amp: 2.2, lo: 1500, hi: 12000, decay: 0.05 });
      hiss(o, r, { amp: 0.7, lo: 3000, hi: 14000, decay: 0.24, attack: 0.02 });
      cluster(o, r, 54, 0.9, 1700, 8800, 0.6, 0.02, 0.13);
      thump(o, 320, 140, 0.5, 0.01, 0.03);
      return finish(o);
    },
  },
  ceramic: {
    n: 3,
    make: (r) => {
      const o = make(0.4);
      const f = r.range(850, 1450);
      [1, 1.72, 2.55, 3.4, 4.9].forEach((m, i) => ring(o, f * m * r.range(0.96, 1.04), 1 / (1 + i * 0.4), 0.06 / (1 + i * 0.25)));
      hiss(o, r, { amp: 1, lo: 1200, hi: 9000, decay: 0.006 });
      return finish(o, 0.8);
    },
  },
  crockery: {
    n: 3,
    make: (r) => {
      const o = make(1.1);
      hiss(o, r, { amp: 1.9, lo: 700, hi: 8000, decay: 0.03 });
      cluster(o, r, 30, 0.6, 750, 4600, 0.85, 0.012, 0.06);
      thump(o, 260, 110, 0.6, 0.015, 0.04);
      return finish(o);
    },
  },
  concrete: {
    n: 4,
    make: (r) => {
      const o = make(0.45);
      thump(o, r.range(120, 160), 62, 1.2, 0.022, 0.055);
      hiss(o, r, { amp: 1.4, lo: 90, hi: 1500, decay: 0.018 });
      for (let i = 0; i < 6; i++) hiss(o, r, { amp: r.range(0.05, 0.25), lo: 800, hi: 5000, decay: 0.006, start: r.range(0.02, 0.2) });
      return finish(o);
    },
  },
  plastic: {
    n: 4,
    make: (r) => {
      const o = make(0.25);
      const f = r.range(420, 720);
      [1, 1.66, 2.5, 3.7].forEach((m, i) => ring(o, f * m * r.range(0.95, 1.05), 1 / (1 + i * 0.5), 0.028 / (1 + i * 0.2)));
      hiss(o, r, { amp: 1.3, lo: 500, hi: 5500, decay: 0.008 });
      return finish(o, 0.8);
    },
  },
  crunch: {
    n: 3,
    make: (r) => {
      const o = make(0.8);
      for (let i = 0; i < 24; i++) {
        const t = 0.34 * r.next() ** 1.7;
        hiss(o, r, { amp: r.range(0.4, 1.6) * Math.exp(-t * 4), lo: 600, hi: r.range(2500, 8000), decay: r.range(0.003, 0.012), start: t });
        ring(o, r.range(350, 2400), r.range(0.1, 0.4) * Math.exp(-t * 4), r.range(0.008, 0.03), t);
      }
      thump(o, 180, 85, 1, 0.02, 0.05);
      return finish(o);
    },
  },
  cardboard: {
    n: 4,
    make: (r) => {
      const o = make(0.3);
      hiss(o, r, { amp: 2, lo: 110, hi: r.range(700, 1100), decay: 0.032, attack: 0.002 });
      thump(o, r.range(130, 180), 80, 0.8, 0.02, 0.05);
      return finish(o, 0.75);
    },
  },
  rubber: {
    n: 3,
    make: (r) => {
      const o = make(0.35);
      thump(o, r.range(190, 260), r.range(95, 120), 1.2, 0.03, 0.065);
      ring(o, r.range(330, 430), 0.25, 0.04);
      hiss(o, r, { amp: 0.5, lo: 200, hi: 1800, decay: 0.01 });
      return finish(o, 0.8);
    },
  },
  // --------------------------------------------------------------------- people
  body: {
    n: 5,
    make: (r) => {
      const o = make(0.4);
      thump(o, r.range(120, 165), r.range(48, 62), 1.4, 0.025, 0.075);
      hiss(o, r, { amp: 1.5, lo: 60, hi: r.range(420, 800), decay: 0.035, attack: 0.002 });
      hiss(o, r, { amp: 0.25, lo: 1200, hi: 5000, decay: 0.04, attack: 0.006, start: 0.01 });
      return finish(o);
    },
  },
  smack: {
    n: 5,
    make: (r) => {
      const o = make(0.35);
      hiss(o, r, { amp: 2.4, lo: 700, hi: r.range(3000, 4600), decay: 0.011 });
      hiss(o, r, { amp: 1.2, lo: 180, hi: 1200, decay: 0.03 });
      thump(o, r.range(180, 230), r.range(62, 80), 1.5, 0.018, 0.06);
      drive(o, 1.7);
      return finish(o);
    },
  },
  wallop: {
    n: 4,
    make: (r) => {
      const o = make(0.7);
      hiss(o, r, { amp: 2.6, lo: 500, hi: r.range(3500, 5200), decay: 0.014 });
      hiss(o, r, { amp: 1.6, lo: 120, hi: 900, decay: 0.05 });
      thump(o, r.range(170, 210), r.range(42, 52), 2.2, 0.03, 0.13);
      for (let i = 0; i < 5; i++) hiss(o, r, { amp: r.range(0.3, 0.8), lo: 900, hi: 4200, decay: 0.006, start: r.range(0.012, 0.06) });
      drive(o, 2.2);
      return finish(o);
    },
  },
  splat: {
    n: 4,
    make: (r) => {
      const o = make(0.4);
      hiss(o, r, { amp: 1.3, lo: 300, hi: 2600, hi2: 700, decay: 0.045, attack: 0.004 });
      for (let i = 0; i < 9; i++) ring(o, r.range(320, 1250), r.range(0.06, 0.22), r.range(0.006, 0.02), r.range(0.01, 0.2));
      return finish(o, 0.6);
    },
  },
  /** Something wet being pushed out of the way: bubbles of falling pitch over a soft bed. */
  squelch: {
    n: 5,
    make: (r) => {
      const o = make(0.5);
      hiss(o, r, { amp: 1, lo: 140, hi: r.range(900, 1500), hi2: 320, decay: 0.05, attack: 0.012 });
      let t = 0.004;
      for (let i = 0; i < 15 && t < 0.3; i++) {
        const f = r.range(240, 900);
        thump(o, f * r.range(1.3, 2.1), f, r.range(0.12, 0.5) * Math.exp(-t * 5), 0.008, r.range(0.006, 0.02), t, 0.0015);
        t += r.range(0.004, 0.034);
      }
      hiss(o, r, { amp: 0.4, lo: 1500, hi: 5200, decay: 0.018, attack: 0.008, start: 0.03 });
      drive(o, 1.5);
      return finish(o, 0.8);
    },
  },
  /** Green wood, more or less: a few dry cracks close together. */
  bone: {
    n: 4,
    make: (r) => {
      const o = make(0.35);
      let t = 0;
      const n = r.int(2, 5);
      for (let i = 0; i < n; i++) {
        const a = i === 0 ? 1 : r.range(0.25, 0.8);
        hiss(o, r, { amp: 3.2 * a, lo: 900, hi: r.range(5200, 9000), decay: 0.0035, start: t });
        ring(o, r.range(620, 1150), 0.6 * a, 0.007, t);
        ring(o, r.range(1700, 2700), 0.5 * a, 0.004, t);
        t += r.range(0.006, 0.03);
      }
      thump(o, 260, 110, 0.7, 0.01, 0.03);
      drive(o, 1.8);
      return finish(o, 0.85);
    },
  },
  /** Cloth and everything under it. */
  rip: {
    n: 3,
    make: (r) => {
      const o = make(0.5);
      for (let i = 0; i < 34; i++) {
        const t = (i / 34) * 0.2 + r.range(0, 0.008);
        hiss(o, r, { amp: r.range(0.3, 1.1) * (1 - i / 48), lo: 500, hi: r.range(2200, 6000), decay: 0.0045, start: t });
      }
      hiss(o, r, { amp: 1.2, lo: 90, hi: 700, decay: 0.07, attack: 0.02 });
      return finish(o, 0.8);
    },
  },
  burst: {
    n: 3,
    make: (r) => {
      const o = make(0.9);
      thump(o, 210, 46, 2.2, 0.03, 0.11);
      hiss(o, r, { amp: 2.4, lo: 200, hi: 4200, hi2: 500, decay: 0.05 });
      for (let i = 0; i < 26; i++) {
        const t = 0.05 + r.next() ** 1.6 * 0.6;
        const f = r.range(260, 1100);
        thump(o, f * 1.7, f, r.range(0.08, 0.34) * Math.exp(-t * 3), 0.007, r.range(0.006, 0.016), t, 0.001);
      }
      drive(o, 2);
      return finish(o);
    },
  },
  spurt: {
    n: 4,
    make: (r) => {
      const o = make(0.4);
      hiss(o, r, { amp: 1, lo: 700, hi: 3600, hi2: 1300, decay: 0.07, attack: 0.03 });
      for (let i = 0; i < 7; i++) ring(o, r.range(500, 1500), r.range(0.03, 0.1), r.range(0.005, 0.012), r.range(0.02, 0.24));
      return finish(o, 0.45);
    },
  },
  // -------------------------------------------------------------------- objects
  pan: {
    n: 3,
    make: (r) => {
      const o = make(2.4);
      const f = r.range(395, 440);
      [1, 2.36, 4.12, 6.05, 8.6].forEach((m, i) => {
        ring(o, f * m, 1 / (1 + i * 0.6), 0.72 / (1 + i * 0.5));
        ring(o, f * m * 1.006, 0.6 / (1 + i * 0.6), 0.66 / (1 + i * 0.5));
      });
      hiss(o, r, { amp: 1.2, lo: 800, hi: 8000, decay: 0.005 });
      return finish(o);
    },
  },
  piano: {
    n: 3,
    make: (r) => {
      const o = make(3.2);
      const notes = [36, 41, 43, 48, 49, 54, 55, 58, 61, 66, 67, 72].filter(() => r.chance(0.6));
      for (const n of notes) {
        const f = 440 * Math.pow(2, (n - 69) / 12) * r.range(0.99, 1.012);
        const a = r.range(0.4, 1);
        const t = r.range(0, 0.05);
        for (let h = 1; h <= 7; h++) ring(o, f * h * (1 + 0.0004 * h * h), (a / h) * (h === 1 ? 0.8 : 1), (1.5 / (1 + h * 0.5)) * (50 / n), t);
      }
      hiss(o, r, { amp: 1.2, lo: 90, hi: 900, decay: 0.03 });
      return finish(o);
    },
  },
  guitar: {
    n: 2,
    make: (r) => {
      const o = make(2.2);
      [40, 45, 50, 56, 59, 65].forEach((n, i) => {
        const f = 440 * Math.pow(2, (n - 69) / 12) * r.range(0.985, 1.02);
        // Plucked string: noise circulating in a tuned, damped loop.
        const len = Math.round(RATE / f);
        const loop = new Float32Array(len);
        for (let k = 0; k < len; k++) loop[k] = r.next() * 2 - 1;
        const s = Math.floor(i * 0.011 * RATE);
        let p = 0;
        for (let k = s; k < o.length; k++) {
          const q = (p + 1) % len;
          const y = loop[p]!;
          loop[p] = (loop[p]! + loop[q]!) * 0.4975;
          o[k] = o[k]! + y * 0.6;
          p = q;
        }
      });
      hiss(o, r, { amp: 1.6, lo: 120, hi: 1800, decay: 0.02 });
      thump(o, 180, 100, 1.2, 0.02, 0.08);
      return finish(o);
    },
  },
  pin: {
    n: 4,
    make: (r) => {
      const o = make(0.3);
      const f = r.range(880, 1180);
      [1, 2.1, 3.05, 4.4].forEach((m, i) => ring(o, f * m, 1 / (1 + i * 0.5), 0.045 / (1 + i * 0.3)));
      hiss(o, r, { amp: 1.2, lo: 700, hi: 6000, decay: 0.006 });
      thump(o, 260, 150, 0.6, 0.012, 0.03);
      return finish(o);
    },
  },
  squeak: {
    n: 4,
    make: (r) => {
      const o = make(0.5);
      const len = r.range(0.24, 0.42);
      const top = r.range(980, 1350);
      let ph = 0;
      const n = len * RATE;
      for (let i = 0; i < n; i++) {
        const t = i / n;
        const f = (620 + (top - 620) * Math.sin(Math.PI * Math.min(1, t * 1.25)) ** 0.7) * (1 + 0.02 * Math.sin(t * 90));
        ph += (TAU * f) / RATE;
        const e = Math.min(1, t * 24) * Math.min(1, (1 - t) * 9);
        o[i] = Math.tanh(2.4 * (Math.sin(ph) + 0.5 * Math.sin(2 * ph + 0.4) + 0.28 * Math.sin(3 * ph))) * e + (r.next() - 0.5) * 0.18 * e;
      }
      return finish(o, 0.7);
    },
  },
  paper: {
    n: 3,
    make: (r) => {
      const o = make(0.9);
      for (let i = 0; i < 16; i++) hiss(o, r, { amp: r.range(0.3, 1), lo: 1600, hi: r.range(5000, 10000), attack: 0.006, decay: r.range(0.01, 0.035), start: 0.55 * r.next() });
      return finish(o, 0.6);
    },
  },
  water: {
    n: 2,
    make: (r) => {
      const o = make(1.3);
      hiss(o, r, { amp: 1.4, lo: 250, hi: 5200, hi2: 900, decay: 0.22, attack: 0.01 });
      for (let i = 0; i < 26; i++) {
        const t = r.next() * 0.8;
        thump(o, r.range(500, 1100), r.range(900, 1900), r.range(0.05, 0.22), 0.02, r.range(0.01, 0.03), t);
      }
      return finish(o, 0.75);
    },
  },
  // -------------------------------------------------------------------- actions
  whoosh: {
    n: 4,
    make: (r) => {
      const len = r.range(0.24, 0.3);
      const o = make(len + 0.05);
      let l = 0;
      let b = 0;
      const n = len * RATE;
      for (let i = 0; i < n; i++) {
        const t = i / n;
        const f = 320 + 1500 * Math.sin(Math.PI * t ** 0.8) ** 2;
        const k = 2 * Math.sin((Math.PI * f) / RATE);
        const x = r.next() * 2 - 1;
        l += k * b;
        const h = x - l - 0.55 * b;
        b += k * h;
        o[i] = b * Math.sin(Math.PI * t) ** 1.6;
      }
      return finish(o, 0.7);
    },
  },
  swish: {
    n: 3,
    make: (r) => {
      const len = r.range(0.12, 0.15);
      const o = make(len + 0.03);
      let l = 0;
      let b = 0;
      const n = len * RATE;
      for (let i = 0; i < n; i++) {
        const t = i / n;
        const k = 2 * Math.sin((Math.PI * (700 + 1500 * t)) / RATE);
        l += k * b;
        b += k * (r.next() * 2 - 1 - l - 0.8 * b);
        o[i] = b * Math.sin(Math.PI * t) ** 1.3;
      }
      return finish(o, 0.45);
    },
  },
  rustle: {
    n: 4,
    make: (r) => {
      const o = make(0.25);
      hiss(o, r, { amp: 1, lo: 500, hi: 3800, attack: 0.03, decay: 0.035 });
      hiss(o, r, { amp: 0.6, lo: 900, hi: 5200, attack: 0.02, decay: 0.02, start: 0.06 });
      return finish(o, 0.45);
    },
  },
  boom: {
    n: 2,
    make: (r) => {
      const o = make(3.4);
      hiss(o, r, { amp: 3.4, lo: 25, hi: 6500, hi2: 90, decay: 0.42, attack: 0.001 });
      thump(o, 130, 30, 3, 0.07, 0.55);
      hiss(o, r, { amp: 1.4, lo: 20, hi: 260, decay: 0.9, attack: 0.02 });
      for (let i = 0; i < 40; i++) {
        const t = 0.1 + r.next() ** 1.5 * 2.2;
        hiss(o, r, { amp: r.range(0.1, 0.45) * Math.exp(-t), lo: 300, hi: r.range(1500, 6000), decay: r.range(0.004, 0.02), start: t });
      }
      drive(o, 1.6);
      return finish(o, 0.98);
    },
  },
  fizz: {
    n: 1,
    make: (r) => {
      const o = make(1.8);
      hiss(o, r, { amp: 2, lo: 700, hi: 9000, hi2: 2200, decay: 0.4, attack: 0.004 });
      thump(o, 160, 50, 1.4, 0.04, 0.12);
      return finish(o, 0.9);
    },
  },
  zap: {
    n: 3,
    make: (r) => {
      const o = make(0.5);
      let hold = 0;
      let v = 0;
      for (let i = 0; i < o.length; i++) {
        if (--hold < 0) {
          hold = r.int(8, 60);
          v = r.chance(0.55) ? r.range(-1, 1) : 0;
        }
        const t = i / RATE;
        o[i] = v * Math.exp(-t * 11) * (0.6 + 0.4 * Math.sign(Math.sin(TAU * 100 * t)));
      }
      hiss(o, r, { amp: 1, lo: 2500, hi: 12000, decay: 0.05 });
      return finish(o, 0.6);
    },
  },
  pop: {
    n: 3,
    make: (r) => {
      const o = make(0.18);
      hiss(o, r, { amp: 2.4, lo: 300, hi: 7000, decay: 0.012 });
      thump(o, r.range(520, 640), 190, 1.3, 0.01, 0.025);
      return finish(o, 0.85);
    },
  },
  stretch: {
    n: 2,
    make: (r) => {
      const o = make(0.4);
      let ph = 0;
      const n = o.length;
      for (let i = 0; i < n; i++) {
        const t = i / n;
        ph += (TAU * (240 + 420 * t * t + 30 * Math.sin(t * 60))) / RATE;
        o[i] = (Math.sin(ph) > 0.3 ? 1 : -0.4) * (0.4 + 0.3 * r.next()) * Math.sin(Math.PI * t) ** 0.8;
      }
      hiss(o, r, { amp: 0.4, lo: 900, hi: 5000, decay: 0.12, attack: 0.05 });
      return finish(o, 0.35);
    },
  },
  piston: {
    n: 1,
    make: (r) => {
      const o = make(1.1);
      thump(o, 170, 55, 2, 0.03, 0.1);
      hiss(o, r, { amp: 1.6, lo: 900, hi: 9000, hi2: 3000, decay: 0.16, attack: 0.004, hold: 0.05 });
      [310, 505, 830].forEach((f) => ring(o, f, 0.4, 0.1));
      return finish(o, 0.95);
    },
  },
  gust: {
    n: 2,
    make: (r) => {
      const o = make(0.8);
      hiss(o, r, { amp: 2.4, lo: 60, hi: 2600, hi2: 260, decay: 0.13, attack: 0.008 });
      thump(o, 150, 42, 1.8, 0.05, 0.13);
      return finish(o, 0.9);
    },
  },
  clunk: {
    n: 2,
    make: (r) => {
      const o = make(0.35);
      thump(o, 240, 110, 1, 0.012, 0.035);
      hiss(o, r, { amp: 1, lo: 700, hi: 5000, decay: 0.006 });
      ring(o, 620, 0.35, 0.04);
      ring(o, 1340, 0.25, 0.03);
      hiss(o, r, { amp: 0.7, lo: 900, hi: 5000, decay: 0.005, start: 0.07 });
      return finish(o, 0.8);
    },
  },
  // ------------------------------------------------------------------ footsteps
  stepHard: {
    n: 6,
    make: (r) => {
      const o = make(0.2);
      thump(o, r.range(150, 190), 75, 1, 0.012, 0.024);
      hiss(o, r, { amp: 1.1, lo: 220, hi: r.range(1500, 2300), decay: 0.013 });
      hiss(o, r, { amp: 0.35, lo: 1100, hi: 5200, decay: 0.022, attack: 0.012, start: 0.03 });
      return finish(o, 0.7);
    },
  },
  stepMetal: {
    n: 5,
    make: (r) => {
      const o = make(0.5);
      thump(o, 170, 85, 0.9, 0.012, 0.03);
      const f = r.range(230, 300);
      [1, 1.7, 2.6, 3.9, 5.7].forEach((m, i) => ring(o, f * m, 0.6 / (1 + i * 0.5), 0.09 / (1 + i * 0.3)));
      hiss(o, r, { amp: 0.9, lo: 400, hi: 4200, decay: 0.01 });
      return finish(o, 0.7);
    },
  },
  stepSoft: {
    n: 4,
    make: (r) => {
      const o = make(0.2);
      hiss(o, r, { amp: 1.2, lo: 90, hi: r.range(600, 900), decay: 0.024, attack: 0.003 });
      thump(o, 120, 70, 0.8, 0.012, 0.03);
      return finish(o, 0.6);
    },
  },
  // ------------------------------------------------------------------ interface
  tick: {
    n: 2,
    make: (r) => {
      const o = make(0.06);
      ring(o, r.range(1500, 1700), 0.6, 0.006);
      ring(o, r.range(620, 680), 0.8, 0.009);
      return finish(o, 0.35);
    },
  },
  tap: {
    n: 2,
    make: (r) => {
      const o = make(0.14);
      ring(o, r.range(420, 460), 1, 0.018);
      ring(o, r.range(1020, 1100), 0.5, 0.012);
      hiss(o, r, { amp: 0.7, lo: 500, hi: 4000, decay: 0.005 });
      return finish(o, 0.5);
    },
  },
  stamp: {
    n: 1,
    make: (r) => {
      const o = make(0.4);
      thump(o, 190, 62, 1.6, 0.02, 0.06);
      hiss(o, r, { amp: 1.4, lo: 120, hi: 2200, decay: 0.016 });
      hiss(o, r, { amp: 0.4, lo: 1200, hi: 6000, decay: 0.02, start: 0.09, attack: 0.01 });
      return finish(o, 0.85);
    },
  },
  chime: {
    n: 1,
    make: () => {
      const o = make(1.8);
      [0, 4, 7, 12].forEach((s, i) => {
        const f = 523.25 * Math.pow(2, s / 12);
        ring(o, f, 0.8, 0.42, i * 0.085);
        ring(o, f * 3.98, 0.2, 0.12, i * 0.085);
      });
      return finish(o, 0.55);
    },
  },
  ding: {
    n: 1,
    make: () => {
      const o = make(0.7);
      ring(o, 1318.5, 0.7, 0.16);
      ring(o, 1318.5 * 2.76, 0.2, 0.06);
      return finish(o, 0.35);
    },
  },
  buzzer: {
    n: 1,
    make: () => {
      const o = make(0.45);
      for (let i = 0; i < o.length; i++) {
        const t = i / RATE;
        const e = Math.min(1, t * 90) * Math.min(1, (0.42 - t) * 40);
        o[i] = e > 0 ? (((t * 147) % 1) + ((t * 151) % 1) - 1) * e : 0;
      }
      return finish(o, 0.35);
    },
  },
};

export type SampleName = keyof typeof SPEC & string;

/** Renders every sample, yielding between groups so the loading screen stays alive. */
export async function renderSamples(onProgress?: (f: number) => void): Promise<Map<string, Samples[]>> {
  const out = new Map<string, Samples[]>();
  const names = Object.keys(SPEC);
  let last = performance.now();
  for (let i = 0; i < names.length; i++) {
    const s = SPEC[names[i]!]!;
    const list: Samples[] = [];
    for (let k = 0; k < s.n; k++) list.push(s.make(new Rng(i * 101 + k * 17 + 5)));
    out.set(names[i]!, list);
    if (performance.now() - last > 14) {
      onProgress?.(i / names.length);
      await new Promise((r) => setTimeout(r, 0));
      last = performance.now();
    }
  }
  return out;
}

/** Ten seconds of empty warehouse: air handling, mains hum and a slow fan. Loops cleanly. */
export function renderRoomTone(): [Samples, Samples] {
  const len = 10;
  const n = len * RATE;
  const fade = RATE;
  const out: [Samples, Samples] = [new Float32Array(n), new Float32Array(n)];
  for (let ch = 0; ch < 2; ch++) {
    const r = new Rng(900 + ch);
    const raw = new Float32Array(n + fade);
    let a = 0;
    let b = 0;
    let c = 0;
    for (let i = 0; i < raw.length; i++) {
      const t = i / RATE;
      const x = r.next() * 2 - 1;
      a += 0.012 * (x - a);
      b += 0.09 * (x - b);
      c += 0.02 * (b - c);
      // The wall fan turns twice in the time it takes to notice it.
      const chop = 0.75 + 0.25 * Math.sin(TAU * 4.3 * t);
      raw[i] = a * 2.3 + (b - c) * 0.3 * chop + 0.018 * Math.sin(TAU * 50 * t) + 0.012 * Math.sin(TAU * 100 * t + 1) + 0.005 * Math.sin(TAU * 150 * t);
    }
    const o = out[ch]!;
    for (let i = 0; i < n; i++) o[i] = raw[i]!;
    for (let i = 0; i < fade; i++) {
      const k = i / fade;
      o[i] = raw[i]! * Math.sqrt(k) + raw[n + i]! * Math.sqrt(1 - k);
    }
  }
  return out;
}

/** Concrete hall impulse response: a few early slaps and a second and a half of tail. */
export function renderHall(): [Samples, Samples] {
  const n = Math.ceil(1.7 * RATE);
  const out: [Samples, Samples] = [new Float32Array(n), new Float32Array(n)];
  for (let ch = 0; ch < 2; ch++) {
    const r = new Rng(40 + ch);
    const o = out[ch]!;
    for (const [t, a] of [[0.011, 0.7], [0.019, 0.55], [0.027, 0.5], [0.041, 0.4], [0.058, 0.3]] as const) {
      const i = Math.floor((t + r.range(-0.002, 0.002)) * RATE);
      o[i] = a * r.sign();
    }
    let lp = 0;
    for (let i = Math.floor(0.03 * RATE); i < n; i++) {
      const t = i / RATE;
      const k = 0.75 * Math.exp(-t * 2.2) + 0.06;
      lp += k * (r.next() * 2 - 1 - lp);
      o[i] = o[i]! + lp * 0.34 * Math.exp(-t / 0.29) * Math.min(1, (t - 0.03) * 40);
    }
  }
  return out;
}
