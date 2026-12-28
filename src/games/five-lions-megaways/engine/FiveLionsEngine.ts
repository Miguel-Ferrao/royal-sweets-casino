import { SeededPRNG, type WeightedItem } from '../../../core/rng/prng';
import type { WinTier } from '../../../core/types/game';
import {
  BASE_WILD_MULTIPLIER_WEIGHTS,
  FIVE_LIONS_MATH_CONFIG,
  FIVE_LIONS_MAX_WIN_CAP_MULT,
  FIVE_LIONS_REELS,
  FS_INNER_REEL_ROW_WEIGHTS,
  FS_MULTIPLIER_TRIO_WEIGHTS,
  FS_WILD_WEIGHTS,
  FS_OUTER_REEL_ROW_WEIGHTS,
  INNER_REEL_ROW_WEIGHTS,
  OUTER_REEL_ROW_WEIGHTS,
} from '../config/mathConfig';
import {
  FIVE_LIONS_SYMBOLS,
  FREE_SPIN_OPTIONS,
  MYSTERY_MULTIPLIER_POOLS,
  MYSTERY_SPIN_POOL,
  REGULAR_SYMBOL_IDS,
  type FiveLionsRegularSymbolId,
  type FiveLionsSymbolId,
  type FreeSpinVolatilityId,
} from '../config/symbols';

export type FiveLionsSpinMode = 'base' | 'free_spin';

export interface FiveLionsCellCoord {
  col: number;
  row: number;
}

export interface FiveLionsWayWin {
  symbol: FiveLionsRegularSymbolId;
  reelCount: 3 | 4 | 5 | 6;
  ways: number;
  usedWild: boolean;
  basePayout: number;
  multipliedPayout: number;
  cells: FiveLionsCellCoord[];
}

export interface FiveLionsDropMove {
  col: number;
  fromRow: number;
  toRow: number;
  symbol: FiveLionsSymbolId;
}

export interface FiveLionsSpawnCell {
  col: number;
  row: number;
  symbol: FiveLionsSymbolId;
  dropDistance: number;
}

export interface FiveLionsCascadeStep {
  stepIndex: number;
  wins: FiveLionsWayWin[];
  removedCells: FiveLionsCellCoord[];
  /** Wild coordinates that participated in at least one win on this tumble */
  winningWildCells: FiveLionsCellCoord[];
  /** Applied Golden Lion Wild Multiplier (0 when no Wild participated in a win) */
  wildMultiplier: number;
  stepBaseWin: number;
  stepTotalWin: number;
  cumulativeWin: number;
  drops: FiveLionsDropMove[];
  spawns: FiveLionsSpawnCell[];
  gridAfter: FiveLionsSymbolId[][];
}

export interface FiveLionsScatterResult {
  count: number;
  positions: FiveLionsCellCoord[];
  payout: number;
  triggeredFreeSpins: boolean;
  retriggeredFreeSpins: boolean;
}

export interface FiveLionsSpinRequest {
  baseBet: number;
  mode: FiveLionsSpinMode;
  anteBet?: boolean;
  forceBonusBuyScatters?: boolean;
  /** Active Free Spins multiplier trio [low, mid, high] when mode === 'free_spin' */
  freeSpinMultipliers?: readonly [number, number, number];
  /** Remaining cap before hitting 5,000x max win */
  remainingWinCap?: number;
}

export interface FiveLionsSpinResult {
  mode: FiveLionsSpinMode;
  baseBet: number;
  reelHeights: number[];
  megaways: number;
  initialGrid: FiveLionsSymbolId[][];
  finalGrid: FiveLionsSymbolId[][];
  cascades: FiveLionsCascadeStep[];
  scatterResult: FiveLionsScatterResult;
  tumbleWin: number;
  scatterWin: number;
  totalWin: number;
  totalMultiplier: number;
  winTier: WinTier;
  maxWinCapped: boolean;
  /** True when 2 Scatters landed on reels 0..4 to trigger Taiko anticipation */
  hasAnticipation: boolean;
  anticipationStartReel: number;
}

export interface ResolvedFreeSpinChoice {
  optionId: FreeSpinVolatilityId;
  spins: number;
  multipliers: readonly [number, number, number];
  wasMystery: boolean;
}

export function cloneMegawaysGrid(grid: FiveLionsSymbolId[][]): FiveLionsSymbolId[][] {
  return grid.map((col) => col.slice());
}

export class FiveLionsEngine {
  private readonly rng: SeededPRNG;
  private readonly baseOuterWeights: WeightedItem<FiveLionsSymbolId>[];
  private readonly baseInnerWeights: WeightedItem<FiveLionsSymbolId>[];
  private readonly fsOuterWeights: WeightedItem<FiveLionsSymbolId>[];
  private readonly fsInnerWeights: WeightedItem<FiveLionsSymbolId>[];

  constructor(seed?: number | string) {
    this.rng = new SeededPRNG(seed);
    this.baseOuterWeights = this.buildSymbolWeights(false, false);
    this.baseInnerWeights = this.buildSymbolWeights(false, true);
    this.fsOuterWeights = this.buildSymbolWeights(true, false);
    this.fsInnerWeights = this.buildSymbolWeights(true, true);
  }

  private buildSymbolWeights(
    isFreeSpin: boolean,
    allowWild: boolean
  ): WeightedItem<FiveLionsSymbolId>[] {
    const entries: WeightedItem<FiveLionsSymbolId>[] = REGULAR_SYMBOL_IDS.map((id) => ({
      value: id,
      weight: isFreeSpin
        ? FIVE_LIONS_SYMBOLS[id].freeSpinWeight
        : FIVE_LIONS_SYMBOLS[id].baseWeight,
    }));
    if (allowWild) {
      entries.push({
        value: 'wild',
        weight: isFreeSpin
          ? FIVE_LIONS_SYMBOLS.wild.freeSpinWeight
          : FIVE_LIONS_SYMBOLS.wild.baseWeight,
      });
    }
    return entries;
  }

  /**
   * Resolves a player's choice from the 7-option Free Spins Volatility Picker.
   * For `fs_mystery`, draw a paired duration and multiplier tier to keep the same expected value.
   */
  resolveFreeSpinOption(optionId: FreeSpinVolatilityId): ResolvedFreeSpinChoice {
    const opt = FREE_SPIN_OPTIONS.find((o) => o.id === optionId);
    if (!opt || opt.spins === null || opt.multipliers === null) {
      const index = this.rng.nextInt(0, MYSTERY_SPIN_POOL.length - 1);
      const spins = MYSTERY_SPIN_POOL[index];
      const multipliers = MYSTERY_MULTIPLIER_POOLS[index];
      return {
        optionId: 'fs_mystery',
        spins,
        multipliers,
        wasMystery: true,
      };
    }
    return {
      optionId: opt.id,
      spins: opt.spins,
      multipliers: opt.multipliers,
      wasMystery: false,
    };
  }

  /**
   * Generates a visually dramatic showcase idle grid (e.g. 5-6-7-7-6-5 = 44,100 Ways).
   */
  generateIdleGrid(): { grid: FiveLionsSymbolId[][]; reelHeights: number[]; megaways: number } {
    const reelHeights = [5, 6, 7, 7, 6, 5];
    const grid: FiveLionsSymbolId[][] = [];
    for (let col = 0; col < FIVE_LIONS_REELS; col++) {
      const rows = reelHeights[col];
      const column: FiveLionsSymbolId[] = [];
      for (let row = 0; row < rows; row++) {
        const allowWild = col >= 1 && col <= 4;
        column.push(
          this.rng.pickWeighted(allowWild ? this.baseInnerWeights : this.baseOuterWeights)
        );
      }
      grid.push(column);
    }
    // Place showcase Golden Lion Wilds & Dragon/Yin-Yang on idle board
    grid[2][2] = 'wild';
    grid[3][3] = 'wild';
    grid[0][1] = 'dragon';
    grid[1][2] = 'phoenix';
    grid[4][2] = 'scatter';
    const megaways = reelHeights.reduce((a, b) => a * b, 1);
    return { grid, reelHeights, megaways };
  }

  private rollReelHeights(isFreeSpin: boolean): number[] {
    const heights: number[] = [];
    for (let col = 0; col < FIVE_LIONS_REELS; col++) {
      const isOuter = col === 0 || col === FIVE_LIONS_REELS - 1;
      const weights = isFreeSpin
        ? isOuter
          ? FS_OUTER_REEL_ROW_WEIGHTS
          : FS_INNER_REEL_ROW_WEIGHTS
        : isOuter
          ? OUTER_REEL_ROW_WEIGHTS
          : INNER_REEL_ROW_WEIGHTS;
      heights.push(this.rng.pickWeighted(weights));
    }
    return heights;
  }

  private drawNonScatterSymbol(col: number, isFreeSpin: boolean, inner: WeightedItem<FiveLionsSymbolId>[]): FiveLionsSymbolId {
    const allowWild = col >= 1 && col <= 4;
    if (isFreeSpin) {
      return this.rng.pickWeighted(allowWild ? inner : this.fsOuterWeights);
    }
    return this.rng.pickWeighted(allowWild ? this.baseInnerWeights : this.baseOuterWeights);
  }

  private rollWildMultiplier(
    mode: FiveLionsSpinMode,
    fsTrio?: readonly [number, number, number]
  ): number {
    if (mode === 'free_spin' && fsTrio) {
      const entries: WeightedItem<number>[] = [
        { value: fsTrio[0], weight: FS_MULTIPLIER_TRIO_WEIGHTS[0] },
        { value: fsTrio[1], weight: FS_MULTIPLIER_TRIO_WEIGHTS[1] },
        { value: fsTrio[2], weight: FS_MULTIPLIER_TRIO_WEIGHTS[2] },
      ];
      return this.rng.pickWeighted(entries);
    }
    return this.rng.pickWeighted(BASE_WILD_MULTIPLIER_WEIGHTS);
  }

  private generateInitialGrid(
    reelHeights: number[],
    mode: FiveLionsSpinMode,
    anteBet: boolean,
    forceBonusBuyScatters: boolean,
    inner: WeightedItem<FiveLionsSymbolId>[]
  ): FiveLionsSymbolId[][] {
    const isFreeSpin = mode === 'free_spin';
    const grid: FiveLionsSymbolId[][] = [];
    const scatterProb = isFreeSpin
      ? FIVE_LIONS_MATH_CONFIG.freeSpinScatterProbPerReel
      : anteBet
        ? FIVE_LIONS_MATH_CONFIG.anteScatterProbPerReel
        : FIVE_LIONS_MATH_CONFIG.baseScatterProbPerReel;

    for (let col = 0; col < FIVE_LIONS_REELS; col++) {
      const rows = reelHeights[col];
      const column: FiveLionsSymbolId[] = [];
      for (let row = 0; row < rows; row++) {
        column.push(this.drawNonScatterSymbol(col, isFreeSpin, inner));
      }
      if (!forceBonusBuyScatters && this.rng.next() < scatterProb) {
        const scatterRow = this.rng.nextInt(0, rows - 1);
        column[scatterRow] = 'scatter';
      }
      grid.push(column);
    }

    if (forceBonusBuyScatters) {
      const targetScatters = this.rng.pickWeighted(
        FIVE_LIONS_MATH_CONFIG.bonusBuyScatterCountWeights
      );
      const reelIndices = this.rng.shuffle([0, 1, 2, 3, 4, 5]);
      for (let i = 0; i < targetScatters; i++) {
        const col = reelIndices[i];
        const row = this.rng.nextInt(0, reelHeights[col] - 1);
        grid[col][row] = 'scatter';
      }
    }

    return grid;
  }

  /**
   * Evaluates all adjacent left-to-right Ways-to-Win combinations from Reel 1.
   */
  private evaluateWays(
    grid: FiveLionsSymbolId[][],
    baseBet: number,
    mode: FiveLionsSpinMode,
    fsTrio?: readonly [number, number, number]
  ): {
    wins: FiveLionsWayWin[];
    removedCells: FiveLionsCellCoord[];
    winningWildCells: FiveLionsCellCoord[];
    wildMultiplier: number;
    stepBaseWin: number;
    stepTotalWin: number;
  } {
    const rawWins: {
      symbol: FiveLionsRegularSymbolId;
      reelCount: 3 | 4 | 5 | 6;
      ways: number;
      usedWild: boolean;
      basePayout: number;
      cells: FiveLionsCellCoord[];
    }[] = [];

    const removedKeySet = new Set<string>();
    const removedCells: FiveLionsCellCoord[] = [];
    const wildKeySet = new Set<string>();
    const winningWildCells: FiveLionsCellCoord[] = [];
    let anyWildUsed = false;

    for (const sym of REGULAR_SYMBOL_IDS) {
      // Reel 0 must contain at least one matching symbol (Wilds never appear on Reel 0)
      const col0Matches: number[] = [];
      for (let r = 0; r < grid[0].length; r++) {
        if (grid[0][r] === sym) col0Matches.push(r);
      }
      if (col0Matches.length === 0) continue;

      let ways = col0Matches.length;
      let reelCount = 1;
      let usedWild = false;
      const symCells: FiveLionsCellCoord[] = col0Matches.map((row) => ({ col: 0, row }));
      const symWilds: FiveLionsCellCoord[] = [];

      for (let col = 1; col < FIVE_LIONS_REELS; col++) {
        const matches: { row: number; isWild: boolean }[] = [];
        for (let r = 0; r < grid[col].length; r++) {
          const cell = grid[col][r];
          if (cell === sym) {
            matches.push({ row: r, isWild: false });
          } else if (cell === 'wild') {
            matches.push({ row: r, isWild: true });
          }
        }
        if (matches.length === 0) break;

        reelCount += 1;
        ways *= matches.length;
        for (const m of matches) {
          symCells.push({ col, row: m.row });
          if (m.isWild) {
            usedWild = true;
            symWilds.push({ col, row: m.row });
          }
        }
      }

      if (reelCount >= 3) {
        const rc = reelCount as 3 | 4 | 5 | 6;
        const unitPay = FIVE_LIONS_SYMBOLS[sym].payouts[rc];
        const basePayout = Math.round(unitPay * ways * baseBet * 100) / 100;
        if (basePayout > 0) {
          rawWins.push({
            symbol: sym,
            reelCount: rc,
            ways,
            usedWild,
            basePayout,
            cells: symCells,
          });
          if (usedWild) {
            anyWildUsed = true;
            for (const w of symWilds) {
              const wk = `${w.col}:${w.row}`;
              if (!wildKeySet.has(wk)) {
                wildKeySet.add(wk);
                winningWildCells.push(w);
              }
            }
          }
          for (const c of symCells) {
            const ck = `${c.col}:${c.row}`;
            if (!removedKeySet.has(ck)) {
              removedKeySet.add(ck);
              removedCells.push(c);
            }
          }
        }
      }
    }

    if (rawWins.length === 0) {
      return {
        wins: [],
        removedCells: [],
        winningWildCells: [],
        wildMultiplier: 0,
        stepBaseWin: 0,
        stepTotalWin: 0,
      };
    }

    const wildMultiplier = anyWildUsed ? this.rollWildMultiplier(mode, fsTrio) : 0;
    let stepBaseWin = 0;
    let stepTotalWin = 0;

    const wins: FiveLionsWayWin[] = rawWins.map((rw) => {
      const mult = rw.usedWild && wildMultiplier > 0 ? wildMultiplier : 1;
      const multipliedPayout = Math.round(rw.basePayout * mult * 100) / 100;
      stepBaseWin += rw.basePayout;
      stepTotalWin += multipliedPayout;
      return {
        ...rw,
        multipliedPayout,
      };
    });

    stepBaseWin = Math.round(stepBaseWin * 100) / 100;
    stepTotalWin = Math.round(stepTotalWin * 100) / 100;

    return {
      wins,
      removedCells,
      winningWildCells,
      wildMultiplier,
      stepBaseWin,
      stepTotalWin,
    };
  }

  private applyTumble(
    grid: FiveLionsSymbolId[][],
    removedCells: FiveLionsCellCoord[],
    isFreeSpin: boolean,
    inner: WeightedItem<FiveLionsSymbolId>[]
  ): {
    nextGrid: FiveLionsSymbolId[][];
    drops: FiveLionsDropMove[];
    spawns: FiveLionsSpawnCell[];
  } {
    const removedSet = new Set(removedCells.map((c) => `${c.col}:${c.row}`));
    const nextGrid: FiveLionsSymbolId[][] = [];
    const drops: FiveLionsDropMove[] = [];
    const spawns: FiveLionsSpawnCell[] = [];

    for (let col = 0; col < FIVE_LIONS_REELS; col++) {
      const rows = grid[col].length;
      const survivors: { fromRow: number; symbol: FiveLionsSymbolId }[] = [];
      for (let row = 0; row < rows; row++) {
        if (!removedSet.has(`${col}:${row}`)) {
          survivors.push({ fromRow: row, symbol: grid[col][row] });
        }
      }

      const missingCount = rows - survivors.length;
      const newColumn: FiveLionsSymbolId[] = new Array(rows);

      for (let i = 0; i < survivors.length; i++) {
        const toRow = missingCount + i;
        const s = survivors[i];
        newColumn[toRow] = s.symbol;
        if (s.fromRow !== toRow) {
          drops.push({ col, fromRow: s.fromRow, toRow, symbol: s.symbol });
        }
      }

      for (let row = 0; row < missingCount; row++) {
        const sym = this.drawNonScatterSymbol(col, isFreeSpin, inner);
        newColumn[row] = sym;
        spawns.push({
          col,
          row,
          symbol: sym,
          dropDistance: missingCount,
        });
      }

      nextGrid.push(newColumn);
    }

    return { nextGrid, drops, spawns };
  }

  private classifyWinTier(totalWin: number, baseBet: number): WinTier {
    if (totalWin <= 0 || baseBet <= 0) return 'none';
    const mult = totalWin / baseBet;
    if (mult >= FIVE_LIONS_MATH_CONFIG.winTierThresholds.sensational) return 'sensational';
    if (mult >= FIVE_LIONS_MATH_CONFIG.winTierThresholds.mega) return 'mega';
    if (mult >= FIVE_LIONS_MATH_CONFIG.winTierThresholds.big) return 'big';
    return 'normal';
  }

  /**
   * Executes a complete 5 Lions Megaways spin with all cascades, Golden Lion Wild
   * multipliers, Yin-Yang Scatter instant pays, and Free Spins trigger/retrigger.
   */
  spin(request: FiveLionsSpinRequest): FiveLionsSpinResult {
    const {
      baseBet,
      mode,
      anteBet = false,
      forceBonusBuyScatters = false,
      freeSpinMultipliers,
    } = request;

    const winCap =
      request.remainingWinCap ?? baseBet * FIVE_LIONS_MAX_WIN_CAP_MULT;
    const isFreeSpin = mode === 'free_spin';

    const inner = isFreeSpin && freeSpinMultipliers
      ? this.fsInnerWeights.map(item => item.value === 'wild'
        ? { ...item, weight: FS_WILD_WEIGHTS[freeSpinMultipliers[0]] ?? item.weight }
        : item)
      : this.fsInnerWeights;
    const reelHeights = this.rollReelHeights(isFreeSpin);
    const megaways = reelHeights.reduce((a, b) => a * b, 1);

    let grid = this.generateInitialGrid(
      reelHeights,
      mode,
      anteBet,
      forceBonusBuyScatters,
      inner
    );
    const initialGrid = cloneMegawaysGrid(grid);

    // Check if 2 Scatters appeared on reels 0..4 to trigger dramatic Taiko anticipation
    let scattersSeen = 0;
    let anticipationStartReel = -1;
    for (let col = 0; col < FIVE_LIONS_REELS - 1; col++) {
      if (grid[col].includes('scatter')) {
        scattersSeen += 1;
        if (scattersSeen === 2 && anticipationStartReel === -1) {
          anticipationStartReel = col + 1;
        }
      }
    }
    const hasAnticipation = anticipationStartReel !== -1;

    const cascades: FiveLionsCascadeStep[] = [];
    let tumbleWin = 0;
    let maxWinCapped = false;

    for (let stepIdx = 0; stepIdx < FIVE_LIONS_MATH_CONFIG.maxCascadesPerSpin; stepIdx++) {
      const evalRes = this.evaluateWays(grid, baseBet, mode, freeSpinMultipliers);
      if (evalRes.wins.length === 0) break;

      let stepWin = evalRes.stepTotalWin;
      if (tumbleWin + stepWin >= winCap) {
        stepWin = Math.max(0, Math.round((winCap - tumbleWin) * 100) / 100);
        maxWinCapped = true;
      }
      tumbleWin = Math.round((tumbleWin + stepWin) * 100) / 100;

      const { nextGrid, drops, spawns } = this.applyTumble(
        grid,
        evalRes.removedCells,
        isFreeSpin,
        inner
      );

      cascades.push({
        stepIndex: stepIdx,
        wins: evalRes.wins,
        removedCells: evalRes.removedCells,
        winningWildCells: evalRes.winningWildCells,
        wildMultiplier: evalRes.wildMultiplier,
        stepBaseWin: evalRes.stepBaseWin,
        stepTotalWin: stepWin,
        cumulativeWin: tumbleWin,
        drops,
        spawns,
        gridAfter: cloneMegawaysGrid(nextGrid),
      });

      grid = nextGrid;
      if (maxWinCapped) break;
    }

    // Count Yin-Yang Scatters on final grid
    const scatterPositions: FiveLionsCellCoord[] = [];
    for (let col = 0; col < FIVE_LIONS_REELS; col++) {
      for (let row = 0; row < grid[col].length; row++) {
        if (grid[col][row] === 'scatter') {
          scatterPositions.push({ col, row });
        }
      }
    }
    const scatterCount = Math.min(6, scatterPositions.length);
    let scatterWin = 0;
    let triggeredFreeSpins = false;
    let retriggeredFreeSpins = false;

    if (scatterCount >= FIVE_LIONS_MATH_CONFIG.minScattersForBonus) {
      const scKey = scatterCount as 3 | 4 | 5 | 6;
      scatterWin = Math.round(
        FIVE_LIONS_SYMBOLS.scatter.payouts[scKey] * baseBet * 100
      ) / 100;
      if (tumbleWin + scatterWin >= winCap) {
        scatterWin = Math.max(0, Math.round((winCap - tumbleWin) * 100) / 100);
        maxWinCapped = true;
      }
      if (isFreeSpin) {
        retriggeredFreeSpins = true;
      } else {
        triggeredFreeSpins = true;
      }
    }

    const totalWin = Math.round((tumbleWin + scatterWin) * 100) / 100;
    const totalMultiplier =
      baseBet > 0 ? Math.round((totalWin / baseBet) * 100) / 100 : 0;

    return {
      mode,
      baseBet,
      reelHeights,
      megaways,
      initialGrid,
      finalGrid: cloneMegawaysGrid(grid),
      cascades,
      scatterResult: {
        count: scatterCount,
        positions: scatterPositions,
        payout: scatterWin,
        triggeredFreeSpins,
        retriggeredFreeSpins,
      },
      tumbleWin,
      scatterWin,
      totalWin,
      totalMultiplier,
      winTier: this.classifyWinTier(totalWin, baseBet),
      maxWinCapped,
      hasAnticipation,
      anticipationStartReel,
    };
  }
}

export const fiveLionsEngine = new FiveLionsEngine();
