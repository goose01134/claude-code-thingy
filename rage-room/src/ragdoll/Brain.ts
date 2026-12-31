import { Vector3 } from 'three';
import { clamp, clamp01, damp, lerp, noise1, Rng, smooth, wrapAngle, yawOf } from '../core/mathx.ts';
import { Layer, makeHit } from '../physics/PhysicsWorld.ts';
import type { Surface } from '../physics/surfaces.ts';
import { Balance } from './Balance.ts';
import { Bone } from './BodyPlan.ts';
import { blendPose, makePose, P, type Pose, POSE_SIZE, POSES, type PoseName } from './Pose.ts';
import type { Ragdoll } from './Ragdoll.ts';

export type BrainState = 'stand' | 'fall' | 'down' | 'rise' | 'out';
export type HitSource = 'punch' | 'melee' | 'prop' | 'fall' | 'blast' | 'player' | 'shock';

export interface Hit {
  bone: number;
  point: Vector3;
  /** Direction of the blow. */
  dir: Vector3;
  /** Newton-seconds delivered. */
  impulse: number;
  source: HitSource;
  /** 0 = pillow, 1 = steel. */
  hardness: number;
  /** What did the hitting. */
  with?: Surface;
}

/** How a character carries itself when nobody is hitting it. */
export type Temperament = 'calm' | 'nervous' | 'cocky' | 'dummy';

export type BrainEvent =
  | { type: 'hurt'; severity: number; hit: Hit }
  | { type: 'state'; from: BrainState; to: BrainState }
  | { type: 'scared' }
  | { type: 'gesture'; name: PoseName }
  | { type: 'step'; urgency: number; left: boolean }
  | { type: 'died' }
  | { type: 'recovered' };

const GESTURES: Record<Temperament, PoseName[]> = {
  calm: ['armsCrossed', 'handsOnHips', 'checkWatch', 'scratchHead', 'facepalm'],
  nervous: ['scratchHead', 'checkWatch', 'shrug', 'wave', 'beg'],
  cocky: ['armsCrossed', 'handsOnHips', 'point', 'shrug', 'wave'],
  dummy: [],
};
/** What people do once they are back on their feet. */
const COMEBACK: Record<Temperament, PoseName[]> = {
  calm: ['dustOff', 'handsOnHips', 'shakeFist'],
  nervous: ['handsUp', 'beg', 'dustOff'],
  cocky: ['shakeFist', 'dustOff', 'cheer'],
  dummy: [],
};

/**
 * Decides what the body should be trying to do: stand around, flinch, stagger,
 * brace for the floor, lie there regretting things, or get back up. It only ever
 * sets muscle targets and balance goals; physics decides what actually happens.
 */
export class Brain {
  readonly doll: Ragdoll;
  readonly balance: Balance;
  readonly rng: Rng;
  temperament: Temperament;
  state: BrainState = 'stand';
  stateTime = 0;

  /** Accumulated punishment. At 1 the lights go out. */
  daze = 0;
  /** Recent pain, for faces and voices. Decays in a second or two. */
  pain = 0;
  fear = 0;
  /** Seconds left lying down or unconscious. */
  private timer = 0;
  private failures = 0;
  private lastHitBone: number = Bone.Chest;
  /** Held by the player's hand. */
  held = false;
  /** When false the character stays down until reset. */
  autoRecover = true;
  /** Not getting up again until reset. */
  dead = false;
  /** Blood left, 0..1. Set by the owner; the less there is, the weaker everything gets. */
  blood = 1;
  private spasm = 0;

  /** World point worth looking at (usually the player's eyes). */
  lookAt: Vector3 | null = null;
  /** The player, for fear and fleeing. */
  threat: Vector3 | null = null;
  threatArmed = false;
  home = new Vector3();
  homeYaw = 0;
  wander = false;

  private readonly pose: Pose = makePose();
  private readonly goal: Pose = makePose();
  private gesture: PoseName | null = null;
  private gestureTime = 0;
  private nextGesture = 3;
  private walkTime = 0;
  private walkYaw = 0;
  private nextWalk = 6;
  private flee = 0;
  private riseFaceUp = false;
  private riseYaw = 0;
  private engaged = false;
  private clock: number;
  private headYaw = 0;
  private headPitch = 0;
  private talking = 0;
  private readonly glanceAt = new Vector3();
  private glanceTime = 0;
  onEvent: ((e: BrainEvent) => void) | null = null;

  constructor(doll: Ragdoll, opts: { seed?: number; temperament?: Temperament; yaw?: number } = {}) {
    this.doll = doll;
    this.rng = new Rng(opts.seed ?? 1);
    this.temperament = opts.temperament ?? 'calm';
    this.balance = new Balance(doll);
    this.clock = this.rng.range(0, 100);
    this.homeYaw = opts.yaw ?? 0;
    this.home.copy(doll.part(Bone.Pelvis).pos).setY(0);
    this.nextGesture = this.rng.range(2, 7);
    this.nextWalk = this.rng.range(6, 16);
    this.balance.onStep = (f, urgency) => this.emit({ type: 'step', urgency, left: f.side === 1 });
    this.balance.engage(this.homeYaw, true);
  }

  private emit(e: BrainEvent): void {
    this.onEvent?.(e);
  }

  /** What the eyes are on right now, if anything. */
  get gazeTarget(): Vector3 | null {
    return this.glanceTime > 0 ? this.glanceAt : this.lookAt;
  }

  /** Look at something for a moment, e.g. a colleague flying past. */
  glance(point: Vector3, seconds: number): void {
    this.glanceAt.copy(point);
    this.glanceTime = seconds;
  }

  /** Talk with the hands for a while. */
  talk(seconds: number): void {
    this.talking = seconds;
  }

  get conscious(): boolean {
    return this.state !== 'out';
  }

  private setState(to: BrainState): void {
    if (to === this.state) return;
    const from = this.state;
    this.state = to;
    this.stateTime = 0;
    this.emit({ type: 'state', from, to });
  }

  // ----------------------------------------------------------------------- hits

  /** How bad a blow is, before anybody has felt it. About 1 is a solid bat to the ribs. */
  severity(h: Hit): number {
    const tough = Math.sqrt((this.doll.plan.params.mass * this.doll.tuning.mass) / 76);
    const s = (h.impulse / (130 * tough)) * (0.55 + 0.45 * h.hardness);
    return s < 0.02 ? 0 : s;
  }

  /** Both feet still on, and both legs still able to push. */
  get canStand(): boolean {
    const d = this.doll;
    for (let b: number = Bone.ThighL; b <= Bone.FootR; b++) if (!d.attached[b] || d.gone[b] || d.broken[b - 1]) return false;
    return !this.dead;
  }

  /** Lights out, permanently. */
  die(): void {
    if (this.dead) return;
    this.dead = true;
    this.spasm = this.rng.range(2.5, 5);
    if (this.state === 'out') this.stateTime = 0;
    else this.knockOut();
    this.emit({ type: 'died' });
  }

  /** Tells the brain about a blow. The physical impulse is applied by the caller. */
  hit(h: Hit): number {
    const isHead = h.bone === Bone.Head;
    const isTorso = h.bone <= Bone.Chest;
    const isLeg = h.bone >= Bone.ThighL;
    const severity = this.severity(h);
    if (severity === 0 || this.dead) return severity;

    this.lastHitBone = h.bone;
    this.pain = Math.min(1.4, this.pain + severity * (isHead ? 1.6 : 1));
    this.fear = clamp01(this.fear + severity * 0.5);
    this.daze += severity * (isHead ? 0.5 : isTorso ? 0.16 : 0.07);
    this.doll.weaken(h.bone, clamp01(severity * 1.5 + 0.15));
    this.balance.shock = Math.max(
      this.balance.shock,
      clamp01(severity * (isLeg ? 1.15 : isHead ? 0.8 : 0.85)),
    );
    if (this.flee > 0 || severity > 0.15) this.gesture = null;
    this.emit({ type: 'hurt', severity, hit: h });

    if (this.state === 'out') {
      this.timer = Math.max(this.timer, 1.5);
      return severity;
    }
    const steady = this.doll.tuning.balance;
    const lights = isHead ? 1.25 : isTorso ? 1.75 : 2.5;
    if (this.daze >= 1 || severity > lights) this.knockOut();
    else if (this.state === 'stand' && severity > (isLeg ? 0.85 : 1.05) * (0.4 + 0.6 * steady)) this.fall();
    else if (this.state === 'rise' && severity > 0.25) this.fall();
    else if (this.state === 'down') this.timer = Math.max(this.timer, 0.6 + severity * 1.5);
    return severity;
  }

  knockOut(seconds?: number): void {
    this.timer = (seconds ?? this.rng.range(4.5, 7)) / Math.max(0.2, this.doll.tuning.recovery);
    this.daze = Math.max(1, Math.min(1.3, this.daze));
    this.letGo();
    this.setState('out');
  }

  fall(): void {
    if (this.state === 'out' || this.state === 'fall') return;
    this.letGo();
    this.setState('fall');
  }

  /** Someone nearby just had a bad time. */
  frighten(amount: number): void {
    if (this.temperament === 'dummy' || this.state === 'out') return;
    const before = this.fear;
    this.fear = clamp01(this.fear + amount * (this.temperament === 'nervous' ? 1.5 : this.temperament === 'cocky' ? 0.5 : 1));
    if (before < 0.55 && this.fear >= 0.55) this.emit({ type: 'scared' });
  }

  private letGo(): void {
    this.balance.release();
    this.engaged = false;
    this.gesture = null;
    this.flee = 0;
    this.walkTime = 0;
  }

  /** Stand somewhere, fresh. Used by reset and respawn. */
  reset(position: Vector3, yaw: number): void {
    this.balance.release();
    this.doll.place(position, yaw);
    this.dead = false;
    this.blood = 1;
    this.daze = this.pain = this.fear = 0;
    this.failures = 0;
    this.flee = 0;
    this.walkTime = 0;
    this.gesture = null;
    this.home.copy(position).setY(0);
    this.homeYaw = yaw;
    this.pose.set(POSES.stand);
    this.balance.height = 1;
    this.balance.lean = this.balance.chestLean = this.balance.chestYaw = 0;
    this.balance.strength = 1;
    this.balance.engage(yaw, true);
    this.setState('stand');
  }

  // --------------------------------------------------------------------- update

  update(dt: number): void {
    this.stateTime += dt;
    this.clock += dt;
    this.glanceTime = Math.max(0, this.glanceTime - dt);
    this.talking = Math.max(0, this.talking - dt);
    this.pain *= Math.exp(-1.1 * dt);
    this.fear = Math.max(0, this.fear - dt * 0.09);
    if (this.state === 'stand') this.daze = Math.max(0, this.daze - dt * 0.07);
    // Running dry: first dizzy, then on the floor, then gone.
    if (this.blood < 0.62 && !this.dead) {
      this.daze = Math.max(this.daze, clamp01((0.62 - this.blood) * 2.4));
      if (this.blood < 0.32 && this.state !== 'out') this.knockOut(8);
    }
    const doll = this.doll;
    doll.updateMassCentre();
    doll.recoverWeakness(dt);

    // Everything asleep and unconscious: nothing to compute.
    if (this.state === 'out' && !doll.isAwake() && (this.dead || this.timer > dt)) {
      this.timer -= dt;
      return;
    }

    switch (this.state) {
      case 'stand':
        this.updateStand(dt);
        break;
      case 'fall':
        this.updateFall(dt);
        break;
      case 'down':
        this.updateDown(dt);
        break;
      case 'rise':
        this.updateRise(dt);
        break;
      case 'out':
        this.updateOut(dt);
        break;
    }

    if (this.state !== 'out' || this.spasm > 0) doll.drive(this.pose);
    this.balance.update(dt);
    doll.applyMuscles();
  }

  private seek(target: Pose, rate: number, dt: number, from = 0, to = POSE_SIZE): void {
    blendPose(this.pose, target, 1 - Math.exp(-rate * dt), from, to);
  }

  private updateStand(dt: number): void {
    const b = this.balance;
    const t = this.clock;
    const doll = this.doll;
    const pelvis = doll.part(Bone.Pelvis);
    const woozy = clamp01(this.daze);
    const dummy = this.temperament === 'dummy';

    if (b.verdict !== 'ok' || !this.canStand) {
      this.fall();
      return;
    }
    if (!b.enabled) b.engage(yawOf(pelvis.quat));
    b.strength = clamp01((1 - woozy * 0.42) * lerp(0.35, 1, clamp01(doll.tuning.balance)) * (this.held ? 0.6 : 1));

    this.think(dt);

    // --- Posture goal.
    const goal = this.goal;
    const speed = Math.hypot(b.move.x, b.move.z);
    const scared = this.fear > 0.62 && !dummy;
    const panicking = this.flee > 0;
    if (panicking) goal.set(Math.sin(t * 13) > 0 ? POSES.windmillA : POSES.windmillB);
    else if (scared && speed < 0.05) goal.set(this.fear > 0.85 ? POSES.cower : POSES.guard);
    else if (this.gesture) {
      goal.set(POSES[this.gesture]);
      this.animateGesture(goal, this.gesture, t);
    } else if (this.talking > 0 && !dummy) goal.set(Math.sin(t * 5.2) > 0 ? POSES.talkA : POSES.talkB);
    else goal.set(POSES.relaxed);

    // Staggering: arms fly out for balance.
    const wobble = clamp01((b.reach - 0.14) * 3.2 + b.shock * 0.9) * (speed > 0.05 ? 0.25 : 1);
    if (wobble > 0.05) {
      const flap = Math.sin(t * 9.5) > 0 ? POSES.windmillA : POSES.windmillB;
      blendPose(goal, flap, wobble * 0.85, P.armL, P.legL);
    }

    // Walking: arms swing against the legs.
    if (speed > 0.05 && !panicking) {
      const [L, R] = b.feet;
      const fx = Math.sin(b.heading);
      const fz = Math.cos(b.heading);
      const phase = clamp(((L.at.x - R.at.x) * fx + (L.at.z - R.at.z) * fz) * 1.5, -0.8, 0.8);
      goal[P.armL + 2] = goal[P.armL + 2]! - phase * 0.8;
      goal[P.armR + 2] = goal[P.armR + 2]! + phase * 0.8;
      goal[P.armL + 4] = 0.45 - phase * 0.25;
      goal[P.armR + 4] = 0.45 + phase * 0.25;
      goal[P.chest + 1] = phase * -0.12;
    }

    // Breathing, fidgeting, and the wobble of the recently concussed.
    if (!dummy) {
      const breath = Math.sin(t * (1.5 + this.fear * 3.5));
      goal[P.chest] = goal[P.chest]! + breath * 0.018 * (1 + this.fear * 2);
      goal[P.armL] = goal[P.armL]! + noise1(t * 0.6, 3) * 0.05;
      goal[P.armR] = goal[P.armR]! + noise1(t * 0.55, 4) * 0.05;
      b.sway.set(
        noise1(t * 0.35, 1) * 0.018 + noise1(t * 1.3, 5) * 0.075 * woozy,
        breath * 0.0025,
        noise1(t * 0.3, 2) * 0.014 + noise1(t * 1.1, 6) * 0.075 * woozy,
      );
      if (this.fear > 0.5) {
        const shake = Math.sin(t * 41) * 0.03 * this.fear;
        goal[P.armL + 4] = goal[P.armL + 4]! + shake;
        goal[P.armR + 4] = goal[P.armR + 4]! - shake;
      }
    } else b.sway.set(0, 0, 0);

    this.look(dt, goal, woozy);

    // Doubled over after a gut punch.
    const gut = this.lastHitBone <= Bone.Spine ? clamp01(this.pain * 0.9) : 0;
    const crouch = scared && !panicking && speed < 0.05 ? (this.fear > 0.85 ? 0.3 : 0.07) : 0;
    b.height = damp(b.height, 1 - crouch - gut * 0.1, 7, dt);
    b.lean = damp(b.lean, gut * 0.35 + speed * 0.035 + (crouch > 0.2 ? 0.25 : 0), 7, dt);
    b.chestLean = damp(b.chestLean, gut * 0.7 + speed * 0.05 + (crouch > 0.2 ? 0.5 : crouch), 7, dt);
    b.chestYaw = damp(b.chestYaw, this.headYaw * 0.3, 5, dt);

    const loose = 1 - woozy * 0.35;
    doll.setTone(0.95 * loose, 0.9 * loose, (0.5 + wobble * 0.5 + (this.gesture ? 0.35 : 0)) * loose, 1);
    this.seek(goal, wobble > 0.2 || panicking ? 16 : 7, dt);
  }

  /** Small loops that keep a held gesture alive. */
  private animateGesture(goal: Pose, name: PoseName, t: number): void {
    if (name === 'wave') goal[P.armR + 3] = goal[P.armR + 3]! + Math.sin(t * 10) * 0.42;
    else if (name === 'shakeFist') goal[P.armR + 4] = goal[P.armR + 4]! + Math.sin(t * 15) * 0.32;
    else if (name === 'dustOff') {
      goal[P.armL + 4] = goal[P.armL + 4]! + Math.sin(t * 11) * 0.28;
      goal[P.armR + 4] = goal[P.armR + 4]! + Math.sin(t * 11 + 2.4) * 0.28;
    } else if (name === 'cheer') {
      goal[P.armL + 1] = goal[P.armL + 1]! + Math.sin(t * 9) * 0.25;
      goal[P.armR + 1] = goal[P.armR + 1]! + Math.sin(t * 9) * 0.25;
    } else if (name === 'scratchHead') goal[P.armR + 4] = goal[P.armR + 4]! + Math.sin(t * 13) * 0.1;
    else if (name === 'facepalm') goal[P.neck + 1] = goal[P.neck + 1]! + Math.sin(t * 5) * 0.2;
    else if (name === 'beg') {
      goal[P.armL + 1] = goal[P.armL + 1]! + Math.sin(t * 8) * 0.06;
      goal[P.armR + 1] = goal[P.armR + 1]! + Math.sin(t * 8) * 0.06;
    } else if (name === 'point') goal[P.armR + 4] = goal[P.armR + 4]! + Math.max(0, Math.sin(t * 7)) * 0.35;
  }

  /** Gestures, wandering, fear. */
  private think(dt: number): void {
    const b = this.balance;
    b.move.set(0, 0, 0);
    if (this.temperament === 'dummy') {
      b.heading += clamp(wrapAngle(this.homeYaw - b.heading), -2 * dt, 2 * dt);
      return;
    }
    const pos = this.doll.part(Bone.Pelvis).pos;

    // Run from the player when properly frightened.
    let near = 99;
    if (this.threat) {
      near = Math.hypot(this.threat.x - pos.x, this.threat.z - pos.z);
      if (this.threatArmed && near < 2.6 && this.fear > 0.12) this.frighten(dt * 0.5);
      if (this.fear > 0.72 && near < 4 && this.flee <= 0 && this.rng.chance(dt * 1.6)) {
        this.flee = this.rng.range(1.2, 2.4);
        this.walkYaw = Math.atan2(pos.x - this.threat.x, pos.z - this.threat.z) + this.rng.range(-0.7, 0.7);
      }
    }
    if (this.flee > 0) {
      this.flee -= dt;
      if (!this.clearAhead(pos, this.walkYaw, 1.1)) {
        const turned = this.findClear(pos, this.walkYaw, 1.6);
        if (turned === null) this.flee = 0;
        else this.walkYaw = turned;
      }
      this.steer(this.walkYaw, 2.9, dt, 7);
      return;
    }

    // Stroll, or drift back to where we belong.
    this.nextWalk -= dt;
    if (this.walkTime > 0) {
      this.walkTime -= dt;
      if (!this.clearAhead(pos, this.walkYaw, 0.9)) {
        const turned = this.findClear(pos, this.walkYaw, 1.4);
        if (turned === null) this.walkTime = 0;
        else this.walkYaw = turned;
      }
      this.steer(this.walkYaw, 1.05, dt, 3.5);
      return;
    }
    if (this.wander && this.nextWalk <= 0 && this.fear < 0.4) {
      this.nextWalk = this.rng.range(5, 14);
      this.walkTime = this.rng.range(1.2, 3);
      const away = Math.hypot(pos.x - this.home.x, pos.z - this.home.z);
      this.walkYaw =
        away > 2.2
          ? Math.atan2(this.home.x - pos.x, this.home.z - pos.z)
          : this.rng.range(-Math.PI, Math.PI);
      this.gesture = null;
      return;
    }

    // Face whoever is interesting.
    let face = b.heading;
    if (this.lookAt && near < 7) face = Math.atan2(this.lookAt.x - pos.x, this.lookAt.z - pos.z);
    const off = wrapAngle(face - b.heading);
    if (Math.abs(off) > 0.85 || this.fear > 0.5) b.heading += clamp(off, -2.6 * dt, 2.6 * dt);

    // Idle gestures.
    if (this.gesture) {
      this.gestureTime -= dt;
      if (this.gestureTime <= 0) this.gesture = null;
    } else {
      this.nextGesture -= dt;
      if (this.nextGesture <= 0 && this.fear < 0.45 && this.pain < 0.2) {
        this.nextGesture = this.rng.range(4, 11);
        this.play(this.rng.pick(GESTURES[this.temperament]), this.rng.range(1.6, 3.4));
      }
    }
  }

  play(name: PoseName, seconds: number): void {
    if (this.state !== 'stand') return;
    this.gesture = name;
    this.gestureTime = seconds;
    this.emit({ type: 'gesture', name });
  }

  private steer(yaw: number, speed: number, dt: number, turn: number): void {
    const b = this.balance;
    b.heading += clamp(wrapAngle(yaw - b.heading), -turn * dt, turn * dt);
    const aligned = clamp01(Math.cos(wrapAngle(yaw - b.heading)));
    b.move.set(Math.sin(b.heading), 0, Math.cos(b.heading)).multiplyScalar(speed * aligned);
  }

  private clearAhead(pos: Vector3, yaw: number, dist: number): boolean {
    _p.set(pos.x, pos.y - 0.35, pos.z);
    _d.set(Math.sin(yaw), 0, Math.cos(yaw));
    return !this.doll.world.raycast(_p, _d, dist, Layer.QuerySolid, _hit);
  }

  private findClear(pos: Vector3, yaw: number, dist: number): number | null {
    const first = this.rng.sign();
    for (const a of [0.7, 1.3, 1.9, 2.6]) {
      for (const s of [first, -first]) if (this.clearAhead(pos, yaw + a * s, dist)) return yaw + a * s;
    }
    return null;
  }

  private look(dt: number, goal: Pose, woozy: number): void {
    const head = this.doll.part(Bone.Head);
    let yaw = 0;
    let pitch = 0;
    const target = this.gazeTarget;
    if (target && this.temperament !== 'dummy') {
      _d.copy(target).sub(head.pos);
      const dist = _d.length();
      if (dist < 8) {
        yaw = clamp(wrapAngle(Math.atan2(_d.x, _d.z) - this.balance.heading), -1.15, 1.15);
        pitch = clamp(-Math.asin(clamp(_d.y / Math.max(0.3, dist), -1, 1)), -0.6, 0.6);
      }
    }
    if (yaw === 0 && this.temperament !== 'dummy') {
      yaw = noise1(this.clock * 0.25, 8) * 0.8;
      pitch = noise1(this.clock * 0.2, 9) * 0.15;
    }
    this.headYaw = damp(this.headYaw, yaw, 7, dt);
    this.headPitch = damp(this.headPitch, pitch, 7, dt);
    const share = this.balance.chestYaw;
    goal[P.neck + 1] = goal[P.neck + 1]! + this.headYaw - share + noise1(this.clock * 1.7, 11) * 0.35 * woozy;
    goal[P.neck] = goal[P.neck]! + this.headPitch - this.balance.chestLean * 0.6;
    goal[P.neck + 2] = goal[P.neck + 2]! + noise1(this.clock * 1.4, 12) * 0.4 * woozy;
  }

  private updateFall(dt: number): void {
    const doll = this.doll;
    const chest = doll.part(Bone.Chest);
    const pelvis = doll.part(Bone.Pelvis);
    const height = Math.min(chest.pos.y, pelvis.pos.y) - this.groundBelow(pelvis.pos);
    const speed = doll.comVel.length();
    const t = this.stateTime;

    if (height > 1.25 || (height > 0.9 && t > 0.7) || this.held) {
      // Airborne or dangling: flail.
      const pose = Math.sin(this.clock * 11) > 0 ? POSES.airA : POSES.airB;
      this.seek(pose, 13, dt);
      doll.setTone(0.55, 0.5, 0.75, 0.6);
    } else {
      // Reach for the floor on the side we are going down.
      _up.set(0, 1, 0).applyQuaternion(chest.quat);
      const yaw = yawOf(chest.quat);
      const dx = _up.x + doll.comVel.x * 0.18;
      const dz = _up.z + doll.comVel.z * 0.18;
      const fwd = dx * Math.sin(yaw) + dz * Math.cos(yaw);
      const left = dx * Math.cos(yaw) - dz * Math.sin(yaw);
      const pose =
        Math.abs(fwd) >= Math.abs(left) * 0.8
          ? fwd > 0
            ? POSES.fallForward
            : POSES.fallBack
          : left > 0
            ? POSES.fallLeft
            : POSES.fallRight;
      this.seek(pose, 15, dt);
      const brace = clamp01(t * 5);
      doll.setTone(lerp(0.25, 0.5, brace), 0.75, lerp(0.35, 0.85, brace), lerp(0.12, 0.35, brace));
    }

    if (!this.held && height < 0.42 && speed < 1.3 && t > 0.35) {
      this.timer = this.rng.range(0.8, 1.6) + this.daze * 2.2 + clamp01(this.pain) * 1.2;
      this.timer /= Math.max(0.2, doll.tuning.recovery);
      this.setState('down');
    } else if (t > 7 && speed < 0.4) {
      this.timer = 0.4;
      this.setState('down');
    }
  }

  private updateDown(dt: number): void {
    const doll = this.doll;
    if (this.held) {
      this.setState('fall');
      return;
    }
    const height = doll.part(Bone.Pelvis).pos.y - this.groundBelow(doll.part(Bone.Pelvis).pos);
    if (height > 0.75 || doll.comVel.length() > 3.2) {
      this.setState('fall');
      return;
    }
    const hurt = clamp01(this.pain + this.daze * 0.6);
    const pose =
      this.temperament === 'dummy'
        ? POSES.sprawl
        : this.lastHitBone === Bone.Head
          ? POSES.clutchHead
          : hurt > 0.3
            ? POSES.curl
            : POSES.sprawl;
    this.goal.set(pose);
    // Writhe a little. It is not that bad. It is a bit bad.
    const w = this.temperament === 'dummy' ? 0 : hurt * 0.5;
    const t = this.clock;
    this.goal[P.spine] = this.goal[P.spine]! + noise1(t * 1.6, 21) * 0.5 * w;
    this.goal[P.legL] = this.goal[P.legL]! + noise1(t * 1.9, 22) * 1.1 * w;
    this.goal[P.legR] = this.goal[P.legR]! + noise1(t * 1.7, 23) * 1.1 * w;
    this.goal[P.neck + 1] = this.goal[P.neck + 1]! + noise1(t * 1.3, 24) * 0.8 * w;
    this.seek(this.goal, 4, dt);
    const tone = lerp(0.14, 0.4, hurt);
    doll.setTone(tone, tone + 0.15, tone + 0.1, tone);

    if (!this.autoRecover) return;
    this.timer -= dt;
    if (this.timer > 0 || doll.comVel.length() > 0.9) return;
    if (this.canStand) this.startRise();
    else this.crawl(dt);
  }

  /** No legs to speak of: drag the rest along by the elbows, away from whoever did this. */
  private crawl(dt: number): void {
    const doll = this.doll;
    const chest = doll.part(Bone.Chest);
    const arm = (o: number): boolean => doll.attached[o + 1] === 1 && !doll.gone[o + 1] && !doll.broken[o - 1] && !doll.broken[o];
    const left = arm(Bone.UpperArmL);
    const right = arm(Bone.UpperArmR);
    if (this.temperament === 'dummy' || (!left && !right) || this.timer < -9) {
      if (this.timer < -13) this.timer = this.rng.range(1.5, 4);
      return;
    }
    if (this.threat) this.walkYaw = Math.atan2(chest.pos.x - this.threat.x, chest.pos.z - this.threat.z);
    if (!this.clearAhead(_a.copy(chest.pos).setY(chest.pos.y + 0.5), this.walkYaw, 0.8)) {
      const turned = this.findClear(_a, this.walkYaw, 1.1);
      if (turned === null) return;
      this.walkYaw = turned;
    }
    doll.wake();
    const t = this.clock * 3.1;
    const reach = Math.sin(t);
    this.goal.set(POSES.pushUp);
    this.goal.set(POSES.sprawl.subarray(P.legL), P.legL);
    for (const [at, r] of [[P.armL, left ? reach : 0], [P.armR, right ? -reach : 0]] as const) {
      this.goal[at + 1] = this.goal[at + 1]! + r * 0.55;
      this.goal[at + 2] = this.goal[at + 2]! + r * 0.35;
    }
    this.goal[P.neck] = this.goal[P.neck]! - 0.35;
    this.seek(this.goal, 7, dt);
    doll.setTone(0.4, 0.6, 0.6, 0.15);
    // Each stroke of an arm pulls the chest along; friction does the rest.
    const pull = Math.max(0, left && right ? Math.abs(Math.cos(t)) : left ? Math.cos(t) : -Math.cos(t));
    _d.set(Math.sin(this.walkYaw), 0.1, Math.cos(this.walkYaw)).multiplyScalar(pull * doll.mass * 11 * (0.4 + 0.6 * this.blood));
    if (doll.comVel.length() < 0.55) chest.addForce(_d);
    _up.set(0, 0, 1).applyQuaternion(chest.quat);
    // Roll onto the front, head first.
    if (_up.y > -0.5) chest.addTorque(_a.set(0, 1, 0).applyQuaternion(chest.quat).multiplyScalar(26));
    _up.set(0, 1, 0).applyQuaternion(chest.quat);
    const off = wrapAngle(this.walkYaw - Math.atan2(_up.x, _up.z));
    chest.addTorque(_a.set(0, clamp(off, -1, 1) * 22, 0));
  }

  private updateOut(dt: number): void {
    this.doll.setTone(0, 0, 0, 0);
    if (this.dead) {
      // The nerves take a few seconds to hear about it.
      if (this.spasm <= 0) return;
      this.spasm -= dt;
      const t = this.clock;
      const jerk = Math.max(0, noise1(t * 5.5, 31) - 0.25) * clamp01(this.spasm * 0.5);
      this.goal.set(POSES.sprawl);
      for (const [at, seed] of [[P.legL, 32], [P.legR, 33], [P.armL, 34], [P.armR, 35]] as const) this.goal[at] = this.goal[at]! + noise1(t * 7, seed) * 1.6;
      this.seek(this.goal, 18, dt);
      this.doll.setTone(jerk * 0.5, jerk * 0.6, jerk * 1.1, jerk * 0.9);
      return;
    }
    if (!this.autoRecover || this.held) return;
    this.timer -= dt;
    if (this.timer <= 0) {
      this.daze = 0.55;
      this.timer = 0.9 / Math.max(0.2, this.doll.tuning.recovery);
      this.lastHitBone = Bone.Head;
      this.pose.set(POSES.sprawl);
      this.doll.wake();
      this.setState('down');
    }
  }

  private startRise(): void {
    const chest = this.doll.part(Bone.Chest);
    const pelvis = this.doll.part(Bone.Pelvis);
    _d.set(0, 0, 1).applyQuaternion(chest.quat);
    this.riseFaceUp = _d.y > 0;
    // Spine direction along the floor. Sitting up faces the feet; pushing up faces the head.
    _up.copy(chest.pos).sub(pelvis.pos).setY(0);
    if (_up.lengthSq() < 1e-4) _up.set(0, 1, 0).applyQuaternion(chest.quat).setY(0);
    const s = this.riseFaceUp ? -1 : 1;
    this.riseYaw = Math.atan2(_up.x * s, _up.z * s);
    this.engaged = false;
    this.doll.wake();
    this.setState('rise');
  }

  private updateRise(dt: number): void {
    const t = this.stateTime * clamp(this.doll.tuning.recovery, 0.4, 2.5);
    if (this.held) {
      this.fall();
      return;
    }
    if (this.riseFaceUp) this.riseFromBack(t, dt);
    else this.riseFromFront(t, dt);
  }

  private engageRise(height: number): void {
    if (this.engaged) return;
    this.engaged = true;
    const b = this.balance;
    b.engage(this.riseYaw, false, 0);
    b.height = height;
    b.lean = 0;
    b.chestLean = 0;
    b.chestYaw = 0;
    b.move.set(0, 0, 0);
    b.sway.set(0, 0, 0);
  }

  /** Face down: push up, knees under, crouch, stand. */
  private riseFromFront(t: number, dt: number): void {
    const doll = this.doll;
    const b = this.balance;
    const T1 = 0.5;
    const T2 = 1.35;
    const T3 = 2.05;
    if (t < T1) {
      const k = smooth(t / T1);
      this.seek(POSES.pushUp, 9, dt);
      doll.setTone(lerp(0.3, 0.8, k), 0.7, lerp(0.35, 0.9, k), lerp(0.3, 0.75, k));
      return;
    }
    this.engageRise(0.34);
    if (t < T2) {
      const k = (t - T1) / (T2 - T1);
      b.blend = clamp(k * 1.05, 0, 0.999);
      b.strength = lerp(0.45, 0.85, k);
      b.height = lerp(0.34, 0.52, smooth(k));
      b.lean = 0.2;
      b.chestLean = 0.5;
      this.seek(POSES.crouch, 8, dt);
      doll.setTone(0.85, 0.8, 0.7, 0.9);
      return;
    }
    this.finishRise(clamp01((t - T2) / (T3 - T2)), 0.52, 0.2, 0.5, dt);
  }

  /** On the back: sit up, pull the feet in, rock forward over them, stand. */
  private riseFromBack(t: number, dt: number): void {
    const doll = this.doll;
    const b = this.balance;
    const T1 = 0.4;
    const T2 = 1.1;
    const T3 = 1.7;
    const T4 = 2.35;
    if (t < T1) {
      const k = smooth(t / T1);
      this.seek(POSES.sitUp, 9, dt);
      doll.setTone(lerp(0.3, 0.85, k), 0.8, lerp(0.35, 0.8, k), lerp(0.3, 0.8, k));
      return;
    }
    this.engageRise(0.17);
    if (t < T2) {
      // Torso comes up while the seat stays on the floor.
      const k = (t - T1) / (T2 - T1);
      b.blend = clamp(k * 1.25, 0, 0.999);
      b.boost = 2.4;
      b.strength = 0.9;
      b.height = 0.17;
      b.stepping = false;
      b.overFeet = 0.1;
      b.lean = -0.12;
      b.chestLean = 0.55;
      b.tuckFeet(0.3 * doll.plan.scale, 1 - Math.exp(-7 * dt));
      this.seek(POSES.sitUp, 8, dt);
      doll.setTone(0.9, 0.85, 0.8, 0.85);
      return;
    }
    if (t < T3) {
      // Head over toes, then the hips follow.
      const k = smooth((t - T2) / (T3 - T2));
      b.blend = 0.999;
      b.boost = 2;
      b.strength = 0.95;
      b.stepping = false;
      b.overFeet = lerp(0.2, 1, k);
      b.height = lerp(0.17, 0.5, k * k);
      b.lean = lerp(-0.12, 0.55, k);
      b.chestLean = lerp(0.55, 0.95, k);
      this.seek(POSES.crouch, 9, dt);
      doll.setTone(0.9, 0.85, 0.75, 0.95);
      return;
    }
    this.finishRise(clamp01((t - T3) / (T4 - T3)), 0.5, 0.55, 0.95, dt);
  }

  private finishRise(k: number, height: number, lean: number, chestLean: number, dt: number): void {
    const b = this.balance;
    const e = smooth(k);
    b.blend = 1;
    b.boost = lerp(1.7, 1, k);
    b.stepping = true;
    b.overFeet = 1;
    b.strength = 0.95;
    b.height = lerp(height, 1, e);
    b.lean = lerp(lean, 0, e);
    b.chestLean = lerp(chestLean, 0, e);
    this.seek(POSES.relaxed, 6, dt);
    this.doll.setTone(0.9, 0.85, 0.6, 1);
    if (b.verdict !== 'ok' && k > 0.35) {
      this.retry();
      return;
    }
    if (k >= 1) {
      this.failures = 0;
      this.setState('stand');
      this.nextGesture = this.rng.range(2, 6);
      if (this.temperament !== 'dummy') this.play(this.rng.pick(COMEBACK[this.temperament]), 1.9);
      this.emit({ type: 'recovered' });
    }
  }

  private retry(): void {
    this.failures++;
    this.letGo();
    this.timer = 0.5 + this.failures * 0.6;
    this.setState('down');
  }

  private groundBelow(p: Vector3): number {
    _p.copy(p);
    if (this.doll.world.raycast(_p, _down, 6, Layer.QuerySolid, _hit)) return _hit.point.y;
    return p.y - 6;
  }

  destroy(): void {
    this.balance.destroy();
  }
}

const _hit = makeHit();
const _p = new Vector3();
const _d = new Vector3();
const _a = new Vector3();
const _up = new Vector3();
const _down = new Vector3(0, -1, 0);
