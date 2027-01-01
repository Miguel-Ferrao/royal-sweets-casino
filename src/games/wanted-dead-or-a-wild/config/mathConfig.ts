import type { WeightedItem } from '../../../core/rng/prng';
import type { WinTier } from '../../../core/types/game';
import type { PayingSymbolId, VsMultiplier } from './symbols';

/**
 * Wanted Dead or a Wild (Hacksaw Gaming) — calibrated mathematical configuration.
 * Grid: 5×5, 15 fixed paylines, Max Win: 12,500×.
 *
 * Calibrated targets:
 * - Base Game:                96.38% RTP (~19.3% hit rate)
 * - The Great Train Robbery:  96.27% RTP (80× Buy Bonus, 10 FS, sticky wilds, no VS)
 * - Duel at Dawn:             96.33% RTP (200× Buy Bonus, 10 FS, boosted VS DuelReels)
 * - Dead Man's Hand:          96.43% RTP (400× Buy Bonus, Collect + 3 Showdown spins)
 */
export const MATH_CONFIG = {
  maxWinMultiplier: 12_500,
  scattersToTriggerBonus: 3,

  /** Bonus buy costs (× baseBet) */
  buyCostMultiplier: {
    train: 80,
    duel: 200,
    dead: 400,
  },

  /** Target RTPs (%) for documentation & UI metadata */
  targetRtp: {
    base: 96.38,
    train: 96.27,
    duel: 96.33,
    dead: 96.43,
  },

  /** Free Spins counts (no retriggers in any bonus mode) */
  trainFreeSpins: 10,
  duelFreeSpins: 10,

  /** Dead Man's Hand rules */
  deadCollectInitialRespins: 3,
  deadCollectMaxWilds: 20,
  deadCollectMaxMultiplier: 31,
  deadShowdownSpins: 3,
  deadCollectMaxRespinsSafety: 200,

  /**
   * Natural bonus trigger probabilities on a Base Game spin (mutually exclusive).
   * Overall bonus frequency ~1 in 305 spins, matching Hacksaw 4/5 volatility.
   */
  baseBonusTriggerChance: {
    train: 0.0023,
    duel: 0.00075,
    dead: 0.00023,
  },

  /** Scatter count weights when a bonus triggers (natural or bought) — always 3..5. */
  triggerScatterCountWeights: [
    { value: 3, weight: 86 },
    { value: 4, weight: 12 },
    { value: 5, weight: 2 },
  ] as ReadonlyArray<WeightedItem<number>>,

  /**
   * Near-miss scatter placement on non-triggering Base Game spins (0, 1, or 2 scatters of one type).
   * Purely cosmetic suspense (never triggers a bonus since count <= 2).
   */
  baseNonTriggerScatterCountWeights: [
    { value: 0, weight: 82 },
    { value: 1, weight: 14 },
    { value: 2, weight: 4 },
  ] as ReadonlyArray<WeightedItem<number>>,

  /** VS reel count distribution per spin in Base Game (0..5 distinct reels). */
  baseVsCountWeights: [
    { value: 0, weight: 9874.495 },
    { value: 1, weight: 101.1 },
    { value: 2, weight: 19.95 },
    { value: 3, weight: 3.95 },
    { value: 4, weight: 0.455 },
    { value: 5, weight: 0.05 },
  ] as ReadonlyArray<WeightedItem<number>>,

  /** VS reel count distribution per spin in Duel at Dawn (0..5 distinct reels). */
  duelVsCountWeights: [
    { value: 0, weight: 4746.5 },
    { value: 1, weight: 3300 },
    { value: 2, weight: 1830 },
    { value: 3, weight: 114.5 },
    { value: 4, weight: 7 },
    { value: 5, weight: 2 },
  ] as ReadonlyArray<WeightedItem<number>>,

  /** Paying symbol weights for Base Game reels (calibrated for ~19.3% spin hit rate). */
  baseSymbolWeights: [
    { value: '10', weight: 104 },
    { value: 'J', weight: 104 },
    { value: 'Q', weight: 104 },
    { value: 'K', weight: 104 },
    { value: 'A', weight: 104 },
    { value: 'skull', weight: 94 },
    { value: 'outlaw', weight: 94 },
    { value: 'moneyBag', weight: 82 },
    { value: 'whiskey', weight: 82 },
    { value: 'revolver', weight: 70 },
    { value: 'wild', weight: 13 },
  ] as ReadonlyArray<WeightedItem<PayingSymbolId>>,

  /** Paying symbol weights for The Great Train Robbery (no VS; wilds become sticky). */
  trainSymbolWeights: [
    { value: '10', weight: 115 },
    { value: 'J', weight: 115 },
    { value: 'Q', weight: 115 },
    { value: 'K', weight: 115 },
    { value: 'A', weight: 115 },
    { value: 'skull', weight: 82 },
    { value: 'outlaw', weight: 82 },
    { value: 'moneyBag', weight: 66 },
    { value: 'whiskey', weight: 66 },
    { value: 'revolver', weight: 56 },
    { value: 'wild', weight: 59.7 },
  ] as ReadonlyArray<WeightedItem<PayingSymbolId>>,

  /** Paying symbol weights for Duel at Dawn regular cells (before VS placement). */
  duelSymbolWeights: [
    { value: '10', weight: 112 },
    { value: 'J', weight: 112 },
    { value: 'Q', weight: 112 },
    { value: 'K', weight: 112 },
    { value: 'A', weight: 112 },
    { value: 'skull', weight: 84 },
    { value: 'outlaw', weight: 84 },
    { value: 'moneyBag', weight: 68 },
    { value: 'whiskey', weight: 68 },
    { value: 'revolver', weight: 58 },
    { value: 'wild', weight: 22 },
  ] as ReadonlyArray<WeightedItem<PayingSymbolId>>,

  // More regular revolver lines raise the median without awarding extra Wilds.
  // Only Phase 1 supplies Wilds to the Showdown.
  deadShowdownSymbolWeights: [
    { value: '10', weight: 40 },
    { value: 'J', weight: 40 },
    { value: 'Q', weight: 40 },
    { value: 'K', weight: 40 },
    { value: 'A', weight: 40 },
    { value: 'skull', weight: 55 },
    { value: 'outlaw', weight: 55 },
    { value: 'moneyBag', weight: 120 },
    { value: 'whiskey', weight: 120 },
    { value: 'revolver', weight: 450 },
    { value: 'wild', weight: 0 },
  ] as ReadonlyArray<WeightedItem<PayingSymbolId>>,

  /** Weighted DuelReels™ winning multiplier distribution (Base Game). */
  baseVsMultiplierWeights: [
    { value: 2, weight: 235 },
    { value: 3, weight: 205 },
    { value: 4, weight: 160 },
    { value: 5, weight: 120 },
    { value: 6, weight: 75 },
    { value: 7, weight: 55 },
    { value: 8, weight: 40 },
    { value: 9, weight: 30 },
    { value: 10, weight: 30 },
    { value: 20, weight: 18 },
    { value: 25, weight: 13 },
    { value: 50, weight: 10 },
    { value: 100, weight: 9 },
  ] as ReadonlyArray<WeightedItem<VsMultiplier>>,

  /** Weighted DuelReels™ winning multiplier distribution (Duel at Dawn). */
  duelVsMultiplierWeights: [
    { value: 2, weight: 220 },
    { value: 3, weight: 200 },
    { value: 4, weight: 165 },
    { value: 5, weight: 120 },
    { value: 6, weight: 80 },
    { value: 7, weight: 60 },
    { value: 8, weight: 45 },
    { value: 9, weight: 32 },
    { value: 10, weight: 32 },
    { value: 20, weight: 19 },
    { value: 25, weight: 13 },
    { value: 50, weight: 9 },
    { value: 100, weight: 8 },
  ] as ReadonlyArray<WeightedItem<VsMultiplier>>,

  /** Dead Man's Hand Phase 1 (Collect) per-cell drop probabilities on the 5×5 grid. */
  deadCollectCellWildChance: 0.025908,
  deadCollectCellMultChance: 0.002092,

  /** Dead Man's Hand Phase 1 multiplier values added to the Showdown multiplier (capped at 31×). */
  deadCollectMultiplierWeights: [
    { value: 1, weight: 900 },
    { value: 2, weight: 40 },
    { value: 3, weight: 16 },
    { value: 4, weight: 8 },
    { value: 5, weight: 6 },
    { value: 10, weight: 30 },
  ] as ReadonlyArray<WeightedItem<number>>,

  /** Celebration thresholds (multiples of baseBet) */
  winTiers: {
    big: 15,
    mega: 35,
    sensational: 75,
  },
} as const;

export function classifyWinTier(winAmount: number, baseBet: number): WinTier {
  if (winAmount <= 0 || baseBet <= 0) return 'none';
  const mult = winAmount / baseBet;
  if (mult >= MATH_CONFIG.winTiers.sensational) return 'sensational';
  if (mult >= MATH_CONFIG.winTiers.mega) return 'mega';
  if (mult >= MATH_CONFIG.winTiers.big) return 'big';
  return 'normal';
}
