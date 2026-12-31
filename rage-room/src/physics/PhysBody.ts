import { Quaternion, Vector3 } from 'three';
import { J, type Jolt } from './jolt.ts';
import type { PhysicsWorld } from './PhysicsWorld.ts';
import type { Surface } from './surfaces.ts';

/** Anything that owns bodies and wants to hear about impacts implements this. */
export interface BodyOwner {
  kind: string;
}

/**
 * Handle to one rigid body. Keeps the last two physics states so rendering can
 * interpolate, which is what makes slow motion and high refresh rates smooth.
 */
export class PhysBody {
  readonly uid: number;
  readonly body: Jolt.Body;
  readonly id: Jolt.BodyID;
  readonly world: PhysicsWorld;
  readonly dynamic: boolean;
  surface: Surface;
  mass: number;
  owner: BodyOwner | null = null;
  /** Free slot for the owner, e.g. the ragdoll part index. */
  tag = 0;
  removed = false;
  active = false;
  /** Constraints attached to this body. They must go before the body does. */
  readonly links = new Set<{ destroy(): void }>();

  readonly pos = new Vector3();
  readonly quat = new Quaternion();
  readonly prevPos = new Vector3();
  readonly prevQuat = new Quaternion();
  /** Velocity at the end of the last step. */
  readonly vel = new Vector3();
  readonly angVel = new Vector3();

  constructor(
    world: PhysicsWorld,
    uid: number,
    body: Jolt.Body,
    surface: Surface,
    mass: number,
    dynamic: boolean,
  ) {
    this.world = world;
    this.uid = uid;
    this.body = body;
    // GetID() returns a pointer into the body, which stays valid for its lifetime.
    this.id = body.GetID();
    this.surface = surface;
    this.mass = mass;
    this.dynamic = dynamic;
    this.pull();
    this.prevPos.copy(this.pos);
    this.prevQuat.copy(this.quat);
  }

  /** Copies the current simulation state out of WASM. */
  pull(): void {
    const p = this.body.GetPosition();
    this.pos.set(p.GetX(), p.GetY(), p.GetZ());
    const q = this.body.GetRotation();
    this.quat.set(q.GetX(), q.GetY(), q.GetZ(), q.GetW());
    if (this.dynamic) {
      const v = this.body.GetLinearVelocity();
      this.vel.set(v.GetX(), v.GetY(), v.GetZ());
      const w = this.body.GetAngularVelocity();
      this.angVel.set(w.GetX(), w.GetY(), w.GetZ());
    }
  }

  /** Interpolated transform between the last two physics states. */
  sample(alpha: number, outPos: Vector3, outQuat: Quaternion): void {
    if (!this.active && this.prevPos.equals(this.pos)) {
      outPos.copy(this.pos);
      outQuat.copy(this.quat);
      return;
    }
    outPos.lerpVectors(this.prevPos, this.pos, alpha);
    outQuat.slerpQuaternions(this.prevQuat, this.quat, alpha);
  }

  velocityAt(point: Vector3, out: Vector3): Vector3 {
    const rx = point.x - this.pos.x;
    const ry = point.y - this.pos.y;
    const rz = point.z - this.pos.z;
    const w = this.angVel;
    return out.set(
      this.vel.x + w.y * rz - w.z * ry,
      this.vel.y + w.z * rx - w.x * rz,
      this.vel.z + w.x * ry - w.y * rx,
    );
  }

  setVelocity(v: Vector3): void {
    this.vel.copy(v);
    this.body.SetLinearVelocity(this.world.v(v));
    this.wake();
  }

  setAngularVelocity(v: Vector3): void {
    this.angVel.copy(v);
    this.body.SetAngularVelocity(this.world.v(v));
    this.wake();
  }

  addForce(f: Vector3, at?: Vector3): void {
    if (at) this.body.AddForce(this.world.v(f), this.world.r(at));
    else this.body.AddForce(this.world.v(f));
  }

  addTorque(t: Vector3): void {
    this.body.AddTorque(this.world.v(t));
  }

  impulse(j: Vector3, at?: Vector3): void {
    if (!this.dynamic || this.removed) return;
    this.wake();
    if (at) this.body.AddImpulse(this.world.v(j), this.world.r(at));
    else this.body.AddImpulse(this.world.v(j));
  }

  angularImpulse(j: Vector3): void {
    if (!this.dynamic || this.removed) return;
    this.wake();
    this.body.AddAngularImpulse(this.world.v(j));
  }

  wake(): void {
    if (this.dynamic && !this.removed) this.world.bodies.ActivateBody(this.id);
  }

  isAwake(): boolean {
    return this.dynamic && !this.removed && this.body.IsActive();
  }

  /** Hard placement. Only used for spawning and resets, never for interaction. */
  teleport(pos: Vector3, quat: Quaternion, keepVelocity = false): void {
    this.world.bodies.SetPositionAndRotation(
      this.id,
      this.world.r(pos),
      this.world.q(quat),
      J.EActivation_Activate,
    );
    if (!keepVelocity) {
      this.vel.set(0, 0, 0);
      this.angVel.set(0, 0, 0);
      const z = this.world.v(this.vel);
      this.body.SetLinearVelocity(z);
      this.body.SetAngularVelocity(z);
    }
    this.pull();
    this.prevPos.copy(this.pos);
    this.prevQuat.copy(this.quat);
  }

  setLayer(layer: number): void {
    this.world.bodies.SetObjectLayer(this.id, layer);
  }

  setFriction(f: number): void {
    this.body.SetFriction(f);
  }

  setRestitution(r: number): void {
    this.body.SetRestitution(r);
  }

  setGravityFactor(g: number): void {
    this.world.bodies.SetGravityFactor(this.id, g);
  }

  /** Freeze in place (creative mode) or release back to the simulation. */
  setFrozen(frozen: boolean): void {
    this.world.bodies.SetMotionType(
      this.id,
      frozen ? J.EMotionType_Static : J.EMotionType_Dynamic,
      frozen ? J.EActivation_DontActivate : J.EActivation_Activate,
    );
    if (frozen) {
      this.vel.set(0, 0, 0);
      this.angVel.set(0, 0, 0);
      this.prevPos.copy(this.pos);
      this.prevQuat.copy(this.quat);
      this.active = false;
    }
  }
}
