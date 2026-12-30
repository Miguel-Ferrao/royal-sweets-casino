import type { Board, CanyonRound, Step, Tile } from './engine';
import { roundCoinAmount } from '../../core/roundCoins.ts';

const speeds = {
  normal: { drop: 740, stagger: 90, ridge: 64, tease: 980, suspenseGap: 180,
    win: 800, burst: 580, fall: 720, refillDelay: 100, collect: 950, apply: 780, scatter: 2000, freeRest: 1200, rest: 420 },
  turbo: { drop: 260, stagger: 30, ridge: 20, tease: 370, suspenseGap: 70,
    win: 285, burst: 200, fall: 265, refillDelay: 40, collect: 390, apply: 310, scatter: 850, freeRest: 450, rest: 160 },
};

export function dropPlan(board: Board, free: boolean, turbo: boolean, reduced = false) {
  const t = turbo ? speeds.turbo : speeds.normal;
  const needed = free ? 2 : 3;
  let coins = 0;
  const last = board.reels.length - 1;
  // Only a coin on a stopped vertical reel counts. No tease if the threshold
  // is reached on the last reel, even when this spin awards free spins.
  const trigger = reduced ? -1 : board.reels.findIndex((reel, i) => {
    if (reel.some(tile => tile.symbol === 'bonus')) coins++;
    return i < last && coins === needed;
  });
  const start = trigger < 0 ? undefined : trigger * t.stagger + t.drop;
  const reels = board.reels.map((_, i) => start !== undefined && i > trigger
    ? { delay: start + (i - trigger - 1) * t.suspenseGap, duration: t.tease }
    : { delay: i * t.stagger, duration: t.drop });
  const duration = reels[last].delay + reels[last].duration;
  return { duration, reels, start, trigger, ridge: t.ridge, ridgeDuration: t.drop };
}

export type Frame = {
  board: Board;
  from?: Board;
  step?: Step;
  phase: 'drop' | 'win' | 'burst' | 'fall' | 'collect' | 'apply' | 'scatter' | 'rest';
  duration: number;
  amount: number;
  multiplier: number;
  award?: number;
  scatterCount?: number;
  collect?: number[];
  plan?: ReturnType<typeof dropPlan>;
  cascade?: number;
  gain?: number;
  refillDelay?: number;
  impact?: boolean;
};

// Canyon heights vary. Compare identities rather than symbol names, including
// repeated cards and the horizontal strip whose newcomers enter from the right.
export function displacement(tiles: Tile[], previous: Tile[] | undefined, upper: boolean) {
  const before = new Map(previous?.map((tile, i) => [tile.id, i]));
  const incoming = tiles.filter(tile => !before.has(tile.id)).length;
  return tiles.map((tile, row) => {
    const source = before.get(tile.id);
    return { fresh: source === undefined, offset: source === undefined ? (upper ? incoming : -incoming) : source - row };
  });
}

export function* roundSequence(result: CanyonRound, turbo: () => boolean, reduced = false) {
  let amount = 0;
  let fsTotal = result.base.awarded;
  const spins = [result.base, ...result.freeSpins?.spins ?? []];
  for (const [index, spin] of spins.entries()) {
    const spinPreviousWin = amount;
    const end = roundCoinAmount((amount + spin.totalWin));
    const event = (phase: Frame['phase'], duration: number, extra: Partial<Frame> = {}) => ({
      spinPreviousWin, inFreeSpins: index > 0, fsCurrent: index,
      fsTotal, fsRemaining: fsTotal - index,
      frame: { phase, board: spin.final, duration, amount, multiplier: spin.multiplier, ...extra } satisfies Frame,
    });
    const pace = () => turbo() ? speeds.turbo : speeds.normal;
    let multiplier = 1;
    const initial = spin.tumbles[0]?.board ?? spin.final;
    const plan = dropPlan(initial, index > 0, turbo(), reduced);
    yield event('drop', plan.duration, { board: initial, multiplier, plan });
    let subtotal = 0;
    for (const [cascade, step] of spin.tumbles.entries()) {
      const board = step.board;
      subtotal += Math.round(step.stepWin * 100);
      // Preview the already resolved accumulator. Never display more than
      // the engine's capped result or count a previous tumble twice.
      const before = amount;
      amount = Math.min(end, (Math.round(spinPreviousWin * 100) + subtotal * step.multiplier) / 100);
      const hit = { step, board, cascade, multiplier, gain: amount - before };
      yield event('win', pace().win, hit);
      const impact = multiplier !== step.multiplier;
      multiplier = step.multiplier;
      yield event('burst', pace().burst, { ...hit, multiplier, impact });
      yield event('fall', pace().fall, { board: spin.tumbles[cascade+1]?.board ?? spin.final,
        from: board, multiplier, refillDelay: pace().refillDelay });
    }
    if (spin.collected.length) {
      yield event('collect', pace().collect, { collect: spin.collected, multiplier });
    }
    const gain = end - amount;
    amount = end;
    if (index && spin.multiplier > 1) {
      yield event('apply', pace().apply, { impact: true, gain });
    }
    if (spin.awarded && !(result.maxWinReached && index === spins.length - 1)) {
      if (index) fsTotal += spin.awarded;
      yield event('scatter', pace().scatter, { award: spin.awarded, scatterCount: spin.scatter });
    }
    yield event('rest', index ? pace().freeRest : pace().rest);
  }
}

// Scope each stop to one drop. Finishing it also cancels pending audio cues.
export function holdFrame(frame: Frame, tension: () => void) {
  const timers: ReturnType<typeof setTimeout>[] = [];
  let finish!: () => void;
  const done = new Promise<void>(resolve => {
    finish = () => {
      timers.forEach(clearTimeout);
      resolve();
    };
    const start = frame.plan?.start;
    if (start !== undefined) timers.push(setTimeout(tension, start));
    timers.push(setTimeout(finish, frame.duration));
  });
  return { done, finish, stop: frame.phase === 'drop' ? finish : undefined };
}
