import { Quaternion, Vector3 } from 'three';

/**
 * The humanoid blueprint: bone positions, collision volumes, masses and joint
 * limits. The physics rig and the visual mesh are both generated from this, so
 * what you see is what collides.
 *
 * Bind pose is an A-pose facing +Z with +Y up; the character's left is +X. Every
 * body has identity rotation in the bind pose, which keeps pose math simple: a
 * joint target is just "child rotation relative to parent".
 */

export const Bone = {
  Pelvis: 0,
  Spine: 1,
  Chest: 2,
  Head: 3,
  UpperArmL: 4,
  ForeArmL: 5,
  HandL: 6,
  UpperArmR: 7,
  ForeArmR: 8,
  HandR: 9,
  ThighL: 10,
  ShinL: 11,
  FootL: 12,
  ThighR: 13,
  ShinR: 14,
  FootR: 15,
} as const;
export type BoneId = (typeof Bone)[keyof typeof Bone];

export const BONE_COUNT = 16;

export const BONE_NAMES = [
  'pelvis',
  'belly',
  'chest',
  'head',
  'left arm',
  'left forearm',
  'left hand',
  'right arm',
  'right forearm',
  'right hand',
  'left thigh',
  'left shin',
  'left foot',
  'right thigh',
  'right shin',
  'right foot',
] as const;

export const BONE_PARENT = [-1, 0, 1, 2, 2, 4, 5, 2, 7, 8, 0, 10, 11, 0, 13, 14] as const;

export interface BuildParams {
  /** Overall height in metres. */
  height: number;
  /** Total mass in kg. */
  mass: number;
  /** Limb and torso thickness multiplier. */
  bulk: number;
  /** Extra belly, 0..1. */
  belly: number;
  /** Head size multiplier. */
  head: number;
  /** Shoulder width multiplier. */
  shoulders: number;
}

export const DEFAULT_BUILD: BuildParams = {
  height: 1.78,
  mass: 76,
  bulk: 1,
  belly: 0,
  head: 1,
  shoulders: 1,
};

export type BoneShape =
  | { type: 'box'; half: Vector3; round: number }
  | { type: 'capsule'; halfHeight: number; radius: number; dir: Vector3 }
  | { type: 'sphere'; radius: number };

export interface BoneDef {
  /** Centre of mass in bind space. */
  center: Vector3;
  shape: BoneShape;
  mass: number;
  inertiaScale: number;
}

export interface BallJoint {
  type: 'ball';
  parent: BoneId;
  child: BoneId;
  pos: Vector3;
  /** Child bone direction in bind pose; the twist axis. */
  axis: Vector3;
  /** Where the middle of the swing cone points, relative to the parent. */
  center: Vector3;
  plane: Vector3;
  /** Half cone toward the plane axis, and perpendicular to it. */
  swingPlane: number;
  swingNormal: number;
  twist: number;
}

export interface HingeJoint {
  type: 'hinge';
  parent: BoneId;
  child: BoneId;
  pos: Vector3;
  axis: Vector3;
  normal: Vector3;
  min: number;
  max: number;
}

export type JointDef = BallJoint | HingeJoint;

export interface BodyPlan {
  params: BuildParams;
  scale: number;
  bones: BoneDef[];
  /** Joint i connects bone i+1 to its parent. */
  joints: JointDef[];
  /** Bind-pose landmarks used by the balance controller and the mesh builder. */
  hipL: Vector3;
  hipR: Vector3;
  kneeL: Vector3;
  ankleL: Vector3;
  shoulderL: Vector3;
  elbowL: Vector3;
  wristL: Vector3;
  neck: Vector3;
  armDirL: Vector3;
  thighLen: number;
  shinLen: number;
  upperArmLen: number;
  foreArmLen: number;
  pelvisHeight: number;
  /** Foot body centre relative to the ankle joint. */
  footOffset: Vector3;
  footHalf: Vector3;
}

const D = Math.PI / 180;
const X = new Vector3(1, 0, 0);
const Z = new Vector3(0, 0, 1);

export const ARM_BIND_ANGLE = 41 * D;

const MASS_SHARE = [
  0.145, 0.12, 0.215, 0.07, 0.032, 0.022, 0.011, 0.032, 0.022, 0.011, 0.098, 0.05, 0.02, 0.098,
  0.05, 0.02,
];

export function buildPlan(p: BuildParams): BodyPlan {
  const s = p.height / 1.78;
  const b = p.bulk;
  const V = (x: number, y: number, z: number): Vector3 => new Vector3(x * s, y * s, z * s);

  const hipL = V(0.094 * Math.min(1.25, 0.6 + 0.4 * b), 0.93, 0);
  const kneeL = new Vector3(hipL.x * 1.02, 0.505 * s, 0);
  const ankleL = new Vector3(hipL.x * 1.04, 0.09 * s, 0);
  const shoulderL = V(0.186 * p.shoulders * (0.75 + 0.25 * b), 1.398, 0);
  const armDirL = new Vector3(Math.sin(ARM_BIND_ANGLE), -Math.cos(ARM_BIND_ANGLE), 0);
  const upperArmLen = 0.275 * s;
  const foreArmLen = 0.25 * s;
  const elbowL = shoulderL.clone().addScaledVector(armDirL, upperArmLen);
  const wristL = elbowL.clone().addScaledVector(armDirL, foreArmLen);
  const neck = V(0, 1.475, 0.0);
  const headR = 0.128 * p.head * s;

  const mirror = (v: Vector3): Vector3 => new Vector3(-v.x, v.y, v.z);
  const mid = (a: Vector3, c: Vector3): Vector3 => a.clone().add(c).multiplyScalar(0.5);

  const limb = (a: Vector3, c: Vector3, r: number): BoneShape => ({
    type: 'capsule',
    halfHeight: Math.max(0.01, a.distanceTo(c) / 2 - r * 0.62),
    radius: r,
    dir: c.clone().sub(a).normalize(),
  });

  const footHalf = V(0.046, 0.036, 0.122);
  const footOffset = V(0, -0.054, 0.052);
  const handC = wristL.clone().addScaledVector(armDirL, 0.07 * s);
  const spineC = V(0, 1.135, 0.004 + 0.02 * p.belly);
  const chestC = V(0, 1.325, 0);

  const mk = (center: Vector3, shape: BoneShape, i: number, inertiaScale = 1): BoneDef => ({
    center,
    shape,
    mass: p.mass * MASS_SHARE[i]!,
    inertiaScale,
  });

  const sideShapes = {
    upperArm: limb(shoulderL, elbowL, 0.048 * b * s),
    foreArm: limb(elbowL, wristL, 0.041 * b * s),
    thigh: limb(hipL, kneeL, 0.074 * b * s),
    shin: limb(kneeL, ankleL, 0.052 * b * s),
  };
  const flip = (q: BoneShape): BoneShape => (q.type === 'capsule' ? { ...q, dir: mirror(q.dir) } : q);

  const bones: BoneDef[] = [
    mk(V(0, 0.975, 0), { type: 'box', half: V(0.128 * b, 0.082, 0.092 * b), round: 0.05 * s }, 0, 1.6),
    mk(
      spineC,
      { type: 'box', half: V(0.118 * b, 0.085, (0.082 + 0.05 * p.belly) * b), round: 0.05 * s },
      1,
      1.6,
    ),
    mk(chestC, { type: 'box', half: V(0.152 * b, 0.125, 0.098 * b), round: 0.06 * s }, 2, 1.3),
    mk(V(0, 1.625, 0.012), { type: 'sphere', radius: headR }, 3, 1.6),
    mk(mid(shoulderL, elbowL), sideShapes.upperArm, 4, 1.8),
    mk(mid(elbowL, wristL), sideShapes.foreArm, 5, 2),
    mk(handC, { type: 'capsule', halfHeight: 0.036 * s, radius: 0.04 * s, dir: armDirL.clone() }, 6, 3),
    mk(mirror(mid(shoulderL, elbowL)), flip(sideShapes.upperArm), 7, 1.8),
    mk(mirror(mid(elbowL, wristL)), flip(sideShapes.foreArm), 8, 2),
    mk(mirror(handC), { type: 'capsule', halfHeight: 0.036 * s, radius: 0.04 * s, dir: mirror(armDirL) }, 9, 3),
    mk(mid(hipL, kneeL), sideShapes.thigh, 10, 1.3),
    mk(mid(kneeL, ankleL), sideShapes.shin, 11, 1.6),
    mk(ankleL.clone().add(footOffset), { type: 'box', half: footHalf, round: 0.02 * s }, 12, 2.5),
    mk(mirror(mid(hipL, kneeL)), flip(sideShapes.thigh), 13, 1.3),
    mk(mirror(mid(kneeL, ankleL)), flip(sideShapes.shin), 14, 1.6),
    mk(
      mirror(ankleL).add(footOffset),
      { type: 'box', half: footHalf, round: 0.02 * s },
      15,
      2.5,
    ),
  ];
  const total = bones.reduce((a, q) => a + q.mass, 0);
  for (const q of bones) q.mass *= p.mass / total;

  const up = new Vector3(0, 1, 0);
  const down = new Vector3(0, -1, 0);
  const tilt = (v: Vector3, deg: number): Vector3 => v.clone().applyAxisAngle(X, deg * D);

  const ball = (
    parent: BoneId,
    child: BoneId,
    pos: Vector3,
    axis: Vector3,
    center: Vector3,
    plane: Vector3,
    swingPlane: number,
    swingNormal: number,
    twist: number,
  ): BallJoint => ({
    type: 'ball',
    parent,
    child,
    pos,
    axis,
    center,
    plane,
    swingPlane: swingPlane * D,
    swingNormal: swingNormal * D,
    twist: twist * D,
  });

  // Middle of the shoulder's reach: out to the side, forward, a touch below level.
  const reachL = new Vector3(0.776, -0.1, 0.62).normalize();
  // Hinge axes chosen so a positive angle is always natural flexion.
  const elbowAxisL = armDirL.clone().cross(Z).normalize();
  const elbowAxisR = mirror(armDirL).cross(Z).normalize();

  const joints: JointDef[] = [
    ball(0, 1, V(0, 1.055, -0.012), up, tilt(up, 8), X, 20, 34, 22),
    ball(1, 2, V(0, 1.21, -0.012), up, tilt(up, 6), X, 18, 26, 26),
    ball(2, 3, neck, up, tilt(up, 6), X, 36, 46, 68),
    ball(2, 4, shoulderL, armDirL, reachL, Z, 94, 94, 80),
    { type: 'hinge', parent: 4, child: 5, pos: elbowL, axis: elbowAxisL, normal: Z, min: 0, max: 145 * D },
    ball(5, 6, wristL, armDirL, armDirL, Z, 50, 28, 60),
    ball(2, 7, mirror(shoulderL), mirror(armDirL), mirror(reachL), Z, 94, 94, 80),
    { type: 'hinge', parent: 7, child: 8, pos: mirror(elbowL), axis: elbowAxisR, normal: Z, min: 0, max: 145 * D },
    ball(8, 9, mirror(wristL), mirror(armDirL), mirror(armDirL), Z, 50, 28, 60),
    ball(0, 10, hipL, down, tilt(down, -42), X, 38, 70, 38),
    { type: 'hinge', parent: 10, child: 11, pos: kneeL, axis: X, normal: Z, min: 0, max: 142 * D },
    ball(11, 12, ankleL, down, tilt(down, 10), X, 16, 38, 18),
    ball(0, 13, mirror(hipL), down, tilt(down, -42), X, 38, 70, 38),
    { type: 'hinge', parent: 13, child: 14, pos: mirror(kneeL), axis: X, normal: Z, min: 0, max: 142 * D },
    ball(14, 15, mirror(ankleL), down, tilt(down, 10), X, 16, 38, 18),
  ];

  return {
    params: p,
    scale: s,
    bones,
    joints,
    hipL,
    hipR: mirror(hipL),
    kneeL,
    ankleL,
    shoulderL,
    elbowL,
    wristL,
    neck,
    armDirL,
    thighLen: hipL.distanceTo(kneeL),
    shinLen: kneeL.distanceTo(ankleL),
    upperArmLen,
    foreArmLen,
    pelvisHeight: 0.975 * s,
    footOffset,
    footHalf,
  };
}

/** Rotation that carries a bone-aligned capsule (+Y) onto `dir`. */
export function capsuleRotation(dir: Vector3): Quaternion {
  return new Quaternion().setFromUnitVectors(new Vector3(0, 1, 0), dir);
}
