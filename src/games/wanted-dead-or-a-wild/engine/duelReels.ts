import type { SeededPRNG, WeightedItem } from '../../../core/rng/prng';
import {
  GRID_COLS,
  GRID_ROWS,
  PAYLINES,
  VS_MULTIPLIERS,
  type VsMultiplier,
} from '../config/symbols';
import { cloneGrid, evaluateSinglePayline } from './paylines';
import type { DuelReelResult, Grid } from './types';

export interface VsLanding {
  readonly reel: number;
  readonly vsRow: number;
}

/** Finds all VS symbols on the 5×5 grid (at most 1 per reel). */
export function findVsLandings(grid: Grid): VsLanding[] {
  const landings: VsLanding[] = [];
  for (let col = 0; col < GRID_COLS; col++) {
    for (let row = 0; row < GRID_ROWS; row++) {
      if (grid[col][row] === 'vs') {
        landings.push({ reel: col, vsRow: row });
        break;
      }
    }
  }
  return landings;
}

/** Returns a grid copy where every reel in `reels` is expanded into full-reel Wilds. */
export function expandReelsAsWild(grid: Grid, reels: ReadonlySet<number>): Grid {
  const next = cloneGrid(grid);
  for (const reel of reels) {
    for (let r = 0; r < GRID_ROWS; r++) {
      next[reel][r] = 'wild';
    }
  }
  return next;
}

/**
 * Determines which VS reels actually expand according to Hacksaw's DuelReels™ rule:
 * - If all 5 reels have VS, all 5 expand (full wild grid -> 15 × 20× = 300× base × sum of 5 multipliers).
 * - Otherwise, a VS reel expands iff, when active VS reels expand to full-reel Wilds,
 *   that reel participates in at least one winning payline (reel < lineWin.count).
 * Fixed-point iteration guarantees no non-contributing VS reel ever expands.
 */
export function determineExpandedVsReels(
  initialGrid: Grid,
  landings: readonly VsLanding[],
): Set<number> {
  if (landings.length === 0) return new Set();
  if (landings.length === GRID_COLS) {
    return new Set([0, 1, 2, 3, 4]);
  }

  let candidates = new Set<number>(landings.map((l) => l.reel));
  while (candidates.size > 0) {
    const testGrid = expandReelsAsWild(initialGrid, candidates);
    const participating = new Set<number>();

    for (let lineIndex = 0; lineIndex < PAYLINES.length; lineIndex++) {
      const match = evaluateSinglePayline(testGrid, lineIndex);
      if (!match) continue;
      for (let col = 0; col < match.count; col++) {
        if (candidates.has(col)) {
          participating.add(col);
        }
      }
    }

    if (participating.size === candidates.size) {
      return participating;
    }
    candidates = participating;
  }

  return new Set();
}

/**
 * Resolves all VS DuelReels™ on `initialGrid`:
 * - Checks expansion eligibility for every landed VS reel.
 * - For each expanded VS reel, rolls the winning duel multiplier from `multiplierWeights`
 *   and a rival losing multiplier from the official VS multiplier set for Passo 2 duel animations.
 * - Returns the resolved grid (expanded VS reels filled with `'wild'`), duel results, and
 *   the reel → multiplier map for payline evaluation.
 */
export function resolveDuelReels(
  initialGrid: Grid,
  rng: SeededPRNG,
  multiplierWeights: ReadonlyArray<WeightedItem<VsMultiplier>>,
): {
  resolvedGrid: Grid;
  duelReels: DuelReelResult[];
  expandedMultipliers: Map<number, number>;
} {
  const landings = findVsLandings(initialGrid);
  if (landings.length === 0) {
    return {
      resolvedGrid: cloneGrid(initialGrid),
      duelReels: [],
      expandedMultipliers: new Map(),
    };
  }

  const expandedSet = determineExpandedVsReels(initialGrid, landings);
  const resolvedGrid = expandReelsAsWild(initialGrid, expandedSet);
  const duelReels: DuelReelResult[] = [];
  const expandedMultipliers = new Map<number, number>();

  for (const landing of landings) {
    if (!expandedSet.has(landing.reel)) {
      duelReels.push({
        reel: landing.reel,
        vsRow: landing.vsRow,
        expanded: false,
        outlawMultiplier: 0,
        sheriffMultiplier: 0,
        winner: null,
        multiplier: 0,
      });
      continue;
    }

    const winMult = rng.pickWeighted(multiplierWeights);
    // Pick a rival losing multiplier from the official VS set (distinct from winner).
    let loseMult = VS_MULTIPLIERS[rng.nextInt(0, VS_MULTIPLIERS.length - 1)];
    if (loseMult === winMult) {
      const idx = VS_MULTIPLIERS.indexOf(winMult);
      loseMult = VS_MULTIPLIERS[(idx + 1) % VS_MULTIPLIERS.length];
    }
    const winner: 'outlaw' | 'sheriff' = rng.nextBool(0.5) ? 'outlaw' : 'sheriff';
    const outlawMultiplier = winner === 'outlaw' ? winMult : loseMult;
    const sheriffMultiplier = winner === 'sheriff' ? winMult : loseMult;

    expandedMultipliers.set(landing.reel, winMult);
    duelReels.push({
      reel: landing.reel,
      vsRow: landing.vsRow,
      expanded: true,
      outlawMultiplier,
      sheriffMultiplier,
      winner,
      multiplier: winMult,
    });
  }

  return { resolvedGrid, duelReels, expandedMultipliers };
}
