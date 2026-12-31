/**
 * "Mindful Mondays": sixteen bars of lounge bossa, scored below and rendered once in
 * an offline audio graph. It plays in the menu, and out of any radio in the room.
 */
const BPM = 112;
const BEAT = 60 / BPM;
const BARS = 16;
export const MUZAK_SECONDS = BARS * 4 * BEAT;

const CHORDS: { bass: number; notes: number[] }[] = [
  { bass: 41, notes: [57, 60, 64, 67] }, // Fmaj9
  { bass: 41, notes: [57, 60, 64, 67] },
  { bass: 43, notes: [58, 62, 65, 69] }, // Gm9
  { bass: 36, notes: [58, 62, 64, 69] }, // C13
  { bass: 45, notes: [60, 64, 67, 71] }, // Am9
  { bass: 38, notes: [60, 63, 66, 71] }, // D7
  { bass: 43, notes: [58, 62, 65, 69] },
  { bass: 36, notes: [58, 61, 64, 69] },
  { bass: 46, notes: [57, 62, 65, 69] }, // Bbmaj7
  { bass: 46, notes: [58, 61, 65, 67] }, // Bbm6
  { bass: 45, notes: [60, 64, 67, 71] },
  { bass: 38, notes: [60, 63, 66, 71] },
  { bass: 43, notes: [58, 62, 65, 69] },
  { bass: 36, notes: [58, 62, 64, 69] },
  { bass: 41, notes: [57, 60, 64, 67] },
  { bass: 36, notes: [58, 61, 64, 69] },
];

/** bar, beat, midi note, beats held */
const TUNE: [number, number, number, number][] = [
  [0, 0, 69, 1.5], [0, 1.5, 72, 1], [0, 2.5, 76, 1.5],
  [1, 0, 74, 1], [1, 1, 72, 0.5], [1, 1.5, 69, 2],
  [2, 0, 70, 1.5], [2, 1.5, 74, 1], [2, 2.5, 77, 1.5],
  [3, 0, 76, 1], [3, 1, 74, 0.5], [3, 1.5, 70, 2],
  [4, 0, 72, 1.5], [4, 1.5, 76, 1], [4, 2.5, 79, 1.5],
  [5, 0, 78, 1], [5, 1, 76, 0.5], [5, 1.5, 74, 2],
  [6, 0.5, 74, 0.5], [6, 1, 77, 0.5], [6, 1.5, 82, 1.5], [6, 3, 81, 0.5], [6, 3.5, 79, 0.5],
  [7, 0, 76, 1.5], [7, 1.5, 72, 2],
  [8, 0, 74, 1.5], [8, 1.5, 77, 1], [8, 2.5, 81, 1.5],
  [9, 0, 79, 1], [9, 1, 77, 0.5], [9, 1.5, 73, 2],
  [10, 0, 72, 1], [10, 1, 76, 1], [10, 2, 79, 1], [10, 3, 76, 1],
  [11, 0, 75, 1], [11, 1, 74, 0.5], [11, 1.5, 78, 2],
  [12, 0, 77, 1.5], [12, 1.5, 74, 1], [12, 2.5, 70, 1.5],
  [13, 0, 72, 0.5], [13, 0.5, 74, 0.5], [13, 1, 76, 0.5], [13, 1.5, 79, 1.5], [13, 3.5, 76, 0.5],
  [14, 0, 81, 3],
  [15, 2, 72, 0.5], [15, 2.5, 74, 0.5], [15, 3, 76, 0.5], [15, 3.5, 79, 0.5],
];

const hz = (m: number): number => 440 * Math.pow(2, (m - 69) / 12);

export async function renderMuzak(): Promise<[Float32Array, Float32Array, number]> {
  const rate = 32000;
  const tail = 2.5;
  const ctx = new OfflineAudioContext(2, Math.ceil((MUZAK_SECONDS + tail) * rate), rate);
  const out = ctx.createGain();
  out.gain.value = 0.62;
  out.connect(ctx.destination);

  const pan = (p: number): StereoPannerNode => {
    const n = ctx.createStereoPanner();
    n.pan.value = p;
    n.connect(out);
    return n;
  };
  const keys = pan(-0.25);
  const vibes = pan(0.2);
  const centre = pan(0);
  const shakerPan = pan(0.45);

  const tone = (type: OscillatorType, f: number, t: number, len: number, gain: number, att: number, dec: number, dest: AudioNode): void => {
    const o = ctx.createOscillator();
    o.type = type;
    o.frequency.value = f;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(gain, t + att);
    g.gain.setTargetAtTime(gain * 0.25, t + att, dec);
    g.gain.setTargetAtTime(0, t + len, 0.06);
    o.connect(g).connect(dest);
    o.start(t);
    o.stop(t + len + 0.45);
  };

  // Tremolo for the vibraphone.
  const vib = ctx.createGain();
  vib.gain.value = 0.8;
  const lfo = ctx.createOscillator();
  lfo.frequency.value = 5.4;
  const depth = ctx.createGain();
  depth.gain.value = 0.2;
  lfo.connect(depth).connect(vib.gain);
  lfo.start();
  vib.connect(vibes);
  for (const [bar, beat, m, len] of TUNE) {
    const t = (bar * 4 + beat) * BEAT + 0.004;
    const l = len * BEAT;
    tone('sine', hz(m), t, l, 0.2, 0.004, 0.5, vib);
    tone('sine', hz(m) * 4, t, Math.min(l, 0.3), 0.035, 0.002, 0.08, vib);
  }

  for (let bar = 0; bar < BARS; bar++) {
    const c = CHORDS[bar]!;
    const t0 = bar * 4 * BEAT;
    // Electric piano on the bossa figure.
    for (const [b, len, v] of bar % 2 ? ([[0.5, 0.8, 0.8], [2, 0.45, 1], [3.5, 0.7, 0.75]] as const) : ([[0, 1.1, 1], [1.5, 0.45, 0.8], [3, 0.8, 0.9]] as const)) {
      c.notes.forEach((n, i) => {
        const t = t0 + b * BEAT + i * 0.006;
        tone('sine', hz(n), t, len * BEAT, 0.075 * v, 0.008, 0.35, keys);
        tone('triangle', hz(n) * 2, t, len * BEAT * 0.6, 0.012 * v, 0.004, 0.1, keys);
      });
    }
    // Bass: root and fifth.
    const fifth = c.bass + (c.bass > 43 ? -5 : 7);
    for (const [b, n, len] of [[0, c.bass, 1.3], [1.5, fifth, 0.4], [2, fifth, 1.3], [3.5, c.bass, 0.4]] as const) {
      const t = t0 + b * BEAT;
      tone('triangle', hz(n), t, len * BEAT, 0.24, 0.012, 0.4, centre);
      tone('sine', hz(n), t, len * BEAT, 0.16, 0.012, 0.5, centre);
    }
  }

  // Shaker and rim click from one shared noise buffer.
  const nb = ctx.createBuffer(1, rate, rate);
  const nd = nb.getChannelData(0);
  let seed = 7;
  for (let i = 0; i < nd.length; i++) {
    seed = (seed * 16807) % 2147483647;
    nd[i] = (seed / 2147483647) * 2 - 1;
  }
  const hit = (t: number, gain: number, dec: number, freq: number, q: number, dest: AudioNode): void => {
    const s = ctx.createBufferSource();
    s.buffer = nb;
    const f = ctx.createBiquadFilter();
    f.type = 'bandpass';
    f.frequency.value = freq;
    f.Q.value = q;
    const g = ctx.createGain();
    g.gain.setValueAtTime(gain, t);
    g.gain.setTargetAtTime(0, t + 0.004, dec);
    s.connect(f).connect(g).connect(dest);
    s.start(t, (t * 3.7) % 0.7, 0.2);
  };
  for (let i = 0; i < BARS * 8; i++) hit(i * 0.5 * BEAT + (i % 2 ? 0.012 : 0), i % 2 ? 0.05 : 0.09, 0.022, 7200, 0.9, shakerPan);
  for (let bar = 0; bar < BARS; bar += 2) {
    for (const b of [0, 1.5, 3, 5, 6.5]) {
      const t = (bar * 4 + b) * BEAT;
      hit(t, 0.32, 0.01, 1850, 5, centre);
      tone('sine', 860, t, 0.03, 0.05, 0.001, 0.012, centre);
    }
  }
  for (let i = 0; i < BARS * 2; i++) tone('sine', 58, i * 2 * BEAT, 0.12, 0.2, 0.004, 0.05, centre);

  const buf = await ctx.startRendering();
  // Fold the ringing tail back over the start so the loop has no seam.
  const n = Math.round(MUZAK_SECONDS * rate);
  const ch = [0, 1].map((k) => {
    const src = buf.getChannelData(k);
    const o = src.slice(0, n);
    for (let i = n; i < src.length; i++) o[i - n] = o[i - n]! + src[i]!;
    return o;
  });
  return [ch[0]!, ch[1]!, rate];
}
