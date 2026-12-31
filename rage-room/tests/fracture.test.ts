import { beforeAll, describe, expect, it } from 'vitest';
import { loadJolt } from '../src/physics/jolt.ts';
import { hull } from '../src/physics/shapes.ts';
import { GeoBuilder } from '../src/render/GeoBuilder.ts';
import { crackBox, crackShell } from '../src/world/fracture.ts';

beforeAll(() => loadJolt());

/** Every edge of a closed mesh is walked once in each direction. */
function outwardVolume(g: GeoBuilder): number {
  let v = 0;
  const p = g.pos;
  for (let i = 0; i < g.idx.length; i += 3) {
    const [a, b, c] = [g.idx[i]! * 3, g.idx[i + 1]! * 3, g.idx[i + 2]! * 3];
    v +=
      (p[a]! * (p[b + 1]! * p[c + 2]! - p[b + 2]! * p[c + 1]!) +
        p[a + 1]! * (p[b + 2]! * p[c]! - p[b]! * p[c + 2]!) +
        p[a + 2]! * (p[b]! * p[c + 1]! - p[b + 1]! * p[c]!)) /
      6;
  }
  return v;
}

describe('fracture', () => {
  it('box pieces fill the original volume exactly and are closed', () => {
    for (const [h, stretch] of [
      [[0.3, 0.2, 0.1], [1, 1, 1]],
      [[0.6, 0.01, 0.08], [6, 1, 1]],
      [[0.5, 0.7, 0.004], [1, 1, 1]],
    ] as const) {
      const shards = crackBox(h[0], h[1], h[2], { count: 14, seed: 3, stretch: [...stretch], skin: {}, radial: h[2] < 0.01 });
      expect(shards.length).toBeGreaterThan(8);
      const total = shards.reduce((s, x) => s + x.volume, 0);
      expect(total).toBeCloseTo(8 * h[0] * h[1] * h[2], 5);
      for (const s of shards) {
        const g = new GeoBuilder();
        s.draw(g);
        expect(outwardVolume(g)).toBeCloseTo(s.volume, 6);
        expect(hull(s.points, 0.002)).not.toBeNull();
      }
    }
  });

  it('shell pieces of a mug are closed, face outwards and have hulls', () => {
    const shards = crackShell({
      profile: [[0.001, 0], [0.036, 0], [0.04, 0.01], [0.042, 0.05], [0.042, 0.095]],
      thickness: 0.004,
      bands: [0, 2, 4],
      around: [2, 5],
      skin: {},
    });
    expect(shards).toHaveLength(7);
    for (const s of shards) {
      const g = new GeoBuilder();
      s.draw(g);
      expect(outwardVolume(g)).toBeGreaterThan(0);
      expect(hull(s.points, 0.001)).not.toBeNull();
    }
  });
});
