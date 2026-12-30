import { SeededPRNG, type WeightedItem } from '../../../core/rng/prng';
import {
  GRID_COLS,
  GRID_ROWS,
  MATH_CONFIG,
  MIN_CLUSTER_COUNT,
  STANDARD_BOMB_WEIGHTS,
  SUPER_BOMB_WEIGHTS,
} from '../config/mathConfig';
import {
  REGULAR_SYMBOL_IDS,
  SYMBOLS,
  getRegularSymbolPayoutMultiplier,
  type RegularSymbolId,
  type SymbolId,
} from '../config/symbols';
import { roundCoinAmount } from '../../../core/roundCoins.ts';

export type SpinMode = 'base' | 'free_spin' | 'super_free_spin';

export interface GridPosition {
  col: number;
  row: number;
}

export interface GridCell {
  uid: number;
  symbolId: SymbolId;
  /** Present when symbolId === 'multiplier_bomb' */
  multiplier?: number;
}

export interface WinningCluster {
  symbolId: RegularSymbolId;
  count: number;
  positions: GridPosition[];
  payoutMultiplier: number;
  payout: number;
}

export interface SpinOptions {
  baseBet: number;
  mode: SpinMode;
  anteBet?: boolean;
  /** Guarantees at least 4 Scatters on the initial grid (used for Buy Bonus) */
  forceScatters?: number;
  /** Optional deterministic seed for reproducible spins */
  seed?: string | number;
}

function roundCoins(n: number): number {
  return roundCoinAmount(n);
}

/**
 * Pure, UI-independent Sweet Bonanza 2500 game engine.
 * Handles symbol generation, pay-anywhere win detection, tumbling gravity,
 * sticky multiplier bombs, and Scatter anticipation detection.
 */
export class SweetBonanzaEngine {
  private nextUid = 1;

  public cloneGrid(grid: GridCell[][]): GridCell[][] {
    return grid.map((column) => column.map((cell) => ({ ...cell })));
  }

  public createUid(): number {
    return this.nextUid++;
  }

  private getRegularWeights(mode: SpinMode): WeightedItem<RegularSymbolId>[] {
    const isFs = mode !== 'base';
    return REGULAR_SYMBOL_IDS.map((id) => ({
      value: id,
      weight: isFs ? SYMBOLS[id].freeSpinWeight : SYMBOLS[id].weight,
    }));
  }

  public rollBombValue(prng: SeededPRNG, mode: SpinMode): number {
    const table = mode === 'super_free_spin' ? SUPER_BOMB_WEIGHTS : STANDARD_BOMB_WEIGHTS;
    return prng.pickWeighted(table);
  }

  public generateCell(
    prng: SeededPRNG,
    options: SpinOptions,
    allowBomb: boolean,
    currentBombCount: number,
    prevRegularSymbol?: RegularSymbolId | null
  ): GridCell {
    const { mode, anteBet, forceScatters = 0 } = options;
    if (allowBomb && mode !== 'base' && currentBombCount < MATH_CONFIG.maxBombsPerSpin) {
      const bombChance =
        mode === 'super_free_spin'
          ? MATH_CONFIG.bombCellChanceSuperFreeSpin
          : MATH_CONFIG.bombCellChanceFreeSpin;
      if (prng.nextBool(bombChance)) {
        return {
          uid: this.createUid(),
          symbolId: 'multiplier_bomb',
          multiplier: this.rollBombValue(prng, mode),
        };
      }
    }

    if (prevRegularSymbol) {
      const isHigh = SYMBOLS[prevRegularSymbol].tier === 'high';
      const stackChance = mode === 'super_free_spin'
        ? (isHigh ? MATH_CONFIG.reelStackHighSuper : MATH_CONFIG.reelStackLowSuper)
        : mode === 'base'
          ? (isHigh ? MATH_CONFIG.reelStackHighBase : MATH_CONFIG.reelStackLowBase)
          : (isHigh ? MATH_CONFIG.reelStackHighFreeSpin : MATH_CONFIG.reelStackLowFreeSpin);
      const normalBaseBonus =
        mode === 'base' && forceScatters <= 0
          ? (anteBet ? MATH_CONFIG.reelStackBonusAnte : MATH_CONFIG.reelStackBonusNormalBase)
          : 0;
      if (prng.nextBool(stackChance + normalBaseBonus)) {
        return {
          uid: this.createUid(),
          symbolId: prevRegularSymbol,
        };
      }
    }

    const regularWeights = this.getRegularWeights(mode);
    const symbolId = prng.pickWeighted(regularWeights);
    return {
      uid: this.createUid(),
      symbolId,
    };
  }

  /**
   * Generates a complete 6x5 initial grid (column-major: grid[col][row]).
   * Enforces at most 1 Scatter per column (matching authentic Sweet Bonanza reels).
   */
  public generateInitialGrid(prng: SeededPRNG, options: SpinOptions): GridCell[][] {
    const { mode, anteBet = false, forceScatters = 0 } = options;
    const scatterColChance =
      mode !== 'base'
        ? MATH_CONFIG.scatterColumnChanceFreeSpin
        : anteBet
          ? MATH_CONFIG.scatterColumnChanceAnte
          : MATH_CONFIG.scatterColumnChanceBase;

    // Decide which columns get a scatter
    const scatterColumns = new Set<number>();
    if (forceScatters > 0) {
      const count = Math.min(GRID_COLS, Math.max(forceScatters, 4));
      // Small chance for 5 or 6 scatters even on bonus buy
      const bonusExtra = prng.nextBool(0.08) ? 1 : prng.nextBool(0.01) ? 2 : 0;
      const finalCount = Math.min(GRID_COLS, count + bonusExtra);
      const cols = prng.shuffle([0, 1, 2, 3, 4, 5]).slice(0, finalCount);
      cols.forEach((c) => scatterColumns.add(c));
    } else {
      for (let col = 0; col < GRID_COLS; col++) {
        if (prng.nextBool(scatterColChance)) {
          scatterColumns.add(col);
        }
      }
    }

    let bombCount = 0;
    const grid: GridCell[][] = [];

    for (let col = 0; col < GRID_COLS; col++) {
      const column: GridCell[] = [];
      const scatterRow = scatterColumns.has(col) ? prng.nextInt(0, GRID_ROWS - 1) : -1;
      let prevRegular: RegularSymbolId | null = null;

      for (let row = 0; row < GRID_ROWS; row++) {
        if (row === scatterRow) {
          column.push({
            uid: this.createUid(),
            symbolId: 'scatter',
          });
          prevRegular = null;
        } else {
          const cell = this.generateCell(prng, options, true, bombCount, prevRegular);
          if (cell.symbolId === 'multiplier_bomb') {
            bombCount++;
            prevRegular = null;
          } else if (cell.symbolId !== 'scatter') {
            prevRegular = cell.symbolId;
          }
          column.push(cell);
        }
      }
      grid.push(column);
    }

    return grid;
  }

  /**
   * Generates a decorative starting grid (no instant winning clusters) for first load.
   */
  public generateIdleGrid(seed = 'sweet-bonanza-2500-welcome'): GridCell[][] {
    const prng = new SeededPRNG(seed);
    const grid: GridCell[][] = [];
    const regularWeights = this.getRegularWeights('base');
    for (let col = 0; col < GRID_COLS; col++) {
      const column: GridCell[] = [];
      for (let row = 0; row < GRID_ROWS; row++) {
        if ((col === 1 && row === 2) || (col === 4 && row === 1)) {
          column.push({ uid: this.createUid(), symbolId: 'scatter' });
        } else {
          column.push({ uid: this.createUid(), symbolId: prng.pickWeighted(regularWeights) });
        }
      }
      grid.push(column);
    }
    return grid;
  }

  /**
   * Scans the 6x5 grid for all regular symbols appearing 8+ times anywhere.
   */
  public findWinningClusters(grid: GridCell[][], baseBet: number): WinningCluster[] {
    const buckets = new Map<RegularSymbolId, GridPosition[]>();

    for (let col = 0; col < GRID_COLS; col++) {
      for (let row = 0; row < GRID_ROWS; row++) {
        const sym = grid[col][row].symbolId;
        if (sym === 'scatter' || sym === 'multiplier_bomb') continue;
        const arr = buckets.get(sym) ?? [];
        arr.push({ col, row });
        buckets.set(sym, arr);
      }
    }

    const clusters: WinningCluster[] = [];
    buckets.forEach((positions, symbolId) => {
      if (positions.length >= MIN_CLUSTER_COUNT) {
        const payoutMultiplier = getRegularSymbolPayoutMultiplier(symbolId, positions.length);
        const payout = roundCoins(baseBet * payoutMultiplier);
        clusters.push({
          symbolId,
          count: positions.length,
          positions,
          payoutMultiplier,
          payout,
        });
      }
    });

    // Sort highest-paying cluster first for clean visual feedback
    clusters.sort((a, b) => b.payout - a.payout);
    return clusters;
  }

  /**
   * Counts all Scatters on the grid and returns their coordinates.
   */
  public findScatters(grid: GridCell[][]): GridPosition[] {
    const positions: GridPosition[] = [];
    for (let col = 0; col < GRID_COLS; col++) {
      for (let row = 0; row < GRID_ROWS; row++) {
        if (grid[col][row].symbolId === 'scatter') {
          positions.push({ col, row });
        }
      }
    }
    return positions;
  }

  /**
   * Finds all active Multiplier Bombs on the grid.
   */
  public findBombs(grid: GridCell[][]): Array<{ uid: number; col: number; row: number; value: number }> {
    const bombs: Array<{ uid: number; col: number; row: number; value: number }> = [];
    for (let col = 0; col < GRID_COLS; col++) {
      for (let row = 0; row < GRID_ROWS; row++) {
        const cell = grid[col][row];
        if (cell.symbolId === 'multiplier_bomb' && cell.multiplier) {
          bombs.push({ uid: cell.uid, col, row, value: cell.multiplier });
        }
      }
    }
    return bombs;
  }

  /**
   * Determines which column (if any) starts Scatter anticipation suspense.
   * Triggers once 3 Scatters have landed on earlier columns (or 2 Scatters during Free Spins).
   */
  public computeAnticipationColumn(grid: GridCell[][], mode: SpinMode): number | null {
    const threshold = mode === 'base' ? 3 : 2;
    let seen = 0;
    for (let col = 0; col < GRID_COLS - 1; col++) {
      for (let row = 0; row < GRID_ROWS; row++) {
        if (grid[col][row].symbolId === 'scatter') {
          seen++;
          break;
        }
      }
      if (seen >= threshold) {
        return col + 1;
      }
    }
    return null;
  }
}

export const sweetBonanzaEngine = new SweetBonanzaEngine();
