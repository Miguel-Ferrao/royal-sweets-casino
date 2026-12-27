import type { Board, CanyonRound, Step } from './engine';

export type Frame = {
  board: Board;
  from?: Board;
  step?: Step;
  phase: 'drop' | 'win' | 'burst' | 'fall' | 'scatter' | 'rest';
  duration: number;
  amount: number;
  multiplier: number;
  award?: number;
};

export function* roundSequence(result: CanyonRound, turbo: () => boolean) {
  let amount = 0;
  let fsTotal = result.base.awarded;
  const spins = [result.base, ...result.freeSpins?.spins ?? []];
  for (const [index, spin] of spins.entries()) {
    const spinPreviousWin = amount;
    const end = Math.round((amount + spin.totalWin) * 100) / 100;
    const event = (phase: Frame['phase'], ms: number, extra: Partial<Frame> = {}) => ({
      spinPreviousWin, inFreeSpins: index > 0, fsCurrent: index,
      fsTotal, fsRemaining: fsTotal - index,
      frame: { phase, board: spin.final, duration: turbo() ? Math.ceil(ms / 4) : ms,
        amount, multiplier: spin.multiplier, ...extra } satisfies Frame,
    });
    let multiplier = 1;
    yield event('drop', 920, { board: spin.tumbles[0]?.board ?? spin.final, multiplier });
    for (const [i, step] of spin.tumbles.entries()) {
      const board = step.board;
      amount = Math.min(end, amount + step.stepWin);
      yield event('win', 650, { step, board, multiplier });
      yield event('burst', 560, { step, board, multiplier });
      multiplier = step.multiplier;
      yield event('fall', 680, { board: spin.tumbles[i+1]?.board ?? spin.final, from: board, multiplier });
    }
    amount = end;
    if (spin.awarded && !(result.maxWinReached && index === spins.length - 1)) {
      if (index) fsTotal += spin.awarded;
      yield event('scatter', 1400, { award: spin.awarded });
    }
    yield event('rest', index ? 980 : 380);
  }
}
