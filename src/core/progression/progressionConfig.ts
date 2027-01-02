import { DAILY_STREAK_REWARDS, type BoosterType } from './missionsConfig.ts';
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
  maxBaseBet: number;
  xp: number;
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

// XP is the cost of passing each level within the band, not its cumulative threshold.
export const BET_TIER_MILESTONES: BetTierMilestone[] = [
  { range: 'Nível 1–4', minLevel: 1, maxBaseBet: 10, xp: 500 },
  { range: 'Nível 5–9', minLevel: 5, maxBaseBet: 20, xp: 1_500 },
  { range: 'Nível 10–14', minLevel: 10, maxBaseBet: 25, xp: 3_000 },
  { range: 'Nível 15–19', minLevel: 15, maxBaseBet: 50, xp: 6_000 },
  { range: 'Nível 20–29', minLevel: 20, maxBaseBet: 100, xp: 12_000 },
  { range: 'Nível 30–39', minLevel: 30, maxBaseBet: 200, xp: 25_000 },
  { range: 'Nível 40–49', minLevel: 40, maxBaseBet: 250, xp: 40_000 },
  { range: 'Nível 50–74', minLevel: 50, maxBaseBet: 500, xp: 100_000 },
  { range: 'Nível 75–99', minLevel: 75, maxBaseBet: 1_000, xp: 250_000 },
  { range: 'Nível 100–124', minLevel: 100, maxBaseBet: 2_500, xp: 750_000 },
  { range: 'Nível 125–149', minLevel: 125, maxBaseBet: 5_000, xp: 1_750_000 },
  { range: 'Nível 150–199', minLevel: 150, maxBaseBet: 10_000, xp: 4_000_000 },
  { range: 'Nível 200–249', minLevel: 200, maxBaseBet: 25_000, xp: 12_500_000 },
  { range: 'Nível 250+', minLevel: 250, maxBaseBet: 50_000, xp: 25_000_000 },
];

function band(level: number) {
  return BET_TIER_MILESTONES.findLast(t => t.minLevel <= level) ?? BET_TIER_MILESTONES[0];
}

export function maxBetForLevel(level: number) {
  return band(level).maxBaseBet;
}

export function xpRequiredForLevel(level: number) {
  return band(level).xp;
}

export function cumulativeXpForLevel(target: number) {
  let sum = 0;
  for (const [i, tier] of BET_TIER_MILESTONES.entries()) {
    const end = Math.min(Math.floor(target), BET_TIER_MILESTONES[i + 1]?.minLevel ?? Infinity);
    if (tier.minLevel >= end) break;
    sum += tier.xp * (end - tier.minLevel);
  }
  return sum;
}

export function computeLevelFromTotalXp(totalXp: number) {
  let xp = Math.max(0, totalXp);
  let level = 1;
  for (const [i, tier] of BET_TIER_MILESTONES.entries()) {
    const levels = Math.min(Math.floor(xp / tier.xp), (BET_TIER_MILESTONES[i+1]?.minLevel ?? Infinity) - level);
    level += levels;
    xp -= levels * tier.xp;
  }
  return { level, xp };
}

// One unit is 0.005 XP, including a one-cent buy at half weight.
export function xpFromSpinBet(cost: number, options?: { isFreeSpin?: boolean; isBonusBuy?: boolean }) {
  if (options?.isFreeSpin || !Number.isFinite(cost) || cost <= 0) return 0;
  return Math.round(cost * 100) / (options?.isBonusBuy ? 200 : 100);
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
    minTotalXp: cumulativeXpForLevel(1),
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
    minTotalXp: cumulativeXpForLevel(7),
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
    minTotalXp: cumulativeXpForLevel(13),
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
    minTotalXp: cumulativeXpForLevel(21),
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
    minTotalXp: cumulativeXpForLevel(33),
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
    minTotalXp: cumulativeXpForLevel(51),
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
    minTotalXp: cumulativeXpForLevel(75),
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
    minTotalXp: cumulativeXpForLevel(100),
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
  return VIP_TIERS.findLast(tier => level === undefined
    ? totalXp >= tier.minTotalXp : level >= tier.approxLevel) ?? VIP_TIERS[0];
}

export function getNextVipTier(totalXp: number, level?: number) {
  return VIP_TIERS[VIP_TIERS.indexOf(getVipTierForXp(totalXp, level)) + 1] ?? null;
}

export function missionReward(
  m: { rewardCoins: number; rewardDiamonds: number },
  state: { level: number; totalXp: number; getActiveCoinMultiplier(): number }
) {
  const factor = getVipTierForXp(state.totalXp, state.level).rewardMultiplier;
  const floor = state.level >= 50 ? maxBetForLevel(state.level) / 20 : 0;
  return {
    coins: Math.round(Math.max(floor, m.rewardCoins) * factor * state.getActiveCoinMultiplier()),
    diamonds: Math.round(m.rewardDiamonds * factor),
  };
}

export function nextBetTierInfo(level: number): { unlockLevel: number; maxBet: number } | null {
  for (const m of BET_TIER_MILESTONES) {
    if (m.minLevel > 1 && level < m.minLevel) {
      return { unlockLevel: m.minLevel, maxBet: m.maxBaseBet };
    }
  }
  return null;
}

export function levelUpCoinRewardBase(level: number): number {
  return Math.round(25 + maxBetForLevel(level) / 5);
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

// Daily rewards grow gradually with the unlocked base bet.
export function dailyStreakReward(dayIndex: number, state: {
  level: number; totalXp: number; getActiveCoinMultiplier(): number;
}) {
  const reward = DAILY_STREAK_REWARDS[dayIndex];
  const floor = state.level >= 50 ? maxBetForLevel(state.level) * (1 + dayIndex / 2) / 20 : 0;
  const vip = getVipTierForXp(state.totalXp, state.level);
  const coins = Math.round(Math.max(reward.coins, floor) * vip.rewardMultiplier * state.getActiveCoinMultiplier());
  return { ...reward, coins };
}

export function refillReward(status: { baseAmount: number; isEmergency: boolean },
  level: number, vipMultiplier: number, coinBoost: number) {
  if (status.isEmergency) return status.baseAmount;
  const floor = level >= 50 ? maxBetForLevel(level) / 10 : 0;
  return roundCoinAmount(Math.max(status.baseAmount, floor) * vipMultiplier * coinBoost);
}
