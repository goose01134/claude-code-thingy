import type { Vector3 } from 'three';
import { J, type Jolt } from './jolt.ts';
import type { PhysBody } from './PhysBody.ts';
import type { PhysicsWorld } from './PhysicsWorld.ts';

/** Handle to a constraint between two bodies, or a body and the world. */
export class Joint {
  readonly a: PhysBody;
  readonly b: PhysBody | null;
  readonly c: Jolt.TwoBodyConstraint;
  private readonly world: PhysicsWorld;
  alive = true;

  constructor(world: PhysicsWorld, a: PhysBody, b: PhysBody | null, c: Jolt.Constraint) {
    this.world = world;
    this.a = a;
    this.b = b;
    this.c = J.castObject(c, J.TwoBodyConstraint);
    this.c.AddRef();
    world.system.AddConstraint(this.c);
    a.links.add(this);
    b?.links.add(this);
    a.wake();
    b?.wake();
  }

  destroy(): void {
    if (!this.alive) return;
    this.alive = false;
    this.a.links.delete(this);
    this.b?.links.delete(this);
    this.world.system.RemoveConstraint(this.c);
    this.c.Release();
    if (!this.a.removed) this.a.wake();
    if (this.b && !this.b.removed) this.b.wake();
  }
}

const other = (w: PhysicsWorld, b: PhysBody | null): Jolt.Body => (b ? b.body : w.fixed);

/** Ball joint at a world point. */
export function ballJoint(w: PhysicsWorld, a: PhysBody, b: PhysBody | null, at: Vector3): Joint {
  const s = new J.PointConstraintSettings();
  s.mSpace = J.EConstraintSpace_WorldSpace;
  const p = w.r(at);
  s.mPoint1 = p;
  s.mPoint2 = p;
  const c = s.Create(other(w, b), a.body);
  J.destroy(s);
  return new Joint(w, a, b, c);
}

/** Rope or rod: keeps two world anchor points within [min, max] of each other. */
export function ropeJoint(
  w: PhysicsWorld,
  a: PhysBody,
  pa: Vector3,
  b: PhysBody | null,
  pb: Vector3,
  min: number,
  max: number,
  stretch = 0,
): Joint {
  const s = new J.DistanceConstraintSettings();
  s.mSpace = J.EConstraintSpace_WorldSpace;
  s.mPoint1 = w.r(pb);
  s.mPoint2 = w.r(pa);
  s.mMinDistance = min;
  s.mMaxDistance = max;
  if (stretch > 0) {
    s.mLimitsSpringSettings.mFrequency = stretch;
    s.mLimitsSpringSettings.mDamping = 0.35;
  }
  const c = s.Create(other(w, b), a.body);
  J.destroy(s);
  return new Joint(w, a, b, c);
}

/** Welds two bodies (or a body to the world) where they are. */
export function weldJoint(w: PhysicsWorld, a: PhysBody, b: PhysBody | null): Joint {
  const s = new J.FixedConstraintSettings();
  s.mSpace = J.EConstraintSpace_WorldSpace;
  s.mAutoDetectPoint = true;
  const c = s.Create(other(w, b), a.body);
  J.destroy(s);
  return new Joint(w, a, b, c);
}

export function hingeJoint(
  w: PhysicsWorld,
  a: PhysBody,
  b: PhysBody | null,
  at: Vector3,
  axis: Vector3,
  normal: Vector3,
  min = -Math.PI,
  max = Math.PI,
  friction = 0,
): Joint {
  const s = new J.HingeConstraintSettings();
  s.mSpace = J.EConstraintSpace_WorldSpace;
  const p = w.r(at);
  s.mPoint1 = p;
  s.mPoint2 = p;
  const x = w.v(axis);
  s.mHingeAxis1 = x;
  s.mHingeAxis2 = x;
  const n = w.v(normal);
  s.mNormalAxis1 = n;
  s.mNormalAxis2 = n;
  s.mLimitsMin = min;
  s.mLimitsMax = max;
  s.mMaxFrictionTorque = friction;
  const c = s.Create(other(w, b), a.body);
  J.destroy(s);
  return new Joint(w, a, b, c);
}
