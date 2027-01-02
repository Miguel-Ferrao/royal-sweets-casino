import type { createRound } from '../../core/challenges/useSlotRound';
import { useProgressionStore } from '../../core/progression/progressionStore';
import { generateEntropySeed } from '../../core/rng/prng';
import { BONUS_BUY_COST_MULT, MAX_WIN_MULTIPLIER, resolveRound, roundMoney } from './engine';

const meta = { gameId: 'ferrao-canyon', gameTitle: 'Ferrão Canyon' };

// Finish the paid transaction before awaiting animation, including every retrigger.
// Battles provide their own prepaid board and only pay out on the podium.
export function prepareRound(route: ReturnType<typeof createRound>, bet: number, buy: boolean, ante: boolean, seed?: string) {
  if (ante && buy) return null;
  const cost = roundMoney(bet * (buy ? BONUS_BUY_COST_MULT : ante ? 1.25 : 1));
  if (route.fixedBet !== undefined) {
    if (!route.recovery || bet !== route.fixedBet || buy || ante) return null;
  } else {
    if (!route.debitBet({ ...meta, amount: cost, baseBet: bet, factor: buy ? BONUS_BUY_COST_MULT : ante ? 1.25 : 1, isBonusBuy: buy }).ok) return null;
    route.emit('SPIN_PLACED', { gameId: meta.gameId, bet: cost, isBonusBuy: buy });
  }
  const boost = route.fixedBet ? 1 : useProgressionStore.getState().getActiveCoinMultiplier();
  const result = route.base(() => resolveRound({
    baseBet: bet, seed: seed ?? generateEntropySeed(), buyBonus: buy, ante, coinMultiplier: boost,
  }));
  const cap = bet * MAX_WIN_MULTIPLIER;
  const paid = (value: number) => Math.min(cap, Math.round(Math.round(value * 100) * boost) / 100);
  const total = paid(result.totalWin);
  const base = paid(result.base.totalWin);
  function credit(win: number, mode: 'base' | 'free_spins') {
    if (!win) return;
    route.creditWin({ ...meta, amount: win, betAmount: bet, label: mode === 'base' ? 'Jogada' : 'Jogadas grátis' });
    route.emit('WIN_AWARDED', { gameId: meta.gameId, win, multiplier: win / bet, bet, mode });
  }
  credit(base, 'base');
  if (result.freeSpins) {
    const bonus = roundMoney(total - base);
    route.emit('BONUS_TRIGGERED', { gameId: meta.gameId, awardedSpins: result.freeSpins.initialFreeSpins });
    credit(bonus, 'free_spins');
    route.emit('BONUS_SESSION_COMPLETED', { gameId: meta.gameId, bet, totalWin: bonus, multiplier: bonus / bet });
  }
  for (const spin of [result.base, ...result.freeSpins?.spins ?? []]) {
    if (spin.tumbles.length) route.emit('TUMBLE_COMBO', { gameId: meta.gameId, count: spin.tumbles.length });
  }
  if (!route.fixedBet) route.finish(bet);
  return { result, total, paid };
}
