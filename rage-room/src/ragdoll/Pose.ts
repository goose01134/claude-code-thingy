import { Quaternion, Vector3 } from 'three';

/**
 * A pose is a flat list of joint parameters, so blending is a plain lerp.
 *
 * Torso and neck use [pitch, yaw, roll] in radians (pitch > 0 leans forward).
 * Arms use a direction in the chest frame (outward, up, forward) plus twist, elbow
 * and wrist. Legs use flexion, abduction, twist, knee and ankle. Left and right are
 * mirrored, so the same numbers mean the same thing on both sides.
 */
export const P = {
  spine: 0,
  chest: 3,
  neck: 6,
  armL: 9,
  armR: 16,
  legL: 23,
  legR: 28,
} as const;
export const POSE_SIZE = 33;
export type Pose = Float32Array;

type V3 = [number, number, number];
/** [out, up, forward, twist, elbow, wristBend, wristTwist] */
type Arm = [number, number, number, number, number, number?, number?];
/** [flex, abduct, twist, knee, ankle] */
type Leg = [number, number, number, number, number];

export interface PoseSpec {
  spine?: V3;
  chest?: V3;
  neck?: V3;
  arms?: Arm;
  armL?: Arm;
  armR?: Arm;
  legs?: Leg;
  legL?: Leg;
  legR?: Leg;
}

const REST_ARM: Arm = [0.2, -0.97, 0.06, 0, 0.28, 0.05, 0];
const REST_LEG: Leg = [0.03, 0.02, 0.08, 0.06, 0];

export function makePose(s: PoseSpec = {}): Pose {
  const p = new Float32Array(POSE_SIZE);
  const put = (at: number, v: readonly (number | undefined)[], n: number): void => {
    for (let i = 0; i < n; i++) p[at + i] = v[i] ?? 0;
  };
  put(P.spine, s.spine ?? [0, 0, 0], 3);
  put(P.chest, s.chest ?? [0, 0, 0], 3);
  put(P.neck, s.neck ?? [0, 0, 0], 3);
  put(P.armL, s.armL ?? s.arms ?? REST_ARM, 7);
  put(P.armR, s.armR ?? s.arms ?? REST_ARM, 7);
  put(P.legL, s.legL ?? s.legs ?? REST_LEG, 5);
  put(P.legR, s.legR ?? s.legs ?? REST_LEG, 5);
  return p;
}

export function blendPose(out: Pose, target: Pose, k: number, from = 0, to = POSE_SIZE): void {
  for (let i = from; i < to; i++) out[i] = out[i]! + (target[i]! - out[i]!) * k;
}

export const POSES = {
  stand: makePose(),
  relaxed: makePose({ chest: [0.05, 0, 0], neck: [0.05, 0, 0] }),
  armsCrossed: makePose({ arms: [0.12, -0.72, 0.68, -0.55, 1.85, 0.1, 0], chest: [-0.03, 0, 0] }),
  handsOnHips: makePose({ arms: [0.72, -0.68, -0.12, -0.6, 1.5, 0.3, 0] }),
  shrug: makePose({ arms: [0.55, -0.6, 0.55, 0.7, 1.55, -0.4, 0], neck: [-0.05, 0, 0.18] }),
  wave: makePose({ armR: [0.82, 0.35, 0.3, 0.9, 1.7, 0, 0] }),
  scratchHead: makePose({ armR: [0.62, 0.42, 0.62, 0.2, 2.3, 0.3, 0], neck: [0.18, 0.12, 0.14] }),
  checkWatch: makePose({ armL: [0.2, -0.45, 0.86, -0.5, 1.55, 0, 0], neck: [0.42, 0.22, 0] }),
  point: makePose({ armR: [0.12, -0.02, 0.99, 0, 0.08, 0, 0] }),
  facepalm: makePose({ armR: [0.3, 0.12, 0.93, -0.35, 2.35, 0.2, 0], neck: [0.5, 0, 0] }),
  handsUp: makePose({ arms: [0.72, 0.62, 0.3, 0.7, 0.95, 0, 0], chest: [-0.06, 0, 0] }),
  guard: makePose({ arms: [0.32, -0.5, 0.78, -0.25, 2.05, 0, 0], spine: [0.14, 0, 0], chest: [0.1, 0, 0], neck: [0.12, 0, 0] }),
  cower: makePose({
    arms: [0.3, 0.42, 0.86, 0, 2.3, 0.2, 0],
    spine: [0.42, 0, 0],
    chest: [0.35, 0, 0],
    neck: [0.45, 0, 0],
    legs: [0.7, 0.08, 0.05, 1.15, 0.3],
  }),
  windmillA: makePose({ armL: [0.85, 0.5, 0.2, 0.2, 0.35, 0, 0], armR: [0.85, -0.45, -0.1, 0.2, 0.35, 0, 0] }),
  windmillB: makePose({ armL: [0.85, -0.45, -0.1, 0.2, 0.35, 0, 0], armR: [0.85, 0.5, 0.2, 0.2, 0.35, 0, 0] }),

  // Falling: reach for the ground on the side we are falling toward.
  fallForward: makePose({
    arms: [0.42, 0.05, 0.95, 0.1, 0.55, -0.6, 0],
    spine: [-0.08, 0, 0],
    chest: [-0.12, 0, 0],
    neck: [-0.5, 0, 0],
    legs: [0.25, 0.1, 0, 0.55, 0.2],
  }),
  fallBack: makePose({
    arms: [0.72, -0.62, -0.18, 0.3, 0.45, -0.5, 0],
    spine: [0.4, 0, 0],
    chest: [0.3, 0, 0],
    neck: [0.65, 0, 0],
    legs: [0.95, 0.12, 0.05, 0.85, 0],
  }),
  fallLeft: makePose({
    armL: [0.95, -0.15, 0.2, 0.1, 0.4, -0.4, 0],
    armR: [0.4, -0.2, 0.85, 0, 1.3, 0, 0],
    spine: [0.12, 0, 0.18],
    neck: [0.15, 0, 0.4],
    legs: [0.5, 0.12, 0, 0.7, 0],
  }),
  fallRight: makePose({
    armR: [0.95, -0.15, 0.2, 0.1, 0.4, -0.4, 0],
    armL: [0.4, -0.2, 0.85, 0, 1.3, 0, 0],
    spine: [0.12, 0, -0.18],
    neck: [0.15, 0, -0.4],
    legs: [0.5, 0.12, 0, 0.7, 0],
  }),
  airA: makePose({
    armL: [0.8, 0.5, 0.35, 0, 0.5, 0, 0],
    armR: [0.8, -0.2, -0.1, 0, 0.9, 0, 0],
    chest: [-0.1, 0.15, 0],
    neck: [-0.2, 0, 0],
    legL: [0.95, 0.2, 0, 0.9, 0.3],
    legR: [-0.1, 0.2, 0, 0.7, 0.4],
  }),
  airB: makePose({
    armL: [0.8, -0.2, -0.1, 0, 0.9, 0, 0],
    armR: [0.8, 0.5, 0.35, 0, 0.5, 0, 0],
    chest: [-0.1, -0.15, 0],
    neck: [-0.2, 0, 0],
    legL: [-0.1, 0.2, 0, 0.7, 0.4],
    legR: [0.95, 0.2, 0, 0.9, 0.3],
  }),

  // On the floor.
  curl: makePose({
    arms: [0.3, -0.5, 0.85, -0.5, 1.9, 0.2, 0],
    spine: [0.42, 0, 0],
    chest: [0.35, 0, 0],
    neck: [0.5, 0, 0],
    legs: [1.35, 0.05, 0, 1.6, 0.1],
  }),
  clutchHead: makePose({
    arms: [0.35, 0.5, 0.8, 0.1, 2.3, 0.2, 0],
    spine: [0.35, 0, 0],
    chest: [0.25, 0, 0],
    neck: [0.45, 0, 0],
    legs: [1.05, 0.08, 0, 1.3, 0.1],
  }),
  sprawl: makePose({ arms: [0.85, -0.45, 0.1, 0.1, 0.5, 0, 0], legs: [0.1, 0.22, 0.1, 0.25, 0.2] }),

  // Getting up.
  sitUp: makePose({
    arms: [0.55, -0.8, -0.25, 0.3, 0.25, -0.7, 0],
    spine: [0.4, 0, 0],
    chest: [0.3, 0, 0],
    neck: [0.2, 0, 0],
    legs: [1.25, 0.15, 0.05, 1.75, 0.1],
  }),
  pushUp: makePose({
    arms: [0.38, -0.35, 0.85, 0.1, 0.45, -0.9, 0],
    spine: [0.05, 0, 0],
    chest: [-0.05, 0, 0],
    neck: [-0.35, 0, 0],
    legs: [1.2, 0.12, 0, 1.7, -0.2],
  }),
  crouch: makePose({
    arms: [0.35, -0.75, 0.5, 0, 0.75, 0, 0],
    spine: [0.35, 0, 0],
    chest: [0.25, 0, 0],
    neck: [-0.15, 0, 0],
    legs: [1.3, 0.12, 0.05, 1.7, 0.4],
  }),
} satisfies Record<string, Pose>;
export type PoseName = keyof typeof POSES;

const _d = new Vector3();
const _q = new Quaternion();
const AX = new Vector3(1, 0, 0);
const AY = new Vector3(0, 1, 0);
const AZ = new Vector3(0, 0, 1);

/** Yaw, then pitch, then roll. */
export function torsoRotation(p: Pose, at: number, out: Quaternion): Quaternion {
  out.setFromAxisAngle(AY, p[at + 1]!);
  out.multiply(_q.setFromAxisAngle(AX, p[at]!));
  return out.multiply(_q.setFromAxisAngle(AZ, p[at + 2]!));
}

/** Shoulder rotation taking the bind direction to the pose direction, plus twist. */
export function shoulderRotation(
  p: Pose,
  at: number,
  side: 1 | -1,
  bindDir: Vector3,
  out: Quaternion,
): Quaternion {
  _d.set(p[at]! * side, p[at + 1]!, p[at + 2]!);
  if (_d.lengthSq() < 1e-6) _d.copy(bindDir);
  _d.normalize();
  out.setFromUnitVectors(bindDir, _d);
  return out.premultiply(_q.setFromAxisAngle(_d, p[at + 3]! * side));
}

export function hipRotation(p: Pose, at: number, side: 1 | -1, out: Quaternion): Quaternion {
  out.setFromAxisAngle(AZ, p[at + 1]! * side);
  out.multiply(_q.setFromAxisAngle(AX, -p[at]!));
  return out.multiply(_q.setFromAxisAngle(AY, p[at + 2]! * side));
}
