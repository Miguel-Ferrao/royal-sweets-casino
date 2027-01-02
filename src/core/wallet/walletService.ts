import { validateBet } from '../betLadder';
import { useProgressionStore } from '../progression/progressionStore';
import { add, subtract, historyMultiplier, larger, stored, multiply, compare, MAX_STAKE, type Money } from '../money';
import { refillReward } from '../progression/progressionConfig';
import { trimHistory } from './history';
import type { Round } from '../../games/ferrao-minas/engine';
import { rank, type Battle } from '../battles/model';
import { casinoEvents } from '../progression/casinoEvents';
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
  hilo?: WalletTransaction['hilo'];
  minas?: Round;
  amount: Money;
  gameId: string;
  gameTitle: string;
  label?: string;
  isBonusBuy?: boolean;
  baseBet?: Money;
  factor?: number;
}

export interface CreditWinRequest {
  hilo?: WalletTransaction;
  minas?: Round;
  amount: Money;
  betAmount: Money;
  gameId: string;
  gameTitle: string;
  label?: string;
}

export interface CreditRewardRequest {
  battleId?: string;
  coins?: Money;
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
    | 'INSUFFICIENT_VAULT_FUNDS'
    | 'INSUFFICIENT_DIAMONDS'
    | 'NO_RAKEBACK_AVAILABLE'
    | 'REFILL_COOLDOWN';
  txId?: string;
  balanceAfter: Money;
  diamondsAfter: number;
  vaultBalanceAfter?: Money;
  rakebackBalanceAfter?: Money;
  coinsAwarded?: Money;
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
  recordBattle(battle: Battle, phase: 'open' | 'close'): boolean;
  getBalance(): Money;
  getDiamonds(): number;
  getVaultBalance(): Money;
  getRakebackBalance(): Money;
  debitBet(req: DebitBetRequest): WalletOperationResult;
  creditWin(req: CreditWinRequest): WalletOperationResult;
  creditReward(req: CreditRewardRequest): WalletOperationResult;
  spendDiamonds(req: SpendDiamondsRequest): WalletOperationResult;
  depositToVault(amount: Money): WalletOperationResult;
  withdrawFromVault(amount: Money): WalletOperationResult;
  accrueRakeback(wagerAmount: Money, rakebackRate: number): number;
  claimRakeback(destination: 'balance' | 'vault'): WalletOperationResult;
  getRefillStatus(now?: number): RefillAvailability;
  freeRefill(opts?: {
    now?: number;
    level?: number;
    vipMultiplier?: number;
    coinBoosterMultiplier?: number;
  }): WalletOperationResult;
}

function makeTxId(): string {
  return `tx_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
}

class LocalWalletService implements IWalletService {
  public getBalance(): Money {
    return useWalletStore.getState().balance;
  }

  public getDiamonds(): number {
    return useWalletStore.getState().diamonds;
  }

  public getVaultBalance(): Money {
    return useWalletStore.getState().vaultBalance;
  }

  public getRakebackBalance(): Money {
    return useWalletStore.getState().rakebackBalance;
  }

  public debitBet(req: DebitBetRequest): WalletOperationResult {
    const amount = stored(req.amount);
    const store = useWalletStore.getState();

    const stakeLevel = useProgressionStore.getState().level;
    const baseBet = req.baseBet ?? req.amount;
    const factor = req.factor ?? 1;
    if (!Number.isFinite(factor) || factor < 1 || !validateBet(baseBet, { level: stakeLevel, balance: MAX_STAKE, stakeMultiplier: factor }).ok ||
        compare(multiply(baseBet, factor), amount) !== 0) {
      return {
        ok: false,
        reason: 'INVALID_AMOUNT',
        balanceAfter: store.balance,
        diamondsAfter: store.diamonds,
      };
    }
    if ((req.minas && store.minas) || (req.hilo && store.history.some(tx => tx.hilo))) {
      return { ok: false, reason: 'INVALID_AMOUNT', balanceAfter: store.balance, diamondsAfter: store.diamonds };
    }
    if (compare(store.balance, amount) < 0) {
      return {
        ok: false,
        reason: 'INSUFFICIENT_FUNDS',
        balanceAfter: store.balance,
        diamondsAfter: store.diamonds,
      };
    }

    const txId = makeTxId();
    const balanceAfter = subtract(store.balance, amount);

    const betTx: WalletTransaction = {
      ...(req.hilo && { hilo: req.hilo }),
      id: txId,
      timestamp: Date.now(),
      type: req.isBonusBuy ? 'bonus_buy' : 'bet',
      baseBet, factor, stakeLevel,
      amount: subtract(0, amount),
      balanceAfter,
      gameId: req.gameId,
      gameTitle: req.gameTitle,
      label: req.label ?? (req.isBonusBuy ? 'Compra de Bónus' : 'Aposta'),
    };

    store._applyState((s) => ({
      balance: balanceAfter,
      ...(req.minas && { minas: req.minas }),
      totalSpins: s.totalSpins + 1,
      totalWagered: add(s.totalWagered, amount),
      history: trimHistory([betTx, ...s.history], MAX_HISTORY_ITEMS),
    }));

    return {
      ok: true,
      txId,
      balanceAfter,
      diamondsAfter: store.diamonds,
    };
  }

  public creditWin(req: CreditWinRequest): WalletOperationResult {
    const amount = stored(req.amount);
    const store = useWalletStore.getState();

    if ((req.minas && store.minas !== req.minas) ||
        (req.hilo && (!req.hilo.hilo || !store.history.includes(req.hilo)))) {
      return { ok: false, reason: 'INVALID_AMOUNT', balanceAfter: store.balance, diamondsAfter: store.diamonds };
    }
    if (!amount) {
      return {
        ok: true,
        balanceAfter: store.balance,
        diamondsAfter: store.diamonds,
      };
    }

    const txId = makeTxId();
    const balanceAfter = add(store.balance, amount);
    const multiplier = historyMultiplier(amount, req.betAmount);

    const winTx: WalletTransaction = {
      id: txId,
      timestamp: Date.now(),
      type: 'win',
      betAmount: req.betAmount,
      amount,
      balanceAfter,
      gameId: req.gameId,
      gameTitle: req.gameTitle,
      label: req.label ?? 'Prémio de Rodada',
      multiplier,
    };

    store._applyState((s) => ({
      balance: balanceAfter,
      ...(req.minas && { minas: null }),
      totalWon: add(s.totalWon, amount),
      biggestWin: larger(s.biggestWin, amount),
      biggestMultiplier: Math.max(s.biggestMultiplier, multiplier ?? 0),
      history: trimHistory([winTx, ...s.history.map(tx => tx === req.hilo ? { ...tx, hilo: undefined } : tx)], MAX_HISTORY_ITEMS),
    }));

    return {
      ok: true,
      txId,
      balanceAfter,
      diamondsAfter: store.diamonds,
    };
  }

  public recordBattle(battle: Battle, phase: 'open' | 'close'): boolean {
    const state = useWalletStore.getState();
    const book = state.battles;
    const open = phase === 'open';
    const stakeLevel = useProgressionStore.getState().level;
    if (open && !validateBet(battle.bet, { level: stakeLevel, balance: state.balance }).ok) return false;
    if (open ? book.active || compare(battle.cost, state.balance) > 0 || compare(battle.cost, MAX_STAKE) > 0 : book.active !== battle) return false;
    if (book.recent.some(b => b.id === battle.id)) return false;
    const { player, pot } = rank(battle.scores);
    const amount = open ? subtract(0, battle.cost) : player.prize;
    const balance = add(state.balance, amount);
    const tx: WalletTransaction = {
      ...(open && { baseBet: battle.bet, factor: battle.factor, stakeLevel }),
      id: battle.id + '-' + phase, type: open ? 'bonus_buy' : 'reward',
      gameId: battle.slot, gameTitle: 'Batalhas vs CPU',
      label: (open ? 'Entrada' : 'Prémio') + (battle.size === 2 ? ' · Duelo' : ' · Torneio de 4'),
      amount, balanceAfter: balance, timestamp: Date.now(),
      multiplier: open ? undefined : historyMultiplier(amount, battle.bet),
    };
    state._applyState(s => ({
      balance,
      history: amount ? trimHistory([tx, ...s.history], MAX_HISTORY_ITEMS) : s.history,
      ...(open ? {
        totalSpins: s.totalSpins + 1,
        totalWagered: add(s.totalWagered, battle.cost),
        battles: { ...book, active: battle },
      } : {
        totalWon: add(s.totalWon, amount),
        biggestWin: larger(s.biggestWin, amount),
        biggestMultiplier: Math.max(s.biggestMultiplier, tx.multiplier ?? 0),
        battles: { ...book, active: null, played: book.played + 1,
          wins: book.wins + Number(player.place === 1),
          seconds: book.seconds + Number(battle.size === 4 && player.place === 2),
          bestPot: player.place === 1 ? larger(book.bestPot, pot) : book.bestPot,
          recent: [battle, ...book.recent].slice(0, 30) },
      }),
    }));
    return true;
  }

  public creditReward(req: CreditRewardRequest): WalletOperationResult {
    const coins = stored(req.coins);
    const diamonds = Math.max(0, Math.round(req.diamonds ?? 0));
    const store = useWalletStore.getState();

    if ((coins === 0 && diamonds === 0) || (req.battleId && store.battles.levelRewardId === req.battleId)) {
      return {
        ok: true,
        balanceAfter: store.balance,
        diamondsAfter: store.diamonds,
      };
    }

    const txId = makeTxId();
    const balanceAfter = add(store.balance, coins);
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
      ...(req.battleId ? { battles: { ...s.battles, levelRewardId: req.battleId } } : {}),
      history: trimHistory([tx, ...s.history], MAX_HISTORY_ITEMS),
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
      history: trimHistory([tx, ...s.history], MAX_HISTORY_ITEMS),
    }));

    return {
      ok: true,
      txId,
      balanceAfter: store.balance,
      diamondsAfter,
    };
  }

  public depositToVault(rawAmount: Money): WalletOperationResult {
    const amount = stored(rawAmount);
    const store = useWalletStore.getState();

    if (!amount) {
      return {
        ok: false,
        reason: 'INVALID_AMOUNT',
        balanceAfter: store.balance,
        diamondsAfter: store.diamonds,
        vaultBalanceAfter: store.vaultBalance,
      };
    }
    if (compare(store.balance, amount) < 0) {
      return {
        ok: false,
        reason: 'INSUFFICIENT_FUNDS',
        balanceAfter: store.balance,
        diamondsAfter: store.diamonds,
        vaultBalanceAfter: store.vaultBalance,
      };
    }

    const txId = makeTxId();
    const balanceAfter = subtract(store.balance, amount);
    const vaultBalanceAfter = add(store.vaultBalance, amount);

    const tx: WalletTransaction = {
      id: txId,
      timestamp: Date.now(),
      type: 'vault_deposit',
      amount: subtract(0, amount),
      balanceAfter,
      gameId: 'casino-core',
      gameTitle: 'Cofre VIP',
      label: 'Depósito no Cofre VIP',
    };

    store._applyState((s) => ({
      balance: balanceAfter,
      vaultBalance: vaultBalanceAfter,
      history: trimHistory([tx, ...s.history], MAX_HISTORY_ITEMS),
    }));

    casinoEvents.emit('FEATURE_MILESTONE', {
      kind: 'vault_balance',
      vaultBalance: Number(vaultBalanceAfter),
    });

    return {
      ok: true,
      txId,
      balanceAfter,
      diamondsAfter: store.diamonds,
      vaultBalanceAfter,
      coinsAwarded: amount,
    };
  }

  public withdrawFromVault(rawAmount: Money): WalletOperationResult {
    const amount = stored(rawAmount);
    const store = useWalletStore.getState();

    if (!amount) {
      return {
        ok: false,
        reason: 'INVALID_AMOUNT',
        balanceAfter: store.balance,
        diamondsAfter: store.diamonds,
        vaultBalanceAfter: store.vaultBalance,
      };
    }
    if (compare(store.vaultBalance, amount) < 0) {
      return {
        ok: false,
        reason: 'INSUFFICIENT_VAULT_FUNDS',
        balanceAfter: store.balance,
        diamondsAfter: store.diamonds,
        vaultBalanceAfter: store.vaultBalance,
      };
    }

    const txId = makeTxId();
    const balanceAfter = add(store.balance, amount);
    const vaultBalanceAfter = subtract(store.vaultBalance, amount);

    const tx: WalletTransaction = {
      id: txId,
      timestamp: Date.now(),
      type: 'vault_withdraw',
      amount,
      balanceAfter,
      gameId: 'casino-core',
      gameTitle: 'Cofre VIP',
      label: 'Levantamento do Cofre VIP',
    };

    store._applyState((s) => ({
      balance: balanceAfter,
      vaultBalance: vaultBalanceAfter,
      history: trimHistory([tx, ...s.history], MAX_HISTORY_ITEMS),
    }));

    return {
      ok: true,
      txId,
      balanceAfter,
      diamondsAfter: store.diamonds,
      vaultBalanceAfter,
      coinsAwarded: amount,
    };
  }

  public accrueRakeback(wagerAmount: Money, rakebackRate: number): number {
    if (!stored(wagerAmount)) return 0;
    if (!Number.isFinite(rakebackRate) || rakebackRate <= 0) return 0;
    const delta = multiply(wagerAmount, rakebackRate.toFixed(8));
    if (!delta) return 0;

    const store = useWalletStore.getState();
    store._applyState((s) => ({
      rakebackBalance: add(s.rakebackBalance, delta),
    }));
    return Number(delta);
  }

  public claimRakeback(destination: 'balance' | 'vault'): WalletOperationResult {
    const store = useWalletStore.getState();
    const available = store.rakebackBalance;

    if (!available) {
      return {
        ok: false,
        reason: 'NO_RAKEBACK_AVAILABLE',
        balanceAfter: store.balance,
        diamondsAfter: store.diamonds,
        vaultBalanceAfter: store.vaultBalance,
        rakebackBalanceAfter: 0,
      };
    }

    const txId = makeTxId();
    const toVault = destination === 'vault';
    const balanceAfter = toVault ? store.balance : add(store.balance, available);
    const vaultBalanceAfter = toVault
      ? add(store.vaultBalance, available)
      : store.vaultBalance;

    const tx: WalletTransaction = {
      id: txId,
      timestamp: Date.now(),
      type: 'rakeback_claim',
      amount: available,
      balanceAfter,
      gameId: 'casino-core',
      gameTitle: 'Rakeback VIP',
      label: toVault ? 'Rakeback VIP → Cofre' : 'Rakeback VIP → Saldo Ativo',
    };

    store._applyState((s) => ({
      balance: balanceAfter,
      vaultBalance: vaultBalanceAfter,
      rakebackBalance: 0,
      totalRakebackClaimed: add(s.totalRakebackClaimed, available),
      history: trimHistory([tx, ...s.history], MAX_HISTORY_ITEMS),
    }));

    if (toVault) {
      casinoEvents.emit('FEATURE_MILESTONE', {
        kind: 'vault_balance',
        vaultBalance: Number(vaultBalanceAfter),
      });
    }

    return {
      ok: true,
      txId,
      balanceAfter,
      diamondsAfter: store.diamonds,
      vaultBalanceAfter,
      rakebackBalanceAfter: 0,
      coinsAwarded: available,
    };
  }

  public getRefillStatus(now = Date.now()): RefillAvailability {
    const { balance, lastRefillAt, lastRescueAt, rescuesToday } = useWalletStore.getState();
    if (compare(balance, EMERGENCY_REFILL_THRESHOLD) < 0) {
      // A single UTC day boundary for all devices. The two-hour wait survives midnight.
      const today = Math.floor(now / 86_400_000);
      const capped = lastRescueAt !== null && Math.floor(lastRescueAt / 86_400_000) === today && rescuesToday >= 3;
      const readyAt = Math.max(lastRescueAt === null ? 0 : lastRescueAt + REFILL_COOLDOWN_MS,
        capped ? (today + 1) * 86_400_000 : 0);
      return {
        canRefill: now >= readyAt,
        isEmergency: true,
        cooldownRemainingMs: Math.max(0, readyAt - now),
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
    level?: number;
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

    const awarded = refillReward(status, opts?.level ?? 1,
      opts?.vipMultiplier ?? 1, opts?.coinBoosterMultiplier ?? 1);
    const txId = makeTxId();
    const balanceAfter = add(store.balance, awarded);

    const refillTx: WalletTransaction = {
      id: txId,
      timestamp: now,
      type: 'free_refill',
      rescue: status.isEmergency,
      amount: awarded,
      balanceAfter,
      gameId: 'casino-core',
      gameTitle: 'Bónus de Recarga',
      label: status.isEmergency
        ? 'Resgate de Banca'
        : 'Bónus de Recarga 2h',
    };

    store._applyState((s) => ({
      balance: balanceAfter,
      ...(status.isEmergency && {
        lastRescueAt: now,
        rescuesToday: s.lastRescueAt !== null && Math.floor(s.lastRescueAt / 86_400_000) === Math.floor(now / 86_400_000)
          ? s.rescuesToday + 1 : 1,
      }),
      lastRefillAt: status.isEmergency ? s.lastRefillAt : now,
      history: trimHistory([refillTx, ...s.history], MAX_HISTORY_ITEMS),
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
