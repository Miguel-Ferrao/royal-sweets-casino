import { affordable, cents, coins, maximum, stored, type Money } from '../../core/money';
import { casinoEvents } from '../../core/progression/casinoEvents';
import { walletService } from '../../core/wallet/walletService';
import { useWalletStore } from '../../core/wallet/walletStore';
import { exactPrize, move, multiplier, start, type Round } from './engine';

const game = { gameId: 'ferrao-minas', gameTitle: 'Ferrão Minas' };

/** Balance and the exact-prize technical cap of `maxStake` only (no level gate). */
export function betLimit(_count: number, _level: number, balance: Money) {
  return coins(cents(maximum(balance)) / 100n * 100n);
}

export function place(value: Money, count: number) {
  const stake = stored(value);
  const bet = Number(stake);
  const wallet = useWalletStore.getState();
  if (cents(stake) % 100n || !affordable(wallet.balance, stake)) return false;
  if (wallet.minas || !Number.isInteger(count) || count < 1 || count > 24 ||
      !Number.isInteger(bet) || bet < 2) return false;
  const minas = { ...start(bet, count), ...(typeof stake === 'string' && { stake }) };
  if (!walletService.debitBet({ ...game, amount: stake, minas }).ok) return false;
  casinoEvents.emit('SPIN_PLACED', { gameId: game.gameId, bet, wager: stake });
  return true;
}

export function play(current: Round, action: number | 'cashout') {
  const wallet = useWalletStore.getState();
  if (wallet.minas !== current) return null;
  const next = move(current, action);
  if (next === current) return null;
  if (next.payout) {
    const { bet, count, opened, payout } = next;
    const label = next.status === 'cleared' ? 'Tabuleiro limpo' : 'Levantamento';
    if (!walletService.creditWin({ ...game, betAmount: current.stake ?? bet, amount: exactPrize(current.stake ?? bet, opened.length, count), label, minas: current }).ok) return null;
    casinoEvents.emit('WIN_AWARDED', {
      gameId: game.gameId, win: payout, bet, multiplier: multiplier(opened.length, count), mode: 'base',
    });
  } else {
    wallet._applyState(() => ({ minas: next.status === 'active' ? next : null }));
  }
  return next;
}
