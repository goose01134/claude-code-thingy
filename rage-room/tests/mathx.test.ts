import { Quaternion, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { approach, blendFrom } from '../src/core/mathx.ts';

describe('camera hand-over', () => {
  it('settles on its target and stays there', () => {
    for (const target of [0, 1]) {
      let x = 1 - target;
      for (let i = 0; i < 200; i++) x = approach(x, target, 1 / 60 / 1.15);
      for (let i = 0; i < 9; i++) {
        x = approach(x, target, 1 / 60 / 1.15);
        expect(x).toBe(target);
      }
    }
  });

  it('blends between both poses instead of returning the first', () => {
    const up = new Vector3(0, 1, 0);
    const turned = (a: number): Quaternion => new Quaternion().setFromAxisAngle(up, a);
    const at = (t: number): [number, number] => {
      const pos = new Vector3(4, 0, 0);
      const quat = turned(1);
      blendFrom(pos, quat, new Vector3(), turned(0), t);
      return [pos.x, 2 * Math.atan2(quat.y, quat.w)];
    };
    expect(at(0)[1]).toBeCloseTo(0);
    expect(at(0.5)[0]).toBeCloseTo(2);
    expect(at(0.5)[1]).toBeCloseTo(0.5);
    expect(at(1)[1]).toBeCloseTo(1);
  });
});
