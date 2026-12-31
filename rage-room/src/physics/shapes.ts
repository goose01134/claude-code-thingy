import type { Quaternion, Vector3 } from 'three';
import { J, type Jolt } from './jolt.ts';

/**
 * Collision shape factory. Shapes are reference counted in WASM; each helper hands
 * back a shape we hold one reference to, and identical primitives are shared.
 */
const cache = new Map<string, Jolt.Shape>();

function keep(key: string, make: () => Jolt.Shape): Jolt.Shape {
  let s = cache.get(key);
  if (!s) {
    s = make();
    s.AddRef();
    cache.set(key, s);
  }
  return s;
}

const f = (n: number): string => n.toFixed(4);

function build(settings: Jolt.ShapeSettings): Jolt.Shape {
  const r = settings.Create();
  if (r.HasError()) throw new Error('Shape: ' + r.GetError().c_str());
  const s = r.Get();
  s.AddRef();
  return s;
}

export function box(hx: number, hy: number, hz: number, round = 0.02): Jolt.Shape {
  const cr = Math.min(round, hx * 0.9, hy * 0.9, hz * 0.9);
  return keep(`b${f(hx)},${f(hy)},${f(hz)},${f(cr)}`, () => {
    const v = new J.Vec3(hx, hy, hz);
    const s = new J.BoxShape(v, cr);
    J.destroy(v);
    return s;
  });
}

export const sphere = (r: number): Jolt.Shape => keep(`s${f(r)}`, () => new J.SphereShape(r));

export const capsule = (halfHeight: number, r: number): Jolt.Shape =>
  keep(`c${f(halfHeight)},${f(r)}`, () => new J.CapsuleShape(halfHeight, r));

export function cylinder(halfHeight: number, r: number, round = 0.02): Jolt.Shape {
  const cr = Math.min(round, halfHeight * 0.9, r * 0.9);
  return keep(`y${f(halfHeight)},${f(r)},${f(cr)}`, () => new J.CylinderShape(halfHeight, r, cr));
}

export interface ShapePart {
  shape: Jolt.Shape;
  pos: Vector3;
  rot: Quaternion;
}

/**
 * Rigid compound of primitives. Jolt computes the centre of mass, and collapses a
 * single part to a plain rotated/translated shape.
 */
export function compound(parts: ShapePart[]): Jolt.Shape {
  const s = new J.StaticCompoundShapeSettings();
  const p = new J.Vec3();
  const q = new J.Quat();
  for (const part of parts) {
    p.Set(part.pos.x, part.pos.y, part.pos.z);
    q.Set(part.rot.x, part.rot.y, part.rot.z, part.rot.w);
    s.AddShapeShape(p, q, part.shape, 0);
  }
  const out = build(s);
  J.destroy(p);
  J.destroy(q);
  J.destroy(s);
  return out;
}

/** Rotates/offsets one shape. With a zero offset the centre of mass stays at the body origin. */
export const placed = (shape: Jolt.Shape, pos: Vector3, rot: Quaternion): Jolt.Shape =>
  compound([{ shape, pos, rot }]);

/** Convex hull of a point cloud (flat xyz array). Returns null for degenerate input. */
export function hull(points: ArrayLike<number>, round = 0.01): Jolt.Shape | null {
  const s = new J.ConvexHullShapeSettings();
  const v = new J.Vec3();
  for (let i = 0; i + 2 < points.length; i += 3) {
    v.Set(points[i]!, points[i + 1]!, points[i + 2]!);
    s.mPoints.push_back(v);
  }
  s.mMaxConvexRadius = round;
  s.mHullTolerance = 0.002;
  const r = s.Create();
  let out: Jolt.Shape | null = null;
  if (!r.HasError()) {
    out = r.Get();
    out.AddRef();
  }
  J.destroy(v);
  J.destroy(s);
  return out;
}

export type V3 = readonly [number, number, number];

/** Authoring description of one collision primitive. */
export type ShapeSpec = (
  | { k: 'box'; h: V3 }
  | { k: 'cyl'; hh: number; r: number }
  | { k: 'cap'; hh: number; r: number }
  | { k: 'ball'; r: number }
  | { k: 'hull'; pts: number[] }
) & { at?: V3; rot?: V3; round?: number };

/** A fresh primitive whose density gives it the requested mass. */
export function weighted(s: ShapeSpec, mass: number): Jolt.Shape | null {
  let c: Jolt.ConvexShape;
  if (s.k === 'box') {
    const v = new J.Vec3(s.h[0], s.h[1], s.h[2]);
    c = new J.BoxShape(v, Math.min(s.round ?? 0.012, s.h[0] * 0.8, s.h[1] * 0.8, s.h[2] * 0.8));
    J.destroy(v);
  } else if (s.k === 'cyl') c = new J.CylinderShape(s.hh, s.r, Math.min(s.round ?? 0.012, s.hh * 0.8, s.r * 0.8));
  else if (s.k === 'cap') c = new J.CapsuleShape(s.hh, s.r);
  else if (s.k === 'ball') c = new J.SphereShape(s.r);
  else {
    const h = hull(s.pts, s.round ?? 0.004);
    if (!h) return null;
    c = J.castObject(h, J.ConvexHullShape);
  }
  c.AddRef();
  c.SetDensity(mass / Math.max(1e-7, c.GetVolume()));
  return c;
}
