import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import type { WalletTransaction } from '../types/game';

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
  balance: number;
  diamonds: number;
  totalSpins: number;
  totalWagered: number;
  totalWon: number;
  biggestWin: number;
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
      balance: INITIAL_BALANCE,
      diamonds: INITIAL_DIAMONDS,
      totalSpins: 0,
      totalWagered: 0,
      totalWon: 0,
      biggestWin: 0,
      biggestMultiplier: 0,
      lastRefillAt: null,
      history: [],

      _applyState: (updater) => set((state) => updater(state)),
      clearHistory: () => set({ history: [] }),
    }),
    {
      name: 'royal-sweets-casino-wallet-v2',
      partialize: (state) => ({
        balance: state.balance,
        diamonds: state.diamonds,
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
