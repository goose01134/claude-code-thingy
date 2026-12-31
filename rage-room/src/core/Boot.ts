import { Vector3 } from 'three';
import { Sound } from '../audio/Sound.ts';
import { prepareLook } from '../character/Character.ts';
import { lookById } from '../character/looks.ts';
import { Staff, type StaffHooks } from '../character/Staff.ts';
import { Bleeding } from '../fx/Bleeding.ts';
import { Effects } from '../fx/Effects.ts';
import { Motes } from '../fx/Motes.ts';
import { Outline } from '../fx/Outline.ts';
import { loadJolt } from '../physics/jolt.ts';
import { PhysicsWorld } from '../physics/PhysicsWorld.ts';
import { Combat } from '../player/Combat.ts';
import { type HandHooks, Hands } from '../player/Hands.ts';
import { Player } from '../player/Player.ts';
import { Viewmodel } from '../player/Viewmodel.ts';
import { Governor, guessPreset } from '../render/Governor.ts';
import { createNoiseTexture } from '../render/noiseTexture.ts';
import { GameRenderer, type Preset } from '../render/Renderer.ts';
import { Lamps } from '../world/Lamps.ts';
import { dressHall, PLAYER_START, STAFF } from '../world/Layout.ts';
import { Machines } from '../world/Machines.ts';
import { PropSystem } from '../world/Props.ts';
import { Room } from '../world/Room.ts';
import { loadFonts } from '../world/signage.ts';
import { Uses } from '../world/Uses.ts';
import { Bus } from './Bus.ts';
import { Clock } from './Clock.ts';
import { Input } from './Input.ts';
import type { Settings } from './Settings.ts';

/** Every system in the game, wired together. */
export interface Systems {
  settings: Settings;
  input: Input;
  bus: Bus;
  clock: Clock;
  renderer: GameRenderer;
  governor: Governor;
  world: PhysicsWorld;
  room: Room;
  props: PropSystem;
  lamps: Lamps;
  machines: Machines;
  uses: Uses;
  staff: Staff;
  player: Player;
  combat: Combat;
  bleeding: Bleeding;
  hands: Hands;
  view: Viewmodel;
  fx: Effects;
  outline: Outline;
  motes: Motes;
  sound: Sound;
}

/** Things the systems need from the interface. */
export interface BootHooks {
  say: StaffHooks['say'];
  note(text: string): void;
}

/** Lets the browser paint the progress bar between heavy steps. */
const breathe = (): Promise<void> =>
  new Promise((r) => {
    if (document.hidden) setTimeout(r, 0);
    else requestAnimationFrame(() => setTimeout(r, 0));
  });

export async function boot(canvas: HTMLCanvasElement, settings: Settings, hooks: BootHooks, progress: (f: number) => void): Promise<Systems> {
  const step = async (f: number): Promise<void> => {
    progress(f);
    await breathe();
  };
  await step(0.02);
  const sound = new Sound(settings);
  await Promise.all([loadJolt(), loadFonts()]);
  await step(0.1);

  const renderer = new GameRenderer(canvas);
  const input = new Input(canvas, settings);
  input.touch = matchMedia('(pointer: coarse)').matches && !matchMedia('(pointer: fine)').matches;
  const wanted = settings.data.quality;
  const preset: Preset = wanted === 'auto' ? guessPreset(renderer.gl.getContext(), input.touch) : wanted;
  renderer.setPreset(preset);
  const governor = new Governor(renderer);
  governor.auto = wanted === 'auto';
  const bus = new Bus();
  const clock = new Clock();
  const world = new PhysicsWorld();
  await step(0.15);

  const noise = createNoiseTexture();
  const room = new Room(world, noise);
  renderer.scene.add(room.group);
  await step(0.22);
  const props = new PropSystem(world, noise);
  renderer.scene.add(props.group);
  await step(0.32);

  const lamps = new Lamps(world, props.material);
  renderer.scene.add(lamps.group);
  renderer.setLights(room.sun, lamps.lights);
  const fx = new Effects(world, renderer.scene, renderer, settings);
  const player = new Player(world, settings, PLAYER_START, 0, {
    footstep: (s, v, left) => {
      sound.footstep(s, v, left);
      bleeding.tread(null, player.pos, player.yaw, left);
    },
    jump: () => sound.play('swish', { gain: 0.2, rate: 0.8 }),
    land: (s, v) => {
      sound.land(s, v);
      if (v > 5) fx.impact(s, player.pos, UP, Math.min(1, v / 14));
    },
  });
  const staff = new Staff(world, renderer.scene, bus, settings.data.tuning, renderer.def.detail, {
    say: hooks.say,
    step: (c, urgency, left) => {
      const feet = c.doll.part(0).pos;
      sound.staffStep(feet, urgency, feet.y > 3);
      _feet.set(feet.x, staff.floorBelow(feet), feet.z);
      bleeding.tread(c, _feet, c.brain.balance.heading + Math.PI, left);
    },
  });
  const bleeding = new Bleeding({
    world,
    fx,
    sound,
    bus,
    clock,
    people: staff.list,
    shake: (at, amount) => player.rig.addTrauma(amount * Math.max(0, 1 - player.eyePos.distanceTo(at) / 9)),
  });
  const combat = new Combat({ world, props, fx, sound, bus, clock, settings, player, people: staff.list });
  const machines = new Machines({ world, props, player, fx, sound, bus, noise });
  renderer.scene.add(machines.group);
  dressHall(props);
  machines.reset();
  const uses = new Uses({ world, props, fx, sound, bus, combat, player, note: hooks.note });
  const handHooks: HandHooks = {
    use: (p) => uses.use(p),
    spray: (p, dt) => uses.spray(p, dt),
    note: hooks.note,
  };
  const hands = new Hands({ world, props, player, combat, sound, bus, clock, settings, hooks: handHooks });
  world.optimize();
  await step(0.38);

  const fine = renderer.preset === 'low' ? 0.0032 : renderer.preset === 'medium' ? 0.0027 : 0.0022;
  const view = new Viewmodel(renderer.scene, hands, player, fx.liquidColor, fine);
  view.root.visible = false;
  const outline = new Outline(renderer.scene, props);
  const motes = new Motes(renderer.def.motes);
  renderer.scene.add(motes.points);
  await step(0.44);

  // Photograph the empty room for reflections before anybody walks into the picture.
  renderer.resize(innerWidth, innerHeight);
  props.render(1, 0);
  lamps.render(1, 1 / 60);
  machines.render(1, 1 / 60, 0);
  const hidden = room.group.getObjectByName('shafts');
  renderer.bakeEnvironment(room.probe, [motes.points, ...(hidden ? [hidden] : [])]);
  await step(0.5);

  // Sculpting people is the slow part, so do it one at a time.
  for (const [i, s] of STAFF.entries()) {
    prepareLook(lookById(s.who), renderer.def.detail);
    await step(0.5 + (0.22 * (i + 1)) / STAFF.length);
  }
  for (const s of STAFF) staff.spawn(s.who, s.at, s.yaw);

  let last = 0;
  await sound.load((f) => {
    if (f - last < 0.05) return;
    last = f;
    progress(0.72 + 0.2 * f);
  });
  await step(0.93);
  await renderer.warm();
  await step(0.97);
  return { settings, input, bus, clock, renderer, governor, world, room, props, lamps, machines, uses, staff, player, combat, bleeding, hands, view, fx, outline, motes, sound };
}

const UP = new Vector3(0, 1, 0);
const _feet = new Vector3();
