import { SeededPRNG } from '../../../core/rng/prng';
import {
  ANUBIS_SKULL_VALUE_WEIGHTS,
  classifyWinTier,
  EPIC_ANUBIS_SKULL_VALUE_WEIGHTS,
  EPIC_SKULL_VALUE_WEIGHTS,
  GRID_COLS,
  GRID_ROWS,
  JUDGMENT_BLOCK_WEIGHTS,
  JUDGMENT_INITIAL_TOP_WEIGHTS,
  MATH_CONFIG,
  SKULL_VALUE_WEIGHTS,
} from '../config/mathConfig';
import type { JudgmentBlockKind } from '../config/symbols';
import { applyWinCap, effectiveWinCap, remainingSessionCap, roundCoins } from './cap';
import type {
  CrusherEvent,
  DroppedBlock,
  HandOfAnubisMetrics,
  IceEvent,
  JudgmentDrop,
  JudgmentEndReason,
  JudgmentRespinStep,
  JudgmentRespinTimeline,
  JudgmentSession,
  JudgmentSessionOptions,
  JudgmentSpinOptions,
  JudgmentState,
  PersistentBlock,
  TopUpdate,
} from './types';

type ModifierKind = TopUpdate['kind'];
type Blocks = JudgmentState['blocks'];

const BOTTOM_ROW = GRID_ROWS - 1;
const FULL_BOARD_BLOCKS = GRID_COLS * GRID_ROWS;

const BLOCK_KINDS: ReadonlySet<JudgmentBlockKind> = new Set<JudgmentBlockKind>([
  'blank',
  'skull',
  'epic_skull',
  'anubis_skull',
  'epic_anubis_skull',
  'ice',
  'crusher',
]);

function isModifier(kind: JudgmentBlockKind): kind is ModifierKind {
  return (
    kind === 'skull' || kind === 'epic_skull' || kind === 'anubis_skull' || kind === 'epic_anubis_skull'
  );
}

// ---------------------------------------------------------------------------
// Validation and copies
// ---------------------------------------------------------------------------

function assertBaseBet(baseBet: number): void {
  if (typeof baseBet !== 'number' || !Number.isFinite(baseBet) || baseBet <= 0) {
    throw new RangeError(`Hand of Anubis: baseBet must be a finite number > 0 (got ${String(baseBet)})`);
  }
}

function assertNonNegativeInteger(name: string, value: number): void {
  if (!Number.isInteger(value) || value < 0) {
    throw new RangeError(`Hand of Anubis: ${name} must be an integer >= 0 (got ${String(value)})`);
  }
}

/** 5 finite tops in [0, maxReelMultiplier]. */
function validateTops(name: string, tops: readonly number[]): void {
  if (!Array.isArray(tops) || tops.length !== GRID_COLS) {
    throw new RangeError(`Hand of Anubis: ${name} must have ${GRID_COLS} values`);
  }
  for (const top of tops) {
    if (typeof top !== 'number' || !Number.isFinite(top) || top < 0 || top > MATH_CONFIG.maxReelMultiplier) {
      throw new RangeError(
        `Hand of Anubis: ${name} values must be finite numbers in [0, ${MATH_CONFIG.maxReelMultiplier}] (got ${String(top)})`,
      );
    }
  }
}

/** Shape checks: 5 tops, 5 x 6 blocks stacked from row 5 without holes, respins and uid counters. */
function validateState(state: JudgmentState): void {
  validateTops('state.tops', state.tops);
  if (!Array.isArray(state.blocks) || state.blocks.length !== GRID_COLS) {
    throw new RangeError(`Hand of Anubis: state.blocks must have ${GRID_COLS} columns`);
  }
  for (let col = 0; col < GRID_COLS; col++) {
    const column = state.blocks[col];
    if (!Array.isArray(column) || column.length !== GRID_ROWS) {
      throw new RangeError(`Hand of Anubis: state.blocks[${col}] must have ${GRID_ROWS} rows`);
    }
    let seenEmpty = false;
    for (let row = BOTTOM_ROW; row >= 0; row--) {
      const block = column[row];
      if (block === null) {
        seenEmpty = true;
        continue;
      }
      if (seenEmpty) {
        throw new RangeError(`Hand of Anubis: state.blocks[${col}] has a hole below row ${row}`);
      }
      if (!Number.isFinite(block.value) || block.value < 0 || (block.origin !== 'ice' && block.origin !== 'crushed')) {
        throw new RangeError(`Hand of Anubis: invalid persistent block ${JSON.stringify(block)}`);
      }
    }
  }
  assertNonNegativeInteger('state.respinsLeft', state.respinsLeft);
  if (!Number.isInteger(state.nextUid) || state.nextUid < 1) {
    throw new RangeError(`Hand of Anubis: state.nextUid must be an integer >= 1 (got ${String(state.nextUid)})`);
  }
}

function validateDrops(drops: ReadonlyArray<JudgmentDrop | null>): void {
  if (!Array.isArray(drops) || drops.length !== GRID_COLS) {
    throw new RangeError(`Hand of Anubis: drops must have ${GRID_COLS} entries (one per column, null = none)`);
  }
  for (const drop of drops) {
    if (drop === null) continue;
    if (!BLOCK_KINDS.has(drop.kind)) {
      throw new RangeError(`Hand of Anubis: unknown Judgment block kind ${String(drop.kind)}`);
    }
    if (isModifier(drop.kind)) {
      const v = drop.value;
      if (typeof v !== 'number' || !Number.isFinite(v) || v < 0) {
        throw new RangeError(
          `Hand of Anubis: ${drop.kind} needs a finite value >= 0 (got ${String(v)})`,
        );
      }
    }
  }
}

function cloneBlocks(blocks: Blocks): Blocks {
  return blocks.map((column) => column.map((b) => (b === null ? null : { ...b })));
}

function cloneState(state: JudgmentState): JudgmentState {
  return {
    tops: [...state.tops],
    blocks: cloneBlocks(state.blocks),
    respinsLeft: state.respinsLeft,
    nextUid: state.nextUid,
  };
}

function blockCount(column: ReadonlyArray<PersistentBlock | null>): number {
  return column.reduce((n, b) => (b === null ? n : n + 1), 0);
}

function emptyBoard(): Blocks {
  return Array.from({ length: GRID_COLS }, () => Array.from({ length: GRID_ROWS }, () => null));
}

// ---------------------------------------------------------------------------
// Pure rules
// ---------------------------------------------------------------------------

/**
 * Initial Judgment state: the 5 given tops, an empty block board, `judgmentRespins` (3)
 * respins and `nextUid` 1. Throws RangeError unless `tops` has 5 finite values in
 * [0, maxReelMultiplier].
 */
export function createJudgmentState(tops: readonly number[]): JudgmentState {
  validateTops('tops', tops);
  return {
    tops: [...tops],
    blocks: emptyBoard(),
    respinsLeft: MATH_CONFIG.judgmentRespins,
    nextUid: 1,
  };
}

/** Sum of the persistent block values (the board multiplier). */
export function boardMultiplier(state: JudgmentState): number {
  let sum = 0;
  for (const column of state.blocks) {
    for (const block of column) {
      if (block !== null) sum += block.value;
    }
  }
  return sum;
}

function totalBlocks(blocks: Blocks): number {
  return blocks.reduce((n, column) => n + blockCount(column), 0);
}

/**
 * Resolves one Judgment respin from an explicit state and explicit drops (no PRNG), without
 * mutating either argument. `drops[col]` is the block for column `col`, or null for none.
 * A block sent to a full column (6 persistent blocks) is ignored and reported as not received.
 * Each received block gets `uid = nextUid++` in column order.
 *
 * Phases (each over columns 0 → 4):
 * 1. Modifiers: `skull` +N on its top, `epic_skull` +N on all 5 tops, `anubis_skull` ×N on its
 *    top, `epic_anubis_skull` ×N on all 5 tops; each top clamped to maxReelMultiplier. An epic
 *    block updates all tops when it resolves, so it affects columns left and right of it.
 * 2. `ice`: persistent block with its column top (after phase 1) on the lowest free row; the
 *    top is kept.
 * 3. `crusher`: the column's persistent blocks become one block on row 5 with their sum,
 *    clamped to judgmentBlockCap; an empty column is unchanged but still counts as special.
 *
 * Respins: 3 if any received block is not `blank`, otherwise respinsLeft − 1 (min 0).
 * `respinIndex` only labels the step. Throws RangeError for a malformed state or drops.
 */
export function resolveJudgmentRespin(
  state: JudgmentState,
  drops: ReadonlyArray<JudgmentDrop | null>,
  respinIndex = 0,
): { state: JudgmentState; step: JudgmentRespinStep } {
  validateState(state);
  validateDrops(drops);
  assertNonNegativeInteger('respinIndex', respinIndex);

  const next = cloneState(state);
  const topsBefore = [...state.tops];
  const blocksBefore = cloneBlocks(state.blocks);
  const cap = MATH_CONFIG.maxReelMultiplier;

  // Received blocks and landing rows.
  const received: Array<DroppedBlock | null> = [];
  for (let col = 0; col < GRID_COLS; col++) {
    const drop = drops[col];
    const count = blockCount(next.blocks[col]);
    if (drop === null || count >= GRID_ROWS) {
      received.push(null);
      continue;
    }
    const dropped: DroppedBlock = {
      uid: next.nextUid,
      col,
      kind: drop.kind,
      landingRow: BOTTOM_ROW - count,
    };
    if (isModifier(drop.kind)) dropped.value = drop.value;
    next.nextUid += 1;
    received.push(dropped);
  }

  // Phase 1: modifiers.
  const topUpdates: TopUpdate[] = [];
  const updateTop = (sourceCol: number, kind: ModifierKind, value: number, col: number): void => {
    const before = next.tops[col];
    const raw = kind === 'skull' || kind === 'epic_skull' ? before + value : before * value;
    const after = Math.min(cap, raw);
    next.tops[col] = after;
    topUpdates.push({ order: topUpdates.length, sourceCol, kind, value, col, before, after });
  };
  for (const drop of received) {
    if (drop === null || !isModifier(drop.kind)) continue;
    const value = drop.value ?? 0;
    if (drop.kind === 'skull' || drop.kind === 'anubis_skull') {
      updateTop(drop.col, drop.kind, value, drop.col);
    } else {
      for (let col = 0; col < GRID_COLS; col++) updateTop(drop.col, drop.kind, value, col);
    }
  }

  // Phase 2: ice.
  const ice: IceEvent[] = [];
  for (const drop of received) {
    if (drop === null || drop.kind !== 'ice') continue;
    const value = next.tops[drop.col];
    next.blocks[drop.col][drop.landingRow] = { uid: drop.uid, value, origin: 'ice' };
    ice.push({ col: drop.col, uid: drop.uid, value, toRow: drop.landingRow });
  }

  // Phase 3: crusher.
  const crushers: CrusherEvent[] = [];
  for (const drop of received) {
    if (drop === null || drop.kind !== 'crusher') continue;
    const column = next.blocks[drop.col];
    const destroyed: PersistentBlock[] = [];
    for (let row = BOTTOM_ROW; row >= 0; row--) {
      const block = column[row];
      if (block !== null) destroyed.push({ ...block });
    }
    if (destroyed.length === 0) {
      crushers.push({ col: drop.col, destroyed, result: null, clamped: false });
      continue;
    }
    const sum = destroyed.reduce((s, b) => s + b.value, 0);
    const clamped = sum > MATH_CONFIG.judgmentBlockCap;
    const result: PersistentBlock = {
      uid: drop.uid,
      value: Math.min(MATH_CONFIG.judgmentBlockCap, sum),
      origin: 'crushed',
    };
    next.blocks[drop.col] = Array.from({ length: GRID_ROWS }, () => null);
    next.blocks[drop.col][BOTTOM_ROW] = { ...result };
    crushers.push({ col: drop.col, destroyed, result, clamped });
  }

  const hadSpecial = received.some((d) => d !== null && d.kind !== 'blank');
  next.respinsLeft = hadSpecial ? MATH_CONFIG.judgmentRespins : Math.max(0, state.respinsLeft - 1);

  const step: JudgmentRespinStep = {
    respinIndex,
    respinsBefore: state.respinsLeft,
    topsBefore,
    blocksBefore,
    drops: received,
    topUpdates,
    ice,
    crushers,
    hadSpecial,
    respinsAfter: next.respinsLeft,
    topsAfter: [...next.tops],
    blocksAfter: cloneBlocks(next.blocks),
    boardMultiplier: boardMultiplier(next),
  };
  return { state: next, step };
}

// ---------------------------------------------------------------------------
// PRNG-bound resolvers
// ---------------------------------------------------------------------------

/**
 * One block per non-full column (columns 0 → 4) from JUDGMENT_BLOCK_WEIGHTS; modifier values
 * from their own tables (drawn right after the kind); null for full columns (no PRNG draw).
 */
export function drawJudgmentDrops(rng: SeededPRNG, state: JudgmentState): Array<JudgmentDrop | null> {
  const drops: Array<JudgmentDrop | null> = [];
  for (let col = 0; col < GRID_COLS; col++) {
    if (blockCount(state.blocks[col]) >= GRID_ROWS) {
      drops.push(null);
      continue;
    }
    const kind = rng.pickWeighted(JUDGMENT_BLOCK_WEIGHTS);
    switch (kind) {
      case 'skull':
        drops.push({ kind, value: rng.pickWeighted(SKULL_VALUE_WEIGHTS) });
        break;
      case 'epic_skull':
        drops.push({ kind, value: rng.pickWeighted(EPIC_SKULL_VALUE_WEIGHTS) });
        break;
      case 'anubis_skull':
        drops.push({ kind, value: rng.pickWeighted(ANUBIS_SKULL_VALUE_WEIGHTS) });
        break;
      case 'epic_anubis_skull':
        drops.push({ kind, value: rng.pickWeighted(EPIC_ANUBIS_SKULL_VALUE_WEIGHTS) });
        break;
      default:
        drops.push({ kind });
    }
  }
  return drops;
}

function emptyJudgmentMetrics(): HandOfAnubisMetrics {
  return {
    game: 'hand-of-anubis',
    kind: 'judgment',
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

function crusherTriggersOf(step: JudgmentRespinStep): number {
  return step.crushers.filter((c) => c.destroyed.length > 0).length;
}

/** Draws, resolves and caps one respin. `cap` is already an effective cap in coins. */
function playRespin(
  baseBet: number,
  state: JudgmentState,
  rng: SeededPRNG,
  cap: number,
  respinIndex: number,
): { state: JudgmentState; timeline: JudgmentRespinTimeline } {
  const drops = drawJudgmentDrops(rng, state);
  const resolved = resolveJudgmentRespin(state, drops, respinIndex);
  const { step } = resolved;
  // The board value is cumulative, so the raw win is the whole board (design S23).
  const rawTotalWin = roundCoins(step.boardMultiplier * baseBet);
  const { totalWin, cappedAtMaxWin } = applyWinCap(rawTotalWin, cap);
  const timeline: JudgmentRespinTimeline = {
    game: 'hand-of-anubis',
    kind: 'judgment_respin',
    seed: rng.getSeed(),
    baseBet,
    ...step,
    rawTotalWin,
    totalWin,
    cappedAtMaxWin,
    winTier: classifyWinTier(totalWin, baseBet),
    metrics: {
      ...emptyJudgmentMetrics(),
      respinsPlayed: 1,
      iceBlocksCreated: step.ice.length,
      crusherTriggers: crusherTriggersOf(step),
      maxTopMultiplier: Math.max(...step.topsAfter),
      boardMultiplier: step.boardMultiplier,
    },
  };
  return { state: resolved.state, timeline };
}

/**
 * One Judgment respin from an explicit state, drawn with the PRNG (`rng` takes precedence
 * over `seed`). `rawTotalWin = roundCoins(boardMultiplier × baseBet)` (whole board, not the
 * increment); the cap (`remainingWinCap`, Sweet Bonanza handling) is applied after the last
 * PRNG draw. `respinIndex` (default 0) only labels the step. Does not mutate `state`.
 * Throws RangeError for an invalid `baseBet`, state or `respinIndex`.
 */
export function resolveJudgmentSpin(options: JudgmentSpinOptions): JudgmentRespinTimeline {
  const { baseBet } = options;
  assertBaseBet(baseBet);
  validateState(options.state);
  const respinIndex = options.respinIndex ?? 0;
  assertNonNegativeInteger('respinIndex', respinIndex);
  const rng = options.rng ?? new SeededPRNG(options.seed);
  return playRespin(baseBet, options.state, rng, effectiveWinCap(baseBet, options.remainingWinCap), respinIndex)
    .timeline;
}

/**
 * A full Judgment session. Tops: `initialTops` (validated: 5 finite values in
 * [0, maxReelMultiplier]) or 5 draws from JUDGMENT_INITIAL_TOP_WEIGHTS with
 * `root.fork('judgment:tops')`; respin `i` uses `root.fork(\`judgment:${i}\`)`.
 * Session cap = min(remainingSessionCap(baseBet, sessionWinSoFar), effectiveWinCap(baseBet,
 * remainingWinCap)), passed whole to every respin because the board value is cumulative.
 * End, checked in this order after each respin: 'max_win' (respin with cappedAtMaxWin),
 * 'grid_full' (30 persistent blocks), 'respins_exhausted' (0 left), 'safety_limit'
 * (judgmentMaxRespins respins). `totalWin` is the last respin's capped board value.
 * Throws RangeError for an invalid `baseBet`, `sessionWinSoFar` or `initialTops`.
 */
export function resolveJudgmentSession(options: JudgmentSessionOptions): JudgmentSession {
  const { baseBet } = options;
  assertBaseBet(baseBet);
  const sessionWinSoFar = options.sessionWinSoFar ?? 0;
  if (typeof sessionWinSoFar !== 'number' || !Number.isFinite(sessionWinSoFar) || sessionWinSoFar < 0) {
    throw new RangeError(
      `Hand of Anubis: sessionWinSoFar must be a finite number >= 0 (got ${String(sessionWinSoFar)})`,
    );
  }
  if (options.initialTops !== undefined) validateTops('initialTops', options.initialTops);

  const root = options.rng ?? new SeededPRNG(options.seed);
  const sessionCap = Math.min(
    remainingSessionCap(baseBet, sessionWinSoFar),
    effectiveWinCap(baseBet, options.remainingWinCap),
  );

  let initialTops: number[];
  if (options.initialTops !== undefined) {
    initialTops = [...options.initialTops];
  } else {
    const topsRng = root.fork('judgment:tops');
    initialTops = Array.from({ length: GRID_COLS }, () => topsRng.pickWeighted(JUDGMENT_INITIAL_TOP_WEIGHTS));
  }

  let state = createJudgmentState(initialTops);
  const respins: JudgmentRespinTimeline[] = [];
  let endReason: JudgmentEndReason | null = null;

  while (endReason === null) {
    const i = respins.length;
    const played = playRespin(baseBet, state, root.fork(`judgment:${i}`), sessionCap, i);
    state = played.state;
    respins.push(played.timeline);
    if (played.timeline.cappedAtMaxWin) endReason = 'max_win';
    else if (totalBlocks(state.blocks) >= FULL_BOARD_BLOCKS) endReason = 'grid_full';
    else if (state.respinsLeft === 0) endReason = 'respins_exhausted';
    else if (respins.length >= MATH_CONFIG.judgmentMaxRespins) endReason = 'safety_limit';
  }

  // At least one respin is always played (the state starts with 3 respins).
  const last = respins[respins.length - 1];
  const board = boardMultiplier(state);
  const maxTopMultiplier = respins.reduce(
    (m, r) => Math.max(m, ...r.topsAfter),
    Math.max(...initialTops),
  );

  return {
    game: 'hand-of-anubis',
    kind: 'judgment_session',
    seed: root.getSeed(),
    baseBet,
    sessionWinSoFar,
    sessionCap,
    initialTops: [...initialTops],
    respins,
    finalState: cloneState(state),
    boardMultiplier: board,
    endReason,
    totalWin: last.totalWin,
    cappedAtMaxWin: last.cappedAtMaxWin,
    winTier: classifyWinTier(last.totalWin, baseBet),
    metrics: {
      ...emptyJudgmentMetrics(),
      respinsPlayed: respins.length,
      iceBlocksCreated: respins.reduce((n, r) => n + r.metrics.iceBlocksCreated, 0),
      crusherTriggers: respins.reduce((n, r) => n + r.metrics.crusherTriggers, 0),
      maxTopMultiplier,
      boardMultiplier: board,
    },
  };
}
