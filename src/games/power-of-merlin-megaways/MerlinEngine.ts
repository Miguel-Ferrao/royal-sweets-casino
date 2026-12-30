import type { WinTier } from '../../core/types/game';
import {
  BONUS_BUY_SCATTER_WEIGHTS,
  BASE_SYMBOL_WEIGHTS,
  FS_INNER_HEIGHT_WEIGHTS,
  FS_OUTER_HEIGHT_WEIGHTS,
  FS_SYMBOL_WEIGHTS,
  GAMBLE_WIN_PROBABILITY,
  INNER_REEL_HEIGHT_WEIGHTS,
  MERLIN_MAX_WIN_MULTIPLIER,
  MERLIN_MAX_WAYS_CHANCE,
  MERLIN_REELS,
  MERLIN_RETRIGGER_SCATTERS,
  MERLIN_RETRIGGER_SPINS,
  MERLIN_TRACKER_SLOTS,
  MERLIN_MATH_TUNING,
  OUTER_REEL_HEIGHT_WEIGHTS,
  REEL_STRIP_MULTIPLIERS,
  buildRegularWeightTable,
  getFreeSpinsForScatters,
  getNextGambleSpins,
  pickWeighted,
} from './mathConfig';
import {
  MERLIN_SYMBOLS,
  REGULAR_MERLIN_SYMBOLS,
  type MerlinSymbolId,
  type RegularMerlinSymbolId,
} from './symbols';
import { roundCoinAmount } from '../../core/roundCoins.ts';

export type MerlinSpinMode = 'base' | 'free_spin';

export interface MerlinVerticalCell {
  col: number; // 0..5
  row: number; // 0..reelHeights[col]-1
}

export interface MerlinLightningStrike {
  /** 0..3 tracker slot index (corresponds to reel col = trackerSlot + 1) */
  trackerSlot: number;
  /** True if this strike happened because the Lightning Bolt shifted left during a tumble */
  isCascadeRetrigger: boolean;
  targetSymbol: RegularMerlinSymbolId;
  transformedVertical: MerlinVerticalCell[];
  transformedTracker: number[];
}

export interface MerlinWayWin {
  symbol: RegularMerlinSymbolId;
  /** Number of consecutive reels matched from reel 1 (2..6) */
  reelCount: number;
  /** Total ways = product of matching symbols per reel across reelCount */
  ways: number;
  /** Single-way paytable multiplier */
  basePayMult: number;
  /** Win before FS global multiplier */
  rawWin: number;
  /** Win after FS global multiplier */
  payout: number;
  verticalCells: MerlinVerticalCell[];
  trackerSlots: number[];
}

export interface MerlinCascadeStep {
  stepIndex: number;
  /** Lightning strikes that fired BEFORE evaluating wins on this cascade state */
  lightningStrikes: MerlinLightningStrike[];
  /** Grids right after lightning transforms (and before winning explosions) */
  preExplodeVertical: MerlinSymbolId[][];
  preExplodeTracker: MerlinSymbolId[];
  wins: MerlinWayWin[];
  winningVerticalCells: MerlinVerticalCell[];
  winningTrackerSlots: number[];
  /** Multiplier applied to this cascade step */
  appliedMultiplier: number;
  /** Global FS multiplier AFTER this tumble (increments +1 on any winning tumble in FS) */
  nextMultiplier: number;
  stepWin: number;
  cumulativeWin: number;
  /** Grids AFTER winning symbols are removed and gravity + right-to-left tracker slide complete */
  afterVertical: MerlinSymbolId[][];
  afterTracker: MerlinSymbolId[];
  /** Indices in afterVertical[col] that are brand new symbols entering from top */
  newVerticalRowsPerCol: number[][];
  /** Tracker slots in afterTracker that are newly entered from the right */
  newTrackerSlots: number[];
}

export interface MerlinScatterSummary {
  count: number;
  positions: MerlinVerticalCell[];
  triggeredFreeSpins: boolean;
  awardedSpins: number;
  retriggeredFreeSpins: boolean;
  retriggerSpins: number;
}

export interface MerlinSpinTimeline {
  mode: MerlinSpinMode;
  baseBet: number;
  /** Vertical row count per reel (cols 0 & 5: 2..7; cols 1..4: 2..6) */
  verticalHeights: number[];
  /** Total symbols per reel including +1 top tracker on cols 1..4 */
  totalHeights: number[];
  megawaysCount: number;
  initialVertical: MerlinSymbolId[][];
  initialTracker: MerlinSymbolId[];
  /** Any lightning strikes that fired on a non-winning final board (still visually transforms symbols!) */
  trailingLightningStrikes: MerlinLightningStrike[];
  cascades: MerlinCascadeStep[];
  finalVertical: MerlinSymbolId[][];
  finalTracker: MerlinSymbolId[];
  scatterSummary: MerlinScatterSummary;
  startingMultiplier: number;
  endingMultiplier: number;
  totalWin: number;
  maxWinCapped: boolean;
  winTier: WinTier;
  hadLightningStrike: boolean;
  hadCascadeLightningRetrigger: boolean;
}

export interface ResolveMerlinSpinParams {
  baseBet: number;
  mode: MerlinSpinMode;
  /** Current Free Spins progressive multiplier (ignored in base mode, starts at 1 in FS) */
  currentMultiplier?: number;
  /** Remaining win budget in this spin/bonus session for 40,000x cap */
  alreadyWonInSession?: number;
  /** Force 4..9 Scatters for 150x Bonus Buy */
  forceBonusBuyScatters?: boolean;
  rng?: () => number;
}

interface TrackedSlot {
  symbol: MerlinSymbolId;
  /** Unique token for Lightning Bolt so we detect if it moved to a new slot index after tumble */
  boltId?: number;
  lastFiredSlot?: number;
}

const BASE_WEIGHT_TABLE = buildRegularWeightTable(BASE_SYMBOL_WEIGHTS);
const FS_WEIGHT_TABLE = buildRegularWeightTable(FS_SYMBOL_WEIGHTS);

function buildPerReelTables(
  weights: Record<RegularMerlinSymbolId, number>,
  wildWeight: number,
  useStagger: boolean
): { item: MerlinSymbolId; weight: number }[][] {
  return Array.from({ length: MERLIN_REELS }, (_, col) => {
    const entries: { item: MerlinSymbolId; weight: number }[] = REGULAR_MERLIN_SYMBOLS.map(
      (sym) => ({
        item: sym,
        weight:
          weights[sym] *
          (useStagger ? (REEL_STRIP_MULTIPLIERS[sym][col] ?? 1) : 1),
      })
    );
    if (col >= 1 && wildWeight > 0) {
      entries.push({ item: 'wild', weight: wildWeight });
    }
    return entries;
  });
}

const BASE_REEL_TABLES = buildPerReelTables(
  BASE_SYMBOL_WEIGHTS,
  MERLIN_MATH_TUNING.baseWildWeight,
  true
);
const FS_REEL_TABLES = buildPerReelTables(
  FS_SYMBOL_WEIGHTS,
  MERLIN_MATH_TUNING.fsWildWeight,
  false
);
const BASE_TRACKER_TABLE: { item: MerlinSymbolId; weight: number }[] = [
  ...BASE_WEIGHT_TABLE,
  { item: 'wild', weight: MERLIN_MATH_TUNING.baseTrackerWildWeight },
];
const FS_TRACKER_TABLE: { item: MerlinSymbolId; weight: number }[] = [
  ...FS_WEIGHT_TABLE,
  { item: 'wild', weight: MERLIN_MATH_TUNING.fsTrackerWildWeight },
];

const OUTER_HEIGHT_TABLE = OUTER_REEL_HEIGHT_WEIGHTS.map((e) => ({
  item: e.rows,
  weight: e.weight,
}));
const INNER_HEIGHT_TABLE = INNER_REEL_HEIGHT_WEIGHTS.map((e) => ({
  item: e.rows,
  weight: e.weight,
}));
const FS_OUTER_HEIGHT_TABLE = FS_OUTER_HEIGHT_WEIGHTS.map((e) => ({
  item: e.rows,
  weight: e.weight,
}));
const FS_INNER_HEIGHT_TABLE = FS_INNER_HEIGHT_WEIGHTS.map((e) => ({
  item: e.rows,
  weight: e.weight,
}));
const BUY_SCATTER_TABLE = BONUS_BUY_SCATTER_WEIGHTS.map((e) => ({
  item: e.count,
  weight: e.weight,
}));

function cloneVertical(grid: MerlinSymbolId[][]): MerlinSymbolId[][] {
  return grid.map((col) => [...col]);
}

function getWinTier(totalWin: number, baseBet: number): WinTier {
  if (totalWin <= 0 || baseBet <= 0) return 'none';
  const mult = totalWin / baseBet;
  if (mult >= 100) return 'sensational';
  if (mult >= 45) return 'mega';
  if (mult >= 15) return 'big';
  return 'normal';
}

function drawVerticalSymbol(
  col: number,
  mode: MerlinSpinMode,
  allowScatter: boolean,
  rng: () => number
): MerlinSymbolId {
  if (allowScatter) {
    const scProb =
      mode === 'free_spin'
        ? MERLIN_MATH_TUNING.fsScatterProbPerCell
        : MERLIN_MATH_TUNING.baseScatterProbPerCell;
    if (rng() < scProb) return 'scatter';
  }
  const table = mode === 'free_spin' ? FS_REEL_TABLES[col] : BASE_REEL_TABLES[col];
  return pickWeighted(table, rng);
}

function drawTrackerSlot(
  mode: MerlinSpinMode,
  isTumbleRefill: boolean,
  nextBoltId: () => number,
  rng: () => number
): TrackedSlot {
  const lightProb = isTumbleRefill
    ? mode === 'free_spin'
      ? MERLIN_MATH_TUNING.fsTumbleLightningProbPerTrackerCell
      : MERLIN_MATH_TUNING.tumbleLightningProbPerTrackerCell
    : mode === 'free_spin'
      ? MERLIN_MATH_TUNING.fsLightningProbPerTrackerCell
      : MERLIN_MATH_TUNING.baseLightningProbPerTrackerCell;

  if (rng() < lightProb) {
    return {
      symbol: 'lightning',
      boltId: nextBoltId(),
      lastFiredSlot: -1,
    };
  }

  return {
    symbol: pickWeighted(
      mode === 'free_spin' ? FS_TRACKER_TABLE : BASE_TRACKER_TABLE,
      rng
    ),
  };
}

function pickLightningTarget(
  vertical: MerlinSymbolId[][],
  tracker: TrackedSlot[],
  rng: () => number
): RegularMerlinSymbolId {
  // Collect distinct regular paying symbols currently on reels 2..5 (cols 1..4)
  const presentSet = new Set<RegularMerlinSymbolId>();
  for (let col = 1; col <= 4; col++) {
    for (const sym of vertical[col]) {
      if (sym !== 'wild' && sym !== 'scatter' && sym !== 'lightning') {
        presentSet.add(sym);
      }
    }
    const tSym = tracker[col - 1].symbol;
    if (tSym !== 'wild' && tSym !== 'scatter' && tSym !== 'lightning') {
      presentSet.add(tSym);
    }
  }
  const pool =
    presentSet.size > 0 ? Array.from(presentSet) : [...REGULAR_MERLIN_SYMBOLS];
  return pool[Math.floor(rng() * pool.length)];
}

/**
 * Fires any unfired or newly-shifted Lightning Bolt(s) on the top horizontal tracker reel.
 * Mutates `vertical` and `tracker` in place, returning the list of strike events.
 */
function triggerLightningBolts(
  vertical: MerlinSymbolId[][],
  tracker: TrackedSlot[],
  rng: () => number
): MerlinLightningStrike[] {
  const strikes: MerlinLightningStrike[] = [];

  for (let slotIdx = 0; slotIdx < MERLIN_TRACKER_SLOTS; slotIdx++) {
    const slot = tracker[slotIdx];
    if (slot.symbol !== 'lightning') continue;
    if (slot.lastFiredSlot === slotIdx) continue; // Already fired at this exact tracker position

    const isCascadeRetrigger =
      typeof slot.lastFiredSlot === 'number' && slot.lastFiredSlot >= 0;
    const targetSymbol = pickLightningTarget(vertical, tracker, rng);
    const transformedVertical: MerlinVerticalCell[] = [];
    const transformedTracker: number[] = [];

    // Transform ALL instances of targetSymbol on reels 2, 3, 4, 5 (cols 1..4) into Wilds!
    for (let col = 1; col <= 4; col++) {
      for (let row = 0; row < vertical[col].length; row++) {
        if (vertical[col][row] === targetSymbol) {
          vertical[col][row] = 'wild';
          transformedVertical.push({ col, row });
        }
      }
      const tIdx = col - 1;
      if (tracker[tIdx].symbol === targetSymbol) {
        tracker[tIdx] = { symbol: 'wild' };
        transformedTracker.push(tIdx);
      }
    }

    slot.lastFiredSlot = slotIdx;
    strikes.push({
      trackerSlot: slotIdx,
      isCascadeRetrigger,
      targetSymbol,
      transformedVertical,
      transformedTracker,
    });
  }

  return strikes;
}

/**
 * Evaluates all Ways-to-Win left-to-right from reel 1 across vertical + top tracker cells.
 */
function evaluateWays(
  vertical: MerlinSymbolId[][],
  tracker: TrackedSlot[],
  baseBet: number,
  appliedMultiplier: number
): {
  wins: MerlinWayWin[];
  winningVerticalCells: MerlinVerticalCell[];
  winningTrackerSlots: number[];
  stepWin: number;
} {
  const wins: MerlinWayWin[] = [];
  const winVertMap = new Map<string, MerlinVerticalCell>();
  const winTrackerSet = new Set<number>();

  // Only regular paying symbols present on reel 1 (col 0) can start a way
  const reel0Candidates = new Set<RegularMerlinSymbolId>();
  for (const sym of vertical[0]) {
    if (sym !== 'wild' && sym !== 'scatter' && sym !== 'lightning') {
      reel0Candidates.add(sym);
    }
  }

  for (const sym of reel0Candidates) {
    const def = MERLIN_SYMBOLS[sym];
    let reelCount = 0;
    let ways = 1;
    const matchedVert: MerlinVerticalCell[] = [];
    const matchedTrack: number[] = [];

    for (let col = 0; col < MERLIN_REELS; col++) {
      const colVertMatches: MerlinVerticalCell[] = [];
      let colTrackerMatch = false;

      for (let row = 0; row < vertical[col].length; row++) {
        const cellSym = vertical[col][row];
        if (cellSym === sym || (col >= 1 && cellSym === 'wild')) {
          colVertMatches.push({ col, row });
        }
      }

      if (col >= 1 && col <= 4) {
        const tSym = tracker[col - 1].symbol;
        if (tSym === sym || tSym === 'wild') {
          colTrackerMatch = true;
        }
      }

      const matchesOnCol = colVertMatches.length + (colTrackerMatch ? 1 : 0);
      if (matchesOnCol === 0) break;

      reelCount += 1;
      ways *= matchesOnCol;
      for (const c of colVertMatches) matchedVert.push(c);
      if (colTrackerMatch) matchedTrack.push(col - 1);
    }

    if (reelCount >= def.minCount) {
      const payKey = reelCount as 2 | 3 | 4 | 5 | 6;
      const basePayMult = def.payouts[payKey] ?? 0;
      if (basePayMult > 0) {
        const rawWin = roundCoinAmount(baseBet * basePayMult * ways);
        const payout = roundCoinAmount(rawWin * appliedMultiplier);
        wins.push({
          symbol: sym,
          reelCount,
          ways,
          basePayMult,
          rawWin,
          payout,
          verticalCells: matchedVert,
          trackerSlots: matchedTrack,
        });
        for (const c of matchedVert) {
          winVertMap.set(`${c.col}:${c.row}`, c);
        }
        for (const ts of matchedTrack) {
          winTrackerSet.add(ts);
        }
      }
    }
  }

  const stepWin =
    roundCoinAmount(wins.reduce((sum, w) => sum + w.payout, 0));

  return {
    wins,
    winningVerticalCells: Array.from(winVertMap.values()),
    winningTrackerSlots: Array.from(winTrackerSet).sort((a, b) => a - b),
    stepWin,
  };
}

function countScatters(vertical: MerlinSymbolId[][]): MerlinVerticalCell[] {
  const positions: MerlinVerticalCell[] = [];
  for (let col = 0; col < MERLIN_REELS; col++) {
    for (let row = 0; row < vertical[col].length; row++) {
      if (vertical[col][row] === 'scatter') {
        positions.push({ col, row });
      }
    }
  }
  return positions;
}

/**
 * Pure Power of Merlin Megaways spin resolver.
 */
export function resolveMerlinSpin(params: ResolveMerlinSpinParams): MerlinSpinTimeline {
  const rng = params.rng ?? Math.random;
  const { baseBet, mode } = params;
  const startingMultiplier =
    mode === 'free_spin' ? Math.max(1, Math.floor(params.currentMultiplier ?? 1)) : 1;
  const sessionCap = baseBet * MERLIN_MAX_WIN_MULTIPLIER;
  const alreadyWon = Math.max(0, params.alreadyWonInSession ?? 0);

  let boltSeq = 1;
  const nextBoltId = () => boltSeq++;

  // 1. Roll vertical reel heights: cols 0 & 5 => 2..7; cols 1..4 => 2..6 (+1 top tracker)
  const outerHTable = mode === 'free_spin' ? FS_OUTER_HEIGHT_TABLE : OUTER_HEIGHT_TABLE;
  const innerHTable = mode === 'free_spin' ? FS_INNER_HEIGHT_TABLE : INNER_HEIGHT_TABLE;
  const forceMaxWays = !params.forceBonusBuyScatters && rng() < MERLIN_MAX_WAYS_CHANCE[mode];
  const verticalHeights = Array.from({ length: MERLIN_REELS }, (_, col) => {
    const hasTracker = col > 0 && col <= MERLIN_TRACKER_SLOTS;
    if (forceMaxWays) return hasTracker ? 6 : 7;
    return pickWeighted(hasTracker ? innerHTable : outerHTable, rng);
  });
  const totalHeights = verticalHeights.map((h, col) =>
    col > 0 && col <= MERLIN_TRACKER_SLOTS ? h + 1 : h
  );
  const megawaysCount = totalHeights.reduce((acc, h) => acc * h, 1);

  // 2. Populate initial vertical grid & top horizontal tracker
  const vertical: MerlinSymbolId[][] = [];
  for (let col = 0; col < MERLIN_REELS; col++) {
    const colSyms: MerlinSymbolId[] = [];
    let scattersInCol = 0;
    for (let row = 0; row < verticalHeights[col]; row++) {
      // Allow up to 2 scatters per reel naturally (needed for up to 9 scatters possible across 6 reels)
      const sym = drawVerticalSymbol(
        col,
        mode,
        !params.forceBonusBuyScatters && scattersInCol < 2,
        rng
      );
      if (sym === 'scatter') scattersInCol += 1;
      colSyms.push(sym);
    }
    vertical.push(colSyms);
  }

  // Bonus Buy (150x): guarantee 4 to 9 Scatters cleanly placed on vertical grid
  if (params.forceBonusBuyScatters) {
    const targetScatters = pickWeighted(BUY_SCATTER_TABLE, rng);
    const allCells: MerlinVerticalCell[] = [];
    for (let col = 0; col < MERLIN_REELS; col++) {
      for (let row = 0; row < vertical[col].length; row++) {
        allCells.push({ col, row });
      }
    }
    // Shuffle cells Fisher-Yates
    for (let i = allCells.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      [allCells[i], allCells[j]] = [allCells[j], allCells[i]];
    }
    // Place first up to 6 on distinct reels for authentic visual spread, then any extra (7..9)
    const placedReels = new Set<number>();
    let placed = 0;
    for (const c of allCells) {
      if (placed >= targetScatters) break;
      if (placed < MERLIN_REELS && placedReels.has(c.col)) continue;
      vertical[c.col][c.row] = 'scatter';
      placedReels.add(c.col);
      placed += 1;
    }
    if (placed < targetScatters) {
      for (const c of allCells) {
        if (placed >= targetScatters) break;
        if (vertical[c.col][c.row] === 'scatter') continue;
        vertical[c.col][c.row] = 'scatter';
        placed += 1;
      }
    }
  }

  const tracker: TrackedSlot[] = [];
  for (let i = 0; i < MERLIN_TRACKER_SLOTS; i++) {
    tracker.push(drawTrackerSlot(mode, false, nextBoltId, rng));
  }

  const initialVertical = cloneVertical(vertical);
  const initialTracker = tracker.map((t) => t.symbol);

  // 3. Tumble & Lightning Bolt loop
  const cascades: MerlinCascadeStep[] = [];
  let trailingLightningStrikes: MerlinLightningStrike[] = [];
  let activeMult = startingMultiplier;
  let cumulativeWin = 0;
  let maxWinCapped = false;
  let hadLightningStrike = false;
  let hadCascadeLightningRetrigger = false;

  const MAX_CASCADES = 40;
  for (let stepIdx = 0; stepIdx < MAX_CASCADES; stepIdx++) {
    // Trigger any unfired / shifted Lightning Bolts BEFORE win evaluation
    const strikes = triggerLightningBolts(vertical, tracker, rng);
    if (strikes.length > 0) {
      hadLightningStrike = true;
      if (strikes.some((s) => s.isCascadeRetrigger)) {
        hadCascadeLightningRetrigger = true;
      }
    }

    const preExplodeVertical = cloneVertical(vertical);
    const preExplodeTracker = tracker.map((t) => t.symbol);

    const evalRes = evaluateWays(vertical, tracker, baseBet, activeMult);
    if (evalRes.wins.length === 0) {
      // No win on this board; if lightning struck on the final dead board, record it for visual playback
      if (strikes.length > 0) {
        trailingLightningStrikes = strikes;
      }
      break;
    }

    let stepWin = evalRes.stepWin;
    if (alreadyWon + cumulativeWin + stepWin >= sessionCap) {
      stepWin = Math.max(
        0,
        roundCoinAmount((sessionCap - alreadyWon - cumulativeWin))
      );
      maxWinCapped = true;
    }
    cumulativeWin = roundCoinAmount((cumulativeWin + stepWin));

    const appliedMult = activeMult;
    const nextMult = mode === 'free_spin' ? activeMult + 1 : 1;
    activeMult = nextMult;

    // Remove winning vertical symbols & drop survivors + fill new from top
    const winVertSet = new Set(
      evalRes.winningVerticalCells.map((c) => `${c.col}:${c.row}`)
    );
    const newVerticalRowsPerCol: number[][] = [];

    for (let col = 0; col < MERLIN_REELS; col++) {
      const survivors: MerlinSymbolId[] = [];
      for (let row = 0; row < vertical[col].length; row++) {
        if (!winVertSet.has(`${col}:${row}`)) {
          survivors.push(vertical[col][row]);
        }
      }
      const missing = verticalHeights[col] - survivors.length;
      const incoming: MerlinSymbolId[] = [];
      const newRows: number[] = [];
      for (let m = 0; m < missing; m++) {
        // Prevent excess scatters on tumble refills
        const allowScat = !params.forceBonusBuyScatters && rng() < 0.35;
        incoming.push(drawVerticalSymbol(col, mode, allowScat, rng));
        newRows.push(m);
      }
      vertical[col] = [...incoming, ...survivors];
      newVerticalRowsPerCol.push(newRows);
    }

    // Remove winning top tracker symbols, slide survivors RIGHT-TO-LEFT, enter new on right!
    const winTrackSet = new Set(evalRes.winningTrackerSlots);
    const trackerSurvivors: TrackedSlot[] = [];
    for (let i = 0; i < MERLIN_TRACKER_SLOTS; i++) {
      if (!winTrackSet.has(i)) {
        trackerSurvivors.push(tracker[i]);
      }
    }
    const missingTracker = MERLIN_TRACKER_SLOTS - trackerSurvivors.length;
    const newTrackerSlots: number[] = [];
    for (let m = 0; m < missingTracker; m++) {
      newTrackerSlots.push(trackerSurvivors.length);
      trackerSurvivors.push(drawTrackerSlot(mode, true, nextBoltId, rng));
    }
    for (let i = 0; i < MERLIN_TRACKER_SLOTS; i++) {
      tracker[i] = trackerSurvivors[i];
    }

    cascades.push({
      stepIndex: stepIdx,
      lightningStrikes: strikes,
      preExplodeVertical,
      preExplodeTracker,
      wins: evalRes.wins,
      winningVerticalCells: evalRes.winningVerticalCells,
      winningTrackerSlots: evalRes.winningTrackerSlots,
      appliedMultiplier: appliedMult,
      nextMultiplier: nextMult,
      stepWin,
      cumulativeWin,
      afterVertical: cloneVertical(vertical),
      afterTracker: tracker.map((t) => t.symbol),
      newVerticalRowsPerCol,
      newTrackerSlots,
    });

    if (maxWinCapped) break;
  }

  // 4. Evaluate final Scatters on the settled board
  const scatterPositions = countScatters(vertical);
  const scatterCount = scatterPositions.length;
  const triggeredFreeSpins = mode === 'base' && scatterCount >= 4;
  const awardedSpins = triggeredFreeSpins ? getFreeSpinsForScatters(scatterCount) : 0;
  const retriggeredFreeSpins =
    mode === 'free_spin' && scatterCount >= MERLIN_RETRIGGER_SCATTERS;
  const retriggerSpins = retriggeredFreeSpins ? MERLIN_RETRIGGER_SPINS : 0;

  return {
    mode,
    baseBet,
    verticalHeights,
    totalHeights,
    megawaysCount,
    initialVertical,
    initialTracker,
    trailingLightningStrikes,
    cascades,
    finalVertical: cloneVertical(vertical),
    finalTracker: tracker.map((t) => t.symbol),
    scatterSummary: {
      count: scatterCount,
      positions: scatterPositions,
      triggeredFreeSpins,
      awardedSpins,
      retriggeredFreeSpins,
      retriggerSpins,
    },
    startingMultiplier,
    endingMultiplier: activeMult,
    totalWin: cumulativeWin,
    maxWinCapped,
    winTier: getWinTier(cumulativeWin, baseBet),
    hadLightningStrike,
    hadCascadeLightningRetrigger,
  };
}

export interface GambleWheelResult {
  won: boolean;
  previousSpins: number;
  nextSpins: number;
  winChance: number;
  /** Target stop angle in degrees [0..360) inside the Green or Red sector */
  targetSectorAngleDeg: number;
}

/**
 * Resolves one spin of the Power of Merlin Megaways Free Spins Gamble Wheel.
 * Green sector spans [0, winChance * 360) deg; Red sector spans [winChance * 360, 360) deg.
 */
export function resolveGambleWheelStep(
  currentSpins: number,
  rng: () => number = Math.random
): GambleWheelResult {
  const nextStep = getNextGambleSpins(currentSpins);
  if (!nextStep) {
    return {
      won: true,
      previousSpins: currentSpins,
      nextSpins: currentSpins,
      winChance: 1,
      targetSectorAngleDeg: 90,
    };
  }
  const winChance = GAMBLE_WIN_PROBABILITY[currentSpins] ?? 0.65;
  const greenDeg = winChance * 360;
  const won = rng() < winChance;
  // Keep pointer cleanly away from sector boundary (8deg margin) for unmistakable reading
  const margin = 9;
  const targetSectorAngleDeg = won
    ? margin + rng() * Math.max(10, greenDeg - margin * 2)
    : greenDeg + margin + rng() * Math.max(10, 360 - greenDeg - margin * 2);

  return {
    won,
    previousSpins: currentSpins,
    nextSpins: won ? nextStep : 0,
    winChance,
    targetSectorAngleDeg,
  };
}
