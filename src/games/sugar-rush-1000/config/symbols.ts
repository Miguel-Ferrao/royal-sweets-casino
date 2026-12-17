export type SugarRushSymbolId =
  | 'gummy_orange'
  | 'gummy_purple'
  | 'gummy_red'
  | 'star_green'
  | 'jelly_pink'
  | 'heart_orange'
  | 'round_pink'
  | 'scatter';

export type SugarRushRegularSymbolId = Exclude<SugarRushSymbolId, 'scatter'>;

export interface SugarRushSymbolDef {
  id: SugarRushSymbolId;
  name: string;
  tier: 'low' | 'high' | 'scatter';
  accentHex: number;
  /**
   * Cluster payout multipliers (× baseBet) indexed by cluster size 5..15+.
   * Index 0 = size 5, ..., Index 10 = size 15+.
   */
  clusterPayouts?: readonly [
    number, // 5
    number, // 6
    number, // 7
    number, // 8
    number, // 9
    number, // 10
    number, // 11
    number, // 12
    number, // 13
    number, // 14
    number, // 15+
  ];
}

export const SUGAR_RUSH_SYMBOLS: Record<SugarRushSymbolId, SugarRushSymbolDef> = {
  // Low — Translucent 3D Gummy Bears
  gummy_orange: {
    id: 'gummy_orange',
    name: 'Ursinho Laranja',
    tier: 'low',
    accentHex: 0xf97316,
    clusterPayouts: [0.2, 0.25, 0.3, 0.4, 0.5, 1.0, 1.5, 2.5, 5.0, 10.0, 20.0],
  },
  gummy_purple: {
    id: 'gummy_purple',
    name: 'Ursinho Roxo',
    tier: 'low',
    accentHex: 0xa855f7,
    clusterPayouts: [0.25, 0.3, 0.4, 0.5, 0.75, 1.25, 2.0, 3.0, 6.0, 12.0, 25.0],
  },
  gummy_red: {
    id: 'gummy_red',
    name: 'Ursinho Vermelho',
    tier: 'low',
    accentHex: 0xef4444,
    clusterPayouts: [0.3, 0.4, 0.5, 0.75, 1.0, 1.5, 2.5, 3.5, 8.0, 15.0, 30.0],
  },

  // High — Glossy 3D Candies
  star_green: {
    id: 'star_green',
    name: 'Estrela Verde',
    tier: 'high',
    accentHex: 0x22c55e,
    clusterPayouts: [0.4, 0.5, 0.75, 1.0, 1.25, 2.0, 3.0, 5.0, 10.0, 20.0, 40.0],
  },
  jelly_pink: {
    id: 'jelly_pink',
    name: 'Feijão Doce Rosa',
    tier: 'high',
    accentHex: 0xec4899,
    clusterPayouts: [0.5, 0.75, 1.0, 1.25, 1.75, 3.0, 4.5, 7.5, 15.0, 30.0, 60.0],
  },
  heart_orange: {
    id: 'heart_orange',
    name: 'Coração Laranja',
    tier: 'high',
    accentHex: 0xfb923c,
    clusterPayouts: [0.75, 1.0, 1.25, 1.75, 2.5, 4.0, 6.0, 12.0, 25.0, 50.0, 100.0],
  },
  round_pink: {
    id: 'round_pink',
    name: 'Rebuçado Rosa Brilhante',
    tier: 'high',
    accentHex: 0xf43f5e,
    clusterPayouts: [1.0, 1.5, 1.75, 2.0, 2.5, 5.0, 7.5, 15.0, 35.0, 70.0, 150.0],
  },

  // Scatter — Rocket Gumball Machine
  scatter: {
    id: 'scatter',
    name: 'Foguete Scatter',
    tier: 'scatter',
    accentHex: 0xfbbf24,
  },
};

export const REGULAR_SYMBOLS: SugarRushRegularSymbolId[] = [
  'gummy_orange',
  'gummy_purple',
  'gummy_red',
  'star_green',
  'jelly_pink',
  'heart_orange',
  'round_pink',
];

export const PAYTABLE_ORDER: SugarRushRegularSymbolId[] = [
  'round_pink',
  'heart_orange',
  'jelly_pink',
  'star_green',
  'gummy_red',
  'gummy_purple',
  'gummy_orange',
];

export function getClusterPayoutMultiplier(
  symbolId: SugarRushRegularSymbolId,
  clusterSize: number
): number {
  if (clusterSize < 5) return 0;
  const table = SUGAR_RUSH_SYMBOLS[symbolId].clusterPayouts;
  if (!table) return 0;
  const idx = Math.min(clusterSize - 5, table.length - 1);
  return table[idx];
}

/**
 * Scatter Free Spins Award Table (exact Sugar Rush 1000 specification):
 * 3 = 10 FS, 4 = 12 FS, 5 = 15 FS, 6 = 20 FS, 7+ = 30 FS
 */
export function getScatterFreeSpinsAward(scatterCount: number): number {
  if (scatterCount >= 7) return 30;
  if (scatterCount === 6) return 20;
  if (scatterCount === 5) return 15;
  if (scatterCount === 4) return 12;
  if (scatterCount === 3) return 10;
  return 0;
}
