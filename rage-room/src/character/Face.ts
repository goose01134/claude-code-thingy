import { Quaternion, Vector3 } from 'three';
import { clamp, clamp01, damp, lerp, rng } from '../core/mathx.ts';
import type { Brain } from '../ragdoll/Brain.ts';
import { Bone } from '../ragdoll/BodyPlan.ts';
import type { FaceUniforms } from './CharacterMaterial.ts';

interface Expression {
  blink: number;
  raise: number;
  tilt: number;
  open: number;
  smile: number;
  wide: number;
}

const REST: Record<string, Expression> = {
  calm: { blink: 0.08, raise: 0.1, tilt: -0.05, open: 0, smile: 0.15, wide: 1 },
  nervous: { blink: 0, raise: 0.55, tilt: -0.5, open: 0, smile: -0.15, wide: 0.9 },
  cocky: { blink: 0.2, raise: 0.05, tilt: 0.3, open: 0, smile: 0.6, wide: 1.1 },
  dummy: { blink: 0, raise: 0, tilt: 0, open: 0, smile: 0, wide: 1 },
};
const PAIN: Expression = { blink: 0.8, raise: -0.4, tilt: 0.75, open: 0.55, smile: -0.8, wide: 1.25 };
const FEAR: Expression = { blink: -0.3, raise: 1.25, tilt: -0.95, open: 0.35, smile: -0.7, wide: 0.95 };
const SCREAM: Expression = { blink: -0.35, raise: 1.4, tilt: -0.6, open: 1, smile: -0.3, wide: 1.0 };
const GROAN: Expression = { blink: 0.55, raise: 0.1, tilt: -0.7, open: 0.22, smile: -0.8, wide: 1 };

const KEYS = ['blink', 'raise', 'tilt', 'open', 'smile', 'wide'] as const;

/** Turns what the brain is going through into an expression. */
export class Face {
  private readonly now: Expression = { ...REST.calm! };
  private readonly goal: Expression = { ...REST.calm! };
  private readonly u: FaceUniforms;
  private readonly brain: Brain;
  private blinkIn = rng.range(1, 4);
  private blinkT = 0;
  private ko = 0;
  private dizzy = 0;
  private gx = 0;
  private gy = 0;
  private dart = 0;
  private dartX = 0;
  private dartY = 0;
  /** Set by the voice each frame, 0..1. */
  voice = 0;

  /** How far the lights are out, 0..1. */
  get gone(): number {
    return this.ko;
  }

  constructor(brain: Brain, uniforms: FaceUniforms) {
    this.brain = brain;
    this.u = uniforms;
  }

  private mix(e: Expression, k: number): void {
    const g = this.goal;
    for (const key of KEYS) g[key] = lerp(g[key], e[key], k);
  }

  update(dt: number): void {
    const b = this.brain;
    Object.assign(this.goal, REST[b.temperament]!);
    const out = b.state === 'out';
    if (!out && b.temperament !== 'dummy') {
      this.mix(FEAR, clamp01(b.fear * 1.2));
      if (b.state === 'fall') this.mix(SCREAM, clamp01(b.stateTime * 6));
      if (b.state === 'down') this.mix(GROAN, 0.85);
      this.mix(PAIN, clamp01(b.pain * 1.7));
    } else if (out) {
      this.mix({ blink: 0, raise: 0.6, tilt: -0.3, open: 0.3, smile: -0.4, wide: 0.95 }, 1);
    }

    // Blinks.
    this.blinkIn -= dt;
    if (this.blinkIn <= 0) {
      this.blinkT = 0.13;
      this.blinkIn = rng.chance(0.2) ? 0.25 : rng.range(1.5, 5);
    }
    this.blinkT = Math.max(0, this.blinkT - dt);

    const n = this.now;
    for (const key of KEYS) n[key] = damp(n[key], this.goal[key], key === 'open' ? 20 : 14, dt);

    this.ko = damp(this.ko, out ? 1 : 0, 25, dt);
    this.dizzy = damp(this.dizzy, !out && b.daze > 0.48 ? 1 : 0, 9, dt);

    // Eyes track whatever the character is looking at, with small darts.
    let gx = 0;
    let gy = 0;
    const target = b.gazeTarget;
    if (target && !out) {
      const head = b.doll.part(Bone.Head);
      _v.copy(target).sub(head.pos).applyQuaternion(_q.copy(head.quat).invert());
      const l = Math.max(0.2, _v.length());
      if (_v.z > -l * 0.3) {
        gx = clamp(_v.x / l, -0.62, 0.62);
        gy = clamp(_v.y / l, -0.45, 0.45);
      }
    }
    this.dart -= dt;
    if (this.dart <= 0) {
      this.dart = rng.range(0.25, 1.6) * (1 - b.fear * 0.7);
      const s = 0.05 + b.fear * 0.16;
      this.dartX = rng.range(-s, s);
      this.dartY = rng.range(-s, s) * 0.6;
    }
    this.gx = damp(this.gx, gx + this.dartX, 22, dt);
    this.gy = damp(this.gy, gy + this.dartY, 22, dt);

    const blink = this.blinkT > 0 && !out ? 1 : clamp(n.blink, -0.4, 1);
    this.u.uEyes.value.set(blink, n.tilt * 0.7, this.gx, this.gy);
    this.u.uFaceA.value.set(n.raise, n.tilt, clamp01(Math.max(n.open * (out ? 1 : 0.85), this.voice)), n.smile);
    this.u.uFaceB.value.set(n.wide, this.ko, this.dizzy, clamp01(b.pain));
  }
}

const _v = new Vector3();
const _q = new Quaternion();
