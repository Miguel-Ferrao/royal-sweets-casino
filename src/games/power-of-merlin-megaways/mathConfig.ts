import type { MerlinSymbolId, RegularMerlinSymbolId } from './symbols';

export const MERLIN_REELS = 6;
export const MERLIN_TRACKER_SLOTS = 4; // Over reels 2, 3, 4, 5 (0-based cols 1, 2, 3, 4)
export const MERLIN_MAX_WAYS = 117_649; // 7^6
// Per-spin chance of forcing seven positions on every reel. The normal height roll can still reach the max.
export const MERLIN_MAX_WAYS_CHANCE = {
  base: 0.0005,
  free_spin: 0.0025,
};
export const MERLIN_MAX_WIN_MULTIPLIER = 40_000;
export const MERLIN_BONUS_BUY_MULT = 150;
export const MERLIN_RETRIGGER_SCATTERS = 3;
export const MERLIN_RETRIGGER_SPINS = 4;

/**
 * Vertical row counts per reel (top horizontal tracker adds +1 to reels 2, 3, 4, 5).
 * Reels 1 & 6: 2..7 symbols.
 * Reels 2..5: 2..6 vertical symbols + 1 tracker symbol = 3..7 total positions.
 */
export const OUTER_REEL_HEIGHT_WEIGHTS: { rows: number; weight: number }[] = [
  { rows: 2, weight: 32 },
  { rows: 3, weight: 29 },
  { rows: 4, weight: 19 },
  { rows: 5, weight: 11 },
  { rows: 6, weight: 6 },
  { rows: 7, weight: 3 },
];

export const INNER_REEL_HEIGHT_WEIGHTS: { rows: number; weight: number }[] = [
  { rows: 2, weight: 36 },
  { rows: 3, weight: 30 },
  { rows: 4, weight: 18 },
  { rows: 5, weight: 10 },
  { rows: 6, weight: 6 },
];

/**
 * Official Power of Merlin Megaways Free Spins scatter ladder.
 */
export const SCATTER_FREE_SPINS_TABLE: Record<number, number> = {
  4: 10,
  5: 14,
  6: 18,
  7: 22,
  8: 26,
  9: 30,
};

export function getFreeSpinsForScatters(scatterCount: number): number {
  if (scatterCount < 4) return 0;
  if (scatterCount >= 9) return 30;
  return SCATTER_FREE_SPINS_TABLE[scatterCount] ?? 10;
}

/**
 * Gamble Wheel ladder & fair win probabilities (Pragmatic Play Power of Merlin Megaways).
 */
export const GAMBLE_LADDER_STEPS = [10, 14, 18, 22, 26, 30] as const;

export const GAMBLE_WIN_PROBABILITY: Record<number, number> = {
  10: 0.628,
  14: 0.654,
  18: 0.699,
  22: 0.745,
  26: 0.785,
};

export function getNextGambleSpins(currentSpins: number): number | null {
  const idx = GAMBLE_LADDER_STEPS.indexOf(
    currentSpins as (typeof GAMBLE_LADDER_STEPS)[number]
  );
  if (idx < 0 || idx >= GAMBLE_LADDER_STEPS.length - 1) return null;
  return GAMBLE_LADDER_STEPS[idx + 1];
}

/**
 * Bonus Buy (150x) scatter count distribution (4 to 9 Scatters).
 */
export const BONUS_BUY_SCATTER_WEIGHTS: { count: number; weight: number }[] = [
  { count: 4, weight: 90 },
  { count: 5, weight: 7.5 },
  { count: 6, weight: 1.8 },
  { count: 7, weight: 0.5 },
  { count: 8, weight: 0.15 },
  { count: 9, weight: 0.05 },
];

/**
 * Regular paying symbol weights (tuned via Monte Carlo for ~96.5% RTP, high volatility).
 */
export const BASE_SYMBOL_WEIGHTS: Record<RegularMerlinSymbolId, number> = {
  merlin: 3.4,
  owl: 6.5,
  staff: 9.0,
  potion: 11.5,
  ace: 15.0,
  king: 15.5,
  queen: 16.0,
  jack: 16.5,
  ten: 17.0,
  nine: 17.5,
};

export const FS_SYMBOL_WEIGHTS: Record<RegularMerlinSymbolId, number> = {
  merlin: 4.1,
  owl: 7.4,
  staff: 9.6,
  potion: 12.0,
  ace: 15.2,
  king: 15.6,
  queen: 16.2,
  jack: 16.8,
  ten: 17.4,
  nine: 18.0,
};

/**
 * Per-reel symbol strip multipliers (authentic Megaways reel design):
 * slightly staggers symbol density across reels 1-3 in base game so hit rate sits cleanly
 * around ~35% while Free Spins unleash full non-staggered cascade chains.
 */
export const REEL_STRIP_MULTIPLIERS: Record<RegularMerlinSymbolId, number[]> = {
  merlin: [0.65, 1.0, 1.0, 1.05, 1.05, 1.0],
  owl: [0.85, 1.0, 0.95, 1.05, 1.0, 1.0],
  staff: [0.95, 0.85, 1.05, 1.0, 1.0, 1.0],
  potion: [1.1, 0.85, 0.9, 1.05, 1.0, 1.0],
  ace: [1.35, 0.65, 1.2, 0.85, 1.0, 1.0],
  king: [0.65, 1.35, 0.75, 1.15, 1.0, 1.0],
  queen: [1.3, 0.7, 0.8, 1.2, 1.0, 1.0],
  jack: [0.7, 1.3, 1.2, 0.8, 1.0, 1.0],
  ten: [1.25, 0.75, 1.25, 0.8, 1.0, 1.0],
  nine: [0.75, 1.25, 0.75, 1.25, 1.0, 1.0],
};

export const FS_OUTER_HEIGHT_WEIGHTS: { rows: number; weight: number }[] = [
  { rows: 2, weight: 22 },
  { rows: 3, weight: 26 },
  { rows: 4, weight: 23 },
  { rows: 5, weight: 15 },
  { rows: 6, weight: 9 },
  { rows: 7, weight: 5 },
];

export const FS_INNER_HEIGHT_WEIGHTS: { rows: number; weight: number }[] = [
  { rows: 2, weight: 25 },
  { rows: 3, weight: 28 },
  { rows: 4, weight: 22 },
  { rows: 5, weight: 15 },
  { rows: 6, weight: 10 },
];

/**
 * Special symbol weights per reel cell.
 * - Wild appears on reels 2..6 (vertical & tracker).
 * - Scatter appears on any vertical reel (never on top tracker).
 * - Lightning Bolt appears EXCLUSIVELY on the top horizontal tracker reel!
 */
export const MERLIN_MATH_TUNING = {
  baseWildWeight: 0.45,
  fsWildWeight: 2.85,
  baseTrackerWildWeight: 1.1,
  fsTrackerWildWeight: 6.0,
  baseScatterProbPerCell: 0.029,
  fsScatterProbPerCell: 0.0245,
  baseLightningProbPerTrackerCell: 0.0055,
  fsLightningProbPerTrackerCell: 0.0155,
  tumbleLightningProbPerTrackerCell: 0.0045,
  fsTumbleLightningProbPerTrackerCell: 0.008,
};

export function pickWeighted<T>(
  items: readonly { item: T; weight: number }[],
  rng: () => number
): T {
  let total = 0;
  for (const entry of items) total += entry.weight;
  let roll = rng() * total;
  for (const entry of items) {
    roll -= entry.weight;
    if (roll <= 0) return entry.item;
  }
  return items[items.length - 1].item;
}

export function buildRegularWeightTable(
  weights: Record<RegularMerlinSymbolId, number>
): { item: MerlinSymbolId; weight: number }[] {
  return (Object.keys(weights) as RegularMerlinSymbolId[]).map((sym) => ({
    item: sym,
    weight: weights[sym],
  }));
}
