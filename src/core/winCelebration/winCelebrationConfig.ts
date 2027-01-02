export type WinCelebrationTier =
  | 'summary'
  | 'big'
  | 'mega'
  | 'super'
  | 'legendary'
  | 'max_win';

export interface WinCelebrationTierMeta {
  tier: Exclude<WinCelebrationTier, 'summary' | 'max_win'>;
  minMultiplier: number;
  title: string;
  sound: 'big_win' | 'mega_win' | 'sensational_win';
  countDurationMs: number;
  autoCloseMs: number;
}

/**
 * Standardized win celebration tiers across all slots:
 * - GRANDE GANHO >= 15×
 * - MEGA GANHO >= 35×
 * - SUPER GANHO >= 75×
 * - GANHO LENDÁRIO >= 150×
 */
export const WIN_CELEBRATION_TIERS: readonly WinCelebrationTierMeta[] = [
  {
    tier: 'legendary',
    minMultiplier: 150,
    title: 'GANHO LENDÁRIO',
    sound: 'sensational_win',
    countDurationMs: 2600,
    autoCloseMs: 4400,
  },
  {
    tier: 'super',
    minMultiplier: 75,
    title: 'SUPER GANHO',
    sound: 'sensational_win',
    countDurationMs: 2200,
    autoCloseMs: 3800,
  },
  {
    tier: 'mega',
    minMultiplier: 35,
    title: 'MEGA GANHO',
    sound: 'mega_win',
    countDurationMs: 1800,
    autoCloseMs: 3200,
  },
  {
    tier: 'big',
    minMultiplier: 15,
    title: 'GRANDE GANHO',
    sound: 'big_win',
    countDurationMs: 1450,
    autoCloseMs: 2700,
  },
] as const;

export function resolveWinCelebrationTier(
  multiplier: number,
  isMaxWin = false
): WinCelebrationTier {
  if (isMaxWin) return 'max_win';
  const safe = Number.isFinite(multiplier) ? multiplier : 0;
  for (const meta of WIN_CELEBRATION_TIERS) {
    if (safe >= meta.minMultiplier) return meta.tier;
  }
  return 'summary';
}

export function getWinCelebrationTierMeta(
  tier: WinCelebrationTier
): { title: string; sound: 'big_win' | 'mega_win' | 'sensational_win'; countDurationMs: number; autoCloseMs: number } {
  if (tier === 'max_win') {
    return {
      title: 'GANHO MÁXIMO!',
      sound: 'sensational_win',
      countDurationMs: 2800,
      autoCloseMs: 5200,
    };
  }
  const found = WIN_CELEBRATION_TIERS.find((item) => item.tier === tier);
  if (found) {
    return {
      title: found.title,
      sound: found.sound,
      countDurationMs: found.countDurationMs,
      autoCloseMs: found.autoCloseMs,
    };
  }
  return {
    title: 'GANHO TOTAL DO BÓNUS',
    sound: 'big_win',
    countDurationMs: 1500,
    autoCloseMs: 0,
  };
}

export type WinCelebrationThemeId =
  | 'ferrao-canyon'
  | 'ferrao-forge'
  | 'sticky-diamonds'
  | 'dust-and-lead'
  | 'hand-of-anubis'
  | 'sugar-rush-1000'
  | 'le-bandit'
  | 'zeus-vs-hades-olympus'
  | 'zeus-vs-hades-hades'
  | 'power-of-merlin-megaways';

export type WinCelebrationParticleStyle =
  | 'embers'
  | 'confetti'
  | 'coins'
  | 'lightning'
  | 'hellfire'
  | 'sparks';

export interface WinCelebrationTheme {
  id: WinCelebrationThemeId;
  cssClass: string;
  badgeLabel: string;
  particleStyle: WinCelebrationParticleStyle;
  accentHex: string;
  lightHex: string;
  secondaryHex: string;
  particleCount: number;
}

const THEMES: Record<WinCelebrationThemeId, WinCelebrationTheme> = {
  'ferrao-canyon': {
    id: 'ferrao-canyon',
    cssClass: 'wcm-theme-canyon',
    badgeLabel: 'FERRÃO CANYON',
    particleStyle: 'embers',
    accentHex: '#ffaf38',
    lightHex: '#ffeaba',
    secondaryHex: '#ef6137',
    particleCount: 28,
  },
  'ferrao-forge': {
    id: 'ferrao-forge',
    cssClass: 'wcm-theme-forge',
    badgeLabel: 'FERRÃO FORGE',
    particleStyle: 'sparks',
    accentHex: '#FDE436',
    lightHex: '#F6FAF5',
    secondaryHex: '#85BB39',
    particleCount: 26,
  },
  'sticky-diamonds': {
    id: 'sticky-diamonds',
    cssClass: 'wcm-theme-sticky',
    badgeLabel: 'STICKY DIAMONDS',
    particleStyle: 'sparks',
    accentHex: '#d9b261',
    lightHex: '#fff1c2',
    secondaryHex: '#c0142b',
    particleCount: 24,
  },
  'dust-and-lead': {
    id: 'dust-and-lead',
    cssClass: 'wcm-theme-dust',
    badgeLabel: 'DUST & LEAD',
    particleStyle: 'embers',
    accentHex: '#d97706',
    lightHex: '#fde68a',
    secondaryHex: '#b91c1c',
    particleCount: 26,
  },
  'hand-of-anubis': {
    id: 'hand-of-anubis',
    cssClass: 'wcm-theme-anubis',
    badgeLabel: 'TEMPLO DE ANÚBIS',
    particleStyle: 'embers',
    accentHex: '#ffa424',
    lightHex: '#ffeb9a',
    secondaryHex: '#10b981',
    particleCount: 20,
  },
  'sugar-rush-1000': {
    id: 'sugar-rush-1000',
    cssClass: 'wcm-theme-sugar',
    badgeLabel: 'MUNDO DOS DOCES',
    particleStyle: 'confetti',
    accentHex: '#f472b6',
    lightHex: '#fff5b8',
    secondaryHex: '#38bdf8',
    particleCount: 24,
  },
  'le-bandit': {
    id: 'le-bandit',
    cssClass: 'wcm-theme-bandit',
    badgeLabel: 'ASSALTO EM PARIS',
    particleStyle: 'coins',
    accentHex: '#f5b938',
    lightHex: '#fff0a8',
    secondaryHex: '#10b981',
    particleCount: 22,
  },
  'zeus-vs-hades-olympus': {
    id: 'zeus-vs-hades-olympus',
    cssClass: 'wcm-theme-olympus',
    badgeLabel: 'REINO DO OLIMPO',
    particleStyle: 'lightning',
    accentHex: '#38bdf8',
    lightHex: '#fef08a',
    secondaryHex: '#facc15',
    particleCount: 22,
  },
  'zeus-vs-hades-hades': {
    id: 'zeus-vs-hades-hades',
    cssClass: 'wcm-theme-hades',
    badgeLabel: 'ABISMO DE HADES',
    particleStyle: 'hellfire',
    accentHex: '#f43f5e',
    lightHex: '#fde68a',
    secondaryHex: '#fb923c',
    particleCount: 22,
  },
  'power-of-merlin-megaways': {
    id: 'power-of-merlin-megaways',
    cssClass: 'wcm-theme-merlin',
    badgeLabel: 'TEMPESTADE ARCANA',
    particleStyle: 'sparks',
    accentHex: '#38bdf8',
    lightHex: '#ffe484',
    secondaryHex: '#a78bfa',
    particleCount: 22,
  },
};

export function getWinCelebrationTheme(
  gameId: string,
  variant?: string
): WinCelebrationTheme {
  if (gameId === 'ferrao-canyon') return THEMES['ferrao-canyon'];
  if (gameId === 'ferrao-forge') return THEMES['ferrao-forge'];
  if (gameId === 'sticky-diamonds') return THEMES['sticky-diamonds'];
  if (gameId === 'dust-and-lead') return THEMES['dust-and-lead'];
  if (gameId === 'hand-of-anubis') return THEMES['hand-of-anubis'];
  if (gameId === 'sugar-rush-1000' || gameId === 'super-rush') return THEMES['sugar-rush-1000'];
  if (gameId === 'le-bandit') return THEMES['le-bandit'];
  if (gameId === 'zeus-vs-hades') {
    return variant === 'hades'
      ? THEMES['zeus-vs-hades-hades']
      : THEMES['zeus-vs-hades-olympus'];
  }
  if (gameId === 'power-of-merlin-megaways' || gameId === 'merlin') {
    return THEMES['power-of-merlin-megaways'];
  }
  return THEMES['hand-of-anubis'];
}
