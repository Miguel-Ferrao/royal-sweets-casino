import type { SymbolId } from './symbols';

export const REEL_COUNT = 5;
export const ROW_COUNT = 3;

export const MAX_WIN_MULTIPLIER = 5000;
export const BONUS_BUY_COST_MULT = 100;

/** WILD is restricted strictly to reels 2, 3, and 4 (0-based indices 1, 2, 3). */
export const WILD_ALLOWED_REELS: readonly number[] = [1, 2, 3] as const;

export type PaylineDef = readonly [number, number, number, number, number];

/**
 * Exact 20 fixed paylines (5 reels x 3 rows; 0 = top, 1 = middle, 2 = bottom).
 */
export const PAYLINES: readonly PaylineDef[] = [
  [1, 1, 1, 1, 1], // 1
  [0, 0, 0, 0, 0], // 2
  [2, 2, 2, 2, 2], // 3
  [0, 1, 2, 1, 0], // 4
  [2, 1, 0, 1, 2], // 5
  [1, 0, 0, 0, 1], // 6
  [1, 2, 2, 2, 1], // 7
  [0, 0, 1, 2, 2], // 8
  [2, 2, 1, 0, 0], // 9
  [1, 2, 1, 0, 1], // 10
  [1, 0, 1, 2, 1], // 11
  [0, 1, 1, 1, 0], // 12
  [2, 1, 1, 1, 2], // 13
  [0, 1, 0, 1, 0], // 14
  [2, 1, 2, 1, 2], // 15
  [1, 1, 0, 1, 1], // 16
  [1, 1, 2, 1, 1], // 17
  [0, 0, 2, 0, 0], // 18
  [2, 2, 0, 2, 2], // 19
  [0, 2, 2, 2, 0], // 20
] as const;

export type ReelWeightTable = Readonly<Record<SymbolId, number>>;
export type FiveReelWeights = readonly [
  ReelWeightTable,
  ReelWeightTable,
  ReelWeightTable,
  ReelWeightTable,
  ReelWeightTable,
];

export interface FerraoForgeMathConfig {
  readonly reels: number;
  readonly rows: number;
  readonly maxWinMultiplier: number;
  readonly bonusBuyCostMult: number;
  readonly baseInitialWeights: FiveReelWeights;
  readonly baseRefillWeights: FiveReelWeights;
  readonly freeSpinsInitialWeights: FiveReelWeights;
  readonly freeSpinsRefillWeights: FiveReelWeights;
  /** Weighted distribution for 3, 4, or 5 BONUS symbols on Bonus Buy (100x). */
  readonly bonusBuyScatterWeights: Readonly<Record<3 | 4 | 5, number>>;
}

function makeReelTable(
  regular: Omit<ReelWeightTable, 'wild' | 'bonus'>,
  wild: number,
  bonus: number,
): ReelWeightTable {
  return { ...regular, wild, bonus };
}

const BASE_REG_REEL_0 = {
  nexo_crm: 4.2,
  nexo_proposta: 5.2,
  nexo_hub: 8.6,
  nexo_wallet: 23.0,
  nexo_connect: 13.0,
  nexo_growth: 33.0,
  nexo_lite: 13.0,
} as const;

const BASE_REG_REEL_1 = {
  nexo_crm: 4.2,
  nexo_proposta: 5.2,
  nexo_hub: 8.6,
  nexo_wallet: 13.0,
  nexo_connect: 23.0,
  nexo_growth: 13.0,
  nexo_lite: 33.0,
} as const;

const BASE_REG_REEL_2 = {
  nexo_crm: 4.2,
  nexo_proposta: 5.2,
  nexo_hub: 8.6,
  nexo_wallet: 18.0,
  nexo_connect: 18.0,
  nexo_growth: 23.0,
  nexo_lite: 23.0,
} as const;

const BASE_REG_REEL_3 = {
  nexo_crm: 4.2,
  nexo_proposta: 5.2,
  nexo_hub: 8.6,
  nexo_wallet: 18.0,
  nexo_connect: 18.0,
  nexo_growth: 23.0,
  nexo_lite: 23.0,
} as const;

const BASE_REG_REEL_4 = {
  nexo_crm: 4.2,
  nexo_proposta: 5.2,
  nexo_hub: 8.6,
  nexo_wallet: 18.0,
  nexo_connect: 18.0,
  nexo_growth: 23.0,
  nexo_lite: 23.0,
} as const;

const FS_REG = {
  nexo_crm: 7.3,
  nexo_proposta: 8.3,
  nexo_hub: 9.8,
  nexo_wallet: 12.3,
  nexo_connect: 12.3,
  nexo_growth: 25,
  nexo_lite: 25,
} as const;

/**
 * Real payouts including natural triggers, retriggers and the 5,000× cap.
 * node scripts/simulateFerraoForge.mjs 200000 30000 ff-calib-1
 * Base 96.49%, Bonus Buy 100× 96.03%.
 * Independent validation (4000000 180000 ff-validation):
 * Base 96.43% ± 0.48 pp, trigger 1 in 237.1. Buy 96.47% ± 0.29 pp.
 */
export const FERRAO_FORGE_MATH_CONFIG: FerraoForgeMathConfig = {
  reels: REEL_COUNT,
  rows: ROW_COUNT,
  maxWinMultiplier: MAX_WIN_MULTIPLIER,
  bonusBuyCostMult: BONUS_BUY_COST_MULT,

  // Reels 0 and 4 strictly forbid WILD (weight = 0).
  baseInitialWeights: [
    makeReelTable(BASE_REG_REEL_0, 0, 2.66),
    makeReelTable(BASE_REG_REEL_1, 1.28, 2.66),
    makeReelTable(BASE_REG_REEL_2, 1.28, 2.66),
    makeReelTable(BASE_REG_REEL_3, 1.28, 2.66),
    makeReelTable(BASE_REG_REEL_4, 0, 2.66),
  ],
  baseRefillWeights: [
    makeReelTable(BASE_REG_REEL_0, 0, 1.01),
    makeReelTable(BASE_REG_REEL_1, 0.75, 1.01),
    makeReelTable(BASE_REG_REEL_2, 0.75, 1.01),
    makeReelTable(BASE_REG_REEL_3, 0.75, 1.01),
    makeReelTable(BASE_REG_REEL_4, 0, 1.01),
  ],

  // Special Free Spins reels (persistent Hot Spots accumulate across all spins)
  freeSpinsInitialWeights: [
    makeReelTable(FS_REG, 0, 4.97),
    makeReelTable(FS_REG, 10.2, 4.97),
    makeReelTable(FS_REG, 10.2, 4.97),
    makeReelTable(FS_REG, 10.2, 4.97),
    makeReelTable(FS_REG, 0, 4.97),
  ],
  freeSpinsRefillWeights: [
    makeReelTable(FS_REG, 0, 2.25),
    makeReelTable(FS_REG, 8.475, 2.25),
    makeReelTable(FS_REG, 8.475, 2.25),
    makeReelTable(FS_REG, 8.475, 2.25),
    makeReelTable(FS_REG, 0, 2.25),
  ],

  bonusBuyScatterWeights: {
    3: 93,
    4: 6.2,
    5: 0.8,
  },
};

/**
 * Calibrated normal-mode pacing budgets (ms) reserved for the Ferrão Forge UI layer.
 * Blank Free Spins spin end-to-end = dropDuration (740) + 4 * colStagger (360) + fsBetweenSpins (1200) = 2300 ms.
 */
export const FERRAO_FORGE_MOTION_TIMINGS = {
  normal: {
    dropDuration: 740,
    colStagger: 90,
    winHighlight: 800,
    explodeAndHotspot: 580,
    tumbleFall: 620,
    fsBetweenSpins: 1200,
    fsTransitionHold: 2000,
    fsRetriggerHold: 1800,
    fsSummaryHold: 1450,
  },
  turbo: {
    dropDuration: 240,
    colStagger: 28,
    winHighlight: 260,
    explodeAndHotspot: 200,
    tumbleFall: 220,
    fsBetweenSpins: 380,
    fsTransitionHold: 680,
    fsRetriggerHold: 620,
    fsSummaryHold: 480,
  },
} as const;
