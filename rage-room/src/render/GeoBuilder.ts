import { BufferAttribute, BufferGeometry, CatmullRomCurve3, Color, Euler, Matrix3, Matrix4, Quaternion, Vector3 } from 'three';

/** Pattern ids understood by the surface shader. */
export const Pat = {
  Plain: 0,
  Painted: 1,
  Wood: 2,
  Cardboard: 3,
  Brushed: 4,
  Atlas: 5,
  Screen: 6,
  Fabric: 7,
  Ceramic: 8,
  Concrete: 9,
  Rubber: 10,
  Drywall: 11,
  Floor: 20,
  Block: 21,
  Corrugated: 22,
  Tread: 23,
} as const;

export interface Skin {
  color?: string | Color;
  rough?: number;
  metal?: number;
  pat?: number;
  /** Self-illumination multiplier. */
  glow?: number;
  /** 'world' lays patterns out in world space; default runs them along the longest side. */
  uv?: 'long' | 'world';
  bevel?: number;
  rot?: [number, number, number];
}

const _c = new Color();
const _v = new Vector3();
const _n = new Vector3();
const _q = new Quaternion();
const _e = new Euler();
const _m = new Matrix4();
const _t = new Vector3();
const _one = new Vector3(1, 1, 1);

/**
 * Accumulates simple solids into one geometry with everything the surface shader
 * needs: position, normal, uv in metres, colour, and (roughness, metalness, pattern, glow).
 */
export class GeoBuilder {
  readonly pos: number[] = [];
  readonly nrm: number[] = [];
  readonly uv: number[] = [];
  readonly col: number[] = [];
  readonly mat: number[] = [];
  readonly idx: number[] = [];
  /** Transform applied to everything added while it is set. */
  base = new Matrix4();
  private readonly baseN = new Matrix3();
  private seed = 1;

  at(x: number, y: number, z: number, ry = 0, rx = 0, rz = 0): this {
    this.base.compose(_t.set(x, y, z), _q.setFromEuler(_e.set(rx, ry, rz, 'YXZ')), _one);
    this.baseN.setFromMatrix4(this.base);
    return this;
  }
  origin(): this {
    this.base.identity();
    this.baseN.identity();
    return this;
  }

  get vertexCount(): number {
    return this.pos.length / 3;
  }

  private rnd(): number {
    this.seed = (this.seed * 16807) % 2147483647;
    return this.seed / 2147483647;
  }

  private skin(s: Skin): { r: number; g: number; b: number; rough: number; metal: number; pat: number; glow: number } {
    _c.set(s.color ?? '#cccccc');
    return {
      r: _c.r,
      g: _c.g,
      b: _c.b,
      rough: s.rough ?? 0.6,
      metal: s.metal ?? 0,
      pat: s.pat ?? 0,
      glow: s.glow ?? 0,
    };
  }

  private vert(
    p: Vector3,
    n: Vector3,
    u: number,
    v: number,
    k: ReturnType<GeoBuilder['skin']>,
  ): number {
    _v.copy(p).applyMatrix4(this.base);
    _n.copy(n).applyMatrix3(this.baseN).normalize();
    this.pos.push(_v.x, _v.y, _v.z);
    this.nrm.push(_n.x, _n.y, _n.z);
    this.uv.push(u, v);
    this.col.push(k.r, k.g, k.b);
    this.mat.push(k.rough, k.metal, k.pat, k.glow);
    return this.pos.length / 3 - 1;
  }

  /**
   * Box with soft edges: the bevel strips share the face normals, so light rolls
   * around the edge like a real rounded corner for the price of 44 triangles.
   */
  box(cx: number, cy: number, cz: number, sx: number, sy: number, sz: number, s: Skin = {}): this {
    const k = this.skin(s);
    const h = [sx / 2, sy / 2, sz / 2];
    const b = Math.min(s.bevel ?? 0.008, h[0]! * 0.45, h[1]! * 0.45, h[2]! * 0.45);
    const rot = s.rot ? new Quaternion().setFromEuler(new Euler(...s.rot, 'YXZ')) : null;
    const world = s.uv === 'world';
    const long = sx >= sy && sx >= sz ? 0 : sy >= sz ? 1 : 2;
    const ou = world ? 0 : this.rnd() * 7;
    const ov = world ? 0 : this.rnd() * 7;
    const ids: number[] = [];
    const p = new Vector3();
    const n = new Vector3();
    // Face order: +x -x +y -y +z -z, corners by sign of the two tangent axes.
    for (let f = 0; f < 6; f++) {
      const ax = f >> 1;
      const sg = f & 1 ? -1 : 1;
      const a1 = (ax + 1) % 3;
      const a2 = (ax + 2) % 3;
      for (let c = 0; c < 4; c++) {
        const s1 = c & 1 ? 1 : -1;
        const s2 = c & 2 ? 1 : -1;
        const q = [0, 0, 0];
        q[ax] = sg * h[ax]!;
        q[a1] = s1 * (h[a1]! - b);
        q[a2] = s2 * (h[a2]! - b);
        p.set(q[0]!, q[1]!, q[2]!);
        n.set(0, 0, 0).setComponent(ax, sg);
        if (rot) {
          p.applyQuaternion(rot);
          n.applyQuaternion(rot);
        }
        p.x += cx;
        p.y += cy;
        p.z += cz;
        let u: number;
        let v: number;
        if (world) {
          _v.copy(p).applyMatrix4(this.base);
          u = ax === 0 ? _v.z : _v.x;
          v = ax === 1 ? _v.z : _v.y;
        } else {
          const ua = ax === long ? a1 : long;
          const va = 3 - ax - ua;
          u = q[ua]! + ou;
          v = q[va]! + ov + ax * 0.37;
        }
        ids.push(this.vert(p, n, u, v, k));
      }
    }
    const id = (f: number, s1: number, s2: number): number => ids[f * 4 + (s1 > 0 ? 1 : 0) + (s2 > 0 ? 2 : 0)]!;
    const tri = (a: number, c: number, d: number): void => {
      this.idx.push(a, c, d);
    };
    for (let f = 0; f < 6; f++) {
      const o = f * 4;
      if (f & 1) this.idx.push(ids[o]!, ids[o + 2]!, ids[o + 1]!, ids[o + 1]!, ids[o + 2]!, ids[o + 3]!);
      else this.idx.push(ids[o]!, ids[o + 1]!, ids[o + 2]!, ids[o + 1]!, ids[o + 3]!, ids[o + 2]!);
    }
    if (b > 0.0004) {
      // Twelve edge strips. For axes (i, j) the shared edge runs along l.
      for (let i = 0; i < 3; i++) {
        const j = (i + 1) % 3;
        for (const si of [1, -1]) {
          for (const sj of [1, -1]) {
            const fi = i * 2 + (si > 0 ? 0 : 1);
            const fj = j * 2 + (sj > 0 ? 0 : 1);
            // Tangents: face i -> (j, l); face j -> (l, i).
            const a0 = id(fi, sj, -1);
            const a1 = id(fi, sj, 1);
            const b0 = id(fj, -1, si);
            const b1 = id(fj, 1, si);
            if (si * sj > 0) {
              tri(a0, b0, a1);
              tri(a1, b0, b1);
            } else {
              tri(a0, a1, b0);
              tri(a1, b1, b0);
            }
          }
        }
      }
      for (const x of [1, -1])
        for (const y of [1, -1])
          for (const z of [1, -1]) {
            const a = id(x > 0 ? 0 : 1, y, z);
            const c = id(y > 0 ? 2 : 3, z, x);
            const d = id(z > 0 ? 4 : 5, x, y);
            if (x * y * z > 0) tri(a, c, d);
            else tri(a, d, c);
          }
    }
    return this;
  }

  /** Flat rectangle facing +Z before rotation. `uv` is [u0, v0, u1, v1]. */
  quad(
    cx: number,
    cy: number,
    cz: number,
    w: number,
    h: number,
    s: Skin & { rect?: [number, number, number, number] } = {},
  ): this {
    const k = this.skin(s);
    const rot = new Quaternion();
    if (s.rot) rot.setFromEuler(new Euler(...s.rot, 'YXZ'));
    const [u0, v0, u1, v1] = s.rect ?? [0, 0, w, h];
    const n = new Vector3(0, 0, 1).applyQuaternion(rot);
    const at = (x: number, y: number, u: number, v: number): number =>
      this.vert(new Vector3(x, y, 0).applyQuaternion(rot).add(_t.set(cx, cy, cz)), n, u, v, k);
    const a = at(-w / 2, -h / 2, u0, v0);
    const b = at(w / 2, -h / 2, u1, v0);
    const c = at(w / 2, h / 2, u1, v1);
    const d = at(-w / 2, h / 2, u0, v1);
    this.idx.push(a, b, c, a, c, d);
    return this;
  }

  /**
   * Surface of revolution around Y. The profile is a list of [radius, y] from bottom
   * to top; corners sharper than about 35 degrees stay crisp.
   */
  lathe(
    cx: number,
    cy: number,
    cz: number,
    profile: readonly (readonly [number, number])[],
    seg: number,
    s: Skin = {},
  ): this {
    const k = this.skin(s);
    const rot = s.rot ? new Quaternion().setFromEuler(new Euler(...s.rot, 'YXZ')) : null;
    const n2: [number, number][] = [];
    let len = 0;
    const along = [0];
    for (let i = 0; i < profile.length - 1; i++) {
      const dx = profile[i + 1]![0] - profile[i]![0];
      const dy = profile[i + 1]![1] - profile[i]![1];
      const l = Math.hypot(dx, dy) || 1;
      n2.push([dy / l, -dx / l]);
      len += l;
      along.push(len);
    }
    const p = new Vector3();
    const n = new Vector3();
    const ring = (i: number, nn: [number, number]): number => {
      const [r, y] = profile[i]!;
      const start = this.vertexCount;
      const rr = Math.max(r, 0.02);
      for (let j = 0; j <= seg; j++) {
        const a = (j / seg) * Math.PI * 2;
        p.set(Math.sin(a) * r, y, Math.cos(a) * r);
        n.set(Math.sin(a) * nn[0], nn[1], Math.cos(a) * nn[0]);
        if (rot) {
          p.applyQuaternion(rot);
          n.applyQuaternion(rot);
        }
        p.x += cx;
        p.y += cy;
        p.z += cz;
        this.vert(p, n, along[i]! + 0.31, a * rr, k);
      }
      return start;
    };
    let prevTop = -1;
    for (let i = 0; i < profile.length - 1; i++) {
      const nn = n2[i]!;
      const before = n2[i - 1];
      const after = n2[i + 1];
      const soft = (a: [number, number], b?: [number, number]): [number, number] => {
        if (!b || a[0] * b[0] + a[1] * b[1] < 0.82) return a;
        const x = a[0] + b[0];
        const y = a[1] + b[1];
        const l = Math.hypot(x, y) || 1;
        return [x / l, y / l];
      };
      const nb = soft(nn, before);
      const shared = before && nb !== nn && prevTop >= 0;
      const lo = shared ? prevTop : ring(i, nb);
      const hi = ring(i + 1, soft(nn, after));
      prevTop = hi;
      for (let j = 0; j < seg; j++) {
        const a = lo + j;
        const b = lo + j + 1;
        const c = hi + j;
        const d = hi + j + 1;
        if (profile[i]![0] > 1e-5) this.idx.push(a, b, d);
        if (profile[i + 1]![0] > 1e-5) this.idx.push(a, d, c);
      }
    }
    return this;
  }

  /** Solid cylinder along Y with softened rims. */
  cyl(cx: number, cy: number, cz: number, r0: number, r1: number, h: number, seg: number, s: Skin = {}): this {
    const b = Math.min(s.bevel ?? 0.006, r0 * 0.4, r1 * 0.4, h * 0.3);
    return this.lathe(
      cx,
      cy,
      cz,
      [
        [0, -h / 2],
        [Math.max(0.0001, r0 - b), -h / 2],
        [r0, -h / 2 + b],
        [r1, h / 2 - b],
        [Math.max(0.0001, r1 - b), h / 2],
        [0, h / 2],
      ],
      seg,
      s,
    );
  }

  /** Cylinder between two points. */
  rod(a: readonly [number, number, number], b: readonly [number, number, number], r: number, seg: number, s: Skin = {}): this {
    const va = new Vector3(...a);
    const vb = new Vector3(...b);
    const d = vb.clone().sub(va);
    const q = new Quaternion().setFromUnitVectors(new Vector3(0, 1, 0), d.clone().normalize());
    const e = new Euler().setFromQuaternion(q, 'YXZ');
    va.add(vb).multiplyScalar(0.5);
    return this.cyl(va.x, va.y, va.z, r, r, d.length(), seg, { ...s, rot: [e.x, e.y, e.z] });
  }

  ball(cx: number, cy: number, cz: number, r: number, seg: number, s: Skin = {}, squash = 1): this {
    const prof: [number, number][] = [];
    const n = Math.max(6, seg >> 1);
    for (let i = 0; i <= n; i++) {
      const a = (i / n) * Math.PI - Math.PI / 2;
      prof.push([Math.max(0, Math.cos(a) * r), Math.sin(a) * r * squash]);
    }
    prof[0]![0] = 0;
    prof[n]![0] = 0;
    return this.lathe(cx, cy, cz, prof, seg, s);
  }

  /** Smooth pipe through points. */
  tube(points: readonly (readonly [number, number, number])[], r: number, seg: number, s: Skin = {}, steps = 8): this {
    const k = this.skin(s);
    const curve = new CatmullRomCurve3(points.map((q) => new Vector3(...q)), false, 'centripetal');
    const rings = Math.max(2, (points.length - 1) * steps);
    const frames = curve.computeFrenetFrames(rings, false);
    const total = curve.getLength();
    const start = this.vertexCount;
    const n = new Vector3();
    for (let i = 0; i <= rings; i++) {
      const c = curve.getPointAt(i / rings);
      for (let j = 0; j <= seg; j++) {
        const a = (j / seg) * Math.PI * 2;
        n.copy(frames.normals[i]!)
          .multiplyScalar(Math.cos(a))
          .addScaledVector(frames.binormals[i]!, Math.sin(a));
        this.vert(c.clone().addScaledVector(n, r), n, (i / rings) * total, a * r, k);
      }
    }
    for (let i = 0; i < rings; i++) {
      for (let j = 0; j < seg; j++) {
        const a = start + i * (seg + 1) + j;
        const b = a + seg + 1;
        this.idx.push(a, a + 1, b, a + 1, b + 1, b);
      }
    }
    return this;
  }

  /** Flat convex polygon with a planar uv in metres. */
  poly(pts: readonly Vector3[], s: Skin = {}): this {
    if (pts.length < 3) return this;
    const k = this.skin(s);
    const n = new Vector3();
    const e1 = new Vector3();
    const e2 = new Vector3();
    for (let i = 1; i < pts.length - 1; i++) {
      n.add(e1.subVectors(pts[i]!, pts[0]!).cross(e2.subVectors(pts[i + 1]!, pts[0]!)));
    }
    if (n.lengthSq() < 1e-16) return this;
    n.normalize();
    const ax = Math.abs(n.x);
    const ay = Math.abs(n.y);
    const az = Math.abs(n.z);
    const id = pts.map((p) => {
      const [u, v] = ax >= ay && ax >= az ? [p.y, p.z] : ay >= az ? [p.x, p.z] : [p.x, p.y];
      return this.vert(p, n, u + 1.7, v + 2.3, k);
    });
    for (let i = 1; i < id.length - 1; i++) this.idx.push(id[0]!, id[i]!, id[i + 1]!);
    return this;
  }

  /** Adds an indexed patch with its own normals. */
  patch(pts: readonly Vector3[], nrm: readonly Vector3[], uv: readonly number[], idx: readonly number[], s: Skin = {}): this {
    const k = this.skin(s);
    const o = this.vertexCount;
    pts.forEach((p, i) => this.vert(p, nrm[i]!, uv[i * 2]!, uv[i * 2 + 1]!, k));
    for (const i of idx) this.idx.push(o + i);
    return this;
  }

  build(): BufferGeometry {
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(new Float32Array(this.pos), 3));
    g.setAttribute('normal', new BufferAttribute(new Float32Array(this.nrm), 3));
    g.setAttribute('uv', new BufferAttribute(new Float32Array(this.uv), 2));
    g.setAttribute('color', new BufferAttribute(new Float32Array(this.col), 3));
    g.setAttribute('aMat', new BufferAttribute(new Float32Array(this.mat), 4));
    g.setIndex(new BufferAttribute(new Uint32Array(this.idx), 1));
    g.computeBoundingBox();
    g.computeBoundingSphere();
    return g;
  }

  /** Applies a matrix to everything added so far. */
  bake(m: Matrix4): this {
    const nm = new Matrix3().getNormalMatrix(m);
    for (let i = 0; i < this.pos.length; i += 3) {
      _v.set(this.pos[i]!, this.pos[i + 1]!, this.pos[i + 2]!).applyMatrix4(m);
      this.pos[i] = _v.x;
      this.pos[i + 1] = _v.y;
      this.pos[i + 2] = _v.z;
      _n.set(this.nrm[i]!, this.nrm[i + 1]!, this.nrm[i + 2]!).applyMatrix3(nm).normalize();
      this.nrm[i] = _n.x;
      this.nrm[i + 1] = _n.y;
      this.nrm[i + 2] = _n.z;
    }
    return this;
  }

  shift(x: number, y: number, z: number): this {
    return this.bake(_m.makeTranslation(x, y, z));
  }
}
