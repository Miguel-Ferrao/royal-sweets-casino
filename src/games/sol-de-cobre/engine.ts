import type { SeededPRNG } from '../../core/rng/prng.ts';

export const CAP = 12500;
export const COST = { base: 1, moon: 80, sun: 200, mine: 400 };
export type Mode = keyof typeof COST;
export type Bonus = Exclude<Mode, 'base'>;
export const bonuses: Bonus[] = ['moon', 'sun', 'mine'];
export const names = {
  base: 'Sol de Cobre',
  moon: 'Lua de Prata',
  sun: 'Sol a Pique',
  mine: 'Mina de Jade',
  vault: 'Câmara de Jade',
};
export const rounds = { moon: 8, sun: 9, mine: 4, vault: 2 };
export const WILD = 10,
  SUN = 11,
  SCATTER = 12,
  ORE = 15,
  EMPTY = 16;
export const symbols = [
  '10',
  'J',
  'Q',
  'K',
  'A',
  'Corvo',
  'Foragida',
  'Lanterna',
  'Crânio',
  'Bússola',
  'Wild',
];
export const pay = [
  [0.2, 0.6, 1.5],
  [0.2, 0.6, 1.5],
  [0.2, 0.6, 1.5],
  [0.2, 0.6, 1.5],
  [0.2, 0.6, 1.5],
  [0.5, 2, 6],
  [0.5, 2, 6],
  [1, 4, 12],
  [1, 4, 12],
  [2, 8, 24],
  [0, 0, 24],
];
// Column-major positions. Each path starts at the left edge.
export const lines = [
  '00000',
  '11111',
  '22222',
  '33333',
  '44444',
  '01234',
  '43210',
  '01210',
  '43234',
  '12321',
  '32123',
  '21012',
  '23432',
  '10101',
  '34343',
].map((s) => [...s].map((v, i) => 5 * i + Number(v)));
const positions = Array.from({ length: 25 }, (_, i) => i);
const centers = [6, 7, 8, 11, 12, 13, 16, 17, 18];
export interface Flare {
  origin: number;
  cells: number[];
  factor: number;
}
export interface Hit {
  line: number;
  count: number;
  symbol: number;
  factor: number;
  amount: number;
}
export interface Board {
  mode: Mode | 'vault';
  index: number;
  grid: number[];
  flares: Flare[];
  hits: Hit[];
  kept: number[];
  wilds: number;
  power: number;
  win: number;
  total: number;
}
const cents = (x: number) => Math.round(x * 100) / 100;

export function evaluate(grid: number[], flares: Flare[], power = 1) {
  const hits: Hit[] = [];
  const cells = grid.slice();
  for (const f of flares) for (const i of f.cells) cells[i] = WILD;
  for (let line = 0; line < lines.length; line++) {
    const path = lines[line];
    let symbol = WILD,
      count = 0;
    for (const pos of path) {
      const tile = cells[pos];
      if (tile > WILD) break;
      if (symbol === WILD) symbol = tile;
      if (tile !== WILD && tile !== symbol) break;
      count++;
    }
    if (count < 3 || !pay[symbol][count - 3]) continue;
    let boost = 0;
    for (const flare of flares) {
      for (let j = 0; j < count; j++)
        if (flare.cells.includes(path[j])) {
          boost += flare.factor;
          break;
        }
    }
    const factor = power * Math.max(1, boost);
    hits.push({ line, count, symbol, factor, amount: cents(pay[symbol][count - 3] * factor) });
  }
  return hits;
}
const wildRate = { base: 0.023, moon: 0.069, sun: 0.013, vault: 0 };
const trigger = 0.00223;
const doubleSun = 0.04;
const rich = 0.57;

function deal(rng: SeededPRNG, mode: Board['mode'], index: number, previous?: Board): Board {
  const grid: number[] = [],
    flares: Flare[] = [];
  let wilds = previous?.wilds ?? 0,
    power = previous?.power ?? 1;
  const kept =
    mode === 'moon' && index > 0 ? positions.filter((i) => previous?.grid[i] === WILD) : [];
  if (mode === 'mine') {
    if (!index) wilds = 5;
    grid.push(...positions.map(() => EMPTY));
    const order = rng.shuffle(positions);
    // Four blasts, each with two guaranteed nuggets and a possible third.
    const count = rng.nextBool(rich) ? 3 : 2;
    for (let i = 0; i < count; i++) {
      if (i === 0 || (i > 1 && rng.nextBool(0.55))) {
        grid[order[i]] = WILD;
        wilds++;
      } else {
        grid[order[i]] = ORE;
        power += 2;
      }
    }
  } else {
    for (let i = 0; i < 25; i++) grid.push(rng.nextBool(wildRate[mode]) ? WILD : rng.nextInt(0, 9));
    for (const i of kept) grid[i] = WILD;
    if (mode === 'vault') {
      for (const i of rng.shuffle(positions).slice(0, wilds)) grid[i] = WILD;
    }
    if ((mode === 'sun' && rng.nextBool(0.775)) || (mode === 'base' && rng.nextBool(0.011))) {
      const origins = rng.shuffle(centers);
      const n = mode === 'sun' && rng.nextBool(doubleSun) ? 2 : 1;
      for (const origin of origins.slice(0, n)) {
        const r = rng.next();
        const factor =
          r < 0.54 ? 2 : r < 0.83 ? 3 : r < 0.96 ? 5 : r < 0.995 ? 10 : r < 0.999 ? 25 : 75;
        grid[origin] = SUN;
        flares.push({
          origin,
          cells: [origin - 6, origin - 4, origin, origin + 4, origin + 6],
          factor,
        });
      }
    } else if (mode === 'base') {
      const r = rng.next();
      const n = r < trigger ? 3 : r < 0.039 ? 2 : r < 0.21 ? 1 : 0;
      if (n) {
        const seal = SCATTER + rng.nextInt(0, 2);
        for (const reel of rng.shuffle([0, 1, 2, 3, 4]).slice(0, n))
          grid[5 * reel + rng.nextInt(0, 4)] = seal;
      }
    }
  }
  const hits = mode === 'mine' ? [] : evaluate(grid, flares, power);
  return { mode, index, grid, hits, kept, flares, power, wilds, win: 0, total: 0 };
}

export function settle(board: Board, prior: number, bet: number, boost: number) {
  const value = board.hits.reduce((sum, h) => sum + h.amount, 0);
  board.total = Math.min(CAP * bet, cents(prior + value * bet * boost));
  board.win = cents(board.total - prior);
}

// Resolve the complete wager before playback. The wallet never depends on a
// frame callback or on the browser remaining open throughout a bonus.
export function resolve(rng: SeededPRNG, mode: Mode, bet = 1, boost = 1) {
  const boards: Board[] = [];
  function add(phase: Board['mode'], i: number) {
    const prev = boards.at(-1);
    const board = deal(rng, phase, i, prev);
    settle(board, prev?.total ?? 0, bet, boost);
    boards.push(board);
    return board;
  }
  let bonus: Bonus | undefined;
  if (mode === 'base') {
    const first = add('base', 0);
    const seals = first.grid.filter((x) => x >= SCATTER);
    if (seals.length >= 3 && first.total < CAP * bet) bonus = bonuses[seals[0] - SCATTER];
  } else bonus = mode;
  if (bonus) {
    for (const phase of bonus === 'mine' ? (['mine', 'vault'] as const) : [bonus]) {
      for (let i = 0; i < rounds[phase]; i++) {
        if (add(phase, i).total >= CAP * bet) return boards;
      }
    }
  }
  return boards;
}
