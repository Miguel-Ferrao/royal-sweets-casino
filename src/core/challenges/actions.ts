import { grantXp, useProgressionStore as store } from '../progression/progressionStore';
import { maxBetForLevel, getVipTierForXp } from '../progression/vipConfig';
import { walletService } from '../wallet/walletService';
import {
  advance,
  currentHunts,
  dayUTC,
  featured,
  formats,
  initialBank,
  modes,
  tier,
  top,
  weekUTC,
  type CompleteRound,
  type Entry,
  type HuntSet,
  type Mode,
  type Period,
  type Session,
} from './model';
import { roundCoinAmount } from '../roundCoins.ts';

export function start(mode: Mode) {
  const state = store.getState().tournamentState;
  if (state.tournamentSession) return;
  const day = dayUTC();
  if (state.attempts[mode] === day) {
    if (
      mode !== 'high' ||
      !walletService.spendDiamonds({ amount: 20, label: 'Reentrada High Roller' }).ok
    )
      return;
  }
  const session: Session = {
    id: crypto.randomUUID?.() ?? crypto.getRandomValues(new Uint32Array(4)).join('-'),
    mode,
    day,
    slotId: featured(mode, day),
    remaining: formats[mode].spins,
    bank: initialBank(mode),
    best: 0,
    profit: 0,
  };
  store.setState({
    tournamentState: { tournamentSession: session, attempts: { ...state.attempts, [mode]: day } },
  });
  return session;
}

export function refreshHunts() {
  const hunts = store.getState().mechanicHunts;
  const day = dayUTC();
  if (hunts.daily.period !== day || hunts.weekly.period !== weekUTC(day)) {
    store.setState({ mechanicHunts: currentHunts(hunts, day) });
  }
}

const cents = (n: number) => roundCoinAmount(n);

// One commit for the entire round, including any bonus. No slot wallet or
// ordinary progression events are dispatched for a tournament.
export function completeRound(round: CompleteRound, sessionId?: string) {
  const { tournamentState, tournamentHistory, mechanicHunts } = store.getState();
  const next = currentHunts(mechanicHunts);
  const completed = advance(next, round);
  if (round.isTournament) {
    const s = tournamentState.tournamentSession;
    if (
      !s ||
      s.id !== sessionId ||
      !s.pending ||
      s.slotId !== round.slotId ||
      round.bet !== formats[s.mode].bet
    )
      return;
    const bank = cents(s.bank - round.bet + round.win);
    const updated = {
      ...s,
      pending: undefined,
      remaining: s.remaining - 1,
      bank,
      profit: cents(bank - initialBank(s.mode)),
      best: Math.max(s.best, round.multiplier),
    };
    const finished = updated.remaining === 0 || bank < round.bet;
    let history = tournamentHistory;
    if (finished) {
      const entries = [{ ...updated, ended: Date.now(), claimed: false }, ...history];
      const keep = new Set([...entries.slice(0, 30), ...modes.flatMap((m) => top(entries, m))]);
      history = entries.filter((e) => keep.has(e) || !e.claimed);
    }
    store.setState({
      tournamentState: { ...tournamentState, tournamentSession: finished ? null : updated },
      tournamentHistory: history,
      mechanicHunts: next,
    });
  } else {
    store.setState({ mechanicHunts: next });
  }
  if (completed.length)
    window.dispatchEvent(new CustomEvent('hunt-complete', { detail: completed.join(' · ') }));
}

function scale(value: number) {
  const { totalXp, level } = store.getState();
  return Math.round(value * getVipTierForXp(totalXp, level).rewardMultiplier);
}

export const huntPrize = (key: Period, bonus: boolean) => {
  const weekly = key === 'weekly';
  return bonus
    ? { xp: 0, diamonds: scale(weekly ? 30 : 10), voucher: weekly }
    : { xp: weekly ? 500 : 100, diamonds: scale(weekly ? 10 : 3), voucher: false };
};
export function prize(e: Entry, level: number) {
  const t = tier(e);
  return {
    xp: [100, 250, 500, 1000][t],
    diamonds: scale([2, 5, 10, 20][t]),
    coins: scale(maxBetForLevel(level) * [1, 2, 5, 10][t]),
    voucher: t === 3,
  };
}
function award(label: string, reward: ReturnType<typeof huntPrize> & { coins?: number }) {
  const { xp, diamonds, coins, voucher } = reward;
  walletService.creditReward({ diamonds, coins, label, gameTitle: 'Desafios' });
  if (voucher) store.setState((s) => ({ bonusVouchers: s.bonusVouchers + 1 }));
  if (xp) grantXp(xp);
  store.getState().evaluateAchievements();
}
export function claimEntry(id: string) {
  const { tournamentHistory, level } = store.getState();
  const entry = tournamentHistory.find((e) => e.id === id);
  if (!entry || entry.claimed) return;
  store.setState({
    tournamentHistory: tournamentHistory.map((e) => (e === entry ? { ...e, claimed: true } : e)),
  });
  award(formats[entry.mode].name, prize(entry, level));
}
export const allDone = (set: HuntSet) => set.items.every((h) => h.progress >= h.target);
export const ready = (set: HuntSet) =>
  (!set.claimed && allDone(set)) || set.items.some((h) => !h.claimed && h.progress >= h.target);
export function claimHunt(key: Period, period: number, index?: number) {
  const hunts = currentHunts(store.getState().mechanicHunts);
  const set = hunts[key];
  if (set.period !== period) return;
  if (index === undefined) {
    if (set.claimed || !allDone(set)) return;
    set.claimed = true;
  } else {
    const h = set.items[index];
    if (!h || h.claimed || h.progress < h.target) return;
    h.claimed = true;
  }
  store.setState({ mechanicHunts: hunts });
  award(
    index === undefined ? 'Bónus de Caçadas' : set.items[index].label,
    huntPrize(key, index === undefined)
  );
}
