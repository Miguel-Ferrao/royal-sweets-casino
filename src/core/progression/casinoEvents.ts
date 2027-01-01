import type { Money } from '../money';
/**
 * Global decoupled Casino Event Bus.
 * Every slot emits standardized gameplay events; progression systems (XP, VIP,
 * Daily Missions, Analytics) subscribe centrally with zero slot coupling.
 */
export type WinRecordMode = 'base' | 'free_spins' | 'super_bonus';

export interface CasinoEventMap {
  SPIN_PLACED: {
    wager?: Money;
    bet: number;
    gameId: string;
    isFreeSpin?: boolean;
    isBonusBuy?: boolean;
  };
  WIN_AWARDED: {
    win: number;
    multiplier: number;
    bet: number;
    gameId: string;
    mode?: WinRecordMode;
  };
  TUMBLE_COMBO: {
    count: number;
    gameId: string;
  };
  BONUS_TRIGGERED: {
    gameId: string;
    isSuper?: boolean;
    awardedSpins: number;
  };
  BONUS_SESSION_COMPLETED: {
    gameId: string;
    bet: number;
    totalWin: number;
    multiplier: number;
    isSuper?: boolean;
  };
  FEATURE_MILESTONE:
    | { kind: 'zeus_exp_wild'; multiplier: number }
    | { kind: 'le_bandit_golden' }
    | { kind: 'vault_balance'; vaultBalance: number };
}

export type CasinoEventName = keyof CasinoEventMap;
export type CasinoEventHandler<K extends CasinoEventName> = (
  payload: CasinoEventMap[K]
) => void;

class CasinoEventBus {
  private listeners: {
    [K in CasinoEventName]: Set<CasinoEventHandler<K>>;
  } = {
    SPIN_PLACED: new Set(),
    WIN_AWARDED: new Set(),
    TUMBLE_COMBO: new Set(),
    BONUS_TRIGGERED: new Set(),
    BONUS_SESSION_COMPLETED: new Set(),
    FEATURE_MILESTONE: new Set(),
  };

  public on<K extends CasinoEventName>(
    event: K,
    handler: CasinoEventHandler<K>
  ): () => void {
    this.listeners[event].add(handler);
    return () => {
      this.listeners[event].delete(handler);
    };
  }

  public emit<K extends CasinoEventName>(
    event: K,
    payload: CasinoEventMap[K]
  ): void {
    this.listeners[event].forEach((handler) => {
      try {
        handler(payload);
      } catch (err) {
        console.error(`[casinoEvents] Error in "${event}" listener:`, err);
      }
    });
  }
}

export const casinoEvents = new CasinoEventBus();
