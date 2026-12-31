import { Color } from 'three';
import { MAX_WOUNDS } from './Injury.ts';

/** Colour of the blood, shared by every character, decal and droplet. */
export const splatterColor = { value: new Color('#5c0508') };

/** For players who prefer their colleagues full of ink, slime or gold: recolours tissue too. */
export const tissue = { tint: { value: new Color('#ffffff') }, alt: { value: 0 } };

/** Noise and tissue colours, shared by wounds on the body and by stumps. */
export const FLESH = /* glsl */ `
uniform vec3 uGoo;
uniform vec3 uTint;
uniform float uAlt;

float cHash(vec3 p) {
  p = fract(p * vec3(0.1031, 0.1030, 0.0973));
  p += dot(p, p.yxz + 33.33);
  return fract((p.x + p.y) * p.z);
}
float cNoise(vec3 p) {
  vec3 i = floor(p);
  vec3 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(mix(cHash(i), cHash(i + vec3(1,0,0)), f.x), mix(cHash(i + vec3(0,1,0)), cHash(i + vec3(1,1,0)), f.x), f.y),
    mix(mix(cHash(i + vec3(0,0,1)), cHash(i + vec3(1,0,1)), f.x), mix(cHash(i + vec3(0,1,1)), cHash(i + vec3(1,1,1)), f.x), f.y),
    f.z);
}
/** Same light and dark, different colour, for the other splatter styles. */
vec3 styled(vec3 c) {
  float l = dot(c, vec3(0.45, 0.4, 0.15));
  return mix(c, uTint * l * 3.4, uAlt);
}
/** Torn muscle: bundles of fibre along the limb with pale connective tissue between them. */
vec3 muscleAt(vec3 p, vec3 axis, out float h) {
  vec3 q = p - axis * dot(p, axis) * 0.88;
  float bundle = cNoise(q * 150.0);
  float fibre = cNoise(q * 520.0 + 5.0);
  float lump = cNoise(p * 95.0);
  h = bundle * 0.55 + fibre * 0.25 + lump * 0.4;
  vec3 c = mix(vec3(0.085, 0.004, 0.005), vec3(0.47, 0.042, 0.034), smoothstep(0.15, 0.9, bundle * 0.65 + fibre * 0.4));
  c = mix(c, vec3(0.5, 0.2, 0.15), smoothstep(0.66, 0.8, fibre) * 0.4);
  c *= 0.55 + 0.75 * lump;
  return styled(c);
}
vec3 fatAt(vec3 p, out float h) {
  float g = cNoise(p * 330.0);
  h = g;
  return styled(mix(vec3(0.34, 0.07, 0.035), vec3(0.6, 0.31, 0.12), g));
}
vec3 boneAt(vec3 p) {
  float s = cNoise(p * 120.0) * 0.65 + cNoise(p * 390.0) * 0.35;
  return styled(mix(vec3(0.72, 0.53, 0.32), vec3(0.34, 0.035, 0.02), smoothstep(0.42, 0.72, s)));
}
`;

/** Vertex side: blows leave hollows, bruises leave lumps. */
export const DENT = /* glsl */ `
#define MAX_WOUNDS ${MAX_WOUNDS}
uniform vec4 uW0[MAX_WOUNDS];
uniform vec4 uW1[MAX_WOUNDS];
uniform vec4 uW2[MAX_WOUNDS];
uniform int uWoundN;
vec3 dent(vec3 p, vec3 n, float part) {
  vec3 o = vec3(0.0);
  for (int i = 0; i < MAX_WOUNDS; i++) {
    if (i >= uWoundN) break;
    float dep = uW1[i].x;
    if (abs(dep) < 0.05 || uW2[i].w > 0.5 && uW2[i].w < 1.5) continue;
    vec3 d = p - uW0[i].xyz;
    float r = uW0[i].w * 1.35;
    float q = dot(d, d) / (r * r);
    if (q >= 1.0) continue;
    float f = (1.0 - q) * (1.0 - q);
    // Only the side that was hit gives way.
    if (part < 1.5 || part > 2.5) f *= smoothstep(-0.15, 0.35, -dot(n, uW2[i].xyz));
    o += uW2[i].xyz * f * (dep > 0.0 ? dep * dep * uW0[i].w * 0.42 : dep * 0.0085);
  }
  return o;
}
`;

/** Fragment side: works out what each point of the body has been through and paints it. */
export const WOUNDS = /* glsl */ `
#define MAX_WOUNDS ${MAX_WOUNDS}
uniform vec4 uW0[MAX_WOUNDS];
uniform vec4 uW1[MAX_WOUNDS];
uniform vec4 uW2[MAX_WOUNDS];
uniform vec4 uW3[MAX_WOUNDS];
uniform int uWoundN;

struct Skinned { vec3 color; float rough; float metal; float height; };

/** Round droplets of assorted sizes, one per cell at most. */
float flecks(vec3 p, float px) {
  vec3 q = p * 88.0;
  vec3 c = floor(q);
  float r = cHash(c);
  vec3 at = vec3(cHash(c + 7.1), cHash(c + 13.7), cHash(c + 29.3)) * 0.5 + 0.25;
  float size = 0.03 + 0.3 * r * r * r * r;
  float d = length((q - c - at) * vec3(1.0, 0.8, 1.0));
  return smoothstep(size, size - max(0.05, px * 88.0), d) * step(0.35, r);
}

void injure(inout Skinned o, int part, vec3 b, float faceBlood, vec3 skin, vec4 arm, float dummy) {
  float open = 0.0;
  float blood = faceBlood;
  float thick = faceBlood * 0.45;
  float wet = faceBlood * 0.8;
  float soot = 0.0;
  float bruise = 0.0;
  float px = length(fwidth(vBind));
  float fine = cNoise(vBind * 115.0);

  for (int i = 0; i < MAX_WOUNDS; i++) {
    if (i >= uWoundN) break;
    vec4 w0 = uW0[i];
    vec4 w1 = uW1[i];
    vec4 w2 = uW2[i];
    vec4 w3 = uW3[i];
    vec3 d = vBind - w0.xyz;
    float l = length(d);
    float R = w0.w;
    float reach = max(w1.y * 2.1, R * 2.8);
    if (l > reach + w3.w) continue;
    float seed = fract(dot(w0.xyz, vec3(127.1, 311.7, 74.7))) * 40.0;
    float n1 = cNoise(vBind * 38.0 + seed);
    float rag = n1 * 0.62 + fine * 0.38;

    // --------------------------------------------------------------- the hole
    float hole = -1.0;
    if (w2.w > 1.5) {
      // A split: long, thin, and never quite straight.
      vec3 t = normalize(cross(w2.xyz, vec3(sin(seed), cos(seed * 1.7), sin(seed * 2.3)) + 0.01));
      float a = dot(d, t);
      vec3 across = d - t * a * 0.78;
      across += normalize(cross(t, w2.xyz)) * (n1 - 0.5) * 0.016;
      hole = 1.0 - length(across) / (R * 0.36 * (0.5 + rag));
    } else if (w2.w > 0.5) {
      hole = (1.0 - abs(dot(d, w2.xyz)) / (R * (0.35 + 1.1 * rag))) * step(l, 0.15);
    } else hole = 1.0 - l / (R * (0.52 + 0.95 * rag));
    // Around a stump there is only torn meat; the bone belongs to the stump itself.
    float most = w2.w > 0.5 && w2.w < 1.5 ? 0.6 : w1.x;
    if (hole > 0.0 && w1.x > 0.0) open = max(open, most * (1.0 - pow(1.0 - hole, 1.45)));

    // ------------------------------------------------- everything around the hole
    float harm = w1.x > 0.0 ? 0.35 + w1.x * 0.7 : -w1.x;
    if (w1.x != 0.0) bruise = max(bruise, clamp(harm, 0.0, 1.0) * smoothstep(R * 2.2, R * 0.5, l + (n1 - 0.5) * R * 1.7));
    if (w1.z > 0.0) soot = max(soot, w1.z * smoothstep(1.0, 0.25, l / (R * 2.4) + (rag - 0.5) * 0.9));

    // ----------------------------------------------------------------- blood
    float s = w1.y;
    if (s > 0.0015) {
      vec3 dd = d - w3.xyz * max(0.0, dot(d, w3.xyz)) * 0.34;
      float ls = length(dd);
      float e = s * (0.46 + n1 * 0.72 + fine * 0.26) - ls;
      float m = smoothstep(0.0, max(0.0035, px * 1.5), e);
      // Flecks thrown clear of the main stain.
      float fleck = flecks(vBind + seed, px) * step(cNoise(vBind * 24.0 + seed) * 0.9 + 0.25, 1.6 - l / (s * 1.35));
      blood = max(blood, max(m, fleck * 0.9));
      // Never an even coat: it beads, thins and gathers.
      thick = max(thick, smoothstep(-0.004, 0.035, e + (n1 - 0.5) * 0.03 + (fine - 0.5) * 0.026));
      wet = max(wet, max(m, fleck) * w1.w);
    }
    if (w3.w > 0.004) {
      // Trickles: each lane has its own length, wanders a little and ends in a bead.
      float al = dot(d, w3.xyz);
      if (al > 0.0 && al < w3.w) {
        vec3 across = cross(w3.xyz, w2.xyz);
        float cl = length(across);
        across = cl > 0.2 ? across / cl : normalize(cross(w3.xyz, vec3(0.31, 0.2, 0.93)));
        float sx = dot(d, across);
        float back = dot(d, w2.xyz);
        float wander = (cNoise(vec3(sx * 26.0, al * 24.0, seed)) - 0.5) * 0.02;
        float lane = (sx + wander) / 0.0105;
        float id = floor(lane);
        float luck = cHash(vec3(id, seed, 3.1));
        float len = w3.w * (luck * 1.7 - 0.7) * (0.35 + 0.65 * smoothstep(R * 1.5 + 0.03, 0.0, abs(sx)));
        float tip = step(al, len);
        float bead = 0.09 * smoothstep(0.018, 0.0, abs(al - len + 0.012));
        float wide = 0.16 + 0.17 * luck * (1.0 - al / max(len, 0.001)) + bead;
        // Rounded at the end, and gone where the surface turns edge-on to the lanes.
        wide *= sqrt(clamp((len - al) / 0.007, 0.0, 1.0));
        float soft = max(0.1, px * 95.0);
        float on = smoothstep(wide, wide - soft, abs(fract(lane) - 0.5)) * tip * step(0.5, luck)
          * smoothstep(R * 1.7 + 0.034, R * 1.1 + 0.018, abs(sx)) * step(-0.09, -back)
          * smoothstep(0.8, 0.55, abs(dot(normalize(vBindN), across)));
        blood = max(blood, on);
        thick = max(thick, on * 0.8);
        wet = max(wet, on * w1.w);
      }
    }
  }

  float fabric = part == 0 || part == 3 ? 1.0 : 0.0;
  float bare = part == 1 || part == 4 ? 1.0 : 0.0;

  // Discoloured skin: red at first glance, purple underneath, yellow at the edge.
  if (bruise > 0.0 && bare > 0.5 && dummy < 0.5) {
    float mott = cNoise(vBind * 62.0) * 0.6 + fine * 0.4;
    float k = clamp(bruise * (0.55 + mott * 0.8), 0.0, 1.0);
    vec3 tone = mix(vec3(0.9, 0.78, 0.5), vec3(0.66, 0.34, 0.4), smoothstep(0.1, 0.38, k));
    tone = mix(tone, vec3(0.3, 0.15, 0.36), smoothstep(0.42, 0.9, k));
    o.color = mix(o.color, o.color * tone, smoothstep(0.03, 0.3, k) * 0.94);
    // Broken capillaries.
    float vein = smoothstep(0.045, 0.0, abs(cNoise(vBind * 260.0) - 0.5)) * smoothstep(0.35, 0.7, k);
    o.color = mix(o.color, o.color * vec3(0.8, 0.25, 0.3), vein * 0.5);
  }

  if (soot > 0.0) {
    float char_ = smoothstep(0.28, 0.85, soot * (0.6 + 0.8 * fine));
    o.color = mix(o.color, o.color * vec3(0.1, 0.082, 0.07), clamp(soot * (0.75 + 0.8 * fine), 0.0, 0.94));
    if (fabric > 0.5) open = max(open, smoothstep(0.55, 1.0, soot + (fine - 0.5) * 0.7) * 0.15);
    else o.color = mix(o.color, vec3(0.16, 0.03, 0.02), char_ * 0.6 * bare);
    o.rough = mix(o.rough, 0.95, soot);
  }

  if (part == 6) open = 0.0;
  if (open > 0.0 && part != 2) {
    vec2 ap = vec2(abs(b.x), b.y) - arm.xy;
    float al = dot(ap, arm.zw);
    float onArm = step(0.02, al) * step(length(ap - arm.zw * al), 0.12);
    vec3 axis = onArm > 0.5 ? vec3(b.x >= 0.0 ? arm.z : -arm.z, arm.w, 0.0) : vec3(0.0, 1.0, 0.0);
    float head = step(1.475, b.y);
    float lift = 0.0;
    if (dummy > 0.5) {
      // Cracked shell, crumbling foam, and a steel rod where the bone would be.
      float shell = smoothstep(0.05, 0.1, open);
      vec3 foam = mix(vec3(0.46, 0.27, 0.07), vec3(0.8, 0.58, 0.24), fine) * (0.6 + 0.6 * cNoise(vBind * 240.0));
      vec3 c = mix(vec3(0.03), foam, smoothstep(0.1, 0.22, open));
      float rod = smoothstep(0.82, 0.88, open);
      c = mix(c, vec3(0.32, 0.33, 0.35), rod);
      o.color = mix(o.color, c, shell);
      o.rough = mix(o.rough, mix(0.95, 0.35, rod), shell);
      o.metal = mix(o.metal, rod, shell);
      lift = -shell * 0.002 - open * 0.004 + fine * 0.002 * shell;
    } else {
      float deep = open + (fine - 0.5) * 0.07;
      if (fabric > 0.5 || part == 5) {
        // Threads fray at the edge of the tear, skin shows inside it.
        float torn = smoothstep(0.03, 0.055, open);
        float fray = smoothstep(0.0, 0.03, open) * (1.0 - torn);
        o.color = mix(o.color * (1.0 - 0.55 * fray), skin * 0.92, torn);
        o.rough = mix(o.rough, 0.55, torn);
        lift -= smoothstep(0.0, 0.2, open) * 0.0016;
      }
      float raw = smoothstep(0.05, 0.16, deep);
      vec3 graze = styled(mix(vec3(0.44, 0.09, 0.065), vec3(0.2, 0.012, 0.012), cNoise(vBind * 300.0)));
      o.color = mix(o.color, graze, raw * 0.86);
      o.color *= 1.0 - 0.82 * soot * (0.5 + fine) * (1.0 - smoothstep(0.25, 0.45, deep));
      float h1;
      float h2;
      vec3 fatC = fatAt(vBind, h1);
      vec3 meat = muscleAt(vBind, axis, h2);
      float fat = smoothstep(0.17, 0.2, deep) * (1.0 - smoothstep(0.25, 0.31, deep));
      o.color = mix(o.color, fatC, fat * 0.8 * (1.0 - soot));
      float mus = smoothstep(0.25, 0.32, deep);
      o.color = mix(o.color, meat, mus);
      lift += fat * h1 * 0.0012 + mus * (h2 * 0.0023 - 0.003);
      float core = smoothstep(0.66, 0.74, deep);
      if (core > 0.0) {
        vec3 inner = boneAt(vBind);
        float up = 0.004;
        if (head < 0.5 && onArm < 0.5 && b.y > 1.0) {
          if (b.y > 1.185) {
            // Ribs, with nothing much between them.
            float rb = fract((b.y - abs(b.x) * 0.42 + b.z * 0.12) * 29.0);
            float rib = smoothstep(0.22, 0.36, rb) * (1.0 - smoothstep(0.68, 0.82, rb));
            inner = mix(styled(vec3(0.05, 0.003, 0.004)), inner, rib);
            up = rib * 0.006 - 0.003;
          } else {
            // Coils, packed the way they are packed.
            vec3 q = vBind + 0.03 * (vec3(cNoise(vBind * 21.0), cNoise(vBind * 21.0 + 9.0), cNoise(vBind * 21.0 + 17.0)) - 0.5);
            float coil = abs(sin(dot(q, vec3(150.0, 270.0, 80.0))));
            coil = sqrt(coil);
            float vein2 = smoothstep(0.05, 0.0, abs(cNoise(vBind * 170.0) - 0.5));
            inner = mix(vec3(0.09, 0.004, 0.006), vec3(0.47, 0.14, 0.11), smoothstep(0.25, 0.95, coil));
            inner = styled(mix(inner, vec3(0.2, 0.01, 0.02), vein2 * 0.5));
            up = coil * 0.007 - 0.004;
          }
        } else if (head > 0.5 && deep > 0.9) {
          float fold = abs(sin(dot(vBind, vec3(160.0, 120.0, 140.0)) + 9.0 * cNoise(vBind * 70.0)));
          float br = smoothstep(0.9, 0.95, deep);
          inner = mix(inner, styled(mix(vec3(0.2, 0.02, 0.02), vec3(0.58, 0.25, 0.2), fold)), br);
          up = mix(up, fold * 0.004 - 0.003, br);
        }
        // Cracks run through anything hard enough to have them.
        float crack = smoothstep(0.035, 0.008, abs(cNoise(vBind * 46.0) - 0.5)) * head * step(deep, 0.92);
        inner *= 1.0 - 0.85 * crack;
        up -= crack * 0.0015;
        o.color = mix(o.color, inner, core);
        lift = mix(lift, up, core);
      }
      // The deeper it goes, the less light gets in.
      o.color *= 1.0 - 0.45 * smoothstep(0.3, 1.0, open);
      o.rough = mix(o.rough, 0.27 + 0.2 * fine, raw);
      o.metal *= 1.0 - raw;
      // Open flesh stays readable through the blood on top of it.
      blood *= 1.0 - 0.72 * mus;
      lift -= open * 0.004;
    }
    // Relief finer than a pixel only glitters.
    o.height += lift * clamp(0.0011 / px, 0.0, 1.0);
  }

  if (part == 2) blood = 0.0;
  if (blood > 0.0) {
    vec3 fresh = uGoo * mix(1.25, 0.8, thick);
    vec3 dried = uGoo * vec3(0.46, 0.4, 0.42);
    vec3 gc = mix(dried, fresh, clamp(wet, 0.0, 1.0));
    // Thin blood lets the colour underneath through; on cloth it soaks in and stays matt.
    float cover = clamp(blood * mix(fabric > 0.5 ? 0.82 : 0.6, 0.98, thick), 0.0, 1.0);
    vec3 thin = fabric > 0.5 ? gc * 1.7 : o.color * gc * 7.0 + gc * 0.6;
    o.color = mix(o.color, mix(thin, gc, smoothstep(0.1, 0.9, thick)), cover);
    float gloss = fabric > 0.5 ? mix(0.88, 0.42, wet) : mix(0.62, 0.15 + 0.16 * fine, wet);
    o.rough = mix(o.rough, gloss, blood);
    o.metal *= 1.0 - blood;
    o.height += (1.0 - fabric) * blood * wet * (0.0004 + 0.0009 * thick) * clamp(0.0011 / px, 0.0, 1.0);
  }
}
`;
