import { SeededPRNG } from '../../core/rng/prng.ts';
import { roundCoinAmount } from '../../core/roundCoins.ts';

export const BONUS_BUY_COST_MULT = 100;
export const MAX_WIN_MULTIPLIER = 5000;
export const roundMoney = (n: number) => roundCoinAmount(n);
export const pays = {
  buffalo: [0, 0, .8, 1.8, 4.5, 11, 24],
  eagle:   [0, 0, 0, .65, 1.4, 3, 7],
  cougar:  [0, 0, 0, .45, .9, 1.6, 4],
  wolf:    [0, 0, 0, .32, .6, .9, 2],
  moose:   [0, 0, 0, .28, .55, .8, 1.8],
  a:       [0, 0, 0, .18, .35, .6, 1.2],
  k:       [0, 0, 0, .16, .32, .55, 1],
  q:       [0, 0, 0, .12, .24, .45, .85],
  j:       [0, 0, 0, .09, .18, .36, .7],
  '10':    [0, 0, 0, .08, .16, .32, .55],
};
type Regular = keyof typeof pays;
export type Tile = { id: number; symbol: Regular | 'wild' | 'bonus'; factor: number };
export type Board = { reels: Tile[][]; ridge: Tile[] };
export type Step = {
  board: Board;
  hits: number[];
  ways: number;
  multiplier: number;
  stepWin: number;
};
export type Spin = {
  tumbles: Step[];
  final: Board;
  collected: number[];
  scatter: number;
  awarded: number;
  totalWin: number;
  multiplier: number;
};
const strip: Regular[] = ['buffalo', 'eagle', 'cougar', 'wolf', 'moose', 'a', 'k', 'q', 'j', '10'];
export const forms = ({ reels }: Board) =>
  reels.reduce((product, column, i) => product * (column.length + Number(i > 0 && i < 5)), 1);

export function evaluate(board: Board) {
  const hits = new Set<Tile>();
  let ways = 0;
  let payout = 0;
  for (const first of board.reels[0]) {
    const symbol = first.symbol;
    if (symbol === 'bonus' || symbol === 'wild') continue;
    const matched = [first];
    let count = 1;
    let length = 1;
    for (let i = 1; i < 6; ++i) {
      const start = matched.length;
      for (const tile of board.reels[i]) {
        if (tile.symbol === symbol || tile.symbol === 'wild') matched.push(tile);
      }
      const upper = board.ridge[i - 1];
      if (upper && (upper.symbol === symbol || upper.symbol === 'wild')) matched.push(upper);
      if (matched.length === start) break;
      count *= matched.length - start;
      length++;
    }
    const pay = pays[symbol][length];
    if (!pay) continue;
    ways += count;
    payout += count * pay;
    for (const tile of matched) hits.add(tile);
  }
  let factor = 1;
  const ids: number[] = [];
  for (const tile of hits) {
    ids.push(tile.id);
    factor *= tile.factor;
  }
  return { ways, payout: roundMoney(payout), factor, hits: ids };
}

export function refill(board: Board, hits: number[], draw: (i: number) => Tile): Board {
  const keep = (tile: Tile) => !hits.includes(tile.id);
  const reels = board.reels.map((column, i) => {
    const next = column.filter(keep);
    while (next.length < column.length) next.unshift(draw(i));
    return next;
  });
  const ridge = board.ridge.filter(keep);
  while (ridge.length < 4) ridge.push(draw(4));
  return { reels, ridge };
}

export const scatterAwards: Record<number, { spins: number; pay: number }> = {
  4: { spins: 12, pay: 5 },
  5: { spins: 17, pay: 20 },
  6: { spins: 22, pay: 100 },
};

export function settle(board: Board, draw: (i: number) => Tile, bet: number, free: boolean, limit: number): Spin {
  const tumbles: Step[] = [];
  let multiplier = 1;
  let subtotal = 0;
  while (true) {
    const { ways, payout, hits, factor } = evaluate(board);
    if (!ways) break;
    multiplier *= factor;
    const stepWin = roundMoney(bet * payout);
    subtotal = roundMoney(subtotal + stepWin);
    tumbles.push({ board, ways, hits, multiplier, stepWin });
    board = refill(board, hits, draw);
    if (subtotal * multiplier >= limit) break;
  }
  // Each winning Wild has already been removed by refill. Only survivors
  // (including the final refill and the ridge) still need to be collected.
  const collected: number[] = [];
  let scatter = 0;
  for (const lane of [...board.reels, board.ridge]) {
    for (const tile of lane) {
      if (tile.symbol === 'bonus') scatter++;
      if (free && tumbles.length && tile.symbol === 'wild') {
        collected.push(tile.id);
        multiplier *= tile.factor;
      }
    }
  }
  const award = scatterAwards[Math.min(6, scatter)];
  const awarded = free ? (scatter >= 3 ? 5 : 0) : award?.spins ?? 0;
  const scatterPay = (award?.pay ?? 0) * bet;
  const totalWin = Math.min(limit, roundMoney(subtotal * multiplier + scatterPay));
  return { tumbles, collected, final: board, totalWin, multiplier, scatter, awarded };
}

export const triggerRate = .00252;
const wildRate = .01842;
// Sample each additional wild at a lower rate; every factor remains available.
const freeWildRates = [.067, .035, .02445, .01145];
// Cumulative weights for heights 2..7 outside the wind. Keep the base distribution unchanged.
const freeHeightCuts = [.604, .804, .897, .949, .98];

function reelHeight(rng: SeededPRNG, free: boolean, wind: boolean) {
  if (wind) return rng.nextInt(4, 7);
  const roll = rng.next();
  if (!free) return 2 + Math.floor(6 * roll ** 5);
  let height = 2;
  for (const cut of freeHeightCuts) {
    if (roll < cut) break;
    height++;
  }
  return height;
}

// Draw a single count per board, then distribute the persistent coins
// without replacement. Natural triggers and purchases share the same mix.
function coinCount(roll: number, free: boolean, trigger: boolean) {
  if (trigger) return roll < .80 ? 4 : roll < .985 ? 5 : 6;
  if (free && roll < .018) return 3;
  if (roll < .5) return 0;
  if (roll < .85) return 1;
  return free || roll < .97 ? 2 : 3;
}

function spin(rng: SeededPRNG, bet: number, free: boolean, trigger: boolean, limit: number) {
  let id = 0;
  let wildsDrawn = 0;
  const draw = (i: number): Tile => {
    const chance = free ? freeWildRates[Math.min(wildsDrawn, freeWildRates.length - 1)] : wildRate;
    if (i > 0 && i < 5 && rng.nextBool(chance)) {
      wildsDrawn++;
      const roll = free ? rng.next() : 0;
      return { id: id++, symbol: 'wild', factor: free ? (roll < .83 ? 2 : roll < .98 ? 3 : 5) : 1 };
    }
    return { id: id++, symbol: strip[rng.nextInt(0, strip.length - 1)], factor: 1 };
  };
  // A common wind opens the canyon across all six columns on rare spins.
  const wind = rng.nextBool(free ? .0008 : .002);
  const reels = Array.from({ length: 6 }, (_, i) => {
    const height = reelHeight(rng, free, wind);
    return Array.from({ length: height }, () => draw(i));
  });
  const ridge = Array.from({ length: 4 }, (_, i) => draw(i + 1));
  const coins = coinCount(rng.next(), free, trigger);
  const columns = [0, 1, 2, 3, 4, 5];
  for (let n = 0; n < coins; n++) {
    const column = reels[columns.splice(rng.nextInt(0, columns.length - 1), 1)[0]];
    column[rng.nextInt(0, column.length - 1)] = { id: id++, symbol: 'bonus', factor: 1 };
  }
  return settle({ reels, ridge }, draw, bet, free, limit);
}

export function resolveRound({ baseBet, seed, buyBonus = false, ante = false, coinMultiplier = 1 }: {
  baseBet: number; seed: string; buyBonus?: boolean; ante?: boolean; coinMultiplier?: number;
}) {
  if (ante && buyBonus) throw new Error('Desativa a Aposta Extra para comprar o bónus.');
  if (!Number.isFinite(baseBet) || baseBet <= 0) throw new Error('Aposta inválida');
  const cost = roundMoney(baseBet * (buyBonus ? BONUS_BUY_COST_MULT : ante ? 1.25 : 1));
  // First unboosted cent whose rounded wallet credit reaches the cap.
  const capCents = Math.round(baseBet * MAX_WIN_MULTIPLIER * 100);
  const limit = Math.ceil((capCents - 0.5) / coinMultiplier) / 100;
  const rng = new SeededPRNG(seed);
  const trigger = rng.nextBool(triggerRate * (ante ? 2 : 1)) || buyBonus;
  const base = spin(rng, baseBet, false, trigger, limit);
  const spins: Spin[] = [];
  let totalWin = base.totalWin;
  let remaining = base.awarded;
  while (remaining > 0 && totalWin < limit) {
    const next = spin(rng, baseBet, true, false, roundMoney(limit - totalWin));
    remaining += next.awarded - 1;
    totalWin = roundMoney(totalWin + next.totalWin);
    spins.push(next);
  }
  const freeSpins = base.awarded ? { initialFreeSpins: base.awarded, spins, spinsPlayed: spins.length } : null;
  return {
    cost, base, freeSpins, totalWin,
    maxWinReached: totalWin >= limit,
    cascadesCount: Math.max(base.tumbles.length, ...spins.map(s => s.tumbles.length)),
  };
}
export type CanyonRound = ReturnType<typeof resolveRound>;
