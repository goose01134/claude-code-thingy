import { Matrix4, Quaternion, Vector3 } from 'three';

/** Small, allocation-free math helpers shared by every system. */

export const TAU = Math.PI * 2;
export const DEG = Math.PI / 180;

export const clamp = (v: number, lo: number, hi: number): number => (v < lo ? lo : v > hi ? hi : v);
export const clamp01 = (v: number): number => (v < 0 ? 0 : v > 1 ? 1 : v);
export const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;
export const invLerp = (a: number, b: number, v: number): number => clamp01((v - a) / (b - a));
export const remap = (v: number, a: number, b: number, c: number, d: number): number =>
  lerp(c, d, invLerp(a, b, v));
export const smooth = (t: number): number => {
  const x = clamp01(t);
  return x * x * (3 - 2 * x);
};
export const smoothstep = (a: number, b: number, v: number): number => smooth((v - a) / (b - a));

/** Frame-rate independent exponential approach. `rate` is roughly 1 / time-constant. */
export const damp = (a: number, b: number, rate: number, dt: number): number =>
  a + (b - a) * (1 - Math.exp(-rate * dt));

/** Steps `x` towards `target` and stops exactly on it. */
export function approach(x: number, target: number, step: number): number {
  return x < target ? Math.min(target, x + step) : Math.max(target, x - step);
}

/** Moves a pose from `fromPos`/`fromQuat` (at 0) back to where it already is (at 1). */
export function blendFrom(pos: Vector3, quat: Quaternion, fromPos: Vector3, fromQuat: Quaternion, t: number): void {
  pos.lerpVectors(fromPos, pos, t);
  // Not slerpQuaternions(from, quat, t): it overwrites `quat` before reading it.
  quat.slerp(fromQuat, 1 - t);
}

export function dampVec(a: Vector3, b: Vector3, rate: number, dt: number): Vector3 {
  const k = 1 - Math.exp(-rate * dt);
  a.x += (b.x - a.x) * k;
  a.y += (b.y - a.y) * k;
  a.z += (b.z - a.z) * k;
  return a;
}

export const wrapAngle = (a: number): number => {
  let r = (a + Math.PI) % TAU;
  if (r < 0) r += TAU;
  return r - Math.PI;
};

export const dampAngle = (a: number, b: number, rate: number, dt: number): number =>
  a + wrapAngle(b - a) * (1 - Math.exp(-rate * dt));

/** Smooth, deterministic 1D noise in [-1, 1]. */
export function noise1(x: number, seed = 0): number {
  const i = Math.floor(x);
  const f = x - i;
  const h = (n: number): number => {
    const s = Math.sin((n + seed * 57.31) * 127.1) * 43758.5453;
    return (s - Math.floor(s)) * 2 - 1;
  };
  return lerp(h(i), h(i + 1), f * f * (3 - 2 * f));
}

/** Small, fast seeded generator so scenes and tests are reproducible. */
export class Rng {
  private s: number;
  constructor(seed = 1) {
    this.s = seed >>> 0 || 1;
  }
  next(): number {
    this.s = (this.s + 0x6d2b79f5) >>> 0;
    let t = this.s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }
  range(a: number, b: number): number {
    return a + (b - a) * this.next();
  }
  int(a: number, b: number): number {
    return Math.floor(this.range(a, b + 1));
  }
  pick<T>(list: readonly T[]): T {
    return list[Math.floor(this.next() * list.length)]!;
  }
  chance(p: number): boolean {
    return this.next() < p;
  }
  sign(): number {
    return this.next() < 0.5 ? -1 : 1;
  }
}

/** Shared generator for purely cosmetic randomness. */
export const rng = new Rng((Date.now() ^ 0x9e3779b9) >>> 0);

const _q = new Quaternion();
const _v = new Vector3();
const _m = new Matrix4();

/** Rotation that takes the frame (axis `x`, axis `y`) to world. Inputs must be orthonormal. */
export function quatFromBasis(out: Quaternion, x: Vector3, y: Vector3, z: Vector3): Quaternion {
  _m.makeBasis(x, y, z);
  return out.setFromRotationMatrix(_m);
}

/** out = the world yaw (rotation about +Y) that best matches `q`, measured on its +Z axis. */
export function yawOf(q: Quaternion): number {
  _v.set(0, 0, 1).applyQuaternion(q);
  return Math.atan2(_v.x, _v.z);
}

export function quatYaw(out: Quaternion, yaw: number): Quaternion {
  return out.set(0, Math.sin(yaw / 2), 0, Math.cos(yaw / 2));
}

/** Rotation vector (axis * angle, shortest path) taking `from` to `to`, in world space. */
export function rotationError(out: Vector3, from: Quaternion, to: Quaternion): Vector3 {
  _q.copy(from).invert().premultiply(to);
  if (_q.w < 0) _q.set(-_q.x, -_q.y, -_q.z, -_q.w);
  const s = Math.sqrt(_q.x * _q.x + _q.y * _q.y + _q.z * _q.z);
  if (s < 1e-6) return out.set(0, 0, 0);
  const angle = 2 * Math.atan2(s, _q.w);
  return out.set(_q.x, _q.y, _q.z).multiplyScalar(angle / s);
}

export const hdist = (a: Vector3, b: Vector3): number => Math.hypot(a.x - b.x, a.z - b.z);
