import { MATH_CONFIG } from '../config/mathConfig';
import { roundCoinAmount } from '../../../core/roundCoins.ts';

/** Safe coin rounding supporting both cent stakes and huge stakes up to 9Qa. */
export function roundCoins(n: number): number {
  return roundCoinAmount(n);
}

/** Global max win cap for a round: 12,500× baseBet. */
export function roundCap(baseBet: number): number {
  return roundCoins(baseBet * MATH_CONFIG.maxWinMultiplier);
}

/** Remaining win cap after `accumulatedWin` in a bonus/round. */
export function remainingSessionCap(baseBet: number, accumulatedWin: number): number {
  return roundCoins(Math.max(0, roundCap(baseBet) - accumulatedWin));
}

/** Effective cap for a single spin or session. */
export function effectiveWinCap(baseBet: number, remainingWinCap?: number): number {
  const cap = roundCap(baseBet);
  if (remainingWinCap === undefined || Number.isNaN(remainingWinCap)) return cap;
  return roundCoins(Math.min(cap, Math.max(0, remainingWinCap)));
}

/** Clamps a raw win against `cap` and reports whether the 12,500× cap was reached. */
export function applyWinCap(
  rawTotalWin: number,
  cap: number,
): { totalWin: number; cappedAtMaxWin: boolean } {
  const rounded = roundCoins(rawTotalWin);
  const cappedAtMaxWin = rounded >= cap;
  return { totalWin: cappedAtMaxWin ? cap : rounded, cappedAtMaxWin };
}
