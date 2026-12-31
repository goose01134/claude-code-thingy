import {
  Color,
  DynamicDrawUsage,
  InstancedBufferAttribute,
  InstancedMesh,
  Matrix4,
  MeshStandardMaterial,
  PlaneGeometry,
  Quaternion,
  type Texture,
  Vector3,
} from 'three';
import { clamp01 } from '../core/mathx.ts';
import type { PhysBody } from '../physics/PhysBody.ts';

const MAX = 1000;

interface Mark {
  live: boolean;
  age: number;
  life: number;
  size: Vector3;
  wet: number;
  alpha: number;
  body: PhysBody | null;
  pos: Vector3;
  quat: Quaternion;
  /** Grows to full size over this many seconds. */
  spread: number;
  settled: boolean;
  /** Seconds to go from wet to dry. */
  dry: number;
  /** Somebody could step in this. */
  blood: boolean;
}

/**
 * Temporary surface marks: splats, streaks, cracks and scorch. Drawn as one instanced
 * batch of lit quads, so they sit in the room's light and shadow like wet paint, and
 * they ride along when the thing they landed on moves.
 */
export class Marks {
  readonly mesh: InstancedMesh;
  private readonly list: Mark[] = [];
  private next = 0;
  private readonly cell: InstancedBufferAttribute;
  private readonly look: InstancedBufferAttribute;
  /** Seconds before a mark fades, set by the player. */
  life = 90;

  constructor(atlas: Texture) {
    const g = new PlaneGeometry(1, 1);
    this.cell = new InstancedBufferAttribute(new Float32Array(MAX * 2), 2);
    this.look = new InstancedBufferAttribute(new Float32Array(MAX * 3), 3);
    this.cell.setUsage(DynamicDrawUsage);
    this.look.setUsage(DynamicDrawUsage);
    g.setAttribute('aCell', this.cell);
    g.setAttribute('aLook', this.look);
    const m = new MeshStandardMaterial({ transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 });
    m.onBeforeCompile = (s) => {
      s.uniforms.uMarks = { value: atlas };
      s.vertexShader = s.vertexShader
        .replace('#include <common>', '#include <common>\nattribute vec2 aCell;\nattribute vec3 aLook;\nvarying vec2 vCell;\nvarying vec3 vLook;\nvarying float vWide;')
        // A drop stands up less than a puddle.
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvCell = (aCell + uv) * 0.25;\nvLook = aLook;\nvWide = clamp(length(instanceMatrix[0].xyz) * 3.0, 0.08, 1.0);');
      s.fragmentShader = s.fragmentShader
        .replace('#include <common>', '#include <common>\nuniform sampler2D uMarks;\nvarying vec2 vCell;\nvarying vec3 vLook;\nvarying float vWide;\nvec4 mk; float mkH;')
        .replace(
          '#include <map_fragment>',
          `mk = texture2D(uMarks, vCell);
  mkH = mk.r * mk.a;
  // Drying shrinks the thin edges first; what stays is darker and flatter.
  float cover = mix(smoothstep(0.32, 0.6, mk.a - (1.0 - mk.r) * 0.22), mk.a, clamp(vLook.y * 1.6, 0.0, 1.0));
  diffuseColor.a = cover * vLook.x;
  diffuseColor.rgb *= mix(1.25, 0.62, mk.r) * (0.9 + 0.2 * mk.g);
  diffuseColor.rgb *= mix(0.62, 1.0, vLook.y);
  if (diffuseColor.a < 0.01) discard;`,
        )
        .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = mix(0.82, 0.13 + 0.1 * mk.g, vLook.y * smoothstep(0.1, 0.45, mk.r));')
        .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = vLook.z;')
        .replace(
          '#include <normal_fragment_maps>',
          `{
  vec3 dpx = dFdx(-vViewPosition); vec3 dpy = dFdy(-vViewPosition);
  float bump = mkH * 0.006 * vLook.y * vWide;
  float hx = dFdx(bump); float hy = dFdy(bump);
  vec3 r1 = cross(dpy, normal); vec3 r2 = cross(normal, dpx);
  float det = dot(dpx, r1);
  vec3 g = sign(det) * (hx * r1 + hy * r2);
  normal = normalize(abs(det) * normal - clamp(g, vec3(-abs(det)), vec3(abs(det))));
}`,
        );
    };
    this.mesh = new InstancedMesh(g, m, MAX);
    this.mesh.instanceMatrix.setUsage(DynamicDrawUsage);
    this.mesh.frustumCulled = false;
    this.mesh.receiveShadow = true;
    this.mesh.renderOrder = 2;
    this.mesh.name = 'marks';
    for (let i = 0; i < MAX; i++) {
      this.list.push({ live: false, age: 0, life: 0, size: new Vector3(), wet: 1, alpha: 1, body: null, pos: new Vector3(), quat: new Quaternion(), spread: 0.1, settled: true, dry: 28, blood: false });
      this.mesh.setMatrixAt(i, _zero);
      this.mesh.setColorAt(i, _c.set('#fff'));
    }
    this.mesh.instanceColor!.setUsage(DynamicDrawUsage);
  }

  /**
   * `turn` is the rotation about the normal; for streaks, pass the world direction of
   * travel in `along` instead.
   */
  add(o: {
    at: Vector3;
    normal: Vector3;
    size: number;
    cell: number;
    color: Color;
    alpha?: number;
    wet?: number;
    metal?: number;
    body?: PhysBody | null;
    along?: Vector3;
    stretch?: number;
    turn?: number;
    spread?: number;
    life?: number;
    dry?: number;
    blood?: boolean;
  }): void {
    const i = this.next;
    this.next = (i + 1) % MAX;
    const m = this.list[i]!;
    m.live = true;
    m.age = 0;
    m.life = (o.life ?? this.life) * (0.85 + Math.random() * 0.3);
    m.wet = o.wet ?? 1;
    m.alpha = o.alpha ?? 0.96;
    m.spread = o.spread ?? 0.09;
    m.settled = false;
    m.dry = o.dry ?? 28;
    m.blood = o.blood ?? false;
    m.size.set(o.size, o.size * (o.stretch ?? 1), 1);
    _n.copy(o.normal).normalize();
    if (o.along) {
      _t.copy(o.along).addScaledVector(_n, -o.along.dot(_n));
      if (_t.lengthSq() < 1e-6) _t.set(1, 0, 0);
    } else {
      _t.set(Math.abs(_n.y) > 0.9 ? 1 : 0, Math.abs(_n.y) > 0.9 ? 0 : 1, 0);
      _t.addScaledVector(_n, -_t.dot(_n));
      _q.setFromAxisAngle(_n, o.turn ?? Math.random() * 6.283);
      _t.applyQuaternion(_q);
    }
    _t.normalize();
    _x.copy(_t).cross(_n);
    _m.makeBasis(_x, _t, _n);
    m.quat.setFromRotationMatrix(_m);
    m.pos.copy(o.at).addScaledVector(_n, 0.0022);
    m.body = o.body?.dynamic ? o.body : null;
    if (m.body) {
      _q.copy(m.body.quat).invert();
      m.pos.sub(m.body.pos).applyQuaternion(_q);
      m.quat.premultiply(_q);
    }
    this.cell.setXY(i, o.cell % 4, Math.floor(o.cell / 4));
    this.cell.needsUpdate = true;
    this.look.setXYZ(i, m.alpha, m.wet, o.metal ?? 0);
    this.look.needsUpdate = true;
    this.mesh.setColorAt(i, o.color);
    this.mesh.instanceColor!.needsUpdate = true;
  }

  render(alpha: number, dt: number): void {
    let moved = false;
    let looked = false;
    for (let i = 0; i < MAX; i++) {
      const m = this.list[i]!;
      if (!m.live) continue;
      m.age += dt;
      if (m.age > m.life || m.body?.removed) {
        m.live = false;
        this.mesh.setMatrixAt(i, _zero);
        moved = true;
        continue;
      }
      const growing = m.age < m.spread * 4;
      if (growing || m.body?.active || !m.settled) {
        const k = 1 - Math.exp(-m.age / m.spread);
        _s.copy(m.size).multiplyScalar(0.35 + 0.65 * k);
        if (m.body) {
          m.body.sample(alpha, _p, _q);
          _p.add(_x.copy(m.pos).applyQuaternion(_q));
          _q.multiply(m.quat);
          _m.compose(_p, _q, _s);
        } else _m.compose(m.pos, m.quat, _s);
        this.mesh.setMatrixAt(i, _m);
        m.settled = !growing;
        moved = true;
      }
      // Wet for a few seconds, dry over the next half minute, gone at the end.
      const left = m.life - m.age;
      const wet = m.wet * clamp01(1 - (m.age - 3) / m.dry);
      const a = m.alpha * clamp01(left / 5);
      if (Math.abs(a - this.look.getX(i)) > 0.004 || Math.abs(wet - this.look.getY(i)) > 0.01) {
        this.look.setX(i, a);
        this.look.setY(i, wet);
        looked = true;
      }
    }
    if (moved) this.mesh.instanceMatrix.needsUpdate = true;
    if (looked) this.look.needsUpdate = true;
  }

  /** How bloody the floor is at this point, 0..1. */
  underfoot(at: Vector3): number {
    let most = 0;
    for (const m of this.list) {
      if (!m.live || !m.blood || m.body || Math.abs(m.pos.y - at.y) > 0.15) continue;
      const k = m.age < m.spread * 4 ? 0.35 + 0.65 * (1 - Math.exp(-m.age / m.spread)) : 1;
      const r = m.size.x * 0.4 * k;
      if (r < 0.05) continue;
      const d = Math.hypot(m.pos.x - at.x, m.pos.z - at.z);
      if (d < r + 0.04) most = Math.max(most, clamp01(r * 4) * clamp01(1.3 - m.age / (m.dry * 1.4)));
    }
    return most;
  }

  get count(): number {
    let n = 0;
    for (const m of this.list) if (m.live) n++;
    return n;
  }

  clear(): void {
    this.list.forEach((m, i) => {
      if (!m.live) return;
      m.live = false;
      this.mesh.setMatrixAt(i, _zero);
    });
    this.mesh.instanceMatrix.needsUpdate = true;
  }
}

const _zero = new Matrix4().makeScale(0, 0, 0);
const _c = new Color();
const _n = new Vector3();
const _t = new Vector3();
const _x = new Vector3();
const _p = new Vector3();
const _s = new Vector3();
const _q = new Quaternion();
const _m = new Matrix4();
