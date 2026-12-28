import { casinoEvents } from '../../core/progression/casinoEvents';
import { useProgressionStore } from '../../core/progression/progressionStore';
import { maxBetForLevel } from '../../core/progression/vipConfig';
import { walletService } from '../../core/wallet/walletService';
import { useWalletStore } from '../../core/wallet/walletStore';
import { maxStake, move, multiplier, start, type Round } from './engine';

const game = { gameId: 'ferrao-minas', gameTitle: 'Ferrão Minas' };

export function betLimit(count: number, level: number, balance: number) {
  return Math.min(Math.floor(balance), maxBetForLevel(level), maxStake(count));
}

export function place(bet: number, count: number) {
  const wallet = useWalletStore.getState();
  if (wallet.minas || !Number.isInteger(count) || count < 1 || count > 24 ||
      !Number.isInteger(bet) || bet < 2 || bet > betLimit(count, useProgressionStore.getState().level, wallet.balance)) return false;
  const minas = start(bet, count);
  if (!walletService.debitBet({ ...game, amount: bet, minas }).ok) return false;
  casinoEvents.emit('SPIN_PLACED', { gameId: game.gameId, bet });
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
    if (!walletService.creditWin({ ...game, betAmount: bet, amount: payout, label, minas: current }).ok) return null;
    casinoEvents.emit('WIN_AWARDED', {
      gameId: game.gameId, win: payout, bet, multiplier: multiplier(opened.length, count), mode: 'base',
    });
  } else {
    wallet._applyState(() => ({ minas: next.status === 'active' ? next : null }));
  }
  return next;
}
