import type { createRound } from '../../core/challenges/useSlotRound';
import type { Outcome } from '../../core/challenges/model';
import { multiply } from '../../core/money';
import { useProgressionStore } from '../../core/progression/progressionStore';
import { SeededPRNG } from '../../core/rng/prng';
import {
  MATH_CONFIG,
  resolveRound,
  roundCap,
  roundCoins,
  type BonusModeId,
  type WantedRound,
} from '../wanted-dead-or-a-wild/engine/spinResolver';

export type PlayOption = 'base' | BonusModeId;

export const GAME_ID = 'dust-and-lead';
export const GAME_META = { gameId: GAME_ID, gameTitle: 'Dust & Lead' } as const;

/** Exact stake multipliers sourced directly from mathConfig.ts (single source of truth). */
export const MODE_COST: Readonly<Record<PlayOption, number>> = {
  base: 1,
  train: MATH_CONFIG.buyCostMultiplier.train,
  duel: MATH_CONFIG.buyCostMultiplier.duel,
  dead: MATH_CONFIG.buyCostMultiplier.dead,
};

export interface BonusModeInfo {
  readonly id: BonusModeId;
  readonly title: string;
  readonly engineTitle: string;
  readonly costMultiplier: number;
  readonly rtp: number;
  readonly badge: string;
  readonly summary: string;
  readonly details: string;
  readonly initialSpinsLabel: string;
  readonly isSuper: boolean;
}

export const BONUS_MODES: Readonly<Record<BonusModeId, BonusModeInfo>> = {
  train: {
    id: 'train',
    title: 'Iron Rail Robbery',
    engineTitle: 'The Great Train Robbery',
    costMultiplier: MATH_CONFIG.buyCostMultiplier.train,
    rtp: MATH_CONFIG.targetRtp.train,
    badge: 'Wilds Sticky',
    summary: '10 Rodadas Grátis · Todos os Wilds ficam fixos na grelha',
    details: 'Cada Wild que aterra permanece preso até ao fim das 10 rodadas grátis (sem símbolos VS).',
    initialSpinsLabel: `${MATH_CONFIG.trainFreeSpins} Rodadas Grátis`,
    isSuper: false,
  },
  duel: {
    id: 'duel',
    title: 'High Noon Duel',
    engineTitle: 'Duel at Dawn',
    costMultiplier: MATH_CONFIG.buyCostMultiplier.duel,
    rtp: MATH_CONFIG.targetRtp.duel,
    badge: 'DuelReels™ VS',
    summary: '10 Rodadas Grátis · Frequência reforçada de DuelReels™ VS até 100×',
    details: 'Muito mais símbolos VS em cada rodada com expansões 1×5 e multiplicadores somados por linha.',
    initialSpinsLabel: `${MATH_CONFIG.duelFreeSpins} Rodadas Grátis`,
    isSuper: true,
  },
  dead: {
    id: 'dead',
    title: "Dead Man's Hand",
    engineTitle: "Dead Man's Hand",
    costMultiplier: MATH_CONFIG.buyCostMultiplier.dead,
    rtp: MATH_CONFIG.targetRtp.dead,
    badge: 'Recolha + Showdown',
    summary: 'Fase 1 Recolha (3 vidas) + Fase 2 Showdown (3 rodadas com Wilds e Multiplicador)',
    details: `Acumula até ${MATH_CONFIG.deadCollectMaxWilds} Wilds e multiplicador global até ${MATH_CONFIG.deadCollectMaxMultiplier}× em 3 respins renováveis, depois joga ${MATH_CONFIG.deadShowdownSpins} rodadas de Showdown.`,
    initialSpinsLabel: `${MATH_CONFIG.deadCollectInitialRespins} Vidas + ${MATH_CONFIG.deadShowdownSpins} Showdown`,
    isSuper: true,
  },
};

export const BONUS_MODE_LIST: readonly BonusModeInfo[] = [
  BONUS_MODES.train,
  BONUS_MODES.duel,
  BONUS_MODES.dead,
];

export const MODE_LABELS: Readonly<Record<PlayOption, string>> = {
  base: 'Rodada',
  train: BONUS_MODES.train.title,
  duel: BONUS_MODES.duel.title,
  dead: BONUS_MODES.dead.title,
};

export type SlotRoundHandle = ReturnType<typeof createRound>;

/**
 * Debits a base spin (1×) or Buy Bonus (80× / 200× / 400×) using BigInt-cent exact math.
 * Validates against current level's maxBaseBet and live wallet balance, and emits SPIN_PLACED
 * so progressionStore awards 1× XP for normal spins and 0.5× XP for Buy Bonus.
 */
export function placeBet(
  round: SlotRoundHandle,
  mode: PlayOption,
  bet: number,
): boolean {
  const isBuy = mode !== 'base';
  if (round.fixedBet !== undefined && (isBuy || bet !== round.fixedBet)) return false;

  const factor = MODE_COST[mode];
  const exactCost = multiply(bet, factor);
  const numericCost = Number(exactCost);

  const res = round.debitBet({
    ...GAME_META,
    amount: numericCost,
    baseBet: bet,
    factor,
    isBonusBuy: isBuy,
    label: isBuy ? `Compra · ${MODE_LABELS[mode]}` : MODE_LABELS.base,
  });

  if (res.ok) {
    round.emit('SPIN_PLACED', {
      gameId: GAME_ID,
      bet: numericCost,
      isBonusBuy: isBuy,
    });
  }
  return res.ok;
}

export interface PreparedDustRound {
  readonly full: WantedRound;
  /** Payouts in virtual euros with any active coin booster applied once. */
  readonly baseWin: number;
  readonly bonusWin: number;
  readonly totalPaid: number;
  readonly coinBoost: number;
  readonly maxWinReached: boolean;
}

/**
 * Resolves a complete Dust & Lead round through the untouched calibrated math engine
 * and settles wallet credits + progression events atomically on the same turn as the debit.
 */
export function prepareAndSettleRound(
  round: SlotRoundHandle,
  mode: PlayOption,
  bet: number,
  explicitSeed?: string,
): PreparedDustRound {
  const isTournament = round.fixedBet !== undefined;
  const coinBoost = isTournament ? 1 : useProgressionStore.getState().getActiveCoinMultiplier();
  const buy: BonusModeId | null = mode === 'base' ? null : mode;

  const full = round.base(() => {
    const seed = explicitSeed ?? new SeededPRNG().getSeed();
    return resolveRound({ baseBet: bet, seed, buy }) as unknown as Outcome;
  }) as unknown as WantedRound;

  const capCoins = roundCap(full.baseBet);
  const baseWin = roundCoins(full.baseSpin.totalWin * coinBoost);
  const bonusWin = roundCoins((full.bonus?.totalWin ?? 0) * coinBoost);
  const totalPaid = roundCoins(baseWin + bonusWin);
  const maxWinReached = full.cappedAtMaxWin || full.totalWin >= capCoins;

  if (baseWin > 0) {
    round.creditWin({
      ...GAME_META,
      amount: baseWin,
      betAmount: full.baseBet,
      label: MODE_LABELS[mode],
    });
    round.emit('WIN_AWARDED', {
      gameId: GAME_ID,
      win: baseWin,
      bet: full.baseBet,
      multiplier: baseWin / full.baseBet,
      mode: 'base',
    });
  }

  const triggeredKind = full.bonus?.kind ?? full.baseSpin.scatterTrigger?.bonus ?? null;
  if (triggeredKind !== null) {
    const info = BONUS_MODES[triggeredKind];
    const awardedSpins =
      triggeredKind === 'train'
        ? MATH_CONFIG.trainFreeSpins
        : triggeredKind === 'duel'
          ? MATH_CONFIG.duelFreeSpins
          : MATH_CONFIG.deadCollectInitialRespins + MATH_CONFIG.deadShowdownSpins;
    round.emit('BONUS_TRIGGERED', {
      gameId: GAME_ID,
      isSuper: info.isSuper,
      awardedSpins,
    });
  }

  if (full.bonus !== null) {
    const info = BONUS_MODES[full.bonus.kind];
    if (bonusWin > 0) {
      round.creditWin({
        ...GAME_META,
        amount: bonusWin,
        betAmount: full.baseBet,
        label: `Bónus · ${info.title}`,
      });
      round.emit('WIN_AWARDED', {
        gameId: GAME_ID,
        win: bonusWin,
        bet: full.baseBet,
        multiplier: bonusWin / full.baseBet,
        mode: info.isSuper ? 'super_bonus' : 'free_spins',
      });
    }
    round.emit('BONUS_SESSION_COMPLETED', {
      gameId: GAME_ID,
      bet: full.baseBet,
      totalWin: bonusWin,
      multiplier: bonusWin / full.baseBet,
      isSuper: info.isSuper,
    });
  }

  if (!isTournament) {
    round.finish(full.baseBet);
  }

  return {
    full,
    baseWin,
    bonusWin,
    totalPaid,
    coinBoost,
    maxWinReached,
  };
}
