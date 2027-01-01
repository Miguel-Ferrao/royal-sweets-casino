import { SeededPRNG } from '../../../core/rng/prng';
import { MATH_CONFIG, classifyWinTier } from '../config/mathConfig';
import {
  BONUS_SCATTERS,
  BONUS_TO_SCATTER,
  GRID_COLS,
  GRID_ROWS,
  SCATTER_TO_BONUS,
  type BonusModeId,
  type BonusScatterId,
} from '../config/symbols';
import { applyWinCap, effectiveWinCap } from './cap';
import { resolveDuelReels } from './duelReels';
import { buildGrid, evaluatePaylines } from './paylines';
import type {
  BaseSpinOptions,
  BaseSpinTimeline,
  Grid,
  GridPosition,
  ScatterTriggerInfo,
} from './types';

/**
 * Scans `grid` for bonus scatters. Returns the triggering bonus if any scatter
 * type appears 3+ times (at most 1 bonus can trigger on a 5-reel grid when at
 * most 1 scatter lands per reel).
 */
export function findBonusScatterTrigger(grid: Grid): ScatterTriggerInfo | null {
  for (const scatter of BONUS_SCATTERS) {
    const positions: GridPosition[] = [];
    for (let c = 0; c < GRID_COLS; c++) {
      for (let r = 0; r < GRID_ROWS; r++) {
        if (grid[c][r] === scatter) {
          positions.push({ col: c, row: r });
        }
      }
    }
    if (positions.length >= MATH_CONFIG.scattersToTriggerBonus) {
      return {
        scatter,
        bonus: SCATTER_TO_BONUS[scatter],
        count: positions.length,
        positions,
      };
    }
  }
  return null;
}

/**
 * Resolves a single Base Game spin (or the triggering spin of a Bonus Buy).
 * - 5×5 grid, 15 fixed paylines.
 * - Optional VS DuelReels™ (max 1 per reel; never overlaps bonus scatters).
 * - Natural bonus triggers via 3+ matching scatters (mutually exclusive).
 * - Respects the 12,500× Max Win cap.
 */
export function resolveBaseSpin(opts: BaseSpinOptions): BaseSpinTimeline {
  const seed = opts.seed ?? new SeededPRNG().getSeed();
  const rng = new SeededPRNG(seed);
  const { baseBet } = opts;
  const buy = opts.buy ?? null;
  const cap = effectiveWinCap(baseBet, opts.remainingWinCap);

  const initialGrid = buildGrid(() => rng.pickWeighted(MATH_CONFIG.baseSymbolWeights));

  // Decide bonus trigger (forced via Bonus Buy, or natural roll in Base Game).
  let triggeredBonus: BonusModeId | null = buy;
  if (triggeredBonus === null) {
    const roll = rng.next();
    const pTrain = MATH_CONFIG.baseBonusTriggerChance.train;
    const pDuel = MATH_CONFIG.baseBonusTriggerChance.duel;
    const pDead = MATH_CONFIG.baseBonusTriggerChance.dead;
    if (roll < pTrain) {
      triggeredBonus = 'train';
    } else if (roll < pTrain + pDuel) {
      triggeredBonus = 'duel';
    } else if (roll < pTrain + pDuel + pDead) {
      triggeredBonus = 'dead';
    }
  }

  const occupiedSpecialReels = new Set<number>();

  // Place bonus scatters (max 1 scatter per reel -> mutually exclusive trigger guarantee).
  if (triggeredBonus !== null) {
    const scatter: BonusScatterId = BONUS_TO_SCATTER[triggeredBonus];
    const scatterCount = rng.pickWeighted(MATH_CONFIG.triggerScatterCountWeights);
    const chosenReels = rng.shuffle([0, 1, 2, 3, 4]).slice(0, scatterCount);
    for (const reel of chosenReels) {
      const row = rng.nextInt(0, GRID_ROWS - 1);
      initialGrid[reel][row] = scatter;
      occupiedSpecialReels.add(reel);
    }
  } else {
    // Non-triggering base spin: occasional 1–2 near-miss scatters (never triggers).
    const nearMissCount = rng.pickWeighted(MATH_CONFIG.baseNonTriggerScatterCountWeights);
    if (nearMissCount > 0) {
      const scatter = BONUS_SCATTERS[rng.nextInt(0, BONUS_SCATTERS.length - 1)];
      const chosenReels = rng.shuffle([0, 1, 2, 3, 4]).slice(0, nearMissCount);
      for (const reel of chosenReels) {
        const row = rng.nextInt(0, GRID_ROWS - 1);
        initialGrid[reel][row] = scatter;
        occupiedSpecialReels.add(reel);
      }
    }
  }

  // Place Base Game VS symbols on non-bought spins (max 1 per reel, avoiding scatter cells).
  if (buy === null) {
    const vsCount = rng.pickWeighted(MATH_CONFIG.baseVsCountWeights);
    if (vsCount > 0) {
      const availableReels = [0, 1, 2, 3, 4].filter((r) => !occupiedSpecialReels.has(r));
      const actualCount = Math.min(vsCount, availableReels.length);
      const chosenReels = rng.shuffle(availableReels).slice(0, actualCount);
      for (const reel of chosenReels) {
        const row = rng.nextInt(0, GRID_ROWS - 1);
        initialGrid[reel][row] = 'vs';
      }
    }
  }

  const { resolvedGrid, duelReels, expandedMultipliers } = resolveDuelReels(
    initialGrid,
    rng,
    MATH_CONFIG.baseVsMultiplierWeights,
  );

  // Bought bonus trigger spins display the triggering scatters with zero base payout
  // (all EV of the bonus buy lives cleanly inside the purchased bonus session).
  const evalResult =
    buy === null
      ? evaluatePaylines(resolvedGrid, baseBet, expandedMultipliers)
      : { lineWins: [], rawTotalWin: 0 };

  const { totalWin, cappedAtMaxWin } = applyWinCap(evalResult.rawTotalWin, cap);
  const scatterTrigger = findBonusScatterTrigger(initialGrid);

  return {
    seed,
    baseBet,
    buy,
    initialGrid,
    resolvedGrid,
    duelReels,
    lineWins: evalResult.lineWins,
    rawTotalWin: evalResult.rawTotalWin,
    totalWin,
    winTier: classifyWinTier(totalWin, baseBet),
    cappedAtMaxWin,
    scatterTrigger,
  };
}
