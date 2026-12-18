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
    minTotalXp: 1_000,
    rewardMultiplier: 1.25,
    levelUpDiamondBonus: 2,
    accentColor: '#cbd5e1',
    badgeBg: 'from-slate-600/70 to-slate-900/85',
    badgeBorder: 'border-slate-300/50',
    perks: ['+25% em Recargas, Bónus Diário e Level-Up', '+2 Diamantes extra por Level-Up'],
  },
  {
    id: 'ouro',
    name: 'Ouro',
    minTotalXp: 4_500,
    rewardMultiplier: 1.6,
    levelUpDiamondBonus: 5,
    accentColor: '#fbbf24',
    badgeBg: 'from-amber-500/40 to-yellow-900/80',
    badgeBorder: 'border-amber-300/60',
    perks: ['+60% em Recargas, Bónus Diário e Level-Up', '+5 Diamantes extra por Level-Up'],
  },
  {
    id: 'platina',
    name: 'Platina',
    minTotalXp: 14_000,
    rewardMultiplier: 2.0,
    levelUpDiamondBonus: 8,
    accentColor: '#38bdf8',
    badgeBg: 'from-sky-500/40 to-slate-900/85',
    badgeBorder: 'border-sky-300/60',
    perks: ['2.0× em Recargas, Bónus Diário e Level-Up', '+8 Diamantes extra por Level-Up'],
  },
  {
    id: 'diamante',
    name: 'Diamante',
    minTotalXp: 35_000,
    rewardMultiplier: 2.75,
    levelUpDiamondBonus: 14,
    accentColor: '#22d3ee',
    badgeBg: 'from-cyan-400/35 to-blue-950/85',
    badgeBorder: 'border-cyan-300/70',
    perks: ['2.75× em Recargas, Bónus Diário e Level-Up', '+14 Diamantes extra por Level-Up'],
  },
  {
    id: 'elite',
    name: 'Elite',
    minTotalXp: 85_000,
    rewardMultiplier: 4.0,
    levelUpDiamondBonus: 25,
    accentColor: '#f43f5e',
    badgeBg: 'from-rose-500/45 via-amber-500/35 to-slate-950/90',
    badgeBorder: 'border-amber-300/85',
    perks: ['4.0× em Recargas, Bónus Diário e Level-Up', '+25 Diamantes extra por Level-Up', 'Estatuto Máximo Royal Sweets'],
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
 * Balanced XP curve: first levels are quick for immediate gratification,
 * then scales sustainably for long-term progression.
 */
export function xpRequiredForLevel(level: number): number {
  if (level <= 1) return 80;
  if (level === 2) return 140;
  if (level === 3) return 220;
  if (level === 4) return 320;
  return Math.round(95 * Math.pow(level, 1.48));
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

export function levelUpCoinRewardBase(level: number): number {
  return Math.min(120_000, 600 + level * 420);
}

export function levelUpDiamondRewardBase(level: number): number {
  return Math.min(50, 5 + Math.floor(level * 1.5));
}
