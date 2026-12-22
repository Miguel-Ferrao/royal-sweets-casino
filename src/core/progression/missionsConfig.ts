export type BoosterType = 'xp_3x' | 'xp_5x' | 'xp_2x' | 'coins_50' | 'rakeback_2pct';

export interface BoosterDefinition {
  id: BoosterType;
  name: string;
  shortLabel: string;
  description: string;
  durationMs: number;
  diamondCost: number;
  accentClass: string;
}

export const BOOSTERS: Record<BoosterType, BoosterDefinition> = {
  xp_3x: {
    id: 'xp_3x',
    name: 'XP 3× (60 min)',
    shortLabel: 'XP 3×',
    description: 'XP de rodadas ×3 durante uma hora. Prevalece o fator mais alto.',
    durationMs: 3600000,
    diamondCost: 400,
    accentClass: 'from-indigo-500 to-orange-500',
  },
  xp_5x: {
    id: 'xp_5x',
    name: 'XP 5× (60 min)',
    shortLabel: 'XP 5×',
    description: 'XP de rodadas ×5 durante uma hora. Prevalece o fator mais alto.',
    durationMs: 3600000,
    diamondCost: 1500,
    accentClass: 'from-indigo-500 to-orange-500',
  },
  xp_2x: {
    id: 'xp_2x',
    name: 'XP 2× (15 min)',
    shortLabel: 'XP 2×',
    description: 'Duplica todo o XP ganho em cada rodada durante 15 minutos.',
    durationMs: 15 * 60 * 1000,
    diamondCost: 20,
    accentClass: 'from-sky-400 to-cyan-500',
  },
  coins_50: {
    id: 'coins_50',
    name: 'Bónus Moedas +50% (15 min)',
    shortLabel: '+50% Moedas',
    description: 'Aumenta em +50% as moedas de Recargas, Missões, Bónus Diário, Tour e Level-Ups.',
    durationMs: 15 * 60 * 1000,
    diamondCost: 25,
    accentClass: 'from-amber-400 to-orange-500',
  },
  rakeback_2pct: {
    id: 'rakeback_2pct',
    name: 'Turbo Rakeback +2% (30 min)',
    shortLabel: '+2% RB',
    description: 'Soma temporariamente +2% à taxa de Rakeback do teu escalão VIP atual.',
    durationMs: 30 * 60 * 1000,
    diamondCost: 65,
    accentClass: 'from-emerald-400 to-teal-500',
  },
};

export type MissionMetric =
  'spins' | 'total_win' | 'big_wins' | 'bonus_triggers' | 'tumble_combos' | 'total_bet';

export interface MissionTemplate {
  templateId: string;
  title: string;
  description: string;
  metric: MissionMetric;
  target: number;
  rewardCoins: number;
  rewardDiamonds: number;
}

export interface ActiveMission extends MissionTemplate {
  uid: string;
  progress: number;
  completed: boolean;
  claimed: boolean;
}

export const MISSION_POOL: MissionTemplate[] = [
  {
    templateId: 'spins_15',
    title: 'Aquecimento Doce',
    description: 'Realiza 15 rodadas em qualquer slot.',
    metric: 'spins',
    target: 15,
    rewardCoins: 1_200,
    rewardDiamonds: 8,
  },
  {
    templateId: 'spins_40',
    title: 'Maratona de Rolos',
    description: 'Realiza 40 rodadas em qualquer slot.',
    metric: 'spins',
    target: 40,
    rewardCoins: 2_800,
    rewardDiamonds: 14,
  },
  {
    templateId: 'win_500',
    title: 'Caçador de Prémios',
    description: 'Acumula 500 moedas em ganhos totais.',
    metric: 'total_win',
    target: 500,
    rewardCoins: 1_500,
    rewardDiamonds: 10,
  },
  {
    templateId: 'win_2500',
    title: 'Chuva de Ouro',
    description: 'Acumula 2.500 moedas em ganhos totais.',
    metric: 'total_win',
    target: 2_500,
    rewardCoins: 3_500,
    rewardDiamonds: 16,
  },
  {
    templateId: 'big_win_1',
    title: 'Grande Explosão',
    description: 'Consegue 1 Big Win (prémio de 15× ou mais).',
    metric: 'big_wins',
    target: 1,
    rewardCoins: 2_500,
    rewardDiamonds: 15,
  },
  {
    templateId: 'bonus_1',
    title: 'Portal das Rodadas Grátis',
    description: 'Ativa 1 ronda de Rodadas Grátis em qualquer slot.',
    metric: 'bonus_triggers',
    target: 1,
    rewardCoins: 3_000,
    rewardDiamonds: 18,
  },
  {
    templateId: 'tumble_3',
    title: 'Mestre das Cascatas',
    description: 'Atinge 3 cascatas consecutivas numa só rodada (2 vezes).',
    metric: 'tumble_combos',
    target: 2,
    rewardCoins: 2_000,
    rewardDiamonds: 12,
  },
  {
    templateId: 'bet_400',
    title: 'Alto Ritmo',
    description: 'Aposta um total acumulado de 400 moedas.',
    metric: 'total_bet',
    target: 400,
    rewardCoins: 1_400,
    rewardDiamonds: 9,
  },
];

export const DAILY_CHEST_REWARD = {
  coins: 5_000,
  diamonds: 25,
  booster: 'xp_2x' as BoosterType,
};

export const MISSION_REROLL_COST_DIAMONDS = 5;
export const MISSION_SET_REFRESH_COST_DIAMONDS = 15;

export interface DailyStreakReward {
  day: number;
  coins: number;
  diamonds: number;
  booster?: BoosterType;
  label: string;
}

export const DAILY_STREAK_REWARDS: DailyStreakReward[] = [
  { day: 1, coins: 1_500, diamonds: 5, label: 'Dia 1' },
  { day: 2, coins: 2_200, diamonds: 8, label: 'Dia 2' },
  { day: 3, coins: 3_000, diamonds: 10, booster: 'xp_2x', label: 'Dia 3' },
  { day: 4, coins: 4_000, diamonds: 12, label: 'Dia 4' },
  { day: 5, coins: 5_500, diamonds: 15, booster: 'coins_50', label: 'Dia 5' },
  { day: 6, coins: 7_500, diamonds: 20, label: 'Dia 6' },
  { day: 7, coins: 12_000, diamonds: 40, booster: 'xp_2x', label: 'Dia 7 • Baú' },
];

export interface WheelSlice {
  label: string;
  kind: 'coins' | 'diamonds' | 'booster' | 'voucher';
  amount: number;
  booster?: BoosterType;
  weight: number;
  color: string;
}

export const wheelCost = (vip: number) => Math.round(15 * vip);
export function wheelSlices(
  maxBet: number,
  vip: number,
  coinBoost: number,
  premium: boolean
): WheelSlice[] {
  const factor = vip * (premium ? 10 : 1);
  const coins = (multiple: number, weight: number, color: string): WheelSlice => ({
    label: 'Moedas',
    kind: 'coins',
    amount: Math.round(maxBet * multiple * factor * coinBoost),
    weight,
    color,
  });
  const diamonds = (base: number, weight: number): WheelSlice => ({
    label: 'Diamantes',
    kind: 'diamonds',
    amount: Math.round(base * factor),
    weight,
    color: '#3A0CA3',
  });
  const booster = (type: BoosterType, weight: number): WheelSlice => ({
    label: BOOSTERS[type].shortLabel,
    kind: 'booster',
    amount: premium ? 10 : 1,
    booster: type,
    weight,
    color: '#233f80',
  });
  return [
    coins(5, 28, '#182954'),
    diamonds(8, 18),
    booster('xp_2x', 12),
    { label: 'Voucher', kind: 'voucher', amount: premium ? 10 : 1, weight: 4, color: '#ff5e4b' },
    coins(15, 16, '#182954'),
    booster('rakeback_2pct', 8),
    diamonds(25, 6),
    booster('xp_3x', 6),
    coins(100, 2, '#f2a654'),
  ];
}
