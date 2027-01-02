import { affordable, cents, coins, compare, maximum, type Money } from './money.ts';
import { maxBetForLevel } from './progression/progressionConfig.ts';

export const EURO_STEPS = [
  0.10, 0.20, 0.40, 0.50, 0.80, 1, 1.50, 2, 3, 4, 5, 7.50, 10,
  15, 20, 25, 30, 40, 50, 75, 100, 150, 200, 250, 300, 400, 500, 750,
  1_000, 1_500, 2_000, 2_500, 3_000, 4_000, 5_000, 7_500,
  10_000, 15_000, 20_000, 25_000, 30_000, 40_000, 50_000,
] as const;

export function fullBetLadder(level: number): number[] {
  return EURO_STEPS.filter(n => n <= maxBetForLevel(level));
}

export function maxBaseBet(level: number, balance: Money, factor = 1): number {
  return Math.min(maxBetForLevel(level), Number(maximum(balance, factor)));
}

// Parse PT grouping and decimal commas, or plain decimal points. Never round sub-cent input.
export function parseBetInput(raw: string): Money | null {
  if (typeof raw !== 'string' || raw.length > 80) return null;
  const s = raw.trim().replace(/^€\s*/, '');
  const grouped = /^[1-9]\d{0,2}(?:\.\d{3})+(?:,\d{1,2})?$/.test(s);
  if (!grouped && !/^\d+(?:[.,]\d{1,2})?$/.test(s)) return null;
  const n = cents((grouped ? s.replaceAll('.', '') : s).replace(',', '.'));
  return n > 0n ? coins(n) : null;
}

export type BetInputError = 'invalid' | 'below_min' | 'above_balance' | 'above_cap';

export function validateBet(
  value: Money | null,
  limits: { balance: Money; level: number; stakeMultiplier?: number },
): { ok: true; value: Money } | { ok: false; error: BetInputError } {
  if (value === null || !/^\d+(?:\.\d{1,2})?$/.test(String(value))) return { ok: false, error: 'invalid' };
  if (compare(value, EURO_STEPS[0]) < 0) return { ok: false, error: 'below_min' };
  if (compare(value, maxBetForLevel(limits.level)) > 0) return { ok: false, error: 'above_cap' };
  if (!affordable(limits.balance, value, limits.stakeMultiplier)) return { ok: false, error: 'above_balance' };
  return { ok: true, value };
}

export const BET_INPUT_ERRORS: Record<BetInputError, string> = {
  invalid: 'Aposta inválida',
  below_min: 'Mínimo de €0,10',
  above_balance: 'Saldo insuficiente',
  above_cap: 'Acima do máximo do nível',
};
