export type MerlinSymbolId =
  | 'merlin'
  | 'owl'
  | 'staff'
  | 'potion'
  | 'ace'
  | 'king'
  | 'queen'
  | 'jack'
  | 'ten'
  | 'nine'
  | 'wild'
  | 'scatter'
  | 'lightning';

export type RegularMerlinSymbolId =
  | 'merlin'
  | 'owl'
  | 'staff'
  | 'potion'
  | 'ace'
  | 'king'
  | 'queen'
  | 'jack'
  | 'ten'
  | 'nine';

export interface MerlinSymbolDef {
  id: MerlinSymbolId;
  name: string;
  tier: 'high' | 'low' | 'wild' | 'scatter' | 'lightning';
  /** Minimum adjacent reels from reel 1 required to pay */
  minCount: number;
  /** Paytable multipliers (× base bet) per single way for count 2..6 */
  payouts: Partial<Record<2 | 3 | 4 | 5 | 6, number>>;
  colorHex: string;
  accentNum: number;
}

export const REGULAR_MERLIN_SYMBOLS: RegularMerlinSymbolId[] = [
  'merlin',
  'owl',
  'staff',
  'potion',
  'ace',
  'king',
  'queen',
  'jack',
  'ten',
  'nine',
];

export const ALL_MERLIN_SYMBOLS: MerlinSymbolId[] = [
  ...REGULAR_MERLIN_SYMBOLS,
  'wild',
  'scatter',
  'lightning',
];

export const MERLIN_SYMBOLS: Record<MerlinSymbolId, MerlinSymbolDef> = {
  merlin: {
    id: 'merlin',
    name: 'Merlin',
    tier: 'high',
    minCount: 2,
    payouts: { 2: 0.5, 3: 1, 4: 5, 5: 10, 6: 20 },
    colorHex: '#38BDF8',
    accentNum: 0x38bdf8,
  },
  owl: {
    id: 'owl',
    name: 'Coruja Mágica',
    tier: 'high',
    minCount: 3,
    payouts: { 3: 0.5, 4: 2, 5: 2.5, 6: 5 },
    colorHex: '#E0F2FE',
    accentNum: 0xe0f2fe,
  },
  staff: {
    id: 'staff',
    name: 'Cajado com Gema',
    tier: 'high',
    minCount: 3,
    payouts: { 3: 0.5, 4: 1, 5: 1.5, 6: 2.5 },
    colorHex: '#A78BFA',
    accentNum: 0xa78bfa,
  },
  potion: {
    id: 'potion',
    name: 'Poção Azul',
    tier: 'high',
    minCount: 3,
    payouts: { 3: 0.25, 4: 0.5, 5: 0.75, 6: 2 },
    colorHex: '#60A5FA',
    accentNum: 0x60a5fa,
  },
  ace: {
    id: 'ace',
    name: 'Ás (A)',
    tier: 'low',
    minCount: 3,
    payouts: { 3: 0.2, 4: 0.4, 5: 0.6, 6: 1.5 },
    colorHex: '#F43F5E',
    accentNum: 0xf43f5e,
  },
  king: {
    id: 'king',
    name: 'Rei (K)',
    tier: 'low',
    minCount: 3,
    payouts: { 3: 0.2, 4: 0.4, 5: 0.5, 6: 1.25 },
    colorHex: '#C084FC',
    accentNum: 0xc084fc,
  },
  queen: {
    id: 'queen',
    name: 'Dama (Q)',
    tier: 'low',
    minCount: 3,
    payouts: { 3: 0.15, 4: 0.25, 5: 0.5, 6: 1.0 },
    colorHex: '#3B82F6',
    accentNum: 0x3b82f6,
  },
  jack: {
    id: 'jack',
    name: 'Valete (J)',
    tier: 'low',
    minCount: 3,
    payouts: { 3: 0.15, 4: 0.25, 5: 0.5, 6: 0.9 },
    colorHex: '#10B981',
    accentNum: 0x10b981,
  },
  ten: {
    id: 'ten',
    name: 'Dez (10)',
    tier: 'low',
    minCount: 3,
    payouts: { 3: 0.1, 4: 0.2, 5: 0.4, 6: 0.8 },
    colorHex: '#F59E0B',
    accentNum: 0xf59e0b,
  },
  nine: {
    id: 'nine',
    name: 'Nove (9)',
    tier: 'low',
    minCount: 3,
    payouts: { 3: 0.1, 4: 0.2, 5: 0.4, 6: 0.6 },
    colorHex: '#22D3EE',
    accentNum: 0x22d3ee,
  },
  wild: {
    id: 'wild',
    name: 'Orbe Flamejante WILD',
    tier: 'wild',
    minCount: 99,
    payouts: {},
    colorHex: '#FB7185',
    accentNum: 0xfb7185,
  },
  scatter: {
    id: 'scatter',
    name: 'Livro Mágico SCATTER',
    tier: 'scatter',
    minCount: 99,
    payouts: {},
    colorHex: '#FBBF24',
    accentNum: 0xfbbf24,
  },
  lightning: {
    id: 'lightning',
    name: 'Raio Arcano',
    tier: 'lightning',
    minCount: 99,
    payouts: {},
    colorHex: '#7DD3FC',
    accentNum: 0x7dd3fc,
  },
};
