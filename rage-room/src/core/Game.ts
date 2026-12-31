import { Matrix4, Quaternion, Vector3 } from 'three';
import type { Character } from '../character/Character.ts';
import { goreRules } from '../character/Injury.ts';
import type { Bark } from '../character/quips.ts';
import type { Mood } from '../audio/Voice.ts';
import { Gadgets } from '../player/Gadgets.ts';
import type { HandInput } from '../player/Hands.ts';
import { makeHit } from '../physics/PhysicsWorld.ts';
import { dressHall, PLAYER_START, STAFF } from '../world/Layout.ts';
import { propOf, type Prop } from '../world/Props.ts';
import type { Systems } from './Boot.ts';
import { approach, blendFrom, clamp, damp, lerp, rng, smooth } from './mathx.ts';

/**
 * menu     the title screen, over the live room
 * play     hands on
 * browse   the object menu is open; time goes on
 * paused   frozen, pause menu open
 * report   the session is over, the paperwork is up
 */
export type Phase = 'menu' | 'play' | 'browse' | 'paused' | 'report';

export interface Line {
  who: Character;
  text: string;
  bark: Bark;
  /** Seconds left. */
  left: number;
  age: number;
}

/** What a game mode can hook into. */
export interface Mode {
  readonly id: string;
  /** Eyes only: hands and feet are not available yet. */
  readonly hold?: boolean;
  /** Fixed step, after physics. */
  step?(dt: number): void;
  /** Once per rendered frame, in game time. */
  update?(dt: number, real: number): void;
  /** Reset key or button was used. Return true if the mode dealt with it. */
  reset?(): boolean;
  dispose?(): void;
}

const MAX_STEPS = 5;
const MAX_OBJECTS = 420;

/** Runs the loop and owns the big transitions. Everything else lives in its own system. */
export class Game {
  readonly s: Systems;
  readonly gadgets: Gadgets;
  phase: Phase = 'menu';
  mode: Mode | null = null;
  readonly lines: Line[] = [];
  time = 0;
  /** Milliseconds, smoothed, for the performance panel. */
  readonly perf = { frame: 16, sim: 0, draw: 0, steps: 0 };

  private last = 0;
  private acc = 0;
  private running = false;
  /** 1 = through the player's eyes, 0 = the title shot. */
  private eyes = 0;
  private shift = 0;
  private dirty = true;
  private curtain = 0;
  private phaseAt = 0;
  private behind: (() => void) | null = null;
  private readonly menuPos = new Vector3(1.5, 1.52, 3.05);
  private readonly menuLook = new Vector3(0.02, 1.22, 0.1);
  private menuTime = 0;

  /** Interface hooks. */
  onPhase: (p: Phase, was: Phase) => void = () => {};
  onFrame: (dt: number, real: number) => void = () => {};
  onReset: () => void = () => {};
  onNote: (text: string) => void = () => {};
  /** Fixed step, after physics. */
  onStep: (dt: number) => void = () => {};
  /** Attract mode and other things that only happen on the title screen. */
  onMenuStep: (dt: number) => void = () => {};

  constructor(s: Systems) {
    this.s = s;
    this.gadgets = new Gadgets(
      s.renderer.scene,
      { world: s.world, props: s.props, player: s.player, hands: s.hands, view: s.view, combat: s.combat, fx: s.fx, sound: s.sound, bus: s.bus, settings: s.settings },
      s.props.material,
    );
    s.input.onEscape = () => this.escape();
    s.input.onLockLost = () => {
      if (this.phase === 'play') this.setPhase('paused');
    };
    window.addEventListener('blur', () => {
      if (this.phase === 'play' && !document.hidden) return;
      if (this.phase === 'play' || this.phase === 'browse') this.setPhase('paused');
    });
    document.addEventListener('visibilitychange', () => {
      s.sound.suspend(document.hidden);
      if (document.hidden && (this.phase === 'play' || this.phase === 'browse')) this.setPhase('paused');
      this.last = 0;
    });
    window.addEventListener('resize', () => {
      s.renderer.resize(innerWidth, innerHeight);
      this.dirty = true;
    });
    let quality = s.settings.data.quality;
    s.settings.onChange((d) => {
      s.player.rig.shake = d.shake;
      s.player.rig.bob = d.headBob;
      s.view.bob = d.headBob;
      s.player.rig.baseFov = d.fov;
      s.clock.hitStopEnabled = d.hitStop;
      this.houseRules();
      s.renderer.setUserScale(d.resolution);
      const g = -12.5 * d.gravity * this.gravityScale;
      if (Math.abs(s.world.gravity.y - g) > 0.001) s.world.setGravity(g);
      if (d.quality !== quality) {
        quality = d.quality;
        s.governor.auto = quality === 'auto';
        if (quality !== 'auto') s.renderer.setPreset(quality);
        s.governor.reset();
        s.staff.detail = s.renderer.def.detail;
      }
      this.dirty = true;
    });
    this.houseRules();
    s.bus.on('death', (e) => {
      if (!this.mourned) this.onNote(`${e.who.name} has left the company for good. Reset them to undo it.`);
      this.mourned = true;
    });
    s.uses.scan(false);
  }

  private mourned = false;

  /** How bad it may get. */
  private houseRules(): void {
    const d = this.s.settings.data;
    goreRules.dry = d.splatter < 0.02;
    goreRules.level = goreRules.dry ? 'off' : d.gore;
  }

  /** Challenges can make the whole place lighter. */
  private gravityScale = 1;
  setGravityScale(k: number): void {
    this.gravityScale = k;
    this.s.world.setGravity(-12.5 * this.s.settings.data.gravity * k);
  }

  start(): void {
    if (this.running) return;
    this.running = true;
    const tick = (now: number): void => {
      if (!this.running) return;
      requestAnimationFrame(tick);
      const real = this.last ? (now - this.last) / 1000 : 1 / 60;
      this.last = now;
      if (real > 0) this.frame(Math.min(real, 0.1), real);
    };
    requestAnimationFrame(tick);
  }

  stop(): void {
    this.running = false;
  }

  // -------------------------------------------------------------------- phases

  setPhase(p: Phase): void {
    if (p === this.phase) return;
    const was = this.phase;
    if (this.phase === 'menu' && p === 'play') this.s.renderer.recheck();
    this.phase = p;
    this.phaseAt = performance.now();
    const { input, sound, clock } = this.s;
    input.clear();
    input.enabled = p === 'play';
    if (p === 'play') input.capture();
    else input.release();
    if (p === 'paused' || p === 'report' || p === 'menu') clock.slowmo = false;
    sound.setAmbience(p !== 'menu');
    this.dirty = true;
    this.onPhase(p, was);
  }

  private escape(): void {
    // Losing the pointer lock and the key press itself can both arrive for one Esc.
    if (performance.now() - this.phaseAt < 250) return;
    if (this.phase === 'play') this.setPhase('paused');
    else if (this.phase === 'browse') this.setPhase('play');
    else if (this.phase === 'paused') this.setPhase('play');
  }

  /** Fades out, runs `fn` in the dark, fades back in. */
  through(fn: () => void): void {
    this.behind = fn;
    this.curtain = 1;
  }

  // --------------------------------------------------------------------- reset

  /** Puts the room back exactly as the cleaners left it. */
  resetRoom(o: { props?: boolean; staff?: boolean; machines?: boolean } = {}): void {
    const { hands, props, machines, lamps, staff, fx, uses, bus, clock, world } = this.s;
    hands.release();
    this.gadgets.clear();
    machines.clear();
    props.clearAll();
    fx.clear();
    clock.reset();
    this.lines.length = 0;
    for (const l of lamps.list) l.repair();
    staff.clear();
    if (o.props !== false) dressHall(props);
    if (o.machines !== false) machines.reset();
    if (o.staff !== false) for (const p of STAFF) staff.spawn(p.who, p.at, p.yaw);
    uses.scan(this.phase !== 'menu');
    world.optimize();
    bus.emit('reset', { room: true });
    this.onReset();
  }

  /** Back on their feet: whoever the crosshair is on, or the nearest person in view. */
  resetPerson(): Character | null {
    const { hands, staff, player, fx, sound, bus } = this.s;
    const who = hands.hold?.who ?? hands.focus.who ?? staff.inSight(player.eyePos, player.forward) ?? staff.nearest(player.pos);
    if (!who) return null;
    if (hands.hold?.who === who) hands.release();
    staff.revive(who);
    fx.poof(_v.copy(who.doll.com), 0.8);
    sound.ui('ding');
    bus.emit('reset', { room: false });
    return who;
  }

  // ------------------------------------------------------------------ spawning

  /** Free spot in front of the player for something this big. */
  spot(radius: number, out: Vector3): Vector3 {
    const { player, world } = this.s;
    const want = clamp(1.3 + radius, 1.6, 3.4);
    let d = want;
    if (world.raycast(player.eyePos, player.forward, want + radius, 8, _hit)) d = Math.max(0.7, _hit.distance - radius - 0.05);
    out.copy(player.eyePos).addScaledVector(player.forward, d);
    out.y = clamp(out.y, 0.1 + radius, 5.6 - Math.min(radius, 1.4));
    out.x = clamp(out.x, -9.7 + radius, 9.7 - radius);
    out.z = clamp(out.z, -7.2 + radius, 7.2 - radius);
    // Let things pile up instead of appearing inside each other.
    for (let i = 0; i < 6; i++) {
      let hit = false;
      for (const b of world.movers) {
        const p = propOf(b);
        const r = p?.model.radius ?? 0.2;
        if (Math.abs(b.pos.x - out.x) < (r + radius) * 0.6 && Math.abs(b.pos.z - out.z) < (r + radius) * 0.6 && Math.abs(b.pos.y - out.y) < (r + radius) * 0.6) {
          hit = true;
          break;
        }
      }
      if (!hit) break;
      out.y = Math.min(5.4, out.y + radius * 0.7 + 0.08);
    }
    return out;
  }

  /** Whether anything more fits without the frame rate paying for it. */
  roomFor(): boolean {
    if (this.s.props.wholeCount < MAX_OBJECTS) return true;
    this.s.sound.ui('deny');
    this.onNote('The fire marshal says the room is full. Remove something first.');
    return false;
  }

  spawnProp(id: string, take = false): Prop | null {
    if (!this.roomFor()) return null;
    const { props, player, fx, sound, bus, hands } = this.s;
    const m = props.models.get(id)!;
    const at = this.spot(m.radius, _v).clone();
    // Face the player.
    _q.setFromAxisAngle(_up.set(0, 1, 0), player.yaw);
    const p = props.spawn(id, at, _q.clone());
    p.lastTouch = this.s.world.time;
    p.body.setVelocity(_w.set(0, -0.4, 0));
    fx.poof(at, Math.max(0.12, m.radius));
    sound.play('pop', { at, gain: 0.5, rate: 0.8 });
    bus.emit('spawn', { prop: p, who: null });
    if (take && !hands.hold && p.body.mass < 45) hands.pickUp(p);
    return p;
  }

  spawnPerson(id: string): Character | null {
    const { staff, player, fx, sound, bus, world } = this.s;
    const at = this.spot(0.5, _v);
    const floor = world.raycast(_w.copy(at).setY(at.y + 0.3), _down, 8, 9, _hit) ? _hit.point.y : 0;
    at.y = floor;
    const yaw = Math.atan2(player.pos.x - at.x, player.pos.z - at.z);
    const c = staff.spawn(id, at.clone(), yaw);
    if (!c) return null;
    fx.poof(c.doll.com, 0.8);
    sound.play('pop', { at, gain: 0.6, rate: 0.6 });
    bus.emit('spawn', { prop: null, who: c });
    return c;
  }

  // ---------------------------------------------------------------------- talk

  /** Called by the staff whenever anybody has something to say. */
  say(who: Character, text: string, bark: Bark): number {
    const mood: Mood = bark === 'hurtBad' || bark === 'thrown' ? 'pain' : bark === 'hurt' || bark === 'fall' || bark === 'scared' || bark === 'blast' ? 'shout' : 'plain';
    const seconds = this.s.sound.speak(who, text, mood);
    const i = this.lines.findIndex((l) => l.who === who);
    if (i >= 0) this.lines.splice(i, 1);
    this.lines.push({ who, text, bark, left: Math.max(1.3, seconds + 0.55), age: 0 });
    if (this.lines.length > 5) this.lines.shift();
    return seconds;
  }

  // --------------------------------------------------------------------- frame

  /** One simulation step at a fixed rate. */
  tick(dt: number): void {
    const { player, staff, hands, machines, world, combat, props, fx, input } = this.s;
    const live = this.phase === 'play' || this.phase === 'browse';
    // Nobody dies in a challenge or on the title screen: they are needed for the next take.
    goreRules.lethal = this.mode !== null && this.mode.id !== 'challenge';
    player.step(dt, this.phase === 'play' && !this.mode?.hold ? input : STILL);
    staff.eye.copy(live ? player.eyePos : this.s.renderer.camera.position);
    staff.armed = live && hands.armed;
    staff.step(dt);
    hands.step(dt);
    this.gadgets.step(dt);
    machines.step(dt);
    world.step();
    combat.contacts(dt);
    this.s.bleeding.step(dt);
    props.step(dt);
    fx.step(dt, world.gravity.y);
    if (live) this.mode?.step?.(dt);
    this.onStep(dt);
    if (this.phase === 'menu') this.onMenuStep(dt);
  }

  /** `real` is clamped for the simulation; `raw` is the true frame time. */
  frame(real: number, raw = real): void {
    const s = this.s;
    const { input, clock, player, hands, world, renderer, view } = s;
    const t0 = performance.now();
    const frozen = this.phase === 'paused' || this.phase === 'report';
    this.perf.frame += (raw * 1000 - this.perf.frame) * 0.06;
    input.pollGamepad();
    this.fadeStep(real);

    if (frozen && !this.dirty && this.curtain === 0) {
      this.onFrame(0, real);
      input.endFrame();
      return;
    }
    this.dirty = false;
    if (!frozen) s.governor.update(raw);

    const dt = frozen ? 0 : real * clock.update(real);
    this.time += dt;
    const playing = this.phase === 'play';

    if (playing) this.keys();
    // Aim first, so a click acts on what the crosshair is on right now. While an object
    // is being turned in the hands, the hands get the mouse instead.
    const turning = hands.rotating;
    if (playing && !turning) player.look(input, real);
    if (!frozen) {
      const h = this.mode?.hold ? MUTE : input;
      hands.update(dt, h);
      this.gadgets.update(dt, h);
    }
    if (playing && turning) player.look(input, real);

    // Physics at a steady 60 steps a second, whatever the screen does.
    this.acc += dt;
    let n = 0;
    while (this.acc >= world.dt && n < MAX_STEPS) {
      this.tick(world.dt);
      this.acc -= world.dt;
      n++;
    }
    if (this.acc > world.dt) this.acc = 0;
    const alpha = this.acc / world.dt;
    this.perf.steps = n;
    const t1 = performance.now();

    // Camera.
    player.render(alpha, dt);
    const cam = renderer.camera;
    const toEyes = this.phase === 'menu' ? 0 : 1;
    this.eyes = approach(this.eyes, toEyes, real / (toEyes ? 1.15 : 0.9));
    player.rig.apply(cam, player.eyePos, player.yaw, player.pitch);
    if (this.eyes < 1) this.titleShot(real);
    const e = smooth(this.eyes);
    renderer.setFov(lerp(74, player.rig.fovNow, e));
    this.offsetView(real);

    hands.setAlpha(alpha);
    view.root.visible = this.eyes >= 0.98;
    view.update(dt, cam, alpha);
    s.uses.update(dt);
    this.highlight();

    s.props.render(alpha, this.time);
    s.staff.render(alpha, dt, this.time);
    s.lamps.render(alpha, dt);
    s.machines.render(alpha, dt, this.time);
    this.gadgets.render(alpha, dt);
    s.room.update(this.time);
    s.fx.render(alpha, dt, alpha * world.dt, world.gravity.y);
    s.motes.render(this.time, cam, renderer.resolution[1]);
    s.outline.render(alpha, real, cam, renderer.resolution[1]);
    if (!frozen) this.mode?.update?.(dt, real);
    this.talk(dt);
    renderer.slow = damp(renderer.slow, clock.slowness, 10, real);
    s.sound.update(real, cam.position, _right.set(1, 0, 0).applyQuaternion(cam.quaternion), clock.slowness);
    this.onFrame(dt, real);

    const t2 = performance.now();
    renderer.render(real, this.time);
    const t3 = performance.now();
    this.perf.sim += (t1 - t0 - this.perf.sim) * 0.08;
    this.perf.draw += (t3 - t2 - this.perf.draw) * 0.08;
    input.endFrame();
  }

  private fadeStep(real: number): void {
    const r = this.s.renderer;
    if (this.curtain > 0) {
      this.curtain -= real / 0.16;
      r.fade = Math.max(0, this.curtain);
      if (this.curtain <= 0) {
        this.curtain = -1;
        this.behind?.();
        this.behind = null;
      }
    } else if (this.curtain < 0) {
      this.curtain = Math.min(0, this.curtain + real / 0.3);
      r.fade = 1 + this.curtain;
      if (this.curtain === 0) r.fade = 1;
    }
  }

  /** Keys that are not about hands or feet. */
  private keys(): void {
    const { input, clock, sound, hands } = this.s;
    if (input.pressed('slowmo')) {
      clock.slowmo = !clock.slowmo;
      sound.play(clock.slowmo ? 'whoosh' : 'swish', { gain: 0.4, rate: clock.slowmo ? 0.5 : 0.8 });
    }
    if (input.pressed('reset') && !this.mode?.reset?.()) this.resetPerson();
    if (input.pressed('resetRoom') && this.curtain === 0 && this.mode?.id !== 'challenge') this.through(() => this.resetRoom());
    if (input.pressed('spawnMenu') && this.mode?.id !== 'challenge') {
      this.setPhase('browse');
      return;
    }
    if (input.pressed('remove') && this.mode?.id !== 'creative') this.gadgets.sweep();
    for (let i = 0; i < this.gadgets.belt.length; i++) {
      if (input.pressedCode(`Digit${i + 1}`) && !this.gadgets.select(i)) sound.ui('deny');
    }
    // The wheel moves a held object; with free hands it goes through the belt.
    if (!hands.hold) {
      const w = input.takeWheel();
      if (w) {
        for (let k = 1; k < this.gadgets.belt.length; k++) if (this.gadgets.select(this.gadgets.index + Math.sign(w) * k)) break;
      }
    }
  }

  private talk(dt: number): void {
    for (let i = this.lines.length - 1; i >= 0; i--) {
      const l = this.lines[i]!;
      l.left -= dt;
      l.age += dt;
      if (l.left <= 0 || l.who.removed || l.who.dead) this.lines.splice(i, 1);
    }
  }

  /** The line around whatever can be used right now. */
  private highlight(): void {
    const { hands, outline } = this.s;
    const f = hands.focus;
    const free = this.phase === 'play' && !hands.hold && !hands.attack && hands.kickTime < 0;
    if (!free) return outline.set(null, 'take');
    if (f.kind === 'prop' && !hands.noGrab) outline.set({ prop: f.prop! }, f.prop!.def?.use && f.prop!.def.use !== 'spray' && f.prop!.def.use !== 'squeak' ? 'use' : hands.canLift(f.prop!) ? 'take' : 'drag');
    else if (f.kind === 'person') outline.set({ who: f.who! }, 'take');
    else if (f.kind === 'switch') outline.set({ mesh: f.button!.cap }, 'use');
    else outline.set(null, 'take');
  }

  // ----------------------------------------------------------------- title shot

  private titleShot(real: number): void {
    this.menuTime += real;
    const cam = this.s.renderer.camera;
    const t = this.menuTime;
    _v.copy(this.menuPos);
    _v.x += Math.sin(t * 0.13) * 0.28;
    _v.y += Math.sin(t * 0.17 + 1) * 0.08;
    _v.z += Math.cos(t * 0.11) * 0.18;
    _w.copy(this.menuLook);
    _w.x += Math.sin(t * 0.09 + 2) * 0.05;
    // Hand-held, barely.
    _m.lookAt(_v, _w, _up.set(Math.sin(t * 0.23) * 0.008, 1, 0));
    _q.setFromRotationMatrix(_m);
    blendFrom(cam.position, cam.quaternion, _v, _q, smooth(this.eyes));
    cam.updateMatrixWorld(true);
  }

  /** Slides the picture sideways so an open panel never covers the middle of it. */
  private offsetView(real: number): void {
    const r = this.s.renderer;
    const wide = innerWidth / innerHeight > 1.15;
    const want = !wide ? 0 : this.phase === 'menu' ? 0.19 : this.phase === 'browse' ? 0.25 : 0;
    const was = this.shift;
    this.shift = damp(this.shift, want, 7, real);
    if (Math.abs(this.shift - want) < 0.0005) this.shift = want;
    if (this.shift === was && !r.camera.view?.enabled) return;
    const w = innerWidth;
    const h = innerHeight;
    if (this.shift === 0) r.camera.clearViewOffset();
    else r.camera.setViewOffset(w, h, -this.shift * w, 0, w, h);
  }

  /** Jump straight past the camera move. */
  skipIntro(): void {
    this.eyes = this.phase === 'menu' ? 0 : 1;
  }

  /** Sends the player back to the door. */
  placePlayer(at: Vector3 = PLAYER_START, yaw = 0): void {
    this.s.player.place(at, yaw);
  }

  redraw(): void {
    this.dirty = true;
  }

  /** Random greeting from the nearest person, e.g. when a session begins. */
  greet(): void {
    const c = this.s.staff.nearest(this.s.player.pos);
    if (c && rng.chance(0.8)) c.say('greet');
  }
}

const STILL = {
  axis(out: { x: number; y: number }): void {
    out.x = out.y = 0;
  },
};

/** Hands that do nothing. */
const MUTE: HandInput = {
  pressed: () => false,
  down: () => false,
  mouseDown: () => false,
  mousePressed: () => false,
  mouseReleased: () => false,
  takeWheel: () => 0,
  takeLook: () => {},
};

const _hit = makeHit();
const _v = new Vector3();
const _w = new Vector3();
const _right = new Vector3();
const _up = new Vector3(0, 1, 0);
const _down = new Vector3(0, -1, 0);
const _q = new Quaternion();
const _m = new Matrix4();
