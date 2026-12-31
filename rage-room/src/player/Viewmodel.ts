import { Color, CylinderGeometry, BufferAttribute, Euler, Group, Mesh, type Object3D, type PerspectiveCamera, Quaternion, type Scene, Vector3 } from 'three';
import { clamp, clamp01, damp, lerp, quatFromBasis, smooth, smoothstep } from '../core/mathx.ts';
import type { WeaponSpec } from '../world/kit.ts';
import type { Prop } from '../world/Props.ts';
import { createBoot, createBootMaterial, createGloveMaterial, FORE, HAND, type HandPose, HandRig, UPPER } from './HandMesh.ts';
import { type Attack, type Hands, PALM } from './Hands.ts';
import type { Player } from './Player.ts';

type V3 = readonly [number, number, number];

/** A wielded object in camera space: where the grip is, which way the handle points, which side leads. */
interface Key {
  g: V3;
  h: V3;
  f: V3;
}

const READY: Key = { g: [0.29, -0.215, -0.5], h: [0.16, 0.85, -0.46], f: [-1, 0, 0] };
const READY_TWO: Key = { g: [0.25, -0.17, -0.48], h: [0.34, 0.8, -0.46], f: [-1, 0, 0] };
const SLASH: [Key, Key, Key] = [
  { g: [0.36, -0.1, -0.32], h: [0.66, 0.6, 0.36], f: [-0.45, 0, -0.85] },
  { g: [0.1, -0.2, -0.56], h: [-0.02, 0.17, -0.98], f: [-1, 0, 0] },
  { g: [-0.27, -0.3, -0.44], h: [-0.9, -0.14, -0.3], f: [-0.3, 0, 1] },
];
const BACKHAND: [Key, Key, Key] = [
  { g: [-0.2, -0.12, -0.36], h: [-0.8, 0.5, 0.1], f: [-0.35, 0, 0.9] },
  { g: [0.04, -0.19, -0.56], h: [0.02, 0.15, -0.98], f: [-1, 0, 0] },
  { g: [0.4, -0.27, -0.42], h: [0.92, -0.05, -0.28], f: [-0.2, 0, -1] },
];
const SMASH: [Key, Key, Key] = [
  { g: [0.25, 0.13, -0.33], h: [-0.1, 0.74, 0.6], f: [0, 0.6, -0.74] },
  { g: [0.05, -0.15, -0.58], h: [0, 0.03, -1], f: [0, -1, 0] },
  { g: [0.03, -0.42, -0.48], h: [0, -0.74, -0.66], f: [0, -0.66, 0.74] },
];
const TOSS: Key = { g: [0.34, 0.02, -0.26], h: [0.28, 0.7, 0.62], f: [-1, 0, 0] };

class Arm {
  readonly rig: HandRig;
  readonly p = new Vector3(0.3, -0.6, -0.3);
  readonly q = new Quaternion();
  readonly left: boolean;
  constructor(rig: HandRig, left: boolean) {
    this.rig = rig;
    this.left = left;
  }
  to(p: Vector3, q: Quaternion, pose: HandPose, rate: number, dt: number): void {
    const k = 1 - Math.exp(-rate * dt);
    this.p.lerp(p, k);
    this.q.slerp(q, k);
    this.rig.aim(pose);
  }
}

/**
 * The gloves (and one boot) as the player sees them. Poses are authored in camera
 * space and always end up on something real: the handle of the bat, the sides of the
 * box, the collar of Gary.
 */
export class Viewmodel {
  readonly root = new Group();
  private readonly right: Arm;
  private readonly left: Arm;
  private readonly boot = new Group();
  private readonly hands: Hands;
  private readonly player: Player;
  private readonly glove = createGloveMaterial();
  private near = 0.9;
  private readonly sway = { x: 0, y: 0, vx: 0, vy: 0 };
  private lastYaw = 0;
  private lastPitch = 0;
  private lift = 0;
  private time = 0;
  private readonly wg = new Vector3(0.3, -0.7, -0.3);
  private readonly wq = new Quaternion();
  private wielding: Prop | null = null;
  /** Small thing pinched in the right hand while a gadget is out. */
  private item: Object3D | null = null;
  /** Pushed by the force glove. */
  thrust = 0;
  bob = 1;

  constructor(scene: Scene, hands: Hands, player: Player, liquid: Color, voxel = 0.0022) {
    this.hands = hands;
    this.player = player;
    this.glove.uniforms.bloodColor.value = liquid;
    this.right = new Arm(new HandRig(this.glove.material, false, voxel), false);
    this.left = new Arm(new HandRig(this.glove.material, true, voxel), true);
    this.left.p.x = -0.3;
    this.root.add(this.right.rig.group, this.left.rig.group, this.boot);
    const bootMat = createBootMaterial({ value: 0.9 });
    this.boot.add(createBoot(bootMat));
    const leg = new CylinderGeometry(0.115, 0.064, 0.95, 22, 14, true);
    leg.translate(0, 0.72, 0.02);
    const pos = leg.attributes.position!;
    const col = new Float32Array(pos.count * 3);
    const cloth = new Color('#2f6f66').multiplyScalar(0.8);
    for (let i = 0; i < pos.count; i++) {
      const y = pos.getY(i);
      const a = Math.atan2(pos.getZ(i), pos.getX(i));
      const w = 1 + 0.035 * Math.sin(y * 48 + Math.sin(a * 2) * 1.4);
      pos.setXYZ(i, pos.getX(i) * w, y, pos.getZ(i) * w);
      col.set([cloth.r, cloth.g, cloth.b], i * 3);
    }
    leg.setAttribute('color', new BufferAttribute(col, 3));
    leg.computeVertexNormals();
    const trouser = new Mesh(leg, bootMat);
    trouser.frustumCulled = false;
    trouser.receiveShadow = true;
    this.boot.add(trouser);
    this.boot.scale.setScalar(1.12);
    this.boot.visible = false;
    this.root.name = 'viewmodel';
    scene.add(this.root);
  }

  setItem(o: Object3D | null): void {
    if (this.item) this.right.rig.group.remove(this.item);
    this.item = o;
    if (o) this.right.rig.group.add(o);
  }

  /** World position of the right palm, for things that come out of it. */
  palm(out: Vector3): Vector3 {
    return out.set(0, -0.03, -0.08).applyQuaternion(this.right.q).add(this.right.p).applyQuaternion(this.root.quaternion).add(this.root.position);
  }

  update(dt: number, camera: PerspectiveCamera, alpha: number): void {
    this.time += dt;
    const p = this.player;
    const hold = this.hands.hold;
    const a = this.hands.attack;

    // ---- Frame: camera plus lag from looking around, steps and vertical motion.
    const s = this.sway;
    const inv = 1 / Math.max(dt, 0.001);
    s.vx = damp(s.vx, clamp((p.yaw - this.lastYaw) * inv, -9, 9), 16, dt);
    s.vy = damp(s.vy, clamp((p.pitch - this.lastPitch) * inv, -7, 7), 16, dt);
    this.lastYaw = p.yaw;
    this.lastPitch = p.pitch;
    s.x = damp(s.x, s.vx * 0.009, 12, dt);
    s.y = damp(s.y, s.vy * -0.007, 12, dt);
    this.lift = damp(this.lift, p.grounded ? 0 : clamp(-p.vel.y, -4, 6) * 0.007, 9, dt);
    const b = p.bobLevel * this.bob;
    const phase = p.bobPhase;
    _p.set(s.x + Math.cos(phase) * 0.011 * b, s.y + this.lift - Math.abs(Math.sin(phase)) * 0.018 * b + Math.sin(this.time * 1.7) * 0.0025 - (p.crouched ? 0.012 : 0), 0);
    this.root.position.copy(_p).applyQuaternion(camera.quaternion).add(camera.position);
    this.root.quaternion.copy(camera.quaternion).multiply(_q.setFromEuler(_e.set(s.y * 0.9, s.x * 1.2, s.x * -1.4 + Math.cos(phase) * 0.012 * b)));

    // ---- What the hands are doing.
    const touching = hold !== null && hold.mode !== 'wield';
    this.near = damp(this.near, touching ? 0 : 0.9, touching ? 30 : 8, dt);
    this.glove.uniforms.near.value = this.near;
    this.glove.uniforms.blood.value = this.hands.gore;

    if (hold?.mode === 'wield') this.wield(hold.prop!, hold.weapon!, a, dt);
    else {
      this.wielding = null;
      if (hold?.mode === 'carry') this.carry(hold.prop!, dt, alpha);
      else if (hold?.mode === 'drag') this.drag(dt, alpha);
      else if (a?.kind === 'throw') this.follow(a, dt);
      else if (a?.kind === 'punch') this.punch(a, dt);
      else if (this.hands.gadget) this.gadget(dt);
      else this.idle(dt);
    }
    if (this.hands.pokeTime < 0.42) this.poke(dt, camera);
    this.kick(dt);
    if (this.item) this.item.visible = !hold && this.hands.gadget !== null;

    for (const arm of [this.right, this.left]) {
      arm.rig.group.position.copy(arm.p);
      arm.rig.group.quaternion.copy(arm.q);
      arm.rig.update(dt, 22);
      this.reach(arm);
    }
    this.thrust = damp(this.thrust, 0, 9, dt);
    this.root.updateMatrixWorld(true);
  }

  /** Shoulder to wrist with the elbow hanging down and out. Long reaches stretch, out of sight. */
  private reach(arm: Arm): void {
    const m = arm.left ? -1 : 1;
    const shoulder = _a.set(m * 0.2, -0.31, 0.12);
    _d.copy(arm.p).sub(shoulder);
    const dist = Math.max(0.05, _d.length());
    _d.divideScalar(dist);
    const k = Math.max(1, dist / ((FORE + UPPER) * 0.985));
    const u = UPPER * k;
    const f = FORE * k;
    const along = clamp((dist * dist + u * u - f * f) / (2 * dist), -u, u);
    const pole = _u.set(m * 0.6, -1, 0.1);
    pole.addScaledVector(_d, -pole.dot(_d)).normalize();
    const elbow = _b.copy(shoulder).addScaledVector(_d, along).addScaledVector(pole, Math.sqrt(Math.max(0, u * u - along * along)));
    arm.rig.reach(elbow, shoulder);
  }

  // --------------------------------------------------------------------- poses

  private idle(dt: number): void {
    const h = this.hands;
    const run = this.player.sprinting ? this.player.bobLevel : 0;
    const swing = Math.cos(this.player.bobPhase) * run;
    const guard = 1 - smoothstep(1.4, 2.4, h.calm);
    const reach = h.focus.kind === 'prop' || h.focus.kind === 'person' || h.focus.kind === 'switch';
    const rate = guard > 0.5 ? 16 : 9;
    for (const arm of [this.right, this.left]) {
      const m = arm.left ? -1 : 1;
      const out = !arm.left && reach && guard < 0.3;
      _p.set(m * lerp(0.27, 0.2, guard), lerp(-0.315, -0.225, guard), lerp(-0.46, -0.43, guard));
      if (out) _p.set(0.235, -0.255, -0.53);
      _p.z += swing * m * 0.09;
      _p.y += -Math.abs(swing) * 0.02 + (run > 0 ? 0.03 * run : 0);
      _d.set(-m * lerp(0.18, 0.2, guard), lerp(0.2, 0.5, guard), -1);
      _u.set(m * lerp(0.45, 0.75, guard), 1, lerp(0.15, 0.5, guard));
      arm.to(_p, aim(_q, _d, _u), guard > 0.5 || run > 0.5 ? HAND.fist : out ? HAND.cup : HAND.relaxed, rate, dt);
    }
  }

  private punch(a: Attack, dt: number): void {
    const right = a.side === 1;
    const arm = right ? this.right : this.left;
    const other = right ? this.left : this.right;
    const m = right ? 1 : -1;
    const c = a.charge;
    // The other fist guards.
    _p.set(-m * 0.19, -0.2, -0.38);
    other.to(_p, aim(_q, _d.set(m * 0.22, 0.55, -0.85), _u.set(-m * 0.7, 0.7, 0.4)), HAND.fist, 16, dt);
    const back = _a.set(m * (0.25 + 0.05 * c), -0.2 + 0.05 * c, -0.3 + 0.11 * c);
    if (c > 0.05) back.add(_b.set(Math.sin(this.time * 47), Math.cos(this.time * 41), 0).multiplyScalar(0.0024 * c));
    const hit = _b.set(m * 0.045, -0.075, -0.8 - 0.05 * c);
    let rate = 20;
    if (a.phase === 'draw') _p.copy(back);
    else if (a.phase === 'strike') {
      _p.lerpVectors(back, hit, 1 - (1 - clamp01(a.t / a.strike)) ** 2.4);
      rate = 90;
    } else {
      _p.copy(hit).lerp(_c.set(m * 0.2, -0.22, -0.43), smooth(a.t / a.rest));
      rate = 34;
    }
    // Point the knuckles from the elbow through the fist.
    _d.copy(_p).sub(_c.set(m * 0.3, -0.42, 0.05)).normalize();
    const roll = a.phase === 'strike' || a.phase === 'rest' ? 0.12 : 0.7;
    arm.to(_p, aim(_q, _d, _u.set(m * roll, 1, 0)), HAND.fist, rate, dt);
  }

  /** Arms follow through after something leaves them. */
  private follow(a: Attack, dt: number): void {
    const t = a.phase === 'strike' ? a.t / a.strike : 1;
    const back = a.phase === 'rest' ? smooth(a.t / a.rest) : 0;
    for (const arm of [this.right, this.left]) {
      const m = arm.left ? -1 : 1;
      _p.set(m * 0.15, -0.12, -0.72).lerp(_b.set(m * 0.26, -0.3, -0.45), arm.left ? Math.max(back, 0.45) : back);
      arm.to(_p, aim(_q, _d.set(-m * 0.1, 0.25, -1), _u.set(m * 0.35, 1, 0.2)), t < 1 || back < 0.5 ? HAND.open : HAND.relaxed, arm.left ? 18 : 46, dt);
    }
  }

  private gadget(dt: number): void {
    const id = this.hands.gadget!.id;
    if (id === 'glove') {
      const k = this.thrust;
      _p.set(lerp(0.235, 0.12, k), lerp(-0.215, -0.13, k), lerp(-0.5, -0.76, k));
      this.right.to(_p, aim(_q, _d.set(-0.12, 0.86, -0.42 + 0.3 * k), _u.set(0.12, 0.38, 0.92)), HAND.open, 26, dt);
    } else {
      _p.set(lerp(0.225, 0.13, this.thrust), -0.235 + this.thrust * 0.06, lerp(-0.5, -0.74, this.thrust));
      this.right.to(_p, aim(_q, _d.set(-0.16, 0.3, -1), _u.set(0.4, 1, 0.25)), HAND.pinch, 22, dt);
    }
    _p.set(-0.27, -0.33, -0.45);
    this.left.to(_p, aim(_q, _d.set(0.18, 0.2, -1), _u.set(-0.45, 1, 0.15)), HAND.relaxed, 10, dt);
  }

  private poke(dt: number, camera: PerspectiveCamera): void {
    const t = this.hands.pokeTime;
    toView(_a.copy(this.hands.pokeAt), camera);
    const d = _a.length();
    _a.multiplyScalar(Math.min(1, 0.82 / d));
    const k = smoothstep(0, 0.1, t) * (1 - smoothstep(0.2, 0.42, t));
    _d.copy(_a).sub(_b.set(0.3, -0.45, 0));
    aim(_q, _d, _u.set(0.25, 1, 0));
    // The fingertip, not the wrist, goes to the button.
    _p.set(-0.03, 0, -0.185).applyQuaternion(_q).negate().add(_a);
    _p.lerp(_c.set(0.24, -0.28, -0.46), 1 - k);
    this.right.to(_p, _q, HAND.point, 45, dt);
  }

  private kick(dt: number): void {
    const t = this.hands.kickTime;
    this.boot.visible = t >= 0;
    if (t < 0) return;
    void dt;
    const out = smoothstep(0.02, 0.14, t) * (1 - smoothstep(0.23, 0.45, t));
    _p.set(lerp(0.17, 0.045, out), lerp(-0.98, -0.31, out), lerp(-0.25, -0.98, out));
    // The shin runs back to the hip; toes point up.
    _b.set(0.13, -1.15, 0.35).sub(_p).normalize();
    _c.set(0.08, 1, lerp(-0.6, 0.12, out));
    _c.addScaledVector(_b, -_c.dot(_b)).normalize();
    const z = _c.negate();
    const x = _d.crossVectors(_b, z).normalize();
    quatFromBasis(this.boot.quaternion, x, _b, z);
    this.boot.position.copy(_p);
  }

  // ------------------------------------------------------------------- holding

  private wield(prop: Prop, w: WeaponSpec, a: Attack | null, dt: number): void {
    const ready = w.two ? READY_TWO : READY;
    let rate = 15;
    let key: Key | null = ready;
    if (a?.kind === 'throw' && a.phase === 'draw') key = TOSS;
    else if (a?.kind === 'swing') {
      const set = a.smash ? SMASH : a.side === 1 ? SLASH : BACKHAND;
      if (a.phase === 'draw') {
        key = set[0];
        rate = 13 / Math.max(0.25, w.time);
      } else if (a.phase === 'strike' || (a.phase === 'rest' && a.t < a.rest * 0.3)) {
        const u = a.phase === 'strike' ? a.t / a.strike : 1;
        const hit = 0.55;
        // Whips through the target, unless the target was a wall.
        const v = a.blocked && u > hit ? lerp(1, 0.55, smooth((u - hit) / (1 - hit))) : u < hit ? (u / hit) ** 1.5 : 1 + smooth((u - hit) / (1 - hit));
        if (v <= 1) mix(set[0], set[1], v, w);
        else mix(set[1], set[2], v - 1, w);
        key = null;
        rate = 70;
      } else rate = 6 + 5 / Math.max(0.25, w.time);
    }
    if (key) mix(key, key, 0, w);
    if (this.wielding !== prop) {
      // Fresh in the hand: start from the pose, the pick-up blend hides the rest.
      this.wielding = prop;
      this.wg.copy(_g);
      this.wq.copy(_wq);
    }
    if (a?.phase === 'draw' && a.charge > 0.1) _g.add(_a.set(Math.sin(this.time * 43), Math.cos(this.time * 39), 0).multiplyScalar(0.003 * a.charge));
    const k = 1 - Math.exp(-rate * dt);
    this.wg.lerp(_g, k);
    this.wq.slerp(_wq, k);

    // World transform of the object itself.
    const h = this.hands;
    h.wieldQuat.copy(this.root.quaternion).multiply(this.wq);
    _a.set(...w.grip).sub(prop.model.com).applyQuaternion(h.wieldQuat);
    h.wieldPos.copy(this.wg).applyQuaternion(this.root.quaternion).add(this.root.position).sub(_a);

    const join = smooth((h.hold?.age ?? 1) / 0.2);
    const handle = _u.set(0, 1, 0).applyQuaternion(this.wq);
    this.gripAt(this.right, this.wg, handle, join, dt);
    if (w.two) {
      _b.copy(this.wg).addScaledVector(handle, -0.098);
      this.gripAt(this.left, _b, handle, join, dt);
    } else {
      _p.set(-0.25, -0.31, -0.44);
      const drawn = a?.kind === 'swing' && a.phase !== 'rest';
      if (drawn) _p.set(-0.2, -0.24, -0.42);
      this.left.to(_p, aim(_q, _d.set(0.2, 0.3, -1), _c.set(-0.5, 1, 0.2)), drawn ? HAND.fist : HAND.relaxed, 12, dt);
    }
  }

  /** Wraps a hand around a bar through `at` running along `handle`, thumb towards the business end. */
  private gripAt(arm: Arm, at: Vector3, handle: Vector3, join: number, dt: number): void {
    const m = arm.left ? -1 : 1;
    const z = _d.set(m * 0.3, -0.5, 0.12).sub(at);
    z.addScaledVector(handle, -z.dot(handle)).normalize();
    const x = _c.copy(handle).multiplyScalar(-m);
    const y = _a.crossVectors(z, x);
    quatFromBasis(_q, x, y, z);
    _p.set(0, -0.032, -0.078).applyQuaternion(_q).negate().add(at);
    arm.to(_p, _q, HAND.grip, join < 1 ? 30 : 400, dt);
  }

  /** Palms on the sides of whatever is being carried. */
  private carry(prop: Prop, dt: number, alpha: number): void {
    prop.body.sample(alpha, _wp, _wq);
    prop.adjust?.(_wp, _wq);
    // Into the viewmodel's frame.
    _inv.copy(this.root.quaternion).invert();
    _wp.sub(this.root.position).applyQuaternion(_inv);
    _wq.premultiply(_inv);
    const { min, max } = prop.model;
    _a.copy(max).add(min).multiplyScalar(0.5).applyQuaternion(_wq).add(_wp);
    const h = _b.copy(max).sub(min).multiplyScalar(0.5);
    const size = Math.max(h.x, h.y, h.z);
    const join = smooth((this.hands.hold?.age ?? 1) / 0.2);
    const rate = join < 1 ? 24 : 300;
    // Which box axis runs across the view, which up, and which towards the player.
    axis(_x, _wq, 'x', h);
    axis(_y, _wq, 'y', h);
    axis(_z, _wq, 'z', h);

    if (size < PALM) {
      // One hand cups it from the right and below.
      _p.copy(_a).addScaledVector(_x.v, _x.h + 0.02).addScaledVector(_y.v, -_y.h * 0.3);
      const n = _c.copy(_x.v).addScaledVector(_y.v, -0.5).normalize();
      aim(_q, _d.set(-0.25, 0.42, -0.9), n);
      _p.add(_u.set(0, 0.018, 0.088).applyQuaternion(_q));
      this.right.to(_p, _q, HAND.cup, rate, dt);
      _p.set(-0.27, -0.33, -0.45);
      this.left.to(_p, aim(_q, _d.set(0.18, 0.2, -1), _u.set(-0.45, 1, 0.15)), HAND.relaxed, 10, dt);
      return;
    }
    const wide = _x.h > 0.36;
    for (const arm of [this.right, this.left]) {
      const m = arm.left ? -1 : 1;
      if (wide) {
        // Too broad for the arms: flat hands on the near face, low.
        _p.copy(_a).addScaledVector(_z.v, _z.h + 0.028).addScaledVector(_x.v, m * Math.min(0.24, _x.h * 0.6)).addScaledVector(_y.v, -Math.min(_y.h * 0.45, 0.14));
        aim(_q, _d.set(-m * 0.25, 1, 0), _z.v);
        _p.add(_u.set(0, 0, 0.09).applyQuaternion(_q));
        arm.to(_p, _q, HAND.open, rate, dt);
        continue;
      }
      // Palms on the sides at the near edge, thumbs over the front, high enough to be seen.
      _p.copy(_a)
        .addScaledVector(_x.v, m * (_x.h + 0.02))
        .addScaledVector(_z.v, _z.h - 0.015)
        .addScaledVector(_y.v, -Math.min(_y.h * 0.35, 0.12));
      const low = _p.z * 0.46 - _p.y;
      if (low > 0) _p.addScaledVector(_y.v, Math.min(low, _y.h * 1.2));
      _d.copy(_z.v).negate().addScaledVector(_y.v, 0.3);
      aim(_q, _d, _c.copy(_x.v).multiplyScalar(m).addScaledVector(_z.v, 0.12));
      _p.add(_u.set(0, 0, 0.075).applyQuaternion(_q));
      arm.to(_p, _q, HAND.claw, rate, dt);
    }
  }

  private drag(dt: number, alpha: number): void {
    const h = this.hands.hold!;
    h.body.sample(alpha, _wp, _wq);
    _a.copy(h.local).applyQuaternion(_wq).add(_wp);
    _inv.copy(this.root.quaternion).invert();
    _a.sub(this.root.position).applyQuaternion(_inv);
    const d = _a.length();
    const far = d > 1.12;
    if (far) _a.multiplyScalar(0.98 / d);
    const rate = h.age < 0.2 ? 26 : 90;
    const both = h.who !== null || h.body.mass > 12;
    for (const arm of [this.right, this.left]) {
      const m = arm.left ? -1 : 1;
      if (arm.left && !both) {
        _p.set(-0.27, -0.33, -0.45);
        arm.to(_p, aim(_q, _d.set(0.18, 0.2, -1), _u.set(-0.45, 1, 0.15)), HAND.relaxed, 10, dt);
        continue;
      }
      _b.copy(_a);
      if (both) _b.x += m * 0.055;
      _d.copy(_b).sub(_c.set(m * 0.3, -0.5, 0.1)).normalize();
      aim(_q, _d, _u.set(m * 0.5, 1, 0.1));
      _p.set(0, -0.032, -0.078).applyQuaternion(_q).negate().add(_b);
      arm.to(_p, _q, far ? HAND.claw : HAND.grip, rate, dt);
    }
  }
}

// ------------------------------------------------------------------------- maths

/** Orientation with the fingers along `dir` and the back of the hand towards `up`. */
function aim(out: Quaternion, dir: Vector3, up: Vector3): Quaternion {
  const z = _m1.copy(dir).negate().normalize();
  const x = _m2.crossVectors(up, z).normalize();
  const y = _m3.crossVectors(z, x);
  return quatFromBasis(out, x, y, z);
}

function toView(p: Vector3, camera: PerspectiveCamera): Vector3 {
  return p.sub(camera.position).applyQuaternion(_inv.copy(camera.quaternion).invert());
}

/** Blends two weapon keys into `_g` and `_wq`. */
function mix(a: Key, b: Key, t: number, w: WeaponSpec): void {
  _g.set(...a.g).lerp(_m1.set(...b.g), t);
  orient(_wq, a, w);
  if (t > 0) _wq.slerp(orient(_q, b, w), t);
}

function orient(out: Quaternion, k: Key, w: WeaponSpec): Quaternion {
  const y = _m1.set(...k.h).normalize();
  const lead = _m2.set(...k.f);
  lead.addScaledVector(y, -lead.dot(y)).normalize();
  if (w.face === 'z') return quatFromBasis(out, _m3.crossVectors(y, lead), y, lead);
  return quatFromBasis(out, lead, y, _m3.crossVectors(lead, y));
}

interface Side {
  v: Vector3;
  h: number;
}
const side = (): Side => ({ v: new Vector3(), h: 0 });

/** The box axis closest to a camera axis, pointing the same way, with its half-length. */
function axis(out: Side, q: Quaternion, which: 'x' | 'y' | 'z', h: Vector3): void {
  let best = -1;
  for (let i = 0; i < 3; i++) {
    _m1.set(i === 0 ? 1 : 0, i === 1 ? 1 : 0, i === 2 ? 1 : 0).applyQuaternion(q);
    const d = _m1[which];
    if (Math.abs(d) <= best) continue;
    best = Math.abs(d);
    out.v.copy(_m1).multiplyScalar(d < 0 ? -1 : 1);
    out.h = h.getComponent(i);
  }
}

const _x = side();
const _y = side();
const _z = side();
const _m1 = new Vector3();
const _m2 = new Vector3();
const _m3 = new Vector3();
const _p = new Vector3();
const _d = new Vector3();
const _u = new Vector3();
const _a = new Vector3();
const _b = new Vector3();
const _c = new Vector3();
const _g = new Vector3();
const _wp = new Vector3();
const _q = new Quaternion();
const _wq = new Quaternion();
const _inv = new Quaternion();
const _e = new Euler();
