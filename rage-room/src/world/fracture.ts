import { Vector3 } from 'three';
import { Rng } from '../core/mathx.ts';
import type { GeoBuilder, Skin } from '../render/GeoBuilder.ts';

interface Face {
  pts: Vector3[];
  /** Original surface, as opposed to a fresh break. */
  outer: boolean;
}

/** One broken-off chunk: geometry centred on its own origin, plus where that origin was. */
export interface Shard {
  at: Vector3;
  points: number[];
  volume: number;
  draw(g: GeoBuilder): void;
}

function boxFaces(hx: number, hy: number, hz: number): Face[] {
  const v = (x: number, y: number, z: number): Vector3 => new Vector3(x * hx, y * hy, z * hz);
  const quad = (a: Vector3, b: Vector3, c: Vector3, d: Vector3): Face => ({ pts: [a, b, c, d], outer: true });
  return [
    quad(v(1, -1, -1), v(1, 1, -1), v(1, 1, 1), v(1, -1, 1)),
    quad(v(-1, -1, -1), v(-1, -1, 1), v(-1, 1, 1), v(-1, 1, -1)),
    quad(v(-1, 1, -1), v(-1, 1, 1), v(1, 1, 1), v(1, 1, -1)),
    quad(v(-1, -1, -1), v(1, -1, -1), v(1, -1, 1), v(-1, -1, 1)),
    quad(v(-1, -1, 1), v(1, -1, 1), v(1, 1, 1), v(-1, 1, 1)),
    quad(v(-1, -1, -1), v(-1, 1, -1), v(1, 1, -1), v(1, -1, -1)),
  ];
}

/** Keeps the part of a convex solid where n·x <= d and caps the cut. */
function clip(faces: Face[], n: Vector3, d: number): Face[] {
  const out: Face[] = [];
  const cut: Vector3[] = [];
  const eps = 1e-6;
  for (const f of faces) {
    const kept: Vector3[] = [];
    for (let i = 0; i < f.pts.length; i++) {
      const a = f.pts[i]!;
      const b = f.pts[(i + 1) % f.pts.length]!;
      const da = n.dot(a) - d;
      const db = n.dot(b) - d;
      if (da <= eps) kept.push(a);
      if ((da < -eps && db > eps) || (da > eps && db < -eps)) {
        const p = new Vector3().lerpVectors(a, b, da / (da - db));
        kept.push(p);
        cut.push(p);
      } else if (Math.abs(da) <= eps) cut.push(a);
    }
    if (kept.length >= 3) out.push({ pts: kept, outer: f.outer });
  }
  if (cut.length >= 3) {
    // Order the cap around its centre, facing along n.
    const c = new Vector3();
    for (const p of cut) c.add(p);
    c.divideScalar(cut.length);
    const u = new Vector3(Math.abs(n.x) < 0.8 ? 1 : 0, Math.abs(n.x) < 0.8 ? 0 : 1, 0).cross(n).normalize();
    const w = new Vector3().crossVectors(n, u);
    const e = new Vector3();
    const ang = (p: Vector3): number => {
      e.subVectors(p, c);
      return Math.atan2(e.dot(w), e.dot(u));
    };
    const ring = cut.map((p) => ({ p, a: ang(p) })).sort((x, y) => x.a - y.a);
    const pts: Vector3[] = [];
    for (const r of ring) {
      const last = pts[pts.length - 1];
      if (!last || last.distanceToSquared(r.p) > 1e-10) pts.push(r.p);
    }
    if (pts.length > 2 && pts[0]!.distanceToSquared(pts[pts.length - 1]!) < 1e-10) pts.pop();
    if (pts.length >= 3) out.push({ pts, outer: false });
  }
  return out;
}

function solid(faces: Face[], skin: Skin, core: Skin): Shard | null {
  const c = new Vector3();
  let vol = 0;
  const x = new Vector3();
  for (const f of faces) {
    const a = f.pts[0]!;
    for (let i = 1; i < f.pts.length - 1; i++) {
      const b = f.pts[i]!;
      const d = f.pts[i + 1]!;
      const v = a.dot(x.crossVectors(b, d)) / 6;
      vol += v;
      c.addScaledVector(a, v / 4).addScaledVector(b, v / 4).addScaledVector(d, v / 4);
    }
  }
  if (vol < 1e-8) return null;
  c.divideScalar(vol);
  const local = faces.map((f) => ({ outer: f.outer, pts: f.pts.map((p) => p.clone().sub(c)) }));
  const points: number[] = [];
  const seen = new Set<string>();
  for (const f of local)
    for (const p of f.pts) {
      const k = `${p.x.toFixed(4)},${p.y.toFixed(4)},${p.z.toFixed(4)}`;
      if (seen.has(k)) continue;
      seen.add(k);
      points.push(p.x, p.y, p.z);
    }
  return {
    at: c,
    points,
    volume: vol,
    draw: (g) => {
      for (const f of local) g.poly(f.pts, f.outer ? skin : core);
    },
  };
}

export interface CrackOptions {
  count: number;
  seed?: number;
  /** Long axis bias per dimension: wood splits along the grain, so stretch along it. */
  stretch?: [number, number, number];
  /** Concentrates cracks around the middle, like a struck pane. */
  radial?: boolean;
  skin: Skin;
  core?: Skin;
}

/** Voronoi fracture of a box. The pieces fit together perfectly. */
export function crackBox(hx: number, hy: number, hz: number, o: CrackOptions): Shard[] {
  const r = new Rng(o.seed ?? 7);
  const [sx, sy, sz] = o.stretch ?? [1, 1, 1];
  // Work in a squeezed space, so clipping stays exact and only the seeds are biased.
  const bx = hx / sx;
  const by = hy / sy;
  const bz = hz / sz;
  const seeds: Vector3[] = [];
  for (let i = 0; i < o.count; i++) {
    if (o.radial) {
      const a = r.next() * Math.PI * 2;
      const d = i < o.count * 0.35 ? r.range(0.02, 0.28) : r.range(0.25, 1);
      const flat = bx <= by && bx <= bz ? 0 : by <= bz ? 1 : 2;
      const u = Math.cos(a) * d;
      const v = Math.sin(a) * d;
      seeds.push(flat === 0 ? new Vector3(0, u * by, v * bz) : flat === 1 ? new Vector3(u * bx, 0, v * bz) : new Vector3(u * bx, v * by, 0));
    } else seeds.push(new Vector3(r.range(-bx, bx), r.range(-by, by), r.range(-bz, bz)));
  }
  const out: Shard[] = [];
  const n = new Vector3();
  const mid = new Vector3();
  for (let i = 0; i < seeds.length; i++) {
    let faces = boxFaces(bx, by, bz);
    for (let j = 0; j < seeds.length && faces.length > 3; j++) {
      if (j === i) continue;
      n.subVectors(seeds[j]!, seeds[i]!);
      const l = n.length();
      if (l < 1e-6) continue;
      n.divideScalar(l);
      mid.addVectors(seeds[i]!, seeds[j]!).multiplyScalar(0.5);
      faces = clip(faces, n.clone(), n.dot(mid));
    }
    if (faces.length < 4) continue;
    const done = new Map<Vector3, Vector3>();
    for (const f of faces)
      f.pts = f.pts.map((p) => {
        let q = done.get(p);
        if (!q) done.set(p, (q = new Vector3(p.x * sx, p.y * sy, p.z * sz)));
        return q;
      });
    const s = solid(faces, o.skin, o.core ?? o.skin);
    if (s) out.push(s);
  }
  return out;
}

export interface ShellOptions {
  /** Outer profile, [radius, y] from bottom to top. */
  profile: readonly (readonly [number, number])[];
  thickness: number;
  /** Profile indices where the shell cracks horizontally, including both ends. */
  bands: number[];
  /** Pieces around, per band. */
  around: number[];
  seed?: number;
  skin: Skin;
  inside?: Skin;
}

/** Breaks a hollow surface of revolution (mug, bottle, vase) into curved shards. */
export function crackShell(o: ShellOptions): Shard[] {
  const r = new Rng(o.seed ?? 11);
  const out: Shard[] = [];
  const P = o.profile;
  const nrm = P.map((_, i) => {
    const a = P[Math.max(0, i - 1)]!;
    const b = P[Math.min(P.length - 1, i + 1)]!;
    const dx = b[0] - a[0];
    const dy = b[1] - a[1];
    const l = Math.hypot(dx, dy) || 1;
    return [dy / l, -dx / l] as const;
  });
  for (let b = 0; b < o.bands.length - 1; b++) {
    const i0 = o.bands[b]!;
    const i1 = o.bands[b + 1]!;
    const k = o.around[b]!;
    const phase = r.next() * 6;
    const lo = Array.from({ length: k }, (_, j) => phase + ((j + r.range(-0.22, 0.22)) / k) * Math.PI * 2);
    const hi = Array.from({ length: k }, (_, j) => phase + ((j + r.range(-0.3, 0.3)) / k) * Math.PI * 2);
    for (let j = 0; j < k; j++) {
      const a0 = lo[j]!;
      const a1 = k === 1 ? a0 + Math.PI * 2 : (lo[(j + 1) % k]! + (j === k - 1 ? Math.PI * 2 : 0));
      const b0 = k === 1 ? a0 : hi[j]!;
      const b1 = k === 1 ? a1 : hi[(j + 1) % k]! + (j === k - 1 ? Math.PI * 2 : 0);
      const seg = Math.max(2, Math.ceil((a1 - a0) / 0.42));
      const rows = i1 - i0 + 1;
      const outer: Vector3[] = [];
      const inner: Vector3[] = [];
      const on: Vector3[] = [];
      const inn: Vector3[] = [];
      const uv: number[] = [];
      for (let i = 0; i < rows; i++) {
        const [pr, py] = P[i0 + i]!;
        const nn = nrm[i0 + i]!;
        const t = i / (rows - 1);
        for (let s = 0; s <= seg; s++) {
          const f = s / seg;
          const a = (a0 + (a1 - a0) * f) * (1 - t) + (b0 + (b1 - b0) * f) * t;
          const sn = Math.sin(a);
          const cs = Math.cos(a);
          outer.push(new Vector3(sn * pr, py, cs * pr));
          on.push(new Vector3(sn * nn[0], nn[1], cs * nn[0]));
          const ir = Math.max(0.0005, pr - nn[0] * o.thickness);
          inner.push(new Vector3(sn * ir, py - nn[1] * o.thickness, cs * ir));
          inn.push(new Vector3(-sn * nn[0], -nn[1], -cs * nn[0]));
          uv.push(py, a * Math.max(pr, 0.02));
        }
      }
      const c = new Vector3();
      for (const p of outer) c.add(p);
      for (const p of inner) c.add(p);
      c.divideScalar(outer.length + inner.length);
      for (const p of outer) p.sub(c);
      for (const p of inner) p.sub(c);
      const W = seg + 1;
      const io: number[] = [];
      const ii: number[] = [];
      let area = 0;
      const e1 = new Vector3();
      const e2 = new Vector3();
      for (let i = 0; i < rows - 1; i++)
        for (let s = 0; s < seg; s++) {
          const q = i * W + s;
          io.push(q, q + 1, q + W + 1, q, q + W + 1, q + W);
          ii.push(q, q + W + 1, q + 1, q, q + W, q + W + 1);
          area += e1.subVectors(outer[q + 1]!, outer[q]!).cross(e2.subVectors(outer[q + W]!, outer[q]!)).length();
        }
      const rim: Vector3[][] = [];
      const strip = (list: number[]): void => {
        for (let s = 0; s < list.length - 1; s++) rim.push([outer[list[s]!]!, inner[list[s]!]!, inner[list[s + 1]!]!, outer[list[s + 1]!]!]);
      };
      const row = (i: number): number[] => Array.from({ length: W }, (_, s) => i * W + s);
      const colm = (s: number): number[] => Array.from({ length: rows }, (_, i) => i * W + s);
      strip(row(0));
      strip(row(rows - 1).reverse());
      if (k > 1) {
        strip(colm(0).reverse());
        strip(colm(seg));
      }
      const points: number[] = [];
      for (const list of [outer, inner]) for (const p of list) points.push(p.x, p.y, p.z);
      const inside = o.inside ?? o.skin;
      out.push({
        at: c,
        points,
        volume: area * o.thickness,
        draw: (g) => {
          g.patch(outer, on, uv, io, o.skin);
          g.patch(inner, inn, uv, ii, inside);
          for (const q of rim) g.poly(q, inside);
        },
      });
    }
  }
  return out;
}
