import type { ReactNode } from 'react';

export type BadgeTone = 'gold' | 'coral' | 'emerald' | 'danger';
export type BadgeCutout = 'night' | 'panel' | 'none';

export interface NotificationBadgeProps {
  id?: string;
  /** Numeric counter. Values > 99 render as "99+". Ignored when `dot` is true. */
  count?: number;
  /** Render a crisp 8px indicator dot instead of a numeric counter. */
  dot?: boolean;
  tone?: BadgeTone;
  /** Background-matched cutout ring so the badge cleanly separates from icons. */
  cutout?: BadgeCutout;
  /** Positioned relative to an icon wrapper (`icon-corner`) or inline beside text. */
  placement?: 'icon-corner' | 'inline';
  label?: string;
  className?: string;
}

const TONE_CLASSES: Record<BadgeTone, string> = {
  gold: 'bg-reward text-night shadow-[0_2px_8px_rgba(242,166,84,0.45)]',
  coral: 'bg-coral text-white shadow-[0_2px_8px_rgba(255,94,75,0.45)]',
  emerald: 'bg-emerald-400 text-night shadow-[0_2px_8px_rgba(52,211,153,0.45)]',
  danger: 'bg-rose-500 text-white shadow-[0_2px_8px_rgba(244,63,94,0.45)]',
};

const CUTOUT_CLASSES: Record<BadgeCutout, string> = {
  night: 'ring-2 ring-night',
  panel: 'ring-2 ring-panel',
  none: '',
};

/**
 * Single source of truth for numeric badges and status dots across Header, Tabs and Modals.
 */
export function NotificationBadge({
  id,
  count,
  dot = false,
  tone = 'gold',
  cutout = 'night',
  placement = 'icon-corner',
  label,
  className = '',
}: NotificationBadgeProps) {
  if (!dot && (!count || count <= 0)) return null;

  const toneCls = TONE_CLASSES[tone];
  const cutoutCls = CUTOUT_CLASSES[cutout];

  const hasCustomDisplay = /\b(hidden|block|inline-block|flex|inline-flex)\b/.test(className);

  if (dot) {
    const posCls =
      placement === 'icon-corner'
        ? `absolute -right-0.5 -top-0.5${hasCustomDisplay ? '' : ' block'}`
        : `${hasCustomDisplay ? '' : 'inline-block '}shrink-0`;
    return (
      <span
        id={id}
        aria-label={label}
        title={label}
        className={`pointer-events-none h-2 w-2 rounded-full ${posCls} ${toneCls} ${cutoutCls} ${className}`}
      />
    );
  }

  const display = count! > 99 ? '99+' : String(count);
  const posCls =
    placement === 'icon-corner'
      ? `absolute -right-2 -top-1.5${hasCustomDisplay ? '' : ' inline-flex'}`
      : `${hasCustomDisplay ? '' : 'inline-flex '}shrink-0`;

  return (
    <span
      id={id}
      aria-label={label}
      title={label}
      className={`tabular pointer-events-none h-[18px] min-w-[18px] items-center justify-center rounded-full px-1 text-[10px] font-extrabold leading-none tracking-tight ${posCls} ${toneCls} ${cutoutCls} ${className}`}
    >
      {display}
    </span>
  );
}

export type StatusPillTone = 'gold' | 'coral' | 'emerald' | 'neutral';

export interface StatusPillProps {
  tone?: StatusPillTone;
  solid?: boolean;
  children: ReactNode;
  className?: string;
}

const PILL_STYLES: Record<StatusPillTone, { soft: string; solid: string }> = {
  gold: {
    soft: 'border border-reward/35 bg-reward/14 text-reward',
    solid: 'border border-reward/50 bg-reward text-night shadow-[0_2px_10px_rgba(242,166,84,0.3)]',
  },
  coral: {
    soft: 'border border-coral/35 bg-coral/14 text-coral',
    solid: 'border border-coral/50 bg-coral text-night shadow-[0_2px_10px_rgba(255,94,75,0.28)]',
  },
  emerald: {
    soft: 'border border-emerald-400/35 bg-emerald-400/12 text-emerald-300',
    solid: 'border border-emerald-300/50 bg-emerald-400 text-night',
  },
  neutral: {
    soft: 'border border-white/[0.1] bg-white/[0.04] text-[#CBD5E1]',
    solid: 'border border-white/[0.16] bg-white/[0.1] text-white',
  },
};

/**
 * Unified single-line status / action pill for cards & headers.
 * Always enforces `whitespace-nowrap shrink-0` so pills never squash or break onto 2 lines.
 */
export function StatusPill({
  tone = 'gold',
  solid = false,
  children,
  className = '',
}: StatusPillProps) {
  const style = PILL_STYLES[tone][solid ? 'solid' : 'soft'];
  return (
    <span
      className={`tabular inline-flex shrink-0 items-center justify-center gap-1 whitespace-nowrap rounded-full px-2.5 py-0.5 text-[10px] font-bold leading-4 tracking-wide ${style} ${className}`}
    >
      {children}
    </span>
  );
}
