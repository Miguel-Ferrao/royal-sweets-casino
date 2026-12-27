export type AutoSpinRemaining = number;

export const AUTO_SPIN_FINITE_COUNTS = [10, 25, 50, 100] as const;
export const AUTO_SPIN_INFINITE: AutoSpinRemaining = Infinity;
export const AUTO_SPIN_OPTIONS: readonly AutoSpinRemaining[] = [
  ...AUTO_SPIN_FINITE_COUNTS,
  AUTO_SPIN_INFINITE,
] as const;

export function isAutoSpinActive(remaining: AutoSpinRemaining): boolean {
  return remaining === Infinity || (Number.isFinite(remaining) && remaining > 0);
}

export function isAutoSpinInfinite(remaining: AutoSpinRemaining): boolean {
  return remaining === Infinity;
}

export function consumeAutoSpin(remaining: AutoSpinRemaining): AutoSpinRemaining {
  if (remaining === Infinity) return Infinity;
  if (!Number.isFinite(remaining) || remaining <= 1) return 0;
  return Math.floor(remaining) - 1;
}

export function stopAutoSpin(): AutoSpinRemaining {
  return 0;
}

export function advanceAutoSpin(
  remaining: AutoSpinRemaining,
  balance: number,
  spinCost: number,
): { shouldSpin: boolean; nextRemaining: AutoSpinRemaining } {
  if (!isAutoSpinActive(remaining)) {
    return { shouldSpin: false, nextRemaining: 0 };
  }
  if (!Number.isFinite(balance) || !Number.isFinite(spinCost) || spinCost < 0 || balance < spinCost) {
    return { shouldSpin: false, nextRemaining: 0 };
  }
  return { shouldSpin: true, nextRemaining: consumeAutoSpin(remaining) };
}

export function formatAutoSpinBadge(remaining: AutoSpinRemaining): string {
  if (remaining === Infinity) return '∞';
  if (!Number.isFinite(remaining) || remaining <= 0) return '0';
  return String(Math.floor(remaining));
}
