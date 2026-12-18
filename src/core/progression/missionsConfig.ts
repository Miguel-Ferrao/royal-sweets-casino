export type BoosterType = 'xp_2x' | 'coins_50' | 'rakeback_2pct';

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
  | 'spins'
  | 'total_win'
  | 'big_wins'
  | 'bonus_triggers'
  | 'tumble_combos'
  | 'total_bet';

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
  id: string;
  label: string;
  kind: 'coins' | 'diamonds' | 'booster';
  amount: number;
  booster?: BoosterType;
  weight: number;
  color: string;
  textColor: string;
}

export const FORTUNE_WHEEL_SLICES: WheelSlice[] = [
  { id: 'c1', label: '1.500', kind: 'coins', amount: 1_500, weight: 20, color: '#1e293b', textColor: '#fef08a' },
  { id: 'd1', label: '10 ◆', kind: 'diamonds', amount: 10, weight: 16, color: '#0f766e', textColor: '#ccfbf1' },
  { id: 'c2', label: '3.000', kind: 'coins', amount: 3_000, weight: 16, color: '#be123c', textColor: '#fff1f2' },
  { id: 'b1', label: 'XP 2×', kind: 'booster', amount: 1, booster: 'xp_2x', weight: 10, color: '#0369a1', textColor: '#e0f2fe' },
  { id: 'c3', label: '5.000', kind: 'coins', amount: 5_000, weight: 12, color: '#b45309', textColor: '#fef9c3' },
  { id: 'd2', label: '25 ◆', kind: 'diamonds', amount: 25, weight: 9, color: '#115e59', textColor: '#99f6e4' },
  { id: 'c4', label: '2.000', kind: 'coins', amount: 2_000, weight: 18, color: '#334155', textColor: '#fef08a' },
  { id: 'b2', label: '+50% 🪙', kind: 'booster', amount: 1, booster: 'coins_50', weight: 8, color: '#c2410c', textColor: '#ffedd5' },
  { id: 'c5', label: '10.000', kind: 'coins', amount: 10_000, weight: 5, color: '#eab308', textColor: '#0f172a' },
  { id: 'd3', label: '50 ◆', kind: 'diamonds', amount: 50, weight: 3, color: '#06b6d4', textColor: '#083344' },
];

export const WHEEL_EXTRA_SPIN_DIAMONDS = 15;
