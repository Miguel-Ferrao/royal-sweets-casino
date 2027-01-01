/** Legacy rounding for engine timelines and progression. Wallet arithmetic lives in money.ts. */
export const WHOLE_COIN_THRESHOLD = 1_000_000;

export function roundCoinAmount(n: number): number {
  if (!Number.isFinite(n)) return n;
  return Math.abs(n) >= WHOLE_COIN_THRESHOLD ? Math.round(n) : Math.round(n * 100) / 100;
}

// Compatibility rounding for Sugar Rush animation and cap math only.
export function normalizeStoredCoins(n: number): number {
  if (!Number.isFinite(n)) return n;
  return Math.abs(n) * 100 <= Number.MAX_SAFE_INTEGER ? Math.round(n * 100) / 100 : Math.round(n);
}
