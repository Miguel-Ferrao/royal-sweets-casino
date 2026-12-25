/**
 * Hand of Anubis: public entry point of the engine (the UI and the simulator import only
 * from here). Re-exports the resolvers, the pure rules used by the tests, the cap helpers,
 * the math config and the public types, and adds `resolveRound`.
 *
 * No other engine module imports this file, so there are no import cycles.
 */
import { SeededPRNG } from '../../../core/rng/prng';
import { classifyWinTier } from '../config/mathConfig';
import { effectiveWinCap, roundCoins } from './cap';
import { resolveBaseSpin, resolveUnderworldSession } from './baseAndUnderworld';
import { resolveJudgmentSession } from './judgment';
import type {
  BaseSpinTimeline,
  HandOfAnubisMetrics,
  HandOfAnubisRound,
  JudgmentSession,
  RoundOptions,
  UnderworldSession,
} from './types';

// ---------------------------------------------------------------------------
// Re-exports
// ---------------------------------------------------------------------------

export { MATH_CONFIG, classifyWinTier } from '../config/mathConfig';
export {
  applyWinCap,
  effectiveWinCap,
  remainingSessionCap,
  roundCap,
  roundCoins,
} from './cap';
export { applyGravity, cloneGrid, findCells, findClusters, findScatters, posKey } from './grid';
export {
  applyCascadeStep,
  applyColumnIncrements,
  applyUnderworldModifiers,
  columnFactor,
  createPrngFill,
  findPendingSpecials,
  initialColumns,
  resolveBaseSpin,
  resolveCascades,
  resolveUnderworldSession,
  resolveUnderworldSpin,
} from './baseAndUnderworld';
export {
  boardMultiplier,
  createJudgmentState,
  drawJudgmentDrops,
  resolveJudgmentRespin,
  resolveJudgmentSession,
  resolveJudgmentSpin,
} from './judgment';

export type {
  HighSymbolId,
  JudgmentBlockKind,
  LowSymbolId,
  PayingSymbolId,
  SoulOrbId,
  SymbolId,
  UnderworldSpecialId,
} from '../config/symbols';
export type {
  BaseSpinOptions,
  BaseSpinTimeline,
  BonusKind,
  CascadeContext,
  CascadeResolution,
  CascadeState,
  CascadeStep,
  CascadeStepResult,
  Cell,
  CellFall,
  CellSpawn,
  Cluster,
  ClusterOrb,
  ClusterWin,
  ColumnIncrement,
  ColumnState,
  CrusherEvent,
  DroppedBlock,
  GameId,
  Grid,
  GridPosition,
  HandOfAnubisMetrics,
  HandOfAnubisRound,
  IceEvent,
  JudgmentDrop,
  JudgmentEndReason,
  JudgmentRespinStep,
  JudgmentRespinTimeline,
  JudgmentSession,
  JudgmentSessionOptions,
  JudgmentSpinOptions,
  JudgmentState,
  MetricsKind,
  OrbGrowth,
  PendingSpecial,
  PersistentBlock,
  PlayMode,
  RemovedCell,
  RoundOptions,
  ScatterInfo,
  SpawnedSymbol,
  SpawnRequest,
  SpecialApplication,
  SymbolFill,
  TopUpdate,
  UnderworldSession,
  UnderworldSessionOptions,
  UnderworldSpinOptions,
  UnderworldSpinTimeline,
  UnderworldStepInfo,
} from './types';

// ---------------------------------------------------------------------------
// Round
// ---------------------------------------------------------------------------

/** Round metrics: base metrics, plus sums and maxima with the bonus session metrics. */
function roundMetrics(
  base: BaseSpinTimeline,
  bonus: UnderworldSession | JudgmentSession | null,
): HandOfAnubisMetrics {
  const b = base.metrics;
  if (bonus === null) return { ...b, soulOrbMultipliers: [...b.soulOrbMultipliers] };
  const s = bonus.metrics;
  return {
    game: 'hand-of-anubis',
    kind: s.kind,
    cascadeCount: b.cascadeCount + s.cascadeCount,
    soulOrbMultipliers: [...b.soulOrbMultipliers, ...s.soulOrbMultipliers],
    maxSoulOrbMultiplier: Math.max(b.maxSoulOrbMultiplier, s.maxSoulOrbMultiplier),
    underworldColumnsActivated: b.underworldColumnsActivated + s.underworldColumnsActivated,
    maxColumnMultiplier: Math.max(b.maxColumnMultiplier, s.maxColumnMultiplier),
    freeSpinsPlayed: b.freeSpinsPlayed + s.freeSpinsPlayed,
    respinsPlayed: b.respinsPlayed + s.respinsPlayed,
    iceBlocksCreated: b.iceBlocksCreated + s.iceBlocksCreated,
    crusherTriggers: b.crusherTriggers + s.crusherTriggers,
    maxTopMultiplier: Math.max(b.maxTopMultiplier, s.maxTopMultiplier),
    boardMultiplier: b.boardMultiplier + s.boardMultiplier,
    bonusTrigger: b.bonusTrigger,
  };
}

/**
 * A full round: one base spin and, when it triggers a bonus (naturally or bought), the bonus
 * session. `rng` takes precedence over `seed`.
 *
 * - The base spin uses the root stream, so `resolveRound({ baseBet, seed }).base` equals
 *   `resolveBaseSpin({ baseBet, seed })`. With `buy`, the base spin runs with
 *   `forceBonus = buy` and `totalStake` is the buy cost (129x or 200x); otherwise the base bet.
 * - The session uses `root.fork('bonus')` with `sessionWinSoFar = base.totalWin` (S25, S27),
 *   so the 10,000x cap covers base spin + bonus.
 * - If the base spin reached the cap, the session is not played: `bonus: null`,
 *   `bonusSkippedAtMaxWin: true` (S26).
 * - `remainingWinCap` (optional) caps the whole round; omitted → 10,000x the base bet.
 *
 * Throws RangeError for an invalid `baseBet` or `buy` (from `resolveBaseSpin`).
 */
export function resolveRound(options: RoundOptions): HandOfAnubisRound {
  const { baseBet } = options;
  const buy = options.buy ?? null;
  const root = options.rng ?? new SeededPRNG(options.seed);

  const base = resolveBaseSpin({
    baseBet,
    rng: root,
    forceBonus: options.buy,
    remainingWinCap: options.remainingWinCap,
  });

  const trigger = base.bonusTrigger;
  const bonusSkippedAtMaxWin = trigger !== null && base.cappedAtMaxWin;
  // Only forwarded when the caller set a round cap; otherwise sessionWinSoFar alone gives the
  // same session cap (remainingSessionCap(baseBet, base.totalWin)).
  const sessionRemainingWinCap =
    options.remainingWinCap === undefined
      ? undefined
      : roundCoins(effectiveWinCap(baseBet, options.remainingWinCap) - base.totalWin);

  let bonus: UnderworldSession | JudgmentSession | null = null;
  if (trigger !== null && !bonusSkippedAtMaxWin) {
    const sessionOptions = {
      baseBet,
      rng: root.fork('bonus'),
      sessionWinSoFar: base.totalWin,
      remainingWinCap: sessionRemainingWinCap,
    };
    bonus =
      trigger === 'underworld'
        ? resolveUnderworldSession(sessionOptions)
        : resolveJudgmentSession(sessionOptions);
  }

  // <= the round cap by construction: the session cap is what the base spin left.
  const totalWin = roundCoins(base.totalWin + (bonus?.totalWin ?? 0));
  const cappedAtMaxWin = base.cappedAtMaxWin || (bonus?.cappedAtMaxWin ?? false);

  return {
    game: 'hand-of-anubis',
    kind: 'round',
    seed: root.getSeed(),
    baseBet,
    buy,
    totalStake: base.totalStake,
    base,
    bonus,
    bonusSkippedAtMaxWin,
    totalWin,
    cappedAtMaxWin,
    winTier: classifyWinTier(totalWin, baseBet),
    metrics: roundMetrics(base, bonus),
  };
}
