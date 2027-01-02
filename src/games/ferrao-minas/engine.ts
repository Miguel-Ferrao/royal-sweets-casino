import { cents, coins, type Money } from '../../core/money.ts';
export const SIZE = 25;
export const cells = Array.from({ length: SIZE }, (_, i) => i);
export interface Progress {
  readonly bet: number;
  readonly stake?: Money;
  readonly count: number;
  readonly opened: readonly number[];
}
export interface Round extends Progress {
  readonly mines: readonly number[];
  readonly status: 'active' | 'lost' | 'paid' | 'cleared';
  readonly hit?: number;
  readonly payout: number;
}

function valid(n: number, max: number) {
  return Number.isInteger(n) && n >= 0 && n <= max;
}

function choose(n: number, m: number) {
  let c = 1;
  for (let j = 1; j <= m; j++) c = c * (n - j + 1) / j;
  return c;
}

// P(survive k) = C(25-k,m) / C(25,m). Keep integers until the last division.
function hundredths(k: number, m: number) {
  if (!valid(m - 1, 23) || !valid(k - 1, SIZE - m - 1)) throw new RangeError('Passo inválido');
  return Math.max(101, Math.floor(98 * choose(SIZE, m) / choose(SIZE - k, m)));
}

export function multiplier(k: number, m: number) {
  return hundredths(k, m) / 100;
}

export function maxStake(m: number) {
  if (!valid(m - 1, 23)) throw new RangeError('Minas inválidas');
  return 50_000;
}

export function exactPrize(bet: Money, k: number, m: number) {
  return coins(cents(bet) * BigInt(hundredths(k, m)) / 100n);
}

export function prize(bet: number, k: number, m: number) {
  return Number(exactPrize(bet, k, m));
}

export function uniform(n: number) {
  if (!valid(n - 1, SIZE - 1)) throw new RangeError('Limite inválido');
  const sample = new Uint32Array(1);
  const limit = 2 ** 32 - (2 ** 32 % n);
  do crypto.getRandomValues(sample); while (sample[0] >= limit);
  return sample[0] % n;
}

function deal(progress: Progress, draw = uniform): Round {
  const pool = cells.filter(i => !progress.opened.includes(i));
  // Partial Fisher–Yates: only the first m positions are needed.
  for (let i = 0; i < progress.count; i++) {
    const j = i + draw(pool.length - i);
    [pool[i], pool[j]] = [pool[j], pool[i]];
  }
  return { ...progress, mines: pool.slice(0, progress.count), status: 'active', payout: 0 };
}

export function start(bet: number, count = 3, draw = uniform) {
  if (!Number.isFinite(bet) || bet < 0.1 || Number(coins(cents(bet))) !== bet || bet > maxStake(count)) throw new RangeError('Aposta inválida');
  return deal({ bet, count, opened: [] }, draw);
}

export function saveProgress(round: Round | null): Progress | null {
  if (round?.status !== 'active') return null;
  const { bet, count, opened, stake } = round;
  return { bet, count, opened, ...(stake !== undefined && { stake }) };
}

export function restoreRound(raw: unknown): Round | null {
  if (!raw || typeof raw !== 'object') return null;
  const { bet, count, opened, stake } = raw as Progress;
  if (stake !== undefined && (typeof stake !== 'string' || !/^\d{1,34}\.00$/.test(stake)
    || Number(stake) !== bet || cents(stake) > cents(50_000))) return null;
  if (!valid(count - 1, 23) || !Number.isFinite(bet) || bet < 0.1 || Number(coins(cents(bet))) !== bet || bet > maxStake(count)
    || !Array.isArray(opened) || opened.length >= SIZE - count
    || new Set(opened).size !== opened.length || !opened.every(i => valid(i, 24))) return null;
  // No secret positions in storage. Sample the same conditional distribution on resume.
  return deal({ bet, count, opened: [...opened], ...(stake !== undefined && { stake }) });
}

export function randomCell(round: Round) {
  const pool = cells.filter(i => !round.opened.includes(i));
  return pool[uniform(pool.length)];
}

export function move(round: Round, action: number | 'cashout'): Round {
  if (round.status !== 'active') return round;
  const { bet, opened, count } = round;
  if (action === 'cashout') {
    if (!opened.length) return round;
    return { ...round, status: 'paid', payout: prize(bet, opened.length, count) };
  }
  if (!valid(action, 24) || opened.includes(action)) return round;
  if (round.mines.includes(action)) return { ...round, status: 'lost', hit: action };
  const next = [...opened, action];
  if (next.length < SIZE - count) return { ...round, opened: next };
  return { ...round, opened: next, status: 'cleared', payout: prize(bet, next.length, count) };
}
