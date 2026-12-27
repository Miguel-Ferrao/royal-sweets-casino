import type { Hunt, Outcome } from './model';

export type Rule = readonly [metric: Hunt['metric'], target: number, label: string];

// Exclusive result forms, tested in this order (same precedence as before).
export type OutcomeShape = 'lines' | 'rawGrid' | 'anubis' | 'cascades';
export function outcomeShape(o: Outcome): OutcomeShape | null {
  if ('newExpandingWilds' in o && 'next' in o) return 'lines';
  if ('rawGrid' in o) return 'rawGrid';
  if ('anubisSeed' in o) return 'anubis';
  return 'cascades' in o && Array.isArray(o.cascades) ? 'cascades' : null;
}

export interface ChallengeSlot {
  id: string;
  /** Three hunt rules with distinct metrics. */
  rules: (weekly: boolean) => readonly [Rule, Rule, Rule];
  shape: OutcomeShape;
  /** Slot-specific check of a saved outcome that already has `shape`. */
  pending: (o: Outcome) => boolean;
}

const bonus: Rule = ['triggeredBonus', 1, 'Ativa as Free Spins'];
const tumbles: Rule = ['tumbles', 3, 'Faz 3 cascatas seguidas'];
const win = (x: number): Rule => ['multiplier', x, 'Ganha ' + x + '× numa rodada'];

// Append only. The order drives featured() and generate(): reordering or
// removing an entry changes saved tournaments, history and hunts.
export const CHALLENGE_SLOTS: readonly ChallengeSlot[] = [
  {
    id: 'sweet-bonanza-2500',
    rules: () => [tumbles, ['bombsWithWin', 2, 'Ganha com 2 bombas no mesmo ecrã'], win(25)],
    shape: 'cascades',
    pending: (o) => 'bombs' in o && Array.isArray(o.bombs) && !!o.scatterResult,
  },
  {
    id: 'sugar-rush-1000',
    rules: (weekly) => {
      const cells = weekly ? 32 : 8;
      return [['maxCellMult', cells, 'Cria uma célula de ' + cells + '×'], tumbles, bonus];
    },
    shape: 'cascades',
    pending: (o) => 'finalSpots' in o && !!o.scatterResult,
  },
  {
    id: '5-lions-megaways',
    rules: () => [['wildMult', 5, 'Ganha com Wild de 5× ou mais'], win(20), bonus],
    shape: 'cascades',
    pending: (o) => 'maxWildMultiplierInSpin' in o && !!o.scatterResult,
  },
  {
    id: 'le-bandit',
    rules: (weekly) => {
      const golden = weekly ? 3 : 1;
      return [
        ['goldenSquaresTriggered', golden, 'Ativa os Quadrados de Ouro ' + golden + '×'],
        ['rainbowTriggered', 1, 'Ativa o Arco-Íris'],
        win(30),
      ];
    },
    shape: 'cascades',
    pending: (o) => 'goldenFeature' in o,
  },
  {
    id: 'zeus-vs-hades',
    rules: () => [
      ['expandingWild', 1, 'Apanha um Expanding Wild'],
      ['expandingWildMult', 10, 'Apanha um Expanding Wild de 10×'],
      win(25),
    ],
    shape: 'rawGrid',
    pending: (o) => 'rawGrid' in o && Array.isArray(o.newExpandingWilds),
  },
  {
    id: 'power-of-merlin-megaways',
    rules: (weekly) => [
      weekly
        ? ['lightningBoltRetrigger', 1, 'Volta a disparar o raio numa cascata']
        : ['lightningBoltTriggered', 1, 'Dispara o raio no rolo superior'],
      ['gambleWheelWon', 1, 'Ganha uma volta na Roda de Gamble'],
      ['maxFreeSpinMult', 5, 'Atinge 5× nas Free Spins'],
    ],
    shape: 'cascades',
    pending: (o) => 'scatterSummary' in o && !!o.scatterSummary,
  },
  {
    id: 'rip-city',
    rules: () => [
      ['expandingWild', 1, 'Expande um Wild Cat'],
      ['expandingWildMult', 2, 'Absorve um WILD com o Wild Cat'],
      bonus,
    ],
    shape: 'lines',
    pending: (o) =>
      'newExpandingWilds' in o &&
      'next' in o &&
      Array.isArray(o.grid) &&
      o.grid.length === 25 &&
      Array.isArray(o.lines) &&
      Array.isArray(o.newExpandingWilds) &&
      Number.isSafeInteger(o.next?.remaining) &&
      o.next.remaining >= 0 &&
      Number.isFinite(o.next.paid),
  },
  {
    id: 'hand-of-anubis',
    rules: (weekly) => {
      const orbTarget = weekly ? 10 : 5;
      return [
        tumbles,
        ['soulOrbMult', orbTarget, 'Carrega uma Soul Orb até ' + orbTarget + '×'],
        ['triggeredBonus', 1, 'Ativa Underworld ou Judgment'],
      ];
    },
    shape: 'anubis',
    pending: (o) =>
      'anubisSeed' in o &&
      typeof o.anubisSeed === 'string' &&
      o.anubisSeed.length > 0 &&
      Number.isFinite(o.baseBet) &&
      o.baseBet > 0 &&
      (o.buy === null || o.buy === 'underworld' || o.buy === 'judgment') &&
      Number.isSafeInteger(o.cascadesCount) &&
      o.cascadesCount >= 0 &&
      Number.isFinite(o.maxSoulOrbMult) &&
      o.maxSoulOrbMult >= 0 &&
      typeof o.triggeredBonus === 'boolean',
  },
];

// Smallest catalog with saved data: sessions, history and hunts from before RIP City.
const FIRST_CATALOG_SIZE = 6;
/**
 * Every catalog size with saved data, current first: catalogSizes(7) = [7, 6].
 * Six is the oldest supported era (sessions, history and hunts saved before RIP City);
 * each later size is one appended entry of CHALLENGE_SLOTS.
 */
export const catalogSizes = (total: number) =>
  Array.from({ length: Math.max(1, total - FIRST_CATALOG_SIZE + 1) }, (_, i) => total - i);
export const CATALOG_SIZES = catalogSizes(CHALLENGE_SLOTS.length);
