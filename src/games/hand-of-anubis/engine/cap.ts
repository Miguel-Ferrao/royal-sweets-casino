import { MATH_CONFIG } from '../config/mathConfig';
import { roundCoinAmount } from '../../../core/roundCoins.ts';

/** Rounds to cents (same as Sweet Bonanza 2500). */
export function roundCoins(n: number): number {
  return roundCoinAmount(n);
}

/** Round win cap in coins: maxWinMultiplier x baseBet, rounded to cents. */
export function roundCap(baseBet: number): number {
  return roundCoins(baseBet * MATH_CONFIG.maxWinMultiplier);
}

/** Cap left in the round after `accumulatedWin`: max(0, roundCap − accumulatedWin), rounded. */
export function remainingSessionCap(baseBet: number, accumulatedWin: number): number {
  return roundCoins(Math.max(0, roundCap(baseBet) - accumulatedWin));
}

/**
 * Effective cap for one result, same handling as Sweet Bonanza 2500:
 * omitted or NaN → roundCap; otherwise roundCoins(min(roundCap, max(0, remainingWinCap))).
 * So +Infinity and values above the round cap → roundCap; negatives and −Infinity → 0.
 */
export function effectiveWinCap(baseBet: number, remainingWinCap?: number): number {
  const cap = roundCap(baseBet);
  if (remainingWinCap === undefined || Number.isNaN(remainingWinCap)) return cap;
  return roundCoins(Math.min(cap, Math.max(0, remainingWinCap)));
}

/**
 * Applies the cap after generation. A cap of 0 reports cappedAtMaxWin = true even for
 * a zero win (rawTotalWin >= cap), as in Sweet Bonanza 2500.
 */
export function applyWinCap(
  rawTotalWin: number,
  cap: number,
): { totalWin: number; cappedAtMaxWin: boolean } {
  const cappedAtMaxWin = rawTotalWin >= cap;
  return { totalWin: cappedAtMaxWin ? cap : rawTotalWin, cappedAtMaxWin };
}
