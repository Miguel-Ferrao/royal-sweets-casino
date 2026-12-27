import { FERRAO_FORGE_MOTION_TIMINGS as timing } from './config/mathConfig';
import type { SpinOutcome, TumbleStep } from './engine/FerraoForgeEngine';

type Phase = 'drop' | 'win' | 'burst' | 'fall' | 'scatter' | 'rest';
export interface Frame {
  phase: Phase;
  duration: number;
  step?: TumbleStep;
  spin: SpinOutcome;
  turbo: boolean;
  amount: number;
}

export function* frames(spin: SpinOutcome, turbo: boolean, previous = 0): Generator<Frame> {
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
  if (spin.scatter.win > 0) yield frame('scatter', t.fsTransitionHold);
  if (!spin.maxWinReached) yield frame('rest', spin.mode === 'free_spins' ? t.fsBetweenSpins : 0);
}

// Map each final row to its source row. Surviving tiles fall only as far as
// the number of removed symbols beneath them. New tiles enter from above.
export function fallDistance(step: TumbleStep, col: number, row: number) {
  const kept = [0, 1, 2].filter(r => !step.explodedPositions.some(p => p.col === col && p.row === r));
  const count = 3 - kept.length;
  return row < count ? count : row - kept[row - count];
}
