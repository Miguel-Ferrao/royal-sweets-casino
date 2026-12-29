import { casinoEvents } from '../../core/progression/casinoEvents';
import { useProgressionStore } from '../../core/progression/progressionStore';
import { maxBetForLevel } from '../../core/progression/vipConfig';
import type { WalletTransaction } from '../../core/types/game';
import { walletService } from '../../core/wallet/walletService';
import { useWalletStore, type WalletState } from '../../core/wallet/walletStore';
import { MAX_BET, move, restoreRound, saveProgress, start, type Action, type Draw } from './engine';

const game = { gameId: 'ferrao-hilo', gameTitle: 'Ferrão Hi-Lo' };

export function betLimit(level: number, balance: number) {
  return Math.min(MAX_BET, maxBetForLevel(level), Math.floor(balance));
}

// The debit and its public transcript travel together in the existing wallet
// snapshot. No independent local key to outlive a login, loss or cashout.
export function pending(wallet: WalletState) {
  return wallet.history.find(tx => tx.gameId === game.gameId && tx.type === 'bet' && tx.hilo);
}

export function resume(tx: WalletTransaction | undefined) {
  return tx ? restoreRound(-tx.amount, tx.hilo) : null;
}

export function place(bet: number, card: number) {
  const wallet = useWalletStore.getState();
  if (pending(wallet) || !Number.isInteger(bet) || bet < 2 ||
      bet > betLimit(useProgressionStore.getState().level, wallet.balance)) return false;
  const hilo = saveProgress(start(bet, card));
  if (!walletService.debitBet({ ...game, amount: bet, hilo }).ok) return false;
  casinoEvents.emit('SPIN_PLACED', { gameId: game.gameId, bet });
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
    if (!walletService.creditWin({ ...game, betAmount: bet, amount: payout, label, hilo: tx }).ok) return null;
    casinoEvents.emit('WIN_AWARDED', { gameId: game.gameId, win: payout, bet, multiplier, mode: 'base' });
  } else {
    const hilo = next.status === 'active' ? saveProgress(next) : undefined;
    wallet._applyState(s => ({ history: s.history.map(item => item === tx ? { ...tx, hilo } : item) }));
  }
  return next;
}
