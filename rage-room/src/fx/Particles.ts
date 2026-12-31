import {
  AddEquation,
  BoxGeometry,
  BufferAttribute,
  BufferGeometry,
  Color,
  CustomBlending,
  DoubleSide,
  FrontSide,
  DynamicDrawUsage,
  IcosahedronGeometry,
  InstancedBufferAttribute,
  InstancedMesh,
  Matrix4,
  Mesh,
  MeshStandardMaterial,
  OneFactor,
  OneMinusSrcAlphaFactor,
  Quaternion,
  ShaderMaterial,
  type Texture,
  InstancedBufferGeometry,
  Vector3,
} from 'three';
import { clamp, clamp01 } from '../core/mathx.ts';
import { Layer, makeHit, type PhysicsWorld } from '../physics/PhysicsWorld.ts';
import type { PhysBody } from '../physics/PhysBody.ts';

const _zero = new Matrix4().makeScale(0, 0, 0);
const _m = new Matrix4();
const _p = new Vector3();
const _s = new Vector3();
const _d = new Vector3();
const _q = new Quaternion();
const _q2 = new Quaternion();
const _y = new Vector3(0, 1, 0);
const _down = new Vector3(0, -1, 0);
const _hit = makeHit();

// ------------------------------------------------------------------------ drops

const DROPS = 760;
interface Drop {
  live: boolean;
  p: Vector3;
  v: Vector3;
  size: number;
  age: number;
  /** Seconds until it lands, once a surface has been found ahead. */
  land: number;
  at: Vector3;
  n: Vector3;
  body: PhysBody | null;
  scan: number;
}

/** Ballistic liquid. Each drop looks ahead along its path and leaves a mark where it lands. */
export class Drops {
  readonly mesh: InstancedMesh;
  private readonly list: Drop[] = [];
  private next = 0;
  private live = 0;
  private readonly world: PhysicsWorld;
  onLand: (at: Vector3, normal: Vector3, vel: Vector3, size: number, body: PhysBody | null) => void = () => {};

  constructor(world: PhysicsWorld) {
    this.world = world;
    const g = new IcosahedronGeometry(1, 1);
    this.mesh = new InstancedMesh(g, new MeshStandardMaterial({ color: '#8f0810', roughness: 0.16, metalness: 0 }), DROPS);
    this.mesh.instanceMatrix.setUsage(DynamicDrawUsage);
    this.mesh.frustumCulled = false;
    this.mesh.castShadow = false;
    this.mesh.receiveShadow = true;
    for (let i = 0; i < DROPS; i++) {
      this.list.push({ live: false, p: new Vector3(), v: new Vector3(), size: 0, age: 0, land: -1, at: new Vector3(), n: new Vector3(), body: null, scan: 0 });
      this.mesh.setMatrixAt(i, _zero);
    }
  }

  get material(): MeshStandardMaterial {
    return this.mesh.material as MeshStandardMaterial;
  }

  add(p: Vector3, v: Vector3, size: number): void {
    const d = this.list[this.next]!;
    this.next = (this.next + 1) % DROPS;
    if (!d.live) this.live++;
    d.live = true;
    d.p.copy(p);
    d.v.copy(v);
    d.size = size;
    d.age = 0;
    d.land = -1;
    d.scan = 0;
    d.body = null;
  }

  step(dt: number, gravity: number): void {
    if (!this.live) return;
    for (const d of this.list) {
      if (!d.live) continue;
      d.age += dt;
      d.v.y += gravity * dt;
      d.v.multiplyScalar(1 - 0.35 * dt);
      if (d.land >= 0) {
        d.land -= dt;
        if (d.land <= 0) {
          this.finish(d);
          if (!d.body?.removed) this.onLand(d.at, d.n, d.v, d.size, d.body);
          continue;
        }
      } else if (--d.scan < 0) {
        // Look three steps ahead, so each drop costs a third of a ray per step.
        d.scan = 2;
        const speed = d.v.length();
        const reach = speed * dt * 3 + 0.03;
        if (speed > 0.01 && this.world.raycast(d.p, _d.copy(d.v).divideScalar(speed), reach, Layer.QuerySolid, _hit)) {
          d.at.copy(_hit.point);
          d.n.copy(_hit.normal);
          d.body = _hit.body;
          d.land = _hit.distance / speed;
        }
      }
      d.p.addScaledVector(d.v, dt);
      if (d.age > 5 || d.p.y < -2) this.finish(d);
    }
  }

  private finish(d: Drop): void {
    d.live = false;
    this.live--;
  }

  private shown = 0;
  render(lead: number): void {
    let i = 0;
    for (const d of this.list) {
      if (!d.live) continue;
      const v = d.v.length();
      _p.copy(d.p).addScaledVector(d.v, lead);
      const stretch = clamp(1 + v * 0.16, 1, 2.6);
      _q.setFromUnitVectors(_y, _d.copy(d.v).divideScalar(v || 1));
      const thin = d.size / Math.sqrt(stretch);
      _m.compose(_p, _q, _s.set(thin, d.size * stretch, thin));
      this.mesh.setMatrixAt(i++, _m);
    }
    this.mesh.count = i;
    this.mesh.visible = i > 0;
    if (i || this.shown) this.mesh.instanceMatrix.needsUpdate = true;
    this.shown = i;
  }

  clear(): void {
    for (const d of this.list) d.live = false;
    this.live = 0;
  }
  get count(): number {
    return this.live;
  }
}

// ------------------------------------------------------------------------ puffs

const PUFFS = 420;
export interface PuffSpec {
  at: Vector3;
  vel?: Vector3;
  size: number;
  /** Final size as a multiple of the first. */
  grow?: number;
  life: number;
  color: Color;
  alpha: number;
  /** Atlas cell: 0/1 smoke, 2 ring, 3 star. */
  cell?: number;
  /** 0 = opaque smoke, 1 = pure light. */
  glow?: number;
  /** Extra brightness of the glow, for bloom. */
  heat?: number;
  drag?: number;
  rise?: number;
  spin?: number;
  /** Cool from glowing to dark smoke over the lifetime. */
  cool?: boolean;
}
interface Puff {
  live: boolean;
  p: Vector3;
  v: Vector3;
  size: number;
  grow: number;
  age: number;
  life: number;
  color: Color;
  alpha: number;
  cell: number;
  glow: number;
  heat: number;
  drag: number;
  rise: number;
  rot: number;
  spin: number;
  cool: boolean;
}

/** Soft camera-facing sprites: dust, smoke, fire, flashes. One draw call, premultiplied. */
export class Puffs {
  readonly mesh: Mesh<InstancedBufferGeometry, ShaderMaterial>;
  private readonly list: Puff[] = [];
  private next = 0;
  private readonly a: InstancedBufferAttribute;
  private readonly b: InstancedBufferAttribute;
  private readonly c: InstancedBufferAttribute;

  constructor(atlas: Texture) {
    const g = new InstancedBufferGeometry();
    g.setAttribute('position', new BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3));
    g.setIndex([0, 1, 2, 0, 2, 3]);
    this.a = new InstancedBufferAttribute(new Float32Array(PUFFS * 4), 4);
    this.b = new InstancedBufferAttribute(new Float32Array(PUFFS * 4), 4);
    this.c = new InstancedBufferAttribute(new Float32Array(PUFFS * 4), 4);
    for (const x of [this.a, this.b, this.c]) x.setUsage(DynamicDrawUsage);
    g.setAttribute('aPos', this.a);
    g.setAttribute('aCol', this.b);
    g.setAttribute('aMisc', this.c);
    g.instanceCount = 0;
    const m = new ShaderMaterial({
      uniforms: { uAtlas: { value: atlas } },
      vertexShader: /* glsl */ `
attribute vec4 aPos; attribute vec4 aCol; attribute vec4 aMisc;
varying vec2 vUv; varying vec4 vCol; varying vec2 vMisc; varying float vNear;
void main() {
  vec4 mv = viewMatrix * vec4(aPos.xyz, 1.0);
  float s = sin(aMisc.x); float c = cos(aMisc.x);
  mv.xy += mat2(c, s, -s, c) * position.xy * aPos.w;
  vec2 cell = vec2(mod(aMisc.y, 2.0), floor(aMisc.y * 0.5));
  vUv = (cell + position.xy * 0.49 + 0.5) * 0.5;
  vCol = aCol; vMisc = aMisc.zw;
  // Fade out instead of popping when the camera flies through.
  vNear = smoothstep(0.12, 0.7, -mv.z);
  gl_Position = projectionMatrix * mv;
}`,
      fragmentShader: /* glsl */ `
uniform sampler2D uAtlas;
varying vec2 vUv; varying vec4 vCol; varying vec2 vMisc; varying float vNear;
void main() {
  float a = texture2D(uAtlas, vUv).a * vCol.a * vNear;
  if (a < 0.003) discard;
  gl_FragColor = vec4(vCol.rgb * a * vMisc.y, a * (1.0 - vMisc.x));
}`,
      transparent: true,
      depthWrite: false,
      blending: CustomBlending,
      blendEquation: AddEquation,
      blendSrc: OneFactor,
      blendDst: OneMinusSrcAlphaFactor,
      side: DoubleSide,
      toneMapped: false,
    });
    this.mesh = new Mesh(g, m);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 12;
    this.mesh.name = 'puffs';
    for (let i = 0; i < PUFFS; i++) {
      this.list.push({ live: false, p: new Vector3(), v: new Vector3(), size: 0, grow: 1, age: 0, life: 1, color: new Color(), alpha: 1, cell: 0, glow: 0, heat: 1, drag: 2, rise: 0, rot: 0, spin: 0, cool: false });
    }
  }

  add(o: PuffSpec): void {
    const f = this.list[this.next]!;
    this.next = (this.next + 1) % PUFFS;
    f.live = true;
    f.p.copy(o.at);
    if (o.vel) f.v.copy(o.vel);
    else f.v.set(0, 0, 0);
    f.size = o.size;
    f.grow = o.grow ?? 2.4;
    f.age = 0;
    f.life = o.life;
    f.color.copy(o.color);
    f.alpha = o.alpha;
    f.cell = o.cell ?? (Math.random() < 0.5 ? 0 : 1);
    f.glow = o.glow ?? 0;
    f.heat = o.heat ?? 1;
    f.drag = o.drag ?? 2.6;
    f.rise = o.rise ?? 0;
    f.rot = Math.random() * 6.283;
    f.spin = o.spin ?? (Math.random() - 0.5) * 1.2;
    f.cool = o.cool ?? false;
  }

  render(dt: number): void {
    let i = 0;
    for (const f of this.list) {
      if (!f.live) continue;
      f.age += dt;
      if (f.age >= f.life) {
        f.live = false;
        continue;
      }
      const t = f.age / f.life;
      f.v.multiplyScalar(Math.exp(-f.drag * dt));
      f.v.y += f.rise * dt;
      f.p.addScaledVector(f.v, dt);
      f.rot += f.spin * dt;
      const k = 1 - (1 - t) ** 2.4;
      this.a.setXYZW(i, f.p.x, f.p.y, f.p.z, f.size * (1 + (f.grow - 1) * k));
      const fade = f.glow > 0.9 && !f.cool ? (1 - t) ** 2 : clamp01(t * 9) * (1 - t) ** 1.3;
      let glow = f.glow;
      let heat = f.heat;
      let r = f.color.r;
      let g = f.color.g;
      let b = f.color.b;
      if (f.cool) {
        // Fireball to soot.
        const h = clamp01(1 - t * 2.3);
        glow *= h;
        heat = 0.2 + (f.heat - 0.2) * h * h;
        g *= 0.35 + 0.65 * h;
        b *= 0.25 + 0.75 * h;
        const soot = 1 - h;
        r = r * h + 0.11 * soot;
        g = g * h + 0.1 * soot;
        b = b * h + 0.1 * soot;
        heat = heat * h + soot;
      }
      this.b.setXYZW(i, r, g, b, f.alpha * fade);
      this.c.setXYZW(i, f.rot, f.cell, glow, heat);
      i++;
    }
    this.mesh.geometry.instanceCount = i;
    this.mesh.visible = i > 0;
    if (i) for (const x of [this.a, this.b, this.c]) x.needsUpdate = true;
  }

  clear(): void {
    for (const f of this.list) f.live = false;
  }
}

// ----------------------------------------------------------------------- sparks

const SPARKS = 420;
interface Spark {
  live: boolean;
  p: Vector3;
  v: Vector3;
  age: number;
  life: number;
  size: number;
  floor: number;
}

/** Hot streaks. Additive, stretched along their velocity, bouncing once or twice. */
export class Sparks {
  readonly mesh: Mesh<InstancedBufferGeometry, ShaderMaterial>;
  private readonly list: Spark[] = [];
  private next = 0;
  private readonly a: InstancedBufferAttribute;
  private readonly b: InstancedBufferAttribute;

  constructor() {
    const g = new InstancedBufferGeometry();
    g.setAttribute('position', new BufferAttribute(new Float32Array([-1, 0, 0, 1, 0, 0, 1, 1, 0, -1, 1, 0]), 3));
    g.setIndex([0, 1, 2, 0, 2, 3]);
    this.a = new InstancedBufferAttribute(new Float32Array(SPARKS * 4), 4);
    this.b = new InstancedBufferAttribute(new Float32Array(SPARKS * 4), 4);
    this.a.setUsage(DynamicDrawUsage);
    this.b.setUsage(DynamicDrawUsage);
    g.setAttribute('aPos', this.a);
    g.setAttribute('aVel', this.b);
    g.instanceCount = 0;
    const m = new ShaderMaterial({
      vertexShader: /* glsl */ `
attribute vec4 aPos; attribute vec4 aVel;
varying vec2 vUv; varying float vHeat;
void main() {
  vec4 head = viewMatrix * vec4(aPos.xyz, 1.0);
  vec4 tail = viewMatrix * vec4(aPos.xyz - aVel.xyz, 1.0);
  vec2 dir = head.xy / max(0.05, -head.z) - tail.xy / max(0.05, -tail.z);
  float l = length(dir);
  dir = l > 1e-5 ? dir / l : vec2(0.0, 1.0);
  vec4 p = mix(tail, head, position.y);
  p.xy += vec2(-dir.y, dir.x) * position.x * aPos.w * (0.4 + 0.6 * position.y);
  vUv = vec2(position.x, position.y); vHeat = aVel.w;
  gl_Position = projectionMatrix * p;
}`,
      fragmentShader: /* glsl */ `
varying vec2 vUv; varying float vHeat;
void main() {
  float a = (1.0 - vUv.x * vUv.x) * smoothstep(0.0, 0.5, vUv.y);
  vec3 c = mix(vec3(1.0, 0.16, 0.02), vec3(1.0, 0.82, 0.5), vHeat * vHeat);
  gl_FragColor = vec4(c * a * (0.6 + 5.0 * vHeat), 0.0);
}`,
      transparent: true,
      depthWrite: false,
      blending: CustomBlending,
      blendEquation: AddEquation,
      blendSrc: OneFactor,
      blendDst: OneMinusSrcAlphaFactor,
      toneMapped: false,
      side: DoubleSide,
    });
    this.mesh = new Mesh(g, m);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 13;
    this.mesh.name = 'sparks';
    for (let i = 0; i < SPARKS; i++) this.list.push({ live: false, p: new Vector3(), v: new Vector3(), age: 0, life: 1, size: 0.002, floor: 0 });
  }

  add(p: Vector3, v: Vector3, life: number, size: number, floor: number): void {
    const s = this.list[this.next]!;
    this.next = (this.next + 1) % SPARKS;
    s.live = true;
    s.p.copy(p);
    s.v.copy(v);
    s.age = 0;
    s.life = life;
    s.size = size;
    s.floor = floor;
  }

  render(dt: number, gravity: number): void {
    let i = 0;
    for (const s of this.list) {
      if (!s.live) continue;
      s.age += dt;
      if (s.age >= s.life) {
        s.live = false;
        continue;
      }
      s.v.y += gravity * dt;
      s.v.multiplyScalar(Math.exp(-0.9 * dt));
      s.p.addScaledVector(s.v, dt);
      if (s.p.y < s.floor + 0.006 && s.v.y < 0) {
        s.p.y = s.floor + 0.006;
        s.v.y *= -0.42;
        s.v.x *= 0.62;
        s.v.z *= 0.62;
      }
      const heat = 1 - s.age / s.life;
      this.a.setXYZW(i, s.p.x, s.p.y, s.p.z, s.size);
      this.b.setXYZW(i, s.v.x * 0.026, s.v.y * 0.026, s.v.z * 0.026, heat);
      i++;
    }
    this.mesh.geometry.instanceCount = i;
    this.mesh.visible = i > 0;
    if (i) this.a.needsUpdate = this.b.needsUpdate = true;
  }

  clear(): void {
    for (const s of this.list) s.live = false;
  }
}

// ------------------------------------------------------------------------- bits

export type BitKind = 'chunk' | 'sheet' | 'gib';
interface Bit {
  live: boolean;
  p: Vector3;
  v: Vector3;
  q: Quaternion;
  w: Vector3;
  s: Vector3;
  age: number;
  life: number;
  floor: number;
  drag: number;
  flutter: number;
  phase: number;
  rest: boolean;
}

/** Small lit debris without physics bodies: chips, splinters, paper, feathers. */
export class Bits {
  readonly mesh: InstancedMesh;
  private readonly list: Bit[] = [];
  private readonly max: number;
  private next = 0;
  private live = 0;
  private readonly sheet: boolean;

  constructor(kind: BitKind, max: number) {
    this.max = max;
    this.sheet = kind === 'sheet';
    let g: BufferGeometry;
    if (kind === 'sheet') {
      // A slightly curled rectangle.
      g = new BufferGeometry();
      const pos: number[] = [];
      const nrm: number[] = [];
      const idx: number[] = [];
      for (let i = 0; i <= 3; i++) {
        const x = i / 3 - 0.5;
        const y = 0.22 * x * x * 2;
        for (const z of [-0.5, 0.5]) {
          pos.push(x, y, z);
          const n = new Vector3(-0.88 * x, 1, 0).normalize();
          nrm.push(n.x, n.y, n.z);
        }
        if (i < 3) idx.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2);
      }
      g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3));
      g.setAttribute('normal', new BufferAttribute(new Float32Array(nrm), 3));
      g.setIndex(idx);
    } else if (kind === 'gib') {
      // A lump of something that used to be attached to something else.
      g = new IcosahedronGeometry(0.6, 3);
      const p = g.attributes.position!;
      for (let i = 0; i < p.count; i++) {
        const x = p.getX(i);
        const y = p.getY(i);
        const z = p.getZ(i);
        const k = 1 + 0.3 * Math.sin(x * 9.1 + y * 5.3) + 0.26 * Math.sin(y * 8.7 - z * 6.1 + 1.3) + 0.17 * Math.sin(z * 17 + x * 13) + 0.1 * Math.sin(y * 29 + z * 23);
        p.setXYZ(i, x * k, y * k * 0.8, z * k);
      }
      g.computeVertexNormals();
    } else {
      g = new BoxGeometry(1, 1, 1);
      // Knock the corners about so chips never look like dice.
      const p = g.attributes.position!;
      for (let i = 0; i < p.count; i++) {
        const x = p.getX(i);
        const y = p.getY(i);
        const z = p.getZ(i);
        const h = Math.sin(x * 12.9 + y * 78.2 + z * 37.7) * 0.22;
        p.setXYZ(i, x * (1 + h), y * (1 - h * 0.8), z * (1 + h * 0.6));
      }
      g.computeVertexNormals();
    }
    const m = new MeshStandardMaterial({ roughness: kind === 'gib' ? 0.32 : 0.75, side: kind === 'sheet' ? DoubleSide : FrontSide });
    this.mesh = new InstancedMesh(g, m, max);
    this.mesh.instanceMatrix.setUsage(DynamicDrawUsage);
    this.mesh.frustumCulled = false;
    this.mesh.receiveShadow = true;
    this.mesh.castShadow = false;
    this.mesh.name = `bits-${kind}`;
    const c = new Color('#fff');
    for (let i = 0; i < max; i++) {
      this.list.push({ live: false, p: new Vector3(), v: new Vector3(), q: new Quaternion(), w: new Vector3(), s: new Vector3(1, 1, 1), age: 0, life: 1, floor: 0, drag: 0.4, flutter: 0, phase: 0, rest: false });
      this.mesh.setMatrixAt(i, _zero);
      this.mesh.setColorAt(i, c);
    }
    this.mesh.instanceColor!.setUsage(DynamicDrawUsage);
  }

  add(p: Vector3, v: Vector3, size: Vector3, color: Color, life: number, floor: number, flutter = 0): void {
    const i = this.next;
    const b = this.list[i]!;
    this.next = (i + 1) % this.max;
    if (!b.live) this.live++;
    b.live = true;
    b.rest = false;
    b.p.copy(p);
    b.v.copy(v);
    b.s.copy(size);
    b.q.set(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).normalize();
    b.w.set(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).multiplyScalar(flutter ? 9 : 26);
    b.age = 0;
    b.life = life * (0.8 + Math.random() * 0.4);
    b.floor = floor;
    b.flutter = flutter;
    b.drag = flutter ? 2.6 : 0.35;
    b.phase = Math.random() * 6.283;
    this.mesh.setColorAt(i, color);
    this.mesh.instanceColor!.needsUpdate = true;
  }

  render(dt: number, gravity: number): void {
    if (!this.live) {
      this.mesh.visible = false;
      return;
    }
    this.mesh.visible = true;
    let dirty = false;
    for (let i = 0; i < this.max; i++) {
      const b = this.list[i]!;
      if (!b.live) continue;
      b.age += dt;
      const left = b.life - b.age;
      if (left <= 0) {
        b.live = false;
        this.live--;
        this.mesh.setMatrixAt(i, _zero);
        dirty = true;
        continue;
      }
      if (b.rest && left > 1.2) continue;
      if (!b.rest) {
        b.v.y += gravity * (b.flutter ? 0.42 : 1) * dt;
        const k = Math.exp(-b.drag * dt);
        b.v.multiplyScalar(k);
        if (b.flutter) {
          // Paper slips sideways as it falls.
          const t = b.age * 3.4 + b.phase;
          b.v.x += Math.sin(t) * 3.2 * b.flutter * dt;
          b.v.z += Math.cos(t * 0.83) * 3.2 * b.flutter * dt;
        }
        b.p.addScaledVector(b.v, dt);
        const wl = b.w.length();
        if (wl > 0.01) b.q.premultiply(_q.setFromAxisAngle(_d.copy(b.w).divideScalar(wl), wl * dt));
        const x = Math.abs(b.p.x);
        const z = Math.abs(b.p.z);
        if (x > 9.95) {
          b.p.x = Math.sign(b.p.x) * 9.95;
          b.v.x *= -0.3;
        }
        if (z > 7.45) {
          b.p.z = Math.sign(b.p.z) * 7.45;
          b.v.z *= -0.3;
        }
        const h = b.floor + (this.sheet ? 0.004 : Math.min(b.s.x, b.s.y, b.s.z) * 0.5);
        if (b.p.y < h) {
          b.p.y = h;
          if (b.v.y < -1.1 && !b.flutter) {
            b.v.y *= -0.32;
            b.v.x *= 0.6;
            b.v.z *= 0.6;
            b.w.multiplyScalar(0.55);
          } else {
            b.v.y = 0;
            b.v.x *= 0.72;
            b.v.z *= 0.72;
            b.w.multiplyScalar(0.7);
            // Settle onto the flattest side.
            _d.copy(_y).applyQuaternion(b.q);
            if (_d.y < 0) _d.negate();
            _q2.setFromUnitVectors(_d, _y);
            b.q.premultiply(_q.identity().slerp(_q2, 1 - Math.exp(-14 * dt)));
            if (Math.abs(b.v.x) + Math.abs(b.v.z) < 0.05 && _d.y > 0.995) b.rest = true;
          }
        }
      }
      _s.copy(b.s).multiplyScalar(clamp01(left / 1.2));
      this.mesh.setMatrixAt(i, _m.compose(b.p, b.q, _s));
      dirty = true;
    }
    if (dirty) this.mesh.instanceMatrix.needsUpdate = true;
  }

  clear(): void {
    this.list.forEach((b, i) => {
      b.live = false;
      this.mesh.setMatrixAt(i, _zero);
    });
    this.live = 0;
    this.mesh.instanceMatrix.needsUpdate = true;
  }
}

/** Height of whatever is below a point, for debris without collision. */
export function floorUnder(world: PhysicsWorld, p: Vector3): number {
  _p.copy(p).setY(p.y + 0.05);
  return world.raycast(_p, _down, 8, Layer.QueryStatic, _hit) ? _hit.point.y : 0;
}
