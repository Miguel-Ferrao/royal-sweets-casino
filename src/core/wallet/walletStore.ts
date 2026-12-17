import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import type { WalletTransaction } from '../types/game';

export const INITIAL_BALANCE = 10_000;
export const REFILL_AMOUNT = 5_000;
export const REFILL_COOLDOWN_MS = 3 * 60 * 1000; // 3 minutes (bypassed if balance < 100)
export const EMERGENCY_REFILL_THRESHOLD = 100;
export const MAX_HISTORY_ITEMS = 120;

export function xpRequiredForLevel(level: number): number {
  return Math.round(180 * Math.pow(level, 1.32));
}

export function levelUpBonusForLevel(level: number): number {
  return Math.min(25_000, 500 + level * 250);
}

export interface LevelUpNotice {
  level: number;
  bonus: number;
  timestamp: number;
}

export interface WalletState {
  balance: number;
  xp: number;
  level: number;
  totalSpins: number;
  totalWagered: number;
  totalWon: number;
  biggestWin: number;
  biggestMultiplier: number;
  lastRefillAt: number | null;
  history: WalletTransaction[];
  levelUpNotice: LevelUpNotice | null;

  /** Low-level state mutators invoked exclusively through walletService for atomicity */
  _applyState: (updater: (state: WalletState) => Partial<WalletState>) => void;
  dismissLevelUpNotice: () => void;
  clearHistory: () => void;
}

export const useWalletStore = create<WalletState>()(
  persist(
    (set) => ({
      balance: INITIAL_BALANCE,
      xp: 0,
      level: 1,
      totalSpins: 0,
      totalWagered: 0,
      totalWon: 0,
      biggestWin: 0,
      biggestMultiplier: 0,
      lastRefillAt: null,
      history: [],
      levelUpNotice: null,

      _applyState: (updater) => set((state) => updater(state)),
      dismissLevelUpNotice: () => set({ levelUpNotice: null }),
      clearHistory: () => set({ history: [] }),
    }),
    {
      name: 'royal-sweets-casino-wallet-v1',
      partialize: (state) => ({
        balance: state.balance,
        xp: state.xp,
        level: state.level,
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
