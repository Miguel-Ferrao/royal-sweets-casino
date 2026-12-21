import { createContext, useContext, useEffect, useState } from 'react';
import { casinoEvents, type CasinoEventMap } from '../progression/casinoEvents';
import { useProgressionStore as store } from '../progression/progressionStore';
import { walletService, type CreditWinRequest, type DebitBetRequest } from '../wallet/walletService';
import { useWalletStore } from '../wallet/walletStore';
import { completeRound } from './actions';
import { formats, observe, type Mechanics, type Outcome, type Pending } from './model';

export const TournamentId = createContext<string | undefined>(undefined);

// Capture the account route for the lifetime of the mounted slot. Even a late
// animation callback from an unmounted tournament must never reach the wallet.
export function createRound(slotId: string, id?: string) {
  const session = () => {
    const s = store.getState().tournamentState.tournamentSession;
    return s && s.id === id && s.slotId === slotId ? s : null;
  };
  const initial = session();
  let pending = initial?.pending;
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
    fixedBet: initial ? formats[initial.mode].bet : undefined,
    get recovery() {
      return recovering ? pending : undefined;
    },
    debitBet(req: DebitBetRequest) {
      if (!id) return walletService.debitBet(req);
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
    creditWin(req: CreditWinRequest) {
      win = Math.round((win + req.amount) * 100) / 100;
      if (!id) walletService.creditWin(req);
    },
    emit<K extends keyof CasinoEventMap>(event: K, payload: CasinoEventMap[K]) {
      if (event === 'BONUS_TRIGGERED') triggeredBonus = true;
      if (!id) casinoEvents.emit(event, payload);
    },
    base<T extends Outcome>(resolve: () => T): T {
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
      if (pending?.collected) return pending.wheel ?? 0;
      const wheel = await open(pending?.wheel ?? initial);
      save({ wheel, collected: true });
      return wheel;
    },
    finish(bet: number) {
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
  const [round] = useState(() => createRound(slotId, id));
  const wallet = useWalletStore((s) => s.balance);
  const bank = store((s) => s.tournamentState.tournamentSession?.bank);
  return { round, balance: id ? (bank ?? 0) : wallet, tournament: !!id };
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
