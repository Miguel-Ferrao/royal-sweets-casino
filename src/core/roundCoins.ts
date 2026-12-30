/**
 * Safe coin rounding shared by wallet, engines and UI.
 * - Below 1M: classic cent rounding (`Math.round(n * 100) / 100`).
 * - From 1M up: whole-coin rounding (`Math.round(n)`), so amounts near the 9Qa technical cap are
 *   never multiplied by 100 (which would leave the exact integer range of doubles).
 */
export const WHOLE_COIN_THRESHOLD = 1_000_000;

export function roundCoinAmount(n: number): number {
  if (!Number.isFinite(n)) return n;
  return Math.abs(n) >= WHOLE_COIN_THRESHOLD ? Math.round(n) : Math.round(n * 100) / 100;
}

/**
 * Normalisation for persisted/remote balances: keeps existing cents whenever they are still exact
 * (`|n| × 100 <= MAX_SAFE_INTEGER`, ~90T), so legacy data is never trimmed; beyond that, whole coins.
 */
export function normalizeStoredCoins(n: number): number {
  if (!Number.isFinite(n)) return n;
  return Math.abs(n) * 100 <= Number.MAX_SAFE_INTEGER ? Math.round(n * 100) / 100 : Math.round(n);
}