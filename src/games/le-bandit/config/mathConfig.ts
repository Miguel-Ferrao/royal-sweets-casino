/**
 * Le Bandit (Hacksaw Gaming faithful 6x5 Cluster Pays + Super Cascade + Golden Squares)
 * Historical base-game calibration: 500,000 spins. Bonus purchase RTP is calibrated separately.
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
  bonusHuntCostMultiplier: 3, // 5x chance of bonus (toggleable per spin)
  rainbowFeatureCostMultiplier: 50, // Guarantees >= 1 Rainbow on the spin
  buyLuckCostMultiplier: 100, // 3 Scatters (Luck of the Bandit, 8 FS)
  buyGlittersCostMultiplier: 250, // 4 Scatters (All That Glitters Is Gold, 12 FS)
  buyTreasureCostMultiplier: 4299, // 5 Scatters: 100,000 buys, mean 4141.342676x, RTP 96.3327%

  /** Scatter landing probabilities (exact scatter count distribution per initial spin) */
  baseScatterProbs: {
    s5: 0.00005, // 5 Scatters -> Treasure at the End of the Rainbow
    s4: 0.00048, // 4 Scatters -> All That Glitters Is Gold
    s3: 0.0031,  // 3 Scatters -> Luck of the Bandit (~1 in 275 base spins total)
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
  rainbowChanceBase: 0.068,
  // All Free Spins modes have a guaranteed Rainbow.

  /** Golden Square reveal category weights */
  revealWeightsStandard: {
    coin_bronze: 822,
    coin_silver: 132,
    coin_gold: 13,
    clover: 22,
    pot: 11,
  },
  /** Treasure at the End of the Rainbow: NO Bronze Coins! */
  revealWeightsNoBronze: {
    coin_bronze: 0,
    coin_silver: 892,
    coin_gold: 58,
    clover: 34,
    pot: 16,
  },

  /** Sub-value weights inside each coin & clover tier */
  bronzeWeights: [30, 26, 20, 12, 7, 5] as const, // 0.2, 0.5, 1, 2, 3, 4
  // Keep the relative weights of the four integer bronze values in Free Spins.
  bonusBronzeWeights: [0, 0, 20, 12, 7, 5] as const,
  silverWeights: [50, 28, 14, 8] as const,        // 5, 10, 15, 20
  goldWeights: [60, 24, 10, 4.5, 1.5] as const,   // 25, 50, 100, 250, 500
  cloverWeights: [50, 26, 13, 8, 3] as const,     // 2, 3, 4, 5, 10
};
