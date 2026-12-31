import { Quaternion, Vector3 } from 'three';
import { clamp, clamp01, damp, lerp } from '../core/mathx.ts';
import type { Input } from '../core/Input.ts';
import type { Settings } from '../core/Settings.ts';
import { characterOf } from '../character/Character.ts';
import { J, type Jolt } from '../physics/jolt.ts';
import type { BodyOwner, PhysBody } from '../physics/PhysBody.ts';
import { Layer, type PhysicsWorld } from '../physics/PhysicsWorld.ts';
import * as shapes from '../physics/shapes.ts';
import type { Surface } from '../physics/surfaces.ts';
import { propOf } from '../world/Props.ts';
import { CameraRig } from './CameraRig.ts';

const RADIUS = 0.3;
const TALL = 1.78;
const LOW = 1.12;
const EYE = 1.64;
const EYE_LOW = 0.96;
const WALK = 3.7;
const RUN = 6.3;
const SNEAK = 1.8;
const COYOTE = 0.11;
const BUFFER = 0.13;

export type PlayerInput = Pick<Input, 'takeLook' | 'pressed' | 'down' | 'axis'>;

export interface PlayerHooks {
  footstep(surface: Surface, speed: number, left: boolean): void;
  jump(): void;
  land(surface: Surface, speed: number): void;
}

/**
 * First-person movement on Jolt's virtual character. The capsule slides, climbs
 * steps, rides moving things and shoves light objects out of the way; a slightly
 * smaller kinematic body follows it so the world can bump into the player too.
 */
export class Player implements BodyOwner {
  readonly kind = 'player';
  private readonly world: PhysicsWorld;
  private readonly settings: Settings;
  private readonly hooks: PlayerHooks;
  private readonly ch: Jolt.CharacterVirtual;
  private readonly listener: Jolt.CharacterContactListenerJS;
  private readonly update: Jolt.ExtendedUpdateSettings;
  private readonly filters: ReturnType<PhysicsWorld['characterFilters']>;
  private readonly tall: Jolt.Shape;
  private readonly low: Jolt.Shape;
  readonly body: PhysBody;
  readonly rig = new CameraRig();

  /** Feet. */
  readonly pos = new Vector3();
  private readonly prev = new Vector3();
  readonly vel = new Vector3();
  yaw = 0;
  pitch = 0;
  grounded = true;
  crouched = false;
  sprinting = false;
  private wantCrouch = false;
  private eye = EYE;
  private prevEye = EYE;
  private stepLift = 0;
  private air = 0;
  private sinceJumpKey = 9;
  private sinceJump = 9;
  private fallSpeed = 0;
  private stride = 0;
  private bobAmount = 0;
  private leftFoot = false;
  surface: Surface = 'concrete';
  /** Slowed by what is being carried or dragged, 0..1. */
  burden = 0;
  /** World-space eye position as last rendered, and where it is at the current step. */
  readonly eyePos = new Vector3();
  readonly eyeStep = new Vector3();
  readonly forward = new Vector3(0, 0, -1);
  readonly right = new Vector3(1, 0, 0);
  readonly up = new Vector3(0, 1, 0);
  private readonly shoved = new Set<PhysBody>();
  private readonly touched = new Map<PhysBody, { x: number; y: number; z: number }>();
  private readonly push = new Vector3();
  readonly start = new Vector3();
  startYaw = 0;
  /** Continuous acceleration for the next step, e.g. from a fire extinguisher. */
  readonly thrust = new Vector3();

  constructor(world: PhysicsWorld, settings: Settings, start: Vector3, yaw: number, hooks: PlayerHooks) {
    this.world = world;
    this.settings = settings;
    this.hooks = hooks;
    this.start.copy(start);
    this.startYaw = yaw;
    const cap = (h: number): Jolt.Shape =>
      shapes.compound([{ shape: shapes.capsule(h / 2 - RADIUS, RADIUS), pos: new Vector3(0, h / 2, 0), rot: _q0 }]);
    this.tall = cap(TALL);
    this.low = cap(LOW);
    this.tall.AddRef();
    this.low.AddRef();

    const s = new J.CharacterVirtualSettings();
    s.mMass = 82;
    s.mMaxStrength = 230;
    s.mShape = this.tall;
    s.mMaxSlopeAngle = 0.87;
    s.mBackFaceMode = J.EBackFaceMode_CollideWithBackFaces;
    s.mCharacterPadding = 0.02;
    s.mPredictiveContactDistance = 0.08;
    s.mPenetrationRecoverySpeed = 0.9;
    const plane = new J.Plane(world.v(this.up), -RADIUS);
    s.mSupportingVolume = plane;
    this.ch = new J.CharacterVirtual(s, world.r(start), world.q(_q0), world.system);
    J.destroy(s);
    J.destroy(plane);

    this.update = new J.ExtendedUpdateSettings();
    this.update.mStickToFloorStepDown = world.v(_v.set(0, -0.42, 0));
    this.update.mWalkStairsStepUp = world.v(_v.set(0, 0.27, 0));
    this.filters = world.characterFilters();

    const l = new J.CharacterContactListenerJS();
    const nothing = (): void => {};
    l.OnAdjustBodyVelocity = nothing;
    l.OnContactValidate = (_c, id) => this.solid(world.bodyById(J.wrapPointer(id, J.BodyID)));
    l.OnCharacterContactValidate = () => true;
    const touch = (_c: number, id: number, _s: number, _p: number, n: number, io: number): void => {
      const b = world.bodyById(J.wrapPointer(id, J.BodyID));
      if (!b?.dynamic) return;
      // Pushing is done by hand below: a capsule leaning on the top edge of a crate would tip it over.
      J.wrapPointer(io, J.CharacterContactSettings).mCanReceiveImpulses = false;
      const v = J.wrapPointer(n, J.Vec3);
      this.touched.set(b, { x: v.GetX(), y: v.GetY(), z: v.GetZ() });
    };
    l.OnContactAdded = touch;
    l.OnContactPersisted = touch;
    l.OnContactRemoved = nothing;
    l.OnCharacterContactAdded = nothing;
    l.OnCharacterContactPersisted = nothing;
    l.OnCharacterContactRemoved = nothing;
    l.OnContactSolve = nothing;
    l.OnCharacterContactSolve = nothing;
    this.ch.SetListener(l);
    this.listener = l;

    // Raised off the floor, so limbs lying around slip underneath instead of being crushed.
    this.body = world.addBody({
      shape: shapes.capsule(0.44, 0.25),
      position: _v.copy(start).setY(start.y + 1.02),
      layer: Layer.Player,
      surface: 'flesh',
      motion: 'kinematic',
    });
    this.body.owner = this;
    this.place(start, yaw);
  }

  /** What stops the player. Light clutter gets kicked aside, and bodies on the floor are stepped over. */
  private solid(b: PhysBody | null): boolean {
    if (!b) return true;
    const p = propOf(b);
    if (p) {
      if (p.frozen) return true;
      if (b.mass < 3) {
        this.shoved.add(b);
        return false;
      }
      // Low things are steps; anything taller gets pushed, not climbed.
      if (b.body.GetWorldSpaceBounds().mMax.GetY() - this.pos.y > 0.26) this.update.mWalkStairsStepUp = this.world.v(_zero);
      return true;
    }
    const who = characterOf(b);
    if (who) {
      if (who.brain.held) return false;
      if (who.brain.state === 'stand') return true;
      this.shoved.add(b);
      return false;
    }
    return true;
  }

  place(at: Vector3, yaw: number): void {
    this.pos.copy(at);
    this.prev.copy(at);
    this.vel.set(0, 0, 0);
    this.yaw = yaw;
    this.pitch = 0;
    this.stepLift = 0;
    this.push.set(0, 0, 0);
    this.ch.SetPosition(this.world.r(at));
    this.ch.SetLinearVelocity(this.world.v(this.vel));
    this.body.teleport(_v.copy(at).setY(at.y + 1.02), _q0);
    this.rig.reset();
    this.refreshAxes();
    this.eyeStep.copy(at).setY(at.y + this.eye);
    this.eyePos.copy(this.eyeStep);
  }

  /** Adds velocity from the outside: explosions, the ejector plate. */
  shove(v: Vector3): void {
    this.push.add(v);
  }

  private refreshAxes(): void {
    const cp = Math.cos(this.pitch);
    this.forward.set(-Math.sin(this.yaw) * cp, Math.sin(this.pitch), -Math.cos(this.yaw) * cp);
    this.right.set(Math.cos(this.yaw), 0, -Math.sin(this.yaw));
    this.up.copy(this.right).cross(this.forward);
  }

  /** Mouse look. Runs every rendered frame, never waits for physics. */
  look(input: PlayerInput, dt: number, zoom = 1): void {
    input.takeLook(_look, dt);
    const k = 0.0021 * this.settings.data.sensitivity * zoom;
    this.yaw -= _look.x * k;
    this.pitch = clamp(this.pitch - _look.y * k * (this.settings.data.invertY ? -1 : 1), -1.5, 1.5);
    this.refreshAxes();
    if (input.pressed('jump')) this.sinceJumpKey = 0;
    if (this.settings.data.toggleCrouch) {
      if (input.pressed('crouch')) this.wantCrouch = !this.wantCrouch;
    } else this.wantCrouch = input.down('crouch');
    input.axis(_axis);
    this.sprinting = input.down('sprint') && _axis.y > 0.3 && !this.crouched && this.burden < 0.6;
  }

  /** Movement. Runs in the fixed step. */
  step(dt: number, input: Pick<PlayerInput, 'axis'>): void {
    const w = this.world;
    const c = this.ch;
    this.prev.copy(this.pos);
    this.prevEye = this.eye;
    this.sinceJumpKey += dt;
    this.sinceJump += dt;

    // --- Stance.
    if (this.wantCrouch !== this.crouched) {
      const f = this.filters;
      const ok = c.SetShape(this.wantCrouch ? this.low : this.tall, 0.02, f.bp, f.obj, f.body, f.shape, w.jolt.GetTempAllocator());
      if (ok) this.crouched = this.wantCrouch;
    }

    // --- Where we want to go.
    input.axis(_axis);
    const top = (this.crouched ? SNEAK : this.sprinting ? RUN : WALK) * lerp(1, 0.42, clamp01(this.burden));
    const fx = -Math.sin(this.yaw);
    const fz = -Math.cos(this.yaw);
    const wx = (fx * _axis.y - fz * _axis.x) * top * (_axis.y < 0 ? 0.85 : 1);
    const wz = (fz * _axis.y + fx * _axis.x) * top * (_axis.y < 0 ? 0.85 : 1);

    c.UpdateGroundVelocity();
    const state = c.GetGroundState();
    const gv = c.GetGroundVelocity();
    _g.set(gv.GetX(), gv.GetY(), gv.GetZ());
    const lv = c.GetLinearVelocity();
    let vy = lv.GetY();
    const onGround = state === J.EGroundState_OnGround && vy - _g.y < 0.15;

    // --- Horizontal: quick on the ground, committed in the air.
    const base = onGround ? 1 : 0;
    const accel = onGround ? (_axis.x || _axis.y ? 15 : 12) : 2.6;
    if (onGround || _axis.x || _axis.y) {
      this.vel.x = damp(this.vel.x, wx, accel, dt);
      this.vel.z = damp(this.vel.z, wz, accel, dt);
    }

    // --- Vertical.
    if (onGround) {
      if (!this.grounded) this.landed(-this.fallSpeed);
      vy = _g.y;
      this.air = 0;
    } else {
      this.air += dt;
      this.fallSpeed = Math.min(0, vy);
    }
    if (this.sinceJumpKey < BUFFER && this.air < COYOTE && this.sinceJump > 0.25) {
      vy = Math.max(vy, 0) + Math.sqrt(2 * 12.5 * 1.08) * (this.crouched ? 0.85 : 1);
      this.sinceJump = 0;
      this.sinceJumpKey = 9;
      this.air = COYOTE;
      this.hooks.jump();
    }
    this.grounded = onGround && this.sinceJump > 0.05;
    vy += (w.gravity.y + this.thrust.y) * dt;
    this.vel.x += this.thrust.x * dt * (onGround ? 0.35 : 1);
    this.vel.z += this.thrust.z * dt * (onGround ? 0.35 : 1);
    if (onGround && this.thrust.y > -w.gravity.y) this.sinceJump = 0;
    this.thrust.set(0, 0, 0);
    if (this.push.lengthSq() > 0) {
      this.vel.x += this.push.x;
      this.vel.z += this.push.z;
      vy = Math.max(vy, 0) + this.push.y;
      if (this.push.y > 1) this.sinceJump = 0;
      this.push.set(0, 0, 0);
    }

    _v.set(this.vel.x + _g.x * base, vy, this.vel.z + _g.z * base);
    c.SetLinearVelocity(w.v(_v));
    this.shoved.clear();
    this.touched.clear();
    this.update.mWalkStairsStepUp = w.v(_v.set(0, 0.27, 0));
    const f = this.filters;
    c.ExtendedUpdate(dt, w.v2(w.gravity), this.update, f.bp, f.obj, f.body, f.shape, w.jolt.GetTempAllocator());
    const p = c.GetPosition();
    this.pos.set(p.GetX(), p.GetY(), p.GetZ());

    // Lose speed we did not actually achieve, so running at a wall does not store momentum.
    const rx = (this.pos.x - this.prev.x) / dt - _g.x * base;
    const rz = (this.pos.z - this.prev.z) / dt - _g.z * base;
    if (Math.hypot(rx, rz) < Math.hypot(this.vel.x, this.vel.z) - 0.3) {
      this.vel.x = damp(this.vel.x, rx, 18, dt);
      this.vel.z = damp(this.vel.z, rz, 18, dt);
    }

    // Stairs: the capsule pops up a step, the eyes glide.
    const dy = this.pos.y - this.prev.y;
    if (this.grounded && Math.abs(dy) > 0.04 && Math.abs(dy) < 0.5) this.stepLift -= dy;

    this.eye = damp(this.eye, this.crouched ? EYE_LOW : EYE, 13, dt);
    this.shoveAside();
    this.lean(dt, wx, wz);

    w.bodies.MoveKinematic(this.body.id, w.r(_v.copy(this.pos).setY(this.pos.y + (this.crouched ? 0.62 : 1.02))), w.q(_q0), dt);

    if (this.pos.y < -5) this.place(this.start, this.startYaw);

    // --- Footsteps follow distance walked, not time.
    const speed = Math.hypot(this.vel.x, this.vel.z);
    if (this.grounded && speed > 0.6) {
      const before = Math.floor(this.stride / Math.PI);
      this.stride += (speed * dt * Math.PI) / lerp(0.78, 1.18, clamp01((speed - WALK) / (RUN - WALK) + 0.35));
      if (Math.floor(this.stride / Math.PI) !== before) {
        this.leftFoot = !this.leftFoot;
        this.senseSurface();
        this.hooks.footstep(this.surface, speed, this.leftFoot);
      }
    }
    this.eyeStep.set(this.pos.x, this.pos.y + this.eye, this.pos.z);
  }

  private senseSurface(): void {
    const b = this.world.bodyById(this.ch.GetGroundBodyID());
    if (b && this.ch.GetGroundState() !== J.EGroundState_InAir) this.surface = b.surface;
  }

  private landed(speed: number): void {
    if (speed < 1.6) return;
    this.rig.land(speed);
    this.senseSurface();
    this.hooks.land(this.surface, speed);
  }

  /** Leaning on furniture and colleagues: a limited force through their centre of mass. */
  private lean(dt: number, wx: number, wz: number): void {
    for (const [b, n] of this.touched) {
      if (b.removed || Math.abs(n.y) > 0.75) continue;
      const l = Math.hypot(n.x, n.z) || 1;
      _d.set(n.x / l, 0, n.z / l);
      const want = (wx * _d.x + wz * _d.z) * 0.72;
      if (want < 0.3) continue;
      const have = b.vel.x * _d.x + b.vel.z * _d.z;
      const who = characterOf(b);
      const mass = who ? 30 : b.mass;
      const j = Math.min(mass * (want - have), (who ? 330 : 520) * dt);
      if (j <= 0) continue;
      if (who) {
        who.chest.impulse(_v.copy(_d).multiplyScalar(j * 0.55));
        who.doll.part(0).impulse(_v.copy(_d).multiplyScalar(j * 0.45));
      } else b.impulse(_d.multiplyScalar(j));
    }
  }

  /** Nudges light clutter along with the feet. */
  private shoveAside(): void {
    if (!this.shoved.size) return;
    const speed = Math.hypot(this.vel.x, this.vel.z);
    if (speed < 0.5) return;
    for (const b of this.shoved) {
      if (b.removed) continue;
      _d.set(b.pos.x - this.pos.x, 0, b.pos.z - this.pos.z);
      const side = _d.length() || 1;
      _d.divideScalar(side).multiplyScalar(0.55);
      _d.x += this.vel.x / speed;
      _d.z += this.vel.z / speed;
      _d.normalize();
      const want = speed * 0.62;
      const have = b.vel.x * _d.x + b.vel.z * _d.z;
      if (have >= want) continue;
      const limb = characterOf(b) !== null;
      const j = Math.min(b.mass, 6) * (want - have) * (limb ? 0.22 : 0.6);
      b.impulse(_d.multiplyScalar(j).setY(j * 0.14));
    }
  }

  /** Places the camera for this frame. */
  render(alpha: number, dt: number): void {
    const speed = Math.hypot(this.vel.x, this.vel.z);
    this.bobAmount = damp(this.bobAmount, this.grounded ? clamp01(speed / RUN) * (this.crouched ? 0.5 : 1) : 0, 9, dt);
    this.stepLift *= Math.exp(-13 * dt);
    this.eyePos.lerpVectors(this.prev, this.pos, alpha);
    this.eyePos.y += lerp(this.prevEye, this.eye, alpha) + this.stepLift;
    const strafe = this.vel.x * this.right.x + this.vel.z * this.right.z;
    this.rig.update(dt, this.stride - (1 - alpha) * 0.1, this.bobAmount, clamp(strafe / WALK, -1, 1), this.sprinting && speed > WALK ? 1 : 0);
  }

  get speed(): number {
    return Math.hypot(this.vel.x, this.vel.z);
  }
  get bobPhase(): number {
    return this.stride;
  }
  get bobLevel(): number {
    return this.bobAmount;
  }

  destroy(): void {
    this.world.removeBody(this.body);
    J.destroy(this.ch);
    J.destroy(this.listener);
    J.destroy(this.update);
    this.tall.Release();
    this.low.Release();
  }
}

const _q0 = new Quaternion();
const _v = new Vector3();
const _d = new Vector3();
const _g = new Vector3();
const _zero = new Vector3();
const _axis = { x: 0, y: 0 };
const _look = { x: 0, y: 0 };
