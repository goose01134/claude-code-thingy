import { Color, Group, Mesh, MeshStandardMaterial, Quaternion, type Texture, Vector3 } from 'three';
import type { Sound } from '../audio/Sound.ts';
import { characterOf } from '../character/Character.ts';
import type { Bus } from '../core/Bus.ts';
import { clamp, clamp01, damp, lerp, rng, smooth } from '../core/mathx.ts';
import type { Effects } from '../fx/Effects.ts';
import { type Joint, ropeJoint } from '../physics/Joints.ts';
import type { BodyOwner, PhysBody } from '../physics/PhysBody.ts';
import { Layer, type PhysicsWorld } from '../physics/PhysicsWorld.ts';
import * as shapes from '../physics/shapes.ts';
import { Tether } from '../physics/Tether.ts';
import type { Player } from '../player/Player.ts';
import { GeoBuilder, Pat } from '../render/GeoBuilder.ts';
import { type Prop, propOf, type PropSystem } from './Props.ts';
import { FAN, LAUNCH_PAD, PENDULUM, POSTS } from './Room.ts';

/** A big red button on a post. */
export class Switch implements BodyOwner {
  readonly kind = 'switch';
  readonly id: string;
  readonly cap: Mesh<never, MeshStandardMaterial>;
  label = '';
  verb = 'Press';
  ready = true;
  onPress: () => void = () => {};
  onDenied: () => void = () => {};
  readonly at = new Vector3();
  private down = 0;
  private readonly rest = new Vector3();
  private readonly axis = new Vector3();

  constructor(id: string, cap: Mesh, at: Vector3, axis: Vector3) {
    this.id = id;
    this.cap = cap as never;
    this.at.copy(at);
    this.rest.copy(at);
    this.axis.copy(axis);
  }

  press(): void {
    this.down = 1;
    if (this.ready) this.onPress();
    else this.onDenied();
  }

  render(dt: number, time: number): void {
    this.down = damp(this.down, 0, 9, dt);
    this.cap.position.copy(this.rest).addScaledVector(this.axis, -0.022 * this.down);
    const m = this.cap.material;
    const glow = this.ready ? 0.55 + 0.35 * Math.sin(time * 3.4) : 0.03;
    m.emissiveIntensity = damp(m.emissiveIntensity, glow + this.down * 1.5, 14, dt);
  }
}

const EJECT_SPEED = 11.4;

/** The building's larger mistakes: the ejector plate, the restructuring ball and the fan. */
export class Machines {
  readonly group = new Group();
  readonly switches: Switch[] = [];
  private readonly world: PhysicsWorld;
  private readonly props: PropSystem;
  private readonly player: Player;
  private readonly fx: Effects;
  private readonly sound: Sound;
  private readonly bus: Bus;

  private readonly plate: PhysBody;
  private readonly plateMesh: Mesh;
  private readonly piston: Mesh;
  private plateT = -1;
  private plateY = 0;

  ball: Prop | null = null;
  private rope: Joint | null = null;
  private winch: Tether | null = null;
  private ballState: 'parked' | 'swinging' | 'winding' = 'parked';
  private ballT = 0;
  private windFrom = 0;
  private readonly cable: Mesh;
  private readonly fan: Mesh;
  /** Swinging counts as the player's doing. */
  onRelease: () => void = () => {};

  constructor(o: { world: PhysicsWorld; props: PropSystem; player: Player; fx: Effects; sound: Sound; bus: Bus; noise: Texture }) {
    this.world = o.world;
    this.props = o.props;
    this.player = o.player;
    this.fx = o.fx;
    this.sound = o.sound;
    this.bus = o.bus;
    const mat = o.props.material;

    for (const p of POSTS) this.addSwitch(p.id, p.x, p.z, p.yaw);

    // --- Ejector plate.
    const g = new GeoBuilder();
    g.box(0, 0, 0, 1.3, 0.05, 1.3, { color: '#8a9094', rough: 0.42, metal: 0.7, pat: Pat.Tread, bevel: 0.012, uv: 'world' });
    g.box(0, 0.0265, 0, 0.5, 0.003, 0.5, { color: '#b23a22', rough: 0.5, pat: Pat.Painted });
    for (const s of [-1, 1]) g.box(s * 0.09, 0.029, 0, 0.09, 0.002, 0.26, { color: '#e9e4d6', rough: 0.6, bevel: 0 });
    this.plateMesh = new Mesh(g.build(), mat);
    const c = new GeoBuilder();
    c.cyl(0, 0.5, 0, 0.13, 0.13, 1, 20, { color: '#c3c8ca', rough: 0.18, metal: 0.95 });
    c.cyl(0, 0.03, 0, 0.2, 0.2, 0.06, 20, { color: '#2c2f33', rough: 0.5, metal: 0.4 });
    this.piston = new Mesh(c.build(), mat);
    for (const m of [this.plateMesh, this.piston]) {
      m.castShadow = m.receiveShadow = true;
      this.group.add(m);
    }
    this.plate = this.world.addBody({
      shape: shapes.box(0.65, 0.025, 0.65, 0.008),
      position: _v.copy(LAUNCH_PAD).setY(0.025),
      layer: Layer.Prop,
      surface: 'metal',
      motion: 'kinematic',
    });
    this.plate.owner = { kind: 'machine' };

    // --- Cable for the ball.
    const cb = new GeoBuilder();
    cb.cyl(0, 0, 0, 0.017, 0.017, 1, 8, { color: '#50565a', rough: 0.4, metal: 0.8, bevel: 0 });
    this.cable = new Mesh(cb.build(), mat);
    this.cable.castShadow = true;
    this.group.add(this.cable);

    // --- Wall fan.
    const f = new GeoBuilder();
    for (let i = 0; i < 6; i++) f.box(0, 0, 0, 0.012, 1.2, 0.19, { color: '#2c2f33', rough: 0.5, metal: 0.4, rot: [(i * Math.PI) / 6, 0.32, 0] });
    f.cyl(0, 0, 0, 0.1, 0.1, 0.09, 18, { color: '#2c2f33', rough: 0.4, metal: 0.5, rot: [0, 0, Math.PI / 2] });
    this.fan = new Mesh(f.build(), mat);
    this.fan.position.copy(FAN);
    this.group.add(this.fan);

    const ball = this.switches.find((s) => s.id === 'ball')!;
    ball.label = 'Restructuring ball';
    ball.verb = 'Restructure';
    ball.onPress = () => this.releaseBall();
    const eject = this.switches.find((s) => s.id === 'eject')!;
    eject.label = 'Fast-track exit';
    eject.verb = 'Eject';
    eject.onPress = () => this.eject();
    for (const s of this.switches) s.onDenied = () => this.sound.ui('deny');
  }

  private addSwitch(id: string, x: number, z: number, yaw: number): void {
    const q = new Quaternion().setFromAxisAngle(_up, yaw);
    // Matches the tilted head drawn by the room.
    const tilt = new Quaternion().setFromAxisAngle(_x, 0.42);
    const axis = new Vector3(0, 1, 0).applyQuaternion(tilt).applyQuaternion(q);
    const at = new Vector3(0, 1.0, 0).applyQuaternion(q).add(_v.set(x, 0, z)).addScaledVector(axis, 0.158);
    const g = new GeoBuilder();
    g.lathe(0, 0, 0, [[0, -0.03], [0.062, -0.03], [0.07, -0.005], [0.066, 0.012], [0.045, 0.026], [0, 0.031]], 30, { color: '#ffffff', rough: 0.28 });
    const m = new MeshStandardMaterial({ color: '#c21f16', roughness: 0.28, emissive: new Color('#ff2410'), emissiveIntensity: 0.5 });
    const cap = new Mesh(g.build(), m);
    cap.quaternion.copy(q).multiply(tilt);
    cap.castShadow = true;
    this.group.add(cap);
    const s = new Switch(id, cap, at, axis);
    this.switches.push(s);
    const body = this.world.addBody({
      shape: shapes.compound([
        { shape: shapes.box(0.1, 0.46, 0.1, 0.01), pos: new Vector3(0, 0.46, 0), rot: new Quaternion() },
        { shape: shapes.box(0.2, 0.18, 0.16, 0.01), pos: new Vector3(0, 1.03, 0), rot: tilt },
      ]),
      position: new Vector3(x, 0, z),
      rotation: q,
      layer: Layer.Static,
      surface: 'metal',
      motion: 'static',
    });
    body.owner = s;
  }

  // ------------------------------------------------------------------- ejector

  eject(): void {
    if (this.plateT >= 0) return;
    this.plateT = 0;
    this.sound.play('piston', { at: LAUNCH_PAD, gain: 1.2, wet: 0.45 });
    this.bus.emit('machine', { id: 'eject' });
    for (let i = 0; i < 14; i++) {
      const a = (i / 14) * 6.283;
      this.fx.puffs.add({
        at: _v.set(LAUNCH_PAD.x + Math.cos(a) * 0.6, 0.08, LAUNCH_PAD.z + Math.sin(a) * 0.6),
        vel: _w.set(Math.cos(a) * 2.4, 0.5, Math.sin(a) * 2.4),
        size: 0.13,
        grow: 4,
        life: rng.range(0.5, 1),
        color: _c.set('#c9c7bf'),
        alpha: 0.32,
        drag: 3.4,
      });
    }
    // The plate does the shoving; this makes sure all of a person leaves, not just the feet.
    const seen = new Set<unknown>();
    for (const b of this.world.movers) {
      if (!b.dynamic || b.removed) continue;
      const who = characterOf(b);
      if (who?.doll.attached[b.tag]) {
        if (seen.has(who)) continue;
        const feet = who.doll.com;
        if (Math.abs(feet.x - LAUNCH_PAD.x) > 0.85 || Math.abs(feet.z - LAUNCH_PAD.z) > 0.85 || feet.y > 2) continue;
        seen.add(who);
        who.freeze(false);
        who.lastTouch = this.world.time;
        who.brain.fall();
        who.brain.frighten(0.8);
        const tilt = _w.set(rng.range(-0.8, 0.8), EJECT_SPEED * 0.92, rng.range(0.4, 2));
        for (const p of who.doll.mates(0)) p.impulse(_v.copy(tilt).multiplyScalar(p.mass));
        who.chest.angularImpulse(_v.set(rng.range(2, 5), rng.range(-1.5, 1.5), rng.range(-2, 2)));
        continue;
      }
      if (Math.abs(b.pos.x - LAUNCH_PAD.x) > 0.75 || Math.abs(b.pos.z - LAUNCH_PAD.z) > 0.75 || b.pos.y > 1.6) continue;
      if (who) {
        b.setVelocity(_v.set(rng.range(-0.8, 0.8), EJECT_SPEED * 0.92, rng.range(0.4, 2)));
        continue;
      }
      const p = propOf(b);
      if (!p || p.frozen) continue;
      p.lastTouch = this.world.time;
      const v = EJECT_SPEED * clamp((60 / b.mass) ** 0.4, 0.35, 1);
      b.impulse(_v.set(rng.range(-0.05, 0.05) * v, v * 0.9, rng.range(0.02, 0.15) * v).multiplyScalar(b.mass));
      b.angularImpulse(_v.set(rng.range(-1, 1), rng.range(-1, 1), rng.range(-1, 1)).multiplyScalar(b.mass * 0.25));
    }
    const p = this.player;
    if (Math.abs(p.pos.x - LAUNCH_PAD.x) < 0.8 && Math.abs(p.pos.z - LAUNCH_PAD.z) < 0.8 && p.pos.y < 0.4) {
      p.shove(_v.set(0, EJECT_SPEED * 0.92, 0));
      p.rig.addTrauma(0.6);
      p.rig.punchFov(40);
    }
  }

  // ---------------------------------------------------------------------- ball

  private angle(): number {
    const b = this.ball!.body.pos;
    return Math.atan2(b.x - PENDULUM.pivot.x, PENDULUM.pivot.y - b.y);
  }
  private onArc(a: number, out: Vector3): Vector3 {
    const { pivot, length } = PENDULUM;
    return out.set(pivot.x + Math.sin(a) * length, pivot.y - Math.cos(a) * length, pivot.z);
  }

  private hangBall(): void {
    const p = this.props.spawn('wreckingBall', this.onArc(PENDULUM.parked, _v), _q.identity());
    this.ball = p;
    const top = _w.copy(PENDULUM.pivot).sub(p.body.pos).normalize().multiplyScalar(0.5).add(p.body.pos);
    p.body.teleport(p.body.pos, _q.setFromUnitVectors(_up, _d.copy(PENDULUM.pivot).sub(p.body.pos).normalize()));
    this.rope = ropeJoint(this.world, p.body, top, null, PENDULUM.pivot, 0, PENDULUM.length - 0.5);
    this.winch = new Tether(this.world, p.body);
    this.winch.setLinear(26000, 3600, 9000);
    this.winch.setTarget(p.body.pos);
    this.winch.setEnabled(true);
    this.ballState = 'parked';
    this.ballT = 0;
  }

  releaseBall(): void {
    if (this.ballState !== 'parked' || !this.ball || this.ball.removed) return;
    this.ballState = 'swinging';
    this.ballT = 0;
    this.winch!.setEnabled(false);
    // It has usually been hanging still long enough to fall asleep.
    this.ball.body.wake();
    this.ball.lastTouch = this.world.time;
    this.sound.play('clunk', { at: this.ball.body.pos, gain: 1.3, wet: 0.5 });
    this.sound.play('gust', { at: this.ball.body.pos, gain: 0.35, rate: 0.6, delay: 0.25 });
    this.bus.emit('machine', { id: 'ball' });
    this.onRelease();
  }

  // -------------------------------------------------------------------- update

  /** Fixed step, before physics. */
  step(dt: number): void {
    // Plate: out in a blink, back at leisure.
    let y = 0;
    if (this.plateT >= 0) {
      this.plateT += dt;
      const t = this.plateT;
      const up = 0.62;
      if (t < 0.06) y = up * (t / 0.06);
      else if (t < 0.55) y = up;
      else y = up * (1 - smooth((t - 0.55) / 1.3));
      if (t > 1.85) this.plateT = -1;
    }
    if (y !== this.plateY || this.plateT >= 0) {
      this.plateY = y;
      this.world.bodies.MoveKinematic(this.plate.id, this.world.r(_v.set(LAUNCH_PAD.x, 0.025 + y, LAUNCH_PAD.z)), this.world.q(_q.identity()), dt);
    }

    const b = this.ball;
    if (b && b.removed) this.dropBall();
    if (this.ball && this.winch) {
      this.ballT += dt;
      const body = this.ball.body;
      if (this.ballState === 'swinging') {
        this.ball.lastTouch = this.world.time;
        const slow = body.vel.length() < 1.2 && Math.abs(this.angle()) < 0.35;
        if (this.ballT > 11 || (this.ballT > 5 && slow)) {
          this.ballState = 'winding';
          this.ballT = 0;
          this.windFrom = this.angle();
          this.winch.setTarget(body.pos);
          this.winch.setEnabled(true);
          this.sound.play('clunk', { at: PENDULUM.pivot, gain: 0.7 });
        }
      } else if (this.ballState === 'winding') {
        const k = smooth(this.ballT / 4.2);
        this.winch.setTarget(this.onArc(lerp(this.windFrom, PENDULUM.parked, k), _v));
        body.wake();
        if (this.ballT > 4.6) {
          this.ballState = 'parked';
          this.ballT = 0;
        }
      }
    }
    for (const s of this.switches) s.ready = s.id === 'ball' ? this.ballState === 'parked' && !!this.ball : this.plateT < 0;
  }

  render(alpha: number, dt: number, time: number): void {
    this.plate.sample(alpha, _v, _q);
    this.plateMesh.position.copy(_v);
    const h = Math.max(0.001, _v.y - 0.03);
    this.piston.position.set(LAUNCH_PAD.x, 0, LAUNCH_PAD.z);
    this.piston.scale.set(1, h, 1);
    this.piston.visible = h > 0.05;
    this.fan.rotation.x = time * 2.1;
    for (const s of this.switches) s.render(dt, time);
    this.cable.visible = !!this.ball;
    if (this.ball) {
      this.ball.body.sample(alpha, _v, _q);
      _w.set(0, 0.53, 0).applyQuaternion(_q).add(_v);
      _d.copy(PENDULUM.pivot).sub(_w);
      const len = _d.length();
      this.cable.position.copy(_w).addScaledVector(_d, 0.5);
      this.cable.quaternion.setFromUnitVectors(_up, _d.normalize());
      this.cable.scale.set(1, len, 1);
    }
  }

  /** How fast the ball is going, for wind and dread. */
  get ballSpeed(): number {
    return this.ball && this.ballState === 'swinging' ? this.ball.body.vel.length() : 0;
  }
  get ballCharge(): number {
    return this.ballState === 'winding' ? clamp01(this.ballT / 4.6) : this.ballState === 'parked' ? 1 : 0;
  }

  private dropBall(): void {
    this.rope?.destroy();
    this.winch?.destroy();
    this.rope = null;
    this.winch = null;
    this.ball = null;
  }

  /** Call after the room has been cleared, and again to put everything back. */
  clear(): void {
    this.dropBall();
    this.plateT = -1;
  }
  reset(): void {
    this.clear();
    this.hangBall();
  }
}

const _v = new Vector3();
const _w = new Vector3();
const _d = new Vector3();
const _q = new Quaternion();
const _c = new Color();
const _up = new Vector3(0, 1, 0);
const _x = new Vector3(1, 0, 0);
