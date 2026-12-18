export type GodMode = 'olympus' | 'hades';

export type ZvhSymbolId =
  | 'god'      // Zeus (Olympus) / Hades (Hades) — 20x for 5
  | 'beast'    // Pegasus (Olympus) / Cerberus (Hades) — 10x for 5
  | 'bird'     // Golden Eagle (Olympus) / Fire Phoenix (Hades) — 10x for 5
  | 'helmet'   // Spartan Helmet / Underworld Helmet — 5x for 5
  | 'chalice'  // Golden Chalice / Fire Chalice — 5x for 5
  | 'ace'      // A — 1x for 5
  | 'king'     // K — 1x for 5
  | 'queen'    // Q — 1x for 5
  | 'jack'     // J — 1x for 5
  | 'ten'      // 10 — 1x for 5
  | 'wild'     // Regular Wild — 20x for 5
  | 'exp_wild' // Expanding Wild (Zeus vs Hades Battle, 2x..100x)
  | 'scatter'; // BONUS Temple Scatter (Reels 1, 3, 5)

export type PayingSymbolId = Exclude<ZvhSymbolId, 'scatter' | 'exp_wild'>;

export interface ZvhSymbolMeta {
  id: ZvhSymbolId;
  nameOlympus: string;
  nameHades: string;
  tier: 'high' | 'low' | 'wild' | 'exp_wild' | 'scatter';
  accentOlympus: number;
  accentHades: number;
  /** Payout multipliers of TOTAL BET for 3, 4, and 5 of a kind on a payline */
  payouts: { 3: number; 4: number; 5: number };
}

export const ZVH_SYMBOLS: Record<ZvhSymbolId, ZvhSymbolMeta> = {
  god: {
    id: 'god',
    nameOlympus: 'Zeus',
    nameHades: 'Hades',
    tier: 'high',
    accentOlympus: 0x38bdf8,
    accentHades: 0xf97316,
    payouts: { 3: 2.0, 4: 10.0, 5: 20.0 },
  },
  beast: {
    id: 'beast',
    nameOlympus: 'Pégaso',
    nameHades: 'Cérbero',
    tier: 'high',
    accentOlympus: 0x60a5fa,
    accentHades: 0xef4444,
    payouts: { 3: 1.0, 4: 5.0, 5: 10.0 },
  },
  bird: {
    id: 'bird',
    nameOlympus: 'Águia Dourada',
    nameHades: 'Fénix de Fogo',
    tier: 'high',
    accentOlympus: 0xfacc15,
    accentHades: 0xfb923c,
    payouts: { 3: 1.0, 4: 5.0, 5: 10.0 },
  },
  helmet: {
    id: 'helmet',
    nameOlympus: 'Elmo Espartano',
    nameHades: 'Elmo do Submundo',
    tier: 'high',
    accentOlympus: 0x93c5fd,
    accentHades: 0xf87171,
    payouts: { 3: 0.5, 4: 2.5, 5: 5.0 },
  },
  chalice: {
    id: 'chalice',
    nameOlympus: 'Cálice Dourado',
    nameHades: 'Cálice de Fogo',
    tier: 'high',
    accentOlympus: 0xfde047,
    accentHades: 0xea580c,
    payouts: { 3: 0.5, 4: 2.5, 5: 5.0 },
  },
  ace: {
    id: 'ace',
    nameOlympus: 'Ás (A)',
    nameHades: 'Ás (A)',
    tier: 'low',
    accentOlympus: 0xc084fc,
    accentHades: 0xc084fc,
    payouts: { 3: 0.1, 4: 0.5, 5: 1.0 },
  },
  king: {
    id: 'king',
    nameOlympus: 'Rei (K)',
    nameHades: 'Rei (K)',
    tier: 'low',
    accentOlympus: 0xfacc15,
    accentHades: 0xfacc15,
    payouts: { 3: 0.1, 4: 0.5, 5: 1.0 },
  },
  queen: {
    id: 'queen',
    nameOlympus: 'Dama (Q)',
    nameHades: 'Dama (Q)',
    tier: 'low',
    accentOlympus: 0xfbbf24,
    accentHades: 0xfbbf24,
    payouts: { 3: 0.1, 4: 0.5, 5: 1.0 },
  },
  jack: {
    id: 'jack',
    nameOlympus: 'Valete (J)',
    nameHades: 'Valete (J)',
    tier: 'low',
    accentOlympus: 0x4ade80,
    accentHades: 0x4ade80,
    payouts: { 3: 0.1, 4: 0.5, 5: 1.0 },
  },
  ten: {
    id: 'ten',
    nameOlympus: 'Dez (10)',
    nameHades: 'Dez (10)',
    tier: 'low',
    accentOlympus: 0x60a5fa,
    accentHades: 0x60a5fa,
    payouts: { 3: 0.1, 4: 0.5, 5: 1.0 },
  },
  wild: {
    id: 'wild',
    nameOlympus: 'Wild Relâmpago',
    nameHades: 'Wild Infernal',
    tier: 'wild',
    accentOlympus: 0x38bdf8,
    accentHades: 0xf97316,
    payouts: { 3: 2.0, 4: 10.0, 5: 20.0 },
  },
  exp_wild: {
    id: 'exp_wild',
    nameOlympus: 'Expanding Wild (Batalha)',
    nameHades: 'Expanding Wild (Batalha)',
    tier: 'exp_wild',
    accentOlympus: 0x38bdf8,
    accentHades: 0xf97316,
    payouts: { 3: 2.0, 4: 10.0, 5: 20.0 },
  },
  scatter: {
    id: 'scatter',
    nameOlympus: 'Templo do Olimpo (BONUS)',
    nameHades: 'Templo de Hades (BONUS)',
    tier: 'scatter',
    accentOlympus: 0x7dd3fc,
    accentHades: 0xfb923c,
    payouts: { 3: 0, 4: 0, 5: 0 },
  },
};

export const ZVH_PAYTABLE_ORDER: ZvhSymbolId[] = [
  'wild',
  'god',
  'beast',
  'bird',
  'helmet',
  'chalice',
  'ace',
  'king',
  'queen',
  'jack',
  'ten',
];

export interface GodModeConfig {
  mode: GodMode;
  label: string;
  volatilityLabel: string;
  description: string;
  freeSpinsBuyMultiplier: number;
  superFreeSpinsBuyMultiplier: number;
  accentHex: string;
}

export const GOD_MODE_CONFIG: Record<GodMode, GodModeConfig> = {
  olympus: {
    mode: 'olympus',
    label: 'OLYMPUS',
    volatilityLabel: 'Volatilidade Alta',
    description: 'Free Spins mais frequentes com ganhos médios equilibrados.',
    freeSpinsBuyMultiplier: 75,
    superFreeSpinsBuyMultiplier: 300,
    accentHex: '#38BDF8',
  },
  hades: {
    mode: 'hades',
    label: 'HADES',
    volatilityLabel: 'Volatilidade Muito Alta',
    description: 'Free Spins mais raras com enorme potencial de pagamento.',
    freeSpinsBuyMultiplier: 150,
    superFreeSpinsBuyMultiplier: 300,
    accentHex: '#F97316',
  },
};
