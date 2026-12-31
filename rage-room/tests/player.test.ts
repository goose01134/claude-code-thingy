import { beforeAll, describe, expect, it } from 'vitest';
import { Quaternion, Vector3 } from 'three';
import { loadJolt } from '../src/physics/jolt.ts';
import { Layer, PhysicsWorld } from '../src/physics/PhysicsWorld.ts';
import * as shapes from '../src/physics/shapes.ts';
import { Player, type PlayerInput } from '../src/player/Player.ts';
import type { Settings } from '../src/core/Settings.ts';

beforeAll(async () => {
  await loadJolt();
});

class Pad {
  x = 0;
  y = 0;
  dx = 0;
  held = new Set<string>();
  hit = new Set<string>();
  axis = (o: { x: number; y: number }): void => {
    o.x = this.x;
    o.y = this.y;
  };
  takeLook = (o: { x: number; y: number }): void => {
    o.x = this.dx;
    o.y = 0;
    this.dx = 0;
  };
  pressed = (a: string): boolean => this.hit.delete(a);
  down = (a: string): boolean => this.held.has(a);
}

const settings = { data: { sensitivity: 1, invertY: false, toggleCrouch: false } } as unknown as Settings;

function setup() {
  const world = new PhysicsWorld();
  const box = (hx: number, hy: number, hz: number, x: number, y: number, z: number): void => {
    world.addBody({ shape: shapes.box(hx, hy, hz, 0), position: new Vector3(x, y, z), layer: Layer.Static, surface: 'concrete', motion: 'static' });
  };
  box(30, 0.5, 30, 0, -0.5, 0);
  const log: string[] = [];
  const player = new Player(world, settings, new Vector3(0, 0, 0), 0, {
    footstep: () => log.push('step'),
    jump: () => log.push('jump'),
    land: (_s, v) => log.push(`land ${v.toFixed(1)}`),
  });
  const pad = new Pad();
  const run = (seconds: number, each?: () => void): void => {
    for (let i = 0; i < seconds * 60; i++) {
      player.look(pad as unknown as PlayerInput, world.dt);
      player.step(world.dt, pad);
      world.step();
      each?.();
    }
  };
  return { world, box, player, pad, run, log };
}

describe('player', () => {
  it('walks at walking speed, sprints faster, and stops quickly', () => {
    const { player, pad, run, log, world } = setup();
    run(0.3);
    expect(player.grounded).toBe(true);
    pad.y = 1;
    run(1);
    expect(player.speed).toBeGreaterThan(3.5);
    expect(player.pos.z).toBeLessThan(-3);
    pad.held.add('sprint');
    run(1);
    expect(player.speed).toBeGreaterThan(6);
    pad.y = 0;
    run(0.4);
    expect(player.speed).toBeLessThan(0.15);
    expect(log.filter((l) => l === 'step').length).toBeGreaterThan(5);
    world.destroy();
  });

  it('jumps about a metre and lands', () => {
    const { player, pad, run, log, world } = setup();
    run(0.2);
    pad.hit.add('jump');
    let top = 0;
    run(1.2, () => (top = Math.max(top, player.pos.y)));
    expect(top).toBeGreaterThan(0.9);
    expect(top).toBeLessThan(1.25);
    expect(player.grounded).toBe(true);
    expect(log.some((l) => l.startsWith('land'))).toBe(true);
    world.destroy();
  });

  it('climbs steps, is stopped by walls, and only fits under a low beam while crouched', () => {
    const { player, pad, run, box, world } = setup();
    for (let i = 0; i < 5; i++) box(1.5, 0.1 * (i + 1), 0.15, 0, 0.1 * (i + 1), -2 - i * 0.3);
    box(1.5, 0.5, 2, 0, 0.5, -5.35);
    box(1.5, 2, 0.1, 0, 3, -7.2);
    pad.y = 1;
    run(3);
    expect(player.pos.y).toBeCloseTo(1, 1);
    expect(player.pos.z).toBeGreaterThan(-7.1);
    world.destroy();

    const b = setup();
    b.box(2, 0.5, 0.5, 0, 1.75, -2);
    b.pad.y = 1;
    b.run(1.2);
    expect(b.player.pos.z).toBeGreaterThan(-1.5);
    b.pad.held.add('crouch');
    b.run(0.9);
    expect(b.player.pos.z).toBeLessThan(-1.7);
    // Cannot stand up inside the beam.
    b.pad.held.delete('crouch');
    b.pad.y = 0;
    b.run(0.3);
    if (b.player.pos.z > -2.7) expect(b.player.crouched).toBe(true);
    b.world.destroy();
  });

  it('pushes a crate instead of passing through it, and shoves nothing through walls', () => {
    const { player, pad, run, world, box } = setup();
    box(2, 1, 0.2, 0, 1, -4);
    const crate = world.addBody({ shape: shapes.box(0.3, 0.3, 0.3, 0.02), position: new Vector3(0, 0.31, -1.5), rotation: new Quaternion(), layer: Layer.Prop, surface: 'wood', mass: 14 });
    pad.y = 1;
    run(4);
    expect(crate.pos.z).toBeLessThan(-1.8);
    expect(crate.pos.z).toBeGreaterThan(-3.6);
    expect(player.pos.z).toBeGreaterThan(crate.pos.z + 0.45);
    world.destroy();
  });
});
