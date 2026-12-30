import { roundCoinAmount } from './roundCoins.ts';
/**
 * Selects the highest valid bet step index permitted by the slot's level-unlocked steps
 * that is affordable with the current balance (respecting any active ante/hunt stake multiplier).
 *
 * Always returns a valid index in `[0, maxAllowedIndex]` (falls back to `0` if balance is below min bet).
 */
export function resolveMaxBetIndex(
  betSteps: readonly number[],
  maxAllowedIndex: number,
  balance: number,
  stakeMultiplier = 1
): number {
  if (betSteps.length === 0) return 0;
  const clampedMax = Math.max(0, Math.min(betSteps.length - 1, Math.floor(maxAllowedIndex)));
  const mult = Number.isFinite(stakeMultiplier) && stakeMultiplier > 0 ? stakeMultiplier : 1;
  const safeBalance = Number.isFinite(balance) ? balance : 0;

  for (let i = clampedMax; i >= 0; i--) {
    const cost = roundCoinAmount(betSteps[i] * mult);
    if (cost <= safeBalance) return i;
  }
  return 0;
}
