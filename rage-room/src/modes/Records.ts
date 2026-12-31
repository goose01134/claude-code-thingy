import { store } from '../core/Settings.ts';

export interface Best {
  score: number;
  /** 0 none, 1 bronze, 2 silver, 3 gold. */
  medal: number;
}

const KEY = 'rage-room.records.v1';

/** Best results and medals, kept between visits where the browser allows it. */
export class Records {
  private readonly best: Record<string, Best> = {};

  constructor() {
    // Whatever is in storage may be old or damaged: keep only what makes sense.
    for (const [id, b] of Object.entries(store.get<Record<string, Partial<Best>>>(KEY) ?? {})) {
      if (typeof b?.score === 'number' && Number.isFinite(b.score)) this.best[id] = { score: b.score, medal: Math.max(0, Math.min(3, Number(b.medal) || 0)) };
    }
  }

  get(id: string): Best | null {
    return this.best[id] ?? null;
  }

  get medals(): number {
    return Object.values(this.best).filter((b) => b.medal > 0).length;
  }

  /** Files a result. Returns true if it beats the old one. */
  submit(id: string, score: number, medal: number, less: boolean): boolean {
    const old = this.best[id];
    const better = !old || (less ? score < old.score : score > old.score);
    this.best[id] = { score: better ? score : old!.score, medal: Math.max(medal, old?.medal ?? 0) };
    store.set(KEY, this.best);
    return better;
  }
}
