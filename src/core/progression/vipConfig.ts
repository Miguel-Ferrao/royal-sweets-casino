// Re-export calibrated VIP, XP, Max Bet, and Level-Up economy from progressionConfig.ts
// to preserve full backwards compatibility across all imports.
export {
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
  recalibrateLegacyProgression,
  xpFromSpinBet,
  xpRequiredForLevel,
  type VipTierDefinition,
  type VipTierId,
} from './progressionConfig';
