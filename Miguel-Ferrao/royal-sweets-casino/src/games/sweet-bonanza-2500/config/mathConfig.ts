import type { WeightedItem } from '../../../core/rng/prng';
import type { WinTier } from '../../../core/types/game';

export const GRID_COLS = 6;
export const GRID_ROWS = 5;
export const MIN_CLUSTER_COUNT = 8;

export const MATH_CONFIG = {
  targetRtp: 96.53,
  maxWinMultiplier: 25_000,

  /** Ante bet multiplies stake by 1.25x and doubles scatter probability */
  anteBetMultiplier: 1.25,

  /** Bonus buy costs as multiples of base bet */
  buyFreeSpinsCostMultiplier: 100,
  buySuperFreeSpinsCostMultiplier: 500,

  /** Free Spins trigger & retrigger rules */
  scattersToTrigger: 4,
  initialFreeSpins: 10,
  scattersToRetrigger: 3,
  retriggerFreeSpins: 5,

  /** Per-cell scatter landing probabilities (max 1 scatter per column) */
  scatterColumnChanceBase: 0.145,
  scatterColumnChanceAnte: 0.225,
  scatterColumnChanceFreeSpin: 0.125,

  /** Multiplier bomb spawn probabilities per newly generated cell during Free Spins */
  bombCellChanceFreeSpin: 0.055,
  bombCellChanceSuperFreeSpin: 0.072,
  maxBombsPerSpin: 6,

  /** Celebration thresholds (multiples of base bet) */
  winTiers: {
    big: 15,
    mega: 40,
    sensational: 100,
  },
} as const;

/**
 * Standard Free Spins multiplier bomb table (2x up to 2500x).
 */
export const STANDARD_BOMB_WEIGHTS: ReadonlyArray<WeightedItem<number>> = [
  { value: 2, weight: 240 },
  { value: 3, weight: 195 },
  { value: 4, weight: 165 },
  { value: 5, weight: 145 },
  { value: 6, weight: 120 },
  { value: 8, weight: 100 },
  { value: 10, weight: 85 },
  { value: 12, weight: 65 },
  { value: 15, weight: 52 },
  { value: 20, weight: 40 },
  { value: 25, weight: 30 },
  { value: 50, weight: 18 },
  { value: 100, weight: 11 },
  { value: 250, weight: 5 },
  { value: 500, weight: 3 },
  { value: 1000, weight: 1.4 },
  { value: 2500, weight: 0.6 },
];

/**
 * Super Free Spins multiplier bomb table (minimum 20x up to 2500x!).
 */
export const SUPER_BOMB_WEIGHTS: ReadonlyArray<WeightedItem<number>> = [
  { value: 20, weight: 290 },
  { value: 25, weight: 220 },
  { value: 50, weight: 150 },
  { value: 100, weight: 85 },
  { value: 250, weight: 34 },
  { value: 500, weight: 15 },
  { value: 1000, weight: 5 },
  { value: 2500, weight: 2.2 },
];

export function classifyWinTier(winAmount: number, baseBet: number): WinTier {
  if (winAmount <= 0 || baseBet <= 0) return 'none';
  const mult = winAmount / baseBet;
  if (mult >= MATH_CONFIG.winTiers.sensational) return 'sensational';
  if (mult >= MATH_CONFIG.winTiers.mega) return 'mega';
  if (mult >= MATH_CONFIG.winTiers.big) return 'big';
  return 'normal';
}
