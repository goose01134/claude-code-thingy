import { AdditiveBlending, BufferAttribute, BufferGeometry, type PerspectiveCamera, Points, ShaderMaterial, Vector3 } from 'three';

/** Direction the evening sun travels, matching the light in the room. */
const SUN = new Vector3(15, -10.7, 5).normalize();

const VERT = /* glsl */ `
attribute vec3 aSeed;
uniform float uTime;
uniform float uScale;
uniform vec3 uCam;
uniform vec3 uSun;
varying float vA;
const vec3 BOX = vec3(9.0, 5.6, 9.0);
float band(float v, float a, float b) { return smoothstep(a - 0.05, a + 0.2, v) * (1.0 - smoothstep(b - 0.2, b + 0.05, v)); }
void main() {
  // Each mote wanders on its own loop inside a box that follows the camera.
  vec3 drift = vec3(sin(uTime * 0.11 + aSeed.x * 40.0), sin(uTime * 0.07 + aSeed.y * 40.0) * 0.6 - uTime * 0.012, cos(uTime * 0.09 + aSeed.z * 40.0)) * 0.5;
  vec3 p = aSeed * BOX + drift;
  p = mod(p - uCam + BOX * 0.5, BOX) + uCam - BOX * 0.5;
  // Follow the light back to the west wall: is there a window in the way?
  float t = (p.x + 10.0) / uSun.x;
  float y = p.y - uSun.y * t;
  float z = p.z - uSun.z * t;
  float lit = band(y, 3.95, 5.45) * (band(z, -5.9, -3.7) + band(z, -2.9, -0.7) + band(z, 0.1, 2.3) + band(z, 3.1, 5.3));
  float inside = step(abs(p.x), 9.9) * step(abs(p.z), 7.4) * step(0.05, p.y) * step(p.y, 6.0);
  vec4 mv = viewMatrix * vec4(p, 1.0);
  float d = -mv.z;
  float size = (0.0035 + 0.0055 * fract(aSeed.x * 91.7)) * uScale / max(d, 0.2);
  float px = max(size, 1.6);
  vA = inside * (0.045 + 0.95 * lit) * min(1.0, (size * size) / (px * px) + 0.12) * smoothstep(0.25, 0.8, d) * (1.0 - smoothstep(3.6, 4.5, d));
  gl_PointSize = px * 1.7;
  gl_Position = projectionMatrix * mv;
}`;

const FRAG = /* glsl */ `
varying float vA;
void main() {
  float r = length(gl_PointCoord - 0.5) * 2.0;
  float a = vA * exp(-r * r * 3.2);
  if (a < 0.003) discard;
  gl_FragColor = vec4(vec3(1.0, 0.86, 0.62) * a * 1.35, 1.0);
}`;

/** Dust hanging in the air. It only glows where sunlight from the high windows reaches it. */
export class Motes {
  readonly points: Points<BufferGeometry, ShaderMaterial>;

  constructor(count: number) {
    const g = new BufferGeometry();
    const seed = new Float32Array(count * 3);
    for (let i = 0; i < seed.length; i++) seed[i] = Math.random();
    g.setAttribute('position', new BufferAttribute(new Float32Array(count * 3), 3));
    g.setAttribute('aSeed', new BufferAttribute(seed, 3));
    this.points = new Points(
      g,
      new ShaderMaterial({
        vertexShader: VERT,
        fragmentShader: FRAG,
        transparent: true,
        depthWrite: false,
        blending: AdditiveBlending,
        uniforms: { uTime: { value: 0 }, uScale: { value: 1 }, uCam: { value: new Vector3() }, uSun: { value: SUN } },
      }),
    );
    this.points.frustumCulled = false;
    this.points.renderOrder = 21;
    this.points.name = 'motes';
  }

  render(time: number, camera: PerspectiveCamera, height: number): void {
    const u = this.points.material.uniforms;
    u.uTime!.value = time;
    u.uScale!.value = height / (2 * Math.tan((camera.fov * Math.PI) / 360));
    (u.uCam!.value as Vector3).copy(camera.position);
  }

  dispose(): void {
    this.points.removeFromParent();
    this.points.geometry.dispose();
    this.points.material.dispose();
  }
}
