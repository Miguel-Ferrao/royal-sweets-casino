import { restoreRound, saveProgress, type Round } from '../../games/ferrao-minas/engine';
import { emptyLedger, restoreLedger, type Ledger } from '../battles/model';
import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import type { WalletTransaction } from '../types/game';
import { trimHistory } from './history';
import { stored, type Money } from '../money';

export const INITIAL_BALANCE = 10_000;
export const INITIAL_DIAMONDS = 25;
export const REFILL_BASE_AMOUNT = 2_500;
export const EMERGENCY_REFILL_AMOUNT = 1_000;
/** Rhythmic 2-hour cooldown for Free Refill Bonus */
export const REFILL_COOLDOWN_MS = 2 * 60 * 60 * 1000;
/** Safety threshold: below minimum bet (2.00 coins) */
export const EMERGENCY_REFILL_THRESHOLD = 2;
export const MAX_HISTORY_ITEMS = 120;

export interface WalletState {
  minas: Round | null;
  battles: Ledger;
  balance: Money;
  diamonds: number;
  /** Protected VIP Vault balance — NEVER debited by spins, Ante Bets, or Bonus Buys */
  vaultBalance: Money;
  /** Continuous VIP Rakeback accumulated from all valid wagers */
  rakebackBalance: Money;
  /** Lifetime Rakeback coins claimed */
  totalRakebackClaimed: Money;
  totalSpins: number;
  totalWagered: Money;
  totalWon: Money;
  biggestWin: Money;
  biggestMultiplier: number;
  lastRefillAt: number | null;
  history: WalletTransaction[];

  /** Low-level mutator invoked exclusively via walletService */
  _applyState: (updater: (state: WalletState) => Partial<WalletState>) => void;
  clearHistory: () => void;
}

export const useWalletStore = create<WalletState>()(
  persist(
    (set) => ({
      minas: null,
      battles: emptyLedger(),
      balance: INITIAL_BALANCE,
      diamonds: INITIAL_DIAMONDS,
      vaultBalance: 0,
      rakebackBalance: 0,
      totalRakebackClaimed: 0,
      totalSpins: 0,
      totalWagered: 0,
      totalWon: 0,
      biggestWin: 0,
      biggestMultiplier: 0,
      lastRefillAt: null,
      history: [],

      _applyState: (updater) => set((state) => updater(state)),
      clearHistory: () => set(s => ({ history: trimHistory(s.history, 0) })),
    }),
    {
      name: 'royal-sweets-casino-wallet-v2',
      merge: (persistedState, currentState) => {
        const persisted = (persistedState ?? {}) as Partial<WalletState>;
        return {
          ...currentState,
          ...persisted,
          biggestWin: stored(persisted.biggestWin),
          totalWon: stored(persisted.totalWon),
          totalWagered: stored(persisted.totalWagered),
          minas: restoreRound(persisted.minas),
          battles: restoreLedger(persisted.battles),
          balance: stored(persisted.balance, currentState.balance),
          diamonds: Math.max(0, Math.floor(Number(stored(persisted.diamonds, currentState.diamonds)))),
          vaultBalance: stored(persisted.vaultBalance, 0),
          rakebackBalance: stored(persisted.rakebackBalance, 0),
          totalRakebackClaimed: stored(persisted.totalRakebackClaimed, 0),
        };
      },
      partialize: (state) => ({
        minas: saveProgress(state.minas),
        battles: state.battles,
        balance: state.balance,
        diamonds: state.diamonds,
        vaultBalance: state.vaultBalance,
        rakebackBalance: state.rakebackBalance,
        totalRakebackClaimed: state.totalRakebackClaimed,
        totalSpins: state.totalSpins,
        totalWagered: state.totalWagered,
        totalWon: state.totalWon,
        biggestWin: state.biggestWin,
        biggestMultiplier: state.biggestMultiplier,
        lastRefillAt: state.lastRefillAt,
        history: state.history,
      }),
    }
  )
);
