import type { Quaternion, Vector3 } from 'three';
import { J, type Jolt } from './jolt.ts';
import type { PhysBody } from './PhysBody.ts';
import type { PhysicsWorld } from './PhysicsWorld.ts';

/**
 * A soft, force-limited spring that pulls a body toward a world-space target.
 *
 * It is a 6-DOF constraint with motors, solved together with contacts and joints,
 * so it can be stiff without exploding and it can never exceed the strength it was
 * given: objects still collide, get stuck, and feel heavy. The player's hands and
 * the characters' sense of balance both use it.
 */
export class Tether {
  readonly body: PhysBody;
  private readonly world: PhysicsWorld;
  private readonly c: Jolt.SixDOFConstraint;
  private readonly lin: Jolt.MotorSettings[] = [];
  private readonly ang: Jolt.MotorSettings[] = [];
  private on = false;
  private alive = true;
  private linOn = [false, false, false];
  private angOn = false;

  /** `anchor` is the attachment point in the body's local (centre of mass) space. */
  constructor(world: PhysicsWorld, body: PhysBody, anchor?: Vector3) {
    this.world = world;
    this.body = body;
    const s = new J.SixDOFConstraintSettings();
    s.mSpace = J.EConstraintSpace_LocalToBodyCOM;
    const x = new J.Vec3(1, 0, 0);
    const y = new J.Vec3(0, 1, 0);
    const p = new J.RVec3(0, 0, 0);
    s.mPosition1 = p;
    s.mAxisX1 = x;
    s.mAxisY1 = y;
    if (anchor) p.Set(anchor.x, anchor.y, anchor.z);
    s.mPosition2 = p;
    s.mAxisX2 = x;
    s.mAxisY2 = y;
    for (let i = 0; i < 6; i++) s.MakeFreeAxis(i as never);
    this.c = J.castObject(s.Create(world.fixed, body.body), J.SixDOFConstraint);
    this.c.AddRef();
    J.destroy(s);
    J.destroy(x);
    J.destroy(y);
    J.destroy(p);
    for (let i = 0; i < 3; i++) {
      const l = this.c.GetMotorSettings(i as never);
      l.mSpringSettings.mMode = J.ESpringMode_StiffnessAndDamping;
      this.lin.push(l);
      const a = this.c.GetMotorSettings((i + 3) as never);
      a.mSpringSettings.mMode = J.ESpringMode_StiffnessAndDamping;
      this.ang.push(a);
    }
    world.system.AddConstraint(this.c);
    this.c.SetEnabled(false);
    body.links.add(this);
  }

  get enabled(): boolean {
    return this.on;
  }

  setEnabled(on: boolean): void {
    if (on === this.on || !this.alive) return;
    this.on = on;
    this.c.SetEnabled(on);
    if (on) this.body.wake();
  }

  /** Horizontal and vertical spring. Forces are in newtons; `minY`/`maxY` bound the lift. */
  setLinear(
    kh: number,
    dh: number,
    maxH: number,
    ky = kh,
    dy = dh,
    maxY = maxH,
    minY = -maxY,
  ): void {
    this.axis(0, kh, dh, -maxH, maxH);
    this.axis(1, ky, dy, minY, maxY);
    this.axis(2, kh, dh, -maxH, maxH);
  }

  private axis(i: number, k: number, d: number, min: number, max: number): void {
    const on = k > 0 && max > min;
    if (on !== this.linOn[i]) {
      this.linOn[i] = on;
      this.c.SetMotorState(i as never, on ? J.EMotorState_Position : J.EMotorState_Off);
    }
    if (!on) return;
    const m = this.lin[i]!;
    const sp = m.mSpringSettings;
    sp.mStiffness = k;
    sp.mDamping = d;
    m.mMinForceLimit = min;
    m.mMaxForceLimit = max;
  }

  setAngular(k: number, d: number, maxTorque: number): void {
    const on = k > 0 && maxTorque > 0;
    if (on !== this.angOn) {
      this.angOn = on;
      for (let i = 3; i < 6; i++) {
        this.c.SetMotorState(i as never, on ? J.EMotorState_Position : J.EMotorState_Off);
      }
    }
    if (!on) return;
    for (const m of this.ang) {
      const sp = m.mSpringSettings;
      sp.mStiffness = k;
      sp.mDamping = d;
      m.mMinTorqueLimit = -maxTorque;
      m.mMaxTorqueLimit = maxTorque;
    }
  }

  setTarget(pos: Vector3, rot?: Quaternion): void {
    if (!this.alive) return;
    this.c.SetTargetPositionCS(this.world.v(pos));
    if (rot) this.c.SetTargetOrientationCS(this.world.q(rot));
  }

  /** Force applied along Y during the last step, in newtons. */
  lift(): number {
    if (!this.on || !this.linOn[1]) return 0;
    return this.c.GetTotalLambdaMotorTranslation().GetY() / (this.world.dt / this.world.substeps);
  }

  destroy(): void {
    if (!this.alive) return;
    this.alive = this.on = false;
    this.body.links.delete(this);
    this.world.system.RemoveConstraint(this.c);
    this.c.Release();
  }
}
