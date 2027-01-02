import type { WinTier } from '../../../core/types/game';
import type {
  BonusModeId,
  BonusScatterId,
  PayingSymbolId,
  SymbolId,
  VsMultiplier,
} from '../config/symbols';

export type GameId = 'wanted-dead-or-a-wild';

/** Column-major 5×5 grid: grid[col][row], col in 0..4, row in 0..4. */
export type Grid = SymbolId[][];

export interface GridPosition {
  readonly col: number;
  readonly row: number;
}

export interface LineWin {
  /** Payline index 0..14 in PAYLINES. */
  readonly lineIndex: number;
  /** Winning paying symbol (or 'wild' for 5× wild). */
  readonly symbol: PayingSymbolId;
  /** Number of consecutive matching reels from left (3, 4, or 5). */
  readonly count: number;
  /** Exact grid cells participating in this winning line. */
  readonly positions: readonly GridPosition[];
  /** Unmultiplied line payout in coins (baseBet × paytable). */
  readonly basePayout: number;
  /** Sum of expanded VS multipliers crossing this winning combination (0 if none). */
  readonly vsMultiplierSum: number;
  /** Effective multiplier applied to basePayout (vsMultiplierSum > 0 ? vsMultiplierSum : 1). */
  readonly effectiveMultiplier: number;
  /** Final line payout in coins (roundCoins(basePayout × effectiveMultiplier)). */
  readonly totalPayout: number;
}

export interface DuelReelResult {
  readonly reel: number;
  readonly vsRow: number;
  readonly expanded: boolean;
  /** Duelist multipliers for Passo 2 animation (0 when not expanded). */
  readonly outlawMultiplier: VsMultiplier | 0;
  readonly sheriffMultiplier: VsMultiplier | 0;
  readonly winner: 'outlaw' | 'sheriff' | null;
  /** Active multiplier contributed by this expanded VS reel (0 when not expanded). */
  readonly multiplier: VsMultiplier | 0;
}

export interface ScatterTriggerInfo {
  readonly scatter: BonusScatterId;
  readonly bonus: BonusModeId;
  readonly count: number;
  readonly positions: readonly GridPosition[];
}

export interface BaseSpinOptions {
  readonly baseBet: number;
  readonly seed?: string;
  /** Optional bonus buy trigger (forces 3+ matching scatters on the trigger spin). */
  readonly buy?: BonusModeId | null;
  /** Optional remaining round win cap in coins. */
  readonly remainingWinCap?: number;
}

export interface BaseSpinTimeline {
  readonly seed: string;
  readonly baseBet: number;
  readonly buy: BonusModeId | null;
  /** Initial 5×5 grid before VS expansions. */
  readonly initialGrid: Grid;
  /** Final 5×5 grid after expanded VS reels become full-reel Wilds. */
  readonly resolvedGrid: Grid;
  /** All VS reels that landed on this spin (both expanded and non-expanded). */
  readonly duelReels: readonly DuelReelResult[];
  readonly lineWins: readonly LineWin[];
  readonly rawTotalWin: number;
  readonly totalWin: number;
  readonly winTier: WinTier;
  readonly cappedAtMaxWin: boolean;
  readonly scatterTrigger: ScatterTriggerInfo | null;
}

// ---------------------------------------------------------------------------
// Bonus 1: The Great Train Robbery (80× Buy, 10 FS, Sticky Wilds, no VS)
// ---------------------------------------------------------------------------

export interface TrainRobberySpin {
  readonly spinIndex: number;
  readonly seed: string;
  /** Grid drawn before applying existing sticky wilds. */
  readonly rawGrid: Grid;
  /** Final grid with all sticky wilds active (existing + newly landed). */
  readonly resolvedGrid: Grid;
  /** All sticky wild coordinates active on this spin. */
  readonly stickyWilds: readonly GridPosition[];
  /** New wild coordinates that landed and locked on this spin. */
  readonly newStickyWilds: readonly GridPosition[];
  readonly lineWins: readonly LineWin[];
  readonly rawSpinWin: number;
  readonly spinWin: number;
  readonly cumulativeWin: number;
  readonly winTier: WinTier;
  readonly cappedAtMaxWin: boolean;
}

export interface TrainRobberySession {
  readonly kind: 'train';
  readonly seed: string;
  readonly baseBet: number;
  readonly initialSpins: number;
  readonly spins: readonly TrainRobberySpin[];
  readonly finalStickyWilds: readonly GridPosition[];
  readonly totalWin: number;
  readonly winTier: WinTier;
  readonly cappedAtMaxWin: boolean;
}

// ---------------------------------------------------------------------------
// Bonus 2: Duel at Dawn (200× Buy, 10 FS, Boosted DuelReels VS)
// ---------------------------------------------------------------------------

export interface DuelAtDawnSpin {
  readonly spinIndex: number;
  readonly seed: string;
  readonly initialGrid: Grid;
  readonly resolvedGrid: Grid;
  readonly duelReels: readonly DuelReelResult[];
  readonly lineWins: readonly LineWin[];
  readonly rawSpinWin: number;
  readonly spinWin: number;
  readonly cumulativeWin: number;
  readonly winTier: WinTier;
  readonly cappedAtMaxWin: boolean;
}

export interface DuelAtDawnSession {
  readonly kind: 'duel';
  readonly seed: string;
  readonly baseBet: number;
  readonly initialSpins: number;
  readonly spins: readonly DuelAtDawnSpin[];
  readonly totalWin: number;
  readonly winTier: WinTier;
  readonly cappedAtMaxWin: boolean;
}

// ---------------------------------------------------------------------------
// Bonus 3: Dead Man's Hand (400× Buy, Collect Phase + 3 Showdown Spins)
// ---------------------------------------------------------------------------

export type CollectCell =
  | { readonly kind: 'dead' }
  | { readonly kind: 'wild' }
  | { readonly kind: 'multiplier'; readonly value: number };

export interface CollectRespinStep {
  readonly respinIndex: number;
  readonly seed: string;
  /** Column-major 5×5 collect grid for this respin. */
  readonly grid: CollectCell[][];
  readonly wildsLanded: number;
  readonly wildPositions: readonly GridPosition[];
  readonly multiplierAdded: number;
  readonly multiplierPositions: readonly (GridPosition & { readonly value: number })[];
  readonly collectedWildsAfter: number;
  readonly collectedMultiplierAfter: number;
  readonly respinsRemainingAfter: number;
  readonly resetTriggered: boolean;
}

export interface DeadMansHandShowdownSpin {
  readonly spinIndex: number;
  readonly seed: string;
  /** Base paying grid before placing collected wilds. */
  readonly baseGrid: Grid;
  /** Final 5×5 grid with the N collected wilds placed in distinct random positions. */
  readonly resolvedGrid: Grid;
  /** Exact distinct coordinates where the collected wilds were placed on this spin. */
  readonly placedWilds: readonly GridPosition[];
  readonly lineWins: readonly LineWin[];
  /** Sum of 15-line payouts before Showdown multiplier. */
  readonly baseLinesWin: number;
  /** Effective Showdown multiplier (>= 1, capped at 31). */
  readonly showdownMultiplier: number;
  readonly rawSpinWin: number;
  readonly spinWin: number;
  readonly cumulativeWin: number;
  readonly winTier: WinTier;
  readonly cappedAtMaxWin: boolean;
}

export interface DeadMansHandSession {
  readonly kind: 'dead';
  readonly seed: string;
  readonly baseBet: number;
  readonly collectSteps: readonly CollectRespinStep[];
  readonly collectedWilds: number;
  /** Raw sum of collected multipliers (0..31). */
  readonly collectedMultiplier: number;
  /** Effective multiplier applied on Showdown spins: max(1, collectedMultiplier). */
  readonly effectiveMultiplier: number;
  readonly collectEndReason: 'no_respins' | 'caps_reached' | 'safety_limit';
  readonly showdownSpins: readonly DeadMansHandShowdownSpin[];
  readonly totalWin: number;
  readonly winTier: WinTier;
  readonly cappedAtMaxWin: boolean;
}

export type BonusSession = TrainRobberySession | DuelAtDawnSession | DeadMansHandSession;

export interface RoundOptions {
  readonly baseBet: number;
  readonly seed?: string;
  readonly buy?: BonusModeId | null;
}

export interface WantedRound {
  readonly game: GameId;
  readonly seed: string;
  readonly baseBet: number;
  readonly buy: BonusModeId | null;
  readonly cost: number;
  readonly baseSpin: BaseSpinTimeline;
  readonly bonus: BonusSession | null;
  readonly totalWin: number;
  readonly winTier: WinTier;
  readonly cappedAtMaxWin: boolean;
}
