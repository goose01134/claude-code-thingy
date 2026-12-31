import {
  BufferAttribute,
  BufferGeometry,
  Color,
  CylinderGeometry,
  Matrix4,
  Quaternion,
  SphereGeometry,
  TorusGeometry,
  Vector3,
} from 'three';
import { Bone, type BodyPlan } from '../ragdoll/BodyPlan.ts';
import { smoothstep } from '../core/mathx.ts';
import {
  ball,
  both,
  capsule,
  cone,
  cut,
  type Dist,
  ellipsoid,
  field,
  mirror,
  polygonize,
  type Prim,
  rbox,
  surfaceZ,
  trim,
  vNeck,
} from './sdf.ts';
import type { Look } from './looks.ts';

/** Shading parts, read by the character shader. */
export const Part = { Cloth: 0, Face: 1, Eye: 2, Top: 3, Skin: 4, Hair: 5, Hard: 6 } as const;
export const Pattern = { None: 0, Stripes: 1, Dummy: 2, Knit: 3 } as const;

type V3 = [number, number, number];
type Weigher = (x: number, y: number, z: number, out: Float32Array) => void;

interface Shell {
  prims: Prim[];
  voxel: number;
  color: string;
  rough: number;
  metal?: number;
  part: number;
  pattern?: number;
  weigh: Weigher;
  /** Fabric folds: signed displacement in metres. */
  folds?: Dist;
}

/** Face landmarks in bind space, shared with the shader. */
export interface FaceSpec {
  eye: Vector3;
  eyeRadius: number;
  mouth: Vector3;
  brow: Vector3;
  scale: number;
}

export interface CharacterGeometry {
  geometry: BufferGeometry;
  face: FaceSpec;
}

const tmpColor = new Color();
/** Probe distance and strength for baked contact shading. */
const AO_STEPS = [
  [0.022, 0.26],
  [0.055, 0.3],
  [0.12, 0.26],
] as const;

const bump = (v: number, at: number, w: number): number => {
  const t = (v - at) / w;
  return Math.exp(-t * t);
};

class Builder {
  private pos: number[] = [];
  private nrm: number[] = [];
  private col: number[] = [];
  private mat: number[] = [];
  private si: number[] = [];
  private sw: number[] = [];
  private idx: number[] = [];
  private readonly w = new Float32Array(16);
  private readonly s: number;
  /** Coarse body volume used to bake contact shading into crevices. */
  occluder: Dist | null = null;

  constructor(scale: number) {
    this.s = scale;
  }

  private vertex(
    x: number,
    y: number,
    z: number,
    nx: number,
    ny: number,
    nz: number,
    o: { r: number; g: number; b: number; rough: number; metal: number; pattern: number; part: number },
    weigh: Weigher,
  ): void {
    this.pos.push(x * this.s, y * this.s, z * this.s);
    this.nrm.push(nx, ny, nz);
    let ao = 1;
    if (this.occluder && o.part !== Part.Eye) {
      const near = this.occluder(x, y, z);
      for (const [d, weight] of AO_STEPS) {
        const open = this.occluder(x + nx * d, y + ny * d, z + nz * d) - near;
        ao -= weight * Math.max(0, 1 - open / d);
      }
      ao = Math.max(0.35, ao);
    }
    this.col.push(o.r * ao, o.g * ao, o.b * ao);
    this.mat.push(o.rough, o.metal, o.pattern, o.part);
    const w = this.w.fill(0);
    weigh(x, y, z, w);
    // Keep the four strongest influences.
    const best = [0, 0, 0, 0];
    const val = [0, 0, 0, 0];
    for (let i = 0; i < 16; i++) {
      const v = w[i]!;
      if (v <= 0.004) continue;
      for (let k = 0; k < 4; k++) {
        if (v > val[k]!) {
          for (let j = 3; j > k; j--) {
            val[j] = val[j - 1]!;
            best[j] = best[j - 1]!;
          }
          val[k] = v;
          best[k] = i;
          break;
        }
      }
    }
    const sum = val[0]! + val[1]! + val[2]! + val[3]! || 1;
    this.si.push(...best);
    this.sw.push(val[0]! / sum, val[1]! / sum, val[2]! / sum, val[3]! / sum);
  }

  shell(sh: Shell): void {
    const m = polygonize(sh.prims, sh.voxel, sh.folds);
    this.raw(m.position, m.normal, m.index, sh);
  }

  raw(
    position: ArrayLike<number>,
    normal: ArrayLike<number>,
    index: ArrayLike<number>,
    sh: Omit<Shell, 'prims' | 'voxel'>,
  ): void {
    const base = this.pos.length / 3;
    tmpColor.set(sh.color);
    const o = {
      r: tmpColor.r,
      g: tmpColor.g,
      b: tmpColor.b,
      rough: sh.rough,
      metal: sh.metal ?? 0,
      pattern: sh.pattern ?? 0,
      part: sh.part,
    };
    for (let i = 0; i < position.length; i += 3) {
      this.vertex(
        position[i]!,
        position[i + 1]!,
        position[i + 2]!,
        normal[i]!,
        normal[i + 1]!,
        normal[i + 2]!,
        o,
        sh.weigh,
      );
    }
    for (let i = 0; i < index.length; i++) this.idx.push(base + index[i]!);
  }

  solid(g: BufferGeometry, m: Matrix4, sh: Omit<Shell, 'prims' | 'voxel'>): void {
    g.applyMatrix4(m);
    this.raw(g.getAttribute('position').array, g.getAttribute('normal').array, g.index!.array, sh);
    g.dispose();
  }

  finish(): BufferGeometry {
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(new Float32Array(this.pos), 3));
    g.setAttribute('normal', new BufferAttribute(new Float32Array(this.nrm), 3));
    g.setAttribute('color', new BufferAttribute(new Float32Array(this.col), 3));
    g.setAttribute('aMat', new BufferAttribute(new Float32Array(this.mat), 4));
    g.setAttribute('skinIndex', new BufferAttribute(new Uint8Array(this.si), 4));
    g.setAttribute('skinWeight', new BufferAttribute(new Float32Array(this.sw), 4));
    g.setIndex(new BufferAttribute(new Uint32Array(this.idx), 1));
    return g;
  }
}

/**
 * Builds a character's skinned geometry in the ragdoll's bind pose.
 * `detail` scales mesh density: 1 is full quality, larger is coarser.
 */
export function buildCharacterGeometry(plan: BodyPlan, look: Look, detail = 1): CharacterGeometry {
  const s = plan.scale;
  const { bulk: b, belly, head: hk, shoulders: sh } = plan.params;
  const bust = look.bust ?? 0;
  // Work in reference units (1.78 m tall) and scale on output.
  const u = (v: Vector3): V3 => [v.x / s, v.y / s, v.z / s];
  const shoulder = u(plan.shoulderL);
  const elbow = u(plan.elbowL);
  const wrist = u(plan.wristL);
  const hip = u(plan.hipL);
  const knee = u(plan.kneeL);
  const ankle = u(plan.ankleL);
  const arm = plan.armDirL;
  const dir: V3 = [arm.x, arm.y, arm.z];
  const along = (p: V3, d: number): V3 => [p[0] + dir[0] * d, p[1] + dir[1] * d, p[2] + dir[2] * d];
  const upperLen = plan.upperArmLen / s;
  const foreLen = plan.foreArmLen / s;
  const out = new Builder(s);

  // ------------------------------------------------------------ skin weights
  const weighBody: Weigher = (x, y, z, w) => {
    const a1 = smoothstep(0.985, 1.125, y);
    const a2 = smoothstep(1.14, 1.28, y);
    const a3 = smoothstep(1.455, 1.53, y) * (1 - smoothstep(0.07, 0.12, Math.abs(x)));
    let pelvis = 1 - a1;
    let spine = a1 * (1 - a2);
    let chest = a2 * (1 - a3);
    let headW = a3;

    const side = x >= 0 ? 1 : -1;
    const ax = Math.abs(x) - shoulder[0];
    const ay = y - shoulder[1];
    const az = z - shoulder[2];
    const t = ax * dir[0] + ay * dir[1];
    const px = ax - dir[0] * t;
    const py = ay - dir[1] * t;
    const perp = Math.sqrt(px * px + py * py + az * az);
    const wArm =
      smoothstep(-0.05, 0.065, t) * (1 - smoothstep(0.078 * b, 0.125 * b, perp - Math.max(0, t) * 0.12));
    if (wArm > 0) {
      const f1 = smoothstep(-0.045, 0.045, t - upperLen);
      const f2 = smoothstep(-0.015, 0.03, t - upperLen - foreLen);
      const o = side === 1 ? Bone.UpperArmL : Bone.UpperArmR;
      w[o] = wArm * (1 - f1);
      w[o + 1] = wArm * f1 * (1 - f2);
      w[o + 2] = wArm * f1 * f2;
      const k = 1 - wArm;
      pelvis *= k;
      spine *= k;
      chest *= k;
      headW *= k;
    }

    const wLeg = smoothstep(-0.055, 0.09, hip[1] - y) * (1 - wArm);
    if (wLeg > 0) {
      const left = smoothstep(-0.02, 0.02, x);
      const f1 = smoothstep(-0.055, 0.055, knee[1] - y);
      const f2 = smoothstep(-0.02, 0.03, ankle[1] - y);
      for (const [o, share] of [
        [Bone.ThighL, left],
        [Bone.ThighR, 1 - left],
      ] as const) {
        const v = wLeg * share;
        w[o] = v * (1 - f1);
        w[o + 1] = v * f1 * (1 - f2);
        w[o + 2] = v * f1 * f2;
      }
      const k = 1 - wLeg;
      pelvis *= k;
      spine *= k;
      chest *= k;
    }
    w[Bone.Pelvis] = pelvis;
    w[Bone.Spine] = spine;
    w[Bone.Chest] = chest;
    w[Bone.Head] = headW;
  };
  const rigid =
    (bone: number): Weigher =>
    (_x, _y, _z, w) => {
      w[bone] = 1;
    };
  const sideBone =
    (l: number, r: number): Weigher =>
    (x, _y, _z, w) => {
      w[x >= 0 ? l : r] = 1;
    };
  const weighHead: Weigher = (_x, y, _z, w) => {
    const k = smoothstep(1.45, 1.52, y);
    w[Bone.Head] = k;
    w[Bone.Chest] = 1 - k;
  };
  const weighFoot: Weigher = (x, y, _z, w) => {
    const k = 1 - smoothstep(0.075, 0.13, y);
    w[x >= 0 ? Bone.FootL : Bone.FootR] = k;
    w[x >= 0 ? Bone.ShinL : Bone.ShinR] = 1 - k;
  };

  // ------------------------------------------------------------------- torso
  const torso = (g: number): Prim[] => {
    const list: Prim[] = [
      ellipsoid([0, 1.3, -0.002], [0.152 * b + g, 0.168 + g, 0.104 * b + g], 0.06),
      ...both(cone([0.012, 1.434, -0.014], [0.158 * sh, 1.391, -0.006], 0.056 + g, 0.05 * Math.sqrt(b) + g, 0.05)),
      ellipsoid([0, 1.13, 0], [0.132 * b + g, 0.15 + g, 0.092 * b + g], 0.07),
      ellipsoid([0, 0.985, -0.002], [0.139 * b + g, 0.09 + g, 0.102 * b + g], 0.06),
    ];
    if (belly > 0.05)
      list.push(
        ellipsoid(
          [0, 1.09, 0.035 * belly + 0.012],
          [(0.128 + 0.026 * belly) * b + g, 0.12 + 0.03 * belly + g, (0.092 + 0.05 * belly) * b + g],
          0.07,
        ),
      );
    if (bust > 0)
      list.push(...both(ellipsoid([0.058, 1.285, 0.058], [0.06 + g, 0.058 + g, 0.045 * bust + 0.03 + g], 0.05)));
    return list;
  };
  const sleeves = (g: number, r = 1): Prim[] => [
    ...both(cone(along(shoulder, 0.004), elbow, 0.05 * b * r + g, 0.045 * b * r + g, 0.06)),
    ...both(cone(elbow, along(wrist, 0.03), 0.046 * b * r + g, 0.039 * b * r + g, 0.02)),
  ];
  const cuffAt = (d: number): Prim[] => {
    const p = along(shoulder, d);
    return [trim(p, dir), trim([-p[0], p[1], p[2]], [-dir[0], dir[1], dir[2]])];
  };
  const wristCuff = upperLen + foreLen - 0.012;

  const style = look.top.style;
  const isDummy = style === 'dummy';
  const jacket = style === 'suit' || style === 'blazer';
  const untucked = jacket || style === 'hoodie';
  const V = 0.0165 * detail;

  /** Waist, seat and legs. Also the base for the belt. */
  const seat = (g: number): Prim[] => [
    ...torso(g),
    trim([0, 0.997 + g * 0.5, 0], [0, 1, 0]),
    trim([0, 0.93, 0], [0, -1, 0], 0.02),
    ...both(ellipsoid([0.05 * b, 0.925, -0.036], [0.074 * b + g, 0.08, 0.066 * b + g], 0.05)),
    ...both(cone([hip[0] * 0.95, hip[1] - 0.026, 0], knee, 0.078 * b + g, 0.057 * b + g, 0.05)),
  ];
  out.occluder = field([
    ...torso(0),
    ...sleeves(0),
    ...both(cone(hip, knee, 0.078 * b, 0.057 * b, 0.05)),
    ...both(cone(knee, ankle, 0.057 * b, 0.05 * b, 0.02)),
    ellipsoid([0, 1.625, 0], [0.095 * hk, 0.125 * hk, 0.11 * hk], 0.02),
  ]);

  // Folds gather where cloth bends: elbows, waist, knees.
  const clothFolds =
    (amount: number): Dist =>
    (x, y, z) => {
      const ax = Math.abs(x);
      const t = (ax - shoulder[0]) * dir[0] + (y - shoulder[1]) * dir[1];
      const onArm = ax > shoulder[0] * 0.9 && y > 0.95 ? smoothstep(0.02, 0.08, t) : 0;
      const a = Math.atan2(z, onArm > 0.5 ? (ax - shoulder[0]) * -dir[1] + (y - shoulder[1]) * dir[0] : x);
      const l = onArm > 0.5 ? t : y;
      const bend =
        onArm > 0.5
          ? 0.35 + bump(t, upperLen, 0.06) + 0.7 * bump(t, upperLen + foreLen, 0.05)
          : 0.3 + 0.9 * bump(y, 1.03, 0.07) + 0.9 * bump(y, knee[1], 0.07) + 0.9 * bump(y, 0.12, 0.05);
      const w =
        Math.sin(l * 105 + Math.sin(a * 2 + l * 9) * 1.7 + (x > 0 ? 0 : 2.1)) * 0.6 +
        Math.sin(l * 61 - a * 2.0 + 1.3) * 0.55;
      return amount * bend * w;
    };

  // Main garment.
  const topGrow = style === 'hoodie' ? 0.012 : jacket ? 0.01 : style === 'coverall' ? 0.007 : 0.003;
  const sleeveEnd = look.shortSleeves ? upperLen * 0.62 : wristCuff;
  const hem = untucked ? 0.9 : style === 'vest' ? 0.99 : 0.962;
  const lapel = { y0: 1.15, slope: 0.2 };
  const topPrims: Prim[] = [
    ...torso(topGrow),
    ...(style === 'vest' ? [] : sleeves(topGrow * 0.7, style === 'hoodie' ? 1.08 : 1)),
    cone([0, 1.42, -0.014], [0, 1.488, -0.01], 0.06 + topGrow, 0.056 + topGrow, 0.05),
    ...(untucked
      ? [ellipsoid([0, 0.93, -0.006], [0.166 * b + topGrow, 0.1, 0.108 * b + topGrow], 0.07)]
      : style === 'coverall' || isDummy
        ? [ellipsoid([0, 0.96, -0.004], [0.142 * b + topGrow, 0.09, 0.1 * b + topGrow], 0.05)]
        : []),
    ...(style === 'vest' ? [] : cuffAt(sleeveEnd)),
    trim([0, hem, 0], [0, -1, 0]),
    trim([0, 1.483, 0], [0, 1, -0.22]),
    cut(cone([0, 1.462, -0.01], [0, 1.56, -0.006], 0.047, 0.056), 0.006),
  ];
  if (jacket) topPrims.push(vNeck(lapel.y0, lapel.slope, 0.02));
  if (style === 'hoodie') {
    topPrims.push(
      ellipsoid([0, 1.448, -0.076], [0.09, 0.058, 0.05], 0.04),
      ...both(cone([0.05, 1.465, -0.04], [0.035, 1.43, 0.06], 0.023, 0.019, 0.03)),
      cut(cone([0, 1.47, -0.03], [0, 1.6, -0.03], 0.058, 0.08), 0.012),
    );
  }
  if (style === 'vest') {
    topPrims.push(
      ...both(cut(cone(along(shoulder, -0.004), along(shoulder, 0.16), 0.056 * b, 0.07 * b, 0.01), 0.014)),
      ellipsoid([0, 1.468, -0.012], [0.076, 0.03, 0.072], 0.02),
      cut(cone([0, 1.46, -0.008], [0, 1.6, -0.004], 0.056, 0.075), 0.008),
    );
  }
  out.shell({
    prims: topPrims,
    voxel: V,
    color: look.top.color,
    rough: isDummy ? 0.42 : style === 'suit' ? 0.72 : 0.84,
    part: Part.Top,
    pattern: style === 'stripes' ? Pattern.Stripes : isDummy ? Pattern.Dummy : style === 'hoodie' ? Pattern.Knit : 0,
    weigh: weighBody,
    folds: isDummy ? undefined : clothFolds(style === 'vest' ? 0.0012 : jacket ? 0.0016 : 0.0022),
  });

  // Shirt visible under jackets and vests.
  if (jacket || style === 'vest') {
    out.shell({
      prims: [
        ...torso(-0.002),
        ...sleeves(-0.001, 0.97),
        cone([0, 1.42, -0.014], [0, 1.492, -0.01], 0.058, 0.054, 0.04),
        ...cuffAt(upperLen + foreLen - (jacket ? -0.006 : 0.012)),
        trim([0, 0.96, 0], [0, -1, 0]),
        trim([0, 1.488, 0], [0, 1, -0.22], 0.006),
        cut(cone([0, 1.462, -0.01], [0, 1.56, -0.006], 0.046, 0.054), 0.006),
      ],
      voxel: V,
      color: look.top.accent,
      rough: 0.82,
      part: Part.Cloth,
      weigh: weighBody,
      folds: jacket ? undefined : clothFolds(0.0022),
    });
  }

  // Collar for anything with buttons.
  if (style === 'shirt' || jacket || style === 'vest') {
    const c = style === 'shirt' ? look.top.color : look.top.accent;
    out.shell({
      prims: [
        cone([0, 1.462, -0.012], [0, 1.504, -0.012], 0.066, 0.06, 0.01),
        ...both(ellipsoid([0.028, 1.462, 0.055], [0.024, 0.03, 0.012], 0.012)),
        cut(cone([0, 1.44, -0.012], [0, 1.56, -0.01], 0.055, 0.057), 0.004),
        trim([0, 1.507, 0], [0, 1, 0], 0.004),
        trim([0, 1.43, 0], [0, -1, 0], 0.004),
        cut(cone([0, 1.445, 0.1], [0, 1.54, 0.085], 0.002, 0.026), 0.004),
      ],
      voxel: 0.0078 * detail,
      color: c,
      rough: 0.8,
      part: Part.Cloth,
      weigh: weighBody,
    });
  }

  // ------------------------------------------------------------------- pants
  out.shell({
    prims: [
      ...seat(0.006),
      ...both(cone(knee, [ankle[0], ankle[1] - 0.02, -0.006], 0.057 * b + 0.006, 0.052 * b + 0.004, 0.02)),
      trim([0, 0.082, 0], [0, -1, 0.12]),
    ],
    voxel: V,
    color: look.pants,
    rough: isDummy ? 0.42 : 0.86,
    part: Part.Cloth,
    pattern: isDummy ? Pattern.Dummy : 0,
    weigh: weighBody,
    folds: isDummy ? undefined : clothFolds(0.0026),
  });

  if (look.belt && !untucked) {
    const over = style === 'coverall';
    const y = over ? 1.03 : 0.976;
    out.shell({
      prims: [
        ...(over ? torso(topGrow + 0.006) : seat(0.0125)),
        trim([0, y + 0.017, 0], [0, 1, 0]),
        trim([0, y - 0.017, 0], [0, -1, 0]),
      ],
      voxel: 0.0095 * detail,
      color: look.belt,
      rough: 0.5,
      part: Part.Hard,
      weigh: weighBody,
    });
    const buckle = surfaceZ(field(over ? torso(topGrow + 0.006) : seat(0.0125)), 0, y) ?? 0.12;
    out.shell({
      prims: [
        rbox([0, y, buckle + 0.001], [0.021, 0.0165, 0.005], 0.0035),
        cut(rbox([0, y, buckle + 0.006], [0.0135, 0.0095, 0.006], 0.002), 0.002),
      ],
      voxel: 0.0042 * detail,
      color: '#c9a65a',
      rough: 0.28,
      metal: 1,
      part: Part.Hard,
      weigh: weighBody,
    });
  }

  // ------------------------------------------------------------------- shoes
  const ax = ankle[0];
  out.shell({
    prims: [
      ...both(ellipsoid([ax, 0.044, 0.108], [0.049, 0.043, 0.076], 0.03)),
      ...both(ellipsoid([ax, 0.052, 0.012], [0.045, 0.052, 0.088], 0.03)),
      ...both(cone([ax, 0.06, -0.016], [ax, 0.118, -0.014], 0.045, 0.044, 0.03)),
      trim([0, 0.014, 0], [0, -1, 0]),
      trim([0, 0.12, 0], [0, 1, 0]),
    ],
    voxel: 0.0115 * detail,
    color: look.shoes,
    rough: 0.46,
    part: Part.Hard,
    weigh: weighFoot,
  });
  out.shell({
    prims: both(rbox([ax, 0.013, 0.052], [0.051, 0.0135, 0.13], 0.0125)),
    voxel: 0.0115 * detail,
    color: look.soles,
    rough: 0.8,
    part: Part.Hard,
    weigh: sideBone(Bone.FootL, Bone.FootR),
  });

  // ------------------------------------------------------------------- hands
  const palm: V3 = [dir[1], -dir[0], 0]; // faces the thigh once the arm hangs down
  const hs = 1.16;
  const h = (a: number, p: number, t: number): V3 => [
    wrist[0] + (dir[0] * a + palm[0] * p) * hs,
    wrist[1] + (dir[1] * a + palm[1] * p) * hs,
    wrist[2] + t * hs,
  ];
  const hand: Prim[] = [
    cone(h(0.004, 0, 0.011), h(0.07, 0.002, 0.022), 0.022 * hs, 0.0205 * hs, 0.03),
    cone(h(0.004, 0, -0.011), h(0.07, 0.002, -0.02), 0.022 * hs, 0.019 * hs, 0.03),
    cone(h(0.018, 0.006, 0.03), h(0.05, 0.02, 0.05), 0.0155 * hs, 0.0135 * hs, 0.016),
    cone(h(0.05, 0.02, 0.05), h(0.078, 0.028, 0.052), 0.0135 * hs, 0.0118 * hs, 0.006),
  ];
  [0.031, 0.0105, -0.01, -0.0295].forEach((t, i) => {
    const l = [0.92, 1, 0.95, 0.8][i]!;
    hand.push(
      cone(h(0.072, 0.002, t), h(0.072 + 0.036 * l, 0.011, t * 1.04), 0.0122 * hs, 0.0116 * hs, 0.009),
      cone(h(0.072 + 0.036 * l, 0.011, t * 1.04), h(0.072 + 0.062 * l, 0.029, t * 1.02), 0.0116 * hs, 0.0106 * hs, 0.004),
    );
  });
  const forearm: Prim[] = look.shortSleeves
    ? [cone(along(shoulder, upperLen * 0.4), elbow, 0.046 * b, 0.042 * b, 0.03), cone(elbow, wrist, 0.043 * b, 0.031 * b, 0.02)]
    : [cone(along(wrist, -0.05), along(wrist, 0.008), 0.031, 0.029, 0.02)];
  const handPrims = [...forearm, ...hand];
  const gloves = isDummy ? look.top.accent : look.skin;
  out.shell({
    prims: [...handPrims, ...handPrims.map(mirror)],
    voxel: 0.0084 * detail,
    color: style === 'stripes' ? '#f7f4ee' : gloves,
    rough: isDummy ? 0.5 : 0.62,
    part: Part.Skin,
    weigh: look.shortSleeves
      ? weighBody
      : (x, y, _z, w) => {
          const t = (Math.abs(x) - wrist[0]) * dir[0] + (y - wrist[1]) * dir[1];
          const k = smoothstep(-0.022, 0.018, t);
          w[x >= 0 ? Bone.HandL : Bone.HandR] = k;
          w[x >= 0 ? Bone.ForeArmL : Bone.ForeArmR] = 1 - k;
        },
  });

  // -------------------------------------------------------------------- head
  const hc: V3 = [0, 1.625, 0.012];
  const hp = (x: number, y: number, z: number): V3 => [hc[0] + x * hk, hc[1] + y * hk, hc[2] + z * hk];
  const hr = (x: number, y: number, z: number): V3 => [x * hk, y * hk, z * hk];
  const neckTop = hp(0, -0.05, -0.022);
  const skull = (g: number): Prim[] => [
    ellipsoid(hp(0, 0.03, -0.018), hr(0.097 + g, 0.106 + g, 0.114 + g), 0.05 * hk),
    ellipsoid(hp(0, -0.032, 0.02), hr(0.084 + g, 0.082 + g, 0.082 + g), 0.05 * hk),
  ];
  const headPrims: Prim[] = [
    ...skull(0),
    ellipsoid(hp(0, -0.086, 0.032), hr(0.056, 0.04, 0.055), 0.055 * hk),
  ];
  if (!isDummy) {
    headPrims.push(
      capsule(hp(-0.04, 0.036, 0.082), hp(0.04, 0.036, 0.082), 0.013 * hk, 0.04 * hk),
      ...both(ellipsoid(hp(0.046, -0.034, 0.062), hr(0.032, 0.028, 0.028), 0.04 * hk)),
      ...both(cut(ball(hp(0.0365, 0.01, 0.116), 0.021 * hk), 0.024 * hk)),
      cone(hp(0, 0.004, 0.096), hp(0, -0.028, 0.119), 0.0115 * hk, 0.0165 * hk, 0.02 * hk),
      ...both(ball(hp(0.012, -0.034, 0.106), 0.0095 * hk, 0.012 * hk)),
      ...both(ellipsoid(hp(0.1, -0.004, -0.014), hr(0.014, 0.031, 0.021), 0.012 * hk)),
      ...both(cut(ellipsoid(hp(0.117, -0.003, -0.008), hr(0.01, 0.019, 0.011)), 0.008 * hk)),
    );
  }
  headPrims.push(cone([0, 1.435, -0.014], neckTop, 0.051, 0.049, 0.035));
  out.shell({
    prims: headPrims,
    voxel: 0.0092 * detail,
    color: look.skin,
    rough: isDummy ? 0.38 : 0.55,
    part: isDummy ? Part.Skin : Part.Face,
    pattern: isDummy ? Pattern.Dummy : 0,
    weigh: weighHead,
  });

  // Eyes: real eyeballs, so gaze and lids read from every angle.
  const eyeC = hp(0.0365, 0.01, 0.0755);
  const eyeR = 0.0262 * hk;
  if (!isDummy) {
    for (const side of [1, -1]) {
      out.solid(
        new SphereGeometry(eyeR, 20, 14),
        new Matrix4().makeTranslation(eyeC[0] * side, eyeC[1], eyeC[2]),
        { color: '#ffffff', rough: 0.12, part: Part.Eye, weigh: rigid(Bone.Head) },
      );
    }
  }

  buildHair(out, look, hp, hr, hk, skull, detail);

  if (look.glasses) buildGlasses(out, look.glasses, hp, hk);

  if (look.tie) buildTie(out, look.tie, field(torso(jacket ? 0.001 : topGrow + 0.002)), weighBody);

  const geometry = out.finish();
  geometry.computeBoundingSphere();
  const v = (p: V3): Vector3 => new Vector3(p[0], p[1], p[2]).multiplyScalar(s);
  return {
    geometry,
    face: {
      eye: v(eyeC),
      eyeRadius: eyeR * s,
      mouth: v(hp(0, -0.071, 0.09)),
      brow: v(hp(0.0385, 0.054, 0.09)),
      scale: hk * s,
    },
  };
}

type HeadPoint = (x: number, y: number, z: number) => V3;

function buildHair(
  out: Builder,
  look: Look,
  hp: HeadPoint,
  hr: HeadPoint,
  k: number,
  skull: (g: number) => Prim[],
  detail: number,
): void {
  const weigh: Weigher = (_x, _y, _z, w) => {
    w[Bone.Head] = 1;
  };
  const shell = (prims: Prim[], color = look.hair.color, rough = 0.62, voxel = 0.0105): void =>
    out.shell({ prims, voxel: voxel * detail, color, rough, part: Part.Hair, weigh });
  // Hairline: everything above and behind a tilted plane.
  const line = (y: number, z: number, tilt = 0.75): Prim =>
    trim(hp(0, y, z), [0, -tilt, 1], 0.012 * k);
  const nape = (y: number): Prim => trim(hp(0, y, 0), [0, -1, -0.25], 0.012 * k);
  const st = look.hair.style;

  if (st === 'short') shell([...skull(0.011), line(0.062, 0.07), nape(-0.055)]);
  if (st === 'quiff') {
    shell([
      ...skull(0.011),
      line(0.062, 0.066),
      nape(-0.05),
      cone(hp(-0.03, 0.115, 0.075), hp(0.035, 0.142, 0.03), 0.034 * k, 0.03 * k, 0.045 * k),
      cone(hp(0.03, 0.12, 0.06), hp(-0.02, 0.138, -0.03), 0.03 * k, 0.034 * k, 0.045 * k),
    ]);
  }
  if (st === 'bun') {
    shell([
      ...skull(0.012),
      line(0.07, 0.066),
      nape(-0.06),
      ball(hp(0, 0.125, -0.085), 0.05 * k, 0.018 * k),
      ...both(ellipsoid(hp(0.085, 0.012, 0.028), hr(0.018, 0.045, 0.026), 0.03 * k)),
    ]);
  }
  if (st === 'bob') {
    shell([
      ellipsoid(hp(0, 0.012, -0.028), hr(0.121, 0.13, 0.126), 0.02 * k),
      ...both(ellipsoid(hp(0.084, -0.062, 0.0), hr(0.04, 0.065, 0.058), 0.05 * k)),
      cut(ellipsoid(hp(0, -0.03, 0.115), hr(0.082, 0.098, 0.085)), 0.02 * k),
      trim(hp(0, -0.118, 0), [0, -1, 0], 0.02 * k),
    ]);
  }
  if (st === 'ring') {
    shell([
      ...skull(0.011),
      line(0.028, 0.022, 0.05),
      nape(-0.055),
      trim(hp(0, 0.052, 0), [0, 1, 0.35], 0.018 * k),
    ]);
  }
  if (st === 'mop') {
    const tufts: Prim[] = [];
    for (let i = 0; i < 17; i++) {
      const a = i * 2.399;
      const y = 1 - (i / 16) * 0.95;
      const r = Math.sqrt(1 - y * y);
      const px = Math.cos(a) * r * 0.098;
      const pz = Math.sin(a) * r * 0.108 - 0.016;
      const py = 0.036 + y * 0.106;
      if (pz > 0.075 && py < 0.07) continue;
      tufts.push(ball(hp(px, py, pz), (0.034 + 0.006 * Math.sin(i * 7)) * k, 0.02 * k));
    }
    shell([...skull(0.012), ...tufts, line(0.066, 0.09, 1.1), nape(-0.05)]);
  }
  if (st === 'spiky') {
    const tufts: Prim[] = [];
    for (let i = 0; i < 12; i++) {
      const a = i * 2.399;
      const y = 1 - (i / 12) * 0.7;
      const r = Math.sqrt(1 - y * y);
      const d: V3 = [Math.cos(a) * r, y, Math.sin(a) * r];
      tufts.push(
        cone(hp(d[0] * 0.08, 0.03 + d[1] * 0.09, d[2] * 0.09 - 0.018), hp(d[0] * 0.13, 0.03 + d[1] * 0.165, d[2] * 0.14 - 0.02), 0.03 * k, 0.006 * k, 0.02 * k),
      );
    }
    shell([...skull(0.01), ...tufts, line(0.062, 0.075), nape(-0.05)]);
  }

  if (look.facial === 'mustache') {
    shell(
      both(cone(hp(0.006, -0.05, 0.108), hp(0.037, -0.061, 0.094), 0.0125 * k, 0.0065 * k, 0.01 * k)),
      look.hair.color,
      0.7,
      0.0062,
    );
  }
  if (look.facial === 'beard') {
    shell(
      [
        ellipsoid(hp(0, -0.04, 0.018), hr(0.092, 0.084, 0.09), 0.03 * k),
        ellipsoid(hp(0, -0.098, 0.036), hr(0.064, 0.048, 0.062), 0.05 * k),
        trim(hp(0, -0.042, 0), [0, 1, -0.42], 0.012 * k),
        cut(ellipsoid(hp(0, -0.069, 0.112), hr(0.031, 0.0135, 0.04)), 0.008 * k),
        trim(hp(0, 0, -0.012), [0, 0, -1], 0.012 * k),
      ],
      look.hair.color,
      0.72,
      0.0078,
    );
  }

  const hat = look.hat;
  if (hat?.style === 'beret') {
    shell(
      [
        ellipsoid(hp(0.022, 0.118, -0.024), hr(0.13, 0.042, 0.128), 0.02 * k),
        cone(hp(0.024, 0.15, -0.024), hp(0.03, 0.176, -0.026), 0.007 * k, 0.005 * k, 0.012 * k),
        ellipsoid(hp(0, 0.088, -0.018), hr(0.106, 0.03, 0.12), 0.02 * k),
      ],
      hat.color,
      0.9,
    );
  }
  if (hat?.style === 'beanie') {
    shell(
      [...skull(0.02), ellipsoid(hp(0, 0.1, -0.02), hr(0.108, 0.07, 0.115), 0.04 * k), trim(hp(0, 0.055, 0), [0, -1, 0.18], 0.012 * k)],
      hat.color,
      0.95,
    );
  }
  if (hat?.style === 'hardhat') {
    shell(
      [
        ellipsoid(hp(0, 0.062, -0.016), hr(0.128, 0.108, 0.144), 0.01 * k),
        cone(hp(0, 0.166, 0.05), hp(0, 0.166, -0.08), 0.014 * k, 0.014 * k, 0.03 * k),
        trim(hp(0, 0.062, 0), [0, -1, 0], 0.006),
      ],
      hat.color,
      0.28,
    );
    shell(
      [ellipsoid(hp(0, 0.066, 0.012), hr(0.142, 0.0085, 0.172), 0.004)],
      hat.color,
      0.28,
      0.0075,
    );
  }
}

function buildGlasses(out: Builder, kind: 'round' | 'shades', hp: HeadPoint, k: number): void {
  const weigh: Weigher = (_x, _y, _z, w) => {
    w[Bone.Head] = 1;
  };
  const frame = { color: kind === 'shades' ? '#111214' : '#2a2320', rough: 0.3, metal: 0.2, part: Part.Hard, weigh };
  const z = 0.113;
  const at = (x: number, y: number, zz: number, q = new Quaternion(), sc = new Vector3(1, 1, 1)): Matrix4 => {
    const p = hp(x, y, zz);
    return new Matrix4().compose(new Vector3(...p), q, sc);
  };
  const rod = (a: V3, b: V3, r: number): void => {
    const va = new Vector3(...a);
    const vb = new Vector3(...b);
    const d = vb.clone().sub(va);
    const q = new Quaternion().setFromUnitVectors(new Vector3(0, 1, 0), d.clone().normalize());
    out.solid(
      new CylinderGeometry(r, r, d.length(), 6, 1),
      new Matrix4().compose(va.add(vb).multiplyScalar(0.5), q, new Vector3(1, 1, 1)),
      frame,
    );
  };
  for (const side of [1, -1]) {
    const tilt = new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), side * 0.16);
    if (kind === 'round') {
      out.solid(new TorusGeometry(0.0315 * k, 0.0034 * k, 8, 28), at(0.037 * side, 0.006, z, tilt), frame);
    } else {
      const lens = new SphereGeometry(0.034 * k, 18, 12);
      out.solid(lens, at(0.0375 * side, 0.008, z - 0.004, tilt, new Vector3(1.02, 0.8, 0.2)), {
        color: '#0b0d12',
        rough: 0.06,
        metal: 0.3,
        part: Part.Hard,
        weigh,
      });
    }
    rod(hp(0.066 * side, 0.012, z - 0.012), hp(0.101 * side, 0.012, -0.006), 0.003 * k);
  }
  rod(hp(-0.008, 0.012, z + 0.002), hp(0.008, 0.012, z + 0.002), 0.0032 * k);
}

/** A tie that drapes over whatever torso it is given. */
function buildTie(out: Builder, color: string, torso: Dist, weigh: Weigher): void {
  const top = 1.452;
  const bottom = 1.035;
  const rows = 26;
  const pos: number[] = [];
  const nrm: number[] = [];
  const idx: number[] = [];
  const width = (t: number): number =>
    t < 0.09 ? 0.021 - t * 0.06 : t < 0.9 ? 0.0135 + (t - 0.09) * 0.027 : 0.0355 * (1 - (t - 0.9) / 0.1);
  const cols = 5;
  for (let i = 0; i <= rows; i++) {
    const t = i / rows;
    const y = top + (bottom - top) * t;
    const w = width(t);
    const thick = t < 0.09 ? 0.016 : 0.007;
    for (let c = 0; c < cols; c++) {
      const e = (c / (cols - 1)) * 2 - 1;
      const x = e * w;
      const z = surfaceZ(torso, x * 0.6, Math.min(y, 1.44)) ?? 0.08;
      pos.push(x, y, z + thick * (1 - e * e * 0.75));
      nrm.push(e * 0.55, 0.05, 0.83);
    }
  }
  for (let i = 0; i < rows; i++) {
    for (let c = 0; c < cols - 1; c++) {
      const a = i * cols + c;
      idx.push(a, a + cols, a + 1, a + 1, a + cols, a + cols + 1);
    }
  }
  out.raw(pos, nrm, idx, { color, rough: 0.55, part: Part.Cloth, weigh });
}
