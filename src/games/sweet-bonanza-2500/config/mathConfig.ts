import type { WeightedItem } from '../../../core/rng/prng';
import type { WinTier } from '../../../core/types/game';

export const GRID_COLS = 6;
export const GRID_ROWS = 5;
export const MIN_CLUSTER_COUNT = 8;

export const MATH_CONFIG = {
  targetRtp: 96.04,
  maxWinMultiplier: 25_000,

  /** Ante bet multiplies stake by 1.25x and doubles bonus trigger chance */
  anteBetMultiplier: 1.25,

  /** Bonus buy costs as multiples of base bet */
  buyFreeSpinsCostMultiplier: 100,
  buySuperFreeSpinsCostMultiplier: 500,

  /** Free Spins trigger & retrigger rules */
  scattersToTrigger: 4,
  initialFreeSpins: 10,
  scattersToRetrigger: 3,
  retriggerFreeSpins: 5,

  /**
   * Calibrated reel-strip vertical stacking continuity (models authentic stacked Pragmatic reels).
   * Higher stacking on candies drives classic high-volatility cascades and big tumble chains.
   */
  reelStackLowBase: 0.215,
  reelStackHighBase: 0.22,
  reelStackLowFreeSpin: 0.246,
  reelStackHighFreeSpin: 0.233,

  /** Per-column scatter landing probabilities (max 1 scatter per column) */
  scatterColumnChanceBase: 0.1307,
  scatterColumnChanceAnte: 0.1675,
  scatterColumnChanceFreeSpin: 0.111,

  /** Multiplier bomb spawn probabilities per eligible cell on initial drops and tumbles */
  bombCellChanceFreeSpin: 0.02,
  bombCellChanceSuperFreeSpin: 0.0175,
  maxBombsPerSpin: 6,

  /** Celebration thresholds (multiples of base bet) */
  winTiers: {
    big: 15,
    mega: 40,
    sensational: 100,
  },
} as const;

/**
 * Calibrated Standard Free Spins multiplier bomb table (2x up to 2500x).
 */
export const STANDARD_BOMB_WEIGHTS: ReadonlyArray<WeightedItem<number>> = [
  { value: 2, weight: 275 },
  { value: 3, weight: 225 },
  { value: 4, weight: 192 },
  { value: 5, weight: 162 },
  { value: 6, weight: 135 },
  { value: 8, weight: 112 },
  { value: 10, weight: 94 },
  { value: 12, weight: 72 },
  { value: 15, weight: 54 },
  { value: 20, weight: 40 },
  { value: 25, weight: 28 },
  { value: 50, weight: 17 },
  { value: 100, weight: 9.8 },
  { value: 250, weight: 3.8 },
  { value: 500, weight: 1.9 },
  { value: 1000, weight: 0.85 },
  { value: 2500, weight: 0.35 },
];

/**
 * Calibrated Super Free Spins multiplier bomb table (minimum 20x up to 2500x).
 */
export const SUPER_BOMB_WEIGHTS: ReadonlyArray<WeightedItem<number>> = [
  { value: 20, weight: 340 },
  { value: 25, weight: 260 },
  { value: 50, weight: 145 },
  { value: 100, weight: 68 },
  { value: 250, weight: 24 },
  { value: 500, weight: 9.5 },
  { value: 1000, weight: 3.0 },
  { value: 2500, weight: 1.2 },
];

export function classifyWinTier(winAmount: number, baseBet: number): WinTier {
  if (winAmount <= 0 || baseBet <= 0) return 'none';
  const mult = winAmount / baseBet;
  if (mult >= MATH_CONFIG.winTiers.sensational) return 'sensational';
  if (mult >= MATH_CONFIG.winTiers.mega) return 'mega';
  if (mult >= MATH_CONFIG.winTiers.big) return 'big';
  return 'normal';
}
