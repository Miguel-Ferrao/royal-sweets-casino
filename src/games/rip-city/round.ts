import type { createRound } from '../../core/challenges/useSlotRound';
import { useProgressionStore } from '../../core/progression/progressionStore';
import { SeededPRNG } from '../../core/rng/prng';
import { initialState, spin, type RipSpin, type RoundState } from './engine';
import { COST, type Mode } from './math';
import { roundCoinAmount } from '../../core/roundCoins.ts';

export const names = {
  base: 'Rodada',
  hunt: 'BonusHunt',
  two: '2 Wild Cats',
  three: '3 Wild Cats',
  ross: 'Ro$$ Bonus',
  maxx: 'Maxx Bonus',
};
const game = { gameId: 'rip-city', gameTitle: 'RIP City' };
type Round = ReturnType<typeof createRound>;

export function placeBet(round: Round, mode: Mode, bet: number, voucher: boolean) {
  const buy = mode === 'ross' || mode === 'maxx';
  if (round.fixedBet && (mode !== 'base' || voucher || bet !== round.fixedBet)) return false;
  const amount = voucher ? 0 : COST[mode] * bet;
  const ok = voucher
    ? buy && useProgressionStore.getState().consumeBonusVoucher(mode === 'maxx')
    : round.debitBet({ ...game, amount, baseBet: bet, factor: COST[mode], isBonusBuy: buy, label: names[mode] }).ok;
  if (ok) round.emit('SPIN_PLACED', { gameId: game.gameId, bet: amount, isBonusBuy: buy });
  return ok;
}

// Settle ordinary rounds in the same turn as the debit, before animation. Closing
// the tab cannot discard the remainder of a purchased bonus. Tournament boards
// instead use the global per-spin checkpoint and finish after the last animation.
export function* resolveRound(round: Round, mode: Mode, bet: number, rng = new SeededPRNG()) {
  const boost = round.fixedBet ? 1 : useProgressionStore.getState().getActiveCoinMultiplier();
  const emitWin = (result: RipSpin, before: RoundState) => {
    const win = result.totalWin;
    if (!win) return;
    round.creditWin({
      ...game,
      amount: win,
      betAmount: bet,
      label: before.bonus ? names[before.bonus] + ' · FS ' + (before.played + 1) : names[mode],
    });
    round.emit('WIN_AWARDED', {
      gameId: game.gameId,
      win,
      bet,
      multiplier: win / bet,
      mode: !before.bonus ? 'base' : before.bonus === 'maxx' ? 'super_bonus' : 'free_spins',
    });
  };
  const start = initialState();
  const entry = round.base(() => spin(rng, mode, start, bet, boost));
  emitWin(entry, start);
  yield entry;
  if (!entry.next.bonus) return;
  round.emit('BONUS_TRIGGERED', {
    gameId: game.gameId,
    isSuper: entry.next.bonus === 'maxx',
    awardedSpins: 10,
  });
  let state = round.restore(entry.next);
  while (state.remaining > 0) {
    const result = round.free(state, () => spin(rng, mode, state, bet, boost));
    emitWin(result, state);
    state = result.next;
    yield result;
  }
  const totalWin = roundCoinAmount((state.paid - entry.totalWin));
  round.emit('BONUS_SESSION_COMPLETED', {
    gameId: game.gameId,
    bet,
    totalWin,
    multiplier: totalWin / bet,
    isSuper: state.bonus === 'maxx',
  });
}
