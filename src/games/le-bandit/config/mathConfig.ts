/**
 * Le Bandit (Hacksaw Gaming faithful 6x5 Cluster Pays + Super Cascade + Golden Squares)
 * See tests/calibration-results.json for conditional means by scatter count.
 */

export const LE_BANDIT_COLS = 6;
export const LE_BANDIT_ROWS = 5;
export const LE_BANDIT_MIN_CLUSTER = 5;
export const LE_BANDIT_MAX_WIN_MULT = 10_000;

export const BRONZE_COIN_VALUES = [0.2, 0.5, 1, 2, 3, 4] as const;
export const SILVER_COIN_VALUES = [5, 10, 15, 20] as const;
export const GOLD_COIN_VALUES = [25, 50, 100, 250, 500] as const;
export const CLOVER_MULTIPLIERS = [2, 3, 4, 5, 10] as const;

export const LE_BANDIT_MATH_CONFIG = {
  targetRtp: 96.34,
  /** Bonus Buy / FeatureSpins cost multipliers */
  bonusHuntCostMultiplier: 2.67, // 5x chance of bonus (toggleable per spin); RTP 96.41%
  rainbowFeatureCostMultiplier: 38.01, // Guarantees >= 1 Rainbow on the spin; RTP 96.34%
  buyLuckCostMultiplier: 85.36, // 50,000 buys: mean 82.2340x; RTP 96.3379%
  buyGlittersCostMultiplier: 209.52, // 50,000 buys: mean 201.8522x; RTP 96.3403%
  buyTreasureCostMultiplier: 4433, // 50,000 buys: mean 4270.2822x; RTP 96.3294%

  /** Scatter landing probabilities (exact scatter count distribution per initial spin) */
  baseScatterProbs: {
    // Preserve the relative frequency of natural bonuses while scaling their combined
    // contribution to the 96.34% target with Pot-by-Pot Golden Squares & Rainbow guarantee.
    s5: 0.0000356943, // 5 Scatters
    s4: 0.0003426651, // 4 Scatters
    s3: 0.0022130453, // 3 Scatters; all bonus triggers combined ~1 in 386 spins
    s2: 0.052,   // 2 Scatters (tease / anticipation!)
    s1: 0.14,
  },
  bonusHuntScatterMultiplier: 5.0,

  /** Free Spins retrigger scatter probabilities per spin */
  fsRetriggerProbs: {
    s4: 0.0045, // +4 spins (+ upgrade if in Luck of the Bandit!)
    s3: 0.016,  // +4 spins
    s2: 0.075,  // +2 spins
  },

  /** Rainbow probability per spin (at most 1 Rainbow on grid) */
  ordinaryWildWeight: 68,
  rainbowChanceBase: 0.364,
  rainbowChanceLuck: 0.22,
  rainbowChanceGlitters: 0.16,

  /** Golden Square reveal category weights */
  // Frequent base reveals use smaller coins. Paid features retain their own tables.
  revealWeightsBase: {
    coin_bronze: 992, coin_silver: 3, coin_gold: 0.3, clover: 4, pot: 0.7,
  },
  // The paid Rainbow spin guarantees a cluster and has no retriggers.
  revealWeightsRainbow: {
    coin_bronze: 824, coin_silver: 131, coin_gold: 13, clover: 22, pot: 10,
  },
  revealWeightsStandard: {
    coin_bronze: 823,
    coin_silver: 132,
    coin_gold: 13,
    clover: 22,
    pot: 10,
  },
  /** Treasure at the End of the Rainbow: NO Bronze Coins! */
  revealWeightsNoBronze: {
    coin_bronze: 0,
    coin_silver: 893,
    coin_gold: 58,
    clover: 34,
    pot: 15,
  },

  /** Sub-value weights inside each coin & clover tier */
  bronzeWeights: [50, 33, 11, 4.5, 1, 0.5] as const, // 0.2, 0.5, 1, 2, 3, 4
  // Keep the relative weights of the four integer bronze values in Free Spins.
  bonusBronzeWeights: [0, 0, 20, 12, 7, 5] as const,
  silverWeights: [50, 28, 14, 8] as const,        // 5, 10, 15, 20
  goldWeights: [60, 24, 10, 4.5, 1.5] as const,   // 25, 50, 100, 250, 500
  cloverWeights: [50, 26, 13, 8, 3] as const,     // 2, 3, 4, 5, 10
};
