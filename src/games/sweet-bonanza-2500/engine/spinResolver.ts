import { SeededPRNG } from '../../../core/rng/prng';
import type { WinTier } from '../../../core/types/game';
import {
  GRID_COLS,
  GRID_ROWS,
  MATH_CONFIG,
  classifyWinTier,
} from '../config/mathConfig';
import {
  getScatterPayoutMultiplier,
  type RegularSymbolId,
  type SymbolId,
} from '../config/symbols';
import {
  sweetBonanzaEngine,
  type GridCell,
  type GridPosition,
  type SpinMode,
  type SpinOptions,
  type WinningCluster,
} from './SweetBonanzaEngine';
import { roundCoinAmount } from '../../../core/roundCoins.ts';

export interface RemovedCellInfo {
  uid: number;
  col: number;
  row: number;
  symbolId: SymbolId;
}

export interface CellFallMove {
  uid: number;
  col: number;
  fromRow: number;
  toRow: number;
  symbolId: SymbolId;
  multiplier?: number;
}

export interface CellSpawnMove {
  uid: number;
  col: number;
  toRow: number;
  /** Negative virtual row index above the grid so gravity spacing is smooth */
  spawnRow: number;
  symbolId: SymbolId;
  multiplier?: number;
}

export interface CascadeStep {
  cascadeIndex: number;
  clusters: WinningCluster[];
  stepWin: number;
  removed: RemovedCellInfo[];
  falls: CellFallMove[];
  spawns: CellSpawnMove[];
  gridAfter: GridCell[][];
}

export interface ScatterResult {
  count: number;
  positions: GridPosition[];
  payout: number;
  triggeredFreeSpins: boolean;
  retriggeredFreeSpins: boolean;
  awardedSpins: number;
}

export interface MultiplierBombInfo {
  uid: number;
  col: number;
  row: number;
  value: number;
}

/**
 * Complete deterministic step-by-step timeline of a spin.
 * The PixiJS renderer plays through each stage cleanly without running any RNG.
 */
export interface SpinTimeline {
  seed: string;
  baseBet: number;
  totalStake: number;
  mode: SpinMode;
  anteBet: boolean;
  initialGrid: GridCell[][];
  anticipationFromCol: number | null;
  cascades: CascadeStep[];
  scatterResult: ScatterResult;
  bombs: MultiplierBombInfo[];
  tumbleWin: number;
  totalMultiplier: number;
  totalWin: number;
  cappedAtMaxWin: boolean;
  winTier: WinTier;
  finalGrid: GridCell[][];
}

export interface ResolveSpinOptions extends SpinOptions {
  /**
   * Remaining win cap of the Free Spins session, in coins. Applied only to the final
   * payout, never to generation. Omitted (or NaN): only the per-round cap applies, as before.
   */
  remainingWinCap?: number;
}

function roundCoins(n: number): number {
  return roundCoinAmount(n);
}

/**
 * Remaining cap of a Free Spins session: `maxWinMultiplier` × base bet minus what the
 * session has already won, in coins, never negative.
 */
export function remainingSessionCap(baseBet: number, accumulatedWin: number): number {
  const sessionCap = roundCoins(baseBet * MATH_CONFIG.maxWinMultiplier);
  return roundCoins(Math.max(0, sessionCap - accumulatedWin));
}

/**
 * Resolves an entire Sweet Bonanza 2500 spin synchronously into a full playback timeline:
 * Initial drop -> N cascades (remove + gravity fall + top refill) -> Bomb detonation -> Final totals.
 */
export function resolveSpin(options: ResolveSpinOptions): SpinTimeline {
  const prng = new SeededPRNG(options.seed);
  const { baseBet, mode, anteBet = false } = options;

  const totalStake =
    mode !== 'base'
      ? 0
      : anteBet
        ? roundCoins(baseBet * MATH_CONFIG.anteBetMultiplier)
        : roundCoins(baseBet);

  const initialGrid = sweetBonanzaEngine.generateInitialGrid(prng, options);
  const anticipationFromCol = sweetBonanzaEngine.computeAnticipationColumn(initialGrid, mode);

  let currentGrid = sweetBonanzaEngine.cloneGrid(initialGrid);
  const cascades: CascadeStep[] = [];
  let tumbleWin = 0;

  // Resolve cascading tumbles until no 8+ matches remain (safety cap: 30 cascades)
  for (let cascadeIndex = 0; cascadeIndex < 30; cascadeIndex++) {
    const clusters = sweetBonanzaEngine.findWinningClusters(currentGrid, baseBet);
    if (clusters.length === 0) break;

    const stepWin = roundCoins(clusters.reduce((acc, c) => acc + c.payout, 0));
    tumbleWin = roundCoins(tumbleWin + stepWin);

    // Mark winning cells for removal
    const removeKeySet = new Set<string>();
    const removed: RemovedCellInfo[] = [];

    for (const cluster of clusters) {
      for (const pos of cluster.positions) {
        const key = `${pos.col}:${pos.row}`;
        if (!removeKeySet.has(key)) {
          removeKeySet.add(key);
          const cell = currentGrid[pos.col][pos.row];
          removed.push({
            uid: cell.uid,
            col: pos.col,
            row: pos.row,
            symbolId: cell.symbolId,
          });
        }
      }
    }

    // Track bombs currently on the board so we respect maxBombsPerSpin
    let activeBombs = sweetBonanzaEngine.findBombs(currentGrid).length;

    const falls: CellFallMove[] = [];
    const spawns: CellSpawnMove[] = [];
    const nextGrid: GridCell[][] = [];

    for (let col = 0; col < GRID_COLS; col++) {
      const survivors: Array<{ cell: GridCell; fromRow: number }> = [];
      for (let row = 0; row < GRID_ROWS; row++) {
        if (!removeKeySet.has(`${col}:${row}`)) {
          survivors.push({ cell: currentGrid[col][row], fromRow: row });
        }
      }

      const emptySlots = GRID_ROWS - survivors.length;
      const nextCol: GridCell[] = new Array(GRID_ROWS);

      // Survivors pack to the bottom (highest row indices)
      for (let i = 0; i < survivors.length; i++) {
        const toRow = emptySlots + i;
        const { cell, fromRow } = survivors[i];
        nextCol[toRow] = cell;
        if (fromRow !== toRow) {
          falls.push({
            uid: cell.uid,
            col,
            fromRow,
            toRow,
            symbolId: cell.symbolId,
            multiplier: cell.multiplier,
          });
        }
      }

      // Generate new symbols dropping from above into rows [0 .. emptySlots - 1]
      let prevRegular: RegularSymbolId | null = null;
      for (let toRow = emptySlots - 1; toRow >= 0; toRow--) {
        // Also allow a rare scatter drop if column doesn't already have one
        const colHasScatter = survivors.some((s) => s.cell.symbolId === 'scatter');
        const canDropScatter = !colHasScatter && prng.nextBool(0.012);
        let newCell: GridCell;
        if (canDropScatter) {
          newCell = { uid: sweetBonanzaEngine.createUid(), symbolId: 'scatter' };
          prevRegular = null;
        } else {
          newCell = sweetBonanzaEngine.generateCell(
            prng,
            options,
            true,
            activeBombs,
            prevRegular
          );
          if (newCell.symbolId === 'multiplier_bomb') {
            activeBombs++;
            prevRegular = null;
          } else if (newCell.symbolId !== 'scatter') {
            prevRegular = newCell.symbolId;
          }
        }
        nextCol[toRow] = newCell;
        spawns.push({
          uid: newCell.uid,
          col,
          toRow,
          spawnRow: toRow - emptySlots,
          symbolId: newCell.symbolId,
          multiplier: newCell.multiplier,
        });
      }

      nextGrid.push(nextCol);
    }

    currentGrid = nextGrid;
    cascades.push({
      cascadeIndex,
      clusters,
      stepWin,
      removed,
      falls,
      spawns,
      gridAfter: sweetBonanzaEngine.cloneGrid(currentGrid),
    });
  }

  // Evaluate Scatters on the settled final grid
  const scatterPositions: GridPosition[] = sweetBonanzaEngine.findScatters(currentGrid);
  const scatterCount = scatterPositions.length;
  const scatterPayout = roundCoins(baseBet * getScatterPayoutMultiplier(scatterCount));

  const triggeredFreeSpins =
    mode === 'base' && scatterCount >= MATH_CONFIG.scattersToTrigger;
  const retriggeredFreeSpins =
    mode !== 'base' && scatterCount >= MATH_CONFIG.scattersToRetrigger;
  const awardedSpins = triggeredFreeSpins
    ? MATH_CONFIG.initialFreeSpins
    : retriggeredFreeSpins
      ? MATH_CONFIG.retriggerFreeSpins
      : 0;

  // Evaluate sticky Multiplier Bombs at the end of cascades
  const bombs = sweetBonanzaEngine.findBombs(currentGrid);
  const sumBombs = bombs.reduce((sum, b) => sum + b.value, 0);
  const totalMultiplier = tumbleWin > 0 && sumBombs > 0 ? sumBombs : 1;

  const rawTotalWin = roundCoins(tumbleWin * totalMultiplier + scatterPayout);
  const maxWinCap = roundCoins(baseBet * MATH_CONFIG.maxWinMultiplier);
  // Session cap is applied after the last PRNG draw, so generation never depends on it.
  // NaN is treated as "not provided" (it would otherwise disable the cap); negatives and
  // -Infinity clamp to 0; values above the round cap (incl. +Infinity) clamp to maxWinCap.
  // A cap of 0 reports cappedAtMaxWin = true even for a zero-win round (requirements 4.4, 6.4).
  const { remainingWinCap } = options;
  const effectiveCap =
    remainingWinCap === undefined || Number.isNaN(remainingWinCap)
      ? maxWinCap
      : roundCoins(Math.min(maxWinCap, Math.max(0, remainingWinCap)));
  const cappedAtMaxWin = rawTotalWin >= effectiveCap;
  const totalWin = cappedAtMaxWin ? effectiveCap : rawTotalWin;

  return {
    seed: prng.getSeed(),
    baseBet,
    totalStake,
    mode,
    anteBet,
    initialGrid,
    anticipationFromCol,
    cascades,
    scatterResult: {
      count: scatterCount,
      positions: scatterPositions,
      payout: scatterPayout,
      triggeredFreeSpins,
      retriggeredFreeSpins,
      awardedSpins,
    },
    bombs,
    tumbleWin,
    totalMultiplier,
    totalWin,
    cappedAtMaxWin,
    winTier: classifyWinTier(totalWin, baseBet),
    finalGrid: currentGrid,
  };
}
