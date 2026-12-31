import type { Vector3 } from 'three';
import type { Character } from '../character/Character.ts';
import type { HitSource } from '../ragdoll/Brain.ts';
import type { Prop } from '../world/Props.ts';
import type { PropDef } from '../world/kit.ts';

/** Things that happen in the room. Scoring, challenges, staff reactions and audio listen in. */
export interface GameEvents {
  hit: { who: Character; bone: number; severity: number; source: HitSource; impulse: number; at: Vector3; byPlayer: boolean };
  knockout: { who: Character; byPlayer: boolean };
  /** Something came off. Joints are numbered child bone - 1. */
  sever: { who: Character; joint: number; at: Vector3; byPlayer: boolean };
  death: { who: Character; at: Vector3; byPlayer: boolean };
  break: { def: PropDef; at: Vector3; force: number; byPlayer: boolean; pieces: Prop[] };
  boom: { at: Vector3; power: number; byPlayer: boolean };
  /** Somebody came back down. */
  land: { who: Character; metres: number };
  lamp: { at: Vector3; byPlayer: boolean };
  throw: { prop: Prop | null; who: Character | null; speed: number; charge: number };
  grab: { prop: Prop | null; who: Character | null };
  drop: { prop: Prop | null; who: Character | null };
  swing: { charge: number; hit: boolean };
  machine: { id: string };
  spawn: { prop: Prop | null; who: Character | null };
  reset: { room: boolean };
}

type Handler<K extends keyof GameEvents> = (e: GameEvents[K]) => void;

export class Bus {
  private readonly map = new Map<keyof GameEvents, Set<Handler<never>>>();

  on<K extends keyof GameEvents>(type: K, fn: Handler<K>): () => void {
    let set = this.map.get(type);
    if (!set) this.map.set(type, (set = new Set()));
    set.add(fn as Handler<never>);
    return () => set.delete(fn as Handler<never>);
  }

  emit<K extends keyof GameEvents>(type: K, e: GameEvents[K]): void {
    const set = this.map.get(type);
    if (set) for (const fn of set) (fn as Handler<K>)(e);
  }
}
