import type { BoosterType } from './missionsConfig';

export type VipTierId =
  | 'bronze'
  | 'prata'
  | 'ouro'
  | 'platina'
  | 'diamante'
  | 'elite'
  | 'royal'
  | 'imperial'
  | 'soberano';

export interface VipTierDefinition {
  id: VipTierId;
  name: string;
  minTotalXp: number;
  /** Approximate level corresponding to minTotalXp on the real XP curve */
  approxLevel: number;
  /** Permanent multiplier applied to Daily Bonus, 2h Refill, and Level-Up coin rewards */
  rewardMultiplier: number;
  /** Extra diamonds awarded on every Level-Up */
  levelUpDiamondBonus: number;
  /** Continuous cashback fraction accrued on every paid wager (0.01 = 1.0%) */
  rakebackRate: number;
  accentColor: string;
  badgeBg: string;
  badgeBorder: string;
  perks: string[];
}

export interface BetTierMilestone {
  range: string;
  minLevel: number;
  maxBet: number;
}

/**
 * Calibrated 9-Tier VIP Ladder aligned with the real `xpRequiredForLevel` cumulative XP curve:
 * - Bronze:   0 XP (Nível 1)                | 1.0% Rakeback
 * - Prata:    15.000 XP (~Nível 7)          | 1.5% Rakeback
 * - Ouro:     120.000 XP (~Nível 13)        | 2.0% Rakeback
 * - Platina:  750.000 XP (~Nível 21)        | 2.5% Rakeback
 * - Diamante: 3.500.000 XP (~Nível 33)      | 3.0% Rakeback
 * - Elite:    15.000.000 XP (~Nível 51)     | 3.5% Rakeback
 * - Royal:    52.000.000 XP (~Nível 75)     | 4.0% Rakeback
 * - Imperial: 134.000.000 XP (~Nível 100)   | 4.5% Rakeback
 * - Soberano: 500.000.000 XP (~Nível 150)   | 5.0% Rakeback
 */
export const VIP_TIERS: VipTierDefinition[] = [
  {
    id: 'bronze',
    name: 'Bronze',
    minTotalXp: 0,
    approxLevel: 1,
    rewardMultiplier: 1.0,
    levelUpDiamondBonus: 0,
    rakebackRate: 0.01,
    accentColor: '#cd7f32',
    badgeBg: 'from-amber-900/70 to-orange-950/80',
    badgeBorder: 'border-amber-600/50',
    perks: [
      '1.0% Rakeback contínuo em todas as apostas',
      'Multiplicador 1.0× em Bónus Diários e Recargas',
      'Acesso ao Cofre VIP & Roda da Fortuna',
    ],
  },
  {
    id: 'prata',
    name: 'Prata',
    minTotalXp: 15_000,
    approxLevel: 7,
    rewardMultiplier: 1.15,
    levelUpDiamondBonus: 2,
    rakebackRate: 0.015,
    accentColor: '#cbd5e1',
    badgeBg: 'from-slate-600/70 to-slate-900/85',
    badgeBorder: 'border-slate-300/50',
    perks: [
      '1.5% Rakeback contínuo em todas as apostas',
      '+15% em Recargas, Bónus Diário e Level-Up',
      '+2 Diamantes extra por Level-Up',
    ],
  },
  {
    id: 'ouro',
    name: 'Ouro',
    minTotalXp: 120_000,
    approxLevel: 13,
    rewardMultiplier: 1.35,
    levelUpDiamondBonus: 4,
    rakebackRate: 0.02,
    accentColor: '#fbbf24',
    badgeBg: 'from-amber-500/40 to-yellow-900/80',
    badgeBorder: 'border-amber-300/60',
    perks: [
      '2.0% Rakeback contínuo em todas as apostas',
      '+35% em Recargas, Bónus Diário e Level-Up',
      '+4 Diamantes extra por Level-Up',
    ],
  },
  {
    id: 'platina',
    name: 'Platina',
    minTotalXp: 750_000,
    approxLevel: 21,
    rewardMultiplier: 1.6,
    levelUpDiamondBonus: 7,
    rakebackRate: 0.025,
    accentColor: '#38bdf8',
    badgeBg: 'from-sky-500/40 to-slate-900/85',
    badgeBorder: 'border-sky-300/60',
    perks: [
      '2.5% Rakeback contínuo em todas as apostas',
      '+60% em Recargas, Bónus Diário e Level-Up',
      '+7 Diamantes extra por Level-Up',
    ],
  },
  {
    id: 'diamante',
    name: 'Diamante',
    minTotalXp: 3_500_000,
    approxLevel: 33,
    rewardMultiplier: 1.9,
    levelUpDiamondBonus: 10,
    rakebackRate: 0.03,
    accentColor: '#22d3ee',
    badgeBg: 'from-cyan-400/35 to-blue-950/85',
    badgeBorder: 'border-cyan-300/70',
    perks: [
      '3.0% Rakeback contínuo em todas as apostas',
      '+90% em Recargas, Bónus Diário e Level-Up',
      '+10 Diamantes extra por Level-Up',
    ],
  },
  {
    id: 'elite',
    name: 'Elite',
    minTotalXp: 15_000_000,
    approxLevel: 51,
    rewardMultiplier: 2.25,
    levelUpDiamondBonus: 15,
    rakebackRate: 0.035,
    accentColor: '#f43f5e',
    badgeBg: 'from-rose-500/45 via-amber-500/35 to-slate-950/90',
    badgeBorder: 'border-amber-300/85',
    perks: [
      '3.5% Rakeback contínuo em todas as apostas',
      '2.25× em Recargas, Bónus Diário e Level-Up',
      '+15 Diamantes extra por Level-Up',
    ],
  },
  {
    id: 'royal',
    name: 'Royal',
    minTotalXp: 52_000_000,
    approxLevel: 75,
    rewardMultiplier: 2.75,
    levelUpDiamondBonus: 25,
    rakebackRate: 0.04,
    accentColor: '#c084fc',
    badgeBg: 'from-purple-600/50 via-amber-500/30 to-slate-950/92',
    badgeBorder: 'border-purple-400/75',
    perks: [
      '4.0% Rakeback contínuo High Roller',
      '2.75× em Recargas, Bónus Diário e Level-Up',
      '+25 Diamantes extra por Level-Up',
    ],
  },
  {
    id: 'imperial',
    name: 'Imperial',
    minTotalXp: 134_000_000,
    approxLevel: 100,
    rewardMultiplier: 3.5,
    levelUpDiamondBonus: 40,
    rakebackRate: 0.045,
    accentColor: '#ef4444',
    badgeBg: 'from-red-600/50 via-amber-500/35 to-slate-950/92',
    badgeBorder: 'border-red-400/80',
    perks: [
      '4.5% Rakeback contínuo Imperial',
      '3.5× em Recargas, Bónus Diário e Level-Up',
      '+40 Diamantes extra por Level-Up',
    ],
  },
  {
    id: 'soberano',
    name: 'Soberano',
    minTotalXp: 500_000_000,
    approxLevel: 150,
    rewardMultiplier: 5.0,
    levelUpDiamondBonus: 60,
    rakebackRate: 0.05,
    accentColor: '#facc15',
    badgeBg: 'from-amber-400/40 via-slate-900/90 to-black/95',
    badgeBorder: 'border-amber-300/90',
    perks: [
      '5.0% Rakeback contínuo Soberano (Máximo)',
      '5.0× em Recargas, Bónus Diário e Level-Up',
      '+60 Diamantes extra por Level-Up • Estatuto Supremo',
    ],
  },
];

export function getVipTierForXp(totalXp: number, level?: number): VipTierDefinition {
  const effectiveXp =
    typeof level === 'number' && level > 1
      ? Math.max(totalXp, cumulativeXpForLevel(level))
      : totalXp;
  let current = VIP_TIERS[0];
  for (const tier of VIP_TIERS) {
    if (effectiveXp >= tier.minTotalXp) {
      current = tier;
    }
  }
  return current;
}

export function getNextVipTier(totalXp: number, level?: number): VipTierDefinition | null {
  const effectiveXp =
    typeof level === 'number' && level > 1
      ? Math.max(totalXp, cumulativeXpForLevel(level))
      : totalXp;
  for (const tier of VIP_TIERS) {
    if (effectiveXp < tier.minTotalXp) return tier;
  }
  return null;
}

/**
 * Diminishing-returns XP awarded per spin (SpinArena-style soft root curve).
 * Raising the bet 10× yields ~2.82× XP instead of 10×, preventing instant multi-level skips
 * at high stakes or Bonus Buys while still rewarding higher bets meaningfully.
 */
export function xpFromSpinBet(
  bet: number,
  options?: { isFreeSpin?: boolean; isBonusBuy?: boolean }
): number {
  const safeBet = Math.max(1, bet);
  if (options?.isFreeSpin) {
    return Math.max(10, Math.round(4 * Math.pow(safeBet, 0.4)));
  }
  if (options?.isBonusBuy) {
    // Bonus Buy passes total cost (100x / 500x base bet); cap via soft root & 0.45 weight
    return Math.max(25, Math.round(5.5 * Math.pow(safeBet, 0.45)));
  }
  return Math.max(8, Math.round(12 * Math.pow(safeBet, 0.45)));
}

/**
 * Demanding progressive SpinArena XP curve:
 * - Levels 1–4:   fast initial onboarding (first few minutes)
 * - Levels 5–10:  first solid session (~5K to ~25K XP/level)
 * - Levels 10–30: several consistent sessions (~25K to ~295K XP/level)
 * - Levels 50–100: serious medium-term milestones (~930K to ~4.4M XP/level)
 * - Levels 200+:  true long-term SpinArena prestige (~21M+ XP/level)
 */
export function xpRequiredForLevel(level: number): number {
  const lvl = Math.max(1, Math.floor(level));
  if (lvl === 1) return 280;
  if (lvl === 2) return 520;
  if (lvl === 3) return 900;
  if (lvl === 4) return 1_450;
  return Math.floor(140 * Math.pow(lvl, 2.25));
}

/** Cumulative XP required to reach `targetLevel` (with 0 XP progress inside that level). */
export function cumulativeXpForLevel(targetLevel: number): number {
  const target = Math.max(1, Math.floor(targetLevel));
  let sum = 0;
  for (let l = 1; l < target; l++) {
    sum += xpRequiredForLevel(l);
  }
  return sum;
}

/** Derives `{ level, xp }` from a total accumulated XP amount using the calibrated curve. */
export function computeLevelFromTotalXp(totalXp: number): { level: number; xp: number } {
  let remaining = Math.max(0, Math.floor(totalXp));
  let level = 1;
  while (remaining >= xpRequiredForLevel(level)) {
    remaining -= xpRequiredForLevel(level);
    level += 1;
  }
  return { level, xp: remaining };
}

/**
 * Safe migration from the legacy linear XP curve (schema version < 3).
 * Preserves 100% of Coins, Diamonds, and History in `walletStore`; ONLY recalibrates
 * `level`, `xp`, and `totalXp` so players previously inflated to level 40–240+ land in
 * a realistic SpinArena tier (Levels 10–15) with clean progression ahead.
 */
export function recalibrateLegacyProgression(
  legacyLevel: number,
  legacyTotalXp: number
): { level: number; xp: number; totalXp: number } {
  const safeOldLevel = Math.max(1, Math.floor(legacyLevel || 1));
  const safeOldTotalXp = Math.max(0, Math.floor(legacyTotalXp || 0));

  if (safeOldLevel <= 1 && safeOldTotalXp <= 0) {
    return { level: 1, xp: 0, totalXp: 0 };
  }

  if (safeOldLevel > 15) {
    // Map inflated legacy levels (16..500+) smoothly into realistic Nível 10–15
    const targetLevel = Math.min(
      15,
      Math.max(10, Math.round(10 + Math.min(5, Math.log10(Math.max(1, safeOldLevel - 10)) * 2.15)))
    );
    const xpInLevel = Math.round(xpRequiredForLevel(targetLevel) * 0.25);
    const totalXp = cumulativeXpForLevel(targetLevel) + xpInLevel;
    return { level: targetLevel, xp: xpInLevel, totalXp };
  }

  // Levels 1–15: directly recompute level & progress on the new curve from legacy totalXp
  const recomputed = computeLevelFromTotalXp(safeOldTotalXp);
  return {
    level: recomputed.level,
    xp: recomputed.xp,
    totalXp: safeOldTotalXp,
  };
}

/**
 * Complete progressive maximum bet milestones shared across Lobby UI & Slot engines.
 */
export const BET_TIER_MILESTONES: BetTierMilestone[] = [
  { range: 'Nível 1–4', minLevel: 1, maxBet: 1_000 },
  { range: 'Nível 5–9', minLevel: 5, maxBet: 2_500 },
  { range: 'Nível 10–14', minLevel: 10, maxBet: 10_000 },
  { range: 'Nível 15–19', minLevel: 15, maxBet: 25_000 },
  { range: 'Nível 20–29', minLevel: 20, maxBet: 50_000 },
  { range: 'Nível 30–39', minLevel: 30, maxBet: 100_000 },
  { range: 'Nível 40–49', minLevel: 40, maxBet: 250_000 },
  { range: 'Nível 50–74', minLevel: 50, maxBet: 500_000 },
  { range: 'Nível 75–99', minLevel: 75, maxBet: 1_000_000 },
  { range: 'Nível 100–149', minLevel: 100, maxBet: 2_500_000 },
  { range: 'Nível 150–199', minLevel: 150, maxBet: 5_000_000 },
  { range: 'Nível 200+', minLevel: 200, maxBet: 10_000_000 },
];

/**
 * High Roller progressive maximum bet unlocked by player level across ALL slots:
 * - Level 1–4:     1.000
 * - Level 5–9:     2.500
 * - Level 10–14:   10.000
 * - Level 15–19:   25.000
 * - Level 20–29:   50.000
 * - Level 30–39:   100.000
 * - Level 40–49:   250.000
 * - Level 50–74:   500.000
 * - Level 75–99:   1.000.000
 * - Level 100–149: 2.500.000
 * - Level 150–199: 5.000.000
 * - Level 200+:    10.000.000
 */
export function maxBetForLevel(level: number): number {
  if (level >= 200) return 10_000_000;
  if (level >= 150) return 5_000_000;
  if (level >= 100) return 2_500_000;
  if (level >= 75) return 1_000_000;
  if (level >= 50) return 500_000;
  if (level >= 40) return 250_000;
  if (level >= 30) return 100_000;
  if (level >= 20) return 50_000;
  if (level >= 15) return 25_000;
  if (level >= 10) return 10_000;
  if (level >= 5) return 2_500;
  return 1_000;
}

export function nextBetTierInfo(level: number): { unlockLevel: number; maxBet: number } | null {
  for (const m of BET_TIER_MILESTONES) {
    if (m.minLevel > 1 && level < m.minLevel) {
      return { unlockLevel: m.minLevel, maxBet: m.maxBet };
    }
  }
  return null;
}

/**
 * Balanced Level-Up coin bonus that scales seamlessly into High Roller stakes above Level 50:
 * - Levels 1–49: unchanged balanced SpinArena progression
 * - Levels 50+:  `Math.max(legacyBase, maxBetForLevel(level) * 2)` (1M at 50+, 2M at 75+,
 *   5M at 100+, 10M at 150+, 20M at 200+ base before VIP multiplier)
 */
export function levelUpCoinRewardBase(level: number): number {
  const lvl = Math.max(1, Math.floor(level));
  if (lvl <= 4) return 250 + lvl * 75; // 325..550
  if (lvl <= 9) return 800 + (lvl - 4) * 200; // 1.000..1.800
  if (lvl <= 14) return 2_500 + (lvl - 9) * 500; // 3.000..5.000
  if (lvl <= 19) return 6_000 + (lvl - 14) * 1_000; // 7.000..11.000
  if (lvl <= 29) return 12_500 + (lvl - 19) * 1_250; // 13.750..25.000
  const legacyHigh = 27_500 + (lvl - 29) * 1_500;
  if (lvl >= 50) {
    return Math.max(legacyHigh, maxBetForLevel(lvl) * 2);
  }
  return legacyHigh;
}

/** Diamonds remain the prized reward of leveling up alongside occasional Boosters. */
export function levelUpDiamondRewardBase(level: number): number {
  return Math.min(35, 6 + Math.floor(level * 0.6));
}

/**
 * Awards an occasional Booster on Level-Up (every 3rd level + major bet-tier unlock levels)
 * to make leveling feel rewarding without distorting coin balance.
 */
export function levelUpBoosterReward(level: number): BoosterType | null {
  const lvl = Math.max(1, Math.floor(level));
  if (lvl % 6 === 0) return 'coins_50';
  if (lvl % 3 === 0) return 'xp_2x';
  if (
    lvl === 5 ||
    lvl === 10 ||
    lvl === 20 ||
    lvl === 40 ||
    lvl === 50 ||
    lvl === 75 ||
    lvl === 100 ||
    lvl === 150 ||
    lvl === 200
  ) {
    return 'xp_2x';
  }
  return null;
}
