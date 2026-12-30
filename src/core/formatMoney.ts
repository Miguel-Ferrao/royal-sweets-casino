const coinFormatter = new Intl.NumberFormat('pt-PT', {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

const wholeCoinFormatter = new Intl.NumberFormat('pt-PT', {
  maximumFractionDigits: 0,
});

const compactNumberFormatter = new Intl.NumberFormat('pt-PT', {
  maximumFractionDigits: 2,
  useGrouping: false,
});

/** Short scale: K (10^3) ... T (10^12), Qa (10^15), Qi (10^18), Sx, Sp, Oc, No, Dc (10^33). */
const COMPACT_UNITS = ['', 'K', 'M', 'B', 'T', 'Qa', 'Qi', 'Sx', 'Sp', 'Oc', 'No', 'Dc'] as const;

/** Threshold above which popup hero numbers switch to compact display + full exact secondary line. */
export const POPUP_COMPACT_THRESHOLD = 1_000_000_000;

/** Default thresholds for HUD balance/win compaction. */
export const HUD_COMPACT_THRESHOLD_DESKTOP = 1_000;
export const HUD_COMPACT_THRESHOLD_COMPACT = 1_000;

export function formatCoins(value: number): string {
  const safe = Number.isFinite(value) ? value : 0;
  return coinFormatter.format(safe);
}

export function formatWholeCoins(value: number): string {
  const safe = Number.isFinite(value) ? value : 0;
  return wholeCoinFormatter.format(Math.round(safe));
}

export function formatCompactCoins(value: number): string {
  const safe = Number.isFinite(value) ? value : 0;
  let scaled = safe;
  let unitIdx = 0;
  while (Math.abs(scaled) >= 999.995 && unitIdx < COMPACT_UNITS.length - 1) {
    scaled /= 1000;
    unitIdx += 1;
  }
  return compactNumberFormatter.format(scaled) + COMPACT_UNITS[unitIdx];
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
 * - Below 1.000.000.000: full formatted value with character-scaled typography.
 * - >= 1.000.000.000: crisp compact hero (`4,98T`, `12,5B`) + full exact value on secondary line.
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
  value: number,
  options?: {
    compact?: boolean;
    threshold?: number;
  }
): HudAmountDisplay {
  const safe = Number.isFinite(value) ? value : 0;
  const threshold =
    options?.threshold ??
    (options?.compact ? HUD_COMPACT_THRESHOLD_COMPACT : HUD_COMPACT_THRESHOLD_DESKTOP);
  const full = formatCoins(safe);
  const isCompact = Math.abs(safe) >= threshold;
  return {
    display: isCompact ? formatCompactCoins(safe) : full,
    full,
    isCompact,
  };
}
