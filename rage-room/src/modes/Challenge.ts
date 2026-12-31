import { Vector3 } from 'three';
import type { Character } from '../character/Character.ts';
import type { GameEvents } from '../core/Bus.ts';
import type { Systems } from '../core/Boot.ts';
import type { Game, Mode } from '../core/Game.ts';
import type { PhysBody } from '../physics/PhysBody.ts';
import { Layer } from '../physics/PhysicsWorld.ts';
import * as shapes from '../physics/shapes.ts';
import type { Chalk } from '../world/Chalk.ts';
import { type Ledger, money } from './Ledger.ts';

export type Unit = 'points' | 'money' | 'metres' | 'seconds';

/** Tools for setting up a challenge. Everything made through this is tidied away afterwards. */
export interface Kit {
  readonly game: Game;
  readonly s: Systems;
  readonly ledger: Ledger;
  readonly chalk: Chalk;
  /** Takes loose objects off a rectangle of floor. */
  clear(x0: number, z0: number, x1: number, z1: number, top?: number): void;
  /** A line the player cannot cross. Everything else can. */
  fence(x0: number, z0: number, x1: number, z1: number): void;
  hire(id: string, x: number, z: number, yaw: number, y?: number): Character;
  /** Listens for the length of the round. */
  on<K extends keyof GameEvents>(event: K, cb: (e: GameEvents[K]) => void): void;
}

/** One attempt at a challenge. */
export interface Round {
  /** `left` is the time remaining, or the time taken if the challenge counts up. */
  step(dt: number, left: number): void;
  readonly score: number;
  /** A short line under the score. */
  readonly note: string;
  /** Set when there is nothing left to do. */
  readonly over: boolean;
  /** The countdown has ended. */
  begin?(): void;
  /** Time ran out. Return a number of seconds to let things settle before the score is read. */
  buzzer?(): number;
}

export interface ChallengeDef {
  id: string;
  name: string;
  /** What to do. */
  brief: string;
  /** Advice, offered once. */
  hint: string;
  /** Seconds on the clock. 0 = no limit, the clock counts up. */
  time: number;
  unit: Unit;
  /** A smaller score is better. */
  less?: boolean;
  /** Bronze, silver, gold. */
  medals: readonly [number, number, number];
  /** Gadgets that may be used. */
  gadgets: readonly string[];
  noGrab?: boolean;
  noPeople?: boolean;
  noStrike?: boolean;
  gravity?: number;
  /** Where the player starts: x, z, yaw. */
  start: readonly [number, number, number];
  setup(kit: Kit): Round;
}

export interface Result {
  def: ChallengeDef;
  score: number;
  /** 0 none, 1 bronze, 2 silver, 3 gold. */
  medal: number;
}

export function medalFor(def: ChallengeDef, score: number): number {
  let m = 0;
  def.medals.forEach((at, i) => {
    if (def.less ? score <= at : score >= at) m = i + 1;
  });
  return m;
}

export function showScore(unit: Unit, v: number): string {
  if (!Number.isFinite(v)) return 'None';
  if (unit === 'money') return money(v);
  if (unit === 'metres') return `${v.toFixed(2)} m`;
  if (unit === 'seconds') return `${v.toFixed(1)} s`;
  return String(Math.round(v));
}

type State = 'ready' | 'count' | 'run' | 'settle' | 'over';

/** Referee: sets the scene, counts down, keeps time, hands out medals. */
export class ChallengeMode implements Mode {
  readonly id = 'challenge';
  readonly def: ChallengeDef;
  state: State = 'ready';
  /** Seconds left, or taken when counting up. */
  clock = 0;
  round: Round | null = null;
  /** 3, 2, 1, then 0 for "go". */
  onCount: (n: number) => void = () => {};
  onOver: (r: Result) => void = () => {};

  private readonly game: Game;
  private readonly ledger: Ledger;
  private readonly chalk: Chalk;
  private count = 0;
  private shown = 9;
  private settle = 0;
  private fences: PhysBody[] = [];
  private subs: (() => void)[] = [];

  constructor(game: Game, ledger: Ledger, chalk: Chalk, def: ChallengeDef) {
    this.game = game;
    this.ledger = ledger;
    this.chalk = chalk;
    this.def = def;
  }

  /** The player may look around but not act yet. */
  get hold(): boolean {
    return this.state !== 'run' && this.state !== 'settle';
  }

  /** Dresses the room and starts the countdown. Call this behind the curtain. */
  prepare(): void {
    this.strikeSet();
    const { game, def } = this;
    const { hands, player } = game.s;
    game.resetRoom();
    game.setGravityScale(def.gravity ?? 1);
    game.gadgets.allowed = new Set(def.gadgets);
    game.gadgets.select(0);
    hands.noGrab = !!def.noGrab;
    hands.noPeople = !!def.noPeople;
    hands.noStrike = !!def.noStrike;
    this.round = def.setup(this.kit());
    player.place(_v.set(def.start[0], 0, def.start[1]).clone(), def.start[2]);
    this.ledger.reset();
    this.ledger.active = false;
    this.clock = def.time;
    this.state = 'count';
    this.count = 3.35;
    this.shown = 9;
  }

  step(dt: number): void {
    if (this.state === 'count') {
      this.count -= dt;
      const n = Math.max(0, Math.ceil(this.count));
      if (n !== this.shown && n <= 3) {
        this.shown = n;
        this.onCount(n);
      }
      if (this.count <= 0) {
        this.state = 'run';
        this.ledger.active = true;
        this.round!.begin?.();
      }
      return;
    }
    if (this.state === 'run' || this.state === 'settle') this.round!.step(dt, this.clock);
    if (this.state === 'settle') {
      this.settle -= dt;
      if (this.settle <= 0) this.finish();
    } else if (this.state === 'run' && this.round!.over) this.finish();
  }

  /** The clock is a real one: slow motion does not buy extra time. */
  update(_dt: number, real: number): void {
    if (this.state !== 'run') return;
    if (this.def.time === 0) {
      this.clock += real;
      return;
    }
    const was = this.clock;
    this.clock = Math.max(0, was - real);
    if (this.clock <= 5 && Math.ceil(was) !== Math.ceil(this.clock) && this.clock > 0) this.game.s.sound.ui('hover');
    if (this.clock === 0) {
      this.settle = this.round!.buzzer?.() ?? 0;
      this.state = 'settle';
      if (this.settle <= 0) this.finish();
    }
  }

  private finish(): void {
    if (this.state === 'over') return;
    this.state = 'over';
    this.ledger.active = false;
    const score = this.round!.score;
    this.onOver({ def: this.def, score, medal: medalFor(this.def, score) });
  }

  // ------------------------------------------------------------------- set-up

  private kit(): Kit {
    const { game, ledger, chalk } = this;
    const { props, staff, world, bus } = game.s;
    return {
      game,
      s: game.s,
      ledger,
      chalk,
      clear: (x0, z0, x1, z1, top = 2.4) => {
        for (const p of [...props.list]) {
          const at = p.body.pos;
          if (p.def?.fixture || at.x < x0 || at.x > x1 || at.z < z0 || at.z > z1 || at.y > top) continue;
          props.remove(p);
        }
      },
      fence: (x0, z0, x1, z1) => {
        const b = world.addBody({
          shape: shapes.box(Math.max(0.05, Math.abs(x1 - x0) / 2), 3, Math.max(0.05, Math.abs(z1 - z0) / 2), 0.01),
          position: new Vector3((x0 + x1) / 2, 3, (z0 + z1) / 2),
          layer: Layer.Fence,
          surface: 'plastic',
          motion: 'static',
        });
        this.fences.push(b);
      },
      hire: (id, x, z, yaw, y = 0) => staff.spawn(id, new Vector3(x, y, z), yaw)!,
      on: <K extends keyof GameEvents>(event: K, cb: (e: GameEvents[K]) => void) => {
        this.subs.push(bus.on(event, (e) => {
          if (this.state === 'run' || this.state === 'settle') cb(e);
        }));
      },
    };
  }

  private strikeSet(): void {
    for (const f of this.fences) this.game.s.world.removeBody(f);
    this.fences = [];
    for (const off of this.subs) off();
    this.subs = [];
    this.chalk.clear();
    this.round = null;
  }

  dispose(): void {
    this.strikeSet();
    const { hands } = this.game.s;
    hands.noGrab = hands.noPeople = hands.noStrike = false;
    this.game.gadgets.allowed = null;
    this.game.setGravityScale(1);
  }
}

const _v = new Vector3();
