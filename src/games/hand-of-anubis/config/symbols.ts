/**
 * Hand of Anubis symbol ids, labels and cluster paytable.
 * Pays are multiples of the base bet for clusters of 5, 6, 7, 8, 9, 10 and 11+ cells.
 */

export const LOW_SYMBOLS = ['ten', 'jack', 'queen', 'king', 'ace'] as const;
export const HIGH_SYMBOLS = ['scarab', 'eye_of_ra', 'ankh', 'cobra', 'pharaoh'] as const;
/** Paytable order: lows first, then highs (also the cluster evaluation order). */
export const PAYING_SYMBOLS = [...LOW_SYMBOLS, ...HIGH_SYMBOLS] as const;

export type LowSymbolId = (typeof LOW_SYMBOLS)[number];
export type HighSymbolId = (typeof HIGH_SYMBOLS)[number];
export type PayingSymbolId = LowSymbolId | HighSymbolId;

/** Wilds with their own multiplier; base game only, max 1 of each per spin. */
export type SoulOrbId = 'red_orb' | 'blue_orb';
/** Underworld-only specials: not wild, never pay. */
export type UnderworldSpecialId = 'green_orb' | 'anubis_mult' | 'epic_anubis_mult';
export type SymbolId = PayingSymbolId | SoulOrbId | 'scatter' | UnderworldSpecialId;

export const JUDGMENT_BLOCK_KINDS = [
  'blank',
  'skull',
  'epic_skull',
  'anubis_skull',
  'epic_anubis_skull',
  'ice',
  'crusher',
] as const;
export type JudgmentBlockKind = (typeof JUDGMENT_BLOCK_KINDS)[number];

export const SYMBOL_LABELS: Readonly<Record<SymbolId, string>> = {
  ten: '10',
  jack: 'J',
  queen: 'Q',
  king: 'K',
  ace: 'A',
  scarab: 'Scarab',
  eye_of_ra: 'Eye of Ra',
  ankh: 'Ankh',
  cobra: 'Cobra',
  pharaoh: 'Pharaoh',
  red_orb: 'Red Soul Orb',
  blue_orb: 'Blue Soul Orb',
  scatter: 'Pharaoh Skull',
  green_orb: 'Green Soul Orb',
  anubis_mult: 'Anubis',
  epic_anubis_mult: 'Anubis Épico',
};

/** Cluster pays for sizes 5, 6, 7, 8, 9, 10 and 11+ (index 0..6). */
export type ClusterPayRow = readonly [number, number, number, number, number, number, number];

/**
 * Calibrated paytable (Hacksaw-like scale: roughly half of the previous table, so the Underworld
 * with clumped premiums and correctly ordered multipliers closes near 96.29% at 129x).
 * Kept within 0.1-15x (lows) and 0.3-60x (highs), strictly increasing with cluster size.
 */
export const PAYTABLE: Readonly<Record<PayingSymbolId, ClusterPayRow>> = {
  ten: [0.1, 0.15, 0.2, 0.3, 0.5, 1, 2.5],
  jack: [0.12, 0.18, 0.25, 0.38, 0.62, 1.25, 3],
  queen: [0.15, 0.2, 0.3, 0.5, 0.75, 1.5, 4],
  king: [0.2, 0.25, 0.38, 0.62, 1, 2, 5],
  ace: [0.25, 0.38, 0.5, 0.75, 1.25, 2.5, 7.5],
  scarab: [0.3, 0.5, 0.75, 1, 1.5, 3, 10],
  eye_of_ra: [0.4, 0.62, 1, 1.5, 2, 4, 12.5],
  ankh: [0.5, 0.75, 1.25, 2, 2.5, 5, 15],
  cobra: [0.75, 1, 1.5, 2.5, 3.75, 7.5, 20],
  pharaoh: [1, 1.5, 2.5, 3.75, 5, 12.5, 30],
};

// Paytable column bounds; PAYTABLE_MIN_SIZE must match MIN_CLUSTER_SIZE in mathConfig.ts.
const PAYTABLE_MIN_SIZE = 5;
const PAYTABLE_MAX_SIZE = 11;

const PAYING_SET: ReadonlySet<SymbolId> = new Set<SymbolId>(PAYING_SYMBOLS);

export function isPaying(s: SymbolId): s is PayingSymbolId {
  return PAYING_SET.has(s);
}

export function isSoulOrb(s: SymbolId): s is SoulOrbId {
  return s === 'red_orb' || s === 'blue_orb';
}

/** Table pay (multiple of base bet) for a cluster of `size` cells; 0 below 5. */
export function clusterPay(symbol: PayingSymbolId, size: number): number {
  if (!(size >= PAYTABLE_MIN_SIZE)) return 0;
  const index = Math.min(Math.floor(size), PAYTABLE_MAX_SIZE) - PAYTABLE_MIN_SIZE;
  return PAYTABLE[symbol][index];
}
