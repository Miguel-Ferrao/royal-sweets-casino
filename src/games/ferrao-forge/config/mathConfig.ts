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
 * Ferrão Forge math configuration (calibrated via `node scripts/simulateFerraoForge.mjs 400000 100000 ff-calib-final`):
 * - Base Game (400,000 spins): Stratified RTP 96.22% (Base spins 56.89%, Trigger 0.421% / 1 in 237.4, Hit Rate 35.39%)
 * - Bonus Buy 100x (100,000 sessions): Total RTP 95.92% ± 0.38% (Avg payout 95.92x, FS only 93.37x, Avg FS 11.72, Retriggers 0.262)
 * - Max Win Cap: 5,000x total bet (max observed 2,923.60x; 0 cap breaches)
 */
export const FERRAO_FORGE_MATH_CONFIG: FerraoForgeMathConfig = {
  reels: REEL_COUNT,
  rows: ROW_COUNT,
  maxWinMultiplier: MAX_WIN_MULTIPLIER,
  bonusBuyCostMult: BONUS_BUY_COST_MULT,

  // Reels 0 and 4 strictly forbid WILD (weight = 0).
  baseInitialWeights: [
    makeReelTable(BASE_REG_REEL_0, 0, 2.66),
    makeReelTable(BASE_REG_REEL_1, 0.9, 2.66),
    makeReelTable(BASE_REG_REEL_2, 0.9, 2.66),
    makeReelTable(BASE_REG_REEL_3, 0.9, 2.66),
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
 * Blank Free Spins spin end-to-end = dropDuration (620) + 4 * colStagger (280) + fsBetweenSpins (1000) = 1900 ms.
 */
export const FERRAO_FORGE_MOTION_TIMINGS = {
  normal: {
    dropDuration: 620,
    colStagger: 70,
    winHighlight: 640,
    explodeAndHotspot: 450,
    tumbleFall: 520,
    fsBetweenSpins: 1000,
    fsTransitionHold: 1550,
  },
  turbo: {
    dropDuration: 230,
    colStagger: 26,
    winHighlight: 240,
    explodeAndHotspot: 180,
    tumbleFall: 200,
    fsBetweenSpins: 360,
    fsTransitionHold: 620,
  },
} as const;
