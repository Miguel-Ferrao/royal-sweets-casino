import { FERRAO_FORGE_MOTION_TIMINGS as timing } from './config/mathConfig';
import type { FerraoForgeRound, SpinOutcome, TumbleStep } from './engine/FerraoForgeEngine';

type Phase = 'drop' | 'win' | 'burst' | 'fall' | 'scatter' | 'rest';

export interface Frame {
  phase: Phase;
  duration: number;
  step?: TumbleStep;
  spin: SpinOutcome;
  turbo: boolean;
  amount: number;
}

export interface FrameOptions {
  /** True for the very last spin of a Free Spins session so the closing hold plays before summary. */
  isLastFreeSpin?: boolean;
}

export type RoundTimelineEvent =
  | {
      kind: 'frame';
      frame: Frame;
      spinPreviousWin: number;
      inFreeSpins: boolean;
      fsCurrent: number;
      fsTotal: number;
      fsRemaining: number;
    }
  | {
      kind: 'summary';
      totalWin: number;
      spinsPlayed: number;
      maxWinReached: boolean;
    };

export function* frames(
  spin: SpinOutcome,
  turbo: boolean,
  previous = 0,
  options?: FrameOptions,
): Generator<Frame> {
  const t = turbo ? timing.turbo : timing.normal;
  let amount = previous;
  function frame(phase: Phase, duration: number, step?: TumbleStep) {
    return { phase, duration, spin, turbo, amount, step };
  }
  yield frame('drop', t.dropDuration + 4 * t.colStagger);
  for (const step of spin.tumbles) {
    amount += step.stepWin;
    yield frame('win', t.winHighlight, step);
    yield frame('burst', t.explodeAndHotspot, step);
    yield frame('fall', t.tumbleFall, step);
  }
  amount = previous + spin.totalWin;
  if (spin.scatter.win > 0 || spin.scatter.freeSpinsAwarded > 0) {
    const scatterHold = spin.mode === 'base' ? t.fsTransitionHold : t.fsRetriggerHold;
    yield frame('scatter', scatterHold);
  }
  if (spin.mode === 'free_spins') {
    const restMs = options?.isLastFreeSpin || spin.maxWinReached ? t.fsSummaryHold : t.fsBetweenSpins;
    yield frame('rest', restMs);
  } else if (!spin.maxWinReached) {
    yield frame('rest', 0);
  }
}

/**
 * Generates the complete, ordered playback sequence for a round (Base + every Free Spin + final summary).
 * - Pre-decrements `fsRemaining` when each Free Spin begins so Spin 1 of 10 shows `1/10 (9 restantes)`
 *   and Spin 10 of 10 shows `10/10 (0 restantes)` rather than appearing to cut off at `1`.
 * - Updates `fsTotal` and `fsRemaining` immediately on retrigger scatter frames (+5 Free Spins).
 * - Emits the final `summary` event strictly AFTER the very last Free Spin finishes its drop,
 *   all tumbles, any scatter banner, and the full closing `fsSummaryHold` pause.
 */
export function* roundSequence(
  round: FerraoForgeRound,
  getTurbo: () => boolean,
): Generator<RoundTimelineEvent> {
  let previous = 0;
  let fsTotal = 0;
  let fsRemaining = 0;

  for (const next of frames(round.base, getTurbo(), previous)) {
    if (next.phase === 'scatter' && round.base.scatter.freeSpinsAwarded > 0) {
      fsTotal = round.base.scatter.freeSpinsAwarded;
      fsRemaining = fsTotal;
    }
    yield {
      kind: 'frame',
      frame: next,
      spinPreviousWin: previous,
      inFreeSpins: false,
      fsCurrent: 0,
      fsTotal,
      fsRemaining,
    };
  }
  previous += round.base.totalWin;

  const bonus = round.freeSpins;
  if (bonus && bonus.spins.length > 0) {
    if (fsTotal === 0) {
      fsTotal = bonus.initialFreeSpins;
      fsRemaining = bonus.initialFreeSpins;
    }
    const lastIdx = bonus.spins.length - 1;
    for (let i = 0; i <= lastIdx; i++) {
      const spin = bonus.spins[i];
      const fsCurrent = i + 1;
      fsRemaining = Math.max(0, fsRemaining - 1);

      for (const next of frames(spin, getTurbo(), previous, { isLastFreeSpin: i === lastIdx })) {
        if (next.phase === 'scatter' && spin.scatter.freeSpinsAwarded > 0) {
          fsTotal += spin.scatter.freeSpinsAwarded;
          fsRemaining += spin.scatter.freeSpinsAwarded;
        }
        yield {
          kind: 'frame',
          frame: next,
          spinPreviousWin: previous,
          inFreeSpins: true,
          fsCurrent,
          fsTotal,
          fsRemaining,
        };
      }
      previous += spin.totalWin;
    }
  }

  yield {
    kind: 'summary',
    totalWin: round.totalWin,
    spinsPlayed: bonus?.spins.length ?? 0,
    maxWinReached: round.maxWinReached,
  };
}

// Map each final row to its source row. Surviving tiles fall only as far as
// the number of removed symbols beneath them. New tiles enter from above.
export function fallDistance(step: TumbleStep, col: number, row: number) {
  const kept = [0, 1, 2].filter(r => !step.explodedPositions.some(p => p.col === col && p.row === r));
  const count = 3 - kept.length;
  return row < count ? count : row - kept[row - count];
}
