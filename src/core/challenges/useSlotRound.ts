import { affordable, enginePrize, multiply, type Money } from '../money';
import type { Match } from '../battles/actions';
import { createContext, useContext, useEffect, useState } from 'react';
import { casinoEvents, type CasinoEventMap } from '../progression/casinoEvents';
import { useProgressionStore as store } from '../progression/progressionStore';
import { walletService, type CreditWinRequest, type DebitBetRequest } from '../wallet/walletService';
import { useWalletStore } from '../wallet/walletStore';
import { completeRound } from './actions';
import { formats, observe, type Mechanics, type Outcome, type Pending } from './model';
import { roundCoinAmount } from '../roundCoins.ts';

export type BattleRoute = Match & { progress: (amount: number) => void; finish: () => void };
export const BattleContext = createContext<BattleRoute | undefined>(undefined);
export const TournamentId = createContext<string | undefined>(undefined);

// Capture the account route for the lifetime of the mounted slot. Even a late
// animation callback from an unmounted tournament must never reach the wallet.
export function createRound(slotId: string, id?: string, battle?: BattleRoute) {
  if (battle && (battle.battle.slot !== slotId || id)) throw new Error('Batalha incompatível');
  let selected: Money | undefined;
  let paidStake: Money | undefined;
  let debit: Money | undefined;
  let index = 0;
  let finished = false;
  const session = () => {
    const s = store.getState().tournamentState.tournamentSession;
    return s && s.id === id && s.slotId === slotId ? s : null;
  };
  const initial = session();
  let pending: Pending | undefined = battle
    ? { base: battle.playback.base, choice: battle.playback.choice }
    : initial?.pending;
  let recovering = !!pending;
  let replay = pending?.free;
  let events: Mechanics = {};
  let win = 0;
  let triggeredBonus = false;

  function save(patch: Partial<Pending>) {
    const s = session();
    if (!s || !pending) return;
    pending = { ...pending, ...patch };
    store.setState({
      tournamentState: {
        ...store.getState().tournamentState,
        tournamentSession: { ...s, pending },
      },
    });
  }

  return {
    selectStake(value: Money) { selected = value; },
    fixedBet: battle?.battle.bet ?? (initial ? formats[initial.mode].bet : undefined),
    battleOption: battle?.battle.option,
    report: (amount: number) => battle?.progress(amount),
    preview: (amount: number) => battle?.progress(win + amount),
    get hasBoard() { return !battle || index < battle.playback.free.length; },
    get recovery() {
      return recovering ? pending : undefined;
    },
    debitBet(req: DebitBetRequest & { amount: number; factor?: number }) {
      if (battle) return { ok: recovering && !finished && !req.isBonusBuy && req.amount === battle.battle.bet };
      if (!id) {
        debit = undefined;
        paidStake = req.baseBet ?? selected;
        if (paidStake === undefined) return walletService.debitBet(req);
        const factor = req.factor ?? 1;
        const balance = useWalletStore.getState().balance;
        if (!affordable(balance, paidStake, factor)) return { ok: false, balanceAfter: balance, reason: 'INSUFFICIENT_FUNDS' };
        debit = multiply(paidStake, factor);
        return walletService.debitBet({ ...req, baseBet: paidStake, factor, amount: debit });
      }
      const s = session();
      return {
        ok:
          !!s &&
          !req.isBonusBuy &&
          req.amount === formats[s.mode].bet &&
          s.remaining > 0 &&
          s.bank >= req.amount,
      };
    },
    creditWin(req: CreditWinRequest & { amount: number; betAmount: number }) {
      win = roundCoinAmount((win + req.amount));
      // Anubis and RIP City resolve ahead of animation. Their stages report visible gains.
      if (battle) {
        if (slotId !== 'hand-of-anubis' && slotId !== 'rip-city' && slotId !== 'ferrao-forge') battle.progress(win);
      } else if (!id) {
        const betAmount = paidStake ?? selected ?? req.betAmount;
        walletService.creditWin({ ...req, betAmount, amount: enginePrize(betAmount, req.amount) });
      }
    },
    emit<K extends keyof CasinoEventMap>(event: K, payload: CasinoEventMap[K]) {
      if (event === 'BONUS_TRIGGERED') triggeredBonus = true;
      if (!id && !battle) {
        if (event === 'SPIN_PLACED' && debit !== undefined) {
          casinoEvents.emit(event, { ...payload, wager: debit });
          debit = undefined;
        } else casinoEvents.emit(event, payload);
      }
    },
    base<T extends Outcome>(resolve: () => T): T {
      if (battle && !recovering) throw new Error('A batalha já começou');
      recovering = false;
      triggeredBonus = false;
      win = 0;
      events = {};
      const result = (pending?.base as T | undefined) ?? resolve();
      if (id && !pending) {
        pending = { base: result };
        save({});
      }
      observe(events, result);
      if ('scatterSummary' in result) triggeredBonus = result.scatterSummary.triggeredFreeSpins;
      if (pending?.wheelWon) events.gambleWheelWon = 1;
      return result;
    },
    restore<T extends object>(initial: T): T {
      return replay ? { ...initial, ...replay.before } : initial;
    },
    free<T extends Outcome>(before: object, resolve: () => T): T {
      if (battle) {
        const board = battle.playback.free[index++];
        if (!board) throw new Error('Fim da sessão de batalha');
        return board as T;
      }
      const result = (replay?.result as T | undefined) ?? resolve();
      if (replay) {
        win = replay.win;
        events = { ...replay.events };
        replay = undefined;
      }
      if (id) save({ free: { before, result, events: { ...events }, win } });
      observe(events, result);
      return result;
    },
    async choice(pick: () => Promise<NonNullable<Pending['choice']>>) {
      const choice = pending?.choice ?? (await pick());
      save({ choice });
      return choice;
    },
    wheelStep(won: boolean, next: number) {
      if (won) events.gambleWheelWon = 1;
      save({ wheelWon: !!events.gambleWheelWon, wheel: won ? next : 0, collected: !won });
    },
    async wheel(initial: number, open: (start: number) => Promise<number>) {
      if (battle) return initial;
      if (pending?.collected) return pending.wheel ?? 0;
      const wheel = await open(pending?.wheel ?? initial);
      save({ wheel, collected: true });
      return wheel;
    },
    finish(bet: number) {
      if (battle) {
        if (!finished && !recovering) {
          finished = true;
          battle.finish();
        }
        return;
      }
      paidStake = undefined;
      completeRound(
        { slotId, bet, win, multiplier: win / bet, triggeredBonus, isTournament: !!id, events },
        id
      );
      pending = undefined;
    },
  };
}

export function useSlotRound(slotId: string) {
  const id = useContext(TournamentId);
  const battle = useContext(BattleContext);
  const [round] = useState(() => createRound(slotId, id, battle));
  const wallet = useWalletStore((s) => s.balance);
  const bank = store((s) => s.tournamentState.tournamentSession?.bank);
  return { round, balance: id ? (bank ?? 0) : Number(wallet), tournament: !!id || !!battle };
}

// Let the stage finish mounting before replaying the persisted spin.
export function useResumeRound(
  ready: boolean,
  round: ReturnType<typeof createRound>,
  execute: () => Promise<void>
) {
  useEffect(() => {
    if (!ready || !round.recovery) return;
    const timer = window.setTimeout(() => {
      if (round.recovery) void execute();
    }, 0);
    return () => clearTimeout(timer);
  }, [ready, round, execute]);
}
