import { Vector3 } from 'three';
import type { Sound } from '../audio/Sound.ts';
import { Character, characterOf } from '../character/Character.ts';
import type { Bus } from '../core/Bus.ts';
import type { Clock } from '../core/Clock.ts';
import { clamp, clamp01 } from '../core/mathx.ts';
import type { Settings } from '../core/Settings.ts';
import type { Effects } from '../fx/Effects.ts';
import type { PhysBody } from '../physics/PhysBody.ts';
import type { Contact, PhysicsWorld } from '../physics/PhysicsWorld.ts';
import { SURFACES, type Surface } from '../physics/surfaces.ts';
import { goreRules } from '../character/Injury.ts';
import { Bone } from '../ragdoll/BodyPlan.ts';
import type { HitSource } from '../ragdoll/Brain.ts';
import type { Lamp } from '../world/Lamps.ts';
import { type Prop, propOf, type PropSystem } from '../world/Props.ts';
import type { Player } from './Player.ts';

export interface Blow {
  body: PhysBody;
  at: Vector3;
  normal: Vector3;
  dir: Vector3;
  /** Newton-seconds. */
  impulse: number;
  source: HitSource;
  /** What is doing the hitting. */
  with: Surface;
  byPlayer: boolean;
}

/** How long after touching something the player still gets the credit. */
const CREDIT = 5;
/** Seconds a throw stays dangerous. */
const THROWN = 2.5;

/**
 * Turns blows, crashes and explosions into momentum, injuries, breakage, sound and
 * effects. Both the player's attacks and ordinary physics contacts end up here.
 */
export class Combat {
  private readonly world: PhysicsWorld;
  private readonly props: PropSystem;
  private readonly fx: Effects;
  private readonly sound: Sound;
  private readonly bus: Bus;
  private readonly clock: Clock;
  private readonly settings: Settings;
  private readonly player: Player;
  private readonly people: readonly Character[];
  /** Body the player is swinging: its own contacts must not hurt anyone twice. */
  swinging: PhysBody | null = null;
  private scuff = 0;

  constructor(o: {
    world: PhysicsWorld;
    props: PropSystem;
    fx: Effects;
    sound: Sound;
    bus: Bus;
    clock: Clock;
    settings: Settings;
    player: Player;
    people: readonly Character[];
  }) {
    this.world = o.world;
    this.props = o.props;
    this.fx = o.fx;
    this.sound = o.sound;
    this.bus = o.bus;
    this.clock = o.clock;
    this.settings = o.settings;
    this.player = o.player;
    this.people = o.people;
  }

  private credited(b: PhysBody): boolean {
    const p = propOf(b);
    const t = p ? p.lastTouch : (characterOf(b)?.lastTouch ?? -99);
    return this.world.time - t < CREDIT;
  }

  // -------------------------------------------------------------------- strikes

  /** A deliberate blow. Returns how badly it hurt, or 0 for objects. */
  strike(b: Blow): number {
    const hard = SURFACES[b.with].hardness;
    const who = characterOf(b.body);
    if (who) {
      if (b.byPlayer) who.lastTouch = this.world.time;
      const severity = who.takeHit({ bone: b.body.tag, point: b.at, dir: b.dir, impulse: b.impulse, source: b.source, hardness: hard, with: b.with }, true);
      this.bleed(who, b.body.tag, b.at, b.dir, severity, hard);
      this.sound.blow(b.at, severity, b.with);
      who.flash(Math.min(0.55, 0.12 + severity * 0.4));
      this.bus.emit('hit', { who, bone: b.body.tag, severity, source: b.source, impulse: b.impulse, at: b.at.clone(), byPlayer: b.byPlayer });
      return severity;
    }
    const power = clamp01(b.impulse / 260);
    const prop = propOf(b.body);
    if (prop) {
      if (b.byPlayer) prop.lastTouch = this.world.time;
      const wasFrozen = prop.frozen && !prop.hung;
      const j = Math.min(b.impulse, b.body.mass * 13);
      const point = b.at.clone();
      this.props.strike(prop, point, b.dir, b.impulse * (0.55 + 0.45 * hard));
      if (!wasFrozen) b.body.impulse(_v.copy(b.dir).multiplyScalar(j), point);
      this.fx.impact(b.body.surface, point, b.normal, power);
      this.sound.impact(b.body.surface, point, 0.25 + power * 0.75, b.body.mass, b.with, prop.def?.sound);
      return 0;
    }
    this.fx.impact(b.body.surface, b.at, b.normal, power);
    this.sound.impact(b.body.surface, b.at, 0.3 + power * 0.7, 200, b.with);
    if (b.body.owner?.kind === 'balloon') {
      (b.body.owner as unknown as { struck(): void }).struck();
    } else if (b.body.owner?.kind === 'lamp') {
      b.body.impulse(_v.copy(b.dir).multiplyScalar(Math.min(b.impulse, 170)), b.at);
      this.lampHit(b.body.owner as Lamp, b.impulse, b.byPlayer);
    } else if (b.source === 'melee' && power > 0.4) this.fx.scar(b.at, b.normal, 0.05 + power * 0.08);
    return 0;
  }

  /** Blood, in proportion. The crash dummy leaks stuffing instead. */
  private bleed(who: Character, bone: number, at: Vector3, dir: Vector3, severity: number, hard: number): void {
    if (severity < 0.05) return;
    const p = clamp(severity, 0.1, 1.6);
    const real = goreRules.level !== 'off';
    if (who.look.temperament === 'dummy') this.fx.burst('foam', at, dir, 0.5 * p, 0.05);
    else {
      // Fists bruise before they cut; steel does not bother with the bruise.
      const cuts = !real ? 1 : hard < 0.35 ? clamp01(severity * 0.85) * (bone === Bone.Head ? 1 : 0.35) : 1.1;
      if (p * cuts > 0.08) this.fx.splatter(at, dir, p * cuts * (bone === Bone.Head ? 1.25 : 0.85));
      if (real && hard >= 0.35 && severity > 0.95) {
        this.fx.gibs(at, _v.copy(dir).multiplyScalar(0.5).setY(0.4), Math.round(severity * 2.6), 0.011 + 0.004 * Math.min(severity, 3), 1.9, bone >= Bone.Head ? 0.3 : 0.1);
        this.fx.mist(at, dir, 0.3 * Math.min(2, severity));
      }
      if (real) this.sound.wound(at, severity, hard);
    }
    this.fx.hitFlash(at, clamp01(0.35 + p * 0.5));
  }

  /** Pushes something that is neither a prop nor a person, such as a hanging lamp. */
  nudge(b: PhysBody, dir: Vector3, impulse: number): void {
    if (b.owner?.kind === 'lamp') this.lampHit(b.owner as Lamp, impulse, true);
  }

  private lampHit(l: Lamp, impulse: number, byPlayer: boolean): void {
    if (!l.hit(impulse)) return;
    this.fx.burst('glass', l.body.pos, _down, 0.8, 0.15);
    this.fx.burst('sparks', l.body.pos, _down, 1, 0.12);
    this.sound.impact('glass', l.body.pos, 0.9, 1, 'metal');
    this.sound.zap(l.body.pos, 0.8);
    this.bus.emit('lamp', { at: l.body.pos.clone(), byPlayer });
  }

  // ------------------------------------------------------------------- contacts

  /** Reads every contact of the last physics step. */
  contacts(dt: number): void {
    this.scuff = Math.max(0, this.scuff - dt);
    const w = this.world;
    for (let i = 0; i < w.contactCount; i++) {
      const c = w.contacts[i]!;
      if (c.a.removed || c.b.removed) continue;
      this.props.onContact(c);
      const pa = propOf(c.a);
      const pb = propOf(c.b);
      // Pass the blame along: whatever a thrown thing knocks over is on the player too.
      if (pa && pb && c.speed > 1) {
        const t = Math.max(pa.lastTouch, pb.lastTouch);
        pa.lastTouch = pb.lastTouch = t;
      }
      const ka = c.a.owner?.kind;
      const kb = c.b.owner?.kind;
      if (ka === 'lamp') this.lampHit(c.a.owner as Lamp, c.impulse, this.credited(c.b));
      else if (kb === 'lamp') this.lampHit(c.b.owner as Lamp, c.impulse, this.credited(c.a));
      const wa = characterOf(c.a);
      const wb = characterOf(c.b);
      if (wa && wb === wa) continue;
      if (wa) this.crash(wa, c, c.a, c.b, 1);
      if (wb) this.crash(wb, c, c.b, c.a, -1);
      if (!wa && !wb) this.clatter(c, pa, pb);
    }
  }

  /** Somebody hit something, or something hit somebody. */
  private crash(who: Character, c: Contact, part: PhysBody, other: PhysBody, sign: number): void {
    if (other === this.swinging || other.owner?.kind === 'player') return;
    const bone = part.tag;
    let speed = c.speed;
    if (speed < 1.1) return;
    const other2 = characterOf(other);
    const prop = propOf(other);
    // Something the player threw, on its first meeting with a person.
    const thrown = prop !== null && this.world.time - prop.thrown < THROWN && Math.hypot(speed, c.slide) > 4;
    // A quarter of a tonne does not do glancing blows.
    if (thrown || (prop && other.mass > 120)) speed = Math.hypot(speed, c.slide * 0.5);
    const p = clamp01(speed / 9);
    this.sound.body(c.point, p, other.surface);
    if (speed < 2.3) return;
    if (who.tender[bone]! > 0) return;

    // Into the body, away from the obstacle.
    _dir.copy(c.normal).multiplyScalar(-sign);
    const linked = Math.min(part.mass * 4, 34);
    let j: number;
    if (!other.dynamic || prop?.frozen) j = Math.min(part.mass * 2.1, 22) * Math.max(0, speed - 1.6);
    else {
      const m = other2 ? 26 : other.mass;
      j = ((m * linked) / (m + linked)) * speed * 1.25;
    }
    const hardness = SURFACES[other.surface].hardness;
    if (thrown) {
      // By momentum, on a curve: a mug makes people blink, a bowling ball sits
      // them down, a desk ends the meeting. Honest physics alone is far too polite.
      const blow = (bone === Bone.Head ? 32 : 27) * (other.mass * speed) ** 0.45;
      prop.thrown = -99;
      if (blow > j) {
        _dir.multiplyScalar(0.35).addScaledVector(prop.heading, 0.65).normalize();
        who.doll.strike(bone, _dir, (blow - j) * 0.8, c.point);
        j = blow;
      }
      who.flash(Math.min(0.55, j / 340));
    }
    const byPlayer = this.credited(other) || this.world.time - who.lastTouch < CREDIT;
    if (prop && this.credited(other)) who.lastTouch = this.world.time;
    if (other2 && this.world.time - other2.lastTouch < CREDIT) who.lastTouch = this.world.time;
    const severity = who.takeHit({ bone, point: c.point.clone(), dir: _dir.clone(), impulse: j, source: other.dynamic ? 'prop' : 'fall', hardness, with: other.surface }, false);
    if (severity < 0.03) return;
    who.tender[bone] = 0.16;
    if (severity > 0.13) {
      this.bleed(who, bone, c.point, _dir, severity * 0.8, hardness);
      // Skin has to be broken before anything rubs off on the furniture.
      const wet = goreRules.level === 'off' ? severity > 0.2 : severity > 0.6 || who.injuries.openAt(bone);
      if (wet && who.look.temperament !== 'dummy') {
        if (prop && goreRules.level !== 'off') this.props.bloody(prop, 0.08 + 0.2 * Math.min(severity, 2));
        this.fx.mark(c.point, _v.copy(_dir), 0.05 + Math.min(0.17, severity * 0.12), other);
      }
      this.sound.blow(c.point, severity * 0.7, other.surface);
      if (severity > 0.5) this.player.rig.addTrauma(0.22 * clamp01(1.4 - this.player.eyePos.distanceTo(c.point) / 9));
    }
    if (!other.dynamic && speed > 3) this.fx.impact(other.surface, c.point, _dir, p * 0.7);
    this.bus.emit('hit', { who, bone, severity, source: other.dynamic ? 'prop' : 'fall', impulse: j, at: c.point.clone(), byPlayer });
  }

  /** Objects bumping into each other: sound, dust and sparks. */
  private clatter(c: Contact, pa: Prop | null, pb: Prop | null): void {
    const s = c.speed;
    if (s < 0.7) return;
    const light = pa && pb ? Math.min(c.a.mass, c.b.mass) : (pa ?? pb)?.body.mass ?? 1;
    const energy = 0.5 * light * s * s;
    const power = clamp01(Math.sqrt(energy) / 26);
    if (power < 0.012) return;
    const first = pa ? c.a : c.b;
    const second = pa ? c.b : c.a;
    this.sound.impact(first.surface, c.point, power, light, second.surface, (pa ?? pb)?.def?.sound);
    if (pb && pa) this.sound.impact(second.surface, c.point, power * 0.7, c.b.mass, first.surface, pb.def?.sound);
    if (s > 3.2 && power > 0.1) {
      _dir.copy(c.normal);
      this.fx.impact(second.surface, c.point, _dir, power * 0.6);
    }
    if (c.slide > 3.5 && first.surface === 'metal' && !second.dynamic && this.scuff <= 0) {
      this.scuff = 0.05;
      this.fx.sparks(c.point, _v.copy(first.vel).setY(Math.abs(first.vel.y) + 1), 5, 0.6);
    }
  }

  // ----------------------------------------------------------------- explosions

  explode(at: Vector3, power: number, radius: number, kind: 'fire' | 'foam' | 'air', byPlayer: boolean): void {
    const k = this.settings.data.force;
    const hitBy = new Map<Character, number>();
    // People are thrown as a whole, however much of them was close enough to matter.
    for (const c of this.people) {
      let near = radius;
      for (const p of c.doll.parts) near = Math.min(near, p.pos.distanceTo(at));
      if (near >= radius) continue;
      const fall = (1 - near / radius) ** 1.4;
      hitBy.set(c, fall);
      c.freeze(false);
      _v.copy(c.doll.com).sub(at).setY(0);
      if (_v.lengthSq() < 1e-4) _v.set(Math.random() - 0.5, 0, Math.random() - 0.5);
      _v.normalize().setY(0.95).normalize();
      const speed = Math.min(14.5, (power * fall) / 27) * k;
      for (const p of c.doll.parts) {
        if (c.doll.gone[p.tag]) continue;
        _dir.copy(p.pos).sub(at).normalize().multiplyScalar(speed * 0.4).addScaledVector(_v, speed * 0.78);
        p.impulse(_dir.multiplyScalar(p.mass));
      }
    }
    for (const b of [...this.world.movers]) {
      if (!b.dynamic || b.removed) continue;
      _v.copy(b.pos).sub(at);
      const d = _v.length();
      if (d > radius || characterOf(b)) continue;
      const fall = (1 - d / radius) ** 1.4;
      _v.divideScalar(Math.max(d, 0.05));
      const prop = propOf(b);
      _v.y += 0.4;
      _v.normalize();
      if (prop) {
        if (byPlayer) prop.lastTouch = this.world.time;
        this.props.strike(prop, b.pos.clone(), _v.clone(), power * 0.55 * fall * k);
        if (prop.frozen && !prop.hung) continue;
      }
      // Area grows with size, so heavy things still move but light things fly.
      const speed = clamp((power * fall) / (b.mass + 10), 0, 19) * k;
      b.impulse(_dir.copy(_v).multiplyScalar(speed * b.mass));
      b.angularImpulse(_dir.set(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).multiplyScalar(speed * b.mass * 0.12));
      if (b.owner?.kind === 'lamp') this.lampHit(b.owner as Lamp, power * fall * 0.6, byPlayer);
    }
    for (const [who, fall] of hitBy) {
      if (byPlayer) who.lastTouch = this.world.time;
      _v.copy(who.chest.pos).sub(at).normalize();
      const severity = who.takeHit({ bone: Bone.Chest, point: who.chest.pos.clone(), dir: _v.clone(), impulse: power * fall * (kind === 'fire' ? 0.85 : 0.35) * k, source: 'blast', hardness: 0.6 }, false);
      who.brain.fall();
      if (kind === 'fire' && who.look.temperament !== 'dummy') {
        this.fx.splatter(who.chest.pos, _v, severity * 0.5);
        if (goreRules.level !== 'off' && fall > 0.35) this.fx.mist(who.chest.pos, _v, 1.6 * fall);
      }
      if (kind !== 'air') who.blast(at, fall, kind === 'fire');
      this.bus.emit('hit', { who, bone: Bone.Chest, severity, source: 'blast', impulse: power * fall, at: who.chest.pos.clone(), byPlayer });
    }
    const pd = this.player.eyePos.distanceTo(at);
    if (pd < radius * 1.1) {
      _v.copy(this.player.eyePos).sub(at).setY(0).normalize();
      const f = (1 - pd / (radius * 1.1)) * clamp01(power / 420);
      this.player.shove(_v.multiplyScalar(9 * f).setY(4.2 * f));
      if (kind === 'fire') this.fx.hurt(0.65 * f + 0.12);
    }
    this.player.rig.addTrauma(clamp01(1.25 - pd / 15) * clamp01(power / 380));
    this.player.rig.punchFov(26 * clamp01(1 - pd / 12) * clamp01(power / 420));
    if (kind !== 'air') {
      this.fx.explosion(at, power, kind);
      this.sound.boom(at, clamp01(power / 480), kind);
      this.clock.hitStop(0.05);
    }
    this.bus.emit('boom', { at: at.clone(), power, byPlayer });
  }

  /** Closest living person to a point: used by gadgets that need a target. */
  someoneNear(at: Vector3, max: number): Character | null {
    let best: Character | null = null;
    for (const c of this.people) {
      const d = c.doll.com.distanceTo(at);
      if (d < max) {
        max = d;
        best = c;
      }
    }
    return best;
  }
}

const _v = new Vector3();
const _dir = new Vector3();
const _down = new Vector3(0, -1, 0);
