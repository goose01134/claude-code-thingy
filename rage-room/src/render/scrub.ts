import { ShaderChunk } from 'three';

/**
 * Some graphics chips, phones above all, turn a rare degenerate pixel into "not a number".
 * One of those is invisible until bloom blurs it over the whole screen, which then goes black.
 *
 * The bits are tested directly because fast-maths compilers are free to assume that
 * isnan() is never true.
 */
const SCRUB = /* glsl */ `
vec3 scrub(vec3 c) {
  uvec3 e = floatBitsToUint(c) & uvec3(0x7f800000u);
  return vec3(
    e.x == 0x7f800000u ? 0.0 : clamp(c.x, 0.0, 512.0),
    e.y == 0x7f800000u ? 0.0 : clamp(c.y, 0.0, 512.0),
    e.z == 0x7f800000u ? 0.0 : clamp(c.z, 0.0, 512.0)
  );
}
`;

/**
 * Every lit surface goes through here, including while the room's reflections are baked.
 * The bloom and grading shaders include the same common chunk, so they can call it too.
 */
export function scrubMaterials(): void {
  if (ShaderChunk.common.includes('vec3 scrub(')) return;
  ShaderChunk.common += SCRUB;
  ShaderChunk.opaque_fragment += '\ngl_FragColor.rgb = scrub( gl_FragColor.rgb );';
}
