import { afterEach, beforeAll, describe, expect, it } from 'vitest';
import { Vector3 } from 'three';
import { loadJolt } from '../src/physics/jolt.ts';
import { Layer, PhysicsWorld } from '../src/physics/PhysicsWorld.ts';
import * as shapes from '../src/physics/shapes.ts';
import { Bone, buildPlan, type BuildParams, DEFAULT_BUILD } from '../src/ragdoll/BodyPlan.ts';
import { Brain, type BrainState } from '../src/ragdoll/Brain.ts';
import { DEFAULT_TUNING, Ragdoll, type RagdollTuning } from '../src/ragdoll/Ragdoll.ts';
import { Rng } from '../src/core/mathx.ts';

const DT = 1 / 60;

class Rig {
  readonly world = new PhysicsWorld();
  readonly doll: Ragdoll;
  readonly brain: Brain;
  readonly log: BrainState[] = [];
  gap = 0;

  constructor(build: BuildParams = DEFAULT_BUILD, tuning: Partial<RagdollTuning> = {}, y = 0.01, seed = 1) {
    this.world.addBody({
      shape: shapes.box(40, 0.5, 40),
      position: new Vector3(0, -0.5, 0),
      layer: Layer.Static,
      surface: 'concrete',
      motion: 'static',
    });
    this.doll = new Ragdoll(this.world, buildPlan(build), new Vector3(0, y, 0), 0, {
      ...DEFAULT_TUNING,
      ...tuning,
    });
    this.brain = new Brain(this.doll, { seed });
    this.brain.onEvent = (e) => {
      if (e.type === 'state') this.log.push(e.to);
    };
  }

  run(seconds: number, until?: () => boolean): number {
    const n = Math.round(seconds / DT);
    for (let i = 0; i < n; i++) {
      this.brain.update(DT);
      this.world.step();
      this.gap = Math.max(this.gap, this.doll.worstJointGap());
      if (until?.()) return i * DT;
    }
    return seconds;
  }

  hit(bone: number, dir: Vector3, impulse: number): void {
    const d = dir.clone().normalize();
    const point = this.doll.part(bone).pos.clone();
    this.doll.strike(bone, d, impulse, point);
    this.brain.hit({ bone, point, dir: d, impulse, source: 'melee', hardness: 0.8 });
  }

  get headY(): number {
    return this.doll.part(Bone.Head).pos.y;
  }

  dispose(): void {
    this.brain.destroy();
    this.doll.destroy();
    this.world.destroy();
  }
}

let rig: Rig | null = null;
const make = (...a: ConstructorParameters<typeof Rig>): Rig => (rig = new Rig(...a));
afterEach(() => {
  rig?.dispose();
  rig = null;
});

beforeAll(async () => {
  await loadJolt();
});

describe('ragdoll', () => {
  it('stands upright without jitter', () => {
    const r = make();
    r.brain.temperament = 'dummy';
    r.run(4);
    let energy = 0;
    let n = 0;
    r.run(4, () => {
      for (const p of r.doll.parts) {
        energy += p.angVel.lengthSq();
        n++;
      }
      return false;
    });
    expect(r.brain.state).toBe('stand');
    expect(r.headY).toBeGreaterThan(1.55);
    expect(Math.sqrt(energy / n)).toBeLessThan(0.02);
    expect(r.gap).toBeLessThan(0.004);
    expect(Math.hypot(r.doll.com.x, r.doll.com.z)).toBeLessThan(0.06);
  });

  it('takes a step and keeps its footing when shoved', () => {
    const r = make();
    r.run(1);
    r.hit(Bone.Chest, new Vector3(0, 0, -1), 80);
    r.run(4);
    expect(r.log).not.toContain('fall');
    expect(r.brain.balance.steps).toBeGreaterThan(0);
    expect(r.doll.com.z).toBeLessThan(-0.15);
    expect(r.headY).toBeGreaterThan(1.5);
  });

  it('is knocked down by a heavy hit, then gets back up on its own', () => {
    const r = make();
    r.run(1);
    r.hit(Bone.Chest, new Vector3(0.2, 0.1, -1), 215);
    r.run(0.8);
    expect(r.headY).toBeLessThan(0.9);
    const t = r.run(16, () => r.brain.state === 'stand');
    expect(t).toBeLessThan(15);
    r.run(1.5);
    expect(r.headY).toBeGreaterThan(1.5);
    expect(r.log).toEqual(expect.arrayContaining(['fall', 'down', 'rise', 'stand']));
    expect(r.log).not.toContain('out');
  });

  it('is knocked out by a wrecking-ball blow to the body, and still recovers', () => {
    const r = make();
    r.run(1);
    r.hit(Bone.Chest, new Vector3(0.2, 0.1, -1), 260);
    expect(r.brain.state).toBe('out');
    const t = r.run(20, () => r.brain.state === 'stand');
    expect(t).toBeLessThan(19);
    r.run(1.5);
    expect(r.headY).toBeGreaterThan(1.5);
  });

  it('goes limp when knocked out, sleeps, and comes round', () => {
    const r = make();
    r.run(1);
    r.hit(Bone.Head, new Vector3(0, 0.2, -1), 260);
    expect(r.brain.state).toBe('out');
    r.run(2.5);
    expect(r.headY).toBeLessThan(0.4);
    r.run(16, () => r.brain.state === 'stand');
    expect(r.brain.state).toBe('stand');
  });

  it('survives a long drop and lands without tearing apart', () => {
    const r = make(DEFAULT_BUILD, {}, 5);
    r.brain.fall();
    r.run(3);
    expect(r.gap).toBeLessThan(0.08);
    for (const p of r.doll.parts) {
      expect(p.pos.y).toBeGreaterThan(-0.02);
      expect(p.pos.length()).toBeLessThan(6);
    }
  });

  it('recovers from random punishment across body types', () => {
    const rng = new Rng(9);
    const builds: BuildParams[] = [
      DEFAULT_BUILD,
      { ...DEFAULT_BUILD, height: 1.92, mass: 104, bulk: 1.22, belly: 0.7 },
      { ...DEFAULT_BUILD, height: 1.6, mass: 56, bulk: 0.86, head: 1.1 },
    ];
    let recovered = 0;
    const N = 15;
    for (let i = 0; i < N; i++) {
      const r = make(builds[i % builds.length], {}, 0.01, i + 1);
      r.run(0.8);
      const a = rng.range(0, 6.28);
      r.hit(rng.pick([0, 2, 2, 3, 4, 10]), new Vector3(Math.cos(a), rng.range(0, 0.5), Math.sin(a)), rng.range(180, 420));
      r.run(1);
      r.run(20, () => r.brain.state === 'stand');
      if (r.brain.state === 'stand') recovered++;
      r.dispose();
      rig = null;
    }
    expect(recovered).toBe(N);
  });

  it('honours adjustable physics: weaker balance falls to a shove a normal body shrugs off', () => {
    const shove = (balance: number): boolean => {
      const r = make(DEFAULT_BUILD, { balance });
      r.run(1);
      r.hit(Bone.Chest, new Vector3(0, 0, -1), 115);
      r.run(1.2);
      const fell = r.log.includes('fall');
      r.dispose();
      rig = null;
      return fell;
    };
    expect(shove(1)).toBe(false);
    expect(shove(0.1)).toBe(true);
  });

  it('resets to a clean standing pose', () => {
    const r = make();
    r.run(0.5);
    r.hit(Bone.Chest, new Vector3(1, 0, 0), 300);
    r.run(1.5);
    r.brain.reset(new Vector3(2, 0, 3), 1);
    r.run(1.5);
    expect(r.brain.state).toBe('stand');
    expect(r.headY).toBeGreaterThan(1.55);
    expect(r.doll.com.x).toBeCloseTo(2, 0);
    expect(r.doll.com.z).toBeCloseTo(3, 0);
  });
});
