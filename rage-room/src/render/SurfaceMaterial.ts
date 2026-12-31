import { MeshStandardMaterial, ShaderChunk, type Texture, type Vector3, type Vector4 } from 'three';
import { splatterColor } from '../character/Flesh.ts';
import { Pat } from './GeoBuilder.ts';

export interface SurfaceOptions {
  noise: Texture;
  atlas?: Texture | null;
  /** Enables floor, wall and roof patterns. */
  room?: { floorPaint: Texture; rect: Vector4; probe: { min: Vector3; max: Vector3; center: Vector3 } };
  transparent?: boolean;
}

const VERT = /* glsl */ `
attribute vec4 aMat;
varying vec4 vMat;
varying vec2 vMetre;
varying vec3 vWorldP;
varying vec4 vGore;
`;

const FRAG = /* glsl */ `
varying vec4 vMat;
varying vec2 vMetre;
varying vec3 vWorldP;
varying vec4 vGore;
uniform vec3 uGoo;
uniform sampler2D uNoise;
#ifdef HAS_ATLAS
uniform sampler2D uAtlas;
#endif
uniform float uTime;
#ifdef ROOM
uniform sampler2D uFloor;
uniform vec4 uFloorRect;
#endif

struct Surf { vec3 color; float rough; float metal; vec3 glow; vec2 grad; };

float aa(float edge, float v) {
  float w = max(fwidth(v), 1e-5);
  return smoothstep(edge - w, edge + w, v);
}
vec4 nz(vec2 p) { return texture2D(uNoise, p); }

#ifdef ROOM
float floorHeight(vec2 p) {
  return texture2D(uNoise, p * 2.3).g * 0.0004 + texture2D(uNoise, p * 0.5 + 0.3).r * 0.0022;
}
#endif

Surf surfaceAt(vec3 base) {
  Surf s;
  s.color = base;
  s.rough = vMat.x;
  s.metal = vMat.y;
  s.glow = base * vMat.w;
  s.grad = vec2(0.0);
  int id = int(vMat.z + 0.5);
  vec2 p = vMetre;
  float px = max(fwidth(p.x), fwidth(p.y));

  if (id == ${Pat.Plain} || id == ${Pat.Ceramic}) {
    vec4 n = nz(p * 0.8);
    s.rough += (n.r - 0.5) * 0.2;
    s.color *= 1.0 + (n.r - 0.5) * 0.1;
  } else if (id == ${Pat.Painted}) {
    vec4 n = nz(p * 0.6);
    vec4 m = nz(p * 1.35 + 0.37);
    float chip = smoothstep(0.66, 0.7, n.r * 0.55 + m.a * 0.42);
    float scratch = m.b * smoothstep(0.35, 0.6, n.r) * 0.8;
    float wear = clamp(chip + scratch, 0.0, 1.0);
    s.color *= 0.93 + 0.14 * n.r;
    s.color = mix(s.color, vec3(0.34, 0.32, 0.3), wear * 0.75);
    s.rough = mix(s.rough + (n.r - 0.5) * 0.22, 0.42, wear);
    s.metal = mix(s.metal, 0.75, wear);
  } else if (id == ${Pat.Wood}) {
    float w = nz(vec2(p.x * 0.16, p.y * 0.55)).r;
    float fib = nz(vec2(p.x * 0.5, p.y * 7.0)).r;
    float ring = sin(p.y * 58.0 + w * 34.0) * 0.5 + 0.5;
    float g = ring * 0.55 + fib * 0.6;
    s.color *= mix(0.66, 1.18, g);
    s.rough += (0.5 - fib) * 0.25;
    s.grad.y = (fib - 0.5) * 0.12 * (1.0 - smoothstep(0.001, 0.006, px));
  } else if (id == ${Pat.Cardboard}) {
    vec4 n = nz(p * 1.1);
    float flute = sin(p.x * 900.0) * (1.0 - smoothstep(0.0006, 0.0022, px));
    s.color *= 0.9 + 0.16 * n.r + 0.07 * n.g + flute * 0.025;
    s.rough = 0.9;
  } else if (id == ${Pat.Brushed}) {
    float n = nz(vec2(p.x * 0.35, p.y * 9.0)).g;
    vec4 m = nz(p * 0.7);
    s.rough = clamp(s.rough + (n - 0.5) * 0.24 + (m.r - 0.5) * 0.22 + m.b * 0.2, 0.06, 1.0);
    s.color *= 0.88 + 0.2 * n;
  } else if (id == ${Pat.Fabric}) {
    float near = 1.0 - smoothstep(0.0003, 0.0012, px);
    float weave = sin(p.x * 1700.0) * sin(p.y * 1700.0);
    s.color *= 1.0 + weave * 0.12 * near + (nz(p * 1.5).r - 0.5) * 0.22;
  } else if (id == ${Pat.Concrete}) {
    vec4 n = nz(p * 0.4);
    vec4 m = nz(p * 2.1);
    s.color *= 0.68 + 0.42 * n.r + 0.18 * m.g;
    float pit = smoothstep(0.82, 0.9, m.a);
    s.color *= 1.0 - 0.35 * pit;
    s.rough = 0.92;
    s.grad = vec2(m.g - 0.5, m.r - 0.5) * 0.35;
  } else if (id == ${Pat.Rubber}) {
    vec4 n = nz(p * 3.0);
    s.color *= 0.85 + 0.3 * n.r;
    s.rough = clamp(s.rough + (n.g - 0.5) * 0.12, 0.0, 1.0);
  } else if (id == ${Pat.Drywall}) {
    vec4 n = nz(p * 0.9);
    s.color *= 0.92 + 0.12 * n.r + 0.05 * n.g;
    s.grad = vec2(n.g - 0.5, nz(p * 0.9 + 0.5).g - 0.5) * 0.1;
  }
#ifdef HAS_ATLAS
  else if (id == ${Pat.Atlas}) {
    vec4 t = texture2D(uAtlas, vMetre);
    s.color = t.rgb * base;
    s.glow = s.color * vMat.w;
  } else if (id == ${Pat.Screen}) {
    vec4 t = texture2D(uAtlas, vMetre);
    float flick = 0.94 + 0.06 * sin(uTime * 23.0 + vWorldP.x * 7.0);
    s.color = vec3(0.012);
    s.glow = t.rgb * base * vMat.w * flick;
    s.rough = 0.14;
  }
#endif
#ifdef ROOM
  else if (id == ${Pat.Floor}) {
    vec4 a = nz(p * 0.085);
    vec4 b = nz(p * 0.37 + 0.31);
    vec4 c = nz(p * 1.7);
    float m = a.r * 0.5 + b.r * 0.33 + c.r * 0.2;
    s.color = mix(vec3(0.2, 0.188, 0.172), vec3(0.43, 0.412, 0.378), smoothstep(0.28, 0.74, m));
    s.color *= 0.94 + 0.1 * c.g;
    // Sealed and polished, worn dull where people walk.
    float worn = smoothstep(0.38, 0.62, b.r * 0.55 + a.a * 0.35 + c.r * 0.1);
    s.rough = mix(0.2, 0.52, worn);
    float stain = smoothstep(0.52, 0.66, a.r * 0.62 + nz(p * 0.21 + 0.6).r * 0.38);
    s.color *= 1.0 - 0.26 * stain;
    s.rough -= 0.08 * stain;
    float scuff = b.b * 0.6 + c.b * 0.5;
    s.color = mix(s.color, s.color * 1.35 + 0.02, scuff * 0.4);
    s.rough += scuff * 0.15;
    // Expansion joints.
    vec2 jp = abs(fract(p / 3.0 + 0.5) - 0.5) * 3.0;
    float j = min(jp.x, jp.y);
    float joint = 1.0 - smoothstep(0.004, 0.0055 + px, j);
    // Hairline cracks.
    float crack = abs(nz(p * 0.11 + 0.77).r + (b.r - 0.5) * 0.22 + (c.r - 0.5) * 0.06 - 0.47);
    float ck = (1.0 - smoothstep(0.0008, 0.0035 + px * 0.5, crack)) * smoothstep(0.56, 0.66, a.a);
    // Painted markings, scuffed through in places.
    vec4 t = texture2D(uFloor, (p - uFloorRect.xy) / uFloorRect.zw);
    float keep = smoothstep(0.3, 0.43, c.r * 0.45 + b.r * 0.35 + a.r * 0.28 - scuff * 0.22);
    float paint = t.a * keep;
    s.color = mix(s.color, t.rgb * (0.82 + 0.25 * c.r), paint * 0.94);
    s.rough = mix(s.rough, 0.42 + (c.g - 0.5) * 0.2, paint);
    float dark = max(joint * 0.6, ck * 0.5);
    s.color *= 1.0 - dark;
    s.rough = mix(s.rough, 0.95, dark);
    float fadeN = 1.0 - smoothstep(0.004, 0.02, px);
    float e = 0.004;
    float h0 = floorHeight(p);
    s.grad = vec2(floorHeight(p + vec2(e, 0.0)) - h0, floorHeight(p + vec2(0.0, e)) - h0) / e * 0.55 * fadeN;
  } else if (id == ${Pat.Block}) {
    vec2 g = p / vec2(0.4, 0.2);
    float row = floor(g.y);
    g.x += mod(row, 2.0) * 0.5;
    vec2 f = fract(g) - 0.5;
    vec2 d = (0.5 - abs(f)) * vec2(0.4, 0.2);
    float edge = min(d.x, d.y);
    float fadeM = 1.0 - smoothstep(0.006, 0.03, px);
    float mortar = (1.0 - smoothstep(0.003, 0.0085 + px * 0.5, edge)) * mix(0.35, 1.0, fadeM);
    vec4 a = nz(p * 0.12);
    vec4 b = nz(p * 0.9);
    float tone = fract(sin(dot(vec2(floor(g.x), row), vec2(12.9898, 78.233))) * 43758.5453);
    s.color = base * (0.95 + 0.07 * tone) * (0.9 + 0.17 * a.r + 0.05 * b.g);
    // Decades of trolleys and leaks.
    float grime = smoothstep(0.55, 0.0, p.y) * (0.35 + 0.65 * a.r);
    float streak = smoothstep(0.55, 0.8, nz(vec2(p.x * 0.9, p.y * 0.035)).r) * 0.16;
    float chip = smoothstep(0.7, 0.725, b.r * 0.6 + a.a * 0.3 + grime * 0.12);
    s.color *= 1.0 - 0.42 * grime - streak;
    s.color = mix(s.color, vec3(0.5, 0.48, 0.44) * (0.8 + 0.3 * b.g), chip * 0.85);
    s.color *= 1.0 - 0.3 * mortar;
    s.rough = mix(s.rough + (b.r - 0.5) * 0.15, 0.93, max(chip, mortar * 0.6));
    vec2 dirE = d.x < d.y ? vec2(-sign(f.x), 0.0) : vec2(0.0, -sign(f.y));
    float slope = smoothstep(0.0105, 0.0035, edge) * smoothstep(0.0, 0.0025, edge);
    s.grad = dirE * slope * 0.85 * fadeM + (vec2(b.g, nz(p * 0.9 + 0.41).g) - 0.5) * 0.16 * fadeM;
  } else if (id == ${Pat.Corrugated}) {
    float per = 0.19;
    float x = fract(p.x / per);
    float up = smoothstep(0.08, 0.2, x) - smoothstep(0.55, 0.67, x);
    float dUp = (smoothstep(0.06, 0.12, x) - smoothstep(0.16, 0.22, x)) - (smoothstep(0.53, 0.59, x) - smoothstep(0.63, 0.69, x));
    vec4 a = nz(p * 0.13);
    vec4 b = nz(vec2(p.x * 0.7, p.y * 0.11));
    s.color *= (0.82 + 0.2 * up) * (0.85 + 0.25 * a.r) * (0.94 + 0.12 * b.r);
    s.rough += (a.r - 0.5) * 0.25;
    s.grad.x = dUp * 0.95 * (1.0 - smoothstep(0.02, 0.08, px));
  } else if (id == ${Pat.Tread}) {
    // Checker plate: alternating raised lozenges.
    vec2 g = p / 0.034;
    vec2 c = floor(g);
    vec2 f = fract(g) - 0.5;
    float flip = mod(c.x + c.y, 2.0) * 2.0 - 1.0;
    vec2 r = vec2(f.x + f.y * flip, f.y - f.x * flip) * 0.7071;
    float l = length(r / vec2(0.42, 0.13));
    float bump = 1.0 - smoothstep(0.55, 1.0, l);
    float fadeT = 1.0 - smoothstep(0.003, 0.014, px);
    vec4 a = nz(p * 0.5);
    s.color *= (0.85 + 0.25 * a.r) * (1.0 + 0.25 * bump * fadeT);
    s.rough = mix(s.rough + (a.r - 0.5) * 0.3, 0.3, bump * fadeT * 0.7);
    s.grad = -r / max(l, 0.05) * smoothstep(0.55, 0.8, l) * (1.0 - smoothstep(0.8, 1.05, l)) * 2.2 * fadeT;
  }
#endif
#ifndef ROOM
  if (vGore.w > 0.02) {
    // Been used on somebody. Worst at the end that does the work.
    vec3 q = vGore.xyz;
    float n = nz(q.xy * 1.9 + q.z).r * 0.5 + nz(q.zy * 3.1 + q.x * 1.7).r * 0.35 + nz(q.xz * 7.0 + q.y * 2.3).g * 0.3;
    float reach = vGore.w * (0.62 + 0.55 * smoothstep(-0.05, 0.5, q.y));
    float m = smoothstep(0.0, 0.035, reach * 0.95 - n + 0.1);
    s.color = mix(s.color, uGoo * mix(1.15, 0.6, smoothstep(0.0, 0.25, reach - n + 0.1)), m * 0.95);
    s.rough = mix(s.rough, 0.2, m);
    s.metal *= 1.0 - m;
    s.glow *= 1.0 - m;
  }
#endif
  s.rough = clamp(s.rough, 0.05, 1.0);
  return s;
}
`;

/**
 * One physically based material for the whole building and everything in it. Patterns
 * are computed in metres, so detail holds up with your nose against the wall.
 */
export function createSurfaceMaterial(o: SurfaceOptions): MeshStandardMaterial & { time: { value: number } } {
  const m = new MeshStandardMaterial({
    vertexColors: true,
    roughness: 1,
    metalness: 1,
    transparent: !!o.transparent,
  }) as MeshStandardMaterial & { time: { value: number } };
  m.time = { value: 0 };
  m.defines = { ...(m.defines ?? {}) };
  if (o.atlas) m.defines.HAS_ATLAS = '';
  if (o.room) m.defines.ROOM = '';
  m.onBeforeCompile = (shader) => {
    shader.uniforms.uNoise = { value: o.noise };
    shader.uniforms.uTime = m.time;
    shader.uniforms.uGoo = splatterColor;
    if (o.atlas) shader.uniforms.uAtlas = { value: o.atlas };
    if (o.room) {
      shader.uniforms.uFloor = { value: o.room.floorPaint };
      shader.uniforms.uFloorRect = { value: o.room.rect };
      shader.uniforms.uBoxMin = { value: o.room.probe.min };
      shader.uniforms.uBoxMax = { value: o.room.probe.max };
      shader.uniforms.uProbe = { value: o.room.probe.center };
    }
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\n${VERT}`)
      .replace(
        '#include <project_vertex>',
        /* glsl */ `#include <project_vertex>
        #ifdef USE_BATCHING_COLOR
          // Whatever the player is wielding is drawn in front, so it never pokes through a wall.
          float code = getBatchingColor(getIndirectIndex(gl_DrawID)).a;
          float near = step(1.5, code);
          if (near > 0.5) gl_Position.z = mix(gl_Position.z, -gl_Position.w, 0.9);
          vColor.a /= code;
          vGore = vec4(position, (code - 1.0 - near) / 0.4);
        #else
          vGore = vec4(0.0);
        #endif
        vMat = aMat;
        vMetre = uv;
        vec4 wp4 = vec4(transformed, 1.0);
        #ifdef USE_BATCHING
          wp4 = batchingMatrix * wp4;
        #endif
        #ifdef USE_INSTANCING
          wp4 = instanceMatrix * wp4;
        #endif
        vWorldP = (modelMatrix * wp4).xyz;`,
      );
    let f = shader.fragmentShader
      .replace('#include <common>', `#include <common>\n${FRAG}`)
      .replace(
        '#include <color_fragment>',
        /* glsl */ `#include <color_fragment>
        Surf sf = surfaceAt(diffuseColor.rgb);
        diffuseColor.rgb = sf.color;`,
      )
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = sf.rough;')
      .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = sf.metal;')
      .replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance += sf.glow;')
      .replace(
        '#include <normal_fragment_maps>',
        /* glsl */ `#include <normal_fragment_maps>
        if (dot(sf.grad, sf.grad) > 1e-8) {
          vec3 sx = dFdx(-vViewPosition);
          vec3 sy = dFdy(-vViewPosition);
          vec2 dh = vec2(dot(sf.grad, dFdx(vMetre)), dot(sf.grad, dFdy(vMetre)));
          vec3 r1 = cross(sy, normal);
          vec3 r2 = cross(normal, sx);
          float det = dot(sx, r1) * faceDirection;
          vec3 g = sign(det) * (dh.x * r1 + dh.y * r2);
          vec3 bumped = abs(det) * normal - g;
          float len = dot(bumped, bumped);
          if (len > 1e-24) normal = bumped * inversesqrt(len);
        }`,
      );
    if (o.room) {
      // Box-projected reflections: the room really lines up in the polished floor.
      f = f
        .replace(
          '#include <envmap_physical_pars_fragment>',
          /* glsl */ `
          uniform vec3 uBoxMin;
          uniform vec3 uBoxMax;
          uniform vec3 uProbe;
          vec3 boxProject(vec3 dir) {
            // Never divide by nothing: rays along a wall have a zero in them.
            vec3 inv = 1.0 / mix(vec3(-1.0), vec3(1.0), greaterThanEqual(dir, vec3(0.0))) / max(abs(dir), vec3(1e-4));
            vec3 t1 = (uBoxMax - vWorldP) * inv;
            vec3 t2 = (uBoxMin - vWorldP) * inv;
            vec3 tm = max(t1, t2);
            float t = min(min(tm.x, tm.y), tm.z);
            return vWorldP + dir * t - uProbe;
          }
          #include <envmap_physical_pars_fragment>`,
        );
    }
    shader.fragmentShader = f;
    if (o.room) {
      shader.fragmentShader = resolveEnv(shader.fragmentShader);
    }
  };
  const key = `surface:${o.atlas ? 1 : 0}${o.room ? 1 : 0}${o.transparent ? 1 : 0}`;
  m.customProgramCacheKey = () => key;
  return m;
}



/** Rewrites the reflection lookup to go through the box projection. */
function resolveEnv(src: string): string {
  const chunk = ShaderChunk.envmap_physical_pars_fragment;
  const patched = chunk.replace(
    /reflectVec = (\w+)\( reflectVec, viewMatrix \);/,
    'reflectVec = boxProject( $1( reflectVec, viewMatrix ) );',
  );
  if (patched === chunk) console.warn('Reflection chunk changed; box projection disabled.');
  return src.replace('#include <envmap_physical_pars_fragment>', patched);
}
