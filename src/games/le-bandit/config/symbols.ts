export type LeBanditRegularSymbolId =
  | 'tophat'
  | 'baguettes'
  | 'beer'
  | 'cheese'
  | 'trap'
  | 'ace'
  | 'king'
  | 'queen'
  | 'jack'
  | 'ten';

export type LeBanditSymbolId =
  | LeBanditRegularSymbolId
  | 'wild'
  | 'scatter'
  | 'rainbow';

export type LeBanditRevealId =
  | 'coin_bronze'
  | 'coin_silver'
  | 'coin_gold'
  | 'clover'
  | 'pot';

export type LeBanditBonusMode =
  | 'luck_of_the_bandit'
  | 'all_that_glitters'
  | 'treasure_rainbow';

export interface LeBanditSymbolDef {
  id: LeBanditSymbolId;
  name: string;
  shortLabel: string;
  tier: 'high' | 'low' | 'wild' | 'scatter' | 'rainbow';
  accentHex: number;
  accentCss: string;
  /**
   * Cluster Pays multipliers of BASE BET by cluster size:
   * 5, 6, 7, 8, 9 (9-10), 11 (11-12), 13 (13+)
   */
  payouts: {
    5: number;
    6: number;
    7: number;
    8: number;
    9: number;
    11: number;
    13: number;
  };
  baseWeight: number;
  freeSpinWeight: number;
}

export const LE_BANDIT_SYMBOLS: Record<LeBanditSymbolId, LeBanditSymbolDef> = {
  tophat: {
    id: 'tophat',
    name: 'Cartola Negra',
    shortLabel: 'Cartola',
    tier: 'high',
    accentHex: 0xd4a359,
    accentCss: '#e5b84b',
    payouts: { 5: 1.0, 6: 1.5, 7: 2.0, 8: 3.0, 9: 5.0, 11: 15.0, 13: 100.0 },
    baseWeight: 42,
    freeSpinWeight: 46,
  },
  baguettes: {
    id: 'baguettes',
    name: 'Saco de Baguetes',
    shortLabel: 'Baguetes',
    tier: 'high',
    accentHex: 0xe69f3e,
    accentCss: '#f59e0b',
    payouts: { 5: 0.5, 6: 1.0, 7: 1.5, 8: 2.0, 9: 4.0, 11: 10.0, 13: 50.0 },
    baseWeight: 54,
    freeSpinWeight: 58,
  },
  beer: {
    id: 'beer',
    name: 'Caneca de Cerveja',
    shortLabel: 'Cerveja',
    tier: 'high',
    accentHex: 0xf5b942,
    accentCss: '#fbbf24',
    payouts: { 5: 0.5, 6: 1.0, 7: 1.5, 8: 2.0, 9: 4.0, 11: 10.0, 13: 50.0 },
    baseWeight: 56,
    freeSpinWeight: 60,
  },
  cheese: {
    id: 'cheese',
    name: 'Fatia de Queijo',
    shortLabel: 'Queijo',
    tier: 'high',
    accentHex: 0xfacc15,
    accentCss: '#facc15',
    payouts: { 5: 0.3, 6: 0.6, 7: 1.0, 8: 1.5, 9: 2.5, 11: 6.0, 13: 25.0 },
    baseWeight: 72,
    freeSpinWeight: 76,
  },
  trap: {
    id: 'trap',
    name: 'Armadilha de Urso',
    shortLabel: 'Armadilha',
    tier: 'high',
    accentHex: 0x94a3b8,
    accentCss: '#94a3b8',
    payouts: { 5: 0.3, 6: 0.6, 7: 1.0, 8: 1.5, 9: 2.5, 11: 6.0, 13: 25.0 },
    baseWeight: 74,
    freeSpinWeight: 78,
  },
  ace: {
    id: 'ace',
    name: 'Ás Retro (A)',
    shortLabel: 'A',
    tier: 'low',
    accentHex: 0xe7c873,
    accentCss: '#e7c873',
    payouts: { 5: 0.1, 6: 0.2, 7: 0.3, 8: 0.5, 9: 1.2, 11: 3.5, 13: 15.0 },
    baseWeight: 138,
    freeSpinWeight: 134,
  },
  king: {
    id: 'king',
    name: 'Rei Retro (K)',
    shortLabel: 'K',
    tier: 'low',
    accentHex: 0xb93b3b,
    accentCss: '#dc5656',
    payouts: { 5: 0.1, 6: 0.2, 7: 0.3, 8: 0.5, 9: 1.2, 11: 3.5, 13: 15.0 },
    baseWeight: 148,
    freeSpinWeight: 144,
  },
  queen: {
    id: 'queen',
    name: 'Dama Retro (Q)',
    shortLabel: 'Q',
    tier: 'low',
    accentHex: 0xb47aa3,
    accentCss: '#c98bb7',
    payouts: { 5: 0.1, 6: 0.2, 7: 0.3, 8: 0.5, 9: 1.2, 11: 3.5, 13: 15.0 },
    baseWeight: 158,
    freeSpinWeight: 154,
  },
  jack: {
    id: 'jack',
    name: 'Valete Retro (J)',
    shortLabel: 'J',
    tier: 'low',
    accentHex: 0x6f9e52,
    accentCss: '#82b661',
    payouts: { 5: 0.1, 6: 0.2, 7: 0.3, 8: 0.5, 9: 1.2, 11: 3.5, 13: 15.0 },
    baseWeight: 170,
    freeSpinWeight: 165,
  },
  ten: {
    id: 'ten',
    name: 'Dez Retro (10)',
    shortLabel: '10',
    tier: 'low',
    accentHex: 0x5c96b2,
    accentCss: '#6fb0cf',
    payouts: { 5: 0.1, 6: 0.2, 7: 0.3, 8: 0.5, 9: 1.2, 11: 3.5, 13: 15.0 },
    baseWeight: 184,
    freeSpinWeight: 178,
  },
  wild: {
    id: 'wild',
    name: 'Wanted Wild',
    shortLabel: 'WILD',
    tier: 'wild',
    accentHex: 0xf5d07a,
    accentCss: '#f5d07a',
    payouts: { 5: 0, 6: 0, 7: 0, 8: 0, 9: 0, 11: 0, 13: 0 },
    baseWeight: 62,
    freeSpinWeight: 74,
  },
  scatter: {
    id: 'scatter',
    name: 'Polaroid FS (Scatter)',
    shortLabel: 'FS',
    tier: 'scatter',
    accentHex: 0xf97316,
    accentCss: '#fb923c',
    payouts: { 5: 0, 6: 0, 7: 0, 8: 0, 9: 0, 11: 0, 13: 0 },
    baseWeight: 0,
    freeSpinWeight: 0,
  },
  rainbow: {
    id: 'rainbow',
    name: 'Arco-Íris',
    shortLabel: 'Arco-Íris',
    tier: 'rainbow',
    accentHex: 0x38bdf8,
    accentCss: '#38bdf8',
    payouts: { 5: 0, 6: 0, 7: 0, 8: 0, 9: 0, 11: 0, 13: 0 },
    baseWeight: 0,
    freeSpinWeight: 0,
  },
};

export const REGULAR_SYMBOL_IDS: LeBanditRegularSymbolId[] = [
  'tophat',
  'baguettes',
  'beer',
  'cheese',
  'trap',
  'ace',
  'king',
  'queen',
  'jack',
  'ten',
];

export const PAYTABLE_ORDER: LeBanditRegularSymbolId[] = [
  'tophat',
  'baguettes',
  'beer',
  'cheese',
  'trap',
  'ace',
  'king',
  'queen',
  'jack',
  'ten',
];

export function getClusterPayoutMultiplier(
  symbol: LeBanditRegularSymbolId,
  clusterSize: number
): number {
  if (clusterSize < 5) return 0;
  const p = LE_BANDIT_SYMBOLS[symbol].payouts;
  if (clusterSize >= 13) return p[13];
  if (clusterSize >= 11) return p[11];
  if (clusterSize >= 9) return p[9];
  if (clusterSize === 8) return p[8];
  if (clusterSize === 7) return p[7];
  if (clusterSize === 6) return p[6];
  return p[5];
}

export interface BonusModeInfo {
  id: LeBanditBonusMode;
  title: string;
  spins: number;
  scatters: number;
  badgeColor: string;
  description: string;
}

export const LE_BANDIT_BONUS_MODES: Record<LeBanditBonusMode, BonusModeInfo> = {
  luck_of_the_bandit: {
    id: 'luck_of_the_bandit',
    title: 'Luck of the Bandit',
    spins: 8,
    scatters: 3,
    badgeColor: '#f59e0b',
    description:
      'Arco-Íris garantido em cada rodada, moedas inteiras e Quadrados de Ouro reiniciados após a ativação! 4 FS evoluem para All That Glitters Is Gold.',
  },
  all_that_glitters: {
    id: 'all_that_glitters',
    title: 'All That Glitters Is Gold',
    spins: 12,
    scatters: 4,
    badgeColor: '#eab308',
    description:
      'Quadrados de Ouro PERMANENTES durante todo o bónus, Arco-Íris garantido em cada rodada e moedas inteiras!',
  },
  treasure_rainbow: {
    id: 'treasure_rainbow',
    title: 'Treasure at the End of the Rainbow',
    spins: 12,
    scatters: 5,
    badgeColor: '#22c55e',
    description:
      'Quadrados de Ouro PERMANENTES + Arco-Íris GARANTIDO em todas as rodadas + SEM Moedas de Bronze (só Prata, Ouro, Trevos e Potes)!',
  },
};
