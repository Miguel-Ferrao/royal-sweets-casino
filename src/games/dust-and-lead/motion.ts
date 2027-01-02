import {
  GRID_COLS,
  GRID_ROWS,
  PAYLINES,
  isBonusScatter,
  type BonusScatterId,
  type SymbolId,
} from '../wanted-dead-or-a-wild/config/symbols';
import type { Grid } from '../wanted-dead-or-a-wild/engine/types';

export interface ReelStopPlan {
  readonly col: number;
  readonly startMs: number;
  readonly stopMs: number;
  readonly anticipation: boolean;
  readonly scatter: BonusScatterId | null;
  readonly hasVs: boolean;
}

export const TIMING = {
  normal: {
    firstStop: 460,
    reelStep: 155,
    anticipationExtra: 520,
    settle: 160,
    vsExpand: 360,
    duelAim: 440,
    duelShot: 240,
    duelLock: 340,
    allWins: 420,
    perLine: 720,
    afterWins: 320,
    stickyLock: 280,
    collectStep: 700,
    collectResetPause: 380,
    showdownWildDrop: 420,
    betweenSpins: 380,
  },
  turbo: {
    firstStop: 170,
    reelStep: 55,
    anticipationExtra: 120,
    settle: 70,
    vsExpand: 160,
    duelAim: 180,
    duelShot: 120,
    duelLock: 150,
    allWins: 180,
    perLine: 260,
    afterWins: 120,
    stickyLock: 130,
    collectStep: 280,
    collectResetPause: 160,
    showdownWildDrop: 190,
    betweenSpins: 160,
  },
} as const;

/**
 * Builds the staggered stop schedule for the 5 reels, enabling suspense anticipation
 * whenever 2 matching bonus scatters have already landed on earlier reels.
 */
export function buildReelSchedule(grid: Grid, turbo: boolean): ReelStopPlan[] {
  const t = turbo ? TIMING.turbo : TIMING.normal;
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
