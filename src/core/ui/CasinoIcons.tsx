import type { SVGProps } from 'react';

export interface CasinoIconProps extends SVGProps<SVGSVGElement> {
  size?: number;
  active?: boolean;
}

const baseProps = (size: number, className?: string): SVGProps<SVGSVGElement> => ({
  width: size,
  height: size,
  viewBox: '0 0 24 24',
  fill: 'none',
  strokeLinecap: 'round',
  strokeLinejoin: 'round',
  'aria-hidden': true,
  className: className ? `shrink-0 ${className}` : 'shrink-0',
});

/**
 * Real Bank Safe / Vault door — heavy rounded chassis, left hinges, circular dial & locking spokes.
 * Replaces generic square-with-X icon.
 */
export function VaultIcon({ size = 18, active = false, className, ...rest }: CasinoIconProps) {
  return (
    <svg {...baseProps(size, className)} {...rest}>
      <rect
        x="3"
        y="3.5"
        width="18"
        height="17"
        rx="3.2"
        fill="currentColor"
        fillOpacity={active ? 0.28 : 0.16}
        stroke="currentColor"
        strokeWidth="1.75"
      />
      {/* Bottom feet */}
      <path d="M6.5 20.5V22M17.5 20.5V22" stroke="currentColor" strokeWidth="1.75" />
      {/* Door hinges */}
      <path d="M2.2 8.2H4.2M2.2 15.8H4.2" stroke="currentColor" strokeWidth="2" />
      {/* Vault dial ring */}
      <circle
        cx="12.6"
        cy="12"
        r="4.3"
        fill="currentColor"
        fillOpacity={active ? 0.22 : 0.1}
        stroke="currentColor"
        strokeWidth="1.65"
      />
      {/* Center spindle & 3 radial handle spokes */}
      <circle cx="12.6" cy="12" r="1.2" fill="currentColor" />
      <path
        d="M12.6 8.3V10.6M15.8 13.8L13.8 12.7M9.4 13.8L11.4 12.7"
        stroke="currentColor"
        strokeWidth="1.5"
      />
    </svg>
  );
}

/**
 * Real Fortune Wheel — segmented 8-slice wheel, outer rim, top pointer wedge & jewel hub.
 * Replaces generic Sparkles icon.
 */
export function FortuneWheelIcon({ size = 18, active = false, className, ...rest }: CasinoIconProps) {
  return (
    <svg {...baseProps(size, className)} {...rest}>
      {/* Top pointer wedge */}
      <path
        d="M10.4 2.2H13.6L12 5.2Z"
        fill="currentColor"
        stroke="currentColor"
        strokeWidth="1.2"
      />
      {/* Main wheel */}
      <circle
        cx="12"
        cy="13"
        r="8.2"
        fill="currentColor"
        fillOpacity={active ? 0.26 : 0.14}
        stroke="currentColor"
        strokeWidth="1.75"
      />
      {/* Spokes */}
      <path
        d="M12 4.9V21.1M3.9 13H20.1M6.3 7.3L17.7 18.7M17.7 7.3L6.3 18.7"
        stroke="currentColor"
        strokeWidth="1.35"
        strokeOpacity="0.82"
      />
      {/* Center hub */}
      <circle
        cx="12"
        cy="13"
        r="2.4"
        fill="var(--color-night, #0B132B)"
        stroke="currentColor"
        strokeWidth="1.75"
      />
      <circle cx="12" cy="13" r="0.9" fill="currentColor" />
    </svg>
  );
}

/**
 * Premium Golden Casino Coin / Chip with sculpted € emblem.
 */
export function GoldCoinIcon({ size = 18, active = false, className, ...rest }: CasinoIconProps) {
  return (
    <svg {...baseProps(size, className)} {...rest}>
      <circle
        cx="12"
        cy="12"
        r="9.2"
        fill="currentColor"
        fillOpacity={active ? 0.3 : 0.2}
        stroke="currentColor"
        strokeWidth="1.75"
      />
      <circle
        cx="12"
        cy="12"
        r="6.6"
        stroke="currentColor"
        strokeWidth="1.15"
        strokeOpacity="0.5"
        strokeDasharray="2.5 2"
      />
      {/* Crisp € glyph */}
      <path
        d="M14.7 9.1C13.9 8.3 12.9 8 11.8 8C9.8 8 8.5 9.6 8.5 12C8.5 14.4 9.8 16 11.8 16C12.9 16 13.9 15.7 14.7 14.9"
        stroke="currentColor"
        strokeWidth="1.75"
      />
      <path d="M7.3 10.9H12.7M7.3 13.2H12.2" stroke="currentColor" strokeWidth="1.5" />
    </svg>
  );
}

/**
 * Faceted Luxury Diamond with crown shine and pavilion depth.
 */
export function DiamondIcon({ size = 18, active = false, className, ...rest }: CasinoIconProps) {
  return (
    <svg {...baseProps(size, className)} {...rest}>
      <path
        d="M6.8 4H17.2L21.2 9.4L12 20.4L2.8 9.4L6.8 4Z"
        fill="currentColor"
        fillOpacity={active ? 0.3 : 0.18}
        stroke="currentColor"
        strokeWidth="1.75"
      />
      {/* Crown highlight */}
      <path
        d="M6.8 4L9.2 9.4H14.8L17.2 4Z"
        fill="currentColor"
        fillOpacity="0.22"
      />
      {/* Internal facet cuts */}
      <path
        d="M3.1 9.4H20.9M9.2 9.4L12 20L14.8 9.4M6.8 4L9.2 9.4M17.2 4L14.8 9.4"
        stroke="currentColor"
        strokeWidth="1.35"
        strokeOpacity="0.82"
      />
    </svg>
  );
}

/**
 * 3-Reel Slot Machine emblem for the Slots tab.
 */
export function SlotsIcon({ size = 18, active = false, className, ...rest }: CasinoIconProps) {
  return (
    <svg {...baseProps(size, className)} {...rest}>
      <rect
        x="2.8"
        y="5.2"
        width="15.8"
        height="13.6"
        rx="2.8"
        fill="currentColor"
        fillOpacity={active ? 0.28 : 0.15}
        stroke="currentColor"
        strokeWidth="1.75"
      />
      {/* 3 reel dividers */}
      <path d="M8.1 5.6V18.4M13.3 5.6V18.4" stroke="currentColor" strokeWidth="1.35" strokeOpacity="0.7" />
      {/* Center 7 / diamond pips */}
      <circle cx="5.45" cy="12" r="1.1" fill="currentColor" />
      <circle cx="10.7" cy="12" r="1.1" fill="currentColor" />
      <circle cx="15.95" cy="12" r="1.1" fill="currentColor" />
      {/* Pull lever */}
      <path d="M18.6 13H20.7V8.4" stroke="currentColor" strokeWidth="1.75" />
      <circle cx="20.7" cy="7" r="1.5" fill="currentColor" />
    </svg>
  );
}

/**
 * Ferrão Originals Emblem — sculpted 4-point star crystal.
 */
export function OriginalsIcon({ size = 18, active = false, className, ...rest }: CasinoIconProps) {
  return (
    <svg {...baseProps(size, className)} {...rest}>
      <path
        d="M12 2.4L14.9 9.1L21.6 12L14.9 14.9L12 21.6L9.1 14.9L2.4 12L9.1 9.1L12 2.4Z"
        fill="currentColor"
        fillOpacity={active ? 0.3 : 0.16}
        stroke="currentColor"
        strokeWidth="1.75"
      />
      <circle cx="12" cy="12" r="2.2" fill="currentColor" />
    </svg>
  );
}

/**
 * Missions Target — crisp concentric rings with precision arrow.
 */
export function MissionsIcon({ size = 18, active = false, className, ...rest }: CasinoIconProps) {
  return (
    <svg {...baseProps(size, className)} {...rest}>
      <circle
        cx="11.5"
        cy="12.5"
        r="8.2"
        fill="currentColor"
        fillOpacity={active ? 0.24 : 0.13}
        stroke="currentColor"
        strokeWidth="1.75"
      />
      <circle cx="11.5" cy="12.5" r="4.6" stroke="currentColor" strokeWidth="1.5" strokeOpacity="0.8" />
      <circle cx="11.5" cy="12.5" r="1.5" fill="currentColor" />
      <path d="M12.6 11.4L20.5 3.5M17.2 3.5H20.5V6.8" stroke="currentColor" strokeWidth="1.75" />
    </svg>
  );
}

/**
 * Royal VIP Crown — sculpted 3-peak crown with jewel band.
 */
export function CrownVipIcon({ size = 18, active = false, className, ...rest }: CasinoIconProps) {
  return (
    <svg {...baseProps(size, className)} {...rest}>
      <path
        d="M3.2 8.2L7.4 12L12 5.4L16.6 12L20.8 8.2L19 17.6H5L3.2 8.2Z"
        fill="currentColor"
        fillOpacity={active ? 0.3 : 0.18}
        stroke="currentColor"
        strokeWidth="1.75"
      />
      <path d="M5.4 20.2H18.6" stroke="currentColor" strokeWidth="1.9" />
      <circle cx="12" cy="14.2" r="1.15" fill="currentColor" />
    </svg>
  );
}

/**
 * Challenges & Battles — crossed dueling blades crest.
 */
export function ChallengesIcon({ size = 18, active = false, className, ...rest }: CasinoIconProps) {
  return (
    <svg {...baseProps(size, className)} {...rest}>
      <path
        d="M4.5 4.5L9.2 5.2L18.5 14.5L14.5 18.5L5.2 9.2L4.5 4.5Z"
        fill="currentColor"
        fillOpacity={active ? 0.28 : 0.16}
        stroke="currentColor"
        strokeWidth="1.65"
      />
      <path
        d="M19.5 4.5L14.8 5.2L5.5 14.5L9.5 18.5L18.8 9.2L19.5 4.5Z"
        fill="currentColor"
        fillOpacity={active ? 0.22 : 0.12}
        stroke="currentColor"
        strokeWidth="1.65"
      />
      <path d="M16 19.5L19.5 16M4.5 16L8 19.5" stroke="currentColor" strokeWidth="1.9" />
    </svg>
  );
}

/**
 * Hall of Fame & Achievements Championship Trophy.
 */
export function TrophyIcon({ size = 18, active = false, className, ...rest }: CasinoIconProps) {
  return (
    <svg {...baseProps(size, className)} {...rest}>
      <path
        d="M7 4H17V10.2C17 13.1 14.8 15.3 12 15.3C9.2 15.3 7 13.1 7 10.2V4Z"
        fill="currentColor"
        fillOpacity={active ? 0.3 : 0.18}
        stroke="currentColor"
        strokeWidth="1.75"
      />
      <path
        d="M7 5.8H4.2C4.2 9.2 5.3 10.9 7.2 11.4M17 5.8H19.8C19.8 9.2 18.7 10.9 16.8 11.4"
        stroke="currentColor"
        strokeWidth="1.65"
      />
      <path d="M12 15.3V19.2M8.2 19.8H15.8" stroke="currentColor" strokeWidth="1.85" />
    </svg>
  );
}

/**
 * Account / Profile Emblem — crisp geometric bust inside subtle frame.
 */
export function ProfileIcon({ size = 18, active = false, className, ...rest }: CasinoIconProps) {
  return (
    <svg {...baseProps(size, className)} {...rest}>
      <circle
        cx="12"
        cy="8.3"
        r="3.7"
        fill="currentColor"
        fillOpacity={active ? 0.3 : 0.18}
        stroke="currentColor"
        strokeWidth="1.75"
      />
      <path
        d="M4.8 19.8C5.6 16.1 8.4 14.3 12 14.3C15.6 14.3 18.4 16.1 19.2 19.8"
        fill="currentColor"
        fillOpacity={active ? 0.24 : 0.14}
        stroke="currentColor"
        strokeWidth="1.75"
      />
    </svg>
  );
}

/**
 * Gift / Free Refill Bonus Box.
 */
export function GiftBonusIcon({ size = 18, active = false, className, ...rest }: CasinoIconProps) {
  return (
    <svg {...baseProps(size, className)} {...rest}>
      <rect
        x="3.5"
        y="8.4"
        width="17"
        height="3.6"
        rx="1.2"
        fill="currentColor"
        fillOpacity={active ? 0.3 : 0.2}
        stroke="currentColor"
        strokeWidth="1.7"
      />
      <path
        d="M5.2 12H18.8V19.2C18.8 19.9 18.2 20.5 17.5 20.5H6.5C5.8 20.5 5.2 19.9 5.2 19.2V12Z"
        fill="currentColor"
        fillOpacity={active ? 0.22 : 0.14}
        stroke="currentColor"
        strokeWidth="1.7"
      />
      <path d="M12 8.4V20.5" stroke="currentColor" strokeWidth="1.7" />
      <path
        d="M12 8.4H8.6C7.5 8.4 6.8 7.6 6.8 6.6C6.8 5.6 7.5 4.8 8.5 4.8C10.3 4.8 11.4 6.6 12 8.4ZM12 8.4H15.4C16.5 8.4 17.2 7.6 17.2 6.6C17.2 5.6 16.5 4.8 15.5 4.8C13.7 4.8 12.6 6.6 12 8.4Z"
        stroke="currentColor"
        strokeWidth="1.6"
      />
    </svg>
  );
}

/**
 * History Clock Arc.
 */
export function HistoryClockIcon({ size = 18, active = false, className, ...rest }: CasinoIconProps) {
  return (
    <svg {...baseProps(size, className)} {...rest}>
      <circle
        cx="12"
        cy="12"
        r="8.2"
        fill="currentColor"
        fillOpacity={active ? 0.24 : 0.12}
      />
      <path
        d="M4.3 9.5A8.2 8.2 0 1 1 5.6 17.2"
        stroke="currentColor"
        strokeWidth="1.75"
      />
      <path d="M4 5.8V9.8H8" stroke="currentColor" strokeWidth="1.75" />
      <path d="M12 7.8V12.2L15 13.8" stroke="currentColor" strokeWidth="1.75" />
    </svg>
  );
}

/**
 * Acoustic Speaker — Sound On.
 */
export function SoundOnIcon({ size = 18, active = false, className, ...rest }: CasinoIconProps) {
  return (
    <svg {...baseProps(size, className)} {...rest}>
      <path
        d="M4.2 9.4H7.6L12.6 5.2V18.8L7.6 14.6H4.2C3.5 14.6 3 14.1 3 13.4V10.6C3 9.9 3.5 9.4 4.2 9.4Z"
        fill="currentColor"
        fillOpacity={active ? 0.3 : 0.2}
        stroke="currentColor"
        strokeWidth="1.75"
      />
      <path d="M16 9.1C17.2 10.6 17.2 13.4 16 14.9" stroke="currentColor" strokeWidth="1.75" />
      <path d="M18.6 6.8C20.9 9.7 20.9 14.3 18.6 17.2" stroke="currentColor" strokeWidth="1.65" strokeOpacity="0.72" />
    </svg>
  );
}

/**
 * Acoustic Speaker — Sound Muted.
 */
export function SoundOffIcon({ size = 18, className, ...rest }: CasinoIconProps) {
  return (
    <svg {...baseProps(size, className)} {...rest}>
      <path
        d="M4.2 9.4H7.6L12.6 5.2V18.8L7.6 14.6H4.2C3.5 14.6 3 14.1 3 13.4V10.6C3 9.9 3.5 9.4 4.2 9.4Z"
        fill="currentColor"
        fillOpacity="0.14"
        stroke="currentColor"
        strokeWidth="1.75"
      />
      <path d="M16.2 9.5L20.8 14.1M20.8 9.5L16.2 14.1" stroke="currentColor" strokeWidth="1.8" />
    </svg>
  );
}

/**
 * Cooldown Chronograph Timer.
 */
export function TimerClockIcon({ size = 16, className, ...rest }: CasinoIconProps) {
  return (
    <svg {...baseProps(size, className)} {...rest}>
      <circle
        cx="12"
        cy="12.6"
        r="7.8"
        fill="currentColor"
        fillOpacity="0.16"
        stroke="currentColor"
        strokeWidth="1.75"
      />
      <path d="M9.6 2.5H14.4M12 8.4V12.8L15 14.4" stroke="currentColor" strokeWidth="1.75" />
    </svg>
  );
}

/**
 * Energy Bolt for Boosters.
 */
export function BoltBoosterIcon({ size = 16, active = false, className, ...rest }: CasinoIconProps) {
  return (
    <svg {...baseProps(size, className)} {...rest}>
      <path
        d="M13.4 2.8L4.8 13.2H11.5L10.6 21.2L19.2 10.8H12.5L13.4 2.8Z"
        fill="currentColor"
        fillOpacity={active ? 0.34 : 0.22}
        stroke="currentColor"
        strokeWidth="1.7"
      />
    </svg>
  );
}
