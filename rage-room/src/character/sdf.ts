/**
 * Tiny signed-distance-field sculpting kit.
 *
 * Characters are modelled as smooth blends of simple shapes, then turned into
 * meshes with surface nets. That gives continuous skin with no seams at the joints
 * and lets one description produce any body type.
 */

export type Dist = (x: number, y: number, z: number) => number;

export interface Prim {
  f: Dist;
  op: 'add' | 'cut' | 'keep';
  /** Blend radius in metres. */
  k: number;
  /** Pull nearby vertices exactly onto this shape's surface, for crisp garment rims. */
  snap?: boolean;
  /** Bounds, only needed for `add`. */
  lo?: [number, number, number];
  hi?: [number, number, number];
}

type V3 = readonly [number, number, number];

const sq = (v: number): number => v * v;

export function ellipsoid(c: V3, r: V3, k = 0.02): Prim {
  const [cx, cy, cz] = c;
  const [rx, ry, rz] = r;
  return {
    op: 'add',
    k,
    lo: [cx - rx, cy - ry, cz - rz],
    hi: [cx + rx, cy + ry, cz + rz],
    f: (x, y, z) => {
      const px = (x - cx) / rx;
      const py = (y - cy) / ry;
      const pz = (z - cz) / rz;
      const k0 = Math.sqrt(px * px + py * py + pz * pz);
      if (k0 < 1e-4) return -Math.min(rx, ry, rz);
      const k1 = Math.sqrt(sq(px / rx) + sq(py / ry) + sq(pz / rz));
      return (k0 * (k0 - 1)) / k1;
    },
  };
}

export const ball = (c: V3, r: number, k = 0.02): Prim => ellipsoid(c, [r, r, r], k);

/** Capsule whose radius tapers from r1 at `a` to r2 at `b`. */
export function cone(a: V3, b: V3, r1: number, r2: number, k = 0.02): Prim {
  const [ax, ay, az] = a;
  const bx = b[0] - ax;
  const by = b[1] - ay;
  const bz = b[2] - az;
  const l2 = bx * bx + by * by + bz * bz;
  const rr = r1 - r2;
  const a2 = l2 - rr * rr;
  const il2 = 1 / l2;
  const m = Math.max(r1, r2);
  return {
    op: 'add',
    k,
    lo: [Math.min(ax, b[0]) - m, Math.min(ay, b[1]) - m, Math.min(az, b[2]) - m],
    hi: [Math.max(ax, b[0]) + m, Math.max(ay, b[1]) + m, Math.max(az, b[2]) + m],
    f: (x, y, z) => {
      const px = x - ax;
      const py = y - ay;
      const pz = z - az;
      const yy = px * bx + py * by + pz * bz;
      const zz = yy - l2;
      const qx = px * l2 - bx * yy;
      const qy = py * l2 - by * yy;
      const qz = pz * l2 - bz * yy;
      const x2 = qx * qx + qy * qy + qz * qz;
      const y2 = yy * yy * l2;
      const z2 = zz * zz * l2;
      const kk = Math.sign(rr) * rr * rr * x2;
      if (Math.sign(zz) * a2 * z2 > kk) return Math.sqrt(x2 + z2) * il2 - r2;
      if (Math.sign(yy) * a2 * y2 < kk) return Math.sqrt(x2 + y2) * il2 - r1;
      return (Math.sqrt(x2 * a2 * il2) + yy * rr) * il2 - r1;
    },
  };
}

export const capsule = (a: V3, b: V3, r: number, k = 0.02): Prim => cone(a, b, r, r * 0.9999, k);

/** Axis-aligned box with rounded edges. */
export function rbox(c: V3, half: V3, round: number, k = 0.02): Prim {
  const [cx, cy, cz] = c;
  const hx = half[0] - round;
  const hy = half[1] - round;
  const hz = half[2] - round;
  return {
    op: 'add',
    k,
    lo: [cx - half[0], cy - half[1], cz - half[2]],
    hi: [cx + half[0], cy + half[1], cz + half[2]],
    f: (x, y, z) => {
      const qx = Math.abs(x - cx) - hx;
      const qy = Math.abs(y - cy) - hy;
      const qz = Math.abs(z - cz) - hz;
      const ox = Math.max(qx, 0);
      const oy = Math.max(qy, 0);
      const oz = Math.max(qz, 0);
      return Math.sqrt(ox * ox + oy * oy + oz * oz) + Math.min(Math.max(qx, qy, qz), 0) - round;
    },
  };
}

/** Keeps the side of a plane that `n` points away from. Small `k` gives a crisp rim. */
export function trim(p: V3, n: V3, k = 0.003): Prim {
  const l = Math.hypot(...n);
  const [nx, ny, nz] = [n[0] / l, n[1] / l, n[2] / l];
  const d = p[0] * nx + p[1] * ny + p[2] * nz;
  return { op: 'keep', k, snap: k <= 0.005, f: (x, y, z) => x * nx + y * ny + z * nz - d };
}

export const cut = (p: Prim, k = p.k): Prim => ({ ...p, op: 'cut', k });

/** Removes a V-shaped opening from the front, widening upward from `y0`. */
export function vNeck(y0: number, slope: number, z0: number, k = 0.003): Prim {
  const c = 1 / Math.hypot(1, slope);
  return { op: 'cut', k, snap: true, f: (x, y, z) => Math.max((Math.abs(x) - (y - y0) * slope) * c, z0 - z) };
}

export function mirror(p: Prim): Prim {
  return {
    ...p,
    f: (x, y, z) => p.f(-x, y, z),
    lo: p.lo && p.hi ? [-p.hi[0], p.lo[1], p.lo[2]] : undefined,
    hi: p.lo && p.hi ? [-p.lo[0], p.hi[1], p.hi[2]] : undefined,
  };
}
export const both = (p: Prim): Prim[] => [p, mirror(p)];

/** Polynomial smooth minimum: exact outside the blend, rounded inside it. */
const smin = (a: number, b: number, k: number): number => {
  if (k <= 0) return Math.min(a, b);
  const h = Math.max(k - Math.abs(a - b), 0) / k;
  return Math.min(a, b) - h * h * k * 0.25;
};

export function field(prims: readonly Prim[]): Dist {
  return (x, y, z) => {
    let d = 1e3;
    for (const p of prims) {
      const v = p.f(x, y, z);
      if (p.op === 'add') d = d === 1e3 ? v : smin(d, v, p.k);
      else if (p.op === 'cut') d = -smin(-d, v, p.k);
      else d = -smin(-d, -v, p.k);
    }
    return d;
  };
}

export interface MeshData {
  position: Float32Array;
  normal: Float32Array;
  index: Uint32Array;
}

/**
 * Surface nets with a sparse first pass: whole blocks far from the surface are
 * skipped, so a full body takes milliseconds rather than seconds.
 */
export function polygonize(prims: readonly Prim[], voxel: number, displace?: Dist): MeshData {
  const smoothField = field(prims);
  const f: Dist = displace ? (x, y, z) => {
    const d = smoothField(x, y, z);
    return Math.abs(d) < voxel * 5 ? d + displace(x, y, z) : d;
  } : smoothField;
  const lo = [1e9, 1e9, 1e9];
  const hi = [-1e9, -1e9, -1e9];
  for (const p of prims) {
    if (p.op !== 'add' || !p.lo || !p.hi) continue;
    for (let i = 0; i < 3; i++) {
      lo[i] = Math.min(lo[i]!, p.lo[i]!);
      hi[i] = Math.max(hi[i]!, p.hi[i]!);
    }
  }
  const pad = voxel * 2.5;
  const n = [0, 0, 0];
  for (let i = 0; i < 3; i++) {
    lo[i] = lo[i]! - pad;
    hi[i] = hi[i]! + pad;
    n[i] = Math.ceil((hi[i]! - lo[i]!) / voxel) + 1;
  }
  const [nx, ny, nz] = n as [number, number, number];
  const [ox, oy, oz] = lo as [number, number, number];
  const vals = new Float32Array(nx * ny * nz);
  const B = 4;
  const reach = voxel * B * 0.87 * 1.35 + voxel;
  for (let bz = 0; bz < nz; bz += B) {
    for (let by = 0; by < ny; by += B) {
      for (let bx = 0; bx < nx; bx += B) {
        const c = f(
          ox + (bx + (B - 1) / 2) * voxel,
          oy + (by + (B - 1) / 2) * voxel,
          oz + (bz + (B - 1) / 2) * voxel,
        );
        const far = Math.abs(c) > reach;
        for (let z = bz; z < Math.min(nz, bz + B); z++) {
          for (let y = by; y < Math.min(ny, by + B); y++) {
            for (let x = bx; x < Math.min(nx, bx + B); x++) {
              vals[x + nx * (y + ny * z)] = far ? c : f(ox + x * voxel, oy + y * voxel, oz + z * voxel);
            }
          }
        }
      }
    }
  }

  const ids = new Int32Array(nx * ny * nz).fill(-1);
  const pos: number[] = [];
  const idx: number[] = [];
  const at = (x: number, y: number, z: number): number => vals[x + nx * (y + ny * z)]!;
  const corner = new Float32Array(8);

  for (let z = 0; z < nz - 1; z++) {
    for (let y = 0; y < ny - 1; y++) {
      for (let x = 0; x < nx - 1; x++) {
        let mask = 0;
        for (let i = 0; i < 8; i++) {
          const v = at(x + (i & 1), y + ((i >> 1) & 1), z + ((i >> 2) & 1));
          corner[i] = v;
          if (v < 0) mask |= 1 << i;
        }
        if (mask === 0 || mask === 255) continue;
        let sx = 0;
        let sy = 0;
        let sz = 0;
        let c = 0;
        for (let i = 0; i < 8; i++) {
          for (let a = 0; a < 3; a++) {
            const j = i | (1 << a);
            if (j === i) continue;
            const v0 = corner[i]!;
            const v1 = corner[j]!;
            if (v0 < 0 === v1 < 0) continue;
            const t = v0 / (v0 - v1);
            sx += (i & 1) + (a === 0 ? t : 0);
            sy += ((i >> 1) & 1) + (a === 1 ? t : 0);
            sz += ((i >> 2) & 1) + (a === 2 ? t : 0);
            c++;
          }
        }
        ids[x + nx * (y + ny * z)] = pos.length / 3;
        pos.push(ox + (x + sx / c) * voxel, oy + (y + sy / c) * voxel, oz + (z + sz / c) * voxel);
      }
    }
  }

  const quad = (a: number, b: number, c: number, d: number, flip: boolean): void => {
    if (a < 0 || b < 0 || c < 0 || d < 0) return;
    if (flip) idx.push(a, c, b, a, d, c);
    else idx.push(a, b, c, a, c, d);
  };
  const id = (x: number, y: number, z: number): number => ids[x + nx * (y + ny * z)]!;
  for (let z = 1; z < nz - 1; z++) {
    for (let y = 1; y < ny - 1; y++) {
      for (let x = 1; x < nx - 1; x++) {
        const s = at(x, y, z) < 0;
        if (s !== at(x + 1, y, z) < 0)
          quad(id(x, y - 1, z - 1), id(x, y, z - 1), id(x, y, z), id(x, y - 1, z), !s);
        if (s !== at(x, y + 1, z) < 0)
          quad(id(x - 1, y, z - 1), id(x - 1, y, z), id(x, y, z), id(x, y, z - 1), !s);
        if (s !== at(x, y, z + 1) < 0)
          quad(id(x - 1, y - 1, z), id(x, y - 1, z), id(x, y, z), id(x - 1, y, z), !s);
      }
    }
  }

  // Snap vertices onto the true surface and take analytic normals.
  const count = pos.length / 3;
  const position = new Float32Array(pos);
  const normal = new Float32Array(count * 3);
  const e = voxel * 0.4;
  const snaps = prims.filter((p) => p.snap);
  const uncut = field(prims.filter((p) => !p.snap));
  for (let i = 0; i < count; i++) {
    let x = position[i * 3]!;
    let y = position[i * 3 + 1]!;
    let z = position[i * 3 + 2]!;
    let gx = 0;
    let gy = 0;
    let gz = 0;
    for (let it = 0; it < 3; it++) {
      gx = f(x + e, y, z) - f(x - e, y, z);
      gy = f(x, y + e, z) - f(x, y - e, z);
      gz = f(x, y, z + e) - f(x, y, z - e);
      const l = Math.hypot(gx, gy, gz) || 1;
      gx /= l;
      gy /= l;
      gz /= l;
      if (it === 2) break;
      const d = Math.max(-voxel * 0.6, Math.min(voxel * 0.6, f(x, y, z)));
      x -= gx * d;
      y -= gy * d;
      z -= gz * d;
    }
    // Rim vertices slide onto the exact crease and keep the garment's own normal,
    // which gives clean hems and cuffs at a modest triangle count.
    const near = snaps.filter((p) => Math.abs(p.f(x, y, z)) < voxel * 0.62);
    if (near.length) {
      const rim = Math.abs(uncut(x, y, z)) < voxel * 0.95;
      const h = 2e-4;
      for (let it = 0; it < (rim ? 3 : 1); it++) {
        if (rim) {
          const d0 = Math.max(-voxel, Math.min(voxel, uncut(x, y, z)));
          gx = uncut(x + e, y, z) - uncut(x - e, y, z);
          gy = uncut(x, y + e, z) - uncut(x, y - e, z);
          gz = uncut(x, y, z + e) - uncut(x, y, z - e);
          const l = Math.hypot(gx, gy, gz) || 1;
          gx /= l;
          gy /= l;
          gz /= l;
          x -= gx * d0;
          y -= gy * d0;
          z -= gz * d0;
        }
        for (const p of near) {
          const d = p.f(x, y, z);
          const nx = (p.f(x + h, y, z) - p.f(x - h, y, z)) / (2 * h);
          const ny = (p.f(x, y + h, z) - p.f(x, y - h, z)) / (2 * h);
          const nz = (p.f(x, y, z + h) - p.f(x, y, z - h)) / (2 * h);
          x -= nx * d;
          y -= ny * d;
          z -= nz * d;
        }
      }
    }
    position[i * 3] = x;
    position[i * 3 + 1] = y;
    position[i * 3 + 2] = z;
    normal[i * 3] = gx;
    normal[i * 3 + 1] = gy;
    normal[i * 3 + 2] = gz;
  }
  return { position, normal, index: new Uint32Array(idx) };
}

/** Marches from `z0` toward -Z and returns the first surface z, or null. */
export function surfaceZ(f: Dist, x: number, y: number, z0 = 0.5): number | null {
  let z = z0;
  for (let i = 0; i < 80; i++) {
    const d = f(x, y, z);
    if (d < 0.0006) return z;
    z -= Math.max(0.0008, d * 0.9);
    if (z < -0.5) return null;
  }
  return null;
}
