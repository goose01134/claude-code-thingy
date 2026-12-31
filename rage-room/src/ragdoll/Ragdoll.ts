import { Quaternion, Vector3 } from 'three';
import { J, type Jolt } from '../physics/jolt.ts';
import type { BodyOwner, PhysBody } from '../physics/PhysBody.ts';
import { Layer, type PhysicsWorld } from '../physics/PhysicsWorld.ts';
import * as shapes from '../physics/shapes.ts';
import { clamp01 } from '../core/mathx.ts';
import { Bone, BONE_COUNT, BONE_PARENT, type BodyPlan, capsuleRotation } from './BodyPlan.ts';
import { hipRotation, P, type Pose, shoulderRotation, torsoRotation } from './Pose.ts';

/** Player-adjustable ragdoll physics. Multipliers around 1. */
export interface RagdollTuning {
  /** How hard muscles can pull. */
  strength: number;
  /** How tightly joints hold their pose while conscious. */
  stiffness: number;
  /** Joint friction while limp: 0 = wet noodle, 2 = stuffed toy. */
  limpness: number;
  mass: number;
  bounce: number;
  /** How well characters keep their footing. */
  balance: number;
  /** How quickly they get back up. */
  recovery: number;
}

export const DEFAULT_TUNING: RagdollTuning = {
  strength: 1,
  stiffness: 1,
  limpness: 1,
  mass: 1,
  bounce: 1,
  balance: 1,
  recovery: 1,
};

/** Stiffness (N*m/rad), damping (N*m*s/rad), torque limit (N*m), limp friction (N*m). */
interface Muscle {
  k: number;
  d: number;
  max: number;
  limp: number;
}
const M = (k: number, d: number, max: number, limp: number): Muscle => ({ k, d, max, limp });

const MUSCLES: Muscle[] = [
  M(900, 70, 260, 9), // spine
  M(700, 55, 220, 8), // chest
  M(70, 5, 45, 2.6), // neck
  M(95, 8, 80, 1.6), // shoulder L
  M(55, 4, 55, 0.9), // elbow L
  M(9, 0.6, 9, 0.35), // wrist L
  M(95, 8, 80, 1.6),
  M(55, 4, 55, 0.9),
  M(9, 0.6, 9, 0.35),
  M(520, 42, 260, 5), // hip L
  M(420, 32, 230, 2.6), // knee L
  M(130, 9, 90, 1.4), // ankle L
  M(520, 42, 260, 5),
  M(420, 32, 230, 2.6),
  M(130, 9, 90, 1.4),
];

export const MuscleGroup = { Core: 0, Neck: 1, ArmL: 2, ArmR: 3, LegL: 4, LegR: 5 } as const;
const JOINT_GROUP = [0, 0, 1, 2, 2, 2, 3, 3, 3, 4, 4, 4, 5, 5, 5] as const;

interface Joint {
  ball: Jolt.SwingTwistConstraint | null;
  hinge: Jolt.HingeConstraint | null;
  constraint: Jolt.TwoBodyConstraint;
  motors: Jolt.MotorSettings[];
  on: boolean;
  /** Last effective tone sent to Jolt, to skip redundant writes. */
  sent: number;
  friction: number;
}

let groupFilter: Jolt.GroupFilterTable | null = null;
let nextGroupId = 1;

function filter(): Jolt.GroupFilterTable {
  if (groupFilter) return groupFilter;
  const f = new J.GroupFilterTable(BONE_COUNT);
  f.AddRef();
  for (let i = 1; i < BONE_COUNT; i++) f.DisableCollision(i, BONE_PARENT[i]!);
  // Neighbours that overlap at joint extremes and would only fight the solver.
  f.DisableCollision(Bone.Pelvis, Bone.Chest);
  f.DisableCollision(Bone.ThighL, Bone.ThighR);
  f.DisableCollision(Bone.FootL, Bone.FootR);
  f.DisableCollision(Bone.ShinL, Bone.FootR);
  f.DisableCollision(Bone.ShinR, Bone.FootL);
  return (groupFilter = f);
}

/** Sixteen rigid bodies, fifteen joints, and the muscles that move them. */
export class Ragdoll implements BodyOwner {
  readonly kind = 'ragdoll';
  readonly world: PhysicsWorld;
  readonly plan: BodyPlan;
  readonly parts: PhysBody[] = [];
  readonly tuning: RagdollTuning;
  readonly mass: number;
  private readonly joints: Joint[] = [];
  /** Muscle tone per group, 0 = limp, 1 = fully braced. */
  readonly tone = new Float32Array(6).fill(1);
  /** Temporary weakness per joint from recent hits, 0..1. */
  readonly weak = new Float32Array(15);
  readonly com = new Vector3();
  readonly comVel = new Vector3();
  owner: unknown = null;

  constructor(
    world: PhysicsWorld,
    plan: BodyPlan,
    position: Vector3,
    yaw: number,
    tuning: RagdollTuning,
  ) {
    this.world = world;
    this.plan = plan;
    this.tuning = tuning;
    const group = nextGroupId++;
    const rot = new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), yaw);
    const zero = new Vector3();
    let mass = 0;

    plan.bones.forEach((def, i) => {
      let shape: Jolt.Shape;
      const sh = def.shape;
      if (sh.type === 'box') shape = shapes.box(sh.half.x, sh.half.y, sh.half.z, sh.round);
      else if (sh.type === 'sphere') shape = shapes.sphere(sh.radius);
      else {
        shape = shapes.placed(
          shapes.capsule(sh.halfHeight, sh.radius),
          zero,
          capsuleRotation(sh.dir),
        );
      }
      const isFoot = i === Bone.FootL || i === Bone.FootR;
      const body = world.addBody({
        shape,
        position: def.center.clone().applyQuaternion(rot).add(position),
        rotation: rot,
        layer: Layer.Ragdoll,
        surface: 'flesh',
        mass: def.mass * tuning.mass,
        friction: isFoot ? 1.0 : 0.72,
        restitution: 0.04 * tuning.bounce,
        linearDamping: 0.05,
        angularDamping: 0.35,
        inertiaScale: def.inertiaScale,
        maxAngularVelocity: 26,
        group: { filter: filter(), id: group, sub: i },
      });
      body.owner = this;
      body.tag = i;
      mass += body.mass;
      this.parts.push(body);
    });
    this.mass = mass;

    for (const def of plan.joints) {
      const a = this.parts[def.parent]!;
      const b = this.parts[def.child]!;
      const w = (v: Vector3): Vector3 => v.clone().applyQuaternion(rot);
      const pos = w(def.pos).add(position);
      let joint: Joint;
      if (def.type === 'ball') {
        const s = new J.SwingTwistConstraintSettings();
        s.mSpace = J.EConstraintSpace_WorldSpace;
        const rp = world.r(pos);
        s.mPosition1 = rp;
        s.mPosition2 = rp;
        const toCenter = new Quaternion().setFromUnitVectors(def.axis, def.center);
        s.mTwistAxis1 = world.v(w(def.center));
        s.mPlaneAxis1 = world.v(w(def.plane.clone().applyQuaternion(toCenter)));
        s.mTwistAxis2 = world.v(w(def.axis));
        s.mPlaneAxis2 = world.v(w(def.plane));
        s.mPlaneHalfConeAngle = def.swingPlane;
        s.mNormalHalfConeAngle = def.swingNormal;
        s.mTwistMinAngle = -def.twist;
        s.mTwistMaxAngle = def.twist;
        const c = J.castObject(s.Create(a.body, b.body), J.SwingTwistConstraint);
        J.destroy(s);
        joint = {
          ball: c,
          hinge: null,
          constraint: c,
          motors: [c.GetSwingMotorSettings(), c.GetTwistMotorSettings()],
          on: false,
          sent: -1,
          friction: -1,
        };
      } else {
        const s = new J.HingeConstraintSettings();
        s.mSpace = J.EConstraintSpace_WorldSpace;
        const rp = world.r(pos);
        s.mPoint1 = rp;
        s.mPoint2 = rp;
        const ax = world.v(w(def.axis));
        s.mHingeAxis1 = ax;
        s.mHingeAxis2 = ax;
        const nr = world.v(w(def.normal));
        s.mNormalAxis1 = nr;
        s.mNormalAxis2 = nr;
        s.mLimitsMin = def.min;
        s.mLimitsMax = def.max;
        s.mLimitsSpringSettings.mFrequency = 14;
        s.mLimitsSpringSettings.mDamping = 1;
        const c = J.castObject(s.Create(a.body, b.body), J.HingeConstraint);
        J.destroy(s);
        joint = {
          ball: null,
          hinge: c,
          constraint: c,
          motors: [c.GetMotorSettings()],
          on: false,
          sent: -1,
          friction: -1,
        };
      }
      joint.constraint.AddRef();
      for (const m of joint.motors) m.mSpringSettings.mMode = J.ESpringMode_StiffnessAndDamping;
      world.system.AddConstraint(joint.constraint);
      this.joints.push(joint);
    }
    this.updateMassCentre();
  }

  part(b: number): PhysBody {
    return this.parts[b]!;
  }

  updateMassCentre(): void {
    this.com.set(0, 0, 0);
    this.comVel.set(0, 0, 0);
    for (const p of this.parts) {
      this.com.addScaledVector(p.pos, p.mass);
      this.comVel.addScaledVector(p.vel, p.mass);
    }
    this.com.divideScalar(this.mass);
    this.comVel.divideScalar(this.mass);
  }

  /** Sends pose targets to the joint motors. */
  drive(pose: Pose): void {
    const plan = this.plan;
    this.target(0, torsoRotation(pose, P.spine, _q));
    this.target(1, torsoRotation(pose, P.chest, _q));
    this.target(2, torsoRotation(pose, P.neck, _q));
    for (const side of [1, -1] as const) {
      const at = side === 1 ? P.armL : P.armR;
      const j = side === 1 ? 3 : 6;
      _bind.set(plan.armDirL.x * side, plan.armDirL.y, plan.armDirL.z);
      this.target(j, shoulderRotation(pose, at, side, _bind, _q));
      this.hinge(j + 1, pose[at + 4]!);
      // Wrist: bend about the hinge axis, twist about the forearm.
      _axis.copy(_bind).cross(_z).normalize();
      _q.setFromAxisAngle(_axis, pose[at + 5]!);
      _q.multiply(_q2.setFromAxisAngle(_bind, pose[at + 6]! * side));
      this.target(j + 2, _q);
    }
    for (const side of [1, -1] as const) {
      const at = side === 1 ? P.legL : P.legR;
      const j = side === 1 ? 9 : 12;
      this.target(j, hipRotation(pose, at, side, _q));
      this.hinge(j + 1, pose[at + 3]!);
      this.target(j + 2, _q.setFromAxisAngle(_x, pose[at + 4]!));
    }
  }

  /** Direct joint targets, used by leg IK. Joint index = child bone index - 1. */
  target(joint: number, rel: Quaternion): void {
    this.joints[joint]!.ball!.SetTargetOrientationBS(this.world.q(rel));
  }
  hinge(joint: number, angle: number): void {
    this.joints[joint]!.hinge!.SetTargetAngle(angle);
  }

  /** Pushes tone, weakness and tuning into the motors. Cheap when nothing changed. */
  applyMuscles(): void {
    const t = this.tuning;
    for (let i = 0; i < 15; i++) {
      const j = this.joints[i]!;
      const m = MUSCLES[i]!;
      const tone = clamp01(this.tone[JOINT_GROUP[i]!]! * (1 - this.weak[i]!));
      const on = tone > 0.03 && t.strength > 0.03;
      if (on !== j.on) {
        j.on = on;
        const st = on ? J.EMotorState_Position : J.EMotorState_Off;
        if (j.ball) {
          j.ball.SetSwingMotorState(st);
          j.ball.SetTwistMotorState(st);
        } else j.hinge!.SetMotorState(st);
        j.sent = -1;
      }
      if (on) {
        const key = tone * 1000 + t.strength * 7 + t.stiffness * 3;
        if (Math.abs(key - j.sent) > 4) {
          j.sent = key;
          for (const mm of j.motors) {
            const sp = mm.mSpringSettings;
            sp.mStiffness = m.k * tone * t.stiffness;
            sp.mDamping = m.d * (0.35 + 0.65 * tone) * Math.sqrt(t.stiffness);
            const lim = m.max * tone * t.strength;
            mm.mMinTorqueLimit = -lim;
            mm.mMaxTorqueLimit = lim;
          }
        }
      }
      const fr = m.limp * t.limpness;
      if (Math.abs(fr - j.friction) > 0.01) {
        j.friction = fr;
        if (j.ball) j.ball.SetMaxFrictionTorque(fr);
        else j.hinge!.SetMaxFrictionTorque(fr);
      }
    }
  }

  setTone(core: number, neck: number, arms: number, legs: number): void {
    this.tone[0] = core;
    this.tone[1] = neck;
    this.tone[2] = this.tone[3] = arms;
    this.tone[4] = this.tone[5] = legs;
  }

  /**
   * Delivers a blow. A light part can only absorb so much speed before the rest of
   * the limb has to come along, so the excess travels up the skeleton. Without this,
   * a solid kick to a 1.5 kg foot would leave at 60 m/s and tear the joint open.
   */
  strike(bone: number, dir: Vector3, impulse: number, point?: Vector3): void {
    let left = impulse;
    for (let b = bone; b >= 0 && left > 0.01; b = BONE_PARENT[b]!) {
      const part = this.parts[b]!;
      const cap = b <= Bone.Chest ? Math.max(left * 0.45, part.mass * 7) : part.mass * 8;
      const j = b === Bone.Pelvis ? left : Math.min(left, cap);
      part.impulse(_a.copy(dir).multiplyScalar(j), b === bone ? point : undefined);
      left -= j;
    }
  }

  /** Relaxes the muscles around a struck bone so the hit reads on the body. */
  weaken(bone: number, amount: number): void {
    const add = (j: number, a: number): void => {
      if (j >= 0) this.weak[j] = Math.min(1, Math.max(this.weak[j]!, a));
    };
    add(bone - 1, amount);
    const parent = BONE_PARENT[bone]!;
    if (parent > 0) add(parent - 1, amount * 0.7);
    for (let i = 1; i < BONE_COUNT; i++) if (BONE_PARENT[i] === bone) add(i - 1, amount * 0.8);
  }

  recoverWeakness(dt: number): void {
    const k = Math.exp(-3.2 * dt);
    for (let i = 0; i < 15; i++) this.weak[i] = this.weak[i]! * k;
  }

  /** Largest gap between joint anchors, in metres. Should stay within a few mm. */
  worstJointGap(): number {
    let worst = 0;
    this.plan.joints.forEach((def) => {
      const a = this.parts[def.parent]!;
      const b = this.parts[def.child]!;
      _a.copy(def.pos).sub(this.plan.bones[def.parent]!.center).applyQuaternion(a.quat).add(a.pos);
      _b.copy(def.pos).sub(this.plan.bones[def.child]!.center).applyQuaternion(b.quat).add(b.pos);
      worst = Math.max(worst, _a.distanceTo(_b));
    });
    return worst;
  }

  /** World point to bind-pose space of the given bone, for stains that stick to clothing. */
  toBind(bone: number, world: Vector3, out: Vector3): Vector3 {
    const p = this.parts[bone]!;
    return out
      .copy(world)
      .sub(p.pos)
      .applyQuaternion(_q2.copy(p.quat).invert())
      .add(this.plan.bones[bone]!.center);
  }

  /** Puts the whole body back into its bind pose at a location. */
  place(position: Vector3, yaw: number): void {
    const rot = _q2.setFromAxisAngle(_y, yaw).clone();
    this.parts.forEach((p, i) => {
      _a.copy(this.plan.bones[i]!.center).applyQuaternion(rot).add(position);
      p.teleport(_a, rot);
    });
    for (const j of this.joints) j.constraint.ResetWarmStart();
    this.weak.fill(0);
    this.updateMassCentre();
  }

  wake(): void {
    for (const p of this.parts) p.wake();
  }

  isAwake(): boolean {
    return this.parts[0]!.isAwake();
  }

  destroy(): void {
    for (const j of this.joints) {
      this.world.system.RemoveConstraint(j.constraint);
      j.constraint.Release();
    }
    this.joints.length = 0;
    for (const p of this.parts) this.world.removeBody(p);
  }
}

const _q = new Quaternion();
const _q2 = new Quaternion();
const _a = new Vector3();
const _b = new Vector3();
const _bind = new Vector3();
const _axis = new Vector3();
const _x = new Vector3(1, 0, 0);
const _y = new Vector3(0, 1, 0);
const _z = new Vector3(0, 0, 1);
