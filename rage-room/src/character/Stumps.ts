import { BufferAttribute, BufferGeometry, Color, Matrix4, Mesh, MeshStandardMaterial, Vector3 } from 'three';
import { Rng } from '../core/mathx.ts';
import { Bone, BONE_COUNT, BONE_PARENT, type BodyPlan } from '../ragdoll/BodyPlan.ts';
import type { Ragdoll } from '../ragdoll/Ragdoll.ts';
import { Part } from './CharacterMesh.ts';
import { FLESH, splatterColor, tissue } from './Flesh.ts';

const GONE = 200;

/** The hole left on one side of a cut, in bind space. */
export interface Hole {
  joint: number;
  /** Bone the stump is attached to. */
  bone: number;
  centre: Vector3;
  /** Points out of the hole. */
  out: Vector3;
  u: Vector3;
  v: Vector3;
  /** Half-widths along u and v. */
  ru: number;
  rv: number;
}

/**
 * Splits a sculpted body along its severed joints. Every vertex goes with the piece it
 * mostly belongs to, triangles spanning two pieces are dropped, and what is left of the
 * edge tells how big the hole is. Shares all other vertex data with the original.
 */
export function carve(base: BufferGeometry, doll: Ragdoll): { geometry: BufferGeometry; holes: Hole[] } {
  const piece = new Uint8Array(BONE_COUNT);
  for (let i = 0; i < BONE_COUNT; i++) piece[i] = doll.gone[i] ? GONE + doll.piece[i]! : doll.piece[i]!;
  const si = base.getAttribute('skinIndex').array as Uint8Array;
  const sw = base.getAttribute('skinWeight').array as Float32Array;
  const pos = base.getAttribute('position').array as Float32Array;
  const mat = base.getAttribute('aMat').array as Float32Array;
  const index = base.index!.array as Uint32Array;
  const n = si.length / 4;
  const own = new Uint8Array(n);
  const weight = new Float32Array(sw.length);
  for (let i = 0; i < n; i++) {
    const o = i * 4;
    let best = 0;
    let most = -9;
    for (let a = 0; a < 4; a++) {
      if (!sw[o + a]) continue;
      const p = piece[si[o + a]!]!;
      let sum = 0;
      for (let b = 0; b < 4; b++) if (piece[si[o + b]!] === p) sum += sw[o + b]!;
      // Things tear, they are not cut: let the seam wander.
      if (sum < 0.995) {
        const x = pos[i * 3]! + p * 0.37;
        const y = pos[i * 3 + 1]!;
        const z = pos[i * 3 + 2]!;
        sum += 0.34 * Math.sin(x * 97 + z * 61) * Math.sin(y * 83 - z * 113 + 1.7);
      }
      if (sum > most) {
        most = sum;
        best = p;
      }
    }
    own[i] = best;
    let kept = 0;
    for (let a = 0; a < 4; a++) if (piece[si[o + a]!] === best) kept += sw[o + a]!;
    for (let a = 0; a < 4; a++) weight[o + a] = piece[si[o + a]!] === best ? sw[o + a]! / kept : 0;
  }

  // One entry per side of every cut.
  interface Rim { joint: number; bone: number; sign: number; pts: number[] }
  const rims = new Map<string, Rim>();
  for (let b = 1; b < BONE_COUNT; b++) {
    const p = BONE_PARENT[b]!;
    if (piece[b] === piece[p]) continue;
    if (piece[p]! < GONE) rims.set(`${piece[p]}:${piece[b]}`, { joint: b - 1, bone: p, sign: 1, pts: [] });
    if (piece[b]! < GONE) rims.set(`${piece[b]}:${piece[p]}`, { joint: b - 1, bone: b, sign: -1, pts: [] });
  }
  const keep: number[] = [];
  for (let t = 0; t < index.length; t += 3) {
    const a = index[t]!;
    const b = index[t + 1]!;
    const c = index[t + 2]!;
    const pa = own[a]!;
    const pb = own[b]!;
    const pc = own[c]!;
    if (pa === pb && pb === pc) {
      if (pa < GONE) keep.push(a, b, c);
      continue;
    }
    if (mat[a * 4 + 3] === Part.Hair) continue;
    for (const [i, x, y] of [[a, pb, pc], [b, pa, pc], [c, pa, pb]] as const) {
      const other = x !== own[i] ? x : y;
      const r = rims.get(`${own[i]}:${other}`);
      if (r) r.pts.push(pos[i * 3]!, pos[i * 3 + 1]!, pos[i * 3 + 2]!);
    }
  }

  const holes: Hole[] = [];
  for (const r of rims.values()) {
    const def = doll.plan.joints[r.joint]!;
    const out = limbAxis(doll.plan, r.joint).multiplyScalar(r.sign);
    const u = new Vector3(0, 0, 1).addScaledVector(out, -out.z).normalize();
    const v = out.clone().cross(u);
    const k = r.pts.length / 3;
    const centre = def.pos.clone();
    let ru = 0.05 * doll.plan.scale;
    let rv = ru;
    if (k > 5) {
      centre.set(0, 0, 0);
      for (let i = 0; i < r.pts.length; i += 3) centre.add(_v.fromArray(r.pts, i));
      centre.divideScalar(k);
      ru = rv = 0;
      for (let i = 0; i < r.pts.length; i += 3) {
        _v.fromArray(r.pts, i).sub(centre);
        ru += _v.dot(u) ** 2;
        rv += _v.dot(v) ** 2;
      }
      // Points on an ellipse average half their squared half-width.
      ru = Math.sqrt((2 * ru) / k);
      rv = Math.sqrt((2 * rv) / k);
    }
    holes.push({ joint: r.joint, bone: r.bone, centre, out, u, v, ru, rv });
  }

  const g = new BufferGeometry();
  for (const name of SHARED) g.setAttribute(name, base.getAttribute(name));
  g.setAttribute('skinWeight', new BufferAttribute(weight, 4));
  g.setIndex(new BufferAttribute(new Uint32Array(keep), 1));
  g.boundingSphere = base.boundingSphere;
  return { geometry: g, holes };
}

const SHARED = ['position', 'normal', 'color', 'aMat', 'skinIndex'] as const;

/** Frees what `carve` made without touching the buffers it borrowed. */
export function release(g: BufferGeometry): void {
  for (const name of SHARED) g.deleteAttribute(name);
  g.dispose();
}

/** Bind-space direction from a joint into the limb beyond it. */
export function limbAxis(plan: BodyPlan, joint: number): Vector3 {
  const def = plan.joints[joint]!;
  if (joint === Bone.FootL - 1 || joint === Bone.FootR - 1) return new Vector3(0, -1, 0);
  return plan.bones[def.child]!.center.clone().sub(def.pos).setZ(0).normalize();
}

// ------------------------------------------------------------------------ meat

const KIND = { Meat: 0, Fat: 1, Bone: 2, Marrow: 3, Cord: 4 } as const;

class Sculpt {
  private readonly pos: number[] = [];
  private readonly col: number[] = [];
  private readonly kind: number[] = [];
  private readonly idx: number[] = [];

  vertex(x: number, y: number, z: number, kind: number, shade = 1): number {
    this.pos.push(x, y, z);
    this.col.push(shade, shade, shade);
    this.kind.push(kind);
    return this.pos.length / 3 - 1;
  }

  /** Joins rows of `n` vertices each into a closed tube. */
  tube(rows: number[], n: number): void {
    for (let r = 0; r + 1 < rows.length; r++) {
      for (let i = 0; i < n; i++) {
        const j = (i + 1) % n;
        const a = rows[r]! + i;
        const b = rows[r]! + j;
        const c = rows[r + 1]! + i;
        const d = rows[r + 1]! + j;
        this.idx.push(a, c, b, b, c, d);
      }
    }
  }
  fan(centre: number, row: number, n: number): void {
    for (let i = 0; i < n; i++) this.idx.push(centre, row + ((i + 1) % n), row + i);
  }

  finish(): BufferGeometry {
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(new Float32Array(this.pos), 3));
    g.setAttribute('color', new BufferAttribute(new Float32Array(this.col), 3));
    g.setAttribute('aKind', new BufferAttribute(new Float32Array(this.kind), 1));
    g.setIndex(this.idx);
    g.computeVertexNormals();
    return g;
  }
}

/** Broken end of a bone, jagged, with the marrow showing. */
function boneEnd(s: Sculpt, r: Rng, cx: number, cz: number, rad: number, from: number, to: number, rag: number, lean = 0): void {
  const n = 12;
  const rows: number[] = [];
  const tips = Array.from({ length: n }, () => r.range(-1, 1));
  const ring = (y: number, k: number, kind: number, jag: number, shade: number): number => {
    let first = -1;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2;
      const yy = y + jag * tips[i]! + jag * 0.6 * Math.sin(a * 2 + cx * 9);
      const v = s.vertex(cx + Math.cos(a) * rad * k + lean * (yy - from), yy, cz + Math.sin(a) * rad * k, kind, shade);
      if (first < 0) first = v;
    }
    return first;
  };
  rows.push(ring(from, 1.12, KIND.Bone, 0, 0.45), ring((from + to) / 2, 0.96, KIND.Bone, 0, 0.9), ring(to, 1, KIND.Bone, rag, 1), ring(to - rag * 0.3, 0.68, KIND.Bone, rag, 0.85), ring(to - rag * 1.6, 0.56, KIND.Marrow, 0, 0.7));
  s.tube(rows, n);
  s.fan(s.vertex(cx + lean * (to - from), to - rag * 2, cz, KIND.Marrow, 0.5), rows[4]!, n);
}

/** A vessel or tendon hanging out of the end. */
function cord(s: Sculpt, r: Rng, x: number, z: number, rad: number, len: number): void {
  const n = 6;
  const rows: number[] = [];
  const steps = 6;
  let px = x;
  let pz = z;
  let y = 0.05;
  let dx = x * r.range(0.4, 1.5) + r.range(-0.3, 0.3);
  let dz = z * r.range(0.4, 1.5) + r.range(-0.3, 0.3);
  for (let k = 0; k <= steps; k++) {
    const t = k / steps;
    const w = rad * (1 - t * 0.55);
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2;
      const v = s.vertex(px + Math.cos(a) * w, y, pz + Math.sin(a) * w, KIND.Cord, 0.7 + 0.5 * t);
      if (i === 0) rows.push(v);
    }
    px += (dx * len) / steps;
    pz += (dz * len) / steps;
    y += (len / steps) * (1 - t * 1.25);
    dx += r.range(-0.7, 0.7);
    dz += r.range(-0.7, 0.7);
  }
  s.tube(rows, n);
  s.fan(s.vertex(px, y, pz, KIND.Cord, 0.6), rows[steps]!, n);
}

/** Unit stump: radius 1, facing +Y. `bones` is how many come out of it. */
function meatCap(seed: number, bones: number, neck: boolean): BufferGeometry {
  const r = new Rng(seed);
  const s = new Sculpt();
  const n = 30;
  const wave = Array.from({ length: 5 }, () => [r.range(0, 6.28), r.range(0.4, 1)] as const);
  const rough = (a: number, q: number): number => {
    let h = 0;
    wave.forEach(([p, w], i) => (h += Math.sin(a * (i + 2) + p + q * (5 + i * 3)) * w * (0.11 / (1 + i * 0.35))));
    return h;
  };
  const rows: number[] = [];
  const ring = (q: number, y: number, kind: number, shade: number, jag = 1): void => {
    let first = -1;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2;
      const e = rough(a, q) * jag;
      const k = q * (1 + e * 0.25);
      const v = s.vertex(Math.cos(a) * k, y + e * 0.75, Math.sin(a) * k, kind, shade * (0.82 + e * 1.6));
      if (first < 0) first = v;
    }
    rows.push(first);
  };
  const mid = s.vertex(0, 0.26, 0, KIND.Meat, 0.6);
  ring(0.14, 0.3, KIND.Meat, 0.7);
  ring(0.28, 0.34, KIND.Meat, 0.95);
  ring(0.42, 0.33, KIND.Meat, 1.05);
  ring(0.56, 0.3, KIND.Meat, 0.95);
  ring(0.69, 0.24, KIND.Meat, 1.05);
  ring(0.82, 0.16, KIND.Meat, 0.95);
  ring(0.91, 0.1, KIND.Meat, 0.8);
  ring(0.95, 0.085, KIND.Fat, 0.85);
  ring(1.0, 0.03, KIND.Fat, 0.75);
  ring(1.05, -0.05, KIND.Meat, 0.6);
  ring(1.03, -0.3, KIND.Meat, 0.35, 0.4);
  ring(0.94, -0.85, KIND.Meat, 0.15, 0);
  s.fan(mid, rows[0]!, n);
  // Built from the middle outwards, so the walls have to be joined the other way round.
  s.tube(rows.reverse(), n);
  if (neck) {
    // Spine at the back, windpipe in front of it.
    boneEnd(s, r, -0.36, 0, 0.27, 0.1, 0.62, 0.09);
    boneEnd(s, r, 0.3, 0.02, 0.2, 0.1, 0.46, 0.03);
    for (const [x, z] of [[0.1, 0.52], [0.08, -0.5], [-0.05, 0.62]] as const) cord(s, r, x, z, 0.06, r.range(0.5, 0.95));
  } else if (bones === 2) {
    boneEnd(s, r, 0.02, 0.36, 0.2, 0.1, r.range(0.7, 1.1), 0.16, 0.1);
    boneEnd(s, r, -0.05, -0.38, 0.17, 0.1, r.range(0.45, 0.8), 0.14, -0.1);
    for (let i = 0; i < 4; i++) cord(s, r, r.range(-0.6, 0.6), r.range(-0.6, 0.6), 0.05, r.range(0.5, 1.2));
  } else {
    boneEnd(s, r, 0.04, 0.02, 0.27, 0.1, r.range(0.7, 1.05), 0.17, r.range(-0.12, 0.12));
    for (let i = 0; i < 4; i++) {
      const a = r.range(0, 6.28);
      cord(s, r, Math.cos(a) * 0.55, Math.sin(a) * 0.55, 0.055, r.range(0.4, 1.05));
    }
  }
  return s.finish();
}

/** A splintered end of bone that has come through the skin. Along +Y, about 7 cm long. */
function shard(seed: number): BufferGeometry {
  const s = new Sculpt();
  const r = new Rng(seed);
  boneEnd(s, r, 0, 0, 0.0115, -0.03, 0.046, 0.013, 0.12);
  return s.finish();
}

let caps: { one: BufferGeometry[]; two: BufferGeometry[]; neck: BufferGeometry; shard: BufferGeometry[] } | null = null;
const kit = (): NonNullable<typeof caps> =>
  (caps ??= { one: [meatCap(3, 1, false), meatCap(8, 1, false)], two: [meatCap(5, 2, false), meatCap(12, 2, false)], neck: meatCap(21, 0, true), shard: [shard(4), shard(9)] });

const materials: { meat: MeshStandardMaterial | null; dummy: MeshStandardMaterial | null } = { meat: null, dummy: null };

/** Wet tissue, or foam and steel for those who were never alive. */
function capMaterial(dry: boolean): MeshStandardMaterial {
  const key = dry ? 'dummy' : 'meat';
  const had = materials[key];
  if (had) return had;
  const m = new MeshStandardMaterial({ vertexColors: true, roughness: 0.25, metalness: 0 });
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uGoo = splatterColor;
    sh.uniforms.uTint = tissue.tint;
    sh.uniforms.uAlt = tissue.alt;
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float aKind;\nvarying float vKind;\nvarying vec3 vAt;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvKind = aKind;\nvAt = position * vec3(length(modelMatrix[0].xyz), length(modelMatrix[1].xyz), length(modelMatrix[2].xyz));');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>\nvarying float vKind;\nvarying vec3 vAt;\n${FLESH}\nfloat capRough; float capMetal; float capHeight;`)
      .replace(
        '#include <color_fragment>',
        dry
          ? /* glsl */ `{
  float g = cNoise(vAt * 260.0) * 0.6 + cNoise(vAt * 90.0) * 0.4;
  float rod = step(1.5, vKind) * step(vKind, 3.5);
  vec3 foam = mix(vec3(0.42, 0.25, 0.07), vec3(0.85, 0.62, 0.27), g);
  diffuseColor.rgb = mix(foam, mix(vec3(0.3, 0.31, 0.33), vec3(0.5, 0.06, 0.04), step(3.5, vKind)), max(rod, step(3.5, vKind))) * vColor.rgb;
  capRough = mix(0.95, 0.35, rod); capMetal = rod; capHeight = g * 0.003 * (1.0 - rod);
}`
          : /* glsl */ `{
  float h; float h2;
  vec3 c = muscleAt(vAt, vec3(0.0, 1.0, 0.0), h) * 1.25;
  // Bundles seen end on: rounded, packed, with pale seams.
  float seam = smoothstep(0.075, 0.0, abs(cNoise(vAt * vec3(105.0, 30.0, 105.0) + 11.0) - 0.5));
  c = mix(c, styled(vec3(0.42, 0.14, 0.1)), seam * 0.38);
  h += (1.0 - seam) * 0.8;
  float fat = smoothstep(0.3, 0.8, vKind) * (1.0 - smoothstep(1.2, 1.7, vKind));
  c = mix(c, fatAt(vAt, h2), fat * 0.9);
  float bone = smoothstep(1.5, 1.95, vKind) * (1.0 - smoothstep(2.05, 2.6, vKind));
  c = mix(c, boneAt(vAt * 0.8) * 1.05, bone);
  float marrow = smoothstep(2.5, 2.9, vKind) * (1.0 - smoothstep(3.05, 3.4, vKind));
  c = mix(c, styled(mix(vec3(0.16, 0.01, 0.01), vec3(0.4, 0.08, 0.04), cNoise(vAt * 700.0))), marrow);
  float cord = smoothstep(3.6, 3.95, vKind);
  c = mix(c, styled(mix(vec3(0.3, 0.02, 0.025), vec3(0.62, 0.34, 0.26), cNoise(vAt * vec3(300.0, 60.0, 300.0)))), cord);
  // Blood lies in the low places.
  float pool = smoothstep(0.5, 0.75, cNoise(vAt * 75.0 + 4.0)) * (1.0 - bone * 0.6);
  c = mix(c, uGoo * 0.85, pool * 0.7);
  diffuseColor.rgb = c * vColor.rgb;
  capRough = mix(mix(mix(0.62, 0.36, smoothstep(0.3, 0.7, vColor.r)), 0.46, bone), 0.14, pool); capMetal = 0.0; capHeight = (h * 0.0022 + fat * h2 * 0.0012) * (1.0 - bone * 0.8) * (1.0 - pool);
}`,
      )
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = capRough;')
      .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = capMetal;')
      .replace(
        '#include <normal_fragment_maps>',
        /* glsl */ `{
  vec3 dpx = dFdx(-vViewPosition); vec3 dpy = dFdy(-vViewPosition);
  float hx = dFdx(capHeight); float hy = dFdy(capHeight);
  vec3 r1 = cross(dpy, normal); vec3 r2 = cross(normal, dpx);
  float det = dot(dpx, r1);
  vec3 g = sign(det) * (hx * r1 + hy * r2);
  vec3 bumped = abs(det) * normal - clamp(g, vec3(-abs(det)) * 1.5, vec3(abs(det)) * 1.5);
  float len = dot(bumped, bumped);
  if (len > 1e-24) normal = bumped * inversesqrt(len);
}`,
      );
  };
  m.customProgramCacheKey = () => `rage-stump-${key}`;
  materials[key] = m;
  return m;
}

/** One stump or bone splinter, riding on a bone. */
export interface Attachment {
  mesh: Mesh;
  bone: number;
  /** Relative to the centre of the bone. */
  local: Matrix4;
}

export function stumpFor(plan: BodyPlan, h: Hole, dry: boolean): Attachment {
  const k = kit();
  const j = h.joint;
  const geometry = j === Bone.Head - 1 ? k.neck : [Bone.HandL - 1, Bone.HandR - 1, Bone.FootL - 1, Bone.FootR - 1].includes(j as never) ? k.two[h.out.y > 0 ? 0 : 1]! : k.one[h.out.y > 0 ? 0 : 1]!;
  const mesh = new Mesh(geometry, capMaterial(dry));
  mesh.castShadow = mesh.receiveShadow = true;
  // The spine sits at the back of the neck: point the cap's -X that way.
  const x = j === Bone.Head - 1 ? new Vector3(0, 0, 1) : h.v;
  const z = x.clone().cross(h.out).normalize();
  // The skin of the head hangs wider than the neck it came off.
  const fit = h.bone === Bone.Head ? 1.14 : 1.01;
  const rx = (j === Bone.Head - 1 ? h.ru : h.rv) * fit;
  const rz = (j === Bone.Head - 1 ? h.rv : h.ru) * fit;
  const ry = Math.min(rx, rz);
  const at = h.centre.clone().addScaledVector(h.out, -0.002).sub(plan.bones[h.bone]!.center);
  const local = new Matrix4().makeBasis(x.clone().multiplyScalar(rx), h.out.clone().multiplyScalar(ry), z.multiplyScalar(rz)).setPosition(at);
  return ride(mesh, h.bone, local);
}

/** A broken bone poking out where the limb was hit. */
export function shardFor(plan: BodyPlan, bone: number, at: Vector3, into: Vector3, along: Vector3, seed: number): Attachment {
  const k = kit();
  const mesh = new Mesh(k.shard[seed % k.shard.length]!, capMaterial(false));
  mesh.castShadow = mesh.receiveShadow = true;
  const y = into.clone().multiplyScalar(-1).addScaledVector(along, 0.75).normalize();
  const x = y.clone().cross(along).normalize();
  const z = x.clone().cross(y);
  mesh.userData.shard = true;
  const s = plan.scale;
  const local = new Matrix4().makeBasis(x.multiplyScalar(s), y.multiplyScalar(s), z.multiplyScalar(s)).setPosition(at.clone().sub(plan.bones[bone]!.center));
  return ride(mesh, bone, local);
}

function ride(mesh: Mesh, bone: number, local: Matrix4): Attachment {
  mesh.matrixAutoUpdate = false;
  mesh.matrixWorldAutoUpdate = false;
  mesh.frustumCulled = false;
  return { mesh, bone, local };
}

/** Sets what flesh and blood are made of. */
export function setTissue(blood: string, tint: string | null): void {
  splatterColor.value.set(blood);
  tissue.alt.value = tint ? 1 : 0;
  if (tint) tissue.tint.value.copy(new Color(tint));
}

const _v = new Vector3();
