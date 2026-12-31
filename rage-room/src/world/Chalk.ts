import { CanvasTexture, Group, Mesh, MeshStandardMaterial, PlaneGeometry, type Scene, SRGBColorSpace } from 'three';

/** Lines and lettering painted on the floor for a challenge, and hosed off afterwards. */
export class Chalk {
  private readonly group = new Group();

  constructor(scene: Scene) {
    this.group.name = 'chalk';
    scene.add(this.group);
  }

  /** Covers a rectangle of floor. The canvas has x to the right and z downwards, `px` pixels to the metre. */
  draw(x0: number, z0: number, x1: number, z1: number, px: number, paint: (g: CanvasRenderingContext2D, w: number, h: number) => void): void {
    const c = document.createElement('canvas');
    const w = (c.width = Math.round((x1 - x0) * px));
    const h = (c.height = Math.round((z1 - z0) * px));
    const g = c.getContext('2d')!;
    paint(g, w, h);
    // Rub some of it away so it looks painted by somebody in a hurry.
    g.globalCompositeOperation = 'destination-out';
    for (let i = 0; i < (w * h) / 900; i++) {
      g.globalAlpha = 0.25 + Math.random() * 0.5;
      const r = 0.6 + Math.random() ** 3 * px * 0.022;
      g.beginPath();
      g.arc(Math.random() * w, Math.random() * h, r, 0, 7);
      g.fill();
    }
    const map = new CanvasTexture(c);
    map.colorSpace = SRGBColorSpace;
    map.anisotropy = 8;
    const m = new Mesh(
      new PlaneGeometry(x1 - x0, z1 - z0).rotateX(-Math.PI / 2),
      new MeshStandardMaterial({ map, transparent: true, roughness: 0.92, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }),
    );
    m.position.set((x0 + x1) / 2, 0.004, (z0 + z1) / 2);
    m.receiveShadow = true;
    m.renderOrder = 1;
    this.group.add(m);
  }

  clear(): void {
    for (const o of [...this.group.children]) {
      const m = o as Mesh<PlaneGeometry, MeshStandardMaterial>;
      this.group.remove(m);
      m.geometry.dispose();
      m.material.map?.dispose();
      m.material.dispose();
    }
  }
}
