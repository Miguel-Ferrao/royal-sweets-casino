import type { createRound } from '../../core/challenges/useSlotRound';
import { useProgressionStore } from '../../core/progression/progressionStore';
import { SeededPRNG } from '../../core/rng/prng';
import { MATH_CONFIG } from './config/mathConfig';
import {
  resolveRound,
  roundCap,
  roundCoins,
  type BonusKind,
  type HandOfAnubisRound,
} from './engine/spinResolver';

export type PlayOption = 'base' | BonusKind;

export const MODE_COST: Readonly<Record<PlayOption, number>> = {
  base: 1,
  underworld: MATH_CONFIG.buyUnderworldCostMultiplier,
  judgment: MATH_CONFIG.buyJudgmentCostMultiplier,
};

export const MODE_NAMES: Readonly<Record<PlayOption, string>> = {
  base: 'Rodada',
  underworld: 'Underworld',
  judgment: 'Judgment',
};

const GAME_META = { gameId: 'hand-of-anubis', gameTitle: 'Hand of Anubis' };

/**
 * Compact persisted tournament outcome (~140 bytes) so `localStorage` and cloud sync
 * never bloat with full 5x6 grids and multi-spin bonus histories.
 * Calling `reconstructRound(compact)` deterministically rebuilds the exact full
 * `HandOfAnubisRound` via `resolveRound`.
 */
export interface AnubisCompactOutcome {
  anubisSeed: string;
  baseBet: number;
  buy: BonusKind | null;
  totalWin: number;
  cascadesCount: number;
  maxSoulOrbMult: number;
  triggeredBonus: boolean;
}

export type SlotRoundHandle = ReturnType<typeof createRound>;

export function toCompactOutcome(result: HandOfAnubisRound): AnubisCompactOutcome {
  return {
    anubisSeed: result.seed,
    baseBet: result.baseBet,
    buy: result.buy,
    totalWin: result.totalWin,
    cascadesCount: result.metrics.cascadeCount,
    maxSoulOrbMult: result.metrics.maxSoulOrbMultiplier,
    triggeredBonus: result.base.bonusTrigger !== null,
  };
}

export function reconstructRound(compact: AnubisCompactOutcome): HandOfAnubisRound {
  return resolveRound({
    baseBet: compact.baseBet,
    seed: compact.anubisSeed,
    ...(compact.buy ? { buy: compact.buy } : {}),
  });
}

/**
 * Debits the stake (or redeems a Normal voucher for Underworld / Super voucher for Judgment)
 * aligned with RIP City settlement rules.
 */
export function placeBet(
  round: SlotRoundHandle,
  mode: PlayOption,
  bet: number,
  voucher: boolean,
): boolean {
  const isBuy = mode !== 'base';
  if (round.fixedBet && (isBuy || voucher || bet !== round.fixedBet)) return false;

  const amount = voucher ? 0 : roundCoins(MODE_COST[mode] * bet);
  const ok = voucher
    ? isBuy && useProgressionStore.getState().consumeBonusVoucher(mode === 'judgment')
    : round.debitBet({ ...GAME_META, amount, baseBet: bet, factor: MODE_COST[mode], isBonusBuy: isBuy, label: MODE_NAMES[mode] }).ok;

  if (ok) {
    round.emit('SPIN_PLACED', { gameId: GAME_META.gameId, bet: amount, isBonusBuy: isBuy });
  }
  return ok;
}

export interface PreparedAnubisRound {
  full: HandOfAnubisRound;
  compact: AnubisCompactOutcome;
  /** Effective payout after any active non-tournament coin booster. */
  baseWin: number;
  bonusWin: number;
  totalPaid: number;
  coinBoost: number;
  maxWinReached: boolean;
}

/**
 * Resolves and settles a Hand of Anubis round.
 * - Tournament mode: persists ONLY the compact seed payload in `round.base(...)`,
 *   reconstructs deterministically on recovery via `resolveRound`, and lets the caller
 *   invoke `round.finish(bet)` after animation completes.
 * - Normal / Bonus Buy / Voucher mode: credits wins immediately on the same turn as debit
 *   (so closing the tab never loses a purchased bonus), holding `round.finish(bet)` only
 *   until Max Win dialog confirmation when capped.
 */
export function prepareAndSettleRound(
  round: SlotRoundHandle,
  mode: PlayOption,
  bet: number,
  explicitSeed?: string | number,
): PreparedAnubisRound {
  const isTournament = round.fixedBet !== undefined;
  const coinBoost = isTournament ? 1 : useProgressionStore.getState().getActiveCoinMultiplier();
  const buy: BonusKind | undefined = mode === 'base' ? undefined : mode;

  // Store compact outcome for tournament recovery (~140 bytes); on recovery `round.base`
  // returns the saved compact payload without redrawing!
  const compact = round.base<AnubisCompactOutcome>(() => {
    const seed = explicitSeed ?? new SeededPRNG().getSeed();
    const resolved = resolveRound({ baseBet: bet, seed, ...(buy ? { buy } : {}) });
    return toCompactOutcome(resolved);
  });

  const full = reconstructRound(compact);
  const capCoins = roundCap(full.baseBet);
  const baseWin = roundCoins(full.base.totalWin * coinBoost);
  const bonusWin = roundCoins((full.bonus?.totalWin ?? 0) * coinBoost);
  const totalPaid = roundCoins(baseWin + bonusWin);
  const maxWinReached = full.cappedAtMaxWin || full.totalWin >= capCoins;

  if (baseWin > 0) {
    round.creditWin({
      ...GAME_META,
      amount: baseWin,
      betAmount: full.baseBet,
      label: MODE_NAMES[mode],
    });
    round.emit('WIN_AWARDED', {
      gameId: GAME_META.gameId,
      win: baseWin,
      bet: full.baseBet,
      multiplier: baseWin / full.baseBet,
      mode: 'base',
    });
  }

  if (full.base.bonusTrigger !== null) {
    const isSuper = full.base.bonusTrigger === 'judgment';
    round.emit('BONUS_TRIGGERED', {
      gameId: GAME_META.gameId,
      isSuper,
      awardedSpins: isSuper
        ? MATH_CONFIG.judgmentRespins
        : MATH_CONFIG.underworldInitialFreeSpins,
    });
  }

  if (full.bonus !== null) {
    const isSuper = full.bonus.kind === 'judgment_session';
    if (bonusWin > 0) {
      round.creditWin({
        ...GAME_META,
        amount: bonusWin,
        betAmount: full.baseBet,
        label: isSuper ? 'Judgment Bonus' : 'Underworld Bonus',
      });
      round.emit('WIN_AWARDED', {
        gameId: GAME_META.gameId,
        win: bonusWin,
        bet: full.baseBet,
        multiplier: bonusWin / full.baseBet,
        mode: isSuper ? 'super_bonus' : 'free_spins',
      });
    }
    round.emit('BONUS_SESSION_COMPLETED', {
      gameId: GAME_META.gameId,
      bet: full.baseBet,
      totalWin: bonusWin,
      multiplier: bonusWin / full.baseBet,
      isSuper,
    });
  }

  // Immediate settlement for non-tournament rounds (except capped Max Win held until dialog confirm)
  if (!isTournament && !maxWinReached) {
    round.finish(full.baseBet);
  }

  return {
    full,
    compact,
    baseWin,
    bonusWin,
    totalPaid,
    coinBoost,
    maxWinReached,
  };
}
