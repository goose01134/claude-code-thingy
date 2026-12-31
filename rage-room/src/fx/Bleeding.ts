import { Vector3 } from 'three';
import type { Sound } from '../audio/Sound.ts';
import type { Character, News } from '../character/Character.ts';
import { goreRules, NECK, type Wound, WoundKind } from '../character/Injury.ts';
import type { Bus } from '../core/Bus.ts';
import type { Clock } from '../core/Clock.ts';
import { clamp, clamp01, rng } from '../core/mathx.ts';
import { Layer, makeHit, type PhysicsWorld } from '../physics/PhysicsWorld.ts';
import { Bone, BONE_COUNT } from '../ragdoll/BodyPlan.ts';
import type { Effects } from './Effects.ts';

interface Trail {
  /** Where each bone last left a smear. */
  at: Float32Array;
  /** Seconds until the next look for a place to pool. */
  look: number;
  beat: number;
  shoes: number;
}

/**
 * What injuries do to the room: spurts, drips, pools, drag marks and red shoe prints.
 * Characters say what happened to them; this decides what it looks and sounds like.
 */
export class Bleeding {
  private readonly world: PhysicsWorld;
  private readonly fx: Effects;
  private readonly sound: Sound;
  private readonly bus: Bus;
  private readonly clock: Clock;
  private readonly people: readonly Character[];
  private readonly shake: (at: Vector3, amount: number) => void;
  private readonly trails = new WeakMap<Character, Trail>();
  private readonly pools: { at: Vector3; r: number; age: number }[] = [];
  private soles = 0;

  constructor(o: { world: PhysicsWorld; fx: Effects; sound: Sound; bus: Bus; clock: Clock; people: readonly Character[]; shake(at: Vector3, amount: number): void }) {
    this.world = o.world;
    this.fx = o.fx;
    this.sound = o.sound;
    this.bus = o.bus;
    this.clock = o.clock;
    this.people = o.people;
    this.shake = (at, amount) => o.shake(at, amount);
    o.bus.on('reset', (e) => {
      if (e.room) this.clear();
    });
  }

  clear(): void {
    this.pools.length = 0;
    this.soles = 0;
  }

  private trail(c: Character): Trail {
    let t = this.trails.get(c);
    if (!t) this.trails.set(c, (t = { at: new Float32Array(BONE_COUNT * 3), look: 0.4, beat: rng.next(), shoes: 0 }));
    return t;
  }

  step(dt: number): void {
    for (let i = this.pools.length - 1; i >= 0; i--) if ((this.pools[i]!.age += dt) > 60) this.pools.splice(i, 1);
    for (const c of this.people) {
      for (const n of c.news) this.report(c, n);
      c.news.length = 0;
      if (goreRules.level !== 'off' && !c.injuries.dry && c.injuries.wounds.length) this.bleed(c, dt);
    }
  }

  // --------------------------------------------------------------------- events

  private report(c: Character, n: News): void {
    const { fx, sound } = this;
    const byPlayer = this.world.time - c.lastTouch < 6;
    const dry = c.injuries.dry;
    if (n.type === 'sever') {
      if (dry) {
        fx.burst('foam', n.at, n.out, 1.6, 0.06);
        fx.burst('plastic', n.at, n.out, 0.7, 0.05);
        sound.gore('snap', n.at, 0.9);
      } else {
        const big = n.joint === NECK || n.joint === 9 || n.joint === 12 ? 1.3 : 0.9;
        fx.splatter(n.at, n.out, 1.5 * big);
        fx.gibs(n.at, n.out, 9 * big, 0.024, 3, 0.2);
        fx.mist(n.at, n.out, 0.9 * big);
        sound.gore('sever', n.at, big);
      }
      this.clock.hitStop(0.07);
      this.shake(n.at, 0.45);
      this.bus.emit('sever', { who: c, joint: n.joint, at: n.at.clone(), byPlayer });
    } else if (n.type === 'burst') {
      if (dry) {
        fx.burst('foam', n.at, n.dir, 3, 0.1);
        fx.burst('plastic', n.at, n.dir, 1.6, 0.1);
        sound.gore('snap', n.at, 1);
      } else {
        for (let i = 0; i < 4; i++) fx.splatter(n.at, _v.set(rng.range(-1, 1), rng.range(-0.1, 1), rng.range(-1, 1)).addScaledVector(n.dir, 1.4).normalize(), 1.3);
        fx.gibs(n.at, n.dir, 30, 0.032, 4.6, 0.32);
        fx.mist(n.at, n.dir, 2);
        fx.teeth(n.at, n.dir, 7);
        sound.gore('burst', n.at, 1);
      }
      this.clock.hitStop(0.09);
      this.shake(n.at, 0.6);
      this.bus.emit('sever', { who: c, joint: n.bone - 1, at: n.at.clone(), byPlayer });
    } else if (n.type === 'fracture') {
      sound.gore('snap', n.at, 0.8);
      if (dry) fx.burst('plastic', n.at, _up, 0.4, 0.04);
    } else if (n.type === 'teeth') fx.teeth(n.at, n.dir, n.count);
    else this.bus.emit('death', { who: c, at: n.at.clone(), byPlayer });
  }

  // ------------------------------------------------------------------- bleeding

  private bleed(c: Character, dt: number): void {
    const { doll, injuries } = c;
    const t = this.trail(c);
    // A frightened heart goes faster, and a dead one coasts for a moment.
    t.beat += dt * (injuries.dead ? 1.15 : 1.5 + 0.9 * c.brain.fear);
    if (t.beat > 1) t.beat -= 1;
    t.look -= dt;
    const look = t.look <= 0;
    if (look) t.look = 0.35;

    for (const w of injuries.wounds) {
      if (w.flow < 0.05 || w.depth <= 0) continue;
      const part = doll.part(w.bone);
      if (w.kind === WoundKind.Stump) this.stump(c, w, t, dt, look);
      else {
        doll.fromBind(w.bone, w.at, _at);
        if (part.isAwake() || w.age < 1) this.drip(w, _at, part.vel, dt, 1);
        if (look) this.puddle(_at, part.vel, 0.16 + 0.62 * w.depth * Math.sqrt(w.flow), 7);
      }
    }
    if (c.brain.state !== 'stand') this.drag(c, t);
  }

  private stump(c: Character, w: Wound, t: Trail, dt: number, look: boolean): void {
    const { doll, injuries } = c;
    const joint = doll.plan.joints.findIndex((j) => j.parent === w.bone && j.pos.distanceToSquared(w.at) < 1e-6);
    if (joint < 0) return;
    const body = doll.part(w.bone);
    doll.fromBind(w.bone, w.at, _at);
    _dir.copy(w.into).applyQuaternion(body.quat);
    if (doll.attached[w.bone]) {
      const pulse = Math.exp(-(((t.beat - 0.18) / 0.13) ** 2));
      const pressure = w.flow * clamp01(0.25 + injuries.blood) * (joint === NECK ? 1.25 : 1);
      if (pulse > 0.25 && pressure > 0.12) this.fx.spurt(_at, _dir, pulse * pressure, body.vel);
      if (pulse > 0.9 && rng.chance(dt * 14)) this.sound.gore('spurt', _at, 0.3 + 0.7 * pressure);
      this.drip(w, _at, body.vel, dt, 2.2);
      if (look) this.puddle(_at, body.vel, 0.35 + 0.95 * Math.sqrt(w.flow), 11);
    }
    // The other half has nothing pushing, so it only empties.
    const loose = joint + 1;
    if (doll.gone[loose]) return;
    const limb = doll.part(loose);
    doll.fromBind(loose, w.at, _at);
    if (w.age < 14 && rng.chance(dt * 9 * w.flow)) this.fx.drip(_at, limb.vel);
    if (look && w.age < 20) this.puddle(_at, limb.vel, 0.3 + 0.25 * w.flow, 6);
  }

  private drip(w: Wound, at: Vector3, carry: Vector3, dt: number, rate: number): void {
    w.dripIn -= dt * rate * (0.4 + 3.4 * w.flow);
    if (w.dripIn > 0) return;
    w.dripIn = rng.range(0.25, 0.8);
    this.fx.drip(at, carry);
  }

  /** Starts a pool under anything that bleeds and stays put close to the floor. */
  private puddle(at: Vector3, vel: Vector3, size: number, seconds: number): void {
    if (vel.lengthSq() > 0.12 || size < 0.2) return;
    if (!this.world.raycast(_v.copy(at).setY(at.y + 0.06), _down, 0.55, Layer.QuerySolid, _hit) || _hit.body.dynamic || _hit.normal.y < 0.8) return;
    for (const p of this.pools) if (Math.hypot(p.at.x - _hit.point.x, p.at.z - _hit.point.z) < p.r + size * 0.2 && Math.abs(p.at.y - _hit.point.y) < 0.1) return;
    if (this.pools.length > 40) this.pools.shift();
    this.pools.push({ at: _hit.point.clone(), r: size * 0.3, age: 0 });
    this.fx.pool(_hit.point, _hit.normal, size, seconds);
  }

  /** Bloody parts sliding along the floor leave it behind. */
  private drag(c: Character, t: Trail): void {
    const { doll, injuries } = c;
    _wet.fill(0);
    for (const w of injuries.wounds) {
      const k = clamp01(w.soak * 11) * clamp01(1.4 - w.age / 40);
      _wet[w.bone] = Math.max(_wet[w.bone]!, k);
      if (w.kind === WoundKind.Stump) for (let i = 1; i < BONE_COUNT; i++) if (doll.cut[i - 1] && doll.plan.joints[i - 1]!.pos.distanceToSquared(w.at) < 1e-6) _wet[i] = Math.max(_wet[i]!, k);
    }
    for (let i = 0; i < BONE_COUNT; i++) {
      if (_wet[i]! < 0.15 || doll.gone[i]) continue;
      const p = doll.part(i);
      const speed = Math.hypot(p.vel.x, p.vel.z);
      if (speed < 0.3 || Math.abs(p.vel.y) > 1.6) continue;
      const o = i * 3;
      const moved = Math.hypot(p.pos.x - t.at[o]!, p.pos.z - t.at[o + 2]!);
      if (moved < 0.085) continue;
      t.at[o] = p.pos.x;
      t.at[o + 1] = p.pos.y;
      t.at[o + 2] = p.pos.z;
      if (moved > 0.6) continue;
      const thick = i <= Bone.Head ? 0.19 : 0.13;
      if (!this.world.raycast(p.pos, _down, thick, Layer.QuerySolid, _hit) || _hit.body.dynamic) continue;
      this.fx.smear(_hit.point, _hit.normal, _v.set(p.vel.x, 0, p.vel.z), i <= Bone.Head ? 0.24 : 0.13, clamp(_wet[i]! * 0.9, 0, 1));
    }
  }

  // ----------------------------------------------------------------- shoe prints

  /** Somebody put a foot down. The player passes `null`. */
  tread(who: Character | null, at: Vector3, yaw: number, left: boolean): void {
    if (goreRules.level === 'off') return;
    const under = this.fx.marks.underfoot(at);
    let wet = who ? this.trail(who).shoes : this.soles;
    if (under > 0.1) {
      wet = Math.max(wet, under);
      this.sound.gore('step', at, under);
    } else if (wet > 0.06) this.fx.print(at, yaw, left, wet);
    wet *= under > 0.1 ? 1 : 0.8;
    if (who) this.trail(who).shoes = wet;
    else this.soles = wet;
  }
}

const _wet = new Float32Array(BONE_COUNT);
const _hit = makeHit();
const _v = new Vector3();
const _at = new Vector3();
const _dir = new Vector3();
const _up = new Vector3(0, 1, 0);
const _down = new Vector3(0, -1, 0);
