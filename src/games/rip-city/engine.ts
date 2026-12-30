import type { SeededPRNG } from '../../core/rng/prng.ts';
import {
  CAP,
  CAT,
  FS,
  LINES,
  MULTIPLIERS,
  PAY,
  WILD,
  profiles,
  triggerRate,
  type Bonus,
  type Mode,
} from './math.ts';
import { roundCoinAmount } from '../../core/roundCoins.ts';

export interface RoundState {
  bonus: Bonus | null;
  remaining: number;
  active: number; // Maxx reel bitmask
  paid: number;
  played: number;
}

export function initialState(): RoundState {
  return { bonus: null, remaining: 0, active: 0, paid: 0, played: 0 };
}

export interface LineWin {
  line: number;
  symbol: number;
  count: number;
  multiplier: number;
  amount: number;
}
interface Expansion {
  reel: number;
  row: number;
  multiplier: number;
}
export interface RipSpin {
  grid: number[]; // reel * 5 + row
  lines: LineWin[];
  newExpandingWilds: Expansion[];
  scatters: number;
  totalWin: number;
  next: RoundState;
}

function drawScatters(rng: SeededPRNG, mode: Mode, free: boolean) {
  if (!free && mode === 'ross') return 3;
  if (!free && mode === 'maxx') return 4;
  const chance = free ? 0.012 : triggerRate * (mode === 'hunt' ? 5 : 1);
  if (rng.nextBool(chance)) return rng.nextBool(0.1) ? 4 : 3;
  const roll = rng.next();
  return roll < 0.06 ? 2 : roll < 0.3 ? 1 : 0;
}

export function drawGrid(rng: SeededPRNG, mode: Mode, state: RoundState) {
  const free = !!state.bonus;
  const profile = profiles[state.bonus ?? (mode === 'ross' || mode === 'maxx' ? 'base' : mode)];
  const grid: number[] = [];
  for (let i = 0; i < 25; i++) grid.push(rng.nextBool(profile.wild) ? WILD : rng.nextInt(0, 9));
  const order = rng.shuffle([0, 1, 2, 3, 4]);
  const scatters = drawScatters(rng, mode, free);
  for (let i = 0; i < 5; i++) {
    const reel = order[i];
    const cat = i < profile.guaranteed || state.active & (1 << reel) || rng.nextBool(profile.cat);
    const offset = reel * 5;
    const row = cat ? rng.nextInt(0, 4) : -1;
    if (cat) grid[offset + row] = CAT;
    // Distinct positions even on a fully activated Maxx board.
    if (i >= 5 - scatters) {
      let pos = rng.nextInt(0, cat ? 3 : 4);
      if (cat && pos >= row) pos++;
      grid[offset + pos] = FS;
    }
  }
  return grid;
}

export function advance(
  state: RoundState,
  scatters: number,
  cats: number,
  win: number,
  bet: number
) {
  const paid = Math.min(CAP * bet, roundCoinAmount((state.paid + win)));
  let { bonus, remaining } = state;
  let active = 0;
  if (bonus) {
    remaining--;
    if (bonus === 'ross' && scatters >= 4) {
      bonus = 'maxx';
      remaining = Math.max(10, remaining);
    } else if (scatters >= 3) remaining += 4;
    if (bonus === 'maxx') active = state.active | cats;
  } else if (scatters >= 3 && paid < CAP * bet) {
    bonus = scatters >= 4 ? 'maxx' : 'ross';
    remaining = 10;
  }
  if (paid >= CAP * bet) remaining = 0;
  return { bonus, remaining, paid, active, played: state.played + Number(!!state.bonus) };
}

export function resolveGrid(
  grid: number[],
  rng: SeededPRNG,
  state: RoundState,
  bet: number,
  boost = 1
): RipSpin {
  const rows = [5, 5, 5, 5, 5];
  let scatters = 0,
    cats = 0;
  for (let i = 0; i < 25; i++) {
    if (grid[i] === FS) scatters++;
    if (grid[i] === CAT) {
      const reel = Math.floor(i / 5);
      rows[reel] = i % 5;
      cats |= 1 << reel;
    }
  }

  // Test all cats together so two expansions can create a win jointly.
  // Only commit reels whose cells BELOW the head participate in a paid prefix.
  let expand = 0;
  const lines: LineWin[] = [];
  for (let line = 0; line < LINES.length; line++) {
    const path = LINES[line];
    let symbol = WILD,
      count = 0,
      leading = 0;
    for (; count < 5; count++) {
      const row = path[count];
      const tile = grid[count * 5 + row];
      // A scatter remains a line blocker even under an expanded cat.
      if (tile === FS) break;
      const id = row >= rows[count] ? WILD : tile;
      if (id === WILD) {
        if (symbol === WILD) leading++;
      } else if (symbol === WILD) symbol = id;
      else if (id !== symbol) break;
    }
    if (count < 3) continue;
    if (leading >= 3 && PAY[WILD][leading - 3] > PAY[symbol][count - 3]) {
      count = leading;
      symbol = WILD;
    }
    for (let reel = 0; reel < count; reel++) {
      if (path[reel] > rows[reel]) expand |= 1 << reel;
    }
    lines.push({ line, symbol, count, multiplier: 1, amount: 0 });
  }

  const newExpandingWilds: Expansion[] = [];
  for (let reel = 0; reel < 5; reel++) {
    if (!(expand & (1 << reel))) continue;
    const row = rows[reel];
    let multiplier = 1;
    for (let r = row + 1; r < 5; r++) {
      if (grid[5 * reel + r] === WILD) {
        multiplier = rng.pickWeighted(MULTIPLIERS);
        break;
      }
    }
    newExpandingWilds.push({ reel, row, multiplier });
  }
  let gross = 0;
  for (const hit of lines) {
    let sum = 0;
    for (const cat of newExpandingWilds) {
      if (cat.multiplier > 1 && cat.reel < hit.count && LINES[hit.line][cat.reel] >= cat.row)
        sum += cat.multiplier;
    }
    hit.multiplier = sum || 1;
    hit.amount = PAY[hit.symbol][hit.count - 3] * hit.multiplier * bet;
    gross += hit.amount;
  }
  const next = advance(state, scatters, cats, gross * boost, bet);
  const totalWin = roundCoinAmount((next.paid - state.paid));
  return { grid, lines, newExpandingWilds, scatters, totalWin, next };
}

export function spin(rng: SeededPRNG, mode: Mode, state: RoundState, bet: number, boost = 1) {
  return resolveGrid(drawGrid(rng, mode, state), rng, state, bet, boost);
}
