// Re-export calibrated VIP, XP, Max Bet, and Level-Up economy from progressionConfig.ts
// to preserve full backwards compatibility across all imports.
export {
  BET_TIER_MILESTONES,
  VIP_TIERS,
  computeLevelFromTotalXp,
  cumulativeXpForLevel,
  getNextVipTier,
  getVipTierForXp,
  levelUpBoosterReward,
  levelUpCoinRewardBase,
  levelUpDiamondRewardBase,
  maxBetForLevel,
  nextBetTierInfo,
  benefits, shopPrice, spinXpFactor, missionReward,
  xpFromSpinBet,
  xpRequiredForLevel,
  type BetTierMilestone,
  type VipTierDefinition,
  type VipTierId,
} from './progressionConfig';
