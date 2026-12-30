import type { createRound } from '../../core/challenges/useSlotRound';
import type { Outcome } from '../../core/challenges/model';
import { useProgressionStore } from '../../core/progression/progressionStore';
import { playRound, random, SERIES_LENGTH, type Draw, type Round } from './engine';
import { roundCoinAmount } from '../../core/roundCoins.ts';

export const meta = { gameId: 'sticky-diamonds', gameTitle: 'Sticky Diamonds' };
const cents = (n: number) => Math.round(n * 100);

export interface StickySession {
  result: Round;
  /** Prémios já em moedas, com o reforço ativo aplicado uma vez. */
  base: number;
  bonus: number;
  total: number;
}

// Débito, prémios e XP são liquidados uma única vez, antes da animação.
export function prepareRound(
  route: ReturnType<typeof createRound>,
  bet: number,
  draw: Draw = random,
): StickySession | null {
  if (route.fixedBet !== undefined) return null;
  if (!route.debitBet({ ...meta, amount: bet, isBonusBuy: false }).ok) return null;
  route.emit('SPIN_PLACED', { gameId: meta.gameId, bet, isBonusBuy: false });
  const boost = useProgressionStore.getState().getActiveCoinMultiplier();
  const result = route.base(() => playRound(draw) as unknown as Outcome) as unknown as Round;
  const paid = (multiplier: number) => Math.round(cents(multiplier * bet) * boost) / 100;
  const base = paid(result.base.multiplier);
  const bonus = paid(result.bonus);
  const total = roundCoinAmount((base + bonus));

  function credit(win: number, mode: 'base' | 'free_spins', label: string) {
    if (!win) return;
    route.creditWin({ ...meta, amount: win, betAmount: bet, label });
    route.emit('WIN_AWARDED', { gameId: meta.gameId, win, multiplier: win / bet, bet, mode });
  }

  credit(base, 'base', 'Jogada');
  if (result.series.length) {
    route.emit('BONUS_TRIGGERED', { gameId: meta.gameId, awardedSpins: SERIES_LENGTH });
    credit(bonus, 'free_spins', 'Rodadas grátis');
    route.emit('BONUS_SESSION_COMPLETED', { gameId: meta.gameId, bet, totalWin: bonus, multiplier: bonus / bet });
  }

  route.finish(bet);
  return { result, base, bonus, total };
}
