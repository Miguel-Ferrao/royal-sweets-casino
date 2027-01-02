import { cents, coins, type Money } from '../../core/money.ts';
export const RANKS = ['A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K'] as const;
export const SUITS = ['espadas', 'copas', 'ouros', 'paus'] as const;
export const MAX_SKIPS = 20;
export const CAP = 10_000;
export const MAX_BET = 50_000;
export type Direction = 'up' | 'down';
export type Action = Direction | 'skip';
export type Draw = () => number;

// Card ids 0..51: four independent suits, each ordered A..K.
export const rank = (card: number) => card % 13 + 1;
export const suit = (card: number) => Math.floor(card / 13);
export const cardName = (card: number) => RANKS[rank(card) - 1] + ' de ' + SUITS[suit(card)];
const validCard = (card: number) => Number.isInteger(card) && card >= 0 && card < 52;

export function drawCard() {
  const word = new Uint32Array(1);
  const limit = 2 ** 32 - (2 ** 32 % 52);
  do crypto.getRandomValues(word); while (word[0] >= limit);
  return word[0] % 52;
}

export function option(r: number, direction: Direction, firstDecision = true) {
  if (!Number.isInteger(r) || r < 1 || r > 13) throw new RangeError('Valor inválido');
  const up = direction === 'up';
  const extreme = r === 1 || r === 13;
  const equal = up ? r === 13 : r === 1;
  const label = equal ? 'Igual' : (up ? 'Maior' : 'Menor') + (extreme ? '' : ' ou Igual');
  const wins = equal ? 1 : extreme ? 12 : up ? 14 - r : r;
  // The original stake bears the 2% edge once. Further hits risk the full
  // accumulated amount at fair odds; skips never consume the first decision.
  const numerator = firstDecision ? 49 * 13 : 13;
  const denominator = firstDecision ? 50 * wins : wins;
  return {
    label, wins, symbol: equal ? '=' : up ? '▲' : '▼',
    probability: wins / 13, numerator, denominator, multiplier: numerator / denominator,
    matches: (next: number) => next === r ? !extreme || equal : up ? next > r : next < r,
  };
}

// Persist only revealed cards and choices. Rebuild the exact fraction on resume.
export interface Progress {
  readonly initial: number;
  readonly steps: readonly (readonly [Action, number])[];
}

export interface Round extends Progress {
  readonly bet: number;
  readonly card: number;
  readonly hits: number;
  readonly skips: number;
  readonly numerator: bigint;
  readonly denominator: bigint;
  readonly multiplier: number;
  readonly status: 'active' | 'lost' | 'paid' | 'capped';
  readonly payout: number;
}

export function start(bet: number, initial: number): Round {
  if (!Number.isFinite(bet) || bet < 0.1 || Number(coins(cents(bet))) !== bet || bet > MAX_BET || !validCard(initial)) {
    throw new RangeError('Aposta ou carta inválida');
  }
  return { bet, initial, card: initial, steps: [], hits: 0, skips: 0, numerator: 1n,
    denominator: 1n, multiplier: 1, status: 'active', payout: 0 };
}

export function exactPrize(round: Round, stake: Money) {
  if (round.status === 'lost') return 0;
  const { numerator, denominator } = round;
  const paid = (cents(stake) * numerator + denominator / 2n) / denominator;
  // Keep the existing whole-coin rule for Hi-Lo payouts of at least 1M.
  return coins(paid >= 100_000_000n ? (paid + 50n) / 100n * 100n : paid);
}

export function prize(round: Round) {
  return Number(exactPrize(round, round.bet));
}

export function move(round: Round, action: Action | 'cashout', draw: Draw = drawCard): Round {
  if (round.status !== 'active') return round;
  if (action === 'cashout') {
    return round.hits ? { ...round, status: 'paid', payout: prize(round) } : round;
  }
  if (action === 'skip' && round.skips >= MAX_SKIPS) return round;
  const card = draw();
  if (!validCard(card)) throw new RangeError('Carta inválida');
  const steps: Progress['steps'] = [...round.steps, [action, card]];
  const next = { ...round, card, steps };
  if (action === 'skip') return { ...next, skips: round.skips + 1 };
  const choice = option(rank(round.card), action, round.hits === 0);
  if (!choice.matches(rank(card))) return { ...next, multiplier: 0, status: 'lost' };
  const numerator = round.numerator * BigInt(choice.numerator);
  const denominator = round.denominator * BigInt(choice.denominator);
  const hits = round.hits + 1;
  if (numerator >= BigInt(CAP) * denominator) {
    return { ...next, hits, numerator: BigInt(CAP), denominator: 1n, multiplier: CAP,
      status: 'capped', payout: round.bet * CAP };
  }
  return { ...next, hits, numerator, denominator, multiplier: Number(numerator) / Number(denominator) };
}

export function saveProgress({ initial, steps }: Round): Progress {
  return { initial, steps };
}

export function restoreRound(bet: number, raw: unknown): Round | null {
  if (!raw || typeof raw !== 'object') return null;
  const { initial, steps } = raw as Progress;
  // 0.98 × (13/12)^116 reaches the cap even on the slowest path.
  // Only active transcripts (at most 115 hits) can be resumed.
  if (!Number.isFinite(bet) || bet < 0.1 || Number(coins(cents(bet))) !== bet || bet > MAX_BET || !validCard(initial)
    || !Array.isArray(steps) || steps.length > MAX_SKIPS + 115) return null;
  let round = start(bet, initial);
  for (const step of steps) {
    if (!Array.isArray(step) || step.length !== 2) return null;
    const [action, card] = step;
    if (!validCard(card) || (action !== 'up' && action !== 'down' && action !== 'skip')) return null;
    const next = move(round, action, () => card);
    if (next === round || next.status !== 'active') return null;
    round = next;
  }
  return round;
}
