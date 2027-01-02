import { cents, type Money } from './money.ts';
export const POPUP_COMPACT_THRESHOLD = 1_000_000;
export const HUD_COMPACT_THRESHOLD_DESKTOP = 1_000_000;
export const HUD_COMPACT_THRESHOLD_COMPACT = 100_000;

function safeCents(value: Money) {
  try { return cents(value); } catch { return 0n; }
}

function grouped(n: bigint) {
  return String(n).replace(/\B(?=(\d{3})+(?!\d))/g, '.');
}

export function formatCoins(value: Money): string {
  const n = safeCents(value);
  const abs = n < 0n ? -n : n;
  return (n < 0n ? '−€' : '€') + grouped(abs / 100n) + ',' + String(abs % 100n).padStart(2, '0');
}

export const formatWholeCoins = formatCoins;

export function formatCompactCoins(value: Money): string {
  const n = safeCents(value);
  const abs = n < 0n ? -n : n;
  if (abs < 10_000_000n) return formatCoins(value);
  const [divisor, unit] = abs >= 99_999_500_000n ? [1_000_000_000n, 'B'] as const
    : abs >= 99_999_500n ? [1_000_000n, 'M'] as const : [1_000n, 'K'] as const;
  const rounded = (abs + divisor / 2n) / divisor;
  const tail = String(rounded % 100n).padStart(2, '0').replace(/0+$/, '');
  return (n < 0n ? '−€' : '€') + grouped(rounded / 100n) + (tail ? ',' + tail : '') + unit;
}

export function formatCount(n: number) {
  if (Math.abs(n) >= 100_000) return formatCompactCoins(n).replace('€', '');
  return n.toLocaleString('pt-PT', { maximumFractionDigits: 3 });
}

export function formatMissionProgress(m: { metric: string; progress: number; target: number }) {
  const format = m.metric === 'total_bet' || m.metric === 'total_win' ? formatCoins : formatCount;
  return `${format(Math.min(m.progress, m.target))} / ${format(m.target)}`;
}

export type AmountScaleVariant = 'hero' | 'regular' | 'compact';

export interface PopupAmountDisplay {
  /** Primary display text (compact when >= compactThreshold, full otherwise). */
  primary: string;
  /** Full exact formatted amount shown on a discrete secondary line when primary is compacted. */
  secondary: string | null;
  /** Always the full exact pt-PT formatted amount (for accessibility & tooltips). */
  full: string;
  /** Whether compact primary + secondary mode is active. */
  isCompact: boolean;
  /** Character length of the primary display string. */
  charCount: number;
  /** Safe dynamic CSS font-size expression preventing card overflow at 360px–1920px. */
  fontSizeCss: string;
  /** Safe dynamic CSS font-size expression for the secondary exact line. */
  secondaryFontSizeCss: string;
}

/**
 * Returns a responsive CSS `font-size` expression combining `clamp()` with character-count
 * proportional scaling inside a `container-type: inline-size` panel so values never overflow.
 */
export function getResponsiveAmountFontSize(
  text: string,
  variant: AmountScaleVariant = 'hero'
): string {
  const len = Math.max(5, text.length);
  const perCharBudget = variant === 'regular' ? 124 : variant === 'compact' ? 120 : 128;

  if (variant === 'regular') {
    return `clamp(1.125rem, min(10cqw, 12cqh, calc(${perCharBudget}cqw / ${len})), 2.35rem)`;
  }
  if (variant === 'compact') {
    return `clamp(1rem, min(9cqw, calc(${perCharBudget}cqw / ${len})), 2rem)`;
  }
  return `clamp(1.35rem, min(11.5cqw, 14.5cqh, calc(${perCharBudget}cqw / ${len})), 3.75rem)`;
}

/**
 * Formats a win/prize amount for celebration popups & summary modals with guaranteed anti-overflow:
 * - Below 1.000.000: full formatted value with character-scaled typography.
 * - >= 1.000.000: compact euro amount + full exact value on secondary line.
 */
export function formatPopupAmount(
  value: number,
  options?: {
    compactThreshold?: number;
    variant?: AmountScaleVariant;
    /** Optional final target value used to lock scale during count-up animations (prevents jitter). */
    scaleReferenceValue?: number;
  }
): PopupAmountDisplay {
  const safe = Number.isFinite(value) ? value : 0;
  const threshold = options?.compactThreshold ?? POPUP_COMPACT_THRESHOLD;
  const variant = options?.variant ?? 'hero';
  const refValue =
    options?.scaleReferenceValue !== undefined && Number.isFinite(options.scaleReferenceValue)
      ? options.scaleReferenceValue
      : safe;

  const isCompact = Math.abs(refValue) >= threshold || Math.abs(safe) >= threshold;
  const full = formatCoins(safe);
  const primary = isCompact ? formatCompactCoins(safe) : full;
  const secondary = isCompact ? full : null;

  const refPrimary = isCompact ? formatCompactCoins(refValue) : formatCoins(refValue);
  const refFull = formatCoins(refValue);
  const scaleText = refPrimary.length >= primary.length ? refPrimary : primary;
  const secondaryLen = Math.max(10, refFull.length, full.length);

  return {
    primary,
    secondary,
    full,
    isCompact,
    charCount: primary.length,
    fontSizeCss: getResponsiveAmountFontSize(scaleText, variant),
    secondaryFontSizeCss: `clamp(0.65rem, min(3.4cqw, calc(134cqw / ${secondaryLen})), 0.92rem)`,
  };
}

export interface HudAmountDisplay {
  /** Compact or full display string tailored to the available HUD width. */
  display: string;
  /** Exact full pt-PT formatted string for `title` tooltip and aria-label. */
  full: string;
  /** True when the displayed string was compacted. */
  isCompact: boolean;
}

/**
 * Formats a balance or win readout for HUD bars so 10–15 digit numbers never push controls offscreen.
 */
export function formatHudAmount(
  value: Money,
  options?: {
    compact?: boolean;
    threshold?: number;
  }
): HudAmountDisplay {
  const safe = Number.isFinite(Number(value)) ? value : 0;
  const threshold =
    options?.threshold ??
    (options?.compact ? HUD_COMPACT_THRESHOLD_COMPACT : HUD_COMPACT_THRESHOLD_DESKTOP);
  const full = formatCoins(safe);
  const isCompact = Math.abs(Number(safe)) >= threshold;
  return {
    display: isCompact ? formatCompactCoins(safe) : full,
    full,
    isCompact,
  };
}
