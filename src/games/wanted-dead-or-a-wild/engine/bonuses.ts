import { SeededPRNG } from '../../../core/rng/prng';
import { MATH_CONFIG, classifyWinTier } from '../config/mathConfig';
import { GRID_COLS, GRID_ROWS } from '../config/symbols';
import { applyWinCap, effectiveWinCap, roundCoins } from './cap';
import { resolveDuelReels } from './duelReels';
import { buildGrid, cloneGrid, evaluatePaylines } from './paylines';
import type {
  CollectCell,
  CollectRespinStep,
  DeadMansHandSession,
  DeadMansHandShowdownSpin,
  DuelAtDawnSession,
  DuelAtDawnSpin,
  GridPosition,
  TrainRobberySession,
  TrainRobberySpin,
} from './types';

export interface BonusSessionOptions {
  readonly baseBet: number;
  readonly seed?: string;
  /** Remaining round win cap in coins (defaults to 12,500× baseBet). */
  readonly remainingWinCap?: number;
}

function posKey(col: number, row: number): string {
  return `${col},${row}`;
}

/**
 * Bonus 1: The Great Train Robbery (80× Buy Bonus).
 * - 10 Free Spins, NO VS symbols, NO retriggers.
 * - Every Wild that lands locks in place (Sticky Wild) for all remaining spins.
 * - Terminates immediately if the 12,500× round cap is reached.
 */
export function resolveTrainRobberySession(
  opts: BonusSessionOptions,
): TrainRobberySession {
  const seed = opts.seed ?? new SeededPRNG().getSeed();
  const { baseBet } = opts;
  const cap = effectiveWinCap(baseBet, opts.remainingWinCap);
  const totalSpins = MATH_CONFIG.trainFreeSpins;

  const stickyMap = new Map<string, GridPosition>();
  const spins: TrainRobberySpin[] = [];
  let cumulativeWin = 0;
  let cappedAtMaxWin = cap <= 0;

  for (let i = 0; i < totalSpins; i++) {
    if (cappedAtMaxWin) break;

    const spinSeed = `${seed}:train:${i}`;
    const rng = new SeededPRNG(spinSeed);

    const rawGrid = buildGrid(() => rng.pickWeighted(MATH_CONFIG.trainSymbolWeights));
    const resolvedGrid = cloneGrid(rawGrid);
    const newStickyWilds: GridPosition[] = [];

    // Apply existing sticky wilds and lock any newly landed wilds.
    for (let c = 0; c < GRID_COLS; c++) {
      for (let r = 0; r < GRID_ROWS; r++) {
        const key = posKey(c, r);
        if (stickyMap.has(key)) {
          resolvedGrid[c][r] = 'wild';
        } else if (rawGrid[c][r] === 'wild') {
          const pos: GridPosition = { col: c, row: r };
          stickyMap.set(key, pos);
          newStickyWilds.push(pos);
        }
      }
    }

    const { lineWins, rawTotalWin } = evaluatePaylines(resolvedGrid, baseBet);
    const remainingCap = roundCoins(Math.max(0, cap - cumulativeWin));
    const { totalWin: spinWin, cappedAtMaxWin: hitCap } = applyWinCap(
      rawTotalWin,
      remainingCap,
    );

    cumulativeWin = roundCoins(cumulativeWin + spinWin);
    if (hitCap || cumulativeWin >= cap) {
      cumulativeWin = cap;
      cappedAtMaxWin = true;
    }

    spins.push({
      spinIndex: i,
      seed: spinSeed,
      rawGrid,
      resolvedGrid,
      stickyWilds: Array.from(stickyMap.values()),
      newStickyWilds,
      lineWins,
      rawSpinWin: rawTotalWin,
      spinWin,
      cumulativeWin,
      winTier: classifyWinTier(spinWin, baseBet),
      cappedAtMaxWin,
    });
  }

  return {
    kind: 'train',
    seed,
    baseBet,
    initialSpins: totalSpins,
    spins,
    finalStickyWilds: Array.from(stickyMap.values()),
    totalWin: cumulativeWin,
    winTier: classifyWinTier(cumulativeWin, baseBet),
    cappedAtMaxWin,
  };
}

/**
 * Bonus 2: Duel at Dawn (200× Buy Bonus).
 * - 10 Free Spins, NO retriggers.
 * - Heavily boosted VS DuelReels™ frequency (0..5 distinct reels per spin).
 * - Terminates immediately if the 12,500× round cap is reached.
 */
export function resolveDuelAtDawnSession(
  opts: BonusSessionOptions,
): DuelAtDawnSession {
  const seed = opts.seed ?? new SeededPRNG().getSeed();
  const { baseBet } = opts;
  const cap = effectiveWinCap(baseBet, opts.remainingWinCap);
  const totalSpins = MATH_CONFIG.duelFreeSpins;

  const spins: DuelAtDawnSpin[] = [];
  let cumulativeWin = 0;
  let cappedAtMaxWin = cap <= 0;

  for (let i = 0; i < totalSpins; i++) {
    if (cappedAtMaxWin) break;

    const spinSeed = `${seed}:duel:${i}`;
    const rng = new SeededPRNG(spinSeed);

    const initialGrid = buildGrid(() => rng.pickWeighted(MATH_CONFIG.duelSymbolWeights));

    // Place 0..5 VS symbols on distinct reels (max 1 VS per reel).
    const vsCount = rng.pickWeighted(MATH_CONFIG.duelVsCountWeights);
    if (vsCount > 0) {
      const reels = rng.shuffle([0, 1, 2, 3, 4]).slice(0, vsCount);
      for (const reel of reels) {
        const row = rng.nextInt(0, GRID_ROWS - 1);
        initialGrid[reel][row] = 'vs';
      }
    }

    const { resolvedGrid, duelReels, expandedMultipliers } = resolveDuelReels(
      initialGrid,
      rng,
      MATH_CONFIG.duelVsMultiplierWeights,
    );

    const { lineWins, rawTotalWin } = evaluatePaylines(
      resolvedGrid,
      baseBet,
      expandedMultipliers,
    );
    const remainingCap = roundCoins(Math.max(0, cap - cumulativeWin));
    const { totalWin: spinWin, cappedAtMaxWin: hitCap } = applyWinCap(
      rawTotalWin,
      remainingCap,
    );

    cumulativeWin = roundCoins(cumulativeWin + spinWin);
    if (hitCap || cumulativeWin >= cap) {
      cumulativeWin = cap;
      cappedAtMaxWin = true;
    }

    spins.push({
      spinIndex: i,
      seed: spinSeed,
      initialGrid,
      resolvedGrid,
      duelReels,
      lineWins,
      rawSpinWin: rawTotalWin,
      spinWin,
      cumulativeWin,
      winTier: classifyWinTier(spinWin, baseBet),
      cappedAtMaxWin,
    });
  }

  return {
    kind: 'duel',
    seed,
    baseBet,
    initialSpins: totalSpins,
    spins,
    totalWin: cumulativeWin,
    winTier: classifyWinTier(cumulativeWin, baseBet),
    cappedAtMaxWin,
  };
}

/**
 * Bonus 3: Dead Man's Hand (400× Buy Bonus).
 * - Phase 1 (Collect): 3 respins, collects Wilds (cap 20) & Multipliers (cap 31×).
 *   Any landed wild or multiplier resets respins back to 3. Ends after 3 consecutive
 *   dead respins or when both counters reach their maximums. No cash payouts in Phase 1.
 * - Phase 2 (Showdown): 3 regular paying spins. On each spin, all collected Wilds are
 *   placed in distinct random positions on the 5×5 grid, 15 paylines are evaluated, and
 *   total spin payout is multiplied by max(1, collectedMultiplier), capped at 12,500×.
 */
export function resolveDeadMansHandSession(
  opts: BonusSessionOptions,
): DeadMansHandSession {
  const seed = opts.seed ?? new SeededPRNG().getSeed();
  const { baseBet } = opts;
  const cap = effectiveWinCap(baseBet, opts.remainingWinCap);

  const maxWilds = MATH_CONFIG.deadCollectMaxWilds;
  const maxMult = MATH_CONFIG.deadCollectMaxMultiplier;
  const resetRespins = MATH_CONFIG.deadCollectInitialRespins;

  let respinsLeft: number = resetRespins;
  let collectedWilds = 0;
  let collectedMultiplier = 0;
  const collectSteps: CollectRespinStep[] = [];
  let collectEndReason: DeadMansHandSession['collectEndReason'] = 'no_respins';

  // Phase 1: Collect
  let stepIndex = 0;
  while (respinsLeft > 0) {
    if (collectedWilds >= maxWilds && collectedMultiplier >= maxMult) {
      collectEndReason = 'caps_reached';
      break;
    }
    if (stepIndex >= MATH_CONFIG.deadCollectMaxRespinsSafety) {
      collectEndReason = 'safety_limit';
      break;
    }

    const stepSeed = `${seed}:dead:collect:${stepIndex}`;
    const rng = new SeededPRNG(stepSeed);

    const grid: CollectCell[][] = [];
    const wildPositions: GridPosition[] = [];
    const multiplierPositions: (GridPosition & { readonly value: number })[] = [];
    let wildsLanded = 0;
    let multiplierAdded = 0;

    for (let c = 0; c < GRID_COLS; c++) {
      const col: CollectCell[] = [];
      for (let r = 0; r < GRID_ROWS; r++) {
        const canWild = collectedWilds < maxWilds;
        const canMult = collectedMultiplier < maxMult;
        const roll = rng.next();
        const pWild = canWild ? MATH_CONFIG.deadCollectCellWildChance : 0;
        const pMult = canMult ? MATH_CONFIG.deadCollectCellMultChance : 0;

        if (roll < pWild) {
          col.push({ kind: 'wild' });
          wildPositions.push({ col: c, row: r });
          wildsLanded++;
          collectedWilds = Math.min(maxWilds, collectedWilds + 1);
        } else if (roll < pWild + pMult) {
          const rawVal = rng.pickWeighted(MATH_CONFIG.deadCollectMultiplierWeights);
          const effectiveAdded = Math.min(maxMult - collectedMultiplier, rawVal);
          col.push({ kind: 'multiplier', value: rawVal });
          multiplierPositions.push({ col: c, row: r, value: rawVal });
          multiplierAdded += effectiveAdded;
          collectedMultiplier = Math.min(maxMult, collectedMultiplier + rawVal);
        } else {
          col.push({ kind: 'dead' });
        }
      }
      grid.push(col);
    }

    const resetTriggered = wildsLanded > 0 || multiplierAdded > 0;
    if (collectedWilds >= maxWilds && collectedMultiplier >= maxMult) {
      respinsLeft = 0;
      collectEndReason = 'caps_reached';
    } else if (resetTriggered) {
      respinsLeft = resetRespins;
    } else {
      respinsLeft -= 1;
      if (respinsLeft <= 0) {
        collectEndReason = 'no_respins';
      }
    }

    collectSteps.push({
      respinIndex: stepIndex,
      seed: stepSeed,
      grid,
      wildsLanded,
      wildPositions,
      multiplierAdded,
      multiplierPositions,
      collectedWildsAfter: collectedWilds,
      collectedMultiplierAfter: collectedMultiplier,
      respinsRemainingAfter: respinsLeft,
      resetTriggered,
    });

    stepIndex++;
  }

  // Phase 2: Showdown (3 spins)
  const effectiveMultiplier = Math.max(1, Math.min(maxMult, collectedMultiplier));
  const showdownSpins: DeadMansHandShowdownSpin[] = [];
  let cumulativeWin = 0;
  let cappedAtMaxWin = cap <= 0;

  const allCellIndices: number[] = [];
  for (let idx = 0; idx < GRID_COLS * GRID_ROWS; idx++) {
    allCellIndices.push(idx);
  }

  for (let i = 0; i < MATH_CONFIG.deadShowdownSpins; i++) {
    if (cappedAtMaxWin) break;

    const spinSeed = `${seed}:dead:showdown:${i}`;
    const rng = new SeededPRNG(spinSeed);

    const baseGrid = buildGrid(() =>
      rng.pickWeighted(MATH_CONFIG.deadShowdownSymbolWeights),
    );
    const resolvedGrid = cloneGrid(baseGrid);

    const chosen = rng.shuffle(allCellIndices).slice(0, collectedWilds);
    const placedWilds: GridPosition[] = [];
    for (const idx of chosen) {
      const col = Math.floor(idx / GRID_ROWS);
      const row = idx % GRID_ROWS;
      resolvedGrid[col][row] = 'wild';
      placedWilds.push({ col, row });
    }

    const { lineWins, rawTotalWin: baseLinesWin } = evaluatePaylines(
      resolvedGrid,
      baseBet,
    );
    const rawSpinWin = roundCoins(baseLinesWin * effectiveMultiplier);
    const remainingCap = roundCoins(Math.max(0, cap - cumulativeWin));
    const { totalWin: spinWin, cappedAtMaxWin: hitCap } = applyWinCap(
      rawSpinWin,
      remainingCap,
    );

    cumulativeWin = roundCoins(cumulativeWin + spinWin);
    if (hitCap || cumulativeWin >= cap) {
      cumulativeWin = cap;
      cappedAtMaxWin = true;
    }

    showdownSpins.push({
      spinIndex: i,
      seed: spinSeed,
      baseGrid,
      resolvedGrid,
      placedWilds,
      lineWins,
      baseLinesWin,
      showdownMultiplier: effectiveMultiplier,
      rawSpinWin,
      spinWin,
      cumulativeWin,
      winTier: classifyWinTier(spinWin, baseBet),
      cappedAtMaxWin,
    });
  }

  return {
    kind: 'dead',
    seed,
    baseBet,
    collectSteps,
    collectedWilds,
    collectedMultiplier,
    effectiveMultiplier,
    collectEndReason,
    showdownSpins,
    totalWin: cumulativeWin,
    winTier: classifyWinTier(cumulativeWin, baseBet),
    cappedAtMaxWin,
  };
}
