/**
 * Wanted Dead or a Wild — public engine entry point.
 * Re-exports all resolvers, pure rules, cap helpers, math config and types, and exposes `resolveRound`.
 */
import { SeededPRNG } from '../../../core/rng/prng';
import { MATH_CONFIG, classifyWinTier } from '../config/mathConfig';
import { resolveBaseSpin } from './baseGame';
import {
  resolveDeadMansHandSession,
  resolveDuelAtDawnSession,
  resolveTrainRobberySession,
} from './bonuses';
import { effectiveWinCap, remainingSessionCap, roundCoins } from './cap';
import type { BonusSession, RoundOptions, WantedRound } from './types';

export { MATH_CONFIG, classifyWinTier } from '../config/mathConfig';
export {
  BONUS_SCATTERS,
  BONUS_TO_SCATTER,
  GRID_COLS,
  GRID_ROWS,
  PAYLINES,
  REGULAR_SYMBOLS,
  SCATTER_TO_BONUS,
  VS_MULTIPLIERS,
  WANTED_SYMBOLS,
  getLinePayoutMultiplier,
  isBonusScatter,
  isRegularSymbol,
} from '../config/symbols';
export type {
  BonusModeId,
  BonusScatterId,
  HighSymbolId,
  LowSymbolId,
  MidSymbolId,
  PayingSymbolId,
  RegularSymbolId,
  SpecialSymbolId,
  SymbolDefinition,
  SymbolId,
  TopSymbolId,
  VsMultiplier,
} from '../config/symbols';
export {
  applyWinCap,
  effectiveWinCap,
  remainingSessionCap,
  roundCap,
  roundCoins,
} from './cap';
export {
  buildGrid,
  cloneGrid,
  evaluatePaylines,
  evaluateSinglePayline,
} from './paylines';
export {
  determineExpandedVsReels,
  expandReelsAsWild,
  findVsLandings,
  resolveDuelReels,
} from './duelReels';
export {
  resolveDeadMansHandSession,
  resolveDuelAtDawnSession,
  resolveTrainRobberySession,
} from './bonuses';
export { findBonusScatterTrigger, resolveBaseSpin } from './baseGame';
export type {
  BaseSpinOptions,
  BaseSpinTimeline,
  BonusSession,
  CollectCell,
  CollectRespinStep,
  DeadMansHandSession,
  DeadMansHandShowdownSpin,
  DuelAtDawnSession,
  DuelAtDawnSpin,
  DuelReelResult,
  GameId,
  Grid,
  GridPosition,
  LineWin,
  RoundOptions,
  ScatterTriggerInfo,
  TrainRobberySession,
  TrainRobberySpin,
  WantedRound,
} from './types';

/**
 * Resolves a complete round (Base Game spin + triggered bonus if any, or Bonus Buy).
 * Enforces the global 12,500× Max Win cap across base spin + bonus session combined.
 */
export function resolveRound(opts: RoundOptions): WantedRound {
  const seed = opts.seed ?? new SeededPRNG().getSeed();
  const { baseBet } = opts;
  const buy = opts.buy ?? null;
  const cap = effectiveWinCap(baseBet);
  const cost =
    buy === null
      ? roundCoins(baseBet)
      : roundCoins(baseBet * MATH_CONFIG.buyCostMultiplier[buy]);

  const baseSpin = resolveBaseSpin({
    baseBet,
    seed: `${seed}:base`,
    buy,
    remainingWinCap: cap,
  });

  let bonus: BonusSession | null = null;
  const triggered = buy ?? baseSpin.scatterTrigger?.bonus ?? null;

  if (triggered !== null && !baseSpin.cappedAtMaxWin) {
    const remainingCap = remainingSessionCap(baseBet, baseSpin.totalWin);
    const bonusSeed = `${seed}:bonus`;
    if (triggered === 'train') {
      bonus = resolveTrainRobberySession({
        baseBet,
        seed: bonusSeed,
        remainingWinCap: remainingCap,
      });
    } else if (triggered === 'duel') {
      bonus = resolveDuelAtDawnSession({
        baseBet,
        seed: bonusSeed,
        remainingWinCap: remainingCap,
      });
    } else {
      bonus = resolveDeadMansHandSession({
        baseBet,
        seed: bonusSeed,
        remainingWinCap: remainingCap,
      });
    }
  }

  const rawCombined = roundCoins(baseSpin.totalWin + (bonus?.totalWin ?? 0));
  const cappedAtMaxWin =
    baseSpin.cappedAtMaxWin || (bonus?.cappedAtMaxWin ?? false) || rawCombined >= cap;
  const totalWin = cappedAtMaxWin ? cap : rawCombined;

  return {
    game: 'wanted-dead-or-a-wild',
    seed,
    baseBet,
    buy,
    cost,
    baseSpin,
    bonus,
    totalWin,
    winTier: classifyWinTier(totalWin, baseBet),
    cappedAtMaxWin,
  };
}
