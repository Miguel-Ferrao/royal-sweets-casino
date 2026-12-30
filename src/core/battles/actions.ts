import { grantXp, useProgressionStore } from '../progression/progressionStore';
import { spinXpFactor, xpFromSpinBet, xpRequiredForLevel } from '../progression/vipConfig';
import { fullBetLadder } from '../betLadder';
import { walletService } from '../wallet/walletService';
import { useWalletStore } from '../wallet/walletStore';
import { coins, games, purchases, runPurchase, type Playback, type Settings } from './engines';
import type { Battle, Score } from './model';

export type Match = { battle: Battle; playback: Playback };
/**
 * Battle stakes: the dynamic ladder without a level gate. Up to 4 seats can each hit the max win,
 * so the technical cap uses 4 × maxWinMultiplier to keep the summed payout exact to the cent.
 */
export function bets(slot: string, _level: number) {
  const g = games.find(g => g.id === slot);
  return g ? fullBetLadder(g.betSteps, g.maxWinMultiplier * 4, g.minBet) : [];
}
const nonce = () => Array.from(crypto.getRandomValues(new Uint32Array(4))).join('-');

export function startBattle(settings: Settings): Match | null {
  const { slot, bet, option, size } = settings;
  const { balance, battles } = useWalletStore.getState();
  const { level } = useProgressionStore.getState();
  if (battles.active || !bets(slot, level).includes(bet) || (size !== 2 && size !== 4)) return null;
  const buy = purchases[slot].find(p => p.id === option);
  if (!buy) return null;
  const cost = coins(buy.price * bet);
  if (cost > balance) return null;

  // Resolve before debit so a failed engine cannot orphan a charge. Persist only
  // the compact closed scores, never the heavy boards or a mutable stream of rewards.
  const id = nonce();
  const results = Array.from({ length: size }, (_, seat) => runPurchase(settings, nonce() + '/' + seat));
  const scores: Score[] = results.map(({ total, detail }, seat) => ({ seat, total, detail }));
  for (let i = scores.length - 1; i > 0; i--) {
    const j = Math.floor(crypto.getRandomValues(new Uint32Array(1))[0] / 2 ** 32 * (i + 1));
    [scores[i], scores[j]] = [scores[j], scores[i]];
  }
  const xp = Math.min(xpRequiredForLevel(level), Math.round(xpFromSpinBet(cost, { isBonusBuy: true }) * spinXpFactor(level)));
  const battle = { id, time: Date.now(), slot, option, bet, size, cost, scores, xp };
  if (!walletService.recordBattle(battle, 'open')) return null;
  return { battle, playback: results[0].playback };
}

let settling = false;
export function settleBattle(id: string): Battle | null {
  const { active } = useWalletStore.getState().battles;
  if (settling || !active || active.id !== id) return null;
  const game = games.find(g => g.id === active.slot);
  if (!game || active.scores.some(s => s.total > game.maxWinMultiplier * active.bet)) return null;
  settling = true;
  try {
    // The active record remains the recovery journal until both XP and any level
    // reward have their own durable receipts. Payout and removal are one wallet write.
    grantXp(active.xp, 0, active.time, id);
    return walletService.recordBattle(active, 'close') ? active : null;
  } finally {
    settling = false;
  }
}
