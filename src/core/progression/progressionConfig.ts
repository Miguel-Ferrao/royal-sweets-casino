import { DAILY_STREAK_REWARDS, type BoosterType } from './missionsConfig';
import { roundCoinAmount } from '../roundCoins.ts';

export type VipTierId =
  | 'bronze'
  | 'prata'
  | 'ouro'
  | 'platina'
  | 'diamante'
  | 'elite'
  | 'royal'
  | 'imperial'
  | 'soberano'
  | 'mitico'
  | 'celestial'
  | 'lenda';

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

export function benefits(level: number) {
  return {
    freeSpins: level >= 200 ? 3 : level >= 125 ? 2 : 1,
    discount: level >= 200 ? 20 : level >= 125 ? 10 : 0,
    weekly: level >= 150,
    legend: level >= 250,
  };
}

export function shopPrice(amount: number, level: number) {
  return Math.round((amount * (100 - benefits(level).discount)) / 100);
}

// Preserve historical XP thresholds. Ease future progress gradually from 101 to 200.
export function spinXpFactor(level: number) {
  return 1 + Math.min(100, Math.max(0, level - 100)) / 100;
}

function prestige(
  id: VipTierId,
  name: string,
  approxLevel: number,
  rewardMultiplier: number,
  rakebackRate: number,
  accentColor: string
): VipTierDefinition {
  const { freeSpins, discount, weekly, legend } = benefits(approxLevel);
  return {
    id,
    name,
    approxLevel,
    minTotalXp: cumulativeXpForLevel(approxLevel),
    rewardMultiplier,
    rakebackRate,
    accentColor,
    levelUpDiamondBonus: 60,
    badgeBg: 'from-indigo-900/60 via-slate-900 to-black/90',
    badgeBorder: 'border-amber-300/70',
    perks: [
      `${freeSpins} giros grátis/dia · −${discount}% na Loja VIP`,
      `${rewardMultiplier}× na Roda, missões, desafios e bónus · +60 ◆ por nível`,
      ...(weekly ? ['Voucher de bónus semanal'] : []),
      ...(legend ? ['Insígnia exclusiva e prémio diário'] : []),
    ],
  };
}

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
  prestige('soberano', 'Soberano', 125, 5, 0.055, '#facc15'),
  prestige('mitico', 'Mítico', 150, 8, 0.065, '#c084fc'),
  prestige('celestial', 'Celestial', 200, 15, 0.08, '#67e8f9'),
  prestige('lenda', 'Lenda Ferrão', 250, 25, 0.095, '#ff8b60'),
];

export function getVipTierForXp(totalXp: number, level?: number): VipTierDefinition {
  const last = VIP_TIERS[VIP_TIERS.length - 1];
  // High stakes can cross thousands of levels. The last prestige tier is level-based.
  if (level && level >= last.approxLevel) return last;
  const effectiveXp = Math.max(totalXp, cumulativeXpForLevel(level ?? 1));
  let current = VIP_TIERS[0];
  for (const tier of VIP_TIERS) {
    if (
      level && tier.approxLevel >= 125 ? level >= tier.approxLevel : effectiveXp >= tier.minTotalXp
    )
      current = tier;
  }
  return current;
}

export function getNextVipTier(totalXp: number, level?: number) {
  return VIP_TIERS[VIP_TIERS.indexOf(getVipTierForXp(totalXp, level)) + 1] ?? null;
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
  if (lvl === 1) return 600;
  if (lvl === 2) return 1_100;
  if (lvl === 3) return 1_800;
  if (lvl === 4) return 2_900;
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
 * Historical reward bases for VIP benefits only. Never restrict playable stakes.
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
  { range: 'Nível 100–124', minLevel: 100, maxBet: 2_500_000 },
  { range: 'Nível 125–149', minLevel: 125, maxBet: 25_000_000 },
  { range: 'Nível 150–199', minLevel: 150, maxBet: 100_000_000 },
  { range: 'Nível 200–249', minLevel: 200, maxBet: 500_000_000 },
  { range: 'Nível 250+', minLevel: 250, maxBet: 2_500_000_000 },
];

export function maxBetForLevel(level: number): number {
  return BET_TIER_MILESTONES.reduce(
    (limit, tier) => (level >= tier.minLevel ? tier.maxBet : limit),
    1000
  );
}

export function missionReward(
  m: { rewardCoins: number; rewardDiamonds: number },
  state: { level: number; totalXp: number; getActiveCoinMultiplier(): number }
) {
  const factor = getVipTierForXp(state.totalXp, state.level).rewardMultiplier;
  const floor = state.level >= 50 ? maxBetForLevel(state.level) : 0;
  return {
    coins: Math.round(Math.max(floor, m.rewardCoins) * factor * state.getActiveCoinMultiplier()),
    diamonds: Math.round(m.rewardDiamonds * factor),
  };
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

// Daily rewards use 1–4 unlocked bets before VIP and active boosters.
export function dailyStreakReward(dayIndex: number, state: {
  level: number; totalXp: number; getActiveCoinMultiplier(): number;
}) {
  const reward = DAILY_STREAK_REWARDS[dayIndex];
  const floor = state.level >= 50 ? maxBetForLevel(state.level) * (1 + dayIndex / 2) : 0;
  const vip = getVipTierForXp(state.totalXp, state.level);
  const coins = Math.round(Math.max(reward.coins, floor) * vip.rewardMultiplier * state.getActiveCoinMultiplier());
  return { ...reward, coins };
}

export function refillReward(status: { baseAmount: number; isEmergency: boolean },
  level: number, vipMultiplier: number, coinBoost: number) {
  // Emergency grants have no cooldown, so only the timed grant scales.
  const floor = level >= 50 && !status.isEmergency ? maxBetForLevel(level) / 2 : 0;
  return roundCoinAmount(Math.max(status.baseAmount, floor) * vipMultiplier * coinBoost);
}
