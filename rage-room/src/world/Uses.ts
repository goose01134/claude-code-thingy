import { Color, Quaternion, Vector3 } from 'three';
import type { Sound } from '../audio/Sound.ts';
import { characterOf } from '../character/Character.ts';
import type { Bus } from '../core/Bus.ts';
import { clamp, clamp01, rng } from '../core/mathx.ts';
import type { Effects } from '../fx/Effects.ts';
import { floorUnder } from '../fx/Particles.ts';
import { MARK } from '../fx/textures.ts';
import { Layer, type PhysicsWorld } from '../physics/PhysicsWorld.ts';
import type { Combat } from '../player/Combat.ts';
import type { Player } from '../player/Player.ts';
import { type Prop, propOf, type PropSystem } from './Props.ts';

/** Seconds of foam in an extinguisher. */
const FULL = 9;
/** Prints before the inevitable. */
const JAM = 7;

/**
 * What objects do besides being thrown: the radio plays, the printer prints until it
 * jams, the vending machine keeps your money, and everything makes a mess when it breaks.
 */
export class Uses {
  private readonly world: PhysicsWorld;
  private readonly props: PropSystem;
  private readonly fx: Effects;
  private readonly sound: Sound;
  private readonly bus: Bus;
  private readonly combat: Combat;
  private readonly player: Player;
  private readonly note: (text: string) => void;

  private radio: Prop | null = null;
  private playing = false;
  private readonly foam = new WeakMap<Prop, number>();
  private readonly prints = new WeakMap<Prop, number>();
  private readonly cans = new WeakMap<Prop, number>();
  private puffDebt = 0;
  private hissing = 0;
  private readonly soaked = new Map<unknown, number>();

  constructor(o: {
    world: PhysicsWorld;
    props: PropSystem;
    fx: Effects;
    sound: Sound;
    bus: Bus;
    combat: Combat;
    player: Player;
    note: (text: string) => void;
  }) {
    this.world = o.world;
    this.props = o.props;
    this.fx = o.fx;
    this.sound = o.sound;
    this.bus = o.bus;
    this.combat = o.combat;
    this.player = o.player;
    this.note = o.note;

    this.props.onBreak = (b) => {
      const m = b.prop.model;
      const kinds = b.def.spray ?? [];
      const amount = clamp(0.4 + m.radius * 0.85, 0.35, 1.5) / Math.max(1, 0.75 * Math.sqrt(kinds.length));
      for (const k of kinds) this.fx.burst(k, b.at, b.dir, amount, Math.min(0.5, m.radius * 0.45));
      this.sound.breakage(kinds, m.surface, b.at, clamp(m.radius, 0.1, 1.5));
      for (const x of b.pieces) x.lastTouch = b.prop.lastTouch;
      const near = clamp01(1.2 - this.player.eyePos.distanceTo(b.at) / 8);
      this.player.rig.addTrauma(near * clamp(m.radius * 0.32, 0.04, 0.34));
      if (b.prop === this.radio) {
        this.sound.zap(b.at, 0.9);
        this.setRadio(null, false);
      }
      this.bus.emit('break', { def: b.def, at: b.at, force: b.force, byPlayer: this.credited(b.prop), pieces: b.pieces });
    };

    this.props.onBoom = (p, at) => {
      const boom = p.def?.boom;
      if (!boom) return;
      const mine = this.credited(p);
      const def = p.def!;
      this.props.remove(p);
      this.combat.explode(at, boom.power, boom.radius, boom.kind, mine);
      this.bus.emit('break', { def, at, force: 3, byPlayer: mine, pieces: [] });
    };

    // A good thump sometimes persuades the vending machine.
    this.props.onStruck = (p, impulse) => {
      if (p.def?.use === 'vend' && impulse > 90 && rng.chance(0.55)) this.vend(p, true);
      if (p.def?.use === 'radio' && impulse > 25 && p === this.radio && this.playing) this.sound.zap(p.body.pos, 0.35);
    };
  }

  private credited(p: Prop): boolean {
    return this.world.time - p.lastTouch < 6;
  }

  // --------------------------------------------------------------------- radio

  private setRadio(p: Prop | null, on: boolean): void {
    this.radio = p;
    this.playing = on && p !== null;
    this.sound.setMusic(this.playing ? 'radio' : 'off', p?.body.pos);
  }

  get radioOn(): boolean {
    return this.playing;
  }

  /** Finds the radio in a freshly dressed room and leaves it playing. */
  scan(on: boolean): void {
    this.radio = null;
    for (const p of this.props.list) {
      if (p.def?.use === 'radio') {
        this.setRadio(p, on);
        return;
      }
    }
    this.setRadio(null, false);
  }

  // ----------------------------------------------------------------------- use

  use(p: Prop): void {
    p.lastTouch = this.world.time;
    const at = p.body.pos;
    switch (p.def?.use) {
      case 'radio':
        this.sound.play('tap', { at, gain: 0.8 });
        this.setRadio(p, p === this.radio ? !this.playing : true);
        break;
      case 'print':
        this.print(p);
        break;
      case 'vend':
        this.sound.play('tap', { at, gain: 0.6 });
        if (rng.chance(0.62)) this.vend(p, false);
        else {
          this.sound.play('buzzer', { at, gain: 0.35 });
          this.note(rng.pick(['It kept your money.', 'Out of order. Emotionally.', 'Exact change only. Try violence.']));
        }
        break;
      default:
        break;
    }
  }

  private print(p: Prop): void {
    const n = (this.prints.get(p) ?? 0) + 1;
    this.prints.set(p, n);
    const at = p.body.pos;
    _f.set(0, 0, 1).applyQuaternion(p.body.quat);
    _p.copy(at).addScaledVector(_f, p.model.max.z).add(_v.set(0, 0.05, 0));
    if (n >= JAM) {
      this.prints.set(p, 0);
      this.fx.burst('paper', _p.clone(), _f.clone().multiplyScalar(1.6), 1.1, 0.08);
      this.fx.burst('sparks', _p.clone(), _f.clone(), 0.6, 0.08);
      this.sound.play('zap', { at, gain: 0.7 });
      this.sound.play('paper', { at, gain: 1 });
      p.body.impulse(_v.set(rng.range(-1, 1), 1.6, rng.range(-1, 1)).multiplyScalar(p.body.mass * 0.7));
      this.note('Paper jam. A tradition.');
      return;
    }
    this.sound.play('stamp', { at, gain: 0.35, rate: 1.5 });
    this.sound.play('paper', { at, gain: 0.7, delay: 0.12 });
    const floor = floorUnder(this.world, _p);
    for (let i = 0; i < 2; i++) {
      _v.copy(_f).multiplyScalar(rng.range(1, 1.9)).add(_w.set(rng.range(-0.3, 0.3), rng.range(0.4, 0.9), rng.range(-0.3, 0.3)));
      this.fx.sheets.add(_p, _v, _s.set(0.21, 0.12, 0.297), _c.set('#f6f3ea'), 26, floor, 0.8);
    }
  }

  private vend(p: Prop, forced: boolean): void {
    const left = this.cans.get(p) ?? 10;
    if (left <= 0) {
      if (!forced) this.note('Sold out.');
      return;
    }
    this.cans.set(p, left - 1);
    _f.set(0, 0, 1).applyQuaternion(p.body.quat);
    // The slot, in the machine's own frame.
    _p.set(-0.1, 0.25 - p.model.com.y, 0.42 - p.model.com.z).applyQuaternion(p.body.quat).add(p.body.pos);
    _q.setFromAxisAngle(_f, Math.PI / 2);
    const can = this.props.spawn('can', _p.clone(), _q.clone(), { loose: true, velocity: _v.copy(_f).multiplyScalar(forced ? 2.4 : 1.1).clone() });
    can.lastTouch = this.world.time;
    this.sound.play('clunk', { at: p.body.pos, gain: 0.9 });
    this.sound.play('tin', { at: _p, gain: 0.5, delay: 0.16 });
  }

  // -------------------------------------------------------------- extinguisher

  /** Held trigger. Pushes people and things away, and the player the other way. */
  spray(p: Prop, dt: number): boolean {
    const left = this.foam.get(p) ?? FULL;
    if (left <= 0) return false;
    this.foam.set(p, left - dt);
    const k = clamp01(left / 0.8);
    this.hissing = k;
    const pl = this.player;
    _f.copy(pl.forward);
    _p.copy(p.body.pos).addScaledVector(_f, 0.12).addScaledVector(pl.up, 0.12);
    pl.thrust.addScaledVector(_f, -14.5 * k);

    this.puffDebt += dt * 78 * k;
    while (this.puffDebt >= 1) {
      this.puffDebt--;
      _v.copy(_f).multiplyScalar(rng.range(8, 13)).add(_w.set(rng.range(-1, 1), rng.range(-1, 1), rng.range(-1, 1)).multiplyScalar(1.5)).addScaledVector(pl.vel, 0.6);
      this.fx.puffs.add({ at: _w.copy(_p).addScaledVector(_v, rng.range(0, 0.016)), vel: _v, size: rng.range(0.035, 0.07), grow: rng.range(6, 10), life: rng.range(0.5, 1.15), color: _c.set('#dfe5e6'), alpha: 0.42, drag: 3.6, rise: 0.05 });
    }

    // Everything in the cone gets a share of the push.
    const seen = new Set<number>();
    this.world.sphereCast(_p, _f, 4.6, 0.34, Layer.QueryAim, [p.body], (b, at, n, d) => {
      if (!b.dynamic) {
        if (rng.chance(dt * 9)) this.fx.marks.add({ at, normal: n, size: rng.range(0.25, 0.6), cell: rng.pick(MARK.drops), color: _c.set('#eef2f2'), alpha: 0.5, wet: 0.2, life: 14 });
        return false;
      }
      if (seen.has(b.uid)) return true;
      seen.add(b.uid);
      const fade = 1 - d / 5.2;
      const prop = propOf(b);
      if (prop) prop.lastTouch = this.world.time;
      const who = characterOf(b);
      const force = who ? 120 : Math.min(190, b.mass * 26);
      b.impulse(_v.copy(_f).multiplyScalar(force * fade * dt), at);
      if (who) {
        who.lastTouch = this.world.time;
        who.brain.frighten(dt * 1.4);
        const t = (this.soaked.get(who) ?? 0) + dt * fade;
        this.soaked.set(who, t);
        if (t > 0.75) {
          this.soaked.delete(who);
          who.brain.fall();
        }
      }
      return true;
    });
    return true;
  }

  foamLeft(p: Prop): number {
    return clamp01((this.foam.get(p) ?? FULL) / FULL);
  }

  // -------------------------------------------------------------------- update

  /** Once per frame. */
  update(dt: number): void {
    this.sound.hiss(this.hissing);
    this.hissing = 0;
    for (const [k, t] of this.soaked) {
      if (t - dt * 0.4 <= 0) this.soaked.delete(k);
      else this.soaked.set(k, t - dt * 0.4);
    }
    const r = this.radio;
    if (!r) return;
    if (r.removed) this.setRadio(null, false);
    else if (this.playing) {
      this.sound.setMusic('radio', r.body.pos);
      // It enjoys its own music.
      if (rng.chance(dt * 1.6)) {
        _p.copy(r.body.pos).y += 0.22;
        this.fx.puffs.add({ at: _p, vel: _v.set(rng.range(-0.15, 0.15), 0.35, rng.range(-0.15, 0.15)), size: 0.022, grow: 1.6, life: 1.1, color: _c.set('#ffd98a'), alpha: 0.3, cell: 2, glow: 0.6, heat: 1, spin: 0, drag: 0.6 });
      }
    }
  }
}

const _p = new Vector3();
const _f = new Vector3();
const _v = new Vector3();
const _w = new Vector3();
const _s = new Vector3();
const _q = new Quaternion();
const _c = new Color();
