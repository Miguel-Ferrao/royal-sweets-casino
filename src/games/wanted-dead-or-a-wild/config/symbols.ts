/**
 * Wanted Dead or a Wild (Hacksaw Gaming) — symbols, paytable and 15 fixed paylines on a 5×5 grid.
 */

export type LowSymbolId = '10' | 'J' | 'Q' | 'K' | 'A';
export type MidSymbolId = 'skull' | 'outlaw';
export type HighSymbolId = 'moneyBag' | 'whiskey';
export type TopSymbolId = 'revolver';

export type RegularSymbolId = LowSymbolId | MidSymbolId | HighSymbolId | TopSymbolId;
export type PayingSymbolId = RegularSymbolId | 'wild';
export type BonusScatterId = 'bonusTrain' | 'bonusDuel' | 'bonusDead';
export type SpecialSymbolId = 'vs' | BonusScatterId;
export type SymbolId = PayingSymbolId | SpecialSymbolId;

export type BonusModeId = 'train' | 'duel' | 'dead';

export const GRID_COLS = 5;
export const GRID_ROWS = 5;

export const REGULAR_SYMBOLS: readonly RegularSymbolId[] = [
  '10',
  'J',
  'Q',
  'K',
  'A',
  'skull',
  'outlaw',
  'moneyBag',
  'whiskey',
  'revolver',
] as const;

export const BONUS_SCATTERS: readonly BonusScatterId[] = [
  'bonusTrain',
  'bonusDuel',
  'bonusDead',
] as const;

/** Official Hacksaw Gaming DuelReels™ VS multiplier set. */
export const VS_MULTIPLIERS = [2, 3, 4, 5, 6, 7, 8, 9, 10, 20, 25, 50, 100] as const;
export type VsMultiplier = (typeof VS_MULTIPLIERS)[number];

export interface SymbolDefinition {
  readonly id: SymbolId;
  readonly name: string;
  readonly tier: 'low' | 'mid' | 'high' | 'top' | 'wild' | 'vs' | 'scatter';
  /** Payout multipliers (× total bet) for 3, 4, 5 of a kind left-to-right. */
  readonly payouts?: readonly [number, number, number];
}

export const WANTED_SYMBOLS: Readonly<Record<SymbolId, SymbolDefinition>> = {
  '10': { id: '10', name: '10', tier: 'low', payouts: [0.1, 0.5, 1] },
  J: { id: 'J', name: 'J', tier: 'low', payouts: [0.1, 0.5, 1] },
  Q: { id: 'Q', name: 'Q', tier: 'low', payouts: [0.1, 0.5, 1] },
  K: { id: 'K', name: 'K', tier: 'low', payouts: [0.1, 0.5, 1] },
  A: { id: 'A', name: 'A', tier: 'low', payouts: [0.1, 0.5, 1] },
  skull: { id: 'skull', name: 'Crânio de Boi', tier: 'mid', payouts: [0.5, 2.5, 5] },
  outlaw: { id: 'outlaw', name: 'Bandido', tier: 'mid', payouts: [0.5, 2.5, 5] },
  moneyBag: { id: 'moneyBag', name: 'Saco de Dinheiro', tier: 'high', payouts: [1, 5, 10] },
  whiskey: { id: 'whiskey', name: 'Garrafa de Whisky', tier: 'high', payouts: [1, 5, 10] },
  revolver: { id: 'revolver', name: 'Tambor de Revólver', tier: 'top', payouts: [2, 10, 20] },
  wild: { id: 'wild', name: 'Wild', tier: 'wild', payouts: [0, 0, 20] },
  vs: { id: 'vs', name: 'VS DuelReels', tier: 'vs' },
  bonusTrain: { id: 'bonusTrain', name: 'The Great Train Robbery', tier: 'scatter' },
  bonusDuel: { id: 'bonusDuel', name: 'Duel at Dawn', tier: 'scatter' },
  bonusDead: { id: 'bonusDead', name: "Dead Man's Hand", tier: 'scatter' },
};

/**
 * 15 fixed paylines on the 5×5 grid (each entry lists the row index 0..4 for reels 0..4).
 * Geometrically balanced and vertically symmetric: every cell (col, row) is covered by
 * exactly 3 paylines, with 5 horizontals, 2 full diagonals, and 8 symmetric V/Λ/arch lines.
 */
export const PAYLINES: readonly (readonly [number, number, number, number, number])[] = [
  // 5 horizontals
  [0, 0, 0, 0, 0],
  [1, 1, 1, 1, 1],
  [2, 2, 2, 2, 2],
  [3, 3, 3, 3, 3],
  [4, 4, 4, 4, 4],
  // 2 full diagonals
  [0, 1, 2, 3, 4],
  [4, 3, 2, 1, 0],
  // 2 outer shelves (symmetric)
  [1, 0, 0, 0, 1],
  [3, 4, 4, 4, 3],
  // 2 center arches (symmetric)
  [2, 1, 0, 1, 2],
  [2, 3, 4, 3, 2],
  // 2 outer dips (symmetric)
  [0, 0, 1, 0, 0],
  [4, 4, 3, 4, 4],
  // 2 inner V / Λ (symmetric)
  [1, 2, 3, 2, 1],
  [3, 2, 1, 2, 3],
] as const;

export const SCATTER_TO_BONUS: Readonly<Record<BonusScatterId, BonusModeId>> = {
  bonusTrain: 'train',
  bonusDuel: 'duel',
  bonusDead: 'dead',
};

export const BONUS_TO_SCATTER: Readonly<Record<BonusModeId, BonusScatterId>> = {
  train: 'bonusTrain',
  duel: 'bonusDuel',
  dead: 'bonusDead',
};

export function isRegularSymbol(sym: SymbolId): sym is RegularSymbolId {
  return sym !== 'wild' && sym !== 'vs' && sym !== 'bonusTrain' && sym !== 'bonusDuel' && sym !== 'bonusDead';
}

export function isBonusScatter(sym: SymbolId): sym is BonusScatterId {
  return sym === 'bonusTrain' || sym === 'bonusDuel' || sym === 'bonusDead';
}

export function getLinePayoutMultiplier(sym: PayingSymbolId, count: number): number {
  if (count < 3 || count > 5) return 0;
  const payouts = WANTED_SYMBOLS[sym].payouts;
  if (!payouts) return 0;
  return payouts[count - 3];
}
