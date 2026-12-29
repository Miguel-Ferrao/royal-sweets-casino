import type { GodMode, ZvhSymbolId } from './symbols';

export const ZVH_COLS = 5;
export const ZVH_ROWS = 5;
export const ZVH_FREE_SPINS_COUNT = 10;
export const ZVH_MAX_WIN_MULT = 15_000;

/**
 * 15 Official Fixed Paylines on a 5×5 Grid (row index 0..4 for each column 0..4).
 * Evaluated strictly left-to-right starting from Reel 1 (col 0).
 */
export const ZVH_PAYLINES: readonly [number, number, number, number, number][] = [
  [2, 2, 2, 2, 2], // Line 1: Middle horizontal
  [0, 0, 0, 0, 0], // Line 2: Top horizontal
  [4, 4, 4, 4, 4], // Line 3: Bottom horizontal
  [1, 1, 1, 1, 1], // Line 4: Upper-mid horizontal
  [3, 3, 3, 3, 3], // Line 5: Lower-mid horizontal
  [0, 1, 2, 3, 4], // Line 6: Main diagonal down
  [4, 3, 2, 1, 0], // Line 7: Main diagonal up
  [0, 0, 1, 2, 2], // Line 8: Step down top
  [4, 4, 3, 2, 2], // Line 9: Step up bottom
  [1, 2, 3, 2, 1], // Line 10: V-valley mid
  [3, 2, 1, 2, 3], // Line 11: Peak mid
  [0, 1, 2, 1, 0], // Line 12: Upper V
  [4, 3, 2, 3, 4], // Line 13: Lower inverted V
  [2, 1, 0, 1, 2], // Line 14: Crown peak
  [2, 3, 4, 3, 2], // Line 15: Deep valley
];

export const ZVH_PAYLINE_COLORS: readonly number[] = [
  0xfacc15, 0x38bdf8, 0xf97316, 0x4ade80, 0xc084fc,
  0xf43f5e, 0x2dd4bf, 0xfbbf24, 0x60a5fa, 0xfb7185,
  0x34d399, 0xa78bfa, 0xfb923c, 0x22d3ee, 0xfde047,
];

/** Official Expanding Wild Battle Multiplier values (2x to 100x) */
export const ZVH_BATTLE_MULTIPLIERS = [2, 3, 4, 5, 6, 7, 8, 9, 10, 20, 25, 50, 100] as const;

export interface WeightedEntry<T> {
  value: T;
  weight: number;
}

export interface ModeMathProfile {
  /** Base symbol reel weights (excluding Scatter and Expanding Wild, which use dedicated reel checks) */
  baseReelWeights: Record<Exclude<ZvhSymbolId, 'scatter' | 'exp_wild'>, number>;
  /** Free Spins symbol reel weights */
  fsReelWeights: Record<Exclude<ZvhSymbolId, 'scatter' | 'exp_wild'>, number>;
  /** Probability of a Scatter landing on each eligible reel (0, 2, 4) in Base Game */
  scatterChancePerEligibleReel: number;
  /** Probability per column of an Expanding Wild landing in Base Game */
  baseExpWildChancePerReel: number;
  /** Probability per eligible reel, indexed by the current number of sticky reels. */
  fsWildChances: readonly [number, number, number, number, number];
  superWildChances: readonly [number, number, number, number, number];
  /** Odds adjustment on the three reels from which a minimum payline can start. */
  leadingReelFactors: readonly [first: number, second: number, superSecond: number];
  /** Weighted battle multiplier table in Base Game */
  baseMultWeights: WeightedEntry<number>[];
  /** Weighted battle multiplier table in Free Spins */
  fsMultWeights: WeightedEntry<number>[];
}

export const ZVH_MATH_PROFILES: Record<GodMode, ModeMathProfile> = {
  /**
   * OLYMPUS MODE (High Volatility):
   * More frequent Free Spins (~1 in 190 spins), avg FS ~72x (matches 75x buy),
   * calibrated to 96.05% RTP.
   */
  olympus: {
    baseReelWeights: {
      god: 4.9,
      beast: 8.1,
      bird: 8.1,
      helmet: 11.8,
      chalice: 11.8,
      ace: 23.5,
      king: 23.5,
      queen: 24.5,
      jack: 25.5,
      ten: 26.5,
      wild: 2.1,
    },
    fsReelWeights: {
      god: 4.6,
      beast: 7.8,
      bird: 7.8,
      helmet: 11.4,
      chalice: 11.4,
      ace: 24.5,
      king: 24.5,
      queen: 25.5,
      jack: 26.5,
      ten: 27.5,
      wild: 5.5,
    },
    scatterChancePerEligibleReel: 0.174, // ~1 in 189.8 spins
    baseExpWildChancePerReel: 0.0268,
    fsWildChances: [0.10, 0.012944, 0.00065, 0.0005, 0.0005],
    leadingReelFactors: [1.45, 0.17, 0.7],
    superWildChances: [0.01942, 0.067097, 0.0027, 0.0007, 0.0007],
    baseMultWeights: [
      { value: 2, weight: 220 },
      { value: 3, weight: 170 },
      { value: 4, weight: 135 },
      { value: 5, weight: 115 },
      { value: 6, weight: 75 },
      { value: 7, weight: 60 },
      { value: 8, weight: 55 },
      { value: 9, weight: 45 },
      { value: 10, weight: 70 },
      { value: 20, weight: 26 },
      { value: 25, weight: 16 },
      { value: 50, weight: 9.5 },
      { value: 100, weight: 3.5 },
    ],
    fsMultWeights: [
      { value: 2, weight: 85 },
      { value: 3, weight: 110 },
      { value: 4, weight: 145 },
      { value: 5, weight: 165 },
      { value: 6, weight: 145 },
      { value: 7, weight: 115 },
      { value: 8, weight: 90 },
      { value: 9, weight: 60 },
      { value: 10, weight: 65 },
      { value: 20, weight: 12 },
      { value: 25, weight: 5 },
      { value: 50, weight: 2.5 },
      { value: 100, weight: 0.5 },
    ],
  },

  /**
   * HADES MODE (Very High Volatility):
   * Rarer Free Spins (~1 in 364 spins), avg FS ~145x (matches 150x buy),
   * bigger Expanding Wild multiplier spikes, calibrated to 96.07% RTP.
   */
  hades: {
    baseReelWeights: {
      god: 4.7,
      beast: 7.5,
      bird: 7.5,
      helmet: 11.2,
      chalice: 11.2,
      ace: 24,
      king: 24,
      queen: 25,
      jack: 26,
      ten: 27,
      wild: 1.9,
    },
    fsReelWeights: {
      god: 4.3,
      beast: 7.3,
      bird: 7.3,
      helmet: 11.2,
      chalice: 11.2,
      ace: 25,
      king: 25,
      queen: 26,
      jack: 27,
      ten: 28,
      wild: 9,
    },
    scatterChancePerEligibleReel: 0.14, // ~1 in 364 spins
    baseExpWildChancePerReel: 0.02321,
    fsWildChances: [0.075, 0.0232, 0.0013, 0.0005, 0.0005],
    leadingReelFactors: [2.1, 0.235, 0.63],
    superWildChances: [0.01858, 0.049765, 0.002, 0.0007, 0.0007],
    baseMultWeights: [
      { value: 2, weight: 190 },
      { value: 3, weight: 150 },
      { value: 4, weight: 125 },
      { value: 5, weight: 115 },
      { value: 6, weight: 75 },
      { value: 7, weight: 65 },
      { value: 8, weight: 60 },
      { value: 9, weight: 50 },
      { value: 10, weight: 85 },
      { value: 20, weight: 38 },
      { value: 25, weight: 24 },
      { value: 50, weight: 16 },
      { value: 100, weight: 7 },
    ],
    fsMultWeights: [
      { value: 2, weight: 105 },
      { value: 3, weight: 120 },
      { value: 4, weight: 130 },
      { value: 5, weight: 145 },
      { value: 6, weight: 125 },
      { value: 7, weight: 110 },
      { value: 8, weight: 90 },
      { value: 9, weight: 60 },
      { value: 10, weight: 80 },
      { value: 20, weight: 20 },
      { value: 25, weight: 10 },
      { value: 50, weight: 4 },
      { value: 100, weight: 1 },
    ],
  },
};
