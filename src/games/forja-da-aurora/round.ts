import { completeRound } from '../../core/challenges/actions';
import { casinoEvents } from '../../core/progression/casinoEvents';
import { useProgressionStore } from '../../core/progression/progressionStore';
import { SeededPRNG } from '../../core/rng/prng';
import { walletService } from '../../core/wallet/walletService';
import { bonus, COST, odds, spin } from './engine';

const gameId = 'forja-da-aurora';
const game = { gameId, gameTitle: 'Forja da Aurora' };
export type Purchase = 'normal' | 'buy' | 'voucher';

// Only the choice of wheel risk delays settlement. Resolve the current award
// on pagehide as well, so leaving mid-animation never forfeits an unpaid prize.
export function begin(bet: number, purchase: Purchase, rng = new SeededPRNG()) {
  const buy = purchase !== 'normal';
  const voucher = purchase === 'voucher';
  const amount = voucher ? 0 : bet * (buy ? COST : 1);
  const store = useProgressionStore.getState();
  const boost = store.getActiveCoinMultiplier();
  const label = buy ? 'Compra de bónus' : 'Rodada';
  const entry = spin(rng, buy ? 'buy' : 'base', 1, undefined, boost);
  const ok = voucher
    ? store.consumeBonusVoucher()
    : walletService.debitBet({ ...game, amount, label, isBonusBuy: buy }).ok;
  if (!ok) return;
  casinoEvents.emit('SPIN_PLACED', { gameId, bet: amount, isBonusBuy: buy });
  const afterBet = walletService.getBalance();
  let spins = entry.award;
  let settled = false;
  let wheelWon = false;
  const free: Array<{ board: typeof entry; index: number; awarded: number }> = [];

  let total = entry.win;
  let announced = false;
  function settle() {
    if (settled) return free;
    settled = true;
    for (const item of bonus(rng, spins, entry.win, boost)) {
      free.push(item);
      total += item.board.win;
    }
    if (total)
      walletService.creditWin({
        ...game,
        amount: (total * bet) / 100,
        betAmount: bet,
        label: spins ? 'Rodada e bónus' : label,
      });
    return free;
  }

  // Delay progress notifications until the player has actually seen the outcome.
  function finish() {
    if (announced) return;
    announced = true;
    window.removeEventListener('pagehide', finish);
    settle();
    if (entry.award) casinoEvents.emit('BONUS_TRIGGERED', { gameId, awardedSpins: entry.award });
    let tumbles = 0,
      maxMegaways = 0;
    for (const board of [entry, ...free.map((item) => item.board)]) {
      const count = board.steps.filter((step) => step.win).length;
      tumbles = Math.max(tumbles, count);
      maxMegaways = Math.max(maxMegaways, board.ways);
      if (count) casinoEvents.emit('TUMBLE_COMBO', { gameId, count });
      if (board.win)
        casinoEvents.emit('WIN_AWARDED', {
          gameId,
          bet,
          win: (board.win * bet) / 100,
          multiplier: board.win / 100,
          mode: board === entry ? 'base' : 'free_spins',
        });
    }
    const win = (total * bet) / 100;
    if (entry.award)
      casinoEvents.emit('BONUS_SESSION_COMPLETED', {
        gameId,
        bet,
        totalWin: ((total - entry.win) * bet) / 100,
        multiplier: (total - entry.win) / 100,
      });
    completeRound({
      slotId: gameId,
      bet,
      win,
      multiplier: total / 100,
      triggeredBonus: !!entry.award,
      isTournament: false,
      events: { tumbles, maxMegaways, gambleWheelWon: Number(wheelWon) },
    });
  }
  window.addEventListener('pagehide', finish);
  if (!odds[spins]) settle();
  return {
    afterBet,
    entry,
    settle,
    finish,
    get spins() {
      return spins;
    },
    gamble() {
      if (settled || !odds[spins]) return;
      const roll = rng.next();
      const won = roll < odds[spins];
      wheelWon ||= won;
      spins = won ? spins + 4 : 0;
      if (!odds[spins]) settle();
      return { roll, won };
    },
  };
}
