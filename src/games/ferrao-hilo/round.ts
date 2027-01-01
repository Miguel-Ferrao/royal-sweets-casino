import { affordable, cents, coins, maximum, stored, type Money } from '../../core/money';
import { casinoEvents } from '../../core/progression/casinoEvents';
import type { WalletTransaction } from '../../core/types/game';
import { walletService } from '../../core/wallet/walletService';
import { useWalletStore, type WalletState } from '../../core/wallet/walletStore';
import { exactPrize, move, restoreRound, saveProgress, start, type Action, type Draw } from './engine';

const game = { gameId: 'ferrao-hilo', gameTitle: 'Ferrão Hi-Lo' };

/** Balance and the technical cap only (no level gate). */
export function betLimit(_level: number, balance: Money) {
  return coins(cents(maximum(balance)) / 100n * 100n);
}

// The debit and its public transcript travel together in the existing wallet
// snapshot. No independent local key to outlive a login, loss or cashout.
export function pending(wallet: WalletState) {
  return wallet.history.find(tx => tx.gameId === game.gameId && tx.type === 'bet' && tx.hilo);
}

export function resume(tx: WalletTransaction | undefined) {
  return tx ? restoreRound(-Number(tx.amount), tx.hilo) : null;
}

export function place(value: Money, card: number) {
  const stake = stored(value);
  const bet = Number(stake);
  const wallet = useWalletStore.getState();
  if (cents(stake) % 100n || !affordable(wallet.balance, stake)) return false;
  if (pending(wallet) || !Number.isInteger(bet) || bet < 2) return false;
  const hilo = saveProgress(start(bet, card));
  if (!walletService.debitBet({ ...game, amount: stake, hilo }).ok) return false;
  casinoEvents.emit('SPIN_PLACED', { gameId: game.gameId, bet, wager: stake });
  return true;
}

export function play(tx: WalletTransaction, action: Action | 'cashout', draw?: Draw) {
  const wallet = useWalletStore.getState();
  if (pending(wallet) !== tx) return null;
  const round = resume(tx);
  if (!round) return null;
  const next = move(round, action, draw);
  if (next === round) return null;
  if (next.payout) {
    const { payout, bet, multiplier } = next;
    const label = next.status === 'capped' ? 'Levantamento automático' : 'Levantamento';
    const stake = coins(-cents(tx.amount));
    if (!walletService.creditWin({ ...game, betAmount: stake, amount: exactPrize(next, stake), label, hilo: tx }).ok) return null;
    casinoEvents.emit('WIN_AWARDED', { gameId: game.gameId, win: payout, bet, multiplier, mode: 'base' });
  } else {
    const hilo = next.status === 'active' ? saveProgress(next) : undefined;
    wallet._applyState(s => ({ history: s.history.map(item => item === tx ? { ...tx, hilo } : item) }));
  }
  return next;
}
