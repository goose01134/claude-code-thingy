import { Vector3 } from 'three';
import { clamp, clamp01, type Rng } from '../core/mathx.ts';
import type { Surface } from '../physics/surfaces.ts';
import { Bone, BONE_COUNT, BONE_PARENT, type BodyPlan } from '../ragdoll/BodyPlan.ts';
import type { HitSource } from '../ragdoll/Brain.ts';

export type GoreLevel = 'off' | 'mild' | 'full';

/**
 * House rules for violence, shared by everyone in the room. `level` is what the player
 * chose; `lethal` is off during challenges, where nobody may lose a limb or die; `dry`
 * is for players who have turned the splatter all the way down.
 */
export const goreRules: { level: GoreLevel; lethal: boolean; dry: boolean } = { level: 'full', lethal: true, dry: false };

/** Wounds the body shader can draw at once. */
export const MAX_WOUNDS = 16;

/** How the shader reads a wound. */
export const WoundKind = { Blunt: 0, Stump: 1, Gash: 2 } as const;

/** Largest radius of a single wound, metres. */
const WIDEST = 0.1;

export interface Wound {
  bone: number;
  kind: number;
  /** Bind-pose position, so it sticks to the body however that moves. */
  readonly at: Vector3;
  /** Direction of the blow in bind space. For a stump, the direction of the limb. */
  readonly into: Vector3;
  /** Which way was down when it began to run, in bind space. */
  readonly down: Vector3;
  radius: number;
  /** 0 graze, 0.4 open muscle, 0.8 down to the bone. Negative is a bruise. */
  depth: number;
  burn: number;
  /** Radius soaked with blood, now and at the end. */
  soak: number;
  soakTo: number;
  /** Length of the trickles, now and at the end. */
  run: number;
  runTo: number;
  /** How fast it bleeds, 0..1. Clots with time. */
  flow: number;
  /** Share of all blood lost per second at full flow. */
  drain: number;
  age: number;
  /** Has already begun a second trickle after the body turned over. */
  turned: number;
  askew: number;
  dripIn: number;
}

export interface Blow {
  bone: number;
  at: Vector3;
  into: Vector3;
  down: Vector3;
  severity: number;
  /** 0 pillow, 1 steel. */
  hardness: number;
  source: HitSource;
  with?: Surface;
}

/** What a blow did beyond breaking the skin. Joints are numbered child bone - 1. */
export interface Verdict {
  fracture: number[];
  sever: number[];
  /** Bones that no longer exist in any useful sense. */
  burst: number[];
  teeth: number;
  dead: boolean;
}

export const NECK = Bone.Head - 1;
/** Joints that can come apart. The torso stays in one piece. */
export const SEVERABLE = [2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14] as const;
/** How readily each of them goes in an explosion. */
const LOOSE_IN_BLAST: Record<number, number> = { 2: 0.45, 3: 0.9, 4: 1, 5: 0.35, 6: 0.9, 7: 1, 8: 0.35, 9: 0.75, 10: 1.1, 11: 0.4, 12: 0.75, 13: 1.1, 14: 0.4 };

/** A leg empties a person in half a minute; people have lived without a hand. */
const LIMB_DRAIN: Record<number, number> = { 2: 0.09, 3: 0.056, 4: 0.036, 5: 0.018, 6: 0.056, 7: 0.036, 8: 0.018, 9: 0.062, 10: 0.04, 11: 0.018, 12: 0.062, 13: 0.04, 14: 0.018 };

const verdict = (): Verdict => ({ fracture: [], sever: [], burst: [], teeth: 0, dead: false });

/**
 * Everything wrong with one body: where it is open, how fast it is bleeding, what is
 * broken, and whether it is still alive. Knows nothing about physics or drawing.
 */
export class Injuries {
  readonly wounds: Wound[] = [];
  /** Damage taken by each bone so far. Bruising heals, slowly. */
  readonly trauma = new Float32Array(BONE_COUNT);
  readonly face = { nose: 0, mouth: 0, eyeL: 0, eyeR: 0, teeth: 0, shot: 0 };
  /** 1 = all of it still inside. */
  blood = 1;
  dead = false;
  private readonly plan: BodyPlan;
  private readonly rng: Rng;
  /** Crash-test dummies crack and shed stuffing instead. */
  readonly dry: boolean;

  constructor(plan: BodyPlan, rng: Rng, dry = false) {
    this.plan = plan;
    this.rng = rng;
    this.dry = dry;
  }

  // --------------------------------------------------------------------- wounds

  /** Opens a wound, or makes the one already there worse. */
  open(o: { bone: number; kind: number; at: Vector3; into: Vector3; down: Vector3; radius: number; depth: number; burn?: number; soak?: number; run?: number; flow?: number }): Wound {
    const { bone, kind, at, depth } = o;
    const radius = Math.min(WIDEST, o.radius);
    const wet = this.dry ? 0 : 1;
    const soak = (o.soak ?? 0) * wet;
    const run = (o.run ?? 0) * wet;
    const flow = (o.flow ?? 0) * wet;
    for (const w of this.wounds) {
      if (w.bone !== bone || w.kind === WoundKind.Stump || kind === WoundKind.Stump) continue;
      if (Math.sign(w.depth) * Math.sign(depth) < 0) continue;
      if (w.at.distanceTo(at) > Math.max(0.018, (w.radius + radius) * 0.62)) continue;
      const deep = Math.max(Math.abs(w.depth), Math.abs(depth));
      const shallow = Math.min(Math.abs(w.depth), Math.abs(depth));
      w.depth = Math.min(1, deep + shallow * 0.45) * (depth < 0 ? -1 : 1);
      w.radius = Math.min(WIDEST, Math.hypot(w.radius, radius * 0.6));
      w.at.lerp(at, 0.3);
      if (Math.abs(depth) >= Math.abs(w.depth) * 0.8) w.kind = kind;
      w.burn = Math.max(w.burn, o.burn ?? 0);
      w.soakTo = Math.min(0.2, Math.max(w.soakTo, soak) + Math.min(w.soakTo, soak) * 0.3);
      w.runTo = Math.min(0.5, Math.max(w.runTo, run) + 0.03 * wet);
      w.flow = Math.min(1, Math.max(w.flow, flow) + 0.1 * wet);
      w.age = 0;
      return w;
    }
    const w: Wound = {
      bone,
      kind,
      at: at.clone(),
      into: o.into.clone(),
      down: o.down.clone(),
      radius,
      depth,
      burn: o.burn ?? 0,
      soak: 0,
      soakTo: soak,
      run: 0,
      runTo: run,
      flow,
      drain: 0.009,
      age: 0,
      turned: 0,
      askew: 0,
      dripIn: 0,
    };
    if (this.wounds.length < MAX_WOUNDS) this.wounds.push(w);
    else {
      // Out of slots: the least of the injuries makes way.
      let least = -1;
      let score = Infinity;
      this.wounds.forEach((x, i) => {
        if (x.kind === WoundKind.Stump) return;
        const s = Math.abs(x.depth) * 2 + x.soakTo * 5 + x.burn - x.age * 0.002;
        if (s < score) {
          score = s;
          least = i;
        }
      });
      if (least >= 0) this.wounds[least] = w;
    }
    return w;
  }

  /** The body has turned over: what is still bleeding finds a new way down. */
  reroute(w: Wound, down: Vector3): void {
    if (this.wounds.length >= MAX_WOUNDS || w.runTo <= 0) return;
    w.turned++;
    w.askew = 0;
    w.runTo = w.run;
    this.wounds.push({ ...w, kind: WoundKind.Blunt, at: w.at.clone(), into: w.kind === WoundKind.Stump ? w.into.clone().cross(down).normalize() : w.into.clone(), down: down.clone(), depth: 0, burn: 0, soak: w.soak * 0.8, soakTo: w.soakTo * 1.05, run: 0, runTo: 0.36, flow: w.flow, age: 0.2, turned: 2 });
  }

  /** The old way: a splash of colour that means nothing. */
  splash(b: Blow): void {
    const p = clamp(b.severity, 0.1, 1.6);
    this.open({ bone: b.bone, kind: WoundKind.Blunt, at: b.at, into: b.into, down: b.down, radius: 0.02, depth: 0, soak: (0.03 + 0.045 * p) * (b.bone === Bone.Head ? 0.62 : 1) });
  }

  /** Whether this bone has anything open on it. */
  openAt(bone: number): boolean {
    for (const w of this.wounds) if (w.bone === bone && w.depth > 0.15) return true;
    return false;
  }

  /** Takes a blow and says what came of it. */
  hit(b: Blow): Verdict {
    const v = verdict();
    const s = b.severity;
    if (s < 0.06 || b.source === 'blast') return v;
    if (goreRules.level === 'off') {
      if (s > 0.1 && !goreRules.dry) this.splash(b);
      return v;
    }
    const head = b.bone === Bone.Head;
    const k = this.plan.scale * (head ? 0.74 : 1);
    const soft = b.hardness < 0.35;
    const sharp = b.with === 'glass' || b.with === 'ceramic';
    const base = { bone: b.bone, at: b.at, into: b.into, down: b.down };

    if (sharp) {
      if (s > 0.08) {
        const depth = clamp(0.3 + s * 0.45, 0, 0.95);
        this.open({ ...base, kind: WoundKind.Gash, radius: (0.04 + 0.035 * Math.min(s, 1.5)) * k, depth, ...this.leak(depth, s, head) });
      }
    } else if (soft) {
      // Knuckles and boots: bruises first, and the skin splits when they mean it.
      if (s > 0.12) this.open({ ...base, kind: WoundKind.Blunt, radius: (0.032 + 0.018 * Math.min(s, 1.4)) * k, depth: -clamp(0.25 + s * 0.6, 0, 1), soak: s > 0.4 ? 0.02 * s : 0 });
      if (s > 0.62) {
        const depth = clamp(0.2 + (s - 0.62) * 0.5, 0, 0.62);
        this.open({ ...base, kind: WoundKind.Gash, radius: (0.026 + 0.012 * s) * k, depth, ...this.leak(depth, s * 0.7, head) });
      }
    } else if (b.source === 'fall' && s < 0.95) {
      // Skidding along concrete takes cloth and skin off, not much else.
      if (s > 0.14) {
        const depth = 0.1 + 0.2 * s;
        this.open({ ...base, kind: WoundKind.Blunt, radius: (0.03 + 0.03 * s) * k, depth, ...this.leak(depth, s * 0.6, head) });
      }
    } else if (s > 0.12) {
      const depth = clamp(0.08 + s * 0.44, 0, 1);
      this.open({ ...base, kind: WoundKind.Blunt, radius: (0.021 + 0.0165 * Math.min(s, 3)) * k, depth, ...this.leak(depth, s, head) });
    }
    if (head) v.teeth = this.hitFace(b);
    this.judge(b, v);
    return v;
  }

  /** How much blood goes with a hole this deep. */
  private leak(depth: number, s: number, head = false): { soak: number; run: number; flow: number } {
    return {
      soak: clamp(0.016 + depth * 0.075 + s * 0.018, 0.015, 0.15) * this.plan.scale * (head ? 0.42 : 1),
      run: depth < 0.14 ? 0 : clamp(0.04 + depth * 0.34, 0, 0.42),
      flow: clamp01(depth < 0.18 ? depth * 0.6 : 0.12 + depth * 0.8),
    };
  }

  /** Nose, lips, teeth and eyes have their own ideas about being hit. Returns teeth lost. */
  private hitFace(b: Blow): number {
    if (this.dry) return 0;
    const f = this.face;
    const s = b.severity;
    const k = this.plan.scale * this.plan.params.head;
    const c = this.plan.bones[Bone.Head]!.center;
    const x = (b.at.x - c.x) / k;
    const y = (b.at.y - c.y) / k;
    const z = (b.at.z - c.z) / k;
    f.shot = clamp01(f.shot + s * 0.25);
    if (z < 0.02) return 0;
    let teeth = 0;
    if (Math.abs(x) < 0.034 && y > -0.06 && y < 0.03) f.nose = clamp01(f.nose + 0.3 + s * 0.6);
    else if (s > 0.3) f.nose = clamp01(f.nose + s * 0.3);
    if (y < -0.035) {
      f.mouth = clamp01(f.mouth + 0.25 + s * 0.55);
      if (s > 0.5) teeth = this.rng.int(1, 1 + Math.round(clamp01(s - 0.5) * 3));
    } else if (s > 0.8) f.mouth = clamp01(f.mouth + s * 0.25);
    if (y > -0.05 && y < 0.06 && Math.abs(x) > 0.008) {
      if (x > 0) f.eyeL = clamp01(f.eyeL + 0.25 + s * 0.6);
      else f.eyeR = clamp01(f.eyeR + 0.25 + s * 0.6);
    }
    f.teeth = clamp01(f.teeth + teeth * 0.16);
    return teeth;
  }

  // -------------------------------------------------------------- consequences

  private judge(b: Blow, v: Verdict): void {
    const s = b.severity;
    const felt = s * (0.4 + 0.6 * b.hardness);
    const t = (this.trauma[b.bone] = this.trauma[b.bone]! + felt);
    if (goreRules.level !== 'full' || !goreRules.lethal) return;
    const solid = b.hardness >= 0.45;

    if (b.bone === Bone.Head) {
      const fatal = felt >= 1.75 || t >= 3.4;
      if (solid && (s >= 2.7 || ((this.dead || fatal) && s >= 1 && t >= 4.4))) v.burst.push(Bone.Head);
      else if (solid && b.source === 'melee' && s >= 2.05 && this.rng.chance(0.55)) v.sever.push(NECK);
      v.dead = fatal || v.burst.length > 0 || v.sever.length > 0;
      return;
    }
    if (b.bone <= Bone.Chest) {
      v.dead = felt >= 3.3 || this.trauma[0]! + this.trauma[1]! + this.trauma[2]! >= 6.5;
      return;
    }
    const joint = this.nearestJoint(b.bone, b.at);
    // Fingers and toes give up before thighs do.
    const small = b.bone === Bone.HandL || b.bone === Bone.HandR || b.bone === Bone.FootL || b.bone === Bone.FootR ? 0.8 : 1;
    if (solid && (s >= 2.45 * small || (t >= 3 * small && s >= 0.85))) v.sever.push(joint);
    else if (solid && (s >= 1.05 * small || t >= 1.8 * small)) v.fracture.push(joint);
  }

  /** The joint at whichever end of the bone was struck. */
  nearestJoint(bone: number, at: Vector3): number {
    let best = bone - 1;
    let d = this.plan.joints[best]!.pos.distanceTo(at);
    for (let i = 1; i < BONE_COUNT; i++) {
      if (BONE_PARENT[i] !== bone) continue;
      const e = this.plan.joints[i - 1]!.pos.distanceTo(at);
      if (e < d) {
        d = e;
        best = i - 1;
      }
    }
    return best;
  }

  /** An explosion. `fall` is 1 at the centre, 0 at the edge. */
  blast(fall: number): Verdict {
    const v = verdict();
    if (goreRules.level !== 'full' || !goreRules.lethal) return v;
    const r = this.rng;
    const parts = fall >= 0.66 ? r.int(2, 5) : fall >= 0.42 ? r.int(1, 2) : 0;
    const left: number[] = [...SEVERABLE];
    for (let n = 0; n < parts && left.length; n++) {
      let roll = r.next() * left.reduce((a, j) => a + LOOSE_IN_BLAST[j]!, 0);
      let i = 0;
      while (i < left.length - 1 && (roll -= LOOSE_IN_BLAST[left[i]!]!) > 0) i++;
      v.sever.push(left.splice(i, 1)[0]!);
    }
    v.dead = fall >= 0.66 || v.sever.includes(NECK) || (fall >= 0.42 && r.chance(0.5));
    if (!parts && fall >= 0.22) v.fracture.push(r.pick([4, 7, 10, 13]));
    return v;
  }

  /** Marks both sides of a joint that came apart. Both sides share bind space, so one entry does. */
  stump(joint: number, down: Vector3): Wound {
    const def = this.plan.joints[joint]!;
    const axis = _v.copy(this.plan.bones[def.child]!.center).sub(def.pos).normalize();
    const thick = joint === NECK || joint === 9 || joint === 12 ? 1 : 0.8;
    const w = this.open({ bone: def.parent, kind: WoundKind.Stump, at: def.pos, into: axis, down, radius: 0.034 * thick * this.plan.scale, depth: 1, soak: 0.125 * thick * this.plan.scale, run: 0.42, flow: 1 });
    w.drain = LIMB_DRAIN[joint] ?? 0.02;
    if (joint === NECK) this.blood = Math.min(this.blood, 0.3);
    return w;
  }

  // ---------------------------------------------------------------------- time

  /**
   * Bleeds, soaks, clots. `connected` says which bones still share a circulation.
   * Returns true at the moment there is no longer enough blood to go on with.
   */
  step(dt: number, connected: ArrayLike<number>): boolean {
    let lost = 0;
    for (const w of this.wounds) {
      w.age += dt;
      const stump = w.kind === WoundKind.Stump;
      if (w.soak < w.soakTo) w.soak += (w.soakTo - w.soak) * (1 - Math.exp(-dt * (w.age < 0.25 ? 9 : 0.3)));
      if (w.flow > 0.04) {
        if (w.run < w.runTo && w.age > 0.1) w.run = Math.min(w.runTo, w.run + dt * (0.035 + 0.09 * w.flow));
        w.flow *= Math.exp(-dt / (stump ? 17 : 13));
        if (connected[w.bone] && w.depth > 0) lost += w.flow * w.drain;
      }
    }
    for (let i = 0; i < BONE_COUNT; i++) this.trauma[i] = Math.max(0, this.trauma[i]! - dt * 0.012);
    if (this.dry || goreRules.level !== 'full' || !goreRules.lethal) {
      if (!this.dead) this.blood = Math.max(0.55, this.blood - lost * dt * 0.5);
      return false;
    }
    const before = this.blood;
    this.blood = Math.max(0, this.blood - lost * dt);
    return !this.dead && before > 0.14 && this.blood <= 0.14;
  }

  /** Wipes off the blood but leaves the damage, for the mop. */
  wash(): void {
    for (let i = this.wounds.length - 1; i >= 0; i--) {
      const w = this.wounds[i]!;
      w.soak = w.soakTo = w.run = w.runTo = 0;
      if (w.depth === 0) this.wounds.splice(i, 1);
    }
  }

  /** Good as new. */
  heal(): void {
    this.wounds.length = 0;
    this.trauma.fill(0);
    Object.assign(this.face, { nose: 0, mouth: 0, eyeL: 0, eyeR: 0, teeth: 0, shot: 0 });
    this.blood = 1;
    this.dead = false;
  }
}

const _v = new Vector3();
