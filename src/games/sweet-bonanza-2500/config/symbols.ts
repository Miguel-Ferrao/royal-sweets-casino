import { SYMBOL_SPRITE_URLS } from '../assets';

export type RegularSymbolId =
  | 'banana'
  | 'grapes'
  | 'watermelon'
  | 'plum'
  | 'apple'
  | 'blue_candy'
  | 'green_candy'
  | 'purple_candy'
  | 'red_heart';

export type SpecialSymbolId = 'scatter' | 'multiplier_bomb';

export type SymbolId = RegularSymbolId | SpecialSymbolId;

export interface SymbolPayouts {
  /** Multiplier of base bet for 8-9 symbols anywhere on the grid */
  tier8_9: number;
  /** Multiplier of base bet for 10-11 symbols anywhere on the grid */
  tier10_11: number;
  /** Multiplier of base bet for 12+ symbols anywhere on the grid */
  tier12Plus: number;
}

export interface SymbolDefinition {
  id: SymbolId;
  name: string;
  tier: 'low' | 'high' | 'special';
  /** Base RNG weight for regular spins */
  weight: number;
  /** Slightly boosted high-candy weights in Free Spins */
  freeSpinWeight: number;
  /** Particle burst hex color for WebGL EffectsLayer */
  particleColor: number;
  /** Accent hex CSS color for HUD / paytable */
  accentHex: string;
  /** Bundled WebP sprite URL (also packed in symbols-atlas.json) */
  spriteUrl: string;
  payouts?: SymbolPayouts;
}

export const SYMBOLS: Record<SymbolId, SymbolDefinition> = {
  banana: {
    id: 'banana',
    name: 'Bananas Douradas',
    tier: 'low',
    weight: 168,
    freeSpinWeight: 158,
    particleColor: 0xfacc15,
    accentHex: '#facc15',
    spriteUrl: SYMBOL_SPRITE_URLS.banana,
    payouts: { tier8_9: 0.25, tier10_11: 0.75, tier12Plus: 2 },
  },
  grapes: {
    id: 'grapes',
    name: 'Uvas Doces',
    tier: 'low',
    weight: 154,
    freeSpinWeight: 146,
    particleColor: 0xa855f7,
    accentHex: '#a855f7',
    spriteUrl: SYMBOL_SPRITE_URLS.grapes,
    payouts: { tier8_9: 0.4, tier10_11: 0.9, tier12Plus: 4 },
  },
  watermelon: {
    id: 'watermelon',
    name: 'Melancia Fresca',
    tier: 'low',
    weight: 142,
    freeSpinWeight: 136,
    particleColor: 0xf43f5e,
    accentHex: '#f43f5e',
    spriteUrl: SYMBOL_SPRITE_URLS.watermelon,
    payouts: { tier8_9: 0.5, tier10_11: 1.0, tier12Plus: 5 },
  },
  plum: {
    id: 'plum',
    name: 'Ameixa Brilhante',
    tier: 'low',
    weight: 128,
    freeSpinWeight: 124,
    particleColor: 0xc026d3,
    accentHex: '#c026d3',
    spriteUrl: SYMBOL_SPRITE_URLS.plum,
    payouts: { tier8_9: 0.8, tier10_11: 1.2, tier12Plus: 8 },
  },
  apple: {
    id: 'apple',
    name: 'Maçã Caramelizada',
    tier: 'low',
    weight: 118,
    freeSpinWeight: 114,
    particleColor: 0xef4444,
    accentHex: '#ef4444',
    spriteUrl: SYMBOL_SPRITE_URLS.apple,
    payouts: { tier8_9: 1.0, tier10_11: 1.5, tier12Plus: 10 },
  },
  blue_candy: {
    id: 'blue_candy',
    name: 'Cristal Azul',
    tier: 'high',
    weight: 94,
    freeSpinWeight: 98,
    particleColor: 0x38bdf8,
    accentHex: '#38bdf8',
    spriteUrl: SYMBOL_SPRITE_URLS.blue_candy,
    payouts: { tier8_9: 1.5, tier10_11: 2.0, tier12Plus: 12 },
  },
  green_candy: {
    id: 'green_candy',
    name: 'Esmeralda Doce',
    tier: 'high',
    weight: 82,
    freeSpinWeight: 86,
    particleColor: 0x22c55e,
    accentHex: '#22c55e',
    spriteUrl: SYMBOL_SPRITE_URLS.green_candy,
    payouts: { tier8_9: 2.0, tier10_11: 5.0, tier12Plus: 15 },
  },
  purple_candy: {
    id: 'purple_candy',
    name: 'Ametista Doce',
    tier: 'high',
    weight: 68,
    freeSpinWeight: 74,
    particleColor: 0xc084fc,
    accentHex: '#c084fc',
    spriteUrl: SYMBOL_SPRITE_URLS.purple_candy,
    payouts: { tier8_9: 2.5, tier10_11: 10.0, tier12Plus: 25 },
  },
  red_heart: {
    id: 'red_heart',
    name: 'Coração Rubi',
    tier: 'high',
    weight: 46,
    freeSpinWeight: 54,
    particleColor: 0xfb7185,
    accentHex: '#fb7185',
    spriteUrl: SYMBOL_SPRITE_URLS.red_heart,
    payouts: { tier8_9: 10.0, tier10_11: 25.0, tier12Plus: 50 },
  },
  scatter: {
    id: 'scatter',
    name: 'Chupa-Chupa Scatter',
    tier: 'special',
    weight: 0,
    freeSpinWeight: 0,
    particleColor: 0xff66b2,
    accentHex: '#f472b6',
    spriteUrl: SYMBOL_SPRITE_URLS.scatter,
  },
  multiplier_bomb: {
    id: 'multiplier_bomb',
    name: 'Bomba Multiplicadora',
    tier: 'special',
    weight: 0,
    freeSpinWeight: 0,
    particleColor: 0xfbbf24,
    accentHex: '#fbbf24',
    spriteUrl: SYMBOL_SPRITE_URLS.multiplier_bomb,
  },
};

export const REGULAR_SYMBOL_IDS: RegularSymbolId[] = [
  'banana',
  'grapes',
  'watermelon',
  'plum',
  'apple',
  'blue_candy',
  'green_candy',
  'purple_candy',
  'red_heart',
];

export const PAYTABLE_ORDER: RegularSymbolId[] = [
  'red_heart',
  'purple_candy',
  'green_candy',
  'blue_candy',
  'apple',
  'plum',
  'watermelon',
  'grapes',
  'banana',
];

export const SCATTER_PAYOUTS: Record<number, number> = {
  4: 3,
  5: 5,
  6: 100,
};

export function getRegularSymbolPayoutMultiplier(
  symbolId: RegularSymbolId,
  count: number
): number {
  const payouts = SYMBOLS[symbolId].payouts;
  if (!payouts || count < 8) return 0;
  if (count >= 12) return payouts.tier12Plus;
  if (count >= 10) return payouts.tier10_11;
  return payouts.tier8_9;
}

export function getScatterPayoutMultiplier(count: number): number {
  if (count >= 6) return SCATTER_PAYOUTS[6];
  if (count === 5) return SCATTER_PAYOUTS[5];
  if (count === 4) return SCATTER_PAYOUTS[4];
  return 0;
}
