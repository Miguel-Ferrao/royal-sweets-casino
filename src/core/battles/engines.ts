import { resolveRound as forgeRound, BONUS_BUY_COST_MULT } from '../../games/ferrao-forge/engine/FerraoForgeEngine';
import type { Outcome, Pending } from '../challenges/model';
import { SeededPRNG } from '../rng/prng';
import { CASINO_GAMES } from '../types/game';
import { resolveRound } from '../../games/hand-of-anubis/engine/spinResolver';
import { MODE_COST, toCompactOutcome } from '../../games/hand-of-anubis/round';
import { LeBanditEngine, createEmptyGoldenMatrix } from '../../games/le-bandit/engine/LeBanditEngine';
import { LE_BANDIT_BONUS_MODES } from '../../games/le-bandit/config/symbols';
import { LE_BANDIT_MATH_CONFIG as bandit } from '../../games/le-bandit/config/mathConfig';
import { SUGAR_RUSH_MATH_CONFIG as sugar } from '../../games/sugar-rush-1000/config/mathConfig';
import { createEmptySpotsMatrix, createSuperBonusSpotsMatrix } from '../../games/sugar-rush-1000/engine/SugarRushEngine';
import { resolveSugarRushSpin } from '../../games/sugar-rush-1000/engine/spinResolver';
import { MATH_CONFIG as sweet } from '../../games/sweet-bonanza-2500/config/mathConfig';
import { resolveSpin } from '../../games/sweet-bonanza-2500/engine/spinResolver';
import { GOD_MODE_CONFIG } from '../../games/zeus-vs-hades/config/symbols';
import { ZVH_FREE_SPINS_COUNT } from '../../games/zeus-vs-hades/config/mathConfig';
import { ZeusVsHadesEngine, type StickyExpandingWild } from '../../games/zeus-vs-hades/engine/ZeusVsHadesEngine';
import { FiveLionsEngine } from '../../games/five-lions-megaways/engine/FiveLionsEngine';
import { FIVE_LIONS_MATH_CONFIG } from '../../games/five-lions-megaways/config/mathConfig';
import { FREE_SPIN_OPTIONS } from '../../games/five-lions-megaways/config/symbols';
import { resolveMerlinSpin } from '../../games/power-of-merlin-megaways/MerlinEngine';
import { MERLIN_BONUS_BUY_MULT } from '../../games/power-of-merlin-megaways/mathConfig';
import { spin, initialState } from '../../games/rip-city/engine';
import { COST } from '../../games/rip-city/math';
import { roundCoinAmount } from '../roundCoins.ts';

export interface Purchase { id: string; name: string; price: number }
const standard = (normal: number, special: number) => [
  { id: 'normal', name: 'Bónus', price: normal },
  { id: 'super', name: 'Super Bónus', price: special },
];

export const purchases: Record<string, Purchase[]> = {
  'hand-of-anubis': [
    { id: 'underworld', name: 'Underworld', price: MODE_COST.underworld },
    { id: 'judgment', name: 'Judgment', price: MODE_COST.judgment },
  ],
  'ferrao-forge': [{ id: 'forge', name: 'Jogadas grátis', price: BONUS_BUY_COST_MULT }],
  'sugar-rush-1000': standard(sugar.buyNormalCostMultiplier, sugar.buySuperCostMultiplier),
  'le-bandit': Object.values(LE_BANDIT_BONUS_MODES).map(o => ({
    id: o.id, name: o.title, price: o.scatters === 3 ? bandit.buyLuckCostMultiplier
      : o.scatters === 4 ? bandit.buyGlittersCostMultiplier : bandit.buyTreasureCostMultiplier,
  })),
  'zeus-vs-hades': Object.values(GOD_MODE_CONFIG).flatMap(g =>
    standard(g.freeSpinsBuyMultiplier, g.superFreeSpinsBuyMultiplier).map(p => ({
      ...p, id: g.mode + '-' + p.id, name: (g.mode === 'olympus' ? 'Olympus' : 'Hades') + ' · ' + p.name,
    }))),
  'power-of-merlin-megaways': [{ id: 'books', name: 'Livros · sem arriscar na roda', price: MERLIN_BONUS_BUY_MULT }],
  'sweet-bonanza-2500': standard(sweet.buyFreeSpinsCostMultiplier, sweet.buySuperFreeSpinsCostMultiplier),
  'rip-city': [{ id: 'ross', name: 'Ro$$ Bonus', price: COST.ross }, { id: 'maxx', name: 'Maxx Bonus', price: COST.maxx }],
  '5-lions-megaways': FREE_SPIN_OPTIONS.map(o => ({
    id: o.id, price: FIVE_LIONS_MATH_CONFIG.buyBonusCostMultiplier,
    name: o.spins ? o.spins + ' jogadas · Wild ' + o.multipliers!.join('× / ') + '×' : 'Mistério',
  })),
};

export const games = Object.keys(purchases).map(id => CASINO_GAMES.find(g => g.id === id)!);
export type Settings = { slot: string; option: string; bet: number; size: 2 | 4 };
export type Playback = { base: Outcome; free: Outcome[]; choice?: Pending['choice'] };
export const coins = (n: number) => roundCoinAmount(n);

// A single driver for all seats. Only the human's boards survive until playback.
// No wallet, vouchers, boosts or UI state participate in resolving a purchase.
export function runPurchase({ slot, option, bet: baseBet }: Settings, seed: string) {
  const game = games.find(g => g.id === slot);
  if (!game || !purchases[slot].some(p => p.id === option)) throw new Error('Compra inválida');
  const cap = game.maxWinMultiplier * baseBet;
  const rng = new SeededPRNG(seed);
  const mode = option === 'super' ? 'super_free_spin' : 'free_spin';
  const free: Outcome[] = [];
  let base: Outcome;
  let choice: Pending['choice'];
  let total = 0;
  let best = 0;
  let turns = 0;
  let detail = '';
  function add(board: Outcome) {
    if (!Number.isFinite(board.totalWin) || board.totalWin < 0) throw new Error('Prémio inválido');
    const amount = Math.min(coins(cap - total), board.totalWin);
    total = coins(total + amount);
    best = Math.max(best, amount);
  }
  function next(board: Outcome) {
    free.push(board);
    add(board);
    turns++;
  }
  switch (slot) {
    case 'ferrao-forge': {
      base = forgeRound({ baseBet, seed, buyBonus: true });
      add(base);
      detail = (base.freeSpins?.spinsPlayed ?? 0) + ' jogadas · ' + (base.freeSpins?.retriggers ?? 0) + ' reativações';
      break;
    }
    case 'hand-of-anubis': {
      const result = resolveRound({ baseBet, seed, buy: option === 'underworld' ? 'underworld' : 'judgment' });
      base = toCompactOutcome(result);
      add(base);
      const bonus = result.bonus!;
      if (bonus.kind === 'underworld_session') {
        turns = bonus.spins.length;
        best = Math.max(...bonus.spins.map(s => s.totalWin));
        detail = bonus.columnsActivated + '/5 colunas ativas';
      } else {
        turns = bonus.respins.length;
        detail = turns + ' respins · Tabuleiro ' + bonus.boardMultiplier + '×';
      }
      break;
    }
    case 'rip-city': {
      const buy = option === 'ross' ? 'ross' : 'maxx';
      base = spin(rng, buy, initialState(), baseBet);
      add(base);
      let state = base.next;
      while (state.remaining > 0) {
        const board = spin(rng, buy, state, baseBet);
        next(board);
        state = board.next;
      }
      break;
    }
    case 'le-bandit': {
      const engine = new LeBanditEngine(() => rng.next());
      const entry = Object.values(LE_BANDIT_BONUS_MODES).find(o => o.id === option)!;
      base = engine.spin({ baseBet, forcedScatters: entry.scatters as 3 | 4 | 5 });
      add(base);
      let bonusMode = base.triggeredBonus!;
      let remaining = LE_BANDIT_BONUS_MODES[bonusMode].spins;
      let rainbowSeen = false;
      let incomingGoldenSquares = createEmptyGoldenMatrix();
      while (remaining > 0 && total < cap) {
        const board = engine.spin({ baseBet, bonusMode, incomingGoldenSquares, bonusProgress: { remaining, rainbowSeen } });
        next(board);
        rainbowSeen ||= board.finalGrid.some(col => col.includes('rainbow'));
        incomingGoldenSquares = board.outgoingGoldenSquares;
        remaining += board.retriggerSpins - 1;
        if (board.upgradedToGlitters) bonusMode = 'all_that_glitters';
      }
      break;
    }
    case 'sugar-rush-1000': {
      base = resolveSugarRushSpin({ baseBet, mode: 'base', seed, forceBonusBuyScatters: option === 'super' ? 'super' : true });
      add(base);
      let remaining = base.scatterResult.awardedSpins;
      let stickySpots = option === 'super' ? createSuperBonusSpotsMatrix() : createEmptySpotsMatrix();
      while (remaining > 0 && total < cap) {
        const board = resolveSugarRushSpin({ baseBet, mode, stickySpots, seed: seed + '/' + turns, remainingWinCap: coins(cap - total) });
        next(board);
        stickySpots = board.finalSpots;
        remaining += board.scatterResult.awardedSpins - 1;
        if (board.maxWinCapped) break;
      }
      break;
    }
    case 'sweet-bonanza-2500': {
      base = resolveSpin({ baseBet, mode: 'base', seed, forceScatters: 4 });
      add(base);
      let remaining = base.scatterResult.awardedSpins;
      while (remaining > 0 && total < cap) {
        const board = resolveSpin({ baseBet, mode, seed: seed + '/' + turns, remainingWinCap: coins(cap - total) });
        next(board);
        remaining += board.scatterResult.awardedSpins - 1;
        if (board.cappedAtMaxWin) break;
      }
      break;
    }
    case 'power-of-merlin-megaways': {
      const random = () => rng.next();
      base = resolveMerlinSpin({ baseBet, mode: 'base', rng: random, forceBonusBuyScatters: true });
      add(base);
      let currentMultiplier = 1;
      let remaining = base.scatterSummary.awardedSpins;
      while (remaining > 0 && total < cap) {
        const board = resolveMerlinSpin({ baseBet, mode: 'free_spin', currentMultiplier, rng: random, alreadyWonInSession: total });
        next(board);
        remaining += board.scatterSummary.retriggerSpins - 1;
        currentMultiplier = board.endingMultiplier;
        if (board.maxWinCapped) break;
      }
      detail = turns + ' jogadas · Mult. final ' + currentMultiplier + '×';
      break;
    }
    case 'zeus-vs-hades': {
      const engine = new ZeusVsHadesEngine(rng);
      const god = option.startsWith('hades-') ? 'hades' : 'olympus';
      base = engine.spin({ baseBet, mode: god, forceScatters: true });
      add(base);
      let stickyWilds: Partial<Record<number, StickyExpandingWild>> = {};
      while (turns < ZVH_FREE_SPINS_COUNT && total < cap) {
        const board = engine.spin({ baseBet, mode: god, stickyWilds, isFreeSpin: true,
          superSession: option.endsWith('-super'),
          forceExpandingWild: turns === 0 && option.endsWith('-super') });
        next(board);
        stickyWilds = board.activeExpandingWilds;
      }
      detail = Object.keys(stickyWilds).length + ' Wilds fixos';
      break;
    }
    case '5-lions-megaways': {
      const engine = new FiveLionsEngine(seed);
      const roll = (request: Parameters<typeof engine.spin>[0]) => {
        const board = engine.spin(request);
        return { ...board, id: seed + '/' + request.mode + turns, timestamp: 0,
          maxWildMultiplierInSpin: Math.max(0, ...board.cascades.map(c => c.wildMultiplier)) };
      };
      base = roll({ baseBet, mode: 'base', forceBonusBuyScatters: true });
      add(base);
      choice = engine.resolveFreeSpinOption(FREE_SPIN_OPTIONS.find(o => o.id === option)!.id);
      let remaining = choice.spins;
      while (remaining > 0 && total < cap) {
        const board = roll({ baseBet, mode: 'free_spin', freeSpinMultipliers: choice.multipliers, remainingWinCap: coins(cap - total) });
        next(board);
        remaining += (board.scatterResult.retriggeredFreeSpins ? choice.spins : 0) - 1;
        if (board.maxWinCapped) break;
      }
      break;
    }
    default: throw new Error('Slot incompatível');
  }
  if (!detail) detail = turns + ' jogadas · Melhor ' + coins(best / baseBet).toLocaleString('pt-PT') + '×';
  return { total, detail, playback: { base, free, choice } satisfies Playback };
}
