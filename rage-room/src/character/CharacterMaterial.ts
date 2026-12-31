import { CanvasTexture, Color, MeshStandardMaterial, SRGBColorSpace, Vector3, Vector4 } from 'three';
import type { Look } from './looks.ts';
import type { FaceSpec } from './CharacterMesh.ts';
import { DENT, FLESH, splatterColor, tissue, WOUNDS } from './Flesh.ts';
import { MAX_WOUNDS } from './Injury.ts';

const srgb = (c: string): Color => new Color(c);

/** Everything the face shader needs to draw an expression. */
export interface FaceUniforms {
  /** blink 0..1, lid tilt (+ angry), gaze x, gaze y */
  uEyes: { value: Vector4 };
  /** brow raise, brow tilt (+ angry), mouth open 0..1, smile -1..1 */
  uFaceA: { value: Vector4 };
  /** mouth width, knocked out 0..1, dizzy 0..1, blush 0..1 */
  uFaceB: { value: Vector4 };
}

export interface CharacterUniforms extends FaceUniforms {
  uTime: { value: number };
  /** Bind position, radius. */
  uW0: { value: Vector4[] };
  /** Depth (negative: bruise), soaked radius, burn, wetness. */
  uW1: { value: Vector4[] };
  /** Direction of the blow, kind. */
  uW2: { value: Vector4[] };
  /** Direction the blood runs, length of the trickles. */
  uW3: { value: Vector4[] };
  uWoundN: { value: number };
  /** Nosebleed, bloody mouth, left black eye, right black eye. */
  uHurtA: { value: Vector4 };
  /** Teeth missing, lights out, pallor, bloodshot. */
  uHurtB: { value: Vector4 };
  /** 1 when injuries look like injuries, 0 for the cartoon version. */
  uReal: { value: number };
  uFlash: { value: number };
}

const VERT_HEAD = /* glsl */ `
attribute vec4 aMat;
varying vec3 vBind;
varying vec3 vBindN;
varying vec4 vMat;
${DENT}
`;

const FRAG_HEAD = /* glsl */ `
varying vec3 vBind;
varying vec3 vBindN;
varying vec4 vMat;
uniform vec3 uHead;
uniform float uHeadScale;
uniform float uScale;
uniform vec3 uSkin;
uniform vec3 uBrow;
uniform vec3 uIris;
uniform vec4 uLip;
uniform vec3 uAccent;
uniform vec4 uStyle; // buttons (2 = jacket), mime, dummy, zip
uniform vec4 uArm;   // shoulder x, shoulder y, dir x, dir y
uniform vec4 uEyes;
uniform vec4 uFaceA;
uniform vec4 uFaceB;
uniform float uTime;
uniform sampler2D uPrint;
uniform vec4 uHurtA;
uniform vec4 uHurtB;
uniform float uReal;
uniform float uFlash;
${FLESH}
${WOUNDS}
float aaStep(float edge, float v) {
  float w = max(fwidth(v), 1e-5);
  return smoothstep(edge - w, edge + w, v);
}
float strokeSeg(vec2 p, vec2 a, vec2 b, float r) {
  vec2 pa = p - a, ba = b - a;
  float t = clamp(dot(pa, ba) / dot(ba, ba), 0.0, 1.0);
  return length(pa - ba * t) - r;
}
float inside(float d) {
  float w = max(fwidth(d), 1e-5);
  return 1.0 - smoothstep(-w, w, d);
}
// Black and yellow quartered disc, as seen on crash-test dummies.
float roundel(vec2 q, float r) {
  float l = length(q);
  float ring = inside(abs(l - r) - r * 0.12);
  float quad = step(0.0, q.x * q.y) * inside(l - r);
  return max(ring, quad);
}


Skinned shadeCharacter(vec3 base) {
  Skinned o;
  o.color = base;
  o.rough = vMat.x;
  o.metal = vMat.y;
  o.height = 0.0;
  int part = int(vMat.w + 0.5);
  int pat = int(vMat.z + 0.5);
  vec3 h = (vBind - uHead) / uHeadScale;
  vec3 b = vBind / uScale;
  float side = h.x >= 0.0 ? 1.0 : -1.0;
  float faceBlood = 0.0;

  if (part == 2) {
    // ------------------------------------------------------------- eyeballs
    vec3 d = normalize(h - vec3(0.0365 * side, 0.01, 0.0755));
    vec3 c = mix(vec3(0.94, 0.925, 0.9), vec3(0.8, 0.56, 0.52), smoothstep(0.55, 1.1, length(d.xy)) * 0.4);
    vec3 g = normalize(vec3(uEyes.z - 0.05 * side, uEyes.w, 1.0));
    float a = acos(clamp(dot(d, g), -1.0, 1.0));
    float cartoon = 1.0 - uReal;
    float ko = smoothstep(0.4, 0.6, uFaceB.y) * cartoon;
    float dz = smoothstep(0.35, 0.6, uFaceB.z) * (1.0 - ko) * cartoon;
    float swollen = (side > 0.0 ? uHurtA.z : uHurtA.w) * uReal;
    // Burst vessels creep in from the corners.
    float vein = smoothstep(0.52, 0.7, cNoise(vec3(d.xy * vec2(3.0, 11.0), side * 7.0) + 3.0)) * smoothstep(0.35, 0.95, length(d.xy));
    c = mix(c, vec3(0.5, 0.05, 0.04), clamp(vein * uHurtB.w * 0.9 + swollen * 0.42, 0.0, 0.9));
    vec3 ic = uIris * (0.6 + 0.75 * smoothstep(0.12, 0.4, a));
    ic *= 1.0 - 0.65 * smoothstep(0.36, 0.45, a);
    float iris = 1.0 - aaStep(0.45, a);
    float pupil = 1.0 - aaStep(0.225 + 0.11 * uHurtB.y, a);
    vec3 looking = mix(c, ic, iris);
    looking = mix(looking, vec3(0.012), pupil);
    // Dizzy spiral.
    float rr = length(d.xy);
    float ang = atan(d.y, d.x * side);
    float sp = sin(rr * 15.0 - ang - uTime * 9.0);
    vec3 spiral = mix(c, vec3(0.03), aaStep(0.05, sp) * (1.0 - smoothstep(0.82, 0.9, rr)));
    // Knocked-out cross.
    vec2 q = d.xy;
    float x = min(abs(q.x - q.y), abs(q.x + q.y)) * 0.7071;
    float cross = inside(max(x - 0.115, rr - 0.66));
    vec3 xx = mix(c, vec3(0.02), cross);
    c = mix(looking, spiral, dz);
    c = mix(c, xx, ko);
    o.rough = 0.1;
    // Lids slide over the eyeball.
    float blink = max(uEyes.x * (1.0 - ko), swollen * swollen * 0.95);
    blink = mix(blink, 0.42 + 0.1 * side, uHurtB.y);
    float tilt = uEyes.y * d.x * side * 0.55;
    float top = mix(0.6, -0.36, blink) + tilt;
    float bot = mix(-0.74, -0.38, blink);
    float lid = max(aaStep(top, d.y), 1.0 - aaStep(bot, d.y));
    float lash = max(aaStep(top - 0.075, d.y) * (1.0 - aaStep(top + 0.03, d.y)), 0.0);
    vec3 lidC = uSkin * vec3(0.86, 0.78, 0.76);
    lidC = mix(lidC, vec3(0.13, 0.025, 0.075), swollen * 0.72);
    c = mix(c, lidC, lid);
    c = mix(c, uBrow * 0.35, lash * 0.92);
    o.rough = mix(o.rough, 0.55, max(lid, lash));
    o.color = c;
  } else if (part == 1 && h.z > 0.0) {
    // ----------------------------------------------------------------- face
    vec3 c = base;
    // Warmth in the cheeks, nose and ears.
    float cheek = exp(-dot(vec2(abs(h.x) - 0.056, h.y + 0.032), vec2(abs(h.x) - 0.056, h.y + 0.032)) * 1500.0);
    float nose = exp(-dot(h.xy + vec2(0.0, 0.024), h.xy + vec2(0.0, 0.024)) * 2600.0);
    c *= mix(vec3(1.0), vec3(1.03, 0.76, 0.72), clamp((cheek * (0.5 + uFaceB.w) + nose * 0.45), 0.0, 1.0) * (1.0 - uStyle.y));
    // Soft socket shading so the eyes sit in the head.
    vec2 ev = vec2(abs(h.x) - 0.0365, h.y - 0.012);
    c *= 1.0 - 0.28 * exp(-dot(ev, ev) * 1500.0);

    // Black eyes: purple in the socket, angry red around it.
    float shiner = side > 0.0 ? uHurtA.z : uHurtA.w;
    if (shiner > 0.01) {
      float puff = length(ev * vec2(0.86, 1.12)) + (cNoise(h * 70.0) - 0.5) * 0.016;
      float outer = shiner * smoothstep(0.046, 0.016, puff);
      float inner = shiner * smoothstep(0.034, 0.014, puff);
      c = mix(c, c * vec3(0.72, 0.36, 0.44), outer);
      c = mix(c, c * vec3(0.24, 0.12, 0.34) + vec3(0.012, 0.0, 0.012), inner * 0.92);
      o.height += outer * 0.0022;
    }

    if (uStyle.y > 0.5) {
      // Mime make-up: diamonds over the eyes, rouge dots.
      float dia = abs(ev.x) * 2.6 + abs(ev.y - 0.002) - 0.052;
      c = mix(c, vec3(0.02, 0.018, 0.022), inside(dia));
      vec2 rq = vec2(abs(h.x) - 0.057, h.y + 0.036);
      c = mix(c, uLip.rgb, inside(length(rq) - 0.0125) * 0.85);
    }

    // Brows.
    vec2 bp = vec2(h.x * side - 0.0385, h.y - 0.0525 - uFaceA.x * 0.015);
    bp.y -= bp.x * uFaceA.y * 0.85 - 0.0022 * (1.0 - bp.x * bp.x * 2600.0);
    float bd = strokeSeg(bp, vec2(-0.0185, 0.0), vec2(0.0185, 0.0), 0.0054 - bp.x * 0.075);
    c = mix(c, uBrow, inside(bd) * 0.96);
    o.rough = mix(o.rough, 0.8, inside(bd));

    // Mouth.
    float openV = uFaceA.z;
    float smile = uFaceA.w;
    float w = 0.0285 * uFaceB.x * (1.0 - 0.25 * openV);
    vec2 m = h.xy - vec2(0.0, -0.0705);
    float nx = clamp(m.x / w, -1.0, 1.0);
    float cy = smile * (0.0125 * nx * nx - 0.005);
    float arc = sqrt(max(0.0, 1.0 - nx * nx));
    float yt = cy + openV * 0.0125 * arc;
    float yb = cy - openV * 0.032 * arc;
    float dm = max(max(m.y - yt, yb - m.y), abs(m.x) - w);
    float lips = inside(dm - 0.0062 + 0.0036 * abs(nx));
    c = mix(c, uLip.rgb, lips * uLip.a);
    float line = inside(dm - 0.0019);
    vec3 dark = vec3(0.075, 0.012, 0.018);
    vec3 cavity = dark;
    float ton = length((m - vec2(0.0, yb - 0.004)) * vec2(0.8, 1.0)) - 0.019 * openV - 0.002;
    cavity = mix(cavity, vec3(0.55, 0.12, 0.13), inside(ton) * step(0.12, openV));
    float teeth = inside(yt - 0.0088 - m.y) * inside(m.y - yt + 0.0012) * inside(abs(m.x) - w * 0.8);
    float tooth = floor(m.x / 0.0052);
    float missing = step(cHash(vec3(tooth, 4.7, 1.3)), uHurtB.x * 1.15);
    float gap = smoothstep(0.36, 0.5, abs(fract(m.x / 0.0052) - 0.5));
    vec3 enamel = mix(vec3(0.93, 0.9, 0.84), vec3(0.42, 0.05, 0.04), clamp(uHurtA.y * (0.35 + 0.8 * cNoise(vec3(m * 420.0, 2.0))), 0.0, 0.92));
    enamel *= 1.0 - 0.45 * gap * step(0.001, uHurtA.y);
    cavity = mix(cavity, enamel, teeth * smoothstep(0.16, 0.3, openV) * (1.0 - missing));
    c = mix(c, cavity, line);
    o.rough = mix(o.rough, 0.3, line);

    // Blood from the nose and mouth finds its own way down the face.
    float wob = (cNoise(vec3(h.xy * vec2(60.0, 95.0), side * 3.0)) - 0.5);
    if (uHurtA.x > 0.01) {
      float len = 0.092 * uHurtA.x * (side > 0.0 ? 1.0 : 0.62);
      float dy = -0.0365 - h.y;
      float wide = 0.0026 + 0.0042 * uHurtA.x * smoothstep(0.0, 0.03, dy) + 0.0022 * wob;
      float cx = 0.0088 + 0.0035 * smoothstep(0.0, 0.05, dy) + wob * 0.007;
      float stream = smoothstep(wide, wide - 0.0014, abs(abs(h.x) - cx)) * step(0.0, dy) * smoothstep(len, len - 0.004, dy);
      // Smeared across the upper lip.
      float lip = uHurtA.x * smoothstep(0.024, 0.008, length(vec2(h.x * 0.72, h.y + 0.05)) + wob * 0.022);
      faceBlood = max(faceBlood, max(stream, lip * 0.85));
    }
    if (uHurtA.y > 0.01) {
      float rim = uHurtA.y * smoothstep(0.0125, 0.002, dm - 0.004 + wob * 0.011) * (1.0 - line * 0.65);
      float dy = yb - m.y;
      float len = 0.052 * uHurtA.y;
      float run = 0.0;
      run = max(run, smoothstep(0.0042, 0.0026, abs(m.x - 0.013 + wob * 0.006)) * smoothstep(len, len - 0.005, dy));
      run = max(run, smoothstep(0.0034, 0.0018, abs(m.x + 0.019 + wob * 0.007)) * smoothstep(len * 0.75, len * 0.75 - 0.005, dy));
      run = max(run, smoothstep(0.003, 0.0016, abs(m.x - 0.0265 + wob * 0.006)) * smoothstep(len * 0.6, len * 0.6 - 0.005, dy));
      faceBlood = max(faceBlood, max(rim * 0.92, run * step(0.0, dy)));
    }
    o.color = c;
  }

  if (part == 3) {
    // ------------------------------------------------------------- garments
    vec2 ap = vec2(abs(b.x), b.y) - uArm.xy;
    float along = dot(ap, uArm.zw);
    float onArm = step(0.02, along) * step(length(ap - uArm.zw * along), 0.095);
    if (pat == 1) {
      float v = mix(b.y * 21.0, along * 21.0 + 0.3, onArm);
      o.color = mix(o.color, uAccent, aaStep(0.5, fract(v)) * (1.0 - aaStep(0.985, fract(v))));
    }
    if (pat == 3) {
      float hemRib = 1.0 - smoothstep(0.955, 0.965, b.y);
      float cuffRib = smoothstep(0.475, 0.485, along) * onArm;
      float rib = sin(mix(atan(b.x, b.z) * 60.0, atan(b.z, ap.x) * 26.0, cuffRib));
      o.color *= 1.0 - 0.22 * max(hemRib, cuffRib) * smoothstep(-0.2, 0.6, rib);
      // Kangaroo pocket.
      float pk = max(abs(b.x) - 0.092 + max(0.0, b.y - 1.0) * 0.55, abs(b.y - 1.03) - 0.052);
      float seam = inside(abs(pk) - 0.0022) * step(0.0, vBindN.z);
      o.color *= 1.0 - 0.35 * seam;
      // Drawstrings.
      float str = inside(max(abs(abs(b.x) - 0.026) - 0.0034, abs(b.y - 1.37) - 0.055)) * step(0.02, b.z);
      o.color = mix(o.color, uAccent, str);
    }
    if (uStyle.x > 1.5 && vBindN.z > 0.05) {
      // Lapels follow the open front; two buttons below them.
      float vy = b.y - 1.15;
      float edge = max(0.0, vy) * 0.2;
      float notch = 0.012 * step(0.2, vy);
      float lw = 0.036 * smoothstep(0.0, 0.07, vy) + notch - max(0.0, vy - 0.215) * 0.35;
      float lap = inside(abs(b.x) - edge - lw) * step(0.0, vy) * (1.0 - onArm);
      float rim = inside(abs(abs(b.x) - edge - lw) - 0.0016) * step(0.0, vy) * (1.0 - onArm);
      o.color *= 1.0 + 0.22 * lap;
      o.color *= 1.0 - 0.5 * rim;
      float seam = inside(abs(b.x + 0.004) - 0.0013) * step(vy, 0.0);
      o.color *= 1.0 - 0.45 * seam;
      float btn = min(length(vec2(b.x - 0.008, vy + 0.012)), length(vec2(b.x - 0.008, vy + 0.095)));
      float disc = inside(btn - 0.0085);
      o.color = mix(o.color, o.color * 0.3 + 0.02, disc);
      o.rough = mix(o.rough, 0.25, disc);
      // Breast pocket with a square of the shirt colour.
      vec2 pk = vec2(b.x + 0.078, b.y - 1.325);
      o.color = mix(o.color, uAccent, inside(max(abs(pk.x) - 0.021 + max(0.0, pk.y) * 0.9, abs(pk.y - 0.004) - 0.0065)));
      o.color *= 1.0 - 0.4 * inside(max(abs(pk.x) - 0.026, abs(pk.y + 0.004) - 0.0012));
    } else if (uStyle.x > 0.5 && vBindN.z > 0.1) {
      float line = inside(abs(abs(b.x) - 0.015) - 0.0011) * step(b.y, 1.43);
      o.color *= 1.0 - 0.16 * line;
      float yy = mod(b.y - 0.97, 0.068) - 0.034;
      float btn = length(vec2(b.x, yy));
      float disc = inside(btn - 0.0062) * step(b.y, 1.42);
      o.color = mix(o.color, uAccent, disc * 0.85);
      o.rough = mix(o.rough, 0.3, disc);
    }
    if (uStyle.w > 0.5 && vBindN.z > 0.1) {
      float z = inside(abs(b.x) - 0.0055);
      float teethZ = step(0.5, fract(b.y * 170.0));
      o.color = mix(o.color, mix(vec3(0.05), vec3(0.55), teethZ), z * step(b.y, 1.44));
      o.metal = mix(o.metal, 0.7, z);
      o.rough = mix(o.rough, 0.4, z);
      // Reflective bands.
      float band = inside(abs(b.y - 1.17) - 0.018) * (1.0 - onArm) + inside(abs(along - 0.17) - 0.016) * onArm;
      o.color = mix(o.color, uAccent, clamp(band, 0.0, 1.0));
      o.rough = mix(o.rough, 0.35, band);
    }
    // Printed chest and back art.
    vec2 uvp = vec2((b.x + 0.16) / 0.32, (b.y - 1.14) / 0.32);
    if (uvp.x > 0.0 && uvp.x < 1.0 && uvp.y > 0.0 && uvp.y < 1.0 && onArm < 0.5) {
      bool front = vBindN.z > 0.0;
      vec2 uv = front ? vec2(uvp.x * 0.5, uvp.y) : vec2(0.5 + (1.0 - uvp.x) * 0.5, uvp.y);
      vec4 t = texture2D(uPrint, uv);
      o.color = mix(o.color, t.rgb, t.a * smoothstep(0.05, 0.25, abs(vBindN.z)));
      o.rough = mix(o.rough, 0.5, t.a);
    }
  }

  if (pat == 2) {
    // --------------------------------------------------------- crash dummy
    vec3 ink = vec3(0.018, 0.017, 0.016);
    vec2 ap = vec2(abs(b.x), b.y) - uArm.xy;
    float along = dot(ap, uArm.zw);
    float onArm = step(0.02, along) * step(length(ap - uArm.zw * along), 0.1);
    float joint = 0.0;
    joint = max(joint, inside(abs(b.y - 0.505) - 0.026) * step(b.y, 0.9));
    joint = max(joint, inside(abs(along - 0.275) - 0.022) * onArm);
    joint = max(joint, inside(abs(b.y - 1.075) - 0.02) * (1.0 - onArm));
    joint = max(joint, inside(abs(b.y - 1.478) - 0.022) * step(abs(b.x), 0.075));
    o.color = mix(o.color, ink * 1.6, joint);
    o.rough = mix(o.rough, 0.85, joint);
    float mark = 0.0;
    if (vBindN.z > 0.2) {
      mark = max(mark, roundel(vec2(b.x, b.y - 1.315), 0.048));
      mark = max(mark, roundel(vec2(abs(b.x) - 0.098, b.y - 0.72), 0.026));
    }
    if (vBindN.z < -0.2) mark = max(mark, roundel(vec2(b.x, b.y - 1.3), 0.05));
    if (abs(vBindN.x) > 0.45 && h.y > -0.09) mark = max(mark, roundel(vec2(h.z + 0.012, h.y - 0.02), 0.036));
    // A face, technically.
    if (h.y > -0.12 && h.z > 0.03) {
      vec2 e = vec2(abs(h.x) - 0.036, h.y - 0.016);
      float ko = smoothstep(0.4, 0.6, uFaceB.y);
      float dotE = inside(length(e * vec2(1.0, 1.0 / max(0.12, 1.0 - uEyes.x))) - 0.0155);
      float cr = min(abs(e.x - e.y), abs(e.x + e.y)) * 0.7071;
      float crossE = inside(max(cr - 0.0042, length(e) - 0.0215));
      mark = max(mark, mix(dotE, crossE, ko));
      mark = max(mark, inside(max(abs(h.x) - 0.026, abs(h.y + 0.058 + uFaceA.w * 0.01) - 0.0022 - uFaceA.z * 0.012)));
      mark = max(mark, inside(abs(h.x) - 0.0011) * step(h.y, -0.07) * 0.6);
    }
    o.color = mix(o.color, ink, mark);
  }

  // Woven texture, faded out with distance.
  if (part == 0 || part == 3) {
    float px = fwidth(b.y) + fwidth(b.x);
    float near = 1.0 - smoothstep(0.0012, 0.004, px);
    float weave = sin(b.y * 1500.0) * sin((b.x + b.z) * 1500.0);
    float folds = cNoise(b * vec3(16.0, 9.0, 16.0)) - 0.5;
    o.color *= 1.0 + 0.055 * weave * near + folds * 0.13;
  }

  // Out of blood, out of colour.
  if (part == 1 || part == 4) {
    float grey = dot(o.color, vec3(0.3, 0.59, 0.11));
    o.color = mix(o.color, vec3(grey) * vec3(0.9, 0.93, 0.97), uHurtB.z * (1.0 - uStyle.z) * 0.62);
  }
  injure(o, part, b, faceBlood, uSkin, uArm, uStyle.z);
  o.color = mix(o.color, vec3(1.0, 0.93, 0.88), uFlash);
  return o;
}
`;

const slots = (): Vector4[] => Array.from({ length: MAX_WOUNDS }, () => new Vector4());

/** Draws the badge, logos and back print for a character onto one small texture. */
function printTexture(look: Look): CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 1024;
  c.height = 512;
  const g = c.getContext('2d')!;
  g.clearRect(0, 0, 1024, 512);
  const px = (m: number): number => (m / 0.32) * 512;
  const cx = (x: number): number => px(x + 0.16);
  const cy = (y: number): number => 512 - px(y - 1.14);

  const font = (size: number, weight = 700): string => `${weight} ${size}px "Arial Narrow", Arial, sans-serif`;
  const text = (s: string, x: number, y: number, size: number, color: string, max = 400): void => {
    g.font = font(size);
    g.fillStyle = color;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(s, x, y, max);
  };

  if (look.top.print) {
    g.save();
    g.translate(cx(0), cy(1.255));
    g.font = font(92, 900);
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillStyle = look.top.accent;
    g.fillText(look.top.print, 0, 0, 300);
    g.fillRect(-140, 50, 280, 7);
    g.font = font(27);
    g.fillText('WILL WORK FOR EXPOSURE', 0, 76, 280);
    g.restore();
  }

  const style = look.top.style;
  if (style !== 'dummy') {
    // Name badge over the heart.
    const bw = 92;
    const bh = 62;
    const bx = cx(0.072) - bw / 2;
    const by = cy(style === 'hoodie' ? 1.352 : 1.335) - bh / 2;
    g.fillStyle = '#f4f1ea';
    g.beginPath();
    g.roundRect(bx, by, bw, bh, 7);
    g.fill();
    g.fillStyle = '#b3261e';
    g.beginPath();
    g.roundRect(bx, by, bw, 21, [7, 7, 0, 0]);
    g.fill();
    text('HELLO my name is', bx + bw / 2, by + 11.5, 11.5, '#ffffff', 84);
    g.font = `italic 700 29px Georgia, serif`;
    g.fillStyle = '#1d1b1a';
    g.fillText(look.name === 'Marcel' ? '. . .' : look.name, bx + bw / 2, by + 42, 82);
  }

  // Back prints.
  const bx = 768;
  if (style === 'coverall') {
    text('FACILITIES', bx, cy(1.34), 58, look.top.accent, 330);
    text('NOT MY MESS', bx, cy(1.305), 25, look.top.accent, 300);
  } else if (style === 'hoodie') {
    text('ASK ME', bx, cy(1.335), 56, look.top.accent, 330);
    text('ABOUT MY COFFEE RUN', bx, cy(1.295), 30, look.top.accent, 300);
  } else if (style === 'dummy') {
    text('UNIT 7', bx, cy(1.215), 46, '#1b1a18', 200);
  }

  const t = new CanvasTexture(c);
  t.colorSpace = SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

export function createCharacterMaterial(
  look: Look,
  face: FaceSpec,
  scale: number,
  arm: { shoulder: Vector3; dir: Vector3 },
): { material: MeshStandardMaterial; uniforms: CharacterUniforms } {
  const st = look.top.style;
  const lip = look.lips ? srgb(look.lips) : srgb(look.skin).multiply(new Color(0.78, 0.5, 0.5));
  const head = new Vector3(0, 1.625, 0.012).multiplyScalar(scale);
  const uniforms: CharacterUniforms = {
    uEyes: { value: new Vector4(0, 0, 0, 0) },
    uFaceA: { value: new Vector4(0, 0, 0, 0.2) },
    uFaceB: { value: new Vector4(1, 0, 0, 0) },
    uTime: { value: 0 },
    uW0: { value: slots() },
    uW1: { value: slots() },
    uW2: { value: slots() },
    uW3: { value: slots() },
    uWoundN: { value: 0 },
    uHurtA: { value: new Vector4() },
    uHurtB: { value: new Vector4() },
    uReal: { value: 1 },
    uFlash: { value: 0 },
  };
  const all = {
    ...uniforms,
    uHead: { value: head },
    uHeadScale: { value: face.scale },
    uScale: { value: scale },
    uSkin: { value: srgb(look.skin) },
    uBrow: { value: srgb(look.brows) },
    uIris: { value: srgb(look.eye) },
    uLip: { value: new Vector4(lip.r, lip.g, lip.b, look.lips ? 0.95 : 0.4) },
    uAccent: { value: srgb(look.top.accent) },
    uStyle: {
      value: new Vector4(
        st === 'blazer' || st === 'suit' ? 2 : st === 'shirt' || st === 'vest' ? 1 : 0,
        st === 'stripes' ? 1 : 0,
        st === 'dummy' ? 1 : 0,
        st === 'coverall' ? 1 : 0,
      ),
    },
    uArm: {
      value: new Vector4(arm.shoulder.x / scale, arm.shoulder.y / scale, arm.dir.x, arm.dir.y),
    },
    uPrint: { value: printTexture(look) },
    uGoo: splatterColor,
    uTint: tissue.tint,
    uAlt: tissue.alt,
  };

  const material = new MeshStandardMaterial({ vertexColors: true, roughness: 1, metalness: 1 });
  material.envMapIntensity = 1;
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, all);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\n${VERT_HEAD}`)
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>\nvBind = position; vBindN = normal; vMat = aMat;\ntransformed += dent(position, normal, aMat.w);`,
      );
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\n${FRAG_HEAD}`)
      .replace(
        '#include <color_fragment>',
        /* glsl */ `#include <color_fragment>
        Skinned sk = shadeCharacter(diffuseColor.rgb);
        diffuseColor.rgb = sk.color;`,
      )
      .replace(
        '#include <roughnessmap_fragment>',
        'float roughnessFactor = sk.rough;',
      )
      .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = sk.metal;')
      .replace(
        '#include <normal_fragment_maps>',
        /* glsl */ `#include <normal_fragment_maps>
        {
          vec3 dpx = dFdx(-vViewPosition);
          vec3 dpy = dFdy(-vViewPosition);
          float hx = dFdx(sk.height);
          float hy = dFdy(sk.height);
          vec3 r1 = cross(dpy, normal);
          vec3 r2 = cross(normal, dpx);
          float det = dot(dpx, r1);
          vec3 grad = sign(det) * (hx * r1 + hy * r2);
          vec3 bumped = abs(det) * normal - grad;
          float len = dot(bumped, bumped);
          if (len > 1e-24) normal = bumped * inversesqrt(len);
        }`,
      );
  };
  // Every character shares one compiled program; only uniforms differ.
  material.customProgramCacheKey = () => 'rage-character';
  return { material, uniforms };
}
