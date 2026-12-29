import { SeededPRNG } from '../../../core/rng/prng';
import type { WinTier } from '../../../core/types/game';
import {
  SUGAR_RUSH_GRID_COLS,
  SUGAR_RUSH_GRID_ROWS,
  SUGAR_RUSH_MATH_CONFIG,
  SUGAR_RUSH_MAX_SPOT_HITS,
  SUGAR_RUSH_MAX_WIN_CAP_MULT,
  SUGAR_RUSH_MIN_CLUSTER,
  spotHitsToMultiplier,
} from '../config/mathConfig';
import {
  REGULAR_SYMBOLS,
  getClusterPayoutMultiplier,
  getScatterFreeSpinsAward,
  type SugarRushRegularSymbolId,
  type SugarRushSymbolId,
} from '../config/symbols';

export type SugarRushSpinMode = 'base' | 'free_spin' | 'super_free_spin';

export interface GridCell {
  col: number;
  row: number;
}

export interface ClusterWin {
  symbolId: SugarRushRegularSymbolId;
  cells: GridCell[];
  basePayout: number;
  /** Sum of all active multiplier spots covered by this cluster (0 if none active) */
  multiplierSum: number;
  /** Final payout = basePayout * max(1, multiplierSum) */
  totalPayout: number;
}

export interface SpotUpgrade {
  col: number;
  row: number;
  prevHits: number;
  newHits: number;
  prevMultiplier: number;
  newMultiplier: number;
}

export interface SugarRushCascadeStep {
  stepIndex: number;
  clusters: ClusterWin[];
  removedCells: GridCell[];
  spotUpgrades: SpotUpgrade[];
  /** Snapshot of the 7x7 spotHits matrix AFTER this cascade's upgrades */
  spotsAfter: number[][];
  stepWin: number;
  cumulativeWin: number;
  /** Grid state AFTER gravity drop and new symbol refills */
  gridAfter: SugarRushSymbolId[][];
}

export interface SugarRushScatterResult {
  count: number;
  positions: GridCell[];
  awardedSpins: number;
  triggeredFreeSpins: boolean;
  retriggeredFreeSpins: boolean;
  hasAnticipation: boolean;
  anticipationStartCol: number;
}

export interface SugarRushSpinResult {
  seed: string;
  mode: SugarRushSpinMode;
  baseBet: number;
  initialGrid: SugarRushSymbolId[][];
  finalGrid: SugarRushSymbolId[][];
  initialSpots: number[][];
  finalSpots: number[][];
  cascades: SugarRushCascadeStep[];
  scatterResult: SugarRushScatterResult;
  totalWin: number;
  maxWinCapped: boolean;
  winTier: WinTier;
}

export interface SugarRushSpinOptions {
  baseBet: number;
  mode: SugarRushSpinMode;
  /** Persistent 7x7 spot hits matrix (used during Free Spins; omitted/zeroed in base game) */
  stickySpots?: number[][];
  /** Force 3..7 scatters on initial grid (used by Normal & Super Bonus Buy) */
  forceBonusBuyScatters?: boolean | 'super';
  /** Remaining cap allowance for an ongoing Free Spins session */
  remainingWinCap?: number;
  seed?: string;
}

export function createEmptySpotsMatrix(): number[][] {
  return Array.from({ length: SUGAR_RUSH_GRID_COLS }, () =>
    Array.from({ length: SUGAR_RUSH_GRID_ROWS }, () => 0)
  );
}

/**
 * Super Free Spins initializes ALL 49 cells with 2x multiplier (spotHits = 2).
 */
export function createSuperBonusSpotsMatrix(): number[][] {
  return Array.from({ length: SUGAR_RUSH_GRID_COLS }, () =>
    Array.from({ length: SUGAR_RUSH_GRID_ROWS }, () => 2)
  );
}

export function cloneSpotsMatrix(spots: number[][]): number[][] {
  return spots.map((col) => [...col]);
}

function cloneGrid(grid: SugarRushSymbolId[][]): SugarRushSymbolId[][] {
  return grid.map((col) => [...col]);
}

function roundCoins(n: number): number {
  return Math.round(n * 100) / 100;
}

const baseEntries = REGULAR_SYMBOLS.map((value) => ({
  value, weight: SUGAR_RUSH_MATH_CONFIG.baseSymbolWeights[value],
}));
const freeSpinEntries = REGULAR_SYMBOLS.map((value) => ({
  value, weight: SUGAR_RUSH_MATH_CONFIG.freeSpinSymbolWeights[value],
}));

function groupRoot(groups: Int8Array, index: number): number {
  while (groups[index] >= 0) index = groups[index];
  return index;
}

export class SugarRushEngine {
  private pickRegularSymbol(
    rng: SeededPRNG,
    mode: SugarRushSpinMode,
    neighborHint?: SugarRushRegularSymbolId,
    refill = false
  ): SugarRushRegularSymbolId {
    const config = SUGAR_RUSH_MATH_CONFIG;
    let clumpChance = config.baseClumpChance;
    if (mode === 'super_free_spin') {
      clumpChance = refill ? config.superFreeSpinRefillClumpChance : config.superFreeSpinClumpChance;
    } else if (mode === 'free_spin') {
      if (refill) {
        // Soften vertical runs in the replacement strip. Repeats are still possible.
        const symbol = rng.pickWeighted(freeSpinEntries);
        return symbol === neighborHint && rng.next() < config.freeSpinRefillRepeatRedraw
          ? rng.pickWeighted(freeSpinEntries)
          : symbol;
      }
      clumpChance = config.freeSpinClumpChance;
    }

    if (neighborHint && rng.next() < clumpChance) {
      return neighborHint;
    }

    return rng.pickWeighted(mode === 'base' ? baseEntries : freeSpinEntries);
  }

  public generateIdleGrid(seed = 'sugar-rush-idle-1000'): SugarRushSymbolId[][] {
    const rng = new SeededPRNG(seed);
    const grid: SugarRushSymbolId[][] = [];
    for (let c = 0; c < SUGAR_RUSH_GRID_COLS; c++) {
      const col: SugarRushSymbolId[] = [];
      for (let r = 0; r < SUGAR_RUSH_GRID_ROWS; r++) {
        col.push(this.pickRegularSymbol(rng, 'base'));
      }
      grid.push(col);
    }
    // Showcase 2 scatter rockets nicely on idle screen
    grid[1][2] = 'scatter';
    grid[5][4] = 'scatter';
    return grid;
  }

  private generateInitialGrid(
    rng: SeededPRNG,
    mode: SugarRushSpinMode,
    forceBonusBuyScatters: boolean | 'super'
  ): SugarRushSymbolId[][] {
    const grid: SugarRushSymbolId[][] = [];
    const groups = mode === 'base' ? null : new Int8Array(SUGAR_RUSH_GRID_COLS * SUGAR_RUSH_GRID_ROWS);
    for (let c = 0; c < SUGAR_RUSH_GRID_COLS; c++) {
      const col: SugarRushSymbolId[] = [];
      for (let r = 0; r < SUGAR_RUSH_GRID_ROWS; r++) {
        // Choose an orthogonal neighbor (above or left) as clump hint for natural 2D clusters
        let hint: SugarRushRegularSymbolId | undefined;
        const candidates: SugarRushRegularSymbolId[] = [];
        if (r > 0 && col[r - 1] !== 'scatter') {
          candidates.push(col[r - 1] as SugarRushRegularSymbolId);
        }
        if (c > 0 && grid[c - 1][r] !== 'scatter') {
          candidates.push(grid[c - 1][r] as SugarRushRegularSymbolId);
        }
        if (candidates.length > 0) {
          hint = candidates[rng.nextInt(0, candidates.length - 1)];
        }
        let symbol = this.pickRegularSymbol(rng, mode, hint);
        if (groups) {
          // Each negative root stores the size of its connected component. A cell
          // may join two components, or touch the same one from both directions.
          const index = c * SUGAR_RUSH_GRID_ROWS + r;
          const above = r > 0 ? groupRoot(groups, index - 1) : -1;
          const left = c > 0 ? groupRoot(groups, index - SUGAR_RUSH_GRID_ROWS) : -1;
          const matchesAbove = above >= 0 && col[r - 1] === symbol;
          const matchesLeft = left >= 0 && grid[c - 1][r] === symbol;
          const joined = (matchesAbove ? -groups[above] : 0) +
            (matchesLeft && left !== above ? -groups[left] : 0);
          if (joined >= SUGAR_RUSH_MATH_CONFIG.freeSpinSoftClusterSize) {
            symbol = rng.pickWeighted(freeSpinEntries);
          }

          groups[index] = -1;
          if (above >= 0 && col[r - 1] === symbol) {
            groups[index] += groups[above];
            groups[above] = index;
          }
          if (left >= 0 && left !== above && grid[c - 1][r] === symbol) {
            groups[index] += groups[left];
            groups[left] = index;
          }
        }
        col.push(symbol);
      }
      grid.push(col);
    }

    if (forceBonusBuyScatters) {
      const weights = forceBonusBuyScatters === 'super'
        ? SUGAR_RUSH_MATH_CONFIG.superBuyScatterWeights
        : SUGAR_RUSH_MATH_CONFIG.bonusBuyScatterWeights;
      const scatterCount = rng.pickWeighted(
        weights.map((x) => ({
          value: x.count,
          weight: x.weight,
        }))
      );
      const cols = [0, 1, 2, 3, 4, 5, 6];
      for (let i = cols.length - 1; i > 0; i--) {
        const j = rng.nextInt(0, i);
        [cols[i], cols[j]] = [cols[j], cols[i]];
      }
      for (let i = 0; i < scatterCount; i++) {
        const colIdx = cols[i];
        const rowIdx = rng.nextInt(0, SUGAR_RUSH_GRID_ROWS - 1);
        grid[colIdx][rowIdx] = 'scatter';
      }
    } else {
      const colProb =
        mode === 'base'
          ? SUGAR_RUSH_MATH_CONFIG.baseScatterPerColumnChance
          : SUGAR_RUSH_MATH_CONFIG.freeSpinScatterPerColumnChance;
      for (let c = 0; c < SUGAR_RUSH_GRID_COLS; c++) {
        if (rng.next() < colProb) {
          const r = rng.nextInt(0, SUGAR_RUSH_GRID_ROWS - 1);
          grid[c][r] = 'scatter';
        }
      }
    }

    return grid;
  }

  /**
   * Finds all winning clusters (5+ identical regular symbols connected orthogonally).
   */
  public findWinningClusters(
    grid: SugarRushSymbolId[][],
    spots: number[][],
    baseBet: number
  ): ClusterWin[] {
    const visited: boolean[][] = Array.from({ length: SUGAR_RUSH_GRID_COLS }, () =>
      Array.from({ length: SUGAR_RUSH_GRID_ROWS }, () => false)
    );
    const clusters: ClusterWin[] = [];
    const dirs = [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
    ];

    for (let c = 0; c < SUGAR_RUSH_GRID_COLS; c++) {
      for (let r = 0; r < SUGAR_RUSH_GRID_ROWS; r++) {
        if (visited[c][r]) continue;
        const sym = grid[c][r];
        if (sym === 'scatter') {
          visited[c][r] = true;
          continue;
        }

        // BFS orthogonal flood-fill
        const queue: GridCell[] = [{ col: c, row: r }];
        const cells: GridCell[] = [];
        visited[c][r] = true;

        let head = 0;
        while (head < queue.length) {
          const cur = queue[head++];
          cells.push(cur);
          for (const [dc, dr] of dirs) {
            const nc = cur.col + dc;
            const nr = cur.row + dr;
            if (
              nc >= 0 &&
              nc < SUGAR_RUSH_GRID_COLS &&
              nr >= 0 &&
              nr < SUGAR_RUSH_GRID_ROWS &&
              !visited[nc][nr] &&
              grid[nc][nr] === sym
            ) {
              visited[nc][nr] = true;
              queue.push({ col: nc, row: nr });
            }
          }
        }

        if (cells.length >= SUGAR_RUSH_MIN_CLUSTER) {
          const payMult = getClusterPayoutMultiplier(sym, cells.length);
          const basePayout = roundCoins(baseBet * payMult);

          let multiplierSum = 0;
          for (const cell of cells) {
            multiplierSum += spotHitsToMultiplier(spots[cell.col][cell.row]);
          }
          const effectiveMult = multiplierSum > 0 ? multiplierSum : 1;
          const totalPayout = roundCoins(basePayout * effectiveMult);

          clusters.push({
            symbolId: sym,
            cells,
            basePayout,
            multiplierSum,
            totalPayout,
          });
        }
      }
    }

    return clusters;
  }

  public spin(opts: SugarRushSpinOptions): SugarRushSpinResult {
    const seed =
      opts.seed ??
      `sr1000_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
    const rng = new SeededPRNG(seed);
    const { baseBet, mode } = opts;

    const initialSpots =
      opts.stickySpots && mode !== 'base'
        ? cloneSpotsMatrix(opts.stickySpots)
        : createEmptySpotsMatrix();

    const spots = cloneSpotsMatrix(initialSpots);
    const initialGrid = this.generateInitialGrid(
      rng,
      mode,
      opts.forceBonusBuyScatters ?? false
    );
    const grid = cloneGrid(initialGrid);

    const cascades: SugarRushCascadeStep[] = [];
    const maxCap =
      opts.remainingWinCap ?? roundCoins(baseBet * SUGAR_RUSH_MAX_WIN_CAP_MULT);
    let cumulativeWin = 0;
    let maxWinCapped = false;

    let stepIndex = 0;
    const MAX_CASCADES = 40;

    while (stepIndex < MAX_CASCADES) {
      const clusters = this.findWinningClusters(grid, spots, baseBet);
      if (clusters.length === 0) break;

      const removedSet = new Set<string>();
      const removedCells: GridCell[] = [];
      const spotUpgrades: SpotUpgrade[] = [];
      let rawStepWin = 0;

      for (const cl of clusters) {
        rawStepWin += cl.totalPayout;
        for (const cell of cl.cells) {
          const key = `${cell.col},${cell.row}`;
          if (!removedSet.has(key)) {
            removedSet.add(key);
            removedCells.push(cell);
          }
        }
      }

      // Upgrade multiplier spots on every winning cell (0 -> 1 mark -> 2x -> 4x -> ... -> 1024x)
      for (const cell of removedCells) {
        const prevHits = spots[cell.col][cell.row];
        const newHits = Math.min(SUGAR_RUSH_MAX_SPOT_HITS, prevHits + 1);
        spots[cell.col][cell.row] = newHits;
        spotUpgrades.push({
          col: cell.col,
          row: cell.row,
          prevHits,
          newHits,
          prevMultiplier: spotHitsToMultiplier(prevHits),
          newMultiplier: spotHitsToMultiplier(newHits),
        });
      }

      const stepWin = roundCoins(rawStepWin);
      if (cumulativeWin + stepWin >= maxCap) {
        cumulativeWin = roundCoins(maxCap);
        maxWinCapped = true;
      } else {
        cumulativeWin = roundCoins(cumulativeWin + stepWin);
      }

      // Apply gravity per column & refill new symbols from top (Scatters may also land on tumbles)
      const tumbleScatterChance = !opts.forceBonusBuyScatters
        ? mode === 'base'
          ? SUGAR_RUSH_MATH_CONFIG.baseScatterTumbleCellChance
          : SUGAR_RUSH_MATH_CONFIG.freeSpinScatterTumbleCellChance
        : 0;
      for (let c = 0; c < SUGAR_RUSH_GRID_COLS; c++) {
        const survivors: SugarRushSymbolId[] = [];
        for (let r = SUGAR_RUSH_GRID_ROWS - 1; r >= 0; r--) {
          if (!removedSet.has(`${c},${r}`)) {
            survivors.push(grid[c][r]);
          }
        }
        let colHasScatter = survivors.includes('scatter');
        const needed = SUGAR_RUSH_GRID_ROWS - survivors.length;
        const newTop: SugarRushSymbolId[] = [];
        for (let i = 0; i < needed; i++) {
          if (!colHasScatter && tumbleScatterChance > 0 && rng.next() < tumbleScatterChance) {
            newTop.push('scatter');
            colHasScatter = true;
            continue;
          }
          const hint =
            i > 0 && newTop[i - 1] !== 'scatter'
              ? (newTop[i - 1] as SugarRushRegularSymbolId)
              : undefined;
          newTop.push(this.pickRegularSymbol(rng, mode, hint, true));
        }
        // Rebuild column top-to-bottom (row 0 is top, row 6 is bottom)
        const nextCol: SugarRushSymbolId[] = [...newTop, ...survivors.reverse()];
        grid[c] = nextCol;
      }

      cascades.push({
        stepIndex,
        clusters,
        removedCells,
        spotUpgrades,
        spotsAfter: cloneSpotsMatrix(spots),
        stepWin,
        cumulativeWin,
        gridAfter: cloneGrid(grid),
      });

      stepIndex++;
      if (maxWinCapped) break;
    }

    // Count scatters remaining on final grid (scatters never explode during tumbles)
    const scatterPositions: GridCell[] = [];
    for (let c = 0; c < SUGAR_RUSH_GRID_COLS; c++) {
      for (let r = 0; r < SUGAR_RUSH_GRID_ROWS; r++) {
        if (grid[c][r] === 'scatter') {
          scatterPositions.push({ col: c, row: r });
        }
      }
    }

    // Anticipation triggers if 2+ scatters appear before the last column on initial landing
    const initialScatterCols: number[] = [];
    for (let c = 0; c < SUGAR_RUSH_GRID_COLS; c++) {
      for (let r = 0; r < SUGAR_RUSH_GRID_ROWS; r++) {
        if (initialGrid[c][r] === 'scatter') {
          initialScatterCols.push(c);
          break;
        }
      }
    }
    const hasAnticipation =
      initialScatterCols.length >= 2 && initialScatterCols[1] < SUGAR_RUSH_GRID_COLS - 1;
    const anticipationStartCol = hasAnticipation ? initialScatterCols[1] + 1 : -1;

    const awardedSpins = getScatterFreeSpinsAward(scatterPositions.length);
    const scatterResult: SugarRushScatterResult = {
      count: scatterPositions.length,
      positions: scatterPositions,
      awardedSpins,
      triggeredFreeSpins: mode === 'base' && awardedSpins > 0,
      retriggeredFreeSpins: mode !== 'base' && awardedSpins > 0,
      hasAnticipation,
      anticipationStartCol,
    };

    const mult = baseBet > 0 ? cumulativeWin / baseBet : 0;
    let winTier: WinTier = 'none';
    if (mult >= 60) winTier = 'sensational';
    else if (mult >= 30) winTier = 'mega';
    else if (mult >= 15) winTier = 'big';
    else if (cumulativeWin > 0) winTier = 'normal';

    return {
      seed,
      mode,
      baseBet,
      initialGrid,
      finalGrid: grid,
      initialSpots,
      finalSpots: spots,
      cascades,
      scatterResult,
      totalWin: cumulativeWin,
      maxWinCapped,
      winTier,
    };
  }
}

export const sugarRushEngine = new SugarRushEngine();
