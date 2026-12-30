import type { WinTier } from '../../../core/types/game';
import {
  BRONZE_COIN_VALUES,
  CLOVER_MULTIPLIERS,
  GOLD_COIN_VALUES,
  LE_BANDIT_COLS,
  LE_BANDIT_MATH_CONFIG,
  LE_BANDIT_MAX_WIN_MULT,
  LE_BANDIT_MIN_CLUSTER,
  LE_BANDIT_ROWS,
  SILVER_COIN_VALUES,
} from '../config/mathConfig';
import {
  getClusterPayoutMultiplier,
  LE_BANDIT_SYMBOLS,
  REGULAR_SYMBOL_IDS,
  type LeBanditBonusMode,
  type LeBanditRegularSymbolId,
  type LeBanditRevealId,
  type LeBanditSymbolId,
} from '../config/symbols';
import { roundCoinAmount } from '../../../core/roundCoins.ts';

export interface CellPos {
  col: number;
  row: number;
}

export interface WinningCluster {
  symbol: LeBanditRegularSymbolId;
  cells: CellPos[];
  payoutMult: number;
  payoutAmount: number;
}

export interface SuperCascadeStep {
  stepIndex: number;
  clusters: WinningCluster[];
  /** Cells in winning clusters -> become Golden Squares! */
  clusterCells: CellPos[];
  /** Extra non-cluster cells of the winning regular symbol type(s) removed by Super Cascade */
  superCascadeExtraCells: CellPos[];
  /** Union of all removed cells */
  removedCells: CellPos[];
  /** Golden Squares map after this cascade */
  goldenAfter: boolean[][];
  stepWin: number;
  cumulativeClusterWin: number;
  gridAfter: LeBanditSymbolId[][];
}

export interface RevealedItem {
  col: number;
  row: number;
  type: LeBanditRevealId;
  /** Coin value (bet mult) OR Clover multiplier (2..10) OR Pot initial value (0) */
  value: number;
}

export interface CloverActivation {
  col: number;
  row: number;
  multiplier: number;
  targets: {
    col: number;
    row: number;
    before: number;
    after: number;
  }[];
}

export interface PotCollection {
  col: number;
  row: number;
  sources: {
    col: number;
    row: number;
    type: LeBanditRevealId;
    value: number;
  }[];
  totalAfter: number;
}

export interface GoldenSquareCycle {
  cycleIndex: number;
  reveals: RevealedItem[];
  clovers: CloverActivation[];
  pots: PotCollection[];
  /** All surviving values visible on the grid at the end of this cycle (before potential re-spin) */
  remainingItems: { col: number; row: number; type: LeBanditRevealId; value: number }[];
  willRespin: boolean;
}

export interface GoldenFeatureResult {
  rainbowPos: CellPos;
  goldenCells: CellPos[];
  cycles: GoldenSquareCycle[];
  totalMultiplier: number;
  totalWin: number;
}

export interface LeBanditSpinOptions {
  baseBet: number;
  bonusMode?: LeBanditBonusMode | null;
  /** Before the current spin, including any prior extensions or upgrades. */
  bonusProgress?: { remaining: number; rainbowSeen: boolean };
  bonusHunt?: boolean;
  rainbowFeature?: boolean;
  forcedScatters?: 3 | 4 | 5;
  /** Persistent Golden Squares carried in from prior Free Spin */
  incomingGoldenSquares?: boolean[][];
}

export interface LeBanditSpinResult {
  initialGrid: LeBanditSymbolId[][];
  finalGrid: LeBanditSymbolId[][];
  cascades: SuperCascadeStep[];
  goldenFeature: GoldenFeatureResult | null;
  /** Golden squares that persist into the NEXT spin (during Free Spins) */
  outgoingGoldenSquares: boolean[][];
  scatterCount: number;
  scatterPositions: CellPos[];
  triggeredBonus: LeBanditBonusMode | null;
  retriggerSpins: number;
  upgradedToGlitters: boolean;
  clusterTotalWin: number;
  goldenTotalWin: number;
  totalWin: number;
  totalMultiplier: number;
  cappedAtMaxWin: boolean;
  winTier: WinTier;
}

function roundCoins(n: number): number {
  return roundCoinAmount(n);
}

export function createEmptyGoldenMatrix(): boolean[][] {
  return Array.from({ length: LE_BANDIT_COLS }, () =>
    new Array<boolean>(LE_BANDIT_ROWS).fill(false)
  );
}

export function cloneGoldenMatrix(m: boolean[][]): boolean[][] {
  return m.map((col) => col.slice());
}

function cloneGrid(g: LeBanditSymbolId[][]): LeBanditSymbolId[][] {
  return g.map((col) => col.slice());
}

function cellKey(col: number, row: number): string {
  return `${col}:${row}`;
}

function pickWeightedIndex(weights: readonly number[], rng: () => number): number {
  let total = 0;
  for (let i = 0; i < weights.length; i++) total += weights[i];
  let r = rng() * total;
  for (let i = 0; i < weights.length; i++) {
    r -= weights[i];
    if (r < 0) return i;
  }
  return weights.length - 1;
}

const REG_AND_WILD_IDS: LeBanditSymbolId[] = [...REGULAR_SYMBOL_IDS, 'wild'];

export class LeBanditEngine {
  private readonly rng: () => number;
  private readonly baseWeights: number[];
  private readonly regularWeights: number[];
  private readonly fsWeights: number[];

  constructor(rng: () => number = Math.random) {
    this.rng = rng;
    this.baseWeights = REG_AND_WILD_IDS.map((id) => LE_BANDIT_SYMBOLS[id].baseWeight);
    this.regularWeights = REG_AND_WILD_IDS.map((id) =>
      id === 'wild' ? LE_BANDIT_MATH_CONFIG.ordinaryWildWeight : LE_BANDIT_SYMBOLS[id].baseWeight
    );
    this.fsWeights = REG_AND_WILD_IDS.map((id) => LE_BANDIT_SYMBOLS[id].freeSpinWeight);
  }

  private pickRegularOrWild(inFreeSpins: boolean, ordinary: boolean): LeBanditSymbolId {
    const w = inFreeSpins ? this.fsWeights : ordinary ? this.regularWeights : this.baseWeights;
    return REG_AND_WILD_IDS[pickWeightedIndex(w, this.rng)];
  }

  public generateIdleGrid(): LeBanditSymbolId[][] {
    // Representative charming Parisian 6x5 showcase grid on initial load
    const showcase: LeBanditSymbolId[][] = [
      ['ace', 'cheese', 'king', 'baguettes', 'scatter'],
      ['tophat', 'jack', 'queen', 'beer', 'ten'],
      ['king', 'wild', 'tophat', 'queen', 'cheese'],
      ['beer', 'queen', 'baguettes', 'jack', 'ten'],
      ['rainbow', 'tophat', 'wild', 'trap', 'ace'],
      ['baguettes', 'tophat', 'beer', 'ten', 'trap'],
    ];
    return cloneGrid(showcase);
  }

  private drawScatterCount(opts: LeBanditSpinOptions): number {
    if (opts.forcedScatters) return opts.forcedScatters;
    // Rainbow FeatureSpins focuses on Rainbows & Golden Squares (no bonus trigger)
    if (opts.rainbowFeature) return 0;

    if (opts.bonusMode) {
      // Free Spins retrigger check (2 FS = +2, 3 FS = +4, 4 FS = +4 + upgrade)
      const p = LE_BANDIT_MATH_CONFIG.fsRetriggerProbs;
      const r = this.rng();
      if (r < p.s4) return 4;
      if (r < p.s4 + p.s3) return 3;
      if (r < p.s4 + p.s3 + p.s2) return 2;
      return this.rng() < 0.14 ? 1 : 0;
    }

    const mult = opts.bonusHunt ? LE_BANDIT_MATH_CONFIG.bonusHuntScatterMultiplier : 1.0;
    const p = LE_BANDIT_MATH_CONFIG.baseScatterProbs;
    const p5 = p.s5 * mult;
    const p4 = p.s4 * mult;
    const p3 = p.s3 * mult;
    const r = this.rng();
    if (r < p5) return 5;
    if (r < p5 + p4) return 4;
    if (r < p5 + p4 + p3) return 3;
    if (r < p5 + p4 + p3 + p.s2) return 2;
    if (r < p5 + p4 + p3 + p.s2 + p.s1) return 1;
    return 0;
  }

  private shouldSpawnRainbow(opts: LeBanditSpinOptions, scatterCount: number): boolean {
    if (opts.forcedScatters) return false;
    if (opts.rainbowFeature) return true;
    if (opts.bonusMode === 'treasure_rainbow') return true;
    if (opts.bonusMode) {
      const progress = opts.bonusProgress;
      // Two or more scatters extend the session, so this is not its last spin.
      if (progress?.remaining === 1 && !progress.rainbowSeen && scatterCount < 2) return true;
      return this.rng() < (opts.bonusMode === 'luck_of_the_bandit'
        ? LE_BANDIT_MATH_CONFIG.rainbowChanceLuck
        : LE_BANDIT_MATH_CONFIG.rainbowChanceGlitters);
    }
    return this.rng() < LE_BANDIT_MATH_CONFIG.rainbowChanceBase;
  }

  private generateInitialGrid(opts: LeBanditSpinOptions): LeBanditSymbolId[][] {
    const inFs = Boolean(opts.bonusMode);
    const grid: LeBanditSymbolId[][] = Array.from({ length: LE_BANDIT_COLS }, () =>
      Array.from({ length: LE_BANDIT_ROWS }, () => this.pickRegularOrWild(inFs, !opts.rainbowFeature && !opts.forcedScatters))
    );

    const usedCells = new Set<string>();

    // Rainbow FeatureSpins: guarantee a vibrant 5-symbol winning cluster + protected cells so Rainbow NEVER breaks it!
    if (opts.rainbowFeature) {
      const sym = REGULAR_SYMBOL_IDS[Math.floor(this.rng() * REGULAR_SYMBOL_IDS.length)];
      const startCol = Math.floor(this.rng() * 4);
      const startRow = Math.floor(this.rng() * 3);
      const clusterCoords: CellPos[] = [
        { col: startCol, row: startRow },
        { col: startCol + 1, row: startRow },
        { col: startCol + 2, row: startRow },
        { col: startCol + 1, row: startRow + 1 },
        { col: startCol + 2, row: startRow + 1 },
      ];
      for (const pos of clusterCoords) {
        grid[pos.col][pos.row] = sym;
        usedCells.add(cellKey(pos.col, pos.row));
      }
    }

    // Place exact Scatters (at most 1 per column)
    const scatterCount = this.drawScatterCount(opts);
    const availableCols = [0, 1, 2, 3, 4, 5];
    for (let i = availableCols.length - 1; i > 0; i--) {
      const j = Math.floor(this.rng() * (i + 1));
      const tmp = availableCols[i];
      availableCols[i] = availableCols[j];
      availableCols[j] = tmp;
    }
    for (let i = 0; i < Math.min(scatterCount, LE_BANDIT_COLS); i++) {
      const c = availableCols[i];
      const r = Math.floor(this.rng() * LE_BANDIT_ROWS);
      grid[c][r] = 'scatter';
      usedCells.add(cellKey(c, r));
    }

    // Place at most 1 Rainbow on an unoccupied cell (outside guaranteed cluster & scatters)
    if (this.shouldSpawnRainbow(opts, scatterCount)) {
      const candidates: CellPos[] = [];
      for (let c = 0; c < LE_BANDIT_COLS; c++) {
        for (let r = 0; r < LE_BANDIT_ROWS; r++) {
          if (!usedCells.has(cellKey(c, r))) {
            candidates.push({ col: c, row: r });
          }
        }
      }
      if (candidates.length > 0) {
        const pick = candidates[Math.floor(this.rng() * candidates.length)];
        grid[pick.col][pick.row] = 'rainbow';
        usedCells.add(cellKey(pick.col, pick.row));
      }
    }

    return grid;
  }

  /**
   * Finds all orthogonal 5+ Cluster Pays on the 6x5 grid (Wilds substitute for any regular symbol).
   */
  public findWinningClusters(
    grid: LeBanditSymbolId[][],
    baseBet: number
  ): WinningCluster[] {
    const clusters: WinningCluster[] = [];
    const dirs: [number, number][] = [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
    ];

    for (const targetSym of REGULAR_SYMBOL_IDS) {
      const visited = Array.from({ length: LE_BANDIT_COLS }, () =>
        new Array<boolean>(LE_BANDIT_ROWS).fill(false)
      );

      for (let c = 0; c < LE_BANDIT_COLS; c++) {
        for (let r = 0; r < LE_BANDIT_ROWS; r++) {
          if (visited[c][r]) continue;
          const s = grid[c][r];
          if (s !== targetSym && s !== 'wild') continue;

          // BFS connected component for targetSym + wild
          const queue: CellPos[] = [{ col: c, row: r }];
          visited[c][r] = true;
          const comp: CellPos[] = [];
          let hasRegular = false;

          while (queue.length > 0) {
            const cur = queue.pop()!;
            comp.push(cur);
            if (grid[cur.col][cur.row] === targetSym) hasRegular = true;

            for (const [dc, dr] of dirs) {
              const nc = cur.col + dc;
              const nr = cur.row + dr;
              if (nc < 0 || nc >= LE_BANDIT_COLS || nr < 0 || nr >= LE_BANDIT_ROWS) continue;
              if (visited[nc][nr]) continue;
              const ns = grid[nc][nr];
              if (ns === targetSym || ns === 'wild') {
                visited[nc][nr] = true;
                queue.push({ col: nc, row: nr });
              }
            }
          }

          if (comp.length >= LE_BANDIT_MIN_CLUSTER && hasRegular) {
            const payoutMult = getClusterPayoutMultiplier(targetSym, comp.length);
            clusters.push({
              symbol: targetSym,
              cells: comp,
              payoutMult,
              payoutAmount: roundCoins(baseBet * payoutMult),
            });
          }
        }
      }
    }

    return clusters;
  }

  private rollRevealItem(noBronze: boolean, integerCoins: boolean, rainbowFeature = false): { type: LeBanditRevealId; value: number } {
    const wObj = noBronze
      ? LE_BANDIT_MATH_CONFIG.revealWeightsNoBronze
      : rainbowFeature ? LE_BANDIT_MATH_CONFIG.revealWeightsRainbow
      : integerCoins ? LE_BANDIT_MATH_CONFIG.revealWeightsStandard
      : LE_BANDIT_MATH_CONFIG.revealWeightsBase;
    const types: LeBanditRevealId[] = [
      'coin_bronze',
      'coin_silver',
      'coin_gold',
      'clover',
      'pot',
    ];
    const weights = types.map((t) => wObj[t]);
    const type = types[pickWeightedIndex(weights, this.rng)];

    if (type === 'coin_bronze') {
      const idx = pickWeightedIndex(
        integerCoins ? LE_BANDIT_MATH_CONFIG.bonusBronzeWeights : LE_BANDIT_MATH_CONFIG.bronzeWeights,
        this.rng
      );
      return { type, value: BRONZE_COIN_VALUES[idx] };
    }
    if (type === 'coin_silver') {
      const idx = pickWeightedIndex(LE_BANDIT_MATH_CONFIG.silverWeights, this.rng);
      return { type, value: SILVER_COIN_VALUES[idx] };
    }
    if (type === 'coin_gold') {
      const idx = pickWeightedIndex(LE_BANDIT_MATH_CONFIG.goldWeights, this.rng);
      return { type, value: GOLD_COIN_VALUES[idx] };
    }
    if (type === 'clover') {
      const idx = pickWeightedIndex(LE_BANDIT_MATH_CONFIG.cloverWeights, this.rng);
      return { type, value: CLOVER_MULTIPLIERS[idx] };
    }
    return { type: 'pot', value: 0 };
  }

  /**
   * Resolves the signature Le Bandit Golden Squares activation sequence triggered by Rainbow:
   * 1. Reveal Coins (Bronze/Silver/Gold), Clovers (2x-10x) & Pots of Gold on all open Golden Squares.
   * 2. Each Clover activates & multiplies all adjacent (8-neighbor) Coins & Pots of Gold (>0).
   * 3. Pots activate ONE AT A TIME in FIFO reading order (top-to-bottom, left-to-right):
   *    - The active Pot absorbs all visible Coins + any prior Pot with value > 0.
   *    - Any other waiting Pots stay visible on the grid (locked at 0) until their turn.
   * 4. After a Pot activates, all open (non-Pot) Golden Squares reactivate for a fresh round of
   *    coins before the next waiting Pot (or any newly revealed Pot) activates, looping until no
   *    waiting Pots remain or no open Golden Squares are left.
   * 5. Sum all visible Coin & Pot values * baseBet.
   */
  private resolveGoldenSquaresFeature(
    goldenMatrix: boolean[][],
    rainbowPos: CellPos,
    baseBet: number,
    noBronze: boolean,
    integerCoins: boolean,
    rainbowFeature = false
  ): GoldenFeatureResult {
    // Collect Golden Squares ordered top-to-bottom, left-to-right (row 0..4, col 0..5)
    const goldenCells: CellPos[] = [];
    for (let r = 0; r < LE_BANDIT_ROWS; r++) {
      for (let c = 0; c < LE_BANDIT_COLS; c++) {
        if (goldenMatrix[c][r]) goldenCells.push({ col: c, row: r });
      }
    }

    // Track active board items across cycles (both collected and waiting Pots stay locked in place)
    const board = new Map<string, { col: number; row: number; type: LeBanditRevealId; value: number }>();
    const lockedPotKeys = new Set<string>();
    const pendingPots: CellPos[] = [];
    const cycles: GoldenSquareCycle[] = [];
    const maxCycles = Math.max(12, goldenCells.length + 1);

    for (let cycleIndex = 0; cycleIndex < maxCycles; cycleIndex++) {
      // Step 1: Reveal all Golden Squares NOT holding a locked Pot (collected or waiting)
      const reveals: RevealedItem[] = [];
      const newClovers: { col: number; row: number; multiplier: number }[] = [];

      for (const cell of goldenCells) {
        const key = cellKey(cell.col, cell.row);
        if (lockedPotKeys.has(key)) continue;

        const rolled = this.rollRevealItem(noBronze, integerCoins, rainbowFeature);
        const item: RevealedItem = {
          col: cell.col,
          row: cell.row,
          type: rolled.type,
          value: rolled.value,
        };
        reveals.push(item);

        if (rolled.type === 'clover') {
          newClovers.push({ col: cell.col, row: cell.row, multiplier: rolled.value });
        } else if (rolled.type === 'pot') {
          board.set(key, { col: cell.col, row: cell.row, type: 'pot', value: 0 });
          lockedPotKeys.add(key);
          pendingPots.push({ col: cell.col, row: cell.row });
        } else {
          board.set(key, { col: cell.col, row: cell.row, type: rolled.type, value: rolled.value });
        }
      }

      // Step 2: Activate Clovers (top-to-bottom, left-to-right), multiplying all 8 adjacent Coins & Pots (>0)
      const cloverActs: CloverActivation[] = [];
      for (const clv of newClovers) {
        const targets: CloverActivation['targets'] = [];
        for (let dr = -1; dr <= 1; dr++) {
          for (let dc = -1; dc <= 1; dc++) {
            if (dc === 0 && dr === 0) continue;
            const nc = clv.col + dc;
            const nr = clv.row + dr;
            if (nc < 0 || nc >= LE_BANDIT_COLS || nr < 0 || nr >= LE_BANDIT_ROWS) continue;
            const tKey = cellKey(nc, nr);
            const target = board.get(tKey);
            if (!target || target.value <= 0) continue;
            const before = target.value;
            const after = roundCoins(before * clv.multiplier);
            target.value = after;
            targets.push({ col: nc, row: nr, before, after });
          }
        }
        cloverActs.push({
          col: clv.col,
          row: clv.row,
          multiplier: clv.multiplier,
          targets,
        });
      }

      // Step 3: Activate AT MOST ONE Pot in this cycle (FIFO reading order).
      // Any additional queued Pots stay visible on the board and activate after the next coin round.
      const potActs: PotCollection[] = [];
      if (pendingPots.length > 0) {
        const potPos = pendingPots.shift()!;
        const potKey = cellKey(potPos.col, potPos.row);
        const potItem = board.get(potKey);
        if (potItem) {
          const sources: PotCollection['sources'] = [];
          let collected = potItem.value;
          const keysToDelete: string[] = [];

          // Gather all visible Coins AND all other Pots with value > 0 (top-to-bottom, left-to-right)
          for (let r = 0; r < LE_BANDIT_ROWS; r++) {
            for (let c = 0; c < LE_BANDIT_COLS; c++) {
              const k = cellKey(c, r);
              if (k === potKey) continue;
              const item = board.get(k);
              if (!item || item.value <= 0) continue;
              sources.push({ col: c, row: r, type: item.type, value: item.value });
              collected = roundCoins(collected + item.value);
              if (item.type === 'pot') {
                // Earlier pot's total has been transferred into this pot (stays locked at 0 so no double-count)
                item.value = 0;
              } else {
                keysToDelete.push(k);
              }
            }
          }

          for (const k of keysToDelete) board.delete(k);
          potItem.value = collected;

          potActs.push({
            col: potPos.col,
            row: potPos.row,
            sources,
            totalAfter: collected,
          });
        }
      }

      const remainingItems = Array.from(board.values()).map((x) => ({ ...x }));
      const hasOpenSquares = goldenCells.some((c) => !lockedPotKeys.has(cellKey(c.col, c.row)));
      const willRespin = potActs.length > 0 && hasOpenSquares && cycleIndex < maxCycles - 1;

      cycles.push({
        cycleIndex,
        reveals,
        clovers: cloverActs,
        pots: potActs,
        remainingItems,
        willRespin,
      });

      if (!willRespin) break;
    }

    // Step 5: Sum all remaining visible Coins & Pots of Gold
    let totalMult = 0;
    for (const item of board.values()) {
      totalMult = roundCoins(totalMult + item.value);
    }

    return {
      rainbowPos,
      goldenCells,
      cycles,
      totalMultiplier: totalMult,
      totalWin: roundCoins(totalMult * baseBet),
    };
  }

  public spin(opts: LeBanditSpinOptions): LeBanditSpinResult {
    const inFs = Boolean(opts.bonusMode);
    const initialGrid = this.generateInitialGrid(opts);
    const grid = cloneGrid(initialGrid);

    const goldenMatrix = opts.incomingGoldenSquares
      ? cloneGoldenMatrix(opts.incomingGoldenSquares)
      : createEmptyGoldenMatrix();

    const cascades: SuperCascadeStep[] = [];
    let clusterTotalWin = 0;

    // Super Cascade Loop
    for (let stepIndex = 0; stepIndex < 30; stepIndex++) {
      const clusters = this.findWinningClusters(grid, opts.baseBet);
      if (clusters.length === 0) break;

      const clusterCellMap = new Map<string, CellPos>();
      const winningTypes = new Set<LeBanditRegularSymbolId>();
      let stepWin = 0;

      for (const cl of clusters) {
        winningTypes.add(cl.symbol);
        stepWin = roundCoins(stepWin + cl.payoutAmount);
        for (const pos of cl.cells) {
          clusterCellMap.set(cellKey(pos.col, pos.row), pos);
          // Mark winning cluster cell as a Golden Square!
          goldenMatrix[pos.col][pos.row] = true;
        }
      }

      // SUPER CASCADE: also remove EVERY regular symbol of the winning symbol type(s) on the entire grid!
      const extraCells: CellPos[] = [];
      const removedSet = new Set<string>(clusterCellMap.keys());

      for (let c = 0; c < LE_BANDIT_COLS; c++) {
        for (let r = 0; r < LE_BANDIT_ROWS; r++) {
          const k = cellKey(c, r);
          if (removedSet.has(k)) continue;
          const s = grid[c][r];
          if (s !== 'wild' && s !== 'scatter' && s !== 'rainbow' && winningTypes.has(s)) {
            removedSet.add(k);
            extraCells.push({ col: c, row: r });
          }
        }
      }

      const clusterCells = Array.from(clusterCellMap.values());
      const removedCells = [...clusterCells, ...extraCells];
      clusterTotalWin = roundCoins(clusterTotalWin + stepWin);

      // Apply gravity & refill from top
      for (let c = 0; c < LE_BANDIT_COLS; c++) {
        const survivors: LeBanditSymbolId[] = [];
        for (let r = 0; r < LE_BANDIT_ROWS; r++) {
          if (!removedSet.has(cellKey(c, r))) {
            survivors.push(grid[c][r]);
          }
        }
        const missing = LE_BANDIT_ROWS - survivors.length;
        const fresh: LeBanditSymbolId[] = [];
        for (let i = 0; i < missing; i++) {
          fresh.push(this.pickRegularOrWild(inFs, !opts.rainbowFeature && !opts.forcedScatters));
        }
        grid[c] = [...fresh, ...survivors];
      }

      cascades.push({
        stepIndex,
        clusters,
        clusterCells,
        superCascadeExtraCells: extraCells,
        removedCells,
        goldenAfter: cloneGoldenMatrix(goldenMatrix),
        stepWin,
        cumulativeClusterWin: clusterTotalWin,
        gridAfter: cloneGrid(grid),
      });
    }

    // Check if Rainbow is on the final grid AND there is at least 1 Golden Square
    let rainbowPos: CellPos | null = null;
    let hasGoldenSquare = false;
    const scatterPositions: CellPos[] = [];

    for (let c = 0; c < LE_BANDIT_COLS; c++) {
      for (let r = 0; r < LE_BANDIT_ROWS; r++) {
        if (grid[c][r] === 'rainbow' && !rainbowPos) {
          rainbowPos = { col: c, row: r };
        }
        if (grid[c][r] === 'scatter') {
          scatterPositions.push({ col: c, row: r });
        }
        if (goldenMatrix[c][r]) {
          hasGoldenSquare = true;
        }
      }
    }

    // Defensive invariant for Rainbow FeatureSpins: guarantee at least 1 visible Rainbow
    // on the final grid and at least 1 active Golden Square so the reveal feature NEVER fails silently.
    if (opts.rainbowFeature) {
      if (!rainbowPos) {
        grid[0][0] = 'rainbow';
        rainbowPos = { col: 0, row: 0 };
      }
      if (!hasGoldenSquare) {
        goldenMatrix[0][0] = true;
        hasGoldenSquare = true;
      }
    }

    let goldenFeature: GoldenFeatureResult | null = null;
    if (rainbowPos && hasGoldenSquare) {
      const noBronze = opts.bonusMode === 'treasure_rainbow';
      goldenFeature = this.resolveGoldenSquaresFeature(
        goldenMatrix,
        rainbowPos,
        opts.baseBet,
        noBronze,
        inFs || Boolean(opts.rainbowFeature),
        opts.rainbowFeature
      );
    }

    // Determine Golden Squares persistence into next spin
    let outgoingGoldenSquares: boolean[][];
    if (!opts.bonusMode) {
      // Base game: always reset after spin
      outgoingGoldenSquares = createEmptyGoldenMatrix();
    } else if (opts.bonusMode === 'luck_of_the_bandit') {
      // Luck of the Bandit: persist UNTIL activated by Rainbow!
      outgoingGoldenSquares = goldenFeature
        ? createEmptyGoldenMatrix()
        : cloneGoldenMatrix(goldenMatrix);
    } else {
      // All That Glitters Is Gold & Treasure at the End of the Rainbow: PERMANENT!
      outgoingGoldenSquares = cloneGoldenMatrix(goldenMatrix);
    }

    // Bonus triggers & Free Spins retriggers
    const scatterCount = scatterPositions.length;
    let triggeredBonus: LeBanditBonusMode | null = null;
    let retriggerSpins = 0;
    let upgradedToGlitters = false;

    if (!opts.bonusMode) {
      if (scatterCount >= 5) triggeredBonus = 'treasure_rainbow';
      else if (scatterCount === 4) triggeredBonus = 'all_that_glitters';
      else if (scatterCount === 3) triggeredBonus = 'luck_of_the_bandit';
    } else {
      if (scatterCount >= 4) {
        retriggerSpins = 4;
        if (opts.bonusMode === 'luck_of_the_bandit') {
          upgradedToGlitters = true;
        }
      } else if (scatterCount === 3) {
        retriggerSpins = 4;
      } else if (scatterCount === 2) {
        retriggerSpins = 2;
      }
    }

    const goldenTotalWin = goldenFeature ? goldenFeature.totalWin : 0;
    const rawTotalWin = roundCoins(clusterTotalWin + goldenTotalWin);
    const maxCap = roundCoins(opts.baseBet * LE_BANDIT_MAX_WIN_MULT);
    const cappedAtMaxWin = rawTotalWin >= maxCap;
    const totalWin = Math.min(rawTotalWin, maxCap);
    const totalMultiplier = opts.baseBet > 0 ? roundCoins(totalWin / opts.baseBet) : 0;

    let winTier: WinTier = 'none';
    if (totalMultiplier >= 100) winTier = 'sensational';
    else if (totalMultiplier >= 40) winTier = 'mega';
    else if (totalMultiplier >= 15) winTier = 'big';
    else if (totalWin > 0) winTier = 'normal';

    return {
      initialGrid,
      finalGrid: grid,
      cascades,
      goldenFeature,
      outgoingGoldenSquares,
      scatterCount,
      scatterPositions,
      triggeredBonus,
      retriggerSpins,
      upgradedToGlitters,
      clusterTotalWin,
      goldenTotalWin,
      totalWin,
      totalMultiplier,
      cappedAtMaxWin,
      winTier,
    };
  }
}

export const leBanditEngine = new LeBanditEngine();
