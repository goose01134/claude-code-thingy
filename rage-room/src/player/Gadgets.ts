import { type BufferGeometry, Color, DynamicDrawUsage, Group, InstancedMesh, Matrix4, Mesh, type MeshStandardMaterial, MeshStandardMaterial as Standard, type Object3D, Quaternion, type Scene, Vector3 } from 'three';
import type { Sound } from '../audio/Sound.ts';
import { type Character, characterOf } from '../character/Character.ts';
import type { Bus } from '../core/Bus.ts';
import { clamp, clamp01, rng, smooth } from '../core/mathx.ts';
import type { Settings } from '../core/Settings.ts';
import type { Effects } from '../fx/Effects.ts';
import { type Joint, ropeJoint } from '../physics/Joints.ts';
import type { BodyOwner, PhysBody } from '../physics/PhysBody.ts';
import { Layer, makeHit, type PhysicsWorld } from '../physics/PhysicsWorld.ts';
import * as shapes from '../physics/shapes.ts';
import { Tether } from '../physics/Tether.ts';
import { GeoBuilder, Pat } from '../render/GeoBuilder.ts';
import { type Prop, propOf, type PropSystem } from '../world/Props.ts';
import type { Combat } from './Combat.ts';
import type { Gadget, HandInput, Hands } from './Hands.ts';
import type { Player } from './Player.ts';
import type { Viewmodel } from './Viewmodel.ts';

export interface GadgetContext {
  world: PhysicsWorld;
  props: PropSystem;
  player: Player;
  hands: Hands;
  view: Viewmodel;
  combat: Combat;
  fx: Effects;
  sound: Sound;
  bus: Bus;
  settings: Settings;
}

/** A spot on something: rides along with the body it is stuck to. */
class Anchor {
  readonly body: PhysBody;
  readonly local = new Vector3();
  constructor(body: PhysBody, at: Vector3) {
    this.body = body;
    this.local.copy(at).sub(body.pos).applyQuaternion(_q.copy(body.quat).invert());
  }
  /** Position at the current physics step. */
  now(out: Vector3): Vector3 {
    return out.copy(this.local).applyQuaternion(this.body.quat).add(this.body.pos);
  }
  drawn(alpha: number, out: Vector3): Vector3 {
    this.body.sample(alpha, _s, _q);
    return out.copy(this.local).applyQuaternion(_q).add(_s);
  }
}

function touch(b: PhysBody, time: number): void {
  const p = propOf(b);
  if (p) p.lastTouch = time;
  const who = characterOf(b);
  if (who) who.lastTouch = time;
}

// ---------------------------------------------------------------- force glove

/** Left button: a wall of air. Right button: catch something from across the room and hold it. */
class ForceGlove implements Gadget {
  readonly id = 'glove';
  readonly label = 'Force glove';
  readonly primary = 'Blast';
  readonly secondary = 'Pull and hold';
  private readonly c: GadgetContext;
  private cool = 0;
  private held: { body: PhysBody; tether: Tether; who: Character | null; prop: Prop | null; dist: number; age: number } | null = null;

  constructor(c: GadgetContext) {
    this.c = c;
  }
  get holding(): boolean {
    return this.held !== null;
  }

  update(dt: number, input: HandInput, active: boolean): void {
    this.cool = Math.max(0, this.cool - dt);
    const h = this.held;
    if (h && (h.body.removed || !active || !input.mouseDown('secondary'))) this.release();
    if (!active) return;
    if (!this.held && input.mousePressed('secondary')) this.catch();
    if (input.mousePressed('primary') && this.cool <= 0) {
      this.cool = 0.42;
      if (this.held) this.launch();
      else this.blast();
    }
  }

  private release(): Character | Prop | null {
    const h = this.held;
    if (!h) return null;
    this.held = null;
    h.tether.destroy();
    if (h.who) h.who.brain.held = false;
    return h.who ?? h.prop;
  }

  private catch(): void {
    const { world, player, sound, hands } = this.c;
    let hit: PhysBody | null = null;
    const at = new Vector3();
    world.sphereCast(player.eyePos, player.forward, 15, 0.28, Layer.QueryAim, null, (b, p) => {
      const prop = propOf(b);
      const who = characterOf(b);
      if (!b.dynamic || (!prop && !who) || (prop && prop.frozen && !prop.hung)) return false;
      hit = b;
      at.copy(p);
      return false;
    });
    const b = hit as PhysBody | null;
    if (!b) {
      sound.play('tick', { gain: 0.5 });
      return;
    }
    const prop = propOf(b);
    const who = characterOf(b);
    if (prop?.hung) {
      prop.hung = false;
      this.c.props.freeze(prop, false);
    }
    // A stray arm is a thing, not a person.
    const limb = who && !who.doll.attached[b.tag] ? who : null;
    const body = who && !limb ? who.chest : b;
    const mass = limb ? limb.doll.pieceMass(b.tag) : who ? 34 : body.mass;
    const w = clamp(14 - mass / 22, 5, 14);
    const tether = new Tether(world, body);
    tether.setLinear(mass * w * w, 2 * 0.9 * w * mass, Math.max(1100, Math.min(9000, mass * 65)));
    if (who && !limb) tether.setAngular(0.01, 3, 70);
    else tether.setAngular(0.01, clamp(mass * 0.12, 0.02, 14), Math.max(3, mass * 2));
    tether.setTarget(body.pos);
    tether.setEnabled(true);
    if (who && !limb) {
      who.brain.held = true;
      who.brain.fall();
      who.say('grabbed', 0.6);
    }
    this.held = { body, tether, who, prop, dist: clamp(1.5 + (prop?.model.radius ?? 0.75), 1.7, 3), age: 0 };
    hands.calm = 0;
    sound.play('stretch', { gain: 0.6, rate: 0.8 });
  }

  step(): void {
    const h = this.held;
    if (!h || h.body.removed) return;
    const { player, world } = this.c;
    h.age += world.dt;
    touch(h.body, world.time);
    _a.copy(player.eyeStep).addScaledVector(player.forward, h.dist).addScaledVector(player.vel, 0.1);
    _a.y = Math.max(_a.y, 0.35);
    // Reel in at a steady pace instead of snapping across the hall.
    const far = _a.distanceTo(h.body.pos);
    if (far > 1.4) _a.sub(h.body.pos).multiplyScalar(1.4 / far).add(h.body.pos);
    h.tether.setTarget(_a);
    h.body.wake();
    if (rng.chance(0.4)) {
      this.c.view.palm(_b);
      _d.copy(_b).sub(h.body.pos).multiplyScalar(rng.range(1.4, 2.2));
      this.c.fx.puffs.add({ at: h.body.pos, vel: _d, size: 0.03, grow: 1.4, life: 0.42, color: _c.set('#9fe6d8'), alpha: 0.3, cell: 0, glow: 0.8, heat: 0.9 });
    }
  }

  private launch(): void {
    const { player, world, sound, fx, view, settings, bus } = this.c;
    const h = this.held!;
    this.release();
    const mass = h.who ? h.who.doll.pieceMass(h.body.tag) : h.body.mass;
    const speed = 21 * Math.min(1, (9 / mass) ** 0.38) * settings.data.force;
    const far = world.raycast(player.eyePos, player.forward, 40, Layer.QueryAim, _hit, [h.body]) ? _hit.distance : 40;
    _d.copy(player.eyePos).addScaledVector(player.forward, Math.max(3, far)).sub(h.body.pos).normalize();
    _d.y += clamp01(far / 20) * 0.1;
    _d.normalize();
    if (h.who) {
      h.who.lastTouch = world.time;
      for (const p of h.who.doll.mates(h.body.tag)) p.impulse(_a.copy(_d).multiplyScalar(speed).sub(p.vel).multiplyScalar(p.mass * 0.95));
    } else h.body.setVelocity(_a.copy(_d).multiplyScalar(speed));
    touch(h.body, world.time);
    view.thrust = 1;
    fx.gust(view.palm(_b), player.forward, 1);
    sound.play('gust', { gain: 0.9 });
    sound.whoosh(1, clamp01(mass / 40));
    player.rig.kick(0.9, 0, 0.2);
    player.rig.addTrauma(0.25);
    bus.emit('throw', { prop: h.prop, who: h.who, speed, charge: 1 });
  }

  private blast(): void {
    const { player, world, props, sound, fx, view, settings, combat } = this.c;
    view.thrust = 1;
    fx.gust(view.palm(_b), player.forward, 0.8);
    sound.play('gust', { gain: 1 });
    player.rig.kick(1.1, 0, 0.25);
    player.rig.addTrauma(0.3);
    const k = settings.data.force;
    const reach = 7.5;
    const who = new Map<Character, { fall: number; bone: PhysBody; d: number }>();
    for (const b of [...world.movers]) {
      if (!b.dynamic || b.removed) continue;
      _a.copy(b.pos).sub(player.eyePos);
      const d = _a.length();
      if (d > reach || d < 0.05) continue;
      const cos = _a.dot(player.forward) / d;
      const r = propOf(b)?.model.radius ?? 0.2;
      if (cos < 0.86 - Math.min(0.35, r / d)) continue;
      // No blowing through walls.
      if (world.raycast(player.eyePos, _d.copy(_a).divideScalar(d), Math.max(0, d - r), Layer.QueryStatic, _hit)) continue;
      const fall = (1 - d / reach) ** 0.8 * clamp01((cos - 0.55) / 0.4);
      const c = characterOf(b);
      const prop = propOf(b);
      if (prop?.frozen && !prop.hung) {
        props.strike(prop, b.pos, player.forward, 130 * fall * k);
        continue;
      }
      if (prop) props.strike(prop, b.pos, player.forward, 85 * fall * k);
      if (prop?.removed) continue;
      touch(b, world.time);
      const speed = 13 * fall * k * Math.min(1, (24 / (c ? 76 : b.mass)) ** 0.55);
      _d.copy(player.forward).multiplyScalar(0.8).addScaledVector(_a, 0.2 / d);
      _d.y += 0.24;
      b.impulse(_d.normalize().multiplyScalar(speed * b.mass));
      if (!c) b.angularImpulse(_d.set(rng.range(-1, 1), rng.range(-1, 1), rng.range(-1, 1)).multiplyScalar(speed * b.mass * 0.05));
      else {
        const was = who.get(c);
        if (!was || fall > was.fall) who.set(c, { fall, bone: b, d });
      }
      if (b.owner?.kind === 'lamp') combat.nudge(b, player.forward, 110 * fall * k);
      if (b.owner?.kind === 'balloon') (b.owner as Balloon).struck();
    }
    for (const [c, h] of who) {
      c.lastTouch = world.time;
      c.takeHit({ bone: h.bone.tag, point: h.bone.pos.clone(), dir: player.forward.clone(), impulse: 85 * h.fall * k, source: 'blast', hardness: 0.1 }, false);
      if (h.fall > 0.12) c.brain.fall();
      this.c.bus.emit('hit', { who: c, bone: h.bone.tag, severity: 0.12 * h.fall, source: 'blast', impulse: 85 * h.fall, at: h.bone.pos.clone(), byPlayer: true });
    }
    // Aimed at something solid up close, it pushes back.
    if (world.raycast(player.eyePos, player.forward, 3, Layer.QueryStatic, _hit)) {
      const f = 1 - _hit.distance / 3;
      player.shove(_a.copy(player.forward).multiplyScalar(-7.5 * f * k));
      fx.impact(_hit.body.surface, _hit.point, _hit.normal, 0.7 * f);
    } else if (!player.grounded) player.shove(_a.copy(player.forward).multiplyScalar(-2.2).setY(0));
  }

  clear(): void {
    this.release();
  }
}

// ------------------------------------------------------------------- balloons

const BALLOONS = 32;
const LIFT = 205;
const COLORS = ['#c8362b', '#e0a72c', '#2f7d70', '#d2602a', '#e9dfca', '#3f6f9c'];

class Balloon implements BodyOwner {
  readonly kind = 'balloon';
  readonly body: PhysBody;
  readonly to: Anchor;
  readonly rope: Joint;
  readonly slot: number;
  age = 0;
  popped = false;
  onPop: (b: Balloon) => void = () => {};
  constructor(slot: number, body: PhysBody, to: Anchor, rope: Joint) {
    this.slot = slot;
    this.body = body;
    this.to = to;
    this.rope = rope;
    body.owner = this;
  }
  struck(): void {
    if (!this.popped) this.onPop(this);
  }
}

/** Helium with a conference budget: a handful will carry off an accountant. */
class Balloons implements Gadget {
  readonly id = 'balloon';
  readonly label = 'Party balloons';
  readonly primary = 'Tie on a balloon';
  readonly secondary = 'Pop them all';
  private readonly c: GadgetContext;
  private readonly list: Balloon[] = [];
  private readonly skins: InstancedMesh;
  private readonly strings: InstancedMesh;
  private readonly free: number[] = [];
  private next = 0;
  private cool = 0;
  private popping = 0;

  constructor(c: GadgetContext, group: Group, plain: MeshStandardMaterial) {
    this.c = c;
    const g = new GeoBuilder();
    const prof: [number, number][] = [];
    for (let i = 0; i <= 18; i++) {
      const t = i / 18;
      const a = Math.PI * t;
      // Teardrop: fuller at the top.
      prof.push([Math.sin(a) * 0.155 * (1 + 0.1 * Math.cos(a + 0.4)), -Math.cos(a) * 0.19 * (t < 0.5 ? 1.08 : 1)]);
    }
    prof[0] = [0.006, -0.205];
    g.lathe(0, 0, 0, prof, 26, { color: '#ffffff', rough: 0.2 });
    g.cyl(0, -0.212, 0, 0.012, 0.02, 0.022, 10, { color: '#ffffff', rough: 0.4 });
    const skin = new Standard({ vertexColors: true, roughness: 0.2, transparent: true, opacity: 0.93 });
    this.skins = new InstancedMesh(g.build(), skin, BALLOONS);
    const s = new GeoBuilder();
    s.cyl(0, 0, 0, 0.0028, 0.0028, 1, 5, { color: '#e8e2d2', rough: 0.9, bevel: 0 });
    this.strings = new InstancedMesh(s.build(), plain, BALLOONS);
    for (const m of [this.skins, this.strings]) {
      m.instanceMatrix.setUsage(DynamicDrawUsage);
      m.frustumCulled = false;
      m.castShadow = m === this.skins;
      m.receiveShadow = true;
      for (let i = 0; i < BALLOONS; i++) m.setMatrixAt(i, ZERO);
      group.add(m);
    }
    for (let i = 0; i < BALLOONS; i++) {
      this.skins.setColorAt(i, _c.set(COLORS[i % COLORS.length]!));
      this.free.push(BALLOONS - 1 - i);
    }
  }

  get status(): string {
    return this.list.length ? `${this.list.length} tied on` : '';
  }

  update(dt: number, input: HandInput, active: boolean): void {
    this.cool = Math.max(0, this.cool - dt);
    if (!active) return;
    if (input.mousePressed('primary') && this.cool <= 0) this.tie();
    if (input.mousePressed('secondary') && this.list.length) this.popping = 0.001;
  }

  private tie(): void {
    const { world, player, sound, hands, view } = this.c;
    const b = aimAt(this.c, 9);
    if (!b) {
      hands.pokeTime = 9;
      sound.play('tick', { gain: 0.5 });
      return;
    }
    this.cool = 0.16;
    if (!this.free.length) this.pop(this.list[0]!);
    const prop = propOf(b);
    if (prop?.hung) {
      prop.hung = false;
      this.c.props.freeze(prop, false);
    }
    touch(b, world.time);
    const at = _hit.point.clone();
    const slot = this.free.pop()!;
    const len = rng.range(0.55, 0.95);
    const pos = at.clone().add(_a.set(rng.range(-0.12, 0.12), 0.34, rng.range(-0.12, 0.12)));
    const body = world.addBody({
      shape: shapes.sphere(0.155),
      position: pos,
      layer: Layer.Prop,
      surface: 'rubber',
      mass: 0.35,
      friction: 0.3,
      restitution: 0.5,
      linearDamping: 1.6,
      angularDamping: 2.5,
      gravityFactor: 0,
    });
    const knot = pos.clone().setY(pos.y - 0.2);
    const rope = ropeJoint(world, body, knot, b, at, 0, len);
    const x = new Balloon(slot, body, new Anchor(b, at), rope);
    x.onPop = (o) => this.pop(o);
    this.list.push(x);
    this.skins.setColorAt(slot, _c.set(COLORS[this.next++ % COLORS.length]!));
    this.skins.instanceColor!.needsUpdate = true;
    view.thrust = 0.8;
    sound.play('stretch', { at, gain: 0.7, rate: 1.3 });
    player.rig.kick(0.1, 0);
    characterOf(b)?.say('grabbed', 0.2);
  }

  pop(b: Balloon): void {
    if (b.popped) return;
    b.popped = true;
    const i = this.list.indexOf(b);
    if (i >= 0) this.list.splice(i, 1);
    this.free.push(b.slot);
    this.skins.setMatrixAt(b.slot, ZERO);
    this.strings.setMatrixAt(b.slot, ZERO);
    this.skins.instanceMatrix.needsUpdate = this.strings.instanceMatrix.needsUpdate = true;
    if (!b.body.removed) {
      this.c.sound.play('pop', { at: b.body.pos, gain: 0.9 });
      this.c.fx.poof(b.body.pos, 0.16);
      this.c.world.removeBody(b.body);
    }
  }

  step(dt: number): void {
    const { world } = this.c;
    if (this.popping > 0) {
      this.popping += dt;
      if (this.popping > 0.045) {
        this.popping = 0.001;
        if (this.list.length) this.pop(this.list[0]!);
        else this.popping = 0;
      }
    }
    for (const b of [...this.list]) {
      b.age += dt;
      if (!b.rope.alive || b.to.body.removed) {
        // Untied: off it goes.
        b.body.addForce(_a.set(0, 2.6, 0));
        if (b.age > 40 || b.body.pos.y > 5.7) this.pop(b);
        continue;
      }
      // The lift acts on whatever it is tied to, once the string is pulled straight.
      b.to.now(_a);
      _b.copy(b.body.pos).sub(_a);
      const up = clamp01((_b.y / Math.max(0.1, _b.length()) - 0.2) / 0.6);
      const share = Math.min(1, b.age / 0.7) * up;
      const g = -world.gravity.y / 12.5;
      b.body.wake();
      b.body.addForce(_d.set(Math.sin(world.time * 1.3 + b.slot) * 0.25, 5.5, Math.cos(world.time * 1.1 + b.slot) * 0.25));
      if (!b.to.body.dynamic) continue;
      b.to.body.wake();
      // Near the roof it stops pulling, so nobody is ironed onto the ceiling.
      const room = clamp01((5.75 - b.body.pos.y) / 0.5);
      const slow = clamp01(1 - (b.to.body.vel.y - 1.2) / 1.6);
      b.to.body.addForce(_d.set(0, LIFT * g * share * room * slow, 0), _a);
      touch(b.to.body, world.time - 3);
      const v = b.body.vel.length();
      if (v > 11) this.pop(b);
    }
  }

  render(alpha: number): void {
    if (!this.list.length) return;
    for (const b of this.list) {
      b.body.sample(alpha, _a, _q2);
      b.to.body.removed ? _b.copy(_a).setY(_a.y - 0.7) : b.to.drawn(alpha, _b);
      // Hangs upright from its string rather than spinning like a ball.
      _d.copy(_a).sub(_b).normalize();
      _q.setFromUnitVectors(UP, _d);
      const s = smooth(b.age / 0.28);
      _m.compose(_a, _q, _s.setScalar(0.25 + 0.75 * s));
      this.skins.setMatrixAt(b.slot, _m);
      _a.addScaledVector(_d, -0.215 * (0.25 + 0.75 * s));
      line(_m, _a, _b);
      this.strings.setMatrixAt(b.slot, _m);
    }
    this.skins.instanceMatrix.needsUpdate = this.strings.instanceMatrix.needsUpdate = true;
  }

  clear(): void {
    this.popping = 0;
    for (const b of [...this.list]) {
      this.free.push(b.slot);
      this.skins.setMatrixAt(b.slot, ZERO);
      this.strings.setMatrixAt(b.slot, ZERO);
      b.popped = true;
      if (!b.body.removed) this.c.world.removeBody(b.body);
    }
    this.list.length = 0;
    this.skins.instanceMatrix.needsUpdate = this.strings.instanceMatrix.needsUpdate = true;
  }
}

// ----------------------------------------------------------------------- rope

const ROPES = 14;
const SEGMENTS = 14;

interface Line {
  a: Anchor;
  b: Anchor;
  joint: Joint;
  length: number;
  slot: number;
}

/** Ties any two things together. Reel it in and see who wins. */
class Ropes implements Gadget {
  readonly id = 'rope';
  readonly label = 'Team-building rope';
  readonly primary = 'Tie two things together';
  readonly secondary = 'Reel in';
  private readonly c: GadgetContext;
  private readonly list: Line[] = [];
  private readonly mesh: InstancedMesh;
  private readonly free: number[] = [];
  private start: Anchor | null = null;
  private reel = false;
  private creak = 0;

  constructor(c: GadgetContext, group: Group, plain: MeshStandardMaterial) {
    this.c = c;
    const g = new GeoBuilder();
    g.cyl(0, 0, 0, 0.0105, 0.0105, 1, 8, { color: '#d8b77c', rough: 0.95, pat: Pat.Fabric, bevel: 0 });
    this.mesh = new InstancedMesh(g.build(), plain, (ROPES + 1) * SEGMENTS);
    this.mesh.instanceMatrix.setUsage(DynamicDrawUsage);
    this.mesh.frustumCulled = false;
    this.mesh.castShadow = this.mesh.receiveShadow = true;
    for (let i = 0; i < (ROPES + 1) * SEGMENTS; i++) this.mesh.setMatrixAt(i, ZERO);
    group.add(this.mesh);
    for (let i = ROPES; i > 0; i--) this.free.push(i);
  }

  get status(): string {
    return this.start ? 'Now pick the other end' : this.list.length ? `${this.list.length} tied` : '';
  }

  get sweep(): string {
    return this.list.length ? 'Cut the ropes' : '';
  }

  update(dt: number, input: HandInput, active: boolean): void {
    void dt;
    const was = this.reel;
    this.reel = active && input.mouseDown('secondary') && this.list.length > 0;
    if (this.reel && !was) this.c.sound.play('stretch', { gain: 0.7, rate: 0.7 });
    if (!active) {
      this.drop();
      return;
    }
    if (input.mousePressed('secondary') && this.start) {
      this.drop();
      return;
    }
    if (!input.mousePressed('primary')) return;
    const b = aimAt(this.c, 11, true);
    if (!b) {
      this.c.sound.play('tick', { gain: 0.5 });
      return;
    }
    const prop = propOf(b);
    if (prop?.hung) {
      prop.hung = false;
      this.c.props.freeze(prop, false);
    }
    touch(b, this.c.world.time);
    const at = new Anchor(b, _hit.point);
    this.c.view.thrust = 0.8;
    this.c.sound.play('rustle', { at: _hit.point, gain: 0.9, rate: 1.2 });
    if (!this.start) {
      this.start = at;
      return;
    }
    const same = this.start.body === b || (characterOf(b) && characterOf(b) === characterOf(this.start.body));
    if (same || (!b.dynamic && !this.start.body.dynamic)) {
      this.start = at;
      return;
    }
    this.join(this.start, at);
    this.drop();
    this.c.sound.play('clunk', { at: _hit.point, gain: 0.5, rate: 1.5 });
  }

  private drop(): void {
    this.start = null;
    this.hideSlot(0);
  }

  private join(a: Anchor, b: Anchor): void {
    if (!this.free.length) this.cut(this.list[0]!);
    a.now(_a);
    b.now(_b);
    const length = Math.max(0.12, _a.distanceTo(_b));
    const [p, q] = a.body.dynamic ? [a, b] : [b, a];
    const joint = this.tie(p, q, length);
    this.list.push({ a: p, b: q, joint, length, slot: this.free.pop()! });
  }

  private tie(a: Anchor, b: Anchor, length: number): Joint {
    a.now(_a);
    b.now(_b);
    return ropeJoint(this.c.world, a.body, _a.clone(), b.body.dynamic ? b.body : null, _b.clone(), 0, length, 9);
  }

  cut(l: Line): void {
    const i = this.list.indexOf(l);
    if (i >= 0) this.list.splice(i, 1);
    l.joint.destroy();
    this.free.push(l.slot);
    this.hideSlot(l.slot);
  }

  private hideSlot(slot: number): void {
    for (let i = 0; i < SEGMENTS; i++) this.mesh.setMatrixAt(slot * SEGMENTS + i, ZERO);
    this.mesh.instanceMatrix.needsUpdate = true;
  }

  step(dt: number): void {
    if (this.start?.body.removed) this.drop();
    this.creak -= dt;
    for (const l of [...this.list]) {
      if (!l.joint.alive || l.a.body.removed || l.b.body.removed) {
        this.cut(l);
        continue;
      }
      if (this.reel && l.length > 0.18) {
        l.length = Math.max(0.18, l.length - dt * 2.1);
        // The limits of a live constraint can be tightened in place.
        this.c.world.setRopeLength(l.joint, l.length);
        l.a.body.wake();
        if (l.b.body.dynamic) l.b.body.wake();
        touch(l.a.body, this.c.world.time);
        touch(l.b.body, this.c.world.time);
        for (const x of [l.a, l.b]) {
          const who = characterOf(x.body);
          if (who && who.brain.state === 'stand' && l.length < _a.distanceTo(_b)) who.brain.frighten(dt);
        }
        if (this.creak < 0) {
          this.creak = 0.32;
          this.c.sound.play('tick', { gain: 0.35, rate: 0.7 });
        }
      }
    }
  }

  render(alpha: number): void {
    for (const l of this.list) {
      l.a.drawn(alpha, _a);
      l.b.drawn(alpha, _b);
      this.draw(l.slot, _a, _b, l.length);
    }
    if (this.start) {
      this.start.drawn(alpha, _a);
      this.c.view.palm(_b);
      this.draw(0, _a, _b, _a.distanceTo(_b) * 1.04);
    }
    if (this.list.length || this.start) this.mesh.instanceMatrix.needsUpdate = true;
  }

  /** A shallow parabola stands in for a real catenary. */
  private draw(slot: number, a: Vector3, b: Vector3, length: number): void {
    const d = a.distanceTo(b);
    const slack = Math.max(0, length - d);
    const sag = Math.min(1.6, Math.sqrt(Math.max(0, slack * (length + d) * 0.24)));
    const floor = 0.012;
    _p0.copy(a);
    for (let i = 0; i < SEGMENTS; i++) {
      const t = (i + 1) / SEGMENTS;
      _p1.lerpVectors(a, b, t);
      _p1.y = Math.max(Math.min(floor, Math.min(a.y, b.y)), _p1.y - 4 * sag * t * (1 - t));
      line(_m, _p0, _p1);
      this.mesh.setMatrixAt(slot * SEGMENTS + i, _m);
      _p0.copy(_p1);
    }
  }

  clear(): void {
    this.drop();
    for (const l of [...this.list]) this.cut(l);
  }
}

// -------------------------------------------------------------------- charges

const CHARGES = 10;

interface Charge {
  to: Anchor;
  normal: Vector3;
  /** Travel from the hand to the target, 0..1. */
  fly: number;
  from: Vector3;
  speed: number;
  slot: number;
  fuse: number;
}

/** Small, sticky, and definitely not approved by Facilities. */
class Charges implements Gadget {
  readonly id = 'charge';
  readonly label = 'Sticky charges';
  readonly primary = 'Stick one on';
  readonly secondary = 'Detonate';
  private readonly c: GadgetContext;
  private readonly list: Charge[] = [];
  private readonly mesh: InstancedMesh;
  private readonly lights: InstancedMesh;
  private readonly free: number[] = [];
  private time = 0;
  private cool = 0;

  constructor(c: GadgetContext, group: Group, plain: MeshStandardMaterial) {
    this.c = c;
    this.mesh = new InstancedMesh(chargeGeometry(), plain, CHARGES);
    const l = new GeoBuilder();
    l.ball(0, 0.034, 0, 0.012, 10, { color: '#ffffff' });
    this.lights = new InstancedMesh(l.build(), new Standard({ color: '#1a0a08', emissive: '#ff3018', emissiveIntensity: 3 }), CHARGES);
    for (const m of [this.mesh, this.lights]) {
      m.instanceMatrix.setUsage(DynamicDrawUsage);
      m.frustumCulled = false;
      for (let i = 0; i < CHARGES; i++) m.setMatrixAt(i, ZERO);
      group.add(m);
    }
    this.mesh.castShadow = this.mesh.receiveShadow = true;
    for (let i = CHARGES - 1; i >= 0; i--) this.free.push(i);
  }

  get status(): string {
    return this.list.length ? `${this.list.length} of ${CHARGES} armed` : '';
  }

  get sweep(): string {
    return this.list.length ? 'Take them back' : '';
  }

  update(dt: number, input: HandInput, active: boolean): void {
    this.cool = Math.max(0, this.cool - dt);
    if (!active) return;
    if (input.mousePressed('primary') && this.cool <= 0) this.place();
    if (input.mousePressed('secondary')) this.detonate();
  }

  private place(): void {
    const { world, view, sound } = this.c;
    const b = aimAt(this.c, 16, true);
    if (!b) {
      sound.play('tick', { gain: 0.5 });
      return;
    }
    if (!this.free.length) {
      sound.play('buzzer', { gain: 0.3 });
      return;
    }
    this.cool = 0.2;
    touch(b, world.time);
    const to = new Anchor(b, _hit.point);
    const normal = _hit.normal.clone().applyQuaternion(_q.copy(b.quat).invert());
    const from = view.palm(new Vector3());
    this.list.push({ to, normal, fly: 0, from, speed: 1 / Math.max(0.05, from.distanceTo(_hit.point) / 26), slot: this.free.pop()!, fuse: -1 });
    view.thrust = 1;
    sound.play('swish', { gain: 0.35 });
    characterOf(b)?.say('scared', 0.35);
  }

  detonate(): void {
    if (!this.list.length) {
      this.c.sound.play('tick', { gain: 0.5 });
      return;
    }
    this.c.sound.play('tap', { gain: 0.8 });
    this.list.forEach((x, i) => (x.fuse = 0.05 + i * 0.075));
  }

  step(dt: number): void {
    for (const x of [...this.list]) {
      if (x.to.body.removed) {
        // What it was stuck to broke: it goes off with it.
        if (x.fuse < 0) x.fuse = 0.02;
      } else x.to.now(x.from);
      if (x.fuse < 0) continue;
      x.fuse -= dt;
      if (x.fuse > 0) continue;
      this.remove(x);
      this.c.combat.explode(x.from.clone().addScaledVector(UP, 0.05), 330, 4.2, 'fire', true);
    }
  }

  private remove(x: Charge): void {
    const i = this.list.indexOf(x);
    if (i >= 0) this.list.splice(i, 1);
    this.free.push(x.slot);
    this.mesh.setMatrixAt(x.slot, ZERO);
    this.lights.setMatrixAt(x.slot, ZERO);
    this.mesh.instanceMatrix.needsUpdate = this.lights.instanceMatrix.needsUpdate = true;
  }

  render(alpha: number, dt: number): void {
    if (!this.list.length) return;
    const before = Math.floor(this.time / 0.9);
    this.time += dt;
    if (Math.floor(this.time / 0.9) !== before) this.c.sound.play('tick', { at: this.list[0]!.from, gain: 0.5, rate: 2 });
    const blink = this.time % 0.9 < 0.12;
    for (const x of this.list) {
      if (x.to.body.removed) continue;
      x.to.drawn(alpha, _a);
      _d.copy(x.normal).applyQuaternion(_q);
      _q2.setFromUnitVectors(UP, _d);
      if (x.fly < 1) {
        if (x.fly === 0) _b.copy(x.from);
        else _b.copy(this.c.view.palm(_b));
        x.fly = Math.min(1, x.fly + dt * x.speed);
        _a.lerpVectors(_b, _a, x.fly);
        if (x.fly >= 1) this.c.sound.play('clunk', { at: _a, gain: 0.45, rate: 1.7 });
      }
      _m.compose(_a, _q2, ONE);
      this.mesh.setMatrixAt(x.slot, _m);
      this.lights.setMatrixAt(x.slot, blink || x.fuse >= 0 ? _m : ZERO);
    }
    this.mesh.instanceMatrix.needsUpdate = this.lights.instanceMatrix.needsUpdate = true;
  }

  clear(): void {
    for (const x of [...this.list]) this.remove(x);
  }
}

function chargeGeometry(): BufferGeometry {
  const g = new GeoBuilder();
  g.lathe(0, 0, 0, [[0, 0.001], [0.062, 0.001], [0.066, 0.006], [0.064, 0.016], [0.05, 0.028], [0, 0.03]], 26, { color: '#2a2d2f', rough: 0.5 });
  g.lathe(0, 0, 0, [[0.0655, 0.006], [0.0672, 0.008], [0.0672, 0.013], [0.0652, 0.015]], 26, { color: '#e0a72c', rough: 0.5 });
  g.box(0, 0.029, 0.026, 0.034, 0.004, 0.012, { color: '#efe9da', rough: 0.6 });
  return g.build();
}

// ------------------------------------------------------------------- the belt

/** Everything on the player's belt, selected with the number keys. */
export class Gadgets {
  readonly group = new Group();
  readonly glove: ForceGlove;
  readonly balloons: Balloons;
  readonly ropes: Ropes;
  readonly charges: Charges;
  /** `null` is bare hands. */
  readonly belt: readonly (Gadget | null)[];
  private readonly c: GadgetContext;
  private readonly items = new Map<string, Object3D>();
  index = 0;
  /** Challenges decide what is allowed. */
  allowed: ReadonlySet<string> | null = null;
  onChange: (index: number) => void = () => {};

  constructor(scene: Scene, c: GadgetContext, plain: MeshStandardMaterial) {
    this.c = c;
    this.glove = new ForceGlove(c);
    this.balloons = new Balloons(c, this.group, plain);
    this.ropes = new Ropes(c, this.group, plain);
    this.charges = new Charges(c, this.group, plain);
    this.belt = [null, this.glove, this.balloons, this.ropes, this.charges];
    scene.add(this.group);
    this.items.set('balloon', this.item(limpBalloon(), plain, [0, -0.028, -0.115], [0.3, 0, 0.5]));
    this.items.set('rope', this.item(ropeCoil(), plain, [0.0, -0.05, -0.1], [1.2, 0.2, 0]));
    this.items.set('charge', this.item(chargeGeometry(), plain, [0.0, -0.045, -0.125], [-0.5, 0, 0.1]));
  }

  private item(g: BufferGeometry, m: MeshStandardMaterial, at: [number, number, number], rot: [number, number, number]): Object3D {
    const o = new Mesh(g, m);
    o.position.set(...at);
    o.rotation.set(...rot);
    o.receiveShadow = true;
    o.frustumCulled = false;
    return o;
  }

  select(i: number): boolean {
    const n = this.belt.length;
    const k = ((i % n) + n) % n;
    const g = this.belt[k] ?? null;
    if (g && this.allowed && !this.allowed.has(g.id)) return false;
    if (k === this.index) return true;
    this.index = k;
    if (this.c.hands.hold) this.c.hands.putDown();
    this.c.hands.attack = null;
    this.c.hands.gadget = g;
    this.c.view.setItem(g ? (this.items.get(g.id) ?? null) : null);
    this.c.sound.play('rustle', { gain: 0.4, rate: 1.2 });
    this.onChange(k);
    return true;
  }

  /** Per frame; the selected gadget itself is driven by the hands. */
  update(dt: number, input: HandInput): void {
    for (const g of this.belt) if (g && g !== this.c.hands.gadget) g.update(dt, input, false);
    // Holding something in the hands puts the gadget to one side.
    if (this.c.hands.gadget && this.c.hands.hold) this.c.hands.gadget.update(dt, input, false);
  }

  step(dt: number): void {
    this.glove.step();
    this.balloons.step(dt);
    this.ropes.step(dt);
    this.charges.step(dt);
  }

  render(alpha: number, dt: number): void {
    this.balloons.render(alpha);
    this.ropes.render(alpha);
    this.charges.render(alpha, dt);
  }

  /** Clears up whatever the tool in hand has left around the room. */
  sweep(): boolean {
    const { hands, sound } = this.c;
    if (hands.hold || !hands.gadget?.sweep) return false;
    hands.gadget.clear();
    sound.play('swish', { gain: 0.6 });
    return true;
  }

  clear(): void {
    this.glove.clear();
    this.balloons.clear();
    this.ropes.clear();
    this.charges.clear();
  }
}

/** What the crosshair is on, for tying and sticking things. Leaves the details in `_hit`. */
function aimAt(c: GadgetContext, reach: number, walls = false): PhysBody | null {
  const { world, player } = c;
  const ok = (b: PhysBody): boolean => propOf(b) !== null || characterOf(b) !== null || (walls && !b.dynamic && b.owner?.kind !== 'player');
  const direct = world.raycast(player.eyePos, player.forward, reach, Layer.QueryAim, _hit);
  if (direct && (propOf(_hit.body) || characterOf(_hit.body))) return _hit.body;
  const far = direct ? _hit.distance : reach;
  const wall = direct && ok(_hit.body) ? { b: _hit.body, p: _hit.point.clone(), n: _hit.normal.clone(), d: _hit.distance } : null;
  let near: PhysBody | null = null;
  world.sphereCast(player.eyePos, player.forward, far, 0.12, Layer.QueryAim, null, (b, p, n, d) => {
    if (!propOf(b) && !characterOf(b)) return;
    near = b;
    _hit.body = b;
    _hit.point.copy(p);
    _hit.normal.copy(n);
    _hit.distance = d;
    return false;
  });
  if (near) return near;
  if (!wall) return null;
  _hit.body = wall.b;
  _hit.point.copy(wall.p);
  _hit.normal.copy(wall.n);
  _hit.distance = wall.d;
  return wall.b;
}

function limpBalloon(): BufferGeometry {
  const g = new GeoBuilder();
  g.lathe(0, 0, 0, [[0.004, -0.036], [0.009, -0.034], [0.006, -0.026], [0.012, -0.012], [0.023, 0.01], [0.026, 0.03], [0.018, 0.047], [0, 0.053]], 16, { color: '#c8362b', rough: 0.3 });
  return g.build();
}

function ropeCoil(): BufferGeometry {
  const g = new GeoBuilder();
  const pts: [number, number, number][] = [];
  for (let i = 0; i <= 90; i++) {
    const t = (i / 90) * 4;
    const a = t * Math.PI * 2;
    const r = 0.062 + 0.006 * Math.sin(a * 1.27 + t);
    pts.push([Math.cos(a) * r, (t - 2) * 0.013, Math.sin(a) * r]);
  }
  g.tube(pts, 0.0075, 7, { color: '#d8b77c', rough: 0.95, pat: Pat.Fabric }, 1);
  return g.build();
}

/** Stretches a unit cylinder between two points. */
function line(out: Matrix4, a: Vector3, b: Vector3): void {
  _l.copy(b).sub(a);
  const len = Math.max(0.0005, _l.length());
  _q3.setFromUnitVectors(UP, _l.divideScalar(len));
  _l.copy(a).lerp(b, 0.5);
  out.compose(_l, _q3, _s3.set(1, len, 1));
}

const UP = new Vector3(0, 1, 0);
const ONE = new Vector3(1, 1, 1);
const ZERO = new Matrix4().makeScale(0, 0, 0);
const _hit = makeHit();
const _a = new Vector3();
const _b = new Vector3();
const _d = new Vector3();
const _s = new Vector3();
const _s3 = new Vector3();
const _l = new Vector3();
const _p0 = new Vector3();
const _p1 = new Vector3();
const _q = new Quaternion();
const _q2 = new Quaternion();
const _q3 = new Quaternion();
const _m = new Matrix4();
const _c = new Color();
