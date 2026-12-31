import {
  Bone as ThreeBone,
  type BufferGeometry,
  Matrix4,
  type MeshStandardMaterial,
  Quaternion,
  type Scene,
  Skeleton,
  SkinnedMesh,
  Sphere,
  Vector3,
} from 'three';
import { clamp01, damp, Rng, rng } from '../core/mathx.ts';
import type { PhysBody } from '../physics/PhysBody.ts';
import type { PhysicsWorld } from '../physics/PhysicsWorld.ts';
import { Bone, BONE_COUNT, BONE_PARENT, type BodyPlan, buildPlan } from '../ragdoll/BodyPlan.ts';
import { Brain, type BrainEvent, type Hit } from '../ragdoll/Brain.ts';
import { Ragdoll, type RagdollTuning } from '../ragdoll/Ragdoll.ts';
import { type CharacterUniforms, createCharacterMaterial } from './CharacterMaterial.ts';
import { buildCharacterGeometry, type FaceSpec } from './CharacterMesh.ts';
import { Face } from './Face.ts';
import { goreRules, Injuries, type Verdict, WoundKind } from './Injury.ts';
import type { Look } from './looks.ts';
import { type Bark, quip } from './quips.ts';
import { type Attachment, carve, limbAxis, release, shardFor, stumpFor } from './Stumps.ts';

interface Prepared {
  plan: BodyPlan;
  geometry: BufferGeometry;
  face: FaceSpec;
}

/** Sculpted bodies are cached, so spawning a second Gary is instant. */
const prepared = new Map<string, Prepared>();

export function prepareLook(look: Look, detail: number): Prepared {
  const key = `${look.id}:${detail}`;
  let p = prepared.get(key);
  if (!p) {
    const plan = buildPlan(look.build);
    const { geometry, face } = buildCharacterGeometry(plan, look, detail);
    p = { plan, geometry, face };
    prepared.set(key, p);
  }
  return p;
}

export interface CharacterHooks {
  /** A line was spoken. Returns how long it takes to say. */
  onSay(c: Character, text: string, bark: Bark): number;
  onEvent(c: Character, e: BrainEvent): void;
}

/** Something that calls for blood, noise or both. Read and cleared by the bleeding system. */
export type News =
  | { type: 'sever'; joint: number; at: Vector3; out: Vector3 }
  | { type: 'burst'; bone: number; at: Vector3; dir: Vector3 }
  | { type: 'fracture'; joint: number; at: Vector3 }
  | { type: 'teeth'; count: number; at: Vector3; dir: Vector3 }
  | { type: 'died'; at: Vector3 };

let nextId = 1;

/** One member of staff: physics body, brain, skin, face and opinions. */
export class Character {
  readonly id = nextId++;
  readonly look: Look;
  readonly doll: Ragdoll;
  readonly brain: Brain;
  readonly mesh: SkinnedMesh;
  readonly face: Face;
  private readonly bones: ThreeBone[] = [];
  private readonly uniforms: CharacterUniforms;
  private readonly material: MeshStandardMaterial;
  private readonly hooks: CharacterHooks;
  private readonly scene: Scene;
  readonly injuries: Injuries;
  readonly news: News[] = [];
  private readonly whole: BufferGeometry;
  private readonly attachments: Attachment[] = [];
  private recut = false;
  private pale = 0;
  private wail = 0;
  private quiet = 0;
  private nextIdle = rng.range(5, 16);
  private airTime = 0;
  private wasStill = false;
  /** Total punishment taken, for score and stats. */
  damage = 0;
  readonly spawn = new Vector3();
  spawnYaw = 0;
  removed = false;
  /** Posed by hand in creative mode. */
  frozen = false;
  /** World time the player last had a hand in what happens to this person. */
  lastTouch = -99;
  /** Refractory time per bone, so one crash does not count as twenty. */
  readonly tender = new Float32Array(BONE_COUNT);
  greeted = false;

  constructor(
    world: PhysicsWorld,
    scene: Scene,
    look: Look,
    position: Vector3,
    yaw: number,
    tuning: RagdollTuning,
    detail: number,
    hooks: CharacterHooks,
  ) {
    this.look = look;
    this.hooks = hooks;
    this.scene = scene;
    this.spawn.copy(position);
    this.spawnYaw = yaw;
    const { plan, geometry, face } = prepareLook(look, detail);
    this.doll = new Ragdoll(world, plan, position, yaw, tuning);
    this.doll.owner = this;
    this.injuries = new Injuries(plan, new Rng(this.id * 104729), look.temperament === 'dummy');
    this.brain = new Brain(this.doll, { seed: this.id * 7919, temperament: look.temperament, yaw });
    this.brain.wander = look.wander;
    this.brain.onEvent = (e) => this.onBrain(e);

    const { material, uniforms } = createCharacterMaterial(look, face, plan.scale, {
      shoulder: plan.shoulderL,
      dir: plan.armDirL,
    });
    this.material = material;
    this.uniforms = uniforms;
    const inverses: Matrix4[] = [];
    for (let i = 0; i < BONE_COUNT; i++) {
      const b = new ThreeBone();
      b.matrixAutoUpdate = false;
      b.matrixWorldAutoUpdate = false;
      this.bones.push(b);
      const c = plan.bones[i]!.center;
      inverses.push(new Matrix4().makeTranslation(-c.x, -c.y, -c.z));
    }
    this.whole = geometry;
    this.mesh = new SkinnedMesh(geometry, material);
    this.mesh.bind(new Skeleton(this.bones, inverses), new Matrix4());
    this.mesh.castShadow = true;
    this.mesh.receiveShadow = true;
    this.mesh.matrixAutoUpdate = false;
    // Culling uses a live sphere around the body instead of the bind pose.
    this.mesh.boundingSphere = new Sphere(new Vector3(), 1.35 * plan.scale);
    scene.add(this.mesh);
    this.face = new Face(this.brain, uniforms);
    this.syncBones(1);
  }

  get name(): string {
    return this.look.name;
  }
  get head(): PhysBody {
    return this.doll.part(Bone.Head);
  }
  get chest(): PhysBody {
    return this.doll.part(Bone.Chest);
  }

  // --------------------------------------------------------------------- voice

  say(bark: Bark, chance = 1): void {
    if (this.removed || this.quiet > 0 || this.injuries.dead || this.brain.state === 'out' || !rng.chance(chance)) return;
    const seconds = this.hooks.onSay(this, quip(this.look.id, bark), bark);
    if (seconds <= 0) return;
    this.quiet = seconds + 0.6;
    if (this.brain.state === 'stand') this.brain.talk(seconds);
  }

  private onBrain(e: BrainEvent): void {
    if (e.type === 'hurt') {
      this.damage += e.severity;
      if (e.severity > 0.7) {
        this.quiet = 0;
        this.say('hurtBad', 0.7);
      } else if (e.severity > 0.16) this.say('hurt', 0.55);
    } else if (e.type === 'state') {
      if (e.to === 'down' && e.from === 'out') this.say('wake', 0.8);
      if (e.to === 'fall' && e.from === 'stand') this.say('fall', 0.3);
    } else if (e.type === 'recovered') this.say('recovered', 0.65);
    else if (e.type === 'scared') this.say('scared', 0.8);
    this.hooks.onEvent(this, e);
  }

  // ---------------------------------------------------------------------- hits

  /** Applies a blow: momentum to the body, news to the brain. Returns severity. */
  takeHit(h: Hit, applyImpulse: boolean): number {
    // A good knock brings a statue back to life.
    if (this.frozen && h.impulse > 12) this.freeze(false);
    if (applyImpulse) this.doll.strike(h.bone, h.dir, h.impulse, h.point);
    // What is no longer attached no longer hurts.
    const felt = this.doll.attached[h.bone] === 1;
    const severity = felt ? this.brain.hit(h) : this.brain.severity(h);
    if (severity <= 0 || this.doll.gone[h.bone]) return severity;
    this.doll.toBind(h.bone, h.point, _at);
    this.doll.toBindDir(h.bone, h.dir, _into);
    this.doll.toBindDir(h.bone, _down, _run);
    const v = this.injuries.hit({ bone: h.bone, at: _at, into: _into, down: _run, severity, hardness: h.hardness, source: h.source, with: h.with });
    this.suffer(v, h.point, h.dir, h.impulse);
    return severity;
  }

  /** Flying metal, fire and pressure, on whichever side faced it. */
  blast(from: Vector3, fall: number, fire: boolean): void {
    if (goreRules.level === 'off') return;
    const { doll, injuries } = this;
    if (fire && fall > 0.12) {
      const wounds = Math.round(1 + fall * 5);
      for (let i = 0; i < wounds; i++) {
        const bone = i === 0 ? Bone.Chest : rng.int(0, BONE_COUNT - 1);
        if (doll.gone[bone]) continue;
        const p = doll.part(bone);
        _dir.copy(p.pos).sub(from).normalize();
        doll.toBindDir(bone, _dir, _into);
        doll.toBindDir(bone, _down, _run);
        this.surface(bone, _into, _at);
        const deep = i === 0 ? 0.1 + 0.4 * fall : rng.range(0.25, 0.55) + 0.45 * fall;
        injuries.open({ bone, kind: i % 3 === 1 ? WoundKind.Gash : WoundKind.Blunt, at: _at, into: _into, down: _run, radius: i === 0 ? 0.05 + 0.05 * fall : rng.range(0.03, 0.06), depth: deep, burn: 0.45 + 0.55 * fall, soak: 0.03 + 0.06 * deep, run: 0.25 * deep, flow: deep });
      }
    }
    const v = injuries.blast(fall * (fire ? 1 : 0.45));
    this.suffer(v, doll.com, _dir.copy(doll.com).sub(from).normalize(), 40 + 160 * fall);
    for (const j of v.sever) {
      // Every piece gets its own idea of where to go.
      _dir.copy(doll.part(j + 1).pos).sub(from).normalize().multiplyScalar(rng.range(1.5, 6) * fall);
      _dir.x += rng.range(-2, 2) * fall;
      _dir.y += rng.range(1, 4) * fall;
      _dir.z += rng.range(-2, 2) * fall;
      for (const p of doll.mates(j + 1)) p.impulse(_v.copy(_dir).multiplyScalar(p.mass));
    }
  }

  /** Point on the skin of a bone, coming in along `into`. All in bind space. */
  private surface(bone: number, into: Vector3, out: Vector3): void {
    const def = this.doll.plan.bones[bone]!;
    const sh = def.shape;
    out.copy(def.center);
    if (sh.type === 'capsule') {
      out.addScaledVector(sh.dir, rng.range(-0.8, 0.8) * sh.halfHeight);
      _v.copy(into).addScaledVector(sh.dir, -into.dot(sh.dir)).normalize();
      out.addScaledVector(_v, -sh.radius);
    } else if (sh.type === 'sphere') out.addScaledVector(into, -sh.radius * 0.85);
    else {
      out.x += rng.range(-0.6, 0.6) * sh.half.x;
      out.y += rng.range(-0.6, 0.6) * sh.half.y;
      if (Math.abs(into.z) > Math.abs(into.x) * 0.7) out.z -= Math.sign(into.z) * sh.half.z;
      else out.x = def.center.x - Math.sign(into.x) * sh.half.x;
    }
  }

  private suffer(v: Verdict, at: Vector3, dir: Vector3, impulse: number): void {
    if (v.teeth) this.news.push({ type: 'teeth', count: v.teeth, at: at.clone(), dir: dir.clone() });
    for (const j of v.fracture) this.fracture(j, at);
    for (const b of v.burst) this.burst(b, dir);
    for (const j of v.sever) {
      if (!this.sever(j)) continue;
      _v.copy(dir).multiplyScalar(impulse * 0.22);
      _v.y += impulse * 0.05;
      this.doll.part(j + 1).impulse(_v);
    }
    if (v.dead) this.die();
  }

  /** Breaks a bone next to a joint. */
  fracture(joint: number, at?: Vector3): boolean {
    if (!this.doll.fracture(joint)) return false;
    const def = this.doll.plan.joints[joint]!;
    const where = this.doll.fromBind(def.child, def.pos, new Vector3());
    this.news.push({ type: 'fracture', joint, at: where });
    const hinge = def.type === 'hinge';
    // Now and then it comes out to have a look.
    if (hinge && at && !this.injuries.dry && this.attachments.length < 14 && rng.chance(0.6)) {
      const bone = rng.chance(0.5) ? def.child : def.parent;
      const along = limbAxis(this.doll.plan, bone - 1);
      const into = _into.set(rng.range(-0.5, 0.5), 0, joint === 4 || joint === 7 ? 1 : -1).addScaledVector(along, 0).normalize();
      const p = _at.copy(def.pos).addScaledVector(along, (bone === def.child ? 1 : -1) * 0.07);
      const r = this.doll.plan.bones[bone]!.shape;
      const thick = r.type === 'capsule' ? r.radius : 0.04;
      p.addScaledVector(into, -thick * 0.92);
      this.doll.toBindDir(bone, _down, _run);
      this.injuries.open({ bone, kind: WoundKind.Blunt, at: p, into, down: _run, radius: 0.026, depth: 0.7, soak: 0.085, run: 0.3, flow: 0.8 });
      this.attach(shardFor(this.doll.plan, bone, p, into, bone === def.child ? along.negate() : along, this.id + joint));
    }
    if (joint >= 9) this.brain.fall();
    return true;
  }

  /** Takes a limb, or the head, off at a joint. */
  sever(joint: number): boolean {
    const { doll } = this;
    const def = doll.plan.joints[joint]!;
    const at = doll.fromBind(def.parent, def.pos, new Vector3());
    const out = limbAxis(doll.plan, joint).applyQuaternion(doll.part(def.parent).quat);
    if (!doll.sever(joint)) return false;
    this.recut = true;
    if (!this.injuries.dry) {
      doll.toBindDir(def.parent, _down, _run);
      this.injuries.stump(joint, _run);
    }
    this.brain.pain = 1.4;
    this.brain.fear = 1;
    this.news.push({ type: 'sever', joint, at, out });
    if (joint === Bone.Head - 1) this.die();
    else if (joint >= 9 && doll.attached[def.parent]) this.brain.fall();
    return true;
  }

  /** Nothing left to sew back on. */
  burst(bone: number, dir: Vector3): boolean {
    const { doll } = this;
    if (!doll.burst(bone)) return false;
    this.recut = true;
    if (!this.injuries.dry && !doll.cut[bone - 1]) {
      doll.toBindDir(BONE_PARENT[bone]!, _down, _run);
      this.injuries.stump(bone - 1, _run);
    }
    this.news.push({ type: 'burst', bone, at: doll.part(bone).pos.clone(), dir: dir.clone() });
    if (bone === Bone.Head) this.die();
    return true;
  }

  die(): void {
    if (this.injuries.dead) return;
    this.injuries.dead = true;
    this.brain.die();
    if (!this.injuries.dry) this.news.push({ type: 'died', at: this.doll.com.clone() });
  }

  get dead(): boolean {
    return this.injuries.dead;
  }

  private attach(a: Attachment): void {
    this.attachments.push(a);
    this.scene.add(a.mesh);
    this.wasStill = false;
  }

  /** Rebuilds the mesh after something came off. */
  private cutMesh(): void {
    this.recut = false;
    this.wasStill = false;
    const shards = this.attachments.filter((a) => a.mesh.userData.shard as boolean);
    for (const a of this.attachments) if (!shards.includes(a)) this.scene.remove(a.mesh);
    this.attachments.length = 0;
    this.attachments.push(...shards);
    const was = this.mesh.geometry;
    if (this.doll.whole) this.mesh.geometry = this.whole;
    else {
      const { geometry, holes } = carve(this.whole, this.doll);
      this.mesh.geometry = geometry;
      for (const h of holes) this.attach(stumpFor(this.doll.plan, h, this.injuries.dry));
    }
    if (was !== this.whole) release(was);
  }

  /** Washes the blood off. The rest takes a reset. */
  clean(): void {
    this.injuries.wash();
    this.injuries.face.nose *= 0.2;
    this.injuries.face.mouth *= 0.2;
  }

  flash(amount: number): void {
    // A white blink belongs to the cartoon version. Real blows need no announcing.
    this.uniforms.uFlash.value = Math.max(this.uniforms.uFlash.value, amount * (goreRules.level === 'off' ? 1 : 0.22));
  }

  // -------------------------------------------------------------------- update

  /** Holds the pose they are in, like a statue, until released. */
  freeze(on: boolean): void {
    if (on === this.frozen) return;
    this.frozen = on;
    for (const b of this.doll.parts) b.setFrozen(on);
    this.wasStill = false;
    if (!on) this.brain.fall();
  }

  /** Fixed-step logic. */
  step(dt: number): void {
    if (this.frozen) return;
    this.suffering(dt);
    this.brain.update(dt);
    const airborne = this.brain.state === 'fall' && this.doll.com.y > 1.6 && this.doll.comVel.length() > 5;
    this.airTime = airborne ? this.airTime + dt : 0;
    if (airborne && this.airTime > 0.12 && this.airTime < 0.12 + dt * 1.5) {
      this.quiet = Math.min(this.quiet, 0.2);
      this.say('thrown', 0.75);
    }
    if (this.brain.state === 'stand' && this.brain.fear < 0.3) {
      this.nextIdle -= dt;
      if (this.nextIdle <= 0) {
        this.nextIdle = rng.range(11, 30);
        this.say('idle');
      }
    }
    // Lost below the floor or thrown out of the building: bring them back.
    if (this.doll.com.y < -8 || Math.abs(this.doll.com.x) > 60 || Math.abs(this.doll.com.z) > 60) this.reset();
  }

  /** Bleeding, and what it does to a person. */
  private suffering(dt: number): void {
    const { injuries, brain, doll } = this;
    if (injuries.step(dt, doll.attached)) this.die();
    brain.blood = injuries.blood;
    let agony = 0;
    for (let i = injuries.wounds.length - 1; i >= 0; i--) {
      const w = injuries.wounds[i]!;
      if (w.kind === WoundKind.Stump && doll.attached[w.bone]) agony = Math.max(agony, w.flow);
      if (w.flow < 0.12 || w.age < 0.35 || w.turned > 1) continue;
      doll.toBindDir(w.bone, _down, _run);
      w.askew = _run.dot(w.down) < 0.35 ? w.askew + dt : 0;
      if (w.askew > 0.45) injuries.reroute(w, _run);
    }
    if (agony > 0.1 && !injuries.dead && !injuries.dry) {
      brain.pain = Math.max(brain.pain, 0.35 + 0.6 * agony);
      brain.fear = Math.max(brain.fear, 0.8);
      this.wail -= dt;
      if (this.wail <= 0) {
        this.wail = rng.range(3, 6);
        this.quiet = Math.min(this.quiet, 0.1);
        this.say('hurtBad');
      }
    }
  }

  /** Per-frame visuals, interpolated between physics steps. */
  render(alpha: number, dt: number, time: number): void {
    this.quiet = Math.max(0, this.quiet - dt);
    this.face.update(dt);
    const u = this.uniforms;
    u.uTime.value = time;
    u.uFlash.value *= Math.exp(-14 * dt);
    this.dress(dt);
    if (this.recut) this.cutMesh();
    const awake = this.doll.isAwake();
    if (awake || !this.wasStill) this.syncBones(awake ? alpha : 1);
    this.wasStill = !awake;
  }

  /** Shows the injuries to the shader. */
  private dress(dt: number): void {
    const u = this.uniforms;
    const { wounds, face, blood, dead } = this.injuries;
    const real = goreRules.level !== 'off';
    u.uReal.value = real ? 1 : 0;
    let n = 0;
    for (const w of wounds) {
      let fade = 1;
      let wet = w.flow > 0.1 ? 1 : clamp01(1.25 - w.age / 42);
      if (!real) {
        // Paint, not injury: dries over twenty seconds, gone after a minute and a half.
        fade = clamp01((105 - w.age) / 15);
        wet = 0.18 + 0.82 * clamp01(1 - w.age / 22);
        if (fade <= 0) continue;
      }
      u.uW0.value[n]!.set(w.at.x, w.at.y, w.at.z, w.radius);
      u.uW1.value[n]!.set(real ? w.depth : 0, w.soak * fade, real ? w.burn : 0, wet);
      u.uW2.value[n]!.set(w.into.x, w.into.y, w.into.z, w.kind);
      u.uW3.value[n]!.set(w.down.x, w.down.y, w.down.z, real ? w.run : 0);
      n++;
    }
    u.uWoundN.value = n;
    const k = real ? 1 : 0;
    u.uHurtA.value.set(
      damp(u.uHurtA.value.x, face.nose * k, 1.6, dt),
      damp(u.uHurtA.value.y, face.mouth * k, 2.2, dt),
      damp(u.uHurtA.value.z, face.eyeL * k, 0.7, dt),
      damp(u.uHurtA.value.w, face.eyeR * k, 0.7, dt),
    );
    this.pale = damp(this.pale, clamp01((0.8 - blood) * 1.4 + (dead ? 0.4 : 0)) * k, 0.4, dt);
    u.uHurtB.value.set(face.teeth, this.face.gone * k, this.pale, face.shot);
  }

  private syncBones(alpha: number): void {
    const { doll } = this;
    for (let i = 0; i < BONE_COUNT; i++) {
      doll.parts[i]!.sample(alpha, _v, _q);
      this.bones[i]!.matrixWorld.compose(_v, _q, _one);
    }
    for (const a of this.attachments) a.mesh.matrixWorld.multiplyMatrices(this.bones[a.bone]!.matrixWorld, a.local);
    const sphere = this.mesh.boundingSphere!;
    sphere.center.copy(doll.part(Bone.Spine).pos);
    sphere.radius = 1.35 * doll.plan.scale;
    // Culling has to allow for bits of them being elsewhere.
    if (!doll.whole) for (let i = 1; i < BONE_COUNT; i++) if (!doll.attached[i]) sphere.radius = Math.max(sphere.radius, sphere.center.distanceTo(doll.parts[i]!.pos) + 0.5);
  }

  /** World position of the head as drawn, for speech bubbles. */
  headPosition(out: Vector3): Vector3 {
    return out.setFromMatrixPosition(this.bones[Bone.Head]!.matrixWorld);
  }

  // --------------------------------------------------------------------- reset

  reset(position?: Vector3, yaw?: number): void {
    this.freeze(false);
    this.brain.reset(position ?? this.spawn, yaw ?? this.spawnYaw);
    this.heal();
    this.damage = 0;
    this.quiet = 0;
    this.wasStill = false;
    this.tender.fill(0);
    this.syncBones(1);
  }

  /** Undoes every injury. The body itself is put together by the ragdoll's own reset. */
  private heal(): void {
    this.injuries.heal();
    this.news.length = 0;
    this.pale = this.wail = 0;
    this.uniforms.uHurtA.value.set(0, 0, 0, 0);
    this.uniforms.uHurtB.value.set(0, 0, 0, 0);
    for (const a of this.attachments) this.scene.remove(a.mesh);
    this.attachments.length = 0;
    this.recut = false;
    if (this.mesh.geometry !== this.whole) {
      release(this.mesh.geometry);
      this.mesh.geometry = this.whole;
    }
  }

  destroy(): void {
    if (this.removed) return;
    this.removed = true;
    this.heal();
    this.scene.remove(this.mesh);
    this.mesh.skeleton.dispose();
    this.material.dispose();
    this.brain.destroy();
    this.doll.destroy();
  }
}

const _v = new Vector3();
const _at = new Vector3();
const _into = new Vector3();
const _run = new Vector3();
const _dir = new Vector3();
const _down = new Vector3(0, -1, 0);
const _q = new Quaternion();
const _one = new Vector3(1, 1, 1);

/** The character a physics body belongs to, if any. */
export function characterOf(b: PhysBody | null | undefined): Character | null {
  const o = b?.owner;
  return o && o.kind === 'ragdoll' ? ((o as Ragdoll).owner as Character | null) : null;
}
