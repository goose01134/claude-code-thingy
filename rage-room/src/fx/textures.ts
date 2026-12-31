import { DataTexture, LinearFilter, LinearMipmapLinearFilter, NoColorSpace, RGBAFormat, UnsignedByteType } from 'three';
import { clamp01, noise1, Rng, smoothstep } from '../core/mathx.ts';

/** Cell indices in the 4x4 mark atlas. */
export const MARK = { drops: [0, 1, 2, 3], shoe: 4, smear: 5, blot: [6, 7], streaks: [8, 9, 10, 11], cracks: [12, 13], scorch: 14, pool: 15 } as const;
const CELL = 192;

function value2(x: number, y: number, seed: number): number {
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  const fx = x - xi;
  const fy = y - yi;
  const h = (a: number, b: number): number => {
    const s = Math.sin(a * 127.1 + b * 311.7 + seed * 74.7) * 43758.5453;
    return s - Math.floor(s);
  };
  const u = fx * fx * (3 - 2 * fx);
  const v = fy * fy * (3 - 2 * fy);
  return (h(xi, yi) * (1 - u) + h(xi + 1, yi) * u) * (1 - v) + (h(xi, yi + 1) * (1 - u) + h(xi + 1, yi + 1) * u) * v;
}

/**
 * Splat shapes for marks: metaballs with satellite drops, directional streaks, impact
 * cracks and scorch. Alpha is coverage, red is liquid thickness.
 */
export function createMarkAtlas(): DataTexture {
  const n = CELL * 4;
  const data = new Uint8Array(n * n * 4);
  const r = new Rng(77);
  for (let cell = 0; cell < 16; cell++) {
    const ox = (cell % 4) * CELL;
    const oy = Math.floor(cell / 4) * CELL;
    const balls: [number, number, number, number, number][] = [];
    const streak = cell >= 8 && cell < 12;
    const add = (x: number, y: number, rad: number, sy = 1, w = 1): void => void balls.push([x, y, rad, sy, w]);
    if (cell < 4) {
      // One heavy drop: a round body, a crown of fine spines, and what they flung off.
      const core = r.range(0.13, 0.19);
      for (let i = 0; i < 5; i++) add(r.range(-0.3, 0.3) * core, r.range(-0.3, 0.3) * core, core * r.range(1.05, 1.4));
      const arms = r.int(9, 16);
      for (let i = 0; i < arms; i++) {
        const a = (i / arms) * Math.PI * 2 + r.range(-0.25, 0.25);
        const long = r.chance(0.3);
        const len = core * (long ? r.range(1.7, 2.5) : r.range(1.05, 1.5));
        for (let k = 0; k < 7; k++) {
          const t = k / 6;
          add(Math.cos(a) * len * t, Math.sin(a) * len * t, core * (0.42 - 0.3 * t) * r.range(0.85, 1.1));
        }
        if (long) add(Math.cos(a) * len * 1.05, Math.sin(a) * len * 1.05, core * r.range(0.2, 0.3));
      }
      for (let i = 0; i < r.int(12, 26); i++) {
        const a = r.range(0, 6.283);
        const d = r.range(0.22, 0.47);
        add(Math.cos(a) * d, Math.sin(a) * d, r.range(0.009, 0.03) * (1.3 - d));
      }
    } else if (cell < 6) {
      // Drawn directly below: a shoe sole and a drag mark.
    } else if (cell < 8) {
      for (let i = 0; i < 12; i++) {
        const a = r.range(0, 6.283);
        const d = r.range(0, 0.17);
        add(Math.cos(a) * d, Math.sin(a) * d, r.range(0.14, 0.26));
      }
      for (let i = 0; i < 46; i++) {
        const a = r.range(0, 6.283);
        const d = 0.26 + 0.21 * r.next() ** 0.7;
        add(Math.cos(a) * d, Math.sin(a) * d, r.range(0.008, 0.034), r.range(0.8, 1.3));
      }
    } else if (streak) {
      const w = r.range(0.07, 0.11);
      for (let i = 0; i < 9; i++) add(r.range(-0.02, 0.02), -0.3 + i * 0.045, w * (1.25 - i * 0.05), 1.3);
      for (let i = 0; i < 7; i++) add(r.range(-0.07, 0.07), 0.08 + i * 0.05, w * r.range(0.35, 0.65) * (1 - i * 0.08), 2.4);
      for (let i = 0; i < 6; i++) add(r.range(-0.12, 0.12), r.range(-0.1, 0.45), r.range(0.014, 0.03), 2.2);
    } else if (cell === 15) {
      for (let i = 0; i < 18; i++) {
        const a = r.range(0, 6.283);
        const d = Math.sqrt(r.next()) * 0.22;
        add(Math.cos(a) * d, Math.sin(a) * d, r.range(0.16, 0.25));
      }
    }
    const cracks: { a: number; bend: number; len: number; seed: number }[] = [];
    if (cell === 12 || cell === 13) {
      const c = r.int(5, 8);
      for (let i = 0; i < c; i++) cracks.push({ a: (i / c) * 6.283 + r.range(-0.3, 0.3), bend: r.range(-0.5, 0.5), len: r.range(0.24, 0.47), seed: r.range(0, 50) });
    }

    for (let y = 0; y < CELL; y++) {
      for (let x = 0; x < CELL; x++) {
        const u = (x + 0.5) / CELL - 0.5;
        const v = (y + 0.5) / CELL - 0.5;
        const wob = 0.016;
        const px = u + (value2(u * 22, v * 22, cell) - 0.5) * wob * 2;
        const py = v + (value2(u * 22 + 40, v * 22, cell) - 0.5) * wob * 2;
        let f = 0;
        for (const [bx, by, br, sy, w] of balls) {
          const dx = px - bx;
          const dy = (py - by) / sy;
          const q = 1 - (dx * dx + dy * dy) / (br * br);
          if (q > 0) f += q * q * w;
        }
        let a = smoothstep(0.2, 0.29, f);
        let h = clamp01(f * 0.62);
        const rad = Math.hypot(u, v);
        if (cracks.length) {
          a = smoothstep(0.085, 0.03, rad + (value2(u * 40, v * 40, cell) - 0.5) * 0.06);
          const ang = Math.atan2(v, u);
          for (const c of cracks) {
            let d = ang - c.a - c.bend * rad - noise1(rad * 16, c.seed) * 0.35;
            d = Math.atan2(Math.sin(d), Math.cos(d));
            const w = 0.0095 * (1 - rad / c.len);
            if (w > 0) a = Math.max(a, smoothstep(w, w * 0.35, Math.abs(d) * rad));
          }
          h = a;
        } else if (cell === MARK.shoe) {
          const ball = 1 - Math.hypot((u - 0.012 - v * 0.03) / 0.15, (v - 0.15) / 0.29);
          const heel = 1 - Math.hypot(u / 0.118, (v + 0.31) / 0.15);
          const arch = Math.min(0.09 - Math.abs(u + 0.02), 0.16 - Math.abs(v + 0.12)) * 6;
          const sole = Math.max(ball, heel, arch * 0.6);
          // Rubber tread leaves gaps, and no shoe prints evenly.
          const tread = smoothstep(-0.35, 0.05, Math.sin(v * 118 + Math.abs(u) * (v > -0.16 ? 46 : 0)));
          const patch = value2(u * 13, v * 13, 21) * 0.6 + value2(u * 34, v * 34, 22) * 0.4;
          a = smoothstep(0, 0.09, sole) * (0.25 + 0.75 * tread) * smoothstep(0.16, 0.42, patch + (sole < 0.22 ? 0.12 : 0));
          h = a * 0.4 * patch;
        } else if (cell === MARK.smear) {
          const lanes = value2(u * 44, v * 2.2 + 7, 31) * 0.62 + value2(u * 95, v * 4, 32) * 0.38;
          const side = smoothstep(0.44, 0.24, Math.abs(u) + (value2(v * 5, u * 3, 33) - 0.5) * 0.12);
          const ends = smoothstep(0.5, 0.12, Math.abs(v) + (value2(u * 9, v * 3, 34) - 0.4) * 0.16);
          a = clamp01(side * ends * smoothstep(0.24, 0.6, lanes + side * 0.12));
          h = a * lanes * 0.42;
        } else if (cell === MARK.pool) {
          // Surface tension: flat on top, rounded only at the rim.
          a = smoothstep(0.17, 0.27, f);
          h = 0.35 + 0.65 * smoothstep(0.2, 0.62, f);
        } else if (cell === MARK.scorch) {
          const s = value2(u * 9, v * 9, 3) * 0.5 + value2(u * 21, v * 21, 5) * 0.3 + value2(u * 50, v * 50, 6) * 0.2;
          a = clamp01(smoothstep(0.49, 0.06, rad + (s - 0.5) * 0.22) * (0.55 + 0.65 * s));
          h = s;
        }
        // Keep every cell clear of its neighbours.
        const edge = smoothstep(0.5, 0.47, Math.max(Math.abs(u), Math.abs(v)));
        const i = ((oy + y) * n + ox + x) * 4;
        data[i] = Math.round(h * 255);
        data[i + 1] = Math.round(value2(u * 30, v * 30, cell + 9) * 255);
        data[i + 2] = 0;
        data[i + 3] = Math.round(a * edge * 255);
      }
    }
  }
  const t = new DataTexture(data, n, n, RGBAFormat, UnsignedByteType);
  t.colorSpace = NoColorSpace;
  t.minFilter = LinearMipmapLinearFilter;
  t.magFilter = LinearFilter;
  t.generateMipmaps = true;
  t.anisotropy = 4;
  t.needsUpdate = true;
  return t;
}

/** 2x2 sprite atlas for soft particles: two smoke puffs, a shock ring and an impact star. */
export function createPuffAtlas(): DataTexture {
  const c = 128;
  const n = c * 2;
  const data = new Uint8Array(n * n * 4);
  for (let cell = 0; cell < 4; cell++) {
    const ox = (cell % 2) * c;
    const oy = Math.floor(cell / 2) * c;
    for (let y = 0; y < c; y++) {
      for (let x = 0; x < c; x++) {
        const u = ((x + 0.5) / c) * 2 - 1;
        const v = ((y + 0.5) / c) * 2 - 1;
        const r = Math.hypot(u, v);
        let a = 0;
        if (cell < 2) {
          const s = cell * 17;
          const nse = value2(u * 2.6 + s, v * 2.6, s) * 0.5 + value2(u * 5.6, v * 5.6 + s, s + 1) * 0.3 + value2(u * 12, v * 12, s + 2) * 0.2;
          a = clamp01((1 - r) * 1.7) * clamp01((nse - 0.22) * 1.9) * smoothstep(1, 0.72, r);
        } else if (cell === 2) {
          const d = Math.abs(r - 0.78);
          a = smoothstep(0.17, 0, d) * smoothstep(1, 0.94, r);
        } else {
          const ang = Math.atan2(v, u);
          const spikes = Math.pow(Math.abs(Math.cos(ang * 3 + Math.sin(ang * 2) * 0.7)), 5);
          const reach = 0.24 + 0.74 * spikes;
          a = clamp01(smoothstep(reach, reach * 0.1, r) + smoothstep(0.42, 0, r)) * smoothstep(1, 0.9, r);
        }
        const i = ((oy + y) * n + ox + x) * 4;
        data[i] = data[i + 1] = data[i + 2] = 255;
        data[i + 3] = Math.round(a * 255);
      }
    }
  }
  const t = new DataTexture(data, n, n, RGBAFormat, UnsignedByteType);
  t.minFilter = LinearMipmapLinearFilter;
  t.magFilter = LinearFilter;
  t.generateMipmaps = true;
  t.needsUpdate = true;
  return t;
}
