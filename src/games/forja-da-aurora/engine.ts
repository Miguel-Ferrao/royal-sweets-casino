import type { SeededPRNG } from '../../core/rng/prng.ts';

export const CAP = 5000;
export const COST = 100;
export const WILD = 10;
export const FORGE = 11;
export const RUNE = 12;
export const names = ['9', '10', 'J', 'Q', 'K', 'A', 'Machados', 'Escudo', 'Elmo', 'Dragão'];
// Hundredths of the total stake per way, for lengths 3 through 6.
export const pay = [
  [21, 40, 75, 135],
  [21, 40, 75, 145],
  [26, 52, 94, 175],
  [26, 52, 94, 210],
  [35, 70, 120, 255],
  [35, 70, 130, 315],
  [58, 110, 175, 410],
  [82, 165, 300, 580],
  [115, 245, 470, 1100],
  [230, 580, 1400, 3500],
];
export const odds: Record<number, number> = { 10: 0.56, 14: 0.65, 18: 0.7 };
export type Grid = number[][]; // Top strip is column 6. Cell addresses are column * 10 + row.
export interface Step {
  grid: Grid;
  forged: number[];
  removed: number[];
  factor: number;
  win: number;
}
export interface Board {
  ways: number;
  steps: Step[];
  scatters: number;
  award: number;
  win: number;
  nextFactor: number;
  capped: boolean;
}
type RNG = Pick<SeededPRNG, 'next' | 'nextInt'>;
type Mode = 'base' | 'buy' | 'free';

const limits = [13, 26, 38, 50, 61, 72, 82, 90, 96, 100];
function symbol(rng: RNG) {
  const p = rng.next() * 100;
  let i = 0;
  while (p >= limits[i]) i++;
  return i;
}

function runes(rng: RNG, mode: Mode) {
  const p = rng.next();
  if (mode === 'buy' || (mode === 'base' && p < 1 / 390)) {
    const q = rng.next();
    if (mode === 'base' && q < 0.001) return rng.nextInt(8, 9);
    return q < 0.012 ? 7 : q < 0.055 ? 6 : q < (mode === 'buy' ? 0.27 : 0.24) ? 5 : 4;
  }
  if (p < (mode === 'free' ? 0.026 : 0.034)) return 3;
  return p < 0.155 ? 2 : p < 0.48 ? 1 : 0;
}

function topSymbol(rng: RNG, free: boolean, hasForge: boolean) {
  const roll = rng.next();
  if (!hasForge && roll < (free ? 0.022 : 0.003)) return FORGE;
  if (roll < (free ? 0.048 : 0.018)) return WILD;
  return symbol(rng);
}

function draw(rng: RNG, free: boolean, count: number) {
  const grid: Grid = [];
  const cells: number[] = [];
  for (let c = 0; c < 6; c++) {
    const reel: number[] = [];
    const stop = rng.next();
    const height = 2 + [0.46, 0.735, 0.89, 0.94, 0.975].filter((p) => stop > p).length;
    for (let r = 0; r < Math.min(height, c === 0 || c === 5 ? 7 : 6); r++) {
      reel.push(symbol(rng));
      cells.push(c * 10 + r);
    }
    grid.push(reel);
  }
  const marked: number[] = [];
  while (marked.length < count) marked.push(cells.splice(rng.nextInt(0, cells.length - 1), 1)[0]);
  marked
    .sort((a, b) => a - b)
    .forEach((id, i) => {
      grid[Math.floor(id / 10)][id % 10] = RUNE + Math.min(i, 4);
    });
  const top: number[] = [];
  while (top.length < 4) top.push(topSymbol(rng, free, top.includes(FORGE)));
  grid.push(top);
  return grid;
}

export function ways(grid: Grid) {
  return grid.slice(0, 6).reduce((n, col, c) => n * (col.length + Number(c > 0 && c < 5)), 1);
}

// A single moving forge strikes a mirrored pair. The two lowest unprotected
// relics on each side become wild, leaving the runes in play.
export function strike(grid: Grid, previous: number) {
  const pos = grid[6].indexOf(FORGE);
  const forged: number[] = [];
  if (pos >= 0 && pos !== previous) {
    for (const c of [pos + 1, 4 - pos]) {
      let remaining = 2;
      for (let r = grid[c].length - 1; r >= 0 && remaining; r--) {
        if (grid[c][r] >= WILD) continue;
        forged.push(c * 10 + r);
        remaining--;
      }
    }
  }
  return forged;
}

export function evaluate(grid: Grid, forged: number[]) {
  const removed = new Set<number>();
  let value = 0;
  for (const icon of new Set(grid[0])) {
    if (icon >= WILD) continue;
    const hits: number[] = [];
    let combinations = 1;
    let c = 0;
    for (; c < 6; c++) {
      const start = hits.length;
      for (let r = 0; r < grid[c].length; r++) {
        const s = grid[c][r];
        const id = c * 10 + r;
        if (s === icon || s === WILD || forged.includes(id)) hits.push(id);
      }
      const top = grid[6][c - 1];
      if (top === icon || top === WILD) hits.push(60 + c - 1);
      if (hits.length === start) break;
      combinations *= hits.length - start;
    }
    if (c < 3) continue;
    value += pay[icon][c - 3] * combinations;
    for (const id of hits) removed.add(id);
  }
  return { value, removed: [...removed] };
}

export function cascade(step: Step, rng: RNG, free: boolean) {
  return step.grid.map((col, c) => {
    const next: number[] = [];
    col.forEach((s, r) => {
      const id = c * 10 + r;
      if (!step.removed.includes(id)) next.push(step.forged.includes(id) ? WILD : s);
    });
    while (next.length < col.length) {
      if (c === 6) next.push(topSymbol(rng, free, next.includes(FORGE)));
      else next.unshift(symbol(rng));
    }
    return next;
  });
}

export function spin(rng: RNG, mode: Mode, factor = 1, budget = CAP * 100, boost = 1): Board {
  const free = mode === 'free';
  const scatters = runes(rng, mode);
  let grid = draw(rng, free, scatters);
  const count = ways(grid);
  const steps: Step[] = [];
  let total = 0;
  let previous = -1;
  while (true) {
    const forged = strike(grid, previous);
    previous = grid[6].indexOf(FORGE);
    const { removed, value } = evaluate(grid, forged);
    const win = Math.min(budget - total, Math.round(value * factor * boost));
    const step = { grid, forged, removed, factor, win };
    steps.push(step);
    total += win;
    if (free && win) factor++;
    if (!win || total === budget) break;
    grid = cascade(step, rng, free);
  }
  const capped = total === budget;
  const award = capped
    ? 0
    : free
      ? scatters >= 3
        ? 4
        : 0
      : scatters >= 4
        ? 10 + (scatters - 4) * 4
        : 0;
  return { steps, win: total, scatters, award, ways: count, nextFactor: factor, capped };
}

export function* bonus(rng: RNG, awarded: number, entryWin: number, boost = 1) {
  let total = entryWin;
  let factor = 1;
  for (let index = 1; index <= awarded && total < CAP * 100; index++) {
    const board = spin(rng, 'free', factor, CAP * 100 - total, boost);
    yield { board, index, awarded };
    total += board.win;
    factor = board.nextFactor;
    awarded += board.award;
  }
}
