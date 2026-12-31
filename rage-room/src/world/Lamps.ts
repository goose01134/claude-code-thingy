import { Color, Group, Mesh, MeshBasicMaterial, type MeshStandardMaterial, Quaternion, SpotLight, Vector3 } from 'three';
import { clamp01, damp, rng } from '../core/mathx.ts';
import { type Joint, ropeJoint } from '../physics/Joints.ts';
import type { BodyOwner, PhysBody } from '../physics/PhysBody.ts';
import { Layer, type PhysicsWorld } from '../physics/PhysicsWorld.ts';
import * as shapes from '../physics/shapes.ts';
import { GeoBuilder, Pat } from '../render/GeoBuilder.ts';

const SPOTS: [number, number, number][] = [
  [-5.0, 1.9, 1.2],
  [1.3, -1.9, 1.05],
  [6.6, 1.9, 1.25],
];
const WARM = new Color('#ffdfb0');
const _v = new Vector3();
const _q = new Quaternion();
const _d = new Vector3();
const _up = new Vector3(0, 1, 0);

/** One high-bay lamp on a cable. It swings when hit and can be put out for good. */
export class Lamp implements BodyOwner {
  readonly kind = 'lamp';
  readonly body: PhysBody;
  readonly light: SpotLight;
  readonly anchor: Vector3;
  private readonly rope: Joint;
  private readonly shade: Mesh;
  private readonly bulb: Mesh<never, MeshBasicMaterial>;
  private readonly cable: Mesh;
  private readonly rest: Vector3;
  broken = false;
  private flicker = 0;
  private level = 1;
  private readonly power: number;

  constructor(world: PhysicsWorld, group: Group, shade: Mesh, bulb: Mesh, cable: Mesh, x: number, z: number, len: number, power: number) {
    this.anchor = new Vector3(x, 5.68, z);
    this.rest = new Vector3(x, 5.68 - len - 0.24, z);
    this.power = power;
    this.body = world.addBody({
      shape: shapes.compound([
        { shape: shapes.cylinder(0.08, 0.36, 0.03), pos: new Vector3(0, -0.12, 0), rot: new Quaternion() },
        { shape: shapes.cylinder(0.12, 0.17, 0.03), pos: new Vector3(0, 0.1, 0), rot: new Quaternion() },
      ]),
      position: this.rest,
      layer: Layer.Prop,
      surface: 'metal',
      mass: 15,
      linearDamping: 0.22,
      angularDamping: 0.6,
    });
    this.body.owner = this;
    this.rope = ropeJoint(world, this.body, new Vector3(x, this.rest.y + 0.24, z), null, this.anchor, 0, len);
    this.shade = shade;
    this.bulb = bulb as never;
    this.cable = cable;
    this.light = new SpotLight('#ffeacd', power, 15, 1.12, 0.75, 1.55);
    this.light.castShadow = true;
    this.light.shadow.camera.near = 0.35;
    this.light.shadow.camera.far = 13;
    this.light.shadow.bias = -0.0006;
    this.light.shadow.normalBias = 0.035;
    this.light.shadow.radius = 2.6;
    group.add(this.light, this.light.target);
    this.render(1, 0);
  }

  /** Rattles the bulb; a serious blow kills it. Returns true the moment it dies. */
  hit(impulse: number): boolean {
    if (this.broken) return false;
    this.flicker = Math.min(1, this.flicker + impulse / 60);
    if (impulse < 95) return false;
    this.broken = true;
    return true;
  }

  repair(): void {
    this.broken = false;
    this.flicker = 0;
    this.level = 1;
    this.body.teleport(this.rest, new Quaternion());
  }

  render(alpha: number, dt: number): void {
    this.body.sample(alpha, _v, _q);
    this.shade.position.copy(_v);
    this.shade.quaternion.copy(_q);
    this.bulb.position.copy(_v);
    this.bulb.quaternion.copy(_q);
    _d.set(0, -1, 0).applyQuaternion(_q);
    this.light.position.copy(_v).addScaledVector(_d, 0.16);
    this.light.target.position.copy(_v).addScaledVector(_d, 4);
    this.light.target.updateMatrixWorld();

    // Cable from the roof to the top of the shade.
    _v.addScaledVector(_d, -0.24);
    _d.copy(this.anchor).sub(_v);
    const len = _d.length();
    this.cable.position.copy(_v).addScaledVector(_d, 0.5);
    this.cable.quaternion.setFromUnitVectors(_up, _d.normalize());
    this.cable.scale.set(1, len, 1);

    let want = this.broken ? 0 : 1;
    if (this.flicker > 0.02 && !this.broken) want = rng.chance(this.flicker * 0.55) ? rng.range(0.1, 0.6) : 1;
    this.flicker = damp(this.flicker, 0, 1.6, dt);
    this.level = damp(this.level, want, this.broken ? 14 : 38, dt);
    if (this.broken && this.level > 0.02 && rng.chance(0.25)) this.level *= 0.3;
    this.light.intensity = this.power * clamp01(this.level);
    this.bulb.material.color.copy(WARM).multiplyScalar(0.05 + 7 * this.level);
  }

  destroy(): void {
    this.rope.destroy();
  }
}

export class Lamps {
  readonly group = new Group();
  readonly list: Lamp[] = [];

  constructor(world: PhysicsWorld, material: MeshStandardMaterial) {
    const b = new GeoBuilder();
    const paint = { color: '#2f6f66', rough: 0.35, metal: 0.1, pat: Pat.Painted };
    const inner = { color: '#efe7d6', rough: 0.4, pat: Pat.Plain };
    b.lathe(0, 0, 0, [[0.372, -0.2], [0.38, -0.19], [0.37, -0.12], [0.3, -0.03], [0.19, 0.04], [0.15, 0.08]], 36, paint);
    b.lathe(0, 0, 0, [[0.14, 0.07], [0.18, 0.03], [0.29, -0.04], [0.358, -0.125], [0.372, -0.2]].reverse() as [number, number][], 36, inner);
    b.cyl(0, 0.13, 0, 0.155, 0.13, 0.12, 24, { color: '#a7adb0', rough: 0.4, metal: 0.8, pat: Pat.Brushed });
    b.cyl(0, 0.21, 0, 0.05, 0.03, 0.06, 14, { color: '#2c2f33', rough: 0.6 });
    const shadeGeo = b.build();
    const d = new GeoBuilder();
    d.lathe(0, 0, 0, [[0, -0.125], [0.07, -0.12], [0.1, -0.09], [0.1, -0.03], [0.05, 0.03], [0, 0.04]], 20, {});
    const bulbGeo = d.build();
    const c = new GeoBuilder();
    c.cyl(0, 0, 0, 0.011, 0.011, 1, 8, { color: '#1e2022', rough: 0.7, bevel: 0 });
    const cableGeo = c.build();

    for (const [x, z, len] of SPOTS) {
      const shade = new Mesh(shadeGeo, material);
      shade.castShadow = false;
      shade.receiveShadow = true;
      const bulb = new Mesh(bulbGeo, new MeshBasicMaterial({ color: '#fff' }));
      const cable = new Mesh(cableGeo, material);
      this.group.add(shade, bulb, cable);
      this.list.push(new Lamp(world, this.group, shade, bulb, cable, x, z, len, 34));
    }
  }

  get lights(): SpotLight[] {
    return this.list.map((l) => l.light);
  }

  render(alpha: number, dt: number): void {
    for (const l of this.list) l.render(alpha, dt);
  }
}

