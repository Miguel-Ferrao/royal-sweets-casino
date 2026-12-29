import { LINES, SERIES_LENGTH, type Round, type Spin } from './engine.ts';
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

/** Só a série já iniciada pode chegar ao contador, nunca o total pré-calculado. */
export function freeSpinLabels({ index, series }: Pick<Step, 'index' | 'series'>) {
  const counter = `${index}/${SERIES_LENGTH}`;
  return {
    status: `${series ? `Série ${series + 1}` : 'Rodadas Grátis'} · ${counter}`,
    button: `RG ${counter}`,
  };
}

// Fitas decoradas para o desfoque do movimento: os símbolos vêm da própria fita.
const decode = (tape: string) => Array.from(tape, c => SYMBOLS[c as keyof typeof SYMBOLS]);
const tapes = { base: BASE.map(decode), free: FREE.map(decode) };
export function blurStrip(col: number, free: boolean, stop: number, length = 8): SymbolId[] {
  const tape = tapes[free ? 'free' : 'base'][col];
  return Array.from({ length }, (_, i) => tape[(stop + tape.length - length + i) % tape.length]);
}

/** Pontos do traçado de uma linha numa grelha de 500 × 300. */
export const linePath = (line: number) =>
  LINES[line - 1].map((row, col) => `${col * 100 + 50},${row * 100 + 50}`).join(' ');
