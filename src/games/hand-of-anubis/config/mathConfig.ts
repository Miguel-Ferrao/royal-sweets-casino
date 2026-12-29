import type { WeightedItem } from '../../../core/rng/prng';
import type { WinTier } from '../../../core/types/game';
import type { HighSymbolId, JudgmentBlockKind, SymbolId } from './symbols';

/*
 * Hand of Anubis · 5×6, orthogonal clusters of 5+, round cap 10,000×.
 * RTP target: 96.13%. Natural and bought bonuses use the same session rules.
 * Premium focus applies to the initial grid and refills. Only Green Orbs
 * activate Underworld columns; Judgment starts with five 1× tops.
 */

export const GRID_COLS = 5;
export const GRID_ROWS = 6;
export const MIN_CLUSTER_SIZE = 5;

export const MATH_CONFIG = {
  /** Round win cap (base spin + bonus session), multiple of base bet */
  maxWinMultiplier: 10_000,

  /** Bonus buy costs as multiples of base bet */
  buyUnderworldCostMultiplier: 129,
  buyJudgmentCostMultiplier: 200,

  /** Clamp for Soul Orbs, Underworld column multipliers and Judgment tops */
  maxReelMultiplier: 9_999,
  /** Clamp for a crushed Judgment block: maxReelMultiplier x GRID_ROWS (59,994) */
  judgmentBlockCap: 9_999 * GRID_ROWS,

  /** Safety limits (expected never to be hit) */
  maxCascadesPerSpin: 50,
  judgmentMaxRespins: 300,

  /** Scatters on the final base grid: exactly 3 -> Underworld, 4+ -> Judgment */
  scattersForUnderworld: 3,
  scattersForJudgment: 4,

  /** Underworld free spins */
  underworldInitialFreeSpins: 10,
  greenOrbFreeSpins: 3,
  maxColumnActivations: 5,

  /** Judgment respins (reset value after any non-blank block) */
  judgmentRespins: 3,

  /** Chance per column of 1 Scatter on the initial base grid (max 1 per column) */
  scatterColumnChanceBase: 0.0529,
  /** Chance per spawned cell of a Scatter, only in columns without one */
  scatterSpawnChanceBase: 0.025,

  /**
   * Soul Orbs are base game only (rule of the original Hand of Anubis, design S7): at most
   * 1 `red_orb` and 1 `blue_orb` on the grid during a base spin (initial grid and cascade
   * spawns). While one is on the grid, new cells are drawn from BASE_SYMBOL_WEIGHTS without
   * that orb. The Underworld has no Soul Orbs at all (S11).
   */
  maxRedOrbsOnGrid: 1,
  maxBlueOrbsOnGrid: 1,

  /** Celebration thresholds (multiples of base bet) */
  winTiers: {
    big: 15,
    mega: 35,
    sensational: 75,
    legendary: 150,
  },
} as const;

// One weighted premium per spin gets extra cell weight across the grid and refills.
// The five tables have the same total, so the choice does not bias special frequencies.
export const PREMIUM_FOCUS: ReadonlyArray<WeightedItem<HighSymbolId>> = [
  { value: 'scarab', weight: 24 },
  { value: 'eye_of_ra', weight: 22 },
  { value: 'ankh', weight: 20 },
  { value: 'cobra', weight: 18 },
  { value: 'pharaoh', weight: 16 },
];
export const PREMIUM_EXTRA_WEIGHT = { base: 26.8, underworld: 44.2 };

/** Base game cell weights: paying symbols + Soul Orbs (Scatters are drawn separately). */
export const BASE_SYMBOL_WEIGHTS: ReadonlyArray<WeightedItem<SymbolId>> = [
  { value: 'ten', weight: 43 },
  { value: 'jack', weight: 33 },
  { value: 'queen', weight: 23 },
  { value: 'king', weight: 15 },
  { value: 'ace', weight: 10 },
  { value: 'scarab', weight: 6 },
  { value: 'eye_of_ra', weight: 6 },
  { value: 'ankh', weight: 6 },
  { value: 'cobra', weight: 6 },
  { value: 'pharaoh', weight: 6 },
  { value: 'red_orb', weight: 0.966 },
  { value: 'blue_orb', weight: 1.75 },
];

/**
 * Underworld cell weights (initial grid of each free spin and spawns): the 10 paying symbols,
 * Green Orb and Anubis multiplier only. No Soul Orbs (`red_orb`, `blue_orb`), no Wilds and
 * no Scatters (design S11); column multipliers are the only Underworld multiplier (S12).
 */
export const UNDERWORLD_SYMBOL_WEIGHTS: ReadonlyArray<WeightedItem<SymbolId>> = [
  { value: 'ten', weight: 50 },
  { value: 'jack', weight: 40 },
  { value: 'queen', weight: 32 },
  { value: 'king', weight: 24 },
  { value: 'ace', weight: 18 },
  { value: 'scarab', weight: 3 },
  { value: 'eye_of_ra', weight: 3 },
  { value: 'ankh', weight: 3 },
  { value: 'cobra', weight: 3 },
  { value: 'pharaoh', weight: 3 },
  { value: 'green_orb', weight: 2.35 },
  { value: 'anubis_mult', weight: 0.381 },
  { value: 'epic_anubis_mult', weight: 0.021 },
];

/** Anubis multiplier values in the Underworld (multiplies its column). */
export const UNDERWORLD_MODIFIER_WEIGHTS: ReadonlyArray<WeightedItem<number>> = [
  { value: 2, weight: 65 },
  { value: 3, weight: 24 },
  { value: 4, weight: 7 },
  { value: 5, weight: 3 },
  { value: 10, weight: 1 },
];

/** Block kind dropped into each non-full Judgment column per respin. */
export const JUDGMENT_BLOCK_WEIGHTS: ReadonlyArray<WeightedItem<JudgmentBlockKind>> = [
  { value: 'blank', weight: 78.44 },
  { value: 'skull', weight: 5.5 },
  { value: 'epic_skull', weight: 0.8 },
  { value: 'anubis_skull', weight: 1.245 },
  { value: 'epic_anubis_skull', weight: 0.195 },
  { value: 'ice', weight: 12.1 },
  { value: 'crusher', weight: 1 },
];

/** Skull values (+N to its column top). */
export const SKULL_VALUE_WEIGHTS: ReadonlyArray<WeightedItem<number>> = [
  { value: 1, weight: 20 },
  { value: 2, weight: 28 },
  { value: 3, weight: 24 },
  { value: 4, weight: 14 },
  { value: 5, weight: 10 },
  { value: 10, weight: 3 },
  { value: 25, weight: 0.8 },
  { value: 50, weight: 0.15 },
  { value: 100, weight: 0.05 },
];

/** Epic Skull values (+N to all 5 tops). */
export const EPIC_SKULL_VALUE_WEIGHTS: ReadonlyArray<WeightedItem<number>> = [
  { value: 1, weight: 20 },
  { value: 2, weight: 28 },
  { value: 3, weight: 24 },
  { value: 4, weight: 14 },
  { value: 5, weight: 10 },
  { value: 10, weight: 3 },
  { value: 25, weight: 0.8 },
  { value: 50, weight: 0.15 },
  { value: 100, weight: 0.05 },
];

/** Anubis Skull values (xN on its column top). */
export const ANUBIS_SKULL_VALUE_WEIGHTS: ReadonlyArray<WeightedItem<number>> = [
  { value: 2, weight: 73 },
  { value: 3, weight: 19 },
  { value: 4, weight: 5 },
  { value: 5, weight: 2 },
  { value: 10, weight: 1 },
];

/** Epic Anubis Skull values (xN on all 5 tops). */
export const EPIC_ANUBIS_SKULL_VALUE_WEIGHTS: ReadonlyArray<WeightedItem<number>> = [
  { value: 2, weight: 73 },
  { value: 3, weight: 19 },
  { value: 4, weight: 5 },
  { value: 5, weight: 2 },
  { value: 10, weight: 1 },
];

/** Fixed starting value of the 5 Judgment column top multipliers (always 1x each). */
export const JUDGMENT_INITIAL_TOPS: readonly number[] = [1, 1, 1, 1, 1];

/** Legacy single-value table kept at 1x so Judgment tops always start at [1, 1, 1, 1, 1]. */
export const JUDGMENT_INITIAL_TOP_WEIGHTS: ReadonlyArray<WeightedItem<number>> = [
  { value: 1, weight: 100 },
];

/** Same algorithm as Sweet Bonanza 2500. */
export function classifyWinTier(winAmount: number, baseBet: number): WinTier {
  if (winAmount <= 0 || baseBet <= 0) return 'none';
  const mult = winAmount / baseBet;
  if (mult >= MATH_CONFIG.winTiers.sensational) return 'sensational';
  if (mult >= MATH_CONFIG.winTiers.mega) return 'mega';
  if (mult >= MATH_CONFIG.winTiers.big) return 'big';
  return 'normal';
}
