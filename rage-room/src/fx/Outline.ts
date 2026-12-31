import { BackSide, type BatchedMesh, BufferGeometry, Color, Mesh, type Object3D, type PerspectiveCamera, Quaternion, type Scene, ShaderMaterial, SkinnedMesh, Vector3 } from 'three';
import type { Character } from '../character/Character.ts';
import { damp } from '../core/mathx.ts';
import type { Prop } from '../world/Props.ts';

const VERT = /* glsl */ `
uniform float uPx;
uniform float uBack;
#include <common>
#include <skinning_pars_vertex>
void main() {
  #include <beginnormal_vertex>
  #include <skinbase_vertex>
  #include <skinnormal_vertex>
  #include <begin_vertex>
  #include <skinning_vertex>
  vec4 mv = modelViewMatrix * vec4(transformed, 1.0);
  vec3 n = normalize(normalMatrix * objectNormal);
  // Pushed out by a fixed number of pixels, however far away it is.
  mv.xyz += n * uPx * max(0.25, -mv.z);
  // Slid back along the line of sight: same place on screen, but creases and
  // spectacles stay in front of it, so only the silhouette is drawn.
  mv.xyz *= 1.0 + uBack / max(0.25, -mv.z);
  gl_Position = projectionMatrix * mv;
}`;

const FRAG = /* glsl */ `
uniform vec3 uColor;
void main() { gl_FragColor = vec4(uColor, 1.0); }`;

export type OutlineTone = 'take' | 'drag' | 'use' | 'mark';
const TONES: Record<OutlineTone, Color> = {
  take: new Color('#fff3d6').multiplyScalar(1.15),
  drag: new Color('#f0b13a').multiplyScalar(1.1),
  use: new Color('#ff6a4a').multiplyScalar(1.2),
  mark: new Color('#5fd0b8').multiplyScalar(1.1),
};

type Target = { prop: Prop } | { who: Character } | { mesh: Mesh } | null;

/**
 * Draws a crisp line around whatever the crosshair is on: the same geometry again,
 * inflated and seen from behind. Props share the vertex buffers of the batch they
 * live in, so fragments can be outlined too without keeping a copy of their mesh.
 */
export class Outline {
  private readonly material = new ShaderMaterial({
    vertexShader: VERT,
    fragmentShader: FRAG,
    side: BackSide,
    uniforms: { uPx: { value: 0 }, uBack: { value: 0 }, uColor: { value: new Color() } },
  });
  private readonly solid: Mesh;
  private readonly clear: Mesh;
  private readonly plain: Mesh;
  private readonly people = new Map<Character, SkinnedMesh>();
  private readonly scene: Scene;
  private readonly batches: { solid: BatchedMesh; clear: BatchedMesh };
  private target: Target = null;
  private key: unknown = null;
  private grow = 0;
  /** Line thickness in pixels at 1080p. */
  width = 3.2;

  constructor(scene: Scene, batches: { solid: BatchedMesh; clear: BatchedMesh }) {
    this.scene = scene;
    this.batches = batches;
    this.solid = this.view(batches.solid);
    this.clear = this.view(batches.clear);
    this.plain = new Mesh(new BufferGeometry(), this.material);
    for (const m of [this.solid, this.clear, this.plain]) {
      m.visible = false;
      m.frustumCulled = false;
      m.castShadow = m.receiveShadow = false;
      scene.add(m);
    }
  }

  /** A mesh that reads straight from a batch's buffers. */
  private view(b: BatchedMesh): Mesh {
    const g = new BufferGeometry();
    g.setAttribute('position', b.geometry.getAttribute('position'));
    g.setAttribute('normal', b.geometry.getAttribute('normal'));
    g.setIndex(b.geometry.index);
    return new Mesh(g, this.material);
  }

  set(target: Target, tone: OutlineTone): void {
    const key = target === null ? null : 'prop' in target ? target.prop : 'who' in target ? target.who : target.mesh;
    if (key !== this.key) {
      this.hide();
      this.key = key;
      this.target = target;
      this.grow = 0;
      if (target) this.show(target);
    }
    (this.material.uniforms.uColor!.value as Color).copy(TONES[tone]);
  }

  private show(t: NonNullable<Target>): void {
    if ('prop' in t) {
      const m = t.prop.model;
      if (m.solid >= 0) {
        const r = this.batches.solid.getGeometryRangeAt(m.solid)!;
        this.solid.geometry.setDrawRange(r.start, r.count);
        this.solid.visible = true;
      }
      if (m.clear >= 0) {
        const r = this.batches.clear.getGeometryRangeAt(m.clear)!;
        this.clear.geometry.setDrawRange(r.start, r.count);
        this.clear.visible = true;
      }
    } else if ('who' in t) {
      let s = this.people.get(t.who);
      if (!s) {
        for (const [c, mesh] of this.people) {
          if (!c.removed) continue;
          this.scene.remove(mesh);
          this.people.delete(c);
        }
        s = new SkinnedMesh(t.who.mesh.geometry, this.material);
        s.bind(t.who.mesh.skeleton, t.who.mesh.bindMatrix);
        s.matrixAutoUpdate = false;
        s.frustumCulled = false;
        this.scene.add(s);
        this.people.set(t.who, s);
      }
      s.visible = true;
    } else {
      this.plain.geometry = t.mesh.geometry;
      this.plain.visible = true;
    }
  }

  private hide(): void {
    this.solid.visible = this.clear.visible = this.plain.visible = false;
    for (const s of this.people.values()) s.visible = false;
  }

  render(alpha: number, dt: number, camera: PerspectiveCamera, height: number): void {
    const t = this.target;
    if (!t) return;
    if ('prop' in t ? t.prop.removed : 'who' in t ? t.who.removed : false) {
      this.set(null, 'take');
      return;
    }
    this.grow = damp(this.grow, 1, 20, dt);
    const px = this.width * Math.max(0.7, height / 1080);
    this.material.uniforms.uPx!.value = (px * this.grow * 2 * Math.tan((camera.fov * Math.PI) / 360)) / height;
    this.material.uniforms.uBack!.value = 'who' in t ? 0.09 : 0.012;
    if ('prop' in t) {
      t.prop.body.sample(alpha, _v, _q);
      place(this.solid, _v, _q);
      place(this.clear, _v, _q);
    } else if ('mesh' in t) {
      t.mesh.updateMatrixWorld();
      t.mesh.matrixWorld.decompose(_v, _q, _s);
      place(this.plain, _v, _q);
    }
  }
}

function place(o: Object3D, p: Vector3, q: Quaternion): void {
  o.position.copy(p);
  o.quaternion.copy(q);
}

const _v = new Vector3();
const _s = new Vector3();
const _q = new Quaternion();
