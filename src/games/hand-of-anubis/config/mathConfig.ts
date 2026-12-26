import type { WeightedItem } from '../../../core/rng/prng';
import type { WinTier } from '../../../core/types/game';
import type { JudgmentBlockKind, SymbolId } from './symbols';

/*
 * Hand of Anubis (5x6 Cluster Pays + cascades, Soul Orbs, Underworld, Judgment).
 *
 * Calibration (task 8), measured with `node scripts/simulateHandOfAnubis.mjs <base> <buys>`,
 * seed `hoa-calib-1`, base bet 1. Target band 95.5%–96.8% (design S30).
 *
 * Epic modifiers, cap 10,000x. Underworld normal/epic weights 1.047/0.10.
 * Judgment skull/epic skull 4.98/0.65, epic Anubis 0.25. Crusher needs two blocks.
 * - 100k base / 20k per buy: base stratified 96.16% (direct 94.42% +/- 6.10 pp),
 *   Underworld 95.82%, Judgment 96.31%.
 * - 1M base / 100k per buy: base stratified 95.96% (direct 93.16% +/- 1.98 pp),
 *   Underworld 96.49% +/- 0.93 pp, Judgment 96.06% +/- 0.99 pp. No safety limits hit.
 * - 20M natural rounds (same seed, indices 0..19,999,999 in 1M batches): direct
 *   96.77% +/- 0.52 pp, stratified 95.85% using 45,319 UW / 1,805 JD and 100k buy means.
 * - Sessions with epic symbols per 100 buys: UW Anubis 25.93, JD skull 45.04, JD Anubis 23.07.
 *
 * Earlier measurements and tuning history follow.
 *
 * Previous run: 1,000,000 base rounds + 50,000 sessions per buy (255 s in total):
 * - Base RTP: stratified 95.86% ± 1.30 pp; direct 93.74% ± 1.91 pp (0.92 SE below the band).
 *   Split: base spin 66.09% ± 1.08 pp, natural Underworld 28.07%, natural Judgment 1.69%.
 * - Hit frequency: 30.96%. Cascades per base spin: 0.409 (max 12).
 * - Natural Underworld: 1 in 441 (2,268). Natural Judgment: 1 in 11,364 (88).
 * - Buy Underworld (129x): 96.14% ± 1.28 pp; 18.16 free spins and 2.72 activations per session.
 * - Buy Judgment (200x): 96.13% ± 1.11 pp; 25.98 respins per session; endReason
 *   respins_exhausted 99.8%, grid_full 0.1%, max_win 0.1%.
 * - Max Win (10,000x): base 0 in 1,000,000; Buy Underworld 1 in 3,125; Buy Judgment 1 in 1,667.
 * - Biggest win: base round 4,934.10x (base spin 2,384.00x); both buys reached 10,000x.
 * - Safety limits (maxCascadesPerSpin, judgmentMaxRespins): never hit.
 *
 * Default run (100,000 base rounds + 20,000 sessions per buy, 68 s): base stratified
 * 96.16% ± 3.70 pp, direct 92.43% ± 4.73 pp (0.65 SE below the band), hit 30.81%,
 * Underworld 1 in 485, Judgment 1 in 9,091, Buy Underworld 95.82% ± 2.02 pp,
 * Buy Judgment 96.12% ± 1.74 pp, Max Win 0 / 1 in 2,857 / 1 in 1,667, biggest base round 1,275.65x.
 *
 * What was tuned (rules in engine/ unchanged). The initial weights gave base ≈ 6% (hit 12%),
 * Buy Underworld ≈ 1% and Buy Judgment ≈ 52%. The base game and the Underworld now have their
 * own paying-symbol tables, concentrated on the low symbols so 5+ clusters are common on the
 * 5x6 grid (hit 12% → 31%); Soul Orb weights went up (red 0.6 → 1.95, blue 0.8 → 2.4) and the
 * paytable was raised within the Requirement 4 bounds (see symbols.ts). The Underworld relies
 * on many removed symbols to grow the columns, so its table is even more concentrated, with
 * more Green Orbs (0.5 → 1.5) and Anubis multipliers (0.8 → 1.59). Scatters: 0.075 → 0.05 per
 * column on the initial grid and 0.01 → 0.025 per spawned cell, for Underworld ≈ 1 in 450.
 * Judgment: more Ice (5 → 9.4) and Skulls (4.5 → 5.5), higher initial tops, fewer Anubis Skulls
 * (2.2 → 1.5, epic 0.2 → 0.1), and thinner tails on the x10 and +25/+50/+100 values, which
 * raised the mean session (103x → 192x) while keeping Max Win rare (about 1 in 1,700 buys).
 * Natural Judgment stays near 1 in 10,000: with at most 1 Scatter per column, P(4+) / P(3) is
 * about p / (2(1 − p)) for a per-column chance p, so a 1 in 800–3,000 Judgment would need an
 * Underworld far more frequent than 1 in 200; it only adds ≈ 1.7% to the base RTP.
 *
 * Active-column `green_orb` fix recalibration (`hoa-calib-1`): excluding `green_orb` on already
 * active Underworld columns removed dead blockers and raised Buy Underworld to 100.41% ± 1.36 pp
 * (50,000 buys). Lowering `anubis_mult` weight slightly (1.59 → 1.53) restored the target band:
 * - Buy Underworld (129x, 50,000 sessions): 96.13% ± 1.25 pp (mean 123.76x, 18.16 FS, 2.72
 *   activations, Max Win 1 in 3,571).
 * - Default run (100,000 base + 20,000 per buy): base stratified 95.96% ± 3.69 pp (direct
 *   92.77% ± 5.16 pp, hit 30.81%), Buy Underworld 95.06% ± 1.88 pp (0.23 SE), Buy Judgment
 *   96.12% ± 1.74 pp. Safety limits: 0.
 *
 * Fixed Judgment initial tops `[1, 1, 1, 1, 1]` recalibration (`hoa-calib-1`): removing the
 * random initial tops (mean 2.65x) lowered Buy Judgment to 74.89% ± 1.52 pp (20,000 buys).
 * Raising `skull` (5.5 → 6.0) and `epic_skull` (0.4 → 0.55), with `blank` 81.7 → 81.05,
 * restored the target band while keeping `[1, 1, 1, 1, 1]` at start and the 10,000x cap:
 * - Buy Judgment (200x, 100,000 sessions): 96.28% ± 0.81 pp (mean 192.56x, 27.94 respins,
 *   grid_full 0.2%, Max Win 1 in 1,449).
 * - Default run (100,000 base + 20,000 per buy): base stratified 95.97% ± 3.69 pp (direct
 *   92.75% ± 5.17 pp, hit 30.81%), Buy Underworld 95.06% ± 1.88 pp (0.23 SE), Buy Judgment
 *   96.54% ± 1.80 pp. Safety limits: 0.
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
  scatterColumnChanceBase: 0.05,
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
    mega: 40,
    sensational: 100,
  },
} as const;

/** Base game cell weights: paying symbols + Soul Orbs (Scatters are drawn separately). */
export const BASE_SYMBOL_WEIGHTS: ReadonlyArray<WeightedItem<SymbolId>> = [
  { value: 'ten', weight: 40 },
  { value: 'jack', weight: 34 },
  { value: 'queen', weight: 28 },
  { value: 'king', weight: 22 },
  { value: 'ace', weight: 17 },
  { value: 'scarab', weight: 10 },
  { value: 'eye_of_ra', weight: 8 },
  { value: 'ankh', weight: 6 },
  { value: 'cobra', weight: 5 },
  { value: 'pharaoh', weight: 4 },
  { value: 'red_orb', weight: 1.95 },
  { value: 'blue_orb', weight: 2.4 },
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
  { value: 'scarab', weight: 10 },
  { value: 'eye_of_ra', weight: 7 },
  { value: 'ankh', weight: 5 },
  { value: 'cobra', weight: 4 },
  { value: 'pharaoh', weight: 3 },
  { value: 'green_orb', weight: 1.5 },
  { value: 'anubis_mult', weight: 1.047 },
  { value: 'epic_anubis_mult', weight: 0.10 },
];

/** Anubis multiplier values in the Underworld (multiplies its column). */
export const UNDERWORLD_MODIFIER_WEIGHTS: ReadonlyArray<WeightedItem<number>> = [
  { value: 2, weight: 50 },
  { value: 3, weight: 25 },
  { value: 4, weight: 12 },
  { value: 5, weight: 8 },
  { value: 10, weight: 5 },
];

/** Block kind dropped into each non-full Judgment column per respin. */
export const JUDGMENT_BLOCK_WEIGHTS: ReadonlyArray<WeightedItem<JudgmentBlockKind>> = [
  { value: 'blank', weight: 81.05 },
  { value: 'skull', weight: 4.98 },
  { value: 'epic_skull', weight: 0.65 },
  { value: 'anubis_skull', weight: 1.5 },
  { value: 'epic_anubis_skull', weight: 0.25 },
  { value: 'ice', weight: 9.4 },
  { value: 'crusher', weight: 1.4 },
];

/** Skull values (+N to its column top). */
export const SKULL_VALUE_WEIGHTS: ReadonlyArray<WeightedItem<number>> = [
  { value: 1, weight: 30 },
  { value: 2, weight: 25 },
  { value: 3, weight: 18 },
  { value: 4, weight: 10 },
  { value: 5, weight: 8 },
  { value: 10, weight: 5 },
  { value: 25, weight: 2 },
  { value: 50, weight: 0.6 },
  { value: 100, weight: 0.2 },
];

/** Epic Skull values (+N to all 5 tops). */
export const EPIC_SKULL_VALUE_WEIGHTS: ReadonlyArray<WeightedItem<number>> = [
  { value: 1, weight: 30 },
  { value: 2, weight: 25 },
  { value: 3, weight: 18 },
  { value: 4, weight: 10 },
  { value: 5, weight: 8 },
  { value: 10, weight: 5 },
  { value: 25, weight: 2 },
  { value: 50, weight: 0.6 },
  { value: 100, weight: 0.2 },
];

/** Anubis Skull values (xN on its column top). */
export const ANUBIS_SKULL_VALUE_WEIGHTS: ReadonlyArray<WeightedItem<number>> = [
  { value: 2, weight: 60 },
  { value: 3, weight: 25 },
  { value: 4, weight: 9 },
  { value: 5, weight: 5 },
  { value: 10, weight: 1 },
];

/** Epic Anubis Skull values (xN on all 5 tops). */
export const EPIC_ANUBIS_SKULL_VALUE_WEIGHTS: ReadonlyArray<WeightedItem<number>> = [
  { value: 2, weight: 60 },
  { value: 3, weight: 25 },
  { value: 4, weight: 9 },
  { value: 5, weight: 5 },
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
