/** JSON-safe coins. Small amounts keep the legacy number shape. All arithmetic uses integer cents. */
export type Money = string | number;
export const UNITS = ['', 'K', 'M', 'B', 'T', 'Qa', 'Qi', 'Sx', 'Sp', 'Oc', 'No', 'Dc', 'Ud', 'Dd', 'Td', 'Qad', 'Qid'] as const;
export const MAX_STAKE = 1e33;
export const MAX_STAKE_CENTS = 10n ** 35n;

// Parse decimal notation before scaling, including exponent notation from legacy JS numbers.
function fraction(value: Money): [bigint, bigint] {
  const text = String(value);
  const m = text.length <= 100 && /^(-?)(\d+)(?:\.(\d+))?(?:[eE]([+-]?\d{1,3}))?$/.exec(text);
  if (!m) throw new RangeError('Valor monetário inválido');
  const places = (m[3]?.length ?? 0) - Number(m[4] ?? 0);
  const n = BigInt(m[1] + m[2] + (m[3] ?? ''));
  return places < 0 ? [n * 10n ** BigInt(-places), 1n] : [n, 10n ** BigInt(places)];
}

export function cents(value: Money, exponent = 0): bigint {
  const [n, d] = fraction(value);
  return (n * 10n ** BigInt(2 + exponent) + (n < 0n ? -d : d) / 2n) / d;
}

export function decimal(n: bigint): string {
  const digits = (n < 0n ? -n : n).toString().padStart(3, '0');
  return (n < 0n ? '-' : '') + digits.slice(0, -2) + '.' + digits.slice(-2);
}

export function coins(n: bigint): Money {
  return n > -100_000_000_000_000n && n < 100_000_000_000_000n ? Number(n) / 100 : decimal(n);
}

export function stored(value: unknown, fallback: Money = 0): Money {
  if (typeof value !== 'string' && typeof value !== 'number') return fallback;
  try {
    const n = cents(value);
    return n >= 0n ? coins(n) : fallback;
  } catch { return fallback; }
}

export const add = (a: Money, b: Money) => coins(cents(a) + cents(b));
export const subtract = (a: Money, b: Money) => coins(cents(a) - cents(b));
export function compare(a: Money, b: Money) {
  const delta = cents(a) - cents(b);
  return delta < 0n ? -1 : delta > 0n ? 1 : 0;
}

/** Rounded only for the history multiplier, never used to reconstruct a new stake. */
export function historyMultiplier(win: Money, bet: Money): number | undefined {
  const stake = cents(bet);
  if (stake <= 0n) return undefined;
  return Number((cents(win) * 100n + stake / 2n) / stake) / 100;
}
export const larger = (a: Money, b: Money) => compare(a, b) >= 0 ? a : b;

export function multiply(value: Money, factor: Money): Money {
  const [n, d] = fraction(factor);
  return coins((cents(value) * n + d / 2n) / d);
}

export function maximum(balance: Money, factor = 1): Money {
  const [n, d] = fraction(factor);
  const funds = cents(balance);
  if (n < d || funds <= 0n) return 0;
  // Invert the very same half-up cost rounding as multiply, also for 2.67× etc.
  const limit = funds < MAX_STAKE_CENTS ? funds : MAX_STAKE_CENTS;
  return coins(((limit + 1n) * d - 1n - d / 2n) / n);
}

export function affordable(balance: Money, bet: Money, factor = 1) {
  return cents(bet) > 0n && compare(bet, maximum(balance, factor)) <= 0;
}

/**
 * Legacy engines return the scaled timeline win, including caps and boosts.
 * For large stakes recover the paytable factor (up to eight decimal places)
 * before applying it to the original cents. Keep small-spin rounding intact.
 */
export function enginePrize(bet: Money, win: number): Money {
  if (!Number.isFinite(win) || win <= 0) return 0;
  if (Number(bet) < 1e10) return stored(win);
  return multiply(bet, (win / Number(bet)).toFixed(8));
}
