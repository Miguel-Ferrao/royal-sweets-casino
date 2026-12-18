import type { BoosterType } from './missionsConfig';

export type VipTierId =
  | 'bronze'
  | 'prata'
  | 'ouro'
  | 'platina'
  | 'diamante'
  | 'elite';

export interface VipTierDefinition {
  id: VipTierId;
  name: string;
  minTotalXp: number;
  /** Permanent multiplier applied to Daily Bonus, 2h Refill, and Level-Up coin rewards */
  rewardMultiplier: number;
  /** Extra diamonds awarded on every Level-Up */
  levelUpDiamondBonus: number;
  accentColor: string;
  badgeBg: string;
  badgeBorder: string;
  perks: string[];
}

/**
 * Calibrated VIP Tiers aligned with the demanding SpinArena XP curve:
 * - Bronze:   0 XP (Nível 1)
 * - Prata:    15.000 XP (~Nível 7)
 * - Ouro:     120.000 XP (~Nível 13)
 * - Platina:  750.000 XP (~Nível 21)
 * - Diamante: 3.500.000 XP (~Nível 33)
 * - Elite:    15.000.000 XP (~Nível 51)
 */
export const VIP_TIERS: VipTierDefinition[] = [
  {
    id: 'bronze',
    name: 'Bronze',
    minTotalXp: 0,
    rewardMultiplier: 1.0,
    levelUpDiamondBonus: 0,
    accentColor: '#cd7f32',
    badgeBg: 'from-amber-900/70 to-orange-950/80',
    badgeBorder: 'border-amber-600/50',
    perks: ['Multiplicador 1.0× em Bónus Diários e Recargas', 'Acesso à Roda da Fortuna diária'],
  },
  {
    id: 'prata',
    name: 'Prata',
    minTotalXp: 15_000,
    rewardMultiplier: 1.15,
    levelUpDiamondBonus: 2,
    accentColor: '#cbd5e1',
    badgeBg: 'from-slate-600/70 to-slate-900/85',
    badgeBorder: 'border-slate-300/50',
    perks: ['+15% em Recargas, Bónus Diário e Level-Up', '+2 Diamantes extra por Level-Up'],
  },
  {
    id: 'ouro',
    name: 'Ouro',
    minTotalXp: 120_000,
    rewardMultiplier: 1.35,
    levelUpDiamondBonus: 4,
    accentColor: '#fbbf24',
    badgeBg: 'from-amber-500/40 to-yellow-900/80',
    badgeBorder: 'border-amber-300/60',
    perks: ['+35% em Recargas, Bónus Diário e Level-Up', '+4 Diamantes extra por Level-Up'],
  },
  {
    id: 'platina',
    name: 'Platina',
    minTotalXp: 750_000,
    rewardMultiplier: 1.6,
    levelUpDiamondBonus: 7,
    accentColor: '#38bdf8',
    badgeBg: 'from-sky-500/40 to-slate-900/85',
    badgeBorder: 'border-sky-300/60',
    perks: ['+60% em Recargas, Bónus Diário e Level-Up', '+7 Diamantes extra por Level-Up'],
  },
  {
    id: 'diamante',
    name: 'Diamante',
    minTotalXp: 3_500_000,
    rewardMultiplier: 1.9,
    levelUpDiamondBonus: 10,
    accentColor: '#22d3ee',
    badgeBg: 'from-cyan-400/35 to-blue-950/85',
    badgeBorder: 'border-cyan-300/70',
    perks: ['+90% em Recargas, Bónus Diário e Level-Up', '+10 Diamantes extra por Level-Up'],
  },
  {
    id: 'elite',
    name: 'Elite',
    minTotalXp: 15_000_000,
    rewardMultiplier: 2.25,
    levelUpDiamondBonus: 15,
    accentColor: '#f43f5e',
    badgeBg: 'from-rose-500/45 via-amber-500/35 to-slate-950/90',
    badgeBorder: 'border-amber-300/85',
    perks: ['2.25× em Recargas, Bónus Diário e Level-Up', '+15 Diamantes extra por Level-Up', 'Estatuto Máximo Royal Sweets'],
  },
];

export function getVipTierForXp(totalXp: number): VipTierDefinition {
  let current = VIP_TIERS[0];
  for (const tier of VIP_TIERS) {
    if (totalXp >= tier.minTotalXp) {
      current = tier;
    }
  }
  return current;
}

export function getNextVipTier(totalXp: number): VipTierDefinition | null {
  for (const tier of VIP_TIERS) {
    if (totalXp < tier.minTotalXp) return tier;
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
 * SpinArena-style progressive maximum bet unlocked by player level across ALL slots:
 * - Level 1–4:   1.000
 * - Level 5–9:   2.500
 * - Level 10–14: 10.000
 * - Level 15–19: 25.000
 * - Level 20–29: 50.000
 * - Level 30–39: 100.000
 * - Level 40–49: 250.000
 * - Level 50+:   500.000
 */
export function maxBetForLevel(level: number): number {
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
  const tiers = [
    { unlockLevel: 5, maxBet: 2_500 },
    { unlockLevel: 10, maxBet: 10_000 },
    { unlockLevel: 15, maxBet: 25_000 },
    { unlockLevel: 20, maxBet: 50_000 },
    { unlockLevel: 30, maxBet: 100_000 },
    { unlockLevel: 40, maxBet: 250_000 },
    { unlockLevel: 50, maxBet: 500_000 },
  ];
  for (const t of tiers) {
    if (level < t.unlockLevel) return t;
  }
  return null;
}

/**
 * Balanced Level-Up coin bonus (~10×–25× typical average bet of that tier, capped at 60.000 base).
 * Keeps Level-Up coins meaningful without flooding the economy with millions of free coins.
 */
export function levelUpCoinRewardBase(level: number): number {
  const lvl = Math.max(1, Math.floor(level));
  if (lvl <= 4) return 250 + lvl * 75; // 325..550
  if (lvl <= 9) return 800 + (lvl - 4) * 200; // 1.000..1.800
  if (lvl <= 14) return 2_500 + (lvl - 9) * 500; // 3.000..5.000
  if (lvl <= 19) return 6_000 + (lvl - 14) * 1_000; // 7.000..11.000
  if (lvl <= 29) return 12_500 + (lvl - 19) * 1_250; // 13.750..25.000
  return Math.min(60_000, 27_500 + (lvl - 29) * 1_500); // 29.000..60.000 cap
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
  if (lvl === 5 || lvl === 10 || lvl === 20 || lvl === 40 || lvl === 50) return 'xp_2x';
  return null;
}
