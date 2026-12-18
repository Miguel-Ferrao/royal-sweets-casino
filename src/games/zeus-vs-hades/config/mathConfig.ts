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
  /** Probability per non-sticky column of an Expanding Wild landing in Free Spins */
  fsExpWildChancePerReel: number;
  /** Weighted battle multiplier table in Base Game */
  baseMultWeights: WeightedEntry<number>[];
  /** Weighted battle multiplier table in Free Spins */
  fsMultWeights: WeightedEntry<number>[];
}

export const ZVH_MATH_PROFILES: Record<GodMode, ModeMathProfile> = {
  /**
   * OLYMPUS MODE (High Volatility):
   * More frequent Free Spins (~1 in 190 spins), avg FS ~74x (matches 75x buy),
   * calibrated to ~96.3% RTP.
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
      wild: 1.7,
    },
    scatterChancePerEligibleReel: 0.172, // ~1 in 196 spins
    baseExpWildChancePerReel: 0.0332,
    fsExpWildChancePerReel: 0.0218,
    baseMultWeights: [
      { value: 2, weight: 325 },
      { value: 3, weight: 235 },
      { value: 4, weight: 152 },
      { value: 5, weight: 102 },
      { value: 6, weight: 64 },
      { value: 7, weight: 40 },
      { value: 8, weight: 27 },
      { value: 9, weight: 17 },
      { value: 10, weight: 16 },
      { value: 20, weight: 8 },
      { value: 25, weight: 4.8 },
      { value: 50, weight: 2.0 },
      { value: 100, weight: 0.7 },
    ],
    fsMultWeights: [
      { value: 2, weight: 320 },
      { value: 3, weight: 230 },
      { value: 4, weight: 152 },
      { value: 5, weight: 102 },
      { value: 6, weight: 64 },
      { value: 7, weight: 40 },
      { value: 8, weight: 28 },
      { value: 9, weight: 18 },
      { value: 10, weight: 17 },
      { value: 20, weight: 8 },
      { value: 25, weight: 4.8 },
      { value: 50, weight: 2.0 },
      { value: 100, weight: 0.7 },
    ],
  },

  /**
   * HADES MODE (Very High Volatility):
   * Rarer Free Spins (~1 in 380 spins), avg FS ~146x (matches 150x buy),
   * bigger Expanding Wild multiplier spikes, calibrated to ~96.3% RTP.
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
      wild: 1.5,
    },
    scatterChancePerEligibleReel: 0.138, // ~1 in 380 spins
    baseExpWildChancePerReel: 0.0308,
    fsExpWildChancePerReel: 0.0254,
    baseMultWeights: [
      { value: 2, weight: 250 },
      { value: 3, weight: 200 },
      { value: 4, weight: 155 },
      { value: 5, weight: 118 },
      { value: 6, weight: 78 },
      { value: 7, weight: 54 },
      { value: 8, weight: 40 },
      { value: 9, weight: 28 },
      { value: 10, weight: 25 },
      { value: 20, weight: 15 },
      { value: 25, weight: 9.5 },
      { value: 50, weight: 4.5 },
      { value: 100, weight: 1.6 },
    ],
    fsMultWeights: [
      { value: 2, weight: 285 },
      { value: 3, weight: 215 },
      { value: 4, weight: 152 },
      { value: 5, weight: 108 },
      { value: 6, weight: 68 },
      { value: 7, weight: 46 },
      { value: 8, weight: 32 },
      { value: 9, weight: 22 },
      { value: 10, weight: 21 },
      { value: 20, weight: 11 },
      { value: 25, weight: 6.5 },
      { value: 50, weight: 2.8 },
      { value: 100, weight: 0.9 },
    ],
  },
};
