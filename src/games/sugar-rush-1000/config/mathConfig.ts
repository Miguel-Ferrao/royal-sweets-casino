import type { SugarRushRegularSymbolId } from './symbols';

export const SUGAR_RUSH_GRID_COLS = 7;
export const SUGAR_RUSH_GRID_ROWS = 7;
export const SUGAR_RUSH_MIN_CLUSTER = 5;
export const SUGAR_RUSH_MAX_SPOT_HITS = 11; // 1 = marked, 2 = 2x, ..., 11 = 1024x
export const SUGAR_RUSH_MAX_MULTIPLIER = 1024;
export const SUGAR_RUSH_MAX_WIN_CAP_MULT = 25_000;

export const SUGAR_RUSH_MATH_CONFIG = {
  targetRtp: 96.53,
  buyNormalCostMultiplier: 100,
  buySuperCostMultiplier: 500,

  /**
   * Relative weights for generating regular symbols on the 7x7 grid.
   */
  baseSymbolWeights: {
    gummy_orange: 170,
    gummy_purple: 165,
    gummy_red: 160,
    star_green: 135,
    jelly_pink: 120,
    heart_orange: 105,
    round_pink: 90,
  } as Record<SugarRushRegularSymbolId, number>,

  freeSpinSymbolWeights: {
    gummy_orange: 168,
    gummy_purple: 163,
    gummy_red: 158,
    star_green: 135,
    jelly_pink: 122,
    heart_orange: 108,
    round_pink: 94,
  } as Record<SugarRushRegularSymbolId, number>,

  // Separate base cluster frequency from the two persistent spot profiles.
  baseClumpChance: 0.012,
  freeSpinClumpChance: 0.149,
  superFreeSpinClumpChance: 0.1513,

  /**
   * Per-column Scatter probability on initial drop (max 1 scatter per column -> up to 7 scatters),
   * plus per-cell Scatter probability during tumble refills for columns without a Scatter yet.
   */
  baseScatterPerColumnChance: 0.06935,
  freeSpinScatterPerColumnChance: 0.0422,
  baseScatterTumbleCellChance: 0.0069,
  freeSpinScatterTumbleCellChance: 0.0060,

  /**
   * Weighted scatter count distribution when buying Normal or Super Bonus (3 to 7 scatters).
   */
  bonusBuyScatterWeights: [
    { count: 3, weight: 848.85 },
    { count: 4, weight: 108 },
    { count: 5, weight: 30 },
    { count: 6, weight: 10 },
    { count: 7, weight: 3.15 },
  ],
  superBuyScatterWeights: [
    { count: 3, weight: 848 },
    { count: 4, weight: 108 },
    { count: 5, weight: 30 },
    { count: 6, weight: 10 },
    { count: 7, weight: 4 },
  ],
};

/**
 * Converts a cell's spot hit counter into its active multiplier:
 * 0 -> 0 (unmarked)
 * 1 -> 0 (marked glowing spot, no multiplier yet)
 * 2 -> 2x, 3 -> 4x, 4 -> 8x, ..., 11 -> 1024x
 */
export function spotHitsToMultiplier(hits: number): number {
  if (hits < 2) return 0;
  const clamped = Math.min(SUGAR_RUSH_MAX_SPOT_HITS, hits);
  return Math.min(SUGAR_RUSH_MAX_MULTIPLIER, Math.pow(2, clamped - 1));
}
