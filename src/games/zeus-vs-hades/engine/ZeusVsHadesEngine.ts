import { SeededPRNG } from '../../../core/rng/prng';
import type { WinTier } from '../../../core/types/game';
import {
  ZVH_COLS,
  ZVH_FREE_SPINS_COUNT,
  ZVH_MATH_PROFILES,
  ZVH_MAX_WIN_MULT,
  ZVH_PAYLINES,
  ZVH_ROWS,
  type WeightedEntry,
} from '../config/mathConfig';
import {
  ZVH_SYMBOLS,
  type GodMode,
  type PayingSymbolId,
  type ZvhSymbolId,
} from '../config/symbols';

const defaultRng = new SeededPRNG();

export interface StickyExpandingWild {
  col: number;
  multiplier: number;
  winner: GodMode;
}

export interface ExpandingWildEvent {
  col: number;
  landedRow: number;
  multiplier: number;
  winner: GodMode;
}

export interface PaylineWin {
  lineIndex: number;
  symbol: PayingSymbolId;
  count: 3 | 4 | 5;
  positions: { col: number; row: number }[];
  baseWin: number;
  appliedMultiplier: number;
  finalWin: number;
}

export interface ZvhSpinOptions {
  baseBet: number;
  mode: GodMode;
  isFreeSpin?: boolean;
  /** Existing sticky Expanding Wilds keyed by col (0..4) during Free Spins */
  stickyWilds?: Partial<Record<number, StickyExpandingWild>>;
  /** Force 3 Scatters on reels 1, 3, 5 (Bonus Buy) */
  forceScatters?: boolean;
  /** Super Free Spins first spin guarantee: force at least 1 Expanding Wild */
  forceExpandingWild?: boolean;
  superSession?: boolean;
}

export interface ZvhSpinResult {
  mode: GodMode;
  /** Raw landed 5x5 symbol grid before Expanding Wild expansion (`grid[col][row]`) */
  rawGrid: ZvhSymbolId[][];
  /** New Expanding Wild battles triggered on THIS spin */
  newExpandingWilds: ExpandingWildEvent[];
  /** All active full-reel Expanding Wilds on this spin (existing sticky + newly expanded) */
  activeExpandingWilds: Partial<Record<number, StickyExpandingWild>>;
  /** All winning paylines evaluated left-to-right across the 15 fixed lines */
  lineWins: PaylineWin[];
  /** Scatter positions (reels 0, 2, 4) */
  scatterPositions: { col: number; row: number }[];
  /** True when 3 Scatters land in Base Game (awards 10 Free Spins, no retrigger) */
  triggeredFreeSpins: boolean;
  awardedFreeSpins: number;
  totalWin: number;
  winMultiplier: number;
  winTier: WinTier;
  cappedAtMaxWin: boolean;
}

const SCATTER_COLS = [0, 2, 4] as const;

function pickWeighted<T>(engineRng: SeededPRNG, entries: WeightedEntry<T>[]): T {
  let total = 0;
  for (let i = 0; i < entries.length; i++) total += entries[i].weight;
  let roll = engineRng.next() * total;
  for (let i = 0; i < entries.length; i++) {
    roll -= entries[i].weight;
    if (roll <= 0) return entries[i].value;
  }
  return entries[entries.length - 1].value;
}

function pickSymbolFromWeights(
  engineRng: SeededPRNG,
  weights: Record<Exclude<ZvhSymbolId, 'scatter' | 'exp_wild'>, number>
): Exclude<ZvhSymbolId, 'scatter' | 'exp_wild'> {
  const keys = Object.keys(weights) as Exclude<ZvhSymbolId, 'scatter' | 'exp_wild'>[];
  let total = 0;
  for (let i = 0; i < keys.length; i++) total += weights[keys[i]];
  let roll = engineRng.next() * total;
  for (let i = 0; i < keys.length; i++) {
    const k = keys[i];
    roll -= weights[k];
    if (roll <= 0) return k;
  }
  return keys[keys.length - 1];
}

function classifyWinTier(mult: number): WinTier {
  if (mult <= 0) return 'none';
  if (mult >= 100) return 'sensational';
  if (mult >= 40) return 'mega';
  if (mult >= 15) return 'big';
  return 'normal';
}

/**
 * Pure 5x5 15-Payline Mathematical Engine for "Zeus vs Hades – Gods of War".
 * Faithful to Pragmatic Play's dual-mode Olympus/Hades mechanics:
 * - 15 fixed paylines evaluated left-to-right (3, 4, or 5 matching symbols)
 * - Regular Wild substitutes for all paying symbols (20x for 5)
 * - Expanding Wilds expand to cover the entire reel, fight Zeus vs Hades for a 2x..100x multiplier
 * - Multiple Expanding Wilds on the same winning line ADD their multipliers together
 * - 3 Scatters on Reels 1, 3, 5 trigger 10 Free Spins (no retrigger) with STICKY Expanding Wilds
 * - Max win cap: 15,000x base bet
 */
export class ZeusVsHadesEngine {
  private readonly rng: SeededPRNG;

  constructor(rng = defaultRng) {
    this.rng = rng;
  }

  public generateIdleGrid(mode: GodMode): ZvhSymbolId[][] {
    const profile = ZVH_MATH_PROFILES[mode];
    const grid: ZvhSymbolId[][] = [];
    for (let c = 0; c < ZVH_COLS; c++) {
      const col: ZvhSymbolId[] = [];
      for (let r = 0; r < ZVH_ROWS; r++) {
        col.push(pickSymbolFromWeights(this.rng, profile.baseReelWeights));
      }
      grid.push(col);
    }
    // Showcase iconic Zeus/Hades god & scatter nicely on initial idle board
    grid[0][0] = 'god';
    grid[1][2] = 'beast';
    grid[2][2] = 'exp_wild';
    grid[3][1] = 'bird';
    grid[4][0] = 'scatter';
    return grid;
  }

  public spin(opts: ZvhSpinOptions): ZvhSpinResult {
    const engineRng = this.rng;
    const {
      baseBet,
      mode,
      isFreeSpin = false,
      stickyWilds = {},
      forceScatters = false,
      forceExpandingWild = false,
    } = opts;

    const profile = ZVH_MATH_PROFILES[mode];
    const weights = isFreeSpin ? profile.fsReelWeights : profile.baseReelWeights;
    const multTable = isFreeSpin ? profile.fsMultWeights : profile.baseMultWeights;

    // 1. Fill base 5x5 reel grid
    const rawGrid: ZvhSymbolId[][] = [];
    for (let c = 0; c < ZVH_COLS; c++) {
      const col: ZvhSymbolId[] = [];
      for (let r = 0; r < ZVH_ROWS; r++) {
        col.push(pickSymbolFromWeights(engineRng, weights));
      }
      rawGrid.push(col);
    }

    // 2. Determine active sticky Expanding Wilds (Free Spins only)
    const activeExpandingWilds: Partial<Record<number, StickyExpandingWild>> = {};
    if (isFreeSpin) {
      for (let c = 0; c < ZVH_COLS; c++) {
        const st = stickyWilds[c];
        if (st) activeExpandingWilds[c] = { ...st };
      }
    }

    // 3. Roll Scatters on reels 0, 2, 4 (Base Game ONLY — no retrigger in Free Spins!)
    const scatterPositions: { col: number; row: number }[] = [];
    const scatterColsSet = new Set<number>();
    if (!isFreeSpin) {
      for (const c of SCATTER_COLS) {
        const landed = forceScatters || engineRng.next() < profile.scatterChancePerEligibleReel;
        if (landed) {
          const row = Math.floor(engineRng.next() * ZVH_ROWS);
          rawGrid[c][row] = 'scatter';
          scatterPositions.push({ col: c, row });
          scatterColsSet.add(c);
        }
      }
    }

    // 4. Roll Expanding Wilds on non-sticky reels (skip scatter cell if reel has scatter)
    // A new expanding wild changes the odds for the remaining reels on this same spin.
    let stickyCount = Object.keys(activeExpandingWilds).length;
    const superSpin = opts.superSession || forceExpandingWild;
    const chances = superSpin ? profile.superWildChances : profile.fsWildChances;
    const [first, second, superSecond] = profile.leadingReelFactors;
    const newExpandingWilds: ExpandingWildEvent[] = [];

    for (let c = 0; c < ZVH_COLS; c++) {
      if (activeExpandingWilds[c]) continue;
      // On forced-scatter bonus buy spins, keep reels clean so 3 scatters shine dramatically
      if (forceScatters) continue;
      let expChance = isFreeSpin ? chances[stickyCount] : profile.baseExpWildChancePerReel;
      if (isFreeSpin && c < 3) {
        if (stickyCount === 0 && !superSpin) expChance *= first;
        if (stickyCount === 1) expChance *= superSpin ? superSecond : second;
      }
      if (engineRng.next() < expChance) {
        // Avoid overwriting a Scatter on the same reel (if reel already has Scatter, don't expand over it!)
        if (scatterColsSet.has(c)) continue;
        stickyCount++;
        const row = Math.floor(engineRng.next() * ZVH_ROWS);
        rawGrid[c][row] = 'exp_wild';
        const mult = pickWeighted(engineRng, multTable);
        // Visually flavor winner: higher chance of active mode god winning, or fierce upset!
        const winner: GodMode =
          engineRng.next() < 0.62 ? mode : mode === 'olympus' ? 'hades' : 'olympus';
        const ev: ExpandingWildEvent = { col: c, landedRow: row, multiplier: mult, winner };
        newExpandingWilds.push(ev);
        activeExpandingWilds[c] = { col: c, multiplier: mult, winner };
      }
    }

    // Super Free Spins Spin #1 guarantee: at least 1 Expanding Wild MUST land!
    if (forceExpandingWild && newExpandingWilds.length === 0) {
      const openCols: number[] = [];
      for (let c = 0; c < ZVH_COLS; c++) {
        if (!activeExpandingWilds[c] && !scatterColsSet.has(c)) openCols.push(c);
      }
      if (openCols.length > 0) {
        const chosenCol = openCols[Math.floor(engineRng.next() * openCols.length)];
        const row = Math.floor(engineRng.next() * ZVH_ROWS);
        rawGrid[chosenCol][row] = 'exp_wild';
        const mult = pickWeighted(engineRng, multTable);
        const winner: GodMode =
          engineRng.next() < 0.65 ? mode : mode === 'olympus' ? 'hades' : 'olympus';
        const ev: ExpandingWildEvent = { col: chosenCol, landedRow: row, multiplier: mult, winner };
        newExpandingWilds.push(ev);
        activeExpandingWilds[chosenCol] = { col: chosenCol, multiplier: mult, winner };
      }
    }

    // 5. Evaluate all 15 Fixed Paylines left-to-right!
    const lineWins: PaylineWin[] = [];
    let rawTotalWin = 0;

    for (let lineIdx = 0; lineIdx < ZVH_PAYLINES.length; lineIdx++) {
      const pattern = ZVH_PAYLINES[lineIdx];
      const lineWin = this.evaluatePayline(lineIdx, pattern, rawGrid, activeExpandingWilds, baseBet);
      if (lineWin) {
        lineWins.push(lineWin);
        rawTotalWin += lineWin.finalWin;
      }
    }

    const maxCap = Math.round(baseBet * ZVH_MAX_WIN_MULT * 100) / 100;
    const cappedAtMaxWin = rawTotalWin >= maxCap;
    const totalWin = Math.round(Math.min(rawTotalWin, maxCap) * 100) / 100;
    const winMultiplier = baseBet > 0 ? totalWin / baseBet : 0;
    const triggeredFreeSpins = !isFreeSpin && scatterPositions.length >= 3;

    return {
      mode,
      rawGrid,
      newExpandingWilds,
      activeExpandingWilds,
      lineWins,
      scatterPositions,
      triggeredFreeSpins,
      awardedFreeSpins: triggeredFreeSpins ? ZVH_FREE_SPINS_COUNT : 0,
      totalWin,
      winMultiplier,
      winTier: classifyWinTier(winMultiplier),
      cappedAtMaxWin,
    };
  }

  private evaluatePayline(
    lineIndex: number,
    pattern: readonly [number, number, number, number, number],
    rawGrid: ZvhSymbolId[][],
    activeExpandingWilds: Partial<Record<number, StickyExpandingWild>>,
    baseBet: number
  ): PaylineWin | null {
    // Effective symbol at each reel on this payline (Expanding Wild covers whole reel as 'wild')
    const syms: ZvhSymbolId[] = [];
    for (let c = 0; c < ZVH_COLS; c++) {
      syms.push(activeExpandingWilds[c] ? 'wild' : rawGrid[c][pattern[c]]);
    }

    // Check pure leading Wilds run
    let wildRun = 0;
    while (wildRun < ZVH_COLS && syms[wildRun] === 'wild') wildRun++;

    // Find first non-wild paying symbol after leading wilds
    let targetSym: PayingSymbolId | null = null;
    if (wildRun < ZVH_COLS && syms[wildRun] !== 'scatter') {
      targetSym = syms[wildRun] as PayingSymbolId;
    }

    // Evaluate best match between (A) leading Wilds pay and (B) targetSym substituted pay
    let bestSymbol: PayingSymbolId | null = null;
    let bestCount = 0;
    let bestBaseMult = 0;

    if (wildRun >= 3) {
      const c = wildRun as 3 | 4 | 5;
      bestSymbol = 'wild';
      bestCount = wildRun;
      bestBaseMult = ZVH_SYMBOLS.wild.payouts[c];
    }

    if (targetSym) {
      let matchCount = 0;
      for (let c = 0; c < ZVH_COLS; c++) {
        if (syms[c] === targetSym || syms[c] === 'wild') {
          matchCount++;
        } else {
          break;
        }
      }
      if (matchCount >= 3) {
        const c = matchCount as 3 | 4 | 5;
        const payMult = ZVH_SYMBOLS[targetSym].payouts[c];
        if (payMult > bestBaseMult || (payMult === bestBaseMult && matchCount > bestCount)) {
          bestSymbol = targetSym;
          bestCount = matchCount;
          bestBaseMult = payMult;
        }
      }
    }

    if (!bestSymbol || bestCount < 3 || bestBaseMult <= 0) return null;

    // Sum Expanding Wild multipliers across all winning columns on this payline!
    let expMultSum = 0;
    const positions: { col: number; row: number }[] = [];
    for (let c = 0; c < bestCount; c++) {
      positions.push({ col: c, row: pattern[c] });
      const ew = activeExpandingWilds[c];
      if (ew) expMultSum += ew.multiplier;
    }

    const appliedMultiplier = expMultSum > 0 ? expMultSum : 1;
    const baseWin = Math.round(baseBet * bestBaseMult * 100) / 100;
    const finalWin = Math.round(baseWin * appliedMultiplier * 100) / 100;

    return {
      lineIndex,
      symbol: bestSymbol,
      count: bestCount as 3 | 4 | 5,
      positions,
      baseWin,
      appliedMultiplier,
      finalWin,
    };
  }
}

export const zeusVsHadesEngine = new ZeusVsHadesEngine();
