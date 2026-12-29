// An open stake belongs to the wallet, not to the screen displaying it. Keep it
// when pruning old transactions, including in a size-limited page-exit snapshot.
export function trimHistory<T>(history: T[], limit: number): T[] {
  const kept = history.slice(0, limit);
  if (kept.length === history.length) return kept;
  const index = history.findIndex(tx => tx && typeof tx === 'object' && 'hilo' in tx && tx.hilo);
  if (index >= limit) kept[Math.max(0, limit - 1)] = history[index];
  return kept;
}
