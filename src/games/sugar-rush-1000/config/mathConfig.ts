import type { SugarRushRegularSymbolId } from './symbols';

export const SUGAR_RUSH_GRID_COLS = 7;
export const SUGAR_RUSH_GRID_ROWS = 7;
export const SUGAR_RUSH_MIN_CLUSTER = 5;
export const SUGAR_RUSH_MAX_SPOT_HITS = 11; // 1 = marked, 2 = 2x, ..., 11 = 1024x
export const SUGAR_RUSH_MAX_MULTIPLIER = 1024;
export const SUGAR_RUSH_MAX_WIN_CAP_MULT = 25_000;

export const SUGAR_RUSH_MATH_CONFIG = {
  targetRtp: 96.32,
  buyNormalCostMultiplier: 100,
  buySuperCostMultiplier: 500,

  /**
   * Relative weights for generating regular symbols on the 7x7 grid.
   * Calibrated via 500,000-spin Monte Carlo simulation for 96.2%–96.8% RTP
   * with Very High volatility.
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

  /**
   * Orthogonal clustering correlation calibrated across 500,000 spins:
   * - Base Game: 55.63% RTP
   * - Free Spins (sticky spots up to 1024x): 40.69% contribution -> 96.32% Total RTP
   */
  baseClumpChance: 0.114,
  freeSpinClumpChance: 0.1446,
  // Calibrated separately for the 500x Super Buy, with a ~96.2% RTP target.
  superFreeSpinClumpChance: 0.1513,

  /**
   * Per-column Scatter probability on initial drop (max 1 scatter per column -> up to 7 scatters),
   * plus per-cell Scatter probability during tumble refills for columns without a Scatter yet.
   */
  baseScatterPerColumnChance: 0.0484,
  freeSpinScatterPerColumnChance: 0.0422,
  baseScatterTumbleCellChance: 0.0069,
  freeSpinScatterTumbleCellChance: 0.0060,

  /**
   * Weighted scatter count distribution when buying Normal or Super Bonus (3 to 7 scatters).
   */
  bonusBuyScatterWeights: [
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
