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
  /** Post-win hold before Auto can proceed (ms). */
  readonly afterWinPause: number;
  /** Post-loss pause before Auto can proceed (ms). */
  readonly afterLossPause: number;
}

const NORMAL_PROFILE: MotionProfile = Object.freeze({
  mode: 'normal',
  dropDuration: 290,
  colStagger: 42,
  rowStagger: 21,
  bounceDuration: 135,
  bounceAmplitude: 0.085,
  clusterHighlight: 275,
  clusterPop: 208,
  gravityDuration: 275,
  orbBeamDuration: 260,
  specialPulse: 275,
  judgmentDrop: 290,
  judgmentResolve: 255,
  crusherSlam: 345,
  betweenCascades: 68,
  betweenSpins: 310,
  scatterTriggerHold: 450,
  bonusBannerHold: 2050,
  bonusExitSettle: 610,
  winCountDuration: 640,
  afterWinPause: 520,
  afterLossPause: 270,
});

const TURBO_PROFILE: MotionProfile = Object.freeze({
  mode: 'turbo',
  dropDuration: 95,
  colStagger: 12,
  rowStagger: 6,
  bounceDuration: 48,
  bounceAmplitude: 0.06,
  clusterHighlight: 85,
  clusterPop: 72,
  gravityDuration: 95,
  orbBeamDuration: 85,
  specialPulse: 90,
  judgmentDrop: 95,
  judgmentResolve: 85,
  crusherSlam: 115,
  betweenCascades: 16,
  betweenSpins: 85,
  scatterTriggerHold: 140,
  bonusBannerHold: 700,
  bonusExitSettle: 160,
  winCountDuration: 200,
  afterWinPause: 140,
  afterLossPause: 75,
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
  crusherSlam: 48,
  betweenCascades: 8,
  betweenSpins: 36,
  scatterTriggerHold: 30,
  bonusBannerHold: 140,
  bonusExitSettle: 35,
  winCountDuration: 90,
  afterWinPause: 50,
  afterLossPause: 30,
});

export function getMotionProfile(mode: PaceMode): MotionProfile {
  if (mode === 'skip') return SKIP_PROFILE;
  if (mode === 'turbo') return TURBO_PROFILE;
  return NORMAL_PROFILE;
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

/** Computes fall duration scaled lightly by fall distance (rows) for natural gravity feel. */
export function computeFallDuration(rowDistance: number, profile: MotionProfile): number {
  const dist = Math.max(1, rowDistance);
  return Math.round(profile.gravityDuration * (0.72 + Math.sqrt(dist) * 0.22));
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

/** Celebration banner title aligned with casino win tiers. */
export function winBannerTitle(multiplier: number): string | null {
  if (multiplier >= 100) return 'SENSATIONAL WIN';
  if (multiplier >= 40) return 'MEGA WIN';
  if (multiplier >= 15) return 'BIG WIN';
  return null;
}
