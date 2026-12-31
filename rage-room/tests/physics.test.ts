import { beforeAll, describe, expect, it } from 'vitest';
import { Quaternion, Vector3 } from 'three';
import { J, loadJolt } from '../src/physics/jolt.ts';
import { Layer, makeHit, PhysicsWorld } from '../src/physics/PhysicsWorld.ts';
import * as shapes from '../src/physics/shapes.ts';

beforeAll(async () => {
  await loadJolt();
});

const floor = (w: PhysicsWorld) =>
  w.addBody({
    shape: shapes.box(20, 0.5, 20),
    position: new Vector3(0, -0.5, 0),
    layer: Layer.Static,
    surface: 'concrete',
    motion: 'static',
  });

describe('physics core', () => {
  it('drops a box, reports the impact, and lets it fall asleep on the floor', () => {
    const w = new PhysicsWorld();
    const ground = floor(w);
    const b = w.addBody({
      shape: shapes.box(0.25, 0.25, 0.25),
      position: new Vector3(0, 3, 0),
      layer: Layer.Prop,
      surface: 'wood',
      mass: 10,
    });
    let hits = 0;
    let top = 0;
    for (let i = 0; i < 240; i++) {
      w.step();
      for (let c = 0; c < w.contactCount; c++) {
        const k = w.contacts[c]!;
        if (k.a === b || k.b === b) {
          hits++;
          top = Math.max(top, k.speed);
          expect([k.a, k.b]).toContain(ground);
        }
      }
    }
    expect(hits).toBeGreaterThan(0);
    // v = sqrt(2 g h) with g = 12.5 and h = 2.75
    expect(top).toBeGreaterThan(7.5);
    expect(top).toBeLessThan(8.8);
    expect(b.pos.y).toBeCloseTo(0.25, 1);
    expect(b.isAwake()).toBe(false);
  });

  it('raycasts and sweeps against the right layers', () => {
    const w = new PhysicsWorld();
    const ground = floor(w);
    const b = w.addBody({
      shape: shapes.sphere(0.5),
      position: new Vector3(0, 2, 0),
      layer: Layer.Prop,
      surface: 'rubber',
      mass: 1,
    });
    const hit = makeHit();
    const down = new Vector3(0, -1, 0);
    expect(w.raycast(new Vector3(0, 5, 0), down, 10, Layer.QueryAim, hit)).toBe(true);
    expect(hit.body).toBe(b);
    expect(hit.distance).toBeCloseTo(2.5, 2);
    expect(hit.normal.y).toBeCloseTo(1, 2);
    expect(w.raycast(new Vector3(0, 5, 0), down, 10, Layer.QueryStatic, hit)).toBe(true);
    expect(hit.body).toBe(ground);
    expect(w.raycast(new Vector3(0, 5, 0), down, 10, Layer.QueryAim, hit, [b])).toBe(true);
    expect(hit.body).toBe(ground);

    const seen: string[] = [];
    w.sphereCast(new Vector3(0.6, 5, 0), down, 10, 0.2, Layer.QueryAim, null, (body, _p, n) => {
      seen.push(body === b ? 'ball' : 'floor');
      if (body === ground) expect(n.y).toBeCloseTo(1, 2);
    });
    expect(seen).toEqual(['ball', 'floor']);
  });

  it('recycles bodies without leaking WASM memory', () => {
    const w = new PhysicsWorld();
    floor(w);
    const churn = () => {
      const list = [];
      for (let i = 0; i < 100; i++) {
        list.push(
          w.addBody({
            shape: shapes.box(0.1, 0.1, 0.1),
            position: new Vector3((i % 10) - 5, 1 + Math.floor(i / 10), 0),
            layer: Layer.Prop,
            surface: 'wood',
            mass: 1,
          }),
        );
      }
      for (let i = 0; i < 20; i++) w.step();
      for (const b of list) w.removeBody(b);
    };
    churn();
    churn();
    const before = w.jolt.sGetFreeMemory();
    for (let i = 0; i < 12; i++) churn();
    const after = w.jolt.sGetFreeMemory();
    expect(before - after).toBeLessThan(64 * 1024);
    expect(w.movers.size).toBe(0);
  });

  it('builds hulls and compounds', () => {
    const cube = [];
    for (const x of [-1, 1]) for (const y of [-1, 1]) for (const z of [-1, 1]) cube.push(x, y, z);
    expect(shapes.hull(cube)).not.toBeNull();
    const c = shapes.compound([
      { shape: shapes.box(0.5, 0.1, 0.1), pos: new Vector3(0, 0, 0), rot: new Quaternion() },
      { shape: shapes.box(0.1, 0.5, 0.1), pos: new Vector3(1, 0, 0), rot: new Quaternion() },
    ]);
    expect(c.GetCenterOfMass().GetX()).toBeCloseTo(0.5, 2);
    expect(J).toBeTruthy();
  });
});
