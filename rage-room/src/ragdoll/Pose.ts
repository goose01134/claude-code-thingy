import { Quaternion, Vector3 } from 'three';
import { ARM_BIND_ANGLE } from './BodyPlan.ts';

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

/**
 * Describes an arm by where the upper arm and the forearm point, each as
 * [outward, up, forward] in the chest frame. The shoulder twist and elbow angle that
 * achieve it are solved here, once, so poses can be written the way you would draw them.
 */
function reach(upper: V3, fore: V3, wristBend = 0, wristTwist = 0): Arm {
  const u = new Vector3(...upper).normalize();
  const f = new Vector3(...fore).normalize();
  const bind = new Vector3(Math.sin(ARM_BIND_ANGLE), -Math.cos(ARM_BIND_ANGLE), 0);
  const elbow = Math.acos(Math.min(1, Math.max(-1, u.dot(f))));
  // Untwisted, the elbow folds toward this direction.
  const natural = new Vector3(0, 0, 1).applyQuaternion(new Quaternion().setFromUnitVectors(bind, u));
  const wanted = f.addScaledVector(u, -u.dot(f));
  let twist = 0;
  if (wanted.lengthSq() > 1e-5) {
    wanted.normalize();
    twist = Math.atan2(natural.clone().cross(wanted).dot(u), natural.dot(wanted));
  }
  return [u.x, u.y, u.z, twist, elbow, wristBend, wristTwist];
}

const REST_ARM: Arm = [0.17, -0.98, 0.05, 0, 0.28, 0.05, 0];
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

  // Office life.
  armsCrossed: makePose({
    armL: reach([0.3, -0.9, 0.38], [-0.9, 0.22, 0.4]),
    armR: reach([0.3, -0.9, 0.3], [-0.92, 0.02, 0.5]),
    chest: [-0.04, 0, 0],
  }),
  handsOnHips: makePose({ arms: reach([0.8, -0.6, -0.3], [-0.68, -0.6, 0.42], 0.3) }),
  shrug: makePose({ arms: reach([0.42, -0.86, 0.28], [0.72, 0.42, 0.55], -0.5), neck: [-0.05, 0, 0.2] }),
  wave: makePose({ armR: reach([0.86, 0.12, 0.32], [0.16, 0.98, 0.12]) }),
  scratchHead: makePose({ armR: reach([0.75, 0.42, 0.36], [-0.72, 0.68, -0.05], 0.3), neck: [0.16, 0.1, 0.16] }),
  checkWatch: makePose({ armL: reach([0.22, -0.7, 0.62], [-0.82, 0.32, 0.4]), neck: [0.42, 0.22, 0] }),
  point: makePose({ armR: reach([0.1, 0.02, 1], [0, 0.06, 1]) }),
  facepalm: makePose({ armR: reach([0.25, -0.2, 0.95], [-0.42, 0.88, -0.36], 0.2), neck: [0.5, 0, 0] }),
  talkA: makePose({ armL: reach([0.35, -0.85, 0.35], [0.2, 0.3, 0.9], -0.3), armR: reach([0.25, -0.92, 0.2], [0.1, -0.35, 0.85]) }),
  talkB: makePose({ armR: reach([0.35, -0.85, 0.35], [0.2, 0.35, 0.9], -0.3), armL: reach([0.25, -0.92, 0.2], [0.05, -0.2, 0.9]) }),
  shakeFist: makePose({ armR: reach([0.5, -0.3, 0.72], [0.05, 0.96, 0.24]), neck: [-0.08, 0, 0], chest: [-0.06, 0, 0] }),
  dustOff: makePose({
    armL: reach([0.3, -0.85, 0.42], [-0.72, 0.25, 0.42], 0.3),
    armR: reach([0.3, -0.88, 0.36], [-0.62, 0.05, 0.6], 0.3),
    neck: [0.4, 0, 0],
  }),
  cheer: makePose({ arms: reach([0.5, 0.82, 0.2], [0.16, 0.98, 0.06]), chest: [-0.1, 0, 0], neck: [-0.15, 0, 0] }),

  // Fear.
  handsUp: makePose({ arms: reach([0.78, 0.18, 0.3], [0.14, 0.97, 0.18]), chest: [-0.06, 0, 0] }),
  beg: makePose({ arms: reach([0.18, -0.72, 0.68], [-0.38, 0.72, 0.5]), spine: [0.12, 0, 0], neck: [-0.12, 0, 0] }),
  guard: makePose({
    arms: reach([0.32, -0.5, 0.8], [-0.36, 0.92, 0.12]),
    spine: [0.14, 0, 0],
    chest: [0.1, 0, 0],
    neck: [0.12, 0, 0],
  }),
  cower: makePose({
    arms: reach([0.46, 0.36, 0.8], [-0.64, 0.7, -0.26], 0.2),
    spine: [0.42, 0, 0],
    chest: [0.35, 0, 0],
    neck: [0.45, 0, 0],
    legs: [0.7, 0.08, 0.05, 1.15, 0.3],
  }),
  windmillA: makePose({
    armL: reach([0.85, 0.5, 0.2], [0.72, 0.68, 0.3]),
    armR: reach([0.85, -0.45, -0.1], [0.85, -0.3, 0.25]),
  }),
  windmillB: makePose({
    armL: reach([0.85, -0.45, -0.1], [0.85, -0.3, 0.25]),
    armR: reach([0.85, 0.5, 0.2], [0.72, 0.68, 0.3]),
  }),

  // Falling: reach for the ground on the side we are falling toward.
  fallForward: makePose({
    arms: reach([0.42, 0.02, 0.95], [0.12, 0.3, 0.95], -0.6),
    spine: [-0.08, 0, 0],
    chest: [-0.12, 0, 0],
    neck: [-0.5, 0, 0],
    legs: [0.25, 0.1, 0, 0.55, 0.2],
  }),
  fallBack: makePose({
    arms: reach([0.66, -0.66, -0.3], [0.5, -0.82, 0.12], -0.5),
    spine: [0.4, 0, 0],
    chest: [0.3, 0, 0],
    neck: [0.65, 0, 0],
    legs: [0.95, 0.12, 0.05, 0.85, 0],
  }),
  fallLeft: makePose({
    armL: reach([0.95, -0.15, 0.2], [0.85, -0.1, 0.5], -0.4),
    armR: reach([0.4, -0.3, 0.85], [-0.5, 0.3, 0.8]),
    spine: [0.12, 0, 0.18],
    neck: [0.15, 0, 0.4],
    legs: [0.5, 0.12, 0, 0.7, 0],
  }),
  fallRight: makePose({
    armR: reach([0.95, -0.15, 0.2], [0.85, -0.1, 0.5], -0.4),
    armL: reach([0.4, -0.3, 0.85], [-0.5, 0.3, 0.8]),
    spine: [0.12, 0, -0.18],
    neck: [0.15, 0, -0.4],
    legs: [0.5, 0.12, 0, 0.7, 0],
  }),
  airA: makePose({
    armL: reach([0.8, 0.5, 0.35], [0.5, 0.8, 0.3]),
    armR: reach([0.85, -0.3, -0.1], [0.5, -0.1, 0.85]),
    chest: [-0.1, 0.15, 0],
    neck: [-0.2, 0, 0],
    legL: [0.95, 0.2, 0, 0.9, 0.3],
    legR: [-0.1, 0.2, 0, 0.7, 0.4],
  }),
  airB: makePose({
    armL: reach([0.85, -0.3, -0.1], [0.5, -0.1, 0.85]),
    armR: reach([0.8, 0.5, 0.35], [0.5, 0.8, 0.3]),
    chest: [-0.1, -0.15, 0],
    neck: [-0.2, 0, 0],
    legL: [-0.1, 0.2, 0, 0.7, 0.4],
    legR: [0.95, 0.2, 0, 0.9, 0.3],
  }),

  // On the floor.
  curl: makePose({
    arms: reach([0.3, -0.72, 0.62], [-0.72, 0.1, 0.68], 0.2),
    spine: [0.42, 0, 0],
    chest: [0.35, 0, 0],
    neck: [0.5, 0, 0],
    legs: [1.35, 0.05, 0, 1.6, 0.1],
  }),
  clutchHead: makePose({
    arms: reach([0.52, 0.4, 0.74], [-0.58, 0.76, -0.28], 0.2),
    spine: [0.35, 0, 0],
    chest: [0.25, 0, 0],
    neck: [0.45, 0, 0],
    legs: [1.05, 0.08, 0, 1.3, 0.1],
  }),
  sprawl: makePose({
    arms: reach([0.85, -0.45, 0.1], [0.75, -0.1, 0.6]),
    legs: [0.1, 0.22, 0.1, 0.25, 0.2],
  }),

  // Getting up.
  sitUp: makePose({
    arms: reach([0.52, -0.78, -0.3], [0.42, -0.9, -0.02], -0.7),
    spine: [0.4, 0, 0],
    chest: [0.3, 0, 0],
    neck: [0.2, 0, 0],
    legs: [1.25, 0.15, 0.05, 1.75, 0.1],
  }),
  pushUp: makePose({
    arms: reach([0.45, -0.38, 0.8], [0.0, 0.0, 1], -0.9),
    spine: [0.05, 0, 0],
    chest: [-0.05, 0, 0],
    neck: [-0.35, 0, 0],
    legs: [1.2, 0.12, 0, 1.7, -0.2],
  }),
  crouch: makePose({
    arms: reach([0.32, -0.8, 0.45], [0.05, -0.3, 0.95]),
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
