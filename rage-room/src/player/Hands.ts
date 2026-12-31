import { Euler, Quaternion, Vector3 } from 'three';
import type { Sound } from '../audio/Sound.ts';
import { type Character, characterOf } from '../character/Character.ts';
import type { Bus } from '../core/Bus.ts';
import type { Clock } from '../core/Clock.ts';
import type { Input } from '../core/Input.ts';
import { clamp, clamp01, damp, lerp, rng, rotationError, smooth } from '../core/mathx.ts';
import type { Action, Settings } from '../core/Settings.ts';
import type { PhysBody } from '../physics/PhysBody.ts';
import { Layer, makeHit, type PhysicsWorld } from '../physics/PhysicsWorld.ts';
import type { Surface } from '../physics/surfaces.ts';
import { Tether } from '../physics/Tether.ts';
import { Bone } from '../ragdoll/BodyPlan.ts';
import type { WeaponSpec } from '../world/kit.ts';
import type { Switch } from '../world/Machines.ts';
import { type Prop, propOf, type PropSystem } from '../world/Props.ts';
import type { Combat } from './Combat.ts';
import type { Player } from './Player.ts';

/** How far the player can reach to grab, in metres from the eyes. */
export const REACH = 3;
/** Heavier than this and it has to be dragged. */
export const CARRY_MAX = 45;
/** Smaller than this fits in one hand. */
export const PALM = 0.13;

const Y = new Vector3(0, 1, 0);

export type HandInput = Pick<Input, 'pressed' | 'down' | 'mouseDown' | 'mousePressed' | 'mouseReleased' | 'takeWheel' | 'takeLook'>;

export interface Focus {
  kind: 'none' | 'prop' | 'person' | 'switch' | 'other';
  body: PhysBody | null;
  prop: Prop | null;
  who: Character | null;
  button: Switch | null;
  readonly point: Vector3;
  readonly normal: Vector3;
  distance: number;
}

/** What a piece is called, by its topmost bone. */
const LIMBS = ['', '', '', 'head', 'left arm', 'left forearm', 'left hand', 'right arm', 'right forearm', 'right hand', 'left leg', 'left shin', 'left foot', 'right leg', 'right shin', 'right foot'];

/** Whether what is held is no longer part of its owner. */
const detached = (h: Hold): boolean => h.who !== null && h.who.doll.attached[h.body.tag] === 0;

export interface Hold {
  /** Carried at arm's length by physics, dragged by a point, or wielded. */
  mode: 'carry' | 'drag' | 'wield';
  body: PhysBody;
  prop: Prop | null;
  who: Character | null;
  tether: Tether | null;
  /** Grab point in body space. */
  local: Vector3;
  from: Vector3;
  dist: number;
  /** Offset from the line of sight, camera space. */
  offX: number;
  offY: number;
  /** Orientation relative to the player's heading. */
  rel: Quaternion;
  age: number;
  stuck: number;
  /** Stays grabbed after the button is released (E). */
  sticky: boolean;
  weapon: WeaponSpec | null;
}

export interface Attack {
  kind: 'punch' | 'swing' | 'throw';
  phase: 'draw' | 'strike' | 'rest';
  t: number;
  held: number;
  charge: number;
  side: 1 | -1;
  smash: boolean;
  draw: number;
  strike: number;
  rest: number;
  released: boolean;
  landed: boolean;
  /** Something solid stopped it. */
  blocked: boolean;
  button: 'primary' | 'secondary';
}

/** Something other than bare hands, chosen with the number keys. */
export interface Gadget {
  readonly id: string;
  readonly label: string;
  readonly primary: string;
  readonly secondary: string;
  update(dt: number, input: HandInput, active: boolean): void;
  /** Small readout, e.g. how many are placed. */
  readonly status?: string;
  /** What the clear-up key would do right now, or nothing if there is nothing to clear. */
  readonly sweep?: string;
  clear(): void;
}

export interface Prompt {
  key: Action | 'primary' | 'secondary' | 'wheel';
  text: string;
}

export interface HandHooks {
  use(p: Prop): void;
  /** Continuous spray from a held extinguisher. Returns false once it is empty. */
  spray(p: Prop, dt: number): boolean;
  note(text: string): void;
}

interface Frame {
  pos: Vector3;
  yaw: number;
  pitch: number;
}
const frame = (): Frame => ({ pos: new Vector3(), yaw: 0, pitch: 0 });

/**
 * Everything the player does with their hands: finding what is under the crosshair,
 * picking things up with a force-limited spring, dragging colleagues around, throwing,
 * punching, swinging and kicking. Nothing is ever teleported into place.
 */
export class Hands {
  private readonly world: PhysicsWorld;
  private readonly props: PropSystem;
  private readonly player: Player;
  private readonly combat: Combat;
  private readonly sound: Sound;
  private readonly bus: Bus;
  private readonly clock: Clock;
  private readonly settings: Settings;
  private readonly hooks: HandHooks;

  readonly focus: Focus = { kind: 'none', body: null, prop: null, who: null, button: null, point: new Vector3(), normal: new Vector3(), distance: 0 };
  hold: Hold | null = null;
  attack: Attack | null = null;
  gadget: Gadget | null = null;
  /** Creative mode: everything can be lifted, frozen things included. */
  creative = false;
  /** Challenge rules can take the hands away. */
  noGrab = false;
  noPeople = false;
  noStrike = false;

  /** Kick timeline in seconds, or -1. */
  kickTime = -1;
  private kicked = false;
  /** Counts up after a button is pressed, for the pointing finger. */
  pokeTime = 9;
  readonly pokeAt = new Vector3();
  /** Seconds since the last fight move: hands stay up for a while. */
  calm = 9;
  spraying = false;
  /** Right mouse is turning the carried object, so the camera must not. */
  rotating = false;
  private nextSide: 1 | -1 = 1;
  private queued = 0;
  /** 0..1 how much red is on the gloves. */
  gore = 0;

  /** Where a wielded object should be this frame; written by the viewmodel. */
  readonly wieldPos = new Vector3();
  readonly wieldQuat = new Quaternion();

  private readonly f0 = frame();
  private readonly f1 = frame();
  private readonly settling: { body: PhysBody; t: number }[] = [];
  private readonly ignore: PhysBody[] = [];
  private wasFrozen = false;

  constructor(o: {
    world: PhysicsWorld;
    props: PropSystem;
    player: Player;
    combat: Combat;
    sound: Sound;
    bus: Bus;
    clock: Clock;
    settings: Settings;
    hooks: HandHooks;
  }) {
    this.world = o.world;
    this.props = o.props;
    this.player = o.player;
    this.combat = o.combat;
    this.sound = o.sound;
    this.bus = o.bus;
    this.clock = o.clock;
    this.settings = o.settings;
    this.hooks = o.hooks;
  }

  private get force(): number {
    return this.settings.data.force;
  }
  get armed(): boolean {
    return this.hold?.mode === 'wield' || (this.gadget !== null && !this.hold);
  }
  get charge(): number {
    const a = this.attack;
    return a && a.phase === 'draw' ? a.charge : 0;
  }

  // --------------------------------------------------------------------- focus

  private look(): void {
    const f = this.focus;
    f.kind = 'none';
    f.body = f.prop = f.who = f.button = null;
    if (this.hold) return;
    const { eyePos, forward } = this.player;
    this.world.raycast(eyePos, forward, REACH, Layer.QueryAim, _hit) && this.consider(_hit.body, _hit.point, _hit.normal, _hit.distance);
    const direct = f.kind as Focus['kind'];
    if (direct !== 'none' && direct !== 'other') return;
    // Nothing exactly under the crosshair: forgive a near miss.
    const wall = direct === 'other' ? f.distance : REACH;
    this.world.sphereCast(eyePos, forward, Math.min(REACH, wall + 0.05), 0.09, Layer.QueryAim, null, (b, p, n, d) => {
      if (!propOf(b) && !characterOf(b) && b.owner?.kind !== 'switch') return;
      this.consider(b, p, n, d);
      return false;
    });
  }

  private consider(b: PhysBody, p: Vector3, n: Vector3, d: number): void {
    const f = this.focus;
    f.body = b;
    f.point.copy(p);
    f.normal.copy(n);
    f.distance = d;
    f.prop = propOf(b);
    f.who = characterOf(b);
    f.button = b.owner?.kind === 'switch' ? (b.owner as Switch) : null;
    f.kind = f.prop ? 'prop' : f.who ? 'person' : f.button ? 'switch' : 'other';
  }

  /** Built into the room, as opposed to resting in it. */
  private fixed(p: Prop): boolean {
    return p.frozen && !p.hung && !this.creative;
  }

  /** Light enough to pick up, as opposed to drag. */
  canLift(p: Prop): boolean {
    return !this.fixed(p) && !this.tooHeavy(p);
  }

  private tooHeavy(p: Prop): boolean {
    return p.body.mass > CARRY_MAX && !this.creative;
  }

  // -------------------------------------------------------------------- update

  /** Once per rendered frame, in game time. */
  update(dt: number, input: HandInput): void {
    this.calm += dt;
    this.pokeTime += dt;
    this.queued = Math.max(0, this.queued - dt);
    this.gore = Math.max(0, this.gore - dt / 90);
    if (this.hold?.body.removed) this.letGo();
    this.look();
    this.spraying = false;

    const h = this.hold;
    this.rotating = h?.mode === 'carry' && h.prop?.def?.use !== 'spray' && input.mouseDown('secondary') && !this.attack;
    if (this.rotating) this.rotate(input, dt);

    if (input.pressed('kick') && this.kickTime < 0 && !this.noStrike) {
      this.kickTime = 0;
      this.kicked = false;
      this.calm = 0;
      this.sound.whoosh(0.35, 0.6);
    }
    this.runKick(dt);

    if (input.pressed('interact')) this.interact();
    const held = this.hold;
    const wheel = held ? input.takeWheel() : 0;
    if (!held) {
      if (this.gadget) this.gadget.update(dt, input, true);
      else {
        if (input.mousePressed('secondary') && !this.noGrab && !this.attack) this.grab(false);
        if (!this.noStrike) this.trigger(input, 'punch');
      }
    } else if (held.mode === 'drag') {
      if (wheel) held.dist = clamp(held.dist - wheel * 0.18, 0.8, 2.6);
      if (!held.sticky && !input.mouseDown('secondary') && !this.attack) this.fling();
      else this.trigger(input, 'throw');
    } else if (held.mode === 'carry') {
      if (wheel) held.dist = clamp(held.dist - wheel * 0.14, 0.45, this.creative ? 4 : 1.7);
      if (held.prop?.def?.use === 'spray') {
        if (input.mouseDown('primary') && held.age > 0.2) this.spraying = this.hooks.spray(held.prop, dt);
        this.trigger(input, 'throw', 'secondary');
      } else this.trigger(input, 'throw');
    } else {
      this.trigger(input, 'swing');
      if (this.hold) this.trigger(input, 'throw', 'secondary');
    }
    this.runAttack(dt, input);
    const load = this.hold;
    const want = !load ? 0 : load.mode === 'drag' ? (load.who && !detached(load) ? 0.42 : clamp01(0.1 + load.body.mass / 95)) : clamp01(load.body.mass / 62);
    this.player.burden = damp(this.player.burden, want, 8, dt);
    this.sound.charging(this.charge > 0.02 ? this.charge : 0);
  }

  private interact(): void {
    if (this.hold) {
      this.putDown();
      return;
    }
    const f = this.focus;
    if (f.kind === 'switch') {
      this.pokeTime = 0;
      this.pokeAt.copy(f.point);
      f.button!.press();
      return;
    }
    if (this.noGrab) return;
    if (f.kind === 'person') {
      if (!this.noPeople) this.grab(true);
      return;
    }
    const p = f.prop;
    if (!p) return;
    if (p.def?.use === 'radio' || p.def?.use === 'print' || p.def?.use === 'vend') {
      this.pokeTime = 0;
      this.pokeAt.copy(f.point);
      this.hooks.use(p);
      return;
    }
    if (this.fixed(p)) {
      this.hooks.note('That is bolted down. It can still be broken.');
      return;
    }
    if (this.tooHeavy(p)) this.grab(true);
    else this.pickUp(p);
  }

  // ------------------------------------------------------------------- picking

  private free(p: Prop): void {
    if (p.hung) {
      p.hung = false;
      this.props.freeze(p, false);
    }
    this.wasFrozen = p.frozen;
    if (p.frozen) this.props.freeze(p, false);
    p.lastTouch = this.world.time;
    p.held = true;
    this.gadgetsDown();
  }

  private gadgetsDown(): void {
    this.attack = null;
  }

  /** Takes a prop into the hands: wielded if it makes a decent weapon, carried otherwise. */
  pickUp(p: Prop): void {
    if (p.removed || this.hold) return;
    this.free(p);
    const b = p.body;
    const weapon = p.def?.weapon ?? null;
    const h: Hold = {
      mode: weapon ? 'wield' : 'carry',
      body: b,
      prop: p,
      who: null,
      tether: null,
      local: new Vector3(),
      from: b.pos.clone(),
      dist: 0.6,
      offX: 0,
      offY: 0,
      rel: new Quaternion(),
      age: 0,
      stuck: 0,
      sticky: true,
      weapon,
    };
    this.hold = h;
    this.snapFrames();
    if (weapon) {
      b.setLayer(Layer.Ghost);
      b.setGravityFactor(0);
      this.combat.swinging = b;
      this.props.setNear(p, true);
      p.adjust = (pos, quat) => {
        const k = smooth(h.age / 0.24);
        pos.lerp(this.wieldPos, k);
        quat.slerp(this.wieldQuat, k);
      };
    } else {
      b.setLayer(Layer.Held);
      this.pose(h, p);
      const m = b.mass;
      const w = 23;
      h.tether = new Tether(this.world, b);
      const max = Math.max(900, m * 30) * Math.max(1, this.force) * (this.creative ? 6 : 1);
      h.tether.setLinear(m * w * w, 2 * 0.95 * w * m, max);
      const i = this.inertia(p);
      h.tether.setAngular(i * 420, i * 2 * 0.9 * 20.5, Math.max(8, i * 900));
      h.tether.setTarget(b.pos, b.quat);
      h.tether.setEnabled(true);
      p.adjust = (pos, quat) => this.lockToView(pos, quat);
    }
    b.wake();
    this.sound.rustle(0.5);
    this.sound.impact(b.surface, b.pos, 0.05, b.mass, 'flesh');
    this.bus.emit('grab', { prop: p, who: null });
  }

  /** Rough moment of inertia, enough to choose motor gains. */
  private inertia(p: Prop): number {
    const { min, max, mass } = p.model;
    const x = max.x - min.x;
    const y = max.y - min.y;
    const z = max.z - min.z;
    return Math.max(0.0006, (mass * (x * x + y * y + z * z)) / 14);
  }

  /** Squares a carried object up to the player, the way anybody would hold it. */
  private pose(h: Hold, p: Prop): void {
    const yaw = _q.setFromAxisAngle(Y, this.player.yaw);
    h.rel.copy(yaw).invert().multiply(p.body.quat);
    // Level it if it is roughly upright on any side, and turn the nearest face to the player.
    let best = 0;
    for (const a of AXES) {
      _a.copy(a).applyQuaternion(h.rel);
      if (_a.y > best) {
        best = _a.y;
        _b.copy(_a);
      }
    }
    if (best > 0.72) h.rel.premultiply(_q2.setFromUnitVectors(_b, Y));
    if (best > 0.72) {
      let turn = 0;
      let flat = -1;
      for (const a of AXES) {
        _a.copy(a).applyQuaternion(h.rel);
        if (Math.abs(_a.y) > 0.5) continue;
        if (_a.z > flat) {
          flat = _a.z;
          turn = Math.atan2(_a.x, _a.z);
        }
      }
      h.rel.premultiply(_q2.setFromAxisAngle(Y, -turn));
    }
    h.rel.normalize();
    this.reachFor(h, p);
  }

  /** Distance and drop that keep a carried thing in view but out of the way. */
  private reachFor(h: Hold, p: Prop): void {
    const e = this.extents(p, h.rel, _a);
    const size = Math.max(e.x, e.y, e.z);
    if (size < PALM) {
      h.offX = 0.17;
      h.offY = -0.16;
      h.dist = 0.52;
    } else {
      h.offX = 0;
      h.dist = clamp(0.4 + e.z, 0.52, 1.45);
      h.offY = -clamp(0.1 + e.y * 0.92, 0.16, 1.5 - e.y > 0.16 ? 1.5 - e.y : 0.16);
    }
  }

  /** Half-size of a prop's box, measured along the axes of `q`. */
  extents(p: Prop, q: Quaternion, out: Vector3): Vector3 {
    const { min, max } = p.model;
    const h = [(max.x - min.x) / 2, (max.y - min.y) / 2, (max.z - min.z) / 2];
    out.set(0, 0, 0);
    AXES.slice(0, 3).forEach((a, i) => {
      _e.copy(a).applyQuaternion(q);
      out.x += Math.abs(_e.x) * h[i]!;
      out.y += Math.abs(_e.y) * h[i]!;
      out.z += Math.abs(_e.z) * h[i]!;
    });
    return out;
  }

  /** Takes hold of whatever point is under the crosshair: limbs, heavy furniture. */
  private grab(sticky: boolean): void {
    const f = this.focus;
    if (this.hold || !f.body || (f.kind !== 'prop' && f.kind !== 'person') || (f.who && this.noPeople)) return;
    f.who?.freeze(false);
    if (f.prop) {
      if (this.fixed(f.prop)) return;
      this.free(f.prop);
      f.prop.body.wake();
    }
    const b = f.body;
    const local = f.point.clone().sub(b.pos).applyQuaternion(_q.copy(b.quat).invert());
    if (f.who) local.multiplyScalar(0.55);
    const h: Hold = {
      mode: 'drag',
      body: b,
      prop: f.prop,
      who: f.who,
      tether: new Tether(this.world, b, local),
      local,
      from: f.point.clone(),
      dist: clamp(f.distance, 0.7, 2.4),
      offX: 0,
      offY: 0,
      rel: new Quaternion(),
      age: 0,
      stuck: 0,
      sticky,
      weapon: null,
    };
    this.hold = h;
    this.attack = null;
    this.snapFrames();
    if (f.who) f.who.lastTouch = this.world.time;
    if (f.who && !detached(h)) {
      f.who.brain.held = true;
      f.who.say('grabbed', 0.7);
      h.tether!.setLinear(5200, 430, 1500 * Math.max(0.6, this.force));
      h.tether!.setAngular(0.01, 2.6, 60);
    } else {
      const m = clamp(f.who ? f.who.doll.pieceMass(b.tag) : b.mass, 0.4, 140);
      const w = 15;
      h.tether!.setLinear(clamp(m * w * w, 260, 15000), 2 * 0.85 * w * m, 1450 * Math.max(0.6, this.force) * (this.creative ? 5 : 1));
      const i = f.prop ? this.inertia(f.prop) : 0.012 * m;
      h.tether!.setAngular(0.01, i * 5, Math.max(4, i * 120));
    }
    h.tether!.setTarget(f.point);
    h.tether!.setEnabled(true);
    this.sound.rustle(0.6);
    this.bus.emit('grab', { prop: f.prop, who: f.who });
  }

  // ----------------------------------------------------------------- releasing

  /** Ends the hold without adding any motion. Returns what was held. */
  private letGo(): Hold | null {
    const h = this.hold;
    if (!h) return null;
    this.hold = null;
    h.tether?.destroy();
    if (h.who) h.who.brain.held = false;
    this.combat.swinging = null;
    const p = h.prop;
    if (p) {
      p.held = false;
      p.adjust = null;
      p.redraw();
      if (!p.removed) {
        this.props.setNear(p, false);
        p.lastTouch = this.world.time;
        if (h.mode === 'wield') h.body.setGravityFactor(1);
        if (h.mode !== 'drag') {
          this.pullOutOfWalls(h.body, p.model.radius);
          h.body.setLayer(Layer.Held);
          this.settling.push({ body: h.body, t: 0 });
        }
      }
    }
    return h;
  }

  /** A wielded object ignores collisions, so make sure it is let go on this side of the wall. */
  private pullOutOfWalls(b: PhysBody, radius: number): void {
    const eye = this.player.eyeStep;
    _a.copy(b.pos).sub(eye);
    const d = _a.length();
    if (d < 0.05) return;
    _a.divideScalar(d);
    if (this.world.raycast(eye, _a, d + Math.min(radius, 0.3) * 0.6, Layer.QuerySolid, _hit, [b])) {
      const back = Math.max(0.15, _hit.distance - Math.min(radius, 0.3) * 0.7);
      if (back < d) b.teleport(_b.copy(eye).addScaledVector(_a, back), b.quat, true);
    }
  }

  putDown(): void {
    const h = this.letGo();
    if (!h) return;
    this.attack = null;
    if (!h.body.removed && h.mode !== 'drag') {
      h.body.setVelocity(_a.copy(h.body.vel).multiplyScalar(0.3).addScaledVector(this.player.vel, 0.5).clampLength(0, 3));
      h.body.setAngularVelocity(_a.set(0, 0, 0));
    }
    if (h.prop && this.creative && this.wasFrozen && !h.prop.removed) this.props.freeze(h.prop, true);
    this.sound.rustle(0.35);
    this.bus.emit('drop', { prop: h.prop, who: h.who });
  }

  /** Lets go of a dragged body at speed. A whipped limb takes the rest of the person along. */
  private fling(): void {
    const h = this.letGo();
    if (!h) return;
    this.attack = null;
    if (h.who) {
      _a.copy(h.body.vel).sub(detached(h) ? h.body.vel : h.who.doll.comVel).multiplyScalar(0.4).clampLength(0, 8 * this.force);
      if (_a.length() > 1.2) {
        for (const part of h.who.doll.mates(h.body.tag)) part.impulse(_b.copy(_a).multiplyScalar(part.mass));
        h.who.lastTouch = this.world.time;
      }
      this.bus.emit('throw', { prop: null, who: h.who, speed: h.body.vel.length(), charge: 0 });
    } else this.bus.emit('drop', { prop: h.prop, who: null });
    this.sound.rustle(0.3);
  }

  /** Throws whatever is held at the point under the crosshair. */
  private launch(charge: number): void {
    const h = this.letGo();
    if (!h) return;
    const p = this.player;
    const person = h.who && !detached(h) ? h.who : null;
    const from = h.mode === 'drag' && person ? person.doll.com : h.body.pos;
    const m = person ? 76 : h.who ? h.who.doll.pieceMass(h.body.tag) : h.body.mass;
    let speed: number;
    if (person) speed = lerp(5.4, 11.5, charge);
    else if (h.mode === 'drag' && !h.who) speed = Math.min(lerp(4.5, 11, charge), (lerp(260, 640, charge) / m) * 1.6);
    else speed = lerp(5.5, 18, charge) * Math.min(1, (3.4 / m) ** 0.42);
    speed *= this.force * (this.creative ? 1.1 : 1);

    // Aim for the crosshair, allowing for the drop over short and medium range.
    const g = -this.world.gravity.y;
    this.ignore.length = 0;
    this.ignore.push(h.body);
    const far = this.world.raycast(p.eyePos, p.forward, 30, Layer.QueryAim, _hit, this.ignore) ? _hit.distance : 30;
    _a.copy(p.eyePos).addScaledVector(p.forward, Math.max(1.6, far)).sub(from);
    const dx = Math.hypot(_a.x, _a.z);
    const dir = _b.copy(_a).normalize();
    const v2 = speed * speed;
    const disc = v2 * v2 - g * (g * dx * dx + 2 * _a.y * v2);
    if (dx > 0.3 && disc > 0) {
      const tan = (v2 - Math.sqrt(disc)) / (g * dx);
      const full = 1 - clamp01((far - 9) / 8);
      const flat = _a.y / dx;
      const use = lerp(flat, tan, full);
      const c = 1 / Math.sqrt(1 + use * use);
      dir.set((_a.x / dx) * c, use * c, (_a.z / dx) * c);
    } else dir.setY(dir.y + 0.12).normalize();

    const v = _c.copy(dir).multiplyScalar(speed).addScaledVector(p.vel, 0.6);
    if (person) {
      person.brain.fall();
      person.lastTouch = this.world.time;
      for (const part of person.doll.mates(h.body.tag)) part.impulse(_d.copy(v).sub(part.vel).multiplyScalar(part.mass * 0.92));
      person.chest.angularImpulse(_d.copy(p.right).multiplyScalar(-2.4 * (0.4 + charge)));
    } else if (h.who) {
      h.who.lastTouch = this.world.time;
      for (const part of h.who.doll.mates(h.body.tag)) part.setVelocity(v);
      h.body.angularImpulse(_d.copy(p.right).multiplyScalar(-0.05 * m * (0.4 + charge)));
    } else if (h.mode === 'drag') {
      _d.copy(h.local).applyQuaternion(h.body.quat).add(h.body.pos);
      h.body.impulse(_e.copy(v).sub(h.body.vel).multiplyScalar(m * 0.75));
      h.body.impulse(_e.copy(dir).multiplyScalar(speed * m * 0.25), _d);
    } else {
      h.body.setVelocity(v);
      // Weapons tumble end over end; everything else wobbles a little.
      if (h.mode === 'wield') h.body.setAngularVelocity(_d.copy(p.right).multiplyScalar(-lerp(7, 16, charge)));
      else h.body.setAngularVelocity(_d.set(rng.range(-1, 1), rng.range(-1, 1), rng.range(-1, 1)).multiplyScalar(lerp(1, 4.5, charge)));
    }
    if (h.prop) {
      h.prop.thrown = this.world.time;
      h.prop.heading.copy(v).normalize();
    }
    p.rig.kick(-0.35 - 0.5 * charge, 0.1, -0.3 * charge);
    this.sound.whoosh(0.35 + 0.65 * charge, clamp01(m / 25));
    this.bus.emit('throw', { prop: h.prop, who: h.who, speed, charge });
  }

  /** Drops everything at once, e.g. when the room is reset. */
  release(): void {
    if (this.hold) this.letGo();
    this.attack = null;
    this.kickTime = -1;
    this.settling.length = 0;
    this.sound.charging(0);
  }

  // ------------------------------------------------------------------- attacks

  private trigger(input: HandInput, kind: Attack['kind'], button: 'primary' | 'secondary' = 'primary'): void {
    const a = this.attack;
    if (input.mousePressed(button)) this.queued = 0.22;
    else if (this.queued <= 0 || (a && a.button !== button)) return;
    if (!input.mousePressed(button) && a?.button !== button) return;
    if (a) {
      // Chain into the next blow once this one is mostly over.
      if (a.button !== button || a.phase !== 'rest' || a.t < a.rest * 0.35) return;
    }
    if (this.hold && this.hold.age < 0.16) return;
    this.queued = 0;
    const chain = this.calm < 1.2;
    this.calm = 0;
    if (!chain) this.nextSide = 1;
    const side = this.nextSide;
    if (kind !== 'throw') this.nextSide = side === 1 ? -1 : 1;
    const T = this.hold?.weapon?.time ?? 0.4;
    const times = kind === 'punch' ? [0.06, 0.085, 0.2] : kind === 'throw' ? [0.07, 0.07, 0.2] : [0.3 * T, 0.27 * T, 0.46 * T];
    this.attack = {
      kind,
      phase: 'draw',
      t: 0,
      held: 0,
      charge: 0,
      side,
      smash: false,
      draw: times[0]!,
      strike: times[1]!,
      rest: times[2]!,
      released: false,
      landed: false,
      blocked: false,
      button,
    };
  }

  private runAttack(dt: number, input: HandInput): void {
    const a = this.attack;
    if (!a) return;
    a.t += dt;
    this.calm = 0;
    if (a.phase === 'draw') {
      if (!input.mouseDown(a.button)) a.released = true;
      if (!a.released) a.held += dt;
      a.charge = clamp01((a.held - 0.15) / (a.kind === 'throw' ? 0.65 : 0.55 + (this.hold?.weapon?.time ?? 0) * 0.5));
      if (a.kind === 'swing' && a.charge > 0.25) a.smash = true;
      if (!a.released || a.t < a.draw) return;
      a.phase = 'strike';
      a.t = 0;
      if (a.kind === 'throw') {
        a.landed = true;
        const h = this.hold;
        if (h) this.launch(a.charge);
        // `letGo` and `launch` leave the attack running so the arm follows through.
        this.attack = a;
        return;
      }
      const heavy = this.hold ? clamp01(this.hold.body.mass / 7) : 0.15;
      this.sound.whoosh(0.35 + 0.65 * a.charge + heavy * 0.2, heavy);
      this.player.rig.kick(a.smash ? 0.35 : 0.05, a.side * 0.22, a.side * -0.25);
      return;
    }
    if (a.phase === 'strike') {
      if (!a.landed && a.t >= a.strike * 0.55) this.connect(a);
      if (a.t >= a.strike) {
        a.phase = 'rest';
        a.t = 0;
        this.bus.emit('swing', { charge: a.charge, hit: a.landed });
      }
      return;
    }
    // Late contact still counts for a moment, so near misses on moving targets feel fair.
    if (!a.landed && a.kind !== 'throw' && a.t < 0.05) this.connect(a);
    if (a.t >= a.rest) this.attack = null;
  }

  private connect(a: Attack): void {
    const p = this.player;
    const w = this.hold?.weapon ?? null;
    const held = this.hold?.prop ?? null;
    const reach = w ? 1.12 + w.reach : 1.72;
    const radius = w ? (w.radius ?? 0.08) : 0.1;
    const momentum = 1 + 0.22 * clamp01(p.vel.dot(p.forward) / 6) + (p.grounded ? 0 : 0.12);
    const impulse = (w ? w.power * lerp(1, 1.9, a.charge) : lerp(72, 205, a.charge)) * momentum * this.force;
    this.ignore.length = 0;
    if (held) this.ignore.push(held.body);

    const seen = new Set<unknown>();
    let best = 0;
    let solid = false;
    const hit = (b: PhysBody, at: Vector3, n: Vector3, share: number): void => {
      const key = b.owner && b.owner.kind !== 'room' ? (characterOf(b) ?? b.owner) : 'room';
      if (seen.has(key)) return;
      seen.add(key);
      // Mostly along the view, turned by the sweep of the arm.
      _dir.copy(p.forward);
      if (a.smash) _dir.y -= 0.5;
      else _dir.addScaledVector(p.right, a.side * (w ? -0.55 : -0.12)).addScaledVector(p.up, w ? 0.06 : 0.1);
      _dir.normalize();
      const surface: Surface = held ? held.body.surface : 'flesh';
      const severity = this.combat.strike({ body: b, at: at.clone(), normal: n.clone(), dir: _dir.clone(), impulse: impulse * share, source: w ? 'melee' : 'punch', with: surface, byPlayer: true });
      const heavy = clamp01((impulse * share) / 330);
      if (characterOf(b)) {
        best = Math.max(best, 0.35 + severity * 0.6);
        if (this.settings.data.splatter > 0) {
          this.gore = clamp01(this.gore + severity * 0.16);
          if (held && severity > 0.35 && characterOf(b)!.look.temperament !== 'dummy') this.props.bloody(held, 0.16 + 0.2 * severity);
        }
      } else {
        best = Math.max(best, 0.18 + heavy * 0.7);
        if (!b.dynamic || b.mass > 40) solid = true;
      }
      if (held) this.wear(held, impulse * share, b, at);
    };

    // Exactly what the crosshair is on comes first, then whatever the arc sweeps through.
    if (this.world.raycast(p.eyePos, p.forward, reach, Layer.QueryAim, _hit, this.ignore)) hit(_hit.body, _hit.point, _hit.normal, 1);
    else {
      this.world.sphereCast(p.eyePos, p.forward, reach, radius, Layer.QueryAim, this.ignore, (b, at, n) => {
        hit(b, at, n, 1);
        return false;
      });
    }
    if (w && !a.smash) {
      for (const s of [0.3, -0.3]) {
        _sweep.copy(p.forward).addScaledVector(p.right, s).normalize();
        this.world.sphereCast(p.eyePos, _sweep, reach * 0.94, radius, Layer.QueryAim, this.ignore, (b, at, n) => {
          if (b.dynamic) hit(b, at, n, 0.6);
          return false;
        });
      }
    }
    if (!seen.size) return;
    a.landed = true;
    a.blocked = solid;
    const k = clamp01(best);
    this.clock.hitStop(0.02 + 0.075 * k);
    p.rig.addTrauma(0.14 + 0.36 * k);
    p.rig.kick(solid ? 0.5 * k : -0.55 * k, a.side * -0.35 * k, a.side * 0.5 * k);
    if (best > 1.1) p.rig.punchFov(-16);
  }

  /** Weapons suffer too: each solid hit takes a little out of them. */
  private wear(p: Prop, impulse: number, target: PhysBody, at: Vector3): void {
    const tough = p.def?.tough;
    if (tough === undefined || p.removed) return;
    const soft = characterOf(target) ? 0.35 : target.surface === 'cardboard' || target.surface === 'rubber' ? 0.1 : 1;
    const f = (impulse * soft) / tough;
    if (f < 0.04) return;
    p.health -= f * 0.5;
    if (p.health > 0) return;
    const push = this.player.forward.clone();
    this.letGo();
    this.props.shatter(p, at.clone(), push, 1.4);
  }

  private runKick(dt: number): void {
    if (this.kickTime < 0) return;
    this.kickTime += dt;
    this.calm = 0;
    const t = this.kickTime;
    if (!this.kicked && t > 0.13 && t < 0.24) {
      const p = this.player;
      this.ignore.length = 0;
      if (this.hold) this.ignore.push(this.hold.body);
      _a.copy(p.eyePos).addScaledVector(Y, -0.42);
      _b.copy(p.forward).setY(p.forward.y * 0.8 + 0.02).normalize();
      this.world.sphereCast(_a, _b, 1.6, 0.17, Layer.QueryAim, this.ignore, (b, at, n) => {
        // The floor just ahead is not what anyone means to kick.
        if (!b.dynamic && n.y > 0.7) return;
        this.kicked = true;
        const dir = _b.clone().setY(_b.y + 0.24).normalize();
        const heavy = b.dynamic ? clamp01(b.mass / 40) : 1;
        const severity = this.combat.strike({ body: b, at, normal: n, dir, impulse: 165 * this.force * (1 + 0.3 * clamp01(p.speed / 6)), source: 'player', with: 'rubber', byPlayer: true });
        this.clock.hitStop(0.03 + 0.05 * clamp01(severity));
        p.rig.addTrauma(0.24);
        p.rig.kick(0.4, 0, 0.15);
        if (!b.dynamic || heavy > 0.9) p.shove(_a.copy(p.forward).setY(0).multiplyScalar(-1.4));
        return false;
      });
    }
    if (t > 0.46) this.kickTime = -1;
  }

  // ------------------------------------------------------------------- physics

  private rotate(input: HandInput, dt: number): void {
    const h = this.hold!;
    input.takeLook(_look, dt);
    const k = 0.0075 * this.settings.data.sensitivity;
    // Around the view axes, so dragging right always turns it right.
    h.rel.premultiply(_q.setFromAxisAngle(Y, _look.x * k)).premultiply(_q.setFromAxisAngle(X, _look.y * k));
    h.rel.normalize();
  }

  private snapFrames(): void {
    for (const f of [this.f0, this.f1]) this.capture(f, this.player.eyeStep);
  }
  private capture(f: Frame, eye: Vector3): void {
    f.pos.copy(eye);
    f.yaw = this.player.yaw;
    f.pitch = this.pitchFor(this.player.pitch);
  }
  /** Carried things stay in front of the chest when the player looks at their feet. */
  private pitchFor(pitch: number): number {
    return clamp(pitch, -0.82, 1.2);
  }

  /** Fixed step, after the player has moved and before the world is solved. */
  step(dt: number): void {
    for (let i = this.settling.length - 1; i >= 0; i--) {
      const s = this.settling[i]!;
      s.t += dt;
      const b = s.body;
      const gone = b.removed || this.hold?.body === b;
      if (!gone) {
        const p = propOf(b);
        const r = Math.min(0.7, p?.model.radius ?? 0.3) * 0.7 + 0.28;
        const clear = Math.hypot(b.pos.x - this.player.pos.x, b.pos.z - this.player.pos.z) > r || b.pos.y > this.player.pos.y + 2;
        if (!clear && s.t < 3) continue;
        b.setLayer(Layer.Prop);
      }
      this.settling.splice(i, 1);
    }

    const h = this.hold;
    this.f0.pos.copy(this.f1.pos);
    this.f0.yaw = this.f1.yaw;
    this.f0.pitch = this.f1.pitch;
    this.capture(this.f1, this.player.eyeStep);
    if (!h || h.body.removed) return;
    h.age += dt;
    if (h.prop) h.prop.lastTouch = this.world.time;
    if (h.who) {
      h.who.lastTouch = this.world.time;
      // It may come off in your hand.
      if (h.who.brain.held && detached(h)) h.who.brain.held = false;
    }
    const p = this.player;
    const b = h.body;

    if (h.mode === 'wield') {
      // Ghosts along with the hand, so it is in the right place at the right speed when let go.
      _a.copy(this.wieldPos).addScaledVector(p.vel, dt).sub(b.pos).divideScalar(dt).clampLength(0, 26);
      b.setVelocity(_a);
      rotationError(_a, b.quat, this.wieldQuat);
      b.setAngularVelocity(_a.divideScalar(dt).clampLength(0, 24));
      return;
    }

    const t = h.tether!;
    if (h.mode === 'carry') {
      _q.setFromEuler(_euler.set(this.f1.pitch, this.f1.yaw, 0, 'YXZ'));
      const pull = this.attack?.kind === 'throw' && this.attack.phase === 'draw' ? 0.2 * smooth(this.attack.charge * 1.5) : 0;
      _a.set(h.offX, h.offY + pull * 0.25, -(h.dist - pull)).applyQuaternion(_q).add(this.f1.pos);
      // Lead the spring by its own lag, so walking does not leave the object behind.
      const lead = (2 * 0.95) / 23;
      _a.addScaledVector(p.vel, lead);
      _a.y += 12.5 / (23 * 23);
      _a.lerpVectors(h.from, _a.clone(), smooth(h.age / 0.26));
      _a.y = Math.max(_a.y, this.player.pos.y + 0.12);
      _q2.setFromAxisAngle(Y, this.f1.yaw).multiply(h.rel);
      t.setTarget(_a, _q2);
      b.wake();
      const off = _b.copy(_a).sub(b.pos).length();
      h.stuck = off > 1 ? h.stuck + dt : 0;
      if (h.stuck > 0.4) this.slip();
      return;
    }

    // Dragging: the grabbed point is pulled to arm's length along the line of sight.
    const near = h.who || (h.prop && h.prop.body.mass < CARRY_MAX) ? 1.05 : 1.5;
    if (h.age < 0.5 && h.dist > near) h.dist = damp(h.dist, near, 7, dt);
    _a.copy(p.eyeStep).addScaledVector(p.forward, h.dist);
    _a.addScaledVector(p.vel, 0.08);
    _a.y = Math.max(_a.y, 0.08);
    _a.lerpVectors(h.from, _a.clone(), smooth(h.age / 0.2));
    t.setTarget(_a);
    b.wake();
    _b.copy(h.local).applyQuaternion(b.quat).add(b.pos);
    const off = _b.distanceTo(_a);
    h.stuck = off > 1.5 ? h.stuck + dt : 0;
    if (h.stuck > 0.6 || _b.distanceTo(p.eyeStep) > 4) this.slip();
  }

  private slip(): void {
    const h = this.letGo();
    if (!h) return;
    this.sound.rustle(0.4);
    this.bus.emit('drop', { prop: h.prop, who: h.who });
  }

  /** Moves a carried object by however much the camera has turned since the last physics step. */
  private lockToView(pos: Vector3, quat: Quaternion): void {
    const p = this.player;
    const a = this.alpha;
    const f0 = this.f0;
    const f1 = this.f1;
    _p.lerpVectors(f0.pos, f1.pos, a);
    const yaw = lerp(f0.yaw, f1.yaw, a);
    _qa.setFromEuler(_euler.set(lerp(f0.pitch, f1.pitch, a), yaw, 0, 'YXZ')).invert();
    _qb.setFromEuler(_euler.set(this.pitchFor(p.pitch), p.yaw, 0, 'YXZ'));
    pos.sub(_p).applyQuaternion(_qa).applyQuaternion(_qb).add(p.eyePos);
    quat.premultiply(_qa.setFromAxisAngle(Y, p.yaw - yaw));
  }
  private alpha = 1;
  /** Interpolation factor for this frame, needed before props are drawn. */
  setAlpha(a: number): void {
    this.alpha = a;
  }

  // ------------------------------------------------------------------- readout

  /** Name of what the crosshair is on, and what can be done about it. */
  describe(): { title: string; note: string; prompts: Prompt[] } {
    const out = { title: '', note: '', prompts: [] as Prompt[] };
    const h = this.hold;
    const add = (key: Prompt['key'], text: string): void => void out.prompts.push({ key, text });
    if (h) {
      if (h.mode === 'wield') {
        add('primary', 'Swing, hold for more');
        add('secondary', 'Throw');
        add('interact', 'Put down');
      } else if (h.mode === 'carry') {
        if (h.prop?.def?.use === 'spray') {
          add('primary', 'Spray');
          add('secondary', 'Throw');
        } else {
          add('primary', 'Throw, hold for more');
          add('secondary', 'Turn');
        }
        add('interact', 'Put down');
      } else {
        add('primary', !h.who ? 'Shove, hold for more' : detached(h) ? 'Throw, hold for more' : `Hurl ${h.who.name}`);
        add(h.sticky ? 'interact' : 'secondary', 'Let go');
      }
      return out;
    }
    const f = this.focus;
    if (f.kind === 'switch') {
      out.title = f.button!.label;
      add('interact', f.button!.verb);
      return out;
    }
    if (f.kind === 'person') {
      const who = f.who!;
      out.title = who.name;
      out.note = who.dead && !who.injuries.dry ? 'Position eliminated' : who.look.role;
      if (!who.doll.attached[f.body!.tag]) {
        out.title = `${who.name}'s ${LIMBS[who.doll.piece[f.body!.tag]!]}`;
        out.note = 'Severance package';
      }
      if (this.gadget) return out;
      if (!this.noGrab && !this.noPeople) add('secondary', f.body!.tag === Bone.Head ? 'Grab head' : 'Grab');
      if (who.brain.state !== 'stand') add('reset', who.dead || !who.doll.whole ? 'Bring back' : 'Help up');
      return out;
    }
    const p = f.prop;
    if (!p) return out;
    out.title = p.label;
    if (p.def) out.note = p.def.note;
    if (this.fixed(p)) return out;
    if (this.noGrab) return out;
    if (p.def?.use === 'radio') add('interact', 'Switch on or off');
    else if (p.def?.use === 'print') add('interact', 'Print something');
    else if (p.def?.use === 'vend') add('interact', 'Buy a drink');
    else if (this.tooHeavy(p)) add('interact', 'Drag');
    else add('interact', 'Pick up');
    if (!this.gadget) add('secondary', 'Grab');
    return out;
  }
}

const X = new Vector3(1, 0, 0);
const AXES = [new Vector3(1, 0, 0), new Vector3(0, 1, 0), new Vector3(0, 0, 1), new Vector3(-1, 0, 0), new Vector3(0, -1, 0), new Vector3(0, 0, -1)];
const _hit = makeHit();
const _a = new Vector3();
const _b = new Vector3();
const _c = new Vector3();
const _d = new Vector3();
const _e = new Vector3();
const _p = new Vector3();
const _dir = new Vector3();
const _sweep = new Vector3();
const _q = new Quaternion();
const _q2 = new Quaternion();
const _qa = new Quaternion();
const _qb = new Quaternion();
const _euler = new Euler();
const _look = { x: 0, y: 0 };
