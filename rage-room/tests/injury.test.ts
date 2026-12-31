import { afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { Vector3 } from 'three';
import { buildCharacterGeometry } from '../src/character/CharacterMesh.ts';
import { type Blow, goreRules, Injuries, MAX_WOUNDS, NECK, WoundKind } from '../src/character/Injury.ts';
import { lookById } from '../src/character/looks.ts';
import { carve, release } from '../src/character/Stumps.ts';
import { Rng } from '../src/core/mathx.ts';
import { loadJolt } from '../src/physics/jolt.ts';
import { Layer, PhysicsWorld } from '../src/physics/PhysicsWorld.ts';
import * as shapes from '../src/physics/shapes.ts';
import { Bone, BONE_COUNT, buildPlan, DEFAULT_BUILD } from '../src/ragdoll/BodyPlan.ts';
import { Brain } from '../src/ragdoll/Brain.ts';
import { DEFAULT_TUNING, Ragdoll } from '../src/ragdoll/Ragdoll.ts';

const plan = buildPlan(DEFAULT_BUILD);
const all = new Uint8Array(BONE_COUNT).fill(1);
const DT = 1 / 60;

const blow = (bone: number, severity: number, more: Partial<Blow> = {}): Blow => ({
  bone,
  at: plan.bones[bone]!.center.clone().add(new Vector3(0.02, 0, 0.1)),
  into: new Vector3(0, 0, -1),
  down: new Vector3(0, -1, 0),
  severity,
  hardness: 1,
  source: 'melee',
  with: 'metal',
  ...more,
});
const fist: Partial<Blow> = { hardness: 0.3, source: 'punch', with: 'flesh' };
const body = (dry = false): Injuries => new Injuries(plan, new Rng(7), dry);

beforeEach(() => {
  goreRules.level = 'full';
  goreRules.lethal = true;
  goreRules.dry = false;
});

describe('injuries', () => {
  it('bruises under a light fist, splits under a heavy one', () => {
    const a = body();
    a.hit(blow(Bone.Chest, 0.4, fist));
    expect(a.wounds.every((w) => w.depth < 0)).toBe(true);
    a.hit(blow(Bone.Chest, 1, fist));
    expect(a.wounds.some((w) => w.depth > 0)).toBe(true);
    expect(a.dead).toBe(false);
  });

  it('gets deeper when the same place is hit again', () => {
    const a = body();
    a.hit(blow(Bone.Chest, 0.8));
    const [w] = a.wounds;
    const before = w!.depth;
    a.hit(blow(Bone.Chest, 0.8));
    expect(a.wounds).toHaveLength(1);
    expect(w!.depth).toBeGreaterThan(before);
  });

  it('bloodies the nose, loosens teeth and blackens the eye that was hit', () => {
    const a = body();
    const c = plan.bones[Bone.Head]!.center;
    a.hit(blow(Bone.Head, 0.7, { ...fist, at: c.clone().add(new Vector3(0.03, 0.01, 0.11)) }));
    expect(a.face.nose).toBeGreaterThan(0);
    expect(a.face.eyeL).toBeGreaterThan(0.3);
    expect(a.face.eyeR).toBe(0);
    const v = a.hit(blow(Bone.Head, 0.9, { ...fist, at: c.clone().add(new Vector3(0, -0.06, 0.11)) }));
    expect(v.teeth).toBeGreaterThan(0);
    expect(a.face.teeth).toBeGreaterThan(0);
  });

  it('breaks an arm before it takes one off', () => {
    expect(body().hit(blow(Bone.ForeArmL, 1.3))).toMatchObject({ sever: [], dead: false, fracture: [expect.any(Number)] });
    expect(body().hit(blow(Bone.ForeArmL, 3)).sever).toHaveLength(1);
    // Fists never manage either.
    const a = body();
    for (let i = 0; i < 12; i++) expect(a.hit(blow(Bone.ForeArmL, 0.9, fist))).toMatchObject({ sever: [], fracture: [] });
  });

  it('dies of a crushed head', () => {
    const v = body().hit(blow(Bone.Head, 3.2));
    expect(v.dead).toBe(true);
    expect(v.burst).toEqual([Bone.Head]);
  });

  it('bleeds out from a lost leg, but not from scratches', () => {
    const a = body();
    a.stump(Bone.ThighL - 1, new Vector3(0, -1, 0));
    let t = 0;
    while (t < 90 && !a.step(DT, all)) t += DT;
    expect(t).toBeGreaterThan(6);
    expect(t).toBeLessThan(60);

    // A hand can be spared.
    const h = body();
    h.stump(Bone.HandL - 1, new Vector3(0, -1, 0));
    const b = body();
    b.hit(blow(Bone.Chest, 0.4));
    let gone = false;
    for (let i = 0; i < 90 * 60; i++) gone = h.step(DT, all) || b.step(DT, all) || gone;
    expect(gone).toBe(false);
    expect(h.blood).toBeLessThan(0.8);
    expect(b.blood).toBeGreaterThan(0.7);
  });

  it('keeps everyone alive and in one piece in challenges and on milder settings', () => {
    for (const set of [() => (goreRules.lethal = false), () => (goreRules.level = 'mild'), () => (goreRules.level = 'off')]) {
      goreRules.level = 'full';
      goreRules.lethal = true;
      set();
      const a = body();
      for (const bone of [Bone.Head, Bone.Chest, Bone.ForeArmL, Bone.ThighR]) {
        for (let i = 0; i < 6; i++) expect(a.hit(blow(bone, 4))).toMatchObject({ sever: [], burst: [], fracture: [], dead: false });
      }
      expect(a.blast(1)).toMatchObject({ sever: [], fracture: [], dead: false });
      for (let i = 0; i < 60 * 60; i++) expect(a.step(DT, all)).toBe(false);
    }
  });

  it('leaves no holes when gore is off', () => {
    goreRules.level = 'off';
    const a = body();
    a.hit(blow(Bone.Chest, 2));
    expect(a.wounds.every((w) => w.depth === 0)).toBe(true);
    goreRules.dry = true;
    const b = body();
    b.hit(blow(Bone.Chest, 2));
    expect(b.wounds).toHaveLength(0);
  });

  it('has no blood in the crash dummy', () => {
    const a = body(true);
    a.hit(blow(Bone.Chest, 1.5));
    expect(a.wounds[0]!.depth).toBeGreaterThan(0.3);
    expect(a.wounds[0]!.soakTo + a.wounds[0]!.flow + a.wounds[0]!.runTo).toBe(0);
  });

  it('never exceeds what the shader can draw, and keeps the stumps', () => {
    const a = body();
    a.stump(NECK, new Vector3(0, -1, 0));
    const r = new Rng(3);
    for (let i = 0; i < 200; i++) a.hit(blow(r.int(0, 15), r.range(0.2, 2), { at: new Vector3(r.range(-0.4, 0.4), r.range(0, 1.7), r.range(-0.1, 0.1)) }));
    expect(a.wounds.length).toBeLessThanOrEqual(MAX_WOUNDS);
    expect(a.wounds.some((w) => w.kind === WoundKind.Stump)).toBe(true);
    a.heal();
    expect(a.wounds).toHaveLength(0);
    expect(a.blood).toBe(1);
  });

  it('washes off without healing', () => {
    const a = body();
    a.hit(blow(Bone.Chest, 1.2));
    for (let i = 0; i < 120; i++) a.step(DT, all);
    expect(a.wounds[0]!.soak).toBeGreaterThan(0.02);
    a.wash();
    expect(a.wounds[0]!.soak).toBe(0);
    expect(a.wounds[0]!.depth).toBeGreaterThan(0.3);
  });
});

describe('coming apart', () => {
  let world: PhysicsWorld;
  let doll: Ragdoll;
  let brain: Brain;
  const run = (seconds: number): void => {
    for (let i = 0; i < seconds / DT; i++) {
      brain.update(DT);
      world.step();
    }
  };

  beforeAll(async () => {
    await loadJolt();
  });
  beforeEach(() => {
    world = new PhysicsWorld();
    world.addBody({ shape: shapes.box(40, 0.5, 40), position: new Vector3(0, -0.5, 0), layer: Layer.Static, surface: 'concrete', motion: 'static' });
    doll = new Ragdoll(world, buildPlan(DEFAULT_BUILD), new Vector3(0, 0.01, 0), 0, { ...DEFAULT_TUNING });
    brain = new Brain(doll, { seed: 1 });
  });
  afterEach(() => {
    brain.destroy();
    doll.destroy();
    world.destroy();
  });

  it('separates a forearm and leaves the rest standing', () => {
    run(0.5);
    const whole = doll.mass;
    expect(doll.sever(Bone.ForeArmL - 1)).toBe(true);
    expect(doll.sever(Bone.ForeArmL - 1)).toBe(false);
    expect(doll.whole).toBe(false);
    expect(doll.mass).toBeLessThan(whole);
    expect([...doll.mates(Bone.HandL)].map((b) => b.tag).sort()).toEqual([Bone.ForeArmL, Bone.HandL]);
    expect(doll.attached[Bone.UpperArmL]).toBe(1);
    run(3);
    expect(doll.part(Bone.HandL).pos.y).toBeLessThan(0.2);
    expect(brain.state).toBe('stand');
    expect(doll.worstJointGap()).toBeLessThan(0.02);
  });

  it('cannot stand on a missing or broken leg', () => {
    run(0.5);
    doll.fracture(Bone.ShinR - 1);
    expect(brain.canStand).toBe(false);
    brain.fall();
    run(12);
    expect(brain.state).not.toBe('stand');
    for (const p of doll.parts) expect(Number.isFinite(p.pos.x + p.pos.y + p.pos.z)).toBe(true);
  });

  it('stays dead until reset, then stands up in one piece', () => {
    run(0.5);
    doll.sever(NECK);
    doll.sever(Bone.ThighL - 1);
    doll.burst(Bone.HandR);
    brain.die();
    run(20);
    expect(brain.dead).toBe(true);
    expect(brain.state).toBe('out');
    brain.reset(new Vector3(0, 0.01, 0), 0);
    expect(doll.whole).toBe(true);
    expect(brain.dead).toBe(false);
    run(3);
    expect(brain.state).toBe('stand');
    expect(doll.part(Bone.Head).pos.y).toBeGreaterThan(1.5);
    expect(doll.worstJointGap()).toBeLessThan(0.02);
  });

  it('cuts the mesh cleanly along the joint', () => {
    const look = lookById('gary');
    const { geometry } = buildCharacterGeometry(doll.plan, look, 0.5);
    doll.sever(Bone.ForeArmL - 1);
    const cut = carve(geometry, doll);
    const si = cut.geometry.getAttribute('skinIndex');
    const sw = cut.geometry.getAttribute('skinWeight');
    const index = cut.geometry.index!;
    expect(index.count).toBeLessThan(geometry.index!.count);
    expect(index.count).toBeGreaterThan(geometry.index!.count * 0.9);
    const loose = new Set<number>([Bone.ForeArmL, Bone.HandL]);
    for (let t = 0; t < index.count; t += 3) {
      const sides = new Set<boolean>();
      for (let k = 0; k < 3; k++) {
        const v = index.getX(t + k);
        let sum = 0;
        for (let a = 0; a < 4; a++) {
          const w = sw.getComponent(v, a);
          sum += w;
          if (w > 0) sides.add(loose.has(si.getComponent(v, a)));
        }
        expect(sum).toBeCloseTo(1, 4);
      }
      // No triangle, and no vertex, belongs to both pieces.
      if (sides.size !== 1) throw new Error(`triangle ${t / 3} spans the cut`);
    }
    expect(cut.holes).toHaveLength(2);
    for (const h of cut.holes) {
      expect(h.ru).toBeGreaterThan(0.02);
      expect(h.ru).toBeLessThan(0.1);
      expect(h.centre.distanceTo(doll.plan.joints[Bone.ForeArmL - 1]!.pos)).toBeLessThan(0.05);
    }
    // The original is shared by everyone who looks like this and has to survive.
    release(cut.geometry);
    expect(geometry.getAttribute('position')).toBeTruthy();
  });
});
