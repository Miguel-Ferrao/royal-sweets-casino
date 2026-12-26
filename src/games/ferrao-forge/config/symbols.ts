export type RegularSymbolId =
  | 'nexo_crm'
  | 'nexo_proposta'
  | 'nexo_hub'
  | 'nexo_wallet'
  | 'nexo_connect'
  | 'nexo_growth'
  | 'nexo_lite';

export type SpecialSymbolId = 'wild' | 'bonus';
export type SymbolId = RegularSymbolId | SpecialSymbolId;

export type SymbolTier = 'top' | 'mid' | 'low' | 'wild' | 'bonus';

export interface RegularSymbolMeta {
  readonly id: RegularSymbolId;
  readonly name: string;
  readonly tier: 'top' | 'mid' | 'low';
  /** Exact payouts in multiples of TOTAL BET for 3, 4, or 5 of a kind. */
  readonly pay: Readonly<Record<3 | 4 | 5, number>>;
}

export interface SpecialSymbolMeta {
  readonly id: SpecialSymbolId;
  readonly name: string;
  readonly tier: 'wild' | 'bonus';
}

export const REGULAR_SYMBOLS: readonly RegularSymbolId[] = [
  'nexo_crm',
  'nexo_proposta',
  'nexo_hub',
  'nexo_wallet',
  'nexo_connect',
  'nexo_growth',
  'nexo_lite',
] as const;

export const ALL_SYMBOLS: readonly SymbolId[] = [
  ...REGULAR_SYMBOLS,
  'wild',
  'bonus',
] as const;

/**
 * Exact Phoenix Forge paytable mapped 1-to-1 onto the 7 Nexo product symbols
 * (all values are multiples of TOTAL BET).
 */
export const REGULAR_SYMBOL_META: Readonly<Record<RegularSymbolId, RegularSymbolMeta>> = {
  nexo_crm: {
    id: 'nexo_crm',
    name: 'Nexo CRM',
    tier: 'top',
    pay: { 3: 1.25, 4: 5, 5: 25 },
  },
  nexo_proposta: {
    id: 'nexo_proposta',
    name: 'Nexo Proposta',
    tier: 'top',
    pay: { 3: 1, 4: 4, 5: 20 },
  },
  nexo_hub: {
    id: 'nexo_hub',
    name: 'Nexo Hub',
    tier: 'top',
    pay: { 3: 0.75, 4: 2.5, 5: 12.5 },
  },
  nexo_wallet: {
    id: 'nexo_wallet',
    name: 'Nexo Wallet',
    tier: 'mid',
    pay: { 3: 0.4, 4: 1.25, 5: 5 },
  },
  nexo_connect: {
    id: 'nexo_connect',
    name: 'Nexo Connect',
    tier: 'mid',
    pay: { 3: 0.4, 4: 1.25, 5: 5 },
  },
  nexo_growth: {
    id: 'nexo_growth',
    name: 'Nexo Growth',
    tier: 'low',
    pay: { 3: 0.15, 4: 0.5, 5: 3.75 },
  },
  nexo_lite: {
    id: 'nexo_lite',
    name: 'Nexo Lite',
    tier: 'low',
    pay: { 3: 0.15, 4: 0.5, 5: 3.75 },
  },
} as const;

export const SPECIAL_SYMBOL_META: Readonly<Record<SpecialSymbolId, SpecialSymbolMeta>> = {
  wild: {
    id: 'wild',
    name: 'Ferrão Custom · WILD',
    tier: 'wild',
  },
  bonus: {
    id: 'bonus',
    name: 'Ferrão Soluções · BONUS',
    tier: 'bonus',
  },
} as const;

export function isRegularSymbol(id: SymbolId): id is RegularSymbolId {
  return id !== 'wild' && id !== 'bonus';
}

/** Scatter payouts (multiples of TOTAL BET) for 3, 4, or 5 BONUS symbols anywhere on the grid. */
export const SCATTER_PAYTABLE: Readonly<Record<3 | 4 | 5, number>> = {
  3: 2,
  4: 5,
  5: 20,
} as const;

/** Free Spins awarded on initial Base Game trigger for 3, 4, or 5 BONUS symbols. */
export const SCATTER_FREE_SPINS: Readonly<Record<3 | 4 | 5, number>> = {
  3: 10,
  4: 15,
  5: 20,
} as const;

/** Retrigger award during Free Spins whenever 3+ BONUS symbols land. */
export const FREE_SPINS_RETRIGGER_AWARD = 5;
