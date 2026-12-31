import { type Scene, Vector3 } from 'three';
import { rng, wrapAngle, yawOf } from '../core/mathx.ts';
import type { Bus } from '../core/Bus.ts';
import { makeHit, type PhysicsWorld } from '../physics/PhysicsWorld.ts';
import type { BrainEvent } from '../ragdoll/Brain.ts';
import type { RagdollTuning } from '../ragdoll/Ragdoll.ts';
import { Character } from './Character.ts';
import { type Look, lookById, LOOKS } from './looks.ts';
import type { Bark } from './quips.ts';

export interface StaffHooks {
  /** Shows and voices a line; returns its length in seconds. */
  say(c: Character, text: string, bark: Bark): number;
  step(c: Character, urgency: number, left: boolean): void;
}

/** Everyone currently on shift, and how they react to what happens around them. */
export class Staff {
  readonly list: Character[] = [];
  private readonly world: PhysicsWorld;
  private readonly scene: Scene;
  private readonly bus: Bus;
  private readonly tuning: RagdollTuning;
  private readonly hooks: StaffHooks;
  detail: number;
  max = 12;
  /** Player's eyes, followed by everyone's gaze. */
  readonly eye = new Vector3();
  armed = false;
  /** Seconds until anyone may comment on someone else's misfortune. */
  private gossip = 0;

  constructor(world: PhysicsWorld, scene: Scene, bus: Bus, tuning: RagdollTuning, detail: number, hooks: StaffHooks) {
    this.world = world;
    this.scene = scene;
    this.bus = bus;
    this.tuning = tuning;
    this.detail = detail;
    this.hooks = hooks;
    bus.on('hit', (e) => {
      if (e.severity > 0.22) this.witness(e.at, e.who, 0.1 + e.severity * 0.28);
    });
    bus.on('sever', (e) => {
      // Nobody takes this well.
      for (const c of this.list) {
        if (c === e.who || c.brain.state === 'out') continue;
        const d = c.head.pos.distanceTo(e.at);
        if (d > 9) continue;
        c.brain.frighten(1.2 - d * 0.08);
        c.brain.glance(e.at, 2.2);
        if (rng.chance(0.5)) c.say('scared');
      }
    });
    bus.on('boom', (e) => {
      for (const c of this.list) {
        const d = c.head.pos.distanceTo(e.at);
        if (d < 11) {
          c.brain.frighten(1.1 - d * 0.07);
          c.brain.glance(e.at, 1.6);
          if (rng.chance(0.5)) c.say('blast');
        }
      }
    });
    bus.on('break', (e) => {
      if (e.def.price < 40) return;
      for (const c of this.list) {
        const d = c.head.pos.distanceTo(e.at);
        if (d < 5) {
          c.brain.frighten(0.26);
          c.brain.glance(e.at, 1.4);
        }
      }
    });
  }

  spawn(look: Look | string, at: Vector3, yaw: number): Character | null {
    const l = typeof look === 'string' ? lookById(look) : look;
    if (!l) return null;
    while (this.list.length >= this.max) this.remove(this.list[0]!);
    const c = new Character(this.world, this.scene, l, at, yaw, this.tuning, this.detail, {
      onSay: (who, text, bark) => this.hooks.say(who, text, bark),
      onEvent: (who, e) => this.onEvent(who, e),
    });
    c.brain.lookAt = this.eye;
    c.brain.threat = this.eye;
    this.list.push(c);
    return c;
  }

  get looks(): readonly Look[] {
    return LOOKS;
  }

  remove(c: Character): void {
    const i = this.list.indexOf(c);
    if (i >= 0) this.list.splice(i, 1);
    c.destroy();
  }

  clear(): void {
    for (const c of [...this.list]) this.remove(c);
  }

  private onEvent(c: Character, e: BrainEvent): void {
    if (e.type === 'step') this.hooks.step(c, e.urgency, e.left);
    else if (e.type === 'state' && e.to === 'out') {
      this.bus.emit('knockout', { who: c, byPlayer: this.world.time - c.lastTouch < 6 });
    }
  }

  private witness(at: Vector3, victim: Character, amount: number): void {
    let spoke = this.gossip > 0;
    for (const c of this.list) {
      if (c === victim || c.brain.state === 'out') continue;
      const d = c.head.pos.distanceTo(at);
      if (d > 7) continue;
      c.brain.frighten(amount * (1 - d / 9));
      c.brain.glance(victim.head.pos, 1.3);
      if (!spoke && rng.chance(0.2)) {
        spoke = true;
        this.gossip = 6;
        c.say('witness');
      }
    }
  }

  /** Fixed step, before physics. */
  step(dt: number): void {
    this.gossip -= dt;
    for (const c of this.list) {
      c.brain.threatArmed = this.armed;
      for (let i = 0; i < c.tender.length; i++) c.tender[i] = Math.max(0, c.tender[i]! - dt);
      c.step(dt);
      // Say hello the first time the player walks up.
      if (!c.greeted && c.brain.state === 'stand' && c.injuries.wounds.length === 0 && c.head.pos.distanceTo(this.eye) < 3) {
        c.greeted = true;
        c.say('greet');
      }
    }
  }

  render(alpha: number, dt: number, time: number): void {
    for (const c of this.list) c.render(alpha, dt, time);
  }

  /** Whoever is closest to the middle of the view. */
  inSight(eye: Vector3, forward: Vector3, max = 30): Character | null {
    let best: Character | null = null;
    let score = 0.9;
    for (const c of this.list) {
      _v.copy(c.doll.com).sub(eye);
      const d = _v.length();
      if (d > max) continue;
      const s = _v.dot(forward) / Math.max(0.01, d);
      if (s > score) {
        score = s;
        best = c;
      }
    }
    return best;
  }

  nearest(at: Vector3, max = Infinity): Character | null {
    let best: Character | null = null;
    for (const c of this.list) {
      const d = c.doll.com.distanceTo(at);
      if (d < max) {
        max = d;
        best = c;
      }
    }
    return best;
  }

  /** Puts someone back on their feet: where they are if there is room, otherwise at their desk. */
  revive(c: Character): void {
    const p = c.doll.com;
    const far = Math.abs(p.x) > 9.2 || Math.abs(p.z) > 6.9 || p.y < 0.05;
    if (far) c.reset();
    else {
      const yaw = Math.atan2(this.eye.x - p.x, this.eye.z - p.z);
      c.reset(new Vector3(p.x, this.floorBelow(p), p.z), wrapAngle(yaw));
    }
    c.say('reset');
  }

  floorBelow(p: Vector3): number {
    return this.world.raycast(_v.set(p.x, p.y + 0.6, p.z), _down, 8, 9, _hit) ? _hit.point.y : 0;
  }

  headingOf(c: Character): number {
    return yawOf(c.doll.part(0).quat);
  }
}

const _v = new Vector3();
const _down = new Vector3(0, -1, 0);
const _hit = makeHit();
