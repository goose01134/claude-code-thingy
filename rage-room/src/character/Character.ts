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
import { clamp01, rng } from '../core/mathx.ts';
import type { PhysBody } from '../physics/PhysBody.ts';
import type { PhysicsWorld } from '../physics/PhysicsWorld.ts';
import { Bone, BONE_COUNT, type BodyPlan, buildPlan } from '../ragdoll/BodyPlan.ts';
import { Brain, type BrainEvent, type Hit } from '../ragdoll/Brain.ts';
import { Ragdoll, type RagdollTuning } from '../ragdoll/Ragdoll.ts';
import { type CharacterUniforms, createCharacterMaterial, MAX_STAINS } from './CharacterMaterial.ts';
import { buildCharacterGeometry, type FaceSpec } from './CharacterMesh.ts';
import { Face } from './Face.ts';
import type { Look } from './looks.ts';
import { type Bark, quip } from './quips.ts';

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
  private stainNext = 0;
  private stainCount = 0;
  private readonly stainAge = new Float32Array(MAX_STAINS);
  private readonly stainSize = new Float32Array(MAX_STAINS);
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
    if (this.removed || this.quiet > 0 || this.brain.state === 'out' || !rng.chance(chance)) return;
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
    return this.brain.hit(h);
  }

  // -------------------------------------------------------------------- stains

  /** Leaves a red mark on whatever is at this world point of the body. */
  stain(bone: number, world: Vector3, radius: number): void {
    if (bone === Bone.Head) radius *= 0.62;
    this.doll.toBind(bone, world, _v);
    const list = this.uniforms.uStain.value;
    for (let i = 0; i < this.stainCount; i++) {
      const s = list[i]!;
      if (Math.hypot(s.x - _v.x, s.y - _v.y, s.z - _v.z) < radius * 0.8) {
        this.stainSize[i] = Math.min(0.12, Math.max(this.stainSize[i]!, radius) * 1.12);
        this.stainAge[i] = 0;
        return;
      }
    }
    const i = this.stainNext;
    this.stainNext = (i + 1) % MAX_STAINS;
    this.stainCount = Math.min(MAX_STAINS, this.stainCount + 1);
    this.uniforms.uStainN.value = this.stainCount;
    list[i]!.set(_v.x, _v.y, _v.z, 0.001);
    this.stainSize[i] = radius;
    this.stainAge[i] = 0;
  }

  clean(): void {
    this.stainCount = this.stainNext = 0;
    this.uniforms.uStainN.value = 0;
  }

  flash(amount: number): void {
    this.uniforms.uFlash.value = Math.max(this.uniforms.uFlash.value, amount);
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

  /** Per-frame visuals, interpolated between physics steps. */
  render(alpha: number, dt: number, time: number): void {
    this.quiet = Math.max(0, this.quiet - dt);
    this.face.update(dt);
    const u = this.uniforms;
    u.uTime.value = time;
    u.uFlash.value *= Math.exp(-14 * dt);
    for (let i = 0; i < this.stainCount; i++) {
      const age = (this.stainAge[i] = this.stainAge[i]! + dt);
      // Spread quickly, dry over twenty seconds, fade after a minute and a half.
      const grow = 1 - Math.exp(-age * 9);
      const fade = clamp01((105 - age) / 15);
      u.uStain.value[i]!.w = this.stainSize[i]! * grow * fade;
      u.uWet.value[i] = 0.18 + 0.82 * clamp01(1 - age / 22);
    }
    const awake = this.doll.isAwake();
    if (awake || !this.wasStill) this.syncBones(awake ? alpha : 1);
    this.wasStill = !awake;
  }

  private syncBones(alpha: number): void {
    for (let i = 0; i < BONE_COUNT; i++) {
      this.doll.parts[i]!.sample(alpha, _v, _q);
      this.bones[i]!.matrixWorld.compose(_v, _q, _one);
    }
    this.mesh.boundingSphere!.center.copy(this.doll.part(Bone.Spine).pos);
  }

  /** World position of the head as drawn, for speech bubbles. */
  headPosition(out: Vector3): Vector3 {
    return out.setFromMatrixPosition(this.bones[Bone.Head]!.matrixWorld);
  }

  // --------------------------------------------------------------------- reset

  reset(position?: Vector3, yaw?: number): void {
    this.freeze(false);
    this.brain.reset(position ?? this.spawn, yaw ?? this.spawnYaw);
    this.clean();
    this.damage = 0;
    this.quiet = 0;
    this.wasStill = false;
    this.tender.fill(0);
    this.syncBones(1);
  }

  destroy(): void {
    if (this.removed) return;
    this.removed = true;
    this.scene.remove(this.mesh);
    this.mesh.skeleton.dispose();
    this.material.dispose();
    this.brain.destroy();
    this.doll.destroy();
  }
}

const _v = new Vector3();
const _q = new Quaternion();
const _one = new Vector3(1, 1, 1);

/** The character a physics body belongs to, if any. */
export function characterOf(b: PhysBody | null | undefined): Character | null {
  const o = b?.owner;
  return o && o.kind === 'ragdoll' ? ((o as Ragdoll).owner as Character | null) : null;
}
