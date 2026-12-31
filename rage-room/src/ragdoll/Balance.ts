import { Matrix4, Quaternion, Vector3 } from 'three';
import { clamp, clamp01, damp, hdist, lerp, quatYaw, smooth, wrapAngle } from '../core/mathx.ts';
import { Tether } from '../physics/Tether.ts';
import { Layer, makeHit, type PhysicsWorld } from '../physics/PhysicsWorld.ts';
import { Bone } from './BodyPlan.ts';
import type { Ragdoll } from './Ragdoll.ts';

interface Foot {
  side: 1 | -1;
  /** Ankle target on the ground (y = ground height). */
  at: Vector3;
  from: Vector3;
  to: Vector3;
  yaw: number;
  yawFrom: number;
  swinging: boolean;
  t: number;
  dur: number;
  lift: number;
}

export type BalanceVerdict = 'ok' | 'tilted' | 'collapsed' | 'overrun' | 'airborne';

/**
 * Keeps a ragdoll on its feet.
 *
 * It does not animate anything. Each step it works out where the body is about to
 * fall (the capture point), pulls the pelvis over the feet with a limited force, and
 * takes a real step when that is not enough. Every pull has a ceiling, so a big
 * enough shove always wins, and `verdict` says so.
 */
export class Balance {
  private readonly doll: Ragdoll;
  private readonly world: PhysicsWorld;
  private readonly pelvis: Tether;
  private readonly chest: Tether;
  private readonly footTethers: [Tether, Tether];
  readonly feet: [Foot, Foot];

  enabled = false;
  /** Overall steadiness, 0..1. Drops when stunned or drunk on punches. */
  strength = 1;
  /** Momentary loss of control right after a hit, 0..1. Decays quickly. */
  shock = 0;
  heading = 0;
  readonly move = new Vector3();
  /** Pelvis height multiplier. */
  height = 1;
  /** Forward lean of pelvis and chest, radians. */
  lean = 0;
  chestLean = 0;
  chestYaw = 0;
  sway = new Vector3();
  groundY = 0;
  grounded = false;
  tilt = 0;
  steps = 0;
  /** Distance between the capture point and the middle of the feet. */
  reach = 0;
  verdict: BalanceVerdict = 'ok';
  /** Extra torque while hauling the torso off the floor. */
  boost = 1;
  /** When false the feet stay put (sitting up). */
  stepping = true;
  /** How strongly the pelvis is drawn over the feet, 0..1. */
  overFeet = 1;
  /** Rising: torso targets blend from the pose on the floor to upright. 1 = standing. */
  blend = 1;
  private readonly pelvisFrom = new Quaternion();
  private readonly chestFrom = new Quaternion();
  /** Resting centre of mass relative to the pelvis, so standing still reads as balanced. */
  private readonly comRest = new Vector3();
  private airTime = 0;
  private lowTime = 0;
  private stepCooldown = 0;
  onStep: ((foot: Foot, urgency: number) => void) | null = null;

  constructor(doll: Ragdoll) {
    this.doll = doll;
    this.world = doll.world;
    this.pelvis = new Tether(this.world, doll.part(Bone.Pelvis));
    this.chest = new Tether(this.world, doll.part(Bone.Chest));
    this.footTethers = [
      new Tether(this.world, doll.part(Bone.FootL)),
      new Tether(this.world, doll.part(Bone.FootR)),
    ];
    const foot = (side: 1 | -1): Foot => ({
      side,
      at: new Vector3(),
      from: new Vector3(),
      to: new Vector3(),
      yaw: 0,
      yawFrom: 0,
      swinging: false,
      t: 0,
      dur: 0.3,
      lift: 0.08,
    });
    this.feet = [foot(1), foot(-1)];
    let m = 0;
    for (const b of doll.plan.bones) {
      this.comRest.addScaledVector(b.center, b.mass);
      m += b.mass;
    }
    this.comRest.divideScalar(m);
    this.comRest.set(0, 0, this.comRest.z + 0.012);
  }

  /** Takes over from wherever the body currently is. */
  engage(heading: number, snapFeet = false, blend = 1): void {
    this.enabled = true;
    this.blend = blend;
    this.boost = 1;
    this.stepping = true;
    this.overFeet = 1;
    this.pelvisFrom.copy(this.doll.part(Bone.Pelvis).quat);
    this.chestFrom.copy(this.doll.part(Bone.Chest).quat);
    this.heading = heading;
    this.shock = 0;
    this.airTime = 0;
    this.lowTime = 0;
    this.steps = 0;
    this.verdict = 'ok';
    const hit = this.probe(this.doll.part(Bone.Pelvis).pos, 1.6);
    if (hit !== null) this.groundY = hit;
    for (const f of this.feet) {
      const body = this.doll.part(f.side === 1 ? Bone.FootL : Bone.FootR);
      f.swinging = false;
      f.yaw = heading;
      if (snapFeet) this.home(f, this.doll.part(Bone.Pelvis).pos, f.at);
      else f.at.set(body.pos.x, 0, body.pos.z);
      f.at.y = this.groundY;
    }
  }

  /** Places both feet `forward` metres ahead of the hips, for sitting up. */
  tuckFeet(forward: number, k: number): void {
    const p = this.doll.part(Bone.Pelvis).pos;
    for (const f of this.feet) {
      this.home(f, p, _home);
      _home.x += Math.sin(this.heading) * forward;
      _home.z += Math.cos(this.heading) * forward;
      _home.y = this.groundY;
      f.swinging = false;
      f.yaw = this.heading;
      f.at.lerp(_home, k);
    }
  }

  release(): void {
    this.enabled = false;
    this.pelvis.setEnabled(false);
    this.chest.setEnabled(false);
    this.footTethers[0].setEnabled(false);
    this.footTethers[1].setEnabled(false);
  }

  /** Where a foot wants to be when the body is centred on `center`. */
  private home(f: Foot, center: Vector3, out: Vector3): Vector3 {
    const half = this.doll.plan.hipL.x * 1.12;
    const s = Math.sin(this.heading);
    const c = Math.cos(this.heading);
    return out.set(
      center.x + c * half * f.side,
      0,
      center.z - s * half * f.side,
    );
  }

  private probe(from: Vector3, length: number): number | null {
    _p.copy(from);
    _p.y += 0.12;
    if (!this.world.raycast(_p, DOWN, length + 0.12, Layer.QuerySolid, _hit)) return null;
    return _hit.point.y;
  }

  update(dt: number): void {
    if (!this.enabled) return;
    const doll = this.doll;
    const plan = doll.plan;
    const g = Math.abs(this.world.gravity.y);
    const pelvis = doll.part(Bone.Pelvis);
    const chest = doll.part(Bone.Chest);
    const s = plan.scale;
    const standing = plan.pelvisHeight * this.height - 0.014 * s;

    // --- What is under us?
    const ground = this.probe(pelvis.pos, standing * 1.35);
    this.grounded = ground !== null;
    if (ground !== null) {
      this.groundY = damp(this.groundY, ground, 18, dt);
      this.airTime = 0;
    } else this.airTime += dt;

    // --- Where are we about to fall?
    const fallTime = Math.sqrt(Math.max(0.3, pelvis.pos.y - this.groundY) / Math.max(1, g));
    // Ground-plane centre of mass, minus where it naturally sits when upright.
    _rest.copy(this.comRest).applyAxisAngle(AY, this.heading);
    _com.copy(doll.com).sub(_rest);
    _capture.copy(_com).addScaledVector(doll.comVel, fallTime);
    const [L, R] = this.feet;
    _mid.copy(L.swinging ? L.to : L.at).add(R.swinging ? R.to : R.at).multiplyScalar(0.5);
    this.reach = hdist(_capture, _mid);
    const speed = Math.hypot(doll.comVel.x, doll.comVel.z);
    const wanted = Math.hypot(this.move.x, this.move.z);

    // --- Step?
    this.stepCooldown -= dt;
    const urgency = clamp01((this.reach - 0.1) / 0.45);
    if (this.stepping && this.grounded && !L.swinging && !R.swinging && this.stepCooldown <= 0) {
      const dur = this.stepTime(wanted, urgency);
      this.landing(_center, dur, dur, wanted, fallTime);
      // Once the body has nearly stopped, settle instead of shuffling on the spot.
      const settled = speed < 0.4 && this.reach < 0.2 && this.blend >= 1;
      const threshold = wanted > 0.05 ? 0.12 + 0.1 * wanted : settled ? 0.21 : 0.13;
      let best: Foot | null = null;
      let bestErr = 0;
      for (const f of this.feet) {
        this.home(f, _center, _home);
        let err = Math.hypot(_home.x - f.at.x, _home.z - f.at.z);
        // Sideways shoves: lead with the outside foot so legs do not cross.
        const latX = Math.cos(this.heading);
        const latZ = -Math.sin(this.heading);
        const lateral = (_home.x - f.at.x) * latX + (_home.z - f.at.z) * latZ;
        if (Math.sign(lateral) === f.side) err += Math.abs(lateral) * 0.35;
        const twist = Math.abs(wrapAngle(this.heading - f.yaw));
        if (twist > 0.5) err = Math.max(err, threshold + twist * 0.05);
        if (err > bestErr) {
          bestErr = err;
          best = f;
        }
      }
      if (best && bestErr > threshold) this.beginStep(best, _center, urgency, wanted);
    }

    // --- Advance the swing foot.
    for (const f of this.feet) {
      if (!f.swinging) continue;
      f.t += dt / f.dur;
      if (f.t < 0.65) {
        // Keep re-aiming early in the swing, the body is still moving.
        this.landing(_center, f.dur * (1 - f.t), f.dur, wanted, fallTime);
        this.home(f, _center, _home);
        this.limitStride(f, _home);
        _home.y = f.to.y;
        f.to.lerp(_home, 1 - Math.exp(-14 * dt));
      }
      if (f.t >= 1) {
        f.swinging = false;
        f.at.copy(f.to);
        f.yaw = this.heading;
        this.steps++;
        this.stepCooldown = wanted > 0.05 ? 0.01 : 0.05;
        this.onStep?.(f, urgency);
      } else {
        const k = smooth(f.t);
        f.at.lerpVectors(f.from, f.to, k);
        f.at.y = lerp(f.from.y, f.to.y, k) + Math.sin(Math.PI * f.t) * f.lift;
        f.yaw = f.yawFrom + wrapAngle(this.heading - f.yawFrom) * k;
      }
    }

    // --- Pull the pelvis over the feet.
    this.shock *= Math.exp(-3.4 * dt);
    const hold = clamp01(this.strength * (1 - this.shock));
    const m = doll.mass / 76;
    const weight = doll.mass * g;

    _root.copy(_mid);
    const stance = L.swinging ? R : R.swinging ? L : null;
    if (stance) _root.lerp(stance.at, wanted > 0.05 ? 0.12 : 0.28);
    if (wanted > 0.05) {
      // Walking: lead the spring by exactly what its damping eats, so the body
      // travels at the requested speed instead of being dragged by the feet.
      _root.copy(pelvis.pos).addScaledVector(this.move, KD_H / KP_H);
      _root.lerp(_mid, 0.06);
    }
    if (this.overFeet < 1) {
      _root.x = lerp(pelvis.pos.x, _root.x, this.overFeet);
      _root.z = lerp(pelvis.pos.z, _root.z, this.overFeet);
    }
    _root.add(this.sway);

    // Spread legs cannot reach full height; lower the pelvis to match.
    let hip = standing;
    const legMax = (plan.thighLen + plan.shinLen) * 0.992;
    const hipDrop = plan.pelvisHeight - plan.hipL.y;
    for (const f of this.feet) {
      if (f.swinging) continue;
      this.home(f, pelvis.pos, _home);
      const spread = Math.min(legMax * 0.8, hdist(_home, f.at));
      hip = Math.min(
        hip,
        Math.sqrt(legMax * legMax - spread * spread) + plan.ankleL.y + hipDrop + (f.at.y - this.groundY),
      );
    }
    // Feed-forward: the spring should not have to sag to hold the body's weight.
    _root.y = this.groundY + hip + this.sway.y + (weight * 0.86) / (KP_V * m);

    const lift = this.grounded ? hold : 0;
    this.pelvis.setEnabled(true);
    this.pelvis.setLinear(
      KP_H * m,
      KD_H * m,
      270 * m * lift,
      KP_V * m,
      KD_V * m,
      weight * 2 * lift,
      0,
    );
    this.pelvis.setAngular(950 * m, 95 * m, 250 * m * hold * this.boost);
    const upright = smooth(this.blend);
    quatYaw(_q, this.heading);
    _q.multiply(_q2.setFromAxisAngle(AX, this.lean));
    if (upright < 1) _q.slerpQuaternions(this.pelvisFrom, _q2.copy(_q), upright);
    this.pelvis.setTarget(_root, _q);

    this.chest.setEnabled(true);
    this.chest.setLinear(0, 0, 0);
    this.chest.setAngular(560 * m, 56 * m, 175 * m * hold * this.boost);
    quatYaw(_q, this.heading + this.chestYaw);
    _q.multiply(_q2.setFromAxisAngle(AX, this.chestLean));
    if (upright < 1) _q.slerpQuaternions(this.chestFrom, _q2.copy(_q), upright);
    this.chest.setTarget(chest.pos, _q);

    // --- Feet: planted feet hold their spot, the swing foot follows its arc.
    for (let i = 0; i < 2; i++) {
      const f = this.feet[i]!;
      const t = this.footTethers[i]!;
      t.setEnabled(true);
      const grip = lift * (f.swinging ? 1 : 0.9);
      // Soles grip sideways but do not stick: anything strong enough lifts them off.
      t.setLinear(8000 * m, 330 * m, 430 * m * grip, 8000 * m, 330 * m, 260 * m * grip, -(f.swinging ? 260 : 24) * m * grip);
      t.setAngular(70 * m, 6 * m, 38 * m * lift);
      quatYaw(_q, f.yaw + f.side * 0.12);
      _foot.copy(plan.footOffset).applyQuaternion(_q);
      _foot.add(f.at);
      _foot.y += plan.ankleL.y;
      if (f.swinging) _q.multiply(_q2.setFromAxisAngle(AX, Math.sin(Math.PI * f.t) * 0.28));
      t.setTarget(_foot, _q);
      this.legIk(f, pelvis.pos, pelvis.quat);
    }

    // Whatever holds us up feels our weight.
    if (ground !== null && _hit.body && _hit.body.dynamic) {
      _p.set(0, -this.pelvis.lift(), 0);
      _hit.body.addForce(_p);
    }

    // --- Did we lose it?
    _up.set(0, 1, 0).applyQuaternion(chest.quat);
    const chestTilt = Math.acos(clamp(_up.y, -1, 1));
    _up.set(0, 1, 0).applyQuaternion(pelvis.quat);
    this.tilt = Math.max(chestTilt * 0.85, Math.acos(clamp(_up.y, -1, 1)));
    if (pelvis.pos.y - this.groundY < plan.pelvisHeight * Math.min(0.62, this.height * 0.72)) this.lowTime += dt;
    else this.lowTime = 0;
    const overrun = 0.66 * s * lerp(0.55, 1.12, clamp01(this.strength));
    if (this.blend < 1) this.verdict = this.airTime > 0.4 ? 'airborne' : 'ok';
    else if (this.tilt > 1.05) this.verdict = 'tilted';
    else if (this.lowTime > 0.12) this.verdict = 'collapsed';
    else if (this.reach > overrun && speed > 0.8 && wanted < 0.05) this.verdict = 'overrun';
    else if (this.airTime > 0.22) this.verdict = 'airborne';
    else this.verdict = 'ok';
  }

  private stepTime(wanted: number, urgency: number): number {
    return wanted > 0.05 ? lerp(0.34, 0.2, clamp01(wanted / 3.4)) : lerp(0.3, 0.17, urgency);
  }

  /** Where the body should be supported once a foot lands `eta` seconds from now. */
  private landing(out: Vector3, eta: number, stepTime: number, wanted: number, fallTime: number): void {
    const { comVel } = this.doll;
    out.copy(_com);
    if (wanted > 0.05) out.addScaledVector(comVel, eta * 0.75).addScaledVector(this.move, eta * 0.25 + stepTime * 0.48);
    else out.addScaledVector(comVel, fallTime * 0.98 + eta * 0.28);
  }

  private limitStride(f: Foot, to: Vector3): void {
    const other = f.side === 1 ? this.feet[1] : this.feet[0];
    const max = 0.78 * this.doll.plan.scale;
    const d = hdist(to, other.at);
    if (d > max) {
      to.x = other.at.x + ((to.x - other.at.x) / d) * max;
      to.z = other.at.z + ((to.z - other.at.z) / d) * max;
    }
  }

  private beginStep(f: Foot, center: Vector3, urgency: number, wanted: number): void {
    f.swinging = true;
    f.t = 0;
    f.from.copy(f.at);
    f.yawFrom = f.yaw;
    this.home(f, center, f.to);
    this.limitStride(f, f.to);
    // Step onto whatever is there, within reason.
    _p.set(f.to.x, this.groundY + 0.45, f.to.z);
    let y = this.groundY;
    if (this.world.raycast(_p, DOWN, 0.9, Layer.QuerySolid, _hit2)) y = _hit2.point.y;
    f.to.y = y;
    const stride = hdist(f.from, f.to);
    f.dur = this.stepTime(wanted, urgency);
    f.lift = (0.045 + stride * 0.13) * this.doll.plan.scale + Math.max(0, y - f.from.y);
  }

  /** Two-bone IK. Only shapes the knees; the tethers carry the load. */
  private legIk(f: Foot, pelvisPos: Vector3, pelvisQuat: Quaternion): void {
    const plan = this.doll.plan;
    const j = f.side === 1 ? 9 : 12;
    _inv.copy(pelvisQuat).invert();
    // Ankle target relative to the hip, in pelvis space.
    _a.copy(f.at);
    _a.y += plan.ankleL.y;
    _a.sub(pelvisPos).applyQuaternion(_inv);
    const hip = f.side === 1 ? plan.hipL : plan.hipR;
    _a.x -= hip.x;
    _a.y -= hip.y - plan.pelvisHeight;
    _a.z -= hip.z;
    const l1 = plan.thighLen;
    const l2 = plan.shinLen;
    const d = clamp(_a.length(), Math.abs(l1 - l2) + 0.02, l1 + l2 - 0.002);
    _a.normalize();
    const knee = Math.PI - Math.acos(clamp((l1 * l1 + l2 * l2 - d * d) / (2 * l1 * l2), -1, 1));
    const alpha = Math.acos(clamp((l1 * l1 + d * d - l2 * l2) / (2 * l1 * d), -1, 1));
    // Knee points the way the foot does.
    const yaw = f.yaw + f.side * 0.16;
    _pole.set(Math.sin(yaw), 0, Math.cos(yaw)).applyQuaternion(_inv);
    _pole.addScaledVector(_a, -_pole.dot(_a)).normalize();
    _h.crossVectors(_pole, _a).normalize();
    _t.copy(_a).multiplyScalar(Math.cos(alpha)).addScaledVector(_pole, Math.sin(alpha));
    _yAxis.copy(_t).negate();
    _zAxis.crossVectors(_h, _yAxis);
    _m.makeBasis(_h, _yAxis, _zAxis);
    _thigh.setFromRotationMatrix(_m);
    this.doll.target(j, _thigh);
    this.doll.hinge(j + 1, knee);
    // Ankle: keep the sole flat.
    _shin.copy(_thigh).multiply(_q2.setFromAxisAngle(AX, knee));
    _shin.premultiply(pelvisQuat);
    quatYaw(_q, f.yaw + f.side * 0.12);
    if (f.swinging) _q.multiply(_q2.setFromAxisAngle(AX, Math.sin(Math.PI * f.t) * 0.28));
    this.doll.target(j + 2, _shin.invert().multiply(_q));
  }

  destroy(): void {
    this.pelvis.destroy();
    this.chest.destroy();
    this.footTethers[0].destroy();
    this.footTethers[1].destroy();
  }
}

/** Pelvis support spring, for a 76 kg body: horizontal and vertical. */
const KP_H = 3600;
const KD_H = 430;
const KP_V = 24000;
const KD_V = 2300;

const DOWN = new Vector3(0, -1, 0);
const AX = new Vector3(1, 0, 0);
const AY = new Vector3(0, 1, 0);
const _rest = new Vector3();
const _com = new Vector3();
const _hit = makeHit();
const _hit2 = makeHit();
const _p = new Vector3();
const _capture = new Vector3();
const _mid = new Vector3();
const _center = new Vector3();
const _home = new Vector3();
const _root = new Vector3();
const _foot = new Vector3();
const _up = new Vector3();
const _a = new Vector3();
const _pole = new Vector3();
const _h = new Vector3();
const _t = new Vector3();
const _yAxis = new Vector3();
const _zAxis = new Vector3();
const _m = new Matrix4();
const _q = new Quaternion();
const _q2 = new Quaternion();
const _inv = new Quaternion();
const _thigh = new Quaternion();
const _shin = new Quaternion();
