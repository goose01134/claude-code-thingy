import { Color, Group, PointLight, type Scene, Vector3 } from 'three';
import { clamp, clamp01, rng } from '../core/mathx.ts';
import type { Settings, SplatterStyle } from '../core/Settings.ts';
import { Layer, makeHit, type PhysicsWorld } from '../physics/PhysicsWorld.ts';
import type { PhysBody } from '../physics/PhysBody.ts';
import type { Surface } from '../physics/surfaces.ts';
import type { GameRenderer } from '../render/Renderer.ts';
import type { Spray } from '../world/kit.ts';
import { Marks } from './Marks.ts';
import { Bits, Drops, floorUnder, Puffs, Sparks } from './Particles.ts';
import { setTissue } from '../character/Stumps.ts';
import { createMarkAtlas, createPuffAtlas, MARK } from './textures.ts';

/** What the red stuff is, for players who would rather it were not red. */
export const LIQUIDS: Record<SplatterStyle, { drop: string; mark: string; mist: string; metal: number; rough: number }> = {
  red: { drop: '#7a0509', mark: '#650407', mist: '#6d070b', metal: 0, rough: 0.12 },
  ink: { drop: '#15161d', mark: '#0c0d13', mist: '#22242c', metal: 0, rough: 0.1 },
  slime: { drop: '#59c92f', mark: '#3f9a20', mist: '#6fd143', metal: 0, rough: 0.12 },
  gold: { drop: '#f0b030', mark: '#c98a1c', mist: '#f2c35a', metal: 1, rough: 0.22 },
};

const DUST: Partial<Record<Surface, string>> = {
  concrete: '#a9a59c',
  drywall: '#dedad0',
  wood: '#b99a6d',
  cardboard: '#b58f60',
  ceramic: '#e8e5dd',
};

class Flash {
  readonly light = new PointLight('#fff', 0, 11, 1.7);
  life = 0;
  max = 1;
  power = 0;
}

/**
 * All transient visuals. Everything is pooled and drawn in a handful of instanced
 * batches; intensities follow the player's effect settings.
 */
export class Effects {
  readonly group = new Group();
  readonly marks: Marks;
  readonly drops: Drops;
  readonly puffs: Puffs;
  readonly spark: Sparks;
  readonly chunks = new Bits('chunk', 620);
  readonly sheets = new Bits('sheet', 420);
  readonly gib = new Bits('gib', 200);
  private readonly world: PhysicsWorld;
  private readonly renderer: GameRenderer;
  private readonly settings: Settings;
  private readonly flashes = [new Flash(), new Flash()];
  private flashNext = 0;
  private readonly ink = new Color();
  private readonly mist_ = new Color();
  private liquidMetal = 0;

  constructor(world: PhysicsWorld, scene: Scene, renderer: GameRenderer, settings: Settings) {
    this.world = world;
    this.renderer = renderer;
    this.settings = settings;
    this.marks = new Marks(createMarkAtlas());
    this.drops = new Drops(world);
    this.puffs = new Puffs(createPuffAtlas());
    this.spark = new Sparks();
    this.group.add(this.marks.mesh, this.drops.mesh, this.chunks.mesh, this.sheets.mesh, this.gib.mesh, this.puffs.mesh, this.spark.mesh);
    for (const f of this.flashes) this.group.add(f.light);
    scene.add(this.group);
    this.drops.onLand = (at, n, v, size, body) => this.land(at, n, v, size, body);
    settings.onChange((s) => {
      const l = LIQUIDS[s.splatterStyle];
      this.drops.material.color.set(l.drop);
      this.drops.material.metalness = l.metal;
      this.drops.material.roughness = l.rough;
      this.ink.set(l.mark);
      this.mist_.set(l.mist);
      this.liquidMetal = l.metal;
      setTissue(l.mark, s.splatterStyle === 'red' ? null : l.drop);
      this.marks.life = s.marks >= 300 ? 1e6 : s.marks;
    });
  }

  get liquidColor(): Color {
    return this.ink;
  }
  private get dust(): number {
    return this.settings.data.dust;
  }

  // ------------------------------------------------------------------ red stuff

  /** Throws droplets along `dir`. They arc, land and leave wet marks. */
  splatter(at: Vector3, dir: Vector3, amount: number): void {
    const k = this.settings.data.splatter;
    if (k <= 0) return;
    const a = clamp(amount, 0.05, 2);
    const n = Math.round((7 + 26 * a) * k);
    for (let i = 0; i < n; i++) {
      // A few fast ones straight ahead, the rest in a loose cone.
      const wide = rng.next() ** 0.6;
      _v.set(rng.range(-1, 1), rng.range(-0.75, 1), rng.range(-1, 1)).multiplyScalar(0.72 * wide);
      _v.add(dir).normalize().multiplyScalar(rng.range(1.2, 3.4 + 3.6 * a) * (1.15 - 0.45 * wide));
      _v.y += rng.range(0.2, 1.5);
      const size = 0.0024 + 0.0085 * rng.next() ** 2.6 * (0.7 + 0.5 * a);
      _p.copy(at).addScaledVector(_v, rng.range(0, 0.012));
      this.drops.add(_p, _v, size);
    }
    const m = Math.round((2 + 3 * a) * Math.min(1, k));
    for (let i = 0; i < m; i++) {
      _v.copy(dir).multiplyScalar(rng.range(0.5, 2.4)).add(_w.set(rng.range(-0.6, 0.6), rng.range(-0.2, 0.7), rng.range(-0.6, 0.6)));
      this.puffs.add({ at, vel: _v, size: 0.045 + 0.05 * a * rng.next(), grow: 3.2, life: rng.range(0.16, 0.34), color: this.mist_, alpha: 0.34, drag: 5 });
    }
    // A wall close behind catches a proper splat.
    if (a > 0.35) {
      _v.copy(dir).setY(dir.y - 0.12).normalize();
      if (this.world.raycast(at, _v, 0.8 + a * 1.3, Layer.QueryStatic, _hit)) {
        this.mark(_hit.point, _hit.normal, 0.1 + 0.16 * a * rng.range(0.8, 1.2), null, 0.05 + _hit.distance * 0.09);
      }
    }
  }

  private land(at: Vector3, normal: Vector3, vel: Vector3, size: number, body: PhysBody | null): void {
    const speed = vel.length();
    const into = Math.abs(vel.dot(normal)) / (speed || 1);
    // Fine spray does not need a decal each.
    if (size < 0.0042 && rng.chance(0.45)) return;
    const s = size * rng.range(6.5, 9.5) * (0.75 + clamp01(speed / 8) * 0.6);
    if (into < 0.62 && speed > 2) {
      this.marks.add({ at, normal, size: s * 1.05, stretch: clamp(1 / Math.max(0.3, into), 1.2, 2.6), along: vel, cell: rng.pick(MARK.streaks), color: this.ink, metal: this.liquidMetal, body });
    } else this.marks.add({ at, normal, size: s, cell: rng.pick(MARK.drops), color: this.ink, metal: this.liquidMetal, body });
  }

  // ---------------------------------------------------------------- worse than red

  private get wetness(): number {
    return this.settings.data.splatter;
  }

  /** An artery: a coherent jet rather than a spray. Call every step while it lasts. */
  spurt(at: Vector3, dir: Vector3, power: number, carry: Vector3): void {
    const n = Math.min(4, Math.round((1 + 2.4 * power) * Math.min(1.5, this.wetness) + rng.next() * 0.6));
    for (let i = 0; i < n; i++) {
      _v.copy(dir).multiplyScalar((0.7 + 2.5 * power) * rng.range(0.82, 1.08));
      _v.add(_w.set(rng.range(-1, 1), rng.range(-1, 1), rng.range(-1, 1)).multiplyScalar(0.16 + 0.12 * power)).add(carry);
      _p.copy(at).addScaledVector(_v, rng.range(0, 0.016));
      this.drops.add(_p, _v, rng.range(0.0032, 0.0085) * (0.75 + 0.35 * power));
    }
  }

  /** One drop letting go. */
  drip(at: Vector3, carry: Vector3): void {
    if (this.wetness <= 0) return;
    this.drops.add(at, _v.copy(carry).multiplyScalar(0.8), rng.range(0.0042, 0.0074));
  }

  /** A pool that keeps growing for a while. */
  pool(at: Vector3, normal: Vector3, size: number, seconds: number): void {
    if (this.wetness <= 0) return;
    this.marks.add({ at, normal, size: size * Math.min(1.35, 0.5 + 0.5 * this.wetness), cell: MARK.pool, color: this.ink, metal: this.liquidMetal, spread: seconds, dry: 150, alpha: 0.98, blood: true, life: this.marks.life * 1.4 });
  }

  /** Something wet was dragged over this. */
  smear(at: Vector3, normal: Vector3, along: Vector3, width: number, strength: number): void {
    if (this.wetness <= 0) return;
    // Same stamp every time would show: vary the width, the place, the end that leads and how wet it is.
    const w = width * rng.range(0.7, 1.2);
    _w.set(along.z, 0, -along.x).normalize().multiplyScalar(rng.range(-0.18, 0.18) * width);
    _p.copy(at).add(_w);
    _j3.copy(along).multiplyScalar(rng.chance(0.5) ? 1 : -1);
    this.marks.add({ at: _p, normal, size: w, stretch: clamp(0.24 / w, 1, 2.6), along: _j3, cell: MARK.smear, color: this.ink, metal: this.liquidMetal, alpha: (0.25 + 0.65 * strength) * rng.range(0.45, 1), wet: 0.75, dry: 20, spread: 0.03, blood: strength > 0.6 });
  }

  /** A shoe that has been standing in it. */
  print(at: Vector3, yaw: number, left: boolean, strength: number): void {
    const fx = -Math.sin(yaw);
    const fz = -Math.cos(yaw);
    const side = left ? -0.095 : 0.095;
    _p.set(at.x - fz * side, at.y, at.z + fx * side);
    if (!this.world.raycast(_v.copy(_p).setY(at.y + 0.2), _down, 0.5, Layer.QuerySolid, _hit)) return;
    _w.set(fx - fz * side * 0.9, 0, fz + fx * side * 0.9);
    this.marks.add({ at: _hit.point, normal: _hit.normal, size: 0.31, along: _w, cell: MARK.shoe, color: this.ink, metal: this.liquidMetal, alpha: 0.2 + 0.75 * strength, wet: 0.5 * strength, dry: 14, spread: 0.02, body: _hit.body });
  }

  /** Lumps of flesh, chips of bone, and the wet that comes with them. */
  gibs(at: Vector3, dir: Vector3, count: number, size: number, speed: number, bone = 0.25): void {
    const k = Math.min(1.5, 0.4 + 0.6 * this.wetness);
    const floor = floorUnder(this.world, at);
    for (let i = 0; i < count * k; i++) {
      this.scatter(dir, speed);
      _v.y += rng.range(0, 1.4);
      const s = size * rng.range(0.35, 1.2);
      if (rng.chance(bone)) {
        _s.set(s * rng.range(0.15, 0.5), s * 0.16, s * rng.range(0.3, 1));
        this.chunks.add(at, _v, _s, _c.set('#c9ab7c').lerp(this.ink, rng.range(0.2, 0.75)), 45, floor);
      } else {
        _s.set(s * rng.range(0.7, 1.4), s * rng.range(0.5, 1), s * rng.range(0.7, 1.5));
        _c.copy(this.ink).lerp(_j.set(this.settings.data.splatterStyle === 'red' ? '#a8322a' : '#ffffff'), rng.range(0, 0.3)).multiplyScalar(rng.range(0.5, 1.15));
        this.gib.add(at, _v, _s, _c, 60, floor);
      }
      // Each one leaves something behind where it goes.
      if (rng.chance(0.7)) this.drops.add(at, _w.copy(_v).multiplyScalar(rng.range(0.8, 1.05)), rng.range(0.005, 0.011));
    }
  }

  teeth(at: Vector3, dir: Vector3, count: number): void {
    const floor = floorUnder(this.world, at);
    for (let i = 0; i < count; i++) {
      this.scatter(dir, 1.9);
      _v.y += 0.8;
      this.chunks.add(at, _v, _s.set(0.0065, 0.0065, 0.0105), _c.set('#efe6cf'), 90, floor);
    }
  }

  /** The air itself turns red for a moment. */
  mist(at: Vector3, dir: Vector3, amount: number): void {
    if (this.wetness <= 0) return;
    for (let i = 0; i < 4 + 6 * amount; i++) {
      _v.set(rng.range(-1, 1), rng.range(-0.4, 1), rng.range(-1, 1)).multiplyScalar(1.5 * amount).addScaledVector(dir, rng.range(0.4, 2.6));
      this.puffs.add({ at, vel: _v, size: rng.range(0.05, 0.13) * (0.7 + 0.5 * amount), grow: rng.range(2.4, 4), life: rng.range(0.3, 0.8), color: this.mist_, alpha: 0.2, drag: 4.5, rise: -0.5 });
    }
  }

  /** A full-size mark where somebody met a surface. */
  mark(at: Vector3, normal: Vector3, size: number, body?: PhysBody | null, spread = 0.09): void {
    if (this.settings.data.splatter <= 0) return;
    const limit = body?.dynamic ? 0.09 : 0.42;
    this.marks.add({ at, normal, size: Math.min(size * 2, limit * 2), cell: rng.pick(MARK.blot), color: this.ink, metal: this.liquidMetal, body, spread });
  }

  /** Chipped, cracked masonry. */
  scar(at: Vector3, normal: Vector3, size: number): void {
    this.marks.add({ at, normal, size: size * 2.6, cell: rng.pick(MARK.cracks), color: _c.set('#3b3732'), alpha: 0.85, wet: 0, life: 60 });
  }

  // --------------------------------------------------------------------- flashes

  hitFlash(at: Vector3, power: number): void {
    if (!this.settings.data.flashes) return;
    this.puffs.add({ at, size: 0.09 + 0.2 * power, grow: 1.7, life: 0.085, color: _c.set('#ffe9c4'), alpha: 0.75 * power + 0.15, cell: 3, glow: 1, heat: 2.4, spin: 0 });
    if (power > 0.55) this.light(at, '#ffd9a0', 9 * power, 0.09);
  }

  light(at: Vector3, color: string, power: number, life: number): void {
    if (!this.settings.data.flashes) return;
    const f = this.flashes[this.flashNext]!;
    this.flashNext = 1 - this.flashNext;
    f.light.position.copy(at);
    f.light.color.set(color);
    f.power = power;
    f.life = f.max = life;
  }

  hurt(amount: number): void {
    this.renderer.hurt(amount);
  }

  // --------------------------------------------------------------------- impacts

  /** Something hit a surface: the material decides what comes off it. */
  impact(surface: Surface, at: Vector3, normal: Vector3, power: number): void {
    const p = clamp01(power);
    if (p < 0.06) return;
    const k = this.dust;
    const tone = DUST[surface];
    if (tone && k > 0) {
      const n = Math.round((1 + 5 * p) * k);
      for (let i = 0; i < n; i++) {
        _v.copy(normal).multiplyScalar(rng.range(0.2, 1.1 + p));
        _v.add(_w.set(rng.range(-1, 1), rng.range(-0.3, 0.9), rng.range(-1, 1)).multiplyScalar(0.55 + p * 0.7));
        this.puffs.add({ at, vel: _v, size: rng.range(0.03, 0.07) + 0.05 * p, grow: rng.range(2.6, 4.4), life: rng.range(0.35, 0.8) + p * 0.5, color: _c.set(tone).multiplyScalar(rng.range(0.5, 0.7)), alpha: 0.16 + 0.24 * p, drag: 4.2, rise: 0.12 });
      }
    }
    switch (surface) {
      case 'metal':
        if (p > 0.16) this.sparks(at, _w.copy(normal).multiplyScalar(2.2), Math.round(3 + 16 * p), 0.7 + p);
        break;
      case 'electronics':
        if (p > 0.2) this.sparks(at, _w.copy(normal).multiplyScalar(1.6), Math.round(3 + 9 * p), 0.6 + p * 0.6);
        break;
      case 'concrete':
        if (p > 0.3) this.chips(at, normal, Math.round(8 * p * k), '#8d8981', 0.008, 0.016, 1.8 + p * 2);
        break;
      case 'drywall':
      case 'ceramic':
        if (p > 0.25) this.chips(at, normal, Math.round(6 * p * k), '#e6e2d8', 0.006, 0.014, 1.6 + p * 2);
        break;
      case 'wood':
        if (p > 0.22) this.splinters(at, normal, Math.round(9 * p * k), 1.6 + p * 2);
        break;
      default:
        break;
    }
  }

  sparks(at: Vector3, dir: Vector3, count: number, power: number): void {
    const floor = floorUnder(this.world, at);
    for (let i = 0; i < count; i++) {
      _v.set(rng.range(-1, 1), rng.range(-0.4, 1.2), rng.range(-1, 1)).normalize().multiplyScalar(rng.range(0.6, 3.6) * power).add(dir);
      this.spark.add(at, _v, rng.range(0.18, 0.62) * (0.7 + 0.5 * power), rng.range(0.0011, 0.0026), floor);
    }
  }

  private chips(at: Vector3, dir: Vector3, count: number, color: string, lo: number, hi: number, speed: number, tint = 0.18): void {
    if (count <= 0) return;
    const floor = floorUnder(this.world, at);
    for (let i = 0; i < count; i++) {
      this.scatter(dir, speed);
      const s = rng.range(lo, hi);
      _s.set(s * rng.range(0.7, 1.5), s * rng.range(0.4, 0.9), s * rng.range(0.7, 1.4));
      this.chunks.add(at, _v, _s, _c.set(color).multiplyScalar(1 + rng.range(-tint, tint)), 16, floor);
    }
  }

  private splinters(at: Vector3, dir: Vector3, count: number, speed: number, color = '#c08a4c'): void {
    if (count <= 0) return;
    const floor = floorUnder(this.world, at);
    for (let i = 0; i < count; i++) {
      this.scatter(dir, speed);
      _s.set(rng.range(0.003, 0.007), rng.range(0.002, 0.005), rng.range(0.025, 0.085));
      this.chunks.add(at, _v, _s, _c.set(color).multiplyScalar(rng.range(0.75, 1.25)), 18, floor);
    }
  }

  private scatter(dir: Vector3, speed: number): void {
    _v.set(rng.range(-1, 1), rng.range(-0.5, 1.2), rng.range(-1, 1)).normalize().multiplyScalar(rng.range(0.3, 1) * speed);
    _v.addScaledVector(dir, speed * rng.range(0.2, 0.9));
  }

  // --------------------------------------------------------------------- bursts

  /** Contents and fragments released when something breaks. */
  burst(kind: Spray, at: Vector3, dir: Vector3, amount: number, extent: number): void {
    const k = this.dust * amount;
    const spread = (): Vector3 => _p.copy(at).add(_w.set(rng.range(-1, 1), rng.range(-1, 1), rng.range(-1, 1)).multiplyScalar(extent));
    const floor = floorUnder(this.world, at);
    const cloud = (n: number, color: string, size: number, alpha: number, life: number, speed = 1): void => {
      for (let i = 0; i < n * Math.min(1.4, k); i++) {
        _v.set(rng.range(-1, 1), rng.range(-0.3, 1), rng.range(-1, 1)).multiplyScalar(speed).addScaledVector(dir, speed * 0.7);
        this.puffs.add({ at: spread(), vel: _v, size: size * rng.range(0.6, 1.3), grow: rng.range(2.2, 3.6), life: life * rng.range(0.7, 1.3), color: _c.set(color), alpha, drag: 3, rise: 0.1 });
      }
    };
    switch (kind) {
      case 'paper':
        for (let i = 0; i < 26 * k; i++) {
          this.scatter(dir, 2.6);
          _v.y += rng.range(0.6, 2.6);
          const full = rng.chance(0.55);
          _s.set(full ? 0.21 : rng.range(0.04, 0.1), 0.12, full ? 0.297 : rng.range(0.04, 0.12));
          this.sheets.add(spread(), _v, _s, _c.set('#f3efe4').multiplyScalar(rng.range(0.86, 1)), 26, floor, rng.range(0.7, 1.4));
        }
        break;
      case 'splinters':
        this.splinters(at, dir, Math.round(26 * k), 3.2);
        cloud(5, '#8c7450', 0.12, 0.3, 0.9);
        break;
      case 'glass':
        for (let i = 0; i < 40 * k; i++) {
          this.scatter(dir, 3);
          const s = rng.range(0.004, 0.013);
          _s.set(s * rng.range(0.6, 1.6), 0.002, s);
          this.chunks.add(spread(), _v, _s, _c.set(rng.chance(0.3) ? '#ffffff' : '#bfe0d6'), 18, floor);
        }
        if (this.settings.data.flashes) {
          for (let i = 0; i < 5 * amount; i++) this.puffs.add({ at: spread(), size: rng.range(0.02, 0.05), grow: 1.3, life: rng.range(0.1, 0.25), color: _c.set('#eaf7ff'), alpha: 0.7, cell: 3, glow: 1, heat: 2 });
        }
        break;
      case 'ceramic':
        for (let i = 0; i < 26 * k; i++) {
          this.scatter(dir, 2.6);
          const s = rng.range(0.005, 0.015);
          _s.set(s * rng.range(0.7, 1.5), s * 0.45, s);
          this.chunks.add(spread(), _v, _s, _c.set('#efeae0').multiplyScalar(rng.range(0.85, 1)), 18, floor);
        }
        cloud(5, '#c9c5bb', 0.09, 0.32, 0.8);
        break;
      case 'sparks':
        for (let i = 0; i < 3; i++) this.sparks(spread(), _w.copy(dir).multiplyScalar(1.4), Math.round(13 * amount), 1.25);
        this.light(at, '#bcd8ff', 16 * amount, 0.12);
        cloud(3, '#4a4b4d', 0.1, 0.42, 1.2, 0.5);
        break;
      case 'dust':
        cloud(9, '#9b9689', 0.16, 0.36, 1.3, 1.1);
        break;
      case 'juice': {
        const juice = _j.set('#c81f2c');
        for (let i = 0; i < 22 * amount; i++) {
          this.scatter(dir, 3);
          const s = rng.range(0.006, 0.02);
          _s.set(s, s * 0.7, s);
          this.chunks.add(spread(), _v, _s, _c.copy(juice).multiplyScalar(rng.range(0.8, 1.2)), 14, floor);
        }
        this.splash(at, dir, amount, '#a81622', 0.85);
        cloud(3, '#b32632', 0.1, 0.32, 0.35, 2);
        break;
      }
      case 'water':
        this.splash(at, dir, amount * 1.5, '#7f97a3', 0.34);
        cloud(6, '#a9bcc6', 0.12, 0.24, 0.5, 1.8);
        break;
      case 'soil':
        for (let i = 0; i < 36 * k; i++) {
          this.scatter(dir, 2.2);
          const s = rng.range(0.005, 0.016);
          _s.set(s, s * 0.8, s);
          this.chunks.add(spread(), _v, _s, _c.set('#3b2a1c').multiplyScalar(rng.range(0.7, 1.3)), 22, floor);
        }
        cloud(4, '#4b3a28', 0.1, 0.35, 0.8);
        break;
      case 'plastic':
        this.chips(at, dir, Math.round(16 * k), '#3a3d41', 0.006, 0.018, 3, 0.5);
        break;
      case 'foam':
        for (let i = 0; i < 18 * Math.max(0.4, k); i++) {
          this.scatter(dir, 2);
          const s = rng.range(0.006, 0.017);
          _s.set(s, s, s);
          this.chunks.add(spread(), _v, _s, _c.set(rng.chance(0.5) ? '#e8d3a0' : '#f3e6c4'), 14, floor, 0.35);
        }
        break;
      case 'feathers':
        for (let i = 0; i < 26 * k; i++) {
          this.scatter(dir, 2);
          _s.set(0.014, 0.05, rng.range(0.04, 0.075));
          this.sheets.add(spread(), _v, _s, _c.set('#f6d64a').multiplyScalar(rng.range(0.85, 1.1)), 24, floor, 1.6);
        }
        break;
      case 'gold':
        this.chips(at, dir, Math.round(20 * k), '#e2a72e', 0.005, 0.015, 3, 0.2);
        break;
    }
  }

  /** Clear or coloured liquid marks around a burst, without droplets. */
  private splash(at: Vector3, dir: Vector3, amount: number, color: string, alpha: number): void {
    const n = Math.round(5 + 7 * amount);
    for (let i = 0; i < n; i++) {
      _v.set(rng.range(-1, 1), rng.range(-1.6, 0.1), rng.range(-1, 1)).addScaledVector(dir, 0.6).normalize();
      if (!this.world.raycast(at, _v, 2.6, Layer.QuerySolid, _hit)) continue;
      this.marks.add({ at: _hit.point, normal: _hit.normal, size: rng.range(0.07, 0.34) * (0.6 + 0.4 * amount), cell: rng.pick(MARK.drops), color: _c.set(color), alpha, body: _hit.body, spread: 0.06 + _hit.distance * 0.08, life: 50 });
    }
  }

  // ----------------------------------------------------------------- explosions

  explosion(at: Vector3, power: number, kind: 'fire' | 'foam'): void {
    const p = clamp(power / 480, 0.25, 1.4);
    const floor = floorUnder(this.world, at);
    if (kind === 'foam') {
      for (let i = 0; i < 34; i++) {
        _v.set(rng.range(-1, 1), rng.range(-0.2, 1), rng.range(-1, 1)).normalize().multiplyScalar(rng.range(2, 9));
        this.puffs.add({ at, vel: _v, size: rng.range(0.12, 0.3), grow: rng.range(3, 5), life: rng.range(1.2, 3), color: _c.set('#cfd6d8'), alpha: 0.6, drag: 3.6, rise: 0.05 });
      }
      this.marks.add({ at: _p.set(at.x, floor, at.z), normal: _up, size: 1.8, cell: MARK.scorch, color: _c.set('#e9edee'), alpha: 0.75, wet: 0, life: 45 });
      return;
    }
    if (this.settings.data.flashes) this.renderer.flash('#ffb46a', 0.55 * p);
    this.light(at, '#ff9a45', 260 * p, 0.5);
    this.puffs.add({ at, size: 0.7 * p, grow: 3.4, life: 0.16, color: _c.set('#fff0d0'), alpha: 0.95, cell: 3, glow: 1, heat: 5 });
    this.puffs.add({ at, size: 0.5 * p, grow: 8, life: 0.34, color: _c.set('#ffd7a0'), alpha: 0.5, cell: 2, glow: 1, heat: 1.6, spin: 0 });
    for (let i = 0; i < 26 * p; i++) {
      _v.set(rng.range(-1, 1), rng.range(-0.25, 1.2), rng.range(-1, 1)).normalize().multiplyScalar(rng.range(1.5, 7.5) * p);
      this.puffs.add({ at, vel: _v, size: rng.range(0.16, 0.42) * p, grow: rng.range(2.2, 3.8), life: rng.range(0.55, 1.5), color: _c.set(rng.chance(0.4) ? '#ffb04a' : '#ff7a22'), alpha: 0.85, glow: 1, heat: 3.6, drag: 3.4, rise: 1.3, cool: true });
    }
    for (let i = 0; i < 14 * this.dust; i++) {
      _v.set(rng.range(-1, 1), rng.range(0, 1), rng.range(-1, 1)).multiplyScalar(2.4 * p);
      this.puffs.add({ at, vel: _v, size: rng.range(0.25, 0.5) * p, grow: rng.range(2.6, 4), life: rng.range(1.8, 4), color: _c.set('#2b2927'), alpha: 0.5, drag: 1.5, rise: 0.75 });
    }
    for (let i = 0; i < 4; i++) this.sparks(at, _w.set(0, 2.5, 0), Math.round(24 * p), 2.6);
    this.chips(at, _w.set(0, 0.8, 0), Math.round(34 * p), '#2a2724', 0.008, 0.032, 7, 0.4);
    if (at.y - floor < 2.2) {
      this.marks.add({ at: _p.set(at.x, floor, at.z), normal: _up, size: 2.6 * p, cell: MARK.scorch, color: _c.set('#0d0c0b'), alpha: 0.9, wet: 0, life: 120 });
      for (let i = 0; i < 18 * this.dust; i++) {
        const a = (i / 18) * 6.283;
        _v.set(Math.cos(a) * 5.5 * p, 0.5, Math.sin(a) * 5.5 * p);
        this.puffs.add({ at: _p.set(at.x, floor + 0.08, at.z), vel: _v, size: 0.16, grow: 5, life: rng.range(0.7, 1.4), color: _c.set('#77726a'), alpha: 0.34, drag: 3.4 });
      }
    }
    for (const d of SIDES) {
      if (this.world.raycast(at, d, 1.8, Layer.QueryStatic, _hit)) {
        this.marks.add({ at: _hit.point, normal: _hit.normal, size: 2 * p, cell: MARK.scorch, color: _c.set('#12100f'), alpha: 0.7, wet: 0, life: 120 });
      }
    }
  }

  /** The Air Cannon and Force Glove: a ring of disturbed air. */
  gust(at: Vector3, dir: Vector3, power: number): void {
    for (let i = 0; i < 3; i++) {
      this.puffs.add({ at: _p.copy(at).addScaledVector(dir, 0.35 + i * 0.55), vel: _v.copy(dir).multiplyScalar(9 + i * 3), size: 0.09 + i * 0.03, grow: 6 + 4 * power, life: 0.24 + i * 0.05, color: _c.set('#dce9ea'), alpha: 0.32, cell: 2, glow: 0.55, heat: 1, drag: 2, spin: 0 });
    }
    for (let i = 0; i < 9 * this.dust; i++) {
      _v.copy(dir).multiplyScalar(rng.range(5, 13)).add(_w.set(rng.range(-1, 1), rng.range(-1, 1), rng.range(-1, 1)).multiplyScalar(2.2));
      this.puffs.add({ at: _p.copy(at).addScaledVector(dir, 0.4), vel: _v, size: 0.05, grow: 5, life: rng.range(0.25, 0.5), color: _c.set('#b9bbb6'), alpha: 0.16, drag: 3 });
    }
  }

  /** Little ring and glints when something appears or is reset. */
  poof(at: Vector3, size: number, color = '#f4efe2'): void {
    this.puffs.add({ at, size: size * 0.5, grow: 2.6, life: 0.3, color: _c.set(color), alpha: 0.4, cell: 2, glow: 0.7, heat: 1.2, spin: 0 });
    for (let i = 0; i < 7; i++) {
      _v.set(rng.range(-1, 1), rng.range(-0.2, 1), rng.range(-1, 1)).multiplyScalar(size * 2.4);
      this.puffs.add({ at, vel: _v, size: size * 0.2, grow: 2.6, life: rng.range(0.3, 0.6), color: _c.set(color).multiplyScalar(0.7), alpha: 0.28, drag: 4 });
    }
  }

  // ---------------------------------------------------------------------- update

  step(dt: number, gravity: number): void {
    this.drops.step(dt, gravity);
  }

  /** `lead` is how far past the last physics step this frame is. */
  render(alpha: number, dt: number, lead: number, gravity: number): void {
    this.drops.render(lead);
    this.puffs.render(dt);
    this.spark.render(dt, gravity);
    this.chunks.render(dt, gravity);
    this.sheets.render(dt, gravity);
    this.gib.render(dt, gravity);
    this.marks.render(alpha, dt);
    for (const f of this.flashes) {
      if (f.life <= 0) {
        f.light.intensity = 0;
        continue;
      }
      f.life -= dt;
      const t = clamp01(f.life / f.max);
      f.light.intensity = f.power * t * t;
    }
  }

  clear(): void {
    this.marks.clear();
    this.drops.clear();
    this.puffs.clear();
    this.spark.clear();
    this.chunks.clear();
    this.sheets.clear();
    this.gib.clear();
  }
}

const SIDES = [new Vector3(1, 0, 0), new Vector3(-1, 0, 0), new Vector3(0, 0, 1), new Vector3(0, 0, -1)];
const _hit = makeHit();
const _v = new Vector3();
const _w = new Vector3();
const _p = new Vector3();
const _s = new Vector3();
const _c = new Color();
const _j = new Color();
const _up = new Vector3(0, 1, 0);
const _down = new Vector3(0, -1, 0);
const _j3 = new Vector3();
