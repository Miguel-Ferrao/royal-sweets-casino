export interface WeightedItem<T> {
  value: T;
  weight: number;
}

/**
 * xmur3 string hash -> 32-bit unsigned integer seed.
 */
function xmur3(str: string): () => number {
  let h = 1779033703 ^ str.length;
  for (let i = 0; i < str.length; i++) {
    h = Math.imul(h ^ str.charCodeAt(i), 3432918353);
    h = (h << 13) | (h >>> 19);
  }
  return () => {
    h = Math.imul(h ^ (h >>> 16), 2246822507);
    h = Math.imul(h ^ (h >>> 13), 3266489909);
    return (h ^= h >>> 16) >>> 0;
  };
}

/**
 * Generates an unbiased entropy seed string when no manual seed is supplied.
 */
export function generateEntropySeed(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    const buf = new Uint32Array(2);
    crypto.getRandomValues(buf);
    return `${buf[0].toString(36)}-${buf[1].toString(36)}-${Date.now().toString(36)}`;
  }
  return `${Math.floor(Math.random() * 1e9).toString(36)}-${Date.now().toString(36)}`;
}

/**
 * Deterministic Mulberry32 PRNG with seed & weighted distribution support.
 * Pure & side-effect-free for reproducible spin auditing and math verification.
 */
export class SeededPRNG {
  private state: number;
  private readonly seedLabel: string;

  constructor(seed?: string | number) {
    this.seedLabel = seed !== undefined ? String(seed) : generateEntropySeed();
    const hashFn = xmur3(this.seedLabel);
    this.state = hashFn();
  }

  public getSeed(): string {
    return this.seedLabel;
  }

  /**
   * Returns a uniformly distributed floating-point number in [0, 1).
   */
  public next(): number {
    this.state = (this.state + 0x6d2b79f5) | 0;
    let t = Math.imul(this.state ^ (this.state >>> 15), 1 | this.state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }

  /**
   * Returns an integer in [min, max] inclusive.
   */
  public nextInt(min: number, max: number): number {
    if (max <= min) return min;
    return Math.floor(this.next() * (max - min + 1)) + min;
  }

  /**
   * Bernoulli trial with probability p in [0, 1].
   */
  public nextBool(probability: number): boolean {
    if (probability <= 0) return false;
    if (probability >= 1) return true;
    return this.next() < probability;
  }

  /**
   * Selects an element proportionally to its positive weight.
   */
  public pickWeighted<T>(items: ReadonlyArray<WeightedItem<T>>): T {
    if (items.length === 0) {
      throw new Error('SeededPRNG.pickWeighted requires at least one item.');
    }
    let totalWeight = 0;
    for (let i = 0; i < items.length; i++) {
      if (items[i].weight > 0) {
        totalWeight += items[i].weight;
      }
    }
    if (totalWeight <= 0) {
      return items[0].value;
    }
    let roll = this.next() * totalWeight;
    for (let i = 0; i < items.length; i++) {
      const w = items[i].weight;
      if (w <= 0) continue;
      roll -= w;
      if (roll < 0) {
        return items[i].value;
      }
    }
    return items[items.length - 1].value;
  }

  /**
   * Fisher-Yates shuffle returning a new array.
   */
  public shuffle<T>(list: readonly T[]): T[] {
    const copy = [...list];
    for (let i = copy.length - 1; i > 0; i--) {
      const j = this.nextInt(0, i);
      const tmp = copy[i];
      copy[i] = copy[j];
      copy[j] = tmp;
    }
    return copy;
  }

  /**
   * Forks an independent deterministic child PRNG stream.
   */
  public fork(salt: string | number): SeededPRNG {
    return new SeededPRNG(`${this.seedLabel}::${salt}`);
  }
}
