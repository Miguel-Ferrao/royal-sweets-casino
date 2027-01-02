import {
  GRID_COLS,
  GRID_ROWS,
  PAYLINES,
  isBonusScatter,
  type BonusScatterId,
  type SymbolId,
} from '../wanted-dead-or-a-wild/config/symbols';
import type { CollectCell, Grid } from '../wanted-dead-or-a-wild/engine/types';
import type { WinCelebrationTier } from '../../core/winCelebration/winCelebrationConfig';

export interface ReelStopPlan {
  readonly col: number;
  readonly startMs: number;
  readonly stopMs: number;
  readonly anticipation: boolean;
  readonly scatter: BonusScatterId | null;
  readonly hasVs: boolean;
}

export interface CollectReelStopPlan {
  readonly col: number;
  readonly stopMs: number;
  readonly hasWild: boolean;
  readonly hasMultiplier: boolean;
}

/**
 * Architectural separation:
 * 1) CHOREOGRAPHY — deliberate, cinematic, readable gameplay pacing (Hand of Anubis cadence).
 *    Turbo reduces choreography proportionally (~50%) while preserving full legibility.
 * 2) WIN_COUNT_UP — agile, crisp euro count-up durations (0.35s–1.10s inline, 1.30s–2.20s celebrations)
 *    with instant tap/Space skip.
 */
export const CHOREOGRAPHY = {
  normal: {
    // Base & Free Spin reel stops (5 reels sequential: 520 + 4*170 = 1200ms + 180ms settle)
    firstStop: 520,
    reelStep: 170,
    anticipationExtra: 620,
    settle: 180,

    // DuelReels™ (VS): unfold -> clear read of 2 multipliers -> gunshot flash -> winner lock -> gap
    vsExpand: 400,
    duelAim: 640,
    duelShot: 300,
    duelLock: 460,
    betweenDuels: 400,

    // Winning payline showcase (decoupled from euro count-up!)
    allWins: 380,
    perLinePreview: 300,
    afterWinsRead: 680,

    // Bonus 1 — Iron Rail Robbery (sticky wild lock pause + mandatory breath between spins)
    stickyLock: 620,
    betweenSpins: 950,

    // Bonus 3 — Dead Man's Hand Phase 1 (Collect: real 5-reel drop 360 + 4*130 = 880ms + 140ms settle)
    collectFirstStop: 360,
    collectReelStep: 130,
    collectSettle: 140,
    collectHitHighlight: 420,
    collectResetPause: 820,
    collectDeadPause: 740,
    collectZeroHold: 520,
    showdownTransitionAutoMs: 2200,

    // Bonus 3 — Dead Man's Hand Phase 2 (Showdown wild placement stagger + read breath)
    showdownWildStagger: 65,
    showdownWildMaxStaggerTotal: 780,
    showdownWildSettle: 440,
    showdownBetweenSpins: 1100,

    // Scatter trigger hold before bonus intro gate
    scatterTriggerHold: 720,
  },
  turbo: {
    firstStop: 250,
    reelStep: 85,
    anticipationExtra: 280,
    settle: 90,

    vsExpand: 200,
    duelAim: 320,
    duelShot: 160,
    duelLock: 230,
    betweenDuels: 200,

    allWins: 190,
    perLinePreview: 150,
    afterWinsRead: 340,

    stickyLock: 310,
    betweenSpins: 480,

    collectFirstStop: 180,
    collectReelStep: 65,
    collectSettle: 75,
    collectHitHighlight: 220,
    collectResetPause: 420,
    collectDeadPause: 380,
    collectZeroHold: 260,
    showdownTransitionAutoMs: 1200,

    showdownWildStagger: 32,
    showdownWildMaxStaggerTotal: 390,
    showdownWildSettle: 220,
    showdownBetweenSpins: 550,

    scatterTriggerHold: 360,
  },
} as const;

export const WIN_COUNT_UP = {
  normal: {
    /** < 1.5× bet */
    tinyMs: 380,
    /** 1.5× – 4.99× bet */
    smallMs: 580,
    /** 5× – 14.99× bet */
    mediumMs: 950,
    /** >= 15× bet inline pre-celebration snap */
    preCelebrationMs: 620,
    /** Celebration modals (Big / Mega / Epic / Max Win — capped at 2.20s max) */
    celebrationMs: {
      summary: 880,
      big: 1350,
      mega: 1650,
      super: 1950,
      legendary: 2050,
      max_win: 2150,
    } satisfies Record<WinCelebrationTier, number>,
    celebrationAutoCloseBufferMs: 950,
  },
  turbo: {
    tinyMs: 220,
    smallMs: 300,
    mediumMs: 480,
    preCelebrationMs: 320,
    celebrationMs: {
      summary: 460,
      big: 680,
      mega: 820,
      super: 960,
      legendary: 1020,
      max_win: 1080,
    } satisfies Record<WinCelebrationTier, number>,
    celebrationAutoCloseBufferMs: 520,
  },
} as const;

/** Backward-compatible export alias. */
export const TIMING = CHOREOGRAPHY;

/** Smooth cubic ease-out for agile win count-up. */
export function easeOutCubic(t: number): number {
  const x = Math.max(0, Math.min(1, t));
  return 1 - Math.pow(1 - x, 3);
}

/**
 * Resolves the agile inline win count-up duration in ms (0.35s–0.70s small, 0.80s–1.10s medium).
 * Strictly decoupled from gameplay choreography pauses.
 */
export function resolveInlineCountUpMs(multiplier: number, turbo: boolean): number {
  const cfg = turbo ? WIN_COUNT_UP.turbo : WIN_COUNT_UP.normal;
  if (!Number.isFinite(multiplier) || multiplier < 1.5) return cfg.tinyMs;
  if (multiplier < 5) return cfg.smallMs;
  if (multiplier < 15) return cfg.mediumMs;
  return cfg.preCelebrationMs;
}

/**
 * Resolves the celebration modal count-up duration (1.30s–2.20s max in Normal mode).
 */
export function resolveCelebrationCountMs(tier: WinCelebrationTier, turbo: boolean): number {
  const cfg = turbo ? WIN_COUNT_UP.turbo : WIN_COUNT_UP.normal;
  return cfg.celebrationMs[tier];
}

/**
 * Builds the staggered stop schedule for the 5 reels, enabling suspense anticipation
 * whenever 2 matching bonus scatters have already landed on earlier reels.
 */
export function buildReelSchedule(grid: Grid, turbo: boolean): ReelStopPlan[] {
  const t = turbo ? CHOREOGRAPHY.turbo : CHOREOGRAPHY.normal;
  const counts: Record<BonusScatterId, number> = {
    bonusTrain: 0,
    bonusDuel: 0,
    bonusDead: 0,
  };
  const plan: ReelStopPlan[] = [];
  let cursor = 0;

  for (let col = 0; col < GRID_COLS; col++) {
    const anticipating =
      !turbo &&
      (counts.bonusTrain >= 2 || counts.bonusDuel >= 2 || counts.bonusDead >= 2);
    const startMs = cursor;
    const stopMs =
      col === 0
        ? t.firstStop
        : cursor + t.reelStep + (anticipating ? t.anticipationExtra : 0);

    let scatter: BonusScatterId | null = null;
    let hasVs = false;
    for (let row = 0; row < GRID_ROWS; row++) {
      const sym = grid[col][row];
      if (isBonusScatter(sym)) {
        scatter = sym;
        counts[sym]++;
      }
      if (sym === 'vs') hasVs = true;
    }

    plan.push({ col, startMs, stopMs, anticipation: anticipating, scatter, hasVs });
    cursor = stopMs;
  }

  return plan;
}

/**
 * Builds the sequential 5-reel drop/stop schedule for Dead Man's Hand Phase 1 (Collect),
 * ensuring every respin visibly spins and lands column-by-column (~880ms Normal / ~440ms Turbo).
 */
export function buildCollectReelSchedule(
  collectGrid: readonly (readonly CollectCell[])[],
  turbo: boolean,
): CollectReelStopPlan[] {
  const t = turbo ? CHOREOGRAPHY.turbo : CHOREOGRAPHY.normal;
  const plan: CollectReelStopPlan[] = [];
  let cursor = 0;

  for (let col = 0; col < GRID_COLS; col++) {
    const stopMs = col === 0 ? t.collectFirstStop : cursor + t.collectReelStep;
    let hasWild = false;
    let hasMultiplier = false;
    const colCells = collectGrid[col] ?? [];
    for (let row = 0; row < GRID_ROWS; row++) {
      const cell = colCells[row];
      if (cell?.kind === 'wild') hasWild = true;
      if (cell?.kind === 'multiplier') hasMultiplier = true;
    }
    plan.push({ col, stopMs, hasWild, hasMultiplier });
    cursor = stopMs;
  }

  return plan;
}

/**
 * Returns SVG polyline points in a 500×500 coordinate space for a given payline index (0..14)
 * and matching reel count (3..5).
 */
export function paylineSvgPoints(lineIndex: number, count = GRID_COLS): string {
  const line = PAYLINES[lineIndex];
  if (!line) return '';
  const limit = Math.max(1, Math.min(GRID_COLS, count));
  const coords: string[] = [];
  for (let col = 0; col < limit; col++) {
    const row = line[col];
    coords.push(`${col * 100 + 50},${row * 100 + 50}`);
  }
  return coords.join(' ');
}

/** Decorative deterministic reel strip used during spin blur animation. */
const STRIP_POOL: readonly SymbolId[] = [
  'revolver',
  '10',
  'whiskey',
  'J',
  'skull',
  'Q',
  'moneyBag',
  'K',
  'outlaw',
  'A',
  'wild',
  'vs',
];

export function spinBlurStrip(col: number, allowVs = true): SymbolId[] {
  const pool = allowVs ? STRIP_POOL : STRIP_POOL.filter((s) => s !== 'vs');
  const out: SymbolId[] = [];
  for (let i = 0; i < 10; i++) {
    out.push(pool[(col * 3 + i) % pool.length]);
  }
  return out;
}

/** Decorative deterministic reel strip for Dead Man's Hand Phase 1 Collect respins. */
export type CollectStripKind = 'dead' | 'wild' | 'mult';

const COLLECT_STRIP_PATTERN: readonly CollectStripKind[] = [
  'dead',
  'dead',
  'wild',
  'dead',
  'dead',
  'mult',
  'dead',
  'dead',
  'wild',
  'dead',
];

export function collectBlurStrip(col: number): CollectStripKind[] {
  const out: CollectStripKind[] = [];
  for (let i = 0; i < 10; i++) {
    out.push(COLLECT_STRIP_PATTERN[(col * 2 + i) % COLLECT_STRIP_PATTERN.length]);
  }
  return out;
}
