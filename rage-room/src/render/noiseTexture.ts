import { DataTexture, LinearFilter, LinearMipmapLinearFilter, RepeatWrapping, RGBAFormat, UnsignedByteType } from 'three';

/**
 * One tileable texture feeds every procedural surface:
 * R = soft clouds, G = fine grain, B = scratches, A = blotches (cellular).
 */
export function createNoiseTexture(size = 512): DataTexture {
  const data = new Uint8Array(size * size * 4);
  const hash = (x: number, y: number, s: number): number => {
    let h = (x * 374761393 + y * 668265263 + s * 2147483647) | 0;
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
  };
  const value = (u: number, v: number, f: number, s: number): number => {
    const x = u * f;
    const y = v * f;
    const xi = Math.floor(x);
    const yi = Math.floor(y);
    const fx = x - xi;
    const fy = y - yi;
    const sx = fx * fx * fx * (fx * (fx * 6 - 15) + 10);
    const sy = fy * fy * fy * (fy * (fy * 6 - 15) + 10);
    const x0 = xi % f;
    const x1 = (xi + 1) % f;
    const y0 = yi % f;
    const y1 = (yi + 1) % f;
    const a = hash(x0, y0, s);
    const b = hash(x1, y0, s);
    const c = hash(x0, y1, s);
    const d = hash(x1, y1, s);
    return a + (b - a) * sx + (c - a) * sy + (a - b - c + d) * sx * sy;
  };
  const cells = 9;
  for (let j = 0; j < size; j++) {
    for (let i = 0; i < size; i++) {
      const u = i / size;
      const v = j / size;
      let r = 0;
      let amp = 0.5;
      let f = 4;
      for (let o = 0; o < 6; o++) {
        r += value(u, v, f, o + 1) * amp;
        amp *= 0.52;
        f *= 2;
      }
      const g = value(u, v, 128, 21) * 0.55 + value(u, v, 256, 22) * 0.45;
      // Cellular blotches.
      const cx = u * cells;
      const cy = v * cells;
      let best = 9;
      for (let oy = -1; oy <= 1; oy++) {
        for (let ox = -1; ox <= 1; ox++) {
          const gx = Math.floor(cx) + ox;
          const gy = Math.floor(cy) + oy;
          const wx = ((gx % cells) + cells) % cells;
          const wy = ((gy % cells) + cells) % cells;
          const dx = gx + hash(wx, wy, 31) - cx;
          const dy = gy + hash(wx, wy, 32) - cy;
          best = Math.min(best, dx * dx + dy * dy);
        }
      }
      const a = 1 - Math.min(1, Math.sqrt(best)) * 0.8 - value(u, v, 32, 33) * 0.2;
      const k = (i + j * size) * 4;
      data[k] = Math.min(255, Math.max(0, r * 255));
      data[k + 1] = g * 255;
      data[k + 2] = 0;
      data[k + 3] = Math.min(255, Math.max(0, a * 255));
    }
  }
  // Scratches: thin wrapped strokes.
  let s = 7;
  const rnd = (): number => (s = (s * 16807) % 2147483647) / 2147483647;
  for (let n = 0; n < 260; n++) {
    let x = rnd() * size;
    let y = rnd() * size;
    const a = rnd() * Math.PI * 2;
    const len = 14 + rnd() * rnd() * 170;
    const bend = (rnd() - 0.5) * 0.012;
    const strength = 60 + rnd() * 195;
    let dir = a;
    for (let t = 0; t < len; t++) {
      x += Math.cos(dir);
      y += Math.sin(dir);
      dir += bend;
      const px = ((Math.floor(x) % size) + size) % size;
      const py = ((Math.floor(y) % size) + size) % size;
      const fade = Math.sin((t / len) * Math.PI);
      const k = (px + py * size) * 4 + 2;
      data[k] = Math.max(data[k]!, strength * fade);
    }
  }
  const t = new DataTexture(data, size, size, RGBAFormat, UnsignedByteType);
  t.wrapS = t.wrapT = RepeatWrapping;
  t.magFilter = LinearFilter;
  t.minFilter = LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.anisotropy = 8;
  t.needsUpdate = true;
  return t;
}
