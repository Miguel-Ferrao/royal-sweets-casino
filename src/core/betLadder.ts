import { UNITS, MAX_STAKE, maximum, cents, coins, compare, affordable, type Money } from './money.ts';

export const SAFE_COIN_LIMIT = MAX_STAKE;
// Kept as a compatibility entry point for the catalog and older consumers.
export function safeMaxBet(_maxWinMultiplier?: number): number {
  return MAX_STAKE;
}

/** Clean `1, 2, 5 × 10^n` values strictly above `from` and up to `upTo` (inclusive). */
export function dynamicBetSteps(from: number, upTo: number): number[] {
  const out: number[] = [];
  if (!Number.isFinite(from) || !Number.isFinite(upTo) || upTo <= from) return out;
  for (let exp = 0; exp <= 33; exp++) {
    for (const m of [1, 2, 5]) {
      const v = Number(`${m}e${exp}`);
      if (v > upTo) return out;
      if (v > from) out.push(v);
    }
  }
  return out;
}

export interface BetLadderOptions {
  /** Classic fixed steps (kept untouched). */
  baseSteps: readonly number[];
  balance: Money;
  maxWinMultiplier: number;
  minBet?: number;
  /** Cost of one spin as a multiple of the bet (ante, bonus hunt...). */
  stakeMultiplier?: number;
  /** Manual bet typed by the player, kept on the ladder while valid. */
  customBet?: number | null;
}

/**
 * Classic steps (from `minBet`, below the technical cap) followed by dynamic `1-2-5` steps up to
 * the biggest bet the balance covers, plus the player's manual bet. Sorted and unique.
 */
export function buildBetLadder(options: BetLadderOptions): number[] {
  const cap = safeMaxBet(options.maxWinMultiplier);
  const minBet = options.minBet ?? 0;
  const mult = options.stakeMultiplier && options.stakeMultiplier > 0 ? options.stakeMultiplier : 1;
  const balance = Number.isFinite(Number(options.balance)) ? options.balance : 0;
  const classic = options.baseSteps.filter((n) => n >= minBet && n <= cap);
  const top = classic.length > 0 ? classic[classic.length - 1] : 0;
  const limit = maximum(balance, mult);
  const dynamic = dynamicBetSteps(top, Number(limit)).filter(n => compare(n, limit) <= 0);
  const set = new Set<number>([...classic, ...dynamic]);
  const custom = options.customBet;
  if (custom !== undefined && custom !== null && Number.isFinite(custom) && custom >= minBet && custom > 0 && custom <= cap) {
    set.add(custom);
  }
  const ladder = [...set].sort((a, b) => a - b);
  return ladder.length > 0 ? ladder : [minBet > 0 ? minBet : 1];
}

/** Highest index whose cost (`step × stakeMultiplier`) the balance covers; 0 when none. */
export function highestAffordableIndex(ladder: readonly number[], balance: Money, stakeMultiplier = 1): number {
  const mult = stakeMultiplier > 0 ? stakeMultiplier : 1;
  for (let i = ladder.length - 1; i >= 0; i--) {
    if (affordable(balance, ladder[i], mult)) return i;
  }
  return 0;
}

/**
 * Parses a typed bet: `50B`, `2.5T`, `2,5 t`, `1 500`, `1.000.000`, `750k`. Returns null when it
 * is not a finite number > 0. Results are rounded to cents.
 */
export function parseBetInput(raw: string): Money | null {
  if (typeof raw !== 'string' || raw.length > 80) return null;
  const text = raw.trim().toLowerCase().replace(/\s+/g, '');
  const match = /^([0-9.,]+)([a-z]+)?$/.exec(text);
  if (!match) return null;
  let digits = match[1];
  const suffix = match[2] ?? '';
  // Separators only between digits (no `..5`, `5.`, `1,,0`).
  if (!/^\d+(?:[.,]\d+)*$/.test(digits)) return null;
  const commas = (digits.match(/,/g) ?? []).length;
  const dots = (digits.match(/\./g) ?? []).length;
  if (commas > 0 && dots > 0) {
    // The last separator is the decimal one; the other groups thousands.
    const decimal = digits.lastIndexOf(',') > digits.lastIndexOf('.') ? ',' : '.';
    const group = decimal === ',' ? '.' : ',';
    digits = digits.split(group).join('').replace(decimal, '.');
  } else if (commas + dots > 1) {
    // `1.000.000` / `1,000,000`: grouping only.
    digits = digits.replace(/[.,]/g, '');
  } else if (commas === 1) {
    digits = digits.replace(',', '.');
  } else if (dots === 1 && suffix === '' && /^\d{1,3}\.\d{3}$/.test(digits)) {
    // pt-PT `1.500` means one thousand five hundred.
    digits = digits.replace('.', '');
  }
  if (!/^\d*\.?\d+$|^\d+\.$/.test(digits)) return null;
  const index = UNITS.findIndex(unit => unit.toLowerCase() === suffix);
  if (index < 0) return null;
  const value = cents(digits, index * 3);
  return value > 0n ? coins(value) : null;
}

export type BetInputError = 'invalid' | 'below_min' | 'above_balance' | 'above_cap';

export function validateBet(
  value: Money | null,
  limits: { balance: Money; maxWinMultiplier: number; minBet?: number; stakeMultiplier?: number },
): { ok: true; value: Money } | { ok: false; error: BetInputError } {
  if (value === null || !Number.isFinite(Number(value)) || Number(value) <= 0) return { ok: false, error: 'invalid' };
  if (limits.minBet !== undefined && compare(value, limits.minBet) < 0) return { ok: false, error: 'below_min' };
  if (compare(value, MAX_STAKE) > 0) return { ok: false, error: 'above_cap' };
  const mult = limits.stakeMultiplier && limits.stakeMultiplier > 0 ? limits.stakeMultiplier : 1;
  if (!affordable(MAX_STAKE, value, mult)) return { ok: false, error: 'above_cap' };
  if (!affordable(limits.balance, value, mult)) return { ok: false, error: 'above_balance' };
  return { ok: true, value };
}

export const BET_INPUT_ERRORS: Record<BetInputError, string> = {
  invalid: 'Aposta inválida',
  below_min: 'Abaixo da aposta mínima',
  above_balance: 'Saldo insuficiente',
  above_cap: 'Acima do limite técnico',
};

/**
 * Stable full ladder used for index-based bet state: classic steps, then `1-2-5` steps up to the
 * technical cap, plus the manual bet. Indices never shift when the balance moves mid-round; the
 * balance only limits the highest selectable index (see `highestAffordableIndex`).
 */
export function fullBetLadder(
  baseSteps: readonly number[],
  maxWinMultiplier: number,
  minBet = 0,
  customBet: number | null = null,
): number[] {
  return buildBetLadder({ baseSteps, balance: SAFE_COIN_LIMIT, maxWinMultiplier, minBet, customBet });
}
