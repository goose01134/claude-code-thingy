import { BatchedMesh, type BufferGeometry, Color, Group, Matrix4, type MeshStandardMaterial, Quaternion, Euler, type Texture, Vector3, Vector4 } from 'three';
import { clamp, rng } from '../core/mathx.ts';
import type { Jolt } from '../physics/jolt.ts';
import type { BodyOwner, PhysBody } from '../physics/PhysBody.ts';
import { type Contact, Layer, type PhysicsWorld } from '../physics/PhysicsWorld.ts';
import * as shapes from '../physics/shapes.ts';
import { SURFACES, type Surface } from '../physics/surfaces.ts';
import { GeoBuilder } from '../render/GeoBuilder.ts';
import { createSurfaceMaterial } from '../render/SurfaceMaterial.ts';
import { CATALOG } from './catalog.ts';
import { bindAtlas, type PartSpec, type PropDef } from './kit.ts';
import { createPropAtlas } from './propAtlas.ts';
import type { Atlas } from './signage.ts';

/** Everything needed to make one kind of rigid object: collider, looks and what it breaks into. */
export interface Model {
  def: PropDef | null;
  /** Definition this is a fragment of, or the prop itself. */
  from: PropDef;
  label: string;
  surface: Surface;
  mass: number;
  shape: Jolt.Shape;
  /** Centre of mass in the authoring frame. */
  com: Vector3;
  solid: number;
  clear: number;
  solidGeo: BufferGeometry | null;
  clearGeo: BufferGeometry | null;
  min: Vector3;
  max: Vector3;
  radius: number;
  parts: { model: Model; at: Vector3; rot: Quaternion; shards: { model: Model; at: Vector3 }[]; brittle: boolean }[];
}

const _v = new Vector3();
const _w = new Vector3();
const _q = new Quaternion();
const _m = new Matrix4();
const _s = new Vector3();
const _c = new Color();
const _rgba = new Vector4();
const ONE = new Vector3(1, 1, 1);

/** One object in the world. Fragments are props too, so they can be picked up and thrown. */
export class Prop implements BodyOwner {
  readonly kind = 'prop';
  readonly model: Model;
  readonly body: PhysBody;
  solidId = -1;
  clearId = -1;
  health = 1;
  /** Loose bits are tidied away once there are too many. */
  loose = false;
  frozen = false;
  held = false;
  /** On a hook: fixed in place until touched. */
  hung = false;
  tint = '#ffffff';
  /** Drawn in front of the world, for things in the player's hands. */
  near = false;
  /** How much of somebody else is on it, 0..1. */
  blood = 0;
  age = 0;
  dying = -1;
  removed = false;
  /** Strongest blow this step. */
  blow = 0;
  readonly blowAt = new Vector3();
  readonly blowDir = new Vector3();
  lastTouch = -99;
  /** When the player threw it, until it hurts somebody. */
  thrown = -99;
  /** Which way it was thrown. */
  readonly heading = new Vector3();
  /** Seconds since a fuse was lit, or -1. */
  fuse = -1;
  private drawn = false;
  casterOn = false;
  /** Last correction before drawing, used to lock a held object to the camera. */
  adjust: ((pos: Vector3, quat: Quaternion) => void) | null = null;

  constructor(model: Model, body: PhysBody) {
    this.model = model;
    this.body = body;
  }
  get def(): PropDef | null {
    return this.model.def;
  }
  get label(): string {
    return this.model.label;
  }
  needsDraw(): boolean {
    if (this.body.active || this.dying >= 0 || this.adjust) {
      this.drawn = false;
      return true;
    }
    if (this.drawn) return false;
    this.drawn = true;
    return true;
  }
  redraw(): void {
    this.drawn = false;
  }
}

export interface SpawnOptions {
  tint?: string;
  velocity?: Vector3;
  frozen?: boolean;
  asleep?: boolean;
  loose?: boolean;
}

export interface BreakInfo {
  prop: Prop;
  def: PropDef;
  at: Vector3;
  dir: Vector3;
  /** How much harder than needed, 1 = just enough. */
  force: number;
  pieces: Prop[];
}

export class PropSystem {
  readonly group = new Group();
  readonly list = new Set<Prop>();
  readonly models = new Map<string, Model>();
  readonly material: MeshStandardMaterial & { time: { value: number } };
  readonly glass: MeshStandardMaterial & { time: { value: number } };
  readonly atlas: Atlas;
  private readonly world: PhysicsWorld;
  solid!: BatchedMesh;
  clear!: BatchedMesh;
  private readonly loose: Prop[] = [];
  private readonly struck = new Set<Prop>();
  maxLoose = 260;
  /** Creative mode can switch breakage off. */
  unbreakable = false;
  onBreak: (b: BreakInfo) => void = () => {};
  /** Somebody hit this on purpose. */
  onStruck: (p: Prop, impulse: number, dir: Vector3) => void = () => {};
  /** Explosives route here instead of simply falling apart. */
  onBoom: (p: Prop, at: Vector3) => void = () => {};

  constructor(world: PhysicsWorld, noise: Texture) {
    this.world = world;
    this.atlas = createPropAtlas();
    bindAtlas((n) => this.atlas.rect(n));
    this.material = createSurfaceMaterial({ noise, atlas: this.atlas.texture });
    this.glass = createSurfaceMaterial({ noise, transparent: true });
    this.glass.opacity = 0.3;
    this.glass.depthWrite = false;
    this.glass.envMapIntensity = 2.2;
    this.compileAll();
  }

  // ------------------------------------------------------------------- compile

  private compileAll(): void {
    const all: Model[] = [];
    for (const def of CATALOG) {
      const m = this.compile(def, all);
      this.models.set(def.id, m);
    }
    let sv = 0;
    let si = 0;
    let sg = 0;
    let cv = 0;
    let ci = 0;
    let cg = 0;
    for (const m of all) {
      if (m.solidGeo) {
        sv += m.solidGeo.attributes.position!.count;
        si += m.solidGeo.index!.count;
        sg++;
      }
      if (m.clearGeo) {
        cv += m.clearGeo.attributes.position!.count;
        ci += m.clearGeo.index!.count;
        cg++;
      }
    }
    this.solid = new BatchedMesh(1700, sv, si, this.material);
    this.clear = new BatchedMesh(700, Math.max(4, cv), Math.max(6, ci), this.glass);
    this.solid.castShadow = this.solid.receiveShadow = true;
    this.clear.castShadow = false;
    this.clear.receiveShadow = true;
    this.solid.sortObjects = false;
    this.solid.frustumCulled = this.clear.frustumCulled = false;
    this.solid.name = 'props';
    this.clear.name = 'glass';
    this.clear.renderOrder = 8;
    for (const m of all) {
      if (m.solidGeo) m.solid = this.solid.addGeometry(m.solidGeo);
      if (m.clearGeo) m.clear = this.clear.addGeometry(m.clearGeo);
      // Only whole props are ever drawn outside the batch (outlines, thumbnails).
      if (!m.def) m.solidGeo = m.clearGeo = null;
    }
    this.group.add(this.solid, this.clear);
    this.stats = { geometries: sg + cg, vertices: sv + cv };
  }
  stats = { geometries: 0, vertices: 0 };

  private compile(def: PropDef, all: Model[]): Model {
    // The whole prop first, to learn where its centre of mass is.
    const parts = def.parts.map((p) => ({ p, at: new Vector3(...p.at), rot: new Quaternion().setFromEuler(new Euler(...(p.rot ?? [0, 0, 0]), 'YXZ')) }));
    const pieces: shapes.ShapePart[] = [];
    let mass = 0;
    for (const { p, at, rot } of parts) {
      mass += p.mass;
      for (const s of this.partShapes(p)) pieces.push({ shape: s.shape, pos: s.pos.clone().applyQuaternion(rot).add(at), rot: rot.clone().multiply(s.rot) });
    }
    const probe = shapes.compound(pieces);
    const cm = probe.GetCenterOfMass();
    const com = new Vector3(cm.GetX(), cm.GetY(), cm.GetZ());
    probe.Release();
    const shape = shapes.compound(pieces.map((q) => ({ ...q, pos: q.pos.clone().sub(com) })));

    const g = new GeoBuilder();
    const c = new GeoBuilder();
    for (const { p } of parts) {
      const [x, y, z] = p.at;
      const [rx, ry, rz] = p.rot ?? [0, 0, 0];
      if (p.draw) {
        g.at(x - com.x, y - com.y, z - com.z, ry, rx, rz);
        p.draw(g);
      }
      if (p.clear) {
        c.at(x - com.x, y - com.y, z - com.z, ry, rx, rz);
        p.clear(c);
      }
    }
    const main = parts.reduce((a, b) => (b.p.mass > a.p.mass ? b : a)).p;
    const whole = this.model(def, def, def.label, main.surface, mass, shape, com, g, c, all);
    if (def.tough === undefined && !def.boom) return whole;

    for (const { p, at, rot } of parts) {
      const solo = parts.length === 1;
      const sh = this.partShapes(p);
      const pg = new GeoBuilder();
      const pc = new GeoBuilder();
      const single = shapes.compound(sh.map((s) => ({ shape: s.shape, pos: s.pos, rot: s.rot })));
      const pm = single.GetCenterOfMass();
      const off = new Vector3(pm.GetX(), pm.GetY(), pm.GetZ());
      single.Release();
      const pshape = shapes.compound(sh.map((s) => ({ shape: s.shape, pos: s.pos.clone().sub(off), rot: s.rot })));
      pg.at(-off.x, -off.y, -off.z);
      pc.at(-off.x, -off.y, -off.z);
      p.draw?.(pg);
      p.clear?.(pc);
      const label = solo ? def.label : `Bit of ${def.label.toLowerCase()}`;
      const pmodel = this.model(null, def, label, p.surface, p.mass, pshape, off, pg, pc, all);
      const shards: Model['parts'][number]['shards'] = [];
      if (p.shards) {
        const list = p.shards();
        const vol = list.reduce((a, s) => a + s.volume, 0) || 1;
        for (const s of list) {
          const sm = Math.max(0.004, (p.mass * s.volume) / vol);
          const hull = shapes.weighted({ k: 'hull', pts: s.points, round: 0.002 }, sm);
          if (!hull) continue;
          const sg = new GeoBuilder();
          s.draw(sg);
          const none = new GeoBuilder();
          shards.push({ model: this.model(null, def, 'Shard', p.surface, sm, hull, new Vector3(), p.clearShards ? none : sg, p.clearShards ? sg : none, all), at: s.at });
        }
      }
      whole.parts.push({
        model: pmodel,
        at: at.clone().add(off.clone().applyQuaternion(rot)).sub(com),
        rot,
        // Shards are authored around the part's own origin.
        shards: shards.map((s) => ({ model: s.model, at: s.at.clone().sub(off) })),
        brittle: !!p.brittle,
      });
    }
    return whole;
  }

  private readonly shapeCache = new Map<PartSpec, { shape: Jolt.Shape; pos: Vector3; rot: Quaternion }[]>();
  private partShapes(p: PartSpec): { shape: Jolt.Shape; pos: Vector3; rot: Quaternion }[] {
    let s = this.shapeCache.get(p);
    if (!s) {
      s = [];
      // Share the part's mass between its primitives by volume.
      const vols = p.shapes.map((x) => (x.k === 'box' ? 8 * x.h[0] * x.h[1] * x.h[2] : x.k === 'hull' ? 1 : x.k === 'ball' ? 4.19 * x.r ** 3 : 6.28 * x.r ** 2 * x.hh));
      const total = vols.reduce((a, b) => a + b, 0);
      p.shapes.forEach((x, i) => {
        const shape = shapes.weighted(x, (p.mass * vols[i]!) / total);
        if (shape) s!.push({ shape, pos: new Vector3(...(x.at ?? [0, 0, 0])), rot: new Quaternion().setFromEuler(new Euler(...(x.rot ?? [0, 0, 0]), 'YXZ')) });
      });
      this.shapeCache.set(p, s);
    }
    return s;
  }

  private model(def: PropDef | null, from: PropDef, label: string, surface: Surface, mass: number, shape: Jolt.Shape, com: Vector3, g: GeoBuilder, c: GeoBuilder, all: Model[]): Model {
    const solidGeo = g.idx.length ? g.build() : null;
    const clearGeo = c.idx.length ? c.build() : null;
    const min = new Vector3(Infinity, Infinity, Infinity);
    const max = new Vector3(-Infinity, -Infinity, -Infinity);
    let radius = 0;
    for (const x of [solidGeo, clearGeo]) {
      if (!x) continue;
      min.min(x.boundingBox!.min);
      max.max(x.boundingBox!.max);
      const p = x.attributes.position!.array;
      for (let i = 0; i < p.length; i += 3) radius = Math.max(radius, Math.hypot(p[i]!, p[i + 1]!, p[i + 2]!));
    }
    const m: Model = { def, from, label, surface, mass, shape, com, solid: -1, clear: -1, solidGeo, clearGeo, min, max, radius, parts: [] };
    all.push(m);
    return m;
  }

  // --------------------------------------------------------------------- spawn

  /** Height of the centre of mass above the base, for standing things on surfaces. */
  baseHeight(id: string): number {
    return -this.models.get(id)!.min.y;
  }

  /** `position` is the centre of mass. Use `stand` to place something on a surface. */
  spawn(id: string, position: Vector3, rotation: Quaternion, o: SpawnOptions = {}): Prop {
    const m = this.models.get(id);
    if (!m) throw new Error(`Unknown prop ${id}`);
    const tints = m.from.tints;
    return this.create(m, position, rotation, { ...o, tint: o.tint ?? (tints ? rng.pick(tints) : '#ffffff') });
  }

  stand(id: string, x: number, y: number, z: number, yaw = 0, o: SpawnOptions = {}): Prop {
    _v.set(x, y + this.baseHeight(id) + 0.004, z);
    return this.spawn(id, _v.clone(), _q.setFromAxisAngle(_w.set(0, 1, 0), yaw).clone(), o);
  }

  private create(m: Model, position: Vector3, rotation: Quaternion, o: SpawnOptions): Prop {
    const d = m.from;
    const small = m.radius < 0.075 || m.mass < 0.12;
    const debris = !m.def && small;
    const body = this.world.addBody({
      shape: m.shape,
      position,
      rotation,
      layer: debris ? Layer.Debris : Layer.Prop,
      surface: m.surface,
      mass: m.mass,
      friction: m.def ? d.friction : undefined,
      restitution: m.def ? d.restitution : undefined,
      linearDamping: d.linearDamping ?? (debris ? 0.12 : 0.05),
      angularDamping: d.angularDamping ?? (debris ? 0.3 : 0.18),
      // Fast, thin things must not slip through walls.
      ccd: !debris && m.radius < 0.45,
      asleep: o.asleep,
      maxAngularVelocity: 26,
    });
    const p = new Prop(m, body);
    body.owner = p;
    p.tint = o.tint ?? '#ffffff';
    p.loose = !!o.loose || !m.def;
    if (m.solid >= 0) p.solidId = this.solid.addInstance(m.solid);
    if (m.clear >= 0) p.clearId = this.clear.addInstance(m.clear);
    this.paint(p);
    if (o.velocity) body.setVelocity(o.velocity);
    if (o.frozen) this.freeze(p, true);
    this.list.add(p);
    if (p.loose) {
      this.loose.push(p);
      this.tidy();
    }
    this.place(p, 1);
    return p;
  }

  unhook(p: Prop): void {
    if (!p.hung) return;
    p.hung = false;
    this.unhooked.push(p);
  }
  private readonly unhooked: Prop[] = [];

  freeze(p: Prop, on: boolean): void {
    p.frozen = on;
    p.body.setFrozen(on);
    p.redraw();
  }

  private tidy(): void {
    let live = 0;
    for (const p of this.loose) if (p.dying < 0) live++;
    for (const p of this.loose) {
      if (live <= this.maxLoose) break;
      if (p.dying >= 0 || p.held) continue;
      p.dying = 0;
      live--;
    }
  }

  remove(p: Prop): void {
    if (p.removed) return;
    p.removed = true;
    this.list.delete(p);
    const i = this.loose.indexOf(p);
    if (i >= 0) this.loose.splice(i, 1);
    if (p.solidId >= 0) this.solid.deleteInstance(p.solidId);
    if (p.clearId >= 0) this.clear.deleteInstance(p.clearId);
    this.world.removeBody(p.body);
  }

  clearAll(): void {
    for (const p of [...this.list]) this.remove(p);
    this.loose.length = 0;
    this.struck.clear();
  }

  get looseCount(): number {
    return this.loose.length;
  }
  /** Whole objects, not counting fragments. */
  get wholeCount(): number {
    return this.list.size - this.loose.length;
  }

  // -------------------------------------------------------------------- damage

  /** Records an impact; breaking happens after all contacts of the step are read. */
  onContact(c: Contact): void {
    for (const [self, other, sign] of [
      [c.a, c.b, -1],
      [c.b, c.a, 1],
    ] as const) {
      const o = self.owner;
      if (!o || o.kind !== 'prop') continue;
      const p = o as Prop;
      if (p.hung && c.impulse > 2) this.unhook(p);
      const d = p.def;
      if (!d || d.tough === undefined) continue;
      const j = c.impulse * (0.5 + 0.5 * SURFACES[other.surface].hardness);
      if (j <= p.blow) continue;
      p.blow = j;
      p.blowAt.copy(c.point);
      p.blowDir.copy(c.normal).multiplyScalar(sign);
      this.struck.add(p);
    }
  }

  /** Deliberate damage from a fist, a bat or an explosion. */
  strike(p: Prop, at: Vector3, dir: Vector3, impulse: number): void {
    this.unhook(p);
    if (!p.removed) this.onStruck(p, impulse, dir);
    if (p.removed || !p.def || p.def.tough === undefined || impulse <= p.blow) return;
    p.blow = impulse;
    p.blowAt.copy(at);
    p.blowDir.copy(dir);
    this.struck.add(p);
  }

  /** Fixed step: resolves breakage and ageing. */
  step(dt: number): void {
    while (this.unhooked.length) {
      const p = this.unhooked.pop()!;
      if (!p.removed) this.freeze(p, false);
    }
    if (this.struck.size) {
      const list = [...this.struck];
      this.struck.clear();
      for (const p of list) {
        const j = p.blow;
        p.blow = 0;
        if (p.removed || !p.def || this.unbreakable) continue;
        const f = j / p.def.tough!;
        // Taps do nothing; repeated solid knocks wear it down.
        if (f < 0.22) continue;
        p.health -= f;
        if (p.health <= 0) this.shatter(p, p.blowAt, p.blowDir, Math.max(1, f));
      }
    }
    for (const p of this.list) {
      p.age += dt;
      if (p.dying >= 0) {
        p.dying += dt;
        if (p.dying > 0.45) this.remove(p);
        continue;
      }
      // Anything squeezed through a wall comes back, or is written off if it was only a piece.
      const at = p.body.pos;
      if (Math.abs(at.x) > 10.45 || Math.abs(at.z) > 7.95 || at.y < -0.8) {
        if (p.def && !p.held) {
          p.body.teleport(new Vector3(clamp(at.x, -9, 9), 1.2, clamp(at.z, -6.5, 6.5)), p.body.quat);
          p.body.setVelocity(_v.set(0, 0, 0));
        } else if (!p.held) this.remove(p);
        continue;
      }
      if (p.fuse >= 0) {
        p.fuse -= dt;
        if (p.fuse < 0) {
          this.onBoom(p, p.body.pos.clone());
          continue;
        }
      }
      if (p.def?.casters && p.body.active && !p.frozen) {
        const up = _v.set(0, 1, 0).applyQuaternion(p.body.quat).y;
        const roll = up > 0.94 && !p.held;
        if (roll !== p.casterOn) {
          p.casterOn = roll;
          p.body.setFriction(roll ? 0.012 : 0.6);
        }
      }
      if (p.body.pos.y < -6 || Math.abs(p.body.pos.x) > 40 || Math.abs(p.body.pos.z) > 40) this.remove(p);
    }
  }

  /** Falls apart into its real components, and brittle ones into shards. */
  shatter(p: Prop, at: Vector3, dir: Vector3, force: number): void {
    if (p.removed) return;
    const def = p.def;
    if (!def) return;
    if (def.boom) {
      if (p.fuse < 0) p.fuse = def.boom.kind === 'foam' ? 0.02 : 0.05;
      return;
    }
    const m = p.model;
    const b = p.body;
    const pos = b.pos.clone();
    const rot = b.quat.clone();
    const vel = b.vel.clone();
    const spin = b.angVel.clone();
    const tint = p.tint;
    const spot = at.clone();
    const push = dir.clone();
    this.remove(p);
    const k = clamp(force, 1, 3.2);
    const pieces: Prop[] = [];
    const burst = (piece: Prop): void => {
      const r = _v.copy(piece.body.pos).sub(pos);
      const v = _w.copy(spin).cross(r).add(vel).multiplyScalar(0.8);
      const away = piece.body.pos.clone().sub(spot);
      const d = away.length() + 0.08;
      away.divideScalar(d);
      const near = 1 / (1 + d * 2.2);
      const light = clamp(1.2 / Math.sqrt(piece.model.mass + 0.12), 0.35, 1.7);
      v.addScaledVector(away, k * (0.45 + 1.5 * near) * light);
      v.addScaledVector(push, k * 1.5 * near * light);
      v.y += rng.range(0.1, 0.7) * k * light;
      piece.body.setVelocity(v);
      piece.body.setAngularVelocity(_v.set(rng.range(-1, 1), rng.range(-1, 1), rng.range(-1, 1)).multiplyScalar(3.4 * k * light));
      pieces.push(piece);
    };
    for (const part of m.parts) {
      const wp = part.at.clone().applyQuaternion(rot).add(pos);
      const wq = rot.clone().multiply(part.rot);
      if (part.shards.length && (part.brittle || force > 1.75)) {
        for (const s of part.shards) burst(this.create(s.model, s.at.clone().applyQuaternion(wq).add(wp), wq, { tint, loose: true }));
      } else burst(this.create(part.model, wp, wq, { tint, loose: true }));
    }
    for (const s of def.spill ?? []) {
      for (let i = 0; i < s.count; i++) {
        const q = new Vector3(rng.range(m.min.x, m.max.x) * 0.7, rng.range(m.min.y * 0.6, m.max.y * 0.8), rng.range(0, m.max.z) + 0.05).applyQuaternion(rot).add(pos);
        const x = this.spawn(s.id, q, new Quaternion().setFromEuler(new Euler(rng.range(0, 6), rng.range(0, 6), 0)), { loose: true });
        burst(x);
      }
    }
    this.onBreak({ prop: p, def, at: spot, dir: push, force, pieces });
  }

  // -------------------------------------------------------------------- render

  private place(p: Prop, alpha: number): void {
    p.body.sample(alpha, _v, _q);
    p.adjust?.(_v, _q);
    _s.copy(ONE);
    if (p.dying >= 0) _s.setScalar(Math.max(0.001, 1 - p.dying / 0.45));
    _m.compose(_v, _q, _s);
    if (p.solidId >= 0) this.solid.setMatrixAt(p.solidId, _m);
    if (p.clearId >= 0) this.clear.setMatrixAt(p.clearId, _m);
  }

  setTint(p: Prop, tint: string): void {
    p.tint = tint;
    this.paint(p);
  }

  setNear(p: Prop, near: boolean): void {
    if (p.near === near || p.removed) return;
    p.near = near;
    this.paint(p);
  }

  /** Gets blood on something. */
  bloody(p: Prop, amount: number): void {
    if (p.removed || p.blood >= 1) return;
    p.blood = Math.min(1, p.blood + amount);
    this.paint(p);
  }

  /** The mop. */
  wash(): void {
    for (const p of this.list) {
      if (!p.blood) continue;
      p.blood = 0;
      this.paint(p);
    }
  }

  /** Instance colour; the alpha channel tells the shader what is in the player's hands. */
  private paint(p: Prop): void {
    _c.set(p.tint);
    _rgba.set(_c.r, _c.g, _c.b, (p.near ? 2 : 1) + 0.4 * p.blood);
    if (p.solidId >= 0) this.solid.setColorAt(p.solidId, _rgba);
    if (p.clearId >= 0) this.clear.setColorAt(p.clearId, _rgba);
  }

  render(alpha: number, time: number): void {
    this.material.time.value = time;
    for (const p of this.list) if (p.needsDraw()) this.place(p, alpha);
  }
}

/** The prop a body belongs to, if any. */
export function propOf(b: PhysBody | null | undefined): Prop | null {
  const o = b?.owner;
  return o && o.kind === 'prop' ? (o as Prop) : null;
}
