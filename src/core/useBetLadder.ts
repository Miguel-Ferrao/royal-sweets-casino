import { useEffect, useMemo } from 'react';
import { create } from 'zustand';
import { fullBetLadder, highestAffordableIndex, safeMaxBet, validateBet, type BetInputError } from './betLadder';
import { useWalletStore } from './wallet/walletStore';
import { roundCoinAmount } from './roundCoins.ts';

/** Manual bet typed per game (session only). */
const useCustomBetStore = create<{ bets: Record<string, number>; set: (id: string, v: number) => void }>()(
  (set) => ({
    bets: {},
    set: (id, v) => set((s) => ({ bets: { ...s.bets, [id]: v } })),
  }),
);

export interface BetLadderGame {
  id: string;
  betSteps: readonly number[];
  minBet: number;
  maxWinMultiplier: number;
}

/**
 * Dynamic bet ladder for a game view. `steps` is stable (classic + dynamic up to the technical
 * cap + manual bet); `maxIndex` is the highest step the balance covers. When idle and the balance
 * no longer covers the selected bet, the bet drops to the highest affordable step.
 */
export function useBetLadder(
  game: BetLadderGame,
  options: {
    betIndex: number;
    setBetIndex: (index: number) => void;
    idle: boolean;
    stakeMultiplier?: number;
    minBet?: number;
  },
) {
  const { betIndex, setBetIndex, idle } = options;
  const mult = options.stakeMultiplier && options.stakeMultiplier > 0 ? options.stakeMultiplier : 1;
  const minBet = options.minBet ?? game.minBet;
  const balance = useWalletStore((s) => s.balance);
  const customBet = useCustomBetStore((s) => s.bets[game.id] ?? null);
  const setCustom = useCustomBetStore((s) => s.set);

  const steps = useMemo(
    () => fullBetLadder(game.betSteps, game.maxWinMultiplier, minBet, customBet),
    [game.betSteps, game.maxWinMultiplier, minBet, customBet],
  );
  const maxIndex = highestAffordableIndex(steps, balance, mult);
  const cap = safeMaxBet(game.maxWinMultiplier);

  useEffect(() => {
    if (!idle) return;
    const current = steps[Math.min(betIndex, steps.length - 1)] ?? 0;
    if (betIndex > maxIndex && roundCoinAmount(current * mult) > balance) setBetIndex(maxIndex);
  }, [idle, betIndex, maxIndex, steps, mult, balance, setBetIndex]);

  /** Validates a typed bet and selects it. Returns the error, or null on success. */
  const applyCustomBet = (value: number | null): BetInputError | null => {
    const check = validateBet(value, { balance, maxWinMultiplier: game.maxWinMultiplier, minBet, stakeMultiplier: mult });
    if (!check.ok) return check.error;
    setCustom(game.id, check.value);
    const next = fullBetLadder(game.betSteps, game.maxWinMultiplier, minBet, check.value);
    setBetIndex(next.indexOf(check.value));
    return null;
  };

  return { steps, maxIndex, cap, balance, applyCustomBet };
}
