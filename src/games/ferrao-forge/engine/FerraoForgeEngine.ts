import {
  BONUS_BUY_COST_MULT,
  FERRAO_FORGE_MATH_CONFIG,
  MAX_WIN_MULTIPLIER,
  PAYLINES,
  REEL_COUNT,
  ROW_COUNT,
  type FerraoForgeMathConfig,
  type FiveReelWeights,
  type ReelWeightTable,
} from '../config/mathConfig';
import {
  ALL_SYMBOLS,
  FREE_SPINS_RETRIGGER_AWARD,
  isRegularSymbol,
  REGULAR_SYMBOL_META,
  SCATTER_FREE_SPINS,
  SCATTER_PAYTABLE,
  type RegularSymbolId,
  type SymbolId,
} from '../config/symbols';
import { roundCoinAmount } from '../../../core/roundCoins.ts';

export interface CellPos {
  readonly col: number;
  readonly row: number;
}

/** Column-major 5x3 grid: grid[col][row] where col in 0..4 and row in 0..2 (0 = top). */
export type Grid = SymbolId[][];

/** Column-major 5x3 Hot Spot multiplier grid (0 = unmarked, >=1 = active Hot Spot multiplier). */
export type HotSpotGrid = number[][];

export interface LineWin {
  /** 1-based payline number (1..20). */
  readonly lineNumber: number;
  readonly symbol: RegularSymbolId;
  readonly count: 3 | 4 | 5;
  readonly positions: readonly CellPos[];
  /** Base paytable multiple (of total bet) before Hot Spot multipliers. */
  readonly baseMultiplier: number;
  /** Raw sum of Hot Spot multipliers on the winning cell positions. */
  readonly hotSpotSum: number;
  /** Effective Hot Spot multiplier applied to this line (1 when hotSpotSum === 0). */
  readonly effectiveMultiplier: number;
  /** Total win multiple for this line (baseMultiplier * effectiveMultiplier). */
  readonly winMultiplier: number;
  /** Monetary win for this line (baseBet * winMultiplier, rounded to cents). */
  readonly win: number;
}

export interface TumbleStep {
  readonly tumbleIndex: number;
  readonly gridBefore: Grid;
  readonly hotSpotsBefore: HotSpotGrid;
  readonly lineWins: readonly LineWin[];
  /** Unique cells that exploded in this tumble (each increments its Hot Spot by +1x). */
  readonly explodedPositions: readonly CellPos[];
  readonly hotSpotsAfter: HotSpotGrid;
  readonly gridAfter: Grid;
  readonly stepWinMult: number;
  readonly stepWin: number;
  readonly capped: boolean;
}

export interface ScatterResult {
  readonly count: number;
  readonly positions: readonly CellPos[];
  readonly winMult: number;
  readonly win: number;
  readonly freeSpinsAwarded: number;
}

export interface SpinOutcome {
  readonly mode: 'base' | 'free_spins';
  readonly spinIndex: number;
  readonly initialGrid: Grid;
  readonly finalGrid: Grid;
  readonly hotSpotsBefore: HotSpotGrid;
  readonly hotSpotsAfter: HotSpotGrid;
  readonly tumbles: readonly TumbleStep[];
  readonly scatter: ScatterResult;
  readonly totalWinMult: number;
  readonly totalWin: number;
  readonly maxWinReached: boolean;
}

export interface FreeSpinsSession {
  readonly initialFreeSpins: number;
  readonly spinsPlayed: number;
  readonly spinsDiscardedByCap: number;
  readonly retriggers: number;
  readonly spins: readonly SpinOutcome[];
  readonly finalHotSpots: HotSpotGrid;
  readonly totalWinMult: number;
  readonly totalWin: number;
  readonly maxWinReached: boolean;
}

export interface FerraoForgeRound {
  readonly seed: string;
  readonly baseBet: number;
  readonly buyBonus: boolean;
  readonly cost: number;
  readonly base: SpinOutcome;
  readonly freeSpins: FreeSpinsSession | null;
  readonly totalWinMult: number;
  readonly totalWin: number;
  readonly maxWinReached: boolean;
}

export interface SeededRng {
  next(): number;
}

export interface ResolveSpinOptions {
  readonly baseBet: number;
  readonly rng: SeededRng;
  readonly mode: 'base' | 'free_spins';
  readonly spinIndex?: number;
  readonly initialHotSpots?: HotSpotGrid;
  readonly forcedGrid?: Grid;
  readonly forcedBonusCount?: 3 | 4 | 5;
  /** Optional deterministic per-column bottom-to-top refill queues for unit testing. */
  readonly refillQueue?: readonly (readonly SymbolId[])[];
  readonly maxRemainingMult?: number;
  readonly config?: FerraoForgeMathConfig;
}

export interface ResolveRoundOptions {
  readonly baseBet: number;
  readonly seed: string;
  readonly buyBonus?: boolean;
  readonly config?: FerraoForgeMathConfig;
}

const EPSILON = 1e-9;

export function roundMoney(value: number): number {
  return roundCoinAmount((value + Number.EPSILON));
}

export function roundMult(value: number): number {
  return Math.round((value + Number.EPSILON) * 10000) / 10000;
}

/** FNV-1a 32-bit string hash for deterministic seeding. */
export function hashSeed(seed: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < seed.length; i++) {
    h ^= seed.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

/** Pure deterministic Mulberry32 PRNG producing floats in [0, 1). */
export function createSeededRng(seed: string | number): SeededRng {
  let state = typeof seed === 'number' ? seed >>> 0 : hashSeed(seed);
  return {
    next(): number {
      state = (state + 0x6d2b79f5) >>> 0;
      let t = Math.imul(state ^ (state >>> 15), 1 | state);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    },
  };
}

export function createEmptyHotSpots(): HotSpotGrid {
  return Array.from({ length: REEL_COUNT }, () => Array<number>(ROW_COUNT).fill(0));
}

export function cloneGrid(grid: Grid): Grid {
  return grid.map((col) => [...col]);
}

export function cloneHotSpots(hotSpots: HotSpotGrid): HotSpotGrid {
  return hotSpots.map((col) => [...col]);
}

function pickWeightedSymbol(
  table: ReelWeightTable,
  rng: SeededRng,
  options: { allowWild: boolean; allowBonus: boolean },
): SymbolId {
  let total = 0;
  for (const sym of ALL_SYMBOLS) {
    if (sym === 'wild' && !options.allowWild) continue;
    if (sym === 'bonus' && !options.allowBonus) continue;
    const w = table[sym];
    if (w > 0) total += w;
  }

  let roll = rng.next() * total;
  let fallback: SymbolId = 'nexo_lite';
  for (const sym of ALL_SYMBOLS) {
    if (sym === 'wild' && !options.allowWild) continue;
    if (sym === 'bonus' && !options.allowBonus) continue;
    const w = table[sym];
    if (w <= 0) continue;
    fallback = sym;
    roll -= w;
    if (roll < 0) return sym;
  }
  return fallback;
}

function pickBonusBuyScatterCount(
  weights: Readonly<Record<3 | 4 | 5, number>>,
  rng: SeededRng,
): 3 | 4 | 5 {
  const total = weights[3] + weights[4] + weights[5];
  let roll = rng.next() * total;
  for (const count of [3, 4, 5] as const) {
    roll -= weights[count];
    if (roll < 0) return count;
  }
  return 3;
}

function generateInitialGrid(
  weights: FiveReelWeights,
  rng: SeededRng,
  forcedBonusCount?: 3 | 4 | 5,
): Grid {
  const forcedBonusReels = new Map<number, number>();
  if (forcedBonusCount !== undefined) {
    const reels = [0, 1, 2, 3, 4];
    for (let i = reels.length - 1; i > 0; i--) {
      const j = Math.floor(rng.next() * (i + 1));
      [reels[i], reels[j]] = [reels[j], reels[i]];
    }
    for (let k = 0; k < forcedBonusCount; k++) {
      const col = reels[k];
      const row = Math.floor(rng.next() * ROW_COUNT);
      forcedBonusReels.set(col, row);
    }
  }

  const grid: Grid = [];
  for (let col = 0; col < REEL_COUNT; col++) {
    const colSymbols: SymbolId[] = [];
    const allowWild = col >= 1 && col <= 3;
    let hasBonusOnReel = forcedBonusReels.has(col);

    for (let row = 0; row < ROW_COUNT; row++) {
      if (forcedBonusReels.get(col) === row) {
        colSymbols.push('bonus');
        continue;
      }
      const allowBonus = forcedBonusCount === undefined && !hasBonusOnReel;
      const sym = pickWeightedSymbol(weights[col], rng, { allowWild, allowBonus });
      if (sym === 'bonus') hasBonusOnReel = true;
      colSymbols.push(sym);
    }
    grid.push(colSymbols);
  }
  return grid;
}

/**
 * Evaluates all 20 fixed paylines left-to-right (highest pay per line).
 * - WILD substitutes all regular symbols (restricted to reels 2-4 in normal gameplay).
 * - BONUS never participates in paylines.
 * - Line win multiplier = paytable[symbol][count] * (hotSpotSum > 0 ? hotSpotSum : 1).
 */
export function evaluatePaylines(
  grid: Grid,
  hotSpots: HotSpotGrid,
  baseBet: number,
): LineWin[] {
  const wins: LineWin[] = [];

  for (let i = 0; i < PAYLINES.length; i++) {
    const line = PAYLINES[i];
    const first = grid[0][line[0]];
    if (!isRegularSymbol(first)) continue;

    let count = 1;
    for (let col = 1; col < REEL_COUNT; col++) {
      const sym = grid[col][line[col]];
      if (sym === first || sym === 'wild') {
        count++;
      } else {
        break;
      }
    }

    if (count < 3) continue;
    const matchCount = count as 3 | 4 | 5;
    const positions: CellPos[] = [];
    let hotSpotSum = 0;
    for (let col = 0; col < matchCount; col++) {
      const row = line[col];
      positions.push({ col, row });
      hotSpotSum += hotSpots[col][row];
    }

    const baseMultiplier = REGULAR_SYMBOL_META[first].pay[matchCount];
    const effectiveMultiplier = hotSpotSum > 0 ? hotSpotSum : 1;
    const winMultiplier = roundMult(baseMultiplier * effectiveMultiplier);
    const win = roundMoney(baseBet * winMultiplier);

    wins.push({
      lineNumber: i + 1,
      symbol: first,
      count: matchCount,
      positions,
      baseMultiplier,
      hotSpotSum,
      effectiveMultiplier,
      winMultiplier,
      win,
    });
  }

  return wins;
}

export function findBonusPositions(grid: Grid): CellPos[] {
  const positions: CellPos[] = [];
  for (let col = 0; col < REEL_COUNT; col++) {
    for (let row = 0; row < ROW_COUNT; row++) {
      if (grid[col][row] === 'bonus') {
        positions.push({ col, row });
      }
    }
  }
  return positions;
}

function collapseAndRefill(
  grid: Grid,
  explodedSet: ReadonlySet<string>,
  refillWeights: FiveReelWeights,
  rng: SeededRng,
  refillCursors?: { queues: readonly (readonly SymbolId[])[]; indices: number[] },
): Grid {
  const nextGrid: Grid = [];

  for (let col = 0; col < REEL_COUNT; col++) {
    const survivors: SymbolId[] = [];
    for (let row = 0; row < ROW_COUNT; row++) {
      if (!explodedSet.has(`${col}:${row}`)) {
        survivors.push(grid[col][row]);
      }
    }

    const needed = ROW_COUNT - survivors.length;
    const allowWild = col >= 1 && col <= 3;
    let hasBonusOnReel = survivors.includes('bonus');
    const newcomersTopToBottom: SymbolId[] = new Array<SymbolId>(needed);

    // Refill from lowest empty row upward so deterministic queues match bottom-to-top drop order
    for (let k = needed - 1; k >= 0; k--) {
      let sym: SymbolId | undefined;
      if (refillCursors && refillCursors.queues[col]) {
        const idx = refillCursors.indices[col];
        if (idx < refillCursors.queues[col].length) {
          sym = refillCursors.queues[col][idx];
          refillCursors.indices[col] = idx + 1;
        }
      }
      if (sym === undefined) {
        sym = pickWeightedSymbol(refillWeights[col], rng, {
          allowWild,
          allowBonus: !hasBonusOnReel,
        });
      }
      if (sym === 'bonus') hasBonusOnReel = true;
      newcomersTopToBottom[k] = sym;
    }

    nextGrid.push([...newcomersTopToBottom, ...survivors]);
  }

  return nextGrid;
}

/**
 * Resolves a single Base Game or Free Spins spin including all tumbles, Hot Spot increments,
 * Scatter evaluation (after tumbles settle), and remaining Max Win cap enforcement.
 */
export function resolveSpin(options: ResolveSpinOptions): SpinOutcome {
  const config = options.config ?? FERRAO_FORGE_MATH_CONFIG;
  const spinIndex = options.spinIndex ?? 0;
  const initialWeights =
    options.mode === 'base' ? config.baseInitialWeights : config.freeSpinsInitialWeights;
  const refillWeights =
    options.mode === 'base' ? config.baseRefillWeights : config.freeSpinsRefillWeights;

  const initialGrid = options.forcedGrid
    ? cloneGrid(options.forcedGrid)
    : generateInitialGrid(initialWeights, options.rng, options.forcedBonusCount);

  const hotSpotsBefore = options.initialHotSpots
    ? cloneHotSpots(options.initialHotSpots)
    : createEmptyHotSpots();

  let currentGrid = cloneGrid(initialGrid);
  let currentHotSpots = cloneHotSpots(hotSpotsBefore);
  let remainingCapMult =
    options.maxRemainingMult !== undefined ? Math.max(0, options.maxRemainingMult) : config.maxWinMultiplier;
  let totalWinMult = 0;
  let maxWinReached = remainingCapMult <= EPSILON;

  const refillCursors = options.refillQueue
    ? { queues: options.refillQueue, indices: Array<number>(REEL_COUNT).fill(0) }
    : undefined;

  const tumbles: TumbleStep[] = [];
  let tumbleIndex = 0;

  while (!maxWinReached) {
    const lineWins = evaluatePaylines(currentGrid, currentHotSpots, options.baseBet);
    if (lineWins.length === 0) break;

    const rawStepMult = roundMult(lineWins.reduce((acc, lw) => acc + lw.winMultiplier, 0));
    const capped = rawStepMult >= remainingCapMult - EPSILON;
    const appliedStepMult = capped ? roundMult(remainingCapMult) : rawStepMult;

    // Collect unique exploded positions (each increments its Hot Spot once per tumble)
    const explodedSet = new Set<string>();
    const explodedPositions: CellPos[] = [];
    for (const lw of lineWins) {
      for (const pos of lw.positions) {
        const key = `${pos.col}:${pos.row}`;
        if (!explodedSet.has(key)) {
          explodedSet.add(key);
          explodedPositions.push(pos);
        }
      }
    }
    explodedPositions.sort((a, b) => a.col - b.col || a.row - b.row);

    const gridBefore = cloneGrid(currentGrid);
    const hotSpotsStepBefore = cloneHotSpots(currentHotSpots);
    const hotSpotsAfter = cloneHotSpots(currentHotSpots);
    for (const pos of explodedPositions) {
      hotSpotsAfter[pos.col][pos.row] += 1;
    }

    const gridAfter = collapseAndRefill(
      currentGrid,
      explodedSet,
      refillWeights,
      options.rng,
      refillCursors,
    );

    tumbles.push({
      tumbleIndex,
      gridBefore,
      hotSpotsBefore: hotSpotsStepBefore,
      lineWins,
      explodedPositions,
      hotSpotsAfter,
      gridAfter,
      stepWinMult: appliedStepMult,
      stepWin: roundMoney(options.baseBet * appliedStepMult),
      capped,
    });

    totalWinMult = roundMult(totalWinMult + appliedStepMult);
    remainingCapMult = Math.max(0, roundMult(remainingCapMult - appliedStepMult));
    currentGrid = gridAfter;
    currentHotSpots = hotSpotsAfter;
    tumbleIndex++;

    if (capped || remainingCapMult <= EPSILON) {
      maxWinReached = true;
      break;
    }
  }

  // Evaluate BONUS Scatters on the settled grid (BONUS symbols never explode during tumbles)
  const scatterPositions = findBonusPositions(currentGrid);
  let scatterWinMult = 0;
  let freeSpinsAwarded = 0;

  if (scatterPositions.length >= 3 && !maxWinReached) {
    const clampedCount = Math.min(5, scatterPositions.length) as 3 | 4 | 5;
    const rawScatterMult = SCATTER_PAYTABLE[clampedCount];
    if (rawScatterMult >= remainingCapMult - EPSILON) {
      scatterWinMult = roundMult(remainingCapMult);
      remainingCapMult = 0;
      maxWinReached = true;
    } else {
      scatterWinMult = rawScatterMult;
      remainingCapMult = roundMult(remainingCapMult - scatterWinMult);
    }
    totalWinMult = roundMult(totalWinMult + scatterWinMult);
    if (!maxWinReached) {
      freeSpinsAwarded =
        options.mode === 'base'
          ? SCATTER_FREE_SPINS[clampedCount]
          : FREE_SPINS_RETRIGGER_AWARD;
    }
  }

  const scatter: ScatterResult = {
    count: scatterPositions.length,
    positions: scatterPositions,
    winMult: scatterWinMult,
    win: roundMoney(options.baseBet * scatterWinMult),
    freeSpinsAwarded,
  };

  return {
    mode: options.mode,
    spinIndex,
    initialGrid,
    finalGrid: currentGrid,
    hotSpotsBefore,
    hotSpotsAfter: currentHotSpots,
    tumbles,
    scatter,
    totalWinMult,
    totalWin: roundMoney(options.baseBet * totalWinMult),
    maxWinReached,
  };
}

/**
 * Resolves an entire Free Spins session:
 * - Hot Spots start at 0x and persist across ALL spins in the session.
 * - 3+ BONUS symbols during Free Spins pay Scatter award and add +5 Free Spins.
 * - Immediately terminates if the cumulative round win reaches 5,000x, discarding remaining spins.
 */
export function resolveFreeSpinsSession(params: {
  readonly baseBet: number;
  readonly rng: SeededRng;
  readonly initialFreeSpins: number;
  readonly remainingCapMult: number;
  readonly config?: FerraoForgeMathConfig;
}): FreeSpinsSession {
  const config = params.config ?? FERRAO_FORGE_MATH_CONFIG;
  let hotSpots = createEmptyHotSpots();
  let spinsRemaining = params.initialFreeSpins;
  let remainingCapMult = Math.max(0, params.remainingCapMult);
  let totalWinMult = 0;
  let retriggers = 0;
  let maxWinReached = remainingCapMult <= EPSILON;
  const spins: SpinOutcome[] = [];

  while (spinsRemaining > 0 && !maxWinReached) {
    spinsRemaining--;
    const spin = resolveSpin({
      baseBet: params.baseBet,
      rng: params.rng,
      mode: 'free_spins',
      spinIndex: spins.length,
      initialHotSpots: hotSpots,
      maxRemainingMult: remainingCapMult,
      config,
    });
    spins.push(spin);

    hotSpots = spin.hotSpotsAfter;
    totalWinMult = roundMult(totalWinMult + spin.totalWinMult);
    remainingCapMult = Math.max(0, roundMult(remainingCapMult - spin.totalWinMult));

    if (spin.maxWinReached || remainingCapMult <= EPSILON) {
      maxWinReached = true;
      break;
    }

    if (spin.scatter.freeSpinsAwarded > 0) {
      retriggers++;
      spinsRemaining += spin.scatter.freeSpinsAwarded;
    }
  }

  return {
    initialFreeSpins: params.initialFreeSpins,
    spinsPlayed: spins.length,
    spinsDiscardedByCap: maxWinReached ? spinsRemaining : 0,
    retriggers,
    spins,
    finalHotSpots: hotSpots,
    totalWinMult,
    totalWin: roundMoney(params.baseBet * totalWinMult),
    maxWinReached,
  };
}

/**
 * Resolves a complete Ferrão Forge round (Base Game spin or 100x Bonus Buy) deterministically from `seed`.
 */
export function resolveRound(options: ResolveRoundOptions): FerraoForgeRound {
  const config = options.config ?? FERRAO_FORGE_MATH_CONFIG;
  const buyBonus = options.buyBonus === true;
  const rng = createSeededRng(options.seed);
  const cost = roundMoney(options.baseBet * (buyBonus ? config.bonusBuyCostMult : 1));

  const forcedBonusCount = buyBonus
    ? pickBonusBuyScatterCount(config.bonusBuyScatterWeights, rng)
    : undefined;

  const base = resolveSpin({
    baseBet: options.baseBet,
    rng,
    mode: 'base',
    spinIndex: 0,
    initialHotSpots: createEmptyHotSpots(),
    forcedBonusCount,
    maxRemainingMult: config.maxWinMultiplier,
    config,
  });

  let freeSpins: FreeSpinsSession | null = null;
  if (base.scatter.freeSpinsAwarded > 0 && !base.maxWinReached) {
    const remainingCapMult = Math.max(0, roundMult(config.maxWinMultiplier - base.totalWinMult));
    freeSpins = resolveFreeSpinsSession({
      baseBet: options.baseBet,
      rng,
      initialFreeSpins: base.scatter.freeSpinsAwarded,
      remainingCapMult,
      config,
    });
  }

  const rawTotalMult = roundMult(base.totalWinMult + (freeSpins?.totalWinMult ?? 0));
  const totalWinMult = Math.min(config.maxWinMultiplier, rawTotalMult);
  const maxWinReached = base.maxWinReached || (freeSpins?.maxWinReached ?? false) || rawTotalMult >= config.maxWinMultiplier - EPSILON;

  return {
    seed: options.seed,
    baseBet: options.baseBet,
    buyBonus,
    cost,
    base,
    freeSpins,
    totalWinMult,
    totalWin: roundMoney(options.baseBet * totalWinMult),
    maxWinReached,
  };
}

export { BONUS_BUY_COST_MULT, MAX_WIN_MULTIPLIER };
