import { SeededPRNG } from '../../../core/rng/prng';
import type { WeightedItem } from '../../../core/rng/prng';
import {
  BASE_SYMBOL_WEIGHTS,
  GRID_COLS,
  GRID_ROWS,
  MATH_CONFIG,
  PREMIUM_EXTRA_WEIGHT,
  PREMIUM_FOCUS,
  UNDERWORLD_CLUMPING,
  UNDERWORLD_MODIFIER_WEIGHTS,
  UNDERWORLD_SYMBOL_WEIGHTS,
  classifyWinTier,
} from '../config/mathConfig';
import { HIGH_SYMBOLS, clusterPay, isPaying, isSoulOrb } from '../config/symbols';
import type { SoulOrbId, SymbolId, UnderworldSpecialId } from '../config/symbols';
import { applyWinCap, effectiveWinCap, remainingSessionCap, roundCoins } from './cap';
import {
  applyGravity,
  cloneGrid,
  createCell,
  findCells,
  findClusters,
  findScatters,
  posKey,
} from './grid';
import type {
  BaseSpinOptions,
  BaseSpinTimeline,
  BonusKind,
  CascadeContext,
  CascadeResolution,
  CascadeState,
  CascadeStep,
  CascadeStepResult,
  Cell,
  ClusterOrb,
  ClusterWin,
  ColumnIncrement,
  ColumnState,
  Grid,
  GridPosition,
  HandOfAnubisMetrics,
  OrbGrowth,
  PendingSpecial,
  PlayMode,
  RemovedCell,
  SpecialApplication,
  SymbolFill,
  UnderworldSession,
  UnderworldSessionOptions,
  UnderworldSpinOptions,
  UnderworldSpinTimeline,
} from './types';

// Precompute all legal tables. The same seed selects the same premium for the
// initial drop and every cascade, without consuming scatter or cell RNG draws.
const HIGH_SET: ReadonlySet<SymbolId> = new Set<SymbolId>(HIGH_SYMBOLS);

const SPIN_TABLES = PREMIUM_FOCUS.map(({ value, weight }) => {
  const boost = (table: readonly WeightedItem<SymbolId>[], extra: number) =>
    table.map(item => item.value === value ? { value, weight: item.weight + extra } : item);
  const base = boost(BASE_SYMBOL_WEIGHTS, PREMIUM_EXTRA_WEIGHT.base);
  const underworld = boost(UNDERWORLD_SYMBOL_WEIGHTS, PREMIUM_EXTRA_WEIGHT.underworld);
  return {
    weight,
    value: {
      byOrbMask: [
        base,
        base.filter(item => item.value !== 'red_orb'),
        base.filter(item => item.value !== 'blue_orb'),
        base.filter(item => isPaying(item.value)),
      ],
      underworld,
      active: underworld.filter(item => item.value !== 'green_orb'),
    },
  };
});

/**
 * Safety guard for an Underworld session: 10 initial free spins + 5 activations x 3 = 25.
 * The rules cannot exceed it; reaching it with free spins left is reported as an Error.
 */
const MAX_UNDERWORLD_FREE_SPINS =
  MATH_CONFIG.underworldInitialFreeSpins + MATH_CONFIG.maxColumnActivations * MATH_CONFIG.greenOrbFreeSpins;

function isUnderworldSpecial(symbol: SymbolId): symbol is UnderworldSpecialId {
  return symbol === 'green_orb' || symbol === 'anubis_mult' || symbol === 'epic_anubis_mult';
}

function comparePositions(a: GridPosition, b: GridPosition): number {
  return a.col !== b.col ? a.col - b.col : a.row - b.row;
}

// ---------------------------------------------------------------------------
// Columns (Underworld state, also carried by the base cascade state)
// ---------------------------------------------------------------------------

/** 5 columns at 0x, inactive. */
export function initialColumns(): ColumnState[] {
  return Array.from({ length: GRID_COLS }, () => ({ multiplier: 0, active: false }));
}

/** max(1, sum of the active column multipliers). */
export function columnFactor(columns: readonly ColumnState[]): number {
  let sum = 0;
  for (const column of columns) if (column.active) sum += column.multiplier;
  return Math.max(1, sum);
}

/**
 * Green Orbs and Anubis multipliers on `grid` whose uid is not in `appliedSpecialUids`,
 * in (col, row) order (column 0→4, then top to bottom).
 */
export function findPendingSpecials(
  grid: Grid,
  appliedSpecialUids: readonly number[],
): PendingSpecial[] {
  const applied = new Set(appliedSpecialUids);
  return findCells(grid, (c) => isUnderworldSpecial(c.symbol) && !applied.has(c.uid)).map(
    ({ col, row, cell }) => {
      const special: PendingSpecial = {
        uid: cell.uid,
        col,
        row,
        symbol: cell.symbol as UnderworldSpecialId,
      };
      if (cell.modifierValue !== undefined) special.modifierValue = cell.modifierValue;
      return special;
    },
  );
}

/**
 * Applies newly landed specials to an explicit column state, column 0→4 and top to bottom
 * within a column (the input order is not trusted). `anubis_mult` multiplies its column, the epic all five
 * (a column at 0 stays at 0), clamped to maxReelMultiplier. `green_orb` on an inactive
 * column activates it and awards greenOrbFreeSpins, while fewer than maxColumnActivations
 * activations were used; on an active column (or past the limit) it does nothing.
 * Does not mutate its arguments.
 */
export function applyUnderworldModifiers(
  columns: readonly ColumnState[],
  specials: readonly PendingSpecial[],
  activationsUsed: number,
): {
  columns: ColumnState[];
  applications: SpecialApplication[];
  activationsUsed: number;
  freeSpinsAwarded: number;
} {
  const next = columns.map((c) => ({ ...c }));
  const ordered = [...specials].sort(comparePositions);
  const applications: SpecialApplication[] = [];
  let activations = activationsUsed;
  let freeSpinsAwarded = 0;

  for (const special of ordered) {
    const column = next[special.col];
    if (column === undefined) {
      throw new RangeError(`Hand of Anubis: special uid ${special.uid} on missing column ${special.col}`);
    }
    const columnBefore = { ...column };
    let awarded = 0;
    let activated = false;

    if (special.symbol === 'anubis_mult' || special.symbol === 'epic_anubis_mult') {
      const value = special.modifierValue;
      if (value === undefined || !Number.isFinite(value) || value <= 0) {
        throw new RangeError(
          `Hand of Anubis: ${special.symbol} uid ${special.uid} needs a finite modifierValue > 0 (got ${String(value)})`,
        );
      }
      const targets = special.symbol === 'epic_anubis_mult' ? next : [column];
      for (const target of targets) {
        target.multiplier = Math.min(MATH_CONFIG.maxReelMultiplier, target.multiplier * value);
      }
    } else if (
      special.symbol === 'green_orb' &&
      !column.active &&
      activations < MATH_CONFIG.maxColumnActivations
    ) {
      column.active = true;
      activations += 1;
      awarded = MATH_CONFIG.greenOrbFreeSpins;
      activated = true;
      freeSpinsAwarded += awarded;
    }

    applications.push({
      ...special,
      columnBefore,
      columnAfter: { ...column },
      ...(special.symbol === 'epic_anubis_mult' && { allMultipliersAfter: next.map((c) => c.multiplier) }),
      freeSpinsAwarded: awarded,
      activated,
    });
  }

  return { columns: next, applications, activationsUsed: activations, freeSpinsAwarded };
}

/**
 * +1x on the column of each removed paying symbol, active or inactive, clamped to
 * maxReelMultiplier. One ColumnIncrement per column with at least one removal, column 0→4.
 * Does not mutate its arguments.
 */
export function applyColumnIncrements(
  columns: readonly ColumnState[],
  removedPaying: readonly GridPosition[],
): { columns: ColumnState[]; increments: ColumnIncrement[] } {
  const next = columns.map((c) => ({ ...c }));
  const counts = new Array<number>(next.length).fill(0);
  for (const p of removedPaying) {
    if (p.col < 0 || p.col >= next.length) {
      throw new RangeError(`Hand of Anubis: removed position on missing column ${p.col}`);
    }
    counts[p.col] += 1;
  }
  const increments: ColumnIncrement[] = [];
  for (let col = 0; col < next.length; col++) {
    const amount = counts[col];
    if (amount === 0) continue;
    const before = next[col].multiplier;
    const after = Math.min(MATH_CONFIG.maxReelMultiplier, before + amount);
    next[col].multiplier = after;
    increments.push({ col, amount, before, after });
  }
  return { columns: next, increments };
}

// ---------------------------------------------------------------------------
// Cascades
// ---------------------------------------------------------------------------

/**
 * One cascade step.
 * Base game: every cluster pays tablePay × baseBet × product of its Soul Orbs (values from
 * before this step); then orbs grow (red +size per cluster, blue +1 per cluster, summed over
 * the step, clamped to maxReelMultiplier); the union of the winning paying symbols is removed
 * (orbs and Scatters stay), gravity, fill with `ctx.fill`.
 * Underworld (design S13, no Soul Orbs, no Wilds, no Scatters): (1) specials not yet applied
 * (`appliedSpecialUids`) are applied with `applyUnderworldModifiers`; (2) every cluster pays
 * tablePay × baseBet × max(1, sum of active columns); (3) +1x on the column of each removed
 * paying symbol; (4) removal of every winning cell plus the already applied specials on the
 * grid, gravity, fill. Every cluster cell is removed, so each step removes ≥ 5 cells.
 * Returns `step: null` when the grid has no clusters; in the Underworld the specials applied
 * in that final evaluation are still returned in `specialsApplied` (trailing specials).
 * Throws RangeError if an Underworld grid holds a Soul Orb or a Scatter.
 * Does not mutate `state`.
 */
export function applyCascadeStep(
  state: CascadeState,
  ctx: CascadeContext,
  cascadeIndex = 0,
): CascadeStepResult {
  const underworld = ctx.mode === 'underworld';
  if (underworld) {
    const forbidden = findCells(state.grid, (c) => isSoulOrb(c.symbol) || c.symbol === 'scatter');
    if (forbidden.length > 0) {
      const { col, row, cell } = forbidden[0];
      throw new RangeError(
        `Hand of Anubis: the Underworld has no Soul Orbs or Scatters (found ${cell.symbol} uid ${cell.uid} at ${col}:${row})`,
      );
    }
  }
  let columns: ColumnState[] = state.columns.map((c) => ({ ...c }));
  let activationsUsed = state.activationsUsed;
  const appliedSpecialUids = [...state.appliedSpecialUids];
  let specialsApplied: SpecialApplication[] = [];
  let freeSpinsAwarded = 0;

  const clusters = findClusters(state.grid);

  if (underworld) {
    // Resolution order: when this step has winning clusters, Anubis multipliers wait on the
    // grid until the next evaluation, so this step's +1x increments are added to the column
    // before the xN multiplies it. Green Orbs always apply now (activation before the pay).
    const allPending = findPendingSpecials(state.grid, state.appliedSpecialUids);
    const pending =
      clusters.length > 0 ? allPending.filter((s) => s.symbol === 'green_orb') : allPending;
    const applied = applyUnderworldModifiers(columns, pending, activationsUsed);
    columns = applied.columns;
    activationsUsed = applied.activationsUsed;
    specialsApplied = applied.applications;
    freeSpinsAwarded = applied.freeSpinsAwarded;
    for (const special of pending) appliedSpecialUids.push(special.uid);
  }

  if (clusters.length === 0) {
    const finalState: CascadeState = underworld
      ? { grid: state.grid, nextUid: state.nextUid, columns, activationsUsed, appliedSpecialUids }
      : state;
    return { state: finalState, step: null, specialsApplied, freeSpinsAwarded };
  }

  const factor = underworld ? columnFactor(columns) : 1;
  const columnsBeforePay = columns.map((c) => ({ ...c }));
  const grid = state.grid;

  const wins: ClusterWin[] = clusters.map((cluster) => {
    const orbs: ClusterOrb[] = cluster.wildPositions.map(({ col, row }) => {
      const cell = grid[col][row];
      return {
        uid: cell.uid,
        symbol: cell.symbol as SoulOrbId,
        col,
        row,
        multiplier: cell.orbMultiplier ?? 1,
      };
    });
    const orbProduct = orbs.reduce((acc, orb) => acc * orb.multiplier, 1);
    const tablePay = clusterPay(cluster.symbol, cluster.size);
    return {
      ...cluster,
      orbs,
      orbProduct,
      columnFactor: factor,
      tablePay,
      win: roundCoins(tablePay * ctx.baseBet * orbProduct * factor),
    };
  });
  const stepWin = roundCoins(wins.reduce((acc, w) => acc + w.win, 0));

  // Orb growth (base game only; Underworld clusters have no orbs), applied after every
  // cluster of the step has been paid.
  const deltas = new Map<number, number>();
  for (const win of wins) {
    for (const orb of win.orbs) {
      const delta = orb.symbol === 'red_orb' ? win.size : 1;
      deltas.set(orb.uid, (deltas.get(orb.uid) ?? 0) + delta);
    }
  }
  const grown = cloneGrid(grid);
  const orbGrowth: OrbGrowth[] = [];
  for (const { col, row, cell } of findCells(grown, (c) => deltas.has(c.uid) && isSoulOrb(c.symbol))) {
    const before = cell.orbMultiplier ?? 1;
    const after = Math.min(MATH_CONFIG.maxReelMultiplier, before + (deltas.get(cell.uid) ?? 0));
    cell.orbMultiplier = after;
    orbGrowth.push({ uid: cell.uid, symbol: cell.symbol as SoulOrbId, col, row, before, after });
  }

  // Removal: union of the paying symbol positions of the winning clusters.
  const removedKeys = new Set<string>();
  const removedPositions: GridPosition[] = [];
  for (const win of wins) {
    for (const p of win.symbolPositions) {
      const key = posKey(p.col, p.row);
      if (removedKeys.has(key)) continue;
      removedKeys.add(key);
      removedPositions.push(p);
    }
  }

  let increments: ColumnIncrement[] = [];
  if (underworld) {
    const incremented = applyColumnIncrements(columns, removedPositions);
    columns = incremented.columns;
    increments = incremented.increments;
    // Applied specials leave the grid with this step's removal.
    const appliedSet = new Set(appliedSpecialUids);
    for (const { col, row } of findCells(grid, (c) => appliedSet.has(c.uid) && isUnderworldSpecial(c.symbol))) {
      const key = posKey(col, row);
      if (removedKeys.has(key)) continue;
      removedKeys.add(key);
      removedPositions.push({ col, row });
    }
  }

  removedPositions.sort(comparePositions);
  const removed: RemovedCell[] = removedPositions.map(({ col, row }) => ({
    uid: grid[col][row].uid,
    col,
    row,
    symbol: grid[col][row].symbol,
  }));

  const gravity = applyGravity(grown, removedKeys, ctx.fill, state.nextUid, ctx.mode, columns);

  const step: CascadeStep = {
    cascadeIndex,
    gridBefore: cloneGrid(grid),
    clusters: wins,
    stepWin,
    orbGrowth,
    removed,
    falls: gravity.falls,
    spawns: gravity.spawns,
    gridAfter: cloneGrid(gravity.grid),
  };

  let nextAppliedUids = appliedSpecialUids;
  if (underworld) {
    step.underworld = {
      specialsApplied,
      columnsBeforePay,
      columnFactor: factor,
      increments,
      columnsAfter: columns.map((c) => ({ ...c })),
    };
    const onGrid = new Set(findCells(gravity.grid, (c) => isUnderworldSpecial(c.symbol)).map((c) => c.cell.uid));
    nextAppliedUids = appliedSpecialUids.filter((uid) => onGrid.has(uid));
  }

  return {
    state: {
      grid: gravity.grid,
      nextUid: gravity.nextUid,
      columns,
      activationsUsed,
      appliedSpecialUids: nextAppliedUids,
    },
    step,
    specialsApplied,
    freeSpinsAwarded,
  };
}

/**
 * Runs cascade steps until the grid has no clusters. Stops after
 * `MATH_CONFIG.maxCascadesPerSpin` steps if clusters are still left and reports it with
 * `hitSafetyLimit: true` (public resolvers turn that into an explicit error).
 */
export function resolveCascades(state: CascadeState, ctx: CascadeContext): CascadeResolution {
  const cascades: CascadeStep[] = [];
  let trailingSpecials: SpecialApplication[] = [];
  let current = state;
  let rawWin = 0;
  let freeSpinsAwarded = 0;
  let hitSafetyLimit = false;

  for (;;) {
    if (
      cascades.length >= MATH_CONFIG.maxCascadesPerSpin &&
      findClusters(current.grid).length > 0
    ) {
      hitSafetyLimit = true;
      break;
    }
    const result = applyCascadeStep(current, ctx, cascades.length);
    current = result.state;
    freeSpinsAwarded += result.freeSpinsAwarded;
    if (result.step === null) {
      trailingSpecials = result.specialsApplied;
      break;
    }
    cascades.push(result.step);
    rawWin = roundCoins(rawWin + result.step.stepWin);
  }

  return { cascades, trailingSpecials, state: current, rawWin, freeSpinsAwarded, hitSafetyLimit };
}

// ---------------------------------------------------------------------------
// PRNG-bound generation
// ---------------------------------------------------------------------------

/**
 * Fill bound to the PRNG.
 * Base: a spawned cell is a Scatter with `scatterSpawnChanceBase` only when `allowScatters`
 * and its column has no Scatter yet; otherwise BASE_SYMBOL_WEIGHTS without `red_orb` when
 * `redOrbOnGrid` and without `blue_orb` when `blueOrbOnGrid` (max 1 of each, design S7).
 * Underworld: UNDERWORLD_SYMBOL_WEIGHTS (10 paying symbols, `green_orb`, both Anubis variants; never
 * Soul Orbs or Scatters, so `allowScatters` must be false and the orb flags are ignored);
 * either Anubis variant draws its value from UNDERWORLD_MODIFIER_WEIGHTS.
 */
export function createPrngFill(
  rng: SeededPRNG,
  mode: PlayMode,
  options: { allowScatters: boolean },
): SymbolFill {
  const { allowScatters } = options;
  const tables = rng.fork('premium').pickWeighted(SPIN_TABLES);
  if (mode === 'underworld') {
    if (allowScatters) throw new RangeError('Hand of Anubis: the Underworld has no Scatters');
    return (request) => {
      // Clumping (virtual reel strips): copy a paying neighbour, vertical first.
      for (const [neighbour, axis] of [
        [request.verticalNeighbour, 'vertical'],
        [request.horizontalNeighbour, 'horizontal'],
      ] as const) {
        if (neighbour === undefined || !isPaying(neighbour)) continue;
        const chances = HIGH_SET.has(neighbour) ? UNDERWORLD_CLUMPING.premium : UNDERWORLD_CLUMPING.low;
        if (rng.nextBool(chances[axis])) return { symbol: neighbour };
      }
      const table = request.columnActive
        ? tables.active
        : tables.underworld;
      const symbol = rng.pickWeighted(table);
      if (symbol === 'anubis_mult' || symbol === 'epic_anubis_mult') {
        return { symbol, modifierValue: rng.pickWeighted(UNDERWORLD_MODIFIER_WEIGHTS) };
      }
      return { symbol };
    };
  }
  return (request) => {
    if (
      allowScatters &&
      !request.columnHasScatter &&
      rng.nextBool(MATH_CONFIG.scatterSpawnChanceBase)
    ) {
      return { symbol: 'scatter' };
    }
    const table =
      tables.byOrbMask[(request.redOrbOnGrid ? 1 : 0) + (request.blueOrbOnGrid ? 2 : 0)];
    return { symbol: rng.pickWeighted(table) };
  };
}

/**
 * Initial base grid, col 0→4 and row 0→5, uids from 1. Natural: each column gets one Scatter
 * with `scatterColumnChanceBase` on a uniform row. forceBonus: `shuffle([0..4])`, the first 3
 * (Underworld) or 4 (Judgment) columns get one Scatter each, the others none.
 */
function generateBaseInitialGrid(
  rng: SeededPRNG,
  forceBonus: BonusKind | null,
): { grid: Grid; nextUid: number } {
  let forcedColumns: ReadonlySet<number> | null = null;
  if (forceBonus !== null) {
    const count =
      forceBonus === 'underworld' ? MATH_CONFIG.scattersForUnderworld : MATH_CONFIG.scattersForJudgment;
    const order = rng.shuffle(Array.from({ length: GRID_COLS }, (_, col) => col));
    forcedColumns = new Set(order.slice(0, count));
  }

  const fill = createPrngFill(rng, 'base', { allowScatters: false });
  const grid: Grid = [];
  let uid = 1;
  // Orbs already placed, so the initial grid also holds at most 1 red and 1 blue orb.
  let redOrbs = 0;
  let blueOrbs = 0;

  for (let col = 0; col < GRID_COLS; col++) {
    const hasScatter =
      forcedColumns !== null
        ? forcedColumns.has(col)
        : rng.nextBool(MATH_CONFIG.scatterColumnChanceBase);
    const scatterRow = hasScatter ? rng.nextInt(0, GRID_ROWS - 1) : -1;

    const column: Cell[] = [];
    for (let row = 0; row < GRID_ROWS; row++) {
      if (row === scatterRow) {
        column.push({ uid, symbol: 'scatter' });
      } else {
        const spawned = fill({
          col,
          toRow: row,
          mode: 'base',
          columnHasScatter: hasScatter,
          redOrbOnGrid: redOrbs >= MATH_CONFIG.maxRedOrbsOnGrid,
          blueOrbOnGrid: blueOrbs >= MATH_CONFIG.maxBlueOrbsOnGrid,
        });
        if (spawned.symbol === 'red_orb') redOrbs += 1;
        else if (spawned.symbol === 'blue_orb') blueOrbs += 1;
        column.push(createCell(uid, spawned));
      }
      uid += 1;
    }
    grid.push(column);
  }

  return { grid, nextUid: uid };
}

/**
 * Initial Underworld grid, col 0→4 and row 0→5, uids from 1, Underworld fill: paying symbols,
 * Green Orbs (inactive columns only) and Anubis multipliers (no Soul Orbs, no Scatters).
 */
function generateUnderworldInitialGrid(
  rng: SeededPRNG,
  columns: readonly ColumnState[],
): { grid: Grid; nextUid: number } {
  const fill = createPrngFill(rng, 'underworld', { allowScatters: false });
  const grid: Grid = [];
  let uid = 1;

  for (let col = 0; col < GRID_COLS; col++) {
    let columnActiveOrHasGreenOrb = columns[col]?.active === true;
    const column: Cell[] = [];
    for (let row = 0; row < GRID_ROWS; row++) {
      const spawned = fill({
        col,
        toRow: row,
        mode: 'underworld',
        columnHasScatter: false,
        redOrbOnGrid: false,
        blueOrbOnGrid: false,
        columnActive: columnActiveOrHasGreenOrb,
        verticalNeighbour: column[row - 1]?.symbol,
        horizontalNeighbour: grid[col - 1]?.[row]?.symbol,
      });
      if (spawned.symbol === 'green_orb') {
        columnActiveOrHasGreenOrb = true;
      }
      column.push(createCell(uid, spawned));
      uid += 1;
    }
    grid.push(column);
  }

  return { grid, nextUid: uid };
}

// ---------------------------------------------------------------------------
// Shared helpers
// ---------------------------------------------------------------------------

function assertBaseBet(baseBet: number): void {
  if (typeof baseBet !== 'number' || !Number.isFinite(baseBet) || baseBet <= 0) {
    throw new RangeError(`Hand of Anubis: baseBet must be a finite number > 0 (got ${String(baseBet)})`);
  }
}

function assertNonNegativeInteger(name: string, value: number, max = Number.MAX_SAFE_INTEGER): void {
  if (!Number.isInteger(value) || value < 0 || value > max) {
    throw new RangeError(`Hand of Anubis: ${name} must be an integer in [0, ${max}] (got ${String(value)})`);
  }
}

function validateColumns(columns: readonly ColumnState[]): void {
  if (columns.length !== GRID_COLS) {
    throw new RangeError(`Hand of Anubis: columns must have ${GRID_COLS} entries (got ${columns.length})`);
  }
  for (const column of columns) {
    if (
      !Number.isFinite(column.multiplier) ||
      column.multiplier < 0 ||
      column.multiplier > MATH_CONFIG.maxReelMultiplier ||
      typeof column.active !== 'boolean'
    ) {
      throw new RangeError(
        `Hand of Anubis: invalid column state ${JSON.stringify(column)} (multiplier in [0, ${MATH_CONFIG.maxReelMultiplier}], active boolean)`,
      );
    }
  }
}

function bonusTriggerFor(scatterCount: number): BonusKind | null {
  if (scatterCount >= MATH_CONFIG.scattersForJudgment) return 'judgment';
  if (scatterCount === MATH_CONFIG.scattersForUnderworld) return 'underworld';
  return null;
}

function stakeFor(baseBet: number, forceBonus: BonusKind | null): number {
  if (forceBonus === 'underworld') return roundCoins(baseBet * MATH_CONFIG.buyUnderworldCostMultiplier);
  if (forceBonus === 'judgment') return roundCoins(baseBet * MATH_CONFIG.buyJudgmentCostMultiplier);
  return roundCoins(baseBet);
}

/** Final multiplier of each Soul Orb by ascending uid (orbs are never removed during a spin). */
function soulOrbMultipliersOf(finalGrid: Grid): number[] {
  return findCells(finalGrid, (c) => isSoulOrb(c.symbol))
    .map(({ cell }) => cell)
    .sort((a, b) => a.uid - b.uid)
    .map((cell) => cell.orbMultiplier ?? 1);
}

function maxOf(values: readonly number[]): number {
  return values.reduce((acc, m) => Math.max(acc, m), 0);
}

function emptyMetrics(kind: HandOfAnubisMetrics['kind']): HandOfAnubisMetrics {
  return {
    game: 'hand-of-anubis',
    kind,
    cascadeCount: 0,
    soulOrbMultipliers: [],
    maxSoulOrbMultiplier: 0,
    underworldColumnsActivated: 0,
    maxColumnMultiplier: 0,
    freeSpinsPlayed: 0,
    respinsPlayed: 0,
    iceBlocksCreated: 0,
    crusherTriggers: 0,
    maxTopMultiplier: 0,
    boardMultiplier: 0,
    bonusTrigger: null,
  };
}

function baseMetrics(
  finalGrid: Grid,
  cascadeCount: number,
  bonusTrigger: BonusKind | null,
): HandOfAnubisMetrics {
  const soulOrbMultipliers = soulOrbMultipliersOf(finalGrid);
  return {
    ...emptyMetrics('base'),
    cascadeCount,
    soulOrbMultipliers,
    maxSoulOrbMultiplier: maxOf(soulOrbMultipliers),
    bonusTrigger,
  };
}

// ---------------------------------------------------------------------------
// Base spin
// ---------------------------------------------------------------------------

/**
 * One base spin with its full timeline. `rng` takes precedence over `seed`. The win cap
 * (`remainingWinCap`, Sweet Bonanza handling) is applied after the last PRNG draw.
 * Throws RangeError for an invalid `baseBet` or `forceBonus`, and Error if the cascade
 * safety limit is reached with clusters still on the grid.
 */
export function resolveBaseSpin(options: BaseSpinOptions): BaseSpinTimeline {
  const { baseBet } = options;
  assertBaseBet(baseBet);
  const forceBonus = options.forceBonus ?? null;
  if (forceBonus !== null && forceBonus !== 'underworld' && forceBonus !== 'judgment') {
    throw new RangeError(`Hand of Anubis: invalid forceBonus ${String(forceBonus)}`);
  }

  const rng = options.rng ?? new SeededPRNG(options.seed);
  const initial = generateBaseInitialGrid(rng, forceBonus);
  const state: CascadeState = {
    grid: initial.grid,
    nextUid: initial.nextUid,
    columns: initialColumns(),
    activationsUsed: 0,
    appliedSpecialUids: [],
  };
  const fill = createPrngFill(rng, 'base', { allowScatters: forceBonus === null });
  const resolution = resolveCascades(state, { mode: 'base', baseBet, fill });
  if (resolution.hitSafetyLimit) {
    throw new Error(
      `Hand of Anubis: maxCascadesPerSpin (${MATH_CONFIG.maxCascadesPerSpin}) reached with clusters left (seed ${rng.getSeed()})`,
    );
  }

  const finalGrid = cloneGrid(resolution.state.grid);
  const scatterPositions = findScatters(finalGrid);
  const bonusTrigger = bonusTriggerFor(scatterPositions.length);
  const rawTotalWin = resolution.rawWin;
  const { totalWin, cappedAtMaxWin } = applyWinCap(
    rawTotalWin,
    effectiveWinCap(baseBet, options.remainingWinCap),
  );

  return {
    game: 'hand-of-anubis',
    kind: 'base_spin',
    seed: rng.getSeed(),
    baseBet,
    totalStake: stakeFor(baseBet, forceBonus),
    forceBonus,
    initialGrid: cloneGrid(initial.grid),
    cascades: resolution.cascades,
    finalGrid,
    scatters: { count: scatterPositions.length, positions: scatterPositions },
    bonusTrigger,
    rawTotalWin,
    totalWin,
    cappedAtMaxWin,
    winTier: classifyWinTier(totalWin, baseBet),
    metrics: baseMetrics(finalGrid, resolution.cascades.length, bonusTrigger),
  };
}

// ---------------------------------------------------------------------------
// Underworld
// ---------------------------------------------------------------------------

/**
 * One Underworld free spin from an explicit column state. `rng` takes precedence over `seed`.
 * Defaults: `columns` = 5 inactive columns at 0, `activationsUsed` = number of active
 * columns in `columns`, `spinIndex` = 0, `freeSpinsRemaining` = 0 (free spins left after
 * deducting this one). No Soul Orbs, Wilds or Scatters: cells are paying symbols, Green Orbs
 * and Anubis multipliers; cluster pays use max(1, sum of active columns) and the column
 * state carries over. Pass `rng: root.fork(\`underworld:${i}\`)` (or its seed) to replay
 * spin `i` of a session.
 * The cap (`remainingWinCap`) is applied after the last PRNG draw, so generation is the same
 * for any cap. Throws RangeError for invalid input, and Error if the cascade safety limit is
 * reached with clusters left.
 */
export function resolveUnderworldSpin(options: UnderworldSpinOptions): UnderworldSpinTimeline {
  const { baseBet } = options;
  assertBaseBet(baseBet);
  const columnsBefore = (options.columns ?? initialColumns()).map((c) => ({ ...c }));
  validateColumns(columnsBefore);
  const activationsBefore =
    options.activationsUsed ?? columnsBefore.filter((c) => c.active).length;
  assertNonNegativeInteger('activationsUsed', activationsBefore, MATH_CONFIG.maxColumnActivations);
  const spinIndex = options.spinIndex ?? 0;
  assertNonNegativeInteger('spinIndex', spinIndex);
  const freeSpinsRemainingBefore = options.freeSpinsRemaining ?? 0;
  assertNonNegativeInteger('freeSpinsRemaining', freeSpinsRemainingBefore);

  const rng = options.rng ?? new SeededPRNG(options.seed);
  const initial = generateUnderworldInitialGrid(rng, columnsBefore);
  const state: CascadeState = {
    grid: initial.grid,
    nextUid: initial.nextUid,
    columns: columnsBefore.map((c) => ({ ...c })),
    activationsUsed: activationsBefore,
    appliedSpecialUids: [],
  };
  const fill = createPrngFill(rng, 'underworld', { allowScatters: false });
  const resolution = resolveCascades(state, { mode: 'underworld', baseBet, fill });
  if (resolution.hitSafetyLimit) {
    throw new Error(
      `Hand of Anubis: maxCascadesPerSpin (${MATH_CONFIG.maxCascadesPerSpin}) reached with clusters left in the Underworld (seed ${rng.getSeed()})`,
    );
  }

  const finalGrid = cloneGrid(resolution.state.grid);
  const columnsAfter = resolution.state.columns.map((c) => ({ ...c }));
  const activationsAfter = resolution.state.activationsUsed;
  const rawTotalWin = resolution.rawWin;
  const { totalWin, cappedAtMaxWin } = applyWinCap(
    rawTotalWin,
    effectiveWinCap(baseBet, options.remainingWinCap),
  );

  return {
    game: 'hand-of-anubis',
    kind: 'underworld_spin',
    seed: rng.getSeed(),
    baseBet,
    spinIndex,
    freeSpinsRemainingBefore,
    freeSpinsAwarded: resolution.freeSpinsAwarded,
    freeSpinsRemainingAfter: freeSpinsRemainingBefore + resolution.freeSpinsAwarded,
    columnsBefore,
    columnsAfter,
    activationsBefore,
    activationsAfter,
    initialGrid: cloneGrid(initial.grid),
    cascades: resolution.cascades,
    trailingSpecials: resolution.trailingSpecials,
    finalGrid,
    rawTotalWin,
    totalWin,
    cappedAtMaxWin,
    winTier: classifyWinTier(totalWin, baseBet),
    metrics: {
      // No Soul Orbs in the Underworld: soulOrbMultipliers stays [] and maxSoulOrbMultiplier 0.
      ...emptyMetrics('underworld'),
      cascadeCount: resolution.cascades.length,
      underworldColumnsActivated: activationsAfter - activationsBefore,
      maxColumnMultiplier: maxOf(columnsAfter.map((c) => c.multiplier)),
      freeSpinsPlayed: 1,
    },
  };
}

/**
 * A full Underworld session: 10 free spins plus greenOrbFreeSpins per column activation
 * (max 5). Free spin `i` uses `root.fork(\`underworld:${i}\`)`. Session cap =
 * min(remainingSessionCap(baseBet, sessionWinSoFar), effectiveWinCap(baseBet, remainingWinCap));
 * each spin gets `roundCoins(sessionCap − accumulated)` and the session stops at the first
 * spin with `cappedAtMaxWin` (no further spins). Throws RangeError for invalid input, and Error
 * if a spin hits the cascade safety limit or the free-spin guard is reached with spins left.
 */
export function resolveUnderworldSession(options: UnderworldSessionOptions): UnderworldSession {
  const { baseBet } = options;
  assertBaseBet(baseBet);
  const sessionWinSoFar = options.sessionWinSoFar ?? 0;
  if (!Number.isFinite(sessionWinSoFar) || sessionWinSoFar < 0) {
    throw new RangeError(
      `Hand of Anubis: sessionWinSoFar must be a finite number >= 0 (got ${String(sessionWinSoFar)})`,
    );
  }

  const root = options.rng ?? new SeededPRNG(options.seed);
  const sessionCap = Math.min(
    remainingSessionCap(baseBet, sessionWinSoFar),
    effectiveWinCap(baseBet, options.remainingWinCap),
  );

  const spins: UnderworldSpinTimeline[] = [];
  const columnsBySpin: ColumnState[][] = [];
  let remaining: number = MATH_CONFIG.underworldInitialFreeSpins;
  let columns = initialColumns();
  let activations = 0;
  let acc = 0;
  let cappedAtMaxWin = false;

  while (remaining > 0) {
    if (spins.length >= MAX_UNDERWORLD_FREE_SPINS) {
      throw new Error(
        `Hand of Anubis: Underworld guard of ${MAX_UNDERWORLD_FREE_SPINS} free spins reached with ${remaining} left (seed ${root.getSeed()})`,
      );
    }
    const i = spins.length;
    remaining -= 1;
    const spin = resolveUnderworldSpin({
      baseBet,
      rng: root.fork(`underworld:${i}`),
      columns,
      activationsUsed: activations,
      spinIndex: i,
      freeSpinsRemaining: remaining,
      remainingWinCap: roundCoins(sessionCap - acc),
    });
    spins.push(spin);
    columnsBySpin.push(spin.columnsAfter.map((c) => ({ ...c })));
    acc = roundCoins(acc + spin.totalWin);
    columns = spin.columnsAfter.map((c) => ({ ...c }));
    activations = spin.activationsAfter;
    remaining = spin.freeSpinsRemainingAfter;
    if (spin.cappedAtMaxWin) {
      cappedAtMaxWin = true;
      break;
    }
  }

  const finalColumns = columns.map((c) => ({ ...c }));

  return {
    game: 'hand-of-anubis',
    kind: 'underworld_session',
    seed: root.getSeed(),
    baseBet,
    sessionWinSoFar,
    sessionCap,
    spins,
    columnsBySpin,
    freeSpinsPlayed: spins.length,
    columnsActivated: activations,
    finalColumns,
    endReason: cappedAtMaxWin ? 'max_win' : 'free_spins_exhausted',
    totalWin: acc,
    cappedAtMaxWin,
    winTier: classifyWinTier(acc, baseBet),
    metrics: {
      ...emptyMetrics('underworld'),
      cascadeCount: spins.reduce((n, s) => n + s.metrics.cascadeCount, 0),
      underworldColumnsActivated: activations,
      maxColumnMultiplier: maxOf(finalColumns.map((c) => c.multiplier)),
      freeSpinsPlayed: spins.length,
    },
  };
}
