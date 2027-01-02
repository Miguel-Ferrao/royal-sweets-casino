import { restoreRound, saveProgress, type Round } from '../../games/ferrao-minas/engine';
import { emptyLedger, restoreLedger, type Ledger } from '../battles/model';
import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import type { WalletTransaction } from '../types/game';
import { trimHistory } from './history';
import { compare, stored, type Money } from '../money';

export const INITIAL_BALANCE = 1_000;
export const INITIAL_DIAMONDS = 25;
export const REFILL_BASE_AMOUNT = 50;
export const EMERGENCY_REFILL_AMOUNT = 250;
/** Rhythmic 2-hour cooldown for Free Refill Bonus */
export const REFILL_COOLDOWN_MS = 2 * 60 * 60 * 1000;
export const EMERGENCY_REFILL_THRESHOLD = 1;
export const MAX_HISTORY_ITEMS = 120;

// Oldest first. This outbox is independent of the 120-entry display history.
// A lost HTTP response is reconciled with the last acknowledged movement ID.
type Movement = [id: string, kind: string, amount: Money, ...details: Money[]];

export interface WalletState {
  outbox: Movement[];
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
  lastRescueAt: number | null;
  rescuesToday: number;
  history: WalletTransaction[];

  /** Low-level mutator invoked exclusively via walletService */
  _applyState: (updater: (state: WalletState) => Partial<WalletState>) => void;
  clearHistory: () => void;
}

export const useWalletStore = create<WalletState>()(
  persist(
    (set) => ({
      outbox: [],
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
      lastRescueAt: null,
      rescuesToday: 0,
      history: [],

      _applyState: (updater) => set((state) => {
        const patch = updater(state);
        const tx = patch.history?.[0];
        if (!tx || tx.id === state.history[0]?.id || patch.balance === undefined ||
            compare(patch.balance, state.balance) === 0) return patch;
        const movement: Movement = [tx.id, tx.type, tx.amount];
        if (tx.type === 'bet' || tx.type === 'bonus_buy') {
          movement.push(tx.gameId, tx.baseBet!, tx.factor!, tx.stakeLevel!);
        } else if (tx.type === 'free_refill') {
          movement.push(tx.timestamp, tx.rescue ? 1 : 0);
        }
        return { ...patch, outbox: [...state.outbox, movement] };
      }),
      clearHistory: () => set(s => ({ history: trimHistory(s.history, 0) })),
    }),
    {
      name: 'ferrao-eur-wallet-v1',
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
        outbox: state.outbox,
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
        lastRescueAt: state.lastRescueAt,
        rescuesToday: state.rescuesToday,
        history: state.history,
      }),
    }
  )
);
