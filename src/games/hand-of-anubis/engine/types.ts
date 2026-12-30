import type { SeededPRNG } from '../../../core/rng/prng';
import type { WinTier } from '../../../core/types/game';
import type {
  JudgmentBlockKind,
  PayingSymbolId,
  SoulOrbId,
  SymbolId,
  UnderworldSpecialId,
} from '../config/symbols';

export type GameId = 'hand-of-anubis';
export type BonusKind = 'underworld' | 'judgment';
export type PlayMode = 'base' | 'underworld';
export type MetricsKind = 'base' | 'underworld' | 'judgment';

// ---------------------------------------------------------------------------
// Grid
// ---------------------------------------------------------------------------

export interface GridPosition {
  col: number;
  row: number;
}

export interface Cell {
  uid: number;
  symbol: SymbolId;
  /** Soul Orbs only (base game; starts at 1). */
  orbMultiplier?: number;
  /** Normal and epic Anubis multipliers (Underworld; x2, x3, x4, x5 or x10). */
  modifierValue?: number;
}

/** cells[col][row], 5 columns x 6 rows; row 0 is the top. */
export type Grid = Cell[][];

export interface SpawnRequest {
  col: number;
  toRow: number;
  mode: PlayMode;
  columnHasScatter: boolean;
  /**
   * Base game: a `red_orb` / `blue_orb` is already on the grid (including cells spawned
   * earlier in the same step), so the fill must not draw another one (max 1 of each).
   * Ignored in the Underworld, which has no Soul Orbs.
   */
  redOrbOnGrid: boolean;
  blueOrbOnGrid: boolean;
  /**
   * Underworld: true when `columns[col].active === true`, so `green_orb` is excluded
   * from the symbol weight table for that column.
   */
  columnActive?: boolean;
  /**
   * Underworld clumping: symbol already placed next to this cell in the same column
   * (below for refills, above for the initial grid) and in the previous column (same row).
   * Optional; fills that ignore them stay valid.
   */
  verticalNeighbour?: SymbolId;
  horizontalNeighbour?: SymbolId;
}

export interface SpawnedSymbol {
  symbol: SymbolId;
  modifierValue?: number;
}

/** Injectable fill: the public resolvers bind it to the PRNG, tests pass a fixed queue. */
export type SymbolFill = (request: SpawnRequest) => SpawnedSymbol;

export interface ColumnState {
  multiplier: number;
  active: boolean;
}

// ---------------------------------------------------------------------------
// Clusters and cascades
// ---------------------------------------------------------------------------

export interface Cluster {
  symbol: PayingSymbolId;
  /** Sorted by (col, row). */
  positions: GridPosition[];
  /** Includes Wilds. */
  size: number;
  symbolPositions: GridPosition[];
  wildPositions: GridPosition[];
}

export interface ClusterOrb {
  uid: number;
  symbol: SoulOrbId;
  col: number;
  row: number;
  /** Value before this step's growth. */
  multiplier: number;
}

export interface ClusterWin extends Cluster {
  /** Multipliers before growth. Always empty in the Underworld (no Soul Orbs). */
  orbs: ClusterOrb[];
  /** Product of `orbs` multipliers; 1 without orbs, so always 1 in the Underworld. */
  orbProduct: number;
  /** 1 in the base game; max(1, sum of active column multipliers) in the Underworld. */
  columnFactor: number;
  /** Multiple of base bet (PAYTABLE). */
  tablePay: number;
  /** roundCoins(tablePay x baseBet x orbProduct x columnFactor) */
  win: number;
}

export interface OrbGrowth {
  uid: number;
  symbol: SoulOrbId;
  col: number;
  row: number;
  before: number;
  after: number;
}

export interface RemovedCell {
  uid: number;
  col: number;
  row: number;
  symbol: SymbolId;
}

export interface CellFall {
  uid: number;
  col: number;
  fromRow: number;
  toRow: number;
  symbol: SymbolId;
}

export interface CellSpawn {
  uid: number;
  col: number;
  toRow: number;
  /** Negative: start position above the grid. */
  spawnRow: number;
  symbol: SymbolId;
  modifierValue?: number;
}

export interface PendingSpecial {
  uid: number;
  col: number;
  row: number;
  symbol: UnderworldSpecialId;
  modifierValue?: number;
}

export interface SpecialApplication extends PendingSpecial {
  columnBefore: ColumnState;
  columnAfter: ColumnState;
  /** Epic only. Numeric snapshot immediately after this single global event. */
  allMultipliersAfter?: readonly number[];
  freeSpinsAwarded: number;
  activated: boolean;
}

export interface ColumnIncrement {
  col: number;
  amount: number;
  before: number;
  after: number;
}

export interface UnderworldStepInfo {
  specialsApplied: SpecialApplication[];
  /** After specials; used for this step's pays. */
  columnsBeforePay: ColumnState[];
  columnFactor: number;
  increments: ColumnIncrement[];
  columnsAfter: ColumnState[];
}

export interface CascadeStep {
  cascadeIndex: number;
  gridBefore: Grid;
  clusters: ClusterWin[];
  stepWin: number;
  /** Base game only; always empty in the Underworld. */
  orbGrowth: OrbGrowth[];
  removed: RemovedCell[];
  falls: CellFall[];
  spawns: CellSpawn[];
  gridAfter: Grid;
  /** Underworld only. */
  underworld?: UnderworldStepInfo;
}

export interface CascadeState {
  grid: Grid;
  nextUid: number;
  columns: ColumnState[];
  activationsUsed: number;
  appliedSpecialUids: number[];
}

export interface CascadeContext {
  mode: PlayMode;
  baseBet: number;
  fill: SymbolFill;
}

export interface CascadeStepResult {
  state: CascadeState;
  step: CascadeStep | null;
  /** Applied even when the step has no clusters (trailing specials). */
  specialsApplied: SpecialApplication[];
  freeSpinsAwarded: number;
}

export interface CascadeResolution {
  cascades: CascadeStep[];
  trailingSpecials: SpecialApplication[];
  state: CascadeState;
  rawWin: number;
  freeSpinsAwarded: number;
  hitSafetyLimit: boolean;
}

export interface ScatterInfo {
  count: number;
  positions: GridPosition[];
}

// ---------------------------------------------------------------------------
// Outcomes
// ---------------------------------------------------------------------------

export interface HandOfAnubisMetrics {
  game: GameId;
  kind: MetricsKind;
  cascadeCount: number;
  /** Final multiplier of each Soul Orb by ascending uid (base game; always empty in the Underworld). */
  soulOrbMultipliers: number[];
  /** 0 without orbs. */
  maxSoulOrbMultiplier: number;
  underworldColumnsActivated: number;
  maxColumnMultiplier: number;
  freeSpinsPlayed: number;
  respinsPlayed: number;
  iceBlocksCreated: number;
  crusherTriggers: number;
  maxTopMultiplier: number;
  boardMultiplier: number;
  bonusTrigger: BonusKind | null;
}

interface OutcomeBase {
  game: GameId;
  seed: string;
  baseBet: number;
  totalWin: number;
  cappedAtMaxWin: boolean;
  winTier: WinTier;
  metrics: HandOfAnubisMetrics;
}

export interface BaseSpinTimeline extends OutcomeBase {
  kind: 'base_spin';
  /** baseBet, or the buy cost with forceBonus. */
  totalStake: number;
  forceBonus: BonusKind | null;
  initialGrid: Grid;
  cascades: CascadeStep[];
  finalGrid: Grid;
  scatters: ScatterInfo;
  bonusTrigger: BonusKind | null;
  rawTotalWin: number;
}

export interface UnderworldSpinTimeline extends OutcomeBase {
  kind: 'underworld_spin';
  spinIndex: number;
  /** After deducting this spin. */
  freeSpinsRemainingBefore: number;
  freeSpinsAwarded: number;
  freeSpinsRemainingAfter: number;
  columnsBefore: ColumnState[];
  columnsAfter: ColumnState[];
  activationsBefore: number;
  activationsAfter: number;
  initialGrid: Grid;
  cascades: CascadeStep[];
  trailingSpecials: SpecialApplication[];
  finalGrid: Grid;
  rawTotalWin: number;
}

export interface UnderworldSession extends OutcomeBase {
  kind: 'underworld_session';
  sessionWinSoFar: number;
  sessionCap: number;
  spins: UnderworldSpinTimeline[];
  /** columnsAfter of each spin. */
  columnsBySpin: ColumnState[][];
  freeSpinsPlayed: number;
  columnsActivated: number;
  finalColumns: ColumnState[];
  endReason: 'free_spins_exhausted' | 'max_win';
}

// ---------------------------------------------------------------------------
// Judgment
// ---------------------------------------------------------------------------

export interface JudgmentDrop {
  kind: JudgmentBlockKind;
  value?: number;
}

export interface PersistentBlock {
  uid: number;
  value: number;
  origin: 'ice' | 'crushed';
}

export interface JudgmentState {
  /** 5 column tops. */
  tops: number[];
  /** [col][row], row 5 is the bottom. */
  blocks: Array<Array<PersistentBlock | null>>;
  respinsLeft: number;
  nextUid: number;
}

export interface DroppedBlock {
  uid: number;
  col: number;
  kind: JudgmentBlockKind;
  value?: number;
  landingRow: number;
}

export interface TopUpdate {
  order: number;
  sourceCol: number;
  kind: 'skull' | 'epic_skull' | 'anubis_skull' | 'epic_anubis_skull';
  value: number;
  col: number;
  before: number;
  after: number;
}

export interface IceEvent {
  col: number;
  uid: number;
  value: number;
  toRow: number;
}

export interface CrusherEvent {
  col: number;
  destroyed: PersistentBlock[];
  result: PersistentBlock | null;
  clamped: boolean;
}

export interface JudgmentRespinStep {
  respinIndex: number;
  respinsBefore: number;
  topsBefore: number[];
  blocksBefore: JudgmentState['blocks'];
  /** Per column; null = full column. */
  drops: Array<DroppedBlock | null>;
  /** In resolution order. */
  topUpdates: TopUpdate[];
  ice: IceEvent[];
  crushers: CrusherEvent[];
  hadSpecial: boolean;
  respinsAfter: number;
  topsAfter: number[];
  blocksAfter: JudgmentState['blocks'];
  boardMultiplier: number;
}

export interface JudgmentRespinTimeline extends OutcomeBase, JudgmentRespinStep {
  kind: 'judgment_respin';
  /** boardMultiplier x baseBet */
  rawTotalWin: number;
}

export type JudgmentEndReason = 'respins_exhausted' | 'grid_full' | 'max_win' | 'safety_limit';

export interface JudgmentSession extends OutcomeBase {
  kind: 'judgment_session';
  sessionWinSoFar: number;
  sessionCap: number;
  initialTops: number[];
  respins: JudgmentRespinTimeline[];
  finalState: JudgmentState;
  boardMultiplier: number;
  endReason: JudgmentEndReason;
}

// ---------------------------------------------------------------------------
// Round
// ---------------------------------------------------------------------------

export interface HandOfAnubisRound extends OutcomeBase {
  kind: 'round';
  buy: BonusKind | null;
  totalStake: number;
  base: BaseSpinTimeline;
  bonus: UnderworldSession | JudgmentSession | null;
  bonusSkippedAtMaxWin: boolean;
}

// ---------------------------------------------------------------------------
// Resolver options (`rng` takes precedence over `seed`)
// ---------------------------------------------------------------------------

export interface BaseSpinOptions {
  baseBet: number;
  seed?: string | number;
  rng?: SeededPRNG;
  forceBonus?: BonusKind;
  remainingWinCap?: number;
}

export interface UnderworldSpinOptions {
  baseBet: number;
  seed?: string | number;
  rng?: SeededPRNG;
  remainingWinCap?: number;
  columns?: readonly ColumnState[];
  activationsUsed?: number;
  spinIndex?: number;
  freeSpinsRemaining?: number;
}

export interface UnderworldSessionOptions {
  baseBet: number;
  seed?: string | number;
  rng?: SeededPRNG;
  sessionWinSoFar?: number;
  remainingWinCap?: number;
}

export interface JudgmentSpinOptions {
  baseBet: number;
  state: JudgmentState;
  seed?: string | number;
  rng?: SeededPRNG;
  remainingWinCap?: number;
  respinIndex?: number;
}

export interface JudgmentSessionOptions {
  baseBet: number;
  seed?: string | number;
  rng?: SeededPRNG;
  sessionWinSoFar?: number;
  remainingWinCap?: number;
  initialTops?: readonly number[];
}

export interface RoundOptions {
  baseBet: number;
  seed?: string | number;
  /** Requirement 17.1: every public resolver accepts `rng` (precedence over `seed`). */
  rng?: SeededPRNG;
  buy?: BonusKind;
  /**
   * Optional cap left for the whole round (Sweet Bonanza handling). Omitted → round cap
   * (10,000x). The base spin gets it as is and the bonus session gets what is left after
   * the base win, so the round total never exceeds it.
   */
  remainingWinCap?: number;
}
