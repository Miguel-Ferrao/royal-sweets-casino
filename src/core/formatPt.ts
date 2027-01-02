/**
 * Consistent European Portuguese (pt-PT) number, percentage, multiplier and plural formatting.
 * Avoids Node/browser ICU drift by using explicit '.' thousand separators and ',' decimal commas.
 */

function groupThousands(intDigits: string): string {
  return intDigits.replace(/\B(?=(\d{3})+(?!\d))/g, '.');
}

/** Formats an integer with pt-PT thousand dots (e.g. 66023 -> "66.023"). */
export function formatIntPt(value: number): string {
  if (!Number.isFinite(value)) return '0';
  const neg = value < 0;
  const rounded = Math.round(Math.abs(value));
  return (neg ? '−' : '') + groupThousands(String(rounded));
}

/** Formats a decimal number with pt-PT comma and thousand dots (e.g. 1234.5 -> "1.234,5"). */
export function formatDecimalPt(value: number, decimals = 1, trimTrailingZeros = false): string {
  if (!Number.isFinite(value)) return '0';
  const neg = value < 0;
  const fixed = Math.abs(value).toFixed(decimals);
  const [intPart, decPart] = fixed.split('.');
  const grouped = groupThousands(intPart);
  if (!decPart || decimals <= 0) return (neg ? '−' : '') + grouped;
  const cleanDec = trimTrailingZeros ? decPart.replace(/0+$/, '') : decPart;
  return (neg ? '−' : '') + (cleanDec ? `${grouped},${cleanDec}` : grouped);
}

/** Formats a fractional rate (0.095 -> "9,5%") or direct percentage (96.5 -> "96,50%"). */
export function formatPercentPt(rateOrPercent: number, decimals = 1, isFraction = true): string {
  const pct = isFraction ? rateOrPercent * 100 : rateOrPercent;
  return `${formatDecimalPt(pct, decimals)}%`;
}

/** Formats a multiplier in pt-PT (e.g. 12.2 -> "12,2×", 1.5 with decimals=2 -> "1,5×", 12500 -> "12.500×"). */
export function formatMultiplierPt(mult: number, decimals = 1): string {
  if (!Number.isFinite(mult) || mult <= 0) return '0×';
  if (mult >= 100) return `${formatIntPt(mult)}×`;
  return `${formatDecimalPt(mult, decimals, decimals > 1 || Number.isInteger(mult))}×`;
}

/** Proper European Portuguese singular/plural label (e.g. "1 recompensa" / "2 recompensas"). */
export function pluralPt(count: number, singular: string, plural: string): string {
  return `${formatIntPt(count)} ${Math.abs(count) === 1 ? singular : plural}`;
}
