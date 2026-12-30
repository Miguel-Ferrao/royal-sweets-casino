/**
 * Dynamic bet ladder shared by every game.
 *
 * Precision audit (client, engines, server, DB):
 * - Coins are JS floats rounded to cents with `Math.round(n * 100) / 100` (wallet store/service,
 *   engines' `roundCoins`); they are never stored as integer cents.
 * - MySQL keeps `coins`, `bet` and `win` as DECIMAL(18,2) (16 integer digits) and the PHP API
 *   rejects/clamps anything above `MAX_COINS` / `9.0e15`.
 * - Doubles stay exact for integers up to Number.MAX_SAFE_INTEGER (9,007,199,254,740,991).
 *
 * Cent rounding is only exact while `amount × 100 <= MAX_SAFE_INTEGER`, so the binding ceiling
 * for any single amount is SAFE_COIN_LIMIT = floor(MAX_SAFE_INTEGER / 100) = 90,071,992,547,409
 * coins (~90.07T), well inside the server/DB limits (9e15 / DECIMAL(18,2)). A bet is technically
 * safe when `bet × maxWinMultiplier <= SAFE_COIN_LIMIT`: the biggest possible win stays exact to
 * the cent, never becomes NaN/Infinity and is always accepted by the server.
 */

export const SAFE_COIN_LIMIT = Math.floor(Number.MAX_SAFE_INTEGER / 100);

/** Highest bet whose biggest possible win stays within SAFE_COIN_LIMIT (whole coins). */
export function safeMaxBet(maxWinMultiplier: number): number {
  const mult = Number.isFinite(maxWinMultiplier) && maxWinMultiplier >= 1 ? maxWinMultiplier : 1;
  return Math.floor(SAFE_COIN_LIMIT / mult);
}

/** Clean `1, 2, 5 × 10^n` values strictly above `from` and up to `upTo` (inclusive). */
export function dynamicBetSteps(from: number, upTo: number): number[] {
  const out: number[] = [];
  if (!Number.isFinite(from) || !Number.isFinite(upTo) || upTo <= from) return out;
  for (let exp = 0; exp <= 16; exp++) {
    const base = 10 ** exp;
    for (const m of [1, 2, 5]) {
      const v = m * base;
      if (v > upTo) return out;
      if (v > from) out.push(v);
    }
  }
  return out;
}

export interface BetLadderOptions {
  /** Classic fixed steps (kept untouched). */
  baseSteps: readonly number[];
  balance: number;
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
  const balance = Number.isFinite(options.balance) && options.balance > 0 ? options.balance : 0;
  const classic = options.baseSteps.filter((n) => n >= minBet && n <= cap);
  const top = classic.length > 0 ? classic[classic.length - 1] : 0;
  const affordable = Math.min(cap, Math.floor(balance / mult));
  const set = new Set<number>([...classic, ...dynamicBetSteps(top, affordable)]);
  const custom = options.customBet;
  if (custom !== undefined && custom !== null && Number.isFinite(custom) && custom >= minBet && custom > 0 && custom <= cap) {
    set.add(custom);
  }
  const ladder = [...set].sort((a, b) => a - b);
  return ladder.length > 0 ? ladder : [minBet > 0 ? minBet : 1];
}

/** Highest index whose cost (`step × stakeMultiplier`) the balance covers; 0 when none. */
export function highestAffordableIndex(ladder: readonly number[], balance: number, stakeMultiplier = 1): number {
  const mult = stakeMultiplier > 0 ? stakeMultiplier : 1;
  for (let i = ladder.length - 1; i >= 0; i--) {
    if (Math.round(ladder[i] * mult * 100) / 100 <= balance) return i;
  }
  return 0;
}

const SUFFIXES: Record<string, number> = {
  '': 1,
  k: 1e3,
  m: 1e6,
  b: 1e9,
  t: 1e12,
  qa: 1e15,
};

/**
 * Parses a typed bet: `50B`, `2.5T`, `2,5 t`, `1 500`, `1.000.000`, `750k`. Returns null when it
 * is not a finite number > 0. Results are rounded to cents.
 */
export function parseBetInput(raw: string): number | null {
  if (typeof raw !== 'string') return null;
  const text = raw.trim().toLowerCase().replace(/\s+/g, '');
  const match = /^([0-9.,]+)(qa|k|m|b|t)?$/.exec(text);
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
  const value = Number(digits) * SUFFIXES[suffix];
  if (!Number.isFinite(value) || value <= 0) return null;
  return Math.round(value * 100) / 100;
}

export type BetInputError = 'invalid' | 'below_min' | 'above_balance' | 'above_cap';

export function validateBet(
  value: number | null,
  limits: { balance: number; maxWinMultiplier: number; minBet?: number; stakeMultiplier?: number },
): { ok: true; value: number } | { ok: false; error: BetInputError } {
  if (value === null || !Number.isFinite(value) || value <= 0) return { ok: false, error: 'invalid' };
  if (limits.minBet !== undefined && value < limits.minBet) return { ok: false, error: 'below_min' };
  if (value > safeMaxBet(limits.maxWinMultiplier)) return { ok: false, error: 'above_cap' };
  const mult = limits.stakeMultiplier && limits.stakeMultiplier > 0 ? limits.stakeMultiplier : 1;
  if (Math.round(value * mult * 100) / 100 > limits.balance) return { ok: false, error: 'above_balance' };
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
