import { BOOSTERS, type BoosterType } from './missionsConfig';

// ============================================================================
// 1. VIP DIAMOND SHOP — BOOSTERS, VOUCHERS, HIGH ROLLER REFILL & THEMES
// ============================================================================

export type VipShopBoosterId = 'xp_3x' | 'xp_5x' | 'xp_2x_30' | 'xp_2x_60' | 'rakeback_2pct_30';

export interface VipShopBoosterItem {
  id: VipShopBoosterId;
  boosterType: BoosterType;
  name: string;
  subtitle: string;
  durationMinutes: number;
  durationMs: number;
  diamondCost: number;
  badgeText: string;
  accentHex: string;
}

export const SUPER_COST = 1000;
export const PREMIUM_COST = 5000;
export const VIP_SHOP_BOOSTERS: VipShopBoosterItem[] = [
  ...(['xp_3x', 'xp_5x'] as const).map((id) => ({
    id,
    boosterType: id,
    name: BOOSTERS[id].name,
    subtitle: BOOSTERS[id].description,
    durationMinutes: 60,
    durationMs: BOOSTERS[id].durationMs,
    diamondCost: BOOSTERS[id].diamondCost,
    badgeText: BOOSTERS[id].shortLabel,
    accentHex: '#FF856F',
  })),
  {
    id: 'xp_2x_30',
    boosterType: 'xp_2x',
    name: 'XP 2× (30 min)',
    subtitle: 'Duplica todo o XP ganho nas rodadas. Acumula com o tempo restante.',
    durationMinutes: 30,
    durationMs: 30 * 60 * 1000,
    diamondCost: 40,
    badgeText: '2× XP',
    accentHex: '#00E5FF',
  },
  {
    id: 'xp_2x_60',
    boosterType: 'xp_2x',
    name: 'XP 2× (60 min)',
    subtitle: 'Sessão prolongada de XP a dobrar com melhor custo por minuto.',
    durationMinutes: 60,
    durationMs: 60 * 60 * 1000,
    diamondCost: 70,
    badgeText: 'POPULAR',
    accentHex: '#38BDF8',
  },
  {
    id: 'rakeback_2pct_30',
    boosterType: 'rakeback_2pct',
    name: 'Turbo Rakeback +2% (30 min)',
    subtitle: 'Soma +2.0% temporariamente à taxa de Rakeback do teu escalão VIP atual.',
    durationMinutes: 30,
    durationMs: 30 * 60 * 1000,
    diamondCost: 65,
    badgeText: '+2% RB',
    accentHex: '#10B981',
  },
];

export const BONUS_VOUCHER_DIAMOND_COST = 150;
export const HIGH_ROLLER_REFILL_DIAMOND_COST = 80;
export const HIGH_ROLLER_REFILL_STAKE_MULT = 10;
export const TURBO_RAKEBACK_BONUS_RATE = 0.02;

export type CasinoThemeId =
  'royal-midnight' | 'obsidian-gold' | 'emerald-high-roller' | 'crimson-underworld';

export interface CasinoThemeDefinition {
  id: CasinoThemeId;
  name: string;
  subtitle: string;
  diamondCost: number;
  swatches: [string, string, string];
}

export const CASINO_THEMES: CasinoThemeDefinition[] = [
  {
    id: 'royal-midnight',
    name: 'Cobalt Night',
    subtitle: 'Azul-noite com destaques em coral e âmbar.',
    diamondCost: 0,
    swatches: ['#0B132B', '#FF5E4B', '#F2A654'],
  },
  {
    id: 'obsidian-gold',
    name: 'Obsidian Gold',
    subtitle: 'Preto absoluto de alta joalharia com reflexos e bordas em ouro vivo.',
    diamondCost: 120,
    swatches: ['#040406', '#F5C451', '#B8860B'],
  },
  {
    id: 'emerald-high-roller',
    name: 'Emerald High Roller',
    subtitle: 'Verde casino VIP escuro com acabamento esmeralda e detalhes dourados.',
    diamondCost: 120,
    swatches: ['#04110D', '#10B981', '#E5B84B'],
  },
  {
    id: 'crimson-underworld',
    name: 'Crimson Underworld',
    subtitle: 'Ambiente vulcânico escuro com acentos carmesim e brasas âmbar.',
    diamondCost: 150,
    swatches: ['#100508', '#EF4444', '#F59E0B'],
  },
];

export const VALID_THEME_IDS: readonly CasinoThemeId[] = CASINO_THEMES.map((t) => t.id);

export function applyCasinoTheme(themeId: CasinoThemeId): void {
  if (typeof document === 'undefined') return;
  const safe = VALID_THEME_IDS.includes(themeId) ? themeId : 'royal-midnight';
  document.documentElement.setAttribute('data-theme', safe);
}

// ============================================================================
// 2. HUNTER ACHIEVEMENTS (12 PERMANENT TROPHIES WITH DIAMOND REWARDS)
// ============================================================================

export type AchievementId =
  | 'first_big_win'
  | 'club_200x'
  | 'hunter_500x'
  | 'legend_1000x'
  | 'high_roller_bet'
  | 'vault_50m'
  | 'marathon_500'
  | 'veteran_2500'
  | 'bonus_hunter_25'
  | 'zeus_fury_25x'
  | 'le_bandit_golden_10'
  | 'vip_collector';

export interface AchievementDefinition {
  id: AchievementId;
  title: string;
  description: string;
  target: number;
  unit: 'mult' | 'coins' | 'count';
  rewardDiamonds: number;
  category: 'multiplicador' | 'banca' | 'maratona' | 'slots';
}

export const ACHIEVEMENTS_CATALOG: AchievementDefinition[] = [
  {
    id: 'first_big_win',
    title: 'Primeiro Big Win',
    description: 'Bate 50× ou mais numa única rodada.',
    target: 50,
    unit: 'mult',
    rewardDiamonds: 15,
    category: 'multiplicador',
  },
  {
    id: 'club_200x',
    title: 'Clube dos 200×',
    description: 'Bate 200× ou mais numa única rodada.',
    target: 200,
    unit: 'mult',
    rewardDiamonds: 35,
    category: 'multiplicador',
  },
  {
    id: 'hunter_500x',
    title: 'Caçador de 500×',
    description: 'Bate 500× ou mais numa única rodada.',
    target: 500,
    unit: 'mult',
    rewardDiamonds: 75,
    category: 'multiplicador',
  },
  {
    id: 'legend_1000x',
    title: 'Lenda dos 1.000×',
    description: 'Bate 1.000× ou mais numa única rodada ou sessão de bónus.',
    target: 1_000,
    unit: 'mult',
    rewardDiamonds: 150,
    category: 'multiplicador',
  },
  {
    id: 'high_roller_bet',
    title: 'High Roller',
    description: 'Efetua uma aposta de 1.000.000 ou superior.',
    target: 1_000_000,
    unit: 'coins',
    rewardDiamonds: 50,
    category: 'banca',
  },
  {
    id: 'vault_50m',
    title: 'Banca Blindada',
    description: 'Guarda pelo menos 50.000.000 de moedas no Cofre VIP.',
    target: 50_000_000,
    unit: 'coins',
    rewardDiamonds: 40,
    category: 'banca',
  },
  {
    id: 'marathon_500',
    title: 'Maratonista',
    description: 'Completa 500 spins totais no casino.',
    target: 500,
    unit: 'count',
    rewardDiamonds: 30,
    category: 'maratona',
  },
  {
    id: 'veteran_2500',
    title: 'Veterano do Casino',
    description: 'Completa 2.500 spins totais no casino.',
    target: 2_500,
    unit: 'count',
    rewardDiamonds: 100,
    category: 'maratona',
  },
  {
    id: 'bonus_hunter_25',
    title: 'Comprador Compulsivo',
    description: 'Joga 25 sessões de Free Spins / Bónus.',
    target: 25,
    unit: 'count',
    rewardDiamonds: 45,
    category: 'maratona',
  },
  {
    id: 'zeus_fury_25x',
    title: 'Fúria dos Deuses',
    description: 'Obtém um multiplicador de 25× ou superior num Expanding Wild da Zeus vs Hades.',
    target: 25,
    unit: 'mult',
    rewardDiamonds: 60,
    category: 'slots',
  },
  {
    id: 'le_bandit_golden_10',
    title: 'Ouro no Fim do Arco-Íris',
    description: 'Ativa 10 vezes os Quadrados de Ouro na Le Bandit.',
    target: 10,
    unit: 'count',
    rewardDiamonds: 45,
    category: 'slots',
  },
  {
    id: 'vip_collector',
    title: 'Colecionador VIP',
    description: 'Desbloqueia pelo menos 1 tema na Loja VIP de Diamantes.',
    target: 1,
    unit: 'count',
    rewardDiamonds: 25,
    category: 'banca',
  },
];
