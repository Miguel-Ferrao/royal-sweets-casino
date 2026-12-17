import type { WalletTransaction } from '../types/game';
import {
  EMERGENCY_REFILL_THRESHOLD,
  MAX_HISTORY_ITEMS,
  REFILL_AMOUNT,
  REFILL_COOLDOWN_MS,
  levelUpBonusForLevel,
  useWalletStore,
  xpRequiredForLevel,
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

export interface WalletOperationResult {
  ok: boolean;
  reason?: 'INVALID_AMOUNT' | 'INSUFFICIENT_FUNDS' | 'REFILL_COOLDOWN';
  txId?: string;
  balanceAfter: number;
  leveledUp?: { level: number; bonus: number } | null;
  cooldownRemainingMs?: number;
}

export interface RefillAvailability {
  canRefill: boolean;
  isEmergency: boolean;
  cooldownRemainingMs: number;
  amount: number;
}

/**
 * Abstract wallet service contract.
 * Replace LocalWalletService with ApiWalletService when migrating to a backend.
 */
export interface IWalletService {
  getBalance(): number;
  debitBet(req: DebitBetRequest): WalletOperationResult;
  creditWin(req: CreditWinRequest): WalletOperationResult;
  getRefillStatus(now?: number): RefillAvailability;
  freeRefill(now?: number): WalletOperationResult;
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

  public debitBet(req: DebitBetRequest): WalletOperationResult {
    const amount = roundCoins(req.amount);
    const store = useWalletStore.getState();

    if (!Number.isFinite(amount) || amount <= 0) {
      return { ok: false, reason: 'INVALID_AMOUNT', balanceAfter: store.balance };
    }
    if (store.balance < amount) {
      return { ok: false, reason: 'INSUFFICIENT_FUNDS', balanceAfter: store.balance };
    }

    const txId = makeTxId();
    const now = Date.now();
    let balanceAfter = roundCoins(store.balance - amount);

    // XP progression based on wager size
    const xpGain = Math.max(8, Math.round(amount * (req.isBonusBuy ? 0.35 : 1.2)));
    let nextXp = store.xp + xpGain;
    let nextLevel = store.level;
    let levelBonusTotal = 0;

    while (nextXp >= xpRequiredForLevel(nextLevel)) {
      nextXp -= xpRequiredForLevel(nextLevel);
      nextLevel += 1;
      levelBonusTotal += levelUpBonusForLevel(nextLevel);
    }

    const betTx: WalletTransaction = {
      id: txId,
      timestamp: now,
      type: req.isBonusBuy ? 'bonus_buy' : 'bet',
      amount: -amount,
      balanceAfter,
      gameId: req.gameId,
      gameTitle: req.gameTitle,
      label: req.label ?? (req.isBonusBuy ? 'Compra de Bónus' : 'Aposta'),
    };

    const newEntries: WalletTransaction[] = [betTx];
    let leveledUp: { level: number; bonus: number } | null = null;

    if (levelBonusTotal > 0) {
      balanceAfter = roundCoins(balanceAfter + levelBonusTotal);
      leveledUp = { level: nextLevel, bonus: levelBonusTotal };
      newEntries.unshift({
        id: makeTxId(),
        timestamp: now + 1,
        type: 'level_up',
        amount: levelBonusTotal,
        balanceAfter,
        gameId: 'casino-core',
        gameTitle: 'Clube VIP',
        label: `Subida para Nível ${nextLevel}`,
      });
    }

    store._applyState((s) => ({
      balance: balanceAfter,
      xp: nextXp,
      level: nextLevel,
      totalSpins: s.totalSpins + 1,
      totalWagered: roundCoins(s.totalWagered + amount),
      history: [...newEntries, ...s.history].slice(0, MAX_HISTORY_ITEMS),
      levelUpNotice: leveledUp
        ? { level: leveledUp.level, bonus: leveledUp.bonus, timestamp: now }
        : s.levelUpNotice,
    }));

    return { ok: true, txId, balanceAfter, leveledUp };
  }

  public creditWin(req: CreditWinRequest): WalletOperationResult {
    const amount = roundCoins(req.amount);
    const store = useWalletStore.getState();

    if (!Number.isFinite(amount) || amount <= 0) {
      return { ok: true, balanceAfter: store.balance };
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

    return { ok: true, txId, balanceAfter };
  }

  public getRefillStatus(now = Date.now()): RefillAvailability {
    const { balance, lastRefillAt } = useWalletStore.getState();
    const isEmergency = balance < EMERGENCY_REFILL_THRESHOLD;
    if (isEmergency) {
      return {
        canRefill: true,
        isEmergency: true,
        cooldownRemainingMs: 0,
        amount: REFILL_AMOUNT,
      };
    }
    if (lastRefillAt === null) {
      return {
        canRefill: true,
        isEmergency: false,
        cooldownRemainingMs: 0,
        amount: REFILL_AMOUNT,
      };
    }
    const elapsed = now - lastRefillAt;
    const remaining = Math.max(0, REFILL_COOLDOWN_MS - elapsed);
    return {
      canRefill: remaining === 0,
      isEmergency: false,
      cooldownRemainingMs: remaining,
      amount: REFILL_AMOUNT,
    };
  }

  public freeRefill(now = Date.now()): WalletOperationResult {
    const store = useWalletStore.getState();
    const status = this.getRefillStatus(now);

    if (!status.canRefill) {
      return {
        ok: false,
        reason: 'REFILL_COOLDOWN',
        balanceAfter: store.balance,
        cooldownRemainingMs: status.cooldownRemainingMs,
      };
    }

    const txId = makeTxId();
    const balanceAfter = roundCoins(store.balance + status.amount);

    const refillTx: WalletTransaction = {
      id: txId,
      timestamp: now,
      type: 'free_refill',
      amount: status.amount,
      balanceAfter,
      gameId: 'casino-core',
      gameTitle: 'Carteira Social',
      label: status.isEmergency ? 'Recarga de Emergência Gratuita' : 'Recarga Social Gratuita',
    };

    store._applyState((s) => ({
      balance: balanceAfter,
      lastRefillAt: now,
      history: [refillTx, ...s.history].slice(0, MAX_HISTORY_ITEMS),
    }));

    return { ok: true, txId, balanceAfter };
  }
}

export const walletService: IWalletService = new LocalWalletService();
