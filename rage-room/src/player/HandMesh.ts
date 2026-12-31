import { splatterColor } from '../character/Flesh.ts';
import {
  Bone,
  BufferAttribute,
  BufferGeometry,
  Color,
  Group,
  Mesh,
  MeshStandardMaterial,
  Quaternion,
  Matrix4,
  Skeleton,
  SkinnedMesh,
  Sphere,
  Vector3,
} from 'three';
import { clamp01, lerp, smoothstep } from '../core/mathx.ts';
import { ball, cone, polygonize, type Prim, rbox } from '../character/sdf.ts';

/**
 * The player's work gloves. A right hand is sculpted in a relaxed open pose, skinned to
 * sixteen finger joints, and mirrored for the left. Frame: wrist at the origin, fingers
 * along -Z, back of the hand +Y, thumb at -X.
 */

type V3 = [number, number, number];
interface FingerDef {
  base: V3;
  yaw: number;
  len: [number, number, number];
  r: [number, number];
}

const FINGERS: FingerDef[] = [
  { base: [-0.0305, 0.002, -0.092], yaw: 0.13, len: [0.041, 0.027, 0.02], r: [0.0118, 0.0097] },
  { base: [-0.0098, 0.0055, -0.098], yaw: 0.02, len: [0.045, 0.03, 0.021], r: [0.0121, 0.01] },
  { base: [0.0115, 0.0035, -0.094], yaw: -0.09, len: [0.042, 0.028, 0.02], r: [0.0117, 0.0096] },
  { base: [0.0318, -0.001, -0.084], yaw: -0.22, len: [0.033, 0.022, 0.018], r: [0.0104, 0.0087] },
];
const REST = 0.13;
/** Thumb chain: root, knuckle, joint, tip. */
const THUMB: V3[] = [
  [-0.026, -0.005, -0.022],
  [-0.0545, -0.013, -0.05],
  [-0.0665, -0.0165, -0.081],
  [-0.072, -0.0185, -0.106],
];

interface Chain {
  joints: Vector3[];
  tip: Vector3;
  /** Local frames: -Z along the bone, flexing towards -Y. */
  frames: Quaternion[];
  radii: number[];
}

function frame(dir: Vector3, flex: Vector3): Quaternion {
  const z = dir.clone().negate().normalize();
  const y = flex.clone().negate().addScaledVector(z, flex.dot(z)).normalize();
  const x = y.clone().cross(z).normalize();
  return new Quaternion().setFromRotationMatrix(new Matrix4().makeBasis(x, y, z));
}

function chains(): Chain[] {
  const out: Chain[] = [];
  for (const f of FINGERS) {
    const joints: Vector3[] = [];
    const frames: Quaternion[] = [];
    const p = new Vector3(...f.base);
    for (let i = 0; i < 3; i++) {
      const bend = REST * (i + 0.6);
      const dir = new Vector3(-Math.sin(f.yaw) * Math.cos(bend), -Math.sin(bend), -Math.cos(f.yaw) * Math.cos(bend));
      joints.push(p.clone());
      frames.push(frame(dir, new Vector3(0, -1, 0)));
      p.addScaledVector(dir, f.len[i]!);
    }
    out.push({ joints, tip: p.clone(), frames, radii: [f.r[0], lerp(f.r[0], f.r[1], 0.45), lerp(f.r[0], f.r[1], 0.8), f.r[1]] });
  }
  const t = THUMB.map((v) => new Vector3(...v));
  const flex = new Vector3(0.78, -0.62, 0.05);
  out.push({
    joints: [t[0]!, t[1]!, t[2]!],
    tip: t[3]!,
    frames: [0, 1, 2].map((i) => frame(t[i + 1]!.clone().sub(t[i]!), flex)),
    radii: [0.0165, 0.0142, 0.0126, 0.0108],
  });
  return out;
}

const CHAINS = chains();
const FOREARM = 16;
const ELBOW = 17;
/** Sleeve lengths, wrist to elbow and elbow to shoulder. */
export const FORE = 0.28;
export const UPPER = 0.3;

function sculpt(): Prim[] {
  const p: Prim[] = [
    rbox([0.0005, -0.001, -0.052], [0.0435, 0.0172, 0.0465], 0.0145, 0.012),
    cone([0, -0.001, 0.012], [0, -0.001, -0.03], 0.0272, 0.0262, 0.02),
    // Heel of the hand and the pad below the thumb.
    ball([0.022, -0.012, -0.026], 0.017, 0.016),
    ball([-0.021, -0.013, -0.037], 0.0185, 0.016),
  ];
  for (let i = 0; i < 5; i++) {
    const c = CHAINS[i]!;
    const pts = [...c.joints, c.tip];
    for (let k = 0; k < 3; k++) {
      p.push(cone([pts[k]!.x, pts[k]!.y, pts[k]!.z], [pts[k + 1]!.x, pts[k + 1]!.y, pts[k + 1]!.z], c.radii[k]!, c.radii[k + 1]!, i === 4 && k === 0 ? 0.018 : 0.0045));
    }
    // Knuckles and finger joints read on the silhouette of a fist.
    if (i < 4) {
      const j = c.joints[0]!;
      p.push(ball([j.x, j.y + 0.0035, j.z + 0.002], 0.0112, 0.009));
      const k = c.joints[1]!;
      p.push(ball([k.x, k.y + 0.002, k.z], c.radii[1]! * 1.03, 0.004));
    }
  }
  // Knitted cuff, slightly flared, with a rolled hem.
  p.push(cone([0, 0, 0.004], [0, 0.0005, 0.06], 0.0295, 0.0375, 0.012));
  p.push({ ...cone([0, 0.0005, 0.058], [0, 0.0005, 0.066], 0.0395, 0.0395, 0.003) });
  return p;
}

/** Adds the sleeve as a plain tube: cheap, and it needs clean rings for its folds. */
function sleeve(pos: number[], nrm: number[], idx: number[], part: number[]): void {
  const seg = 30;
  const rings: [number, number, number][] = [
    [0.05, 0.03, 0],
    [0.05, 0.0425, 0],
    [0.054, 0.0462, 0],
    [0.075, 0.0478, 0.4],
    [0.1, 0.0472, 1],
    [0.13, 0.05, 1],
    [0.165, 0.0505, 1],
    [0.2, 0.0545, 1],
    [0.23, 0.0565, 1],
    [0.255, 0.0595, 1],
    [0.28, 0.062, 1],
    [0.305, 0.064, 1],
    [0.335, 0.0655, 1],
    [0.38, 0.068, 1],
    [0.44, 0.072, 1],
    [0.51, 0.077, 1],
    [FORE + UPPER, 0.083, 1],
  ];
  const at = (z: number, r: number, wrinkle: number, a: number): Vector3 => {
    const w = 1 + wrinkle * (0.028 * Math.sin(z * 105 + Math.sin(a * 2 + 1) * 1.6) + 0.02 * Math.sin(a * 5 + z * 40));
    return new Vector3(Math.cos(a) * r * w * 1.02, Math.sin(a) * r * w * 0.94 - z * 0.012, z);
  };
  const base = pos.length / 3;
  for (const [z, r, w] of rings) {
    for (let i = 0; i <= seg; i++) {
      const a = (i / seg) * Math.PI * 2;
      const p = at(z, r, w, a);
      const du = at(z, r, w, a + 0.02).sub(p);
      const dv = at(z + 0.002, r + (w ? 0.0001 : 0), w, a).sub(p);
      const n = du.cross(dv).normalize();
      if (n.x * p.x + n.y * p.y < 0) n.negate();
      if (z <= 0.0501 && r < 0.045) n.set(0, 0, -1);
      pos.push(p.x, p.y, p.z);
      nrm.push(n.x, n.y, n.z);
      part.push(1);
    }
  }
  const row = seg + 1;
  for (let k = 0; k < rings.length - 1; k++) {
    for (let i = 0; i < seg; i++) {
      const a = base + k * row + i;
      idx.push(a, a + 1, a + row, a + 1, a + row + 1, a + row);
    }
  }
}

const SEG = new Vector3();
const TMP = new Vector3();
function segDistance(p: Vector3, a: Vector3, b: Vector3): number {
  SEG.copy(b).sub(a);
  const t = clamp01(TMP.copy(p).sub(a).dot(SEG) / SEG.lengthSq());
  return TMP.copy(a).addScaledVector(SEG, t).distanceTo(p);
}

let shared: BufferGeometry | null = null;

function geometry(voxel: number): BufferGeometry {
  if (shared) return shared;
  const m = polygonize(sculpt(), voxel);
  const pos = Array.from(m.position);
  const nrm = Array.from(m.normal);
  const idx = Array.from(m.index);
  const count = pos.length / 3;
  const part = new Array<number>(count).fill(0);
  sleeve(pos, nrm, idx, part);
  const n = pos.length / 3;
  const si = new Uint16Array(n * 4);
  const sw = new Float32Array(n * 4);
  const v = new Vector3();
  for (let i = 0; i < n; i++) {
    v.set(pos[i * 3]!, pos[i * 3 + 1]!, pos[i * 3 + 2]!);
    if (part[i]) {
      const f = smoothstep(FORE - 0.055, FORE + 0.055, v.z);
      si[i * 4] = FOREARM;
      si[i * 4 + 1] = ELBOW;
      sw[i * 4] = 1 - f;
      sw[i * 4 + 1] = f;
      continue;
    }
    if (v.z > -0.018) {
      const f = smoothstep(-0.012, 0.022, v.z);
      si[i * 4] = 0;
      si[i * 4 + 1] = FOREARM;
      sw[i * 4] = 1 - f;
      sw[i * 4 + 1] = f;
      continue;
    }
    let best = 0;
    let bd = 1e9;
    for (let c = 0; c < 5; c++) {
      const ch = CHAINS[c]!;
      const pts = [...ch.joints, ch.tip];
      for (let k = 0; k < 3; k++) {
        const d = segDistance(v, pts[k]!, pts[k + 1]!) - (ch.radii[k]! + ch.radii[k + 1]!) / 2;
        if (d < bd) {
          bd = d;
          best = c;
        }
      }
    }
    const ch = CHAINS[best]!;
    const pts = [...ch.joints, ch.tip];
    const past = (j: number, blend: number): number => {
      const d = pts[j + 1]!.clone().sub(pts[j]!).normalize();
      if (j > 0) d.add(pts[j]!.clone().sub(pts[j - 1]!).normalize()).normalize();
      return smoothstep(-blend, blend, TMP.copy(v).sub(pts[j]!).dot(d));
    };
    const w0 = past(0, best === 4 ? 0.016 : 0.0095);
    const w1 = past(1, 0.0062);
    const w2 = past(2, 0.0058);
    const b = 1 + best * 3;
    si.set([0, b, b + 1, b + 2], i * 4);
    sw.set([1 - w0, w0 * (1 - w1), w0 * w1 * (1 - w2), w0 * w1 * w2], i * 4);
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3));
  g.setAttribute('normal', new BufferAttribute(new Float32Array(nrm), 3));
  g.setAttribute('aPart', new BufferAttribute(new Float32Array(part), 1));
  g.setAttribute('skinIndex', new BufferAttribute(si, 4));
  g.setAttribute('skinWeight', new BufferAttribute(sw, 4));
  g.setIndex(idx);
  g.boundingSphere = new Sphere(new Vector3(0, 0, 0.1), 0.5);
  return (shared = g);
}

export interface GloveUniforms {
  /** 0 = true depth, 0.9 = drawn in front of the world so fists never sink into walls. */
  near: { value: number };
  blood: { value: number };
  bloodColor: { value: Color };
}

export function createGloveMaterial(): { material: MeshStandardMaterial; uniforms: GloveUniforms } {
  const material = new MeshStandardMaterial({ roughness: 0.8 });
  const uniforms: GloveUniforms = {
    near: { value: 0.9 },
    blood: { value: 0 },
    bloodColor: splatterColor,
  };
  material.onBeforeCompile = (s) => {
    s.uniforms.uNear = uniforms.near;
    s.uniforms.uBlood = uniforms.blood;
    s.uniforms.uBloodColor = uniforms.bloodColor;
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float aPart;\nvarying vec3 vBind;\nvarying float vPart;\nuniform float uNear;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvBind = position;\nvPart = aPart;')
      .replace('#include <project_vertex>', '#include <project_vertex>\ngl_Position.z = mix(gl_Position.z, -gl_Position.w, uNear);');
    s.fragmentShader = s.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
varying vec3 vBind;
varying float vPart;
uniform float uBlood;
uniform vec3 uBloodColor;
float gHash(vec3 p) { p = fract(p * vec3(443.897, 441.423, 437.195)); p += dot(p, p.yzx + 19.19); return fract((p.x + p.y) * p.z); }
float gNoise(vec3 p) {
  vec3 i = floor(p); vec3 f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(gHash(i), gHash(i + vec3(1,0,0)), f.x), mix(gHash(i + vec3(0,1,0)), gHash(i + vec3(1,1,0)), f.x), f.y),
             mix(mix(gHash(i + vec3(0,0,1)), gHash(i + vec3(1,0,1)), f.x), mix(gHash(i + vec3(0,1,1)), gHash(i + vec3(1,1,1)), f.x), f.y), f.z);
}
float gRough; float gHeight; float gWet;`,
      )
      .replace(
        '#include <map_fragment>',
        `{
  vec3 q = vBind;
  float grain = gNoise(q * 420.0);
  float soft = gNoise(q * 60.0);
  vec3 knit = vec3(0.70, 0.62, 0.47);
  vec3 rubber = vec3(0.62, 0.135, 0.03);
  vec3 cloth = vec3(0.035, 0.145, 0.135);
  if (vPart > 0.5) {
    float weave = sin((q.x + q.y) * 2600.0) * sin(q.z * 2600.0);
    float seam = smoothstep(0.0016, 0.0006, abs(q.z - 0.066)) ;
    diffuseColor.rgb = cloth * (0.82 + 0.3 * soft + 0.08 * weave) * (1.0 - 0.45 * seam);
    gRough = 0.9; gHeight = weave * 0.00006 + soft * 0.0006;
  } else {
    float edge = gNoise(q * vec3(90.0, 40.0, 90.0)) * 0.012;
    // Dipped: palm side, fingertips and thumb. The knitted back shows through.
    float dip = max(smoothstep(-0.0015, -0.0035, q.y - 0.002 - edge + smoothstep(-0.02, 0.01, q.z) * 0.03),
                    smoothstep(-0.082, -0.0845, q.z + edge * 0.9));
    dip = max(dip, smoothstep(-0.047, -0.0495, q.x + edge * 0.5));
    dip *= 1.0 - smoothstep(-0.008, -0.004, q.z);
    float ribs = sin(atan(q.y, q.x) * 46.0);
    float stitch = sin(q.x * 1500.0 + sin(q.z * 1100.0) * 1.2) * 0.5 + 0.5;
    float cuff = smoothstep(-0.006, 0.002, q.z);
    vec3 base = knit * mix(0.8 + 0.28 * stitch, 0.78 + 0.26 * (ribs * 0.5 + 0.5), cuff);
    float band = smoothstep(0.041, 0.0425, q.z) * (1.0 - smoothstep(0.0515, 0.053, q.z));
    base = mix(base, vec3(0.66, 0.31, 0.035) * (0.85 + 0.15 * ribs), band);
    float crinkle = gNoise(q * 230.0) * 0.6 + gNoise(q * 520.0) * 0.4;
    base = mix(base, rubber * (0.78 + 0.42 * crinkle), dip);
    base *= 0.86 + 0.24 * soft;
    diffuseColor.rgb = base;
    gRough = mix(0.94, 0.5 + 0.2 * grain, dip);
    gHeight = mix(mix(stitch * 0.00035, ribs * 0.0004, cuff), crinkle * 0.0011 + 0.0007, dip);
  }
  gWet = 0.0;
  if (uBlood > 0.001) {
    float n = gNoise(q * 95.0) * 0.55 + gNoise(q * 230.0 + 7.0) * 0.3 + gNoise(q * 30.0 + 3.0) * 0.35;
    float where = smoothstep(0.03, -0.1, q.z);
    float m = smoothstep(1.02 - uBlood * 0.55 * where, 1.06 - uBlood * 0.55 * where, n);
    diffuseColor.rgb = mix(diffuseColor.rgb, uBloodColor * (0.55 + 0.45 * grain), m * 0.94);
    gWet = m;
    gRough = mix(gRough, 0.28, m);
  }
}`,
      )
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = gRough;')
      .replace(
        '#include <normal_fragment_maps>',
        `{
  vec3 dpx = dFdx(-vViewPosition); vec3 dpy = dFdy(-vViewPosition);
  float hx = dFdx(gHeight); float hy = dFdy(gHeight);
  vec3 r1 = cross(dpy, normal); vec3 r2 = cross(normal, dpx);
  float det = dot(dpx, r1);
  vec3 grad = sign(det) * (hx * r1 + hy * r2);
  normal = normalize(abs(det) * normal - clamp(grad, vec3(-abs(det)), vec3(abs(det))) * 0.9);
}`,
      );
  };
  material.customProgramCacheKey = () => 'glove';
  return { material, uniforms };
}

/** Finger curls from 0 (straight) to 1 (fist), thumb flex and opposition. */
export interface HandPose {
  curl: [number, number, number, number];
  thumb: number;
  oppose: number;
  spread: number;
}

export const HAND = {
  relaxed: { curl: [0.24, 0.3, 0.36, 0.42], thumb: 0.2, oppose: 0.15, spread: 0 },
  open: { curl: [0.02, 0, 0.02, 0.06], thumb: 0, oppose: -0.1, spread: 1 },
  fist: { curl: [0.98, 1, 1, 1], thumb: 0.75, oppose: 1, spread: -0.6 },
  grip: { curl: [0.72, 0.76, 0.78, 0.8], thumb: 0.62, oppose: 0.85, spread: -0.3 },
  cup: { curl: [0.36, 0.38, 0.4, 0.42], thumb: 0.25, oppose: 0.45, spread: 0.4 },
  pinch: { curl: [0.62, 0.68, 0.72, 0.76], thumb: 0.45, oppose: 0.8, spread: 0 },
  point: { curl: [0, 0.95, 1, 1], thumb: 0.7, oppose: 1, spread: -0.4 },
  claw: { curl: [0.42, 0.42, 0.44, 0.48], thumb: 0.35, oppose: 0.4, spread: 0.9 },
} satisfies Record<string, HandPose>;
export type HandPoseName = keyof typeof HAND;

const clonePose = (p: HandPose): HandPose => ({ ...p, curl: [...p.curl] });

/** One gloved hand with a wrist, fingers and forearm. */
export class HandRig {
  readonly group = new Group();
  readonly mesh: SkinnedMesh;
  private readonly bones: Bone[] = [];
  private readonly rest: Quaternion[] = [];
  private readonly pose: HandPose = clonePose(HAND.relaxed);
  private readonly goal: HandPose = clonePose(HAND.relaxed);

  constructor(material: MeshStandardMaterial, left: boolean, voxel: number) {
    const palm = new Bone();
    this.bones.push(palm);
    for (const c of CHAINS) {
      let parent: Bone = palm;
      const pq = new Quaternion();
      const pp = new Vector3();
      for (let k = 0; k < 3; k++) {
        const b = new Bone();
        const inv = pq.clone().invert();
        b.position.copy(c.joints[k]!).sub(pp).applyQuaternion(inv);
        b.quaternion.copy(inv).multiply(c.frames[k]!);
        this.rest.push(b.quaternion.clone());
        parent.add(b);
        parent = b;
        pp.copy(c.joints[k]!);
        pq.copy(c.frames[k]!);
        this.bones.push(b);
      }
    }
    // The sleeve hangs off the palm directly, so either half can stretch on its own.
    const arm = new Bone();
    const elbow = new Bone();
    elbow.position.z = FORE;
    palm.add(arm, elbow);
    this.bones.push(arm, elbow);
    this.mesh = new SkinnedMesh(geometry(voxel), material);
    this.mesh.add(palm);
    this.mesh.updateMatrixWorld(true);
    this.mesh.bind(new Skeleton(this.bones));
    this.mesh.frustumCulled = false;
    this.mesh.receiveShadow = true;
    this.mesh.castShadow = false;
    this.group.add(this.mesh);
    if (left) this.group.scale.x = -1;
  }

  aim(pose: HandPose): void {
    this.goal.curl = [...pose.curl];
    this.goal.thumb = pose.thumb;
    this.goal.oppose = pose.oppose;
    this.goal.spread = pose.spread;
  }

  /** Extra curl on top of the goal, e.g. to fit a thicker handle. */
  update(dt: number, rate = 18): void {
    const k = 1 - Math.exp(-rate * dt);
    const p = this.pose;
    const g = this.goal;
    for (let i = 0; i < 4; i++) p.curl[i] = lerp(p.curl[i]!, g.curl[i]!, k);
    p.thumb = lerp(p.thumb, g.thumb, k);
    p.oppose = lerp(p.oppose, g.oppose, k);
    p.spread = lerp(p.spread, g.spread, k);
    for (let f = 0; f < 4; f++) {
      const c = p.curl[f]!;
      const b = 1 + f * 3;
      this.bend(b, -(c * 1.42) + 0.08, (1.5 - f) * -0.09 * p.spread);
      this.bend(b + 1, -(c * 1.72) + 0.1, 0);
      this.bend(b + 2, -(c * 1.12) + 0.08, 0);
    }
    const t = p.thumb;
    // Opposition swings the whole thumb under the palm and rolls it to face the fingers.
    _q.setFromAxisAngle(_z, p.oppose * 0.5);
    this.bones[13]!.quaternion.copy(_q2.setFromAxisAngle(_y, -p.oppose * 0.42)).multiply(_q).multiply(this.rest[12]!);
    this.bones[13]!.quaternion.multiply(_q.setFromAxisAngle(_x, -t * 0.35));
    this.bend(14, -t * 0.85, 0);
    this.bend(15, -t * 1.05, 0);
  }

  /** Runs the sleeve from the wrist through the elbow to the shoulder, both given in root space. */
  reach(elbow: Vector3, shoulder: Vector3): void {
    const g = this.group;
    _q.copy(g.quaternion).invert();
    for (const v of [elbow, shoulder]) {
      v.sub(g.position).applyQuaternion(_q);
      v.x *= g.scale.x;
    }
    const fore = this.bones[FOREARM]!;
    const upper = this.bones[ELBOW]!;
    const len = elbow.length();
    _f.copy(elbow).divideScalar(len);
    fore.quaternion.setFromUnitVectors(_z, _f);
    fore.scale.z = len / FORE;
    _s.copy(shoulder).sub(elbow);
    const rest = _s.length();
    upper.position.copy(elbow);
    upper.quaternion.setFromUnitVectors(_f, _s.divideScalar(rest)).multiply(fore.quaternion);
    upper.scale.z = rest / UPPER;
  }

  private bend(bone: number, x: number, y: number): void {
    const b = this.bones[bone]!;
    b.quaternion.copy(this.rest[bone - 1]!);
    if (y) b.quaternion.multiply(_q.setFromAxisAngle(_y, y));
    b.quaternion.multiply(_q.setFromAxisAngle(_x, x));
  }
}

const _q = new Quaternion();
const _q2 = new Quaternion();
const _f = new Vector3();
const _s = new Vector3();
const _x = new Vector3(1, 0, 0);
const _y = new Vector3(0, 1, 0);
const _z = new Vector3(0, 0, 1);

/** The boot, for kicks. Toe along -Z, sole at -Y, ankle at the origin. */
export function createBoot(material: MeshStandardMaterial): Mesh {
  const upper = polygonize(
    [
      cone([0, 0.3, 0.02], [0, 0.02, 0.005], 0.062, 0.05, 0.02),
      cone([0, -0.01, 0.01], [0, -0.045, -0.085], 0.05, 0.046, 0.03),
      ball([0, -0.052, -0.145], 0.05, 0.03),
      ball([0, -0.045, 0.028], 0.047, 0.03),
    ],
    0.0056,
  );
  const sole = polygonize([rbox([0, -0.092, -0.062], [0.05, 0.019, 0.142], 0.014, 0.004), rbox([0, -0.106, 0.04], [0.043, 0.02, 0.036], 0.008, 0.002)], 0.0056);
  const pos: number[] = [];
  const nrm: number[] = [];
  const col: number[] = [];
  const idx: number[] = [];
  const add = (m: typeof upper, paint: (x: number, y: number, z: number) => Color): void => {
    const b = pos.length / 3;
    for (let i = 0; i < m.position.length / 3; i++) {
      const x = m.position[i * 3]!;
      const y = m.position[i * 3 + 1]!;
      const z = m.position[i * 3 + 2]!;
      pos.push(x, y, z);
      nrm.push(m.normal[i * 3]!, m.normal[i * 3 + 1]!, m.normal[i * 3 + 2]!);
      const c = paint(x, y, z);
      col.push(c.r, c.g, c.b);
    }
    for (const i of m.index) idx.push(b + i);
  };
  const leather = new Color('#5b3a22');
  const cloth = new Color('#2f6f66').multiplyScalar(0.8);
  const lace = new Color('#d99e22');
  const rubber = new Color('#1d1c1b');
  add(upper, (x, y, z) => {
    if (y > 0.095) return cloth;
    const front = z < -0.02 - y * 0.2 && Math.abs(x) < 0.03 && y > -0.045 && z > -0.13;
    return front && Math.sin((y - z) * 210) > 0.35 ? lace : leather;
  });
  add(sole, () => rubber);
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3));
  g.setAttribute('normal', new BufferAttribute(new Float32Array(nrm), 3));
  g.setAttribute('color', new BufferAttribute(new Float32Array(col), 3));
  g.setIndex(idx);
  const mesh = new Mesh(g, material);
  mesh.frustumCulled = false;
  mesh.receiveShadow = true;
  return mesh;
}

export function createBootMaterial(near: { value: number }): MeshStandardMaterial {
  const m = new MeshStandardMaterial({ vertexColors: true, roughness: 0.58 });
  m.onBeforeCompile = (s) => {
    s.uniforms.uNear = near;
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>\nuniform float uNear;')
      .replace('#include <project_vertex>', '#include <project_vertex>\ngl_Position.z = mix(gl_Position.z, -gl_Position.w, uNear);');
  };
  m.customProgramCacheKey = () => 'boot';
  return m;
}
