import { completeRound } from '../../core/challenges/actions';
import { casinoEvents } from '../../core/progression/casinoEvents';
import { useProgressionStore } from '../../core/progression/progressionStore';
import { SeededPRNG } from '../../core/rng/prng';
import { walletService } from '../../core/wallet/walletService';
import { COST, names, resolve, type Mode } from './engine';

const gameId = 'sol-de-cobre';
const game = { gameId, gameTitle: names.base };

export function wager(mode: Mode, bet: number, voucher: boolean) {
  const store = useProgressionStore.getState();
  const amount = voucher ? 0 : COST[mode] * bet;
  const isBonusBuy = mode !== 'base';
  const boards = resolve(new SeededPRNG(), mode, bet, store.getActiveCoinMultiplier());
  const before = walletService.getBalance();
  const ok = voucher
    ? isBonusBuy && store.consumeBonusVoucher(mode !== 'moon')
    : walletService.debitBet({ ...game, amount, label: names[mode], isBonusBuy }).ok;
  if (!ok) return;
  const win = boards.at(-1)!.total;
  const bonus = boards.find((b) => b.mode !== 'base');
  const isSuper = bonus?.mode === 'mine' || bonus?.mode === 'sun';
  if (win)
    walletService.creditWin({
      ...game,
      amount: win,
      betAmount: bet,
      label: names[bonus?.mode ?? mode],
    });
  casinoEvents.emit('SPIN_PLACED', { gameId, bet: amount, isBonusBuy });
  if (bonus)
    casinoEvents.emit('BONUS_TRIGGERED', {
      gameId,
      isSuper,
      awardedSpins: boards.length - Number(!isBonusBuy),
    });
  for (const b of boards) {
    if (b.win)
      casinoEvents.emit('WIN_AWARDED', {
        gameId,
        win: b.win,
        bet,
        multiplier: b.win / bet,
        mode: b.mode === 'base' ? 'base' : isSuper ? 'super_bonus' : 'free_spins',
      });
  }
  if (bonus) {
    const totalWin = Math.round((win - (isBonusBuy ? 0 : boards[0].win)) * 100) / 100;
    casinoEvents.emit('BONUS_SESSION_COMPLETED', {
      gameId,
      bet,
      totalWin,
      multiplier: totalWin / bet,
      isSuper,
    });
  }
  completeRound({
    slotId: gameId,
    bet,
    win,
    multiplier: win / bet,
    isTournament: false,
    triggeredBonus: !!bonus,
    events: {},
  });
  return { boards, after: before - amount, bonus };
}
