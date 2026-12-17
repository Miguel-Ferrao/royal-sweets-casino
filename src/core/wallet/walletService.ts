import type { TransactionType, WalletTransaction } from '../types/game';
import {
  EMERGENCY_REFILL_AMOUNT,
  EMERGENCY_REFILL_THRESHOLD,
  MAX_HISTORY_ITEMS,
  REFILL_BASE_AMOUNT,
  REFILL_COOLDOWN_MS,
  useWalletStore,
} from './walletStore';

export interface DebitBetRequest {
  amount: number;
  gameId: string;
  gameTitle: string;
  label?: string;
  isBonusBuy?: boolean;
}

export interface CreditWinRequest {
  amount: number;
  betAmount: number;
  gameId: string;
  gameTitle: string;
  label?: string;
}

export interface CreditRewardRequest {
  coins?: number;
  diamonds?: number;
  type?: TransactionType;
  gameId?: string;
  gameTitle?: string;
  label: string;
}

export interface SpendDiamondsRequest {
  amount: number;
  label: string;
}

export interface WalletOperationResult {
  ok: boolean;
  reason?:
    | 'INVALID_AMOUNT'
    | 'INSUFFICIENT_FUNDS'
    | 'INSUFFICIENT_DIAMONDS'
    | 'REFILL_COOLDOWN';
  txId?: string;
  balanceAfter: number;
  diamondsAfter: number;
  coinsAwarded?: number;
  cooldownRemainingMs?: number;
}

export interface RefillAvailability {
  canRefill: boolean;
  isEmergency: boolean;
  cooldownRemainingMs: number;
  baseAmount: number;
}

/**
 * Abstract dual-currency wallet service contract.
 * Ready for future backend/API migration without changing slot or UI code.
 */
export interface IWalletService {
  getBalance(): number;
  getDiamonds(): number;
  debitBet(req: DebitBetRequest): WalletOperationResult;
  creditWin(req: CreditWinRequest): WalletOperationResult;
  creditReward(req: CreditRewardRequest): WalletOperationResult;
  spendDiamonds(req: SpendDiamondsRequest): WalletOperationResult;
  getRefillStatus(now?: number): RefillAvailability;
  freeRefill(opts?: {
    now?: number;
    vipMultiplier?: number;
    coinBoosterMultiplier?: number;
  }): WalletOperationResult;
}

function roundCoins(n: number): number {
  return Math.round(n * 100) / 100;
}

function makeTxId(): string {
  return `tx_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
}

class LocalWalletService implements IWalletService {
  public getBalance(): number {
    return useWalletStore.getState().balance;
  }

  public getDiamonds(): number {
    return useWalletStore.getState().diamonds;
  }

  public debitBet(req: DebitBetRequest): WalletOperationResult {
    const amount = roundCoins(req.amount);
    const store = useWalletStore.getState();

    if (!Number.isFinite(amount) || amount <= 0) {
      return {
        ok: false,
        reason: 'INVALID_AMOUNT',
        balanceAfter: store.balance,
        diamondsAfter: store.diamonds,
      };
    }
    if (store.balance < amount) {
      return {
        ok: false,
        reason: 'INSUFFICIENT_FUNDS',
        balanceAfter: store.balance,
        diamondsAfter: store.diamonds,
      };
    }

    const txId = makeTxId();
    const balanceAfter = roundCoins(store.balance - amount);

    const betTx: WalletTransaction = {
      id: txId,
      timestamp: Date.now(),
      type: req.isBonusBuy ? 'bonus_buy' : 'bet',
      amount: -amount,
      balanceAfter,
      gameId: req.gameId,
      gameTitle: req.gameTitle,
      label: req.label ?? (req.isBonusBuy ? 'Compra de Bónus' : 'Aposta'),
    };

    store._applyState((s) => ({
      balance: balanceAfter,
      totalSpins: s.totalSpins + 1,
      totalWagered: roundCoins(s.totalWagered + amount),
      history: [betTx, ...s.history].slice(0, MAX_HISTORY_ITEMS),
    }));

    return {
      ok: true,
      txId,
      balanceAfter,
      diamondsAfter: store.diamonds,
    };
  }

  public creditWin(req: CreditWinRequest): WalletOperationResult {
    const amount = roundCoins(req.amount);
    const store = useWalletStore.getState();

    if (!Number.isFinite(amount) || amount <= 0) {
      return {
        ok: true,
        balanceAfter: store.balance,
        diamondsAfter: store.diamonds,
      };
    }

    const txId = makeTxId();
    const balanceAfter = roundCoins(store.balance + amount);
    const multiplier = req.betAmount > 0 ? roundCoins(amount / req.betAmount) : undefined;

    const winTx: WalletTransaction = {
      id: txId,
      timestamp: Date.now(),
      type: 'win',
      amount,
      balanceAfter,
      gameId: req.gameId,
      gameTitle: req.gameTitle,
      label: req.label ?? 'Prémio de Rodada',
      multiplier,
    };

    store._applyState((s) => ({
      balance: balanceAfter,
      totalWon: roundCoins(s.totalWon + amount),
      biggestWin: Math.max(s.biggestWin, amount),
      biggestMultiplier: Math.max(s.biggestMultiplier, multiplier ?? 0),
      history: [winTx, ...s.history].slice(0, MAX_HISTORY_ITEMS),
    }));

    return {
      ok: true,
      txId,
      balanceAfter,
      diamondsAfter: store.diamonds,
    };
  }

  public creditReward(req: CreditRewardRequest): WalletOperationResult {
    const coins = roundCoins(Math.max(0, req.coins ?? 0));
    const diamonds = Math.max(0, Math.round(req.diamonds ?? 0));
    const store = useWalletStore.getState();

    if (coins === 0 && diamonds === 0) {
      return {
        ok: true,
        balanceAfter: store.balance,
        diamondsAfter: store.diamonds,
      };
    }

    const txId = makeTxId();
    const balanceAfter = roundCoins(store.balance + coins);
    const diamondsAfter = store.diamonds + diamonds;

    const tx: WalletTransaction = {
      id: txId,
      timestamp: Date.now(),
      type: req.type ?? 'reward',
      amount: coins,
      diamonds: diamonds > 0 ? diamonds : undefined,
      balanceAfter,
      gameId: req.gameId ?? 'casino-core',
      gameTitle: req.gameTitle ?? 'Royal Sweets',
      label: req.label,
    };

    store._applyState((s) => ({
      balance: balanceAfter,
      diamonds: diamondsAfter,
      history: [tx, ...s.history].slice(0, MAX_HISTORY_ITEMS),
    }));

    return {
      ok: true,
      txId,
      balanceAfter,
      diamondsAfter,
      coinsAwarded: coins,
    };
  }

  public spendDiamonds(req: SpendDiamondsRequest): WalletOperationResult {
    const cost = Math.round(req.amount);
    const store = useWalletStore.getState();

    if (!Number.isFinite(cost) || cost <= 0) {
      return {
        ok: false,
        reason: 'INVALID_AMOUNT',
        balanceAfter: store.balance,
        diamondsAfter: store.diamonds,
      };
    }
    if (store.diamonds < cost) {
      return {
        ok: false,
        reason: 'INSUFFICIENT_DIAMONDS',
        balanceAfter: store.balance,
        diamondsAfter: store.diamonds,
      };
    }

    const txId = makeTxId();
    const diamondsAfter = store.diamonds - cost;

    const tx: WalletTransaction = {
      id: txId,
      timestamp: Date.now(),
      type: 'diamond_spend',
      amount: 0,
      diamonds: -cost,
      balanceAfter: store.balance,
      gameId: 'casino-core',
      gameTitle: 'Loja & Bónus',
      label: req.label,
    };

    store._applyState((s) => ({
      diamonds: diamondsAfter,
      history: [tx, ...s.history].slice(0, MAX_HISTORY_ITEMS),
    }));

    return {
      ok: true,
      txId,
      balanceAfter: store.balance,
      diamondsAfter,
    };
  }

  public getRefillStatus(now = Date.now()): RefillAvailability {
    const { balance, lastRefillAt } = useWalletStore.getState();
    const isEmergency = balance < EMERGENCY_REFILL_THRESHOLD;

    if (isEmergency) {
      return {
        canRefill: true,
        isEmergency: true,
        cooldownRemainingMs: 0,
        baseAmount: EMERGENCY_REFILL_AMOUNT,
      };
    }
    if (lastRefillAt === null) {
      return {
        canRefill: true,
        isEmergency: false,
        cooldownRemainingMs: 0,
        baseAmount: REFILL_BASE_AMOUNT,
      };
    }

    const elapsed = now - lastRefillAt;
    const remaining = Math.max(0, REFILL_COOLDOWN_MS - elapsed);
    return {
      canRefill: remaining === 0,
      isEmergency: false,
      cooldownRemainingMs: remaining,
      baseAmount: REFILL_BASE_AMOUNT,
    };
  }

  public freeRefill(opts?: {
    now?: number;
    vipMultiplier?: number;
    coinBoosterMultiplier?: number;
  }): WalletOperationResult {
    const now = opts?.now ?? Date.now();
    const store = useWalletStore.getState();
    const status = this.getRefillStatus(now);

    if (!status.canRefill) {
      return {
        ok: false,
        reason: 'REFILL_COOLDOWN',
        balanceAfter: store.balance,
        diamondsAfter: store.diamonds,
        cooldownRemainingMs: status.cooldownRemainingMs,
      };
    }

    const mult = (opts?.vipMultiplier ?? 1) * (opts?.coinBoosterMultiplier ?? 1);
    const awarded = roundCoins(status.baseAmount * mult);
    const txId = makeTxId();
    const balanceAfter = roundCoins(store.balance + awarded);

    const refillTx: WalletTransaction = {
      id: txId,
      timestamp: now,
      type: 'free_refill',
      amount: awarded,
      balanceAfter,
      gameId: 'casino-core',
      gameTitle: 'Bónus de Recarga',
      label: status.isEmergency
        ? 'Resgate de Emergência (Saldo Baixo)'
        : 'Bónus de Recarga 2h',
    };

    store._applyState((s) => ({
      balance: balanceAfter,
      // Emergency refills don't reset the 2h timer if already waiting; normal refills start 2h timer
      lastRefillAt: status.isEmergency ? s.lastRefillAt : now,
      history: [refillTx, ...s.history].slice(0, MAX_HISTORY_ITEMS),
    }));

    return {
      ok: true,
      txId,
      balanceAfter,
      diamondsAfter: store.diamonds,
      coinsAwarded: awarded,
    };
  }
}

export const walletService: IWalletService = new LocalWalletService();
