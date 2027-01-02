import { useEffect, useLayoutEffect, useMemo } from 'react';
import { create } from 'zustand';
import { fullBetLadder, maxBaseBet, validateBet, type BetInputError } from './betLadder';
import { useWalletStore } from './wallet/walletStore';
import { useProgressionStore } from './progression/progressionStore';
import { maxBetForLevel } from './progression/progressionConfig';
import { compare, multiply, type Money } from './money';

const useCustomBetStore = create<{ bets: Record<string, Money>; set: (id: string, v: Money) => void }>()(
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

// Keep indices stable during a paid spin. MAX inserts a non-ladder amount just like a typed bet.
function withCustom(base: number[], custom: Money | null): Money[] {
  if (custom === null || base.some(n => compare(n, custom) === 0)) return base;
  return [...base, custom].sort(compare);
}

export function useBetLadder(
  game: BetLadderGame,
  options: {
    round: { selectStake: (value: Money) => void };
    betIndex: number;
    setBetIndex: (index: number) => void;
    idle: boolean;
    stakeMultiplier?: number;
    minBet?: number;
  },
) {
  const { betIndex, setBetIndex, idle, round } = options;
  const mult = options.stakeMultiplier ?? 1;
  const minBet = game.minBet;
  const level = useProgressionStore(s => s.level);
  const cap = maxBetForLevel(level);
  const balance = useWalletStore((s) => s.balance);
  const customBet = useCustomBetStore((s) => Number(s.bets[game.id]) <= cap ? s.bets[game.id] : null);
  const setCustom = useCustomBetStore((s) => s.set);
  const base = useMemo(() => fullBetLadder(level), [level]);
  const exact = useMemo(() => withCustom(base, customBet), [base, customBet]);
  const steps = useMemo(() => exact.map(Number), [exact]);
  const selected = exact[Math.min(betIndex, exact.length - 1)];
  const limitIndex = (factor = mult) => {
    const limit = maxBaseBet(level, balance, factor);
    return Math.max(0, exact.findLastIndex(n => compare(n, limit) <= 0));
  };
  const maxIndex = limitIndex();

  useLayoutEffect(() => { round.selectStake(selected); }, [round, selected]);
  useEffect(() => {
    if (idle && betIndex > maxIndex) setBetIndex(maxIndex);
  }, [idle, betIndex, maxIndex, setBetIndex]);

  const applyCustomBet = (value: Money | null, factor = mult): BetInputError | null => {
    const check = validateBet(value, { balance, level, stakeMultiplier: factor });
    if (!check.ok) return check.error;
    setCustom(game.id, check.value);
    setBetIndex(withCustom(base, check.value).findIndex(n => compare(n, check.value) === 0));
    return null;
  };
  return {
    steps, exact, selected, maxIndex, limitIndex, cap, balance, applyCustomBet,
    cost: (factor = mult) => multiply(selected, factor),
    covers: (factor = mult) => compare(selected, maxBaseBet(level, balance, factor)) <= 0,
    canMax: (factor = mult) => compare(maxBaseBet(level, balance, factor), minBet) >= 0,
    atMax: (factor = mult) => compare(maxBaseBet(level, balance, factor), selected) === 0,
    selectMax: (factor = mult) => applyCustomBet(maxBaseBet(level, balance, factor), factor),
  };
}
