import { MATH_CONFIG } from '../config/mathConfig';

/**
 * Hacksaw-style motion physics, pacing profiles, easing curves, and screen-punch tuning
 * for Hand of Anubis. Pure TypeScript with zero DOM/Pixi dependencies so it is fully
 * deterministic and unit-tested in Node.
 */

export type PaceMode = 'normal' | 'turbo' | 'skip';

export interface MotionProfile {
  readonly mode: PaceMode;
  /** Duration of a single cell drop across the grid (ms). */
  readonly dropDuration: number;
  /** Subtle left-to-right column stagger (ms). */
  readonly colStagger: number;
  /** Bottom-to-top row stagger within a column (ms). */
  readonly rowStagger: number;
  /** Dry stone landing bounce settle duration (ms). */
  readonly bounceDuration: number;
  /** Landing bounce amplitude as a fraction of cell height. */
  readonly bounceAmplitude: number;
  /** Cluster glow highlight before pop (ms). */
  readonly clusterHighlight: number;
  /** Cluster shatter/dissolve duration (ms). */
  readonly clusterPop: number;
  /** Gravity fall + refill duration after cluster removal (ms). */
  readonly gravityDuration: number;
  /** Soul Orb / Anubis multiplier beam pulse duration (ms). */
  readonly orbBeamDuration: number;
  /** Underworld special activation pulse duration (ms). */
  readonly specialPulse: number;
  /** Judgment drop duration (ms). */
  readonly judgmentDrop: number;
  /** Judgment modifier resolve pulse (ms). */
  readonly judgmentResolve: number;
  readonly iceFreeze: number;
  /** Crusher slam & squash impact duration (ms). */
  readonly crusherSlam: number;
  /** Tight gap between cascade steps — crisp visual beat before gravity falls (ms). */
  readonly betweenCascades: number;
  /** Breath between bonus free spins / respins (ms). */
  readonly betweenSpins: number;
  /** Dramatic scatter-ignition hold before entering a bonus mode (ms). */
  readonly scatterTriggerHold: number;
  /** Cinematic bonus intro banner display duration (ms). */
  readonly bonusBannerHold: number;
  /** Gradual settle while crossfading back from bonus to Base Game (ms). */
  readonly bonusExitSettle: number;
  /** Win celebration count-up duration (ms). */
  readonly winCountDuration: number;
  readonly winReadDuration: number;
  /** Post-win hold before Auto can proceed (ms). */
  readonly afterWinPause: number;
  /** Post-loss pause before Auto can proceed (ms). */
  readonly afterLossPause: number;
}

const NORMAL_PROFILE: MotionProfile = Object.freeze({
  mode: 'normal',
  // Including the last stagger and bounce: 215 + 260 + 40 + 85 = 600 ms.
  dropDuration: 215,
  colStagger: 65,
  rowStagger: 8,
  bounceDuration: 85,
  bounceAmplitude: 0.085,
  clusterHighlight: 560,
  clusterPop: 310,
  gravityDuration: 460,
  orbBeamDuration: 600,
  specialPulse: 620,
  judgmentDrop: 255,
  judgmentResolve: 620,
  iceFreeze: 580,
  crusherSlam: 780,
  betweenCascades: 68,
  betweenSpins: 800,
  scatterTriggerHold: 450,
  bonusBannerHold: 1600,
  bonusExitSettle: 1600,
  winCountDuration: 200,
  winReadDuration: 800,
  afterWinPause: 520,
  afterLossPause: 270,
});

// Both last landings include stagger and bounce (365+260+40+85 or 405+260+85).
const BONUS_PROFILE: MotionProfile = Object.freeze({
  ...NORMAL_PROFILE,
  dropDuration: 365,
  judgmentDrop: 405,
  betweenSpins: 1050,
  clusterHighlight: 520,
  clusterPop: 250,
  betweenCascades: 0,
  gravityDuration: 750,
  orbBeamDuration: 750,
  specialPulse: 750,
  judgmentResolve: 850,
  iceFreeze: 850,
  crusherSlam: 850,
});

export const TURBO_FACTOR = 0.375;
const TURBO_PROFILE: MotionProfile = Object.freeze({
  ...NORMAL_PROFILE,
  ...Object.fromEntries(Object.entries(NORMAL_PROFILE)
    .filter(([, value]) => typeof value === 'number')
    .map(([key, value]) => [key, Math.round(Number(value) * TURBO_FACTOR)])),
  mode: 'turbo',
  bounceAmplitude: 0.06,
});

const SKIP_PROFILE: MotionProfile = Object.freeze({
  mode: 'skip',
  dropDuration: 36,
  colStagger: 4,
  rowStagger: 2,
  bounceDuration: 22,
  bounceAmplitude: 0.04,
  clusterHighlight: 32,
  clusterPop: 28,
  gravityDuration: 38,
  orbBeamDuration: 34,
  specialPulse: 36,
  judgmentDrop: 36,
  judgmentResolve: 32,
  iceFreeze: 18,
  crusherSlam: 48,
  betweenCascades: 8,
  betweenSpins: 36,
  scatterTriggerHold: 30,
  bonusBannerHold: 140,
  bonusExitSettle: 35,
  winCountDuration: 90,
  winReadDuration: 30,
  afterWinPause: 50,
  afterLossPause: 30,
});

export function getMotionProfile(mode: PaceMode, bonus = false): MotionProfile {
  if (mode === 'skip') return SKIP_PROFILE;
  if (mode === 'turbo') return TURBO_PROFILE;
  return bonus ? BONUS_PROFILE : NORMAL_PROFILE;
}

export function clamp01(t: number): number {
  if (t <= 0) return 0;
  if (t >= 1) return 1;
  return t;
}

/**
 * Real gravity fall curve: starts accelerating cleanly (quadratic-cubic blend) and hits
 * the floor with crisp stone momentum rather than floating to a stop.
 */
export function gravityEase(t: number): number {
  const x = clamp01(t);
  return 0.35 * x * x + 0.65 * x * x * x;
}

/**
 * Crisp, dry stone micro-bounce on landing (returns vertical offset in pixels, negative = upward rebound).
 * Single damped rebound — snappy like carved stone blocks hitting obsidian, never rubbery jelly.
 */
export function dryBounceOffset(t: number, cellHeight: number, amplitude: number): number {
  const x = clamp01(t);
  if (x <= 0 || x >= 1) return 0;
  // Quick upward impulse peaking around t=0.35, settling cleanly to 0 by t=1
  const rebound = Math.sin(x * Math.PI) * Math.pow(1 - x, 1.35);
  return -rebound * cellHeight * amplitude;
}

/** Smooth cubic ease-out for pop bursts and UI counters. */
export function easeOutCubic(t: number): number {
  const x = clamp01(t);
  return 1 - Math.pow(1 - x, 3);
}

/** Computes crisp staggered entry delay for a cell dropping into (col, row). Bottom row lands first. */
export function computeDropDelay(col: number, row: number, totalRows: number, profile: MotionProfile): number {
  const fromBottom = Math.max(0, totalRows - 1 - row);
  return col * profile.colStagger + fromBottom * profile.rowStagger;
}

// The last moving column may be anywhere. Include its delay and bounce
// in the same fixed budget even for a one-column refill.
export function cascadeTiming(col: number, profile: MotionProfile) {
  const delay = col * profile.rowStagger * 2;
  const totalDur = profile.gravityDuration - delay;
  return { delay, totalDur, fallFrac: 1 - profile.bounceDuration / totalDur };
}

export type PunchEvent =
  | 'cluster_small'
  | 'cluster_large'
  | 'green_orb'
  | 'anubis_mult'
  | 'crusher'
  | 'epic_skull'
  | 'scatter_trigger';

/** Subtle, tight camera shake/punch intensity in pixels for tactile Hacksaw-style impacts. */
export function punchIntensity(event: PunchEvent, clusterSize = 5): number {
  switch (event) {
    case 'cluster_small':
      return clusterSize >= 8 ? 3.5 : 0;
    case 'cluster_large':
      return Math.min(8, 4.5 + Math.max(0, clusterSize - 9) * 0.65);
    case 'green_orb':
      return 6.5;
    case 'anubis_mult':
      return 4.5;
    case 'crusher':
      return 9.5;
    case 'epic_skull':
      return 5.5;
    case 'scatter_trigger':
      return 7.0;
  }
}

export type WinSource = 'base' | 'underworld' | 'underworld_total' | 'judgment_total';

const tiers = [
  { threshold: MATH_CONFIG.winTiers.legendary, tier: 'legendary', title: 'GANHO LENDÁRIO', duration: 4400 },
  { threshold: MATH_CONFIG.winTiers.sensational, tier: 'super', title: 'SUPER GANHO', duration: 3600 },
  { threshold: MATH_CONFIG.winTiers.mega, tier: 'mega', title: 'MEGA GANHO', duration: 3000 },
  { threshold: MATH_CONFIG.winTiers.big, tier: 'big', title: 'GRANDE GANHO', duration: 2400 },
] as const;

export function winAlert(source: WinSource, amount: number, baseBet: number, turbo: boolean) {
  if (amount <= 0 || baseBet <= 0) return null;
  const profile = getMotionProfile(turbo ? 'turbo' : 'normal');
  const tier = tiers.find(t => amount >= t.threshold * baseBet);
  const duration = tier
    ? Math.round(tier.duration * (turbo ? TURBO_FACTOR : 1))
    : profile.winCountDuration + profile.winReadDuration;
  const label = {
    base: 'Jogo base',
    underworld: 'Underworld · Jogada grátis',
    underworld_total: 'Underworld · Total do bónus',
    judgment_total: 'Judgment · Total do bónus',
  }[source];
  return {
    source, label, amount, duration,
    title: tier?.title ?? (source.endsWith('_total') ? 'TOTAL DO BÓNUS' : 'GANHO DA JOGADA'),
    tier: tier?.tier ?? 'regular' as const,
    countDuration: tier ? Math.round(duration * 0.55) : profile.winCountDuration,
  };
}
