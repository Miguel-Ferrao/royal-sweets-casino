import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { audioManager } from '../audio/audioManager';
import { formatPopupAmount } from '../formatMoney';
import {
  type WinCelebrationTier,
  getWinCelebrationTheme,
  getWinCelebrationTierMeta,
  resolveWinCelebrationTier,
} from './winCelebrationConfig';
import './win-celebration.css';

export interface WinCelebrationModalProps {
  /** Game ID (e.g. 'sugar-rush-1000', 'le-bandit', 'zeus-vs-hades', 'power-of-merlin-megaways', 'hand-of-anubis'). */
  gameId: string;
  /** Optional theme variant (e.g. 'olympus' | 'hades' for Zeus vs Hades). */
  themeVariant?: string;
  /** Final payout amount in coins. */
  amount: number;
  /** Multiplier relative to bet (determines GRANDE / MEGA / SUPER / LENDÁRIO tiers). */
  multiplier?: number;
  tierOverride?: WinCelebrationTier;
  bannerSrc?: string;
  /** True when the slot's max win cap was hit. */
  isMaxWin?: boolean;
  /** 'celebration' auto-closes after hold; 'bonus_summary' waits for explicit continue/click/Space. */
  kind?: 'celebration' | 'bonus_summary';
  /** Optional custom title (used primarily for bonus summary headers). */
  titleOverride?: string;
  /** Optional small top badge override. */
  badgeOverride?: string;
  /** Optional metadata text (e.g. '10 Rodadas Grátis • Mult. Final ×14'). */
  metaLine?: string;
  /** Optional emblem artwork URL rendered at the top of the plaque. */
  emblemSrc?: string;
  emblemAlt?: string;
  /** CTA button label when kind === 'bonus_summary'. */
  ctaLabel?: string;
  /** Turbo accelerates count-up and auto-close. */
  turbo?: boolean;
  /** Play celebration SFX automatically on mount (respects global audio mute). */
  playSound?: boolean;
  /** Optional explicit count-up duration override in ms. */
  countDurationMs?: number;
  /** Optional explicit auto-close override in ms (0 disables auto-close). */
  autoCloseMs?: number;
  /** Called when the modal is dismissed by click, Space/Enter, CTA, or auto-close. */
  onClose: () => void;
}

export function WinCelebrationModal({
  gameId,
  themeVariant,
  amount,
  multiplier = 0,
  tierOverride,
  bannerSrc,
  isMaxWin = false,
  kind = 'celebration',
  titleOverride,
  badgeOverride,
  metaLine,
  emblemSrc,
  emblemAlt = '',
  ctaLabel = 'Continuar',
  turbo = false,
  playSound = false,
  countDurationMs,
  autoCloseMs,
  onClose,
}: WinCelebrationModalProps) {
  const theme = useMemo(
    () => getWinCelebrationTheme(gameId, themeVariant),
    [gameId, themeVariant]
  );
  const tier = tierOverride ?? resolveWinCelebrationTier(multiplier, isMaxWin);
  const tierMeta = useMemo(() => getWinCelebrationTierMeta(tier), [tier]);

  const safeAmount = Number.isFinite(amount) ? Math.max(0, amount) : 0;
  const [shown, setShown] = useState(0);
  const [countDone, setCountDone] = useState(safeAmount === 0);
  const closedRef = useRef(false);
  const rafRef = useRef<number | null>(null);

  const dismiss = useCallback(() => {
    if (closedRef.current) return;
    closedRef.current = true;
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    onClose();
  }, [onClose]);

  const finishCountOrClose = useCallback(() => {
    if (!countDone) {
      if (rafRef.current !== null) {
        cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
      setShown(safeAmount);
      setCountDone(true);
      return;
    }
    if (kind === 'bonus_summary') {
      audioManager.play('click');
    }
    dismiss();
  }, [countDone, dismiss, kind, safeAmount]);

  // Optional SFX respecting global mute via audioManager
  useEffect(() => {
    if (!playSound) return;
    audioManager.play(tierMeta.sound);
  }, [playSound, tierMeta.sound]);

  // Smooth cubic ease-out count-up
  useEffect(() => {
    if (safeAmount <= 0) return;

    const baseMs = countDurationMs ?? tierMeta.countDurationMs;
    const durationMs = Math.max(
      220,
      Math.round(baseMs * (turbo ? 0.5 : 1))
    );
    const start = performance.now();

    const tick = (now: number) => {
      if (closedRef.current) return;
      const t = Math.min(1, Math.max(0, (now - start) / durationMs));
      const eased = 1 - Math.pow(1 - t, 3);
      setShown(safeAmount * eased);
      if (t < 1) {
        rafRef.current = requestAnimationFrame(tick);
      } else {
        rafRef.current = null;
        setShown(safeAmount);
        setCountDone(true);
      }
    };

    rafRef.current = requestAnimationFrame(tick);
    return () => {
      if (rafRef.current !== null) {
        cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
    };
  }, [countDurationMs, safeAmount, tierMeta.countDurationMs, turbo]);

  // Optional auto-close for transient win celebrations (never auto-closes bonus_summary)
  useEffect(() => {
    if (kind !== 'celebration') return;
    const ms =
      autoCloseMs !== undefined
        ? autoCloseMs
        : Math.round(tierMeta.autoCloseMs * (turbo ? 0.5 : 1));
    if (ms <= 0) return;
    const timer = window.setTimeout(dismiss, ms);
    return () => window.clearTimeout(timer);
  }, [autoCloseMs, dismiss, kind, tierMeta.autoCloseMs, turbo]);

  // Space / Enter / Escape keyboard skip (capture phase prevents spin beneath)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.code === 'Escape') {
        if (e.repeat) return;
        e.preventDefault();
        e.stopPropagation();
        dismiss();
        return;
      }
      if (e.code === 'Space' || e.code === 'Enter') {
        if (e.repeat) return;
        e.preventDefault();
        e.stopPropagation();
        finishCountOrClose();
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [dismiss, finishCountOrClose]);

  const formatted = formatPopupAmount(shown, {
    scaleReferenceValue: safeAmount,
  });

  const displayTitle =
    titleOverride ??
    (kind === 'bonus_summary' && (!tierOverride || tier === 'summary')
      ? 'GANHO TOTAL DO BÓNUS'
      : tierMeta.title);
  const displayBadge = badgeOverride ?? theme.badgeLabel;
  const particleStep = 360 / theme.particleCount;

  return (
    <div
      className={`wcm-overlay ${theme.cssClass} wcm-tier-${tier}`}
      role="dialog"
      aria-modal="true"
      aria-label={displayTitle}
      onClick={finishCountOrClose}
    >
      <div className="wcm-rays" aria-hidden="true">
        {Array.from({ length: theme.particleCount }, (_, i) => (
          <i
            key={i}
            style={{
              transform: `rotate(${Math.round(i * particleStep)}deg)`,
              animationDelay: `-${i * 127}ms`,
            }}
          />
        ))}
      </div>

      <div className="wcm-panel">
        {bannerSrc && <img className="wcm-fs-header" src={bannerSrc} alt="Jogadas grátis" />}
        {emblemSrc && (
          <div className="wcm-emblem-wrap">
            <img src={emblemSrc} alt={emblemAlt} className="wcm-emblem" />
          </div>
        )}

        <div>
          <span className="wcm-badge">{displayBadge}</span>
        </div>

        <h2 className="wcm-title">{displayTitle}</h2>

        <div className="wcm-amount-box" title={formatted.full}>
          <span
            className="wcm-amount"
            style={{ fontSize: formatted.fontSizeCss }}
            aria-hidden="true"
          >
            {formatted.primary}
          </span>
          {formatted.secondary && (
            <span
              className="wcm-exact"
              style={{ fontSize: formatted.secondaryFontSizeCss }}
              aria-hidden="true"
            >
              {formatted.secondary}
            </span>
          )}
          <span className="sr-only">{formatted.full}</span>
        </div>

        {(multiplier > 0 || metaLine) && (
          <div className="wcm-meta-row">
            {multiplier > 0 && (
              <span className="wcm-mult-pill">
                {multiplier.toFixed(1).replace('.', ',')}× APOSTA
              </span>
            )}
            {metaLine && <span className="wcm-meta-text">{metaLine}</span>}
          </div>
        )}

        {kind === 'bonus_summary' ? (
          <button
            type="button"
            className="wcm-cta"
            onClick={(e) => {
              e.stopPropagation();
              finishCountOrClose();
            }}
          >
            {countDone ? ctaLabel : 'Mostrar Total'}
          </button>
        ) : (
          <div className="wcm-hint">
            {countDone
              ? 'Clica ou prime Espaço para continuar'
              : 'Clica ou prime Espaço para saltar contagem'}
          </div>
        )}
      </div>
    </div>
  );
}
