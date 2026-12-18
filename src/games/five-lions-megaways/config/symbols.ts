export type FiveLionsSymbolId =
  | 'dragon'
  | 'phoenix'
  | 'frog'
  | 'koi'
  | 'turtle'
  | 'ace'
  | 'king'
  | 'queen'
  | 'jack'
  | 'ten'
  | 'wild'
  | 'scatter';

export type FiveLionsRegularSymbolId = Exclude<
  FiveLionsSymbolId,
  'wild' | 'scatter'
>;

export interface FiveLionsSymbolDef {
  id: FiveLionsSymbolId;
  name: string;
  shortLabel: string;
  tier: 'high' | 'low' | 'wild' | 'scatter';
  accentHex: number;
  accentCss: string;
  /**
   * Ways-to-win payouts per winning way (multiplier of BASE BET) for 3, 4, 5, or 6 adjacent reels from left.
   * Scatter pays anywhere on the 6 reels (3=3x, 4=5x, 5=25x, 6=100x).
   */
  payouts: {
    3: number;
    4: number;
    5: number;
    6: number;
  };
  /** Base game RNG weight (calibrated via 500k Monte Carlo simulation) */
  baseWeight: number;
  /** Free Spins RNG weight */
  freeSpinWeight: number;
}

export const FIVE_LIONS_SYMBOLS: Record<FiveLionsSymbolId, FiveLionsSymbolDef> = {
  dragon: {
    id: 'dragon',
    name: 'Dragão Dourado',
    shortLabel: 'Dragão',
    tier: 'high',
    accentHex: 0xdc2626,
    accentCss: '#ef4444',
    payouts: { 3: 0.5, 4: 1.5, 5: 4.0, 6: 25.0 },
    baseWeight: 41,
    freeSpinWeight: 52,
  },
  phoenix: {
    id: 'phoenix',
    name: 'Fénix Dourada',
    shortLabel: 'Fénix',
    tier: 'high',
    accentHex: 0x9333ea,
    accentCss: '#a855f7',
    payouts: { 3: 0.35, 4: 0.75, 5: 2.0, 6: 5.0 },
    baseWeight: 60,
    freeSpinWeight: 72,
  },
  frog: {
    id: 'frog',
    name: 'Sapo da Sorte',
    shortLabel: 'Sapo',
    tier: 'high',
    accentHex: 0x10b981,
    accentCss: '#10b981',
    payouts: { 3: 0.35, 4: 0.75, 5: 2.0, 6: 5.0 },
    baseWeight: 62,
    freeSpinWeight: 74,
  },
  koi: {
    id: 'koi',
    name: 'Peixe Koi Dourado',
    shortLabel: 'Koi',
    tier: 'high',
    accentHex: 0x2563eb,
    accentCss: '#3b82f6',
    payouts: { 3: 0.2, 4: 0.45, 5: 1.0, 6: 2.5 },
    baseWeight: 80,
    freeSpinWeight: 92,
  },
  turtle: {
    id: 'turtle',
    name: 'Tartaruga Dourada',
    shortLabel: 'Tartaruga',
    tier: 'high',
    accentHex: 0x0d9488,
    accentCss: '#14b8a6',
    payouts: { 3: 0.2, 4: 0.45, 5: 1.0, 6: 2.5 },
    baseWeight: 84,
    freeSpinWeight: 96,
  },
  ace: {
    id: 'ace',
    name: 'Ás Imperial (A)',
    shortLabel: 'A',
    tier: 'low',
    accentHex: 0xb91c1c,
    accentCss: '#f87171',
    payouts: { 3: 0.1, 4: 0.25, 5: 0.5, 6: 1.25 },
    baseWeight: 168,
    freeSpinWeight: 162,
  },
  king: {
    id: 'king',
    name: 'Rei Imperial (K)',
    shortLabel: 'K',
    tier: 'low',
    accentHex: 0x1d4ed8,
    accentCss: '#60a5fa',
    payouts: { 3: 0.1, 4: 0.25, 5: 0.5, 6: 1.25 },
    baseWeight: 172,
    freeSpinWeight: 166,
  },
  queen: {
    id: 'queen',
    name: 'Dama Imperial (Q)',
    shortLabel: 'Q',
    tier: 'low',
    accentHex: 0x7e22ce,
    accentCss: '#c084fc',
    payouts: { 3: 0.08, 4: 0.2, 5: 0.4, 6: 1.0 },
    baseWeight: 184,
    freeSpinWeight: 176,
  },
  jack: {
    id: 'jack',
    name: 'Valete Imperial (J)',
    shortLabel: 'J',
    tier: 'low',
    accentHex: 0x047857,
    accentCss: '#34d399',
    payouts: { 3: 0.08, 4: 0.2, 5: 0.4, 6: 1.0 },
    baseWeight: 190,
    freeSpinWeight: 182,
  },
  ten: {
    id: 'ten',
    name: 'Dez Imperial (10)',
    shortLabel: '10',
    tier: 'low',
    accentHex: 0xb45309,
    accentCss: '#fbbf24',
    payouts: { 3: 0.06, 4: 0.15, 5: 0.35, 6: 1.0 },
    baseWeight: 198,
    freeSpinWeight: 190,
  },
  wild: {
    id: 'wild',
    name: 'Leão Dourado (Wild)',
    shortLabel: 'Wild',
    tier: 'wild',
    accentHex: 0xf59e0b,
    accentCss: '#fbbf24',
    payouts: { 3: 0, 4: 0, 5: 0, 6: 0 },
    baseWeight: 23,
    freeSpinWeight: 43,
  },
  scatter: {
    id: 'scatter',
    name: 'Yin-Yang (Scatter)',
    shortLabel: 'Scatter',
    tier: 'scatter',
    accentHex: 0xe5b84b,
    accentCss: '#e5b84b',
    payouts: { 3: 3.0, 4: 5.0, 5: 25.0, 6: 100.0 },
    baseWeight: 0, // Controlled via dedicated per-reel Scatter probability
    freeSpinWeight: 0,
  },
};

export const REGULAR_SYMBOL_IDS: FiveLionsRegularSymbolId[] = [
  'dragon',
  'phoenix',
  'frog',
  'koi',
  'turtle',
  'ace',
  'king',
  'queen',
  'jack',
  'ten',
];

export const PAYTABLE_ORDER: FiveLionsSymbolId[] = [
  'dragon',
  'phoenix',
  'frog',
  'koi',
  'turtle',
  'ace',
  'king',
  'queen',
  'jack',
  'ten',
];

export type FreeSpinVolatilityId =
  | 'fs_25'
  | 'fs_20'
  | 'fs_15'
  | 'fs_13'
  | 'fs_10'
  | 'fs_6'
  | 'fs_mystery';

export interface FreeSpinVolatilityOption {
  id: FreeSpinVolatilityId;
  title: string;
  spins: number | null; // null for mystery
  multipliers: readonly [number, number, number] | null; // null for mystery
  accentCss: string;
  badgeBg: string;
  volatilityLabel: string;
  description: string;
}

/**
 * Exact 7 Free Spins Volatility Picker options (Pragmatic Play 5 Lions Megaways).
 */
export const FREE_SPIN_OPTIONS: FreeSpinVolatilityOption[] = [
  {
    id: 'fs_25',
    title: '25 Rodadas',
    spins: 25,
    multipliers: [2, 3, 5],
    accentCss: '#34d399',
    badgeBg: 'from-emerald-900/75 to-emerald-950/90',
    volatilityLabel: 'Equilibrada',
    description: 'Mais rodadas com multiplicadores constantes',
  },
  {
    id: 'fs_20',
    title: '20 Rodadas',
    spins: 20,
    multipliers: [3, 5, 8],
    accentCss: '#38bdf8',
    badgeBg: 'from-sky-900/75 to-slate-950/90',
    volatilityLabel: 'Média-Alta',
    description: 'Bom ritmo de cascatas e Wilds até 8×',
  },
  {
    id: 'fs_15',
    title: '15 Rodadas',
    spins: 15,
    multipliers: [5, 8, 10],
    accentCss: '#a78bfa',
    badgeBg: 'from-violet-900/75 to-indigo-950/90',
    volatilityLabel: 'Alta',
    description: 'Clássico equilíbrio entre rodadas e 10×',
  },
  {
    id: 'fs_13',
    title: '13 Rodadas',
    spins: 13,
    multipliers: [8, 10, 15],
    accentCss: '#f472b6',
    badgeBg: 'from-fuchsia-900/75 to-purple-950/90',
    volatilityLabel: 'Alta+',
    description: 'Multiplicadores fortes até 15×',
  },
  {
    id: 'fs_10',
    title: '10 Rodadas',
    spins: 10,
    multipliers: [10, 15, 30],
    accentCss: '#fb923c',
    badgeBg: 'from-orange-900/75 to-amber-950/90',
    volatilityLabel: 'Muito Alta',
    description: 'Explosões massivas com Wilds de 30×',
  },
  {
    id: 'fs_6',
    title: '6 Rodadas',
    spins: 6,
    multipliers: [15, 30, 40],
    accentCss: '#ef4444',
    badgeBg: 'from-red-900/75 to-rose-950/90',
    volatilityLabel: 'Extrema',
    description: 'Máximo risco, Wilds épicos até 40×!',
  },
  {
    id: 'fs_mystery',
    title: 'Mistério ?',
    spins: null,
    multipliers: null,
    accentCss: '#E5B84B',
    badgeBg: 'from-amber-700/65 via-yellow-900/75 to-slate-950/95',
    volatilityLabel: 'Aleatória',
    description: 'Combinação surpresa de rodadas + multiplicadores (até 25 FS & 40×!)',
  },
];

export const MYSTERY_SPIN_POOL = [25, 20, 15, 13, 10, 6] as const;
export const MYSTERY_MULTIPLIER_POOLS: readonly (readonly [number, number, number])[] = [
  [2, 3, 5],
  [3, 5, 8],
  [5, 8, 10],
  [8, 10, 15],
  [10, 15, 30],
  [15, 30, 40],
];
