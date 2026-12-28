import type { WeightedItem } from '../../../core/rng/prng';

export const FIVE_LIONS_REELS = 6;

/**
 * Exact Pragmatic Play 5 Lions Megaways reel heights:
 * - Reel 1 & Reel 6: 2 to 7 symbols
 * - Reels 2, 3, 4 & 5: 2 to 8 symbols
 * Maximum Ways: 7 * 8 * 8 * 8 * 8 * 7 = 200,704 Megaways
 */
export const REEL_MIN_ROWS: readonly number[] = [2, 2, 2, 2, 2, 2];
export const REEL_MAX_ROWS: readonly number[] = [7, 8, 8, 8, 8, 7];
export const FIVE_LIONS_MAX_WAYS = 200_704;
export const FIVE_LIONS_MAX_WIN_CAP_MULT = 5_000;

/**
 * Weighted reel row count distribution (produces dynamic authentic Megaways spread
 * from 64 ways up to the full 200,704 Megaways).
 */
export const OUTER_REEL_ROW_WEIGHTS: WeightedItem<number>[] = [
  { value: 2, weight: 41 },
  { value: 3, weight: 29 },
  { value: 4, weight: 15.5 },
  { value: 5, weight: 8 },
  { value: 6, weight: 4 },
  { value: 7, weight: 2.5 },
];

export const INNER_REEL_ROW_WEIGHTS: WeightedItem<number>[] = [
  { value: 2, weight: 39 },
  { value: 3, weight: 27 },
  { value: 4, weight: 15.5 },
  { value: 5, weight: 9.5 },
  { value: 6, weight: 5 },
  { value: 7, weight: 2.5 },
  { value: 8, weight: 1.5 },
];

/** Expanded Megaways reel heights during Free Spins for dramatic high-ways bonus potential */
export const FS_OUTER_REEL_ROW_WEIGHTS: WeightedItem<number>[] = [
  { value: 2, weight: 19 },
  { value: 3, weight: 24 },
  { value: 4, weight: 23 },
  { value: 5, weight: 17 },
  { value: 6, weight: 11 },
  { value: 7, weight: 6 },
];

export const FS_INNER_REEL_ROW_WEIGHTS: WeightedItem<number>[] = [
  { value: 2, weight: 18 },
  { value: 3, weight: 22 },
  { value: 4, weight: 22 },
  { value: 5, weight: 17 },
  { value: 6, weight: 11 },
  { value: 7, weight: 6 },
  { value: 8, weight: 4 },
];

/**
 * Base Game Wild Multiplier pool: 1x, 2x, 3x, 5x, 8x, 10x, 15x, 30x, 40x
 */
export const BASE_WILD_MULTIPLIER_WEIGHTS: WeightedItem<number>[] = [
  { value: 1, weight: 375 },
  { value: 2, weight: 270 },
  { value: 3, weight: 165 },
  { value: 5, weight: 92 },
  { value: 8, weight: 42 },
  { value: 10, weight: 27 },
  { value: 15, weight: 15 },
  { value: 30, weight: 9 },
  { value: 40, weight: 5 },
];

/**
 * Free Spins 3-tier Wild Multiplier weights [low, mid, high] inside the chosen option's trio.
 */
export const FS_MULTIPLIER_TRIO_WEIGHTS = [58, 29, 13] as const;

// Inner reel Wild weights keyed by the lowest multiplier in each trio.
export const FS_WILD_WEIGHTS: Readonly<Record<number, number>> = {
  2: 59.7, 3: 50.55, 5: 46.15, 8: 38.1, 10: 34.65, 15: 36.7,
};

export const FIVE_LIONS_MATH_CONFIG = {
  targetRtp: 96.5,
  maxWinCapMultiplier: FIVE_LIONS_MAX_WIN_CAP_MULT,
  anteBetMultiplier: 1.25,
  buyBonusCostMultiplier: 100, // 100x bet guarantees 3-6 Scatters
  minScattersForBonus: 3,

  /**
   * Per-reel probability that a Yin-Yang Scatter appears on that reel (max 1 Scatter per reel).
   */
  baseScatterProbPerReel: 0.061,
  anteScatterProbPerReel: 0.0733,
  freeSpinScatterProbPerReel: 0.044,

  /** Bonus buy guaranteed scatter count weights (3 to 6 Scatters) */
  bonusBuyScatterCountWeights: [
    { value: 3, weight: 82 },
    { value: 4, weight: 14 },
    { value: 5, weight: 3.3 },
    { value: 6, weight: 0.7 },
  ] as WeightedItem<number>[],

  maxCascadesPerSpin: 40,

  winTierThresholds: {
    big: 15,
    mega: 35,
    sensational: 75,
  },
} as const;
