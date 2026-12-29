import type { createRound } from '../../core/challenges/useSlotRound';
import type { Outcome } from '../../core/challenges/model';
import { useProgressionStore } from '../../core/progression/progressionStore';
import { playRound, random, SERIES_LENGTH, type Draw, type Round } from './engine';
import { eligible, MAX_PRIZE } from './risk';

export const meta = { gameId: 'sticky-diamonds', gameTitle: 'Sticky Diamonds' };
const cents = (n: number) => Math.round(n * 100);

export interface StickySession {
  result: Round;
  /** Prémios já em moedas, com o reforço ativo aplicado uma vez. */
  base: number;
  bonus: number;
  total: number;
  /** Verdadeiro quando o prémio base fica retido até Recolher ou terminar o Gamble. */
  gamble: boolean;
  /** Liquida o prémio base retido (em cêntimos). Só a primeira chamada conta. */
  settle: (cents: number) => void;
}

// O débito, o bónus e a XP ficam liquidados antes de qualquer animação.
// Só um ganho base elegível espera pela decisão do jogador.
export function prepareRound(
  route: ReturnType<typeof createRound>,
  bet: number,
  auto: boolean,
  draw: Draw = random,
): StickySession | null {
  if (route.fixedBet !== undefined) return null;
  if (!route.debitBet({ ...meta, amount: bet, isBonusBuy: false }).ok) return null;
  route.emit('SPIN_PLACED', { gameId: meta.gameId, bet, isBonusBuy: false });
  const boost = useProgressionStore.getState().getActiveCoinMultiplier();
  const result = route.base(() => playRound(draw) as unknown as Outcome) as unknown as Round;
  const paid = (multiplier: number) => Math.round(cents(multiplier * bet) * boost) / 100;
  const base = paid(result.base.multiplier);
  const bonus = paid(result.bonus);
  const total = Math.round((base + bonus) * 100) / 100;
  const gamble = eligible(result, bet, auto) && base <= MAX_PRIZE;

  function credit(win: number, mode: 'base' | 'free_spins', label: string) {
    if (!win) return;
    route.creditWin({ ...meta, amount: win, betAmount: bet, label });
    route.emit('WIN_AWARDED', { gameId: meta.gameId, win, multiplier: win / bet, bet, mode });
  }

  if (!gamble) credit(base, 'base', 'Jogada');
  if (result.series.length) {
    route.emit('BONUS_TRIGGERED', { gameId: meta.gameId, awardedSpins: SERIES_LENGTH });
    credit(bonus, 'free_spins', 'Rodadas grátis');
    route.emit('BONUS_SESSION_COMPLETED', { gameId: meta.gameId, bet, totalWin: bonus, multiplier: bonus / bet });
  }

  let settled = !gamble;
  if (settled) route.finish(bet);
  return {
    result, base, bonus, total, gamble,
    settle(value: number) {
      if (settled) return;
      settled = true;
      const win = Math.max(0, Math.round(value)) / 100;
      credit(win, 'base', win === base ? 'Jogada' : 'Jogada · Risco');
      route.finish(bet);
    },
  };
}
