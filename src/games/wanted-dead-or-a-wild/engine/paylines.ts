import {
  GRID_COLS,
  GRID_ROWS,
  PAYLINES,
  getLinePayoutMultiplier,
  isRegularSymbol,
  type PayingSymbolId,
  type SymbolId,
} from '../config/symbols';
import { roundCoins } from './cap';
import type { Grid, GridPosition, LineWin } from './types';

export function cloneGrid(grid: Grid): Grid {
  return grid.map((col) => [...col]);
}

export interface EvaluatedLine {
  readonly lineIndex: number;
  readonly symbol: PayingSymbolId;
  readonly count: number;
  readonly positions: readonly GridPosition[];
  readonly payMultiplier: number;
}

/**
 * Evaluates a single payline left-to-right (reels 0..4), returning the highest-paying
 * combination of 3, 4, or 5 matching symbols (wild substitutes for all regular paying
 * symbols, never bonus scatters or unexpanded VS; 5 wilds pay 20×).
 */
export function evaluateSinglePayline(
  grid: Grid,
  lineIndex: number,
): EvaluatedLine | null {
  const rows = PAYLINES[lineIndex];
  const lineSymbols: SymbolId[] = [
    grid[0][rows[0]],
    grid[1][rows[1]],
    grid[2][rows[2]],
    grid[3][rows[3]],
    grid[4][rows[4]],
  ];

  // Count leading wilds from reel 0.
  let leadingWilds = 0;
  while (leadingWilds < GRID_COLS && lineSymbols[leadingWilds] === 'wild') {
    leadingWilds++;
  }

  let bestSymbol: PayingSymbolId | null = null;
  let bestCount = 0;
  let bestPay = 0;

  // Candidate 1: pure wild combination (only 5× wild pays 20× in Wanted Dead or a Wild).
  if (leadingWilds >= 3) {
    const wildPay = getLinePayoutMultiplier('wild', leadingWilds);
    if (wildPay > bestPay) {
      bestSymbol = 'wild';
      bestCount = leadingWilds;
      bestPay = wildPay;
    }
  }

  // Candidate 2: leading wilds (if any) substituting for the first regular paying symbol.
  if (leadingWilds < GRID_COLS) {
    const anchor = lineSymbols[leadingWilds];
    if (isRegularSymbol(anchor)) {
      let count = leadingWilds + 1;
      while (
        count < GRID_COLS &&
        (lineSymbols[count] === anchor || lineSymbols[count] === 'wild')
      ) {
        count++;
      }
      if (count >= 3) {
        const pay = getLinePayoutMultiplier(anchor, count);
        if (pay > bestPay) {
          bestSymbol = anchor;
          bestCount = count;
          bestPay = pay;
        }
      }
    }
  }

  if (bestSymbol === null || bestPay <= 0) return null;

  const positions: GridPosition[] = [];
  for (let col = 0; col < bestCount; col++) {
    positions.push({ col, row: rows[col] });
  }

  return {
    lineIndex,
    symbol: bestSymbol,
    count: bestCount,
    positions,
    payMultiplier: bestPay,
  };
}

/**
 * Evaluates all 15 fixed paylines on `grid`, applying additive VS multipliers from
 * expanded DuelReels™ that participate in each winning combination (reels 0 .. count-1).
 *
 * @param expandedReelMultipliers Map from reel index (0..4) to its active VS multiplier.
 */
export function evaluatePaylines(
  grid: Grid,
  baseBet: number,
  expandedReelMultipliers?: ReadonlyMap<number, number>,
): { lineWins: LineWin[]; rawTotalWin: number } {
  const lineWins: LineWin[] = [];
  let rawTotalWin = 0;

  for (let lineIndex = 0; lineIndex < PAYLINES.length; lineIndex++) {
    const match = evaluateSinglePayline(grid, lineIndex);
    if (!match) continue;

    const basePayout = roundCoins(baseBet * match.payMultiplier);
    let vsMultiplierSum = 0;
    if (expandedReelMultipliers && expandedReelMultipliers.size > 0) {
      for (let col = 0; col < match.count; col++) {
        const mult = expandedReelMultipliers.get(col);
        if (mult && mult > 0) {
          vsMultiplierSum += mult;
        }
      }
    }

    const effectiveMultiplier = vsMultiplierSum > 0 ? vsMultiplierSum : 1;
    const totalPayout = roundCoins(basePayout * effectiveMultiplier);
    rawTotalWin = roundCoins(rawTotalWin + totalPayout);

    lineWins.push({
      lineIndex: match.lineIndex,
      symbol: match.symbol,
      count: match.count,
      positions: match.positions,
      basePayout,
      vsMultiplierSum,
      effectiveMultiplier,
      totalPayout,
    });
  }

  return { lineWins, rawTotalWin };
}

/** Creates a column-major 5×5 grid filled by a callback. */
export function buildGrid(fill: (col: number, row: number) => SymbolId): Grid {
  const grid: Grid = [];
  for (let c = 0; c < GRID_COLS; c++) {
    const col: SymbolId[] = [];
    for (let r = 0; r < GRID_ROWS; r++) {
      col.push(fill(c, r));
    }
    grid.push(col);
  }
  return grid;
}
