import { Vector3 } from 'three';
import type { Character } from '../character/Character.ts';
import type { Staff } from '../character/Staff.ts';
import type { Bus } from '../core/Bus.ts';
import { rng } from '../core/mathx.ts';
import { Layer, makeHit, type PhysicsWorld } from '../physics/PhysicsWorld.ts';
import { Bone } from '../ragdoll/BodyPlan.ts';

export type EntryKind = 'thing' | 'person' | 'knockout' | 'flight' | 'boom' | 'bonus';

export interface Entry {
  text: string;
  amount: number;
  kind: EntryKind;
  /** Entries with the same key are merged while they are fresh. */
  key: string;
  count: number;
  /** Where it happened. */
  at: Vector3;
}

export interface Rank {
  at: number;
  name: string;
  line: string;
}

/** Escalating paperwork. */
export const RANKS: Rank[] = [
  { at: 0, name: 'Mildly cross', line: 'A strongly worded sigh.' },
  { at: 1500, name: 'Assertive', line: 'You have been heard. By the furniture.' },
  { at: 5000, name: 'Passionate', line: 'HR would like a quick word.' },
  { at: 12000, name: 'Unprofessional', line: 'HR would like several words.' },
  { at: 25000, name: 'Unemployable', line: 'Your references have changed their numbers.' },
  { at: 50000, name: 'Force majeure', line: 'The insurers have stopped answering.' },
  { at: 100000, name: 'Act of God', line: 'Several religions have been in touch.' },
];

/** Combos, renamed by the marketing department. */
const CHAINS: [number, string][] = [
  [3, 'Productive'],
  [5, 'Proactive'],
  [8, 'Synergy'],
  [12, 'Disruption'],
  [18, 'Hostile takeover'],
  [26, 'Total liquidation'],
];

const HEAD = ['dented confidence', 'a fresh perspective', 'lost train of thought', 'mild concussion', 'rearranged priorities'];
const TORSO = ['winded', 'creased shirt', 'emotional damage', 'shortness of breath', 'a firm steer'];
const ARM = ['mouse arm', 'typing injury', 'funny bone, not funny', 'sleeve damage'];
const LEG = ['reduced mobility', 'a swift appraisal', 'shin review', 'trouser damage'];
const HARD = ['made redundant', 'restructured', 'relocated', 'let go', 'actioned immediately', 'downsized'];
const DUMMY = ['normal wear', 'within tolerance', 'as designed', 'calibration'];
const LOST = ['severance package', 'headcount reduction', 'hands-off management', 'a leaner structure', 'cutting to the bone', 'went to pieces'];
const GONE = ['position eliminated', 'permanent leave', 'left to pursue other interests', 'end of contract', 'terminated'];
const NAPS = ['unplanned leave', 'out of office', 'long lunch', 'power nap', 'gardening leave'];

/** Everything that happened this session, with prices. */
export class Ledger {
  total = 0;
  broken = 0;
  hits = 0;
  knockouts = 0;
  /** Things that came off people. */
  severed = 0;
  deaths = 0;
  throws = 0;
  booms = 0;
  /** Biggest single blow, N*s. */
  hardest = 0;
  hardestWho = '';
  /** Metres. */
  flight = 0;
  flightWho = '';
  chain = 0;
  bestChain = 0;
  time = 0;
  readonly victims = new Map<string, number>();
  readonly sources = new Map<string, number>();
  readonly brokenBy = new Map<string, number>();
  /** Counting is off on the title screen. */
  active = false;

  onEntry: (e: Entry) => void = () => {};
  onChain: (n: number, name: string, bonus: number) => void = () => {};

  private chainLeft = 0;
  private chainStep = 0;
  private chainValue = 0;
  private readonly recent = new Map<string, { left: number; e: Entry }>();
  private readonly air = new Map<Character, { from: Vector3; time: number; ground: number }>();
  private readonly bus: Bus;
  private readonly world: PhysicsWorld;
  private readonly staff: Staff;

  constructor(bus: Bus, world: PhysicsWorld, staff: Staff) {
    this.bus = bus;
    this.world = world;
    this.staff = staff;
    bus.on('break', (e) => {
      if (!this.active || !e.byPlayer) return;
      this.broken++;
      this.brokenBy.set(e.def.label, (this.brokenBy.get(e.def.label) ?? 0) + 1);
      this.add({ text: e.def.label, amount: e.def.price, kind: 'thing', key: e.def.id, count: 1, at: e.at }, 1.6);
    });
    bus.on('lamp', (e) => {
      if (this.active && e.byPlayer) this.add({ text: 'Overhead lamp', amount: 85, kind: 'thing', key: 'lamp', count: 1, at: e.at }, 1);
    });
    bus.on('boom', (e) => {
      if (!this.active || !e.byPlayer) return;
      this.booms++;
      this.add({ text: 'Unscheduled explosion', amount: 150, kind: 'boom', key: 'boom', count: 1, at: e.at }, 1.5);
    });
    bus.on('throw', () => {
      if (this.active) this.throws++;
    });
    bus.on('hit', (e) => {
      if (!this.active || !e.byPlayer || e.severity < 0.16) return;
      this.hits++;
      const dummy = e.who.look.temperament === 'dummy';
      this.victims.set(e.who.name, (this.victims.get(e.who.name) ?? 0) + e.severity);
      this.sources.set(e.source, (this.sources.get(e.source) ?? 0) + e.severity);
      if (e.impulse > this.hardest) {
        this.hardest = e.impulse;
        this.hardestWho = e.who.name;
      }
      const amount = Math.round(((dummy ? 4 : 18) + Math.min(4, e.severity) * (dummy ? 14 : 95)) / 5) * 5;
      const words = dummy ? DUMMY : e.severity > 1.15 ? HARD : injury(e.bone);
      this.add({ text: `${e.who.name}, ${rng.pick(words)}`, amount, kind: 'person', key: `hit:${e.who.name}`, count: 1, at: e.at }, 1.1);
    });
    bus.on('sever', (e) => {
      if (!this.active || !e.byPlayer) return;
      this.severed++;
      const dummy = e.who.look.temperament === 'dummy';
      this.add({ text: `${e.who.name}, ${dummy ? 'spare parts' : rng.pick(LOST)}`, amount: dummy ? 90 : 900, kind: 'person', key: `sever:${e.who.name}`, count: 1, at: e.at }, 1.4);
    });
    bus.on('death', (e) => {
      if (!this.active || !e.byPlayer) return;
      this.deaths++;
      this.add({ text: `${e.who.name}, ${rng.pick(GONE)}`, amount: 2500, kind: 'knockout', key: `rip:${e.who.name}`, count: 1, at: e.at }, 0);
    });
    bus.on('knockout', (e) => {
      if (!this.active || !e.byPlayer) return;
      this.knockouts++;
      const dummy = e.who.look.temperament === 'dummy';
      this.add({ text: `${e.who.name}, ${dummy ? 'recalibration' : rng.pick(NAPS)}`, amount: dummy ? 60 : 350, kind: 'knockout', key: `ko:${e.who.name}`, count: 1, at: e.who.head.pos.clone() }, 0);
    });
  }

  reset(): void {
    this.total = this.broken = this.hits = this.severed = this.deaths = this.knockouts = this.throws = this.booms = 0;
    this.hardest = this.flight = this.time = 0;
    this.hardestWho = this.flightWho = '';
    this.chain = this.bestChain = this.chainLeft = this.chainStep = this.chainValue = 0;
    for (const m of [this.victims, this.sources, this.brokenBy, this.recent, this.air]) m.clear();
  }

  private add(e: Entry, merge: number): void {
    this.total += e.amount;
    this.chain++;
    this.chainValue += e.amount;
    this.chainLeft = 2.4;
    this.bestChain = Math.max(this.bestChain, this.chain);
    for (let i = CHAINS.length - 1; i >= 0; i--) {
      const [n, name] = CHAINS[i]!;
      if (this.chain < n || this.chainStep > i) continue;
      this.chainStep = i + 1;
      const bonus = Math.round((this.chainValue * 0.1 * (i + 1)) / 10) * 10;
      this.total += bonus;
      this.onChain(this.chain, name, bonus);
      break;
    }
    const was = merge > 0 ? this.recent.get(e.key) : undefined;
    if (was) {
      was.e.amount += e.amount;
      was.e.at.copy(e.at);
      was.e.count++;
      was.left = merge;
      this.onEntry(was.e);
      return;
    }
    if (merge > 0) this.recent.set(e.key, { left: merge, e });
    this.onEntry(e);
  }

  /** Fixed step: combos running out and people in the air. */
  step(dt: number): void {
    if (!this.active) return;
    this.time += dt;
    if (this.chainLeft > 0) {
      this.chainLeft -= dt;
      if (this.chainLeft <= 0) this.chain = this.chainStep = this.chainValue = 0;
    }
    for (const [k, r] of this.recent) {
      r.left -= dt;
      if (r.left <= 0) this.recent.delete(k);
    }
    for (const c of this.air.keys()) if (c.removed) this.air.delete(c);
    for (const c of this.staff.list) this.track(c, dt);
  }

  private track(c: Character, dt: number): void {
    const com = c.doll.com;
    const was = this.air.get(c);
    if (!was && (c.brain.state === 'stand' || c.doll.comVel.lengthSq() < 9)) return;
    if (c.brain.held) {
      this.air.delete(c);
      return;
    }
    const airborne = !this.world.raycast(com, DOWN, 0.85, Layer.QuerySolid, _hit);
    if (!was) {
      if (airborne) this.air.set(c, { from: com.clone(), time: 0, ground: 0 });
      return;
    }
    if (airborne) {
      was.time += dt;
      was.ground = 0;
      return;
    }
    was.ground += dt;
    if (was.ground < 0.05) return;
    this.air.delete(c);
    const d = Math.hypot(com.x - was.from.x, com.z - was.from.z);
    if (was.time > 0.25 && d > 2 && this.world.time - c.lastTouch < 12) this.land(c, d);
  }

  private land(c: Character, metres: number): void {
    if (metres > this.flight) {
      this.flight = metres;
      this.flightWho = c.name;
    }
    this.bus.emit('land', { who: c, metres });
    const amount = Math.round((metres * 45) / 10) * 10;
    this.add({ text: `${c.name}, business travel, ${metres.toFixed(1)} m`, amount, kind: 'flight', key: `fly:${c.name}`, count: 1, at: c.doll.com.clone() }, 0);
  }

  get rank(): Rank {
    let r = RANKS[0]!;
    for (const x of RANKS) if (this.total >= x.at) r = x;
    return r;
  }

  /** Whoever had the worst day. */
  get favourite(): string {
    let best = '';
    let most = 0;
    for (const [who, s] of this.victims) {
      if (s <= most) continue;
      most = s;
      best = who;
    }
    return best;
  }
}

function injury(bone: number): string[] {
  if (bone === Bone.Head) return HEAD;
  const name = BONE_NAMES[bone] ?? '';
  if (/arm|hand|fore|clav/i.test(name)) return ARM;
  if (/thigh|shin|foot|leg/i.test(name)) return LEG;
  return TORSO;
}

const BONE_NAMES: Record<number, string> = Object.fromEntries(Object.entries(Bone).map(([k, v]) => [v, k]));

export const money = (n: number): string => `$${Math.round(n).toLocaleString('en-US')}`;

const DOWN = new Vector3(0, -1, 0);
const _hit = makeHit();
