import type { Settings } from './engines';

export const rivals = ['Vega', 'Atlas', 'Nyx'];
export interface Score { seat: number; total: number; detail: string }
export interface Battle extends Settings {
  id: string;
  time: number;
  cost: number;
  xp: number;
  scores: Score[];
}
export interface Ledger {
  active: Battle | null;
  recent: Battle[];
  played: number;
  wins: number;
  seconds: number;
  bestPot: number;
  levelRewardId: string;
}

export function emptyLedger(): Ledger {
  return { active: null, recent: [], played: 0, wins: 0, seconds: 0, bestPot: 0, levelRewardId: '' };
}

// Split the occupied podium places together. Use integer cents and round 75%
// once, leaving the exact balance to second. No CPU or human gets priority on
// an indivisible cent: input order is independently shuffled before ranking.
export function rank(scores: Score[]) {
  if (scores.length !== 2 && scores.length !== 4) throw new Error('Formato inválido');
  const standings = scores.map(s => ({ ...s, place: 0, prize: 0 })).sort((a,b) => b.total - a.total);
  const pot = standings.reduce((sum, s) => sum + BigInt(Math.round(s.total * 100)), 0n);
  const first = scores.length === 2 ? pot : (pot * 3n + 2n) / 4n;
  const prizes = [first, pot - first, 0n, 0n];
  for (let i = 0; i < standings.length;) {
    let end = i + 1;
    while (end < standings.length && standings[end].total === standings[i].total) end++;
    const share = prizes.slice(i, end).reduce((a,b) => a + b, 0n);
    const n = BigInt(end - i);
    for (let j = i; j < end; j++) {
      standings[j].place = i + 1;
      standings[j].prize = Number(share / n + (BigInt(j - i) < share % n ? 1n : 0n)) / 100;
    }
    i = end;
  }
  return { standings, player: standings.find(s => s.seat === 0)!, pot: Number(pot) / 100 };
}

export function restoreLedger(input: unknown): Ledger {
  const raw = input as Partial<Ledger> | null;
  if (!raw || !Array.isArray(raw.recent)) return emptyLedger();
  function valid(b: Battle | null | undefined): b is Battle {
    return !!b && typeof b.id === 'string' && typeof b.slot === 'string' && typeof b.option === 'string'
      && (b.size === 2 || b.size === 4) && Number.isFinite(b.time) && Number.isFinite(b.bet) && b.bet > 0
      && Number.isFinite(b.cost) && b.cost > 0 && Number.isSafeInteger(b.xp) && b.xp > 0
      && Array.isArray(b.scores) && b.scores.length === b.size
      && b.scores.every(s => s && Number.isInteger(s.seat) && s.seat >= 0 && s.seat < b.size
        && typeof s.detail === 'string' && Number.isFinite(s.total) && s.total >= 0)
      && new Set(b.scores.map(s => s.seat)).size === b.size;
  }
  const recent = raw.recent.filter(valid).slice(0, 30);
  const active = valid(raw.active) && !recent.some(b => b.id === raw.active?.id) ? raw.active : null;
  const count = (v: unknown) => typeof v === 'number' && Number.isFinite(v) && v > 0 ? v : 0;
  return { active, recent, played: count(raw.played), wins: count(raw.wins),
    seconds: count(raw.seconds), bestPot: count(raw.bestPot),
    levelRewardId: typeof raw.levelRewardId === 'string' ? raw.levelRewardId : '' };
}
