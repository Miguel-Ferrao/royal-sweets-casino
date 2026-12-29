import { LINES, SERIES_LENGTH, type Round, type Spin } from './engine.ts';
import { STEPS, payout, type Card, type Pot } from './risk.ts';
import { BASE, FREE, SYMBOLS, type SymbolId } from './strips.ts';

export interface Step {
  spin: Spin;
  free: boolean;
  /** Série (0 = primeira) e rodada (1–11) dentro da série. */
  series: number;
  index: number;
  /** Diamantes que ficam presos pela primeira vez nesta rodada. */
  fresh: number[];
}

/** Ordem exata de apresentação: jogada base e cada rodada de cada série. */
export function steps(round: Round): Step[] {
  const list: Step[] = [{ spin: round.base, free: false, series: 0, index: 0, fresh: [] }];
  round.series.forEach((spins, series) => spins.forEach((spin, i) => list.push({
    spin, free: true, series, index: i + 1,
    fresh: spin.locked.filter(cell => !spin.held.includes(cell)),
  })));
  return list;
}

export const totalFreeSpins = (round: Round) => round.series.length * SERIES_LENGTH;

// Fitas decoradas para o desfoque do movimento: os símbolos vêm da própria fita.
const decode = (tape: string) => Array.from(tape, c => SYMBOLS[c as keyof typeof SYMBOLS]);
const tapes = { base: BASE.map(decode), free: FREE.map(decode) };
export function blurStrip(col: number, free: boolean, stop: number, length = 8): SymbolId[] {
  const tape = tapes[free ? 'free' : 'base'][col];
  return Array.from({ length }, (_, i) => tape[(stop + tape.length - length + i) % tape.length]);
}

/**
 * Indicadores laterais: as 10 linhas ordenadas pela fila onde começam (rolo 1) ou acabam (rolo 5),
 * com espaçamento vertical uniforme (0–1) ao longo da abertura. Cada medalhão fica dentro da faixa da sua fila.
 */
export function lineMarkers(side: 'left' | 'right') {
  const col = side === 'left' ? 0 : 4;
  const order = [0, 1, 2].flatMap(row => LINES.flatMap((rows, i) => (rows[col] === row ? [{ line: i + 1, row }] : [])));
  return order.map((m, k) => ({ ...m, top: (k + 0.5) / order.length }));
}

/** Pontos do traçado de uma linha numa grelha de 500 × 300. */
export const linePath = (line: number) =>
  LINES[line - 1].map((row, col) => `${col * 100 + 50},${row * 100 + 50}`).join(' ');

export interface LadderRow { index: number; value: number; state: 'current' | 'high' | 'low' | 'idle' }

/** Degraus visíveis da escada, do topo para a base, em cêntimos. */
export function ladderRows(pot: Pot): LadderRow[] {
  const unit = pot.step > 0 ? pot.stake / STEPS[pot.step] : 0;
  return STEPS.map((factor, index) => ({
    index,
    value: Math.round(unit * factor),
    state: (index === pot.step ? 'current'
      : index === pot.step + 1 ? 'high'
        : index === pot.step - 1 ? 'low' : 'idle') as LadderRow['state'],
  })).reverse();
}

export const HISTORY_SIZE = 6;
export const pushCard = (history: Card[], card: Card) => [card, ...history].slice(0, HISTORY_SIZE);
export const isLost = (pot: Pot) => pot.stake === 0;
export const total = payout;
