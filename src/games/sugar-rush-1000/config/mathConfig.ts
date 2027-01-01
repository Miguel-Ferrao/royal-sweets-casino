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
    gummy_orange: 160,
    gummy_purple: 155,
    gummy_red: 150,
    star_green: 140,
    jelly_pink: 132,
    heart_orange: 121,
    round_pink: 112,
  } as Record<SugarRushRegularSymbolId, number>,

  // Each draw can copy one neighbour or sample the symbol table once.
  baseClumpChance: 0.045,
  freeSpinClumpChance: 0.1462,
  superFreeSpinClumpChance: 0.147,
  baseRefillClumpChance: 0.04,
  freeSpinRefillClumpChance: 0.196,
  superFreeSpinRefillClumpChance: 0.254,

  // Fixed reel profiles by spin number. The first 10 spins are common to
  // every award. Only a retrigger can extend a session beyond 30 spins.
  extendedFreeSpinClumpChance: 0.065,
  extendedFreeSpinRefillClumpChance: 0.09,
  extendedSuperRefillClumpChance: 0.035,

  /**
   * Per-column Scatter probability on initial drop (max 1 scatter per column -> up to 7 scatters),
   * plus per-cell Scatter probability during tumble refills for columns without a Scatter yet.
   */
  baseScatterPerColumnChance: 0.062,
  freeSpinScatterPerColumnChance: 0.072,
  baseScatterTumbleCellChance: 0.0069,
  freeSpinScatterTumbleCellChance: 0.0105,

  /**
   * Weighted scatter count distribution when buying Normal or Super Bonus (3 to 7 scatters).
   */
  bonusBuyScatterWeights: [
    { count: 3, weight: 740.5 },
    { count: 4, weight: 220 },
    { count: 5, weight: 30 },
    { count: 6, weight: 7 },
    { count: 7, weight: 2.5 },
  ],
  superBuyScatterWeights: [
    { count: 3, weight: 720 },
    { count: 4, weight: 220 },
    { count: 5, weight: 46 },
    { count: 6, weight: 10.5 },
    { count: 7, weight: 3.5 },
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
